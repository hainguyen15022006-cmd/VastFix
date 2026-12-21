import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";

export async function checkCp4ManagerBrowser({ base, users, issue, source, pass, evidenceDir }) {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  const verify = expect.configure({ timeout: 15000 });
  async function pageFor(user) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addCookies(users[user].cookie.split("; ").map(pair => {
      const separator = pair.indexOf("=");
      return { name: pair.slice(0, separator), value: pair.slice(separator + 1), url: base };
    }));
    return context.newPage();
  }

  const page = await pageFor("manager");
  try {
    await page.goto(base + "/en/manager/catalog");
    await page.getByLabel("Catalog type").selectOption("buildings");
    await page.getByLabel("Code", { exact: true }).fill("UI-BUILDING");
    await page.getByLabel("Vietnamese name").fill("Tòa kiểm thử giao diện");
    await page.getByLabel("English name").fill("Browser catalog test");
    await page.getByRole("button", { name: "Save changes" }).click();
    await verify(page.getByRole("heading", { name: "UI-BUILDING · Edit" })).toBeVisible();
    await page.getByLabel("Active", { exact: true }).uncheck();
    await verify(page.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await page.getByLabel(/Confirm deactivation/).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await verify(page.getByRole("option", { name: /UI-BUILDING.*Inactive/ })).toHaveCount(1);

    await page.getByRole("link", { name: "Manage roles" }).click();
    await page.getByLabel("Name or USTH email").fill(users.outsider.email);
    const accounts = page.waitForResponse(response => response.url().includes("/api/manager/users?") && new URL(response.url()).searchParams.get("q") === users.outsider.email);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    const accountsResponse = await accounts;
    assert.equal(accountsResponse.status(), 200);
    assert.ok((await accountsResponse.json()).items.some(row => row.id === users.outsider.id));
    await page.locator("#cp4-role-account").selectOption(users.outsider.id);
    await page.getByLabel("New role").selectOption("STAFF");
    await page.getByLabel("Reason", { exact: true }).fill("Browser audit fixture");
    await page.getByLabel(/Confirm role change/).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await verify(page.getByText(/Browser audit fixture/)).toBeVisible();

    await page.getByRole("link", { name: "SLA deadlines" }).click();
    await page.getByLabel(/Cycle starts/).fill("2026-12-14T08:00");
    await page.getByRole("button", { name: "Preview deadline" }).click();
    await verify(page.getByText(/Calculated deadline.*Policy revision 3/)).toBeVisible();
    await mkdir(evidenceDir, { recursive: true });
    await page.screenshot({ path: join(evidenceDir, "sla-preview.png"), fullPage: true });

    await page.goto(base + "/en/manager/map");
    await page.getByLabel("Search issues").fill("SLA end-to-end fixture");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await verify(page.getByRole("heading", { name: "Filtered statistics" })).toBeVisible();
    await verify(page.getByRole("link", { name: "SLA end-to-end fixture", exact: true })).toBeVisible();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole("link", { name: "Open queue with these filters" }).click();
    await verify(page.getByText("SLA end-to-end fixture", { exact: true })).toBeVisible();
    await page.goto(base + "/en/manager/issues/" + issue);
    await page.getByRole("button", { name: "Handling", exact: true }).click();
    await verify(page.getByText("Cycle 2", { exact: true })).toBeVisible();
    const deadline = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 16);
    await page.getByLabel(/New deadline/).fill(deadline);
    const sla = page.getByRole("heading", { name: "SLA deadlines" }).locator("..");
    await sla.getByLabel("Reason", { exact: true }).fill("Browser override fixture");
    await page.getByRole("button", { name: "Save deadline override" }).click();
    await verify(page.getByText("Browser override fixture", { exact: true })).toBeVisible();

    const detailUrl = base + "/api/manager/issues/" + issue;
    const { issue: persisted } = await (await page.request.get(detailUrl)).json();
    const overrideUrl = detailUrl + "/override-deadline";
    const otherManagerWrite = await page.request.post(overrideUrl, {
      data: { expectedVersion: persisted.version, dueAt: persisted.dueAt, reason: "Concurrent deadline change" },
    });
    assert.equal(otherManagerWrite.status(), 200);
    await page.getByLabel(/New deadline/).fill(deadline);
    await sla.getByLabel("Reason", { exact: true }).fill("Stale deadline change");
    const saveOverride = page.getByRole("button", { name: "Save deadline override" });
    await verify(saveOverride).toBeEnabled();
    const [staleResponse] = await Promise.all([
      page.waitForResponse(response => response.url() === overrideUrl && response.request().method() === "POST"),
      saveOverride.click(),
    ]);
    assert.equal(staleResponse.status(), 409);
    await verify(page.getByRole("alert").filter({ hasText: /data changed|issue changed|Reload/i })).toBeVisible();
    await verify(page.getByText("Concurrent deadline change", { exact: true })).toBeVisible();
    const { issue: recovered } = await (await page.request.get(detailUrl)).json();
    assert.equal(recovered.version, persisted.version + 1);
    assert.equal(recovered.sla[0].deadlines[0].overrideReason, "Concurrent deadline change");
    await page.screenshot({ path: join(evidenceDir, "sla-conflict-reloaded.png"), fullPage: true });

    await page.getByRole("button", { name: "History", exact: true }).click();
    const history = page.locator(".vf-workflow-history");
    await verify(history.getByText("SLA policy revision", { exact: true }).first()).toBeVisible();
    await verify(history.getByText("Deadline revision", { exact: true }).first()).toBeVisible();
    await page.screenshot({ path: join(evidenceDir, "sla-workflow-history.png"), fullPage: true });

    await page.getByRole("button", { name: /Notifications/ }).click();
    await page.getByRole("dialog").getByRole("listitem").filter({ hasText: "SLA deadline overdue" }).first()
      .getByRole("link", { name: "Open item" }).click();
    await verify(page).toHaveURL(new RegExp(`/manager/issues/${issue}$`));
    await page.getByRole("button", { name: "Handling", exact: true }).click();
    await page.getByRole("combobox", { name: "Assigned staff" }).selectOption(users.staff.id);
    await page.getByRole("button", { name: "Assign", exact: true }).click();
    await verify(page.getByText("Assigned", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Merge links" }).click();
    await page.getByLabel("Source issue ID").fill(source);
    await page.getByRole("button", { name: "Load source issue" }).click();
    await verify(page.getByText("SLA merge source fixture", { exact: true })).toBeVisible();
    await page.getByLabel("Reason", { exact: true }).fill("Browser expanded merge fixture");
    await page.getByLabel("I have checked source, target and reason").check();
    await page.getByRole("button", { name: "Merge issues", exact: true }).click();
    await verify(page.getByRole("link", { name: source, exact: true })).toBeVisible();
    await verify(page.getByText("Assigned", { exact: true })).toBeVisible();

    const reporter = await pageFor("owner");
    await reporter.goto(base + "/vi/manager/catalog");
    await verify(reporter.locator("main").getByRole("alert")).toContainText("Chỉ quản lý");
    pass("Manager Chrome: catalog, role audit, SLA preview/history, stale override recovery and scoped map-to-queue at 390px");
    console.log("Manager browser evidence:", evidenceDir);
  } catch (error) {
    console.error("Manager browser URL:", page.url());
    console.error(await page.locator("main").innerText({ timeout: 3000 }).catch(() => "<unavailable>"));
    throw error;
  } finally {
    await browser.close();
  }
}
