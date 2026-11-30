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
import Pg from "pg";
import { createHash } from "node:crypto";

const port = Number(process.env.DUONG_TEST_PORT || 3138), dbPort = Number(process.env.DUONG_TEST_DB_PORT || 55488);
const stack = process.env.CP2_STACK_URL;
const baseURL = stack || `http://127.0.0.1:${port}`;
if (stack && (!process.argv.includes("--write") || !["127.0.0.1", "localhost"].includes(new URL(stack).hostname))) throw new Error("Use --write only on an isolated loopback CP2 stack");
const compose = ["compose", "-p", process.env.CP2_PROJECT || "vastfix-cp2-review", "--env-file", process.env.CP2_ENV_FILE || ".env",
  "-f", "compose.yaml", "-f", "compose.cp2.yaml", "-f", "ai-service/compose.e5.yaml"];
if (stack && (new URL(process.env.CP2_STACK_DATABASE_URL || "").port === "5434" || (process.env.CP2_PROJECT || "").length < 8)) throw new Error("Do not run against the group's existing stack");
async function docker(args) { const p = spawn("docker", [...compose, ...args], {stdio:["ignore","pipe","pipe"]}); let output=""; p.stdout.on("data",c=>output+=c);p.stderr.on("data",c=>output+=c); assert.equal((await once(p,"exit"))[0],0,output); }
async function waitHealth() { for(let i=0;i<120;i++){try{if((await fetch(baseURL+"/api/health")).ok)return;}catch{}await new Promise(r=>setTimeout(r,500));}throw new Error("Stack not healthy"); }

const password = process.env.CP2_TEST_ACCOUNT_PASSWORD || randomBytes(24).toString("hex"), dbPassword = randomBytes(24).toString("hex");
await mkdir("data/private", { recursive: true });
const root = await mkdtemp(resolve("data/private/duong-cp2-"));
const evidence = resolve(process.env.CP2_EVIDENCE_DIR || (stack ? "test-results/cp2-stack" : "test-results/cp2-integrated")); await mkdir(evidence, { recursive: true });
let dbLogs = "", webLogs = "", db, web, browser, started = false;
const pg = new EmbeddedPostgres({ databaseDir: join(root, "postgres"), user: "postgres", password: dbPassword, port: dbPort,
  persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-h", "127.0.0.1"],
  onLog: s => { dbLogs += s; }, onError: s => { dbLogs += String(s); } });
const env = { ...process.env, DATABASE_URL: stack ? process.env.CP2_STACK_DATABASE_URL : `postgresql://postgres:${dbPassword}@127.0.0.1:${dbPort}/postgres?schema=public`,
  BETTER_AUTH_URL: baseURL, BETTER_AUTH_SECRET: randomBytes(48).toString("hex"), VASTFIX_DEMO_AUTH: "0",
  VASTFIX_UPLOAD_DIR: join(root, "photos"), FASTAPI_BASE_URL: "http://127.0.0.1:1", DUPLICATE_TIMEOUT_MS: "100", NEXT_TELEMETRY_DISABLED: "1" };
const checks = [];
function pass(s) { checks.push(s); console.log("PASS " + s); }
function child(args) { const p = spawn(process.execPath, args, { env, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  p.stdout.on("data", c => webLogs += c); p.stderr.on("data", c => webLogs += c); return p; }
const users = {};
const runMarker=randomBytes(6).toString("hex");
async function call(context, path, body, status = 200) {
  const response = body === undefined ? await context.request.get(path) : await context.request.post(path, { data: body, headers: { Origin: baseURL } });
  const data = await response.json(); assert.equal(response.status(), status, `${path} ${JSON.stringify(data)}`); return data;
}
try {
  if (!stack) {
  await pg.initialise(); await pg.start(); started = true;
  db = pg.getPgClient(); await db.connect();
  for (const folder of (await readdir("database-starter/prisma/migrations", { withFileTypes: true })).filter(e => e.isDirectory()).map(e => e.name).sort())
    await db.query(await readFile(join("database-starter/prisma/migrations", folder, "migration.sql"), "utf8"));
  assert.equal((await once(child(["--import", "tsx", "database-starter/prisma/seed.ts"]), "exit"))[0], 0, "seed failed");
  } else { db = new Pg.Client({connectionString:env.DATABASE_URL}); await db.connect(); await waitHealth(); }
  const hash = await hashPassword(password);
  for (const [name, role] of Object.entries({ reporter: "REPORTER", other: "REPORTER", staff: "STAFF", staffB: "STAFF", manager: "MANAGER" })) {
    const id = randomUUID(), email = `${name.toLowerCase()}${stack && name !== "manager" ? "."+runMarker : ""}.cp2@usth.edu.vn`;
    if (!stack) {
    await db.query('INSERT INTO "User" (id,email,name,role,"emailVerified") VALUES ($1,$2,$3,$4,true)', [id,email,name,role]);
    await db.query('INSERT INTO "Account" (id,"userId","accountId","providerId",password) VALUES ($1,$2,$3,\'credential\',$4)', [randomUUID(),id,id,hash]);
    } else if (!(await db.query('SELECT "emailVerified" FROM "User" WHERE email=$1',[email])).rows[0]?.emailVerified) {
      const existing=(await db.query('SELECT id FROM "User" WHERE email=$1',[email])).rows[0];
      let signup;
      for(let attempt=0;attempt<6;attempt++){
        signup=await fetch(baseURL+(existing?"/api/auth/send-verification-email":"/api/auth/sign-up/email"),{method:"POST",headers:{Origin:baseURL,"Content-Type":"application/json"},body:JSON.stringify(existing ? {email} : {email,password,name})});
        if(signup.status!==429)break;
        const seconds=Number(signup.headers.get("retry-after")||signup.headers.get("x-retry-after")||10);
        await signup.body?.cancel();await new Promise(r=>setTimeout(r,Math.min(60,seconds+1)*1000));
      }
      assert.ok(signup.ok,"real stack signup/resend HTTP "+signup.status);
      const mail=process.env.CP2_MAIL_URL; assert.ok(mail);
      let message;
      for(let i=0;i<50&&!message;i++){const inbox=await (await fetch(mail+"/api/v1/messages")).json();message=inbox.messages?.find(m=>m.To?.some(t=>t.Address===email));if(!message)await new Promise(r=>setTimeout(r,200));}
      assert.ok(message,"Mailpit verification email");
      const body=await (await fetch(mail+"/api/v1/message/"+message.ID)).json();
      const link=body.Text.match(/https?:\/\/\S+/)?.[0];assert.ok(link&&new URL(link).origin===baseURL);
      assert.ok((await fetch(link,{redirect:"manual"})).status<400,"verification link");
    }
    users[name] = { id: stack ? (await db.query('SELECT id FROM "User" WHERE email=$1',[email])).rows[0].id : id,email };
  }
  async function operator(script,args=[]) {const p=child(["--import","tsx",script,...args]);return (await once(p,"exit"))[0];}
  if(stack){
    if((await db.query('SELECT role FROM "User" WHERE id=$1',[users.manager.id])).rows[0].role!=="MANAGER") assert.equal(await operator("scripts/bootstrap-manager.ts",[users.manager.email]),0,"manager bootstrap");
    for(const name of ["staff","staffB"])if((await db.query('SELECT role FROM "User" WHERE id=$1',[users[name].id])).rows[0].role!=="STAFF")assert.equal(await operator("scripts/grant-staff.ts",[users[name].email,users.manager.email,"CP2 isolated stack review"]),0);
    pass("Stack real signup, Mailpit verification and audited manager/staff provisioning");
  }
  if(!stack) web = child(["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)]);
  let ready = false;
  for (let i = 0; i < 60 && (!web || web.exitCode === null); i++) {
    try { if ((await fetch(baseURL + "/api/health")).ok) { ready = true; break; } } catch {}
    await new Promise(r => setTimeout(r, 250));
  }
  assert.ok(ready, "web not ready");
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  for (const user of Object.values(users)) {
    user.context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 }, ...(process.env.CP2_RECORD_VIDEO === "1" ? {recordVideo:{dir:join(evidence,"video"),size:{width:1280,height:720}}} : {}) });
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
  const m = await manager.newPage();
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
  const detail = async () => (await call(manager, `/api/manager/issues/${id}`)).issue;
  const action = async (slug, fields = {}) => {
    await m.goto(`/vi/manager/issues/${id}`); await m.getByRole("button",{name:"Xử lý",exact:true}).click();
    let label;
    if(slug==="triage") {await m.getByLabel("Loại sự cố").selectOption(fields.categoryCode);await m.getByLabel("Ưu tiên").selectOption(fields.priority);await m.getByLabel("Hạn xử lý").fill(new Date(new Date(fields.dueAt).getTime()+7*3600000).toISOString().slice(0,16));label="Tiếp nhận";}
    if(slug==="assign") {await m.getByLabel("Nhân viên được giao").selectOption(fields.assigneeId);label="Phân công";}
    if(slug==="return-work"||slug==="reopen"||slug==="return-to-triage") {await m.getByLabel("Lý do",{exact:true}).fill(fields.reason);label=slug==="reopen"?"Mở lại":slug==="return-to-triage"?"Đưa về tiếp nhận":"Trả lại việc";}
    if(slug==="close") {await expect(m.locator(".vf-photo img").first()).toBeVisible();await m.getByLabel("Tôi đã xem ảnh minh chứng").check();label="Duyệt và đóng";}
    assert.ok(label,slug);
    const response=m.waitForResponse(r=>r.url().endsWith(`/api/manager/issues/${id}/${slug}`)&&r.request().method()==="POST");
    await m.getByRole("button",{name:label,exact:true}).click();assert.equal((await response).status(),200,slug);
  };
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
  const oldTab=await manager.newPage();await oldTab.goto(`/vi/manager/issues/${id}`);await oldTab.getByRole("button",{name:"Xử lý",exact:true}).click();
  await expect(oldTab.locator(".vf-photo img").first()).toBeVisible();await oldTab.getByLabel("Tôi đã xem ảnh minh chứng").check();
  await action("close", { evidenceReviewed: true });
  const staleClose=oldTab.waitForResponse(r=>r.url().endsWith(`/api/manager/issues/${id}/close`)&&r.request().method()==="POST");
  await oldTab.getByRole("button",{name:"Duyệt và đóng",exact:true}).click();assert.equal((await staleClose).status(),409);
  await expect(oldTab.getByText("Phiếu đã thay đổi",{exact:false})).toBeVisible();
  await oldTab.screenshot({path:join(evidence,"manager-stale-close.png"),fullPage:true});
  assert.equal((await detail()).history.filter(e=>e.eventType==="ISSUE_CLOSED").length,1);
  await oldTab.close();pass("Two real manager tabs: stale close returns 409, reloads and produces exactly one closure event");
  await s.reload();
  await expect(s.getByText("Phiếu đã được quản lý đóng.")).toBeVisible();
  await expect(s.getByRole("button", { name: "Gửi quản lý duyệt" })).toHaveCount(0);
  pass("Real upload/submit, manager return, second submission and close preserve both evidence histories");
  await p.reload(); await expect(p.getByText("Phiếu đã được quản lý đóng.")).toBeVisible();
  const after = (await call(reporter, `/api/my/reports/${reportId}`)).item;
  assert.equal(after.description, own.item.description); assert.equal(after.photos[0].id, originalPhoto);
  assert.equal(after.evidencePhotos.length, 2); assert.ok(after.events.every(e => e.note === null));
  assert.equal(JSON.stringify(after).includes(users.staff.id), false);
  await p.screenshot({ path: join(evidence, "reporter-closed-desktop.png"), fullPage: true });
  await action("reopen", { reason: "Diễn tập mở lại" });
  await call(staff, `/api/staff/issues/${id}`, undefined, 404);
  assert.equal((await staff.request.get(`/api/photos/${originalPhoto}`)).status(), 404);
  await s.reload(); await expect(s.locator("main").getByRole("alert")).toBeVisible();
  await expect(s.getByText(own.item.description, { exact: true })).toHaveCount(0);
  pass("Reporter sees closed result without internal notes; reopening revokes previous staff access");
  const create = (context, description) => call(context, "/api/reports", { description, location: { kind: "OUTDOOR", detail: "Synthetic pagination and merge test" } }, 201);
  const source = await create(reporter, "[CP2] Own merged source"), target = await create(users.other.context, "PRIVATE OTHER REPORT TEXT");
  const getIssue = async issueId => (await call(manager, `/api/manager/issues/${issueId}`)).issue;
  await m.goto(`/vi/manager/issues/${target.issue.id}`);await m.getByRole("button",{name:"Quan hệ gộp"}).click();
  await m.getByLabel("Mã phiếu nguồn").fill(source.issue.id);await m.getByRole("button",{name:"Xem phiếu nguồn",exact:true}).click();
  await expect(m.getByRole("heading",{name:"Nguồn",exact:true})).toBeVisible();
  await m.getByLabel("Lý do",{exact:true}).fill("Synthetic same-object merge");await m.getByLabel("Tôi đã kiểm tra nguồn, đích và lý do").check();
  const mergeResponse=m.waitForResponse(r=>r.url().endsWith("/api/manager/merges")&&r.request().method()==="POST");
  await m.getByRole("button",{name:"Gộp phiếu",exact:true}).click();const mr=await mergeResponse;assert.equal(mr.status(),201);const merged=await mr.json();
  const sourceView = (await call(reporter, `/api/my/reports/${source.report.id}`)).item;
  assert.equal(sourceView.merged, true); assert.equal(sourceView.description, "[CP2] Own merged source");
  assert.ok(!JSON.stringify(sourceView).includes("PRIVATE OTHER REPORT TEXT"));
  await m.getByLabel("Lý do hủy gộp").fill("Synthetic unmerge review");
  const reverseResponse=m.waitForResponse(r=>r.url().includes("/reverse")&&r.request().method()==="POST");
  await m.getByRole("button",{name:"Hủy lần gộp này",exact:true}).click();assert.equal((await reverseResponse).status(),200);
  const reversed = (await call(reporter, `/api/my/reports/${source.report.id}`)).item;
  assert.equal(reversed.merged, false); assert.equal(reversed.reviewRequired, true);
  await m.goto(`/vi/manager/issues/${source.issue.id}`);
  await m.getByLabel("Loại sự cố").selectOption("ELECTRICAL");await m.getByLabel("Hạn xử lý").fill("2026-12-15T14:00");
  await m.getByLabel("Lý do rà lại nguồn").fill("Nguồn cần được xử lý riêng");
  const reviewResponse=m.waitForResponse(r=>r.url().endsWith("/review-after-unmerge")&&r.request().method()==="POST");
  await m.getByRole("button",{name:"Xác nhận rà lại",exact:true}).click();assert.equal((await reviewResponse).status(),200);
  await expect.poll(async()=>(await getIssue(source.issue.id)).reviewRequired).toBe(false);
  pass("Manager UI performs merge, reverse and review on real DB; original Reports preserved");
  for (let i = 0; i < 25; i++) await create(reporter, `[CP2-PAGE] ${i}`);
  const first = await call(reporter, "/api/my/reports?locale=en"), second = await call(reporter, `/api/my/reports?cursor=${first.nextCursor}&locale=en`);
  assert.equal(first.items.length, 25); assert.ok(first.nextCursor); assert.ok(second.items.length > 0);
  assert.equal(new Set([...first.items, ...second.items].map(r => r.id)).size, 27);
  assert.ok([...first.items, ...second.items].every(r => r.description !== "PRIVATE OTHER REPORT TEXT"));
  await call(reporter, "/api/my/reports?status=INVALID", undefined, 400);
  pass("My-reports pagination, filters, merge/unmerge projection preserve ownership and original descriptions");
  const indoor=(await db.query('SELECT a.id AS "areaId",a."floorId",f."buildingId" FROM "Area" a JOIN "Floor" f ON f.id=a."floorId" LIMIT 1')).rows[0];
  const precise="Phòng 205, bóng đèn sát cửa thoát hiểm";
  const description="[REVIEW] Thiết bị chiếu sáng cần kiểm tra";
  const created=await call(reporter,"/api/reports",{description,location:{kind:"INDOOR",...indoor,detail:precise}},201);
  const job=created.issue.id, ownReport=created.report.id;
  const jobAction=async(slug,fields={})=>call(manager,`/api/manager/issues/${job}/${slug}`,{expectedVersion:(await getIssue(job)).version,...fields});
  await jobAction("triage",{categoryCode:"ELECTRICAL",priority:"P1",dueAt:new Date(Date.now()+86400000).toISOString()});
  await jobAction("assign",{assigneeId:users.staff.id});
  const rawStaff=(await call(staff,`/api/staff/issues/${job}`)).issue;
  assert.equal(rawStaff.reports[0].location.detail,precise);
  const checkPage=await staff.newPage();
  await checkPage.goto(`/vi/staff/issues/${job}`);
  await expect(checkPage.getByText(description,{exact:true})).toBeVisible();
  await expect(checkPage.getByText(precise,{exact:false})).toBeVisible();const staffMissing=false;
  const ownDto=(await call(reporter,`/api/my/reports/${ownReport}`)).item;
  const ownPage=await reporter.newPage();await ownPage.goto(`/vi/my-reports/${ownReport}`);
  await expect(ownPage.getByText(description,{exact:true})).toBeVisible();
  await expect(ownPage.getByText(precise,{exact:false})).toBeVisible();const reporterMissing=false;
  await checkPage.screenshot({path:join(evidence,"staff-precise-location.png"),fullPage:true});
  await ownPage.screenshot({path:join(evidence,"reporter-precise-location.png"),fullPage:true});
  await checkPage.getByRole("button",{name:"Bắt đầu xử lý"}).click();
  await expect(checkPage.getByLabel("Ghi chú tiến độ *")).toBeVisible();
  await jobAction("return-to-triage",{reason:"Thu hồi công việc trong diễn tập kiểm quyền"});
  await checkPage.getByLabel("Chọn ảnh").setInputFiles({name:"revoked.png",mimeType:"image/png",buffer:image});
  const deniedPromise=checkPage.waitForResponse(r=>r.url().endsWith("/api/uploads")&&r.request().method()==="POST");
  await checkPage.getByRole("button",{name:"Tải ảnh lên",exact:true}).click();
  const denied=await deniedPromise;assert.equal(denied.status(),404);
  await expect(checkPage.locator("main").getByRole("alert")).toBeVisible();
  await expect(checkPage.getByText(description,{exact:true})).toHaveCount(0);const retained=false;
  await checkPage.screenshot({path:join(evidence,"staff-cleared-after-upload-404.png"),fullPage:true});
  const observations={scope:"Chrome and real APIs/Better Auth/isolated PostgreSQL, no response fixtures",location:{apiPreciseLocation:rawStaff.reports[0].location.detail,staffMissing,reporterMissing,myReportsDtoContainsDetail:JSON.stringify(ownDto).includes(precise)},revokedUpload:{httpStatus:denied.status(),privateDescriptionStillVisible:retained,expected:"Clear job details after upload reports lost assignment"}};
  await writeFile(join(evidence,"regressions.json"),JSON.stringify(observations,null,2));
  assert.equal(staffMissing,false);assert.equal(reporterMissing,false);assert.equal(retained,false);assert.ok(JSON.stringify(ownDto).includes(precise));
  pass("Indoor precise location survives reporter/staff views; revoked upload 404 clears protected job");
  if(!stack){
    const email="staff-provisioning-check@usth.edu.vn", subject=randomUUID();
    await db.query('INSERT INTO "User" (id,email,name,role,"emailVerified") VALUES ($1,$2,\'CLI fixture\',\'REPORTER\',true)',[subject,email]);
    assert.notEqual(await operator("scripts/grant-staff.ts",[email,users.reporter.email,"Invalid actor fixture"]),0);
    const grant=()=>operator("scripts/grant-staff.ts",[email,users.manager.email,"Isolated CP2 operator test"]);
    const outcomes=await Promise.all([grant(),grant()]);assert.equal(outcomes.filter(c=>c===0).length,1);
    assert.equal((await db.query('SELECT count(*)::int n FROM "UserRoleEvent" WHERE "subjectUserId"=$1',[subject])).rows[0].n,1);
    // Age only a new unlinked draft. Submitted original/evidence photos remain immutable.
    const draftForm={multipart:{purpose:"REPORT",file:{name:"cleanup.png",mimeType:"image/png",buffer:image}},headers:{Origin:baseURL}};
    const draftRes=await reporter.request.post("/api/uploads",draftForm);assert.equal(draftRes.status(),201);
    const draftId=(await draftRes.json()).photo.photoId;
    await db.query('UPDATE "Photo" SET "createdAt"=now()-interval \'8 days\' WHERE id=$1',[draftId]);
    const rowsBefore=(await db.query('SELECT id FROM "Photo" ORDER BY id')).rows.map(r=>r.id);
    assert.equal(await operator("scripts/cleanup-photo-drafts.ts"),0);
    assert.deepEqual((await db.query('SELECT id FROM "Photo" ORDER BY id')).rows.map(r=>r.id),rowsBefore);
    assert.equal(await operator("scripts/cleanup-photo-drafts.ts",["--apply"]),0);
    assert.equal((await db.query('SELECT count(*)::int n FROM "Photo" WHERE id=$1',[draftId])).rows[0].n,0);
    assert.equal((await reporter.request.get(`/api/photos/${originalPhoto}`)).status(),200);
    pass("Audited staff provisioning races once; cleanup dry-run preserves data and apply removes only expired drafts");
  }
  if(stack){
    const photoBefore=await reporter.request.get(`/api/photos/${originalPhoto}`);assert.equal(photoBefore.status(),200);
    const sha=createHash("sha256").update(await photoBefore.body()).digest("hex");
    await db.end();db=null;
    await docker(["stop"]);await docker(["up","-d","--wait"]);await waitHealth();
    db=new Pg.Client({connectionString:env.DATABASE_URL});await db.connect();
    const photoAfter=await reporter.request.get(`/api/photos/${originalPhoto}`);assert.equal(photoAfter.status(),200);
    assert.equal(createHash("sha256").update(await photoAfter.body()).digest("hex"),sha);
    assert.equal((await call(reporter,`/api/my/reports/${reportId}`)).item.description,own.item.description);
    pass("Full Docker stack stop/up preserves DB, real session and exact stored photo bytes");
    const aiURL=process.env.CP2_AI_URL;assert.ok(aiURL);
    const health=await (await fetch(aiURL+"/health")).json();assert.equal(health.model_version,"multilingual-e5-small-q8-v1");
    await docker(["stop","ai"]);
    try {
      const fallback=await call(reporter,"/api/duplicate-suggestions",{description:"Đèn bị tắt",location:{kind:"OUTDOOR",detail:"Synthetic CP2 fallback area"}});
      assert.equal(fallback.aiStatus,"unavailable");await create(reporter,"[CP2-DEMO] Fallback report while AI off");
    } finally {await docker(["up","-d","--no-deps","ai"]);}
    let readyAI=false;for(let i=0;i<90;i++){try{if((await fetch(aiURL+"/ready")).ok){readyAI=true;break;}}catch{}await new Promise(r=>setTimeout(r,500));}assert.ok(readyAI);
    pass("Docker E5 health/runtime verified; AI-off fallback accepts Report and AI restarts ready");
  }
  const rows = await db.query('SELECT count(*)::int AS n FROM "Report" WHERE id=$1 AND description=$2', [reportId, own.item.description]);
  assert.equal(rows.rows[0].n, 1);
  await writeFile(join(evidence, "results.json"), JSON.stringify({ result: "PASS", checks, database: stack ? "isolated Docker PostgreSQL 17" : "isolated PostgreSQL 17", auth: "real Better Auth sessions from verified test accounts", photos: "real generated synthetic PNG bytes; not repair evidence", managerActions: "real browser UI", reporterStaff: "real browser UI", ai: stack ? "real E5 Docker + controlled AI-off fallback" : "off", timestamp: new Date().toISOString() }, null, 2));
  console.log("CP2 integrated verification PASS");
} catch (error) {
  console.error("CP2 integration failed:", error instanceof Error ? error.message : String(error));
  console.error(dbLogs.slice(-4000));
  console.error(webLogs.split("\n").filter(l => /Error|API request failed/.test(l)).slice(-20).join("\n"));
  process.exitCode = 1;
} finally {
  if(browser && process.env.CP2_RECORD_VIDEO === "1") {
    const videos=[];for(const context of browser.contexts())for(const page of context.pages())if(page.video())videos.push({url:page.url(),file:(await page.video().path()).split(/[\\/]/).at(-1)});
    await writeFile(join(evidence,"video-manifest.json"),JSON.stringify(videos,null,2));
    for(const context of browser.contexts())await context.close();
  }
  await browser?.close(); await db?.end();
  if (web && web.exitCode === null) { const done = once(web, "exit"); web.kill(); await done; }
  if (started) await pg.stop();
}
