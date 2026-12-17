"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cp2Failure } from "@/lib/cp2-api";
import { issuePath, workspaceJson } from "@/lib/reporter-workspace";
import { Failure } from "./cp2-common";

export function OutcomeControls({ id, effectiveId = id, closeEventId, eligible, alreadySent, refresh }: {
  id: string; effectiveId?: string; closeEventId: string | null; eligible: boolean; alreadySent: boolean; refresh: () => void;
}) {
  const t = useTranslations("Duong");
  const [outcome, setOutcome] = useState("SATISFIED");
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(alreadySent);
  const [error, setError] = useState<ReturnType<typeof cp2Failure>>();
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function submit() {
    if (request.current || !closeEventId || sent || !eligible) return;
    if (outcome === "UNSATISFACTORY" && !note.trim()) return;
    const c = new AbortController(); request.current = c;
    const timer = setTimeout(() => c.abort(), 15000);
    setError(undefined); setBusy(true);
    try {
      await workspaceJson(issuePath(effectiveId) + "/outcome-feedback", c.signal, "POST", { closeEventId, outcome, note: note.trim() ? note : null });
      setSent(true);
    } catch (cause) {
      const failure = cp2Failure(cause);
      setError(failure);
    } finally { clearTimeout(timer); request.current = null; setBusy(false); }
  }
  if (!closeEventId) return null;
  const blocked = error && [401, 403, 404, 409, 0, 500, 502, 503].includes(error.status);
  const query = new URLSearchParams({ recurrenceOfIssueId: id, recurrenceOfCloseEventId: closeEventId });
  return <section className="vf-cp2-card">
    <h2>{t("feedback")}</h2>
    {sent && <p role="status">{t("feedbackSent")}</p>}
    {eligible && !sent && <form onSubmit={e => { e.preventDefault(); void submit(); }}>
      <fieldset disabled={busy || !!blocked}>
        <legend>{t("feedback")}</legend>
        <label><input type="radio" name="outcome" checked={outcome === "SATISFIED"} onChange={() => setOutcome("SATISFIED")} /> {t("satisfied")}</label>{" "}
        <label><input type="radio" name="outcome" checked={outcome === "UNSATISFACTORY"} onChange={() => setOutcome("UNSATISFACTORY")} /> {t("unsatisfied")}</label>
        <label className="vf-field">{t("reason")}<textarea maxLength={5000} required={outcome === "UNSATISFACTORY"} value={note} onChange={e => setNote(e.target.value)} /></label>
        <button className="vf-button vf-primary" disabled={outcome === "UNSATISFACTORY" && !note.trim()}>{t("sendFeedback")}</button>
      </fieldset>
    </form>}
    {error && <Failure error={error} />}
    {blocked ? <button type="button" className="vf-button" onClick={refresh}>{t("refresh")}</button>
      : <Link className="vf-button" href={"/reports/new?" + query} prefetch={false}>{t("recurrence")}</Link>}
  </section>;
}
