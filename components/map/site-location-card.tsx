"use client";

// Shows where a project's site is. The location is set when the project is
// created, or changed with the project's Edit button, so there are no
// controls to set it here.

import { useMemo, useState } from "react";
import { MapOffline } from "@/components/map/map-offline";
import dynamic from "next/dynamic";
import { formatUkDateTime } from "@/lib/site-notes";
import { directionsUrl, w3wUrl, type SiteLocation } from "@/lib/site-location-types";
import type { MapMarker } from "./site-map";

const SiteMap = dynamic(() => import("./site-map").then((m) => m.SiteMap).catch(() => MapOffline), {
  ssr: false,
  loading: () => <div className="h-48 w-full animate-pulse rounded-md bg-slate-100" />,
});

type Props = {
  projectId: string;
  title: string;
  site: SiteLocation;
};

// SQLite datetime('now') is UTC without a zone marker.
const sqliteUtc = (v: string) => (v.includes("T") ? v : `${v.replace(" ", "T")}Z`);

export function SiteLocationCard({ projectId, title, site }: Props) {
  const [copied, setCopied] = useState(false);

  const markers: MapMarker[] = useMemo(
    () => [{ id: projectId, lat: site.lat, lng: site.lng, title, popup: (el) => (el.textContent = title) }],
    [site, projectId, title]
  );

  async function copyGridRef() {
    await navigator.clipboard?.writeText(site.grid_ref).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-lg font-semibold text-aqua">Site location</h2>
      <SiteMap markers={markers} className="h-48 w-full rounded-md border border-slate-200" />
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-slate-500">Grid ref</dt>
        <dd className="flex items-center gap-2">
          <span className="font-semibold text-slate-900" data-testid="grid-ref">
            {site.grid_ref}
          </span>
          <button type="button" onClick={copyGridRef} className="text-xs text-aqua underline">
            {copied ? "Copied ✓" : "Copy"}
          </button>
        </dd>
        <dt className="text-slate-500">E / N</dt>
        <dd>
          {site.easting}, {site.northing}
        </dd>
        {site.w3w && (
          <>
            <dt className="text-slate-500">what3words</dt>
            <dd>
              <a
                href={w3wUrl(site.w3w)}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-red-600 underline"
                data-testid="w3w"
              >
                ///{site.w3w}
              </a>
            </dd>
          </>
        )}
        <dt className="text-slate-500">Lat / long</dt>
        <dd>
          {site.lat.toFixed(6)}, {site.lng.toFixed(6)}
        </dd>
      </dl>
      <p className="text-xs text-slate-500">
        Set by {site.located_by_name || "unknown"}
        {site.located_at && ` on ${formatUkDateTime(sqliteUtc(site.located_at))}`}
        {site.accuracy_m != null ? ` · GPS ±${site.accuracy_m} m` : ""}
      </p>
      <a
        href={directionsUrl(site)}
        target="_blank"
        rel="noreferrer"
        className="w-fit rounded-md border border-aqua px-3 py-1.5 text-sm font-medium text-aqua"
      >
        🧭 Directions
      </a>
    </section>
  );
}
