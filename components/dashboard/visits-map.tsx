"use client";

// Located sites drawn as circles sized by how many visits they've had.

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import { removeMapSafely } from "@/lib/leaflet-safe";

export type MapSite = { id: string; label: string; lat: number; lng: number; visits: number };

export default function VisitsMap({ sites }: { sites: MapSite[] }) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let map: import("leaflet").Map | null = null;
    let cancelled = false;
    import("leaflet").then((L) => {
      if (cancelled || !el.current) return;
      map = L.map(el.current, { scrollWheelZoom: false, attributionControl: true }).setView([54.3, -2.5], 5);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      const max = Math.max(1, ...sites.map((s) => s.visits));
      // Biggest sites first so small ones sit on top and stay tappable.
      const sorted = [...sites].sort((a, b) => b.visits - a.visits);
      for (const s of sorted) {
        const radius = 7 + 18 * Math.sqrt(s.visits / max);
        const marker = L.circleMarker([s.lat, s.lng], {
          radius: s.visits ? radius : 5,
          color: "#ffffff",
          weight: 2,
          fillColor: "#124B6C",
          fillOpacity: s.visits ? 0.75 : 0.35,
        }).addTo(map);
        const tip = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = s.label;
        tip.append(strong, document.createElement("br"), `${s.visits} visit${s.visits === 1 ? "" : "s"}`);
        marker.bindTooltip(tip, { direction: "top" });
        marker.on("click", () => marker.openTooltip());
      }
      if (sites.length === 1) map.setView([sites[0].lat, sites[0].lng], 11);
      else if (sites.length > 1) map.fitBounds(L.latLngBounds(sites.map((s) => [s.lat, s.lng])), { padding: [30, 30], maxZoom: 11 });
    });
    return () => {
      cancelled = true;
      if (map) removeMapSafely(map);
    };
  }, [sites]);

  return <div ref={el} className="z-0 h-64 w-full overflow-hidden rounded-md" />;
}
