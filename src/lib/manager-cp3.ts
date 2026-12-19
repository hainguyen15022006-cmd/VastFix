import type { IssueStatus } from "./manager-issues";

export type WorkspaceRole = "REPORTER" | "STAFF" | "MANAGER";
export type NoticeType = "assigned" | "reportUpdated" | "followedIssueUpdated" | "feedbackReceived" | "slaNearDue" | "slaOverdue";

// View models for the frontend. Map the approved HTTP response into these models.
export type WorkspaceNotice = {
  id: string;
  type: NoticeType;
  referenceId: string;
  createdAt: string;
  read: boolean;
};

export type ManagerFeedback = {
  id: string;
  issueId: string;
  closeEventId?: string;
  outcome: "satisfied" | "unsatisfied";
  note: string | null;
  closedAt: string;
  reviewed: boolean;
};

export type ManagerOverviewSnapshot = {
  asOf: string;
  counts: Record<IssueStatus, number>;
  overdueCount: number;
};

export type PreviewState = "ready" | "loading" | "empty" | "error";

export function notificationDestination(role: WorkspaceRole, notice: WorkspaceNotice): string | null {
  const { referenceId, type } = notice;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(referenceId)) return null;
  if (type === "slaNearDue" || type === "slaOverdue") {
    if (role === "MANAGER") return `/manager/issues/${referenceId}`;
    if (role === "STAFF") return `/staff/issues/${referenceId}`;
    return null;
  }
  if (role === "STAFF" && type === "assigned") return `/staff/issues/${referenceId}`;
  if (type === "reportUpdated") return `/my-reports/${referenceId}`;
  if (type === "followedIssueUpdated") return `/issues/${referenceId}/summary`;
  if (role === "MANAGER" && type === "feedbackReceived") return `/manager/feedback/${referenceId}`;
  return null;
}
