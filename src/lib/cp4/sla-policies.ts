import "server-only";
import { ApiError } from "@/lib/api";
import { getDb } from "@/lib/db";
import { workflowTimestamp } from "@/lib/workflow/inputs";
import { calculateSlaDeadline, parseSlaCalendar, SLA_TIME_ZONE } from "./sla-calendar";
import { bad, conflict, fields, integer, missing, text, writeError } from "./validation";

export async function latestSlaPolicy() {
  return getDb().slaPolicy.findFirst({ orderBy: { revision: "desc" } });
}

export async function saveProvisionalSlaPolicy(managerId: string, input: Record<string, unknown>) {
  fields(input, ["expectedRevision", "timeZone", "p0Minutes", "p1Minutes", "p2Minutes", "calendar", "nearDueMinutes", "reason"]);
  const revision = integer(input.expectedRevision, "expectedRevision", 0, 2147483646);
  if (input.timeZone !== SLA_TIME_ZONE) bad("Lịch VastFix dùng múi giờ Asia/Ho_Chi_Minh");
  const calendar = parseSlaCalendar(input.calendar);
  const data = {
    revision: revision + 1,
    timeZone: SLA_TIME_ZONE,
    p0Minutes: integer(input.p0Minutes, "p0Minutes", 1),
    p1Minutes: integer(input.p1Minutes, "p1Minutes", 1),
    p2Minutes: integer(input.p2Minutes, "p2Minutes", 1),
    nearDueMinutes: integer(input.nearDueMinutes, "nearDueMinutes", 1),
    reason: text(input.reason, "reason", 5000),
    provisional: true,
    createdByUserId: managerId,
    calendar,
  };
  try {
    return await getDb().$transaction(async tx => {
      const manager = await tx.user.findFirst({ where: { id: managerId, role: "MANAGER", emailVerified: true }, select: { id: true } });
      if (!manager) throw new ApiError(403, "FORBIDDEN", "Cần quản lý đã xác minh");
      const latest = await tx.slaPolicy.findFirst({ orderBy: { revision: "desc" }, select: { revision: true } });
      if ((latest?.revision ?? 0) !== revision) conflict("Lịch vừa thay đổi, hãy tải lại");
      return tx.slaPolicy.create({ data });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    writeError(error);
  }
}

export async function previewSlaDeadline(input: Record<string, unknown>) {
  fields(input, ["startedAt", "priority", "policyRevision"]);
  const startedAt = workflowTimestamp(input.startedAt, "startedAt");
  const { priority } = input;
  if (priority !== "P0" && priority !== "P1" && priority !== "P2") bad("priority không hợp lệ");
  const policy = input.policyRevision === undefined ? await latestSlaPolicy() : await getDb().slaPolicy.findUnique({
    where: { revision: integer(input.policyRevision, "policyRevision", 1) },
  });
  if (!policy) missing();
  if (policy.timeZone !== SLA_TIME_ZONE) bad("Múi giờ của lịch không khả dụng trong bản xem trước");
  const dueAt = calculateSlaDeadline(startedAt, priority, { ...policy, calendar: parseSlaCalendar(policy.calendar) });
  return { startedAt, priority, dueAt, policyRevision: policy.revision, timeZone: policy.timeZone, provisional: policy.provisional };
}
