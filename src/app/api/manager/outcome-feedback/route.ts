import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { listOutcomeFeedback } from "@/lib/cp3/feedback";
import { requireWorkflowRole } from "@/lib/workflow/http";

export function GET(request: NextRequest) {
  return handle(async requestId => {
    await requireWorkflowRole(request, "MANAGER");
    return json({ ...await listOutcomeFeedback(request.nextUrl.searchParams), requestId });
  });
}
