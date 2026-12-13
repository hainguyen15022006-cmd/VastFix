import { ApiError, uuid } from "@/lib/api";
import { insideCampus } from "./campus";
import { isWriteConflict } from "@/lib/workflow/locks";

export function bad(message: string): never { throw new ApiError(400, "BAD_REQUEST", message); }
export function missing(): never { throw new ApiError(404, "NOT_FOUND", "Không tìm thấy dữ liệu"); }
export function conflict(message = "Dữ liệu vừa thay đổi, hãy tải lại"): never { throw new ApiError(409, "PLATFORM_CONFLICT", message); }
export function writeError(error: unknown): never {
  if (isWriteConflict(error) || (error && typeof error === "object" && "code" in error && error.code === "P2002")) conflict();
  throw error;
}
export function id(value: unknown) { if (!uuid(value)) bad("Mã UUID không hợp lệ"); return value.toLowerCase(); }
export function fields(input: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(input).some(key => !allowed.includes(key))) bad("Yêu cầu chứa trường không hợp lệ");
}
export function text(value: unknown, label: string, max = 200) {
  if (typeof value !== "string" || !value.trim() || value.length > max) bad(label + " không hợp lệ");
  return value.trim();
}
export function integer(value: unknown, label: string, min = 0, max = 2147483647) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) bad(label + " không hợp lệ");
  return value;
}
export function coordinatePair(latitude: unknown, longitude: unknown) {
  if (latitude === null && longitude === null) return { latitude: null, longitude: null };
  if (typeof latitude !== "number" || typeof longitude !== "number" || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude)>90 || Math.abs(longitude)>180) bad("Cần cặp tọa độ hợp lệ hoặc cả hai null");
  if (!insideCampus(latitude, longitude)) bad("Tọa độ ngoài phạm vi khuôn viên đã cấu hình");
  return { latitude, longitude };
}
