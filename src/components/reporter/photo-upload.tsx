"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { upload, deleteDraft, cp2Failure, type Cp2Error } from "@/lib/cp2-api";
import { Failure } from "./cp2-common";

export type DraftPhoto = { key: string; file: File; id?: string; error?: Cp2Error };
export function PhotoUpload({ purpose, issueId, value, onChange, disabled = false, onBusy, onAccessLost }: {
  purpose: "REPORT" | "WORK_EVIDENCE"; issueId?: string; value: DraftPhoto[];
  onChange: (photos: DraftPhoto[]) => void; disabled?: boolean; onBusy: (busy: boolean) => void; onAccessLost?: (error: Cp2Error) => void;
}) {
  const t = useTranslations("CP2");
  const [validation, setValidation] = useState("");
  const [working, setWorking] = useState<string | null>(null);
  const current = useRef(value); current.current = value;
  const lock = useRef(false), mounted = useRef(true), controller = useRef<AbortController | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort(); }; }, []);
  async function send(photo: DraftPhoto) {
    if (lock.current || disabled) return;
    lock.current = true; setWorking(photo.key); onBusy(true);
    const c = new AbortController(); controller.current = c;
    const timer = setTimeout(() => c.abort(), 30_000);
    try {
      const id = await upload(photo.file, purpose, issueId, c.signal);
      if (mounted.current) onChange(current.current.map(p => p.key === photo.key ? { ...p, id, error: undefined } : p));
    } catch (e) {
      if (mounted.current) {
        const failure = cp2Failure(e);
        onChange(current.current.map(p => p.key === photo.key ? { ...p, error: failure } : p));
        if ([401, 403].includes(failure.status) || (purpose === "WORK_EVIDENCE" && failure.status === 404)) onAccessLost?.(failure);
      }
    } finally { clearTimeout(timer); lock.current = false; if (mounted.current) { setWorking(null); onBusy(false); } }
  }
  async function remove(photo: DraftPhoto) {
    if (lock.current || disabled) return;
    if (!photo.id) { onChange(current.current.filter(p => p.key !== photo.key)); return; }
    lock.current = true; setWorking(photo.key); onBusy(true);
    const c = new AbortController(); controller.current = c; const timer = setTimeout(() => c.abort(), 15_000);
    try {
      await deleteDraft(photo.id, c.signal);
      if (mounted.current) onChange(current.current.filter(p => p.key !== photo.key));
    } catch (e) {
      if (mounted.current) { const failure = cp2Failure(e); onChange(current.current.map(p => p.key === photo.key ? { ...p, error: failure } : p));
        if ([401, 403].includes(failure.status)) onAccessLost?.(failure); }
    } finally { clearTimeout(timer); lock.current = false; if (mounted.current) { setWorking(null); onBusy(false); } }
  }
  return <section className="vf-report-section"><h2>{t(purpose === "REPORT" ? "reportPhotos" : "completionPhotos")}</h2>
    <p className="vf-report-help">{t("photoRules")}</p><p className="vf-report-help">{t("photoPrivacy")}</p>
    <label className="vf-field"><span>{t("choosePhotos")}</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={disabled || !!working || value.length >= 3}
      onChange={e => {
        const files = Array.from(e.target.files ?? []); e.target.value = "";
        if (files.length + value.length > 3) { setValidation(t("tooMany")); return; }
        if (files.some(f => !["image/jpeg", "image/png", "image/webp"].includes(f.type))) { setValidation(t("fileType")); return; }
        if (files.some(f => f.size > 5 * 1024 * 1024 || f.size === 0)) { setValidation(t("tooLarge")); return; }
        setValidation(""); onChange([...value, ...files.map(file => ({ key: crypto.randomUUID(), file }))]);
      }} /></label>
    {validation && <p role="alert">{validation}</p>}
    <ul className="vf-cp2-upload-list">{value.map(p => <li key={p.key}><span>{p.file.name}</span>
      <span role="status">{p.id ? t("uploaded") : working === p.key ? t("uploading") : t("pending")}</span>
      {!p.id && <button type="button" className="vf-button" disabled={disabled || !!working} onClick={() => void send(p)}>{t(p.error ? "retry" : "upload")}</button>}
      <button type="button" className="vf-button" disabled={disabled || !!working} onClick={() => void remove(p)}>{t("remove")}</button>
      {p.error && <Failure error={p.error} />}</li>)}</ul>
  </section>;
}
