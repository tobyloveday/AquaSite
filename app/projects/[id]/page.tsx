"use client";

import { useCallback, useEffect, useState, use as usePromise } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatUkDate, ukNowTime, ukToday, type ProjectInfo } from "@/lib/site-notes";
import type { SiteLocation } from "@/lib/site-location-types";
import { SiteLocationCard } from "@/components/map/site-location-card";

type VisitSummary = {
  id: string;
  visit_date: string | null;
  started_at: string;
  ended_at: string | null;
  author_name: string;
  photo_count: number;
};

export default function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: projectId } = usePromise(params);
  const router = useRouter();

  const [project, setProject] = useState<(ProjectInfo & { site: SiteLocation | null }) | null>(null);
  const [visits, setVisits] = useState<VisitSummary[] | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProject = useCallback(
    () =>
      fetch(`/api/projects/${projectId}`)
        .then((res) => (res.ok ? res.json() : Promise.reject()))
        .then((data) => setProject(data.project))
        .catch(() => setError("Could not load project.")),
    [projectId]
  );

  useEffect(() => {
    loadProject();
    fetch(`/api/projects/${projectId}/visits`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => setVisits(data.visits))
      .catch(() => setVisits([]));
  }, [projectId, loadProject]);

  async function startVisit() {
    setStarting(true);
    setError(null);
    const res = await fetch("/api/visits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId, visitDate: ukToday(), timeOn: ukNowTime() }),
    }).catch(() => null);
    if (!res?.ok) {
      setError("Could not start site visit.");
      setStarting(false);
      return;
    }
    const data = await res.json();
    router.push(`/projects/${projectId}/visits/${data.visit.id}`);
  }

  if (error && !project) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-4">
        <p className="text-red-600">{error}</p>
        <Link href="/projects" className="text-aqua underline">
          Back to projects
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 p-4">
      <Link href="/projects" className="text-sm text-aqua underline">
        ← Back to projects
      </Link>

      {project ? (
        <div>
          <h1 className="text-2xl font-bold text-aqua">
            {project.project_code} — {project.project_name}
          </h1>
          <p className="text-slate-600">
            {project.client} · {project.location}
          </p>
        </div>
      ) : (
        <p className="text-slate-500">Loading…</p>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        onClick={startVisit}
        disabled={starting}
        className="rounded-md bg-aqua px-4 py-3 text-lg font-semibold text-white disabled:bg-slate-300"
      >
        {starting ? "Starting…" : "Start site visit"}
      </button>

      {project && (
        <SiteLocationCard
          projectId={projectId}
          title={`${project.project_code} — ${project.project_name}`}
          site={project.site}
          onChanged={loadProject}
        />
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Site visits</h2>
        {visits === null ? (
          <p className="text-slate-500">Loading…</p>
        ) : visits.length === 0 ? (
          <p className="text-slate-500">No visits yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {visits.map((v) => (
              <li key={v.id}>
                <Link
                  href={`/projects/${projectId}/visits/${v.id}`}
                  className="flex items-center justify-between rounded-md border border-slate-200 bg-white p-4 hover:border-aqua"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {formatUkDate(v.visit_date ?? v.started_at.slice(0, 10))}
                    </p>
                    <p className="text-sm text-slate-600">
                      {v.author_name} · {v.photo_count} photo{v.photo_count === 1 ? "" : "s"}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      v.ended_at ? "bg-slate-100 text-slate-600" : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {v.ended_at ? "Finished" : "In progress"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
