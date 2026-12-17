import type { NextRequest } from "next/server";
import { handle,json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { listUsers } from "@/lib/cp4/roles";
export function GET(request:NextRequest){return handle(async requestId=>{const actor=await currentUser(request);const p=request.nextUrl.searchParams;return json({...await listUsers(actor,p.get("q"),p.get("cursor")),requestId});});}
