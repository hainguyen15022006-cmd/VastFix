import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";
import sharp from "sharp";

// Use synthetic images and a disposable database; never run the demo mutations on shared data.
export async function checkCp5DemoBrowser({ base, users, call, detail, act, make, upload, location, root, pass }) {
  const evidenceDir = join(root, "cp5-demo");
  await mkdir(evidenceDir, { recursive: true });
  const verify = expect.configure({ timeout: 15000 });
  const recording = process.env.CP5_RECORD_VIDEO === "1";
  const checks = [], cues = [];
  const checked = message => { checks.push(message); pass(message); };
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  const status = page => page.locator(".vf-workflow-summary .vf-badge");
  const filter = "status=all&q=CP5-DEMO";
  const queue = base + "/vi/manager/issues?" + filter;
  const issueUrl = id => base + "/vi/manager/issues/" + id;
  const targetDescription = "CP5-DEMO A - Bóng đèn hành lang A21 tầng 4 không sáng";
  const sourceDescription = "CP5-DEMO B - Cùng bóng đèn tại hành lang A21 tầng 4 bị hỏng";
  const card = (label, color) => sharp(Buffer.from(`<svg width="480" height="270" xmlns="http://www.w3.org/2000/svg"><rect width="480" height="270" fill="${color}"/><rect x="18" y="18" width="444" height="234" rx="12" fill="none" stroke="white" stroke-width="3"/><text x="240" y="105" text-anchor="middle" fill="white" font-size="30" font-family="sans-serif">${label}</text><text x="240" y="153" text-anchor="middle" fill="white" font-size="22" font-family="sans-serif">A21 / FLOOR 4 / HALL</text><text x="240" y="204" text-anchor="middle" fill="white" font-size="17" font-family="sans-serif">SYNTHETIC TEST IMAGE</text></svg>`)).png().toBuffer();
  async function contextFor(viewport, record = false) {
    const context = await browser.newContext({ viewport, ...(record ? { recordVideo: { dir: join(evidenceDir, "raw-video"), size: viewport } } : {}) });
    await context.addCookies(users.manager.cookie.split("; ").map(pair => {
      const separator = pair.indexOf("=");
      return { name: pair.slice(0, separator), value: pair.slice(separator + 1), url: base };
    }));
    return context;
  }
  const fit = async page => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Page has horizontal overflow: " + page.url());
  const start = Date.now();
  async function capture(page, name, note, focus, fullPage = false) {
    if (focus) await focus.evaluate(element => element.scrollIntoView({ block: "center", inline: "nearest" }));
    await fit(page);
    if (note) cues.push({ elapsedMs: Date.now() - start, screenshot: name + ".png", note });
    await page.screenshot({ path: join(evidenceDir, name + ".png"), fullPage });
    if (recording && note) await page.waitForTimeout(1100);
  }
  async function loadedImage(image) {
    await verify(image).toBeVisible();
    await verify.poll(() => image.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  }
  const context = await contextFor({ width: 1280, height: 720 }, recording);
  const manager = await context.newPage();
  const video = manager.video();
  try {
    const targetPhoto = await upload("owner", "REPORT", undefined, await card("DEMO REPORT A", "#1b5676"));
    const sourcePhoto = await upload("sourceOwner", "REPORT", undefined, await card("DEMO REPORT B", "#6b498b"));
    const targetId = (await make("owner", targetDescription, location, { photoIds: [targetPhoto] })).issue.id;
    const sourceId = (await make("sourceOwner", sourceDescription, location, { photoIds: [sourcePhoto] })).issue.id;
    const originalTarget = (await detail(targetId)).reports[0];
    const originalSource = (await detail(sourceId)).reports[0];
    await manager.goto(queue);
    const targetRow = manager.getByRole("row").filter({ hasText: targetDescription });
    const sourceRow = manager.getByRole("row").filter({ hasText: sourceDescription });
    await verify(targetRow).toBeVisible();
    await verify(sourceRow).toBeVisible();
    assert.ok(await manager.locator(".vf-table-wrap").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await capture(manager, "01-queue", "Hai phiếu cùng vị trí ở hàng đợi", targetRow);
    await targetRow.getByRole("link", { name: "Mở chi tiết" }).click();
    await verify(status(manager)).toHaveText("Mới gửi");
    await verify(manager.getByText(originalTarget.reportId, { exact: true })).toBeVisible();
    await button(manager, "Xử lý").click();
    await manager.getByRole("combobox", { name: /^Loại sự cố/ }).selectOption("ELECTRICAL");
    await manager.getByRole("combobox", { name: /^Ưu tiên/ }).first().selectOption("P1");
    await button(manager, "Tiếp nhận").click();
    await verify(status(manager)).toHaveText("Đã tiếp nhận");
    await capture(manager, "02-triage", "Tiếp nhận và tính hạn từ SLA thử nghiệm");
    await button(manager, "Quan hệ gộp").click();
    await manager.getByLabel("Mã phiếu nguồn").fill(sourceId);
    await button(manager, "Xem phiếu nguồn").click();
    await verify(manager.locator(".vf-merge-comparison").getByText(sourceDescription)).toBeVisible();
    await capture(manager, "03-compare", "So sánh nguồn và đích", manager.locator(".vf-merge-comparison"));
    await manager.getByLabel("Lý do", { exact: true }).fill("Cùng bóng đèn và vị trí trong fixture diễn tập");
    await manager.getByLabel("Tôi đã kiểm tra nguồn, đích và lý do").check();
    await button(manager, "Gộp phiếu").click();
    await verify(manager.getByRole("link", { name: sourceId, exact: true })).toBeVisible();
    const merged = await detail(targetId);
    assert.deepEqual(merged.reports, [originalTarget, originalSource]);
    const mergeId = merged.activeMerges[0].mergeId;
    await button(manager, "Ảnh").click();
    for (const report of [originalTarget, originalSource]) {
      const article = manager.getByRole("article").filter({ hasText: report.reportId });
      await loadedImage(article.getByRole("img", { name: "Ảnh báo cáo" }));
    }
    await capture(manager, "04-merged-originals", "Hai báo cáo gốc và ảnh được giữ nguyên", manager.getByRole("article").filter({ hasText: originalSource.reportId }), true);
    await manager.goto(queue);
    await verify(targetRow).toBeVisible();
    await verify(sourceRow).toHaveCount(0);
    await capture(manager, "05-merged-queue", "Chỉ còn phiếu đích trong hàng đợi");
    await targetRow.getByRole("link", { name: "Mở chi tiết" }).click();
    await button(manager, "Quan hệ gộp").click();
    await manager.getByLabel("Lý do hủy gộp").fill("Diễn tập khôi phục phiếu nguồn");
    await button(manager, "Hủy lần gộp này").click();
    await verify(manager.getByRole("link", { name: sourceId, exact: true })).toHaveCount(0);
    const restored = await detail(sourceId);
    assert.equal(restored.reviewRequired, true);
    assert.deepEqual(restored.reports, [originalSource]);
    assert.deepEqual((await detail(targetId)).reports, [originalTarget]);
    await manager.goto(issueUrl(sourceId));
    await verify(manager.getByText("Phiếu nguồn cần được quản lý rà lại sau khi hủy gộp.", { exact: true })).toBeVisible();
    await button(manager, "Ảnh").click();
    const restoredArticle = manager.getByRole("article").filter({ hasText: originalSource.reportId });
    await loadedImage(restoredArticle.getByRole("img", { name: "Ảnh báo cáo" }));
    await capture(manager, "06-restored-source", "Nguồn trở lại với cùng Report ID, mô tả và ảnh", restoredArticle, true);
    await manager.goto(queue);
    await verify(sourceRow).toBeVisible();
    await targetRow.getByRole("link", { name: "Mở chi tiết" }).click();
    await button(manager, "Xử lý").click();
    await manager.getByLabel("Nhân viên được giao").selectOption(users.staff.id);
    await button(manager, "Phân công").click();
    await verify(status(manager)).toHaveText("Đã phân công");
    await capture(manager, "07-assigned", "Phân công nhân viên");
    await act("staff", targetId, "start");
    const proof = await upload("staff", "WORK_EVIDENCE", targetId, await card("DEMO EVIDENCE", "#24654a"));
    await act("staff", targetId, "submit", { completionNote: "Fixture: đã thay bóng và kiểm tra hoạt động", evidencePhotoIds: [proof] });
    await button(manager, "Tải lại").click();
    await verify(status(manager)).toHaveText("Chờ kiểm tra");
    await loadedImage(manager.getByRole("img", { name: "Ảnh minh chứng" }));
    await verify(button(manager, "Duyệt và đóng")).toBeDisabled();
    await manager.getByLabel("Tôi đã xem ảnh minh chứng").check();
    await capture(manager, "08-evidence", "Đã xem minh chứng do nhân viên nộp", manager.getByRole("img", { name: "Ảnh minh chứng" }));
    await verify(button(manager, "Duyệt và đóng")).toBeEnabled();
    await button(manager, "Duyệt và đóng").click();
    await verify(status(manager)).toHaveText("Đã đóng");
    const closed = await detail(targetId);
    const closeEvent = closed.history.filter(event => event.eventType === "ISSUE_CLOSED");
    assert.equal(closeEvent.length, 1);
    await capture(manager, "09-closed", "Phiếu đã đóng trên dữ liệu thật", status(manager));
    checked("SO5 browser merge/reverse preserves Report IDs and decoded photos; assignment, staff submit and manager close on PostgreSQL");

    await manager.goto(base + "/vi/manager/map?" + filter);
    await verify(manager.getByRole("heading", { name: "Thống kê theo bộ lọc" })).toBeVisible();
    await verify(manager.getByRole("link", { name: targetDescription })).toBeVisible();
    await verify(manager.getByRole("link", { name: sourceDescription })).toBeVisible();
    const queueLink = manager.getByRole("link", { name: "Mở hàng đợi với bộ lọc này" });
    const query = new URL(await queueLink.getAttribute("href"), base).searchParams;
    assert.ok(query.get("asOf"));
    const [map, metrics, overview, filteredQueue] = await Promise.all([
      call("manager", "issue-map?" + query), call("manager", "manager/metrics?" + query),
      call("manager", "manager/overview?" + query), call("manager", "manager/issues?" + query),
    ]);
    assert.equal(map.total, 2);
    assert.equal(metrics.total, 2);
    assert.equal(overview.total, 2);
    assert.deepEqual(new Set(filteredQueue.items.map(item => item.issueId)), new Set([targetId, sourceId]));
    assert.equal(overview.byStatus.CLOSED, 1);
    assert.equal(overview.byStatus.SUBMITTED, 1);
    assert.equal(metrics.asOf, overview.asOf);
    assert.equal(map.asOf, metrics.asOf);
    await capture(manager, "10-statistics", "Thống kê cùng bộ lọc, cùng mốc thời gian", manager.getByRole("heading", { name: "Thống kê theo bộ lọc" }));
    await queueLink.click();
    await verify(targetRow).toBeVisible();
    await verify(sourceRow).toBeVisible();
    checked("SO4 filtered map, metrics, overview and queue agree on two issues and shared asOf");
    await context.close();
    if (video) await video.saveAs(join(evidenceDir, "manager-demo.webm"));

    const mobileContext = await contextFor({ width: 390, height: 844 });
    const mobile = await mobileContext.newPage();
    await mobile.goto(queue);
    await verify(mobile.getByText(targetDescription, { exact: true })).toBeVisible();
    const menu = button(mobile, "Menu");
    await verify(menu).toHaveAttribute("aria-expanded", "false");
    await verify(mobile.getByRole("navigation", { name: "Điều hướng chính" })).toBeHidden();
    const heading = await mobile.getByRole("heading", { name: "Hàng đợi sự cố" }).boundingBox();
    await capture(mobile, "11-mobile-queue", null);
    assert.ok(heading && heading.y >= 0 && heading.y + heading.height < 844, "Queue heading must be visible without scrolling: " + JSON.stringify(heading));
    await menu.focus();
    await mobile.keyboard.press("Enter");
    await verify(menu).toHaveAttribute("aria-expanded", "true");
    await capture(mobile, "12-mobile-menu", null);
    await menu.click();
    await mobile.goto(issueUrl(targetId));
    await verify(status(mobile)).toHaveText("Đã đóng");
    await capture(mobile, "13-mobile-detail", null);
    await mobile.goto(base + "/vi/manager/map?" + filter);
    await verify(mobile.getByRole("heading", { name: "Thống kê theo bộ lọc" })).toBeVisible();
    await capture(mobile, "14-mobile-statistics", null, mobile.getByRole("heading", { name: "Thống kê theo bộ lọc" }));
    await mobile.getByRole("link", { name: "English", exact: true }).click();
    await verify(mobile.getByRole("heading", { name: "Filtered statistics" })).toBeVisible();
    assert.equal(new URL(mobile.url()).searchParams.get("q"), "CP5-DEMO");
    assert.equal(new URL(mobile.url()).searchParams.get("status"), "all");
    await fit(mobile);
    await mobileContext.close();
    checked("SO4 1280x720 projector and 390x844 mobile, accessible menu, no page overflow, VI/EN filter retention");
    await writeFile(join(evidenceDir, "results.json"), JSON.stringify({
      checks, location: "A21 / floor 4 / HALL (synthetic demo)", targetId, sourceId,
      targetReportId: originalTarget.reportId, sourceReportId: originalSource.reportId,
      targetPhoto, sourcePhoto, proof, mergeId, closeEventId: closeEvent[0].id,
      asOf: metrics.asOf, counts: { map: map.total, metrics: metrics.total, overview: overview.total, queue: filteredQueue.items.length },
      byStatus: overview.byStatus, projector: "1280x720", mobile: "390x844", mobileHeadingY: heading.y, recording, cues,
      database: "disposable PostgreSQL", browser: "Chrome", images: "synthetic test cards", sla: "provisional demo policy",
    }, null, 2));
    console.log("CP5 SO4/SO5 evidence: " + evidenceDir);
  } catch (error) {
    if (!manager.isClosed()) await manager.screenshot({ path: join(evidenceDir, "failure.png"), fullPage: true }).catch(() => {});
    console.error("CP5 demo evidence: " + evidenceDir);
    throw error;
  } finally {
    await browser.close();
  }
}
