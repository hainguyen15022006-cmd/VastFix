import type { NextRequest } from "next/server";
import { body, handle, json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { requireSameOrigin } from "@/lib/cp3/http";
import { catalogKind, updateCatalog } from "@/lib/cp4/catalog";
export function PATCH(request:NextRequest,context:{params:Promise<{kind:string;id:string}>}){return handle(async requestId=>{requireSameOrigin(request);const actor=await currentUser(request);const {kind,id}=await context.params;return json({item:await updateCatalog(actor,catalogKind(kind),id,await body(request)),requestId});});}
