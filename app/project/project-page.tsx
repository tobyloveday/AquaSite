"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatUkDate, ukNowTime, ukToday, type FullVisit, type ProjectInfo } from "@/lib/site-notes";
import type { SiteLocation } from "@/lib/site-location-types";
import { SiteLocationCard } from "@/components/map/site-location-card";
import { firstName } from "@/lib/names";
import { ClientField, clientState } from "@/components/project/client-field";
import { LocationField, type Pin } from "@/components/project/location-field";
import { parseGridRef } from "@/lib/osgb";
import { visitHref } from "@/lib/links";
import { HttpError, fetchWithTimeout, getCachedJson, readCache } from "@/lib/offline/cached-json";
import { SYNC_EVENT, queueItems, startVisitOffline, visitUrl } from "@/lib/offline/queue";
import { ME_KEY } from "@/components/offline-sync";

type VisitSummary = {
  id: string;
  visit_date: string | null;
  started_at: string;
  ended_at: string | null;
  author_name: string;
  photo_count: number;
};

export default function ProjectDetailPage({ projectId }: { projectId: string }) {
  const router = useRouter();

  const [project, setProject] = useState<(ProjectInfo & { site: SiteLocation | null }) | null>(null);
  const [visits, setVisits] = useState<VisitSummary[] | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ projectCode: "", projectName: "", client: "", location: "" });
  const [otherClient, setOtherClient] = useState(false);
  const [pin, setPin] = useState<Pin | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [offline, setOffline] = useState(false);
  // Visits started on this phone with no signal, not uploaded yet.
  const [localVisits, setLocalVisits] = useState<VisitSummary[]>([]);

  const loadProject = useCallback(
    () =>
      getCachedJson<{ project: ProjectInfo & { site: SiteLocation | null } }>(`/api/projects/${projectId}`)
        .then(({ data, offline: fromPhone }) => {
          setProject(data.project);
          setOffline(fromPhone);
        })
        .catch((e) =>
          setError(
            e instanceof HttpError && e.status === 0
              ? "No signal, and this project hasn’t been opened on this phone before."
              : "Could not load project."
          )
        ),
    [projectId]
  );

  const loadVisits = useCallback(async () => {
    getCachedJson<{ visits: VisitSummary[] }>(`/api/projects/${projectId}/visits`)
      .then(({ data }) => setVisits(data.visits))
      .catch(() => setVisits([]));
    const queued = (await queueItems()).filter((i) => i.kind === "visit" && i.projectId === projectId);
    const local: VisitSummary[] = [];
    for (const q of queued) {
      const cached = await readCache<{ visit: FullVisit }>(visitUrl(q.visitId));
      local.push({
        id: q.visitId,
        visit_date: q.kind === "visit" ? q.visitDate : null,
        started_at: cached?.visit.started_at ?? "",
        ended_at: null,
        author_name: cached?.visit.author_name ?? "",
        photo_count: 0,
      });
    }
    setLocalVisits(local);
  }, [projectId]);

  useEffect(() => {
    loadProject();
    void loadVisits();
    const onSync = () => void loadVisits();
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, [loadProject, loadVisits]);

  async function startVisit() {
    setStarting(true);
    setError(null);
    const visitDate = ukToday();
    const timeOn = ukNowTime();
    let res: Response | null = null;
    try {
      res = await fetchWithTimeout("/api/visits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, visitDate, timeOn }),
      });
    } catch {
      res = null; // no signal
    }
    if (res?.ok) {
      const data = await res.json();
      router.push(visitHref(data.visit.id));
      return;
    }
    if (res && res.status < 500) {
      setError("Could not start site visit.");
      setStarting(false);
      return;
    }
    // No signal: start it on the phone; it uploads when signal returns.
    if (!project) {
      setError("No signal. Open this project once with signal to start visits offline.");
      setStarting(false);
      return;
    }
    // Carry over attendees and purpose from the last visit, if it's on the phone.
    const last = visits?.[0] ? await readCache<{ visit: FullVisit }>(visitUrl(visits[0].id)) : undefined;
    const { site: _site, ...info } = project;
    const id = await startVisitOffline({
      project: info,
      visitDate,
      timeOn,
      authorName: localStorage.getItem(ME_KEY) ?? "",
      carryOver: last ? { attendees: last.visit.attendees, purpose: last.visit.purpose } : undefined,
    });
    router.push(visitHref(id));
  }

  function startEditing() {
    if (!project) return;
    setForm({
      projectCode: project.project_code,
      projectName: project.project_name,
      client: project.client,
      location: project.location,
    });
    setOtherClient(clientState(project.client).other);
    setPin(project.site ? { lat: project.site.lat, lng: project.site.lng, accuracy: project.site.accuracy_m } : null);
    setEditError(null);
    setEditing(true);
  }

  async function saveProject(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setEditError(null);
    const res = await fetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      const data = await res?.json().catch(() => null);
      setEditError(data?.error ?? "Could not save the project.");
      return;
    }

    // Update the map pin if it changed: a new pin, a typed grid reference, or removed.
    const old = project?.site ?? null;
    const moved = pin && (!old || pin.lat !== old.lat || pin.lng !== old.lng);
    const typedGrid = !pin && parseGridRef(form.location) ? { gridRef: form.location } : null;
    const location = `/api/projects/${projectId}/location`;
    const pinRes = moved
      ? await fetch(location, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pin) })
      : typedGrid
        ? await fetch(location, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(typedGrid) })
        : !pin && old
          ? await fetch(location, { method: "DELETE" })
          : null;
    if (pinRes && !pinRes.ok) {
      const data = await pinRes.json().catch(() => null);
      setEditError(data?.error ?? "Saved, but the map pin couldn't be updated.");
      await loadProject();
      return;
    }
    setEditing(false);
    await loadProject();
  }

  async function deleteProject() {
    if (!project) return;
    if (!window.confirm(`Delete project ${project.project_code} — ${project.project_name}? This can’t be undone.`)) {
      return;
    }
    setEditError(null);
    const res = await fetch(`/api/projects/${projectId}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      const data = await res?.json().catch(() => null);
      setEditError(data?.error ?? "Could not delete the project.");
      return;
    }
    router.push("/projects");
    router.refresh();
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

      {project && editing ? (
        <form
          onSubmit={saveProject}
          className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-4"
        >
          <h1 className="text-lg font-semibold text-aqua">Edit project</h1>
          {(
            [
              ["projectCode", "Project code"],
              ["projectName", "Project name"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex flex-col gap-1 text-sm text-slate-700">
              {label}
              <input
                type="text"
                required
                value={form[key]}
                onChange={(event) => setForm((f) => ({ ...f, [key]: event.target.value }))}
                className="rounded-md border border-slate-300 px-3 py-2"
              />
            </label>
          ))}
          <ClientField
            value={form.client}
            other={otherClient}
            onChange={(client, other) => {
              setForm((f) => ({ ...f, client }));
              setOtherClient(other);
            }}
          />
          <LocationField
            value={form.location}
            pin={pin}
            onChange={(location, next) => {
              setForm((f) => ({ ...f, location }));
              setPin(next);
            }}
          />
          {editError && <p className="text-sm text-red-600">{editError}</p>}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-aqua px-4 py-2 font-medium text-white disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-700"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : project ? (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-aqua">
              {project.project_code} — {project.project_name}
            </h1>
            <p className="text-slate-600">
              {project.client} · {project.location}
            </p>
          </div>
          <button
            type="button"
            onClick={startEditing}
            className="shrink-0 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
          >
            ✏️ Edit
          </button>
        </div>
      ) : (
        <p className="text-slate-500">Loading…</p>
      )}

      {offline && (
        <p className="text-sm text-amber-700">📴 No signal: showing the copy saved on this phone.</p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}

      <button
        onClick={startVisit}
        disabled={starting}
        className="rounded-md bg-aqua px-4 py-3 text-lg font-semibold text-white disabled:bg-slate-300"
      >
        {starting ? "Starting…" : "Start site visit"}
      </button>

      {project?.site && !editing && (
        <SiteLocationCard
          projectId={projectId}
          title={`${project.project_code} — ${project.project_name}`}
          site={project.site}
        />
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Site visits</h2>
        {localVisits.length > 0 && (
          <ul className="flex flex-col gap-2">
            {localVisits.map((v) => (
              <li key={v.id}>
                <Link
                  href={visitHref(v.id)}
                  data-testid="local-visit"
                  className="flex items-center justify-between rounded-md border border-dashed border-amber-300 bg-white p-4"
                >
                  <div>
                    <p className="font-medium text-slate-900">{formatUkDate(v.visit_date ?? "")}</p>
                    <p className="text-sm text-slate-600">
                      Created by <strong className="font-medium text-slate-800">{firstName(v.author_name)}</strong>
                    </p>
                  </div>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                    Waiting for signal
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {visits === null ? (
          <p className="text-slate-500">Loading…</p>
        ) : visits.length === 0 && localVisits.length === 0 ? (
          <p className="text-slate-500">No visits yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {visits.map((v) => (
              <li key={v.id}>
                <Link
                  href={visitHref(v.id)}
                  className="flex items-center justify-between rounded-md border border-slate-200 bg-white p-4 hover:border-aqua"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {formatUkDate(v.visit_date ?? v.started_at.slice(0, 10))}
                    </p>
                    <p className="text-sm text-slate-600">
                      Created by <strong className="font-medium text-slate-800">{firstName(v.author_name)}</strong> ·{" "}
                      {v.photo_count} photo{v.photo_count === 1 ? "" : "s"}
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

      {project && !editing && visits !== null && (
        <section className="flex flex-col gap-2 border-t border-slate-200 pt-4">
          {editError && <p className="text-sm text-red-600">{editError}</p>}
          {visits.length === 0 ? (
            <button
              type="button"
              onClick={() => void deleteProject()}
              className="self-start rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700"
            >
              🗑 Delete project
            </button>
          ) : (
            <p className="text-xs text-slate-500">
              To delete this project, delete its site visits first.
            </p>
          )}
        </section>
      )}
    </main>
  );
}
