import type { NextRequest } from "next/server";
import { body, handle, json } from "@/lib/api";
import { requireSameOrigin } from "@/lib/cp3/http";
import { previewSlaDeadline } from "@/lib/cp4/sla-policies";
import { requireWorkflowRole } from "@/lib/workflow/http";

export function POST(request: NextRequest) {
  return handle(async requestId => {
    await requireWorkflowRole(request, "MANAGER");
    requireSameOrigin(request);
    return json({ ...await previewSlaDeadline(await body(request)), requestId });
  });
}
