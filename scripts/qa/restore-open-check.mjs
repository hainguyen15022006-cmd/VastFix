// Sau restore: đăng nhập thật bằng tài khoản quản lý fixture [CP4-QA], mở một Issue có ảnh, tải ảnh và so sha256 với DB nguồn.
//   node --env-file=.env scripts/qa/restore-open-check.mjs --web http://127.0.0.1:3180 --project vastfix-cp5-restore
// Chỉ đọc (GET + đăng nhập). Mật khẩu lấy từ CP4_QA_PASSWORD trong .env, không in ra.
import { createHash } from "node:crypto";
import pg from "pg";
import { arg, publishedDbUrl } from "./lib/compose-qa.mjs";

const web = arg("web", "http://127.0.0.1:3180");
const project = arg("project", "vastfix-cp5-restore");
const password = process.env.CP4_QA_PASSWORD;
if (!password) throw new Error("Thiếu CP4_QA_PASSWORD");
const email = "cp4qa.manager@usth.edu.vn";

const login = await fetch(web + "/api/auth/sign-in/email", { method: "POST", headers: { "Content-Type": "application/json", origin: web }, body: JSON.stringify({ email, password }) });
if (!login.ok) throw new Error(`Đăng nhập ${email} thất bại: HTTP ${login.status}`);
const cookie = login.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");

const db = new pg.Client({ connectionString: publishedDbUrl(project) });
await db.connect();
const { rows } = await db.query(`SELECT p.id, i.id AS "issueId" FROM "Photo" p JOIN "Issue" i ON i."originReportId" = p."reportId" ORDER BY p.id LIMIT 1`);
await db.end();
if (!rows.length) throw new Error("Không có ảnh gắn Report trong DB đã khôi phục");
const { id: photoId, issueId } = rows[0];

const issue = await fetch(`${web}/api/manager/issues/${issueId}`, { headers: { cookie } });
const issueBody = await issue.json();
const photo = await fetch(`${web}/api/photos/${photoId}`, { headers: { cookie } });
const bytes = Buffer.from(await photo.arrayBuffer());
const anon = await fetch(`${web}/api/photos/${photoId}`);
const result = {
  web, project, login: login.status, issueId, issueStatus: issue.status, issueWorkflow: issueBody?.issue?.status ?? null,
  photoId, photoStatus: photo.status, photoType: photo.headers.get("content-type"), photoBytes: bytes.length,
  photoSha256: createHash("sha256").update(bytes).digest("hex"), anonymousPhotoStatus: anon.status,
};
console.log(JSON.stringify(result, null, 2));
if (issue.status !== 200 || photo.status !== 200 || anon.status === 200) process.exitCode = 1;
