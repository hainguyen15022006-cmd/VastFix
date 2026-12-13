import "server-only";
import { ApiError, uuid } from "@/lib/api";
import { getDb } from "@/lib/db";
import { isWriteConflict, lockIssues, touchIssue } from "@/lib/workflow/locks";
import { locationLabel } from "@/lib/workflow/queries";
import type { Prisma, Role } from "../../../database-starter/generated/prisma/client";
import { closureEligibility, resolveIssueGroup, type IssueGroup } from "./participants";
import { followTokenTarget } from "./follow-token";

type Actor = { id: string; role: Role };
const pageSize = 25;
function missing(): never { throw new ApiError(404, "NOT_FOUND", "Không tìm thấy sự cố"); }
function conflict(): never { throw new ApiError(409, "FOLLOW_CONFLICT", "Sự cố vừa thay đổi, hãy tải lại gợi ý hoặc danh sách"); }
function checkedId(id: string) { if (!uuid(id)) missing(); return id.toLowerCase(); }

async function access(tx: Prisma.TransactionClient, group: IssueGroup, actor: Actor) {
  const [own, follows, closure] = await Promise.all([
    tx.issue.findFirst({ where: { id: { in: group.issueIds }, originReport: { reporterId: actor.id } }, select: { id: true } }),
    tx.issueFollow.findMany({ where: { userId: actor.id, issueId: { in: group.issueIds } }, select: { issueId: true } }),
    closureEligibility(tx, group, actor.id),
  ]);
  const related = !!own || follows.length > 0 || actor.role === "MANAGER" ||
    (actor.role === "STAFF" && group.effective.assigneeId === actor.id);
  return { related, allowed: related || closure.eligible, following: follows.some(f => f.issueId === group.anchor.id), closure };
}

async function project(tx: Prisma.TransactionClient, group: IssueGroup, actor: Actor, locale: "vi" | "en") {
  const rights = await access(tx, group, actor);
  if (!rights.allowed) missing();
  const { anchor, effective } = group;
  return {
    issueId: anchor.id, effectiveIssueId: effective.id, merged: anchor.id !== effective.id, status: effective.status,
    // Return the selected anchor's original summary, just the effective status.
    summary: anchor.originReport.description, locationLabel: locationLabel(anchor.originReport, locale),
    categoryCode: effective.confirmedCategory?.code ?? effective.originReport.proposedCategory?.code ?? null,
    createdAt: anchor.createdAt, updatedAt: effective.events[0]?.occurredAt ?? effective.createdAt,
    dueAt: effective.dueAt, closedAt: effective.closedAt, following: rights.following,
    reviewRequired: anchor.reviewRequired, closeEventId: rights.closure.eligible ? rights.closure.closeEventId : null,
    canGiveFeedback: rights.closure.eligible && !rights.closure.hasFeedback, hasFeedback: rights.closure.hasFeedback,
  };
}

export async function changeFollow(actor: Actor, rawId: string, enabled: boolean, token: unknown, locale: "vi" | "en") {
  const id = checkedId(rawId);
  try {
    return await getDb().$transaction(async tx => {
      const initial = await resolveIssueGroup(tx, id);
      if (!initial) missing();
      await lockIssues(tx, [id, initial.effective.id]);
      const group = await resolveIssueGroup(tx, id);
      if (!group || group.effective.id !== initial.effective.id) conflict();
      const rights = await access(tx, group, actor);
      const grant = enabled ? followTokenTarget(token, actor.id, id) : null;
      // DELETE is idempotent and does not reveal whether an unrelated ID exists.
      if (!enabled) {
        if (rights.following) {
          await tx.issueFollow.deleteMany({ where: { userId: actor.id, issueId: id } });
          await touchIssue(tx, group.effective.id);
        }
        return { issueId: id, following: false };
      }
      if (!rights.related && !grant) missing();
      if (rights.following) return { issueId: id, following: true, item: await project(tx, group, actor, locale) };
      if (group.effective.status === "CLOSED" || (grant && !rights.related && group.effective.id !== grant)) conflict();
      await tx.issueFollow.create({ data: { userId: actor.id, issueId: id } });
      // Closing reads participants while holding this same effective row lock.
      // Touch without creating an event, so stale Serializable snapshots fail.
      await touchIssue(tx, group.effective.id);
      return { issueId: id, following: true, item: await project(tx, group, actor, locale) };
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (isWriteConflict(error) || (error && typeof error === "object" && "code" in error && error.code === "P2002")) conflict();
    throw error;
  }
}

export async function issueSummary(actor: Actor, rawId: string, locale: "vi" | "en") {
  return getDb().$transaction(async tx => {
    const group = await resolveIssueGroup(tx, checkedId(rawId));
    if (!group) missing();
    return project(tx, group, actor, locale);
  }, { isolationLevel: "RepeatableRead" });
}

export async function followedIssues(actor: Actor, cursor: string | null, locale: "vi" | "en") {
  if (cursor !== null && !uuid(cursor)) throw new ApiError(400, "BAD_REQUEST", "Con trỏ không hợp lệ");
  return getDb().$transaction(async tx => {
    const pivot = cursor ? await tx.issueFollow.findFirst({ where: { id: cursor, userId: actor.id }, select: { id: true, createdAt: true } }) : null;
    if (cursor && !pivot) throw new ApiError(400, "BAD_REQUEST", "Con trỏ không hợp lệ");
    const rows = await tx.issueFollow.findMany({ where: { userId: actor.id, ...(pivot ? { OR: [
      { createdAt: { lt: pivot.createdAt } }, { createdAt: pivot.createdAt, id: { lt: pivot.id } },
    ] } : {}) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: pageSize + 1 });
    const items = [];
    for (const row of rows.slice(0, pageSize)) {
      const group = await resolveIssueGroup(tx, row.issueId);
      if (!group) throw new Error("Missing follow anchor");
      items.push({ ...await project(tx, group, actor, locale), followedAt: row.createdAt });
    }
    return { items, nextCursor: rows.length > pageSize ? rows[pageSize - 1].id : null };
  }, { isolationLevel: "RepeatableRead" });
}
