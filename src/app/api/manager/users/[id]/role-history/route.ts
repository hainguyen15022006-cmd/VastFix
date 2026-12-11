import type { NextRequest } from "next/server";
import { handle,json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { roleHistory } from "@/lib/cp4/roles";
export function GET(request:NextRequest,context:{params:Promise<{id:string}>}){return handle(async requestId=>{const actor=await currentUser(request);const {id}=await context.params;return json({...await roleHistory(actor,id,request.nextUrl.searchParams.get("cursor")),requestId});});}
