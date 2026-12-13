import "server-only";
import { ApiError, uuid } from "@/lib/api";
import type { Prisma } from "../../../database-starter/generated/prisma/client";

export const groupSelect = {
  id: true, status: true, assigneeId: true, closedAt: true, currentCloseEventId: true, createdAt: true, dueAt: true,
  reviewRequired: true, confirmedCategory: { select: { code: true } },
  originReport: { select: { reporterId: true, description: true, locationKind: true, locationSnapshot: true,
    locationDetail: true, proposedCategory: { select: { code: true } } } },
  events: { orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: 1, select: { occurredAt: true } },
  incomingMerges: { where: { reversedAt: null }, select: { sourceIssueId: true } },
} satisfies Prisma.IssueSelect;

export async function resolveIssueGroup(tx: Prisma.TransactionClient, anchorId: string) {
  const anchor = await tx.issue.findUnique({ where: { id: anchorId }, select: {
    ...groupSelect, outgoingMerges: { where: { reversedAt: null }, select: { targetIssueId: true } },
  } });
  if (!anchor) return null;
  const targetId = anchor.outgoingMerges[0]?.targetIssueId;
  const effective = targetId ? await tx.issue.findUniqueOrThrow({ where: { id: targetId }, select: groupSelect }) : anchor;
  return { anchor, effective, issueIds: [effective.id, ...effective.incomingMerges.map(m => m.sourceIssueId)] };
}
export type IssueGroup = NonNullable<Awaited<ReturnType<typeof resolveIssueGroup>>>;

// Deduplication by user, while retaining origin anchors for reverse semantics.
// Caller uses the same transaction/Issue row locks as the workflow mutation.
export async function collectIssueParticipants(tx: Prisma.TransactionClient, issueIds: string[]) {
  const entries = new Map<string, Set<string>>();
  const add = (userId: string, issueId: string) => {
    const set = entries.get(userId) ?? new Set<string>(); set.add(issueId); entries.set(userId, set);
  };
  const [reporters, follows] = await Promise.all([
    tx.issue.findMany({ where: { id: { in: issueIds } }, select: { id: true, originReport: { select: { reporterId: true } } } }),
    tx.issueFollow.findMany({ where: { issueId: { in: issueIds } }, select: { issueId: true, userId: true } }),
  ]);
  for (const issue of reporters) add(issue.originReport.reporterId, issue.id);
  for (const follow of follows) add(follow.userId, follow.issueId);
  return [...entries.entries()].map(([userId, anchors]) => ({ userId, anchorIssueIds: [...anchors].sort() }));
}

// Called once inside close's Serializable transaction, after recording the
// ISSUE_CLOSED event and updating currentCloseEventId. No legacy backfill:
// membership at a pre-CP3 closure cannot be reconstructed reliably.
export async function captureClosureParticipants(tx: Prisma.TransactionClient, issueId: string, closeEventId: string) {
  const group = await resolveIssueGroup(tx, issueId);
  const event = await tx.issueEvent.findUnique({ where: { id: closeEventId }, select: { issueId: true, eventType: true } });
  if (!group || group.effective.id !== issueId || group.effective.status !== "CLOSED" ||
      group.effective.currentCloseEventId !== closeEventId || event?.issueId !== issueId || event.eventType !== "ISSUE_CLOSED") {
    throw new Error("Invalid closure snapshot context");
  }
  const existing = await tx.closureParticipant.count({ where: { closeEventId } });
  if (existing) return; // never re-snapshot after the close transaction
  await tx.closureParticipant.createMany({ data: (await collectIssueParticipants(tx, group.issueIds))
    .map(entry => ({ ...entry, closeEventId })) });
}

export async function closureEligibility(tx: Prisma.TransactionClient, group: IssueGroup, userId: string) {
  const id = group.effective.currentCloseEventId;
  if (group.effective.status !== "CLOSED" || !id) return { closeEventId: null, eligible: false, hasFeedback: false };
  const participant = await tx.closureParticipant.findUnique({ where: { closeEventId_userId: { closeEventId: id, userId } },
    select: { anchorIssueIds: true, feedback: { select: { id: true } } } });
  const eligible = !!participant?.anchorIssueIds.some(anchor => group.issueIds.includes(anchor));
  return { closeEventId: id, eligible, hasFeedback: eligible && !!participant?.feedback };
}

// Chúc's feedback write must hold the effective Issue lock and use a verified
// user ID, never a client-supplied actor. Keep submission in this transaction.
export async function requireClosureParticipant(tx: Prisma.TransactionClient, issueId: string, userId: string, closeEventId: string) {
  if (!uuid(issueId) || !uuid(closeEventId)) throw new ApiError(400, "BAD_REQUEST", "Mã phiếu hoặc lần đóng không hợp lệ");
  issueId = issueId.toLowerCase(); closeEventId = closeEventId.toLowerCase();
  const group = await resolveIssueGroup(tx, issueId);
  if (!group || group.effective.id !== issueId) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy phiếu");
  // Only someone in the requested closure snapshot can learn whether it is
  // stale. A detached source no longer qualifies via that old target.
  const prior = await tx.closureParticipant.findFirst({ where: { closeEventId, userId,
    closeEvent: { issueId, eventType: "ISSUE_CLOSED" } }, select: { anchorIssueIds: true } });
  if (!prior?.anchorIssueIds.some(anchor => group.issueIds.includes(anchor))) {
    throw new ApiError(404, "NOT_FOUND", "Không tìm thấy lần đóng được phép phản hồi");
  }
  const eligibility = await closureEligibility(tx, group, userId);
  if (eligibility.closeEventId !== closeEventId) throw new ApiError(409, "WORKFLOW_CONFLICT", "Lần đóng đã thay đổi, hãy tải lại");
  if (!eligibility.eligible) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy lần đóng được phép phản hồi");
  return eligibility;
}
