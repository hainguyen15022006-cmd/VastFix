import { expect, test, type Page } from "@playwright/test";
const id = "88888888-8888-4888-8888-888888888888";
const photoId = "77777777-7777-4777-8777-777777777777";
const requestId = "44444444-4444-4444-8444-444444444444";
const item = { id, description: "Đèn H2-03 không sáng\nTừ sáng nay", locationLabel: "A1 · Tầng 2 · Hành lang", status: "ASSIGNED", updatedAt: "2026-11-29T03:00:00Z", version: 3, dueAt: "2026-12-01T10:00:00Z", merged: false, reviewRequired: false, photos: [], evidencePhotos: [], returnReason: null, events: [] };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
function wire(v: Omit<typeof item, "photos" | "evidencePhotos" | "events"> & { photos: {id:string}[]; evidencePhotos: {id:string}[]; events: {id:string;type:string;note:string|null;createdAt:string}[] }) {
  return { id: v.id, originReportId: photoId, status: v.status, categoryCode: "ELECTRICAL", priority: "P1", dueAt: v.dueAt,
    createdAt: v.updatedAt, closedAt: null, assigneeId: id, assignee: { id, name: "Staff" }, version: v.version,
    reviewRequired: v.reviewRequired, mergedIntoIssueId: v.merged ? photoId : null,
    reports: [{ reportId: photoId, issueId: id, description: v.description, locationLabel: v.locationLabel, location: { kind: "INDOOR", detail: "Phòng 205, bóng đèn cạnh cửa", latitude: null, longitude: null, snapshot: null }, submittedAt: v.updatedAt,
      photos: v.photos.map((p: {id:string}) => ({photoId:p.id,url:`/api/photos/${p.id}`})) }],
    history: [...v.events.map((e: {id:string;type:string;note:string|null;createdAt:string}) => ({id:e.id,eventType:e.type,actorUserId:id,occurredAt:e.createdAt,details:{reason:e.note},evidencePhotos:[]})),
      ...v.evidencePhotos.map((p: {id:string}) => ({id:p.id,eventType:"WORK_SUBMITTED",actorUserId:id,occurredAt:v.updatedAt,details:{},evidencePhotos:[{photoId:p.id,url:`/api/photos/${p.id}`}]}))] };
}
async function detail(page: Page, overrides = {}, locale = "vi") {
  await page.route(`**/api/staff/issues/${id}?*`, r => r.fulfill({ json: { issue: wire({ ...item, ...overrides }), requestId } }));
  await page.goto(`/${locale}/staff/issues/${id}`);
  await expect(page.getByText(item.description, { exact: true })).toBeVisible();
}

test("CP2 fixture: staff starts once, records exact notes and submits uploaded evidence", async ({ page }) => {
  let state = { ...item }, starts = 0;
  await page.route(`**/api/staff/issues/${id}?*`, r => r.fulfill({ json: { issue: wire(state), requestId } }));
  await page.route(`**/api/staff/issues/${id}/start`, async r => {
    starts++; expect(r.request().postDataJSON()).toEqual({ expectedVersion: 3 });
    await new Promise(resolve => setTimeout(resolve, 150));
    state = { ...state, status: "IN_PROGRESS", version: 4 };
    return r.fulfill({ json: { issue: wire(state), requestId } });
  });
  await page.route(`**/api/staff/issues/${id}/progress`, r => {
    expect(r.request().postDataJSON()).toEqual({ expectedVersion: 4, progressNote: "  Kiểm tra đèn\nĐã thay bóng  ", materials: "Bóng LED: 1 cái" });
    state = { ...state, version: 5 }; return r.fulfill({ json: { issue: wire(state), requestId } });
  });
  await page.route("**/api/uploads", r => {
    expect(r.request().postData()).toContain('name="purpose"\r\n\r\nWORK_EVIDENCE');
    expect(r.request().postData()).toContain(id);
    return r.fulfill({ status: 201, json: { photo: { photoId }, requestId } });
  });
  await page.route(`**/api/staff/issues/${id}/submit`, r => {
    expect(r.request().postDataJSON()).toEqual({ expectedVersion: 5, completionNote: "Đã thay và kiểm tra.", evidencePhotoIds: [photoId] });
    state = { ...state, status: "AWAITING_REVIEW", version: 6 };
    return r.fulfill({ json: { issue: wire(state), requestId } });
  });
  await page.goto(`/vi/staff/issues/${id}`);
  await page.getByRole("button", { name: "Bắt đầu xử lý" }).dblclick();
  await expect(page.getByLabel("Ghi chú tiến độ *")).toBeVisible(); expect(starts).toBe(1);
  await page.getByLabel("Ghi chú tiến độ *").fill("  Kiểm tra đèn\nĐã thay bóng  ");
  await page.getByLabel("Vật tư đã dùng", { exact: false }).fill("Bóng LED: 1 cái");
  await page.getByRole("button", { name: "Lưu tiến độ" }).click();
  await expect(page.getByLabel("Ghi chú tiến độ *")).toHaveValue("");
  await page.getByLabel("Ghi chú hoàn thành *").fill("Đã thay và kiểm tra.");
  await page.getByRole("button", { name: "Gửi quản lý duyệt" }).click();
  await expect(page.getByRole("status")).toContainText("ít nhất một ảnh");
  await page.getByLabel("Chọn ảnh").setInputFiles({ name: "evidence.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Tải ảnh lên", exact: true }).click();
  await expect(page.getByText("Đã tải lên", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Gửi quản lý duyệt" }).click();
  await expect(page.getByText("Đã nộp, đang chờ", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Gửi quản lý duyệt" })).toHaveCount(0);
  await page.reload(); await expect(page.getByText("Đã nộp, đang chờ", { exact: false })).toBeVisible();
});

test("CP2 fixture: 409 locks writes until reload", async ({ page }) => {
  await page.route(`**/api/staff/issues/${id}/start`, r => r.fulfill({ status: 409, json: { requestId } }));
  await detail(page);
  await page.getByRole("button", { name: "Bắt đầu xử lý" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Dữ liệu đã thay đổi");
  await expect(page.getByRole("button", { name: "Bắt đầu xử lý" })).toBeDisabled();
  await page.getByRole("button", { name: "Tải lại dữ liệu" }).click();
  await expect(page.getByRole("button", { name: "Bắt đầu xử lý" })).toBeEnabled();
});

for (const status of [401, 403]) test(`CP2 fixture: ${status} clears private detail after action`, async ({ page }) => {
  await page.route(`**/api/staff/issues/${id}/start`, r => r.fulfill({ status, json: { requestId } }));
  await detail(page); await page.getByRole("button", { name: "Bắt đầu xử lý" }).click();
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await expect(page.getByText(item.description, { exact: true })).toHaveCount(0);
});
for (const flag of ["merged", "reviewRequired"]) test(`CP2 fixture: ${flag} locks work`, async ({ page }) => {
  await detail(page, { [flag]: true }); await expect(page.getByRole("button", { name: "Bắt đầu xử lý" })).toBeDisabled();
});

test("CP2 fixture: return reason, old evidence and mobile English layout", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/photos/**", r => r.fulfill({ contentType: "image/png", body: png }));
  await detail(page, { status: "IN_PROGRESS", returnReason: "Cần kiểm tra lại\nĐèn còn nhấp nháy", evidencePhotos: [{ id: photoId }], events: [{ id: photoId, type: "WORK_RETURNED", note: "Cần kiểm tra lại\nĐèn còn nhấp nháy", createdAt: item.updatedAt }] }, "en");
  await expect(page.getByText("Cần kiểm tra lại\nĐèn còn nhấp nháy", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("img")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Submit for review" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("cp2-staff-mobile-en.png"), fullPage: true });
});

test("CP2 fixture: upload rejects invalid files, retries and preserves completion draft", async ({ page }) => {
  await detail(page, { status: "IN_PROGRESS" });
  await page.getByLabel("Ghi chú hoàn thành *").fill("Đã sửa\nChờ kiểm tra");
  await page.getByLabel("Chọn ảnh").setInputFiles({ name: "bad.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") });
  await expect(page.locator("main").getByRole("alert")).toContainText("Chỉ nhận ảnh");
  await page.getByLabel("Chọn ảnh").setInputFiles({ name: "large.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(page.locator("main").getByRole("alert")).toContainText("5 MB");
  let uploads = 0;
  await page.route("**/api/uploads", r => ++uploads === 1 ? r.abort() : r.fulfill({ status: 201, json: { photo: { photoId }, requestId } }));
  await page.getByLabel("Chọn ảnh").setInputFiles({ name: "evidence.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Tải ảnh lên", exact: true }).click();
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.getByText("Đã tải lên", { exact: true })).toBeVisible();
  await page.route(`**/api/staff/issues/${id}/submit`, r => r.fulfill({ status: 422, json: { requestId } }));
  await page.getByRole("button", { name: "Gửi quản lý duyệt" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Dữ liệu không hợp lệ");
  await expect(page.getByLabel("Ghi chú hoàn thành *")).toHaveValue("Đã sửa\nChờ kiểm tra");
  await expect(page.getByText("Đã tải lên", { exact: true })).toBeVisible();
});

test("CP2 fixture: pagination failure retains records, auth failure clears them", async ({ page }) => {
  let fail = 500;
  await page.route("**/api/my/reports?*", r => r.request().url().includes("cursor=")
    ? r.fulfill({ status: fail, json: { requestId } })
    : r.fulfill({ json: { items: [item], nextCursor: "next-page", requestId } }));
  await page.goto("/vi/my-reports");
  await page.getByRole("button", { name: "Tải thêm" }).click();
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await expect(page.getByRole("link", { name: item.description })).toBeVisible();
  fail = 403;
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.getByRole("link", { name: item.description })).toHaveCount(0);
});

test("CP2 fixture: reporter detail is read only and photos use protected IDs", async ({ page }, info) => {
  await page.route(`**/api/my/reports/${id}?*`, r => r.fulfill({ json: { item: { ...item, photos: [{ id: photoId }] }, requestId } }));
  await page.route("**/api/photos/**", r => r.fulfill({ contentType: "image/png", body: png }));
  await page.goto(`/vi/my-reports/${id}`);
  await expect(page.getByRole("img")).toHaveAttribute("src", `/api/photos/${photoId}?attempt=0`);
  await expect(page.getByRole("button", { name: "Bắt đầu xử lý" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Xóa khỏi bản nháp" })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("cp2-report-desktop.png"), fullPage: true });
});

test("CP2 fixture: malformed response never unlocks actions", async ({ page }) => {
  await page.route(`**/api/staff/issues/${id}?*`, r => r.fulfill({ json: { issue: { ...wire(item), version: "3" }, requestId } }));
  await page.goto(`/vi/staff/issues/${id}`);
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bắt đầu xử lý" })).toHaveCount(0);
});

test("CP2 fixture: upload authorization loss removes private job content", async ({ page }) => {
  await detail(page, { status: "IN_PROGRESS" });
  await page.route("**/api/uploads", r => r.fulfill({ status: 403, json: { requestId } }));
  await page.getByLabel("Chọn ảnh").setInputFiles({ name: "evidence.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Tải ảnh lên", exact: true }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("không còn quyền");
  await expect(page.getByText(item.description, { exact: true })).toHaveCount(0);
});

test("CP2 fixture: removing an uploaded draft calls DELETE and keeps it on conflict", async ({ page }) => {
  await detail(page, { status: "IN_PROGRESS" });
  await page.route("**/api/uploads", r => r.fulfill({ status: 201, json: { photo: { photoId }, requestId } }));
  let deletes = 0;
  await page.route(`**/api/photos/${photoId}`, r => {
    expect(r.request().method()).toBe("DELETE");
    return r.fulfill({ status: ++deletes === 1 ? 409 : 200, json: { requestId } });
  });
  await page.getByLabel("Chọn ảnh").setInputFiles({ name: "draft.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Tải ảnh lên", exact: true }).click();
  await expect(page.getByText("Đã tải lên", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Xóa khỏi bản nháp" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText("Dữ liệu đã thay đổi");
  await expect(page.getByText("draft.png", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Xóa khỏi bản nháp" }).click();
  await expect(page.getByText("draft.png", { exact: true })).toHaveCount(0);
  expect(deletes).toBe(2);
});

test("CP2 fixture: reload removes consumed draft after a committed submit loses its follow-up response", async ({ page }) => {
  let committed = false, failRead = false;
  await page.route(`**/api/staff/issues/${id}?*`, r => {
    if (failRead) { failRead = false; return r.abort(); }
    return r.fulfill({ json: { issue: wire({ ...item, status: "IN_PROGRESS", evidencePhotos: committed ? [{id:photoId}] : [] }), requestId } });
  });
  await page.route("**/api/uploads", r => r.fulfill({ status: 201, json: { photo: { photoId }, requestId } }));
  await page.route(`**/api/staff/issues/${id}/submit`, r => {
    committed = true; failRead = true;
    return r.fulfill({ json: { issue: { id, version: 4, status: "AWAITING_REVIEW" }, requestId } });
  });
  await page.goto(`/vi/staff/issues/${id}`);
  await page.getByLabel("Ghi chú hoàn thành *").fill("Đã nộp, response bị mất");
  await page.getByLabel("Chọn ảnh").setInputFiles({ name: "consumed.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Tải ảnh lên", exact: true }).click();
  await expect(page.getByText("Đã tải lên", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Gửi quản lý duyệt" }).click();
  await expect(page.locator("main").getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Gửi quản lý duyệt" })).toBeDisabled();
  await page.getByRole("button", { name: "Tải lại dữ liệu" }).click();
  await expect(page.getByRole("button", { name: "Gửi quản lý duyệt" })).toBeEnabled();
  await expect(page.getByText("consumed.png", { exact: true })).toHaveCount(0);
});


test("CP2 staff preserves precise indoor location", async ({ page }) => {
  await detail(page);
  await expect(page.getByText("Chi tiết vị trí: Phòng 205, bóng đèn cạnh cửa")).toBeVisible();
});

test("CP2 revoked work upload 404 clears protected job", async ({ page }) => {
  await detail(page, { status: "IN_PROGRESS" });
  await page.route("**/api/uploads", r => r.fulfill({ status: 404, json: { requestId } }));
  await page.getByLabel("Chọn ảnh").setInputFiles({ name: "revoked.png", mimeType: "image/png", buffer: png });
  await page.getByRole("button", { name: "Tải ảnh lên", exact: true }).click();
  await expect(page.getByText(item.description, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Gửi quản lý duyệt" })).toHaveCount(0);
});
