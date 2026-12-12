import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { listNotifications } from "@/lib/cp3/notifications";
import { currentUser } from "@/lib/current-user";

export function GET(request: NextRequest) {
  return handle(async requestId => {
    const user = await currentUser(request);
    const page = await listNotifications(user.id, request.nextUrl.searchParams.get("cursor"));
    return json({ ...page, requestId });
  });
}
