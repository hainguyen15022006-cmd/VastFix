import type { NextRequest } from "next/server";
import { body,handle,json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { requireSameOrigin } from "@/lib/cp3/http";
import { changeRole } from "@/lib/cp4/roles";
export function PATCH(request:NextRequest,context:{params:Promise<{id:string}>}){return handle(async requestId=>{requireSameOrigin(request);const actor=await currentUser(request);const {id}=await context.params;return json({item:await changeRole(actor,id,await body(request)),requestId});});}
