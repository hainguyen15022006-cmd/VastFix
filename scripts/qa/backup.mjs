// Backup đồng bộ một stack Compose: pg_dump + tar volume ảnh cùng thời điểm, kèm manifest sha256.
//   node scripts/qa/backup.mjs --project vastfix-cp4 --out backups/cp4-<thời điểm>
// Trình tự: dừng web (không còn ghi) → pg_dump (-Fc) → tar volume ảnh → checksum-snapshot → bật lại web.
// Từ chối chạy trên project "vastfix" của nhóm (không dừng web của nhóm). Không xóa gì.
import { mkdir, writeFile, stat } from "node:fs/promises";
import { resolve, join } from "node:path";
import { execSync } from "node:child_process";
import { arg, container, docker, dockerToFile, photoVolume, refuseProtected, sha256File, HELPER_IMAGE } from "./lib/compose-qa.mjs";
import { snapshot } from "./checksum-snapshot.mjs";

const project = arg("project");
refuseProtected(project, "backup (cần dừng web)");
const out = resolve(arg("out", `backups/${project}-${new Date().toISOString().replace(/[:.]/g, "-")}`));
await mkdir(out, { recursive: true });

const web = container(project, "web");
const db = container(project, "db");
const startedAt = new Date().toISOString();
console.log(`Dừng web ${project} để chụp nhất quán...`);
docker(["stop", web]);
let snap;
try {
  await dockerToFile(["exec", db, "pg_dump", "-U", "vastfix_dev", "-d", "vastfix_dev", "-Fc", "--no-owner"], join(out, "db.dump"));
  await dockerToFile(["run", "--rm", "-v", `${photoVolume(project)}:/p:ro`, HELPER_IMAGE, "tar", "-C", "/p", "-cf", "-", "."], join(out, "photos.tar"));
  snap = await snapshot({ project });
  await writeFile(join(out, "snapshot.json"), JSON.stringify(snap, null, 2));
} finally {
  docker(["start", web]);
  console.log("Đã bật lại web.");
}
const files = {};
for (const name of ["db.dump", "photos.tar", "snapshot.json"]) {
  files[name] = { sha256: await sha256File(join(out, name)), bytes: (await stat(join(out, name))).size };
}
let commit = null;
try { commit = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim(); } catch {}
const manifest = {
  kind: "vastfix-qa-backup", version: 1, project, startedAt, finishedAt: new Date().toISOString(), gitCommit: commit,
  postgresImage: docker(["inspect", "-f", "{{.Config.Image}}", db]),
  migrations: snap.migrations, snapshotDigest: snap.digest,
  counts: Object.fromEntries(Object.entries(snap.tables).map(([k, v]) => [k, v.count])), photoFiles: snap.photoFiles.count,
  files,
};
await writeFile(join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify({ out, snapshotDigest: snap.digest, files }, null, 2));
