// Khôi phục một bản backup (backup.mjs) vào một project Compose MỚI rồi so checksum với manifest.
//   node scripts/qa/restore.mjs --from backups/<thư mục> --project vastfix-restore \
//        --compose "compose.yaml,compose.cp4restore.yaml"
// An toàn:
//   - Từ chối project "vastfix" của nhóm.
//   - Từ chối nếu project đích đã có container hoặc volume (chỉ khôi phục vào chỗ trống).
//   - Kiểm sha256 từng file theo manifest trước khi khôi phục.
// Trình tự: up db → pg_restore → giải nén ảnh vào volume mới → so snapshot → bật phần còn lại (--no-build).
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { arg, container, docker, dockerFromFile, photoVolume, dbVolume, refuseProtected, sha256File, HELPER_IMAGE } from "./lib/compose-qa.mjs";
import { snapshot, compare } from "./checksum-snapshot.mjs";

const from = resolve(arg("from") ?? "");
const project = arg("project");
refuseProtected(project, "restore");
const composeFiles = (arg("compose") ?? "compose.yaml").split(",").flatMap(f => ["-f", f]);
const compose = args => {
  const r = spawnSync("docker", ["compose", "-p", project, ...composeFiles, ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`docker compose ${args.join(" ")} thất bại:\n${r.stderr}`);
  return r.stdout;
};

const manifest = JSON.parse(await readFile(join(from, "manifest.json"), "utf8"));
if (manifest.kind !== "vastfix-qa-backup" || ![1, 2].includes(manifest.version)) throw new Error("Phiên bản backup QA VastFix không được hỗ trợ.");
for (const name of ["db.dump", "photos.tar", "snapshot.json"]) {
  const meta = manifest.files?.[name];
  if (!meta?.sha256) throw new Error(`Thiếu sha256 của ${name} trong manifest.`);
  const actual = await sha256File(join(from, name));
  if (actual !== meta.sha256) throw new Error(`${name}: sha256 không khớp manifest (${actual} ≠ ${meta.sha256})`);
}
const before = JSON.parse(await readFile(join(from, "snapshot.json"), "utf8"));
if ((before.version ?? 1) !== manifest.version || before.digest !== manifest.snapshotDigest) {
  throw new Error("Snapshot không khớp phiên bản hoặc digest trong manifest.");
}
console.log("Manifest khớp sha256 từng file.");

const existing = docker(["ps", "-a", "-q", "--filter", `label=com.docker.compose.project=${project}`]);
const volumes = docker(["volume", "ls", "-q", "--filter", `name=^${project}_`]);
if (existing || volumes) throw new Error(`Project ${project} đã có container/volume; chỉ khôi phục vào project trống.`);

compose(["up", "-d", "--wait", "--no-build", "db"]);
const db = container(project, "db");
await dockerFromFile(["exec", "-i", db, "pg_restore", "-U", "vastfix_dev", "-d", "vastfix_dev", "--no-owner", "--exit-on-error"], join(from, "db.dump"));
console.log("Đã pg_restore.");
docker(["volume", "create", "--label", `com.docker.compose.project=${project}`, "--label", "com.docker.compose.volume=vastfix_photo_data", photoVolume(project)]);
await dockerFromFile(["run", "--rm", "-i", "-v", `${photoVolume(project)}:/p`, HELPER_IMAGE, "sh", "-c",
  "tar -C /p -xf - && chown -R 1000:1000 /p && chmod 700 /p"], join(from, "photos.tar"));
console.log("Đã giải nén ảnh vào volume mới.");
const after = await snapshot({ project, version: manifest.version });
await writeFile(join(from, `restore-${project}-snapshot.json`), JSON.stringify(after, null, 2));
const diffs = compare(before, after);
const result = { project, dbVolume: dbVolume(project), photoVolume: photoVolume(project), backupDigest: before.digest, restoredDigest: after.digest,
  differences: diffs.length, sample: diffs.slice(0, 20) };
await writeFile(join(from, `restore-${project}-result.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
if (diffs.length || before.digest !== after.digest) {
  console.error("Bản khôi phục chưa khớp. Chưa khởi động web, migrate hoặc job SLA.");
  process.exitCode = 2;
} else {
  compose(["up", "-d", "--wait", "--no-build"]);
}
