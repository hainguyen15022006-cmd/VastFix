// Tải thử nhỏ trên E4 (KHÔNG chạy vào DB chung). Chỉ đọc + gọi gợi ý trùng; không tạo dữ liệu.
//   node --env-file=.env scripts/qa/load-smoke.mjs --out docs/qa-evidence/<thư mục>/load-e4.json
// Số liệu chỉ mô tả máy QA (Windows + Docker Desktop, web chạy `next dev`); không dùng để kết luận production-ready.
import { writeFile } from "node:fs/promises";
import { arg } from "./lib/compose-qa.mjs";

const WEB = "http://127.0.0.1:3100";
const PASSWORD = process.env.CP4_QA_PASSWORD;
async function login(email) {
  const r = await fetch(`${WEB}/api/auth/sign-in/email`, { method: "POST", headers: { "Content-Type": "application/json", Origin: WEB }, body: JSON.stringify({ email, password: PASSWORD }) });
  if (r.status !== 200) throw new Error(`login ${email} ${r.status}`);
  return r.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
}
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)]; };

async function scenario(name, total, concurrency, request) {
  const times = [], codes = {};
  let next = 0;
  const started = performance.now();
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < total) {
      next++;
      const t = performance.now();
      let code;
      try { const r = await request(); code = r.status; await r.arrayBuffer(); } catch { code = "ERR"; }
      times.push(performance.now() - t); codes[code] = (codes[code] ?? 0) + 1;
    }
  }));
  const wall = (performance.now() - started) / 1000;
  const r = { name, total, concurrency, codes, p50ms: Math.round(pct(times, 50)), p95ms: Math.round(pct(times, 95)), maxms: Math.round(Math.max(...times)), rps: +(total / wall).toFixed(1) };
  console.log(JSON.stringify(r));
  return r;
}

const manager = await login("cp4qa.manager@usth.edu.vn");
const reporter = await login("cp4qa.reporter.a@usth.edu.vn");
const area = { kind: "INDOOR", buildingId: "c4020000-0000-4000-8000-000000000001", floorId: "c4030000-0000-4000-8000-000000000001", areaId: "c4040000-0000-4000-8000-000000000001" };
const statuses = ["SUBMITTED", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "AWAITING_REVIEW", "CLOSED"];
// Khởi động (biên dịch route của next dev) trước khi đo.
await fetch(`${WEB}/api/manager/issues`, { headers: { Cookie: manager } });
await fetch(`${WEB}/api/duplicate-suggestions`, { method: "POST", headers: { Cookie: reporter, Origin: WEB, "Content-Type": "application/json" },
  body: JSON.stringify({ description: "khởi động", location: area }) });
const results = [
  await scenario("GET /api/manager/issues (6 trạng thái xoay vòng)", 300, 10, (i = Math.floor(Math.random() * 6)) =>
    fetch(`${WEB}/api/manager/issues?status=${statuses[i]}`, { headers: { Cookie: manager } })),
  await scenario("GET /api/health", 300, 20, () => fetch(`${WEB}/api/health`)),
  await scenario("POST /api/duplicate-suggestions (AI baseline)", 100, 5, () => fetch(`${WEB}/api/duplicate-suggestions`, { method: "POST",
    headers: { Cookie: reporter, Origin: WEB, "Content-Type": "application/json" },
    body: JSON.stringify({ description: "Máy lạnh phòng học số 1 bị chảy nước", proposedCategoryCode: "CP4QA_HVAC", location: area }) })),
];
const out = arg("out");
if (out) await writeFile(out, JSON.stringify({ ranAt: new Date().toISOString(), env: "E4 vastfix-cp4, web next dev trong Docker Desktop (Windows 11)", results }, null, 2));
