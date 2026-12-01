export function requireDevelopmentDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (process.env.NODE_ENV === "production" || !["postgres:", "postgresql:"].includes(url.protocol)
    || !["localhost", "127.0.0.1", "[::1]", "db"].includes(url.hostname)) {
    throw new Error("Lệnh này chỉ dùng cho DB phát triển trên localhost/127.0.0.1/db.");
  }
}
