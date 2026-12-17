import "server-only";
import { issueStatuses } from "@/lib/manager-issues";
import type { Prisma } from "../../../database-starter/generated/prisma/client";

export async function issueCounts(tx: Prisma.TransactionClient, where: Prisma.IssueWhereInput, overdue: Prisma.IssueWhereInput) {
  const statusQuery = tx.issue.groupBy({
    by: ["status"], where, orderBy: { status: "asc" }, _count: { _all: true },
  });
  const [groups, overdueCount] = await Promise.all([
    statusQuery, tx.issue.count({ where: { AND: [where, overdue] } }),
  ]);
  const counts = new Map(groups.map(group => [group.status, group._count._all]));
  return {
    total: groups.reduce((sum, group) => sum + group._count._all, 0),
    byStatus: Object.fromEntries(issueStatuses.map(status => [status, counts.get(status) ?? 0])),
    overdueCount,
  };
}

export async function issueStatistics(tx: Prisma.TransactionClient, where: Prisma.IssueWhereInput, overdue: Prisma.IssueWhereInput, asOf: Date) {
  const confirmedQuery = tx.issue.groupBy({
    by: ["confirmedCategoryId"], orderBy: { confirmedCategoryId: "asc" },
    where: { AND: [where, { confirmedCategoryId: { not: null } }] }, _count: { _all: true },
  });
  const proposedQuery = tx.report.groupBy({
    by: ["proposedCategoryId"], orderBy: { proposedCategoryId: "asc" },
    where: { issue: { is: { AND: [where, { confirmedCategoryId: null }] } } }, _count: { _all: true },
  });
  const areaQuery = tx.report.groupBy({
    by: ["areaId"], orderBy: { areaId: "asc" },
    where: { issue: { is: where } }, _count: { _all: true },
  });
  const [counts, confirmed, proposed, areaCounts, recurrenceCount, processing] = await Promise.all([
    issueCounts(tx, where, overdue), confirmedQuery, proposedQuery, areaQuery,
    tx.issue.count({ where: { AND: [where, { recurrenceOfIssueId: { not: null } }] } }),
    processingStatistics(tx, where, asOf),
  ]);
  const categoryCounts = new Map<string | null, number>();
  for (const row of confirmed) categoryCounts.set(row.confirmedCategoryId, row._count._all);
  for (const row of proposed) {
    categoryCounts.set(row.proposedCategoryId, (categoryCounts.get(row.proposedCategoryId) ?? 0) + row._count._all);
  }
  const [categories, areas] = await Promise.all([
    tx.category.findMany({ where: { id: { in: [...categoryCounts.keys()].filter(id => id !== null) } },
      select: { id: true, code: true } }),
    tx.area.findMany({ where: { id: { in: areaCounts.flatMap(row => row.areaId ? [row.areaId] : []) } },
      select: { id: true, floor: { select: { building: { select: { id: true, code: true } } } } } }),
  ]);
  const byCategory: { categoryCode: string | null; count: number }[] = categories
    .map(category => ({ categoryCode: category.code, count: categoryCounts.get(category.id) ?? 0 }))
    .sort((a, b) => a.categoryCode.localeCompare(b.categoryCode));
  if (categoryCounts.has(null)) byCategory.push({ categoryCode: null, count: categoryCounts.get(null)! });

  const areaBuildings = new Map(areas.map(area => [area.id, area.floor.building]));
  const buildingCounts = new Map<string, { buildingId: string; buildingCode: string; count: number }>();
  let withoutBuilding = 0;
  for (const row of areaCounts) {
    const building = row.areaId ? areaBuildings.get(row.areaId) : undefined;
    if (!building) {
      withoutBuilding += row._count._all;
      continue;
    }
    const count = (buildingCounts.get(building.id)?.count ?? 0) + row._count._all;
    buildingCounts.set(building.id, { buildingId: building.id, buildingCode: building.code, count });
  }
  const byBuilding = [...buildingCounts.values()].sort((a, b) => a.buildingCode.localeCompare(b.buildingCode));
  return { ...counts, byCategory, byBuilding, withoutBuilding, recurrenceCount, processing };
}

async function processingStatistics(tx: Prisma.TransactionClient, where: Prisma.IssueWhereInput, asOf: Date) {
  const closed = { endedAt: { lte: asOf } };
  const issues = await tx.issue.findMany({ where: { AND: [where, { slaCycles: { some: closed } }] }, select: {
    slaCycles: { where: closed, select: { startedAt: true, endedAt: true } },
    events: { where: { eventType: "ISSUE_CLOSED", occurredAt: { lte: asOf } }, select: { occurredAt: true } },
  } });
  let completedCycles = 0;
  let duration = 0;
  for (const issue of issues) {
    const closureTimes = new Set(issue.events.map(event => event.occurredAt.getTime()));
    for (const cycle of issue.slaCycles) {
      if (!cycle.endedAt || !closureTimes.has(cycle.endedAt.getTime())) continue;
      duration += cycle.endedAt.getTime() - cycle.startedAt.getTime();
      completedCycles++;
    }
  }
  return { completedCycles, averageMinutes: completedCycles ? duration / (completedCycles * 60_000) : null };
}
