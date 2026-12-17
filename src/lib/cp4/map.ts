import "server-only";
import { ApiError } from "@/lib/api";
import { getDb } from "@/lib/db";
import { issueStatuses } from "@/lib/manager-issues";
import { locationLabel, pageSize } from "@/lib/workflow/queries";
import { workflowTimestamp } from "@/lib/workflow/inputs";
import { issueFollowToken } from "@/lib/cp3/follow-token";
import { Prisma, type Role, type IssueStatus } from "../../../database-starter/generated/prisma/client";
import { bad,id } from "./validation";

type Actor={id:string;role:Role};
export type MapScope="work"|"related"|"nearby";
export const activeEffective:Prisma.IssueWhereInput={outgoingMerges:{none:{reversedAt:null}}};
// Shared with Chúc's future search/overview. Caller MUST supply a bounded
// location predicate for nearby; never construct a global reporter query.
export function effectiveIssueScope(actor:Actor,scope:MapScope,nearby?:Prisma.ReportWhereInput):Prisma.IssueWhereInput{
  if(scope==="work"){
    if(actor.role==="REPORTER")throw new ApiError(403,"FORBIDDEN","Người báo không có hàng đợi toàn khuôn viên");
    return {...activeEffective,...(actor.role==="STAFF"?{assigneeId:actor.id}:{})};
  }
  if(scope==="nearby"){
    if(!nearby)bad("Cần chọn khu vực gần trước khi tra cứu");
    return {...activeEffective,status:{not:"CLOSED"},originReport:nearby};
  }
  const own:Prisma.IssueWhereInput={OR:[{originReport:{reporterId:actor.id}},{follows:{some:{userId:actor.id}}}]};
  return {...activeEffective,OR:[own,{incomingMerges:{some:{reversedAt:null,source:own}}}]};
}
function timestamp(raw:string|null){
  if(raw===null)return undefined;
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(raw))bad("Thời gian phải theo ISO 8601 có múi giờ");
  const value=new Date(raw),day=new Date(raw.slice(0,10)+"T00:00:00Z");
  if(!Number.isFinite(value.getTime())||!Number.isFinite(day.getTime())||day.toISOString().slice(0,10)!==raw.slice(0,10))bad("Thời gian không hợp lệ");return value;
}
function bbox(raw:string|null){
  if(raw===null)return undefined;
  const pieces=raw.split(",");if(pieces.length!==4||pieces.some(x=>!x.trim()||!/^[-+]?\d+(\.\d+)?$/.test(x.trim())))bad("bounds phải là south,west,north,east");
  const [south,west,north,east]=pieces.map(Number);
  if(![south,west,north,east].every(Number.isFinite)||south < -90||north>90||west < -180||east>180||south>=north||west>=east)bad("bounds không hợp lệ");
  return {south,west,north,east};
}
function optionalId(p:URLSearchParams,key:string){const raw=p.get(key);return raw===null?undefined:id(raw);}
export async function mapFilters(tx:Prisma.TransactionClient,actor:Actor,p:URLSearchParams,defaultStatus?:IssueStatus){
  const rawScope=p.get("scope")??(actor.role==="REPORTER"?"related":"work");
  if(rawScope!=="work"&&rawScope!=="related"&&rawScope!=="nearby")bad("scope không hợp lệ");const scope=rawScope;
  const buildingId=optionalId(p,"buildingId"),floorId=optionalId(p,"floorId"),areaId=optionalId(p,"areaId");
  const kind=p.get("kind");if(kind!==null&&kind!=="INDOOR"&&kind!=="OUTDOOR")bad("kind không hợp lệ");
  if((floorId&&!buildingId)||(areaId&&!floorId)||(kind==="OUTDOOR"&&buildingId))bad("Cần chọn đúng tòa/tầng/khu vực");
  if(floorId&&!await tx.floor.findFirst({where:{id:floorId,buildingId},select:{id:true}}))bad("Tầng không thuộc tòa");
  if(areaId&&!await tx.area.findFirst({where:{id:areaId,floorId},select:{id:true}}))bad("Khu vực không thuộc tầng");
  if(buildingId&&!await tx.building.findUnique({where:{id:buildingId},select:{id:true}}))bad("Tòa không hợp lệ");
  const bounds=bbox(p.get("bounds")),outdoorDetail=p.get("outdoorDetail")?.trim();
  if(outdoorDetail!==undefined&&(!outdoorDetail||outdoorDetail.length>200||kind!=="OUTDOOR"))bad("outdoorDetail cần kind=OUTDOOR");
  if(scope==="nearby"&&!buildingId&&!(kind==="OUTDOOR"&&(outdoorDetail||bounds)))bad("Tra cứu gần cần tòa hoặc vùng ngoài trời cụ thể");
  if(scope==="nearby"&&bounds&&(bounds.north-bounds.south>.02||bounds.east-bounds.west>.02))bad("Vùng tra cứu gần quá rộng");
  const report:Prisma.ReportWhereInput={...(kind?{locationKind:kind}:{}),...(buildingId?{locationKind:"INDOOR",area:{id:areaId,floor:{id:floorId,buildingId}}}:{}),
    ...(outdoorDetail?{locationDetail:{equals:outdoorDetail,mode:"insensitive"}}:{})};
  if(bounds){const box={latitude:{gte:bounds.south,lte:bounds.north},longitude:{gte:bounds.west,lte:bounds.east}};
    report.OR=[{locationKind:"OUTDOOR",...box},{locationKind:"INDOOR",area:{floor:{building:box}}}];}
  const where:Prisma.IssueWhereInput={AND:[effectiveIssueScope(actor,scope,report),{originReport:report}]};const clauses=where.AND as Prisma.IssueWhereInput[];
  const status=p.get("status")??defaultStatus??null;if(status!==null&&status!=="all"){if(!issueStatuses.includes(status as IssueStatus))bad("status không hợp lệ");clauses.push({status:status as IssueStatus});}
  const priority=p.get("priority");if(priority!==null){if(priority!=="P0"&&priority!=="P1"&&priority!=="P2")bad("priority không hợp lệ");clauses.push({priority});}
  const category=p.get("categoryCode");if(category!==null){if(!category.trim()||category.length>100)bad("categoryCode không hợp lệ");clauses.push({OR:[{confirmedCategory:{code:category}},{confirmedCategoryId:null,originReport:{proposedCategory:{code:category}}}]});}
  const from=timestamp(p.get("from")),to=timestamp(p.get("to"));if(from&&to&&from>=to)bad("Khoảng thời gian không hợp lệ");if(from||to)clauses.push({createdAt:{gte:from,lt:to}});
  const q=p.get("q")?.trim();if(q&&q.length>200)bad("Tìm kiếm quá dài");
  if(q){
    // Parameterized literal substring. The server intersects matches with
    // the scoped effective query before returning ANY rows or counts.
    const matches=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Report" WHERE strpos(lower(unaccent(concat_ws(' ', description, "locationDetail", "locationSnapshot"->>'buildingCode', "locationSnapshot"->>'buildingNameVi', "locationSnapshot"->>'buildingNameEn', "locationSnapshot"->>'floorNameVi', "locationSnapshot"->>'floorNameEn', "locationSnapshot"->>'areaNameVi', "locationSnapshot"->>'areaNameEn'))), lower(unaccent(${q}))) > 0`;
    clauses.push({originReportId:{in:matches.map(x=>x.id)}});
  }
  const overdueOnly = p.get("overdue");
  if (overdueOnly !== null && overdueOnly !== "true") bad("Bộ lọc overdue không hợp lệ");
  const rawAsOf = p.get("asOf");
  const asOf = rawAsOf === null ? new Date() : workflowTimestamp(rawAsOf, "asOf");
  const overdue = { status: { not: "CLOSED" }, dueAt: { lt: asOf } } satisfies Prisma.IssueWhereInput;
  if (overdueOnly) clauses.push(overdue);
  return { scope, where, asOf, overdue };
}
const select={slaCycles:{orderBy:{cycleNo:"desc"},take:1,select:{startedAt:true}},id:true,status:true,priority:true,dueAt:true,createdAt:true,closedAt:true,reviewRequired:true,
  confirmedCategory:{select:{code:true}},originReport:{select:{description:true,locationKind:true,locationDetail:true,locationSnapshot:true,latitude:true,longitude:true,
    proposedCategory:{select:{code:true}},area:{select:{id:true,floor:{select:{id:true,building:{select:{id:true,code:true,latitude:true,longitude:true}}}}}}}}} satisfies Prisma.IssueSelect;
export async function issuePageWhere(tx: Prisma.TransactionClient, where: Prisma.IssueWhereInput, query: URLSearchParams, ascending = false) {
  const cursor = optionalId(query, "cursor");
  if (!cursor) return where;
  const pivot = await tx.issue.findFirst({ where: { AND: [where, { id: cursor }] }, select: { id: true, createdAt: true } });
  if (!pivot) bad("Con trỏ không hợp lệ trong bộ lọc hiện tại");
  return { AND: [where, { OR: [
    { createdAt: ascending ? { gt: pivot.createdAt } : { lt: pivot.createdAt } },
    { createdAt: pivot.createdAt, id: ascending ? { gt: pivot.id } : { lt: pivot.id } },
  ] }] } satisfies Prisma.IssueWhereInput;
}

export async function issueMap(actor:Actor,p:URLSearchParams,locale:"vi"|"en"){
  return getDb().$transaction(async tx=>{
    const {scope,where,asOf}=await mapFilters(tx,actor,p);
    const sort = p.get("sort") ?? "newest";
    if (sort !== "newest" && sort !== "oldest") bad("Thứ tự sắp xếp không hợp lệ");
    const ascending = sort === "oldest", order = ascending ? "asc" : "desc";
    const pageWhere=await issuePageWhere(tx,where,p,ascending);
    const [rows,total,areas,outdoorCount,unpinnedCount]=await Promise.all([
      tx.issue.findMany({where:pageWhere,select,orderBy:[{createdAt:order},{id:order}],take:pageSize+1}),tx.issue.count({where}),
      tx.report.groupBy({by:["areaId"],where:{locationKind:"INDOOR",issue:{is:where}},_count:{_all:true}}),
      tx.report.count({where:{locationKind:"OUTDOOR",issue:{is:where}}}),
      tx.report.count({where:{locationKind:"OUTDOOR",OR:[{latitude:null},{longitude:null}],issue:{is:where}}}),
    ]);
    const areaIds=areas.flatMap(a=>a.areaId?[a.areaId]:[]),locations=await tx.area.findMany({where:{id:{in:areaIds}},include:{floor:{include:{building:true}}}});
    type Group={buildingId:string;code:string;name:string;latitude:number|null;longitude:number|null;count:number;floors:{floorId:string;name:string;count:number}[]};
    const groups=new Map<string,Group>();const name=locale==="en"?"nameEn":"nameVi";
    for(const item of areas){const area=locations.find(a=>a.id===item.areaId);if(!area)continue;const {floor}=area,b=floor.building;
      const g=groups.get(b.id)??{buildingId:b.id,code:b.code,name:b[name],latitude:b.latitude,longitude:b.longitude,count:0,floors:[]};
      g.count+=item._count._all;const f=g.floors.find(f=>f.floorId===floor.id);if(f)f.count+=item._count._all;else g.floors.push({floorId:floor.id,name:floor[name],count:item._count._all});groups.set(b.id,g);}
    const follows=new Set((await tx.issueFollow.findMany({where:{userId:actor.id,issueId:{in:rows.map(r=>r.id)}},select:{issueId:true}})).map(f=>f.issueId));
    const items=rows.slice(0,pageSize).map(row=>{const r=row.originReport,b=r.area?.floor.building;
      return {issueId:row.id,status:row.status,priority:row.priority,categoryCode:row.confirmedCategory?.code??r.proposedCategory?.code??null,summary:r.description,
        locationLabel:locationLabel(r,locale),kind:r.locationKind,buildingId:b?.id??null,floorId:r.area?.floor.id??null,areaId:r.area?.id??null,
        latitude:r.locationKind==="INDOOR"?b?.latitude??null:r.latitude,longitude:r.locationKind==="INDOOR"?b?.longitude??null:r.longitude,
        coordinateKind:r.locationKind==="INDOOR"?(b?.latitude!=null?"BUILDING":"NONE"):(r.latitude!=null?"OUTDOOR_PIN":"NONE"),
        createdAt:row.createdAt,cycleStartedAt:row.slaCycles[0]?.startedAt??null,dueAt:row.dueAt,closedAt:row.closedAt,reviewRequired:row.reviewRequired,following:follows.has(row.id),
        ...(scope==="nearby"?{followToken:issueFollowToken(actor.id,row.id)}:{})};});
    return {scope,items,total,nextCursor:rows.length>pageSize?items.at(-1)!.issueId:null,buildings:[...groups.values()].sort((a,b)=>a.code.localeCompare(b.code)),outdoorCount,unpinnedCount,asOf};
  },{isolationLevel:"RepeatableRead"});
}
