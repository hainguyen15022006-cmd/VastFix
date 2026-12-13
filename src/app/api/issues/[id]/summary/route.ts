import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { requestLocale } from "@/lib/request-locale";
import { issueSummary } from "@/lib/cp3/follows";
export function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handle(async requestId => {
    const actor = await currentUser(request);
    const { id } = await context.params;
    return json({ item: await issueSummary(actor, id, requestLocale(request, actor.locale)), requestId });
  });
}
