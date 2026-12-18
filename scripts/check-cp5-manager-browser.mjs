import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";

// SO1 runs on the temporary PostgreSQL and verified accounts of check-cp4-platform.
export async function checkCp5ManagerBrowser({ base, users, call, detail, act, make, upload, location, root, pass }) {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  const verify = expect.configure({ timeout: 15000 });
  const evidenceDir = join(root, "cp5-manager");
  await mkdir(evidenceDir, { recursive: true });
  const checks = [];
  function checked(message) { checks.push(message); pass(`CP5 SO1: ${message}`); }
  async function pageFor(user) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addCookies(users[user].cookie.split("; ").map(pair => {
      const separator = pair.indexOf("=");
      return { name: pair.slice(0, separator), value: pair.slice(separator + 1), url: base };
    }));
    return context.newPage();
  }
  const manager = await pageFor("manager");
  const second = await pageFor("managerB");
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  const status = page => page.locator(".vf-workflow-summary .vf-badge");
  const warning = page => page.locator(".vf-workflow-alert[role=alert]");
  const queue = `${base}/en/manager/issues?status=all&q=CP5+SO1`;
  const targetPhoto = await upload("owner");
  const sourcePhoto = await upload("sourceOwner");
  const target = await make("owner", "CP5 SO1 corridor light is dark", location, { photoIds: [targetPhoto] });
  const source = await make("sourceOwner", "CP5 SO1 same corridor light is out", location, { photoIds: [sourcePhoto] });
  const targetId = target.issue.id, sourceId = source.issue.id;
  const issueUrl = id => `${base}/en/manager/issues/${id}`;
  const originalTarget = (await detail(targetId)).reports[0];
  const originalSource = (await detail(sourceId)).reports[0];

  async function fillAssessment(page, priority) {
    await page.getByRole("combobox", { name: /^Category/ }).first().selectOption("ELECTRICAL");
    await page.getByRole("combobox", { name: /^Priority/ }).first().selectOption(priority);
    const deadline = page.getByLabel("Due date");
    if (await deadline.count()) await deadline.fill("2026-12-25T17:00");
  }
  async function capture(page, name) { await page.screenshot({ path: join(evidenceDir, `${name}.png`), fullPage: true }); }

  try {
    await manager.goto(queue);
    const targetRow = manager.getByRole("row").filter({ hasText: originalTarget.description });
    await verify(targetRow).toBeVisible();
    await verify(manager.getByRole("row").filter({ hasText: originalSource.description })).toBeVisible();
    await targetRow.getByRole("link", { name: "Open details" }).click();
    await second.goto(issueUrl(targetId));
    for (const page of [manager, second]) {
      await verify(status(page)).toHaveText("Submitted");
      await button(page, "Handling").click();
    }
    await fillAssessment(second, "P2");
    await fillAssessment(manager, "P0");
    await button(manager, "Triage").click();
    await verify(status(manager)).toHaveText("Triaged");
    await button(second, "Triage").click();
    await verify(warning(second)).toContainText("The issue changed");
    await verify(status(second)).toHaveText("Triaged");
    await verify(second.getByRole("combobox", { name: /^Priority/ }).first()).toHaveValue("P0");
    assert.equal((await detail(targetId)).priority, "P0");
    await capture(second, "01-triage-conflict");
    checked("two verified managers: stale triage returns 409 and reloads server priority");

    await button(manager, "Merge links").click();
    await manager.getByLabel("Source issue ID").fill(sourceId);
    await button(manager, "Load source issue").click();
    await verify(manager.getByText(originalSource.description, { exact: true })).toBeVisible();
    await manager.getByLabel("Reason", { exact: true }).fill("Same light and location in the SO1 fixture");
    await manager.getByLabel("I have checked source, target and reason").check();
    await button(manager, "Merge issues").click();
    await verify(manager.getByRole("link", { name: sourceId, exact: true })).toBeVisible();
    const merged = await detail(targetId);
    assert.deepEqual(merged.reports, [originalTarget, originalSource]);
    await button(manager, "Photos").click();
    await verify(manager.getByRole("img", { name: "Report photo" })).toHaveCount(2);
    for (const original of [originalTarget, originalSource]) {
      const report = manager.getByRole("article").filter({ hasText: original.reportId });
      const image = report.getByRole("img", { name: "Report photo" });
      await verify(image).toBeVisible();
      await verify.poll(() => image.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    }
    await capture(manager, "02-merged-original-photos");
    await manager.goto(queue);
    await verify(targetRow).toBeVisible();
    await verify(manager.getByRole("row").filter({ hasText: originalSource.description })).toHaveCount(0);
    checked("merge preserves both report IDs, descriptions, locations and images; source leaves active queue");

    await second.goto(issueUrl(targetId));
    await button(second, "Merge links").click();
    await second.getByLabel("Reason for reversal").fill("Reversal prepared before another manager assigns");
    await targetRow.getByRole("link", { name: "Open details" }).click();
    await button(manager, "Handling").click();
    await manager.getByLabel("Assigned staff").selectOption(users.staff.id);
    await button(manager, "Assign").click();
    await verify(status(manager)).toHaveText("Assigned");
    await button(second, "Reverse this merge").click();
    await verify(warning(second)).toContainText("The issue changed");
    await verify(status(second)).toHaveText("Assigned");
    await verify(second.getByLabel("Reason for reversal")).toHaveValue("");
    assert.equal((await detail(sourceId)).mergedIntoIssueId, targetId);
    await capture(second, "03-reverse-conflict");
    await second.getByLabel("Reason for reversal").fill("Reviewed the current assignment before reversing");
    await button(second, "Reverse this merge").click();
    await verify(second.getByRole("link", { name: sourceId, exact: true })).toHaveCount(0);
    const restored = await detail(sourceId), assigned = await detail(targetId);
    assert.equal(restored.reviewRequired, true);
    assert.deepEqual(restored.reports, [originalSource]);
    assert.deepEqual(assigned.reports, [originalTarget]);
    assert.equal(assigned.assigneeId, users.staff.id);
    assert.equal(assigned.status, "ASSIGNED");
    await second.goto(queue);
    await verify(second.getByRole("row").filter({ hasText: originalSource.description })).toBeVisible();
    await second.goto(issueUrl(sourceId));
    await verify(second.getByText("This source needs manager review after a merge reversal.")).toBeVisible();
    await capture(second, "04-restored-source-review");
    await button(second, "Photos").click();
    const restoredPhoto = second.getByRole("img", { name: "Report photo" });
    await verify(restoredPhoto).toHaveCount(1);
    await verify.poll(() => restoredPhoto.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await capture(second, "04b-restored-source-photo");
    await fillAssessment(second, "P1");
    await second.getByLabel("Source review reason").fill("Verified the source is a separate work item");
    await button(second, "Confirm source review").click();
    await verify(status(second)).toHaveText("Triaged");
    assert.equal((await detail(sourceId)).reviewRequired, false);
    checked("stale reversal returns 409; retry restores original source, preserves target assignment and allows source review");

    await act("staff", targetId, "start");
    const firstEvidence = await upload("staff", "WORK_EVIDENCE", targetId);
    await act("staff", targetId, "submit", { completionNote: "First evidence to inspect", evidencePhotoIds: [firstEvidence] });
    await manager.goto(issueUrl(targetId));
    await button(manager, "Handling").click();
    await verify(status(manager)).toHaveText("Awaiting review");
    await verify(button(manager, "Approve and close")).toBeDisabled();
    await manager.getByLabel("Reason", { exact: true }).first().fill("Please resubmit the repair evidence");
    await button(manager, "Return work").click();
    await verify(status(manager)).toHaveText("In progress");
    const latestEvidence = await upload("staff", "WORK_EVIDENCE", targetId);
    await act("staff", targetId, "submit", { completionNote: "Resubmitted repair evidence", evidencePhotoIds: [latestEvidence] });
    await button(manager, "Reload").click();
    await verify(status(manager)).toHaveText("Awaiting review");
    await verify(manager.getByText("Resubmitted repair evidence", { exact: true })).toBeVisible();
    await verify(manager.getByLabel("I have reviewed the evidence photos")).toBeEnabled();
    await verify(button(manager, "Approve and close")).toBeDisabled();
    await manager.getByLabel("I have reviewed the evidence photos").check();
    await button(manager, "Approve and close").click();
    await verify(status(manager)).toHaveText("Closed");
    const closed = await detail(targetId);
    assert.equal(closed.history.filter(event => event.eventType === "ISSUE_CLOSED").length, 1);
    await button(manager, "History").click();
    for (const event of ["Report submitted", "Work started", "Work returned", "Issue closed"]) {
      await verify(manager.getByText(event, { exact: true })).toBeVisible();
    }
    await capture(manager, "05-closed-history");
    checked("assign, real staff start/submission, return, resubmit, image review, close and readable history");

    const reporter = await pageFor("owner");
    await reporter.goto(issueUrl(targetId));
    await verify(reporter.getByRole("heading", { name: "You cannot view this issue" })).toBeVisible();
    await verify(reporter.getByText(originalTarget.description, { exact: true })).toHaveCount(0);
    await call("owner", `manager/issues/${targetId}/reopen`, { expectedVersion: closed.version, reason: "Forbidden fixture" }, 403);
    checked("reporter denied management detail and mutation");
    await writeFile(join(evidenceDir, "results.json"), JSON.stringify({ checks, targetId, sourceId, targetPhoto, sourcePhoto, viewport: "1280x900", database: "disposable PostgreSQL", browser: "Chrome" }, null, 2));
    console.log(`CP5 SO1 evidence: ${evidenceDir}`);
  } catch (error) {
    await Promise.allSettled([capture(manager, "failed-manager"), capture(second, "failed-second-manager")]);
    console.error("CP5 manager URLs:", manager.url(), second.url());
    throw error;
  } finally {
    await browser.close();
  }
}
