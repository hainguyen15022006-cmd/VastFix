// So hàm calculateSlaDeadline của một nhánh với bảng đáp án oracle (S01–S12, S14) — chỉ tham khảo.
//   node scripts/qa/sla-reference-check.mjs --ref origin/feat/cp34-sla-manager-integration --out ref.json
// Lấy src/lib/cp4/sla-calendar.ts từ ref bằng `git show` (không checkout), thay 2 import bằng stub,
// biên dịch bằng tsx trong thư mục tạm rồi gọi với lịch mẫu QA (T2–T6 08–12, 13–17; P0 240 phút
// liên tục; P1 480; P2 1440; nghỉ 01/01/2027).
import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { arg } from "./lib/compose-qa.mjs";

const ref = arg("ref");
if (!ref) throw new Error("Thiếu --ref");
const commit = execFileSync("git", ["rev-parse", "--short", ref], { encoding: "utf8" }).trim();
let source = execFileSync("git", ["show", `${ref}:src/lib/cp4/sla-calendar.ts`], { encoding: "utf8" });
source = source
  .replace(/import \{ isRecord \} from "@\/lib\/api";/, "const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === \"object\" && v !== null && !Array.isArray(v);")
  .replace(/import \{ bad \} from "\.\/validation";/, "function bad(message: string): never { throw new Error(message); }");
const dir = await mkdtemp(join(tmpdir(), "cp4-sla-"));
const file = join(dir, "sla-calendar.ts");
await writeFile(file, source);
const runner = join(dir, "run.ts");
const vn = (s) => `new Date("${s}+07:00")`;
const cases = [
  ["S01", "2026-12-14T09:00", "P1", "2026-12-15T09:00"], ["S02", "2026-12-14T12:30", "P1", "2026-12-15T12:00"],
  ["S03", "2026-12-14T16:30", "P1", "2026-12-15T16:30"], ["S04", "2026-12-11T15:00", "P1", "2026-12-14T15:00"],
  ["S05", "2026-12-12T10:00", "P1", "2026-12-14T17:00"], ["S06", "2026-12-31T14:00", "P1", "2027-01-04T14:00"],
  ["S07", "2026-12-11T16:00", "P0", "2026-12-11T20:00"], ["S08", "2026-12-14T10:00", "P2", "2026-12-17T10:00"],
  ["S09", "2026-12-14T09:00", "P1", "2026-12-15T09:00"], ["S10", "2026-12-14T07:30", "P1", "2026-12-14T17:00"],
  ["S11", "2026-12-14T17:00", "P1", "2026-12-15T17:00"], ["S12", "2026-12-11T22:00", "P0", "2026-12-12T02:00"],
  ["S14", "2026-12-16T10:00", "P1", "2026-12-17T10:00"],
];
await writeFile(runner, `import { calculateSlaDeadline, parseSlaCalendar } from ${JSON.stringify(pathToFileURL(file).href)};
const calendar = parseSlaCalendar({ workingDays: [1,2,3,4,5], intervals: [{ start: "08:00", end: "12:00" }, { start: "13:00", end: "17:00" }], holidays: ["2027-01-01"], exceptions: [] });
const policy = { p0Minutes: 240, p1Minutes: 480, p2Minutes: 1440, calendar };
const cases = ${JSON.stringify(cases)};
const rows = cases.map(([id, at, p, exp]) => {
  const actual = calculateSlaDeadline(new Date(at + "+07:00"), p, policy).toISOString();
  const expected = new Date(exp + "+07:00").toISOString();
  return { id, startVN: at, priority: p, expectedUTC: expected, actualUTC: actual, result: actual === expected ? "PASS" : "FAIL" };
});
console.log(JSON.stringify(rows));`);
let rows;
try {
  rows = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", runner], { encoding: "utf8" }));
} finally { await rm(dir, { recursive: true, force: true }); }
const summary = { ref, commit, note: "Tham khảo: hàm thuần của nhánh chưa merge vào main; không phải ca hệ thống", pass: rows.filter(r => r.result === "PASS").length, fail: rows.filter(r => r.result === "FAIL").length, rows };
for (const r of rows) console.log(`${r.result} ${r.id} ${r.startVN} ${r.priority} → ${r.actualUTC} (kỳ vọng ${r.expectedUTC})`);
console.log(`Tổng ${summary.pass} PASS, ${summary.fail} FAIL (ref ${ref} @ ${commit})`);
const out = arg("out");
if (out) await writeFile(out, JSON.stringify(summary, null, 2));
void vn;
