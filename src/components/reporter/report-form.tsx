"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Icon } from "@/components/shared/icon";
import { CampusMap } from "@/components/shared/campus-map";
import { FollowControl } from "./follow-control";
import { workspaceJson, issuePath, type IssueSummary } from "@/lib/reporter-workspace";
import { useSessionRefresh } from "./session-refresh";
import { PhotoUpload, type DraftPhoto } from "./photo-upload";
import { getReportOptions, getSuggestions, submitReport, ReportApiError,
  type Named, type Receipt, type ReportInput, type ReportOptions, type Suggestions } from "@/lib/reporter-api";

type Draft = { description: string; kind: "INDOOR" | "OUTDOOR"; buildingId: string; floorId: string; areaId: string;
  detail: string; category: string; latitude: string; longitude: string };
const emptyDraft: Draft = { description: "", kind: "INDOOR", buildingId: "", floorId: "", areaId: "", detail: "", category: "", latitude: "", longitude: "" };
type HintState = { kind: "idle" | "loading" } | { kind: "ready"; data: Suggestions } | { kind: "error"; error: ReportApiError };
const failure = (error: unknown) => error instanceof ReportApiError ? error : new ReportApiError("NETWORK_ERROR");

export function ReportForm({ recurrence }: { recurrence?: { id: string; closeEventId: string } }) {
  const duong = useTranslations("Duong");
  const [recurrenceState, setRecurrenceState] = useState<"pending" | "ready" | "stale">(recurrence ? "pending" : "ready");
  const [viewer, setViewer] = useState<string>();
  const lastViewer = useRef<string | undefined>(undefined);
  const [classification, setClassification] = useState<{ state: "idle" | "working" | "none" | "failed" | "ready"; code?: string }>({state:"idle"});
  const classify = useRef<AbortController | null>(null);
  const [showMap, setShowMap] = useState(false);
  const t = useTranslations("Report");
  const cp2 = useTranslations("CP2");
  const uploadsEnabled = process.env.NEXT_PUBLIC_CP2_UPLOADS_ENABLED !== "false";
  const [photos, setPhotos] = useState<DraftPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const common = useTranslations("Common");
  const reasons = useTranslations("DuplicateReasons");
  const locale = useLocale();
  const formatter = useFormatter();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [options, setOptions] = useState<ReportOptions | null>(null);
  const [catalogError, setCatalogError] = useState<ReportApiError | null>(null);
  const [reload, setReload] = useState(0);
  const [hints, setHints] = useState<HintState>({ kind: "idle" });
  const [submitError, setSubmitError] = useState<ReportApiError | null>(null);
  const [validation, setValidation] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const hintRequest = useRef<AbortController | null>(null);
  const submitRequest = useRef<AbortController | null>(null);
  const submitting = useRef(false);
  const generation = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const successHeading = useRef<HTMLHeadingElement>(null);
  const name = (entry: Named) => locale === "en" ? entry.nameEn : entry.nameVi;
  const floors = options?.buildings.find(b => b.id === draft.buildingId)?.floors ?? [];
  const areas = floors.find(f => f.id === draft.floorId)?.areas ?? [];

  const points = useMemo(() => draft.latitude.trim() && draft.longitude.trim() &&
    Number.isFinite(Number(draft.latitude)) && Number.isFinite(Number(draft.longitude)) &&
    Math.abs(Number(draft.latitude)) <= 90 && Math.abs(Number(draft.longitude)) <= 180
    ? [{ latitude: Number(draft.latitude), longitude: Number(draft.longitude), label: duong("pin") }] : [],
    [draft.latitude, draft.longitude, duong]);
  const [accountCheck, setAccountCheck] = useState(0);
  const checkAccount = useCallback(() => { setAccountCheck(n => n + 1); }, []);
  useSessionRefresh(checkAccount);
  useEffect(() => {
    const controller = new AbortController();
    workspaceJson<{user:{id:string;role:string}}>("/api/me", controller.signal)
      .then(({user}) => {
        if (controller.signal.aborted) return;
        const key = user.id + ":" + user.role;
        if (lastViewer.current && lastViewer.current !== key) {
          hintRequest.current?.abort(); classify.current?.abort(); submitRequest.current?.abort();
          generation.current++; setHints({kind:"idle"}); setClassification({state:"idle"});
          setDraft(emptyDraft); setPhotos([]); setReceipt(null); setSubmitError(null); setValidation("");
          setReload(n => n + 1);
        }
        lastViewer.current = key;
        setViewer(user.id);
      }).catch(() => {
        if (controller.signal.aborted || !lastViewer.current) return;
        hintRequest.current?.abort(); classify.current?.abort(); submitRequest.current?.abort();
        generation.current++; setHints({kind:"idle"}); setClassification({state:"idle"}); setDraft(emptyDraft);
        setPhotos([]); setReceipt(null); setViewer(undefined); setOptions(null); setReload(n => n + 1);
        lastViewer.current = undefined;
      });
    return () => controller.abort();
  }, [accountCheck]);

  useEffect(() => {
    if (!recurrence) return;
    const controller = new AbortController();
    setRecurrenceState("pending");
    workspaceJson<{item:IssueSummary}>(issuePath(recurrence.id) + "/summary", AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))
      .then(({item}) => { if (!controller.signal.aborted) setRecurrenceState(item.status === "CLOSED" && item.closeEventId === recurrence.closeEventId ? "ready" : "stale"); })
      .catch(() => { if (!controller.signal.aborted) setRecurrenceState("stale"); });
    return () => controller.abort();
  }, [recurrence, accountCheck]);

  useEffect(() => {
    if (!viewer || !options) return;
    try {
      const saved = JSON.parse(localStorage.getItem("vastfix:catalog:" + viewer) ?? "{}");
      const building = options.buildings.find(b => b.id === saved.buildingId);
      const floor = building?.floors.find(f => f.id === saved.floorId);
      const area = floor?.areas.find(a => a.id === saved.areaId);
      const category = options.categories.find(c => c.code === saved.category)?.code ?? "";
      setDraft(old => old.buildingId || old.description ? old : {...old, buildingId: building?.id ?? "", floorId: floor?.id ?? "", areaId: area?.id ?? "", category});
    } catch { /* Storage may be disabled. */ }
  }, [viewer, options]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    setCatalogError(null);
    getReportOptions(controller.signal).then(data => { if (active) setOptions(data); })
      .catch(error => { if (active) setCatalogError(failure(error)); })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; controller.abort(); clearTimeout(timeout); };
  }, [reload]);

  useEffect(() => () => { hintRequest.current?.abort(); submitRequest.current?.abort(); classify.current?.abort(); }, []);
  useEffect(() => { if (receipt) successHeading.current?.focus(); }, [receipt]);

  function change(patch: Partial<Draft>) {
    if (patch.description !== undefined) { classify.current?.abort(); setClassification({state:"idle"}); }
    generation.current++;
    hintRequest.current?.abort();
    setHints({ kind: "idle" });
    setValidation("");
    // Preserve an uncertain submission warning until an explicit new attempt.
    setDraft(old => ({ ...old, ...patch }));
  }

  function payload(): ReportInput | null {
    const invalidCoordinate = form.current?.querySelector<HTMLInputElement>('.vf-coordinate-details input:invalid');
    if (invalidCoordinate) {
      const details = invalidCoordinate.closest("details");
      if (details) details.open = true;
    }
    if (!form.current?.reportValidity()) return null;
    if (!draft.description.trim()) {
      setValidation(t("descriptionRequired"));
      form.current.querySelector<HTMLTextAreaElement>("textarea")?.focus();
      return null;
    }
    if (draft.kind === "OUTDOOR" && !draft.detail.trim()) {
      setValidation(t("detailRequired"));
      form.current.querySelector<HTMLInputElement>("#location-detail")?.focus();
      return null;
    }
    const lat = draft.latitude.trim(), lon = draft.longitude.trim();
    if (draft.kind === "OUTDOOR" && (Boolean(lat) !== Boolean(lon))) {
      setValidation(t("coordinatePair"));
      form.current.querySelector<HTMLInputElement>(lat ? "#longitude" : "#latitude")?.focus();
      return null;
    }
    setValidation("");
    return {
      description: draft.description,
      ...(draft.category ? { proposedCategoryCode: draft.category } : {}),
      location: draft.kind === "INDOOR"
        ? { kind: "INDOOR", buildingId: draft.buildingId, floorId: draft.floorId, areaId: draft.areaId, detail: draft.detail }
        : { kind: "OUTDOOR", detail: draft.detail, ...(lat && lon ? { latitude: Number(lat), longitude: Number(lon) } : {}) },
    };
  }

  async function suggestCategory() {
    classify.current?.abort();
    const c = new AbortController(); classify.current = c;
    setClassification({state:"working"});
    try {
      const result = await workspaceJson<{aiStatus:string; categoryCode:string|null}>("/api/category-suggestions",
        AbortSignal.any([c.signal, AbortSignal.timeout(12000)]), "POST", {description:draft.description});
      if (c.signal.aborted) return;
      const code = options?.categories.find(item => item.code === result.categoryCode)?.code;
      setClassification(result.aiStatus !== "ok" ? {state:"failed"} : code ? {state:"ready",code} : {state:"none"});
    } catch { if (!c.signal.aborted) setClassification({state:"failed"}); }
  }

  async function suggest() {
    const input = payload();
    if (!input || submitting.current || !options) return;
    hintRequest.current?.abort();
    const controller = new AbortController();
    hintRequest.current = controller;
    const current = ++generation.current;
    const timeout = setTimeout(() => controller.abort(), 12_000);
    setHints({ kind: "loading" });
    try {
      const data = await getSuggestions(input, controller.signal, locale);
      if (current === generation.current) setHints({ kind: "ready", data });
    } catch (error) {
      if (current === generation.current) setHints({ kind: "error", error: failure(error) });
    } finally { clearTimeout(timeout); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !options || uploading || recurrenceState !== "ready") return;
    const input = payload();
    if (!input) return;
    if (photos.some(p => !p.id)) { setValidation(cp2("uploadFirst")); return; }
    if (photos.length) input.photoIds = photos.map(p => p.id!);
    if (recurrence) {
      input.recurrenceOfIssueId = recurrence.id;
      input.recurrenceOfCloseEventId = recurrence.closeEventId;
    }
    submitting.current = true;
    setBusy(true); setSubmitError(null);
    generation.current++; hintRequest.current?.abort(); setHints({ kind: "idle" });
    const controller = new AbortController();
    submitRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 20_000);
    try {
      const result = await submitReport(input, controller.signal);
      if (controller.signal.aborted) return;
      setReceipt(result);
      if (viewer) {
        try { localStorage.setItem("vastfix:catalog:" + viewer, JSON.stringify({
          buildingId:draft.buildingId, floorId:draft.floorId, areaId:draft.areaId, category:draft.category,
        })); } catch { /* Storage may be disabled. */ }
      }
    } catch (error) {
      if (submitRequest.current !== controller) return;
      const apiError = failure(error);
      if (recurrence && ["WORKFLOW_CONFLICT","INVALID_RECURRENCE","NOT_FOUND"].includes(apiError.code)) setRecurrenceState("stale");
      if (["INVALID_LOCATION","INVALID_CATEGORY"].includes(apiError.code)) {
        setDraft(old => ({...old, buildingId:"", floorId:"", areaId:"", category:""})); setReload(n => n + 1);
      }
      setSubmitError(apiError);
    }
    finally { clearTimeout(timeout); submitting.current = false; setBusy(false); }
  }

  function errorMessage(error: ReportApiError, sending = false) {
    if (error.code === "UNAUTHENTICATED") return t("authError");
    if (error.code === "FORBIDDEN") return t("forbiddenError");
    if (error.code === "INVALID_LOCATION") return t("locationError");
    if (error.code === "INVALID_CATEGORY") return t("categoryError");
    if (error.code === "VALIDATION_ERROR" || error.code === "BAD_REQUEST") return t("validationError");
    return t(sending ? "uncertainError" : "loadError");
  }

  function errorPanel(error: ReportApiError, sending = false) {
    return <div className="vf-report-notice vf-report-error" role="alert">
      <p>{errorMessage(error, sending)}</p>
      {(error.code === "UNAUTHENTICATED" || error.code === "FORBIDDEN") && <a href="/login" target="_blank" rel="noreferrer">{t("loginTab")}</a>}
      {error.requestId && <p className="vf-fine-print">{common("requestId")}: <code>{error.requestId}</code></p>}
    </div>;
  }

  if (receipt) return <section className="vf-report-success">
    <span className="vf-icon-tile"><Icon name="shield" /></span>
    <p className="vf-eyebrow">{t("successEyebrow")}</p>
    <h1 ref={successHeading} tabIndex={-1}>{t("successTitle")}</h1>
    <p className="vf-lead">{t("successBody")}</p>
    <span className="vf-badge vf-badge-submitted">{t("submitted")}</span>
    <dl className="vf-report-receipt">
      <dt>{t("reportId")}</dt><dd><code>{receipt.report.id}</code></dd>
      <dt>{t("issueId")}</dt><dd><code>{receipt.issue.id}</code></dd>
      <dt>{t("submittedAt")}</dt><dd>{formatter.dateTime(new Date(receipt.report.submittedAt), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" })}</dd>
    </dl>
    <div className="vf-report-actions"><button type="button" className="vf-button vf-primary" onClick={() => {
      setReceipt(null); setDraft(emptyDraft); setPhotos([]); setHints({ kind: "idle" }); setSubmitError(null); setValidation("");
    }}>{t("another")}</button><Link className="vf-button" href="/">{common("home")}</Link></div>
  </section>;

  return <>
    <section className="vf-page-heading"><div><p className="vf-eyebrow">{t("eyebrow")}</p><h1>{t("title")}</h1><p className="vf-lead">{t("intro")}</p></div></section>
    {!options && !catalogError && <p role="status" className="vf-report-notice">{t("loading")}</p>}
    {catalogError && <div className="vf-report-catalog-error">{errorPanel(catalogError)}<button className="vf-button" type="button" onClick={() => setReload(n => n + 1)}>{t("reloadOptions")}</button></div>}
    <div className="vf-report-grid">
      <form ref={form} className="vf-report-form" noValidate onSubmit={submit}>
        {recurrence && <p role={recurrenceState === "stale" ? "alert" : "status"}>
          {duong(recurrenceState === "ready" ? "recurrenceReady" : recurrenceState === "stale" ? "recurrenceStale" : "working")}{" "}
          <Link href={"/issues/" + recurrence.id + "/summary"}>{duong("previousIssue")}</Link>
        </p>}
        <fieldset disabled={busy || !options} className="vf-report-fields">
          <section className="vf-report-section">
            <h2>{t("whatTitle")}</h2><p className="vf-report-help">{t("whatHelp")}</p>
            <label className="vf-field" htmlFor="description"><span>{t("description")}</span></label>
            <textarea id="description" name="description" required maxLength={5000} rows={5} value={draft.description} placeholder={t("descriptionPlaceholder")}
              aria-describedby="description-help description-count" onChange={e => change({ description: e.target.value })} />
            <div className="vf-report-caption"><p id="description-help">{t("descriptionHelp")}</p><span id="description-count">{draft.description.length}/5000</span></div>
            <label className="vf-field"><span>{t("category")}</span><select value={draft.category} onChange={e => change({ category: e.target.value })}>
              <option value="">{t("categoryUnknown")}</option>{options?.categories.map(c => <option key={c.code} value={c.code}>{name(c)}</option>)}
            </select></label>
            <button type="button" className="vf-button" disabled={!draft.description.trim() || classification.state === "working"} onClick={() => void suggestCategory()}>{duong("classify")}</button>
            {classification.state !== "idle" && <p role="status">{classification.state === "ready"
              ? duong("suggested", {name:name(options!.categories.find(c => c.code === classification.code) ?? {nameVi:"",nameEn:""})})
              : duong(classification.state === "working" ? "working" : classification.state === "none" ? "abstain" : "aiFailed")}</p>}
            {classification.code && <button type="button" className="vf-button" onClick={() => change({category:classification.code})}>{duong("useCategory")}</button>}
          </section>
          <section className="vf-report-section">
            <h2>{t("whereTitle")}</h2><p className="vf-report-help">{t("whereHelp")}</p>
            <fieldset className="vf-location-kind"><legend>{t("locationKind")}</legend>
              {(["INDOOR", "OUTDOOR"] as const).map(kind => <label key={kind} className={draft.kind === kind ? "vf-kind-selected" : ""}>
                <input type="radio" name="kind" value={kind} checked={draft.kind === kind} onChange={() => change({ kind, detail: "", latitude: "", longitude: "" })} /><Icon name="pin" />{t(kind === "INDOOR" ? "indoor" : "outdoor")}
              </label>)}
            </fieldset>
            {draft.kind === "INDOOR" && <>
              {options?.buildings.length === 0 && <p className="vf-report-notice">{t("noBuildings")}</p>}
              <div className="vf-location-selects">
                <label className="vf-field"><span>{t("building")}</span><select required value={draft.buildingId} onChange={e => change({ buildingId: e.target.value, floorId: "", areaId: "" })}>
                  <option value="">{t("chooseBuilding")}</option>{options?.buildings.map(b => <option key={b.id} value={b.id}>{name(b)}</option>)}
                </select></label>
                <label className="vf-field"><span>{t("floor")}</span><select required disabled={!draft.buildingId} value={draft.floorId} onChange={e => change({ floorId: e.target.value, areaId: "" })}>
                  <option value="">{t("chooseFloor")}</option>{floors.map(f => <option key={f.id} value={f.id}>{name(f)}</option>)}
                </select></label>
                <label className="vf-field"><span>{t("area")}</span><select required disabled={!draft.floorId} value={draft.areaId} onChange={e => change({ areaId: e.target.value })}>
                  <option value="">{t("chooseArea")}</option>{areas.map(a => <option key={a.id} value={a.id}>{name(a)}</option>)}
                </select></label>
              </div>
            </>}
            <label className="vf-field"><span>{t(draft.kind === "INDOOR" ? "indoorDetail" : "outdoorDetail")}</span><input id="location-detail" value={draft.detail} required={draft.kind === "OUTDOOR"} placeholder={t(draft.kind === "INDOOR" ? "indoorPlaceholder" : "outdoorPlaceholder")} onChange={e => change({ detail: e.target.value })} /></label>
            {draft.kind === "OUTDOOR" && <div className="vf-cp2-toolbar">
              <button type="button" className="vf-button" aria-expanded={showMap} onClick={() => setShowMap(!showMap)}>{duong(showMap ? "hideMap" : "pickPin")}</button>
              {!!(draft.latitude || draft.longitude) && <button type="button" className="vf-button" onClick={() => change({latitude:"",longitude:""})}>{duong("clearPin")}</button>}
              {showMap && <CampusMap points={points} onPick={(lat,lng) => change({latitude:String(+lat.toFixed(6)),longitude:String(+lng.toFixed(6))})} />}
            </div>}
            {draft.kind === "OUTDOOR" && <details className="vf-coordinate-details"><summary>{t("coordinates")}</summary><p className="vf-report-help">{t("coordinateHelp")}</p><div className="vf-coordinate-grid">
              <label className="vf-field"><span>{t("latitude")}</span><input id="latitude" type="number" min={-90} max={90} step="any" value={draft.latitude} onChange={e => change({ latitude: e.target.value })} /></label>
              <label className="vf-field"><span>{t("longitude")}</span><input id="longitude" type="number" min={-180} max={180} step="any" value={draft.longitude} onChange={e => change({ longitude: e.target.value })} /></label>
            </div></details>}
          </section>
        </fieldset>
        {uploadsEnabled ? <PhotoUpload purpose="REPORT" value={photos} onChange={setPhotos} disabled={busy || !options} onBusy={setUploading} />
          : <p className="vf-report-help">{cp2("uploadsUnavailable")}</p>}
        {validation && <p role="alert" className="vf-report-notice vf-report-error">{validation}</p>}
        {submitError && errorPanel(submitError, true)}
        <div className="vf-report-submit"><p>{t("submitHelp")}</p><button type="submit" className="vf-button vf-primary" disabled={busy || uploading || !options || recurrenceState !== "ready"}>{busy ? t("sending") : t("submit")}</button></div>
      </form>
      <aside className="vf-report-aside" aria-label={t("suggestionsTitle")}>
        <section className="vf-suggestion-panel">
          <span className="vf-icon-tile"><Icon name="search" /></span><h2>{t("suggestionsTitle")}</h2><p className="vf-report-help">{t("suggestionsHelp")}</p>
          <button type="button" className="vf-button" disabled={busy || !options || hints.kind === "loading"} onClick={() => void suggest()}>{hints.kind === "loading" ? t("checking") : t("check")}</button>
          <div aria-live="polite" aria-busy={hints.kind === "loading"}>
            {hints.kind === "idle" && <p className="vf-hint-placeholder">{t("suggestionsIdle")}</p>}
            {hints.kind === "loading" && <p className="vf-report-notice">{t("checkingHelp")}</p>}
            {hints.kind === "error" && <div className="vf-report-notice"><p>{hints.error.code === "UNAUTHENTICATED" || hints.error.code === "FORBIDDEN" ? errorMessage(hints.error) : t("unavailable")}</p>{hints.error.requestId && <p className="vf-fine-print">{common("requestId")}: {hints.error.requestId}</p>}</div>}
            {hints.kind === "ready" && (hints.data.aiStatus === "unavailable"
              ? <p className="vf-report-notice">{t("unavailable")}</p>
              : hints.data.suggestions.length === 0 ? <p className="vf-report-notice">{t("noSuggestions")}</p>
              : <><p className="vf-suggestion-count">{t("suggestionCount", { count: hints.data.suggestions.length })}</p><ul className="vf-suggestion-list">{hints.data.suggestions.map(item => <li key={item.reportId}>
                <h3>{item.summary}</h3><p className="vf-suggestion-location"><Icon name="pin" />{item.locationLabel}</p>
                <time dateTime={item.createdAt}>{formatter.dateTime(new Date(item.createdAt), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" })}</time>
                {typeof item.following === "boolean" && <FollowControl id={item.issueId} initial={item.following} token={item.followToken} />}
                <ul className="vf-reason-list">{[...new Set(item.reasonCodes)].map(code => <li key={code}>{reasons(code)}</li>)}</ul>
              </li>)}</ul><p className="vf-report-help">{t("suggestionNote")}</p></>)}
          </div>
        </section>
        <section className="vf-report-tip"><Icon name="shield" /><div><h2>{t("privacyTitle")}</h2><p>{t("privacyBody")}</p></div></section>
      </aside>
    </div>
  </>;
}
