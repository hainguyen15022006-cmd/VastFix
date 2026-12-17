"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import "leaflet/dist/leaflet.css";

export type MapPoint = { latitude: number; longitude: number; label: string };
export function CampusMap({ points, onPick }: { points: MapPoint[]; onPick?: (lat: number, lng: number) => void }) {
  const t = useTranslations("Duong");
  const node = useRef<HTMLDivElement>(null);
  const pick = useRef(onPick); pick.current = onPick;
  const [error, setError] = useState(false);
  const selectable = !!onPick;
  useEffect(() => {
    let active = true;
    let map: import("leaflet").Map | undefined;
    setError(false);
    import("leaflet").then(L => {
      if (!active || !node.current) return;
      map = L.map(node.current).setView(points.length ? [points[0].latitude, points[0].longitude] : [0, 0], points.length ? 16 : 2);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).on("tileerror", () => { if (active) setError(true); }).addTo(map);
      for (const p of points) {
        const label = document.createElement("span"); label.textContent = p.label;
        L.circleMarker([p.latitude, p.longitude], { radius: 8 }).bindPopup(label).addTo(map);
      }
      if (points.length > 1) map.fitBounds(L.latLngBounds(points.map(p => [p.latitude, p.longitude])), { maxZoom: 16, padding: [24, 24] });
      if (selectable) map.on("click", e => pick.current?.(e.latlng.lat, ((e.latlng.lng + 180) % 360 + 360) % 360 - 180));
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; map?.remove(); };
  }, [points, selectable]);
  return <>
    <div ref={node} role="region" aria-label={t("map")} style={{ height: "min(55vh, 400px)", width: "100%", isolation: "isolate" }} />
    {error && <p role="status">{t("mapError")}</p>}
  </>;
}
