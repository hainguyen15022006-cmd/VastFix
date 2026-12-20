import { expect, test } from "@playwright/test";

const id = "66666666-6666-4666-8666-666666666666";
const reportId = "55555555-5555-4555-8555-555555555555";
const fixture = { issueId: id, originReportId: reportId, summary: "Đèn hành lang tầng 4 A21 không sáng - dữ liệu kiểm thử giao diện dài", locationLabel: "A21 · Tầng 4 · Hành lang", status: "SUBMITTED", createdAt: "2026-12-20T02:00:00.000Z" };

test("mobile workspace menu can be opened by keyboard and keeps the queue at the top", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/api/manager/issues?*", route => route.fulfill({ json: { items: [fixture], nextCursor: null, requestId: id } }));
  await page.goto("/vi/manager/issues?status=all");
  await expect(page.getByText(fixture.summary, { exact: true })).toBeVisible();
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  const navigation = page.getByRole("navigation", { name: "Điều hướng chính" });
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(navigation).toBeHidden();
  const heading = await page.getByRole("heading", { name: "Hàng đợi sự cố" }).boundingBox();
  expect(heading?.y).toBeLessThan(450);
  await menu.focus(); await page.keyboard.press("Enter");
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await expect(navigation.getByRole("link", { name: "Tài khoản" })).toBeVisible();
  await navigation.getByRole("link", { name: "Hàng đợi sự cố" }).click();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test("projector queue at 1280x720 has readable labels and fits the full table", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/api/manager/issues?*", route => route.fulfill({ json: { items: [fixture], nextCursor: null, requestId: id } }));
  await page.goto("/en/manager/issues?status=all");
  await expect(page.getByText(fixture.summary, { exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeHidden();
  expect(await page.locator(".vf-table-wrap").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(await page.locator(".vf-issue-summary").evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
  expect(await page.locator(".vf-issue-table .vf-badge").evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(12);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
