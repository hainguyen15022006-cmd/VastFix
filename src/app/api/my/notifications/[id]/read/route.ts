import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { requireSameOrigin } from "@/lib/cp3/http";
import { markNotificationRead } from "@/lib/cp3/notifications";
import { currentUser } from "@/lib/current-user";
import type { IssueContext } from "@/lib/workflow/http";

export function PATCH(request: NextRequest, context: IssueContext) {
  return handle(async requestId => {
    const user = await currentUser(request);
    requireSameOrigin(request);
    const { id } = await context.params;
    return json({ ...await markNotificationRead(user.id, id), requestId });
  });
}
