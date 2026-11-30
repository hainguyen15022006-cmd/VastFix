// CP2 frontend proposal; see docs/Checkpoint2_Duong_Contract.md. No runtime fixtures.
export const statuses = ["SUBMITTED", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "AWAITING_REVIEW", "CLOSED"] as const;
export type Status = typeof statuses[number];
export type Photo = { id: string };
export type Entry = { id: string; description: string; locationLabel: string; status: Status; updatedAt: string };
export type Event = { id: string; type: string; note: string | null; createdAt: string };
export type Detail = Entry & {
  version: number; dueAt: string | null; merged: boolean; reviewRequired: boolean;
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
  if (!Array.isArray(d.items) || !d.items.every(entry) || !(d.nextCursor === null || (str(d.nextCursor) && d.nextCursor.length > 0))) throw new Cp2Error(502);
  return d as unknown as PageData;
}
export async function getDetail(path: string, signal: AbortSignal): Promise<Detail> {
  const d = await request(path, signal);
  if (!isDetail(d.item)) throw new Cp2Error(502);
  return d.item;
}
export async function act(id: string, action: "start" | "progress" | "submit", body: Record<string, unknown>, signal: AbortSignal) {
  const d = await request(`/api/staff/issues/${encodeURIComponent(id)}/${action}`, signal, body);
  if (!isDetail(d.item)) throw new Cp2Error(502);
  return d.item;
}
export async function upload(file: File, purpose: "REPORT" | "COMPLETION", issueId: string | undefined, signal: AbortSignal) {
  const body = new FormData(); body.set("file", file); body.set("purpose", purpose);
  if (issueId) body.set("issueId", issueId);
  const d = await request("/api/uploads", signal, body);
  if (!obj(d.photo) || !uuid(d.photo.id)) throw new Cp2Error(502);
  return d.photo.id;
}
export const cp2Failure = (e: unknown) => e instanceof Cp2Error ? e : new Cp2Error(0);
