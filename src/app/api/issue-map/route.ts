import type { NextRequest } from "next/server";
import { handle,json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { requestLocale } from "@/lib/request-locale";
import { issueMap } from "@/lib/cp4/map";
export function GET(request:NextRequest){return handle(async requestId=>{const actor=await currentUser(request);return json({...await issueMap(actor,request.nextUrl.searchParams,requestLocale(request,actor.locale)),requestId});});}
