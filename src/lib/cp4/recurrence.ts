import "server-only";
import { ApiError, uuid } from "@/lib/api";
import { collectIssueParticipants, closureEligibility, resolveIssueGroup } from "@/lib/cp3/participants";
import { lockIssues } from "@/lib/workflow/locks";
import type { Prisma,Role } from "../../../database-starter/generated/prisma/client";

export async function recurrenceParent(tx:Prisma.TransactionClient,actor:{id:string;role:Role},value:unknown,expectedCloseEventId?:unknown){
  if(!uuid(value))throw new ApiError(422,"INVALID_RECURRENCE","Mã phiếu tái phát không hợp lệ");
  if(expectedCloseEventId!==undefined&&expectedCloseEventId!==null&&!uuid(expectedCloseEventId))throw new ApiError(422,"INVALID_RECURRENCE","Mã lần đóng không hợp lệ");
  const anchor=value.toLowerCase(), initial=await resolveIssueGroup(tx,anchor);
  if(!initial)throw new ApiError(404,"NOT_FOUND","Không tìm thấy phiếu trước");
  await lockIssues(tx,[anchor,initial.effective.id]);const group=await resolveIssueGroup(tx,anchor);
  if(!group||group.effective.id!==initial.effective.id)throw new ApiError(409,"WORKFLOW_CONFLICT","Phiếu trước vừa thay đổi");
  const participants=await collectIssueParticipants(tx,group.issueIds),closed=await closureEligibility(tx,group,actor.id);
  if(actor.role!=="MANAGER"&&!(actor.role==="STAFF"&&group.effective.assigneeId===actor.id)&&!participants.some(p=>p.userId===actor.id)&&!closed.eligible)throw new ApiError(404,"NOT_FOUND","Không tìm thấy phiếu trước");
  if(group.effective.status!=="CLOSED"||!group.effective.closedAt)throw new ApiError(409,"WORKFLOW_CONFLICT","Chỉ liên kết tái phát với lần hỏng đã đóng");
  if(expectedCloseEventId!==undefined&&(typeof expectedCloseEventId==="string"?expectedCloseEventId.toLowerCase():null)!==group.effective.currentCloseEventId)throw new ApiError(409,"WORKFLOW_CONFLICT","Lần đóng trước vừa thay đổi, hãy tải lại");
  return {issueId:group.effective.id,closeEventId:group.effective.currentCloseEventId};
}
