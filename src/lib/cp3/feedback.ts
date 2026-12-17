import "server-only";
import { ApiError, uuid } from "@/lib/api";
import { getDb } from "@/lib/db";
import { isWriteConflict, lockIssues, touchIssue } from "@/lib/workflow/locks";
import type { Prisma } from "../../../database-starter/generated/prisma/client";
import { publishFeedbackNotices } from "./notifications";
import { requireClosureParticipant } from "./participants";

const pageSize = 25;
const feedbackFields = {
  id: true, closeEventId: true, outcome: true, note: true, createdAt: true, reviewedAt: true,
  reviewNote: true, reviewedByUserId: true,
  participant: { select: { closeEvent: { select: { issueId: true, occurredAt: true } } } },
} satisfies Prisma.OutcomeFeedbackSelect;

function feedbackItem(row: Prisma.OutcomeFeedbackGetPayload<{ select: typeof feedbackFields }>) {
  const { participant, ...feedback } = row;
  return { ...feedback, issueId: participant.closeEvent.issueId, closedAt: participant.closeEvent.occurredAt };
}

function feedbackMissing(): never {
  throw new ApiError(404, "NOT_FOUND", "Không tìm thấy phản hồi");
}

function feedbackConflict(): never {
  throw new ApiError(409, "FEEDBACK_CONFLICT", "Phản hồi đã thay đổi, hãy tải lại");
}

function feedbackId(value: unknown) {
  if (!uuid(value)) throw new ApiError(400, "BAD_REQUEST", "Mã phản hồi, phiếu hoặc lần đóng không hợp lệ");
  return value.toLowerCase();
}

function noteText(value: unknown, required: boolean) {
  if (value == null && !required) return null;
  if (typeof value !== "string" || value.length > 5000 || (required && !value.trim())) {
    throw new ApiError(400, "BAD_REQUEST", "Cần ghi chú hợp lệ, tối đa 5000 ký tự");
  }
  return value.trim() || null;
}

export async function submitOutcomeFeedback(userId: string, rawId: string, input: Record<string, unknown>) {
  const issueId = feedbackId(rawId);
  const closeEventId = feedbackId(input.closeEventId);
  const { outcome } = input;
  if ((outcome !== "SATISFIED" && outcome !== "UNSATISFACTORY") ||
      Object.keys(input).some(field => !["outcome", "closeEventId", "note"].includes(field))) {
    throw new ApiError(400, "BAD_REQUEST", "Nội dung phản hồi không hợp lệ");
  }
  const note = noteText(input.note, outcome === "UNSATISFACTORY");
  try {
    return await getDb().$transaction(async tx => {
      await lockIssues(tx, [issueId]);
      await requireClosureParticipant(tx, issueId, userId, closeEventId);
      const existing = await tx.outcomeFeedback.findUnique({
        where: { closeEventId_userId: { closeEventId, userId } }, select: feedbackFields,
      });
      if (existing) {
        if (existing.outcome !== outcome || existing.note !== note) feedbackConflict();
        return { item: feedbackItem(existing), created: false };
      }
      const created = await tx.outcomeFeedback.create({
        data: { closeEventId, userId, outcome, note }, select: feedbackFields,
      });
      if (outcome === "UNSATISFACTORY") await publishFeedbackNotices(tx, issueId, created.id);
      await touchIssue(tx, issueId);
      return { item: feedbackItem(created), created: true };
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (isWriteConflict(error) || (error && typeof error === "object" && "code" in error && error.code === "P2002")) feedbackConflict();
    throw error;
  }
}

export async function ownOutcomeFeedback(userId: string, rawId: string, rawCloseEventId: string | null) {
  const issueId = feedbackId(rawId);
  const closeEventId = feedbackId(rawCloseEventId);
  const row = await getDb().outcomeFeedback.findFirst({
    where: { userId, closeEventId, participant: { closeEvent: { issueId } } }, select: feedbackFields,
  });
  if (!row) feedbackMissing();
  const { reviewNote: _note, reviewedByUserId: _reviewer, ...item } = feedbackItem(row);
  return item;
}

export async function listOutcomeFeedback(query: URLSearchParams) {
  const reviewed = query.get("reviewed");
  if (reviewed !== null && reviewed !== "true" && reviewed !== "false") {
    throw new ApiError(400, "BAD_REQUEST", "Bộ lọc reviewed không hợp lệ");
  }
  const cursor = query.get("cursor");
  if (cursor !== null && !uuid(cursor)) throw new ApiError(400, "BAD_REQUEST", "Con trỏ không hợp lệ");
  const where = { reviewedAt: reviewed === null ? undefined : reviewed === "true" ? { not: null } : null };
  return getDb().$transaction(async tx => {
    if (cursor && !await tx.outcomeFeedback.findFirst({ where: { ...where, id: cursor }, select: { id: true } })) {
      throw new ApiError(400, "BAD_REQUEST", "Con trỏ không hợp lệ trong bộ lọc");
    }
    const rows = await tx.outcomeFeedback.findMany({
      where, select: feedbackFields, take: pageSize + 1, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const items = rows.slice(0, pageSize).map(feedbackItem);
    return { items, nextCursor: rows.length > pageSize ? items.at(-1)!.id : null };
  }, { isolationLevel: "RepeatableRead" });
}

export async function getOutcomeFeedback(rawId: string) {
  const row = await getDb().outcomeFeedback.findUnique({ where: { id: feedbackId(rawId) }, select: feedbackFields });
  if (!row) feedbackMissing();
  return feedbackItem(row);
}

export async function reviewOutcomeFeedback(reviewerId: string, rawId: string, input: Record<string, unknown>) {
  const id = feedbackId(rawId);
  if (Object.keys(input).some(field => field !== "reviewNote")) {
    throw new ApiError(400, "BAD_REQUEST", "Nội dung ghi nhận không hợp lệ");
  }
  const reviewNote = noteText(input.reviewNote, true);
  return getDb().$transaction(async tx => {
    const updated = await tx.outcomeFeedback.updateMany({
      where: { id, reviewedAt: null }, data: { reviewedAt: new Date(), reviewedByUserId: reviewerId, reviewNote },
    });
    const row = await tx.outcomeFeedback.findUnique({ where: { id }, select: feedbackFields });
    if (!row) feedbackMissing();
    if (!updated.count && (row.reviewNote !== reviewNote || row.reviewedByUserId !== reviewerId)) feedbackConflict();
    return feedbackItem(row);
  });
}
