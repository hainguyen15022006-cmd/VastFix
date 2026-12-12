import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { getDb } from "@/lib/db";
import { mapFilters } from "@/lib/cp4/map";
import { issueCounts } from "@/lib/cp4/statistics";
import { requireWorkflowRole } from "@/lib/workflow/http";

export function GET(request: NextRequest) {
  return handle(async requestId => {
    const manager = await requireWorkflowRole(request, "MANAGER");
    const overview = await getDb().$transaction(async tx => {
      const { where, overdue, asOf } = await mapFilters(tx, manager, request.nextUrl.searchParams);
      return { asOf, ...await issueCounts(tx, where, overdue) };
    }, { isolationLevel: "RepeatableRead" });
    return json({ ...overview, requestId });
  });
}
