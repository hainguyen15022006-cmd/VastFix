import type { IssueStatus } from "./manager-issues";
import type { ManagerFeedback, WorkspaceNotice, WorkspaceRole } from "./manager-cp3";

export class Cp3ApiError extends Error {
  constructor(readonly status: number) { super(`CP3 request failed (${status})`); }
}

export async function cp3Json<T>(path: string, signal: AbortSignal, patch?: { reviewNote: string } | true): Promise<T> {
  const response = await fetch(path, {
    signal, credentials: "same-origin", cache: "no-store",
    method: patch ? "PATCH" : "GET",
    headers: patch && patch !== true ? { "Content-Type": "application/json" } : undefined,
    body: patch && patch !== true ? JSON.stringify(patch) : undefined,
  });
  if (!response.ok) throw new Cp3ApiError(response.status);
  return response.json() as Promise<T>;
}

export function accessLost(error: unknown) {
  return error instanceof Cp3ApiError && (error.status === 401 || error.status === 403);
}

export type Cp3Viewer = { id: string; role: WorkspaceRole };
export type Cp3Page<T> = { items: T[]; nextCursor: string | null };
export type NoticeDto = {
  id: string;
  type: string;
  payload: { issueId?: string; reportId?: string; anchorIssueId?: string; feedbackId?: string };
  createdAt: string;
  readAt: string | null;
};
export type NoticePage = Cp3Page<NoticeDto> & { unreadCount: number };
export type FeedbackDto = {
  id: string; issueId: string; closeEventId: string; closedAt: string;
  outcome: "SATISFIED" | "UNSATISFACTORY"; note: string | null;
  reviewedAt: string | null; reviewNote: string | null;
};
export type OverviewDto = { asOf: string; byStatus: Record<IssueStatus, number>; overdueCount: number; total: number };

export function noticeModel(dto: NoticeDto): WorkspaceNotice | null {
  const base = { id: dto.id, createdAt: dto.createdAt, read: dto.readAt !== null };
  switch (dto.type) {
    case "ISSUE_ASSIGNED":
      return { ...base, type: "assigned", referenceId: dto.payload.issueId ?? "" };
    case "ISSUE_STATUS_CHANGED":
      return dto.payload.reportId
        ? { ...base, type: "reportUpdated", referenceId: dto.payload.reportId }
        : { ...base, type: "followedIssueUpdated", referenceId: dto.payload.anchorIssueId ?? "" };
    case "OUTCOME_FEEDBACK_UNSATISFACTORY":
      return { ...base, type: "feedbackReceived", referenceId: dto.payload.feedbackId ?? "" };
    case "SLA_NEAR_DUE":
    case "SLA_OVERDUE":
      return { ...base, type: dto.type === "SLA_NEAR_DUE" ? "slaNearDue" : "slaOverdue", referenceId: dto.payload.issueId ?? "" };
    default:
      return null;
  }
}

export function feedbackModel(dto: FeedbackDto): ManagerFeedback {
  return {
    id: dto.id, issueId: dto.issueId, closeEventId: dto.closeEventId, closedAt: dto.closedAt, note: dto.note,
    outcome: dto.outcome === "SATISFIED" ? "satisfied" : "unsatisfied",
    reviewed: dto.reviewedAt !== null,
  };
}
