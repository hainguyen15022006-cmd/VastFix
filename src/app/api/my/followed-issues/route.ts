import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { requestLocale } from "@/lib/request-locale";
import { followedIssues } from "@/lib/cp3/follows";
export function GET(request: NextRequest) {
  return handle(async requestId => {
    const actor = await currentUser(request);
    return json({ ...await followedIssues(actor, request.nextUrl.searchParams.get("cursor"), requestLocale(request, actor.locale)), requestId });
  });
}
