import { ApiError } from "@/lib/api";

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if ((origin !== null && origin !== new URL(process.env.BETTER_AUTH_URL || request.url).origin) ||
      request.headers.get("sec-fetch-site") === "cross-site") {
    throw new ApiError(403, "FORBIDDEN", "Nguồn yêu cầu không hợp lệ");
  }
}
