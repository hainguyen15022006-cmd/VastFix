import { getDb } from "./db";
import { validateReportInput } from "./report-input";
import { locationLabel } from "./workflow/queries";
import type { Prisma } from "../../database-starter/generated/prisma/client";

export function positiveSetting(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 2147483647 ? parsed : fallback;
}
const reportSelect = {id:true,description:true,submittedAt:true,locationKind:true,locationSnapshot:true,locationDetail:true,latitude:true,longitude:true,
  proposedCategory:{select:{code:true}},area:{include:{floor:{include:{building:true}}}}} satisfies Prisma.ReportSelect;
type CandidateReport = Prisma.ReportGetPayload<{select:typeof reportSelect}>;
function candidate(report:CandidateReport,anchorIssueId:string,effectiveIssueId:string,confirmedCode:string|null,locale:"vi"|"en"){
  const area=report.area,floor=area?.floor,detail=report.locationDetail;
  const wire={report_id:report.id,issue_id:effectiveIssueId,description:report.description,category_code:confirmedCode??report.proposedCategory?.code??null,created_at:report.submittedAt.toISOString(),
    location:area&&floor?{kind:"INDOOR",building_id:floor.buildingId,floor_id:floor.id,area_id:area.id,detail}:{kind:"OUTDOOR",latitude:report.latitude,longitude:report.longitude,detail}};
  return {anchorIssueId,label:locationLabel(report,locale),wire};
}

export async function prepareCandidates(input:Record<string,unknown>,locale:"vi"|"en",multisource=false){
  const queryTime=new Date();
  return getDb().$transaction(async tx=>{
    const {description,categoryCode,place}=await validateReportInput(tx,input);
    const requested=positiveSetting(process.env.DUPLICATE_CANDIDATE_LIMIT,50);
    const limit=multisource?Math.min(requested,50):requested;
    const regions:Prisma.ReportWhereInput[]=[];let location;
    if(place.locationKind==="INDOOR"){
      const {buildingId,floorId}=place.locationSnapshot;
      location={kind:place.locationKind,area_id:place.areaId,building_id:buildingId,floor_id:floorId,detail:place.locationDetail};
      regions.push({areaId:place.areaId},{area:{floorId,id:{not:place.areaId}}},{area:{floor:{buildingId,id:{not:floorId}}}});
    }else{
      location={kind:place.locationKind,detail:place.locationDetail,latitude:place.latitude,longitude:place.longitude};
      const nearby:Prisma.ReportWhereInput[]=[{locationDetail:{equals:place.locationDetail,mode:"insensitive"}}];
      if(place.latitude!==null&&place.longitude!==null)nearby.push({latitude:{gte:place.latitude-.001,lte:place.latitude+.001},longitude:{gte:place.longitude-.001,lte:place.longitude+.001}});
      regions.push({locationKind:"OUTDOOR",OR:nearby});
      if(place.latitude===null&&place.longitude===null)regions.push({locationKind:"OUTDOOR"});
    }
    const allowedReport:Prisma.ReportWhereInput={OR:regions,submittedAt:{lte:queryTime}};
    const active:Prisma.IssueWhereInput={status:{not:"CLOSED"},outgoingMerges:{none:{reversedAt:null}}};
    async function fetchRegion(region:Prisma.ReportWhereInput,take:number,excludedIds:string[]){
      const scoped:Prisma.ReportWhereInput={AND:[region,{submittedAt:{lte:queryTime}}]};
      return tx.issue.findMany({where:{...active,id:{notIn:excludedIds},OR:[{originReport:scoped},...(multisource?[{incomingMerges:{some:{reversedAt:null,source:{originReport:scoped}}}}]:[])]},
        orderBy:[{createdAt:"desc"},{id:"asc"}],take,
        select:{id:true,confirmedCategory:{select:{code:true}},originReport:{select:reportSelect},
          incomingMerges:{where:{reversedAt:null,source:{originReport:allowedReport}},orderBy:[{mergedAt:"asc"},{id:"asc"}],take:multisource?4:0,
            select:{source:{select:{id:true,originReport:{select:reportSelect}}}}}}});
    }
    const rows:Awaited<ReturnType<typeof fetchRegion>>=[];
    for(const region of regions){if(rows.length>=limit)break;rows.push(...await fetchRegion(region,limit-rows.length,rows.map(r=>r.id)));}
    // If only a merged source is nearby, don't send the out-of-region target's
    // text to the model. Each source is checked by its own original location.
    const originAllowed=multisource?new Set((await tx.issue.findMany({where:{id:{in:rows.map(r=>r.id)},originReport:allowedReport},select:{id:true}})).map(r=>r.id)):new Set(rows.map(r=>r.id));
    const candidates:ReturnType<typeof candidate>[]=[];
    for(const row of rows){
      const sources:{id:string;originReport:CandidateReport}[]=[];
      if(originAllowed.has(row.id))sources.push({id:row.id,originReport:row.originReport});
      if(multisource)sources.push(...row.incomingMerges.map(m=>m.source));
      for(const source of sources.filter(s=>s.originReport.description.trim()&&s.originReport.description.length<=5000).slice(0,multisource?4:1)){
        candidates.push(candidate(source.originReport,source.id,row.id,row.confirmedCategory?.code??null,locale));
      }
    }
    return {query:{description,proposed_category_code:categoryCode,location},queryTime,candidates};
  },{isolationLevel:"RepeatableRead"});
}
