"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { NotificationBell } from "@/components/shared/notification-bell";
import { notificationDestination, type ManagerFeedback, type ManagerOverviewSnapshot,
  type PreviewState, type WorkspaceNotice, type WorkspaceRole } from "@/lib/manager-cp3";
import { Cp3Feedback } from "./cp3-feedback";
import { Cp3Overview } from "./cp3-overview";
import "./cp3-manager.css";

const demoTime = "2026-12-10T03:00:00Z";
const demoId = "11111111-1111-4111-8111-111111111111";
const scenarioStates = ["ready", "loading", "empty", "error"] as const;
const demoRoles = ["MANAGER", "STAFF", "REPORTER"] as const;
const pageSize = 2;

const demoNotices: Record<WorkspaceRole, WorkspaceNotice[]> = {
  MANAGER: [
    { id: "feedback-1", type: "feedbackReceived", referenceId: demoId, createdAt: demoTime, read: false },
    { id: "feedback-2", type: "feedbackReceived", referenceId: demoId, createdAt: demoTime, read: false },
    { id: "feedback-3", type: "feedbackReceived", referenceId: demoId, createdAt: demoTime, read: true },
  ],
  STAFF: [{ id: "assigned-1", type: "assigned", referenceId: demoId, createdAt: demoTime, read: false }],
  REPORTER: [
    { id: "updated-1", type: "reportUpdated", referenceId: demoId, createdAt: demoTime, read: false },
    { id: "followed-1", type: "followedIssueUpdated", referenceId: demoId, createdAt: demoTime, read: true },
  ],
};

const demoFeedback: ManagerFeedback[] = [
  { id: "feedback-1", issueId: demoId, outcome: "unsatisfied", note: "Đèn vẫn chập chờn sau khi sửa.", closedAt: demoTime, reviewed: false },
  { id: "feedback-2", issueId: demoId, outcome: "satisfied", note: "Đèn đã hoạt động bình thường.", closedAt: demoTime, reviewed: true },
];

const demoSnapshot: ManagerOverviewSnapshot = {
  asOf: demoTime,
  counts: { SUBMITTED: 8, TRIAGED: 4, ASSIGNED: 6, IN_PROGRESS: 5, AWAITING_REVIEW: 3, CLOSED: 10 },
  overdueCount: 2,
};

function PreviewWorkspace({ role, state, onRefresh }: {
  role: WorkspaceRole;
  state: PreviewState;
  onRefresh: () => void;
}) {
  const t = useTranslations("Cp3Manager");
  const [items, setItems] = useState(demoNotices[role]);
  const [shown, setShown] = useState(pageSize);
  const [feedback, setFeedback] = useState(demoFeedback);

  function refreshNotifications() {
    setShown(pageSize);
    onRefresh();
  }

  return <div className="cp3-layout">
    <div>
      <NotificationBell
        state={state}
        unreadCount={items.filter(item => !item.read).length}
        items={items.slice(0, shown)}
        hasMore={shown < items.length}
        onRefresh={refreshNotifications}
        onRead={id => setItems(previous => previous.map(item => item.id === id ? { ...item, read: true } : item))}
        onLoadMore={() => setShown(previous => previous + pageSize)}
        renderDestination={item => (
          <span>{t(notificationDestination(role, item) ? "demoDestination" : "destinationPending")}</span>
        )}
      />
    </div>
    {role === "MANAGER" && <>
      <Cp3Overview state={state} snapshot={demoSnapshot} onRefresh={onRefresh} />
      <Cp3Feedback
        state={state}
        items={feedback}
        onReview={id => setFeedback(previous => previous.map(item => item.id === id ? { ...item, reviewed: true } : item))}
        renderIssueAction={() => <span>{t("reopenPending")}</span>}
      />
    </>}
  </div>;
}

export function Cp3ManagerPreview() {
  const t = useTranslations("Cp3Manager");
  const [role, setRole] = useState<WorkspaceRole>("MANAGER");
  const [state, setState] = useState<PreviewState>("ready");

  return <div className="vf-workflow cp3-layout">
    <header className="vf-page-heading">
      <div>
        <h1>{t("previewTitle")}</h1>
        <p>{t("previewNote")}</p>
      </div>
    </header>
    <div className="cp3-actions">
      <label>{t("previewRole")}{" "}
        <select value={role} onChange={event => setRole(event.target.value as WorkspaceRole)}>
          {demoRoles.map(value => <option key={value} value={value}>{t(`role_${value}`)}</option>)}
        </select>
      </label>
      <label>{t("previewState")}{" "}
        <select value={state} onChange={event => setState(event.target.value as PreviewState)}>
          {scenarioStates.map(value => <option key={value} value={value}>{t(`state_${value}`)}</option>)}
        </select>
      </label>
    </div>
    <PreviewWorkspace key={role} role={role} state={state} onRefresh={() => setState("ready")} />
  </div>;
}
