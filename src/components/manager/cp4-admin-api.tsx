"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

export class AdminError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) { super(message); }
}

export async function adminJson<T>(url: string, signal: AbortSignal, method = "GET", data?: object): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store", signal, method,
    headers: data ? { "Content-Type": "application/json" } : undefined, body: data ? JSON.stringify(data) : undefined });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new AdminError(response.status, result?.error?.message ?? "", result?.error?.code);
  return result as T;
}

export function useAdminData<T>(url: string | null, revision = 0) {
  const [state, setState] = useState<{ key: string; data?: T; error?: unknown }>();
  const key = JSON.stringify([url, revision]);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    adminJson<T>(url, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]))
      .then(data => { if (!controller.signal.aborted) setState({ key, data }); })
      .catch(error => { if (!controller.signal.aborted) setState({ key, error }); });
    return () => controller.abort();
  }, [url, key]);
  return state?.key === key ? state : undefined;
}

export function AdminFailure({ error }: { error: unknown }) {
  const t = useTranslations("Cp4");
  const locale = useLocale();
  if (!(error instanceof AdminError)) return <p role="alert">{t("failed")}</p>;
  if (error.status === 401) return <p role="alert">{t("signIn")} <a href="/login">{t("signInLink")}</a></p>;
  const message = error.status === 403 ? t("forbidden")
    : error.code === "LAST_MANAGER" ? t("lastManager")
    : error.code === "STAFF_OPEN_WORK" ? t("staffOpenWork")
    : locale === "vi" && error.message ? error.message
    : error.status === 409 ? t("conflict")
    : error.status === 400 || error.status === 422 ? t("invalid") : t("failed");
  return <p role="alert">{message}</p>;
}
