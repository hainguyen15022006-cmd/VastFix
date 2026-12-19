"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { ManagerFeedback, PreviewState } from "@/lib/manager-cp3";

export function Cp3Feedback({ state, items, onReview, renderIssueAction, filter }: {
  state: PreviewState;
  items: ManagerFeedback[];
  onReview?: (id: string) => void;
  renderIssueAction: (item: ManagerFeedback) => React.ReactNode;
  filter?: { onlyUnreviewed: boolean; onChange: (value: boolean) => void };
}) {
  const t = useTranslations("Cp3Manager");
  const format = useFormatter();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const visible = !filter && onlyUnread ? items.filter(item => !item.reviewed) : items;

  return <section className="vf-workflow-panel">
    <h2>{t("feedback")}</h2>
    <label className="cp3-actions">
      <input type="checkbox" checked={filter?.onlyUnreviewed ?? onlyUnread} onChange={event => (filter?.onChange ?? setOnlyUnread)(event.target.checked)} />
      {t("unreviewedOnly")}
    </label>
    {state === "loading" && <p role="status">{t("loading")}</p>}
    {state === "error" && <p role="alert">{t("loadError")}</p>}
    {(state === "empty" || (state === "ready" && visible.length === 0)) && <p role="status">{t("feedbackEmpty")}</p>}
    {state === "ready" && visible.length > 0 && <ul className="cp3-list">
      {visible.map(item => <li key={item.id}>
        <details>
          <summary>
            {t(item.outcome)}
            {" · "}
            <span className="vf-badge">{t(item.reviewed ? "reviewed" : "unreviewed")}</span>
          </summary>
          <p>{t("issueReference", { id: item.issueId })}</p>
          <p>{t("closure", { time: format.dateTime(new Date(item.closedAt), {
            dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
          }) })}</p>
          {item.closeEventId && <p className="vf-reference">{t("closureReference", { id: item.closeEventId })}</p>}
          {item.note && <p>{item.note}</p>}
          <div className="cp3-actions">
            {onReview && <button className="vf-button" type="button" aria-disabled={item.reviewed} onClick={() => { if (!item.reviewed) onReview(item.id); }}>
              {t(item.reviewed ? "reviewed" : "recordReview")}
            </button>}
            {renderIssueAction(item)}
          </div>
        </details>
      </li>)}
    </ul>}
  </section>;
}
