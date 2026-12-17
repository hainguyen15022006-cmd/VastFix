// Adapts the merged CP2 backend contract into reporter/staff view models.
import { isManagerDetail } from "./manager-workflow";
export const statuses = ["SUBMITTED", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "AWAITING_REVIEW", "CLOSED"] as const;
export type Status = typeof statuses[number];
export type Photo = { id: string };
export type Entry = { id: string; description: string; locationLabel: string; status: Status; updatedAt: string };
export type Event = { id: string; type: string; note: string | null; createdAt: string };
export type Detail = Entry & {
  issueId?: string; effectiveIssueId?: string; recurrenceOfIssueId?: string | null; closeEventId?: string | null; canGiveFeedback?: boolean; hasFeedback?: boolean;
  locationDetail?: string | null; version: number; dueAt: string | null; merged: boolean; reviewRequired: boolean;
  photos: Photo[]; evidencePhotos: Photo[]; events: Event[]; returnReason: string | null;
};
export type PageData = { items: Entry[]; nextCursor: string | null };
export class Cp2Error extends Error {
  constructor(public status: number, public requestId?: string) { super(String(status)); }
}
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === "string";
export const uuid = (v: unknown): v is string => str(v) && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(v);
const date = (v: unknown) => str(v) && /T.*(Z|[+-]\d{2}:\d{2})$/.test(v) && Number.isFinite(Date.parse(v));
const entry = (v: unknown): v is Entry & Record<string, unknown> => obj(v) && uuid(v.id) && str(v.description) && str(v.locationLabel)
  && statuses.includes(v.status as Status) && date(v.updatedAt);
const photos = (v: unknown): v is Photo[] => Array.isArray(v) && v.every(p => obj(p) && uuid(p.id));
export const isDetail = (v: unknown): v is Detail => entry(v) && obj(v) && Number.isSafeInteger(v.version) && Number(v.version) >= 0
  && (v.locationDetail === undefined || v.locationDetail === null || str(v.locationDetail))
  && (v.dueAt === null || date(v.dueAt)) && typeof v.merged === "boolean" && typeof v.reviewRequired === "boolean"
  && photos(v.photos) && photos(v.evidencePhotos) && (v.returnReason === null || str(v.returnReason))
  && Array.isArray(v.events) && v.events.every(e => obj(e) && uuid(e.id) && str(e.type) && (e.note === null || str(e.note)) && date(e.createdAt));

async function request(path: string, signal: AbortSignal, body?: Record<string, unknown> | FormData) {
  const multipart = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(path, { method: body ? "POST" : "GET", signal, credentials: "same-origin", cache: "no-store",
      headers: { Accept: "application/json", ...(body && !multipart ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: multipart ? body : JSON.stringify(body) } : {}) });
  } catch { throw new Cp2Error(0); }
  const data: unknown = await response.json().catch(() => null);
  const requestId = obj(data) && str(data.requestId) ? data.requestId : undefined;
  if (!response.ok) throw new Cp2Error(response.status, requestId);
  if (!obj(data) || !uuid(data.requestId)) throw new Cp2Error(502, requestId);
  return data;
}
export async function getPage(path: string, signal: AbortSignal): Promise<PageData> {
  const d = await request(path, signal);
  if (path.startsWith("/api/staff/")) {
    if (!Array.isArray(d.items)) throw new Cp2Error(502);
    d.items = d.items.map(v => obj(v) ? { id: v.issueId, description: v.summary, locationLabel: v.locationLabel, status: v.status, updatedAt: v.createdAt } : v);
  }
  if (!Array.isArray(d.items) || !d.items.every(entry) || !(d.nextCursor === null || (str(d.nextCursor) && d.nextCursor.length > 0))) throw new Cp2Error(502);
  return d as unknown as PageData;
}
export async function getDetail(path: string, signal: AbortSignal): Promise<Detail> {
  const d = await request(path, signal);
  if (path.startsWith("/api/staff/")) {
    if (!isManagerDetail(d.issue)) throw new Cp2Error(502);
    const issue = d.issue;
    const origin = issue.reports.find(r => r.reportId === issue.originReportId);
    if (!origin) throw new Cp2Error(502);
    const lastReturn = [...issue.history].reverse().find(e => e.eventType === "WORK_RETURNED");
    const result = {
      id: issue.id, description: origin.description, locationLabel: origin.locationLabel, locationDetail: origin.location?.detail ?? null, status: issue.status,
      updatedAt: issue.history.at(-1)?.occurredAt ?? issue.createdAt, version: issue.version,
      dueAt: issue.dueAt, merged: issue.mergedIntoIssueId !== null, reviewRequired: issue.reviewRequired,
      photos: issue.reports.flatMap(r => r.photos.map(p => ({ id: p.photoId }))),
      evidencePhotos: issue.history.flatMap(e => e.evidencePhotos.map(p => ({ id: p.photoId }))),
      returnReason: issue.status === "IN_PROGRESS" ? lastReturn?.details.reason ?? null : null,
      events: issue.history.map(e => ({ id: e.id, type: e.eventType, createdAt: e.occurredAt,
        note: [e.details.progressNote, e.details.materials, e.details.completionNote, e.details.reason].filter(str).join("\n") || null })),
    };
    if (!isDetail(result)) throw new Cp2Error(502);
    return result;
  }
  if (!isDetail(d.item)) throw new Cp2Error(502);
  return d.item;
}
export async function act(id: string, action: "start" | "progress" | "submit", body: Record<string, unknown>, signal: AbortSignal, locale = "vi") {
  const d = await request(`/api/staff/issues/${encodeURIComponent(id)}/${action}`, signal, body);
  if (!obj(d.issue) || d.issue.id !== id || !Number.isSafeInteger(d.issue.version) || !statuses.includes(d.issue.status as Status)) throw new Cp2Error(502);
  return getDetail(`/api/staff/issues/${encodeURIComponent(id)}?locale=${encodeURIComponent(locale)}`, signal);
}
export async function upload(file: File, purpose: "REPORT" | "WORK_EVIDENCE", issueId: string | undefined, signal: AbortSignal) {
  const body = new FormData(); body.set("file", file); body.set("purpose", purpose);
  if (issueId) body.set("issueId", issueId);
  const d = await request("/api/uploads", signal, body);
  if (!obj(d.photo) || !uuid(d.photo.photoId)) throw new Cp2Error(502);
  return d.photo.photoId;
}
export async function deleteDraft(id: string, signal: AbortSignal) {
  const response = await fetch(`/api/photos/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin", cache: "no-store", signal });
  if (!response.ok && response.status !== 404) throw new Cp2Error(response.status);
}
export const cp2Failure = (e: unknown) => e instanceof Cp2Error ? e : new Cp2Error(0);
