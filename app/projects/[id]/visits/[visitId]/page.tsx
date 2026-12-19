"use client";

import { useCallback, useEffect, useRef, useState, use as usePromise } from "react";
import Link from "next/link";
import {
  formatUkDate,
  formatUkDateTime,
  ukNowTime,
  type FullVisit,
  type VisitDetails,
} from "@/lib/site-notes";
import { DetailsForm } from "@/components/visit/details-form";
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

    const keepDetails = curDetails && !opts.resetDetails && prev && !same(curDetails, detailsOf(prev));
    setDetails(keepDetails ? curDetails : detailsOf(next));

    const merged: Record<string, PhotoDraft> = {};
    for (const p of next.photos) {
      const prevPhoto = prev?.photos.find((x) => x.id === p.id);
      const unsaved =
        curDrafts[p.id] &&
        prevPhoto &&
        !same(curDrafts[p.id], { notes: prevPhoto.notes, dimensions: prevPhoto.dimensions });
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
    reload().catch(() => setLoadError("Could not load this site visit."));
  }, [reload]);

  const detailsDirty = !!(visit && details && !same(details, detailsOf(visit)));
  const photoDirty = (id: string) => {
    const p = visit?.photos.find((x) => x.id === id);
    return !!(p && drafts[id] && !same(drafts[id], { notes: p.notes, dimensions: p.dimensions }));
  };
  const anyDirty = detailsDirty || (visit?.photos.some((p) => photoDirty(p.id)) ?? false);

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

  async function saveDetails(): Promise<boolean> {
    if (!details) return false;
    if (!details.visit_date) {
      setError("Please enter the visit date.");
      return false;
    }
    setSavingDetails(true);
    setError(null);
    try {
      const res = await fetch(`/api/visits/${visitId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(details),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { visit: FullVisit };
      applyServerVisit(data.visit, { resetDetails: true });
      return true;
    } catch {
      setError("Couldn't save visit details. Check your signal and try again.");
      return false;
    } finally {
      setSavingDetails(false);
    }
  }

  async function savePhoto(id: string): Promise<boolean> {
    const draft = drafts[id];
    if (!draft) return false;
    setSavingPhotos((s) => ({ ...s, [id]: true }));
    setError(null);
    try {
      const res = await fetch(`/api/photos/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { photo: PhotoDraft & { id: string } };
      const saved = { notes: data.photo.notes, dimensions: data.photo.dimensions };
      setVisit((v) =>
        v ? { ...v, photos: v.photos.map((p) => (p.id === id ? { ...p, ...saved } : p)) } : v
      );
      setDrafts((d) => ({ ...d, [id]: saved }));
      return true;
    } catch {
      setError("Couldn't save the photo details. Check your signal and try again.");
      return false;
    } finally {
      setSavingPhotos((s) => ({ ...s, [id]: false }));
    }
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
    if (detailsDirty && !(await saveDetails())) return null;
    for (const p of visit?.photos ?? []) {
      if (photoDirty(p.id) && !(await savePhoto(p.id))) return null;
    }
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

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-5 p-4 pb-16">
      <Link href={`/projects/${projectId}`} className="text-sm text-aqua underline">
        ← {visit.project.project_code} — {visit.project.project_name}
      </Link>

      <div>
        <h1 className="text-2xl font-bold text-aqua">Site visit · {formatUkDate(visit.visit_date)}</h1>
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

      {error && (
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}

      <DetailsForm
        value={details}
        onChange={setDetails}
        dirty={detailsDirty}
        saving={savingDetails}
        onSave={() => void saveDetails()}
        readOnly={!visit.can_edit}
      />

      <Card title={`Photos (${visit.photos.length})`}>
        {visit.can_edit && <div className="flex flex-wrap gap-2">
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
        </div>}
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
                draft={drafts[photo.id] ?? { notes: photo.notes, dimensions: photo.dimensions }}
                dirty={photoDirty(photo.id)}
                saving={!!savingPhotos[photo.id]}
                onChange={(next) => setDrafts((d) => ({ ...d, [photo.id]: next }))}
                onSave={() => void savePhoto(photo.id)}
                onMarkup={() => setMarkupPhotoId(photo.id)}
                readOnly={!visit.can_edit}
              />
            ))}
          </ul>
        )}
      </Card>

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
