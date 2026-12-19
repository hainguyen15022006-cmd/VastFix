import { expect, test } from "@playwright/test";

const id = "11111111-1111-4111-8111-111111111111";
const asOf = "2026-12-18T10:00:00.000Z";

test("a denied role-history request removes the previously loaded account list", async ({ page }) => {
  await page.route("**/api/manager/users?*", route => route.fulfill({ json: {
    items: [{ id, email: "fixture@usth.edu.vn", name: "Protected account", role: "REPORTER", emailVerified: true, version: 0 }], nextCursor: null,
  } }));
  await page.route(`**/api/manager/users/${id}/role-history`, route => route.fulfill({ status: 403, json: {} }));
  await page.goto("/en/manager/users");
  await page.locator("#cp4-role-account").selectOption(id);
  await expect(page.getByRole("alert").filter({ hasText: "Only managers" })).toBeVisible();
  await expect(page.locator("#cp4-role-account")).toHaveCount(0);
  await expect(page.getByText("fixture@usth.edu.vn", { exact: false })).toHaveCount(0);
});

test("a forbidden SLA preview clears the protected policy and its forms", async ({ page }) => {
  await page.route("**/api/manager/sla/policy", route => route.fulfill({ json: { automaticEnabled: true, policy: {
    revision: 1, timeZone: "Asia/Ho_Chi_Minh", p0Minutes: 240, p1Minutes: 480, p2Minutes: 1440, nearDueMinutes: 60,
    provisional: true, createdAt: asOf, reason: "Protected policy reason", calendar: { workingDays: [1, 2, 3, 4, 5], intervals: [{ start: "08:00", end: "17:00" }], holidays: [], exceptions: [] },
  } } }));
  await page.route("**/api/manager/sla/preview", route => route.fulfill({ status: 403, json: {} }));
  await page.goto("/en/manager/sla");
  await page.getByLabel(/Cycle starts/).fill("2026-12-18T08:00");
  await page.getByRole("button", { name: "Preview deadline" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Only managers" })).toBeVisible();
  await expect(page.getByText("Protected policy reason", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save new revision" })).toHaveCount(0);
});

test("manager map loses its previously loaded issue data when metrics rejects the role", async ({ page }) => {
  let release!: () => void;
  const denied = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/issue-map?*", route => route.fulfill({ json: {
    items: [{ issueId: id, summary: "Protected map fixture", locationLabel: "A21", status: "SUBMITTED", createdAt: asOf,
      dueAt: null, latitude: null, longitude: null, coordinateKind: "NONE" }], buildings: [], total: 1, nextCursor: null, asOf, unpinnedCount: 1,
  } }));
  await page.route("**/api/manager/metrics?*", async route => { await denied; await route.fulfill({ status: 403, json: {} }); });
  await page.goto("/en/manager/map");
  await expect(page.getByRole("link", { name: "Protected map fixture" })).toBeVisible();
  release();
  await expect(page.getByRole("link", { name: "Protected map fixture" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Show map" })).toHaveCount(0);
});
