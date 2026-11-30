export function verificationTransportOptions(env: NodeJS.ProcessEnv = process.env) {
  const host = env.SMTP_HOST, port = Number(env.SMTP_PORT);
  if (!host || !Number.isInteger(port) || port < 1 || !env.MAIL_FROM) throw new Error("Missing SMTP configuration");
  const localMailpit = env.SMTP_ALLOW_INSECURE_LOCAL === "true";
  if (localMailpit && (!["localhost", "127.0.0.1", "::1", "mailpit"].includes(host) || port !== 1025 || env.SMTP_USER || env.SMTP_PASSWORD)) {
    throw new Error("Plaintext SMTP is only supported for the local unauthenticated Mailpit fixture.");
  }
  return {
    host, port, secure: env.SMTP_SECURE === "true",
    ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } } : {}),
    ...(localMailpit ? { ignoreTLS: true } : env.NODE_ENV === "production" ? { requireTLS: true } : {}),
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
  };
}
