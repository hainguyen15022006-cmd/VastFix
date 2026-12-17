import "server-only";
import type { NextRequest } from "next/server";
import { ApiError, uuid } from "./api";
import { getDb } from "./db";
import { locationLabel, pageSize, queueFilters } from "./workflow/queries";
import { closureEligibility, resolveIssueGroup } from "./cp3/participants";
import type { Prisma } from "../../database-starter/generated/prisma/client";

const issueSelect = { id: true, recurrenceOfIssueId: true, status: true, dueAt: true, reviewRequired: true,
  events: { orderBy: [{ occurredAt: "asc" }, { id: "asc" }], select: { id: true, eventType: true, occurredAt: true } },
} satisfies Prisma.IssueSelect;
const reportSelect = { id: true, description: true, submittedAt: true, locationKind: true, locationSnapshot: true, locationDetail: true,
  photos: { where: { storedAt: { not: null } }, select: { id: true } },
  issue: { select: { ...issueSelect, outgoingMerges: { where: { reversedAt: null }, take: 1, select: { target: { select: issueSelect } } } } },
} satisfies Prisma.ReportSelect;
type OwnReport = Prisma.ReportGetPayload<{ select: typeof reportSelect }>;
function project(report: OwnReport, locale: "vi" | "en") {
  const source = report.issue;
  if (!source) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy phiếu của báo cáo");
  const effective = source.outgoingMerges[0]?.target ?? source;
  return {
    id: report.id, description: report.description, locationLabel: locationLabel(report, locale), locationDetail: report.locationDetail, status: effective.status,
    updatedAt: effective.events.at(-1)?.occurredAt ?? report.submittedAt,
    version: effective.events.length, dueAt: effective.dueAt, merged: source.outgoingMerges.length > 0,
    reviewRequired: source.reviewRequired, photos: report.photos, returnReason: null,
    // Never forward staff notes, identities, material records or other reporters' descriptions.
    events: effective.events.map(e => ({ id: e.id, type: e.eventType, note: null, createdAt: e.occurredAt })),
    evidencePhotos: [] as { id: string }[],
  };
}

export async function myReports(request: NextRequest, userId: string, locale: "vi" | "en") {
  const { status, pagination } = queueFilters(request);
  const records = await getDb().report.findMany({
    where: { reporterId: userId, issue: { is: status ? { OR: [
      { status, outgoingMerges: { none: { reversedAt: null } } },
      { outgoingMerges: { some: { reversedAt: null, target: { status } } } },
    ] } : {} } },
    select: reportSelect, orderBy: [{ submittedAt: "desc" }, { id: "desc" }], ...pagination, take: pageSize + 1,
  });
  const items = records.slice(0, pageSize).map(r => {
    const p = project(r, locale);
    return { id: p.id, description: p.description, locationLabel: p.locationLabel, status: p.status, updatedAt: p.updatedAt };
  });
  return { items, nextCursor: records.length > pageSize ? items[pageSize - 1].id : null };
}

export async function myReport(id: string, userId: string, locale: "vi" | "en") {
  if (!uuid(id)) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy báo cáo");
  return getDb().$transaction(async tx => {
    const report = await tx.report.findFirst({ where: { id, reporterId: userId }, select: reportSelect });
    if (!report) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy báo cáo");
    const item = project(report, locale);
    const issueId = report.issue!.outgoingMerges[0]?.target.id ?? report.issue!.id;
    const group = await resolveIssueGroup(tx, report.issue!.id);
    const closure = group ? await closureEligibility(tx, group, userId) : { closeEventId: null, eligible: false, hasFeedback: false };
    item.evidencePhotos = await tx.photo.findMany({ where: { issueId, purpose: "WORK_EVIDENCE", storedAt: { not: null }, submissionEventId: { not: null } }, select: { id: true } });
    return { ...item, issueId: report.issue!.id, effectiveIssueId: issueId, recurrenceOfIssueId: report.issue!.recurrenceOfIssueId,
      closeEventId: closure.eligible ? closure.closeEventId : null, canGiveFeedback: closure.eligible && !closure.hasFeedback, hasFeedback: closure.hasFeedback };
  }, { isolationLevel: "RepeatableRead" });
}
