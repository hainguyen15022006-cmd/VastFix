import assert from "node:assert/strict";
import { chromium, expect } from "@playwright/test";

// Reuses the isolated database, browser sessions and sample reports of the CP3 test.
export async function checkCp3ManagerBrowser({ base, users, call, target, outcomeId, answer, reviewInput }) {
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  const verify = expect.configure({ timeout: 15_000 });

  async function pageFor(user) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addCookies(users[user].cookie.split("; ").map(pair => {
      const separator = pair.indexOf("=");
      return { name: pair.slice(0, separator), value: pair.slice(separator + 1), url: base };
    }));
    return context.newPage();
  }

  try {
    const manager = await pageFor("manager");
    await manager.goto(base + "/vi/manager/overview");
    await manager.getByRole("link", { name: /Quá hạn/ }).click();
    await verify(manager.locator("#queue-status")).toHaveValue("all");
    const queueUrl = new URL(manager.url());
    assert.equal(queueUrl.searchParams.get("overdue"), "true");
    assert.ok(queueUrl.searchParams.get("asOf"));

    const managerBell = manager.getByRole("button", { name: /Thông báo/ });
    const feedbackNotice = manager.getByRole("dialog").getByRole("listitem")
      .filter({ hasText: "Có phản hồi cần xem" }).first();
    await managerBell.click();
    await feedbackNotice.getByRole("button", { name: "Đánh dấu đã đọc" }).click();
    await verify(feedbackNotice.getByRole("button", { name: "Đã đọc", exact: true })).toBeVisible();
    const stored = await call("manager", "my/notifications");
    assert.ok(stored.items.find(notice => notice.payload.feedbackId === outcomeId)?.readAt);
    await manager.reload();
    await managerBell.click();
    await verify(feedbackNotice.getByRole("button", { name: "Đã đọc", exact: true })).toBeVisible();
    await feedbackNotice.getByRole("link", { name: "Mở nội dung" }).click();
    await verify(manager.getByText(answer.note, { exact: true })).toBeVisible();
    await manager.getByLabel("Ghi chú xử lý").fill(reviewInput.reviewNote);
    await manager.getByRole("button", { name: "Ghi nhận đã xem" }).click();
    await verify(manager.getByText(reviewInput.reviewNote, { exact: true })).toBeVisible();

    const staff = await pageFor("staff");
    await staff.goto(base + "/en");
    await staff.getByRole("button", { name: /Notifications/ }).click();
    await staff.getByRole("dialog").getByRole("listitem")
      .filter({ hasText: "You have a new assignment" }).getByRole("link", { name: "Open item" }).click();
    await verify(staff).toHaveURL(new RegExp("/staff/issues/" + target + "$"));

    const follower = await pageFor("follower");
    await follower.goto(base + "/vi");
    await follower.getByRole("button", { name: /Thông báo/ }).click();
    await follower.getByRole("dialog").getByRole("listitem").filter({ hasText: "Phiếu bạn theo dõi có cập nhật" })
      .first().getByRole("link", { name: "Mở nội dung" }).click();
    await verify(follower.getByRole("heading", { name: "Tóm tắt phiếu" })).toBeVisible();
    await verify(follower.getByRole("main").getByText(/Đèn sân thử hỏng|Bóng đèn sân thử không sáng/i)).toBeVisible();
  } finally {
    await browser.close();
  }
}
