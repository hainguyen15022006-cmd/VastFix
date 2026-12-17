"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Timestamp } from "@/components/reporter/cp2-common";
import type { ManagerAction, ManagerDetail } from "@/lib/manager-workflow";

export function Cp4IssueSla({ issue, busy, submit }: { issue: ManagerDetail; busy: boolean;
  submit: (action: ManagerAction, body: Record<string, unknown>) => void }) {
  const t = useTranslations("Cp4");
  const [priority, setPriority] = useState(issue.priority ?? "P1");
  const [dueAt, setDueAt] = useState("");
  const [reason, setReason] = useState("");
  const editable = issue.automaticDeadline && !!issue.priority && !issue.reviewRequired && !issue.mergedIntoIssueId &&
    issue.status !== "SUBMITTED" && issue.status !== "CLOSED";
  if (!editable && !issue.sla?.length && !issue.recurrenceOfIssueId && !issue.recurrences?.length) return null;
  return <div>
    {(editable || !!issue.sla?.length) && <section className="vf-cp4-group">
      <h3>{t("sla")}</h3>
      {!!issue.sla?.length && <ol>{issue.sla.map(cycle => <li key={cycle.cycleNo}>
        <strong>{t("cycleNumber", { cycle: cycle.cycleNo })}</strong> · <Timestamp value={cycle.startedAt} />
        {cycle.endedAt ? <> → <Timestamp value={cycle.endedAt} /></> : ` · ${t("active")}`}
        <ul>{cycle.deadlines.map(row => <li key={row.revision}>
          {t(row.source)} · {row.priority} · <Timestamp value={row.dueAt} />
          {row.policy && ` · ${t("policyRevision", { revision: row.policy.revision })}${row.policy.provisional ? ` · ${t("provisional")}` : ""}`}
          {row.overrideReason && <p>{row.overrideReason}</p>}
        </li>)}</ul>
      </li>)}</ol>}
      {editable && <fieldset disabled={busy}>
        <div className="vf-workflow-fields">
          <label>{t("priority")}<select value={priority} onChange={e => setPriority(e.target.value as typeof priority)}><option>P0</option><option>P1</option><option>P2</option></select></label>
          <label>{t("newDeadline")} (UTC+07:00)<input type="datetime-local" value={dueAt} onChange={e => setDueAt(e.target.value)} /></label>
          <label>{t("reason")}<input value={reason} maxLength={5000} onChange={e => setReason(e.target.value)} /></label>
        </div>
        <div className="vf-cp2-toolbar">
          <button type="button" className="vf-button" disabled={priority === issue.priority || !reason.trim()} onClick={() => submit("priority", { priority, reason: reason.trim() })}>{t("recalculatePriority")}</button>
          <button type="button" className="vf-button" disabled={!dueAt || !reason.trim()} onClick={() => submit("override-deadline", { dueAt: `${dueAt}:00+07:00`, reason: reason.trim() })}>{t("overrideDeadline")}</button>
        </div>
      </fieldset>}
    </section>}
    {(issue.recurrenceOfIssueId || !!issue.recurrences?.length) && <section className="vf-cp4-group vf-cp4-break">
      <h3>{t("recurrenceHistory")}</h3>
      {issue.recurrenceOfIssueId && <p>{t("priorIssue")} <Link href={`/manager/issues/${issue.recurrenceOfIssueId}`}>{issue.recurrenceOfIssueId}</Link></p>}
      {!!issue.recurrences?.length && <ul>{issue.recurrences.map(row => <li key={row.id}>
        <Link href={`/manager/issues/${row.id}`}>{row.id}</Link> · <Timestamp value={row.createdAt} />
      </li>)}</ul>}
    </section>}
  </div>;
}
