import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { requestLocale } from "@/lib/request-locale";
import { myReport } from "@/lib/my-reports";
export function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async requestId => {
    const user = await currentUser(request);
    const { id } = await context.params;
    return json({ item: await myReport(id, user.id, requestLocale(request, user.locale)), requestId });
  });
}
