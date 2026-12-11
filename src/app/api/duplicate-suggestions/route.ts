import type { NextRequest } from "next/server";
import { body, handle, isRecord, json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { positiveSetting, prepareCandidates } from "@/lib/duplicate-candidates";
import { getDb } from "@/lib/db";
import { requireSameOrigin } from "@/lib/cp3/http";
import { issueFollowToken } from "@/lib/cp3/follow-token";
import { requestLocale } from "@/lib/request-locale";

const reasons=new Set(["SAME_BUILDING","SAME_FLOOR","SAME_AREA","SIMILAR_DESCRIPTION","SAME_CATEGORY","RECENT_REPORT"]);
export function POST(request:NextRequest){
  return handle(async requestId=>{
    requireSameOrigin(request);const user=await currentUser(request);
    const multi=process.env.VASTFIX_DUPLICATE_MODE==="multisource";
    const {query,candidates,queryTime}=await prepareCandidates(await body(request),requestLocale(request,user.locale),multi);
    if(!candidates.length)return json({requestId,aiStatus:"ok",suggestions:[]});
    const byId=new Map(candidates.map(c=>[c.wire.report_id,c]));
    try{
      const url=new URL(multi?"/v2/duplicates":"/duplicates",process.env.FASTAPI_BASE_URL||"http://127.0.0.1:8000");
      const response=await fetch(url,{method:"POST",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(positiveSetting(process.env.DUPLICATE_TIMEOUT_MS,5000)),body:JSON.stringify({request_id:requestId,query_time:queryTime.toISOString(),query,candidates:candidates.map(c=>c.wire),limit:5})});
      if(!response.ok)throw new Error("upstream-http");const result:unknown=await response.json();
      if(!isRecord(result)||result.request_id!==requestId||typeof result.model_version!=="string"||!result.model_version.trim()||!Array.isArray(result.suggestions))throw new Error("upstream-schema");
      const scored:{match:typeof candidates[number];score:number;reasonCodes:string[]}[]=[];
      for(const item of result.suggestions){
        if(!isRecord(item)||typeof item.report_id!=="string")throw new Error("upstream-item");
        const match=byId.get(item.report_id);if(!match){console.warn("Unknown AI candidate",requestId);continue;}
        if((multi&&item.issue_id!==match.wire.issue_id)||typeof item.score!=="number"||!Number.isFinite(item.score)||item.score<0||item.score>1||!Array.isArray(item.reason_codes)||!item.reason_codes.every(r=>typeof r==="string"&&reasons.has(r)))throw new Error("upstream-item");
        scored.push({match,score:item.score,reasonCodes:item.reason_codes});
      }
      // Graph/status may change while AI is running. Fail closed for a stale
      // source, and never issue a follow capability for an old merge mapping.
      const anchors=await getDb().issue.findMany({where:{id:{in:scored.map(x=>x.match.anchorIssueId)}},select:{id:true,status:true,outgoingMerges:{where:{reversedAt:null},select:{target:{select:{id:true,status:true}}}}}});
      const current=new Map(anchors.map(a=>[a.id,a.outgoingMerges[0]?.target??a]));
      const follows=new Set((await getDb().issueFollow.findMany({where:{userId:user.id,issueId:{in:scored.map(x=>x.match.anchorIssueId)}},select:{issueId:true}})).map(f=>f.issueId));
      const seen=new Set<string>(),suggestions=[];
      for(const {match,score,reasonCodes} of scored.sort((a,b)=>b.score-a.score||a.match.wire.report_id.localeCompare(b.match.wire.report_id))){
        const effective=current.get(match.anchorIssueId);
        if(!effective||effective.id!==match.wire.issue_id||effective.status==="CLOSED"||seen.has(effective.id))continue;
        seen.add(effective.id);suggestions.push({reportId:match.wire.report_id,issueId:match.anchorIssueId,...(multi?{effectiveIssueId:effective.id}:{}),score,reasonCodes,
          following:follows.has(match.anchorIssueId),followToken:issueFollowToken(user.id,match.anchorIssueId,effective.id),summary:match.wire.description,locationLabel:match.label,createdAt:match.wire.created_at});
        if(suggestions.length===5)break;
      }
      return json({requestId,aiStatus:"ok",suggestions});
    }catch(error){console.warn("Duplicate ranking unavailable",requestId,error instanceof Error?error.name:"Error");return json({requestId,aiStatus:"unavailable",suggestions:[]});}
  });
}
