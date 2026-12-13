import type { NextRequest } from "next/server";
import { ApiError, body, handle, json, uuid } from "@/lib/api";
import { currentUser } from "@/lib/current-user";
import { requestLocale } from "@/lib/request-locale";
import { changeFollow } from "@/lib/cp3/follows";
import { requireSameOrigin } from "@/lib/cp3/http";
import { getDb } from "@/lib/db";
type Context = { params: Promise<{ id: string }> };

export function POST(request: NextRequest, context: Context) {
  return handle(async requestId => {
    requireSameOrigin(request);
    const user = await currentUser(request);
    const { id } = await context.params;
    const input = await body(request);
    if (Object.keys(input).some(key => key !== "followToken") ||
        (input.followToken !== undefined && typeof input.followToken !== "string")) throw new ApiError(400, "BAD_REQUEST", "Yêu cầu theo dõi không hợp lệ");
    return json({ ...await changeFollow(user, id, true, input.followToken, requestLocale(request, user.locale)), requestId });
  });
}
export function DELETE(request: NextRequest, context: Context) {
  return handle(async requestId => {
    requireSameOrigin(request);
    const user = await currentUser(request);
    const { id: raw } = await context.params;
    if (!uuid(raw)) throw new ApiError(400, "BAD_REQUEST", "Mã sự cố không hợp lệ");
    const id = raw.toLowerCase();
    // A missing anchor/follow and a repeated deletion have the same result.
    if (!await getDb().issueFollow.findUnique({ where: { userId_issueId: { userId: user.id, issueId: id } }, select: { id: true } })) {
      return json({ issueId: id, following: false, requestId });
    }
    return json({ ...await changeFollow(user, id, false, undefined, requestLocale(request, user.locale)), requestId });
  });
}
