import type { NextRequest } from "next/server";
import { ApiError, body, handle, isRecord, json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { getDb } from "@/lib/db";
import { positiveSetting } from "@/lib/duplicate-candidates";
import { requireSameOrigin } from "@/lib/cp3/http";

export function POST(request: NextRequest) {
  return handle(async requestId => {
    requireSameOrigin(request);
    await currentUser(request);
    const input = await body(request);
    const { description } = input;
    if (Object.keys(input).some(key => key !== "description") || typeof description !== "string" ||
        !description.trim() || description.length > 5000) throw new ApiError(422, "VALIDATION_ERROR", "Mô tả phải có từ 1–5000 ký tự");
    const categories = await getDb().category.findMany({ where: { active: true }, orderBy: { code: "asc" }, select: { code: true, nameVi: true, nameEn: true } });
    const empty = { categoryCode: null, confidence: null, modelVersion: null, requestId };
    if (!categories.length) return json({ ...empty, aiStatus: "ok" });
    try {
      const url = new URL("/classify", process.env.FASTAPI_BASE_URL || "http://127.0.0.1:8000");
      const res = await fetch(url, { method: "POST", cache: "no-store", redirect: "error", headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(positiveSetting(process.env.CLASSIFY_TIMEOUT_MS, 5000)),
        body: JSON.stringify({ description, allowed_categories: categories.map(c => ({ code: c.code, name_vi: c.nameVi, name_en: c.nameEn })) }) });
      if (!res.ok) throw new Error("upstream-http");
      const result: unknown = await res.json();
      if (!isRecord(result) || typeof result.model_version !== "string" || !result.model_version.trim() ||
          !((result.category_code === null && result.confidence === null) ||
            (typeof result.category_code === "string" && categories.some(c => c.code === result.category_code) &&
             typeof result.confidence === "number" && Number.isFinite(result.confidence) && result.confidence >= 0 && result.confidence <= 1))) {
        throw new Error("upstream-schema");
      }
      return json({ aiStatus: "ok", categoryCode: result.category_code, confidence: result.confidence, modelVersion: result.model_version, requestId });
    } catch {
      console.warn("Category suggestion unavailable", requestId);
      return json({ ...empty, aiStatus: "unavailable" });
    }
  });
}
