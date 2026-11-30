import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { requestLocale } from "@/lib/request-locale";
import { myReports } from "@/lib/my-reports";
export function GET(request: NextRequest) {
  return handle(async requestId => {
    const user = await currentUser(request);
    return json({ ...await myReports(request, user.id, requestLocale(request, user.locale)), requestId });
  });
}
