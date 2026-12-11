import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { getDb } from "@/lib/db";
import { issueStatuses } from "@/lib/manager-issues";
import { requireWorkflowRole } from "@/lib/workflow/http";
import { managerIssueFilters } from "@/lib/workflow/queries";

export function GET(request: NextRequest) {
  return handle(async requestId => {
    await requireWorkflowRole(request, "MANAGER");
    const { where, overdue, asOf } = managerIssueFilters(request);
    const db = getDb();
    const byStatus = db.issue.groupBy({
      by: ["status"],
      orderBy: { status: "asc" },
      where,
      _count: { _all: true },
    });
    const overdueIssues = db.issue.count({ where: { AND: [where, overdue] } });
    const [groups, overdueCount] = await db.$transaction([byStatus, overdueIssues], {
      isolationLevel: "RepeatableRead",
    });

    const counts = new Map(groups.map(group => [group.status, group._count._all]));
    return json({
      asOf,
      total: groups.reduce((sum, group) => sum + group._count._all, 0),
      byStatus: Object.fromEntries(issueStatuses.map(status => [status, counts.get(status) ?? 0])),
      overdueCount,
      requestId,
    });
  });
}
