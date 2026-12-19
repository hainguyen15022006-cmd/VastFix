"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Timestamp } from "@/components/reporter/cp2-common";
import { AdminError, AdminFailure, adminAccessLost, adminJson, useAdminData } from "./cp4-admin-api";

const roles = ["REPORTER", "STAFF", "MANAGER"] as const;
type Role = typeof roles[number];
type User = { id: string; name: string; email: string; role: Role; emailVerified: boolean; version: number };
type Audit = { id: string; fromRole: Role; toRole: Role; reason: string; actorUserId: string; createdAt: string };
type Page<T> = { items: T[]; nextCursor: string | null };
const root = "/api/manager/users";

export function Cp4Users() {
  const t = useTranslations("Cp4");
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState("");
  const [selected, select] = useState("");
  const [revision, revise] = useState(0);
  const [notice, setNotice] = useState(false);
  const [mutationError, setMutationError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const params = new URLSearchParams({ q: query });
  if (cursor) params.set("cursor", cursor);
  const page = useAdminData<Page<User>>(adminAccessLost(mutationError) ? null : `${root}?${params}`, revision);
  const user = page?.data?.items.find(row => row.id === selected);
  const accessError = [mutationError, page?.error].find(adminAccessLost);
  function reload() { setCursor(""); setMutationError(null); revise(n => n + 1); }
  const failed = useCallback((cause: unknown) => {
    setMutationError(cause); setNotice(false);
    if (adminAccessLost(cause) || cause instanceof AdminError && cause.status === 409) revise(n => n + 1);
  }, []);
  return <section className="vf-cp2">
    <h1>{t("roles")}</h1>
    {accessError ? <><AdminFailure error={accessError} /><button className="vf-button" onClick={reload}>{t("reload")}</button></> : <>
    <form className="vf-cp2-toolbar" onSubmit={e => { e.preventDefault(); setQuery(String(new FormData(e.currentTarget).get("q")).trim()); select(""); setNotice(false); reload(); }}>
      <label className="vf-field">{t("searchUsers")}<input name="q" type="search" maxLength={200} disabled={busy} /></label>
      <button className="vf-button" disabled={busy}>{t("search")}</button>
      <button type="button" className="vf-button" disabled={busy} onClick={() => { setNotice(false); reload(); }}>{t("reload")}</button>
    </form>
    {page?.error ? <AdminFailure error={page.error} /> : !page ? <p role="status">{t("loading")}</p> : null}
    {!!mutationError && <AdminFailure error={mutationError} />}
    {notice && <p role="status">{t("saved")}</p>}
    {page?.data && (page.data.items.length ? <div className="vf-field"><label htmlFor="cp4-role-account">{t("account")}</label><select id="cp4-role-account" disabled={busy} value={selected} onChange={e => { select(e.target.value); setNotice(false); setMutationError(null); }}>
      <option value="">{t("select")}</option>{page.data.items.map(row => <option key={row.id} value={row.id}>{row.name} · {row.email} · {t(row.role)}</option>)}
    </select></div> : <p>{t("empty")}</p>)}
    <div className="vf-cp2-toolbar">
      {cursor && <button type="button" className="vf-button" disabled={busy} onClick={() => { setCursor(""); select(""); setMutationError(null); }}>{t("first")}</button>}
      {page?.data?.nextCursor && <button type="button" className="vf-button" disabled={busy} onClick={() => { setCursor(page.data!.nextCursor!); select(""); setMutationError(null); }}>{t("next")}</button>}
    </div>
    {user && <RoleForm key={`${user.id}/${user.version}/${revision}`} user={user} busy={busy} setBusy={setBusy} failed={failed}
      saved={() => { setNotice(true); setMutationError(null); revise(n => n + 1); }} />}
    </>}
  </section>;
}

function RoleForm({ user, saved, busy, setBusy, failed }: {
  user: User; saved: () => void; busy: boolean; setBusy: (busy: boolean) => void; failed: (error: unknown) => void;
}) {
  const t = useTranslations("Cp4");
  const [role, setRole] = useState(user.role);
  const [reason, setReason] = useState("");
  const [confirmed, confirm] = useState(false);
  const [cursor, setCursor] = useState("");
  const audit = useAdminData<Page<Audit>>(`${root}/${user.id}/role-history${cursor ? `?cursor=${cursor}` : ""}`);
  useEffect(() => { if (adminAccessLost(audit?.error)) failed(audit.error); }, [audit?.error, failed]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmed || role === user.role || !reason.trim() || busy || !user.emailVerified) return;
    setBusy(true);
    try {
      await adminJson(`${root}/${user.id}/role`, AbortSignal.timeout(15000), "PATCH", { expectedVersion: user.version, role, reason: reason.trim() });
      saved();
    } catch (cause) { failed(cause); confirm(false); }
    finally { setBusy(false); }
  }
  if (adminAccessLost(audit?.error)) return <AdminFailure error={audit.error} />;
  return <div className="vf-cp2-card">
    <h2>{user.name}</h2><p>{user.email} · {t(user.role)}</p>
    {!user.emailVerified && <p>{t("verifyFirst")}</p>}
    <form onSubmit={submit}>
      <fieldset disabled={busy || !user.emailVerified}>
        <div className="vf-workflow-fields">
          <label>{t("newRole")}<select value={role} onChange={e => { setRole(e.target.value as Role); confirm(false); }}>{roles.map(value => <option key={value} value={value}>{t(value)}</option>)}</select></label>
          <label>{t("reason")}<input required maxLength={2000} value={reason} onChange={e => { setReason(e.target.value); confirm(false); }} /></label>
        </div>
        <p><label><input type="checkbox" checked={confirmed} disabled={role === user.role} onChange={e => confirm(e.target.checked)} /> {t("confirmRole", { from: t(user.role), to: t(role) })}</label></p>
        <button className="vf-button vf-primary" disabled={!confirmed || role === user.role || !reason.trim()}>{busy ? t("loading") : t("save")}</button>
      </fieldset>
    </form>
    <h3>{t("roleHistory")}</h3>
    {audit?.error ? <AdminFailure error={audit.error} /> : !audit ? <p role="status">{t("loading")}</p> : audit.data?.items.length ? <ol>
      {audit.data.items.map(row => <li key={row.id}><Timestamp value={row.createdAt} /> · {t(row.fromRole)} → {t(row.toRole)} · {row.reason}<br /><code>{row.actorUserId}</code></li>)}
    </ol> : <p>{t("empty")}</p>}
    {cursor && <button type="button" className="vf-button" onClick={() => setCursor("")}>{t("first")}</button>}
    {audit?.data?.nextCursor && <button type="button" className="vf-button" onClick={() => setCursor(audit.data!.nextCursor!)}>{t("next")}</button>}
  </div>;
}
