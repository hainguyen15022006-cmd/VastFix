import type { NextRequest } from "next/server";
import { handle, json } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { getDb } from "@/lib/db";

// Supplemental read-only catalog; existing v1 report payloads remain unchanged.
export function GET(request: NextRequest) {
  return handle(async requestId => {
    await currentUser(request);
    const [buildings, categories] = await getDb().$transaction([
      getDb().building.findMany({
        where: { active: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
        select: { id: true, code: true, nameVi: true, nameEn: true, floors: {
          where: { active: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { id: true, nameVi: true, nameEn: true, areas: {
            where: { active: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { id: true, nameVi: true, nameEn: true },
          } },
        } },
      }),
      getDb().category.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { code: "asc" }], select: { code: true, nameVi: true, nameEn: true } }),
    ]);
    return json({ buildings, categories, requestId });
  });
}
