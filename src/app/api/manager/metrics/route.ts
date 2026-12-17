import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { getDb } from "@/lib/db";
import { mapFilters } from "@/lib/cp4/map";
import { issueStatistics } from "@/lib/cp4/statistics";
import { requireWorkflowRole } from "@/lib/workflow/http";

export function GET(request: NextRequest) {
  return handle(async requestId => {
    const manager = await requireWorkflowRole(request, "MANAGER");
    const result = await getDb().$transaction(async tx => {
      const { scope, where, overdue, asOf } = await mapFilters(tx, manager, request.nextUrl.searchParams);
      return { scope, asOf, ...await issueStatistics(tx, where, overdue, asOf) };
    }, { isolationLevel: "RepeatableRead" });
    return json({ ...result, requestId });
  });
}
