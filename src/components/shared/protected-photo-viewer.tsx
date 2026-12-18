"use client";

import { useEffect, useState } from "react";
import type { WorkflowPhoto } from "@/lib/manager-workflow";

export function ProtectedPhotoViewer({ photo, alt, loading, unavailable, onReady }: {
  photo: WorkflowPhoto; alt: string; loading: string; unavailable: string;
  onReady?: (photoId: string, ready: boolean) => void;
}) {
  const [state, setState] = useState<{ url?: string; error?: boolean }>({});
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    setState({});
    onReady?.(photo.photoId, false);
    fetch(photo.url, { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("photo unavailable");
        const blob = await response.blob();
        if (!["image/jpeg", "image/png", "image/webp"].includes(blob.type)) throw new Error("unsupported image");
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ url: objectUrl });
      }).catch(() => { if (!controller.signal.aborted) setState({ error: true }); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [photo.url, photo.photoId, onReady]);
  return <figure className="vf-photo">{state.url ? <img src={state.url} alt={alt}
    onLoad={() => onReady?.(photo.photoId, true)}
    onError={() => { setState({ error: true }); onReady?.(photo.photoId, false); }} />
    : <p role={state.error ? "alert" : "status"}>{state.error ? unavailable : loading}</p>}</figure>;
}
