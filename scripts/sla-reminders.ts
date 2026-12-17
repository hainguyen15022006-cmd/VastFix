import { setTimeout as delay } from "node:timers/promises";
import { prisma } from "../database-starter/src/db";
import { publishSlaReminders } from "../src/lib/cp4/sla-reminders";

async function main() {
  const args = process.argv.slice(2);
  const watch = args.length === 1 && args[0] === "--watch";
  if (args.length && !watch && !(args.length === 1 && args[0] === "--once")) throw new Error("Dùng: npm run sla:reminders -- [--once | --watch]");
  if (process.env.VASTFIX_CP4_SLA !== "1") {
    console.log(JSON.stringify({ job: "sla-reminders", status: "disabled" }));
    return;
  }
  const seconds = Number(process.env.VASTFIX_SLA_POLL_SECONDS ?? 60);
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 3600) throw new Error("VASTFIX_SLA_POLL_SECONDS phải từ 5 đến 3600");
  const stop = new AbortController();
  process.once("SIGTERM", () => stop.abort());
  process.once("SIGINT", () => stop.abort());
  do {
    const at = new Date();
    try {
      console.log(JSON.stringify({ job: "sla-reminders", status: "ok", at, ...await publishSlaReminders(prisma, at) }));
    } catch (error) {
      if (!watch) throw error;
      console.error(JSON.stringify({ job: "sla-reminders", status: "retry", at, error: error instanceof Error ? error.name : "Unknown" }));
    }
    if (watch && !stop.signal.aborted) await delay(seconds * 1000, undefined, { signal: stop.signal }).catch(error => {
      if (error.name !== "AbortError") throw error;
    });
  } while (watch && !stop.signal.aborted);
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
