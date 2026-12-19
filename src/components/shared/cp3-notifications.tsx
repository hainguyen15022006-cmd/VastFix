"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { notificationDestination, type PreviewState, type WorkspaceNotice } from "@/lib/manager-cp3";
import { accessLost, cp3Json, noticeModel, type Cp3Viewer, type NoticePage } from "@/lib/manager-cp3-api";
import { NotificationBell } from "./notification-bell";

const blank = { items: [] as WorkspaceNotice[], unreadCount: 0, nextCursor: null as string | null };
const sessionFor = (signal: AbortSignal) => cp3Json<{ user: Cp3Viewer }>("/api/me", signal);
const sameViewer = (a: Cp3Viewer, b: Cp3Viewer) => a.id === b.id && a.role === b.role;

export function Cp3Notifications({ pathname }: { pathname: string }) {
  const t = useTranslations("Cp3Manager");
  const [viewer, setViewer] = useState<Cp3Viewer | null>(null);
  const [page, setPage] = useState(blank);
  const [state, setState] = useState<PreviewState>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);

  const run = useCallback(async (operation: "refresh" | "more" | "read", viewerOnScreen?: Cp3Viewer, value?: string) => {
    if (pending.current && operation !== "refresh") return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    if (operation === "refresh") { setPage(blank); setState("loading"); }
    setBusy(true);
    setError(false);

    try {
      const { user } = await sessionFor(signal);
      if (signal.aborted) return;
      const changed = viewerOnScreen && !sameViewer(user, viewerOnScreen);
      if (changed) { setPage(blank); setState("loading"); }
      setViewer(user);
      const reading = !changed && operation === "read" ? value : undefined;
      if (reading) {
        await cp3Json(`/api/my/notifications/${encodeURIComponent(reading)}/read`, signal, true);
      }
      const query = !changed && operation === "more" && value ? `?cursor=${encodeURIComponent(value)}` : "";
      const data = await cp3Json<NoticePage>(`/api/my/notifications${query}`, signal);
      const latest = (await sessionFor(signal)).user;
      if (signal.aborted) return;
      if (!sameViewer(latest, user)) {
        setViewer(latest); setPage(blank); setState("loading");
        const fresh = await cp3Json<NoticePage>("/api/my/notifications", signal);
        const confirmed = (await sessionFor(signal)).user;
        if (signal.aborted) return;
        if (!sameViewer(confirmed, latest)) { setViewer(null); return; }
        const freshItems = fresh.items.map(noticeModel).filter((item): item is WorkspaceNotice => item !== null);
        setPage({ items: freshItems, unreadCount: fresh.unreadCount, nextCursor: fresh.nextCursor });
        setState(freshItems.length || fresh.nextCursor ? "ready" : "empty");
        return;
      }
      const items = data.items.map(noticeModel).filter((item): item is WorkspaceNotice => item !== null);
      setPage(previous => ({
        items: reading ? previous.items.map(item => item.id === reading ? { ...item, read: true } : item)
          : query ? [...new Map([...previous.items, ...items].map(item => [item.id, item])).values()] : items,
        unreadCount: data.unreadCount, nextCursor: reading ? previous.nextCursor : data.nextCursor,
      }));
      setState(items.length || query || reading || data.nextCursor ? "ready" : "empty");
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (accessLost(cause)) { setViewer(null); setPage(blank); }
      else if (operation === "refresh") setState("error");
      else {
        // A failed read or cursor can belong to a session that has just changed.
        try {
          const current = (await sessionFor(AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]))).user;
          if (controller.signal.aborted) return;
          if (!viewerOnScreen || !sameViewer(current, viewerOnScreen)) {
            setViewer(current); setPage(blank); setState("error");
          } else setError(true);
        } catch {
          if (!controller.signal.aborted) { setViewer(null); setPage(blank); }
        }
      }
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }, []);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void run("refresh"); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", restored);
    return () => {
      pending.current?.abort();
      pending.current = null;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", restored);
    };
  }, [pathname, run]);

  if (!viewer) return null;
  const refresh = () => void run("refresh", viewer);
  return <NotificationBell
    key={`${viewer.id}:${viewer.role}`}
    state={state} unreadCount={page.unreadCount} items={page.items} hasMore={!!page.nextCursor}
    busy={busy} error={error ? t("loadError") : undefined}
    onOpen={refresh} onRefresh={refresh}
    onRead={id => void run("read", viewer, id)}
    onLoadMore={() => { if (page.nextCursor) void run("more", viewer, page.nextCursor); }}
    renderDestination={(item, close) => {
      const href = notificationDestination(viewer.role, item);
      return href ? <Link href={href} prefetch={false} onClick={close}>{t("openDestination")}</Link> : <span>{t("destinationUnavailable")}</span>;
    }}
  />;
}
