"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { formatUkDate } from "@/lib/site-notes";
import { BarList, ChartCard, MonthlyColumns, StatTile } from "./charts";
import type { MapSite } from "./visits-map";

const VisitsMap = dynamic(() => import("./visits-map"), {
  ssr: false,
  loading: () => <div className="h-64 w-full animate-pulse rounded-md bg-slate-100" />,
});

type Summary = {
  totals: { visits: number; thisMonth: number; people: number; photos: number; projects: number; located: number };
  monthly: { month: string; visits: number }[];
  people: { id: string; name: string; visits: number; photos: number; you: boolean }[];
  projects: { id: string; label: string; visits: number }[];
  areas: { label: string; visits: number }[];
  purposes: { label: string; visits: number }[];
  recent: { id: string; projectId: string; project: string; name: string; date: string; finished: boolean }[];
  sites: MapSite[];
};

export function DashboardSummary() {
  const [data, setData] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="text-sm text-red-600">Couldn’t load the team summary.</p>;
  if (!data) return <p className="text-sm text-slate-500">Loading team summary…</p>;

  const { totals } = data;
  const thisMonthName = new Date().toLocaleDateString("en-GB", { month: "long", timeZone: "Europe/London" });

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Site visits" value={totals.visits} note="All time, whole team" />
        <StatTile label={`In ${thisMonthName}`} value={totals.thisMonth} note="Visits this month" />
        <StatTile label="Photos taken" value={totals.photos} />
        <StatTile
          label="Projects"
          value={totals.projects}
          note={`${totals.located} on the map`}
        />
      </div>

      {totals.visits === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
          No site visits yet. Once the team starts visiting sites, charts of who’s been where will
          appear here.
        </p>
      ) : (
        <>
          <ChartCard title="Site visits per month" subtitle="Last 12 months · tap a month for its count">
            <MonthlyColumns data={data.monthly} />
          </ChartCard>

          <ChartCard
            title="Where we’ve been"
            subtitle="Bigger circles mean more visits · tap a site for details"
          >
            {data.sites.length > 0 ? (
              <VisitsMap sites={data.sites} />
            ) : (
              <p className="text-sm text-slate-500">
                No sites on the map yet. Set a project’s location to see it here.
              </p>
            )}
          </ChartCard>

          <div className="grid gap-4 sm:grid-cols-2">
            <ChartCard title="Most visited areas" subtitle="By project location">
              <BarList rows={data.areas.map((a) => ({ key: a.label, label: a.label, value: a.visits }))} />
            </ChartCard>

            <ChartCard title="Most visited projects">
              <BarList
                rows={data.projects.map((p) => ({
                  key: p.id,
                  label: p.label,
                  value: p.visits,
                  href: `/projects/${p.id}`,
                }))}
              />
            </ChartCard>

            <ChartCard title="Team contributions" subtitle={`${totals.people} people have done site visits`}>
              <BarList
                rows={data.people.map((p) => ({
                  key: p.id,
                  label: p.you ? `${p.name} (you)` : p.name,
                  value: p.visits,
                  strong: p.you,
                  detail: `${p.photos} photo${p.photos === 1 ? "" : "s"}`,
                }))}
              />
            </ChartCard>

            <ChartCard title="Purpose of visit">
              <BarList rows={data.purposes.map((p) => ({ key: p.label, label: p.label, value: p.visits }))} />
            </ChartCard>
          </div>

          <ChartCard title="Latest visits">
            <ul className="flex flex-col divide-y divide-slate-100">
              {data.recent.map((v) => (
                <li key={v.id}>
                  <Link
                    href={`/projects/${v.projectId}/visits/${v.id}`}
                    className="flex items-center justify-between gap-3 py-2"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-900">{v.project}</span>
                      <span className="block text-xs text-slate-500">
                        {v.name} · {formatUkDate(v.date)}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                        v.finished ? "bg-slate-100 text-slate-600" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {v.finished ? "Finished" : "In progress"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </ChartCard>
        </>
      )}
    </div>
  );
}
