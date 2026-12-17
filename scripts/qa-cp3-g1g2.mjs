// QA CP3 (Hoàng Anh): kiểm độc lập G1/G2 qua HTTP thật, đúng câu chuyện demo CP3.
// Năm vai (RA, RB, SA, SB, MG), PostgreSQL tạm, Better Auth thật, `next start` từ bản build hiện tại.
// AI chỉ là fixture duplicate để lấy followToken; không đánh giá chất lượng AI. Không đụng DB nhóm.
// Chạy: npm run build && node scripts/qa-cp3-g1g2.mjs [--json <file>]
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { hashPassword } from "better-auth/crypto";
import sharp from "sharp";

const port = Number(process.env.QA_CP3_PORT || 3161), dbPort = Number(process.env.QA_CP3_DB_PORT || 55493);
const base = `http://127.0.0.1:${port}`;
const jsonOut = process.argv.includes("--json") ? process.argv[process.argv.indexOf("--json") + 1] : null;
const password = randomBytes(24).toString("hex"), dbPassword = randomBytes(24).toString("hex");
await mkdir("data/private", { recursive: true });
const root = await mkdtemp(resolve("data/private/qa-cp3-"));
const postgres = new EmbeddedPostgres({ databaseDir: join(root, "postgres"), user: "postgres", password: dbPassword, port: dbPort,
  persistent: false, initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-h", "127.0.0.1"], onLog: () => {}, onError: console.error });
const env = { ...process.env, DATABASE_URL: `postgresql://postgres:${dbPassword}@127.0.0.1:${dbPort}/postgres?schema=public`,
  BETTER_AUTH_URL: base, BETTER_AUTH_SECRET: randomBytes(48).toString("hex"), VASTFIX_DEMO_AUTH: "0",
  VASTFIX_UPLOAD_DIR: join(root, "photos"), NEXT_TELEMETRY_DISABLED: "1", CLASSIFY_TIMEOUT_MS: "250" };
let db, web, ai, started = false, logs = "";
const users = {}, results = [];
function record(id, title) { results.push({ id, title, result: "PASS" }); console.log(`PASS ${id} ${title}`); }
function run(args) {
  const child = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", x => logs += x); child.stderr.on("data", x => logs += x); return child;
}
async function raw(user, path, input, method = input === undefined ? "GET" : "POST") {
  const headers = { origin: base }; if (user) headers.cookie = users[user].cookie;
  if (input !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(base + "/api/" + path, { method, headers, body: input === undefined ? undefined : JSON.stringify(input), signal: AbortSignal.timeout(15000) });
  let data = null; try { data = await response.json(); } catch {}
  return { status: response.status, data };
}
async function call(user, path, input, expected = 200, method) {
  const result = await raw(user, path, input, method);
  const allowed = Array.isArray(expected) ? expected : [expected];
  assert.ok(allowed.includes(result.status), `${user ?? "anon"} ${method ?? (input === undefined ? "GET" : "POST")} ${path}: ${result.status} ${JSON.stringify(result.data)}`);
  return result.data;
}
const DENIED = [403, 404];
const place = { kind: "OUTDOOR", detail: "Sân QA CP3" };
const version = async id => (await call("mg", `manager/issues/${id}`)).issue.version;
const act = async (user, id, action, extra = {}, expected = 200) =>
  call(user, `${user === "mg" ? "manager" : "staff"}/issues/${id}/${action}`, { expectedVersion: await version(id), ...extra }, expected);
const summary = async (user, id) => (await call(user, `issues/${id}/summary`)).item;
const counts = async () => (await db.query('SELECT (SELECT count(*)::int FROM "Report") r,(SELECT count(*)::int FROM "Issue") i')).rows[0];
const notices = async (user) => call(user, "my/notifications");
async function upload(user) {
  const form = new FormData();
  const bytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#336699" } }).png().toBuffer();
  form.append("file", new Blob([bytes], { type: "image/png" }), "qa.png"); form.append("purpose", "REPORT");
  const res = await fetch(base + "/api/uploads", { method: "POST", headers: { cookie: users[user].cookie, origin: base }, body: form });
  const value = await res.json(); assert.equal(res.status, 201, JSON.stringify(value)); return value.photo.photoId;
}
async function followToken(user, issueId, description) {
  const data = await call(user, "duplicate-suggestions", { description, location: place });
  const item = data.suggestions.find(s => s.issueId === issueId);
  assert.ok(item?.followToken, "gợi ý phải có followToken cho phiếu " + issueId);
  return item.followToken;
}
async function closeWithWork(id) {
  await act("mg", id, "triage", { categoryCode: "ELECTRICAL", priority: "P1", dueAt: "2026-12-31T17:00:00+07:00" });
  await act("mg", id, "assign", { assigneeId: users.sa.id });
  await act("sa", id, "start");
  const photoId = randomUUID();
  await db.query('INSERT INTO "Photo" (id,"issueId","ownerUserId",purpose,"storedAt","storageKey","mimeType","sizeBytes") VALUES ($1,$2,$3,\'WORK_EVIDENCE\',now(),$4,\'image/png\',128)', [photoId, id, users.sa.id, "fixture/" + photoId]);
  await act("sa", id, "submit", { completionNote: "Đã thay bóng", evidencePhotoIds: [photoId] });
  return (await act("mg", id, "close", { evidenceReviewed: true })).event.id;
}
const recipientsOf = async eventId => (await db.query('SELECT "recipientUserId" u, count(*)::int n FROM "Notification" WHERE "issueEventId"=$1 GROUP BY 1', [eventId])).rows;

try {
  await postgres.initialise(); await postgres.start(); started = true; db = postgres.getPgClient(); await db.connect();
  const migrations = "database-starter/prisma/migrations";
  for (const folder of (await readdir(migrations, { withFileTypes: true })).filter(x => x.isDirectory()).map(x => x.name).sort())
    await db.query(await readFile(join(migrations, folder, "migration.sql"), "utf8"));
  assert.equal((await once(run(["--import", "tsx", "database-starter/prisma/seed.ts"]), "exit"))[0], 0, logs);
  const hash = await hashPassword(password);
  for (const [name, role] of Object.entries({ ra: "REPORTER", rb: "REPORTER", sa: "STAFF", sb: "STAFF", mg: "MANAGER" })) {
    const id = randomUUID(), email = `qa.${name}.cp3@usth.edu.vn`;
    await db.query('INSERT INTO "User" (id,email,name,role,"emailVerified") VALUES ($1,$2,$3,$4,true)', [id, email, "QA " + name.toUpperCase(), role]);
    await db.query('INSERT INTO "Account" (id,"userId","accountId","providerId",password) VALUES ($1,$2,$3,\'credential\',$4)', [randomUUID(), id, id, hash]);
    users[name] = { id, email };
  }
  ai = createServer(async (req, res) => {
    let text = ""; for await (const chunk of req) text += chunk;
    const data = JSON.parse(text || "{}"); res.setHeader("Content-Type", "application/json");
    if (req.url === "/duplicates") return res.end(JSON.stringify({ request_id: data.request_id, model_version: "qa-fixture-v1",
      suggestions: (data.candidates || []).slice(0, 5).map((c, i) => ({ report_id: c.report_id, score: 0.9 - i * 0.01, reason_codes: ["SIMILAR_DESCRIPTION"] })) }));
    return res.end(JSON.stringify({ category_code: null, confidence: null, model_version: "qa-fixture-v1" }));
  });
  ai.listen(0, "127.0.0.1"); await once(ai, "listening"); env.FASTAPI_BASE_URL = `http://127.0.0.1:${ai.address().port}`;
  web = run(["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)]);
  let ready = false;
  for (let i = 0; i < 120 && web.exitCode === null; i++) { try { if ((await fetch(base + "/api/health")).ok) { ready = true; break; } } catch {} await new Promise(r => setTimeout(r, 250)); }
  assert.ok(ready, logs);
  for (const user of Object.values(users)) {
    const sign = () => fetch(base + "/api/auth/sign-in/email", { method: "POST", headers: { origin: base, "Content-Type": "application/json" }, body: JSON.stringify({ email: user.email, password }) });
    let res = await sign();
    if (res.status === 429) { const s = Number(res.headers.get("x-retry-after") || 10); await res.body?.cancel(); await new Promise(r => setTimeout(r, (s + 1) * 1000)); res = await sign(); }
    assert.equal(res.status, 200); user.cookie = res.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
  }

  // ---------- G1: gợi ý → theo dõi ----------
  const photoId = await upload("ra");
  const i1 = (await call("ra", "reports", { description: "Đèn sân QA không sáng", location: place, photoIds: [photoId] }, 201)).issue.id;
  await call(null, `issues/${i1}/follow`, {}, 401);
  await call(null, `issues/${i1}/summary`, undefined, 401);
  await call("rb", `issues/${i1}/follow`, {}, DENIED);
  await call("rb", `issues/${i1}/summary`, undefined, DENIED);
  record("F06/F09", "chưa đăng nhập 401; RB chưa có quan hệ không follow/xem summary được bằng UUID");

  const before = await counts();
  const token = await followToken("rb", i1, "Đèn ở sân QA bị hỏng");
  assert.equal((await call("rb", `issues/${i1}/follow`, { followToken: token })).following, true);
  await call("rb", `issues/${i1}/follow`, { followToken: token });
  const race = await Promise.all([raw("rb", `issues/${i1}/follow`, { followToken: token }), raw("rb", `issues/${i1}/follow`, { followToken: token })]);
  assert.ok(race.every(r => [200, 409].includes(r.status)), JSON.stringify(race.map(r => r.status)));
  assert.deepEqual(await counts(), before);
  assert.equal((await db.query('SELECT count(*)::int n FROM "IssueFollow" WHERE "userId"=$1 AND "issueId"=$2', [users.rb.id, i1])).rows[0].n, 1);
  record("F01/F02", "follow từ gợi ý không tạo Report/Issue; lặp và song song vẫn đúng 1 quan hệ");

  const sumRb = await summary("rb", i1);
  const sumText = JSON.stringify(sumRb);
  assert.ok(!sumText.includes(photoId) && !sumText.includes(users.ra.email) && !sumText.includes(users.ra.id), "summary lộ ảnh/danh tính");
  assert.ok(!("photos" in sumRb) && !("reporterId" in sumRb));
  const photoRes = await fetch(`${base}/api/photos/${photoId}`, { headers: { cookie: users.rb.cookie } });
  assert.ok(DENIED.includes(photoRes.status), "RB đọc được ảnh của RA: " + photoRes.status); await photoRes.body?.cancel();
  record("F05/F07", "summary của follower không có ảnh/danh tính người báo; follow không mở quyền ảnh");

  assert.ok((await call("rb", "my/followed-issues")).items.some(x => x.issueId === i1));
  await call("rb", `issues/${i1}/follow`, undefined, 200, "DELETE");
  await call("rb", `issues/${i1}/follow`, undefined, 200, "DELETE");
  assert.ok(!(await call("rb", "my/followed-issues")).items.some(x => x.issueId === i1));
  assert.deepEqual(await counts(), before);
  await call("rb", `issues/${i1}/follow`, { followToken: await followToken("rb", i1, "Đèn ở sân QA bị hỏng") });
  record("F03/F04", "danh sách đang theo dõi đúng; bỏ theo dõi lặp an toàn; theo dõi lại được");

  // ---------- G1: assign → notification ----------
  await act("mg", i1, "triage", { categoryCode: "ELECTRICAL", priority: "P1", dueAt: "2026-12-31T17:00:00+07:00" });
  const staleVersion = await version(i1);
  await act("mg", i1, "assign", { assigneeId: users.sa.id });
  await call("mg", `manager/issues/${i1}/assign`, { expectedVersion: staleVersion, assigneeId: users.sb.id }, 409);
  const saList = await notices("sa");
  const assigned = saList.items.filter(n => n.issueId === i1 && /ASSIGNED/i.test(n.type));
  assert.equal(assigned.length, 1, JSON.stringify(saList.items));
  assert.ok(!(await notices("sb")).items.some(n => n.issueId === i1), "SB nhận thông báo của lần assign thất bại");
  record("N01/N03", "assign tạo đúng 1 thông báo cho SA; assign version cũ 409 không để lại thông báo cho SB");

  const noticeId = assigned[0].id, unread = saList.unreadCount;
  await call("sb", `my/notifications/${noticeId}/read`, {}, DENIED, "PATCH");
  await call("rb", `my/notifications/${noticeId}/read`, {}, DENIED, "PATCH");
  assert.equal((await notices("sa")).unreadCount, unread, "người khác làm đổi trạng thái đọc của SA");
  const read1 = await call("sa", `my/notifications/${noticeId}/read`, {}, 200, "PATCH");
  const read2 = await call("sa", `my/notifications/${noticeId}/read`, {}, 200, "PATCH");
  assert.equal(JSON.stringify(read1.item?.readAt ?? read1.readAt), JSON.stringify(read2.item?.readAt ?? read2.readAt));
  assert.equal((await notices("sa")).unreadCount, unread - 1);
  record("N04/N05", "SB/RB không mark-read được thông báo của SA; mark-read lặp giữ nguyên readAt; unreadCount giảm đúng 1");

  // ---------- G2: đóng → thông báo → feedback → quản lý ----------
  await act("sa", i1, "start");
  const evidenceId = randomUUID();
  await db.query('INSERT INTO "Photo" (id,"issueId","ownerUserId",purpose,"storedAt","storageKey","mimeType","sizeBytes") VALUES ($1,$2,$3,\'WORK_EVIDENCE\',now(),$4,\'image/png\',128)', [evidenceId, i1, users.sa.id, "fixture/" + evidenceId]);
  await act("sa", i1, "submit", { completionNote: "Đã thay bóng", evidencePhotoIds: [evidenceId] });
  const c1 = (await act("mg", i1, "close", { evidenceReviewed: true })).event.id;
  const rec = await recipientsOf(c1);
  assert.deepEqual(rec.map(r => r.u).sort(), [users.ra.id, users.rb.id].sort(), JSON.stringify(rec));
  assert.ok(rec.every(r => r.n === 1));
  record("FB01", "đóng: RA và RB mỗi người đúng 1 thông báo; SA/SB/MG không nhận theo vai");

  const sumRa = await summary("ra", i1);
  assert.equal(sumRa.closeEventId, c1); assert.equal(sumRa.canGiveFeedback, true);
  const fb = `issues/${i1}/outcome-feedback`;
  const bad = { closeEventId: c1, outcome: "UNSATISFACTORY", note: "Đèn vẫn chập chờn buổi tối" };
  await call("ra", fb, { closeEventId: c1, outcome: "UNSATISFACTORY" }, [400, 422]);
  await call("ra", fb, { ...bad, note: "  " }, [400, 422]);
  await call("sb", fb, bad, DENIED);
  await call("sa", fb, bad, DENIED);
  await call("ra", fb, { ...bad, closeEventId: randomUUID() }, [400, 404, 409]);
  const created = await call("ra", fb, bad, 201);
  assert.equal((await call("ra", fb, bad, [200, 201])).item.id, created.item.id);
  await call("ra", fb, { ...bad, note: "Nội dung khác" }, 409);
  assert.equal((await call("mg", `manager/issues/${i1}`)).issue.status, "CLOSED");
  assert.equal((await db.query('SELECT count(*)::int n FROM "OutcomeFeedback" WHERE "closeEventId"=$1 AND "userId"=$2', [c1, users.ra.id])).rows[0].n, 1);
  record("FB02-FB05", "chưa đạt bắt buộc lý do; staff/người ngoài bị chặn; lặp y nguyên trả bản cũ, khác nội dung 409; không tự reopen");

  const mgNotice = (await notices("mg")).items.filter(n => n.issueId === i1 && /FEEDBACK/i.test(n.type));
  assert.equal(mgNotice.length, 1, JSON.stringify(mgNotice));
  const rbFeedback = await call("rb", fb, { closeEventId: c1, outcome: "SATISFIED" }, 201);
  assert.ok(rbFeedback.item.id);
  assert.equal((await notices("mg")).items.filter(n => n.issueId === i1 && /FEEDBACK/i.test(n.type)).length, 1, "hài lòng không được báo quản lý");
  record("FB06/FB07", "chưa đạt → quản lý nhận 1 thông báo; follower gửi được phản hồi hài lòng, không tạo thông báo quản lý");

  for (const u of ["ra", "sa", "sb"]) await call(u, "manager/outcome-feedback", undefined, 403);
  const pending = await call("mg", "manager/outcome-feedback?reviewed=false");
  assert.ok(pending.items.some(x => x.id === created.item.id));
  const reviewPath = `manager/outcome-feedback/${created.item.id}/review`;
  await call("ra", reviewPath, { reviewNote: "x" }, 403, "PATCH");
  const r1 = await call("mg", reviewPath, { reviewNote: "Gọi lại người báo, kiểm tra nguồn điện" }, 200, "PATCH");
  const r2 = await call("mg", reviewPath, { reviewNote: "Gọi lại người báo, kiểm tra nguồn điện" }, 200, "PATCH");
  assert.equal(r1.item.reviewedAt, r2.item.reviewedAt);
  assert.equal((await call("mg", `manager/issues/${i1}`)).issue.status, "CLOSED");
  record("FB08", "chỉ quản lý xem/ghi nhận phản hồi; ghi nhận lặp giữ nguyên thời điểm; ghi nhận không đổi trạng thái phiếu");

  await act("mg", i1, "reopen", { reason: "QA: người báo chưa hài lòng" });
  const afterReopen = await summary("ra", i1);
  assert.equal(afterReopen.canGiveFeedback, false);
  await call("ra", fb, { closeEventId: c1, outcome: "SATISFIED" }, [409, 400, 404]);
  assert.equal((await db.query('SELECT count(*)::int n FROM "OutcomeFeedback" WHERE "closeEventId"=$1', [c1])).rows[0].n, 2);
  const reopened = (await call("mg", `manager/issues/${i1}`)).issue;
  assert.equal(reopened.assigneeId ?? null, null, "reopen phải thu hồi phân công cũ");
  if (reopened.status === "SUBMITTED") await act("mg", i1, "triage", { categoryCode: "ELECTRICAL", priority: "P1", dueAt: "2026-12-31T17:00:00+07:00" });
  await act("mg", i1, "assign", { assigneeId: users.sa.id });
  await act("sa", i1, "start");
  const ev2 = randomUUID();
  await db.query('INSERT INTO "Photo" (id,"issueId","ownerUserId",purpose,"storedAt","storageKey","mimeType","sizeBytes") VALUES ($1,$2,$3,\'WORK_EVIDENCE\',now(),$4,\'image/png\',128)', [ev2, i1, users.sa.id, "fixture/" + ev2]);
  await act("sa", i1, "submit", { completionNote: "Thay cả chấn lưu", evidencePhotoIds: [ev2] });
  const c2 = (await act("mg", i1, "close", { evidenceReviewed: true })).event.id;
  assert.notEqual(c2, c1);
  assert.equal((await call("ra", fb, { closeEventId: c2, outcome: "SATISFIED" }, 201)).item.closeEventId ?? c2, c2);
  assert.equal((await db.query('SELECT count(*)::int n FROM "OutcomeFeedback" WHERE "closeEventId"=$1', [c1])).rows[0].n, 2);
  record("FB09-FB11", "reopen: màn cũ gửi closeEventId cũ bị chặn; đóng lần hai có cycle mới, phản hồi lần một giữ nguyên");

  // ---------- Overview ----------
  for (const u of ["ra", "sa"]) await call(u, "manager/overview", undefined, 403);
  const ov = async () => { const o = await call("mg", "manager/overview"); assert.equal(Object.values(o.byStatus).reduce((a, b) => a + b, 0), o.total); assert.ok(o.asOf); return o; };
  const ov0 = await ov();
  const i3 = (await call("rb", "reports", { description: "Ổ cắm phòng QA cháy", location: place }, 201)).issue.id;
  const i4 = (await call("ra", "reports", { description: "Ổ cắm phòng QA bị cháy đen", location: place }, 201)).issue.id;
  assert.equal((await ov()).total, ov0.total + 2);
  const tokenRaI3 = await followToken("ra", i3, "Ổ cắm phòng QA cháy");
  await call("ra", `issues/${i3}/follow`, { followToken: tokenRaI3 });
  const merge = await call("mg", "manager/merges", { sourceIssueId: i3, targetIssueId: i4, expectedSourceVersion: await version(i3), expectedTargetVersion: await version(i4), reason: "QA cùng ổ cắm" }, 201);
  const ovMerged = await ov();
  assert.equal(ovMerged.total, ov0.total + 1, "nguồn đang gộp bị đếm đôi");
  record("OV01/OV02/OV04", "overview chỉ quản lý; tổng = tổng theo trạng thái; nguồn đang gộp không bị đếm đôi");

  // ---------- Ca khó: merge → đóng đích → thông báo không trùng → reverse ----------
  const c4 = await closeWithWork(i4);
  const rec4 = await recipientsOf(c4);
  assert.deepEqual(rec4.map(r => r.u).sort(), [users.ra.id, users.rb.id].sort(), JSON.stringify(rec4));
  assert.ok(rec4.every(r => r.n === 1), "thông báo bị trùng: " + JSON.stringify(rec4));
  assert.ok((await summary("rb", i3)).effectiveIssueId === i4);
  const rbPhoto = await fetch(`${base}/api/photos/${photoId}`, { headers: { cookie: users.rb.cookie } });
  assert.ok(DENIED.includes(rbPhoto.status)); await rbPhoto.body?.cancel();
  record("H01/H03", "RA vừa báo đích vừa follow nguồn chỉ nhận 1 thông báo; chủ nguồn RB nhận cập nhật của đích; ảnh vẫn giữ quyền");

  const mergeId = merge.merge?.mergeId ?? merge.mergeId ?? merge.merge?.id ?? merge.id;
  assert.ok(mergeId, JSON.stringify(merge));
  await call("mg", `manager/merges/${mergeId}/reverse`, { expectedSourceVersion: await version(i3), expectedTargetVersion: await version(i4), reason: "QA gộp nhầm" });
  const rbAfter = await summary("rb", i3);
  assert.equal(rbAfter.effectiveIssueId ?? i3, i3); assert.equal(rbAfter.canGiveFeedback, false); assert.notEqual(rbAfter.status, "CLOSED");
  await call("rb", `issues/${i4}/outcome-feedback`, { closeEventId: c4, outcome: "SATISFIED" }, DENIED);
  assert.equal((await call("mg", `manager/issues/${i3}`)).issue.reviewRequired, true);
  assert.equal((await ov()).total, ov0.total + 2);
  record("H02/OV02", "reverse: nguồn trở về, không chép kết quả đóng, chủ nguồn mất quyền phản hồi đích, nguồn reviewRequired; overview đếm lại đúng");

  console.log(`PASS ${results.length} nhóm QA CP3 G1/G2`);
  if (jsonOut) await writeFile(jsonOut, JSON.stringify({ suite: "qa-cp3-g1g2", ranAt: new Date().toISOString(), results }, null, 2) + "\n");
} catch (error) {
  console.error("FAIL", error); console.error(logs.slice(-4000)); process.exitCode = 1;
  if (jsonOut) await writeFile(jsonOut, JSON.stringify({ suite: "qa-cp3-g1g2", ranAt: new Date().toISOString(), results, failure: String(error?.message ?? error) }, null, 2) + "\n");
} finally {
  if (web && web.exitCode === null) { const stopped = once(web, "exit"); web.kill(); await stopped; }
  if (ai) { ai.closeAllConnections(); await new Promise(r => ai.close(r)); }
  if (db) await db.end(); if (started) await postgres.stop();
}
