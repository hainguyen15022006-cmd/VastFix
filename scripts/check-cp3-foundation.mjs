// Isolated PostgreSQL, Better Auth and production HTTP; AI fault fixture is explicit.
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHmac } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { hashPassword } from "better-auth/crypto";
import sharp from "sharp";

const port = Number(process.env.CP3_TEST_PORT || 3141), dbPort = Number(process.env.CP3_TEST_DB_PORT || 55491);
const base = `http://127.0.0.1:${port}`;
const password = randomBytes(24).toString("hex"), dbPassword = randomBytes(24).toString("hex");
await mkdir("data/private", { recursive: true });
const root = await mkdtemp(resolve("data/private/cp3-foundation-"));
const postgres = new EmbeddedPostgres({ databaseDir: join(root, "postgres"), user: "postgres", password: dbPassword, port: dbPort,
  persistent: false, initdbFlags: ["--encoding=UTF8", "--locale=C"], postgresFlags: ["-h", "127.0.0.1"], onLog: () => {}, onError: console.error });
const env = { ...process.env, DATABASE_URL: `postgresql://postgres:${dbPassword}@127.0.0.1:${dbPort}/postgres?schema=public`,
  BETTER_AUTH_URL: base, BETTER_AUTH_SECRET: randomBytes(48).toString("hex"), VASTFIX_DEMO_AUTH: "0",
  VASTFIX_UPLOAD_DIR: join(root, "photos"), NEXT_TELEMETRY_DISABLED: "1", CLASSIFY_TIMEOUT_MS: "250" };
let db, web, ai, started = false, logs = "", mode = "valid", upstream;
const users = {}, checks = [];
const pass = name => { checks.push(name); console.log("PASS " + name); };
function run(args) {
  const child = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", x => logs += x); child.stderr.on("data", x => logs += x); return child;
}
async function raw(user, path, input, method = input === undefined ? "GET" : "POST", origin = base) {
  const headers = { origin }; if (user) headers.cookie = users[user].cookie;
  if (input !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(base + "/api/" + path, { method, headers, body: JSON.stringify(input), signal: AbortSignal.timeout(15000) });
  return { status: response.status, data: await response.json() };
}
async function call(user, path, input, expected = 200, method, origin) {
  const result = await raw(user, path, input, method, origin);
  assert.equal(result.status, expected, path + " " + JSON.stringify(result.data)); assert.ok(result.data.requestId); return result.data;
}
const place = { kind: "OUTDOOR", detail: "Sân CP3 riêng" };
const make = (user, description) => call(user, "reports", { description, location: place }, 201);
const path = id => `issues/${id}/follow`;
const summary = async (user, id) => (await call(user, `issues/${id}/summary`)).item;
const version = async id => (await call("manager", `manager/issues/${id}`)).issue.version;
const act = async (user, id, action, extra = {}, expected = 200) => call(user, `${user === "manager" ? "manager" : "staff"}/issues/${id}/${action}`, { expectedVersion: await version(id), ...extra }, expected);
async function merge(source, target) { return call("manager", "manager/merges", { sourceIssueId: source, targetIssueId: target,
  expectedSourceVersion: await version(source), expectedTargetVersion: await version(target), reason: "Test relation" }, 201); }
async function reverse(source, target, id) { return call("manager", `manager/merges/${id}/reverse`, { expectedSourceVersion: await version(source), expectedTargetVersion: await version(target), reason: "Test reverse" }); }
async function grant(user, id) {
  const data = await call(user, "duplicate-suggestions", { description: "Đèn sân thử bị hỏng", location: place });
  const item = data.suggestions.find(s => s.issueId === id); assert.ok(item?.followToken, "Expected scoped suggestion token"); return item.followToken;
}
async function upload(user, purpose, issueId) {
  const data = new FormData();
  const bytes = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#224466" } }).png().toBuffer();
  data.append("file", new Blob([bytes], { type: "image/png" }), "test.png"); data.append("purpose", purpose);
  if (issueId) data.append("issueId", issueId);
  const res = await fetch(base + "/api/uploads", { method: "POST", headers: { cookie: users[user].cookie, origin: base }, body: data });
  const value = await res.json(); assert.equal(res.status, 201, JSON.stringify(value)); return value.photo.photoId;
}
async function prepareClose(id) {
  await act("manager", id, "triage", { categoryCode: "ELECTRICAL", priority: "P1", dueAt: "2026-12-12T10:00:00+07:00" });
  await act("manager", id, "assign", { assigneeId: users.staff.id });
  await act("staff", id, "start");
  // Existing CP2 evidence fixture uses real production metadata constraints.
  const photoId = randomUUID();
  await db.query('INSERT INTO "Photo" (id,"issueId","ownerUserId",purpose,"storedAt","storageKey","mimeType","sizeBytes") VALUES ($1,$2,$3,\'WORK_EVIDENCE\',now(),$4,\'image/png\',128)', [photoId,id,users.staff.id,"fixture/"+photoId]);
  await act("staff", id, "submit", { completionNote: "Đã sửa", evidencePhotoIds: [photoId] });
}
async function counts() { return (await db.query('SELECT (SELECT count(*) FROM "Report") AS reports,(SELECT count(*) FROM "Issue") AS issues')).rows[0]; }
async function snapshotOld() {
  const result = {};
  const tables = (await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('IssueFollow','ClosureParticipant','OutcomeFeedback','Notification') ORDER BY tablename")).rows;
  for (const { tablename } of tables) {
    assert.match(tablename, /^[A-Za-z_]+$/);
    const code = tablename === "Issue" ? "to_jsonb(t)-'currentCloseEventId'" : "to_jsonb(t)";
    result[tablename] = (await db.query(`SELECT ${code} AS row FROM "${tablename}" t ORDER BY (${code})::text`)).rows;
  }
  return result;
}
try {
  await postgres.initialise(); await postgres.start(); started = true; db = postgres.getPgClient(); await db.connect();
  const migrations = "database-starter/prisma/migrations";
  const folders = (await readdir(migrations, { withFileTypes: true })).filter(x => x.isDirectory()).map(x => x.name).sort();
  const migration = folders.find(x => x.endsWith("_cp3_foundation")); assert.ok(migration);
  for (const folder of folders) { if (folder === migration) break; await db.query(await readFile(join(migrations,folder,"migration.sql"),"utf8")); }
  const hash = await hashPassword(password);
  for (const [name, role] of Object.entries({ owner: "REPORTER", sourceOwner: "REPORTER", follower: "REPORTER", outsider: "REPORTER", staff: "STAFF", manager: "MANAGER" })) {
    const id = randomUUID(), email = name.toLowerCase()+".cp3@usth.edu.vn";
    await db.query('INSERT INTO "User" (id,email,name,role,"emailVerified") VALUES ($1,$2,$3,$4,true)', [id,email,name,role]);
    await db.query('INSERT INTO "Account" (id,"userId","accountId","providerId",password) VALUES ($1,$2,$3,\'credential\',$4)', [randomUUID(),id,id,hash]);
    users[name] = {id,email};
  }
  const oldReport = randomUUID(), oldIssue = randomUUID(), oldEvent = randomUUID();
  await db.query('INSERT INTO "Report" (id,"reporterId",description,"locationKind","locationDetail","locationSnapshot") VALUES ($1,$2,\'Original CP2 report\',\'OUTDOOR\',\'Old place\',\'{"detail":"Old place"}\')', [oldReport,users.owner.id]);
  await db.query('INSERT INTO "Issue" (id,"originReportId",status,"closedAt") VALUES ($1,$2,\'CLOSED\',now())', [oldIssue,oldReport]);
  await db.query('INSERT INTO "IssueEvent" (id,"issueId","actorUserId","eventType",details) VALUES ($1,$2,$3,\'ISSUE_CLOSED\',\'{}\')',[oldEvent,oldIssue,users.manager.id]);
  const before = await snapshotOld();
  await db.query(await readFile(join(migrations,migration,"migration.sql"),"utf8"));
  assert.deepEqual(await snapshotOld(), before); assert.equal((await db.query('SELECT count(*)::int AS n FROM "ClosureParticipant"')).rows[0].n,0);
  pass("additive CP2 upgrade preserves all old table rows; no invented legacy closure snapshot");
  // The test remains runnable on later checkpoints while checking CP3 separately.
  for (const folder of folders.filter(x=>x>migration)) await db.query(await readFile(join(migrations,folder,"migration.sql"),"utf8"));
  assert.equal((await once(run(["--import","tsx","database-starter/prisma/seed.ts"]),"exit"))[0],0,logs);
  assert.equal((await once(run(["--import","tsx","database-starter/prisma/seed.ts"]),"exit"))[0],0,logs);
  assert.deepEqual((await db.query('SELECT code FROM "Category" ORDER BY code')).rows.map(x=>x.code),["CIVIL","ELECTRICAL","HVAC","PLUMBING"]);
  ai = createServer(async(req,res)=>{
    try {
      let text=""; for await (const chunk of req) text += chunk; const data = JSON.parse(text);
      if (req.url === "/duplicates") { res.setHeader("Content-Type","application/json"); return res.end(JSON.stringify({request_id:data.request_id,model_version:"fixture-v1",suggestions:data.candidates.slice(0,5).map((c,i)=>({report_id:c.report_id,score:0.99-i*0.01,reason_codes:["SIMILAR_DESCRIPTION"]}))})); }
      upstream=data;
      if (mode === "real") {
        const real = await fetch(new URL("/classify", process.env.CP3_REAL_AI_URL), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data), signal: AbortSignal.timeout(3000) });
        res.statusCode = real.status; res.setHeader("Content-Type", "application/json"); return res.end(await real.text());
      }
      if (mode === "timeout") return setTimeout(()=>{res.end();},600);
      if (mode === "http-error") {res.statusCode=503;return res.end("unavailable");}
      if (mode === "bad-json") return res.end("bad json");
      res.setHeader("Content-Type","application/json");
      return res.end(JSON.stringify({category_code:mode==="unknown"?"NO_SUCH_CATEGORY":mode==="abstain"||mode==="bad-null"?null:"ELECTRICAL",confidence:mode==="abstain"?null:mode==="bad-score"?1.5:0.91,model_version:"fixture-classify-v1"}));
    } catch {res.statusCode=400;res.end();}
  });
  ai.listen(0,"127.0.0.1"); await once(ai,"listening");env.FASTAPI_BASE_URL=`http://127.0.0.1:${ai.address().port}`;
  web=run(["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)]);
  let ready=false;for(let i=0;i<80&&web.exitCode===null;i++){try{if((await fetch(base+"/api/health")).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}assert.ok(ready,logs);
  for(const user of Object.values(users)){
    const sign=()=>fetch(base+"/api/auth/sign-in/email",{method:"POST",headers:{origin:base,"Content-Type":"application/json"},body:JSON.stringify({email:user.email,password})});
    let res=await sign();if(res.status===429){const seconds=Number(res.headers.get("x-retry-after")||10);await res.body?.cancel();await new Promise(r=>setTimeout(r,(seconds+1)*1000));res=await sign();}
    assert.equal(res.status,200);user.cookie=res.headers.getSetCookie().map(c=>c.split(";")[0]).join("; ");assert.ok(user.cookie);
  }
  assert.equal((await summary("owner",oldIssue)).canGiveFeedback,false);
  assert.equal((await call("owner",`my/reports/${oldReport}`)).item.closeEventId,null);
  const originalPhoto = await upload("owner","REPORT");
  const targetReport=await call("owner","reports",{description:"Đèn sân thử hỏng",location:place,photoIds:[originalPhoto]},201);
  const target=targetReport.issue.id, sourceReport=await make("sourceOwner","Bóng đèn sân thử không sáng"),source=sourceReport.issue.id;
  const beforeFollow=await counts(), targetVersion=await version(target);
  await call(null,path(target),{},401); await call("outsider",path(target),{},404);await call("outsider",`issues/${target}/summary`,undefined,404);
  const token=await grant("follower",target), sourceToken=await grant("follower",source);
  await call("outsider",path(target),{followToken:token},404);await call("follower",path(source),{followToken:token},404);
  await call("follower",path(target),{followToken:token.slice(0,token.indexOf(".")+1)+"invalid"},404);
  const expired=Buffer.from(JSON.stringify({userId:users.follower.id,issueId:target,expiresAt:Date.now()-1})).toString("base64url");
  const signature=createHmac("sha256",env.BETTER_AUTH_SECRET).update("vastfix-follow-v1:").update(expired).digest("base64url");
  await call("follower",path(target),{followToken:expired+"."+signature},404);
  await call("follower",path(target),{followToken:token},403,"POST","https://other.invalid");
  await call("follower",path(target),{followToken:token,actorUserId:users.outsider.id},400);
  const following=await call("follower",path(target),{followToken:token});assert.equal(following.item.following,true);
  await call("follower",path(target),{});await call("follower",path(source),{followToken:sourceToken});
  assert.deepEqual(await counts(),beforeFollow);assert.equal(await version(target),targetVersion);
  const ownList=await call("follower","my/followed-issues");assert.equal(ownList.items.length,2);
  assert.equal((await call("outsider","my/followed-issues")).items.length,0);
  assert.equal((await fetch(base+`/api/photos/${originalPhoto}`,{headers:{cookie:users.follower.cookie}})).status,404);
  assert.equal((await fetch(base+`/api/photos/${originalPhoto}`,{headers:{cookie:users.owner.cookie}})).status,200);
  for(const key of ["photos","reporterId","assigneeId","events","notes","storageKey"])assert.ok(!(key in following.item));
  pass("signed grants: auth, user/issue scope, expiry, tampering, same-origin, repeat, zero reports/events, private image denial");
  await call("outsider",path(target),undefined,200,"DELETE");await call("outsider",path(randomUUID()),undefined,200,"DELETE");
  await call("follower",path(source),undefined,403,"DELETE","https://other.invalid");
  const m=await merge(source,target);
  assert.equal((await summary("follower",source)).effectiveIssueId,target);
  const afterMerge=(await call("follower","my/followed-issues")).items;assert.equal(afterMerge.filter(x=>x.effectiveIssueId===target).length,2);
  await call("outsider",path(source),{followToken:await grant("outsider",target)},404);
  await prepareClose(target);
  const closure=(await act("manager",target,"close",{evidenceReviewed:true})).event.id;
  const members=(await db.query('SELECT "userId","anchorIssueIds" FROM "ClosureParticipant" WHERE "closeEventId"=$1',[closure])).rows;
  assert.equal(members.length,3);assert.deepEqual(members.find(x=>x.userId===users.follower.id).anchorIssueIds.sort(),[source,target].sort());
  assert.equal((await summary("follower",source)).closeEventId,closure);assert.equal((await summary("sourceOwner",source)).canGiveFeedback,true);
  assert.equal((await call("sourceOwner",`my/reports/${sourceReport.report.id}`)).item.closeEventId,closure);
  await call("outsider",`issues/${target}/summary`,undefined,404);assert.equal((await summary("manager",target)).canGiveFeedback,false);
  await call("outsider",path(target),{},404);await call("owner",path(target),{},409);
  pass("real workflow close snapshots deduplicated reporters/followers, no staff/manager entitlement by role");
  const noticesPath = "my/notifications";
  await call(null, noticesPath, undefined, 401);
  const staffNotices = await call("staff", noticesPath);
  const assignment = staffNotices.items.find(item => item.issueId === target && item.type === "ISSUE_ASSIGNED");
  assert.ok(assignment);
  assert.equal(assignment.readAt, null);
  assert.equal((await call("outsider", noticesPath)).unreadCount, 0);
  const readPath = noticesPath + "/" + assignment.id + "/read";
  await call("owner", readPath, undefined, 404, "PATCH");
  await call("staff", readPath, undefined, 403, "PATCH", "https://other.invalid");
  const read = await call("staff", readPath, undefined, 200, "PATCH");
  assert.ok(read.readAt);
  assert.equal((await call("staff", readPath, undefined, 200, "PATCH")).readAt, read.readAt);
  assert.equal((await call("staff", noticesPath)).unreadCount, staffNotices.unreadCount - 1);

  const feedbackPath = "issues/" + target + "/outcome-feedback";
  const managerFeedback = "manager/outcome-feedback";
  const closureVersion = await version(target);
  const answer = { closeEventId: closure, outcome: "UNSATISFACTORY", note: "Vẫn chập chờn" };
  await call("outsider", feedbackPath, answer, 404);
  await call("owner", feedbackPath, { ...answer, note: " " }, 400);
  await call("owner", feedbackPath, answer, 403, "POST", "https://other.invalid");
  const feedbackRace = await Promise.all([raw("owner", feedbackPath, answer), raw("owner", feedbackPath, answer)]);
  const submitted = feedbackRace.find(result => result.status === 201)?.data;
  assert.ok(submitted);
  assert.equal(feedbackRace.filter(result => result.status === 201).length, 1);
  assert.ok(feedbackRace.every(result => [200, 201, 409].includes(result.status)));
  const outcomeId = submitted.item.id;
  assert.equal((await call("owner", feedbackPath, answer)).item.id, outcomeId);
  await call("owner", feedbackPath, { ...answer, note: "Khác nội dung" }, 409);
  assert.equal((await call("owner", feedbackPath + "?closeEventId=" + closure)).item.id, outcomeId);
  await call("follower", feedbackPath + "?closeEventId=" + closure, undefined, 404);
  await call("owner", managerFeedback, undefined, 403);
  assert.ok((await call("manager", managerFeedback + "?reviewed=false")).items.some(item => item.id === outcomeId));
  assert.equal((await call("manager", managerFeedback + "/" + outcomeId)).item.closeEventId, closure);
  const reviewPath = managerFeedback + "/" + outcomeId + "/review";
  const reviewInput = { reviewNote: "Sẽ gọi lại người báo" };
  if (process.argv.includes("--manager-browser")) {
    const { checkCp3ManagerBrowser } = await import("./check-cp3-manager-browser.mjs");
    await checkCp3ManagerBrowser({ base, users, call, target, outcomeId, answer, reviewInput });
    pass("Chrome and PostgreSQL: overdue queue, persisted read and review, staff assignment, follower summary");
  }
  const review = await call("manager", reviewPath, reviewInput, 200, "PATCH");
  assert.ok(review.item.reviewedAt);
  assert.equal((await call("manager", reviewPath, reviewInput, 200, "PATCH")).item.reviewedAt, review.item.reviewedAt);
  assert.ok((await call("manager", managerFeedback + "?reviewed=true")).items.some(item => item.id === outcomeId));
  assert.equal((await call("manager", noticesPath)).items.filter(item =>
    item.type === "OUTCOME_FEEDBACK_UNSATISFACTORY" && item.payload.feedbackId === outcomeId).length, 1);
  assert.equal((await summary("owner", target)).status, "CLOSED");
  assert.equal(await version(target), closureVersion);
  pass("CP3 collaboration API: owner-only notices, idempotent read, feedback, manager review, authorization and no workflow mutation");

  // Check schema constraints independently from the HTTP handlers.
  const feedbackId=randomUUID();
  await assert.rejects(db.query('INSERT INTO "OutcomeFeedback" (id,"closeEventId","userId",outcome) VALUES ($1,$2,$3,\'SATISFIED\')',[randomUUID(),closure,users.outsider.id]),e=>e.code==="23503");
  await assert.rejects(db.query('INSERT INTO "OutcomeFeedback" (id,"closeEventId","userId",outcome) VALUES ($1,$2,$3,\'UNSATISFACTORY\')',[randomUUID(),closure,users.follower.id]),e=>e.code==="23514");
  await db.query('INSERT INTO "OutcomeFeedback" (id,"closeEventId","userId",outcome,note) VALUES ($1,$2,$3,\'UNSATISFACTORY\',\'Test note\')',[feedbackId,closure,users.follower.id]);
  await assert.rejects(db.query('INSERT INTO "OutcomeFeedback" (id,"closeEventId","userId",outcome) VALUES ($1,$2,$3,\'SATISFIED\')',[randomUUID(),closure,users.follower.id]),e=>e.code==="23505");
  assert.equal((await summary("follower",target)).hasFeedback,true);assert.equal((await summary("follower",target)).canGiveFeedback,false);
  const nsql='INSERT INTO "Notification" (id,"recipientUserId","issueId",type,"issueEventId","feedbackId",payload) VALUES ($1,$2,$3,$4,$5,$6,$7)';
  const closureNotices = (await db.query(
    'SELECT "recipientUserId", payload FROM "Notification" WHERE "issueEventId"=$1 AND type=$2',
    [closure, "ISSUE_STATUS_CHANGED"],
  )).rows;
  assert.equal(closureNotices.length, 3);
  const ownedNotice = closureNotices.find(item => item.recipientUserId === users.owner.id);
  const followerNotice = closureNotices.find(item => item.recipientUserId === users.follower.id);
  assert.equal(ownedNotice.payload.reportId, targetReport.report.id);
  assert.equal(followerNotice.payload.anchorIssueId, target);
  assert.ok(!("reportId" in followerNotice.payload));
  await assert.rejects(db.query(nsql,[randomUUID(),users.follower.id,target,"ISSUE_STATUS_CHANGED",closure,null,{}]),e=>e.code==="23505");
  await assert.rejects(db.query(nsql,[randomUUID(),users.follower.id,target,"ISSUE_STATUS_CHANGED",closure,feedbackId,{}]),e=>e.code==="23514");
  await db.query(nsql,[randomUUID(),users.manager.id,target,"OUTCOME_FEEDBACK_UNSATISFACTORY",null,feedbackId,{}]);
  await assert.rejects(db.query(nsql,[randomUUID(),users.manager.id,target,"OUTCOME_FEEDBACK_UNSATISFACTORY",null,feedbackId,{}]),e=>e.code==="23505");
  pass("database constraints: participant FK, single feedback/cycle, mandatory reason, notification dedupe and source type");
  await reverse(source,target,m.merge.mergeId);
  assert.equal((await summary("sourceOwner",source)).effectiveIssueId,source);assert.equal((await summary("sourceOwner",source)).canGiveFeedback,false);
  await call("sourceOwner",`issues/${target}/summary`,undefined,404);
  await call("sourceOwner", feedbackPath, { closeEventId: closure, outcome: "SATISFIED" }, 404);
  assert.equal((await summary("follower",source)).reviewRequired,true);assert.equal((await summary("follower",source)).status,"SUBMITTED");
  assert.equal((await db.query('SELECT count(*)::int AS n FROM "ClosureParticipant" WHERE "closeEventId"=$1',[closure])).rows[0].n,3);
  await call("follower",path(target),undefined,200,"DELETE");await call("follower",path(target),undefined,200,"DELETE");
  assert.equal((await summary("follower",target)).hasFeedback,true); // close snapshot retained after unfollow
  await act("manager",target,"reopen",{reason:"Test second repair"});
  await call("follower",`issues/${target}/summary`,undefined,404);
  await prepareClose(target);
  const second=(await act("manager",target,"close",{evidenceReviewed:true})).event.id;assert.notEqual(second,closure);
  assert.equal((await summary("owner",target)).closeEventId,second);assert.equal((await summary("owner",target)).canGiveFeedback,true);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM "OutcomeFeedback" WHERE id=$1',[feedbackId])).rows[0].n,1);
  await call("follower",`issues/${target}/summary`,undefined,404);
  await call("owner", feedbackPath, answer, 409);
  assert.equal((await call("owner", feedbackPath, { closeEventId: second, outcome: "SATISFIED" }, 201)).item.closeEventId, second);
  assert.equal((await call("owner", feedbackPath + "?closeEventId=" + closure)).item.id, outcomeId);
  pass("reverse restores original follow/Report, detaches target rights, old closure preserved; reopen and reclose create independent snapshot");
  const raceReport=await make("owner","Đèn race test"),race=raceReport.issue.id,raceToken=await grant("follower",race);
  const raceResults=await Promise.all([raw("follower",path(race),{followToken:raceToken}),raw("follower",path(race),{followToken:raceToken})]);
  assert.ok(raceResults.some(r=>r.status===200));assert.ok(raceResults.every(r=>[200,409].includes(r.status)));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM "IssueFollow" WHERE "issueId"=$1 AND "userId"=$2',[race,users.follower.id])).rows[0].n,1);
  // Race a valid follow with a real close; snapshot must agree with committed membership.
  await prepareClose(race);const lateToken=await grant("outsider",race),v=await version(race);
  const outcomes=await Promise.all([raw("outsider",path(race),{followToken:lateToken}),raw("manager",`manager/issues/${race}/close`,{expectedVersion:v,evidenceReviewed:true})]);
  assert.ok(outcomes.every(r=>[200,409].includes(r.status)));
  if(outcomes[1].status===409) await act("manager",race,"close",{evidenceReviewed:true});
  const rc=(await db.query('SELECT "currentCloseEventId" FROM "Issue" WHERE id=$1',[race])).rows[0].currentCloseEventId;
  const joined=(await db.query('SELECT count(*)::int AS n FROM "IssueFollow" WHERE "issueId"=$1 AND "userId"=$2',[race,users.outsider.id])).rows[0].n;
  const captured=(await db.query('SELECT count(*)::int AS n FROM "ClosureParticipant" WHERE "closeEventId"=$1 AND "userId"=$2',[rc,users.outsider.id])).rows[0].n;
  assert.equal(joined,captured);pass("concurrent follow and close: one edge, consistent closure snapshot");
  const rollbackIssue = (await make("owner", "Notification rollback fixture")).issue.id;
  const triageInput = { categoryCode: "ELECTRICAL", priority: "P1", dueAt: "2026-12-12T10:00:00+07:00" };
  await act("manager", rollbackIssue, "triage", triageInput);
  const beforeAssign = await version(rollbackIssue);
  await db.query(`
    CREATE FUNCTION reject_test_assignment_notice() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.type = 'ISSUE_ASSIGNED' THEN RAISE EXCEPTION 'Test notice write failure'; END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER reject_test_assignment_notice BEFORE INSERT ON "Notification" FOR EACH ROW
      EXECUTE FUNCTION reject_test_assignment_notice();
  `);
  try {
    await act("manager", rollbackIssue, "assign", { assigneeId: users.staff.id }, 500);
  } finally {
    await db.query('DROP TRIGGER reject_test_assignment_notice ON "Notification"');
    await db.query("DROP FUNCTION reject_test_assignment_notice()");
  }
  assert.equal(await version(rollbackIssue), beforeAssign);
  assert.equal((await summary("owner", rollbackIssue)).status, "TRIAGED");
  assert.ok(!(await call("staff", noticesPath)).items.some(item => item.issueId === rollbackIssue));
  await act("manager", rollbackIssue, "assign", { assigneeId: users.staff.id });
  assert.ok((await call("staff", noticesPath)).items.some(item => item.issueId === rollbackIssue));
  const assignedVersion = await version(rollbackIssue);
  await call("owner", `manager/issues/${rollbackIssue}/assign`, { expectedVersion: assignedVersion, assigneeId: users.staff.id }, 403);
  await call("owner", `staff/issues/${rollbackIssue}/start`, { expectedVersion: assignedVersion }, 403);
  const crossSite = await fetch(base + `/api/staff/issues/${rollbackIssue}/start`, {
    method: "POST", headers: { cookie: users.staff.cookie, "Content-Type": "application/json", "Sec-Fetch-Site": "cross-site" },
    body: JSON.stringify({ expectedVersion: assignedVersion }), signal: AbortSignal.timeout(15000),
  });
  assert.equal(crossSite.status, 403);
  assert.equal(await version(rollbackIssue), assignedVersion);
  pass("failed notification insert rolls back assignment and event before successful retry");

  // Own reports: direct relation allows follow without a capability, sufficient for paging.
  for (let i = 0; i < 27; i++) {
    const item = await make("owner", `Paging ${i}`);
    await call("owner", path(item.issue.id), {});
    await act("manager", item.issue.id, "triage", triageInput);
  }
  const first=await call("owner","my/followed-issues"), last=await call("owner",`my/followed-issues?cursor=${first.nextCursor}`);
  assert.equal(first.items.length,25);assert.equal(last.items.length,2);assert.equal(new Set([...first.items,...last.items].map(i=>i.issueId)).size,27);
  await call("outsider",`my/followed-issues?cursor=${first.nextCursor}`,undefined,400);await call("owner","my/followed-issues?cursor=invalid",undefined,400);
  const noticesFirst = await call("owner", noticesPath);
  assert.equal(noticesFirst.items.length, 25);
  assert.ok(noticesFirst.nextCursor);
  const noticesNext = await call("owner", noticesPath + "?cursor=" + noticesFirst.nextCursor);
  assert.ok(noticesNext.items.length > 0);
  assert.equal(noticesFirst.unreadCount, noticesNext.unreadCount);
  const firstNoticeIds = new Set(noticesFirst.items.map(item => item.id));
  assert.ok(noticesNext.items.every(item => !firstNoticeIds.has(item.id)));
  await call("outsider", noticesPath + "?cursor=" + noticesFirst.nextCursor, undefined, 400);
  pass("owner-scoped follow and notification pagination, no duplicates and foreign cursor rejected");
  const classify="category-suggestions";
  await call(null,classify,{description:"Điện"},401);await call("owner",classify,{description:" "},422);await call("owner",classify,{description:"Điện",allowed_categories:[]},422);
  for(const description of ["Đèn hành lang hỏng","Broken corridor light"]){const result=await call("owner",classify,{description});assert.equal(result.categoryCode,"ELECTRICAL");assert.equal(result.confidence,.91);assert.equal(upstream.description,description);assert.deepEqual(upstream.allowed_categories.map(c=>c.code),["CIVIL","ELECTRICAL","HVAC","PLUMBING"]);assert.deepEqual(Object.keys(upstream).sort(),["allowed_categories","description"]);}
  mode="abstain";let result=await call("owner",classify,{description:"Không rõ"});assert.equal(result.aiStatus,"ok");assert.equal(result.categoryCode,null);assert.equal(result.confidence,null);
  for(const fault of ["unknown","bad-null","bad-score","bad-json","http-error","timeout"]){mode=fault;result=await call("owner",classify,{description:"Điện"});assert.equal(result.aiStatus,"unavailable",fault);assert.equal(result.categoryCode,null);assert.equal(result.confidence,null);}
  await make("owner","Manual report after AI timeout");pass("classify proxy: DB allowlist, VI/EN, abstention, malformed/unknown/timeout/503 fallback and report submission");
  if(process.env.CP3_REAL_AI_URL){
    // Optional caller-supplied local AI runtime: forward normal classify and duplicate payloads.
    assert.ok(new URL(process.env.CP3_REAL_AI_URL).hostname==="127.0.0.1");
    mode="real";
    const result=await call("owner",classify,{description:"Electrical"});
    assert.equal(result.aiStatus,"ok");assert.equal(result.categoryCode,"ELECTRICAL");assert.match(result.modelVersion,/classify-v1/);
    const abstain=await call("owner",classify,{description:"xyzzy nothing"});assert.equal(abstain.aiStatus,"ok");assert.equal(abstain.categoryCode,null);
    pass("HTTP web proxy to real AI service via local forwarding: allowed suggestion and abstention");
  }
  console.log(`PASS ${checks.length} CP3 foundation groups`);
} catch(error){console.error(error);console.error(logs);process.exitCode=1;}
finally{if(web&&web.exitCode===null){const stopped=once(web,"exit");web.kill();await stopped;}if(ai){ai.closeAllConnections();await new Promise(r=>ai.close(r));}if(db)await db.end();if(started)await postgres.stop();}
