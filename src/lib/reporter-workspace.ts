import { Cp2Error, type Status } from "./cp2-api";

export type IssueSummary = {
  issueId: string; effectiveIssueId: string; merged: boolean; status: Status; summary: string;
  locationLabel: string; following: boolean; closeEventId: string | null; hasFeedback: boolean; canGiveFeedback: boolean;
};
export type FollowedPage = { items: IssueSummary[]; nextCursor: string | null };
export async function workspaceJson<T>(path: string, signal: AbortSignal, method = "GET", body?: object): Promise<T> {
  const response = await fetch(path, { signal, method, cache: "no-store", credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined });
  if (!response.ok) throw new Cp2Error(response.status);
  return response.json() as Promise<T>;
}
export const issuePath = (id: string) => "/api/issues/" + encodeURIComponent(id);
