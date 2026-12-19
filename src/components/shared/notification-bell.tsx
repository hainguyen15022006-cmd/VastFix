"use client";

import { useId, useRef } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Icon } from "./icon";
import type { PreviewState, WorkspaceNotice } from "@/lib/manager-cp3";

type Props = {
  state: PreviewState;
  unreadCount: number;
  items: WorkspaceNotice[];
  hasMore: boolean;
  busy?: boolean;
  error?: string;
  onOpen?: () => void;
  onRefresh: () => void;
  onRead: (id: string) => void;
  onLoadMore: () => void;
  renderDestination: (item: WorkspaceNotice, close: () => void) => React.ReactNode;
};

export function NotificationBell({ state, unreadCount, items, hasMore, busy, error, onOpen, onRefresh, onRead, onLoadMore, renderDestination }: Props) {
  const t = useTranslations("Cp3Manager");
  const format = useFormatter();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const close = () => dialog.current?.close();

  return <>
    <button ref={trigger} className="vf-button" type="button" aria-haspopup="dialog" onClick={() => { dialog.current?.showModal(); onOpen?.(); }}>
      <Icon name="bell" />
      {t("notifications")}
      {(state === "ready" || state === "empty") && <span className="vf-badge" aria-live="polite">{t("unreadCount", { count: unreadCount })}</span>}
    </button>
    <dialog ref={dialog} className="vf-dialog cp3-notice-dialog" aria-labelledby={headingId} onClose={() => trigger.current?.focus()}>
      <header className="vf-dialog-header">
        <h2 id={headingId}>{t("notifications")}</h2>
        <button className="vf-button" type="button" onClick={close}>{t("close")}</button>
      </header>
      <button className="vf-button" type="button" disabled={busy || state === "loading"} onClick={onRefresh}>{t("refresh")}</button>
      {state === "loading" && <p role="status">{t("loading")}</p>}
      {state === "error" && <p role="alert">{t("loadError")}</p>}
      {error && <p role="alert">{error}</p>}
      {state === "empty" && <p role="status">{t("notificationsEmpty")}</p>}
      {state === "ready" && <ul className="cp3-list">
        {items.map(item => <li key={item.id}>
          <div className="cp3-actions">
            <strong>{t(`notice_${item.type}`)}</strong>
            <span className="vf-badge">{t(item.read ? "read" : "unread")}</span>
          </div>
          <time dateTime={item.createdAt}>{format.dateTime(new Date(item.createdAt), {
            dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
          })}</time>
          <div className="cp3-actions">
            {renderDestination(item, close)}
            <button className="vf-button" type="button" aria-disabled={item.read || busy} onClick={() => { if (!item.read && !busy) onRead(item.id); }}>
              {t(item.read ? "read" : "markRead")}
            </button>
          </div>
        </li>)}
      </ul>}
      {state === "ready" && hasMore && <button className="vf-button" type="button" disabled={busy} onClick={onLoadMore}>{t("loadMore")}</button>}
    </dialog>
  </>;
}
