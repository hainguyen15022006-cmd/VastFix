import "server-only";
import { ApiError } from "@/lib/api";
import { getDb } from "@/lib/db";
import type { Prisma, Role } from "../../../database-starter/generated/prisma/client";
import { bad, conflict, fields, id, integer, missing, text, writeError } from "./validation";

type Actor={id:string;role:Role};
const accountSelect={id:true,email:true,name:true,role:true,emailVerified:true,createdAt:true,_count:{select:{roleChanges:true}}} satisfies Prisma.UserSelect;
type Account=Prisma.UserGetPayload<{select:typeof accountSelect}>;
function dto(row:Account){const {_count,...rest}=row;return {...rest,version:_count.roleChanges};}
async function manager(tx:Prisma.TransactionClient,actor:Actor){if(actor.role!=="MANAGER"||!await tx.user.findFirst({where:{id:actor.id,role:"MANAGER",emailVerified:true},select:{id:true}}))throw new ApiError(403,"FORBIDDEN","Cần quản lý đã xác minh");}
const usth={email:{endsWith:"@usth.edu.vn",mode:"insensitive" as const}};
export async function listUsers(actor:Actor,q:string|null,cursor:string|null){
  const query=q?.trim()??"";if(query.length>200)bad("Tìm kiếm quá dài");const cursorId=cursor===null?undefined:id(cursor);
  return getDb().$transaction(async tx=>{await manager(tx,actor);const where:Prisma.UserWhereInput={...usth,...(query?{OR:[{email:{contains:query,mode:"insensitive"}},{name:{contains:query,mode:"insensitive"}}]}:{})};
    if(cursorId&&!await tx.user.findFirst({where:{...where,id:cursorId},select:{id:true}}))bad("Con trỏ không hợp lệ");
    const rows=await tx.user.findMany({where,select:accountSelect,orderBy:[{email:"asc"},{id:"asc"}],...(cursorId?{cursor:{id:cursorId},skip:1}:{}),take:26});
    return {items:rows.slice(0,25).map(dto),nextCursor:rows.length>25?rows[24].id:null};
  },{isolationLevel:"RepeatableRead"});
}
export async function changeRole(actor:Actor,subjectRaw:string,input:Record<string,unknown>){
  const subjectId=id(subjectRaw);fields(input,["role","expectedVersion","reason"]);
  const role=input.role;if(role!=="REPORTER"&&role!=="STAFF"&&role!=="MANAGER")bad("Vai không hợp lệ");
  const expected=integer(input.expectedVersion,"expectedVersion"),reason=text(input.reason,"reason",2000);
  return getDb().$transaction(async tx=>{
    // Same provisioning lock used by the operator/bootstrap scripts.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(732019)::text`;
    await manager(tx,actor);
    const subject=await tx.user.findFirst({where:{id:subjectId,...usth},select:accountSelect});if(!subject)missing();
    if(!subject.emailVerified)bad("Tài khoản chưa xác minh email");
    if(subject._count.roleChanges!==expected)conflict();if(subject.role===role)return dto(subject);
    if(subject.role==="MANAGER"&&role!=="MANAGER"){
      const others=await tx.user.count({where:{id:{not:subject.id},role:"MANAGER",emailVerified:true,...usth}});
      if(!others)throw new ApiError(409,"LAST_MANAGER","Không thể thu hồi vai quản lý cuối cùng");
    }
    if(subject.role==="STAFF"&&role!=="STAFF"&&await tx.issue.count({where:{assigneeId:subject.id,status:{not:"CLOSED"},outgoingMerges:{none:{reversedAt:null}}}}))throw new ApiError(409,"STAFF_OPEN_WORK","Cần bàn giao công việc đang mở trước khi đổi vai nhân viên");
    await tx.user.update({where:{id:subject.id},data:{role}});
    await tx.userRoleEvent.create({data:{subjectUserId:subject.id,actorUserId:actor.id,fromRole:subject.role,toRole:role,reason}});
    return dto(await tx.user.findUniqueOrThrow({where:{id:subject.id},select:accountSelect}));
  },{isolationLevel:"Serializable"}).catch(writeError);
}
export async function roleHistory(actor:Actor,subjectRaw:string,cursor:string|null){
  const subject=id(subjectRaw),cursorId=cursor===null?undefined:id(cursor);
  return getDb().$transaction(async tx=>{await manager(tx,actor);if(!await tx.user.findFirst({where:{id:subject,...usth},select:{id:true}}))missing();
    if(cursorId&&!await tx.userRoleEvent.findFirst({where:{id:cursorId,subjectUserId:subject},select:{id:true}}))bad("Con trỏ không hợp lệ");
    const rows=await tx.userRoleEvent.findMany({where:{subjectUserId:subject},orderBy:[{createdAt:"desc"},{id:"desc"}],...(cursorId?{cursor:{id:cursorId},skip:1}:{}),take:26,select:{id:true,fromRole:true,toRole:true,reason:true,actorUserId:true,createdAt:true}});
    return {items:rows.slice(0,25),nextCursor:rows.length>25?rows[24].id:null};
  },{isolationLevel:"RepeatableRead"});
}
