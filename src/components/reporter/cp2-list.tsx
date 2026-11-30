"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { getPage, statuses, cp2Failure, type Entry, type Cp2Error } from "@/lib/cp2-api";
import { Failure, Timestamp } from "./cp2-common";

export function Cp2List({ staff = false }: { staff?: boolean }) {
  const t = useTranslations("CP2");
  const locale = useLocale();
  const [items, setItems] = useState<Entry[]>([]), [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState(""), [busy, setBusy] = useState(true), [error, setError] = useState<Cp2Error | null>(null);
  const controller = useRef<AbortController | null>(null), generation = useRef(0);
  const base = staff ? "/api/staff/issues" : "/api/my/reports";
  const route = staff ? "/staff/issues" : "/my-reports";
  const load = useCallback(async (next: string | null = null) => {
    controller.current?.abort(); const c = new AbortController(); controller.current = c;
    const run = ++generation.current; setBusy(true); setError(null);
    if (!next) { setItems([]); setCursor(null); }
    const timer = setTimeout(() => c.abort(), 15_000);
    try {
      const query = new URLSearchParams({ locale }); if (status) query.set("status", status); if (next) query.set("cursor", next);
      const data = await getPage(`${base}?${query}`, c.signal);
      if (run !== generation.current) return;
      setItems(old => next ? [...old, ...data.items.filter(x => !old.some(y => y.id === x.id))] : data.items);
      setCursor(data.nextCursor === next ? null : data.nextCursor);
    } catch (e) {
      if (run !== generation.current) return;
      const failure = cp2Failure(e); setError(failure);
      if ([401, 403].includes(failure.status)) { setItems([]); setCursor(null); }
    } finally { clearTimeout(timer); if (run === generation.current) setBusy(false); }
  }, [base, status, locale]);
  useEffect(() => { void load(); return () => { generation.current++; controller.current?.abort(); }; }, [load]);
  return <section className="vf-cp2"><div className="vf-page-heading"><div><p className="vf-eyebrow">{t(staff ? "staffArea" : "reporterArea")}</p><h1>{t(staff ? "jobs" : "myReports")}</h1><p>{t(staff ? "jobsIntro" : "reportsIntro")}</p></div></div>
    <div className="vf-cp2-toolbar"><label className="vf-field"><span>{t("status")}</span><select value={status} onChange={e => setStatus(e.target.value)}>
      <option value="">{t("all")}</option>{statuses.map(s => <option key={s} value={s}>{t(`statuses.${s}`)}</option>)}</select></label>
      <button className="vf-button" disabled={busy} onClick={() => void load()}>{t("refresh")}</button>
      {!staff && <Link className="vf-button vf-primary" href="/reports/new">{t("newReport")}</Link>}</div>
    {error && <><Failure error={error} /><button className="vf-button" disabled={busy} onClick={() => void load(items.length ? cursor : null)}>{t("retry")}</button></>}
    {busy && <p role="status">{t("loading")}</p>}
    {!busy && !error && !items.length && <p className="vf-report-notice">{t("empty")}</p>}
    <ul className="vf-cp2-cards">{items.map(item => <li key={item.id}><span className="vf-badge">{t(`statuses.${item.status}`)}</span>
      <h2><Link href={`${route}/${item.id}`}>{item.description}</Link></h2><p>{item.locationLabel}</p><Timestamp value={item.updatedAt} /></li>)}</ul>
    {cursor && <button className="vf-button" disabled={busy} onClick={() => void load(cursor)}>{t("more")}</button>}
  </section>;
}
