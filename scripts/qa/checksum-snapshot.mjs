// Ảnh chụp checksum dữ liệu nghiệp vụ để so sánh trước/sau nâng cấp, backup/restore.
//   node scripts/qa/checksum-snapshot.mjs --project vastfix-cp4 --out snap.json
//   node scripts/qa/checksum-snapshot.mjs --db-url postgresql://... --photo-dir data/private/photos --out snap.json
// Chỉ đọc: SELECT trên DB, sha256 file ảnh (volume gắn read-only).
// - Report: sha256 của JSON chuẩn hóa nội dung (mô tả, vị trí, snapshot, thời điểm gửi...).
// - Issue/IssueEvent/IssueMerge/Photo/User(role): sha256 từng dòng các cột nghiệp vụ.
// - File ảnh: sha256 từng file.
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { arg, flag, publishedDbUrl, sha256File, volumeFileHashes, photoVolume } from "./lib/compose-qa.mjs";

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

// Các truy vấn CP2 ở trên được giữ để so backup v1 và chứng minh dữ liệu cũ giữ nguyên khi migrate.
const additionalTables = [
  "IssueFollow", "OutcomeFeedback", "CatalogEvent",
  "SlaPolicy", "IssueSlaCycle", "SlaDeadlineRevision",
];
const additionalQueries = [
  ...additionalTables.map(name => [name, name, `SELECT * FROM "${name}" ORDER BY id`]),
  ["Notification", "Notification", `SELECT id, "recipientUserId", "issueId", type, "issueEventId", "feedbackId", payload, "createdAt", "readAt" FROM "Notification" ORDER BY id`],
  ["NotificationSla", "SlaDeadlineRevision", `SELECT id, "deadlineRevisionId" FROM "Notification" ORDER BY id`],
  ["ClosureParticipant", "ClosureParticipant", `SELECT "closeEventId" || ':' || "userId" AS id, * FROM "ClosureParticipant" ORDER BY id`],
  ["IssueClosure", "ClosureParticipant", `SELECT id, "currentCloseEventId" FROM "Issue" ORDER BY id`],
  ["CatalogCP4", "CatalogEvent", `SELECT 'B:'||id AS id, to_jsonb(b) AS row FROM "Building" b
    UNION ALL SELECT 'F:'||id, to_jsonb(f) FROM "Floor" f
    UNION ALL SELECT 'A:'||id, to_jsonb(a) FROM "Area" a
    UNION ALL SELECT 'C:'||id, to_jsonb(c) FROM "Category" c ORDER BY 1`],
];

async function directoryHashes(root, prefix = "") {
  const hashes = {};
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const key = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(hashes, await directoryHashes(root, key));
    else if (entry.isFile()) hashes[key] = await sha256File(join(root, key));
  }
  return hashes;
}

export async function snapshot({ project, dbUrl, photoDir, version = 2 }) {
  if (version !== 1 && version !== 2) throw new Error("Phiên bản snapshot không hỗ trợ.");
  const db = new pg.Client({ connectionString: dbUrl ?? publishedDbUrl(project) });
  await db.connect();
  const result = { version, takenAt: new Date().toISOString(), source: project ? { project } : { kind: "local-db" }, tables: {} };
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await db.query("SET LOCAL TIME ZONE 'UTC'");
    const migrations = await db.query(`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`);
    result.migrations = migrations.rows.map(r => r.migration_name);
    const queries = Object.entries(tables);
    if (version === 2) {
      for (const [name, relation, sql] of additionalQueries) {
        const { rows: [entry] } = await db.query("SELECT to_regclass($1) IS NOT NULL AS present", [`"${relation}"`]);
        if (entry.present) queries.push([name, sql]);
      }
    }
    for (const [name, sql] of queries) {
      const { rows } = await db.query(sql);
      const rowHashes = Object.fromEntries(rows.map(r => [r.id, sha(canon(r))]));
      result.tables[name] = { count: rows.length, digest: sha(canon(rowHashes)), rows: rowHashes };
    }
    await db.query("COMMIT");
  } finally { await db.end(); }
  const files = photoDir ? await directoryHashes(photoDir) : volumeFileHashes(photoVolume(project));
  result.photoFiles = { count: Object.keys(files).length, digest: sha(canon(files)), files };
  result.digest = sha(canon({
    ...(version === 2 && { version, migrations: result.migrations }),
    tables: Object.fromEntries(Object.entries(result.tables).map(([k, v]) => [k, v.digest])),
    photos: result.photoFiles.digest,
  }));
  return result;
}

// Chế độ nâng cấp cho phép migration/bảng/dòng mới, vẫn so từng dòng đã có và toàn bộ ảnh.
export function compare(a, b, { allowAdditiveSchema = false } = {}) {
  const diffs = [];
  if ((a.version ?? 1) !== (b.version ?? 1)) diffs.push("snapshot:khác phiên bản");
  if (allowAdditiveSchema) {
    for (const migration of a.migrations) {
      if (!b.migrations.includes(migration)) diffs.push(`migration:${migration}:bị mất`);
    }
  } else if (canon(a.migrations) !== canon(b.migrations)) diffs.push("migration:khác danh sách");
  for (const name of new Set([...Object.keys(a.tables), ...Object.keys(b.tables)])) {
    if (!a.tables[name] && allowAdditiveSchema) continue;
    if (!a.tables[name] || !b.tables[name]) {
      diffs.push(`table:${name}:${a.tables[name] ? "bị mất" : "chỉ có ở sau"}`);
      continue;
    }
    const x = a.tables[name].rows, y = b.tables[name].rows;
    const ids = allowAdditiveSchema ? Object.keys(x) : new Set([...Object.keys(x), ...Object.keys(y)]);
    for (const id of ids) {
      if (x[id] !== y[id]) diffs.push(`${name}:${id}:${!x[id] ? "chỉ có ở sau" : !y[id] ? "chỉ có ở trước" : "khác nội dung"}`);
    }
  }
  for (const f of new Set([...Object.keys(a.photoFiles.files), ...Object.keys(b.photoFiles.files)])) {
    if (a.photoFiles.files[f] !== b.photoFiles.files[f]) diffs.push(`photo:${f}`);
  }
  return diffs;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/qa/checksum-snapshot.mjs")) {
  const beforePath = arg("compare");
  const before = beforePath ? JSON.parse(await readFile(beforePath, "utf8")) : null;
  const snap = await snapshot({ project: arg("project"), dbUrl: arg("db-url"), photoDir: arg("photo-dir"), version: before ? before.version ?? 1 : 2 });
  const out = arg("out");
  if (out) await writeFile(out, JSON.stringify(snap, null, 2));
  const summary = { digest: snap.digest, migrations: snap.migrations.length, counts: Object.fromEntries(Object.entries(snap.tables).map(([k, v]) => [k, v.count])), photoFiles: snap.photoFiles.count };
  if (before) {
    const diffs = compare(before, snap, { allowAdditiveSchema: flag("upgrade") });
    summary.compareWith = beforePath; summary.differences = diffs.length; summary.sample = diffs.slice(0, 20);
    console.log(JSON.stringify(summary, null, 2));
    if (diffs.length) process.exitCode = 2;
  } else console.log(JSON.stringify(summary, null, 2));
}
