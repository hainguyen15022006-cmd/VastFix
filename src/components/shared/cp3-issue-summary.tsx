"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cp3Json } from "@/lib/manager-cp3-api";
import type { IssueStatus } from "@/lib/manager-issues";
import { Cp3RequestError } from "@/components/manager/cp3-live-manager";

type SafeSummary = {
  summary: string;
  locationLabel: string;
  status: IssueStatus;
  merged: boolean;
};

export function Cp3IssueSummary({ id }: { id: string }) {
  const t = useTranslations("Cp3Manager");
  const status = useTranslations("Status");
  const locale = useLocale();
  const [item, setItem] = useState<SafeSummary | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    cp3Json<{ item: SafeSummary }>(`/api/issues/${encodeURIComponent(id)}/summary?locale=${encodeURIComponent(locale)}`, controller.signal)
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
      {item.merged && <p>{t("summaryMerged")}</p>}
    </div>}
    <div><button className="vf-button" disabled={!item && !error} type="button" onClick={() => { setItem(null); setError(null); setRevision(n => n + 1); }}>{t("refresh")}</button></div>
  </section>;
}
