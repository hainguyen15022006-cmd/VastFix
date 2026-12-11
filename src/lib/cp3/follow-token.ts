import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { uuid, isRecord } from "@/lib/api";

const ttl = 15 * 60 * 1000;
function sign(value: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("Missing authentication secret");
  return createHmac("sha256", secret).update("vastfix-follow-v1:").update(value).digest();
}

// A short-lived capability scoped to the authenticated recipient and the
// server-returned, effective candidate. Never grants image/detail access.
export function issueFollowToken(userId: string, issueId: string, effectiveIssueId = issueId) {
  const encoded = Buffer.from(JSON.stringify({ userId, issueId, effectiveIssueId, expiresAt: Date.now() + ttl })).toString("base64url");
  return encoded + "." + sign(encoded).toString("base64url");
}

export function followTokenTarget(token: unknown, userId: string, issueId: string) {
  if (typeof token !== "string" || token.length > 1024 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
  const [encoded, signature] = token.split(".");
  const actual = Buffer.from(signature, "base64url"), expected = sign(encoded);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const data: unknown = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!isRecord(data) || !uuid(data.userId) || !uuid(data.issueId) || data.userId !== userId || data.issueId !== issueId ||
      typeof data.expiresAt !== "number" || !Number.isSafeInteger(data.expiresAt) || data.expiresAt <= Date.now()) return null;
    // Old signed CP3 grants implicitly refer to an unmerged anchor.
    return data.effectiveIssueId === undefined ? issueId : uuid(data.effectiveIssueId) ? data.effectiveIssueId : null;
  } catch { return null; }
}
