// Tiện ích chung cho script QA CP4 thao tác với một project Docker Compose theo tên.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { once } from "node:events";

// Project của nhóm. Script QA không bao giờ ghi/khôi phục/dừng vào project này.
export const PROTECTED_PROJECTS = new Set(["vastfix"]);
export const HELPER_IMAGE = "postgres:17"; // đã có sẵn trong máy, có tar + sha256sum

export function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
}
export const flag = name => process.argv.includes(`--${name}`);

export function docker(args, { input, allowFail = false } = {}) {
  const r = spawnSync("docker", args, { encoding: "utf8", input, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 && !allowFail) throw new Error(`docker ${args.join(" ")} thất bại:\n${r.stderr}`);
  return r.stdout.trim();
}

export function containers(project, service, { running = true } = {}) {
  return docker(["ps", ...(running ? [] : ["-a"]), "-q", "--filter", `label=com.docker.compose.project=${project}`,
    "--filter", `label=com.docker.compose.service=${service}`]).split(/\s+/).filter(Boolean);
}

export function container(project, service, options) {
  const ids = containers(project, service, options);
  if (ids.length !== 1) throw new Error(`Cần đúng một container ${service} của project ${project}, tìm thấy ${ids.length}`);
  return ids[0];
}

export const photoVolume = project => `${project}_vastfix_photo_data`;
export const dbVolume = project => `${project}_vastfix_stack_pgdata`;

export function publishedDbUrl(project) {
  const port = docker(["port", container(project, "db"), "5432/tcp"]).split("\n")[0].split(":").pop();
  return `postgresql://vastfix_dev:vastfix_dev_only@127.0.0.1:${port}/vastfix_dev`;
}

// Chạy lệnh docker, đổ stdout nhị phân thẳng vào file.
export async function dockerToFile(args, file) {
  const out = createWriteStream(file);
  const finished = once(out, "finish"); // đăng ký trước để không lỡ sự kiện
  const p = spawn("docker", args, { stdio: ["ignore", "pipe", "pipe"] });
  let err = "";
  p.stderr.on("data", c => { err += c; });
  p.stdout.pipe(out);
  const [[code]] = await Promise.all([once(p, "close"), finished]);
  if (code !== 0) throw new Error(`docker ${args.join(" ")} thất bại: ${err}`);
}

// Chạy lệnh docker, đọc stdin từ file.
export async function dockerFromFile(args, file) {
  const p = spawn("docker", args, { stdio: ["pipe", "pipe", "pipe"] });
  let err = "", out = "";
  p.stderr.on("data", c => { err += c; });
  p.stdout.on("data", c => { out += c; });
  createReadStream(file).pipe(p.stdin);
  const [code] = await once(p, "close");
  if (code !== 0) throw new Error(`docker ${args.join(" ")} thất bại: ${err}`);
  return out;
}

export async function sha256File(file) {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest("hex");
}

export function volumeFileHashes(volume) {
  const out = docker(["run", "--rm", "-v", `${volume}:/p:ro`, HELPER_IMAGE, "sh", "-c",
    "cd /p && find . -type f -print0 | sort -z | xargs -0 -r sha256sum"]);
  return Object.fromEntries(out.split("\n").filter(Boolean).map(line => {
    const [hash, ...rest] = line.split(/\s+/);
    return [rest.join(" ").replace(/^\.\//, ""), hash];
  }));
}

export function refuseProtected(project, action) {
  if (!project) throw new Error("Thiếu --project");
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(project)) throw new Error("Tên project Compose không hợp lệ.");
  if (PROTECTED_PROJECTS.has(project)) throw new Error(`Từ chối ${action} trên project "${project}" của nhóm.`);
}
