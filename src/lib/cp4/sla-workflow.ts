import "server-only";
import { ApiError } from "@/lib/api";
import { requiredText, workflowTimestamp } from "@/lib/workflow/inputs";
import type { Prisma, Priority, SlaPolicy } from "../../../database-starter/generated/prisma/client";
import { calculateSlaDeadline, parseSlaCalendar } from "./sla-calendar";

export function slaEnabled() {
  return process.env.VASTFIX_CP4_SLA === "1";
}

export function activeSlaPolicy(tx: Prisma.TransactionClient) {
  return slaEnabled() ? tx.slaPolicy.findFirst({ orderBy: { revision: "desc" } }) : null;
}

export function endSlaCycle(tx: Prisma.TransactionClient, issueId: string, at: Date) {
  return tx.issueSlaCycle.updateMany({ where: { issueId, endedAt: null }, data: { endedAt: at } });
}

export function slaPriority(value: unknown): Priority {
  if (value === "P0" || value === "P1" || value === "P2") return value;
  throw new ApiError(400, "BAD_REQUEST", "Mức ưu tiên không hợp lệ");
}

type Change = {
  issueId: string;
  actorId: string;
  at: Date;
  priority: Priority;
  action: "ACCEPTED" | "REOPENED" | "REVIEWED_AFTER_UNMERGE" | "PRIORITY" | "OVERRIDE";
  input: Record<string, unknown>;
  currentDueAt: Date | null;
  currentPriority?: Priority | null;
};

async function legacyStart(tx: Prisma.TransactionClient, issueId: string, fallback: Date) {
  const boundary = await tx.issueEvent.findFirst({
    where: { issueId, eventType: { in: ["ISSUE_REOPENED", "ISSUE_REVIEWED_AFTER_UNMERGE"] } },
    orderBy: { occurredAt: "desc" }, select: { occurredAt: true },
  });
  if (boundary) return boundary.occurredAt;
  const accepted = await tx.issueEvent.findFirst({
    where: { issueId, eventType: "ISSUE_TRIAGED" }, orderBy: { occurredAt: "asc" }, select: { occurredAt: true },
  });
  return accepted?.occurredAt ?? fallback;
}

function deadlineAt(start: Date, priority: Priority, policy: SlaPolicy) {
  return calculateSlaDeadline(start, priority, { ...policy, calendar: parseSlaCalendar(policy.calendar) });
}

// Call under the same Issue lock/transaction as the workflow update and audit event.
export async function changeSlaDeadline(tx: Prisma.TransactionClient, change: Change) {
  const { issueId, actorId, at, priority, action, input, currentDueAt } = change;
  let cycle = await tx.issueSlaCycle.findFirst({
    where: { issueId, endedAt: null },
    include: { deadlines: { orderBy: { revision: "desc" }, take: 1, include: { policy: true } } },
  });
  const previous = cycle?.deadlines[0];
  const policy = previous?.policy ?? await activeSlaPolicy(tx);
  if (!policy) {
    if (action === "REOPENED") return { dueAt: currentDueAt, audit: {} };
    if (action === "PRIORITY" || action === "OVERRIDE") {
      throw new ApiError(409, "WORKFLOW_CONFLICT", "Cần bật SLA và lưu lịch trước khi sửa hạn hoặc ưu tiên");
    }
    return { dueAt: workflowTimestamp(input.dueAt, "dueAt"), audit: {} };
  }

  const manual = input.dueAt !== undefined;
  if (action === "OVERRIDE" && !manual) throw new ApiError(400, "BAD_REQUEST", "Cần chọn hạn mới");
  if (input.overrideReason !== undefined && !manual) throw new ApiError(400, "BAD_REQUEST", "Cần chọn hạn mới khi nhập lý do sửa hạn");
  // Re-triage can change only the category. It must preserve a prior explicit override.
  if (action === "ACCEPTED" && !manual && cycle && previous?.priority === priority) {
    return { dueAt: previous.dueAt, audit: { cycleNo: cycle.cycleNo, policyRevision: policy.revision, deadlineRevision: previous.revision } };
  }
  const overrideReason = manual ? requiredText(input.overrideReason ?? (action === "OVERRIDE" ? input.reason : undefined), "overrideReason").trim() : null;
  if (!cycle) {
    const last = await tx.issueSlaCycle.findFirst({ where: { issueId }, orderBy: { cycleNo: "desc" }, select: { cycleNo: true } });
    const adopting = action === "PRIORITY" || action === "OVERRIDE";
    const startedAt = adopting ? await legacyStart(tx, issueId, at) : at;
    cycle = await tx.issueSlaCycle.create({ data: {
      issueId, cycleNo: (last?.cycleNo ?? 0) + 1, startedAt, startReason: adopting ? "LEGACY_ADOPTED" : action,
    }, include: { deadlines: { orderBy: { revision: "desc" }, take: 1, include: { policy: true } } } });
  }
  const preserveLegacy = !previous && !!currentDueAt && ["PRIORITY", "OVERRIDE"].includes(action);
  if (preserveLegacy) {
    await tx.slaDeadlineRevision.create({ data: { cycleId: cycle.id, revision: 1, priority: change.currentPriority ?? priority, dueAt: currentDueAt!, source: "LEGACY_MANUAL" } });
  }
  const dueAt = manual ? workflowTimestamp(input.dueAt, "dueAt") : deadlineAt(cycle.startedAt, priority, policy);
  const revision = (previous?.revision ?? (preserveLegacy ? 1 : 0)) + 1;
  await tx.slaDeadlineRevision.create({ data: {
    cycleId: cycle.id, revision, policyId: policy.id, priority, dueAt,
    source: manual ? "MANUAL_OVERRIDE" : "CALCULATED", overrideReason, changedByUserId: actorId,
  } });
  return { dueAt, audit: { cycleNo: cycle.cycleNo, policyRevision: policy.revision, deadlineRevision: revision, overrideReason } };
}
