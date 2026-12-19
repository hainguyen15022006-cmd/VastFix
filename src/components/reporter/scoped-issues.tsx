"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { Cp4Metrics } from "@/components/manager/cp4-metrics";
import { CampusMap } from "@/components/shared/campus-map";
import { Cp2Error, cp2Failure, statuses, type Status } from "@/lib/cp2-api";
import { getReportOptions, type ReportOptions } from "@/lib/reporter-api";
import { workspaceJson } from "@/lib/reporter-workspace";
import { Failure, Timestamp } from "./cp2-common";
import { useSessionRefresh } from "./session-refresh";

type Result = {
  items: { issueId: string; summary: string; locationLabel: string; status: Status; createdAt: string; dueAt: string | null;
    latitude: number | null; longitude: number | null; coordinateKind: string; cycleStartedAt?: string | null }[];
  buildings: { buildingId: string; name: string; count: number; floors: { floorId: string; name: string; count: number }[] }[];
  total: number; nextCursor: string | null; asOf: string; unpinnedCount: number;
};
const keys = ["q","status","categoryCode","kind","buildingId","floorId","areaId","fromDate","toDate","overdue","priority","sort"] as const;
export type Filters = Partial<Record<typeof keys[number], string>>;
function startDay(date: string) { return new Date(date + "T00:00:00+07:00"); }
export function ScopedIssues({ staff, manager, filters }: { staff?: boolean; manager?: boolean; filters: Filters }) {
  const t = useTranslations("Duong");
  const cp4 = useTranslations("Cp4");
  const cp2 = useTranslations("CP2");
  const locale = useLocale();
  const router = useRouter();
  const route = manager ? "/manager/map" : staff ? "/staff/issues" : "/issues/map";
  const [draft, setDraft] = useState(filters);
  const [catalog, setCatalog] = useState<ReportOptions>();
  const [catalogError, setCatalogError] = useState(false);
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState<ReturnType<typeof cp2Failure>>();
  const [busy, setBusy] = useState(true);
  const [map, setMap] = useState(false);
  const request = useRef<AbortController | null>(null);
  const query = useMemo(() => {
    const q = new URLSearchParams({ locale, scope: manager || staff ? "work" : "related" });
    for (const key of keys) {
      const value = filters[key];
      if (!value) continue;
      if (key === "fromDate" || key === "toDate") {
        const day = startDay(value);
        if (Number.isFinite(day.getTime())) q.set(key === "fromDate" ? "from" : "to",
          new Date(day.getTime() + (key === "toDate" ? 86400000 : 0)).toISOString());
      } else q.set(key, value);
    }
    return q.toString();
  }, [filters, locale, staff, manager]);
  const load = useCallback(async (cursor?: string, asOf?: string) => {
    request.current?.abort();
    const c = new AbortController(); request.current = c;
    const q = new URLSearchParams(query);
    if (cursor) {
      q.set("cursor", cursor);
      if (asOf) q.set("asOf", asOf);
    } else setResult(undefined);
    setBusy(true); setError(undefined);
    try {
      const data = await workspaceJson<Result>("/api/issue-map?" + q, AbortSignal.any([c.signal, AbortSignal.timeout(15000)]));
      if (!c.signal.aborted) setResult(old => ({
        ...data, items: cursor && old ? [...new Map([...old.items, ...data.items].map(item => [item.issueId, item])).values()] : data.items,
      }));
    } catch (cause) {
      if (c.signal.aborted) return;
      const failure = cp2Failure(cause);
      if ([401,403,404].includes(failure.status)) setResult(undefined);
      setError(failure);
    } finally { if (!c.signal.aborted) setBusy(false); }
  }, [query]);
  const refresh = useCallback(() => { void load(); }, [load]);
  const metricsAccessLost = useCallback((status: number) => {
    request.current?.abort();
    setResult(undefined); setError(new Cp2Error(status)); setBusy(false);
  }, []);
  useEffect(() => {
    const c = new AbortController();
    getReportOptions(AbortSignal.any([c.signal, AbortSignal.timeout(15000)])).then(setCatalog).catch(() => { if (!c.signal.aborted) setCatalogError(true); });
    return () => c.abort();
  }, []);
  useEffect(() => { refresh(); return () => request.current?.abort(); }, [refresh]);
  useSessionRefresh(refresh);
  const points = useMemo(() => result?.items.flatMap(item =>
    item.latitude !== null && item.longitude !== null ? [{ latitude: item.latitude, longitude: item.longitude, label: item.locationLabel }] : []) ?? [], [result]);
  const floors = catalog?.buildings.find(b => b.id === draft.buildingId)?.floors ?? [];
  const areas = floors.find(f => f.id === draft.floorId)?.areas ?? [];
  const name = (item: {nameEn:string; nameVi:string}) => locale === "en" ? item.nameEn : item.nameVi;
  function apply(value: Filters) {
    const q = new URLSearchParams();
    for (const key of keys) if (value[key]?.trim()) q.set(key, value[key]!.trim());
    router.push(q.size ? route + "?" + q : route);
  }
  return <section className="vf-cp2"><h1>{manager ? cp4("map") : staff ? cp2("jobs") : t("mapSearch")}</h1>
    <form className="vf-cp2-toolbar" onSubmit={e => { e.preventDefault(); apply(draft); }}>
      <label className="vf-field">{t("search")}<input maxLength={200} value={draft.q ?? ""} onChange={e => setDraft({...draft,q:e.target.value})} /></label>
      <label className="vf-field">{cp2("status")}<select value={draft.status ?? ""} onChange={e => setDraft({...draft,status:e.target.value})}>
        <option value="">{cp2("all")}</option>{statuses.map(s => <option key={s} value={s}>{cp2("statuses."+s)}</option>)}
      </select></label>
      <label className="vf-field">{t("category")}<select disabled={!catalog} value={draft.categoryCode ?? ""} onChange={e => setDraft({...draft,categoryCode:e.target.value})}>
        <option value="">{t("all")}</option>{catalog?.categories.map(c => <option key={c.code} value={c.code}>{name(c)}</option>)}
      </select></label>
      <label className="vf-field">{t("kind")}<select value={draft.kind ?? ""} onChange={e => setDraft({...draft,kind:e.target.value,buildingId:"",floorId:"",areaId:""})}>
        <option value="">{t("all")}</option><option value="INDOOR">{t("indoor")}</option><option value="OUTDOOR">{t("outdoor")}</option>
      </select></label>
      {draft.kind !== "OUTDOOR" && <>
        <label className="vf-field">{t("building")}<select disabled={!catalog} value={draft.buildingId ?? ""} onChange={e => setDraft({...draft,buildingId:e.target.value,floorId:"",areaId:""})}>
          <option value="">{t("all")}</option>{catalog?.buildings.map(b => <option key={b.id} value={b.id}>{name(b)}</option>)}
        </select></label>
        <label className="vf-field">{t("floor")}<select disabled={!floors.length} value={draft.floorId ?? ""} onChange={e => setDraft({...draft,floorId:e.target.value,areaId:""})}>
          <option value="">{t("all")}</option>{floors.map(f => <option key={f.id} value={f.id}>{name(f)}</option>)}
        </select></label>
        <label className="vf-field">{t("area")}<select disabled={!areas.length} value={draft.areaId ?? ""} onChange={e => setDraft({...draft,areaId:e.target.value})}>
          <option value="">{t("all")}</option>{areas.map(a => <option key={a.id} value={a.id}>{name(a)}</option>)}
        </select></label>
      </>}
      <label className="vf-field">{t("fromDate")}<input type="date" value={draft.fromDate ?? ""} onChange={e => setDraft({...draft,fromDate:e.target.value})} /></label>
      <label className="vf-field">{t("toDate")}<input type="date" min={draft.fromDate || undefined} value={draft.toDate ?? ""} onChange={e => setDraft({...draft,toDate:e.target.value})} /></label>
      <label className="vf-field">{t("sort")}<select value={draft.sort ?? "newest"} onChange={e => setDraft({...draft,sort:e.target.value})}>
        <option value="newest">{t("newest")}</option><option value="oldest">{t("oldest")}</option>
      </select></label>
      {manager && <label className="vf-field">{cp4("priority")}<select value={draft.priority ?? ""} onChange={e => setDraft({ ...draft, priority: e.target.value })}>
        <option value="">{t("all")}</option><option>P0</option><option>P1</option><option>P2</option>
      </select></label>}
      {(staff || manager) && <label><input type="checkbox" checked={draft.overdue==="true"} onChange={e => setDraft({...draft,overdue:e.target.checked?"true":""})} /> {t("overdue")}</label>}
      <button className="vf-button vf-primary">{t("apply")}</button>
      <Link href={route}>{t("clear")}</Link>
    </form>
    {catalogError && <p role="alert">{t("catalogError")}</p>}
    {busy && <p role="status">{t("working")}</p>}
    {error && <><Failure error={error} /><button className="vf-button" onClick={refresh}>{t("refresh")}</button></>}
    {result && <>
      {manager && <Cp4Metrics query={`${query}&asOf=${encodeURIComponent(result.asOf)}`} expectedTotal={result.total} onAccessLost={metricsAccessLost} />}
      <p role="status">{t("total", { count: result.total })} · {t(filters.sort === "oldest" ? "oldest" : "newest")}</p>
      <button type="button" className="vf-button" aria-expanded={map} onClick={() => setMap(!map)}>{t(map ? "hideMap" : "map")}</button>
      {map && (points.length ? <CampusMap points={points} /> : <p>{t("noPins")}</p>)}
      {map && result.unpinnedCount > 0 && <p>{t("unpinned", { count: result.unpinnedCount })}</p>}
      {!!result.buildings.length && <ul>{result.buildings.map(b => <li key={b.buildingId}>{b.name} ({b.count})
        <ul>{b.floors.map(f => <li key={f.floorId}><button className="vf-button" type="button" onClick={() => apply({...filters, kind:"INDOOR", buildingId:b.buildingId, floorId:f.floorId, areaId:""})}>{f.name} ({f.count})</button></li>)}</ul>
      </li>)}</ul>}
      {!result.items.length && <p>{t("empty")}</p>}
      <ul className="vf-cp2-cards">{result.items.map(item => <li key={item.issueId}>
        <Link prefetch={false} href={manager ? "/manager/issues/" + item.issueId : staff ? "/staff/issues/" + item.issueId : "/issues/" + item.issueId + "/summary"}>{item.summary}</Link>
        <p>{item.locationLabel} · {cp2("statuses."+item.status)}</p>
        <p><Timestamp value={item.createdAt} /></p>
        {(staff || manager) && <>
          {item.cycleStartedAt && <p>{t("cycle")} <Timestamp value={item.cycleStartedAt} /></p>}
          {item.dueAt && <p>{cp2("due")} <Timestamp value={item.dueAt} /> {item.status !== "CLOSED" && Date.parse(item.dueAt) < Date.parse(result.asOf) && <strong>{t("overdue")}</strong>}</p>}
        </>}
      </li>)}</ul>
      {!!result.nextCursor && <button type="button" className="vf-button" disabled={busy} onClick={() => void load(result.nextCursor!, result.asOf)}>{t("more")}</button>}
    </>}
  </section>;
}
