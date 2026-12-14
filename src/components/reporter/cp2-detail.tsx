"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { act, getDetail, cp2Failure, uuid, Cp2Error, type Detail } from "@/lib/cp2-api";
import { Failure, PhotoGallery, Timestamp } from "./cp2-common";
import { OutcomeControls } from "./outcome-controls";
import { useSessionRefresh } from "./session-refresh";
import { PhotoUpload, type DraftPhoto } from "./photo-upload";

export function Cp2Detail({ id, staff = false }: { id: string; staff?: boolean }) {
  const t = useTranslations("CP2");
  const locale = useLocale();
  const duong = useTranslations("Duong");
  const [item, setItem] = useState<Detail | null>(null), [error, setError] = useState<Cp2Error | null>(null);
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [stale, setStale] = useState(false);
  const [note, setNote] = useState(""), [materials, setMaterials] = useState(""), [completion, setCompletion] = useState("");
  const [photos, setPhotos] = useState<DraftPhoto[]>([]), [uploading, setUploading] = useState(false), [notice, setNotice] = useState("");
  const controller = useRef<AbortController | null>(null), generation = useRef(0), lock = useRef(false);
  const base = staff ? "/api/staff/issues" : "/api/my/reports";
  const load = useCallback(async () => {
    controller.current?.abort(); const c = new AbortController(); controller.current = c; const run = ++generation.current;
    setLoading(true); setItem(null); setError(null); setNotice("");
    const timer = setTimeout(() => c.abort(), 15_000);
    try {
      if (!uuid(id)) throw new Cp2Error(404);
      const data = await getDetail(`${base}/${encodeURIComponent(id)}?locale=${locale}`, c.signal);
      if (run === generation.current) {
        setItem(data); setStale(false);
        // A POST can commit even when its response/follow-up GET is lost.
        // Already-linked evidence must never remain as a reusable draft.
        setPhotos(old => old.filter(p => !data.evidencePhotos.some(saved => saved.id === p.id)));
        if (data.status === "AWAITING_REVIEW" || data.status === "CLOSED") setCompletion("");
      }
    } catch (e) { if (run === generation.current) {
      const failure = cp2Failure(e); setError(failure);
      if ([401, 403, 404].includes(failure.status)) { setPhotos([]); setNote(""); setMaterials(""); setCompletion(""); }
    } }
    finally { clearTimeout(timer); if (run === generation.current) setLoading(false); }
  }, [base, id, locale]);
  useEffect(() => { void load(); return () => { generation.current++; controller.current?.abort(); }; }, [load]);
  const refresh = useCallback(() => { if (!lock.current && !uploading) void load(); }, [load, uploading]);
  useSessionRefresh(refresh);
  async function action(kind: "start" | "progress" | "submit") {
    if (!item || lock.current || stale || uploading) return;
    if (kind === "progress" && !note.trim()) { setNotice(t("noteRequired")); return; }
    if (kind === "submit" && (!completion.trim() || !photos.length || photos.some(p => !p.id))) { setNotice(t("evidenceRequired")); return; }
    lock.current = true; setBusy(true); setNotice(""); setError(null);
    const c = new AbortController(); controller.current = c; const run = ++generation.current;
    const timer = setTimeout(() => c.abort(), 20_000);
    try {
      const data = await act(id, kind, { expectedVersion: item.version,
        ...(kind === "progress" ? { progressNote: note, materials } : {}),
        ...(kind === "submit" ? { completionNote: completion, evidencePhotoIds: photos.map(p => p.id) } : {}) }, c.signal, locale);
      if (run !== generation.current) return;
      setItem(data); setNotice(t("saved"));
      if (kind === "progress") { setNote(""); setMaterials(""); }
      if (kind === "submit") { setCompletion(""); setPhotos([]); }
    } catch (e) {
      if (run !== generation.current) return;
      const failure = cp2Failure(e); setError(failure);
      // A failed/invalid response may follow a successful write. Reload before another write.
      if (![400, 413, 415, 422].includes(failure.status)) setStale(true);
      if ([401, 403, 404].includes(failure.status)) { setItem(null); setPhotos([]); setNote(""); setMaterials(""); setCompletion(""); }
    } finally { clearTimeout(timer); lock.current = false; if (run === generation.current) setBusy(false); }
  }
  const locked = busy || uploading || stale || !!item?.merged || !!item?.reviewRequired;
  return <section className="vf-cp2"><Link href={staff ? "/staff/issues" : "/my-reports"}>{t("back")}</Link>
    <h1>{t(staff ? "jobDetail" : "reportDetail")}</h1>
    {error && <Failure error={error} />}
    <button type="button" className="vf-button" disabled={busy || uploading || loading} onClick={() => void load()}>{t("refresh")}</button>
    {loading && <p role="status">{t("loading")}</p>}
    {notice && <p role="status" className="vf-report-notice">{notice}</p>}
    {item && <><article className="vf-cp2-card"><span className="vf-badge">{t(`statuses.${item.status}`)}</span>
      <p className="vf-cp2-description">{item.description}</p><p>{item.locationLabel}</p>{item.locationDetail && item.locationDetail !== item.locationLabel && <p className="vf-cp2-description">{t("locationDetail")}: {item.locationDetail}</p>}
      <dl><dt>{t("updated")}</dt><dd><Timestamp value={item.updatedAt} /></dd><dt>{t("due")}</dt><dd>{item.dueAt ? <Timestamp value={item.dueAt} /> : t("noDue")}</dd></dl>
      {item.merged && <p className="vf-report-notice">{t("merged")}</p>}{item.reviewRequired && <p className="vf-report-notice">{t("reviewRequired")}</p>}
      {item.returnReason && <div className="vf-report-notice"><h2>{t("returned")}</h2><p className="vf-cp2-description">{item.returnReason}</p></div>}
      <h2>{t("reportPhotos")}</h2><PhotoGallery photos={item.photos} />
      {!!item.evidencePhotos.length && <><h2>{t("previousEvidence")}</h2><PhotoGallery photos={item.evidencePhotos} /></>}
    </article>
      {staff && item.status === "ASSIGNED" && <button className="vf-button vf-primary" disabled={locked} onClick={() => void action("start")}>{t("start")}</button>}
      {staff && item.status === "IN_PROGRESS" && <div className="vf-cp2-work">
        <form onSubmit={e => { e.preventDefault(); void action("progress"); }}><fieldset disabled={locked}><legend>{t("progress")}</legend>
          <label className="vf-field"><span>{t("note")}</span><textarea required maxLength={5000} rows={4} value={note} onChange={e => setNote(e.target.value)} /></label>
          <label className="vf-field"><span>{t("materials")}</span><textarea maxLength={2000} rows={3} value={materials} onChange={e => setMaterials(e.target.value)} /></label>
          <button className="vf-button" type="submit">{t("saveProgress")}</button></fieldset></form>
        <form onSubmit={e => { e.preventDefault(); void action("submit"); }}><fieldset disabled={locked}><legend>{t("completion")}</legend>
          <label className="vf-field"><span>{t("completionNote")}</span><textarea required maxLength={5000} rows={4} value={completion} onChange={e => setCompletion(e.target.value)} /></label>
          <PhotoUpload purpose="WORK_EVIDENCE" issueId={id} value={photos} onChange={setPhotos} disabled={busy || stale || item.merged || item.reviewRequired} onBusy={setUploading}
            onAccessLost={failure => { setError(failure); setItem(null); setStale(true); setUploading(false); setPhotos([]); setNote(""); setMaterials(""); setCompletion(""); }} />
          <p>{t("submitHelp")}</p><button className="vf-button vf-primary" type="submit">{t("submitWork")}</button></fieldset></form>
      </div>}
      {staff && item.status === "AWAITING_REVIEW" && <p className="vf-report-notice">{t("awaiting")}</p>}
      {item.status === "CLOSED" && <p className="vf-report-notice">{t("closed")}</p>}
      {!staff && uuid(item.recurrenceOfIssueId) && <Link prefetch={false} href={"/issues/" + item.recurrenceOfIssueId + "/summary"}>{duong("previousIssue")}</Link>}
      {!staff && item.status === "CLOSED" && uuid(item.issueId) && <OutcomeControls key={item.closeEventId}
        id={item.issueId} effectiveId={uuid(item.effectiveIssueId) ? item.effectiveIssueId : undefined}
        closeEventId={uuid(item.closeEventId) ? item.closeEventId : null}
        eligible={!!item.canGiveFeedback} alreadySent={!!item.hasFeedback} refresh={refresh} />}
      <section className="vf-cp2-card"><h2>{t("history")}</h2><ol className="vf-cp2-history">{item.events.map(event => <li key={event.id}>
        <strong>{t.has(`events.${event.type}`) ? t(`events.${event.type}`) : t("event")}</strong><Timestamp value={event.createdAt} />
        {event.note && <p className="vf-cp2-description">{event.note}</p>}</li>)}</ol></section>
    </>}
  </section>;
}
