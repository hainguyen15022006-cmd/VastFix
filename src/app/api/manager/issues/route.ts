import type { NextRequest } from "next/server";
import { ApiError, handle, json } from "@/lib/api";
import { getDb } from "@/lib/db";
import { requestLocale } from "@/lib/request-locale";
import { requireWorkflowRole } from "@/lib/workflow/http";
import { locationLabel, pageSize } from "@/lib/workflow/queries";
import { issuePageWhere, mapFilters } from "@/lib/cp4/map";

export function GET(request: NextRequest) {
  return handle(async requestId => {
    const user = await requireWorkflowRole(request, "MANAGER");
    const locale = requestLocale(request, user.locale);
    const query = request.nextUrl.searchParams;
    const sort = query.get("sort") ?? "newest";
    if (sort !== "newest" && sort !== "oldest") throw new ApiError(400, "BAD_REQUEST", "Thứ tự sắp xếp không hợp lệ");
    const order = sort === "oldest" ? "asc" : "desc";
    const issues = await getDb().$transaction(async tx => {
      const { where } = await mapFilters(tx, user, query, "SUBMITTED");
      return tx.issue.findMany({
        where: await issuePageWhere(tx, where, query, sort === "oldest"),
        orderBy: [{ createdAt: order }, { id: order }],
        take: pageSize + 1, include: { originReport: true },
      });
    }, { isolationLevel: "RepeatableRead" });
    const items = issues.slice(0, pageSize).map(issue => ({
      issueId: issue.id, originReportId: issue.originReportId, summary: issue.originReport.description,
      locationLabel: locationLabel(issue.originReport, locale), status: issue.status, createdAt: issue.createdAt,
    }));
    return json({ items, nextCursor: issues.length > pageSize ? items[pageSize - 1].issueId : null, requestId });
  });
}
