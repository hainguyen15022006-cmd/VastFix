import assert from "node:assert/strict";
import { once } from "node:events";

export async function checkSlaWorkflow({ call, detail, act, make, outdoor, users, db, policyInput, pass, run, merge, reverse, upload }) {
  const fresh = async (description) => (await make("owner", description, outdoor())).issue.id;
  const issue = await fresh("SLA end-to-end fixture");
  const accept = (id, priority = "P0") => act("manager", id, "triage", { categoryCode: "ELECTRICAL", priority });
  await accept(issue);
  const accepted = await detail(issue);
  const startedAt = Date.parse(accepted.sla[0].startedAt);
  assert.equal(Date.parse(accepted.dueAt) - startedAt, 240 * 60000);
  assert.equal(accepted.sla[0].deadlines[0].policy.revision, 2);
  const acceptanceEvent = accepted.history.find(event => event.eventType === "ISSUE_TRIAGED");
  assert.equal(acceptanceEvent.details.cycleNo, "1");
  assert.equal(acceptanceEvent.details.policyRevision, "2");
  assert.equal(acceptanceEvent.details.deadlineRevision, "1");
  await act("manager", issue, "assign", { assigneeId: users.staff.id });
  await act("staff", issue, "start");
  assert.equal((await detail(issue)).dueAt, accepted.dueAt);

  const { policy } = await call("manager", "manager/sla/policy", { ...policyInput, expectedRevision: 2, p0Minutes: 300,
    reason: "Test new policy applies only to new cycles" }, 201);
  assert.equal(policy.revision, 3);
  assert.equal((await detail(issue)).dueAt, accepted.dueAt);
  const preview = await call("manager", "manager/sla/preview", { startedAt: accepted.sla[0].startedAt, priority: "P1", policyRevision: 2 });
  await act("manager", issue, "priority", { priority: "P1", reason: "Test recalculation" });
  const changed = await detail(issue);
  assert.equal(changed.dueAt, preview.dueAt);
  assert.equal(changed.sla[0].cycleNo, 1);
  assert.equal(changed.sla[0].deadlines.length, 2);
  assert.equal(changed.sla[0].deadlines[0].policy.revision, 2);
  await call("owner", `manager/issues/${issue}/override-deadline`, { expectedVersion: changed.version, dueAt: changed.dueAt, reason: "Denied" }, 403);
  await act("manager", issue, "override-deadline", { dueAt: changed.dueAt, reason: "  " }, 400);
  await call("manager", `manager/issues/${issue}/override-deadline`, { expectedVersion: changed.version - 1, dueAt: changed.dueAt, reason: "Stale" }, 409);
  pass("SLA accepts automatically, pins policy per cycle, recalculates from cycle start and enforces version/reason/role");

  const override = async (id, offset, reason) => act("manager", id, "override-deadline", { dueAt: new Date(Date.now() + offset).toISOString(), reason });
  await override(issue, 30 * 60000, "Near-due fixture");
  const upcoming = await detail(issue);
  assert.equal(upcoming.sla[0].deadlines[0].overrideReason, "Near-due fixture");
  assert.equal(upcoming.sla[0].deadlines[0].source, "MANUAL_OVERRIDE");
  const overrideEvent = upcoming.history.find(event => event.eventType === "ISSUE_DEADLINE_OVERRIDDEN");
  assert.equal(overrideEvent.details.policyRevision, "2");
  assert.equal(overrideEvent.details.deadlineRevision, "3");
  async function reminders() {
    const child = run(["--import", "tsx", "scripts/sla-reminders.ts", "--once"]);
    assert.equal((await once(child, "exit"))[0], 0);
  }
  async function counts(id) {
    return (await db.query(`SELECT type::text, count(*)::int FROM "Notification" WHERE "issueId"=$1 AND "deadlineRevisionId" IS NOT NULL GROUP BY type`, [id])).rows
      .reduce((all, row) => ({ ...all, [row.type]: row.count }), {});
  }
  async function recipients(id, type) {
    return (await db.query(`
      SELECT n."recipientUserId" AS recipient, n."deadlineRevisionId" AS "deadlineId",
             d.revision, c."cycleNo", n.payload
      FROM "Notification" n
      JOIN "SlaDeadlineRevision" d ON d.id = n."deadlineRevisionId"
      JOIN "IssueSlaCycle" c ON c.id = d."cycleId"
      WHERE n."issueId" = $1 AND n.type = $2 ORDER BY n."recipientUserId"
    `, [id, type])).rows;
  }
  async function expectRevision(type, revision, dueAt) {
    const notices = await recipients(issue, type);
    assert.deepEqual(notices.map(row => row.recipient), [users.manager.id, users.staff.id].sort());
    assert.equal(new Set(notices.map(row => row.deadlineId)).size, 1);
    for (const notice of notices) {
      assert.equal(notice.cycleNo, 1);
      assert.equal(notice.revision, revision);
      assert.deepEqual(notice.payload, { issueId: issue, dueAt });
    }
  }

  await Promise.all([reminders(), reminders()]);
  await reminders();
  assert.deepEqual(await counts(issue), { SLA_NEAR_DUE: 2 });
  await expectRevision("SLA_NEAR_DUE", 3, upcoming.dueAt);
  const notifications = await call("staff", "my/notifications");
  assert.ok(notifications.items.some(notice => notice.type === "SLA_NEAR_DUE" && notice.payload.issueId === issue));
  await override(issue, -60_000, "Overdue fixture");
  const overdue = await detail(issue);
  await reminders();
  await reminders();
  assert.deepEqual(await counts(issue), { SLA_NEAR_DUE: 2, SLA_OVERDUE: 2 });
  await expectRevision("SLA_OVERDUE", 4, overdue.dueAt);
  assert.ok(!(await call("owner", "my/notifications")).items.some(notice => notice.type.startsWith("SLA_")));

  const source = await fresh("SLA merge source fixture");
  await accept(source);
  await override(source, -60_000, "Merge source past due");
  const sourceBefore = await detail(source);
  const merged = await merge(source, issue);
  await reminders();
  assert.deepEqual(await counts(source), {});
  assert.equal((await detail(issue)).assigneeId, users.staff.id);
  assert.equal((await detail(issue)).status, "IN_PROGRESS");
  await reverse(source, issue, merged);
  await reminders();
  const reversed = await detail(source);
  assert.equal(reversed.reviewRequired, true);
  assert.deepEqual(await counts(source), {});
  assert.equal(reversed.dueAt, sourceBefore.dueAt);
  assert.ok(reversed.sla[0].endedAt);
  await call("manager", `manager/issues/${source}/review-after-unmerge`, { expectedVersion: reversed.version,
    categoryCode: "ELECTRICAL", priority: "P0", reason: "Resume restored source" });
  const resumed = await detail(source);
  assert.equal(resumed.sla[0].cycleNo, 2);
  assert.equal(resumed.sla[0].deadlines[0].policy.revision, 3);
  assert.equal(Date.parse(resumed.dueAt) - Date.parse(resumed.sla[0].startedAt), 300 * 60000);
  pass("SLA reminders are idempotent across workers, respect assignment and skip merged and unreviewed sources");

  const photoId = await upload("staff", "WORK_EVIDENCE", issue);
  await act("staff", issue, "submit", { completionNote: "SLA test fixture", evidencePhotoIds: [photoId] });
  await act("manager", issue, "close", { evidenceReviewed: true });
  const closed = await detail(issue);
  assert.equal(closed.sla[0].endedAt, closed.closedAt);
  await reminders();
  assert.deepEqual(await counts(issue), { SLA_NEAR_DUE: 2, SLA_OVERDUE: 2 });
  const metrics = await call("manager", "manager/metrics?q=SLA+end-to-end+fixture");
  assert.equal(metrics.processing.completedCycles, 1);
  assert.ok(metrics.processing.averageMinutes >= 0);
  await act("manager", issue, "reopen", { reason: "Test cycle after closure" });
  const reopened = await detail(issue);
  assert.equal(reopened.sla.length, 2);
  assert.equal(reopened.sla[0].cycleNo, 2);
  assert.equal(reopened.sla[0].deadlines[0].policy.revision, 3);
  assert.equal(reopened.priority, "P1");
  const reopenedPreview = await call("manager", "manager/sla/preview", { startedAt: reopened.sla[0].startedAt, priority: "P1", policyRevision: 3 });
  assert.equal(reopened.dueAt, reopenedPreview.dueAt);
  assert.deepEqual(reopened.sla[1], closed.sla[0]);
  const reopeningEvent = reopened.history.find(event => event.eventType === "ISSUE_REOPENED");
  assert.equal(reopeningEvent.details.cycleNo, "2");
  assert.equal(reopeningEvent.details.policyRevision, "3");
  assert.equal(reopeningEvent.details.deadlineRevision, "1");
  pass("SLA close records processing time; reopen starts a fresh cycle without changing previous deadlines");
  return { issue, source };
}
