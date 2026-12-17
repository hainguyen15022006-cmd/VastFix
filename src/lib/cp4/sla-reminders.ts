import { Prisma, type PrismaClient } from "../../../database-starter/generated/prisma/client";
import { isWriteConflict, lockIssues } from "../workflow/locks";

const pageSize = 100;

export async function publishSlaReminders(db: PrismaClient, at: Date) {
  const result = { checked: 0, created: 0, conflicts: 0 };
  let cursor: string | undefined;
  for (;;) {
    const batch: { id: string }[] = await db.$queryRaw`
      SELECT i.id FROM "Issue" i
      JOIN "IssueSlaCycle" c ON c."issueId" = i.id AND c."endedAt" IS NULL
      JOIN LATERAL (SELECT d.id, d."policyId", d."dueAt" FROM "SlaDeadlineRevision" d
        WHERE d."cycleId" = c.id ORDER BY d.revision DESC LIMIT 1) d ON d."dueAt" = i."dueAt"
      JOIN "SlaPolicy" p ON p.id = d."policyId"
      WHERE i.status NOT IN ('CLOSED', 'SUBMITTED') AND NOT i."reviewRequired"
        AND NOT EXISTS (SELECT 1 FROM "IssueMerge" m WHERE m."sourceIssueId" = i.id AND m."reversedAt" IS NULL)
        AND i."dueAt" <= ${at}::timestamptz + p."nearDueMinutes" * interval '1 minute'
        ${cursor ? Prisma.sql`AND i.id > ${cursor}::uuid` : Prisma.empty}
        AND EXISTS (SELECT 1 FROM "User" u WHERE u."emailVerified"
          AND (u.role = 'MANAGER' OR (u.role = 'STAFF' AND u.id = i."assigneeId"))
          AND NOT EXISTS (SELECT 1 FROM "Notification" n WHERE n."recipientUserId" = u.id AND n."deadlineRevisionId" = d.id
            AND n.type::text = CASE WHEN i."dueAt" < ${at}::timestamptz THEN 'SLA_OVERDUE' ELSE 'SLA_NEAR_DUE' END))
      ORDER BY i.id LIMIT ${pageSize}`;
    for (const { id } of batch) {
      result.checked++;
      try {
        result.created += await db.$transaction(async tx => {
          await lockIssues(tx, [id]);
          const issue = await tx.issue.findFirst({
            where: { id, status: { notIn: ["CLOSED", "SUBMITTED"] }, reviewRequired: false,
              outgoingMerges: { none: { reversedAt: null } } },
            select: { dueAt: true, assigneeId: true, slaCycles: { where: { endedAt: null }, take: 1,
              select: { deadlines: { orderBy: { revision: "desc" }, take: 1, include: { policy: true } } } } },
          });
          const deadline = issue?.slaCycles[0]?.deadlines[0];
          if (!issue?.dueAt || !deadline?.policy || deadline.dueAt.getTime() !== issue.dueAt.getTime()) return 0;
          if (deadline.dueAt.getTime() - at.getTime() > deadline.policy.nearDueMinutes * 60_000) return 0;
          const type = deadline.dueAt < at ? "SLA_OVERDUE" : "SLA_NEAR_DUE";
          const users = await tx.user.findMany({ where: { emailVerified: true, OR: [
            { role: "MANAGER" }, ...(issue.assigneeId ? [{ id: issue.assigneeId, role: "STAFF" as const }] : []),
          ] }, select: { id: true } });
          const { count } = await tx.notification.createMany({ skipDuplicates: true, data: users.map(user => ({
            recipientUserId: user.id, issueId: id, type, deadlineRevisionId: deadline.id,
            payload: { issueId: id, dueAt: deadline.dueAt.toISOString() },
          })) });
          return count;
        }, { isolationLevel: "Serializable" });
      } catch (error) {
        if (!isWriteConflict(error)) throw error;
        result.conflicts++; // A later scan rechecks the current cycle and assignment.
      }
    }
    if (batch.length < pageSize) return result;
    cursor = batch.at(-1)!.id;
  }
}
