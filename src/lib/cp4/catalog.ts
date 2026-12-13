import "server-only";
import { getDb } from "@/lib/db";
import { ApiError } from "@/lib/api";
import { Prisma, type Role } from "../../../database-starter/generated/prisma/client";
import { bad, conflict, coordinatePair, fields, id, integer, missing, text, writeError } from "./validation";

export const kinds = ["buildings", "floors", "areas", "categories"] as const;
export type CatalogKind = typeof kinds[number];
type Actor = { id: string; role: Role };
export function catalogKind(value: string) { const kind=kinds.find(k=>k===value); if(!kind) missing(); return kind; }
async function requireManager(tx: Prisma.TransactionClient, actor: Actor) {
  if(actor.role !== "MANAGER" || !await tx.user.findFirst({where:{id:actor.id,role:"MANAGER",emailVerified:true},select:{id:true}})) throw new ApiError(403,"FORBIDDEN","Cần quản lý đã xác minh");
}
export async function catalogList(actor: Actor, kind: CatalogKind, parent: string|null) {
  const parentId=parent===null?undefined:id(parent); if(parentId && (kind==="buildings"||kind==="categories")) bad("Danh mục không có cha");
  return getDb().$transaction(async tx=>{await requireManager(tx,actor);
    const orderBy=[{sortOrder:"asc"},{code:"asc"},{id:"asc"}] as const;
    switch(kind){
      case "buildings": return tx.building.findMany({orderBy:[...orderBy]});
      case "floors": return tx.floor.findMany({where:{buildingId:parentId},orderBy:[...orderBy]});
      case "areas": return tx.area.findMany({where:{floorId:parentId},orderBy:[...orderBy]});
      case "categories": return tx.category.findMany({orderBy:[...orderBy]});
    }
  },{isolationLevel:"RepeatableRead"});
}
async function find(tx: Prisma.TransactionClient, kind:CatalogKind, itemId:string){
  switch(kind){case "buildings":return tx.building.findUnique({where:{id:itemId}});case "floors":return tx.floor.findUnique({where:{id:itemId}});case "areas":return tx.area.findUnique({where:{id:itemId}});case "categories":return tx.category.findUnique({where:{id:itemId}});}
}
async function checkParent(tx:Prisma.TransactionClient,kind:CatalogKind,parentId:string,active:boolean){
  if(kind==="floors") {const p=await tx.building.findUnique({where:{id:parentId}});if(!p || (active&&!p.active)) bad("Tòa cha không hợp lệ hoặc ngừng sử dụng");}
  if(kind==="areas") {const p=await tx.floor.findUnique({where:{id:parentId},include:{building:true}});if(!p || (active&&(!p.active||!p.building.active))) bad("Tầng cha không hợp lệ hoặc ngừng sử dụng");}
}
function changes(input:Record<string,unknown>,kind:CatalogKind,creating:boolean){
  const common={...(creating||input.nameVi!==undefined?{nameVi:text(input.nameVi,"nameVi")}:{}),...(creating||input.nameEn!==undefined?{nameEn:text(input.nameEn,"nameEn")}:{}),
    ...(input.sortOrder!==undefined?{sortOrder:integer(input.sortOrder,"sortOrder",0,100000)}:{})};
  if(input.active!==undefined&&typeof input.active!=="boolean") bad("active phải là boolean");
  const active=typeof input.active==="boolean"?{active:input.active}:{};
  const coords=kind==="buildings"&&(input.latitude!==undefined||input.longitude!==undefined)?coordinatePair(input.latitude,input.longitude):{};
  return {...common,...active,...coords};
}
function jsonSnapshot(value:object):Prisma.InputJsonObject{return JSON.parse(JSON.stringify(value));}
export async function createCatalog(actor:Actor,kind:CatalogKind,input:Record<string,unknown>){
  fields(input,["code","nameVi","nameEn","sortOrder","active",...(kind==="buildings"?["latitude","longitude"]:[]),...(kind==="floors"||kind==="areas"?["parentId"]:[])]);
  const code=text(input.code,"code",60).toUpperCase();if(!/^[A-Z0-9][A-Z0-9_-]*$/.test(code)) bad("code không hợp lệ");
  const data={...changes(input,kind,true),code,nameVi:text(input.nameVi,"nameVi"),nameEn:text(input.nameEn,"nameEn")};
  const parentId=kind==="floors"||kind==="areas"?id(input.parentId):undefined;
  return getDb().$transaction(async tx=>{await requireManager(tx,actor);if(parentId)await checkParent(tx,kind,parentId,data.active!==false);
    // Serializable protects parent/child checks against concurrent writes.
    let item;
    switch(kind){case "buildings":item=await tx.building.create({data});break;case "floors":item=await tx.floor.create({data:{...data,buildingId:parentId!}});break;case "areas":item=await tx.area.create({data:{...data,floorId:parentId!}});break;case "categories":item=await tx.category.create({data});break;}
    await tx.catalogEvent.create({data:{actorUserId:actor.id,entityType:kind,entityId:item.id,action:"CREATE",after:jsonSnapshot(item)}});return item;
  },{isolationLevel:"Serializable"}).catch(writeError);
}
export async function updateCatalog(actor:Actor,kind:CatalogKind,itemId:string,input:Record<string,unknown>){
  fields(input,["expectedVersion","nameVi","nameEn","sortOrder","active",...(kind==="buildings"?["latitude","longitude"]:[])]);
  const expected=integer(input.expectedVersion,"expectedVersion"),patch=changes(input,kind,false); if(!Object.keys(patch).length) bad("Không có trường để cập nhật");
  return getDb().$transaction(async tx=>{await requireManager(tx,actor);const old=await find(tx,kind,id(itemId));if(!old) missing();if(old.version!==expected) conflict();
    const desiredActive=patch.active??old.active;
    if(desiredActive&&"buildingId" in old)await checkParent(tx,kind,id(old.buildingId),true);
    if(desiredActive&&"floorId" in old)await checkParent(tx,kind,id(old.floorId),true);
    if(!desiredActive&&kind==="buildings"&&await tx.floor.count({where:{buildingId:old.id,active:true}})) conflict("Ngừng sử dụng các tầng trước");
    if(!desiredActive&&kind==="floors"&&await tx.area.count({where:{floorId:old.id,active:true}})) conflict("Ngừng sử dụng các khu vực trước");
    const data={...patch,version:{increment:1}};let item;
    switch(kind){case "buildings":item=await tx.building.update({where:{id:old.id},data});break;case "floors":item=await tx.floor.update({where:{id:old.id},data});break;case "areas":item=await tx.area.update({where:{id:old.id},data});break;case "categories":item=await tx.category.update({where:{id:old.id},data});break;}
    await tx.catalogEvent.create({data:{actorUserId:actor.id,entityType:kind,entityId:old.id,action:"UPDATE",before:jsonSnapshot(old),after:jsonSnapshot(item)}});return item;
  },{isolationLevel:"Serializable"}).catch(writeError);
}
