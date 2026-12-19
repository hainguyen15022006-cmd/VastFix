"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { accessLost, Cp3ApiError, cp3Json, feedbackModel, type Cp3Page, type FeedbackDto, type OverviewDto } from "@/lib/manager-cp3-api";
import { Cp3Feedback } from "./cp3-feedback";
import { Cp3Overview } from "./cp3-overview";
import { useSessionRefresh } from "@/components/reporter/session-refresh";

export function Cp3ManagerNav() {
  const t = useTranslations("Cp3Manager");
  const cp4 = useTranslations("Cp4");
  const pathname = usePathname();
  const links = [
    ["/manager/issues", "openQueue"],
    ["/manager/overview", "overview"],
    ["/manager/feedback", "feedback"],
  ] as const;
  return <nav className="cp3-actions cp3-manager-nav" aria-label={t("managerNav")}>
    {links.map(([href, label]) => <Link key={href} href={href} className="vf-button" aria-current={pathname.startsWith(href) ? "page" : undefined}>
      {t(label)}
    </Link>)}
    {([["/manager/map", "map"], ["/manager/catalog", "catalog"], ["/manager/users", "roles"], ["/manager/sla", "sla"]] as const).map(([href, label]) =>
      <Link key={href} href={href} className="vf-button" aria-current={pathname.startsWith(href) ? "page" : undefined}>{cp4(label)}</Link>)}
  </nav>;
}

export function Cp3RequestError({ error }: { error: unknown }) {
  const t = useTranslations("Cp3Manager");
  const code = error instanceof Cp3ApiError ? error.status : undefined;
  const message = code === 401 ? "signInRequired" : code === 403 ? "accessDenied" : code === 404 ? "destinationUnavailable" : code === 409 ? "reviewConflict" : "loadError";
  return <p role="alert">{t(message)} {code === 401 && <a href="/login">{t("signInAction")}</a>}</p>;
}

export function Cp3LiveOverview() {
  const [snapshot, setSnapshot] = useState<OverviewDto | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => { setSnapshot(null); setError(null); setRevision(n => n + 1); }, []);
  useSessionRefresh(refresh);

  useEffect(() => {
    const controller = new AbortController();
    cp3Json<OverviewDto>("/api/manager/overview", controller.signal)
      .then(data => { if (!controller.signal.aborted) setSnapshot(data); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause : new Error()); });
    return () => controller.abort();
  }, [revision]);

  return <>
    <Cp3ManagerNav />
    <Cp3Overview
      state={error ? "error" : !snapshot ? "loading" : snapshot.total ? "ready" : "empty"}
      snapshot={snapshot && { asOf: snapshot.asOf, counts: snapshot.byStatus, overdueCount: snapshot.overdueCount }}
      overdueHref={snapshot ? `/manager/issues?status=all&overdue=true&asOf=${encodeURIComponent(snapshot.asOf)}` : undefined}
      onRefresh={refresh}
    />
    {error && accessLost(error) && <Cp3RequestError error={error} />}
  </>;
}

export function Cp3LiveFeedbackList() {
  const t = useTranslations("Cp3Manager");
  const [onlyUnreviewed, setOnlyUnreviewed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<Cp3Page<FeedbackDto> | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);

  const reset = useCallback((nextFilter: boolean) => {
    pending.current?.abort();
    pending.current = null;
    setPage(null);
    setError(null);
    setBusy(false);
    setOnlyUnreviewed(nextFilter);
    setRevision(n => n + 1);
  }, []);
  const refresh = useCallback(() => reset(onlyUnreviewed), [reset, onlyUnreviewed]);
  useSessionRefresh(refresh);

  useEffect(() => {
    const controller = new AbortController();
    cp3Json<Cp3Page<FeedbackDto>>(`/api/manager/outcome-feedback${onlyUnreviewed ? "?reviewed=false" : ""}`, controller.signal)
      .then(data => { if (!controller.signal.aborted) setPage(data); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause : new Error()); });
    return () => { controller.abort(); pending.current?.abort(); };
  }, [onlyUnreviewed, revision]);

  async function loadMore() {
    if (!page?.nextCursor || pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError(null);
    const query = new URLSearchParams({ cursor: page.nextCursor });
    if (onlyUnreviewed) query.set("reviewed", "false");
    try {
      const more = await cp3Json<Cp3Page<FeedbackDto>>(`/api/manager/outcome-feedback?${query}`, controller.signal);
      if (!controller.signal.aborted) setPage({ items: [...new Map([...page.items, ...more.items].map(item => [item.id, item])).values()], nextCursor: more.nextCursor });
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (accessLost(cause)) setPage(null);
      setError(cause instanceof Error ? cause : new Error());
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }

  return <div className="cp3-layout">
    <Cp3ManagerNav />
    <Cp3Feedback
      state={!page ? error ? "error" : "loading" : page.items.length ? "ready" : "empty"}
      items={page?.items.map(feedbackModel) ?? []}
      filter={{ onlyUnreviewed, onChange: reset }}
      renderIssueAction={item => <Link href={`/manager/feedback/${item.id}`}>{t("openFeedback")}</Link>}
    />
    {error && (page || accessLost(error)) && <Cp3RequestError error={error} />}
    <div className="cp3-actions">
      <button type="button" className="vf-button" onClick={() => reset(onlyUnreviewed)}>{t("refresh")}</button>
      {page?.nextCursor && <button type="button" className="vf-button" disabled={busy} onClick={() => void loadMore()}>{t("loadMore")}</button>}
    </div>
  </div>;
}

export function Cp3LiveFeedbackDetail({ id }: { id: string }) {
  const t = useTranslations("Cp3Manager");
  const format = useFormatter();
  const [item, setItem] = useState<FeedbackDto | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [revision, setRevision] = useState(0);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const path = `/api/manager/outcome-feedback/${encodeURIComponent(id)}`;
  const refresh = useCallback(() => {
    pending.current?.abort(); pending.current = null;
    setItem(null); setError(null); setNote(""); setSaving(false); setRevision(n => n + 1);
  }, []);
  useSessionRefresh(refresh);

  useEffect(() => {
    const controller = new AbortController();
    cp3Json<{ item: FeedbackDto }>(path, controller.signal)
      .then(data => { if (!controller.signal.aborted) setItem(data.item); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause : new Error()); });
    return () => { controller.abort(); pending.current?.abort(); };
  }, [path, revision]);

  async function review() {
    if (!note.trim() || pending.current || !item || item.reviewedAt) return;
    const controller = new AbortController();
    pending.current = controller;
    setSaving(true);
    setError(null);
    try {
      const data = await cp3Json<{ item: FeedbackDto }>(`${path}/review`, controller.signal, { reviewNote: note.trim() });
      if (!controller.signal.aborted) { setItem(data.item); setNote(""); }
    } catch (cause) {
      if (controller.signal.aborted) return;
      setError(cause instanceof Error ? cause : new Error());
      if (accessLost(cause) || (cause instanceof Cp3ApiError && [404, 409].includes(cause.status))) {
        setItem(null);
        if (!(cause instanceof Cp3ApiError) || cause.status !== 409) setNote("");
      }
      if (cause instanceof Cp3ApiError && cause.status === 409) setRevision(n => n + 1);
    } finally {
      if (pending.current === controller) { pending.current = null; setSaving(false); }
    }
  }

  const date = (value: string) => format.dateTime(new Date(value), {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
  });
  return <>
    <Cp3ManagerNav />
    <section className="vf-workflow-panel cp3-layout">
      <h1>{t("feedbackDetail")}</h1>
      {error && <Cp3RequestError error={error} />}
      {!item && !error && <p role="status">{t("loading")}</p>}
      {!item && error && <button type="button" className="vf-button" onClick={refresh}>{t("refresh")}</button>}
      {item && <>
        <p><strong>{t(item.outcome === "SATISFIED" ? "satisfied" : "unsatisfied")}</strong></p>
        <p className="vf-reference">{t("issueReference", { id: item.issueId })}</p>
        <p>{t("closure", { time: date(item.closedAt) })}</p>
        <p className="vf-reference">{t("closureReference", { id: item.closeEventId })}</p>
        {item.note && <p className="vf-detail-summary">{item.note}</p>}
        {item.reviewedAt ? <div>
          <span className="vf-badge">{t("reviewed")}</span>
          <p>{date(item.reviewedAt)}</p><p className="vf-detail-summary">{item.reviewNote}</p>
        </div> : <form className="cp3-review" onSubmit={event => { event.preventDefault(); void review(); }}>
          <label>{t("reviewNote")}<textarea value={note} onChange={event => setNote(event.target.value)} maxLength={5000} required /></label>
          <button type="submit" className="vf-button" disabled={saving || !note.trim()}>{t("recordReview")}</button>
        </form>}
        <div><Link href={`/manager/issues/${item.issueId}`} className="vf-button">{t("openIssue")}</Link><p>{t("reopenPending")}</p></div>
      </>}
    </section>
  </>;
}
