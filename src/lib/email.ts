import "server-only";
import nodemailer from "nodemailer";
import { verificationTransportOptions } from "./smtp-config";

export async function sendVerificationEmail(email: string, url: string) {
  const transporter = nodemailer.createTransport(verificationTransportOptions());
  await transporter.sendMail({
    from: process.env.MAIL_FROM!, to: email, subject: "VastFix - Xác minh địa chỉ email",
    text: `Bạn vừa đăng ký VastFix. Mở liên kết để xác minh email (hết hạn sau 1 giờ):\n\n${url}\n\nNếu bạn không đăng ký, có thể bỏ qua thư này.`,
  });
}
