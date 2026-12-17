"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cp2Failure } from "@/lib/cp2-api";
import { issuePath, workspaceJson } from "@/lib/reporter-workspace";
import { Failure } from "./cp2-common";

export function FollowControl({ id, initial, token, onChanged }: {
  id: string; initial: boolean; token?: string; onChanged?: (following: boolean) => void;
}) {
  const t = useTranslations("Duong");
  const [following, setFollowing] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReturnType<typeof cp2Failure>>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function toggle() {
    if (request.current) return;
    const c = new AbortController();
    request.current = c; setBusy(true); setError(undefined);
    const timer = setTimeout(() => c.abort(), 15000);
    try {
      const result = await workspaceJson<{ following: boolean }>(issuePath(id) + "/follow", c.signal,
        following ? "DELETE" : "POST", following ? undefined : token ? { followToken: token } : {});
      if (typeof result.following !== "boolean") throw new Error();
      setFollowing(result.following); onChanged?.(result.following);
    } catch (cause) { setError(cp2Failure(cause)); }
    finally { clearTimeout(timer); request.current = null; setBusy(false); }
  }
  return <div className="vf-cp2-toolbar">
    <button type="button" className="vf-button" aria-pressed={following} disabled={busy || error?.status === 409} onClick={() => void toggle()}>
      {t(busy ? "working" : following ? "unfollow" : "follow")}
    </button>
    {following && <Link href={"/issues/" + id + "/summary"} prefetch={false}>{t("summary")}</Link>}
    {error && <Failure error={error} />}
  </div>;
}
