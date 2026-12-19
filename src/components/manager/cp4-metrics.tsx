"use client";

import { useEffect } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { issueStatuses, type IssueStatus } from "@/lib/manager-issues";
import { Timestamp } from "@/components/reporter/cp2-common";
import { AdminFailure, adminAccessLost, useAdminData } from "./cp4-admin-api";

type Metrics = { asOf: string; total: number; overdueCount: number; recurrenceCount: number;
  byStatus: Record<IssueStatus, number>; byBuilding: { buildingCode: string; count: number }[];
  withoutBuilding: number; byCategory: { categoryCode: string | null; count: number }[];
  processing: { completedCycles: number; averageMinutes: number | null } };

export function Cp4Metrics({ query, expectedTotal, onAccessLost }: {
  query: string; expectedTotal: number; onAccessLost: (status: number) => void;
}) {
  const t = useTranslations("Cp4");
  const status = useTranslations("Status");
  const format = useFormatter();
  const state = useAdminData<Metrics>(`/api/manager/metrics?${query}`);
  useEffect(() => { if (adminAccessLost(state?.error)) onAccessLost(state.error.status); }, [state?.error, onAccessLost]);
  const metrics = state?.data;
  if (state?.error) return <AdminFailure error={state.error} />;
  if (!metrics) return <p role="status">{t("loadingMetrics")}</p>;
  const toQueue = new URLSearchParams(query);
  toQueue.delete("locale");
  if (!toQueue.has("status")) toQueue.set("status", "all");
  const trend = (rows: { label: string; count: number; key: string }[]) => <ul>{rows.map(row => <li key={row.key}>
    <span>{row.label} · {row.count}</span>{metrics.total > 0 && <meter aria-label={row.label} min={0} max={metrics.total} value={row.count} />}
  </li>)}</ul>;
  return <section className="vf-cp2-card">
    <h2>{t("metrics")}</h2>
    <p>{t("asOf")} <Timestamp value={metrics.asOf} /> · {t("total", { count: metrics.total })}</p>
    {metrics.total !== expectedTotal && <p role="status">{t("updatedCounts")}</p>}
    <p>{t("overdueCount", { count: metrics.overdueCount })} · {t("recurrenceCount", { count: metrics.recurrenceCount })}</p>
    <p>{t("processing", { count: metrics.processing.completedCycles,
      minutes: metrics.processing.averageMinutes === null ? t("noValue") : format.number(metrics.processing.averageMinutes, { maximumFractionDigits: 1 }),
    })}</p>
    <div className="vf-cp4-results">
      <div><h3>{t("byStatus")}</h3>{trend(issueStatuses.map(value => ({ key: value, label: status(value), count: metrics.byStatus[value] })))}</div>
      <div><h3>{t("byCategory")}</h3>{trend(metrics.byCategory.map(row => ({ key: row.categoryCode ?? "none", label: row.categoryCode ?? t("noCategory"), count: row.count })))}</div>
      <div><h3>{t("byBuilding")}</h3>{trend([...metrics.byBuilding.map(row => ({ key: row.buildingCode, label: row.buildingCode, count: row.count })),
        { key: "none", label: t("withoutBuilding"), count: metrics.withoutBuilding }])}</div>
    </div>
    <Link className="vf-button" href={`/manager/issues?${toQueue}`}>{t("openFilteredQueue")}</Link>
  </section>;
}
