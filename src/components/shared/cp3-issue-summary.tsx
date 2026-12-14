"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cp3Json } from "@/lib/manager-cp3-api";
import type { IssueSummary } from "@/lib/reporter-workspace";
import { FollowControl } from "@/components/reporter/follow-control";
import { OutcomeControls } from "@/components/reporter/outcome-controls";
import { useSessionRefresh } from "@/components/reporter/session-refresh";
import { Cp3RequestError } from "@/components/manager/cp3-live-manager";

export function Cp3IssueSummary({ id }: { id: string }) {
  const t = useTranslations("Cp3Manager");
  const duong = useTranslations("Duong");
  const status = useTranslations("Status");
  const locale = useLocale();
  const [item, setItem] = useState<IssueSummary | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [revision, setRevision] = useState(0);

  const refresh = useCallback(() => { setItem(null); setError(null); setRevision(n => n + 1); }, []);
  useSessionRefresh(refresh);
  useEffect(() => {
    const controller = new AbortController();
    cp3Json<{ item: IssueSummary }>(`/api/issues/${encodeURIComponent(id)}/summary?locale=${encodeURIComponent(locale)}`, controller.signal)
      .then(data => { if (!controller.signal.aborted) setItem(data.item); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause : new Error()); });
    return () => controller.abort();
  }, [id, locale, revision]);

  return <section className="vf-workflow-panel cp3-layout">
    <h1>{t("issueSummary")}</h1>
    {error && <Cp3RequestError error={error} />}
    {!item && !error && <p role="status">{t("loading")}</p>}
    {item && !error && <div>
      <p className="vf-detail-summary">{item.summary}</p>
      <p>{item.locationLabel}</p>
      <span className="vf-badge">{status(item.status)}</span>
      {item.merged && <p>{duong("effective", { id: item.effectiveIssueId })}</p>}
      {item.status !== "CLOSED" || item.following ? <FollowControl key={item.issueId} id={item.issueId} initial={item.following} onChanged={refresh} /> : null}
      {item.status === "CLOSED" && <OutcomeControls key={item.closeEventId} id={item.issueId} effectiveId={item.effectiveIssueId} closeEventId={item.closeEventId}
        eligible={item.canGiveFeedback} alreadySent={item.hasFeedback} refresh={refresh} />}
    </div>}
    <div><button className="vf-button" disabled={!item && !error} type="button" onClick={refresh}>{t("refresh")}</button></div>
  </section>;
}
