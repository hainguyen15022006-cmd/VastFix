import "server-only";
import { ApiError, uuid } from "@/lib/api";
import { getDb } from "@/lib/db";
import type { IssueStatus, Prisma } from "../../../database-starter/generated/prisma/client";
import { collectIssueParticipants } from "./participants";

const pageSize = 25;
const noticeFields = {
  id: true, issueId: true, type: true, payload: true, createdAt: true, readAt: true,
} satisfies Prisma.NotificationSelect;

export async function publishWorkflowNotices(
  tx: Prisma.TransactionClient,
  issue: { id: string; status: IssueStatus; assigneeId: string | null },
  event: { id: string; eventType: string },
  previousStatus: IssueStatus,
) {
  if (event.eventType === "ISSUE_ASSIGNED" && issue.assigneeId) {
    await tx.notification.createMany({ skipDuplicates: true, data: [{
      recipientUserId: issue.assigneeId, issueId: issue.id, type: "ISSUE_ASSIGNED", issueEventId: event.id,
      payload: { issueId: issue.id, status: issue.status },
    }] });
  }
  if (issue.status === previousStatus) return;

  const sources = await tx.issueMerge.findMany({
    where: { targetIssueId: issue.id, reversedAt: null }, select: { sourceIssueId: true },
    orderBy: { sourceIssueId: "asc" },
  });
  const issueIds = [issue.id, ...sources.map(source => source.sourceIssueId)];
  const participants = await collectIssueParticipants(tx, issueIds);
  const reports = await tx.issue.findMany({
    where: { id: { in: issueIds } },
    select: { id: true, originReportId: true, originReport: { select: { reporterId: true } } },
  });
  const reportsByIssue = new Map(reports.map(report => [report.id, report]));
  const data = participants.map(({ userId, anchorIssueIds }) => {
    // Prefer an owned report over a follow. Keep the anchor ID so the
    // destination can resolve scope again after a merge or reverse.
    const anchors = issueIds.filter(id => anchorIssueIds.includes(id));
    const owned = anchors.map(id => reportsByIssue.get(id)).find(report => report?.originReport.reporterId === userId);
    return {
      recipientUserId: userId, issueId: issue.id, type: "ISSUE_STATUS_CHANGED" as const, issueEventId: event.id,
      payload: { anchorIssueId: owned?.id ?? anchors[0], status: issue.status,
        ...(owned ? { reportId: owned.originReportId } : {}) },
    };
  });
  if (data.length) await tx.notification.createMany({ data, skipDuplicates: true });
}

export async function publishFeedbackNotices(tx: Prisma.TransactionClient, issueId: string, feedbackId: string) {
  const managers = await tx.user.findMany({ where: { role: "MANAGER", emailVerified: true }, select: { id: true } });
  if (!managers.length) return;
  await tx.notification.createMany({
    skipDuplicates: true,
    data: managers.map(manager => ({
      recipientUserId: manager.id, issueId, type: "OUTCOME_FEEDBACK_UNSATISFACTORY",
      feedbackId, payload: { feedbackId },
    })),
  });
}

export async function listNotifications(recipientUserId: string, cursor: string | null) {
  if (cursor !== null && !uuid(cursor)) throw new ApiError(400, "BAD_REQUEST", "Con trỏ không hợp lệ");
  const db = getDb();
  return db.$transaction(async tx => {
    const where = { recipientUserId };
    if (cursor && !await tx.notification.findFirst({ where: { ...where, id: cursor }, select: { id: true } })) {
      throw new ApiError(400, "BAD_REQUEST", "Con trỏ không hợp lệ");
    }
    const [rows, unreadCount] = await Promise.all([
      tx.notification.findMany({
        where, select: noticeFields, take: pageSize + 1,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
      tx.notification.count({ where: { ...where, readAt: null } }),
    ]);
    const items = rows.slice(0, pageSize);
    return { items, unreadCount, nextCursor: rows.length > pageSize ? items.at(-1)!.id : null };
  }, { isolationLevel: "RepeatableRead" });
}

export async function markNotificationRead(recipientUserId: string, id: string) {
  if (!uuid(id)) throw new ApiError(400, "BAD_REQUEST", "Mã thông báo không hợp lệ");
  return getDb().$transaction(async tx => {
    const where = { id, recipientUserId };
    await tx.notification.updateMany({ where: { ...where, readAt: null }, data: { readAt: new Date() } });
    const notice = await tx.notification.findFirst({ where, select: { id: true, readAt: true } });
    if (!notice) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy thông báo");
    return notice;
  });
}
