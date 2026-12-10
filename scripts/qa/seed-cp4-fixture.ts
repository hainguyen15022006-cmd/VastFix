// Fixture QA CP4. Chỉ dùng cho DB phát triển (guard scripts/lib/development-db.ts).
// Mọi dữ liệu đều đánh dấu [CP4-QA] và dùng ID cố định tiền tố "c4" nên chạy lại không chèn trùng.
//
//   npm run qa:seed-cp4            # tạo/giữ nguyên fixture
//   npm run qa:clean-cp4           # chỉ xóa dữ liệu [CP4-QA] (dry-run mặc định)
//   npm run qa:clean-cp4 -- --apply
//
// Cần CP4_QA_PASSWORD (>= 12 ký tự) trong môi trường; không in mật khẩu ra log.
// Ảnh được ghi vào VASTFIX_UPLOAD_DIR (trong Compose: chạy bằng container có gắn volume ảnh).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, lstat, unlink, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { hashPassword } from "better-auth/crypto";
import { prisma } from "../../database-starter/src/db";
import { requireDevelopmentDatabase } from "../lib/development-db";

export const MARK = "[CP4-QA]";
const DAY = 86_400_000;

// ID cố định: c4KK0000-0000-4000-8000-NNNNNNNNNNNN (KK = loại bản ghi).
function fid(kind: number, n: number) {
  return `c4${kind.toString(16).padStart(2, "0")}0000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
}
const K = { user: 0x01, building: 0x02, floor: 0x03, area: 0x04, category: 0x05, report: 0x06, issue: 0x07, event: 0x08, photo: 0x09 };
export const CP4_ID_PREFIX = "c4";

export const accounts = [
  { key: "manager", role: "MANAGER" },
  { key: "manager2", role: "MANAGER" },
  { key: "staff.a", role: "STAFF" },
  { key: "staff.b", role: "STAFF" },
  { key: "reporter.a", role: "REPORTER" },
  { key: "reporter.b", role: "REPORTER" },
] as const;
export const emailOf = (key: string) => `cp4qa.${key}@usth.edu.vn`;

const buildings = [
  { code: "CP4QA-DONG", vi: "Tòa Thí nghiệm Đông", en: "East Laboratory Building" },
  { code: "CP4QA-TAY", vi: "Tòa Giảng đường Tây", en: "West Lecture Hall" },
  { code: "CP4QA-THUVIEN", vi: "Thư viện Trung tâm", en: "Central Library" },
];
const floorDefs = [{ code: "1", vi: "Tầng 1", en: "Floor 1" }, { code: "2", vi: "Tầng 2", en: "Floor 2" }, { code: "3", vi: "Tầng 3", en: "Floor 3" }];
const areaDefs = [{ code: "HANHLANG", vi: "Hành lang", en: "Corridor" }, { code: "PHONG-01", vi: "Phòng học số 1", en: "Room 01" }];
const categories = [
  { code: "CP4QA_ELECTRICAL", vi: "Điện", en: "Electrical" },
  { code: "CP4QA_PLUMBING", vi: "Cấp thoát nước", en: "Plumbing" },
  { code: "CP4QA_HVAC", vi: "Điều hòa thông gió", en: "HVAC" },
];
const problems = [
  "Bóng đèn huỳnh quang nhấp nháy liên tục", "Ổ cắm điện bị cháy xém, có mùi khét", "Vòi nước bồn rửa rò rỉ suốt đêm",
  "Máy điều hòa chảy nước xuống sàn", "Quạt trần kêu to và rung lắc", "Cửa sổ kính bị nứt, gió lùa",
  "Bồn cầu tắc, nước tràn ra ngoài", "Đèn khẩn cấp không sáng khi mất điện", "Ống thoát nước sàn bốc mùi hôi",
  "Công tắc điện lỏng, đánh lửa khi bật",
];
// Phân bố trạng thái cho 120 Issue.
const statusPlan: [string, number][] = [
  ["SUBMITTED", 30], ["TRIAGED", 20], ["ASSIGNED", 20], ["IN_PROGRESS", 20], ["AWAITING_REVIEW", 15], ["CLOSED", 15],
];
const priorities = ["P0", "P1", "P2"] as const;
const clusters = [
  { area: 0, category: 2, texts: ["Máy lạnh phòng học số 1 chảy nước ướt bàn", "Điều hòa phòng 01 rỉ nước xuống bàn học", "Máy điều hoà phòng học 1 bị chảy nước"] },
  { area: 7, category: 0, texts: ["Ổ cắm hành lang tầng 1 cháy đen", "Ổ điện ở hành lang tầng một bị cháy xém", "Ổ cắm cạnh cầu thang tầng 1 bị chập cháy"] },
];

// PNG 1x1 hợp lệ; byte cuối thay theo chỉ số để mỗi ảnh có sha256 khác nhau (thêm chunk tEXt).
function tinyPng(n: number) {
  const base = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c489" +
    "0000000d49444154789c6360000002000154a24f5f" + "0000000049454e44ae426082", "hex");
  const text = Buffer.from(`cp4qa-${n}`);
  const len = Buffer.alloc(4); len.writeUInt32BE(text.length + 5);
  const chunk = Buffer.concat([Buffer.from("tEXt"), Buffer.from("c4qa\0"), text]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(chunk));
  const iend = base.length - 12;
  return Buffer.concat([base.subarray(0, iend), len, chunk, crc, base.subarray(iend)]);
}
function crc32(buf: Buffer) {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}

async function photoRoot() {
  const root = resolve(process.env.VASTFIX_UPLOAD_DIR || "data/private/photos"), publicDir = resolve("public");
  if (root === publicDir || root.startsWith(publicDir + sep)) throw new Error("Không ghi ảnh vào public.");
  await mkdir(root, { recursive: true, mode: 0o700 });
  const info = await lstat(root);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("Thư mục ảnh phải là thư mục thật.");
  return root;
}

function runCli(script: string, args: string[]) {
  const r = spawnSync(process.execPath, ["--import", "tsx", script, ...args], { encoding: "utf8", env: process.env });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
}

async function seedUsers(log: string[]) {
  const password = process.env.CP4_QA_PASSWORD ?? "";
  if (password.length < 12) throw new Error("Cần CP4_QA_PASSWORD (>= 12 ký tự) trong môi trường.");
  const hash = await hashPassword(password);
  const ids: Record<string, string> = {};
  for (const [i, a] of accounts.entries()) {
    const id = fid(K.user, i + 1), email = emailOf(a.key);
    ids[a.key] = id;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (!existing) {
      // Tài khoản mới luôn bắt đầu là REPORTER đã xác minh; vai cao hơn được cấp qua CLI bên dưới.
      await prisma.user.create({ data: { id, email, name: `${MARK} ${a.key}`, role: "REPORTER", emailVerified: true } });
      await prisma.account.create({ data: { id: fid(K.user, 0x100 + i + 1), userId: id, accountId: id, providerId: "credential", password: hash } });
      log.push(`tạo ${email}`);
    } else if (existing.id !== id) throw new Error(`${email} đã tồn tại với ID khác; chạy qa:clean-cp4 trước.`);
  }
  // MANAGER đầu tiên: CLI bootstrap (chỉ chạy được khi chưa có MANAGER đã xác minh).
  const manager = await prisma.user.findUniqueOrThrow({ where: { id: ids.manager } });
  if (manager.role !== "MANAGER") {
    const r = runCli("scripts/bootstrap-manager.ts", [emailOf("manager")]);
    log.push(`bootstrap-manager: ${r.ok ? "OK" : "từ chối"} — ${r.out}`);
    if (!r.ok) await auditedPromote(ids.manager, "MANAGER", `${MARK} Bootstrap CLI từ chối vì đã có MANAGER; cấp trực tiếp có nhật ký cho fixture QA`, log);
  }
  // MANAGER thứ hai: repo chưa có CLI cấp MANAGER thứ hai → cấp trực tiếp có nhật ký (ghi nhận ở R04).
  const m2 = await prisma.user.findUniqueOrThrow({ where: { id: ids.manager2 } });
  if (m2.role !== "MANAGER") await auditedPromote(ids.manager2, "MANAGER", `${MARK} Chưa có CLI cấp MANAGER thứ hai; cấp trực tiếp có nhật ký cho fixture QA`, log);
  // STAFF: dùng đúng CLI auth:grant-staff (khóa advisory + nhật ký UserRoleEvent).
  for (const key of ["staff.a", "staff.b"]) {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: ids[key] } });
    if (u.role === "STAFF") continue;
    const r = runCli("scripts/grant-staff.ts", [emailOf(key), emailOf("manager"), `${MARK} cấp STAFF cho fixture QA CP4`]);
    log.push(`grant-staff ${key}: ${r.ok ? "OK" : "LỖI"} — ${r.out}`);
    if (!r.ok) throw new Error(`grant-staff thất bại cho ${key}`);
  }
  return ids;
}

async function auditedPromote(userId: string, role: "MANAGER", reason: string, log: string[]) {
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(732019)::text`;
    const u = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (u.role === role) return;
    await tx.user.update({ where: { id: userId }, data: { role } });
    await tx.userRoleEvent.create({ data: { subjectUserId: userId, fromRole: u.role, toRole: role, reason } });
  });
  log.push(`cấp ${role} trực tiếp có nhật ký cho ${userId}`);
}

async function seedCatalog() {
  const areaIds: { id: string; snapshot: Record<string, string> }[] = [];
  let f = 0, a = 0;
  for (const [bi, b] of buildings.entries()) {
    const bid = fid(K.building, bi + 1);
    await prisma.building.upsert({ where: { id: bid }, update: {}, create: { id: bid, code: b.code, nameVi: `${MARK} ${b.vi}`, nameEn: `${MARK} ${b.en}` } });
    for (const fl of floorDefs) {
      const flid = fid(K.floor, ++f);
      await prisma.floor.upsert({ where: { id: flid }, update: {}, create: { id: flid, buildingId: bid, code: fl.code, nameVi: fl.vi, nameEn: fl.en } });
      for (const ar of areaDefs) {
        const arid = fid(K.area, ++a);
        await prisma.area.upsert({ where: { id: arid }, update: {}, create: { id: arid, floorId: flid, code: ar.code, nameVi: ar.vi, nameEn: ar.en } });
        areaIds.push({ id: arid, snapshot: { buildingId: bid, floorId: flid, buildingCode: b.code, buildingNameVi: `${MARK} ${b.vi}`,
          buildingNameEn: `${MARK} ${b.en}`, floorNameVi: fl.vi, floorNameEn: fl.en, areaNameVi: ar.vi, areaNameEn: ar.en } });
      }
    }
  }
  const categoryIds: string[] = [];
  for (const [ci, c] of categories.entries()) {
    const id = fid(K.category, ci + 1);
    await prisma.category.upsert({ where: { id }, update: {}, create: { id, code: c.code, nameVi: `${MARK} ${c.vi}`, nameEn: `${MARK} ${c.en}` } });
    categoryIds.push(id);
  }
  return { areaIds, categoryIds };
}

type Ev = { type: string; actor: string; details: Record<string, unknown>; at: Date };

async function seedIssues(ids: Record<string, string>, areaIds: { id: string; snapshot: Record<string, string> }[], categoryIds: string[]) {
  const now = Date.now();
  const statuses = statusPlan.flatMap(([s, n]) => Array<string>(n).fill(s));
  let eventSeq = 0, created = 0;
  const clusterSlots = new Map<number, { area: number; category: number; text: string; cluster: number }>();
  // 6 Issue SUBMITTED đầu tiên là 2 cụm trùng × 3 Report.
  clusters.forEach((c, ci) => c.texts.forEach((text, ti) => clusterSlots.set(ci * 3 + ti, { area: c.area, category: c.category, text, cluster: ci + 1 })));
  for (let i = 0; i < 120; i++) {
    const n = i + 1, status = statuses[i];
    const reportId = fid(K.report, n), issueId = fid(K.issue, n);
    if (await prisma.issue.findUnique({ where: { id: issueId }, select: { id: true } })) continue;
    const slot = clusterSlots.get(i);
    const area = areaIds[slot ? slot.area : i % areaIds.length];
    const category = categoryIds[slot ? slot.category : i % categoryIds.length];
    const reporter = i % 2 ? ids["reporter.b"] : ids["reporter.a"];
    const description = slot ? `${MARK} ${slot.text} (cụm trùng ${slot.cluster})`
      : `${MARK} ${problems[i % problems.length]} — ${area.snapshot.areaNameVi}, ${area.snapshot.floorNameVi} #${String(n).padStart(3, "0")}`;
    const submittedAt = new Date(now - (slot ? 2 * 3600_000 + i * 60_000 : (30 - (i % 30)) * DAY + i * 60_000));
    const priority = status === "SUBMITTED" ? null : priorities[i % 3];
    // Hạn: xen kẽ quá hạn / sắp đến hạn (30 phút) / 3 giờ / 2 ngày để làm dữ liệu cho J01–J11.
    const dueOffsets = [-2 * 3600_000, 30 * 60_000, 3 * 3600_000, 2 * DAY];
    const dueAt = status === "SUBMITTED" ? null : new Date(now + dueOffsets[i % 4]);
    const assignee = ["ASSIGNED", "IN_PROGRESS", "AWAITING_REVIEW"].includes(status) ? (i % 2 ? ids["staff.b"] : ids["staff.a"]) : null;
    const events: Ev[] = [{ type: "REPORT_SUBMITTED", actor: reporter, details: { reportId, fixture: MARK }, at: submittedAt }];
    const step = (k: number) => new Date(submittedAt.getTime() + k * 600_000);
    const order = ["SUBMITTED", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "AWAITING_REVIEW", "CLOSED"];
    const level = order.indexOf(status);
    const staffId = i % 2 ? ids["staff.b"] : ids["staff.a"];
    if (level >= 1) events.push({ type: "ISSUE_TRIAGED", actor: ids.manager, at: step(1), details: { from: "SUBMITTED", to: "TRIAGED",
      categoryCode: categories[categoryIds.indexOf(category)].code, priority, dueAt: dueAt!.toISOString() } });
    if (level >= 2) events.push({ type: "ISSUE_ASSIGNED", actor: ids.manager, at: step(2), details: { from: "TRIAGED", to: "ASSIGNED", assigneeId: staffId } });
    if (level >= 3) events.push({ type: "WORK_STARTED", actor: staffId, at: step(3), details: { from: "ASSIGNED", to: "IN_PROGRESS" } });
    if (level >= 4) events.push({ type: "WORK_SUBMITTED", actor: staffId, at: step(4), details: { from: "IN_PROGRESS", to: "AWAITING_REVIEW", completionNote: `${MARK} Đã xử lý xong` } });
    if (level >= 5) events.push({ type: "ISSUE_CLOSED", actor: ids.manager, at: step(5), details: { from: "AWAITING_REVIEW", to: "CLOSED", fixture: MARK } });
    await prisma.$transaction(async tx => {
      await tx.report.create({ data: { id: reportId, reporterId: reporter, description, descriptionLang: "vi", proposedCategoryId: category,
        locationKind: "INDOOR", areaId: area.id, locationDetail: `${MARK} vị trí ${n}`, locationSnapshot: area.snapshot, submittedAt } });
      await tx.issue.create({ data: { id: issueId, originReportId: reportId, status: status as never, priority, dueAt,
        confirmedCategoryId: status === "SUBMITTED" ? null : category, assigneeId: assignee, createdAt: submittedAt,
        closedAt: status === "CLOSED" ? step(5) : null } });
      for (const e of events) {
        await tx.issueEvent.create({ data: { id: fid(K.event, n * 16 + eventSeq++ % 16), issueId, actorUserId: e.actor, eventType: e.type,
          details: e.details as never, occurredAt: e.at } });
      }
    });
    eventSeq = 0;
    created++;
  }
  return created;
}

async function seedPhotos(ids: Record<string, string>) {
  const root = await photoRoot();
  const now = Date.now();
  // 1–6: nháp cũ 8 ngày không tham chiếu; 7–9: nháp mới; 10–12: đã gắn Report 1–3.
  let created = 0;
  for (let n = 1; n <= 12; n++) {
    const id = fid(K.photo, n), storageKey = `${id}.png`;
    const bytes = tinyPng(n);
    const exists = await prisma.photo.findUnique({ where: { id }, select: { id: true } });
    await writeFile(resolve(root, storageKey), bytes, { mode: 0o600 });
    if (exists) continue;
    const attached = n >= 10;
    await prisma.photo.create({ data: { id, ownerUserId: n % 2 ? ids["reporter.a"] : ids["reporter.b"], purpose: "REPORT",
      reportId: attached ? fid(K.report, n - 9) : null, storageKey, mimeType: "image/png", sizeBytes: bytes.length,
      createdAt: new Date(n <= 6 ? now - 8 * DAY : now - 3600_000), storedAt: new Date(n <= 6 ? now - 8 * DAY : now - 3600_000) } });
    created++;
  }
  // Report 1–3 thuộc reporter.a/b xen kẽ; ảnh gắn Report phải cùng chủ Report.
  for (let n = 10; n <= 12; n++) {
    const report = await prisma.report.findUniqueOrThrow({ where: { id: fid(K.report, n - 9) }, select: { reporterId: true } });
    await prisma.photo.update({ where: { id: fid(K.photo, n) }, data: { ownerUserId: report.reporterId } });
  }
  return { created, root };
}

async function seed() {
  requireDevelopmentDatabase();
  const log: string[] = [];
  const ids = await seedUsers(log);
  const { areaIds, categoryIds } = await seedCatalog();
  const issues = await seedIssues(ids, areaIds, categoryIds);
  const photos = await seedPhotos(ids);
  const counts = await fixtureCounts();
  console.log(JSON.stringify({ mode: "seed", mark: MARK, createdIssues: issues, createdPhotos: photos.created, counts, log }, null, 2));
}

export async function fixtureCounts() {
  const users = await prisma.user.findMany({ where: { email: { startsWith: "cp4qa." } }, select: { email: true, role: true }, orderBy: { email: "asc" } });
  const byStatus = await prisma.issue.groupBy({ by: ["status"], where: { id: { startsWith: CP4_ID_PREFIX } }, _count: { _all: true } });
  const byPriority = await prisma.issue.groupBy({ by: ["priority"], where: { id: { startsWith: CP4_ID_PREFIX } }, _count: { _all: true } });
  return {
    users, issues: await prisma.issue.count({ where: { id: { startsWith: CP4_ID_PREFIX } } }),
    byStatus: Object.fromEntries(byStatus.map(r => [r.status, r._count._all])),
    byPriority: Object.fromEntries(byPriority.map(r => [r.priority ?? "null", r._count._all])),
    buildings: await prisma.building.count({ where: { code: { startsWith: "CP4QA-" } } }),
    areas: await prisma.area.count({ where: { id: { startsWith: CP4_ID_PREFIX } } }),
    photos: {
      oldDrafts: await prisma.photo.count({ where: { id: { startsWith: CP4_ID_PREFIX }, reportId: null, submissionEventId: null, createdAt: { lt: new Date(Date.now() - 7 * DAY) } } }),
      newDrafts: await prisma.photo.count({ where: { id: { startsWith: CP4_ID_PREFIX }, reportId: null, submissionEventId: null, createdAt: { gte: new Date(Date.now() - 7 * DAY) } } }),
      attached: await prisma.photo.count({ where: { id: { startsWith: CP4_ID_PREFIX }, reportId: { not: null } } }),
    },
  };
}

async function clean(apply: boolean) {
  requireDevelopmentDatabase();
  const users = await prisma.user.findMany({ where: { email: { startsWith: "cp4qa." }, name: { startsWith: MARK } }, select: { id: true } });
  const userIds = users.map(u => u.id);
  // Issue của fixture (ID c4…) và Issue tạo qua API trong lúc test bởi reporter [CP4-QA].
  const issues = await prisma.issue.findMany({ where: { OR: [{ id: { startsWith: CP4_ID_PREFIX } }, { originReport: { reporterId: { in: userIds } } }] }, select: { id: true, originReportId: true } });
  const issueIds = issues.map(i => i.id), reportIds = issues.map(i => i.originReportId);
  const photos = await prisma.photo.findMany({ where: { OR: [{ ownerUserId: { in: userIds } }, { issueId: { in: issueIds } }, { reportId: { in: reportIds } }] }, select: { id: true, storageKey: true } });
  // Tham chiếu từ dữ liệu KHÔNG thuộc fixture tới tài khoản [CP4-QA] → không xóa tài khoản, báo lại.
  const foreignEvents = await prisma.issueEvent.count({ where: { actorUserId: { in: userIds }, issueId: { notIn: issueIds } } });
  const foreignAssign = await prisma.issue.count({ where: { assigneeId: { in: userIds }, id: { notIn: issueIds } } });
  const plan = { users: userIds.length, issues: issueIds.length, photos: photos.length, foreignEvents, foreignAssign };
  if (!apply) { console.log(JSON.stringify({ mode: "dry-run", plan }, null, 2)); return; }
  const root = await photoRoot();
  await prisma.$transaction(async tx => {
    await tx.photo.deleteMany({ where: { id: { in: photos.map(p => p.id) } } });
    await tx.issueMerge.deleteMany({ where: { OR: [{ sourceIssueId: { in: issueIds } }, { targetIssueId: { in: issueIds } }] } });
    await tx.issueEvent.deleteMany({ where: { issueId: { in: issueIds } } });
    await tx.issue.updateMany({ where: { recurrenceOfIssueId: { in: issueIds } }, data: { recurrenceOfIssueId: null } });
    await tx.issue.deleteMany({ where: { id: { in: issueIds } } });
    await tx.report.deleteMany({ where: { id: { in: reportIds } } });
    await tx.area.deleteMany({ where: { id: { startsWith: CP4_ID_PREFIX } } });
    await tx.floor.deleteMany({ where: { id: { startsWith: CP4_ID_PREFIX } } });
    await tx.building.deleteMany({ where: { id: { startsWith: CP4_ID_PREFIX } } });
    await tx.category.deleteMany({ where: { id: { startsWith: CP4_ID_PREFIX } } });
    if (!foreignEvents && !foreignAssign) {
      await tx.userRoleEvent.deleteMany({ where: { OR: [{ subjectUserId: { in: userIds } }, { actorUserId: { in: userIds } }] } });
      await tx.demoSession.deleteMany({ where: { userId: { in: userIds } } });
      await tx.user.deleteMany({ where: { id: { in: userIds } } }); // Session/Account xóa theo cascade
    }
  });
  let files = 0;
  for (const p of photos) {
    if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}\.(jpg|png|webp)$/.test(p.storageKey)) continue;
    await unlink(resolve(root, p.storageKey)).then(() => files++, e => { if (e.code !== "ENOENT") throw e; });
  }
  console.log(JSON.stringify({ mode: "apply", plan, filesRemoved: files,
    usersKept: foreignEvents || foreignAssign ? "giữ tài khoản vì còn tham chiếu từ dữ liệu ngoài fixture" : false }, null, 2));
}

const [command, ...rest] = process.argv.slice(2);
const main = command === "clean" ? () => clean(rest.includes("--apply")) : command === "counts" ? async () => {
  requireDevelopmentDatabase(); console.log(JSON.stringify(await fixtureCounts(), null, 2));
} : seed;
main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());

export const _test = { fid, tinyPng, sha: (b: Buffer) => createHash("sha256").update(b).digest("hex") };
