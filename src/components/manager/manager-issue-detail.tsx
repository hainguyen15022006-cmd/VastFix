"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Cp4IssueSla } from "./cp4-issue-sla";
import { ProtectedPhotoViewer } from "@/components/shared/protected-photo-viewer";
import { DetailError, MutationError, fetchManagerDetail, postManagerAction, postMerge, postReverseMerge, postReviewAfterUnmerge, type ManagerAction, type ManagerDetail, type WorkflowEvent } from "@/lib/manager-workflow";

type ViewState = { kind: "loading" } | { kind: "error"; error: DetailError } | { kind: "ready"; issue: ManagerDetail; loadedAt: number };
type Tab = "report" | "handling" | "photos" | "history" | "merges";

function EvidenceApproval({ completion, locked, approve }: { completion?: WorkflowEvent; locked: boolean; approve: () => void }) {
  const t = useTranslations("ManagerDetail");
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set());
  const [reviewed, setReviewed] = useState(false);
  const photos = completion?.evidencePhotos ?? [];
  const ready = photos.length > 0 && photos.every(photo => loaded.has(photo.photoId));
  const onReady = useCallback((photoId: string, available: boolean) => {
    setLoaded(previous => {
      const next = new Set(previous);
      if (available) next.add(photoId);
      else next.delete(photoId);
      return next;
    });
    if (!available) setReviewed(false);
  }, []);
  return <>
    <h3>{t("completion")}</h3><p>{completion?.details.completionNote ?? t("none")}</p>
    <p>{t("evidenceCount", { count: photos.length })}</p>
    {photos.map(photo => <ProtectedPhotoViewer key={photo.photoId} photo={photo} alt={t("evidencePhoto")}
      loading={t("photoLoading")} unavailable={t("photoUnavailable")} onReady={onReady} />)}
    {!ready && <p role="status">{t("evidenceRequired")}</p>}
    <label className="vf-workflow-check"><input type="checkbox" disabled={locked || !ready} checked={reviewed && ready}
      onChange={e => setReviewed(e.target.checked)} />{t("reviewEvidence")}</label>
    <button type="button" className="vf-button" disabled={locked || !ready || !reviewed} onClick={approve}>{t("close")}</button>
  </>;
}

export function ManagerIssueDetail({ id }: { id: string }) {
  const t = useTranslations("ManagerDetail");
  const cp3 = useTranslations("Cp3Manager");
  const cp4 = useTranslations("Cp4");
  const statusText = useTranslations("Status");
  const locale = useLocale();
  const format = useFormatter();
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<ViewState>({ kind: "loading" });
  const [tab, setTab] = useState<Tab>("report");
  const [categoryCode, setCategoryCode] = useState("");
  const [priority, setPriority] = useState("P1");
  const [dueAt, setDueAt] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [staff, setStaff] = useState<{ id: string; name: string }[]>([]);
  const [categories, setCategories] = useState<{ code: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<MutationError | null>(null);
  const [success, setSuccess] = useState(false);
  const [reason, setReason] = useState("");
  const [reverseReasons, setReverseReasons] = useState<Record<string, string>>({});
  const mutating = useRef(false);
  const [sourceId, setSourceId] = useState("");
  const [source, setSource] = useState<ManagerDetail | null>(null);
  const [sourceError, setSourceError] = useState(false);
  const [sourceLoading, setSourceLoading] = useState(false);
  const sourceRequest = useRef<AbortController | null>(null);
  const [mergeReason, setMergeReason] = useState("");
  const [mergeConfirmed, setMergeConfirmed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    sourceRequest.current?.abort();
    setSource(null); setSourceId(""); setSourceError(false); setSourceLoading(false);
    setMergeReason(""); setMergeConfirmed(false);
    setReason(""); setReverseReasons({});
    setState({ kind: "loading" });
    fetchManagerDetail(id, locale, controller.signal).then(issue => {
      if (controller.signal.aborted) return;
      setState({ kind: "ready", issue, loadedAt: Date.now() });
      setCategoryCode(issue.categoryCode ?? "");
      setPriority(issue.priority ?? "P1");
      setDueAt(issue.dueAt ? new Date(new Date(issue.dueAt).getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 16) : "");
      setAssigneeId(issue.assigneeId ?? "");
    }).catch(error => { if (!controller.signal.aborted) setState({ kind: "error", error: error instanceof DetailError ? error : new DetailError("unavailable") }); });
    return () => { controller.abort(); sourceRequest.current?.abort(); };
  }, [id, locale, revision]);

  useEffect(() => {
    const controller = new AbortController();
    setStaff([]);
    fetch("/api/manager/staff", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(body => { if (!controller.signal.aborted && Array.isArray(body?.items)) setStaff(body.items.filter((item: unknown): item is { id: string; name: string } => !!item && typeof item === "object" && "id" in item && "name" in item && typeof item.id === "string" && typeof item.name === "string")); })
      .catch(() => {});
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/report-options", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(body => { if (!controller.signal.aborted && Array.isArray(body?.categories)) setCategories(body.categories.filter((item: unknown): item is { code: string; nameVi: string; nameEn: string } => !!item && typeof item === "object" && "code" in item && typeof item.code === "string" && "nameVi" in item && "nameEn" in item && typeof item.nameVi === "string" && typeof item.nameEn === "string").map((item: { code: string; nameVi: string; nameEn: string }) => ({ code: item.code, name: locale === "vi" ? item.nameVi : item.nameEn }))); })
      .catch(() => {});
    return () => controller.abort();
  }, [locale]);

  async function submit(action: ManagerAction, data: Record<string, unknown>) {
    if (state.kind !== "ready") return;
    await mutate(() => postManagerAction(id, action, { expectedVersion: state.issue.version, ...data }));
  }

  async function compareSource() {
    sourceRequest.current?.abort();
    setSource(null); setSourceError(false); setMergeConfirmed(false);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sourceId.trim()) || sourceId.trim().toLowerCase() === id.toLowerCase()) { setSourceError(true); return; }
    const controller = new AbortController();
    sourceRequest.current = controller; setSourceLoading(true);
    try { const result = await fetchManagerDetail(sourceId.trim(), locale, controller.signal); if (!controller.signal.aborted) setSource(result); }
    catch (error) { if (!controller.signal.aborted) {
      if (error instanceof DetailError && (error.kind === "auth" || error.kind === "forbidden")) { setSource(null); setState({ kind: "error", error }); }
      else setSourceError(true);
    } }
    finally { if (!controller.signal.aborted) setSourceLoading(false); }
  }

  async function mutate(run: () => Promise<unknown>) {
    if (!issue || mutating.current) return;
    mutating.current = true;
    setBusy(true); setActionError(null); setSuccess(false);
    try {
      await run();
      setSuccess(true);
      setRevision(n => n + 1);
    } catch (error) {
      const failure = error instanceof MutationError ? error : error instanceof DetailError ? new MutationError(error.kind, error.requestId) : new MutationError("unavailable");
      if (failure.kind === "auth" || failure.kind === "forbidden") {
        sourceRequest.current?.abort(); setSource(null); setStaff([]); setCategories([]);
        setReason(""); setReverseReasons({}); setMergeReason(""); setMergeConfirmed(false);
        setState({ kind: "error", error: new DetailError(failure.kind, failure.requestId) });
        return;
      }
      setActionError(failure);
      if (failure.kind === "conflict" || failure.kind === "missing") setRevision(n => n + 1);
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }

  async function reverse(mergeId: string, sourceIssueId: string) {
    if (!issue) return;
    const targetVersion = issue.version;
    const reversalReason = reverseReasons[mergeId]?.trim();
    if (!reversalReason) return;
    await mutate(async () => {
      const freshSource = await fetchManagerDetail(sourceIssueId, locale, AbortSignal.timeout(15000));
      return postReverseMerge(mergeId, freshSource.version, targetVersion, reversalReason);
    });
  }

  const date = (value: string | null) => value ? format.dateTime(new Date(value), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }) : t("none");
  const issue = state.kind === "ready" ? state.issue : null;
  const overdue = state.kind === "ready" && issue?.dueAt && !issue.mergedIntoIssueId
    && issue.status !== "CLOSED" && Date.parse(issue.dueAt) < state.loadedAt;
  const tabs: Tab[] = ["report", "handling", "photos", "history", "merges"];
  const action = issue?.mergedIntoIssueId ? "merged" : issue?.reviewRequired ? "review" : issue?.status === "SUBMITTED" ? "triage" : issue?.status === "TRIAGED" ? "assign" : issue?.status === "AWAITING_REVIEW" ? "reviewWork" : issue?.status === "CLOSED" ? "reopen" : "readOnly";
  const locked = busy || !!issue?.mergedIntoIssueId || !!issue?.reviewRequired;
  const automatic = issue?.automaticDeadline === true;
  const mergeSourceValid = !!source && ["SUBMITTED", "TRIAGED"].includes(source.status) && !source.assigneeId &&
    !source.activeMerges?.length && !source.reviewRequired && !source.mergedIntoIssueId;
  const activeMergeTarget = !!issue?.activeTargetMerge && ["ASSIGNED", "IN_PROGRESS"].includes(issue.status) && !!issue.assigneeId;
  const mergeTargetValid = !!issue && (activeMergeTarget || (["SUBMITTED", "TRIAGED"].includes(issue.status) && !issue.assigneeId)) &&
    !issue.reviewRequired && !issue.mergedIntoIssueId;
  const triageDeadline = automatic || !dueAt ? {} : { dueAt: new Date(`${dueAt}:00+07:00`).toISOString() };
  const completion = issue?.history.filter(event => event.eventType === "WORK_SUBMITTED").at(-1);

  return <div className="vf-workflow">
    <Link href="/manager/issues" className="vf-text-button">← {t("back")}</Link>
    <section className="vf-page-heading"><div><p className="vf-eyebrow">{t("eyebrow")}</p><h1>{t("title")}</h1><p className="vf-reference">{id}</p></div><button className="vf-button" type="button" disabled={busy} onClick={() => { setActionError(null); setSuccess(false); setRevision(n => n + 1); }}>{t("refresh")}</button></section>
    {state.kind === "loading" && <div className="vf-state" aria-busy="true" role="status"><span className="vf-spinner" aria-hidden="true" />{t("loading")}</div>}
    {state.kind === "error" && <div className="vf-state vf-error-state" role="alert"><h2>{t(`error_${state.error.kind}`)}</h2><p>{t("errorHelp")}</p>{state.error.requestId && <code>{state.error.requestId}</code>}<button className="vf-button" type="button" onClick={() => setRevision(n => n + 1)}>{t("retry")}</button></div>}
    {issue && <>
      <div className="vf-workflow-summary"><span className={`vf-badge vf-badge-${issue.status.toLowerCase()}`}>{statusText(issue.status)}</span><span>{t("version", { version: issue.version })}</span><span>{t("created")}: {date(issue.createdAt)}</span>{overdue && <span className="vf-badge vf-badge-in_progress">{issue.sla?.[0]?.deadlines[0]?.policy ? cp4("overdue") : cp3("manualOverdue")}</span>}</div>
      {issue.reviewRequired && <div className="vf-workflow-alert" role="note"><p>{t("reviewRequired")}</p><div className="vf-workflow-fields"><label>{t("category")}<select value={categoryCode} onChange={e => setCategoryCode(e.target.value)}><option value="">{t("chooseCategory")}</option>{categories.map(category => <option key={category.code} value={category.code}>{category.name}</option>)}</select></label><label>{t("priority")}<select value={priority} onChange={e => setPriority(e.target.value)}>{["P0", "P1", "P2"].map(value => <option key={value}>{value}</option>)}</select></label>{automatic ? <p>{cp4("autoDeadline")}</p> : <label>{t("dueAt")}<input type="datetime-local" value={dueAt} onChange={e => setDueAt(e.target.value)} /></label>}</div><label>{t("reviewReason")}<textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={5000} /></label><button type="button" className="vf-button" disabled={busy || !reason.trim() || !categoryCode || (!automatic && !dueAt)} onClick={() => void mutate(() => postReviewAfterUnmerge(id, { expectedVersion: issue.version, categoryCode, priority, ...triageDeadline, reason: reason.trim() }))}>{t("reviewSubmit")}</button></div>}
      {issue.mergedIntoIssueId && <p className="vf-workflow-alert" role="note">{t("mergedInto")}: <Link href={`/manager/issues/${issue.mergedIntoIssueId}`}>{issue.mergedIntoIssueId}</Link></p>}
      {actionError && <p className="vf-workflow-alert" role="alert">{t(`mutation_${actionError.kind}`)} {actionError.requestId && <code>{actionError.requestId}</code>}</p>}
      {success && <p className="vf-workflow-success" role="status">{t("saved")}</p>}
      <nav className="vf-workflow-tabs" aria-label={t("sections")}>{tabs.map(value => <button key={value} type="button" aria-current={tab === value ? "page" : undefined} onClick={() => setTab(value)}>{t(`tab_${value}`)}</button>)}</nav>
      {tab === "report" && <section className="vf-workflow-panel"><h2>{t("tab_report")}</h2>{issue.reports.length === 0 ? <p>{t("empty")}</p> : issue.reports.map((report, index) => <article key={report.reportId} className="vf-workflow-record"><h3>{index === 0 ? t("originalReport") : t("relatedReport")}</h3><p className="vf-detail-summary">{report.description}</p><dl><dt>{t("location")}</dt><dd>{report.locationLabel}{report.location?.detail && <p>{t("locationDetail")}: {report.location.detail}</p>}</dd><dt>{t("submitted")}</dt><dd>{date(report.submittedAt)}</dd><dt>{t("reportId")}</dt><dd><code>{report.reportId}</code></dd></dl></article>)}</section>}
      {tab === "handling" && <section className="vf-workflow-panel">
        <h2>{t("tab_handling")}</h2>
        <dl className="vf-workflow-facts"><dt>{t("category")}</dt><dd>{issue.categoryCode ?? t("none")}</dd><dt>{t("priority")}</dt><dd>{issue.priority ?? t("none")}</dd><dt>{t("dueAt")}</dt><dd>{date(issue.dueAt)}</dd><dt>{t("assignee")}</dt><dd>{issue.assignee?.name ?? t("none")}</dd><dt>{t("closedAt")}</dt><dd>{date(issue.closedAt)}</dd></dl>
        <p className="vf-workflow-alert">{t(`action_${action}`)}</p>
        {(issue.status === "SUBMITTED" || issue.status === "TRIAGED") && !issue.mergedIntoIssueId && !issue.reviewRequired && <div className="vf-workflow-fields">
          <label>{t("category")}<select value={categoryCode} onChange={e => setCategoryCode(e.target.value)}><option value="">{t("chooseCategory")}</option>{categories.map(category => <option key={category.code} value={category.code}>{category.name}</option>)}</select></label>
          <label>{t("priority")}<select value={priority} onChange={e => setPriority(e.target.value)}>{["P0", "P1", "P2"].map(value => <option key={value}>{value}</option>)}</select></label>
          {automatic ? <p>{cp4("autoDeadline")}</p> : <label>{t("dueAt")}<input type="datetime-local" value={dueAt} onChange={e => setDueAt(e.target.value)} /></label>}
          <button type="button" className="vf-button" disabled={locked || !categoryCode || (!automatic && !dueAt)} onClick={() => submit("triage", { categoryCode, priority, ...triageDeadline })}>{issue.status === "TRIAGED" ? t("updateTriage") : t("triage")}</button>
        </div>}
        {issue.status === "TRIAGED" && !issue.mergedIntoIssueId && !issue.reviewRequired && <div className="vf-workflow-fields"><label>{t("assignee")}<select value={assigneeId} onChange={e => setAssigneeId(e.target.value)}><option value="">{t("chooseStaff")}</option>{staff.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label><button type="button" className="vf-button" disabled={locked || !assigneeId} onClick={() => submit("assign", { assigneeId })}>{t("assign")}</button></div>}
        {issue.status === "AWAITING_REVIEW" && !issue.mergedIntoIssueId && !issue.reviewRequired && <div className="vf-workflow-actions">
          <EvidenceApproval key={`${issue.version}:${completion?.id}`} completion={completion} locked={locked}
            approve={() => void submit("close", { evidenceReviewed: true })} />
          <label>{t("reason")}<textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={5000} /></label>
          <button type="button" className="vf-button" disabled={locked || !reason.trim()} onClick={() => submit("return-work", { reason: reason.trim() })}>{t("returnWork")}</button>
        </div>}
        {(issue.status === "CLOSED" || issue.status === "ASSIGNED" || issue.status === "IN_PROGRESS") && !issue.mergedIntoIssueId && !issue.reviewRequired && <div className="vf-workflow-actions"><label>{t("reason")}<textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={5000} /></label><button type="button" className="vf-button" disabled={locked || !reason.trim()} onClick={() => submit(issue.status === "CLOSED" ? "reopen" : "return-to-triage", { reason: reason.trim() })}>{issue.status === "CLOSED" ? t("reopen") : t("returnToTriage")}</button></div>}
        <Cp4IssueSla key={issue.version} issue={issue} busy={busy} submit={submit} />
      </section>}
      {tab === "photos" && <section className="vf-workflow-panel"><h2>{t("tab_photos")}</h2>{issue.reports.map((report, index) => report.photos.length > 0 && <article className="vf-workflow-record" key={report.reportId}>
        <h3>{index === 0 ? t("originalReport") : t("relatedReport")}</h3>
        <p>{t("reportId")}: <code>{report.reportId}</code></p><p>{report.description}</p>
        {report.photos.map(photo => <ProtectedPhotoViewer key={photo.photoId} photo={photo} alt={t("reportPhoto")} loading={t("photoLoading")} unavailable={t("photoUnavailable")} />)}
      </article>)}{issue.history.map(event => event.evidencePhotos.length > 0 && <article className="vf-workflow-record" key={event.id}>
        <h3>{t("evidencePhoto")} · {date(event.occurredAt)}</h3>
        {event.evidencePhotos.map(photo => <ProtectedPhotoViewer key={photo.photoId} photo={photo} alt={t("evidencePhoto")} loading={t("photoLoading")} unavailable={t("photoUnavailable")} />)}
      </article>)}{issue.reports.every(report => !report.photos.length) && issue.history.every(event => !event.evidencePhotos.length) && <p>{t("emptyPhotos")}</p>}</section>}
      {tab === "history" && <section className="vf-workflow-panel"><h2>{t("tab_history")}</h2>{issue.history.length ? <ol className="vf-workflow-history">{issue.history.map(event => <li key={event.id}><strong>{t(`event_${event.eventType}` as never)}</strong><time dateTime={event.occurredAt}>{date(event.occurredAt)}</time><p>{t("performedBy")}: {event.actorName ?? event.actorUserId ?? t("systemActor")}</p><dl>{Object.entries(event.details).filter(([key]) => !["mergeId", "sourceIssueId", "targetIssueId", "submissionEventId"].includes(key)).map(([key, value]) => <div key={key}><dt>{t(`eventField_${key}` as never)}</dt><dd>{value === null ? t("none") : (key === "from" || key === "to") && ["SUBMITTED", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "AWAITING_REVIEW", "CLOSED"].includes(value) ? statusText(value as ManagerDetail["status"]) : key === "dueAt" ? date(value) : key === "side" ? t(value === "SOURCE" ? "mergeSource" : "mergeTargetTitle") : value}</dd></div>)}</dl></li>)}</ol> : <p>{t("empty")}</p>}</section>}
      {tab === "merges" && <section className="vf-workflow-panel"><h2>{t("tab_merges")}</h2><p>{issue.mergedIntoIssueId ? t("mergedInto") : t("relatedCount", { count: Math.max(0, issue.reports.length - 1) })}</p>{issue.reports.slice(1).map(report => <article className="vf-workflow-record" key={report.issueId}><h3>{t("mergeSource")}</h3><p><Link href={`/manager/issues/${report.issueId}`}>{report.issueId}</Link></p><p>{report.description}</p><p>{report.locationLabel}{report.location?.detail ? ` · ${report.location.detail}` : ""}</p></article>)}
        {!issue.mergedIntoIssueId && <div className="vf-workflow-actions"><h3>{t("mergeCompare")}</h3><p>{t("mergeTarget", { id: issue.id })}</p><p>{cp4(issue.activeTargetMerge ? "mergeExpanded" : "mergeDefault")}</p><label>{t("mergeSourceId")}<input value={sourceId} onChange={e => { sourceRequest.current?.abort(); setSourceLoading(false); setSourceId(e.target.value); setSource(null); setSourceError(false); setMergeReason(""); setMergeConfirmed(false); }} /></label><button type="button" className="vf-button" disabled={sourceLoading || busy} onClick={compareSource}>{sourceLoading ? t("sourceLoading") : t("compare")}</button>{sourceError && <p role="alert">{t("sourceUnavailable")}</p>}
          {source && <><div className="vf-merge-comparison"><article><h4>{t("mergeSource")}</h4><p>{source.reports[0]?.description}</p><p>{source.reports[0]?.locationLabel}{source.reports[0]?.location?.detail && ` · ${source.reports[0].location.detail}`}</p><p>{statusText(source.status)}</p><p>{t("version", { version: source.version })}</p></article><article><h4>{t("mergeTargetTitle")}</h4><p>{issue.reports[0]?.description}</p><p>{issue.reports[0]?.locationLabel}{issue.reports[0]?.location?.detail && ` · ${issue.reports[0].location.detail}`}</p><p>{statusText(issue.status)}</p><p>{t("assignee")} · {issue.assignee?.name ?? t("none")}</p><p>{t("version", { version: issue.version })}</p></article></div>{(!mergeSourceValid || !mergeTargetValid) && <p role="status">{cp4(!mergeSourceValid ? "mergeSourceBlocked" : "mergeTargetBlocked")}</p>}<label>{t("reason")}<textarea value={mergeReason} onChange={e => setMergeReason(e.target.value)} maxLength={5000} /></label><label className="vf-workflow-check"><input type="checkbox" checked={mergeConfirmed} onChange={e => setMergeConfirmed(e.target.checked)} />{t("mergeConfirm")}</label><button type="button" className="vf-button" disabled={busy || !mergeConfirmed || !mergeReason.trim() || !mergeSourceValid || !mergeTargetValid} onClick={() => void mutate(() => postMerge(source.id, issue.id, source.version, issue.version, mergeReason.trim()))}>{t("mergePending")}</button></>}
          {issue.activeMerges?.map(merge => <article className="vf-workflow-record" key={merge.mergeId}>
            <p>{merge.sourceIssueId} → {merge.targetIssueId}</p>
            <p>{t("reason")}: {merge.reason} · {t("version", { version: issue.version })}</p>
            <label>{t("reverseReason")}<textarea value={reverseReasons[merge.mergeId] ?? ""} disabled={busy} maxLength={5000}
              onChange={e => setReverseReasons(previous => ({ ...previous, [merge.mergeId]: e.target.value }))} /></label>
            <button type="button" className="vf-button" disabled={busy || !reverseReasons[merge.mergeId]?.trim()}
              onClick={() => void reverse(merge.mergeId, merge.sourceIssueId)}>{t("reverseSubmit")}</button>
          </article>)}
        </div>}
      </section>}
    </>}
  </div>;
}
