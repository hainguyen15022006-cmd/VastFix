import type { NextRequest } from "next/server";
import { body, handle, json } from "@/lib/api";
import { reviewOutcomeFeedback } from "@/lib/cp3/feedback";
import { requireSameOrigin } from "@/lib/cp3/http";
import { requireWorkflowRole, type IssueContext } from "@/lib/workflow/http";

export function PATCH(request: NextRequest, context: IssueContext) {
  return handle(async requestId => {
    const manager = await requireWorkflowRole(request, "MANAGER");
    requireSameOrigin(request);
    const { id } = await context.params;
    return json({ item: await reviewOutcomeFeedback(manager.id, id, await body(request)), requestId });
  });
}
