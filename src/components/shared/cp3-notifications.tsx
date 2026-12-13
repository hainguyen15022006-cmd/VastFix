"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { notificationDestination, type PreviewState, type WorkspaceNotice } from "@/lib/manager-cp3";
import { accessLost, cp3Json, noticeModel, type Cp3Viewer, type NoticePage } from "@/lib/manager-cp3-api";
import { NotificationBell } from "./notification-bell";

const blank = { items: [] as WorkspaceNotice[], unreadCount: 0, nextCursor: null as string | null };
const sessionFor = (signal: AbortSignal) => cp3Json<{ user: Cp3Viewer }>("/api/me", signal);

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
    const { signal } = controller;
    if (operation === "refresh") { setPage(blank); setState("loading"); }
    setBusy(true);
    setError(false);

    try {
      const { user } = await sessionFor(signal);
      if (signal.aborted) return;
      const changed = viewerOnScreen && (user.id !== viewerOnScreen.id || user.role !== viewerOnScreen.role);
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
      if (latest.id !== user.id || latest.role !== user.role) {
        setViewer(null); setPage(blank);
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
      if (signal.aborted) return;
      if (accessLost(cause)) { setViewer(null); setPage(blank); }
      else if (operation === "refresh") setState("error");
      else setError(true);
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }, []);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) void run("refresh"); };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      pending.current?.abort();
      pending.current = null;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [pathname, run]);

  if (!viewer) return null;
  const refresh = () => void run("refresh", viewer);
  return <NotificationBell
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
