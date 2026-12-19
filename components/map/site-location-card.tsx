"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { formatUkDateTime } from "@/lib/site-notes";
import { directionsUrl, w3wUrl, type SiteLocation } from "@/lib/site-location-types";
import type { MapMarker } from "./site-map";
import { inputClass } from "@/components/visit/fields";

const SiteMap = dynamic(() => import("./site-map").then((m) => m.SiteMap), {
  ssr: false,
  loading: () => <div className="h-48 w-full animate-pulse rounded-md bg-slate-100" />,
});

// Phone GPS worse than this gets a warning before it's saved.
const POOR_ACCURACY_M = 50;

type Props = {
  projectId: string;
  title: string;
  site: SiteLocation | null;
  onChanged: () => Promise<void> | void;
};

// SQLite datetime('now') is UTC without a zone marker.
const sqliteUtc = (v: string) => (v.includes("T") ? v : `${v.replace(" ", "T")}Z`);

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("unsupported"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 0,
    });
  });
}

export function SiteLocationCard({ projectId, title, site, onChanged }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [gridOpen, setGridOpen] = useState(false);
  const [gridRef, setGridRef] = useState("");
  const [copied, setCopied] = useState(false);

  const markers: MapMarker[] = useMemo(
    () =>
      site
        ? [{ id: projectId, lat: site.lat, lng: site.lng, title, popup: (el) => (el.textContent = title) }]
        : [],
    [site, projectId, title]
  );

  async function save(body: Record<string, unknown>) {
    const res = await fetch(`/api/projects/${projectId}/location`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) {
      setError(data?.error ?? "Couldn't save the location. Check your signal and try again.");
      return false;
    }
    if (data?.w3wStatus === "no_key") {
      setNotice("Location saved. what3words isn't switched on yet, so only the grid reference was added.");
    } else if (data?.w3wStatus === "failed") {
      setNotice("Location saved, but what3words couldn't be reached. Tap “Get what3words” to try again.");
    }
    await onChanged();
    return true;
  }

  async function useMyLocation() {
    setError(null);
    setNotice(null);
    if (site && !confirm("Replace the saved site location with where you are now?")) return;
    setBusy("gps");
    try {
      const pos = await getPosition();
      const accuracy = Math.round(pos.coords.accuracy);
      if (
        accuracy > POOR_ACCURACY_M &&
        !confirm(
          `Your phone's location is only accurate to about ±${accuracy} m right now. ` +
            "Stepping outside or waiting a moment usually helps. Save it anyway?"
        )
      ) {
        return;
      }
      await save({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy });
    } catch (e) {
      const code = (e as GeolocationPositionError)?.code;
      setError(
        code === 1
          ? "Location permission was blocked. Allow location for this site in your browser settings, or enter a grid reference instead."
          : code === 3
            ? "Couldn't get a GPS fix in time. Try again outside, or enter a grid reference."
            : "Couldn't get your location. Try again, or enter a grid reference."
      );
    } finally {
      setBusy(null);
    }
  }

  async function saveGridRef(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy("grid");
    if (await save({ gridRef })) {
      setGridOpen(false);
      setGridRef("");
    }
    setBusy(null);
  }

  async function retryW3w() {
    if (!site) return;
    setError(null);
    setNotice(null);
    setBusy("w3w");
    await save({ lat: site.lat, lng: site.lng, accuracy: site.accuracy_m ?? undefined });
    setBusy(null);
  }

  async function clearLocation() {
    if (!confirm("Remove this site's location? It will disappear from the site map.")) return;
    setBusy("clear");
    await fetch(`/api/projects/${projectId}/location`, { method: "DELETE" }).catch(() => null);
    await onChanged();
    setBusy(null);
  }

  async function copyGridRef() {
    if (!site) return;
    await navigator.clipboard?.writeText(site.grid_ref).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-lg font-semibold text-aqua">Site location</h2>

      {site ? (
        <>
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
            <dt className="text-slate-500">what3words</dt>
            <dd>
              {site.w3w ? (
                <a
                  href={w3wUrl(site.w3w)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-red-600 underline"
                  data-testid="w3w"
                >
                  ///{site.w3w}
                </a>
              ) : (
                <span className="text-slate-500">
                  Not available{" "}
                  <button
                    type="button"
                    onClick={retryW3w}
                    disabled={busy !== null}
                    className="text-xs text-aqua underline"
                  >
                    {busy === "w3w" ? "Getting…" : "Get what3words"}
                  </button>
                </span>
              )}
            </dd>
            <dt className="text-slate-500">Lat / long</dt>
            <dd>
              {site.lat.toFixed(6)}, {site.lng.toFixed(6)}
            </dd>
          </dl>
          <p className="text-xs text-slate-500">
            Set by {site.located_by_name || "unknown"}
            {site.located_at && ` on ${formatUkDateTime(sqliteUtc(site.located_at))}`}
            {site.accuracy_m != null ? ` · GPS ±${site.accuracy_m} m` : " · from grid reference"}
          </p>
          <a
            href={directionsUrl(site)}
            target="_blank"
            rel="noreferrer"
            className="w-fit rounded-md border border-aqua px-3 py-1.5 text-sm font-medium text-aqua"
          >
            🧭 Directions
          </a>
        </>
      ) : (
        <p className="text-sm text-slate-600">
          No location yet. When you’re on site, tap “Use my location”. It’ll add the grid reference and what3words
          and put the site on the map.
        </p>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}
      {notice && <p className="text-sm text-amber-700">{notice}</p>}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={useMyLocation}
          disabled={busy !== null}
          className="rounded-md bg-aqua px-4 py-2 font-medium text-white disabled:bg-slate-300"
        >
          {busy === "gps" ? "Getting location…" : site ? "📍 Update to my location" : "📍 Use my location"}
        </button>
        <button
          type="button"
          onClick={() => setGridOpen((o) => !o)}
          disabled={busy !== null}
          className="rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-700"
        >
          Enter grid ref
        </button>
        {site && (
          <button
            type="button"
            onClick={clearLocation}
            disabled={busy !== null}
            className="rounded-md px-3 py-2 text-sm text-red-600"
          >
            Remove
          </button>
        )}
      </div>

      {gridOpen && (
        <form onSubmit={saveGridRef} className="flex flex-col gap-2">
          <input
            value={gridRef}
            onChange={(e) => setGridRef(e.target.value)}
            placeholder="e.g. SE 2996 3334 or 429960, 433340"
            aria-label="Grid reference"
            autoCapitalize="characters"
            required
            className={inputClass}
          />
          <button
            type="submit"
            disabled={busy !== null}
            className="w-fit rounded-md bg-aqua px-4 py-2 font-medium text-white disabled:bg-slate-300"
          >
            {busy === "grid" ? "Saving…" : "Save grid ref"}
          </button>
        </form>
      )}
    </section>
  );
}
