"use client";

import { useCallback, useEffect, useRef, useState, use as usePromise } from "react";
import Link from "next/link";
import {
  NOTE_SECTIONS,
  cleanDimensions,
  cleanVisitDetails,
  formatUkDate,
  formatUkDateTime,
  MAX_PHOTO_NOTES,
  noteText,
  ukNowTime,
  type FullVisit,
  type VisitDetails,
} from "@/lib/site-notes";
import { NotesForm, VisitInfoForm } from "@/components/visit/details-form";
import { PhotoCard, type PhotoDraft } from "@/components/visit/photo-card";
import { ReportPanel } from "@/components/visit/report-panel";
import { MarkupEditor } from "@/components/visit/markup-editor";
import type { Shape } from "@/lib/markup";
import { Card } from "@/components/visit/fields";
import { compressPhoto } from "@/lib/compress-photo";
import { firstName } from "@/lib/names";
import { useRouter } from "next/navigation";

function detailsOf(v: FullVisit): VisitDetails {
  return {
    visit_date: v.visit_date,
    time_on: v.time_on,
    time_off: v.time_off,
    attendees: v.attendees,
    weather: v.weather,
    purpose: v.purpose,
    general_notes: v.general_notes,
    notes: v.notes,
    actions: v.actions,
  };
}

// SQLite datetime('now') gives "YYYY-MM-DD HH:MM:SS" in UTC.
function sqliteUtcToIso(value: string): string {
  return value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// What the server would store, so blank rows or a half-typed action don't
// count as unsaved changes.
const cleanDetails = (d: VisitDetails) => cleanVisitDetails(d);
const cleanDraft = (d: PhotoDraft): PhotoDraft => ({
  notes: d.notes.slice(0, MAX_PHOTO_NOTES),
  dimensions: cleanDimensions(d.dimensions),
});
const savedDraftOf = (p: { notes: string; dimensions: PhotoDraft["dimensions"] }): PhotoDraft => ({
  notes: p.notes,
  dimensions: p.dimensions,
});

// Changes are saved a moment after typing stops.
const AUTOSAVE_MS = 1200;
const RETRY_MS = 15000;

type Tab = "details" | "notes" | "photos" | "report";

// Unsaved edits are also kept on the phone, so a lost signal or a closed app
// doesn't lose them.
type LocalBackup = {
  details: VisitDetails;
  drafts: Record<string, PhotoDraft>;
  // The server's copy the edits were made on: only restored if that's unchanged.
  base: { details: VisitDetails; photos: Record<string, PhotoDraft> };
};
const backupKey = (visitId: string) => `aquasite-unsaved-${visitId}`;

function getPosition(): Promise<GeolocationPosition | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve(position),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}

export default function VisitPage({
  params,
}: {
  params: Promise<{ id: string; visitId: string }>;
}) {
  const { id: projectId, visitId } = usePromise(params);

  const [visit, setVisit] = useState<FullVisit | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [details, setDetails] = useState<VisitDetails | null>(null);
  const [savingDetails, setSavingDetails] = useState(false);

  const [drafts, setDrafts] = useState<Record<string, PhotoDraft>>({});
  const [savingPhotos, setSavingPhotos] = useState<Record<string, boolean>>({});

  const [markupPhotoId, setMarkupPhotoId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [tab, setTab] = useState<Tab>("details");
  const [saveFailed, setSaveFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [restored, setRestored] = useState(false);
  const router = useRouter();

  // Latest state for use inside async callbacks.
  const visitRef = useRef(visit);
  const detailsRef = useRef(details);
  const draftsRef = useRef(drafts);
  visitRef.current = visit;
  detailsRef.current = details;
  draftsRef.current = drafts;

  // Replace server state, keeping any unsaved edits the user has made.
  const applyServerVisit = useCallback((next: FullVisit, opts: { resetDetails?: boolean } = {}) => {
    const prev = visitRef.current;
    const curDetails = detailsRef.current;
    const curDrafts = draftsRef.current;

    const keepDetails = curDetails && !opts.resetDetails && prev && !same(cleanDetails(curDetails), detailsOf(prev));
    setDetails(keepDetails ? curDetails : detailsOf(next));

    const merged: Record<string, PhotoDraft> = {};
    for (const p of next.photos) {
      const prevPhoto = prev?.photos.find((x) => x.id === p.id);
      const unsaved = curDrafts[p.id] && prevPhoto && !same(cleanDraft(curDrafts[p.id]), savedDraftOf(prevPhoto));
      merged[p.id] = unsaved ? curDrafts[p.id] : { notes: p.notes, dimensions: p.dimensions };
    }
    setDrafts(merged);
    setVisit(next);
  }, []);

  const reload = useCallback(async () => {
    const res = await fetch(`/api/visits/${visitId}`);
    if (!res.ok) throw new Error("load failed");
    const data = (await res.json()) as { visit: FullVisit };
    applyServerVisit(data.visit);
    return data.visit;
  }, [visitId, applyServerVisit]);

  useEffect(() => {
    reload()
      .then((server) => {
        // Bring back edits kept on this phone that never reached the server.
        let backup: LocalBackup | null = null;
        try {
          backup = JSON.parse(localStorage.getItem(backupKey(visitId)) ?? "null");
        } catch {
          backup = null;
        }
        if (!backup || !server.can_edit) return;
        let any = false;
        if (same(backup.base.details, detailsOf(server)) && !same(cleanDetails(backup.details), detailsOf(server))) {
          setDetails(backup.details);
          any = true;
        }
        const restoredDrafts: Record<string, PhotoDraft> = {};
        for (const p of server.photos) {
          const d = backup.drafts[p.id];
          const base = backup.base.photos[p.id];
          if (d && base && same(base, savedDraftOf(p)) && !same(cleanDraft(d), savedDraftOf(p))) {
            restoredDrafts[p.id] = d;
            any = true;
          }
        }
        if (Object.keys(restoredDrafts).length) setDrafts((cur) => ({ ...cur, ...restoredDrafts }));
        if (any) setRestored(true);
        else localStorage.removeItem(backupKey(visitId));
      })
      .catch(() => setLoadError("Could not load this site visit."));
  }, [reload, visitId]);

  const detailsDirty = !!(visit && details && !same(cleanDetails(details), detailsOf(visit)));
  const photoDirty = (id: string) => {
    const p = visit?.photos.find((x) => x.id === id);
    return !!(p && drafts[id] && !same(cleanDraft(drafts[id]), savedDraftOf(p)));
  };
  const anyDirty = detailsDirty || (visit?.photos.some((p) => photoDirty(p.id)) ?? false);
  const anySaving = savingDetails || Object.values(savingPhotos).some(Boolean);

  // Keep a copy of unsaved edits on the phone.
  useEffect(() => {
    if (!visit?.can_edit) return;
    if (!anyDirty) {
      localStorage.removeItem(backupKey(visitId));
      return;
    }
    const backup: LocalBackup = {
      details: details!,
      drafts,
      base: {
        details: detailsOf(visit),
        photos: Object.fromEntries(visit.photos.map((p) => [p.id, savedDraftOf(p)])),
      },
    };
    try {
      localStorage.setItem(backupKey(visitId), JSON.stringify(backup));
    } catch {
      // Storage full or blocked: autosave still runs.
    }
  }, [details, drafts, visit, anyDirty, visitId]);

  // Autosave details a moment after typing stops (and retry after a failure).
  useEffect(() => {
    if (!visit?.can_edit || !detailsDirty) return;
    const t = setTimeout(() => void saveDetails(), AUTOSAVE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [details, visit, retryTick]);

  // Same for each photo's description and dimensions.
  useEffect(() => {
    if (!visit?.can_edit) return;
    const ids = visit.photos.map((p) => p.id).filter((id) => photoDirty(id));
    if (ids.length === 0) return;
    const t = setTimeout(() => ids.forEach((id) => void savePhoto(id)), AUTOSAVE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drafts, visit, retryTick]);

  // Save straight away if the phone is locked or the app is switched away.
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden") void saveAllPending();
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  });

  // Warn before leaving the page with unsaved edits.
  useEffect(() => {
    if (!anyDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [anyDirty]);

  // One save at a time per item; a save asked for meanwhile runs afterwards.
  const detailsInFlight = useRef<Promise<boolean> | null>(null);
  const photoInFlight = useRef<Record<string, Promise<boolean> | undefined>>({});

  function noteFailure() {
    setSaveFailed(true);
    setTimeout(() => setRetryTick((t) => t + 1), RETRY_MS);
  }

  async function saveDetails(): Promise<boolean> {
    if (detailsInFlight.current) await detailsInFlight.current;
    const current = detailsRef.current;
    const server = visitRef.current;
    if (!current || !server) return false;
    if (same(cleanDetails(current), detailsOf(server))) return true;
    if (!current.visit_date) {
      setError("Please enter the visit date (Details tab).");
      return false;
    }
    const run = (async () => {
      setSavingDetails(true);
      try {
        const res = await fetch(`/api/visits/${visitId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(current),
          keepalive: true,
        });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { visit: FullVisit };
        // Keep what's on screen (the user may have typed more meanwhile);
        // only the saved copy changes.
        setVisit((v) => (v ? { ...data.visit, photos: v.photos } : data.visit));
        setSaveFailed(false);
        setError(null);
        return true;
      } catch {
        noteFailure();
        return false;
      } finally {
        setSavingDetails(false);
      }
    })();
    detailsInFlight.current = run;
    const ok = await run;
    detailsInFlight.current = null;
    return ok;
  }

  async function savePhoto(id: string): Promise<boolean> {
    const pending = photoInFlight.current[id];
    if (pending) await pending;
    const draft = draftsRef.current[id];
    const photo = visitRef.current?.photos.find((p) => p.id === id);
    if (!draft || !photo) return false;
    if (same(cleanDraft(draft), savedDraftOf(photo))) return true;
    const run = (async () => {
      setSavingPhotos((s) => ({ ...s, [id]: true }));
      try {
        const res = await fetch(`/api/photos/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draft),
          keepalive: true,
        });
        if (!res.ok) throw new Error();
        const data = (await res.json()) as { photo: PhotoDraft & { id: string } };
        const saved = savedDraftOf(data.photo);
        setVisit((v) =>
          v ? { ...v, photos: v.photos.map((p) => (p.id === id ? { ...p, ...saved } : p)) } : v
        );
        setSaveFailed(false);
        return true;
      } catch {
        noteFailure();
        return false;
      } finally {
        setSavingPhotos((s) => ({ ...s, [id]: false }));
      }
    })();
    photoInFlight.current[id] = run;
    const ok = await run;
    photoInFlight.current[id] = undefined;
    return ok;
  }

  // Saves everything that's changed; true if all of it reached the server.
  async function saveAllPending(): Promise<boolean> {
    const v = visitRef.current;
    if (!v?.can_edit) return true;
    const results = await Promise.all([
      saveDetails(),
      ...v.photos.map((p) => savePhoto(p.id)),
    ]);
    return results.every(Boolean);
  }

  async function saveAll(): Promise<FullVisit | null> {
    // Someone else's visit: nothing to save, just use the latest copy.
    if (visit && !visit.can_edit) {
      try {
        return await reload();
      } catch {
        return null;
      }
    }
    if (!(await saveAllPending())) return null;
    try {
      return await reload();
    } catch {
      return null;
    }
  }

  function onMarkupSaved(id: string, markup: Shape[], version: string) {
    setVisit((v) =>
      v
        ? { ...v, photos: v.photos.map((p) => (p.id === id ? { ...p, markup, markup_version: version } : p)) }
        : v
    );
    setMarkupPhotoId(null);
  }

  async function handleCapture(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    setUploading(true);
    setError(null);
    setUploadStatus("Getting location…");
    const position = await getPosition();

    let failed = 0;
    for (const [i, file] of files.entries()) {
      setUploadStatus(files.length > 1 ? `Uploading ${i + 1} of ${files.length}…` : "Uploading…");
      const photo = await compressPhoto(file);
      const formData = new FormData();
      formData.append("photo", photo);
      formData.append("clientId", crypto.randomUUID());
      formData.append("notes", "");
      // Camera shots are timestamped now; library photos keep their file date
      // where the browser provides one.
      const fileTime = file.lastModified && file.lastModified <= Date.now() ? file.lastModified : Date.now();
      formData.append("capturedAt", new Date(fileTime).toISOString());
      if (position) {
        formData.append("latitude", String(position.coords.latitude));
        formData.append("longitude", String(position.coords.longitude));
      }
      const res = await fetch(`/api/visits/${visitId}/photos`, { method: "POST", body: formData }).catch(
        () => null
      );
      if (!res?.ok) failed += 1;
    }

    await reload().catch(() => undefined);
    setUploading(false);
    setUploadStatus(null);
    if (failed) setError(`${failed} photo${failed === 1 ? "" : "s"} failed to upload. Please try again.`);
  }

  async function deleteVisit() {
    const photos = visit?.photos.length ?? 0;
    const warning =
      photos > 0
        ? `Delete this site visit and its ${photos} photo${photos === 1 ? "" : "s"}? This can’t be undone.`
        : "Delete this site visit? This can’t be undone.";
    if (!window.confirm(warning)) return;
    setDeleting(true);
    setError(null);
    const res = await fetch(`/api/visits/${visitId}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      const data = await res?.json().catch(() => null);
      setError(data?.error ?? "Could not delete the visit.");
      setDeleting(false);
      return;
    }
    router.push(`/projects/${projectId}`);
  }

  async function finishVisit() {
    if (!(await saveAll())) {
      setError("Couldn't save your changes, so the visit wasn't finished.");
      return;
    }
    const res = await fetch(`/api/visits/${visitId}/end`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timeOff: ukNowTime() }),
    });
    if (!res.ok) {
      setError("Couldn't finish the visit. Please try again.");
      return;
    }
    await reload().catch(() => undefined);
  }

  if (loadError) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-4">
        <p className="text-red-600">{loadError}</p>
        <Link href={`/projects/${projectId}`} className="text-aqua underline">
          Back to project
        </Link>
      </main>
    );
  }

  if (!visit || !details) {
    return <main className="mx-auto max-w-2xl p-4 text-slate-500">Loading…</main>;
  }

  const markupPhoto = visit.photos.find((p) => p.id === markupPhotoId) ?? null;
  const notesFilled = NOTE_SECTIONS.filter((s) => noteText(details.notes, s.key).trim()).length;
  const tabs: { key: Tab; label: string; badge?: string }[] = [
    { key: "details", label: "Details" },
    { key: "notes", label: "Notes", badge: notesFilled ? String(notesFilled) : undefined },
    { key: "photos", label: "Photos", badge: visit.photos.length ? String(visit.photos.length) : undefined },
    { key: "report", label: "Report" },
  ];

  const status = !visit.can_edit
    ? null
    : saveFailed && anyDirty
      ? { text: "No signal: kept on this phone, will upload when it can", tone: "text-amber-700" }
      : anySaving || anyDirty
        ? { text: "Saving…", tone: "text-slate-500" }
        : { text: "✓ All changes saved", tone: "text-aqua-green" };

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-4 pb-16">
      <Link href={`/projects/${projectId}`} className="text-sm text-aqua underline">
        ← {visit.project.project_code} — {visit.project.project_name}
      </Link>

      <div>
        <h1 className="text-2xl font-bold text-aqua">Site visit · {formatUkDate(details.visit_date || visit.visit_date)}</h1>
        <p className="text-sm text-slate-600">
          Created by {firstName(visit.author_name)} ·{" "}
          {visit.ended_at
            ? `Finished ${formatUkDateTime(sqliteUtcToIso(visit.ended_at))}`
            : "In progress"}
        </p>
      </div>

      {!visit.can_edit && (
        <p className="rounded-md border border-aqua-blue/40 bg-aqua-light/40 p-3 text-sm text-slate-700">
          👁 This is <strong>{visit.author_name}</strong>’s visit, so it’s view only. You can still
          create the report and export the photos. Only {visit.author_name}, or an admin or manager,
          can change it.
        </p>
      )}

      {restored && (
        <p className="rounded-md bg-aqua-light/50 p-3 text-sm text-slate-700" role="status">
          Brought back notes saved on this phone that hadn’t uploaded yet.{" "}
          <button type="button" className="text-aqua underline" onClick={() => setRestored(false)}>
            OK
          </button>
        </p>
      )}

      <div className="sticky top-0 z-30 -mx-4 bg-slate-50/95 px-4 pb-2 pt-1 backdrop-blur">
        <div role="tablist" aria-label="Visit sections" className="grid grid-cols-4 gap-1 rounded-lg bg-slate-200/70 p-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`flex items-center justify-center gap-1 rounded-md py-2 text-sm font-semibold ${
                tab === t.key ? "bg-white text-aqua shadow-sm" : "text-slate-600"
              }`}
            >
              {t.label}
              {t.badge && (
                <span className="rounded-full bg-aqua/10 px-1.5 text-[11px] font-semibold text-aqua">{t.badge}</span>
              )}
            </button>
          ))}
        </div>
        {status && (
          <p className={`mt-1 text-right text-xs ${status.tone}`} aria-live="polite" data-testid="save-status">
            {status.text}
          </p>
        )}
      </div>

      {error && (
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}

      {tab === "notes" && <NotesForm value={details} onChange={setDetails} readOnly={!visit.can_edit} />}

      {tab === "details" && <VisitInfoForm value={details} onChange={setDetails} readOnly={!visit.can_edit} />}

      {tab === "photos" && (
        <Card title={`Photos (${visit.photos.length})`}>
          {visit.can_edit && (
            <div className="flex flex-wrap gap-2">
              <label className="cursor-pointer rounded-md bg-aqua px-4 py-2 font-medium text-white">
                {uploading ? "Uploading…" : "📷 Take photo"}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleCapture}
                  disabled={uploading}
                  className="hidden"
                />
              </label>
              <label className="cursor-pointer rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-700">
                Add from library
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleCapture}
                  disabled={uploading}
                  className="hidden"
                />
              </label>
            </div>
          )}
          {uploadStatus && <p className="text-sm text-slate-500">{uploadStatus}</p>}

          {visit.photos.length === 0 ? (
            <p className="text-sm text-slate-500">No photos yet.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {visit.photos.map((photo, index) => (
                <PhotoCard
                  key={photo.id}
                  index={index}
                  photo={photo}
                  draft={drafts[photo.id] ?? savedDraftOf(photo)}
                  onChange={(next) => setDrafts((d) => ({ ...d, [photo.id]: next }))}
                  onMarkup={() => setMarkupPhotoId(photo.id)}
                  readOnly={!visit.can_edit}
                />
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === "report" && (
        <>
          {!visit.ended_at && visit.can_edit && (
            <button
              type="button"
              onClick={() => void finishVisit()}
              className="rounded-md border-2 border-aqua px-4 py-3 font-semibold text-aqua-dark"
            >
              Finish visit
            </button>
          )}

          <ReportPanel prepare={saveAll} />

          {visit.can_edit && (
            <button
              type="button"
              onClick={() => void deleteVisit()}
              disabled={deleting}
              className="self-start rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 disabled:opacity-50"
            >
              {deleting ? "Deleting…" : "🗑 Delete this visit"}
            </button>
          )}
        </>
      )}

      {markupPhoto && (
        <MarkupEditor
          key={markupPhoto.id}
          photo={markupPhoto}
          index={visit.photos.indexOf(markupPhoto)}
          onClose={() => setMarkupPhotoId(null)}
          onSaved={(markup, version) => onMarkupSaved(markupPhoto.id, markup, version)}
        />
      )}
    </main>
  );
}
