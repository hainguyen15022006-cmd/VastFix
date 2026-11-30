import assert from "node:assert/strict";
import { test } from "node:test";
import { verificationTransportOptions as options } from "../src/lib/smtp-config";
const base = { NODE_ENV: "production", SMTP_HOST: "smtp.example.test", SMTP_PORT: "587", MAIL_FROM: "fixture@example.test" } as NodeJS.ProcessEnv;
test("production SMTP keeps required TLS", () => {
  assert.equal(options(base).requireTLS, true);
  assert.equal(options(base).ignoreTLS, undefined);
});
test("explicit internal Mailpit uses plaintext on its fixture port", () => {
  const value = options({ ...base, SMTP_HOST: "mailpit", SMTP_PORT: "1025", SMTP_ALLOW_INSECURE_LOCAL: "true" });
  assert.equal(value.ignoreTLS, true); assert.equal(value.requireTLS, undefined);
});
test("plaintext fixture flag cannot be used with an external host or credentials", () => {
  assert.throws(() => options({ ...base, SMTP_ALLOW_INSECURE_LOCAL: "true" }));
  assert.throws(() => options({ ...base, SMTP_HOST: "mailpit", SMTP_PORT: "1025", SMTP_ALLOW_INSECURE_LOCAL: "true", SMTP_USER: "secret" }));
});
test("invalid SMTP configuration fails before sending", () => {
  assert.throws(() => options({ ...base, SMTP_PORT: "0" }));
  assert.throws(() => options({ ...base, SMTP_HOST: "" }));
});
