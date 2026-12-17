// Real CP2 browser + API + database verification. Test identities only; no production DB.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { hashPassword } from "better-auth/crypto";
import { chromium, expect } from "@playwright/test";
import sharp from "sharp";

const port = Number(process.env.DUONG_TEST_PORT || 3138), dbPort = Number(process.env.DUONG_TEST_DB_PORT || 55488);
const baseURL = `http://127.0.0.1:${port}`;
const password = randomBytes(24).toString("hex"), dbPassword = randomBytes(24).toString("hex");
await mkdir("data/private", { recursive: true });
const root = await mkdtemp(resolve("data/private/duong-cp2-"));
const cp34 = process.argv.includes("--cp34");
const evidence = resolve(cp34 ? "test-results/duong-cp34-real" : "test-results/duong-cp2-real"); await mkdir(evidence, { recursive: true });
let dbLogs = "", webLogs = "", db, web, browser, started = false;
const pg = new EmbeddedPostgres({ databaseDir: join(root, "postgres"), user: "postgres", password: dbPassword, port: dbPort,
  persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-h", "127.0.0.1"],
  onLog: s => { dbLogs += s; }, onError: s => { dbLogs += String(s); } });
const env = { ...process.env, DATABASE_URL: `postgresql://postgres:${dbPassword}@127.0.0.1:${dbPort}/postgres?schema=public`,
  BETTER_AUTH_URL: baseURL, BETTER_AUTH_SECRET: randomBytes(48).toString("hex"), VASTFIX_DEMO_AUTH: "0",
  VASTFIX_UPLOAD_DIR: join(root, "photos"), FASTAPI_BASE_URL: process.env.DUONG_TEST_AI_URL || "http://127.0.0.1:1", DUPLICATE_TIMEOUT_MS: process.env.DUONG_TEST_AI_URL ? "2500" : "100", NEXT_TELEMETRY_DISABLED: "1" };
const checks = [];
function pass(s) { checks.push(s); console.log("PASS " + s); }
function child(args) { const p = spawn(process.execPath, args, { env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  p.stdout.on("data", c => webLogs += c); p.stderr.on("data", c => webLogs += c); return p; }
const users = {};
async function call(context, path, body, status = 200) {
  const response = body === undefined ? await context.request.get(path) : await context.request.post(path, { data: body, headers: { Origin: baseURL } });
  const data = await response.json(); assert.equal(response.status(), status, `${path} ${JSON.stringify(data)}`); return data;
}
try {
  await pg.initialise(); await pg.start(); started = true;
  db = pg.getPgClient(); await db.connect();
  for (const folder of (await readdir("database-starter/prisma/migrations", { withFileTypes: true })).filter(e => e.isDirectory()).map(e => e.name).sort())
    await db.query(await readFile(join("database-starter/prisma/migrations", folder, "migration.sql"), "utf8"));
  assert.equal((await once(child(["--import", "tsx", "database-starter/prisma/seed.ts"]), "exit"))[0], 0, "seed failed");
  const hash = await hashPassword(password);
  for (const [name, role] of Object.entries({ reporter: "REPORTER", other: "REPORTER", staff: "STAFF", staffB: "STAFF", manager: "MANAGER" })) {
    const id = randomUUID(), email = `${name.toLowerCase()}.cp2@usth.edu.vn`;
    await db.query('INSERT INTO "User" (id,email,name,role,"emailVerified") VALUES ($1,$2,$3,$4,true)', [id,email,name,role]);
    await db.query('INSERT INTO "Account" (id,"userId","accountId","providerId",password) VALUES ($1,$2,$3,\'credential\',$4)', [randomUUID(),id,id,hash]);
    users[name] = { id,email };
  }
  web = child(["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)]);
  let ready = false;
  for (let i = 0; i < 60 && web.exitCode === null; i++) {
    try { if ((await fetch(baseURL + "/api/health")).ok) { ready = true; break; } } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  assert.ok(ready, "web not ready");
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  for (const user of Object.values(users)) {
    user.context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 },
      ...(cp34 && user === users.reporter && process.env.DUONG_RECORD_VIDEO === "1" ? { recordVideo: { dir: evidence } } : {}) });
    // Real Better Auth sessions; seeded test accounts are not an authorization bypass.
    const signIn = () => user.context.request.post("/api/auth/sign-in/email", { data: { email: user.email, password }, headers: { Origin: baseURL } });
    let r = await signIn();
    if (r.status() === 429) { await new Promise(resolve => setTimeout(resolve, Math.min(60, Number(r.headers()["x-retry-after"] || 10) + 1) * 1000)); r = await signIn(); }
    assert.equal(r.status(), 200, "real sign-in");
  }
  const anon = await browser.newContext({ baseURL });
  await call(anon, "/api/my/reports", undefined, 401);
  const reporter = users.reporter.context, staff = users.staff.context, manager = users.manager.context;
  const p = await reporter.newPage();
  const image = await sharp({ create: { width: 320, height: 180, channels: 3, background: "#217d76" } }).png().toBuffer();
  await p.goto("/vi/reports/new");
  await p.locator("#description").fill("[CP2-DEMO] Đèn H2-03 không sáng\nDữ liệu diễn tập");
  await p.getByRole("radio", { name: "Ngoài trời" }).check();
  await p.locator("#location-detail").fill("Khu diễn tập - không phải khảo sát thực");
  await p.getByLabel("Chọn ảnh").setInputFiles({ name: "demo.png", mimeType: "image/png", buffer: image });
  await p.getByRole("button", { name: "Tải ảnh lên", exact: true }).click();
  await expect(p.getByText("Đã tải lên", { exact: true })).toBeVisible();
  const receiptPromise = p.waitForResponse(r => r.url().endsWith("/api/reports") && r.request().method() === "POST");
  await p.getByRole("button", { name: "Gửi báo cáo mới" }).click();
  const receiptResponse = await receiptPromise; assert.equal(receiptResponse.status(), 201);
  const receipt = await receiptResponse.json(), id = receipt.issue.id, reportId = receipt.report.id;
  await p.goto("/vi/my-reports"); await p.getByRole("link", { name: "[CP2-DEMO] Đèn H2-03 không sáng", exact: false }).click();
  await expect(p.getByRole("img")).toBeVisible();
  const own = await call(reporter, `/api/my/reports/${reportId}`), originalPhoto = own.item.photos[0].id;
  await call(users.other.context, `/api/my/reports/${reportId}`, undefined, 404);
  assert.equal((await users.other.context.request.get(`/api/photos/${originalPhoto}`)).status(), 404);
  assert.equal((await call(users.other.context, "/api/my/reports")).items.length, 0);
  assert.equal((await call(reporter, "/api/my/reports?status=CLOSED")).items.length, 0);
  pass("Reporter creates a real report with uploaded photo; my-reports ownership and photo access enforced");
  if (cp34) {
    await p.goto("/vi/issues/" + id + "/summary");
    await p.getByRole("button", {name:"Theo dõi",exact:true}).click();
    await expect(p.getByRole("button", {name:"Bỏ theo dõi",exact:true})).toBeVisible();
    await p.goto("/vi/followed-issues");
    await expect(p.locator("main").getByRole("link", {name:"[CP2-DEMO] Đèn H2-03",exact:false})).toBeVisible();
    await p.reload();
    await p.getByRole("button", {name:"Bỏ theo dõi",exact:true}).click();
    await expect(p.locator("main").getByText("Chưa có kết quả.")).toBeVisible();
    const count = await db.query('SELECT count(*)::int AS n FROM "Report" WHERE "reporterId"=$1', [users.reporter.id]);
    assert.equal(count.rows[0].n, 1);
    pass("CP3 follow persists across reload, unfollow removes it, and neither action creates a Report");
    await p.goto("/vi/my-reports/" + reportId);
  }
  const detail = async () => (await call(manager, `/api/manager/issues/${id}`)).issue;
  const action = async (slug, fields = {}) => call(manager, `/api/manager/issues/${id}/${slug}`, { expectedVersion: (await detail()).version, ...fields });
  await action("triage", { categoryCode: "ELECTRICAL", priority: "P1", dueAt: new Date(Date.now() + 86400000).toISOString() });
  await action("assign", { assigneeId: users.staff.id });
  await call(users.staffB.context, `/api/staff/issues/${id}`, undefined, 404);
  await call(reporter, "/api/staff/issues", undefined, 403);
  const s = await staff.newPage(); await s.goto("/vi/staff/issues");
  await s.getByRole("link", { name: "[CP2-DEMO] Đèn H2-03", exact: false }).click();
  await s.getByRole("button", { name: "Bắt đầu xử lý" }).click();
  await s.getByLabel("Ghi chú tiến độ *").fill("Kiểm tra nguồn\nĐã thay bóng thử nghiệm");
  await s.getByLabel("Vật tư đã dùng", { exact: false }).fill("Bóng LED: 1 cái");
  await s.getByRole("button", { name: "Lưu tiến độ" }).click();
  await expect(s.getByLabel("Ghi chú tiến độ *")).toHaveValue("");
  await s.reload();
  await expect(s.getByText("Kiểm tra nguồn\nĐã thay bóng thử nghiệm\nBóng LED: 1 cái", { exact: true })).toBeVisible();
  pass("Assigned staff starts and saves progress/materials through UI; reload reads real persisted history");
  async function submitWork(note) {
    await s.getByLabel("Ghi chú hoàn thành *").fill(note);
    await s.getByLabel("Chọn ảnh").setInputFiles({ name: "work.png", mimeType: "image/png", buffer: image });
    await s.getByRole("button", { name: "Tải ảnh lên", exact: true }).click();
    await expect(s.getByText("Đã tải lên", { exact: true })).toBeVisible();
    await s.getByRole("button", { name: "Gửi quản lý duyệt" }).click();
    await expect(s.getByText("Đã nộp, đang chờ", { exact: false })).toBeVisible();
  }
  await submitWork("Lần 1: hoàn thành diễn tập");
  await action("return-work", { reason: "Kiểm tra lại độ sáng" }); await s.reload();
  await expect(s.getByText("Kiểm tra lại độ sáng", { exact: true }).first()).toBeVisible();
  await expect(s.getByRole("img")).toHaveCount(2);
  await s.setViewportSize({ width: 390, height: 844 });
  assert.ok(await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await s.screenshot({ path: join(evidence, "staff-returned-mobile.png"), fullPage: true });
  await submitWork("Lần 2: đã kiểm tra lại");
  const beforeClose = await detail();
  assert.equal(beforeClose.history.filter(e => e.eventType === "WORK_SUBMITTED").length, 2);
  assert.equal(beforeClose.history.flatMap(e => e.evidencePhotos).length, 2);
  await action("close", { evidenceReviewed: true }); await s.reload();
  await expect(s.getByText("Phiếu đã được quản lý đóng.")).toBeVisible();
  await expect(s.getByRole("button", { name: "Gửi quản lý duyệt" })).toHaveCount(0);
  pass("Real upload/submit, manager return, second submission and close preserve both evidence histories");
  await p.reload(); await expect(p.getByText("Phiếu đã được quản lý đóng.")).toBeVisible();
  const after = (await call(reporter, `/api/my/reports/${reportId}`)).item;
  assert.equal(after.description, own.item.description); assert.equal(after.photos[0].id, originalPhoto);
  assert.equal(after.evidencePhotos.length, 2); assert.ok(after.events.every(e => e.note === null));
  assert.equal(JSON.stringify(after).includes(users.staff.id), false);
  await p.screenshot({ path: join(evidence, "reporter-closed-desktop.png"), fullPage: true });
  if (cp34) {
    await p.getByRole("radio", { name: "Chưa hài lòng" }).check();
    await expect(p.getByRole("button", {name:"Gửi phản hồi"})).toBeDisabled();
    await p.getByLabel("Ghi chú hoặc lý do").fill("Đèn vẫn nhấp nháy trong ca kiểm thử");
    await p.getByRole("button", {name:"Gửi phản hồi"}).click();
    await expect(p.getByText("Bạn đã gửi phản hồi cho lần đóng này.")).toBeVisible();
    await p.reload();
    await expect(p.getByText("Bạn đã gửi phản hồi cho lần đóng này.")).toBeVisible();
    await p.screenshot({ path: join(evidence, "cp3-feedback.png"), fullPage: true });
    await p.getByRole("link", {name:"Báo hỏng lại"}).click();
    await p.locator("#description").fill("[CP4] Đèn tái phát");
    await p.getByRole("radio", {name:"Ngoài trời"}).check();
    await p.locator("#location-detail").fill("Khu diễn tập");
    await p.getByText("Thêm tọa độ (không bắt buộc)", {exact:true}).click();
    await p.getByLabel("Vĩ độ", {exact:true}).fill("21.04");
    await p.getByLabel("Kinh độ", {exact:true}).fill("105.8");
    await p.getByRole("button", {name:"Gợi ý loại sự cố"}).click();
    if (process.env.DUONG_TEST_AI_URL) {
      await expect(p.getByText(/Loại được gợi ý:|Chưa có gợi ý đủ chắc chắn/)).toBeVisible();
    } else await expect(p.getByText("Gợi ý loại hiện không khả dụng.", {exact:false})).toBeVisible();
    const recurrence = p.waitForResponse(r => r.url().endsWith("/api/reports") && r.request().method() === "POST");
    await p.getByRole("button", {name:"Gửi báo cáo mới"}).click();
    const response = await recurrence; assert.equal(response.status(), 201);
    assert.equal((await response.json()).issue.recurrenceOfIssueId, id);
    await p.goto("/en/issues/map?q=tai%20phat&sort=oldest");
    await expect(p.locator("main").getByRole("link", {name:"[CP4] Đèn tái phát"})).toBeVisible();
    await expect(p.getByText("1 results", {exact:false})).toBeVisible();
    await p.reload();
    await expect(p.getByLabel("Search issues")).toHaveValue("tai phat");
    await p.setViewportSize({width:390,height:844});
    await expect(p.locator("main").getByRole("link", {name:"[CP4] Đèn tái phát"})).toBeVisible();
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const filtered = await call(reporter, "/api/issue-map?scope=related&q=tai%20phat");
    assert.equal(filtered.items[0].coordinateKind, "OUTDOOR_PIN");
    assert.equal(filtered.items[0].latitude, 21.04);
    assert.equal(filtered.items[0].longitude, 105.8);
    await p.screenshot({ path: join(evidence, "cp4-map-list-mobile.png"), fullPage: true });
    const otherResults = await call(users.other.context, "/api/issue-map?scope=related&q=tai%20phat");
    assert.equal(otherResults.total, 0);
    pass("CP3 feedback survives reload; CP4 recurrence links the old issue; category proxy and scoped accentless search work");
  }
  await action("reopen", { reason: "Diễn tập mở lại" });
  await call(staff, `/api/staff/issues/${id}`, undefined, 404);
  assert.equal((await staff.request.get(`/api/photos/${originalPhoto}`)).status(), 404);
  await s.reload(); await expect(s.locator("main").getByRole("alert")).toBeVisible();
  await expect(s.getByText(own.item.description, { exact: true })).toHaveCount(0);
  pass("Reporter sees closed result without internal notes; reopening revokes previous staff access");
  const create = (context, description) => call(context, "/api/reports", { description, location: { kind: "OUTDOOR", detail: "Synthetic pagination and merge test" } }, 201);
  const source = await create(reporter, "[CP2] Own merged source"), target = await create(users.other.context, "PRIVATE OTHER REPORT TEXT");
  const getIssue = async issueId => (await call(manager, `/api/manager/issues/${issueId}`)).issue;
  const merged = await call(manager, "/api/manager/merges", { sourceIssueId: source.issue.id, targetIssueId: target.issue.id,
    expectedSourceVersion: (await getIssue(source.issue.id)).version, expectedTargetVersion: (await getIssue(target.issue.id)).version, reason: "Synthetic same-object merge" }, 201);
  const sourceView = (await call(reporter, `/api/my/reports/${source.report.id}`)).item;
  assert.equal(sourceView.merged, true); assert.equal(sourceView.description, "[CP2] Own merged source");
  assert.ok(!JSON.stringify(sourceView).includes("PRIVATE OTHER REPORT TEXT"));
  await call(manager, `/api/manager/merges/${merged.merge.mergeId ?? merged.merge.id}/reverse`, {
    expectedSourceVersion: (await getIssue(source.issue.id)).version, expectedTargetVersion: (await getIssue(target.issue.id)).version, reason: "Synthetic unmerge review" });
  const reversed = (await call(reporter, `/api/my/reports/${source.report.id}`)).item;
  assert.equal(reversed.merged, false); assert.equal(reversed.reviewRequired, true);
  for (let i = 0; i < 25; i++) await create(reporter, `[CP2-PAGE] ${i}`);
  const first = await call(reporter, "/api/my/reports?locale=en"), second = await call(reporter, `/api/my/reports?cursor=${first.nextCursor}&locale=en`);
  assert.equal(first.items.length, 25); assert.ok(first.nextCursor); assert.ok(second.items.length > 0);
  assert.equal(new Set([...first.items, ...second.items].map(r => r.id)).size, cp34 ? 28 : 27);
  assert.ok([...first.items, ...second.items].every(r => r.description !== "PRIVATE OTHER REPORT TEXT"));
  await call(reporter, "/api/my/reports?status=INVALID", undefined, 400);
  pass("My-reports pagination, filters, merge/unmerge projection preserve ownership and original descriptions");
  const rows = await db.query('SELECT count(*)::int AS n FROM "Report" WHERE id=$1 AND description=$2', [reportId, own.item.description]);
  assert.equal(rows.rows[0].n, 1);
  await writeFile(join(evidence, "results.json"), JSON.stringify({ result: "PASS", checks, database: "isolated PostgreSQL 17", auth: "real Better Auth sessions from verified test accounts", photos: "real generated synthetic PNG bytes; not repair evidence", managerActions: "real API", reporterStaff: "real browser UI", ai: process.env.DUONG_TEST_AI_URL ? "live HTTP service" : "off", timestamp: new Date().toISOString() }, null, 2));
  console.log(cp34 ? "CP3/CP4 Dương integration PASS" : "CP2 Dương integration PASS");
} catch (error) {
  console.error("CP2 integration failed:", error instanceof Error ? error.message : String(error));
  console.error(dbLogs.slice(-4000));
  console.error(webLogs.split("\n").filter(l => /Error|API request failed/.test(l)).slice(-20).join("\n"));
  process.exitCode = 1;
} finally {
  await browser?.close(); await db?.end();
  if (web && web.exitCode === null) { const done = once(web, "exit"); web.kill(); await done; }
  if (started) await pg.stop();
}
