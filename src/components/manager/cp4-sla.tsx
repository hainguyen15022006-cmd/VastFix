"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Timestamp } from "@/components/reporter/cp2-common";
import type { SlaCalendar, SlaPriority } from "@/lib/cp4/sla-calendar";
import { AdminError, AdminFailure, adminAccessLost, adminJson, useAdminData } from "./cp4-admin-api";

type Policy = { revision: number; timeZone: string; p0Minutes: number; p1Minutes: number; p2Minutes: number;
  nearDueMinutes: number; calendar: SlaCalendar; provisional: boolean; reason: string; createdAt: string };
type PolicyState = { policy: Policy | null; automaticEnabled: boolean };
type Preview = { dueAt: string; startedAt: string; policyRevision: number; provisional: boolean };
const policyPath = "/api/manager/sla/policy";
const defaultCalendar: SlaCalendar = { workingDays: [1, 2, 3, 4, 5],
  intervals: [{ start: "08:00", end: "12:00" }, { start: "13:00", end: "17:00" }], holidays: [], exceptions: [] };

export function Cp4Sla() {
  const t = useTranslations("Cp4");
  const [revision, revise] = useState(0);
  const [saved, setSaved] = useState(false);
  const [mutationError, setMutationError] = useState<unknown>(null);
  const accessError = adminAccessLost(mutationError);
  const state = useAdminData<PolicyState>(accessError ? null : policyPath, revision);
  function failed(error: unknown) {
    setMutationError(error); setSaved(false);
    if (adminAccessLost(error) || error instanceof AdminError && error.status === 409) revise(n => n + 1);
  }
  return <section className="vf-cp2">
    <h1>{t("sla")}</h1>
    {!!mutationError && <AdminFailure error={mutationError} />}
    {state?.error ? <AdminFailure error={state.error} /> : !state && !accessError && <p role="status">{t("loading")}</p>}
    {saved && <p role="status">{t("saved")}</p>}
    {!accessError && state?.data && <>
      <p>{t(state.data.automaticEnabled ? "slaOn" : "slaOff")}</p>
      <p>{t("policyScope")}</p>
      <PolicyForm key={state.data.policy?.revision ?? 0} policy={state.data.policy} failed={failed} saved={() => { setMutationError(null); setSaved(true); revise(n => n + 1); }} />
      {state.data.policy && <SlaPreview key={state.data.policy.revision} policy={state.data.policy} accessDenied={failed} />}
    </>}
    <button type="button" className="vf-button" onClick={() => { setSaved(false); setMutationError(null); revise(n => n + 1); }}>{t("reload")}</button>
  </section>;
}

function Slots({ value, change }: { value: SlaCalendar["intervals"]; change: (value: SlaCalendar["intervals"]) => void }) {
  const t = useTranslations("Cp4");
  return <>
    {value.map((slot, index) => <div className="vf-cp2-toolbar" key={index}>
      <label className="vf-field">{t("startTime")}<input type="time" required value={slot.start} onChange={e => change(value.map((row, i) => i === index ? { ...row, start: e.target.value } : row))} /></label>
      <label className="vf-field">{t("endTime")}<input type="text" required maxLength={5} pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]|24:00" placeholder="17:00" value={slot.end} onChange={e => change(value.map((row, i) => i === index ? { ...row, end: e.target.value } : row))} /></label>
      <button type="button" className="vf-button" onClick={() => change(value.filter((_, i) => i !== index))}>{t("remove")}</button>
    </div>)}
    <button type="button" className="vf-button" onClick={() => change([...value, { start: "08:00", end: "12:00" }])}>{t("addInterval")}</button>
  </>;
}

function PolicyForm({ policy, saved, failed }: { policy: Policy | null; saved: () => void; failed: (error: unknown) => void }) {
  const t = useTranslations("Cp4");
  const [calendar, setCalendar] = useState(policy?.calendar ?? defaultCalendar);
  const [holidays, setHolidays] = useState(calendar.holidays.join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const data = { expectedRevision: policy?.revision ?? 0, timeZone: "Asia/Ho_Chi_Minh",
      p0Minutes: Number(form.get("p0")), p1Minutes: Number(form.get("p1")), p2Minutes: Number(form.get("p2")),
      nearDueMinutes: Number(form.get("near")), reason: String(form.get("reason")).trim(),
      calendar: { ...calendar, holidays: holidays.split(/[\s,]+/).filter(Boolean) },
    };
    setError(null); setBusy(true);
    try { await adminJson(policyPath, AbortSignal.timeout(15000), "POST", data); saved(); }
    catch (cause) { if (adminAccessLost(cause) || cause instanceof AdminError && cause.status === 409) failed(cause); else setError(cause); }
    finally { setBusy(false); }
  }
  return <form className="vf-cp2-card" onSubmit={submit}>
    <h2>{policy ? t("policyRevision", { revision: policy.revision }) : t("newPolicy")}</h2>
    {policy && <p><Timestamp value={policy.createdAt} /> · {policy.reason} · {t("provisional")}</p>}
    <fieldset disabled={busy}>
      <div className="vf-workflow-fields">
        <label>{t("p0Minutes")}<input type="number" name="p0" min={1} max={525600} required defaultValue={policy?.p0Minutes ?? 240} /></label>
        <label>{t("p1Minutes")}<input type="number" name="p1" min={1} max={525600} required defaultValue={policy?.p1Minutes ?? 480} /></label>
        <label>{t("p2Minutes")}<input type="number" name="p2" min={1} max={525600} required defaultValue={policy?.p2Minutes ?? 1440} /></label>
        <label>{t("nearMinutes")}<input type="number" name="near" min={1} max={525600} required defaultValue={policy?.nearDueMinutes ?? 60} /></label>
      </div>
      <fieldset className="vf-cp4-group">
        <legend>{t("workingDays")}</legend>
        <div className="vf-cp2-toolbar">{[1, 2, 3, 4, 5, 6, 7].map(day => <label key={day}>
          <input type="checkbox" checked={calendar.workingDays.includes(day)} onChange={e => setCalendar({ ...calendar,
            workingDays: e.target.checked ? [...calendar.workingDays, day] : calendar.workingDays.filter(d => d !== day),
          })} /> {t(`day${day}`)}</label>)}</div>
        <Slots value={calendar.intervals} change={intervals => setCalendar({ ...calendar, intervals })} />
      </fieldset>
      <label className="vf-field">{t("holidays")}<textarea value={holidays} onChange={e => setHolidays(e.target.value)} rows={3} /></label>
      <fieldset className="vf-cp4-group">
        <legend>{t("exceptions")}</legend>
        <p>{t("exceptionHint")}</p>
        {calendar.exceptions.map((entry, index) => <div className="vf-cp4-group" key={index}>
          <label className="vf-field">{t("exceptionDate")}<input type="date" required value={entry.date} onChange={e => setCalendar({ ...calendar,
            exceptions: calendar.exceptions.map((row, i) => i === index ? { ...row, date: e.target.value } : row),
          })} /></label>
          <Slots value={entry.intervals} change={intervals => setCalendar({ ...calendar,
            exceptions: calendar.exceptions.map((row, i) => i === index ? { ...row, intervals } : row),
          })} />
          <button type="button" className="vf-button" onClick={() => setCalendar({ ...calendar,
            exceptions: calendar.exceptions.filter((_, i) => i !== index),
          })}>{t("removeException")}</button>
        </div>)}
        <button type="button" className="vf-button" onClick={() => setCalendar({ ...calendar,
          exceptions: [...calendar.exceptions, { date: "", intervals: [] }],
        })}>{t("addException")}</button>
      </fieldset>
      <label className="vf-field">{t("reason")}<input name="reason" required maxLength={5000} /></label>
      <p><button className="vf-button vf-primary" disabled={!calendar.workingDays.length || !calendar.intervals.length}>{busy ? t("loading") : t("savePolicy")}</button></p>
    </fieldset>
    {!!error && <AdminFailure error={error} />}
  </form>;
}

function SlaPreview({ policy, accessDenied }: { policy: Policy; accessDenied: (error: unknown) => void }) {
  const t = useTranslations("Cp4");
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const input = { startedAt: `${form.get("startedAt")}:00+07:00`, priority: form.get("priority") as SlaPriority, policyRevision: policy.revision };
    setPreview(undefined); setError(null); setBusy(true);
    try { setPreview(await adminJson<Preview>("/api/manager/sla/preview", AbortSignal.timeout(15000), "POST", input)); }
    catch (cause) { if (adminAccessLost(cause)) accessDenied(cause); else setError(cause); }
    finally { setBusy(false); }
  }
  return <form className="vf-cp2-card" onSubmit={submit} onChange={() => { setPreview(undefined); setError(null); }}>
    <h2>{t("preview")}</h2>
    <fieldset disabled={busy} className="vf-workflow-fields">
      <label>{t("cycleStart")} (UTC+07:00)<input type="datetime-local" name="startedAt" required /></label>
      <label>{t("priority")}<select name="priority" defaultValue="P1"><option>P0</option><option>P1</option><option>P2</option></select></label>
      <button className="vf-button">{busy ? t("loading") : t("preview")}</button>
    </fieldset>
    {preview && <p role="status">{t("previewDeadline")} <Timestamp value={preview.dueAt} /> · {t("policyRevision", { revision: preview.policyRevision })}{preview.provisional && ` · ${t("provisional")}`}</p>}
    {!!error && <AdminFailure error={error} />}
  </form>;
}
