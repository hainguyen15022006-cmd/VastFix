import type { NextRequest } from "next/server";
import { body, handle, json } from "@/lib/api";
import { requireSameOrigin } from "@/lib/cp3/http";
import { latestSlaPolicy, saveProvisionalSlaPolicy } from "@/lib/cp4/sla-policies";
import { slaEnabled } from "@/lib/cp4/sla-workflow";
import { requireWorkflowRole } from "@/lib/workflow/http";

export function GET(request: NextRequest) {
  return handle(async requestId => {
    await requireWorkflowRole(request, "MANAGER");
    return json({ policy: await latestSlaPolicy(), automaticEnabled: slaEnabled(), requestId });
  });
}

export function POST(request: NextRequest) {
  return handle(async requestId => {
    const manager = await requireWorkflowRole(request, "MANAGER");
    requireSameOrigin(request);
    const policy = await saveProvisionalSlaPolicy(manager.id, await body(request));
    return json({ policy, requestId }, 201);
  });
}
