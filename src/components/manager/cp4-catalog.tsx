"use client";

import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AdminError, AdminFailure, adminAccessLost, adminJson, useAdminData } from "./cp4-admin-api";

const kinds = ["categories", "buildings", "floors", "areas"] as const;
type Kind = typeof kinds[number];
type Item = { id: string; code: string; nameVi: string; nameEn: string; sortOrder: number; active: boolean;
  version: number; latitude?: number | null; longitude?: number | null };
type Items = { items: Item[] };
const root = "/api/manager/catalog/";

export function Cp4Catalog() {
  const t = useTranslations("Cp4");
  const locale = useLocale();
  const [kind, setKind] = useState<Kind>("categories");
  const [building, setBuilding] = useState("");
  const [floor, setFloor] = useState("");
  const [selected, setSelected] = useState("");
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState(false);
  const [mutationError, setMutationError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const nested = kind === "floors" || kind === "areas";
  const parent = kind === "areas" ? floor : building;
  const blockedMutation = adminAccessLost(mutationError);
  const buildings = useAdminData<Items>(!blockedMutation && nested ? root + "buildings" : null, revision);
  const floors = useAdminData<Items>(!blockedMutation && kind === "areas" && building ? root + "floors?parentId=" + building : null, revision);
  const rows = useAdminData<Items>(!blockedMutation && (!nested || parent) ? root + kind + (nested ? "?parentId=" + parent : "") : null, revision);
  const item = rows?.data?.items.find(row => row.id === selected);
  const name = (row: Item) => locale === "vi" ? row.nameVi : row.nameEn;
  const errors = [mutationError, buildings?.error, floors?.error, rows?.error];
  const accessError = errors.find(adminAccessLost);
  const error = accessError ?? errors.find(value => value != null);
  const parentActive = !nested || (!!buildings?.data?.items.find(row => row.id === building)?.active &&
    (kind === "floors" || !!floors?.data?.items.find(row => row.id === floor)?.active));
  const ready = !nested || !!parent;

  function refresh() { setMutationError(null); setRevision(n => n + 1); }
  function resetSelection() { setSelected(""); setNotice(false); setMutationError(null); }
  function failed(cause: unknown) {
    setMutationError(cause); setNotice(false);
    if (adminAccessLost(cause) || cause instanceof AdminError && cause.status === 409) setRevision(n => n + 1);
  }
  return <section className="vf-cp2">
    <h1>{t("catalog")}</h1>
    {accessError ? <><AdminFailure error={accessError} /><button type="button" className="vf-button" onClick={refresh}>{t("reload")}</button></> : <>
    <div className="vf-cp2-toolbar">
      <label className="vf-field">{t("catalogKind")}<select disabled={busy} value={kind} onChange={e => { setKind(e.target.value as Kind); resetSelection(); }}>
        {kinds.map(value => <option key={value} value={value}>{t(value)}</option>)}
      </select></label>
      {nested && <label className="vf-field">{t("building")}<select disabled={busy || !buildings?.data} value={building} onChange={e => { setBuilding(e.target.value); setFloor(""); resetSelection(); }}>
        <option value="">{t("select")}</option>{buildings?.data?.items.map(row => <option key={row.id} value={row.id}>{name(row)}{!row.active && ` (${t("inactive")})`}</option>)}
      </select></label>}
      {kind === "areas" && <label className="vf-field">{t("floor")}<select value={floor} disabled={busy || !floors?.data} onChange={e => { setFloor(e.target.value); resetSelection(); }}>
        <option value="">{t("select")}</option>{floors?.data?.items.map(row => <option key={row.id} value={row.id}>{name(row)}{!row.active && ` (${t("inactive")})`}</option>)}
      </select></label>}
      <button type="button" className="vf-button" disabled={busy} onClick={() => { setNotice(false); refresh(); }}>{t("reload")}</button>
    </div>
    {!!error && <AdminFailure error={error} />}
    {!ready && !error && <p>{t("selectParent")}</p>}
    {ready && !rows && <p role="status">{t("loading")}</p>}
    {notice && <p role="status">{t("saved")}</p>}
    {rows?.data && (!nested || (buildings?.data && (kind === "floors" || floors?.data))) && <>
      <div className="vf-cp2-toolbar">
        <label className="vf-field">{t("catalogItem")}<select disabled={busy} value={selected} onChange={e => { setSelected(e.target.value); setNotice(false); setMutationError(null); }}>
          <option value="">{t("create")}</option>{rows.data.items.map(row => <option key={row.id} value={row.id}>{row.code} · {name(row)} · {t(row.active ? "active" : "inactive")}</option>)}
        </select></label>
      </div>
      <CatalogForm key={`${kind}/${parent}/${selected}/${item?.version}/${revision}`} kind={kind} item={item} parent={nested ? parent : undefined}
        parentActive={parentActive} busy={busy} setBusy={setBusy} failed={failed}
        saved={row => { setSelected(row.id); setNotice(true); refresh(); }} />
    </>}
    </>}
  </section>;
}

function CatalogForm({ kind, parent, item, saved, parentActive, busy, setBusy, failed }: {
  kind: Kind; parent?: string; item?: Item; saved: (row: Item) => void; parentActive: boolean;
  busy: boolean; setBusy: (busy: boolean) => void; failed: (error: unknown) => void;
}) {
  const t = useTranslations("Cp4");
  const [error, setError] = useState<unknown>(null);
  const [active, setActive] = useState(item?.active ?? parentActive);
  const [confirmed, confirm] = useState(false);
  const disabling = item?.active && !active;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (disabling && !confirmed)) return;
    const form = new FormData(event.currentTarget);
    const latitude = String(form.get("latitude") ?? "");
    const longitude = String(form.get("longitude") ?? "");
    if (!!latitude !== !!longitude) { setError(new Error(t("coordinatePair"))); return; }
    const data = {
      nameVi: String(form.get("nameVi")).trim(), nameEn: String(form.get("nameEn")).trim(),
      sortOrder: Number(form.get("sortOrder")), active: active && parentActive,
      ...(kind === "buildings" ? { latitude: latitude ? Number(latitude) : null, longitude: longitude ? Number(longitude) : null } : {}),
      ...(item ? { expectedVersion: item.version } : { code: String(form.get("code")).trim(), ...(parent ? { parentId: parent } : {}) }),
    };
    setBusy(true); setError(null);
    try {
      const result = await adminJson<{ item: Item }>(root + kind + (item ? `/${item.id}` : ""), AbortSignal.timeout(15000), item ? "PATCH" : "POST", data);
      saved(result.item);
    } catch (cause) { failed(cause); }
    finally { setBusy(false); }
  }
  return <form className="vf-cp2-card" onSubmit={submit}>
    <h2>{item ? `${item.code} · ${t("edit")}` : t("create")}</h2>
    <fieldset disabled={busy}>
      <div className="vf-workflow-fields">
        {!item && <label>{t("code")}<input name="code" required maxLength={60} pattern="[A-Za-z0-9][A-Za-z0-9_\-]*" /></label>}
        <label>{t("nameVi")}<input name="nameVi" defaultValue={item?.nameVi} required maxLength={200} /></label>
        <label>{t("nameEn")}<input name="nameEn" defaultValue={item?.nameEn} required maxLength={200} /></label>
        <label>{t("order")}<input name="sortOrder" type="number" min={0} max={100000} defaultValue={item?.sortOrder ?? 0} required /></label>
        {kind === "buildings" && <>
          <label>{t("latitude")}<input name="latitude" type="number" min={-90} max={90} step="any" defaultValue={item?.latitude ?? ""} /></label>
          <label>{t("longitude")}<input name="longitude" type="number" min={-180} max={180} step="any" defaultValue={item?.longitude ?? ""} /></label>
        </>}
      </div>
      <label><input type="checkbox" disabled={!parentActive} checked={active && parentActive} onChange={e => { setActive(e.target.checked); confirm(false); }} /> {t("active")}</label>
      {!parentActive && <p>{t("inactiveParent")}</p>}
      {disabling && <p><label><input type="checkbox" checked={confirmed} onChange={e => confirm(e.target.checked)} /> {t("confirmDeactivate")}</label></p>}
      <p><button className="vf-button vf-primary" disabled={!!disabling && !confirmed}>{busy ? t("loading") : t("save")}</button></p>
    </fieldset>
    {error instanceof Error && error.message === t("coordinatePair") ? <p role="alert">{error.message}</p> : !!error && <AdminFailure error={error} />}
  </form>;
}
