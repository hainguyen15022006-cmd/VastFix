"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cp2Failure } from "@/lib/cp2-api";
import { workspaceJson, type FollowedPage } from "@/lib/reporter-workspace";
import { Failure } from "./cp2-common";
import { useSessionRefresh } from "./session-refresh";
import { FollowControl } from "./follow-control";

export function FollowedList() {
  const t = useTranslations("Duong");
  const status = useTranslations("CP2.statuses");
  const locale = useLocale();
  const [page, setPage] = useState<FollowedPage>({ items: [], nextCursor: null });
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<ReturnType<typeof cp2Failure>>();
  const request = useRef<AbortController | null>(null);
  const load = useCallback(async (cursor?: string) => {
    request.current?.abort();
    const c = new AbortController(); request.current = c;
    setBusy(true); setError(undefined);
    if (!cursor) setPage({items: [], nextCursor: null});
    const q = new URLSearchParams({ locale });
    if (cursor) q.set("cursor", cursor);
    try {
      const data = await workspaceJson<FollowedPage>("/api/my/followed-issues?" + q, AbortSignal.any([c.signal, AbortSignal.timeout(15000)]));
      if (!c.signal.aborted) setPage(old => ({
        items: cursor ? [...new Map([...old.items, ...data.items].map(item => [item.issueId, item])).values()] : data.items,
        nextCursor: data.nextCursor,
      }));
    } catch (cause) {
      if (c.signal.aborted) return;
      const failure = cp2Failure(cause);
      if ([401,403,404].includes(failure.status)) setPage({items: [], nextCursor: null});
      setError(failure);
    } finally { if (!c.signal.aborted) setBusy(false); }
  }, [locale]);
  const refresh = useCallback(() => { void load(); }, [load]);
  useEffect(() => { refresh(); return () => request.current?.abort(); }, [refresh]);
  useSessionRefresh(refresh);
  return <section className="vf-cp2"><h1>{t("followed")}</h1><button type="button" className="vf-button" onClick={refresh}>{t("refresh")}</button>
    {busy && <p role="status">{t("working")}</p>}
    {error && <Failure error={error} />}
    {!busy && !error && !page.items.length && <p>{t("empty")}</p>}
    <ul className="vf-cp2-cards">{page.items.map(item => <li key={item.issueId}>
      <Link href={"/issues/" + item.issueId + "/summary"} prefetch={false}>{item.summary}</Link>
      <p>{item.locationLabel} · {status(item.status)}</p>
      {item.merged && <p>{t("effective", { id: item.effectiveIssueId })}</p>}
      <FollowControl id={item.issueId} initial token={undefined} onChanged={refresh} />
    </li>)}</ul>
    {page.nextCursor && !busy && <button type="button" className="vf-button" onClick={() => void load(page.nextCursor!)}>{t("more")}</button>}
  </section>;
}
