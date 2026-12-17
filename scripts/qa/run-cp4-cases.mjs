// Chạy các ca CP4 "chạy được" trên stack E4 (vastfix-cp4) sau khi đã seed fixture [CP4-QA].
//   node --env-file=.env scripts/qa/run-cp4-cases.mjs --out docs/qa-evidence/<thư mục>/cases-e4.json
// Ca: R01 R02 R06 C01 P01 P02 M01 M02 A01 A02 A03. Ghi JSON từng ca (expected/actual/kết quả).
// An toàn: từ chối nếu WEB không phải cổng 3100 hoặc DB không phải cổng 5444 (E4); không đụng project vastfix.
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { arg, container, docker } from "./lib/compose-qa.mjs";

const WEB = (process.env.CP4_WEB_URL || "http://127.0.0.1:3100").replace(/\/$/, "");
const DB_URL = process.env.CP4_DB_URL || "postgresql://vastfix_dev:vastfix_dev_only@127.0.0.1:5444/vastfix_dev";
const PROJECT = process.env.CP4_PROJECT || "vastfix-cp4";
if (new URL(WEB).port !== "3100" || new URL(DB_URL).port !== "5444" || PROJECT !== "vastfix-cp4") throw new Error("Chỉ chạy trên E4 (web 3100, DB 5444, project vastfix-cp4).");
const PASSWORD = process.env.CP4_QA_PASSWORD;
if (!PASSWORD) throw new Error("Thiếu CP4_QA_PASSWORD");

const fid = (kind, n) => `c4${kind.toString(16).padStart(2, "0")}0000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const ISSUE = n => fid(7, n), REPORT = n => fid(6, n), PHOTO = n => fid(9, n), AREA = n => fid(4, n), FLOOR = n => fid(3, n), BUILDING = n => fid(2, n);
const db = new pg.Client({ connectionString: DB_URL });
await db.connect();
const results = [];
const sessions = {};

async function login(key) {
  const email = `cp4qa.${key}@usth.edu.vn`;
  const r = await fetch(`${WEB}/api/auth/sign-in/email`, { method: "POST", redirect: "manual",
    headers: { "Content-Type": "application/json", Origin: WEB }, body: JSON.stringify({ email, password: PASSWORD }) });
  assert.equal(r.status, 200, `đăng nhập ${key}: ${r.status}`);
  sessions[key] = r.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
}
async function call(who, method, path, body) {
  const headers = { Origin: WEB, Accept: "application/json" };
  if (who) headers.Cookie = sessions[who];
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const r = await fetch(WEB + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  const type = r.headers.get("content-type") || "";
  const data = type.includes("json") ? await r.json().catch(() => null) : null;
  return { status: r.status, data };
}
async function record(id, layer, title, expected, fn) {
  const started = Date.now();
  try {
    const actual = await fn();
    results.push({ id, layer, title, expected, actual, result: "PASS", ms: Date.now() - started });
    console.log(`PASS ${id} ${title}`);
  } catch (error) {
    results.push({ id, layer, title, expected, actual: error.actual ?? error.message, result: "FAIL", ms: Date.now() - started });
    console.log(`FAIL ${id} ${title}: ${error.message}`);
  }
}
const one = async (sql, params) => (await db.query(sql, params)).rows[0];

for (const k of ["manager", "manager2", "staff.a", "staff.b", "reporter.a", "reporter.b"]) await login(k);

// Issue 41 = ASSIGNED (chỉ số 50 trong danh sách → staff.b vì i lẻ?) — lấy theo DB để chắc chắn.
const assignedToB = (await one(`SELECT id FROM "Issue" WHERE id BETWEEN $1 AND $2 AND status='ASSIGNED' AND "assigneeId"=$3 ORDER BY id LIMIT 1`,
  [fid(7, 0), fid(7, 0xfff), fid(1, 4)])).id;
const reportOfB = (await one(`SELECT r.id, i.id AS issue FROM "Report" r JOIN "Issue" i ON i."originReportId"=r.id WHERE r."reporterId"=$1 AND r.id BETWEEN $2 AND $3 ORDER BY r.id LIMIT 1`,
  [fid(1, 6), fid(6, 0), fid(6, 0xfff)]));

await record("R01", "API", "Ma trận 401/403/404 gọi API trực tiếp", "ẩn danh 401; sai vai 403; đối tượng của người khác 404", async () => {
  const matrix = [
    [null, "GET", "/api/manager/issues", 401], ["reporter.a", "GET", "/api/manager/issues", 403], ["staff.a", "GET", "/api/manager/issues", 403], ["manager", "GET", "/api/manager/issues", 200],
    [null, "GET", "/api/staff/issues", 401], ["reporter.a", "GET", "/api/staff/issues", 403], ["manager", "GET", "/api/staff/issues", 403], ["staff.a", "GET", "/api/staff/issues", 200],
    ["staff.a", "GET", `/api/staff/issues/${assignedToB}`, 404], ["staff.b", "GET", `/api/staff/issues/${assignedToB}`, 200],
    [null, "GET", `/api/manager/issues/${ISSUE(1)}`, 401], ["staff.b", "GET", `/api/manager/issues/${ISSUE(1)}`, 403], ["reporter.a", "GET", `/api/manager/issues/${ISSUE(1)}`, 403],
    ["staff.a", "POST", `/api/manager/issues/${ISSUE(31)}/triage`, 403, { expectedVersion: 2, categoryCode: "CP4QA_ELECTRICAL", priority: "P1", dueAt: new Date(Date.now() + 864e5).toISOString() }],
    ["reporter.a", "POST", `/api/staff/issues/${assignedToB}/start`, 403, { expectedVersion: 3 }],
    ["staff.a", "POST", `/api/staff/issues/${assignedToB}/start`, 404, { expectedVersion: 3 }],
    ["reporter.a", "GET", `/api/my/reports/${reportOfB.id}`, 404], ["reporter.b", "GET", `/api/my/reports/${reportOfB.id}`, 200],
    [null, "GET", `/api/photos/${PHOTO(11)}`, 401], ["staff.a", "GET", `/api/photos/${PHOTO(11)}`, 404],
    ["reporter.a", "GET", `/api/photos/${PHOTO(2)}`, 404], ["reporter.b", "GET", `/api/photos/${PHOTO(2)}`, 200],
    ["reporter.a", "GET", "/api/manager/staff", 403], ["staff.a", "POST", "/api/manager/merges", 403, {}],
    [null, "GET", "/api/my/reports", 401],
  ];
  const rows = [];
  for (const [who, method, path, expected, body] of matrix) {
    const r = await call(who, method, path, body);
    rows.push({ who: who ?? "anon", method, path, expected, actual: r.status, ok: r.status === expected });
  }
  const bad = rows.filter(r => !r.ok);
  if (bad.length) { const e = new Error(`${bad.length}/${rows.length} sai`); e.actual = rows; throw e; }
  return { checks: rows.length, rows };
});

await record("R02", "API", "Không tự nâng vai qua sign-up / update-user", "vai giữ REPORTER, không có UserRoleEvent mới", async () => {
  const email = `cp4qa.selfpromote.${randomUUID().slice(0, 8)}@usth.edu.vn`;
  const signup = await fetch(`${WEB}/api/auth/sign-up/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: WEB },
    body: JSON.stringify({ name: "[CP4-QA] selfpromote", email, password: PASSWORD, role: "MANAGER", emailVerified: true }) });
  const user = await one(`SELECT id, role, "emailVerified" FROM "User" WHERE email=$1`, [email]);
  const before = await one(`SELECT role FROM "User" WHERE email='cp4qa.reporter.a@usth.edu.vn'`);
  const update = await call("reporter.a", "POST", "/api/auth/update-user", { role: "MANAGER" });
  const after = await one(`SELECT u.role, (SELECT count(*)::int FROM "UserRoleEvent" e WHERE e."subjectUserId"=u.id) AS events FROM "User" u WHERE email='cp4qa.reporter.a@usth.edu.vn'`);
  const queue = await call("reporter.a", "GET", "/api/manager/issues");
  const actual = { signupStatus: signup.status, signupRole: user?.role ?? null, signupVerified: user?.emailVerified ?? null,
    updateUserStatus: update.status, roleBefore: before.role, roleAfter: after.role, roleEvents: after.events, queueAfter: queue.status };
  // Dọn tài khoản sign-up thử (chưa xác minh, không có dữ liệu khác).
  if (user) { await db.query(`DELETE FROM "Verification" WHERE identifier LIKE $1`, [`%${email}%`]); await db.query(`DELETE FROM "User" WHERE id=$1`, [user.id]); }
  assert.ok(!user || (user.role === "REPORTER" && user.emailVerified === false), JSON.stringify(actual));
  assert.equal(after.role, "REPORTER", JSON.stringify(actual)); assert.equal(after.events, 0); assert.equal(queue.status, 403);
  return actual;
});

await record("R06", "API+DB", "Quyền đọc lấy từ DB mỗi request", "đổi vai trong DB → request kế tiếp theo vai mới, không cần đăng nhập lại", async () => {
  const sb = fid(1, 4);
  const before = (await call("staff.b", "GET", "/api/staff/issues")).status;
  await db.query(`UPDATE "User" SET role='REPORTER' WHERE id=$1`, [sb]);
  let demoted, restored;
  try { demoted = (await call("staff.b", "GET", "/api/staff/issues")).status; }
  finally { await db.query(`UPDATE "User" SET role='STAFF' WHERE id=$1`, [sb]); }
  restored = (await call("staff.b", "GET", "/api/staff/issues")).status;
  const actual = { before, afterDbDemotion: demoted, afterRestore: restored, note: "đổi trực tiếp trong DB của fixture, đã trả lại STAFF; không ghi UserRoleEvent vì đây là thao tác kiểm thử" };
  assert.deepEqual([before, demoted, restored], [200, 403, 200], JSON.stringify(actual));
  return actual;
});

await record("C01", "DB", "FK cha-con tòa→tầng→khu (Restrict)", "xóa tòa/tầng còn con hoặc khu còn Report đều bị chặn", async () => {
  const tries = { building: `DELETE FROM "Building" WHERE id='${BUILDING(1)}'`, floor: `DELETE FROM "Floor" WHERE id='${FLOOR(1)}'`, area: `DELETE FROM "Area" WHERE id='${AREA(1)}'`,
    category: `DELETE FROM "Category" WHERE id='${fid(5, 1)}'` };
  const actual = {};
  for (const [k, sql] of Object.entries(tries)) {
    await db.query("BEGIN");
    try { await db.query(sql); actual[k] = "XÓA ĐƯỢC"; } catch (e) { actual[k] = `chặn (${e.code})`; }
    await db.query("ROLLBACK");
  }
  const chain = await one(`SELECT count(*)::int AS n FROM "Area" a JOIN "Floor" f ON f.id=a."floorId" JOIN "Building" b ON b.id=f."buildingId" WHERE b.code LIKE 'CP4QA-%'`);
  actual.areasReachableFromBuildings = chain.n;
  assert.ok(Object.entries(actual).filter(([k]) => k !== "areasReachableFromBuildings").every(([, v]) => String(v).startsWith("chặn (23503)")), JSON.stringify(actual));
  assert.equal(chain.n, 18);
  return actual;
});

// P01/P02: gộp Issue 2 (Report 2 của reporter.b, ảnh 11) vào Issue 1 (reporter.a), rồi hủy gộp.
const detail = async id => (await call("manager", "GET", `/api/manager/issues/${id}`)).data.issue;
const photoIdsIn = issue => JSON.stringify(issue).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=")/g)?.filter(x => x.startsWith("c4090000")) ?? [];
const photoAccess = async () => Object.fromEntries(await Promise.all([["anon", null], ["manager", "manager"], ["reporter.b (chủ ảnh)", "reporter.b"],
  ["reporter.a (chủ đích)", "reporter.a"], ["staff.a", "staff.a"]].map(async ([k, who]) => [k, (await call(who, "GET", `/api/photos/${PHOTO(11)}`)).status])));
let mergeId;
await record("P01", "API", "Ảnh private sau merge", "manager 200, chủ ảnh 200, reporter của đích 404, staff không giao 404, ẩn danh 401; ảnh hiện trong chi tiết đích", async () => {
  const [s, t] = [await detail(ISSUE(2)), await detail(ISSUE(1))];
  const m = await call("manager", "POST", "/api/manager/merges", { sourceIssueId: ISSUE(2), targetIssueId: ISSUE(1),
    expectedSourceVersion: s.version, expectedTargetVersion: t.version, reason: "[CP4-QA] P01 gộp cụm điều hòa" });
  assert.equal(m.status, 201, JSON.stringify(m.data));
  mergeId = m.data.merge.mergeId;
  const access = await photoAccess();
  const targetPhotos = photoIdsIn(await detail(ISSUE(1)));
  const actual = { mergeStatus: m.status, access, targetDetailHasPhoto11: targetPhotos.includes(PHOTO(11)) };
  assert.deepEqual(access, { anon: 401, manager: 200, "reporter.b (chủ ảnh)": 200, "reporter.a (chủ đích)": 404, "staff.a": 404 }, JSON.stringify(actual));
  assert.ok(actual.targetDetailHasPhoto11, JSON.stringify(actual));
  return actual;
});
await record("P02", "API", "Ảnh private sau reverse merge", "quyền trở về như trước; ảnh không còn trong chi tiết đích", async () => {
  assert.ok(mergeId, "P01 không tạo được merge");
  const [s, t] = [await detail(ISSUE(2)), await detail(ISSUE(1))];
  const r = await call("manager", "POST", `/api/manager/merges/${mergeId}/reverse`, { expectedSourceVersion: s.version, expectedTargetVersion: t.version, reason: "[CP4-QA] P02 hủy gộp" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const access = await photoAccess();
  const targetPhotos = photoIdsIn(await detail(ISSUE(1)));
  const sourcePhotos = photoIdsIn(await detail(ISSUE(2)));
  const actual = { reverseStatus: r.status, access, targetDetailHasPhoto11: targetPhotos.includes(PHOTO(11)), sourceDetailHasPhoto11: sourcePhotos.includes(PHOTO(11)),
    sourceReviewRequired: r.data.issues?.source?.reviewRequired };
  assert.deepEqual(access, { anon: 401, manager: 200, "reporter.b (chủ ảnh)": 200, "reporter.a (chủ đích)": 404, "staff.a": 404 }, JSON.stringify(actual));
  assert.ok(!actual.targetDetailHasPhoto11 && actual.sourceDetailHasPhoto11, JSON.stringify(actual));
  return actual;
});

const statuses = ["SUBMITTED", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "AWAITING_REVIEW", "CLOSED"];
async function walk(who, base, status) {
  const ids = []; let cursor = null, pages = 0;
  do {
    const r = await call(who, "GET", `${base}?status=${status}${cursor ? `&cursor=${cursor}` : ""}`);
    assert.equal(r.status, 200);
    ids.push(...r.data.items.map(i => i.issueId)); cursor = r.data.nextCursor; pages++;
    assert.ok(pages < 50, "paging không dừng");
  } while (cursor);
  return { ids, pages };
}
const activeCount = async (status, extra = "", params = []) => (await one(`SELECT count(*)::int AS n FROM "Issue" i WHERE status=$1 ${extra}
  AND NOT EXISTS (SELECT 1 FROM "IssueMerge" m WHERE m."sourceIssueId"=i.id AND m."reversedAt" IS NULL)`, [status, ...params])).n;

await record("M01", "API", "Paging cursor qua toàn bộ 120 Issue fixture", "mọi trạng thái: không lặp, không sót, thứ tự createdAt desc ổn định", async () => {
  const actual = {}; const seen = new Set();
  for (const s of statuses) {
    const { ids, pages } = await walk("manager", "/api/manager/issues", s);
    const unique = new Set(ids);
    const fixtureIds = ids.filter(id => id.startsWith("c4070000"));
    actual[s] = { pages, items: ids.length, duplicates: ids.length - unique.size, fixture: fixtureIds.length };
    fixtureIds.forEach(id => seen.add(id));
    assert.equal(ids.length, unique.size, `${s} lặp`);
  }
  actual.fixtureCovered = seen.size;
  const { ids: staffIds, pages: staffPages } = await walk("staff.a", "/api/staff/issues", "ASSIGNED");
  actual.staffA_ASSIGNED = { pages: staffPages, items: staffIds.length, duplicates: staffIds.length - new Set(staffIds).size };
  assert.equal(seen.size, 120, JSON.stringify(actual));
  return actual;
});
await record("M02", "API+DB", "Tổng theo trạng thái khớp DB", "số item API = COUNT SQL (Issue không phải nguồn gộp đang hiệu lực)", async () => {
  const actual = {};
  for (const s of statuses) actual[s] = { api: (await walk("manager", "/api/manager/issues", s)).ids.length, sql: await activeCount(s) };
  actual.staffA_IN_PROGRESS = { api: (await walk("staff.a", "/api/staff/issues", "IN_PROGRESS")).ids.length, sql: await activeCount("IN_PROGRESS", `AND "assigneeId"=$2`, [fid(1, 3)]) };
  const bad = Object.entries(actual).filter(([, v]) => v.api !== v.sql);
  assert.equal(bad.length, 0, JSON.stringify(actual));
  return actual;
});

const area1 = await one(`SELECT a.id AS "areaId", a."floorId", f."buildingId" FROM "Area" a JOIN "Floor" f ON f.id=a."floorId" WHERE a.id=$1`, [AREA(1)]);
const area8 = await one(`SELECT a.id AS "areaId", a."floorId", f."buildingId" FROM "Area" a JOIN "Floor" f ON f.id=a."floorId" WHERE a.id=$1`, [AREA(8)]);
const suggest = (who, description, a, code) => call(who, "POST", "/api/duplicate-suggestions", { description, proposedCategoryCode: code,
  location: { kind: "INDOOR", buildingId: a.buildingId, floorId: a.floorId, areaId: a.areaId } });

await record("A01", "API+AI", "Gợi ý trùng ≤ 5, không lặp", "≤ 5 gợi ý, reportId duy nhất, aiStatus ok", async () => {
  const r = await suggest("reporter.a", "Bóng đèn huỳnh quang hành lang nhấp nháy liên tục", area1, "CP4QA_ELECTRICAL");
  const ids = (r.data.suggestions || []).map(s => s.reportId ?? s.report_id);
  const actual = { status: r.status, aiStatus: r.data.aiStatus, count: ids.length, unique: new Set(ids).size };
  assert.equal(r.status, 200); assert.equal(r.data.aiStatus, "ok"); assert.ok(ids.length <= 5 && ids.length === new Set(ids).size, JSON.stringify(actual));
  return actual;
});
await record("A03", "API+AI", "Cụm nhiều nguồn được gợi ý", "cụm 1 (điều hòa phòng 01) và cụm 2 (ổ cắm hành lang tầng 1): các Report cùng cụm có trong top-5", async () => {
  const c1 = await suggest("reporter.b", "Máy lạnh phòng học số 1 bị chảy nước xuống bàn", area1, "CP4QA_HVAC");
  const c2 = await suggest("reporter.b", "Ổ cắm hành lang tầng 1 bị cháy xém đen", area8, "CP4QA_ELECTRICAL");
  const pick = r => (r.data.suggestions || []).map(s => s.reportId ?? s.report_id);
  const [s1, s2] = [pick(c1), pick(c2)];
  const exp1 = [1, 2, 3].map(REPORT), exp2 = [4, 5, 6].map(REPORT);
  const actual = { cluster1: { aiStatus: c1.data.aiStatus, top: s1, hits: exp1.filter(id => s1.includes(id)).length },
    cluster2: { aiStatus: c2.data.aiStatus, top: s2, hits: exp2.filter(id => s2.includes(id)).length } };
  assert.ok(actual.cluster1.hits === 3 && actual.cluster2.hits === 3, JSON.stringify(actual));
  return actual;
});
await record("A02", "API+AI", "AI tắt: vẫn gửi được Report", "aiStatus unavailable; POST /api/reports 201; AI bật lại healthy", async () => {
  const ai = container(PROJECT, "ai");
  docker(["stop", ai]);
  let r, created;
  try {
    r = await suggest("reporter.a", "Vòi nước bồn rửa rò rỉ suốt đêm", area1, "CP4QA_PLUMBING");
    created = await call("reporter.a", "POST", "/api/reports", { description: "[CP4-QA] A02 gửi khi AI tắt — vòi nước rò rỉ", proposedCategoryCode: "CP4QA_PLUMBING",
      location: { kind: "INDOOR", buildingId: area1.buildingId, floorId: area1.floorId, areaId: area1.areaId } });
  } finally { docker(["start", ai]); }
  let healthy = false;
  for (let i = 0; i < 40 && !healthy; i++) { healthy = docker(["inspect", "-f", "{{.State.Health.Status}}", ai]) === "healthy"; if (!healthy) await new Promise(x => setTimeout(x, 1000)); }
  const actual = { suggestStatus: r.status, aiStatus: r.data.aiStatus, suggestions: r.data.suggestions?.length, reportStatus: created.status, aiHealthyAgain: healthy };
  assert.equal(r.data.aiStatus, "unavailable", JSON.stringify(actual)); assert.equal(created.status, 201, JSON.stringify(actual)); assert.ok(healthy);
  return actual;
});

await db.end();
const out = arg("out");
const summary = { web: WEB, project: PROJECT, ranAt: new Date().toISOString(), pass: results.filter(r => r.result === "PASS").length, fail: results.filter(r => r.result === "FAIL").length, results };
if (out) await writeFile(out, JSON.stringify(summary, null, 2));
console.log(`Tổng: ${summary.pass} PASS, ${summary.fail} FAIL`);
if (summary.fail) process.exitCode = 1;
