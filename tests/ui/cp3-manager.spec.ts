import { expect, test } from "@playwright/test";

const issueId = "22222222-2222-4222-8222-222222222222";
const feedbackId = "33333333-3333-4333-8333-333333333333";
const noticeId = "44444444-4444-4444-8444-444444444444";
const asOf = "2026-12-13T10:01:00.000Z";

test("overview sends the server snapshot threshold to the overdue queue and its next page", async ({ page }) => {
  await page.route("**/api/manager/overview", route => route.fulfill({ json: {
    asOf, total: 2, overdueCount: 2, byStatus: {
      SUBMITTED: 0, TRIAGED: 1, ASSIGNED: 1, IN_PROGRESS: 0, AWAITING_REVIEW: 0, CLOSED: 0,
    },
  } }));
  const requests: URLSearchParams[] = [];
  await page.route("**/api/manager/issues?*", route => {
    const query = new URL(route.request().url()).searchParams;
    requests.push(query);
    return route.fulfill({ json: {
      items: [{ issueId, originReportId: feedbackId, summary: "Hạn xử lý đã qua", locationLabel: "A21", createdAt: asOf, status: "TRIAGED" }],
      nextCursor: query.has("cursor") ? null : issueId, requestId: "test",
    } });
  });
  await page.goto("/vi/manager/overview");
  await page.getByRole("link", { name: "Quá hạn 2" }).click();
  await expect(page.locator("#queue-status")).toHaveValue("all");
  const next = page.getByRole("button", { name: "Tải thêm phiếu" });
  await next.click();
  await expect(next).toHaveCount(0);
  expect(requests).toHaveLength(2);
  for (const query of requests) {
    expect(query.get("status")).toBe("all");
    expect(query.get("overdue")).toBe("true");
    expect(query.get("asOf")).toBe(asOf);
  }
  expect(requests[1].get("cursor")).toBe(issueId);
});

test("manager filters feedback and records a review note through the detail endpoint", async ({ page }) => {
  let reviewedAt: string | null = null;
  const item = { id: feedbackId, issueId, closeEventId: issueId, closedAt: asOf,
    outcome: "UNSATISFACTORY", note: "Đèn hành lang vẫn tắt", reviewNote: null };
  await page.route("**/api/manager/outcome-feedback?*", route => {
    expect(new URL(route.request().url()).searchParams.get("reviewed")).toBe("false");
    return route.fulfill({ json: { items: reviewedAt ? [] : [{ ...item, reviewedAt }], nextCursor: null } });
  });
  await page.route("**/api/manager/outcome-feedback", route => route.fulfill({ json: { items: [{ ...item, reviewedAt }], nextCursor: null } }));
  await page.route(`**/api/manager/outcome-feedback/${feedbackId}`, route => route.fulfill({ json: { item: { ...item, reviewedAt } } }));
  await page.route(`**/api/manager/outcome-feedback/${feedbackId}/review`, route => {
    expect(route.request().method()).toBe("PATCH");
    expect(route.request().postDataJSON()).toEqual({ reviewNote: "Kiểm tra lại với đội kỹ thuật" });
    reviewedAt = asOf;
    return route.fulfill({ json: { item: { ...item, reviewedAt, reviewNote: "Kiểm tra lại với đội kỹ thuật" } } });
  });
  await page.goto("/vi/manager/feedback");
  await page.getByLabel("Chỉ hiện phản hồi chưa xem").check();
  await page.getByText("Chưa hài lòng", { exact: false }).first().click();
  await page.getByRole("link", { name: "Mở chi tiết phản hồi" }).click();
  await expect(page.getByText("Đèn hành lang vẫn tắt")).toBeVisible();
  await page.getByLabel("Ghi chú xử lý").fill("Kiểm tra lại với đội kỹ thuật");
  await page.getByRole("button", { name: "Ghi nhận đã xem" }).click();
  await expect(page.getByText("Kiểm tra lại với đội kỹ thuật")).toBeVisible();
  await expect(page.getByRole("link", { name: "Mở chi tiết phiếu" })).toHaveAttribute("href", `/vi/manager/issues/${issueId}`);
});

test("notification read survives reload and the followed destination handles revoked access", async ({ page }) => {
  let readAt: string | null = null;
  await page.route("**/api/me", route => route.fulfill({ json: { user: { id: feedbackId, role: "REPORTER" } } }));
  await page.route("**/api/my/notifications", route => route.fulfill({ json: {
    unreadCount: readAt ? 0 : 1, nextCursor: null,
    items: [{ id: noticeId, issueId, type: "ISSUE_STATUS_CHANGED", payload: { anchorIssueId: issueId }, createdAt: asOf, readAt }],
  } }));
  await page.route(`**/api/my/notifications/${noticeId}/read`, route => {
    expect(route.request().method()).toBe("PATCH");
    readAt = asOf;
    return route.fulfill({ json: { id: noticeId, readAt } });
  });
  await page.route(`**/api/issues/${issueId}/summary?*`, route => route.fulfill({ status: 404, json: {} }));
  await page.goto("/en");
  await page.getByRole("button", { name: "Notifications 1 unread" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Mark as read" }).click();
  await expect(dialog.getByRole("button", { name: "Read", exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Notifications 0 unread" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("link", { name: "Open item" }).click();
  await expect(page.getByText("This item is no longer available or you no longer have access.")).toBeVisible();
});

test("notification pagination and a changed session discard the previous account's list", async ({ page }) => {
  let viewer = { id: feedbackId, role: "MANAGER" };
  const other = { id: issueId, role: "STAFF" };
  const first = { id: noticeId, type: "OUTCOME_FEEDBACK_UNSATISFACTORY", payload: { feedbackId }, createdAt: asOf, readAt: null };
  const second = { ...first, id: "55555555-5555-4555-8555-555555555555" };
  let switched = false;
  await page.route("**/api/me", route => route.fulfill({ json: { user: viewer } }));
  await page.route("**/api/my/notifications?*", route => {
    expect(new URL(route.request().url()).searchParams.get("cursor")).toBe(noticeId);
    return route.fulfill({ json: { items: [first, second], nextCursor: null, unreadCount: 2 } });
  });
  await page.route("**/api/my/notifications", route => route.fulfill({ json: switched
    ? { items: [{ ...first, type: "ISSUE_ASSIGNED", payload: { issueId } }], unreadCount: 1, nextCursor: null }
    : { items: [first], unreadCount: 2, nextCursor: noticeId } }));
  await page.route(`**/api/my/notifications/${noticeId}/read`, route => {
    switched = true; viewer = other;
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto("/en");
  await page.getByRole("button", { name: "Notifications 2 unread" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Load more" }).click();
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
  await expect(dialog.getByRole("button", { name: "Load more" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Mark as read" }).first().click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await expect(dialog.getByRole("listitem")).toHaveCount(1);
  await expect(dialog.getByText("You have a new assignment")).toBeVisible();
  await expect(dialog.getByText("New feedback needs review")).toHaveCount(0);
  await expect(dialog.getByRole("link", { name: "Open item" })).toHaveAttribute("href", `/en/staff/issues/${issueId}`);
});
