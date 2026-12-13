import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { getOutcomeFeedback } from "@/lib/cp3/feedback";
import { requireWorkflowRole, type IssueContext } from "@/lib/workflow/http";

export function GET(request: NextRequest, context: IssueContext) {
  return handle(async requestId => {
    await requireWorkflowRole(request, "MANAGER");
    const { id } = await context.params;
    return json({ item: await getOutcomeFeedback(id), requestId });
  });
}
