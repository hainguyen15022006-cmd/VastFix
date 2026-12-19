import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";

export async function checkCp5So23Browser({ base, users, password, call, detail, act, make, upload, location, root, pass }) {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  const verify = expect.configure({ timeout: 15000 });
  const evidenceDir = join(root, "cp5-so23");
  await mkdir(evidenceDir, { recursive: true });
  const checks = [];
  const checked = message => { checks.push(message); pass(`CP5 ${message}`); };
  const capture = (page, name) => page.screenshot({ path: join(evidenceDir, `${name}.png`), fullPage: true });
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  async function pageFor(user) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    if (user) await context.addCookies(users[user].cookie.split("; ").map(pair => {
      const separator = pair.indexOf("=");
      return { name: pair.slice(0, separator), value: pair.slice(separator + 1), url: base };
    }));
    return context.newPage();
  }
  async function assessment(id, priority = "P1") {
    await act("manager", id, "triage", { categoryCode: "ELECTRICAL", priority });
    await act("manager", id, "assign", { assigneeId: users.staff.id });
  }
  async function finish(id, note) {
    await act("staff", id, "start");
    const photo = await upload("staff", "WORK_EVIDENCE", id);
    await act("staff", id, "submit", { completionNote: note, evidencePhotoIds: [photo] });
    return (await act("manager", id, "close", { evidenceReviewed: true })).event.id;
  }
  async function login(page, user) {
    await page.goto(base + "/login");
    await page.getByLabel("Email USTH").fill(users[user].email);
    await page.getByLabel("Mật khẩu").fill(password);
    for (let retry = 0; retry < 3; retry++) {
      const signedIn = page.waitForResponse(response => response.url().endsWith("/api/auth/sign-in/email") && response.request().method() === "POST");
      await button(page, "Đăng nhập").click();
      const response = await signedIn;
      if (response.ok()) break;
      if (response.status() !== 429 || retry === 2) throw new Error(`Fixture sign-in failed with status ${response.status()}`);
      const seconds = Number(response.headers()["x-retry-after"] ?? response.headers()["retry-after"] ?? 10);
      await new Promise(resolve => setTimeout(resolve, (Number.isFinite(seconds) ? seconds + 1 : 11) * 1000));
    }
    await verify(page).toHaveURL(/\/account$/);
    await verify(page.getByText(users[user].email, { exact: true })).toBeVisible();
  }
  async function selectAccount(page, user) {
    await page.getByLabel("Name or USTH email").fill(users[user].email);
    await button(page, "Search").click();
    await page.locator("#cp4-role-account").selectOption(users[user].id);
  }
  async function prepareRole(page, role, reason) {
    await page.getByLabel("New role").selectOption(role);
    await page.getByLabel("Reason", { exact: true }).fill(reason);
    await verify(button(page, "Save changes")).toBeDisabled();
    await page.getByLabel(/Confirm role change/).check();
    await verify(button(page, "Save changes")).toBeEnabled();
  }
  async function setRole(user, role) {
    const current = (await call("manager", `manager/users?q=${encodeURIComponent(users[user].email)}`)).items.find(row => row.id === users[user].id);
    await call("manager", `manager/users/${current.id}/role`, { role, expectedVersion: current.version, reason: "CP5 recovery fixture" }, 200, "PATCH");
  }
  const manager = await pageFor("manager");
  try {
    // Two closures of one issue, each with a distinct actual response and notice.
    const feedbackIssue = (await make("owner", "CP5 SO2 light fixture", location)).issue.id;
    await assessment(feedbackIssue);
    const firstClose = await finish(feedbackIssue, "First repair evidence");
    const firstFeedback = (await call("owner", `issues/${feedbackIssue}/outcome-feedback`, {
      closeEventId: firstClose, outcome: "UNSATISFACTORY", note: "SO2 first closure still faulty",
    }, 201)).item;
    await act("manager", feedbackIssue, "reopen", { reason: "SO2 reopen for second closure" });
    await act("manager", feedbackIssue, "assign", { assigneeId: users.staff.id });
    const secondClose = await finish(feedbackIssue, "Second repair evidence");
    const secondFeedback = (await call("owner", `issues/${feedbackIssue}/outcome-feedback`, {
      closeEventId: secondClose, outcome: "UNSATISFACTORY", note: "SO2 second closure still faulty",
    }, 201)).item;
    assert.notEqual(firstClose, secondClose);
    const before = await call("manager", "my/notifications");
    const notice = before.items.find(row => row.payload.feedbackId === firstFeedback.id);
    assert.ok(notice && !notice.readAt);
    await manager.goto(base + "/vi/manager/feedback");
    await manager.getByRole("button", { name: /Thông báo/ }).click();
    const row = manager.getByRole("dialog").getByRole("listitem").filter({ has: manager.locator(`a[href$="/manager/feedback/${firstFeedback.id}"]`) });
    await row.getByRole("button", { name: "Đánh dấu đã đọc" }).click();
    await verify(row.getByRole("button", { name: "Đã đọc", exact: true })).toBeVisible();
    const stored = await call("manager", "my/notifications");
    assert.equal(stored.unreadCount, before.unreadCount - 1);
    assert.ok(stored.items.find(item => item.id === notice.id).readAt);
    await manager.reload();
    await manager.getByRole("button", { name: /Thông báo/ }).click();
    await verify(row.getByRole("button", { name: "Đã đọc", exact: true })).toBeVisible();
    await capture(manager, "01-notification-read");
    await row.getByRole("link", { name: "Mở nội dung" }).click();
    await verify(manager.getByText(firstFeedback.note, { exact: true })).toBeVisible();
    await verify(manager.getByText(`Mã lần đóng ${firstClose}`, { exact: true })).toBeVisible();
    await verify(manager.getByText(secondFeedback.note, { exact: true })).toHaveCount(0);
    await manager.getByLabel("Ghi chú xử lý").fill("SO2 review of first closure only");
    await button(manager, "Ghi nhận đã xem").click();
    await verify(manager.locator("p.vf-detail-summary").filter({ hasText: "SO2 review of first closure only" })).toBeVisible();
    await verify(manager.getByLabel("Ghi chú xử lý")).toHaveCount(0);
    assert.ok((await call("manager", `manager/outcome-feedback/${firstFeedback.id}`)).item.reviewedAt);
    assert.equal((await call("manager", `manager/outcome-feedback/${secondFeedback.id}`)).item.reviewedAt, null);
    await capture(manager, "02-feedback-first-closure");
    await manager.getByRole("link", { name: "English", exact: true }).click();
    await verify(manager.getByText(`Closure ID ${firstClose}`, { exact: true })).toBeVisible();
    await manager.goto(base + "/en/manager/feedback");
    await manager.getByLabel("Show unreviewed feedback only").check();
    const feedbackList = manager.getByRole("main");
    await verify(feedbackList.locator(`a[href$="/manager/feedback/${firstFeedback.id}"]`)).toHaveCount(0);
    await verify(feedbackList.locator(`a[href$="/manager/feedback/${secondFeedback.id}"]`)).toHaveCount(1);
    checked("SO2 read persists, deep link selects exact old closure, review and unreviewed filter remain independent; VI/EN");

    // Sign out and sign in using another account in the same browser profile.
    const switched = await pageFor();
    await login(switched, "manager");
    await switched.goto(base + "/en");
    await switched.getByRole("button", { name: /Notifications/ }).click();
    await verify(switched.getByRole("dialog").getByText("New feedback needs review").first()).toBeVisible();
    await switched.goto(base + "/account");
    await button(switched, "Đăng xuất").click();
    await verify(switched).toHaveURL(/\/login$/);
    await login(switched, "staff");
    await switched.goto(base + "/en");
    const staffNotices = await call("staff", "my/notifications");
    await switched.getByRole("button", { name: `Notifications ${staffNotices.unreadCount} unread` }).click();
    const staffDialog = switched.getByRole("dialog");
    await verify(staffDialog.getByText("New feedback needs review")).toHaveCount(0);
    const assignment = staffDialog.getByRole("listitem").filter({ hasText: "You have a new assignment" }).first();
    await verify(assignment).toBeVisible();
    await capture(switched, "03-staff-after-switch");
    await assignment.getByRole("link", { name: "Open item" }).click();
    await verify(switched).toHaveURL(new RegExp(`/staff/issues/${feedbackIssue}$`));
    checked("SO2 real logout/login in same profile resets count and notices, staff opens staff destination");

    // Create a separate hierarchy and preserve its original Report after deactivation.
    const building = (await call("manager", "manager/catalog/buildings", { code: "SO3-B", nameVi: "Tòa kiểm SO3", nameEn: "SO3 building" }, 201)).item;
    const floor = (await call("manager", "manager/catalog/floors", { parentId: building.id, code: "1", nameVi: "Tầng 1", nameEn: "Floor 1" }, 201)).item;
    const area = (await call("manager", "manager/catalog/areas", { parentId: floor.id, code: "HALL", nameVi: "Hành lang SO3", nameEn: "SO3 hall" }, 201)).item;
    const savedReport = (await make("owner", "SO3 historical location fixture", { kind: "INDOOR", buildingId: building.id, floorId: floor.id, areaId: area.id, detail: "Old report" })).issue.id;
    const original = (await detail(savedReport)).reports[0];
    await manager.goto(base + "/en/manager/catalog");
    await manager.getByLabel("Catalog type").selectOption("buildings");
    await manager.getByLabel("Catalog item").selectOption(building.id);
    await manager.getByLabel("Active", { exact: true }).uncheck();
    await verify(button(manager, "Save changes")).toBeDisabled();
    await manager.getByLabel(/Confirm deactivation/).check();
    await button(manager, "Save changes").click();
    await verify(manager.getByRole("alert").filter({ hasText: "Deactivate the active floors" })).toBeVisible();
    await verify(manager.getByLabel("Active", { exact: true })).toBeChecked();
    await capture(manager, "04-catalog-parent-block");
    await manager.getByLabel("Catalog type").selectOption("areas");
    await manager.getByRole("combobox", { name: /^Building/ }).selectOption(building.id);
    await manager.getByRole("combobox", { name: /^Floor/ }).selectOption(floor.id);
    await manager.getByLabel("Catalog item").selectOption(area.id);
    await manager.getByLabel("Active", { exact: true }).uncheck();
    await manager.getByLabel(/Confirm deactivation/).check();
    await button(manager, "Save changes").click();
    await verify(manager.getByRole("option", { name: /SO3 hall.*Inactive/ })).toHaveCount(1);
    const available = await call("owner", "report-options");
    assert.ok(!available.buildings.find(item => item.id === building.id)?.floors.find(item => item.id === floor.id)?.areas.some(item => item.id === area.id));
    assert.deepEqual((await detail(savedReport)).reports[0], original);
    checked("SO3 catalog parent validation, explicit deactivation, active report options and preserved historic location");

    const work = (await make("owner", "CP5 SO3 due fixture overdue", location)).issue.id;
    const future = (await make("owner", "CP5 SO3 due fixture future", location)).issue.id;
    await assessment(work);
    await act("manager", future, "triage", { categoryCode: "ELECTRICAL", priority: "P1" });
    await manager.goto(base + "/en/manager/users");
    await selectAccount(manager, "staff");
    await prepareRole(manager, "REPORTER", "SO3 test open work guard");
    await button(manager, "Save changes").click();
    await verify(manager.getByRole("alert").filter({ hasText: "Reassign the open issues" })).toBeVisible();
    await verify(manager.getByLabel("New role")).toHaveValue("STAFF");
    await capture(manager, "05-staff-open-work-block");
    await selectAccount(manager, "manager");
    await prepareRole(manager, "REPORTER", "SO3 last manager guard");
    await button(manager, "Save changes").click();
    await verify(manager.getByRole("alert").filter({ hasText: "The last manager cannot be demoted" })).toBeVisible();
    await verify(manager.getByLabel("New role")).toHaveValue("MANAGER");
    await capture(manager, "06-last-manager-block");
    await selectAccount(manager, "outsider");
    await prepareRole(manager, "STAFF", "SO3 audited role change");
    await button(manager, "Save changes").click();
    await verify(manager.getByRole("listitem").filter({ hasText: "SO3 audited role change" })).toBeVisible();
    assert.equal((await call("outsider", "me")).user.role, "STAFF");
    checked("SO3 role confirmation, last-manager guard, open-work guard and persistent audit");

    // Revoke the second manager while an authorized catalog/user/policy form is open.
    await setRole("managerB", "MANAGER");
    const demoted = await pageFor("managerB");
    await demoted.goto(base + "/en/manager/catalog");
    await demoted.getByLabel("Catalog type").selectOption("buildings");
    await demoted.getByLabel("Catalog item").selectOption(building.id);
    await demoted.getByLabel("English name").fill("Should never be saved");
    await setRole("managerB", "REPORTER");
    await button(demoted, "Save changes").click();
    await verify(demoted.getByRole("alert").filter({ hasText: "Only managers" })).toBeVisible();
    await verify(demoted.getByLabel("Catalog item")).toHaveCount(0);
    await verify(demoted.getByLabel("English name")).toHaveCount(0);
    await capture(demoted, "07-catalog-revoked");
    await setRole("managerB", "MANAGER");
    await demoted.goto(base + "/en/manager/users");
    await selectAccount(demoted, "owner");
    await prepareRole(demoted, "STAFF", "SO3 invalid after demotion");
    await setRole("managerB", "REPORTER");
    await button(demoted, "Save changes").click();
    await verify(demoted.getByRole("alert").filter({ hasText: "Only managers" })).toBeVisible();
    await verify(demoted.locator("#cp4-role-account")).toHaveCount(0);
    await verify(demoted.getByText(users.owner.email, { exact: false })).toHaveCount(0);
    await capture(demoted, "08-role-revoked");
    checked("SO3 actual 403 after role revocation hides catalog and account data");

    await manager.goto(base + "/en/manager/sla");
    const { policy } = await call("manager", "manager/sla/policy");
    await verify(manager.getByText(/Provisional policy applies/i)).toBeVisible();
    await manager.getByLabel(/Cycle starts/).fill("2026-12-14T08:00");
    await button(manager, "Preview deadline").click();
    await verify(manager.getByText(new RegExp(`Calculated deadline.*Policy revision ${policy.revision}.*Provisional`))).toBeVisible();
    await capture(manager, "09-sla-preview");
    const expected = await call("manager", "manager/sla/preview", { startedAt: "2026-12-14T08:00:00+07:00", priority: "P1", policyRevision: policy.revision });
    assert.equal(expected.dueAt, "2026-12-14T10:00:00.000Z");
    await manager.goto(base + `/en/manager/issues/${work}`);
    await button(manager, "Handling").click();
    const sla = manager.getByRole("heading", { name: "SLA deadlines" }).locator("..");
    const localPast = new Date(Date.now() + 7 * 3600000 - 600000).toISOString().slice(0, 16);
    await sla.getByLabel(/New deadline/).fill(localPast);
    await verify(button(manager, "Save deadline override")).toBeDisabled();
    await sla.getByLabel("Reason", { exact: true }).fill("SO3 deadline override reason");
    await button(manager, "Save deadline override").click();
    await verify(manager.getByText("SO3 deadline override reason", { exact: true })).toBeVisible();
    const after = await detail(work);
    assert.equal(after.dueAt, new Date(`${localPast}:00+07:00`).toISOString());
    await act("manager", future, "override-deadline", { dueAt: new Date(Date.now() + 86400000).toISOString(), reason: "SO3 future control" });
    await capture(manager, "10-sla-override");
    const baseFilter = new URLSearchParams({ scope: "work", q: "CP5 SO3 due fixture", buildingId: location.buildingId, categoryCode: "ELECTRICAL", priority: "P1", status: "all", overdue: "true" });
    const atDue = new URLSearchParams(baseFilter); atDue.set("asOf", after.dueAt);
    assert.equal((await call("manager", `manager/metrics?${atDue}`)).total, 0);
    atDue.set("asOf", new Date(Date.parse(after.dueAt) + 1000).toISOString());
    assert.equal((await call("manager", `manager/metrics?${atDue}`)).total, 1);

    const mapFilter = new URLSearchParams(baseFilter); mapFilter.delete("scope");
    // An illustrative representative coordinate used only in this temporary DB.
    const mapBuilding = (await call("manager", "manager/catalog/buildings")).items.find(item => item.id === location.buildingId);
    await call("manager", `manager/catalog/buildings/${mapBuilding.id}`, { expectedVersion: mapBuilding.version, latitude: 21, longitude: 105 }, 200, "PATCH");
    await manager.route("https://tile.openstreetmap.org/**", route => route.abort());
    await manager.goto(base + `/en/manager/map?${mapFilter}`);
    await verify(manager.getByRole("heading", { name: "Filtered statistics" })).toBeVisible();
    await verify(manager.getByRole("link", { name: "CP5 SO3 due fixture overdue" })).toBeVisible();
    await verify(manager.getByRole("link", { name: "CP5 SO3 due fixture future" })).toHaveCount(0);
    await button(manager, "Show map").click();
    await verify(manager.getByText("Map tiles could not be loaded.", { exact: false })).toBeVisible();
    await verify(manager.getByRole("link", { name: "CP5 SO3 due fixture overdue" })).toBeVisible();
    await capture(manager, "11a-map-tile-fallback");
    await manager.getByRole("link", { name: "Tiếng Việt", exact: true }).click();
    await verify(manager).toHaveURL(/\/vi\/manager\/map\?/);
    for (const [key, value] of mapFilter) assert.equal(new URL(manager.url()).searchParams.get(key), value);
    await manager.getByRole("link", { name: "English", exact: true }).click();
    await verify(manager.getByRole("heading", { name: "Filtered statistics" })).toBeVisible();
    const queueLink = manager.getByRole("link", { name: "Open queue with these filters" });
    const queuePath = await queueLink.getAttribute("href");
    const query = new URL(queuePath, base).searchParams;
    assert.ok(query.get("asOf"));
    const [map, metrics, overview, queue] = await Promise.all([
      call("manager", `issue-map?${query}`), call("manager", `manager/metrics?${query}`),
      call("manager", `manager/overview?${query}`), call("manager", `manager/issues?${query}`),
    ]);
    assert.equal(map.total, 1); assert.equal(metrics.total, 1); assert.equal(overview.total, 1);
    assert.deepEqual(map.items.map(item => item.issueId), [work]);
    assert.equal(map.items[0].coordinateKind, "BUILDING");
    assert.deepEqual(queue.items.map(item => item.issueId), [work]);
    assert.equal(metrics.asOf, overview.asOf); assert.equal(map.asOf, metrics.asOf);
    await capture(manager, "11-filtered-map-metrics");
    await queueLink.click();
    await verify(manager.getByText("CP5 SO3 due fixture overdue", { exact: true })).toBeVisible();
    await verify(manager.getByText("CP5 SO3 due fixture future", { exact: true })).toHaveCount(0);
    await capture(manager, "12-matching-queue");
    checked("SO3 provisional SLA, due-time boundary, override reason, VI/EN filter preservation and matching map/metrics/overview/queue");

    await writeFile(join(evidenceDir, "results.json"), JSON.stringify({ checks, feedbackIssue, firstClose, secondClose, firstFeedback: firstFeedback.id, secondFeedback: secondFeedback.id,
      building: building.id, area: area.id, overdueIssue: work, futureIssue: future, filteredAsOf: metrics.asOf, counts: { map: map.total, metrics: metrics.total, overview: overview.total, queue: queue.items.length }, viewport: "390x844", database: "disposable PostgreSQL", browser: "Chrome" }, null, 2));
    console.log(`CP5 SO2/SO3 evidence: ${evidenceDir}`);
  } catch (error) {
    await capture(manager, "failed-manager").catch(() => {});
    console.error("CP5 SO23 manager URL:", manager.url());
    throw error;
  } finally { await browser.close(); }
}
