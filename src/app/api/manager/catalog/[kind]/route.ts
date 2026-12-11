import type { NextRequest } from "next/server";
import { body, handle, json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { requireSameOrigin } from "@/lib/cp3/http";
import { catalogKind, catalogList, createCatalog } from "@/lib/cp4/catalog";
type Context={params:Promise<{kind:string}>};
export function GET(request:NextRequest,context:Context){return handle(async requestId=>{const actor=await currentUser(request);const {kind}=await context.params;return json({items:await catalogList(actor,catalogKind(kind),request.nextUrl.searchParams.get("parentId")),requestId});});}
export function POST(request:NextRequest,context:Context){return handle(async requestId=>{requireSameOrigin(request);const actor=await currentUser(request);const {kind}=await context.params;return json({item:await createCatalog(actor,catalogKind(kind),await body(request)),requestId},201);});}
