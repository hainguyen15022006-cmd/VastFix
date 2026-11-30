// Dry run by default. Never selects photos attached to a Report or submission event.
import { lstat, unlink } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { prisma } from "../database-starter/src/db";
import { requireDevelopmentDatabase } from "./lib/development-db";

async function main() {
  requireDevelopmentDatabase();
  const args = process.argv.slice(2), apply = args.includes("--apply");
  if (args.some(a => a !== "--apply")) throw new Error("Dùng: npm run photos:cleanup -- [--apply]");
  const root = resolve(process.env.VASTFIX_UPLOAD_DIR || "data/private/photos"), publicDir = resolve("public");
  if (root === publicDir || root.startsWith(publicDir + sep)) throw new Error("Không dọn dữ liệu trong public.");
  const info = await lstat(root).catch(() => null);
  if (!info?.isDirectory() || info.isSymbolicLink()) throw new Error("Thư mục ảnh phải là thư mục riêng tư thật.");
  const cutoff = new Date(Date.now() - 7 * 86400000);
  const candidates = await prisma.photo.findMany({ where: { reportId: null, submissionEventId: null, createdAt: { lt: cutoff } },
    select: { id: true, storageKey: true }, take: 500, orderBy: { createdAt: "asc" } });
  let removed = 0;
  for (const candidate of candidates) {
    if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}\.(jpg|png|webp)$/.test(candidate.storageKey)) throw new Error("storageKey không hợp lệ; không dọn.");
    if (!apply) continue;
    const key = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Photo" WHERE id = ${candidate.id}::uuid FOR UPDATE`;
      const photo = await tx.photo.findUnique({ where: { id: candidate.id } });
      if (!photo || photo.reportId || photo.submissionEventId || photo.createdAt >= cutoff) return null;
      await tx.photo.delete({ where: { id: photo.id } });
      return photo.storageKey;
    });
    if (key) {
      await unlink(resolve(root, key)).catch(error => { if (error.code !== "ENOENT") throw error; });
      removed++;
    }
  }
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", olderThanDays: 7, candidates: candidates.length, removed,
    note: "Chỉ ảnh nháp chưa gắn Report/submission; tối đa 500/lượt. Không tự xóa tệp mồ côi hoặc ảnh đã nộp." }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
