"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { issueStatuses } from "@/lib/manager-issues";
import type { ManagerOverviewSnapshot, PreviewState } from "@/lib/manager-cp3";

export function Cp3Overview({ state, snapshot, onRefresh, overdueHref }: {
  state: PreviewState;
  snapshot: ManagerOverviewSnapshot | null;
  onRefresh: () => void;
  overdueHref?: string;
}) {
  const t = useTranslations("Cp3Manager");
  const status = useTranslations("Status");
  const format = useFormatter();

  const overdue = snapshot && <><span>{t("overdue")}</span><strong>{format.number(snapshot.overdueCount)}</strong></>;
  return <section className="vf-workflow-panel">
    <div className="cp3-actions">
      <h2>{t("overview")}</h2>
      <button className="vf-button" type="button" disabled={state === "loading"} onClick={onRefresh}>{t("refresh")}</button>
    </div>
    {state === "loading" && <p role="status">{t("loading")}</p>}
    {state === "error" && <p role="alert">{t("loadError")}</p>}
    {state === "empty" && <p role="status">{t("overviewEmpty")}</p>}
    {state === "ready" && snapshot && <>
      <p>{t("asOf", { time: format.dateTime(new Date(snapshot.asOf), {
        dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
      }) })}</p>
      <ul className="cp3-counts">
        {issueStatuses.map(code => <li key={code}>
          <Link href={`/manager/issues?status=${code}`} prefetch={false}>
            <span>{status(code)}</span>
            <strong>{format.number(snapshot.counts[code])}</strong>
          </Link>
        </li>)}
        <li>
          {overdueHref ? <Link href={overdueHref}>{overdue}</Link> :
            <div>{overdue}<small>{t("overdueFilterPending")}</small></div>}
        </li>
      </ul>
    </>}
  </section>;
}
