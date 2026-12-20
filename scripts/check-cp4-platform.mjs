// CP4 platform integration: disposable database, real Auth/API, explicit AI fault fixture.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdir,mkdtemp,readFile,readdir } from "node:fs/promises";
import { resolve,join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { hashPassword } from "better-auth/crypto";
import sharp from "sharp";
import { checkSlaWorkflow } from "./check-cp4-sla-workflow.mjs";
import { checkCp4ManagerBrowser } from "./check-cp4-manager-browser.mjs";

const activeSla = process.argv.includes("--sla");
const cp5Only = process.argv.includes("--cp5-manager-only");
const cp5So23Only = process.argv.includes("--cp5-so23-only");
const cp5DemoOnly = process.argv.includes("--cp5-demo-only");

const port=Number(process.env.CP4_TEST_PORT||3144),dbPort=Number(process.env.CP4_TEST_DB_PORT||55494),base=`http://127.0.0.1:${port}`;
const password=randomBytes(24).toString("hex"),dbPassword=randomBytes(24).toString("hex");
await mkdir("data/private",{recursive:true});const root=await mkdtemp(resolve("data/private/cp4-platform-"));
const postgres=new EmbeddedPostgres({databaseDir:join(root,"db"),user:"postgres",password:dbPassword,port:dbPort,persistent:false,initdbFlags:["--encoding=UTF8","--locale=C"],postgresFlags:["-h","127.0.0.1"],onLog:()=>{},onError:console.error});
const env={...process.env,DATABASE_URL:`postgresql://postgres:${dbPassword}@127.0.0.1:${dbPort}/postgres?schema=public`,BETTER_AUTH_URL:base,BETTER_AUTH_SECRET:randomBytes(48).toString("hex"),VASTFIX_DEMO_AUTH:"0",VASTFIX_UPLOAD_DIR:join(root,"photos"),VASTFIX_CP4_ACTIVE_TARGET_MERGES:"1",VASTFIX_CP4_SLA:activeSla?"1":"0",VASTFIX_DUPLICATE_MODE:"multisource",VASTFIX_CAMPUS_BOUNDS:"20.9,104.9,21.1,105.1",NEXT_TELEMETRY_DISABLED:"1"};
let db,web,ai,started=false,logs="",mode="normal",lastPayload,chosenReport,releaseAI,receivedAI;
const users={},checks=[];const pass=s=>{checks.push(s);console.log("PASS "+s);};
function run(args){const p=spawn(process.execPath,args,{env,stdio:["ignore","pipe","pipe"]});p.stdout.on("data",c=>logs+=c);p.stderr.on("data",c=>logs+=c);return p;}
async function raw(user,path,input,method=input===undefined?"GET":"POST",origin=base){const headers={origin};if(user)headers.cookie=users[user].cookie;if(input!==undefined)headers["Content-Type"]="application/json";const res=await fetch(base+"/api/"+path,{method,headers,body:JSON.stringify(input),signal:AbortSignal.timeout(20000)});return {status:res.status,data:await res.json()};}
async function call(user,path,input,expected=200,method,origin){const r=await raw(user,path,input,method,origin);assert.equal(r.status,expected,path+" "+JSON.stringify(r.data));assert.ok(r.data.requestId);return r.data;}
const catalog=(kind)=>`manager/catalog/${kind}`,rolePath=user=>`manager/users/${users[user].id}/role`;
const create=async(kind,input)=> (await call("manager",catalog(kind),input,201)).item;
const patch=async(kind,item,input,expected=200)=> (await call("manager",catalog(kind)+"/"+item.id,{expectedVersion:item.version,...input},expected,"PATCH")).item;
const map=async(user,params={})=>call(user,"issue-map?"+new URLSearchParams(params));
const detail=async id=>(await call("manager",`manager/issues/${id}`)).issue;
const version=async id=>(await detail(id)).version;
const act=async(user,id,action,extra={},expected=200)=>call(user,`${user==="manager"?"manager":"staff"}/issues/${id}/${action}`,{expectedVersion:await version(id),...extra},expected);
const triage={categoryCode:"ELECTRICAL",priority:"P1",dueAt:"2026-12-14T17:00:00+07:00", ...(activeSla ? { overrideReason: "Existing fixed-date fixture" } : {})};
async function merge(source,target,expected=201){return call("manager","manager/merges",{sourceIssueId:source,targetIssueId:target,expectedSourceVersion:await version(source),expectedTargetVersion:await version(target),reason:"Fixture merge"},expected);}
async function reverse(source,target,m){return call("manager",`manager/merges/${m.merge.mergeId}/reverse`,{expectedSourceVersion:await version(source),expectedTargetVersion:await version(target),reason:"Fixture reverse"});}
const outdoor=(detail="Sân thử riêng",latitude=null,longitude=null)=>({kind:"OUTDOOR",detail,...(latitude===null?{}:{latitude,longitude})});
const make=(user,description,location,extra={})=>call(user,"reports",{description,location,...extra},201);
async function roleVersion(user){const result=await call("manager",`manager/users?q=${encodeURIComponent(users[user].email)}`);return result.items.find(x=>x.id===users[user].id).version;}
async function upload(user,purpose="REPORT",issueId,png){const form=new FormData();form.append("purpose",purpose);if(issueId)form.append("issueId",issueId);form.append("file",new Blob([png??await sharp({create:{width:16,height:16,channels:3,background:"#224466"}}).png().toBuffer()],{type:"image/png"}),"fixture.png");const res=await fetch(base+"/api/uploads",{method:"POST",headers:{cookie:users[user].cookie,origin:base},body:form});const result=await res.json();assert.equal(res.status,201,JSON.stringify(result));return result.photo.photoId;}
async function photoStatus(user,id){return (await fetch(base+`/api/photos/${id}`,{headers:{cookie:users[user].cookie}})).status;}
async function rows(table){return (await db.query(`SELECT to_jsonb(t) AS row FROM "${table}" t ORDER BY to_jsonb(t)::text`)).rows.map(x=>x.row);}
function oldProjection(table,values){return values.map(row=>{const copy={...row};if(["Building","Floor","Area","Category"].includes(table)){delete copy.active;delete copy.sortOrder;delete copy.version;}if(table==="Building"){delete copy.latitude;delete copy.longitude;}if(table==="Notification")delete copy.deadlineRevisionId;return copy;});}
async function snapshot(){const tables=["User","Account","Building","Floor","Area","Category","Report","Issue","IssueEvent","IssueMerge","Photo","IssueFollow","ClosureParticipant","OutcomeFeedback","Notification"];const obj={};for(const t of tables)obj[t]=oldProjection(t,await rows(t));return obj;}
try{
  await postgres.initialise();await postgres.start();started=true;db=postgres.getPgClient();await db.connect();
  const dirs=(await readdir("database-starter/prisma/migrations",{withFileTypes:true})).filter(x=>x.isDirectory()).map(x=>x.name).sort();const cp4=dirs.find(x=>x.endsWith("_cp4_platform"));assert.ok(cp4);
  for(const folder of dirs.filter(x=>x<cp4))await db.query(await readFile(join("database-starter/prisma/migrations",folder,"migration.sql"),"utf8"));
  const hash=await hashPassword(password);
  for(const [name,role] of Object.entries({manager:"MANAGER",managerB:"REPORTER",owner:"REPORTER",sourceOwner:"REPORTER",follower:"REPORTER",outsider:"REPORTER",staff:"STAFF",staffB:"REPORTER"})){
    const id=randomUUID(),email=name.toLowerCase()+".cp4@usth.edu.vn";await db.query('INSERT INTO "User" (id,email,name,role,"emailVerified") VALUES ($1,$2,$3,$4,true)',[id,email,name,role]);
    await db.query('INSERT INTO "Account" (id,"userId","accountId","providerId",password) VALUES ($1,$2,$3,\'credential\',$4)',[randomUUID(),id,id,hash]);users[name]={id,email};
  }
  const oldBuilding=randomUUID(),oldFloor=randomUUID(),oldArea=randomUUID(),oldCategory=randomUUID();
  await db.query('INSERT INTO "Building" (id,code,"nameVi","nameEn") VALUES ($1,\'LEGACY\',\'Legacy\',\'Legacy\')',[oldBuilding]);
  await db.query('INSERT INTO "Floor" (id,"buildingId",code,"nameVi","nameEn") VALUES ($1,$2,\'1\',\'Tầng 1\',\'Floor 1\')',[oldFloor,oldBuilding]);
  await db.query('INSERT INTO "Area" (id,"floorId",code,"nameVi","nameEn") VALUES ($1,$2,\'HALL\',\'Hành lang\',\'Hall\')',[oldArea,oldFloor]);
  await db.query('INSERT INTO "Category" (id,code,"nameVi","nameEn") VALUES ($1,\'LEGACY\',\'Loại cũ\',\'Legacy\')',[oldCategory]);
  const oldReport=randomUUID(),oldIssue=randomUUID(),oldEvent=randomUUID(),oldFeedback=randomUUID();
  const oldSnapshot={buildingCode:"LEGACY",floorNameVi:"Tầng 1",floorNameEn:"Floor 1",areaNameVi:"Hành lang",areaNameEn:"Hall"};
  await db.query('INSERT INTO "Report" (id,"reporterId",description,"locationKind","areaId","proposedCategoryId","locationSnapshot") VALUES ($1,$2,\'Báo cáo gốc\',\'INDOOR\',$3,$4,$5)',[oldReport,users.owner.id,oldArea,oldCategory,oldSnapshot]);
  await db.query('INSERT INTO "Issue" (id,"originReportId",status,"closedAt","dueAt",priority) VALUES ($1,$2,\'CLOSED\',now(),now(),\'P1\')',[oldIssue,oldReport]);
  await db.query('INSERT INTO "IssueEvent" (id,"issueId","actorUserId","eventType",details) VALUES ($1,$2,$3,\'ISSUE_CLOSED\',\'{}\')',[oldEvent,oldIssue,users.manager.id]);
  await db.query('UPDATE "Issue" SET "currentCloseEventId"=$1 WHERE id=$2',[oldEvent,oldIssue]);
  await db.query('INSERT INTO "IssueFollow" (id,"userId","issueId") VALUES ($1,$2,$3)',[randomUUID(),users.follower.id,oldIssue]);
  await db.query('INSERT INTO "ClosureParticipant" ("closeEventId","userId","anchorIssueIds") VALUES ($1,$2,$3)',[oldEvent,users.owner.id,[oldIssue]]);
  await db.query('INSERT INTO "OutcomeFeedback" (id,"closeEventId","userId",outcome) VALUES ($1,$2,$3,\'SATISFIED\')',[oldFeedback,oldEvent,users.owner.id]);
  await db.query('INSERT INTO "Notification" (id,"recipientUserId","issueId",type,"issueEventId",payload) VALUES ($1,$2,$3,\'ISSUE_STATUS_CHANGED\',$4,\'{}\')',[randomUUID(),users.owner.id,oldIssue,oldEvent]);
  const before=await snapshot();await db.query(await readFile(join("database-starter/prisma/migrations",cp4,"migration.sql"),"utf8"));assert.deepEqual(await snapshot(),before);
  pass("CP3 upgrade preserves catalog, reports, closure, follow, feedback, notification and manual deadlines; extensions applied");
  for(const seed of ["seed.ts","seed-cp4-demo.ts","seed-cp4-demo.ts"])assert.equal((await once(run(["--import","tsx","database-starter/prisma/"+seed]),"exit"))[0],0,logs);
  const demo=(await db.query('SELECT b.code,count(f.id)::int AS floors,b.latitude FROM "Building" b JOIN "Floor" f ON f."buildingId"=b.id WHERE b.code IN (\'A21\',\'2H\') GROUP BY b.code,b.latitude ORDER BY b.code')).rows;
  assert.deepEqual(demo,[{code:"2H",floors:8,latitude:null},{code:"A21",floors:8,latitude:null}]);assert.equal((await db.query('SELECT count(*)::int AS n FROM "SlaPolicy"')).rows[0].n,1);
  pass("explicit demo seed idempotent; eight illustrative floors, no invented coordinates, provisional SLA");
  ai=createServer(async(req,res)=>{try{let body="";for await(const c of req)body+=c;const data=JSON.parse(body);lastPayload=data;
    assert.equal(req.url,"/v2/duplicates");
    if(mode==="delay"){receivedAI?.();await new Promise(r=>releaseAI=r);}
    if(mode==="real"){const real=await fetch(new URL("/v2/duplicates",process.env.CP4_REAL_AI_URL),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});res.statusCode=real.status;res.setHeader("Content-Type","application/json");return res.end(await real.text());}
    if(mode==="off"){res.statusCode=503;return res.end();}
    const suggestions=data.candidates.map((c,i)=>({issue_id:c.issue_id,report_id:c.report_id,score:c.report_id===chosenReport?.id?1:Math.max(.1,.95-i*.01),reason_codes:["SIMILAR_DESCRIPTION"]}));
    if(mode==="mismatch"&&suggestions.length)suggestions[0].issue_id=randomUUID();res.setHeader("Content-Type","application/json");res.end(JSON.stringify({request_id:data.request_id,model_version:"cp4-fixture",suggestions}));
  }catch{res.statusCode=400;res.end();}});ai.listen(0,"127.0.0.1");await once(ai,"listening");env.FASTAPI_BASE_URL=`http://127.0.0.1:${ai.address().port}`;
  web=run(["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)]);let ready=false;for(let i=0;i<80&&web.exitCode===null;i++){try{if((await fetch(base+"/api/health")).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}assert.ok(ready,logs);
  for(const [name,user] of Object.entries(users)){if(cp5So23Only&&!['manager','managerB','owner','staff','outsider'].includes(name))continue;if(cp5DemoOnly&&!['manager','owner','sourceOwner','staff'].includes(name))continue;const sign=()=>fetch(base+"/api/auth/sign-in/email",{method:"POST",headers:{origin:base,"Content-Type":"application/json"},body:JSON.stringify({email:user.email,password})});let res=await sign();if(res.status===429){const sec=Number(res.headers.get("x-retry-after")||10);await res.body?.cancel();await new Promise(r=>setTimeout(r,(sec+1)*1000));res=await sign();}assert.equal(res.status,200);user.cookie=res.headers.getSetCookie().map(c=>c.split(";")[0]).join("; ");}
  if (cp5DemoOnly) {
    assert.ok(activeSla, "CP5 demo requires --sla for this fixture");
    const building = (await call("manager", catalog("buildings"))).items.find(item => item.code === "A21");
    const floor = (await call("manager", catalog("floors")+`?parentId=${building.id}`)).items.find(item => item.code === "4");
    const area = (await call("manager", catalog("areas")+`?parentId=${floor.id}`)).items.find(item => item.code === "HALL");
    assert.ok(building.active && floor.active && area.active);
    const location = { kind: "INDOOR", buildingId: building.id, floorId: floor.id, areaId: area.id, detail: "Bóng đèn hành lang (fixture diễn tập)" };
    const { checkCp5DemoBrowser } = await import("./check-cp5-demo-browser.mjs");
    await checkCp5DemoBrowser({ base, users, call, detail, act, make, upload, location, root, pass });
    console.log(`PASS ${checks.length} groups including CP5 demo and database setup`);
  } else if (cp5Only || cp5So23Only) {
    const options = await call("owner", "report-options");
    const building = options.buildings.find(item => item.code === "A21");
    const floor = building?.floors.find(item => item.code === "4") ?? building?.floors[0];
    const area = floor?.areas[0];
    assert.ok(building && floor && area);
    const location = { kind: "INDOOR", buildingId: building.id, floorId: floor.id, areaId: area.id, detail: "SO1 demo light" };
    if (cp5So23Only) {
      assert.ok(activeSla, "CP5 SO2/SO3 requires --sla");
      const { checkCp5So23Browser } = await import("./check-cp5-so23-browser.mjs");
      await checkCp5So23Browser({ base, users, password, call, detail, act, make, upload, location, root, pass });
      console.log(`PASS ${checks.length} groups including CP5 SO2/SO3 and database setup`);
    } else {
      await call("manager", rolePath("managerB"), { role: "MANAGER", expectedVersion: 0, reason: "Fixture second manager" }, 200, "PATCH");
      const { checkCp5ManagerBrowser } = await import("./check-cp5-manager-browser.mjs");
      await checkCp5ManagerBrowser({ base, users, call, detail, act, make, upload, location, root, pass });
      console.log(`PASS ${checks.length} groups including CP5 SO1 and database setup`);
    }
  } else {
  await call("owner",catalog("buildings"),undefined,403);await call("owner",catalog("categories"),{code:"BAD",nameVi:"Bad",nameEn:"Bad"},403);await call(null,catalog("buildings"),undefined,401);
  let b=await create("buildings",{code:"TEST-B",nameVi:"Tòa thử",nameEn:"Test building",latitude:21,longitude:105});const f=await create("floors",{parentId:b.id,code:"2",nameVi:"Tầng 2",nameEn:"Floor 2"});let a=await create("areas",{parentId:f.id,code:"HALL",nameVi:"Hành lang",nameEn:"Hallway"});
  const b2=await create("buildings",{code:"TEST-C",nameVi:"Tòa khác",nameEn:"Other building"});const f2=await create("floors",{parentId:b2.id,code:"1",nameVi:"Tầng 1",nameEn:"Floor 1"});const a2=await create("areas",{parentId:f2.id,code:"HALL",nameVi:"Hành lang",nameEn:"Hallway"});
  let cat=await create("categories",{code:"TESTCAT",nameVi:"Loại thử",nameEn:"Test category"});await call("manager",catalog("buildings"),{code:"INVALID",nameVi:"Bad",nameEn:"Bad",latitude:1},400);await call("manager",catalog("floors"),{parentId:randomUUID(),code:"1",nameVi:"Bad",nameEn:"Bad"},400);await call("manager",catalog("buildings"),{code:b.code,nameVi:"Duplicate",nameEn:"Duplicate"},409);
  const location={kind:"INDOOR",buildingId:b.id,floorId:f.id,areaId:a.id,detail:"H2-03"},location2={kind:"INDOOR",buildingId:b2.id,floorId:f2.id,areaId:a2.id,detail:"Other"};
  const first=await make("owner","Điện hành lang không sáng",location,{proposedCategoryCode:cat.code});const original=(await db.query('SELECT * FROM "Report" WHERE id=$1',[first.report.id])).rows[0];
  await patch("buildings",b,{active:false},409);await patch("areas",a,{expectedVersion:88,nameVi:"Stale"},409);
  await call("manager",catalog("areas")+"/"+a.id,{expectedVersion:a.version,parentId:f2.id},400,"PATCH");
  b=await patch("buildings",b,{nameVi:"Tên mới"});a=await patch("areas",a,{active:false});cat=await patch("categories",cat,{active:false});
  await call("owner","reports",{description:"Không được",location},422);await call("owner","reports",{description:"Không được",location:location2,proposedCategoryCode:cat.code},422);
  const opts=await call("owner","report-options");assert.ok(!opts.categories.some(c=>c.code===cat.code));assert.ok(!opts.buildings.find(x=>x.id===b.id).floors.find(x=>x.id===f.id).areas.some(x=>x.id===a.id));
  assert.deepEqual((await db.query('SELECT * FROM "Report" WHERE id=$1',[first.report.id])).rows[0],original);
  assert.equal((await detail(first.issue.id)).reports[0].locationLabel,"TEST-B · Tầng 2 · Hành lang");
  a=await patch("areas",a,{active:true});assert.ok((await db.query('SELECT count(*)::int AS n FROM "CatalogEvent"')).rows[0].n>=10);
  await call("manager",catalog("buildings"),{code:"OUTSIDE",nameVi:"Ngoài",nameEn:"Outside",latitude:19,longitude:105},400);
  await call("owner","reports",{description:"Outside geofence",location:outdoor("Outside",19,105)},422);
  const raceBuilding=await create("buildings",{code:"RACE",nameVi:"Thử đồng thời",nameEn:"Race"});
  const raceCatalog=await Promise.all([raw("manager",catalog("buildings")+"/"+raceBuilding.id,{expectedVersion:0,active:false},"PATCH"),raw("manager",catalog("floors"),{parentId:raceBuilding.id,code:"1",nameVi:"Tầng",nameEn:"Floor"})]);
  assert.ok(raceCatalog.some(r=>[200,201].includes(r.status)));assert.ok(raceCatalog.every(r=>[200,201,400,409].includes(r.status)));
  const catalogState=(await db.query('SELECT b.active,(SELECT count(*)::int FROM "Floor" f WHERE f."buildingId"=b.id AND f.active) AS children FROM "Building" b WHERE b.id=$1',[raceBuilding.id])).rows[0];assert.ok(catalogState.active||catalogState.children===0);
  pass("catalog role checks, parent/create/deactivate race, coordinate bounds, immutable parent+code, version and original location snapshot preserved");
  await call("owner","manager/users",undefined,403);await call("owner",rolePath("owner"),{role:"MANAGER",expectedVersion:0,reason:"Bad"},403,"PATCH");
  await call("manager",rolePath("manager"),{role:"REPORTER",expectedVersion:0,reason:"last manager"},409,"PATCH");
  const promoted=await call("manager",rolePath("staffB"),{role:"STAFF",expectedVersion:0,reason:"Fixture promotion"},200,"PATCH");assert.equal(promoted.item.version,1);
  await call("manager",rolePath("staffB"),{role:"REPORTER",expectedVersion:0,reason:"stale"},409,"PATCH");const history=await call("manager",`manager/users/${users.staffB.id}/role-history`);assert.equal(history.items[0].toRole,"STAFF");
  assert.equal((await call("staffB","me")).user.role,"STAFF");
  const roleIssue=await make("owner","Role test",outdoor());await act("manager",roleIssue.issue.id,"triage",triage);await act("manager",roleIssue.issue.id,"assign",{assigneeId:users.staffB.id});
  await call("manager",rolePath("staffB"),{role:"REPORTER",expectedVersion:1,reason:"has work"},409,"PATCH");await act("manager",roleIssue.issue.id,"return-to-triage",{reason:"Bàn giao"});
  await call("manager",rolePath("staffB"),{role:"REPORTER",expectedVersion:1,reason:"no work"},200,"PATCH");await call("staffB","staff/issues",undefined,403);
  await call("manager",rolePath("staffB"),{role:"STAFF",expectedVersion:2,reason:"Race preparation"},200,"PATCH");
  const raceRoleIssue=await make("owner","Race assignment",outdoor());await act("manager",raceRoleIssue.issue.id,"triage",triage);
  const raceRoleVersion=await version(raceRoleIssue.issue.id);
  const roleRace=await Promise.all([raw("manager",rolePath("staffB"),{role:"REPORTER",expectedVersion:3,reason:"Race demotion"},"PATCH"),raw("manager",`manager/issues/${raceRoleIssue.issue.id}/assign`,{expectedVersion:raceRoleVersion,assigneeId:users.staffB.id})]);
  assert.ok(roleRace.every(r=>[200,400,409].includes(r.status)));const roleState=(await db.query('SELECT role FROM "User" WHERE id=$1',[users.staffB.id])).rows[0].role;const assignedState=(await detail(raceRoleIssue.issue.id)).assigneeId;assert.ok(assignedState!==users.staffB.id||roleState==="STAFF");
  pass("role manager-only, last manager protected, audited optimistic changes, assignment/demotion race, open work blocks demotion, revoked session");
  // Map scope, filters, no leaked photo/private fields and consistent totals.
  const other=await make("sourceOwner","Nước rò",location2),pin=await make("owner","Sân có ghim",outdoor("Pin zone",21.001,105.001)),noPin=await make("owner","Sân chưa ghim",outdoor("No pin"));
  const my=await map("owner",{q:"Dien hanh lang",buildingId:b.id});assert.equal(my.total,1);assert.equal(my.items[0].issueId,first.issue.id);assert.equal(my.items[0].coordinateKind,"BUILDING");assert.equal(my.buildings[0].count,1);
  const mgr=await map("manager",{buildingId:b2.id});assert.equal(mgr.total,1);assert.equal(mgr.items[0].issueId,other.issue.id);assert.equal(mgr.items[0].coordinateKind,"NONE");
  assert.equal((await map("owner",{buildingId:b2.id})).total,0);await call("owner","issue-map?scope=work",undefined,403);await call("owner","issue-map?scope=nearby",undefined,400);await call("owner","issue-map?scope=nearby&kind=OUTDOOR&bounds=0,0,90,180",undefined,400);
  const near=await map("outsider",{scope:"nearby",buildingId:b2.id});assert.equal(near.total,1);assert.ok(near.items[0].followToken);assert.ok(!("photos" in near.items[0])&&!("reporterId" in near.items[0]));
  await call("outsider",`issues/${other.issue.id}/follow`,{followToken:near.items[0].followToken});assert.equal((await map("outsider",{buildingId:b2.id})).total,1);
  const outdoorMap=await map("owner",{kind:"OUTDOOR",bounds:"20.999,104.999,21.002,105.002"});assert.equal(outdoorMap.total,1);assert.equal(outdoorMap.items[0].issueId,pin.issue.id);assert.equal(outdoorMap.unpinnedCount,0);assert.ok((await map("owner",{kind:"OUTDOOR"})).unpinnedCount>=1);
  await call("manager",`issue-map?buildingId=${b.id}&floorId=${f2.id}`,undefined,400);await call("manager","issue-map?from=2026-02-30T00:00:00Z",undefined,400);assert.equal((await map("owner",{q:"' OR 1=1 --"})).total,0);
  for(let i=0;i<26;i++)await make("owner",`Paging scope ${i}`,location);
  const page1=await map("owner",{buildingId:b.id,q:"Paging scope"}),page2=await map("owner",{buildingId:b.id,q:"Paging scope",cursor:page1.nextCursor});assert.equal(page1.total,26);assert.equal(page1.items.length,25);assert.equal(page2.items.length,1);assert.equal(page2.total,26);assert.equal(page2.buildings[0].count,26);assert.equal(new Set([...page1.items,...page2.items].map(x=>x.issueId)).size,26);
  await call("outsider",`issue-map?cursor=${page1.nextCursor}`,undefined,400);
  pass("map/list uses role scope, bounded nearby, unaccent literal search, filters, no-pin fallback, aggregate counts and scoped cursor pagination");
  const shared = new URLSearchParams({ status: "all", buildingId: b.id, q: "Paging scope" });
  const overview = await call("manager", "manager/overview?" + shared);
  const metrics = await call("manager", "manager/metrics?" + shared);
  const queuePage1 = await call("manager", "manager/issues?" + shared);
  const queuePage2 = await call("manager", "manager/issues?" + new URLSearchParams({
    ...Object.fromEntries(shared), cursor: queuePage1.nextCursor,
  }));
  assert.deepEqual(queuePage1.items.map(item => item.issueId), page1.items.map(item => item.issueId));
  assert.deepEqual(queuePage2.items.map(item => item.issueId), page2.items.map(item => item.issueId));
  assert.equal(overview.total, 26);
  assert.equal(metrics.total, overview.total);
  assert.deepEqual(metrics.byStatus, overview.byStatus);
  assert.equal(metrics.byBuilding[0].buildingId, b.id);
  assert.equal(metrics.byBuilding[0].count, overview.total);
  assert.equal(metrics.byCategory.reduce((count, item) => count + item.count, 0), overview.total);
  await call("owner", "manager/metrics", undefined, 403);
  await call("manager", "manager/issues?status=CLOSED&cursor=" + queuePage1.nextCursor, undefined, 400);
  pass("CP4 metrics, manager queue, overview and map share filters, counts and scoped pagination");

  // Expanded merge: source report lives in B, target in another building.
  const sourcePhoto=await upload("sourceOwner");const source=await make("sourceOwner","Đèn CP4 nguồn riêng",location,{photoIds:[sourcePhoto]}),target=await make("owner","Target outside nearby area",location2);
  await act("manager",target.issue.id,"triage",triage);await act("manager",target.issue.id,"assign",{assigneeId:users.staff.id});
  assert.equal((await map("staff",{scope:"work"})).items.some(x=>x.issueId===target.issue.id),true);assert.equal(await photoStatus("staff",sourcePhoto),404);
  const assigned=await merge(source.issue.id,target.issue.id);assert.equal(await photoStatus("staff",sourcePhoto),200);assert.equal((await detail(target.issue.id)).assigneeId,users.staff.id);
  await reverse(source.issue.id,target.issue.id,assigned);assert.equal(await photoStatus("staff",sourcePhoto),404);
  await call("manager",`manager/issues/${source.issue.id}/review-after-unmerge`,{expectedVersion:await version(source.issue.id),...triage,reason:"Review"});await act("staff",target.issue.id,"start");
  const beforeTarget=await detail(target.issue.id),merged=await merge(source.issue.id,target.issue.id);const afterTarget=await detail(target.issue.id);assert.equal(afterTarget.status,"IN_PROGRESS");assert.equal(afterTarget.assigneeId,beforeTarget.assigneeId);assert.equal(afterTarget.dueAt,beforeTarget.dueAt);
  assert.equal(await photoStatus("staff",sourcePhoto),200);assert.equal(await photoStatus("follower",sourcePhoto),404);
  // Source is visible in nearby input, effective target's original is outside.
  chosenReport=source.report;const suggestionInput={description:"Đèn CP4 nguồn riêng",location};
  const suggestions=await call("follower","duplicate-suggestions",suggestionInput);assert.equal(suggestions.aiStatus,"ok");assert.ok(lastPayload.candidates.some(c=>c.report_id===source.report.id&&c.issue_id===target.issue.id));assert.ok(!lastPayload.candidates.some(c=>c.report_id===target.report.id));
  const selected=suggestions.suggestions.find(s=>s.reportId===source.report.id);assert.ok(selected);assert.equal(selected.issueId,source.issue.id);assert.equal(selected.effectiveIssueId,target.issue.id);assert.equal(new Set(suggestions.suggestions.map(s=>s.effectiveIssueId)).size,suggestions.suggestions.length);assert.ok(suggestions.suggestions.length<=5);
  await call("follower",`issues/${selected.issueId}/follow`,{followToken:selected.followToken});assert.equal(await photoStatus("follower",sourcePhoto),404);
  // A stale grant and a stale AI response cannot reattach after reverse.
  const oldSuggestions=await call("outsider","duplicate-suggestions",suggestionInput);const oldToken=oldSuggestions.suggestions.find(s=>s.reportId===source.report.id).followToken;
  mode="delay";const received=new Promise(r=>receivedAI=r);const pending=call("outsider","duplicate-suggestions",suggestionInput);await Promise.race([received,new Promise((_,reject)=>setTimeout(()=>reject(new Error("AI did not receive request")),5000))]);
  try{await reverse(source.issue.id,target.issue.id,merged);}finally{releaseAI();}const delayed=await pending;assert.ok(!delayed.suggestions.some(s=>s.reportId===source.report.id));
  await call("outsider",`issues/${source.issue.id}/follow`,{followToken:oldToken},409);const followed=await call("follower",`issues/${source.issue.id}/summary`);assert.equal(followed.item.effectiveIssueId,source.issue.id);assert.equal(await photoStatus("staff",sourcePhoto),404);
  pass("expanded assigned/in-progress merge preserves target work; reverse restores source and photo rights; AI source-anchored follow survives reverse, stale response rejected");
  // Same region sources are emitted separately, rank output deduplicates effective IDs.
  const target2=await make("owner","Đèn CP4 chung",location),s2=await make("sourceOwner","Đèn CP4 chung cùng vị trí",location);assert.equal((await map("manager",{buildingId:b.id,q:"Đèn CP4 chung"})).total,2);await merge(s2.issue.id,target2.issue.id);assert.equal((await map("manager",{buildingId:b.id,q:"Đèn CP4 chung"})).total,1);mode="normal";chosenReport=s2.report;
  const multi=await call("follower","duplicate-suggestions",suggestionInput);assert.ok(lastPayload.candidates.some(c=>c.report_id===s2.report.id&&c.issue_id===target2.issue.id));assert.ok(lastPayload.candidates.some(c=>c.report_id===target2.report.id&&c.issue_id===target2.issue.id));assert.equal(multi.suggestions.filter(s=>s.effectiveIssueId===target2.issue.id).length,1);
  mode="mismatch";assert.equal((await call("follower","duplicate-suggestions",suggestionInput)).aiStatus,"unavailable");mode="off";assert.equal((await call("follower","duplicate-suggestions",suggestionInput)).aiStatus,"unavailable");await make("follower","Submit after AI off",location);
  if(process.env.CP4_REAL_AI_URL){assert.equal(new URL(process.env.CP4_REAL_AI_URL).hostname,"127.0.0.1");mode="real";const real=await call("follower","duplicate-suggestions",{description:"Đèn CP4 chung",location});assert.equal(real.aiStatus,"ok");assert.ok(real.suggestions.length>0);assert.equal(new Set(real.suggestions.map(s=>s.effectiveIssueId)).size,real.suggestions.length);}
  pass("multisource v2 authorized candidate snapshot, top-5 unique issues, mismatched upstream/AI off fallback and optional real AI HTTP");
  // New recurrence links an existing closed issue and leaves old report/history unchanged.
  const oldIssueBefore=(await db.query('SELECT * FROM "Issue" WHERE id=$1',[oldIssue])).rows[0];
  await call("owner","reports",{description:"Wrong close cycle",location,recurrenceOfIssueId:oldIssue,recurrenceOfCloseEventId:randomUUID()},409);
  const recurrence=await make("owner","Hỏng lại sau đã sửa",location,{recurrenceOfIssueId:oldIssue,recurrenceOfCloseEventId:oldEvent});assert.equal(recurrence.issue.recurrenceOfIssueId,oldIssue);assert.notEqual(recurrence.issue.id,oldIssue);assert.equal(recurrence.issue.status,"SUBMITTED");assert.deepEqual((await db.query('SELECT * FROM "Issue" WHERE id=$1',[oldIssue])).rows[0],oldIssueBefore);
  await call("outsider","reports",{description:"Invalid recurrence",location,recurrenceOfIssueId:oldIssue},404);await call("owner","reports",{description:"Invalid open recurrence",location,recurrenceOfIssueId:first.issue.id},409);assert.equal((await call("owner",`my/reports/${recurrence.report.id}`)).item.recurrenceOfIssueId,oldIssue);
  const recurrenceMetrics = await call("manager", "manager/metrics?" + new URLSearchParams({ q: "Hong lai sau da sua" }));
  assert.equal(recurrenceMetrics.total, 1);
  assert.equal(recurrenceMetrics.recurrenceCount, 1);
  pass("recurrence requires authorized closed ancestor; new Report/Issue independent; no mutation of prior repair/closure");

  const policyPath = "manager/sla/policy";
  const previewPath = "manager/sla/preview";
  await call("owner", policyPath, undefined, 403);
  const { policy: sample } = await call("manager", policyPath);
  assert.equal(sample.revision, 1);
  assert.equal(sample.provisional, true);
  const draft = {
    expectedRevision: 1, timeZone: sample.timeZone, p0Minutes: 240, p1Minutes: 480, p2Minutes: 1440,
    nearDueMinutes: 60, reason: "Ngày nghỉ giả lập", calendar: { ...sample.calendar, holidays: ["2026-12-21"],
      exceptions: [{ date: "2026-12-21", intervals: [] }] },
  };
  await call("manager", policyPath, { ...draft, calendar: { ...draft.calendar, holidays: ["2026-02-30"] } }, 400);
  await call("manager", policyPath, draft, 403, "POST", "https://other.invalid");
  const { policy: sampleWithHoliday } = await call("manager", policyPath, draft, 201);
  assert.equal(sampleWithHoliday.revision, 2);
  assert.equal(sampleWithHoliday.provisional, true);
  await call("manager", policyPath, draft, 409);

  const beforePreview = await detail(recurrence.issue.id);
  const slaExamples = [
    ["P1", "2026-12-14T08:00:00+07:00", "2026-12-14T17:00:00+07:00", 1],
    ["P1", "2026-12-14T11:00:00+07:00", "2026-12-15T11:00:00+07:00", 1],
    ["P2", "2026-12-14T16:00:00+07:00", "2026-12-17T16:00:00+07:00", 1],
    ["P1", "2026-12-18T16:00:00+07:00", "2026-12-21T16:00:00+07:00", 1],
    ["P1", "2026-12-18T16:00:00+07:00", "2026-12-22T16:00:00+07:00", 2],
    ["P0", "2026-12-18T16:00:00+07:00", "2026-12-18T20:00:00+07:00", 1],
    ["P2", "2026-12-14T14:00:00+07:00", "2026-12-17T14:00:00+07:00", 1],
    ["P1", "2026-12-17T10:00:00+07:00", "2026-12-18T10:00:00+07:00", 1],
  ];
  for (const [priority, startedAt, dueAt, policyRevision] of slaExamples) {
    const result = await call("manager", previewPath, { startedAt, priority, policyRevision });
    assert.equal(result.dueAt, new Date(dueAt).toISOString());
    assert.equal(result.policyRevision, policyRevision);
    assert.equal(result.provisional, true);
  }
  assert.equal((await call("manager", previewPath, { startedAt: slaExamples[0][1], priority: "P1" })).policyRevision, 2);
  assert.equal((await detail(recurrence.issue.id)).dueAt, beforePreview.dueAt);
  assert.equal((await detail(recurrence.issue.id)).version, beforePreview.version);
  pass("eight SLA previews, policy revision history and permissions, no change to issue deadlines");
  const policy=(await db.query('SELECT id FROM "SlaPolicy" WHERE revision=1')).rows[0].id,cycle=randomUUID(),deadline=randomUUID();
  const issue=recurrence.issue.id;await db.query('INSERT INTO "IssueSlaCycle" (id,"issueId","cycleNo","startedAt","startReason") VALUES ($1,$2,1,now(),\'Fixture accepted\')',[cycle,issue]);
  await assert.rejects(db.query('INSERT INTO "IssueSlaCycle" (id,"issueId","cycleNo","startedAt","startReason") VALUES ($1,$2,2,now(),\'Invalid second open\')',[randomUUID(),issue]),e=>e.code==="23505");
  await db.query('INSERT INTO "SlaDeadlineRevision" (id,"cycleId",revision,"policyId",priority,"dueAt",source) VALUES ($1,$2,1,$3,\'P1\',now(),\'CALCULATED\')',[deadline,cycle,policy]);
  await assert.rejects(db.query('INSERT INTO "SlaDeadlineRevision" (id,"cycleId",revision,"policyId",priority,"dueAt",source) VALUES ($1,$2,2,$3,\'P1\',now(),\'MANUAL_OVERRIDE\')',[randomUUID(),cycle,policy]),e=>e.code==="23514");
  const notice='INSERT INTO "Notification" (id,"recipientUserId","issueId",type,"deadlineRevisionId",payload) VALUES ($1,$2,$3,\'SLA_NEAR_DUE\',$4,\'{}\')';await db.query(notice,[randomUUID(),users.manager.id,issue,deadline]);await assert.rejects(db.query(notice,[randomUUID(),users.manager.id,issue,deadline]),e=>e.code==="23505");
  assert.equal((await db.query('SELECT "dueAt" FROM "Issue" WHERE id=$1',[issue])).rows[0].dueAt,null);
  pass("SLA schema only: unique active cycle, policy/revision rules, notice dedupe, no automatic mutation of existing dueAt");
  if (activeSla) {
    const testedIssue = await checkSlaWorkflow({ call, detail, act, make, outdoor, users, db, policyInput: draft, pass, run, merge, reverse, upload });
    if (process.argv.includes("--manager-browser")) await checkCp4ManagerBrowser({ base, users, ...testedIssue, pass });
  }
  await call("manager",rolePath("managerB"),{role:"MANAGER",expectedVersion:0,reason:"Fixture second manager"},200,"PATCH");
  if (process.argv.includes("--cp5-manager-browser")) {
    const { checkCp5ManagerBrowser } = await import("./check-cp5-manager-browser.mjs");
    await checkCp5ManagerBrowser({ base, users, call, detail, act, make, upload, location, root, pass });
  }
  const changes=await Promise.all([raw("manager",rolePath("manager"),{role:"REPORTER",expectedVersion:0,reason:"Concurrent demotion"},"PATCH"),raw("managerB",rolePath("managerB"),{role:"REPORTER",expectedVersion:1,reason:"Concurrent demotion"},"PATCH")]);assert.ok(changes.every(r=>[200,409,403].includes(r.status)));assert.ok((await db.query('SELECT count(*)::int AS n FROM "User" WHERE role=\'MANAGER\' AND "emailVerified"')).rows[0].n>=1);
  pass("concurrent manager demotion cannot remove last verified manager");
  console.log(`PASS ${checks.length} CP4 platform groups`);
  }
}catch(e){console.error(e);console.error(logs);process.exitCode=1;}finally{if(web&&web.exitCode===null){const stopped=once(web,"exit");web.kill();await stopped;}if(ai){ai.closeAllConnections();await new Promise(r=>ai.close(r));}if(db)await db.end();if(started)await postgres.stop();}
