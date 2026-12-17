// Ảnh chụp checksum dữ liệu nghiệp vụ để so sánh trước/sau nâng cấp, backup/restore.
//   node scripts/qa/checksum-snapshot.mjs --project vastfix-cp4 --out snap.json
//   node scripts/qa/checksum-snapshot.mjs --db-url postgresql://... --photo-dir data/private/photos --out snap.json
// Chỉ đọc: SELECT trên DB, sha256 file ảnh (volume gắn read-only).
// - Report: sha256 của JSON chuẩn hóa nội dung (mô tả, vị trí, snapshot, thời điểm gửi...).
// - Issue/IssueEvent/IssueMerge/Photo/User(role): sha256 từng dòng các cột nghiệp vụ.
// - File ảnh: sha256 từng file.
import { createHash } from "node:crypto";
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { arg, publishedDbUrl, sha256File, volumeFileHashes, photoVolume } from "./lib/compose-qa.mjs";

const canon = v => v === null || typeof v !== "object" ? JSON.stringify(v instanceof Date ? v.toISOString() : v)
  : v instanceof Date ? JSON.stringify(v.toISOString())
    : Array.isArray(v) ? `[${v.map(canon).join(",")}]`
      : `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(",")}}`;
const sha = s => createHash("sha256").update(s).digest("hex");

const tables = {
  Report: `SELECT id,"reporterId",description,"descriptionLang","proposedCategoryId","locationKind","areaId","locationDetail",latitude,longitude,"locationSnapshot","submittedAt" FROM "Report" ORDER BY id`,
  Issue: `SELECT id,"originReportId","confirmedCategoryId",status,priority,"assigneeId","dueAt","reviewRequired","recurrenceOfIssueId","createdAt","closedAt" FROM "Issue" ORDER BY id`,
  IssueEvent: `SELECT id,"issueId","actorUserId","eventType",details,"occurredAt" FROM "IssueEvent" ORDER BY id`,
  IssueMerge: `SELECT id,"sourceIssueId","targetIssueId","mergedByUserId","reversedByUserId","mergedAt","reversedAt",reason FROM "IssueMerge" ORDER BY id`,
  Photo: `SELECT id,"ownerUserId","issueId","reportId","submissionEventId",purpose,"storageKey","mimeType","sizeBytes","createdAt","storedAt" FROM "Photo" ORDER BY id`,
  User: `SELECT id,email,role,"emailVerified" FROM "User" ORDER BY id`,
  UserRoleEvent: `SELECT id,"subjectUserId","actorUserId","fromRole","toRole",reason,"createdAt" FROM "UserRoleEvent" ORDER BY id`,
  Catalog: `SELECT 'B:'||id AS id, code, "nameVi", "nameEn" FROM "Building" UNION ALL SELECT 'F:'||id, code, "nameVi", "nameEn" FROM "Floor"
            UNION ALL SELECT 'A:'||id, code, "nameVi", "nameEn" FROM "Area" UNION ALL SELECT 'C:'||id, code, "nameVi", "nameEn" FROM "Category" ORDER BY 1`,
};

export async function snapshot({ project, dbUrl, photoDir }) {
  const url = dbUrl ?? publishedDbUrl(project);
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  const result = { takenAt: new Date().toISOString(), source: project ? { project } : { dbUrl: url.replace(/:[^:@/]+@/, ":***@") }, tables: {} };
  try {
    const migrations = await db.query(`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name`);
    result.migrations = migrations.rows.map(r => r.migration_name);
    for (const [name, sql] of Object.entries(tables)) {
      const { rows } = await db.query(sql);
      const rowHashes = Object.fromEntries(rows.map(r => [r.id, sha(canon(r))]));
      result.tables[name] = { count: rows.length, digest: sha(canon(rowHashes)), rows: rowHashes };
    }
  } finally { await db.end(); }
  let files;
  if (photoDir) {
    files = {};
    for (const name of (await readdir(photoDir)).sort()) files[name] = await sha256File(join(photoDir, name));
  } else files = volumeFileHashes(photoVolume(project));
  result.photoFiles = { count: Object.keys(files).length, digest: sha(canon(files)), files };
  result.digest = sha(canon({ tables: Object.fromEntries(Object.entries(result.tables).map(([k, v]) => [k, v.digest])), photos: result.photoFiles.digest }));
  return result;
}

// So hai ảnh chụp; trả danh sách khác biệt (rỗng = khớp).
export function compare(a, b) {
  const diffs = [];
  for (const name of new Set([...Object.keys(a.tables), ...Object.keys(b.tables)])) {
    const x = a.tables[name]?.rows ?? {}, y = b.tables[name]?.rows ?? {};
    for (const id of new Set([...Object.keys(x), ...Object.keys(y)])) {
      if (x[id] !== y[id]) diffs.push(`${name}:${id}:${!x[id] ? "chỉ có ở sau" : !y[id] ? "chỉ có ở trước" : "khác nội dung"}`);
    }
  }
  for (const f of new Set([...Object.keys(a.photoFiles.files), ...Object.keys(b.photoFiles.files)])) {
    if (a.photoFiles.files[f] !== b.photoFiles.files[f]) diffs.push(`photo:${f}`);
  }
  return diffs;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/qa/checksum-snapshot.mjs")) {
  const before = arg("compare");
  const snap = await snapshot({ project: arg("project"), dbUrl: arg("db-url"), photoDir: arg("photo-dir") });
  const out = arg("out");
  if (out) await writeFile(out, JSON.stringify(snap, null, 2));
  const summary = { digest: snap.digest, migrations: snap.migrations.length, counts: Object.fromEntries(Object.entries(snap.tables).map(([k, v]) => [k, v.count])), photoFiles: snap.photoFiles.count };
  if (before) {
    const { readFile } = await import("node:fs/promises");
    const diffs = compare(JSON.parse(await readFile(before, "utf8")), snap);
    summary.compareWith = before; summary.differences = diffs.length; summary.sample = diffs.slice(0, 20);
    console.log(JSON.stringify(summary, null, 2));
    if (diffs.length) process.exitCode = 2;
  } else console.log(JSON.stringify(summary, null, 2));
}
