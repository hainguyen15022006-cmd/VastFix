// Separate ports/volumes and private credentials for reproducible local Docker QA.
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
const path = "data/private/cp2-review.env";
await mkdir("data/private", { recursive: true, mode: 0o700 });
const modelDir = process.env.VASTFIX_MODEL_DIR || "./.venv/e5-small";
if (/[\r\n#]/.test(modelDir)) throw new Error("VASTFIX_MODEL_DIR contains unsupported env-file characters");
const values = {
  BETTER_AUTH_SECRET: randomBytes(48).toString("base64url"),
  VASTFIX_DEMO_REPORTER_PASSWORD: randomBytes(24).toString("base64url"),
  VASTFIX_DEMO_STAFF_PASSWORD: randomBytes(24).toString("base64url"),
  VASTFIX_DEMO_MANAGER_PASSWORD: randomBytes(24).toString("base64url"),
  VASTFIX_DB_PORT: "55490", VASTFIX_WEB_PORT: "3300", VASTFIX_MAIL_UI_PORT: "18026", VASTFIX_AI_PORT: "18482",
  VASTFIX_MODEL_DIR: modelDir, CP2_STACK_URL: "http://127.0.0.1:3300", CP2_MAIL_URL: "http://127.0.0.1:18026",
  CP2_STACK_DATABASE_URL: "postgresql://vastfix_dev:vastfix_dev_only@127.0.0.1:55490/vastfix_dev",
  CP2_AI_URL: "http://127.0.0.1:18482", CP2_PROJECT: "vastfix-cp2-review", CP2_ENV_FILE: path,
  CP2_TEST_ACCOUNT_PASSWORD: randomBytes(24).toString("base64url"),
};
try {
  await writeFile(path, Object.entries(values).map(([k, v]) => `${k}=${v}`).join("\n") + "\n", { mode: 0o600, flag: "wx" });
  console.log("Đã tạo cấu hình QA riêng trong data/private; không chia sẻ hoặc commit tệp này.");
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.log("Đã có cấu hình QA riêng; giữ nguyên credentials và cổng hiện tại.");
}
