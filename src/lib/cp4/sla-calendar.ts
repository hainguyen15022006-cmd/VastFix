import { isRecord } from "@/lib/api";
import { bad } from "./validation";

export const SLA_TIME_ZONE = "Asia/Ho_Chi_Minh";
const minuteMs = 60_000;
const dayMs = 24 * 60 * minuteMs;
// CP4 campus calendar uses Vietnam's UTC+07:00 local civil time.
const localOffset = 7 * 60 * minuteMs;

type Interval = { start: string; end: string };
export type SlaCalendar = {
  workingDays: number[];
  intervals: Interval[];
  holidays: string[];
  exceptions: { date: string; intervals: Interval[] }[];
};
export type SlaPriority = "P0" | "P1" | "P2";

function localDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) bad("Ngày phải theo YYYY-MM-DD");
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) bad("Ngày không hợp lệ");
  return value;
}

function localMinutes(time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function intervals(value: unknown, allowEmpty = false): Interval[] {
  if (!Array.isArray(value) || (!allowEmpty && !value.length)) bad("Cần danh sách khung giờ làm việc");
  const result = value.map(interval => {
    if (!isRecord(interval) || Object.keys(interval).some(key => key !== "start" && key !== "end") ||
        typeof interval.start !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(interval.start) ||
        typeof interval.end !== "string" || !/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/.test(interval.end) ||
        interval.start >= interval.end) bad("Khung giờ phải cùng ngày và có start trước end");
    return { start: interval.start, end: interval.end };
  }).sort((a, b) => a.start.localeCompare(b.start));
  if (result.some((interval, i) => i > 0 && result[i - 1].end > interval.start)) bad("Các khung giờ bị chồng");
  return result;
}

export function parseSlaCalendar(value: unknown): SlaCalendar {
  if (!isRecord(value) || Object.keys(value).some(key => !["workingDays", "intervals", "holidays", "exceptions"].includes(key))) {
    bad("Lịch làm việc không hợp lệ");
  }
  const { workingDays, holidays, exceptions } = value;
  if (!Array.isArray(workingDays) || !workingDays.length ||
      workingDays.some(day => !Number.isInteger(day) || day < 1 || day > 7) ||
      new Set(workingDays).size !== workingDays.length || !Array.isArray(holidays) || !Array.isArray(exceptions)) {
    bad("Cần ngày làm việc ISO 1–7 và danh sách ngày nghỉ, ngoại lệ");
  }
  const parsedHolidays = holidays.map(localDate);
  const parsedExceptions = exceptions.map(exception => {
    if (!isRecord(exception) || Object.keys(exception).some(key => key !== "date" && key !== "intervals")) {
      bad("Ngoại lệ lịch không hợp lệ");
    }
    return { date: localDate(exception.date), intervals: intervals(exception.intervals, true) };
  });
  if (new Set(parsedHolidays).size !== parsedHolidays.length ||
      new Set(parsedExceptions.map(exception => exception.date)).size !== parsedExceptions.length) {
    bad("Ngày nghỉ hoặc ngoại lệ bị lặp");
  }
  return {
    workingDays: [...workingDays].sort((a, b) => a - b),
    intervals: intervals(value.intervals),
    holidays: parsedHolidays.sort(),
    exceptions: parsedExceptions.sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function calculateSlaDeadline(
  startedAt: Date, priority: SlaPriority,
  policy: { p0Minutes: number; p1Minutes: number; p2Minutes: number; calendar: SlaCalendar },
): Date {
  if (priority === "P0") return new Date(startedAt.getTime() + policy.p0Minutes * minuteMs);

  const calendar = policy.calendar;
  const workingDays = new Set(calendar.workingDays);
  const holidays = new Set(calendar.holidays);
  const exceptions = new Map(calendar.exceptions.map(exception => [exception.date, exception.intervals]));
  const localStart = startedAt.getTime() + localOffset;
  const firstDay = Math.floor(localStart / dayMs) * dayMs;
  let remaining = (priority === "P1" ? policy.p1Minutes : policy.p2Minutes) * minuteMs;

  // Bound the preview if a malformed or extremely sparse calendar cannot produce a deadline.
  for (let day = firstDay; day < firstDay + 3660 * dayMs; day += dayMs) {
    const date = new Date(day);
    const dayKey = date.toISOString().slice(0, 10);
    const normalDay = workingDays.has(date.getUTCDay() || 7) && !holidays.has(dayKey);
    const slots = exceptions.get(dayKey) ?? (normalDay ? calendar.intervals : []);
    for (const slot of slots) {
      const start = Math.max(localStart, day + localMinutes(slot.start) * minuteMs);
      const end = day + localMinutes(slot.end) * minuteMs;
      if (start >= end) continue;
      if (end - start >= remaining) return new Date(start + remaining - localOffset);
      remaining -= end - start;
    }
  }
  bad("Không tìm thấy đủ giờ làm việc trong lịch");
}
