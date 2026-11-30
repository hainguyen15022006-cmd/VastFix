import { prisma } from "../../database-starter/src/db";
import { requireDevelopmentDatabase } from "./development-db";

export async function runGrantStaff(defaultReason?: string) {
  try {
    requireDevelopmentDatabase();
    const [staffEmail, managerEmail, ...words] = process.argv.slice(2);
    const reason = words.join(" ").trim() || defaultReason;
    if (!staffEmail?.toLowerCase().endsWith("@usth.edu.vn") || !managerEmail?.toLowerCase().endsWith("@usth.edu.vn") || !reason || reason.length > 2000) {
      throw new Error("Dùng: npm run auth:grant-staff -- staff@usth.edu.vn manager@usth.edu.vn 'Lý do cấp vai'");
    }
    await prisma.$transaction(async tx => {
      // Shares the role-provisioning lock with bootstrap; permission and audit are atomic.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(732019)::text`;
      const actor = await tx.user.findUnique({ where: { email: managerEmail.trim().toLowerCase() } });
      const subject = await tx.user.findUnique({ where: { email: staffEmail.trim().toLowerCase() } });
      if (actor?.role !== "MANAGER" || !actor.emailVerified) throw new Error("Người cấp phải là MANAGER đã xác minh.");
      if (!subject?.emailVerified || subject.role !== "REPORTER") throw new Error("Tài khoản nhận phải là REPORTER đã xác minh.");
      await tx.user.update({ where: { id: subject.id }, data: { role: "STAFF" } });
      await tx.userRoleEvent.create({ data: { subjectUserId: subject.id, actorUserId: actor.id,
        fromRole: "REPORTER", toRole: "STAFF", reason } });
    });
    console.log("Đã cấp STAFF và lưu người cấp/lý do vào nhật ký.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Không thể cấp vai."); process.exitCode = 1;
  } finally { await prisma.$disconnect(); }
}
