"use client";
import { useTranslations, useFormatter } from "next-intl";
import { useState } from "react";
import { Cp2Error, type Photo } from "@/lib/cp2-api";

export function Failure({ error }: { error: Cp2Error }) {
  const t = useTranslations("CP2");
  const key = error.status === 401 ? "auth" : error.status === 403 ? "forbidden" : error.status === 409 ? "conflict"
    : error.status === 404 ? "missing" : error.status === 413 ? "tooLarge" : error.status === 415 ? "fileType"
    : error.status === 400 || error.status === 422 ? "invalid" : "failed";
  return <div role="alert" className="vf-report-notice vf-report-error"><p>{t(key)}</p>
    {error.status === 401 && <a href="/login">{t("login")}</a>}
    {error.requestId && <small>{t("reference")}: {error.requestId}</small>}</div>;
}
export function Timestamp({ value }: { value: string }) {
  const f = useFormatter();
  return <time dateTime={value}>{f.dateTime(new Date(value), { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" })}</time>;
}
function PrivatePhoto({ id }: Photo) {
  const t = useTranslations("CP2");
  const [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  return <figure>{failed ? <div role="alert"><p>{t("photoFailed")}</p><button type="button" className="vf-button" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>{t("retry")}</button></div>
    : <img key={attempt} src={`/api/photos/${encodeURIComponent(id)}?attempt=${attempt}`} alt={t("photoAlt")} loading="lazy" onError={() => setFailed(true)} />}</figure>;
}
export function PhotoGallery({ photos }: { photos: Photo[] }) {
  return <div className="vf-cp2-photos">{photos.map(p => <PrivatePhoto key={p.id} id={p.id} />)}</div>;
}
