"use client";

import { useEffect, useMemo, useState } from "react";
import { MapOffline } from "@/components/map/map-offline";
import { getCachedJson } from "@/lib/offline/cached-json";
import { projectHref } from "@/lib/links";
import Link from "next/link";
import dynamic from "next/dynamic";
import { formatUkDate } from "@/lib/site-notes";
import type { SiteLocation } from "@/lib/site-location-types";
import type { MapMarker } from "@/components/map/site-map";
import { fillSitePopup } from "@/components/map/site-popup";

const SiteMap = dynamic(() => import("@/components/map/site-map").then((m) => m.SiteMap).catch(() => MapOffline), {
  ssr: false,
  loading: () => <div className="h-[60vh] w-full animate-pulse rounded-lg bg-slate-100" />,
});

type MapSite = {
  id: string;
  project_code: string;
  project_name: string;
  client: string;
  location: string;
  visit_count: number;
  last_visit: string | null;
  site: SiteLocation | null;
};

function visitLine(s: MapSite): string {
  if (s.visit_count === 0) return "Not visited yet";
  return `${s.visit_count} visit${s.visit_count === 1 ? "" : "s"} · last ${formatUkDate(s.last_visit ?? "")}`;
}

export default function MapPage() {
  const [sites, setSites] = useState<MapSite[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "visited" | "not_visited">("all");

  useEffect(() => {
    getCachedJson<{ sites: NonNullable<typeof sites> }>("/api/map")
      .then(({ data }) => setSites(data.sites))
      .catch(() => setError("Could not load the site map."));
  }, []);

  const located = useMemo(
    () =>
      (sites ?? []).filter(
        (s) =>
          s.site &&
          (filter === "all" || (filter === "visited" ? s.visit_count > 0 : s.visit_count === 0))
      ),
    [sites, filter]
  );
  const unlocated = (sites ?? []).filter((s) => !s.site);

  const markers: MapMarker[] = useMemo(
    () =>
      located.map((s) => ({
        id: s.id,
        lat: s.site!.lat,
        lng: s.site!.lng,
        title: `${s.project_code} — ${s.project_name}`,
        popup: (el) =>
          fillSitePopup(el, {
            title: `${s.project_code} — ${s.project_name}`,
            subtitle: s.client,
            site: s.site!,
            lines: [visitLine(s)],
            link: { href: projectHref(s.id), text: "Open project" },
          }),
      })),
    [located]
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-4 p-4">
      <div className="flex items-center justify-between">
        <img src="/brand/logo.png" alt="Aqua Consultants" className="w-36" />
        <Link href="/dashboard" className="text-sm text-aqua underline">
          Dashboard
        </Link>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold text-aqua">Site map</h1>
        {sites && (
          <p className="text-sm text-slate-600">
            {located.length} site{located.length === 1 ? "" : "s"} shown
          </p>
        )}
      </div>

      <div className="flex gap-2 text-sm" role="group" aria-label="Filter sites">
        {(
          [
            ["all", "All sites"],
            ["visited", "Visited"],
            ["not_visited", "Not visited yet"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            aria-pressed={filter === value}
            className={`rounded-full border px-3 py-1 ${
              filter === value ? "border-aqua bg-aqua text-white" : "border-slate-300 bg-white text-slate-700"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <SiteMap markers={markers} focusId={focusId} className="h-[60vh] w-full rounded-lg border border-slate-200" />

      {sites && sites.length === 0 && (
        <p className="text-sm text-slate-600">
          No projects yet.{" "}
          <Link href="/projects/new" className="text-aqua underline">
            Create one
          </Link>
          , then set its location.
        </p>
      )}

      {located.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold text-aqua-blue">Sites</h2>
          <ul className="flex flex-col gap-2">
            {located.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    setFocusId(null);
                    setTimeout(() => setFocusId(s.id), 0);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-md border border-slate-200 bg-white p-3 text-left hover:border-aqua"
                >
                  <span>
                    <span className="block font-medium text-slate-900">
                      {s.project_code} — {s.project_name}
                    </span>
                    <span className="block text-sm text-slate-600">
                      {s.site!.grid_ref}
                      {s.site!.w3w && ` · ///${s.site!.w3w}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-500">{visitLine(s)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {unlocated.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold text-aqua-blue">No location set ({unlocated.length})</h2>
          <p className="text-sm text-slate-600">
            To pin one, open the project, tap ✏️ Edit and use your location, pick it on the map or type a grid reference.
          </p>
          <ul className="flex flex-col gap-1">
            {unlocated.map((s) => (
              <li key={s.id}>
                <Link href={projectHref(s.id)} className="text-sm text-aqua underline">
                  {s.project_code} — {s.project_name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
