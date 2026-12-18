import { expect, test } from "@playwright/test";
import sharp from "sharp";

const id = "66666666-6666-4666-8666-666666666666";
const reportId = "55555555-5555-4555-8555-555555555555";
const statuses = ["SUBMITTED", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "AWAITING_REVIEW", "CLOSED"] as const;
const actionsByStatus = {
  SUBMITTED: ["Tiếp nhận"],
  TRIAGED: ["Cập nhật đánh giá", "Phân công"],
  ASSIGNED: ["Đưa về tiếp nhận"],
  IN_PROGRESS: ["Đưa về tiếp nhận"],
  AWAITING_REVIEW: ["Duyệt và đóng", "Trả lại việc"],
  CLOSED: ["Mở lại"],
} as const;
const issue = (status: typeof statuses[number]) => ({
  id, originReportId: reportId, status, categoryCode: "ELECTRICAL", priority: "P1",
  dueAt: "2026-11-28T07:00:00.000Z", createdAt: "2026-11-23T07:00:00.000Z", closedAt: status === "CLOSED" ? "2026-11-25T07:00:00.000Z" : null,
  assigneeId: null, assignee: null, version: 3, reviewRequired: false, mergedIntoIssueId: null,
  reports: [{ reportId, issueId: id, description: "Đèn H2-03 không sáng", locationLabel: "A1 · tầng 2 · hành lang giữa", submittedAt: "2026-11-23T07:00:00.000Z", photos: [] }],
  history: [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", eventType: "ISSUE_TRIAGED", actorUserId: null, occurredAt: "2026-11-23T08:00:00.000Z", details: { priority: "P1" }, evidencePhotos: [] }],
});

for (const status of statuses) {
  test(`detail fixture ${status} shows sections`, async ({ page }) => {
    await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: issue(status), requestId: id } }));
    await page.route("**/api/manager/staff", route => route.fulfill({ json: { items: [{ id, name: "Demo staff" }], requestId: id } }));
    await page.goto(`/vi/manager/issues/${id}`);
    await expect(page.getByRole("heading", { name: "Chi tiết phiếu" })).toBeVisible();
    await expect(page.getByText("Đèn H2-03 không sáng")).toBeVisible();
    await page.getByRole("button", { name: "Xử lý" }).click();
    const allowed: readonly string[] = actionsByStatus[status];
    for (const label of new Set(Object.values(actionsByStatus).flat())) {
      const action = page.getByRole("button", { name: label, exact: true });
      if (allowed.includes(label)) await expect(action).toBeVisible();
      else await expect(action).toHaveCount(0);
    }
    await page.getByRole("button", { name: "Lịch sử" }).click();
    await expect(page.getByText("Quản lý tiếp nhận phiếu")).toBeVisible();
  });
}

test("manager triages with version and reloads fresh detail", async ({ page }) => {
  let current = issue("SUBMITTED");
  let sent: Record<string, unknown> | null = null;
  await page.route(`**/api/manager/issues/${id}/triage`, async route => {
    sent = route.request().postDataJSON();
    current = { ...issue("TRIAGED"), version: 4 };
    await route.fulfill({ json: { issue: current, event: { id, eventType: "ISSUE_TRIAGED" }, requestId: id } });
  });
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: current, requestId: id } }));
  await page.route("**/api/report-options", route => route.fulfill({ json: { categories: [{ code: "ELECTRICAL", nameVi: "Điện", nameEn: "Electrical" }] } }));
  await page.goto(`/vi/manager/issues/${id}`);
  await page.getByRole("button", { name: "Xử lý" }).click();
  await page.getByLabel("Loại sự cố").selectOption("ELECTRICAL");
  await page.getByLabel("Hạn xử lý").fill("2026-11-28T14:00");
  await page.getByRole("button", { name: "Tiếp nhận" }).click();
  await expect(page.getByText("Đã tiếp nhận", { exact: true })).toBeVisible();
  expect(sent).toEqual({ expectedVersion: 3, categoryCode: "ELECTRICAL", priority: "P1", dueAt: "2026-11-28T07:00:00.000Z" });
});

test("manager close requires evidence review", async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  let photoAvailable = false;
  const photo = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#202020" } }).png().toBuffer();
  const review = { ...issue("AWAITING_REVIEW"), history: [{ id, eventType: "WORK_SUBMITTED", actorUserId: null, occurredAt: "2026-11-25T08:00:00.000Z", details: { completionNote: "Đã thay đèn" }, evidencePhotos: [{ photoId: reportId, url: `/api/photos/${reportId}` }] }] };
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: review, requestId: id } }));
  await page.route(`**/api/manager/issues/${id}/close`, route => { sent = route.request().postDataJSON(); return route.fulfill({ json: { issue: review, event: { id }, requestId: id } }); });
  await page.route(`**/api/photos/${reportId}`, route => photoAvailable
    ? route.fulfill({ contentType: "image/png", body: photo })
    : route.fulfill({ status: 404 }));
  await page.goto(`/vi/manager/issues/${id}`);
  await page.getByRole("button", { name: "Xử lý" }).click();
  await expect(page.getByText("Đã thay đèn")).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Không thể xem ảnh" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Duyệt và đóng" })).toBeDisabled();
  await expect(page.getByLabel("Tôi đã xem ảnh minh chứng")).toBeDisabled();
  photoAvailable = true;
  await page.reload();
  await page.getByRole("button", { name: "Xử lý" }).click();
  await expect(page.getByLabel("Tôi đã xem ảnh minh chứng")).toBeEnabled();
  await page.getByLabel("Tôi đã xem ảnh minh chứng").check();
  await page.getByRole("button", { name: "Duyệt và đóng" }).click();
  expect(sent).toEqual({ expectedVersion: 3, evidenceReviewed: true });
});

test("manager assigns verified staff and sends current version", async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: issue("TRIAGED"), requestId: id } }));
  await page.route("**/api/manager/staff", route => route.fulfill({ json: { items: [{ id: reportId, name: "Demo staff" }], requestId: id } }));
  await page.route(`**/api/manager/issues/${id}/assign`, route => { sent = route.request().postDataJSON(); return route.fulfill({ json: { issue: issue("ASSIGNED"), event: { id }, requestId: id } }); });
  await page.goto(`/vi/manager/issues/${id}`);
  await page.getByRole("button", { name: "Xử lý" }).click();
  await page.getByLabel("Nhân viên được giao").selectOption(reportId);
  await page.getByRole("button", { name: "Phân công" }).click();
  expect(sent).toEqual({ expectedVersion: 3, assigneeId: reportId });
});

test("conflict reloads issue and shows stale version warning", async ({ page }) => {
  let current = issue("TRIAGED");
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: current, requestId: id } }));
  await page.route("**/api/manager/staff", route => route.fulfill({ json: { items: [{ id: reportId, name: "Demo staff" }], requestId: id } }));
  await page.route(`**/api/manager/issues/${id}/assign`, route => { current = { ...issue("ASSIGNED"), version: 4 }; return route.fulfill({ status: 409, json: { error: { code: "WORKFLOW_CONFLICT", message: "internal" }, requestId: id } }); });
  await page.goto(`/vi/manager/issues/${id}`);
  await page.getByRole("button", { name: "Xử lý" }).click();
  await page.getByLabel("Nhân viên được giao").selectOption(reportId);
  await page.getByRole("button", { name: "Phân công" }).click();
  await expect(page.locator(".vf-workflow-alert[role=alert]")).toContainText("Phiếu đã thay đổi");
  await expect(page.getByText("Phiên bản 4", { exact: true })).toBeVisible();
  await expect(page.getByText("internal")).toHaveCount(0);
});

for (const [status, action, label] of [["AWAITING_REVIEW", "return-work", "Trả lại việc"], ["CLOSED", "reopen", "Mở lại"], ["IN_PROGRESS", "return-to-triage", "Đưa về tiếp nhận"]] as const) {
  test(`${action} sends reason and version`, async ({ page }) => {
    let sent: Record<string, unknown> | null = null;
    await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: issue(status), requestId: id } }));
    await page.route(`**/api/manager/issues/${id}/${action}`, route => { sent = route.request().postDataJSON(); return route.fulfill({ json: { issue: issue(status), event: { id }, requestId: id } }); });
    await page.goto(`/vi/manager/issues/${id}`);
    await page.getByRole("button", { name: "Xử lý" }).click();
    await page.getByLabel("Lý do").fill("Cần kiểm tra lại");
    await page.getByRole("button", { name: label }).click();
    expect(sent).toEqual({ expectedVersion: 3, reason: "Cần kiểm tra lại" });
  });
}

test("merge comparison posts source target versions and reason", async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: issue("TRIAGED"), requestId: id } }));
  await page.route(`**/api/manager/issues/${reportId}?*`, route => route.fulfill({ json: { issue: { ...issue("SUBMITTED"), id: reportId }, requestId: id } }));
  await page.route("**/api/manager/merges", route => { sent = route.request().postDataJSON(); return route.fulfill({ status: 201, json: { merge: { id: reportId }, issues: {}, requestId: id } }); });
  await page.goto(`/vi/manager/issues/${id}`);
  await page.getByRole("button", { name: "Quan hệ gộp" }).click();
  await page.getByLabel("Mã phiếu nguồn").fill(reportId);
  await page.getByRole("button", { name: "Xem phiếu nguồn" }).click();
  await expect(page.getByRole("heading", { name: "Nguồn" })).toBeVisible();
  await page.locator(".vf-workflow-actions textarea").fill("Cùng một đèn bị hỏng");
  await page.getByLabel("Tôi đã kiểm tra nguồn, đích và lý do").check();
  await page.getByRole("button", { name: "Gộp phiếu" }).click();
  expect(sent).toEqual({ sourceIssueId: reportId, targetIssueId: id, expectedSourceVersion: 3, expectedTargetVersion: 3, reason: "Cùng một đèn bị hỏng" });
});

test("review-required issue can be reviewed with category, priority, due date and reason", async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  const merged = { ...issue("SUBMITTED"), categoryCode: null, dueAt: null, reviewRequired: true, reports: [...issue("SUBMITTED").reports, { reportId: id, issueId: reportId, description: "Ống nước rò rỉ", locationLabel: "A1 · tầng 2", location: { kind: "INDOOR", detail: "Phòng 2-15 - tủ điện phía Tây", latitude: null, longitude: null, snapshot: null }, submittedAt: "2026-11-23T07:00:00.000Z", photos: [] }] };
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: merged, requestId: id } }));
  await page.route("**/api/report-options", route => route.fulfill({ json: { categories: [{ code: "ELECTRICAL", nameVi: "Điện", nameEn: "Electrical" }] } }));
  await page.route(`**/api/manager/issues/${id}/review-after-unmerge`, route => { sent = route.request().postDataJSON(); return route.fulfill({ json: { issue: { ...merged, reviewRequired: false, status: "TRIAGED" }, event: { id }, requestId: id } }); });
  await page.goto(`/vi/manager/issues/${id}`);
  await expect(page.getByText("Phiếu nguồn cần được quản lý rà lại sau khi hủy gộp.")).toBeVisible();
  await expect(page.getByText("Phòng 2-15 - tủ điện phía Tây")).toBeVisible();
  await page.getByLabel("Loại sự cố").selectOption("ELECTRICAL");
  await page.getByLabel("Hạn xử lý").fill("2026-11-28T14:00");
  await page.getByLabel("Lý do rà lại nguồn").fill("Đã xác nhận đây là phiếu riêng");
  await page.getByRole("button", { name: "Xác nhận rà lại" }).click();
  expect(sent).toEqual({ expectedVersion: 3, categoryCode: "ELECTRICAL", priority: "P1", dueAt: "2026-11-28T07:00:00.000Z", reason: "Đã xác nhận đây là phiếu riêng" });
});

test("reverse uses mergeId and the displayed target version", async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  const mergeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const target = { ...issue("TRIAGED"), activeMerges: [{ id: mergeId, mergeId, sourceIssueId: reportId, targetIssueId: id, mergedAt: "2026-11-25T08:00:00.000Z", reason: "Duplicate" }] };
  const source = { ...issue("SUBMITTED"), id: reportId };
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: target, requestId: id } }));
  await page.route(`**/api/manager/issues/${reportId}?*`, route => route.fulfill({ json: { issue: source, requestId: id } }));
  await page.route(`**/api/manager/merges/${mergeId}/reverse`, route => { sent = route.request().postDataJSON(); return route.fulfill({ json: { merge: { id: mergeId }, issues: {}, requestId: id } }); });
  await page.goto(`/vi/manager/issues/${id}`);
  await page.getByRole("button", { name: "Quan hệ gộp" }).click();
  await page.getByLabel("Lý do hủy gộp").fill("Không trùng thiết bị");
  await page.getByRole("button", { name: "Hủy lần gộp này" }).click();
  await expect.poll(() => sent).toEqual({ expectedSourceVersion: 3, expectedTargetVersion: 3, reason: "Không trùng thiết bị" });
  await expect(page.getByRole("button", { name: "Chờ API hủy gộp và mergeId" })).toHaveCount(0);
});

test("reverse on a stale target reloads and requires a fresh reason", async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  const mergeId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  let current = { ...issue("TRIAGED"), activeMerges: [{ id: mergeId, mergeId, sourceIssueId: reportId, targetIssueId: id, mergedAt: "2026-11-25T08:00:00.000Z", reason: "Duplicate" }] };
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: current, requestId: id } }));
  await page.route(`**/api/manager/issues/${reportId}?*`, route => route.fulfill({ json: { issue: { ...issue("SUBMITTED"), id: reportId }, requestId: id } }));
  await page.route(`**/api/manager/merges/${mergeId}/reverse`, route => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 409, json: { error: { code: "MERGE_CONFLICT" }, requestId: id } });
  });
  await page.goto(`/vi/manager/issues/${id}`);
  await page.getByRole("button", { name: "Quan hệ gộp" }).click();
  await page.getByLabel("Lý do hủy gộp").fill("Không trùng thiết bị");
  current = { ...current, version: 4, status: "ASSIGNED" };
  await page.getByRole("button", { name: "Hủy lần gộp này" }).click();
  await expect(page.locator(".vf-workflow-alert[role=alert]")).toContainText("Phiếu đã thay đổi");
  await expect(page.getByText("Phiên bản 4", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Lý do hủy gộp")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Hủy lần gộp này" })).toBeDisabled();
  expect(sent).toEqual({ expectedSourceVersion: 3, expectedTargetVersion: 3, reason: "Không trùng thiết bị" });
});

test("mutation permission loss clears protected detail", async ({ page }) => {
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: issue("TRIAGED"), requestId: id } }));
  await page.route("**/api/manager/staff", route => route.fulfill({ json: { items: [{ id: reportId, name: "Demo staff" }], requestId: id } }));
  await page.route(`**/api/manager/issues/${id}/assign`, route => route.fulfill({ status: 403, json: { error: { code: "FORBIDDEN", message: "private" }, requestId: id } }));
  await page.goto(`/vi/manager/issues/${id}`);
  await page.getByRole("button", { name: "Xử lý" }).click();
  await page.getByLabel("Nhân viên được giao").selectOption(reportId);
  await page.getByRole("button", { name: "Phân công" }).click();
  await expect(page.getByRole("heading", { name: "Bạn không có quyền xem phiếu" })).toBeVisible();
  await expect(page.getByText("Đèn H2-03 không sáng")).toHaveCount(0);
});

test("changing source during fetch clears stale comparison", async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: issue("TRIAGED"), requestId: id } }));
  await page.route(`**/api/manager/issues/${reportId}?*`, async route => { await pending; await route.fulfill({ json: { issue: { ...issue("SUBMITTED"), id: reportId }, requestId: id } }).catch(() => {}); });
  await page.goto(`/vi/manager/issues/${id}`);
  await page.getByRole("button", { name: "Quan hệ gộp" }).click();
  await page.getByLabel("Mã phiếu nguồn").fill(reportId);
  await page.getByRole("button", { name: "Xem phiếu nguồn" }).click();
  await expect(page.getByRole("button", { name: "Đang tải phiếu nguồn…" })).toBeDisabled();
  await page.getByLabel("Mã phiếu nguồn").fill("77777777-7777-4777-8777-777777777777");
  release();
  await expect(page.getByRole("heading", { name: "Nguồn" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Xem phiếu nguồn" })).toBeEnabled();
});

test("detail distinguishes missing and forbidden responses", async ({ page }) => {
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ status: 404, json: { error: { code: "NOT_FOUND", message: "private diagnostic" }, requestId: id } }));
  await page.goto(`/en/manager/issues/${id}`);
  await expect(page.getByRole("heading", { name: "Issue not found" })).toBeVisible();
  await expect(page.getByText("private diagnostic")).toHaveCount(0);
});

test("English mobile detail keeps original report text and keyboard tabs", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ json: { issue: issue("TRIAGED"), requestId: id } }));
  await page.goto(`/en/manager/issues/${id}`);
  await expect(page.getByRole("heading", { name: "Issue details" })).toBeVisible();
  await expect(page.getByText("Đèn H2-03 không sáng")).toBeVisible();
  const handling = page.getByRole("button", { name: "Handling" });
  await handling.focus();
  await page.keyboard.press("Enter");
  await expect(handling).toHaveAttribute("aria-current", "page");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("forbidden detail shows a safe message", async ({ page }) => {
  await page.route(`**/api/manager/issues/${id}?*`, route => route.fulfill({ status: 403, json: { error: { message: "private" }, requestId: id } }));
  await page.goto(`/vi/manager/issues/${id}`);
  await expect(page.getByRole("heading", { name: "Bạn không có quyền xem phiếu" })).toBeVisible();
  await expect(page.getByText("private")).toHaveCount(0);
});
