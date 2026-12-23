"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  NOTE_SECTIONS,
  cleanDimensions,
  cleanVisitDetails,
  formatUkDate,
  formatUkDateTime,
  MAX_PHOTO_NOTES,
  MAX_TRANSCRIPT,
  type PhotoKind,
  noteText,
  splitConditions,
  ukNowTime,
  ukToday,
  type FullVisit,
  type VisitDetails,
} from "@/lib/site-notes";
import { NotesForm, VisitInfoForm } from "@/components/visit/details-form";
import { PhotoCard, type PhotoDraft } from "@/components/visit/photo-card";
import { PaperTranscript } from "@/components/visit/paper-transcript";
import { ReportPanel } from "@/components/visit/report-panel";
import { MarkupEditor } from "@/components/visit/markup-editor";
import type { Shape } from "@/lib/markup";
import { AutoTextarea, Card } from "@/components/visit/fields";
import { compressPhoto } from "@/lib/compress-photo";
import { firstName } from "@/lib/names";
import { useRouter } from "next/navigation";
import { projectHref } from "@/lib/links";
import { HttpError, getCachedJson, writeCache } from "@/lib/offline/cached-json";
import {
  SYNC_EVENT,
  addToQueue,
  backupKey,
  dropOfflineVisit,
  flushQueue,
  ownCopy,
  queueItems,
  removeFromQueue,
  retryQueued,
  UNREADABLE_PHOTO,
  updateQueuedPhoto,
  visitUrl,
  type LocalBackup,
  type QueuedPhoto,
} from "@/lib/offline/queue";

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
const cleanDraft = (d: { notes: string; dimensions: PhotoDraft["dimensions"]; transcript?: string }): PhotoDraft => ({
  notes: d.notes.slice(0, MAX_PHOTO_NOTES),
  dimensions: cleanDimensions(d.dimensions),
  transcript: (d.transcript ?? "").slice(0, MAX_TRANSCRIPT),
});
const savedDraftOf = (p: { notes: string; dimensions: PhotoDraft["dimensions"]; transcript?: string }): PhotoDraft => ({
  notes: p.notes,
  dimensions: p.dimensions,
  transcript: p.transcript ?? "",
});

// Changes are saved a moment after typing stops.
const AUTOSAVE_MS = 1200;
const RETRY_MS = 15000;

type Tab = "details" | "notes" | "photos" | "sketches" | "paper" | "report";

// Wording for the three picture tabs.
const IMAGE_TABS: Record<PhotoKind, { tab: Tab; title: string; take: string; none: string; intro?: string }> = {
  photo: { tab: "photos", title: "Photos", take: "📷 Take photo", none: "No photos yet." },
  sketch: {
    tab: "sketches",
    title: "Sketches",
    take: "📷 Photo a sketch",
    none: "No sketches yet.",
    intro: "Drew something on paper? Take a photo of it, or add one from your library, and it goes in the report.",
  },
  paper: {
    tab: "paper",
    title: "Paper notes",
    take: "📷 Photo your notes",
    none: "No paper notes yet.",
    intro: "Wrote notes on paper? Take a photo of each page. The app reads the handwriting and types it up for you to check.",
  },
};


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

export default function VisitPage({ visitId }: { visitId: string }) {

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
  const [offline, setOffline] = useState(false);
  // Photos and other work for this visit still on the phone.
  const [pendingPhotos, setPendingPhotos] = useState<QueuedPhoto[]>([]);
  const [notUploaded, setNotUploaded] = useState(false); // visit started offline, not uploaded yet
  const [endQueued, setEndQueued] = useState(false);
  const [queueError, setQueueError] = useState<string | null>(null);
  const router = useRouter();

  // Latest state for use inside async callbacks.
  const visitRef = useRef(visit);
  const detailsRef = useRef(details);
  const saveError = useRef<string | null>(null);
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
      merged[p.id] = unsaved ? curDrafts[p.id] : savedDraftOf(p);
    }
    setDrafts(merged);
    setVisit(next);
  }, []);

  const reload = useCallback(async () => {
    const { data, offline: fromPhone } = await getCachedJson<{ visit: FullVisit }>(visitUrl(visitId));
    setOffline(fromPhone);
    applyServerVisit(data.visit);
    return data.visit;
  }, [visitId, applyServerVisit]);

  // Fresh copy from the server only (for reports): null with no signal.
  const reloadOnline = useCallback(async () => {
    try {
      const { data, offline: fromPhone } = await getCachedJson<{ visit: FullVisit }>(visitUrl(visitId));
      setOffline(fromPhone);
      applyServerVisit(data.visit);
      return fromPhone ? null : data.visit;
    } catch {
      return null;
    }
  }, [visitId, applyServerVisit]);

  const refreshQueue = useCallback(async () => {
    const items = (await queueItems()).filter((i) => i.visitId === visitId);
    setPendingPhotos(items.filter((i): i is QueuedPhoto => i.kind === "photo"));
    setNotUploaded(items.some((i) => i.kind === "visit"));
    setEndQueued(items.some((i) => i.kind === "end"));
    setQueueError(items.find((i) => i.error)?.error ?? null);
    return items;
  }, [visitId]);

  // Keep the phone's copy of this visit up to date with what the server has.
  useEffect(() => {
    if (visit) void writeCache(visitUrl(visitId), { visit });
  }, [visit, visitId]);

  // When queued work uploads, show the server's copy.
  useEffect(() => {
    void refreshQueue();
    const onSync = () => {
      void refreshQueue();
      reload().catch(() => undefined);
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, [refreshQueue, reload]);

  // The phone's unsaved copy is checked once, when the visit first loads, so
  // edits made since (such as the weather filling in) aren't mistaken for it.
  const restoreChecked = useRef<string | null>(null);

  useEffect(() => {
    reload()
      .then((server) => {
        if (restoreChecked.current === visitId) return;
        restoreChecked.current = visitId;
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
            restoredDrafts[p.id] = savedDraftOf(d);
            any = true;
          }
        }
        if (Object.keys(restoredDrafts).length) setDrafts((cur) => ({ ...cur, ...restoredDrafts }));
        if (any) setRestored(true);
        else localStorage.removeItem(backupKey(visitId));
      })
      .catch((e) =>
        setLoadError(
          e instanceof HttpError && e.status === 0
            ? "No signal, and this visit hasn’t been opened on this phone before. Open it once with signal to use it offline."
            : "Could not load this site visit."
        )
      );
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
  const notUploadedRef = useRef(false);
  notUploadedRef.current = notUploaded;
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
    // Not on the server yet: the copy on the phone uploads with the visit.
    if (notUploadedRef.current) return false;
    const run = (async () => {
      setSavingDetails(true);
      try {
        const res = await fetch(`/api/visits/${visitId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(current),
          keepalive: true,
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          saveError.current = body?.error ?? `The server refused the save (${res.status}).`;
          throw new Error();
        }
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
    // Nothing to save: no edits, or the photo has gone.
    if (!draft || !photo) return true;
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
        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          saveError.current = `A photo description couldn’t be saved: ${body?.error ?? `server error ${res.status}`}`;
          throw new Error();
        }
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

  // The latest visit from the server, or the reason it can't be had.
  async function saveAll(): Promise<FullVisit | string> {
    const noSignal = "No signal right now, so the report wasn’t created. Try again when you have signal.";
    // Someone else's visit: nothing to save, just use the latest copy.
    if (visit && !visit.can_edit) return (await reloadOnline()) ?? noSignal;
    saveError.current = null;
    if (!(await saveAllPending())) {
      if (notUploadedRef.current) return "This visit hasn’t uploaded yet. Wait for signal, then try again.";
      return saveError.current ?? "Couldn’t save your latest changes, so the report wasn’t created. Please try again.";
    }
    // Photos still on the phone must upload first.
    await flushQueue();
    const left = await refreshQueue();
    const failed = left.filter((i) => i.kind === "photo" && i.error).length;
    if (failed) {
      return `${failed} photo${failed === 1 ? "" : "s"} on this visit couldn’t upload. On the Photos tab, tap Try again or Remove photo, then create the report.`;
    }
    if (left.length) return "Photos are still uploading. Wait until they’ve finished, then try again.";
    return (await reloadOnline()) ?? noSignal;
  }

  function onMarkupSaved(id: string, markup: Shape[], version: string) {
    setVisit((v) =>
      v
        ? { ...v, photos: v.photos.map((p) => (p.id === id ? { ...p, markup, markup_version: version } : p)) }
        : v
    );
    setMarkupPhotoId(null);
  }

  const handleCapture = (photoKind: PhotoKind) => async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    setUploading(true);
    setError(null);
    setUploadStatus("Getting location…");
    const position = await getPosition();

    for (const [i, file] of files.entries()) {
      setUploadStatus(files.length > 1 ? `Preparing ${i + 1} of ${files.length}…` : "Preparing photo…");
      let photo: Blob;
      try {
        photo = await ownCopy(await compressPhoto(file));
      } catch {
        setError("Couldn’t read that photo from the phone. Please try adding it again.");
        continue;
      }
      // Camera shots are timestamped now; library photos keep their file date
      // where the browser provides one.
      const fileTime = file.lastModified && file.lastModified <= Date.now() ? file.lastModified : Date.now();
      // Every photo is kept on the phone first, then uploaded, so nothing is
      // lost if the signal drops.
      const photoId = crypto.randomUUID();
      try {
        await addToQueue({
          key: `photo:${photoId}`,
          kind: "photo",
          photoId,
          visitId,
          blob: photo,
          photoKind,
          capturedAt: new Date(fileTime).toISOString(),
          latitude: position?.coords.latitude ?? null,
          longitude: position?.coords.longitude ?? null,
          notes: "",
          dimensions: [],
          createdAt: Date.now(),
        });
      } catch {
        setError("Couldn’t keep the photo on this phone (storage full?). Please try again.");
      }
    }
    await refreshQueue();
    setUploading(false);
    setUploadStatus(null);
    void flushQueue();
  };

  // Text read from a page of paper notes: shown straight away and kept as
  // the saved copy, so autosave doesn't overwrite it.
  function onTranscribed(id: string, transcript: string) {
    setVisit((v) => (v ? { ...v, photos: v.photos.map((p) => (p.id === id ? { ...p, transcript } : p)) } : v));
    setDrafts((d) => ({ ...d, [id]: { ...(d[id] ?? { notes: "", dimensions: [] }), transcript } }));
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
    if (notUploaded) {
      // Never reached the server: just remove it from the phone.
      await dropOfflineVisit(visitId);
      router.push(projectHref(visit?.project.id ?? ""));
      return;
    }
    const res = await fetch(`/api/visits/${visitId}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      const data = await res?.json().catch(() => null);
      setError(data?.error ?? "Could not delete the visit.");
      setDeleting(false);
      return;
    }
    router.push(projectHref(visit?.project.id ?? ""));
  }

  async function finishVisit() {
    setError(null);
    // Record the time off site now (it goes up with the notes).
    if (details && !details.time_off) {
      const next = { ...details, time_off: ukNowTime() };
      detailsRef.current = next;
      setDetails(next);
    }
    // Finishing is queued like everything else, and goes up after the notes
    // and photos.
    await addToQueue({
      key: `end:${visitId}`,
      kind: "end",
      visitId,
      timeOff: ukNowTime(),
      createdAt: Date.now(),
    });
    setEndQueued(true);
    await saveAllPending();
    await flushQueue();
    await refreshQueue();
  }

  if (loadError) {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-4">
        <p className="text-red-600">{loadError}</p>
        <Link href="/projects" className="text-aqua underline">
          Back to project
        </Link>
      </main>
    );
  }

  if (!visit || !details) {
    return <main className="mx-auto max-w-2xl p-4 text-slate-500">Loading…</main>;
  }

  const markupPhoto = visit.photos.find((p) => p.id === markupPhotoId) ?? null;
  const pendingOf = (k: PhotoKind) => pendingPhotos.filter((i) => (i.photoKind ?? "photo") === k);
  const notesFilled = NOTE_SECTIONS.filter((s) => noteText(details.notes, s.key).trim()).length;
  const tabs: { key: Tab; label: string; badge?: string }[] = [
    { key: "details", label: "Details" },
    { key: "notes", label: "Notes", badge: notesFilled ? String(notesFilled) : undefined },
    ...(["photo", "sketch", "paper"] as const).map((k) => {
      const n = visit.photos.filter((p) => p.kind === k).length + pendingOf(k).length;
      return { key: IMAGE_TABS[k].tab, label: IMAGE_TABS[k].title, badge: n ? String(n) : undefined };
    }),
    { key: "report", label: "Report" },
  ];

  const status = !visit.can_edit
    ? null
    : (saveFailed || offline || notUploaded) && anyDirty
      ? { text: "No signal: kept on this phone, will upload when it can", tone: "text-amber-700" }
      : offline || notUploaded
        ? { text: "📴 No signal: working from this phone", tone: "text-amber-700" }
      : anySaving || anyDirty
        ? { text: "Saving…", tone: "text-slate-500" }
        : { text: "✓ All changes saved", tone: "text-aqua-green" };

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-4 pb-16">
      <Link href={projectHref(visit.project.id)} className="text-sm text-aqua underline">
        ← {visit.project.project_code} — {visit.project.project_name}
      </Link>

      <div>
        <h1 className="text-2xl font-bold text-aqua">Site visit · {formatUkDate(details.visit_date || visit.visit_date)}</h1>
        <p className="text-sm text-slate-600">
          Created by {firstName(visit.author_name)} ·{" "}
          {visit.ended_at
            ? `Finished ${formatUkDateTime(sqliteUtcToIso(visit.ended_at))}`
            : endQueued
              ? "Finished (uploading)"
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

      {notUploaded && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900" data-testid="not-uploaded">
          📴 Started with no signal. This visit is saved on this phone and will upload when signal returns.
        </p>
      )}
      {queueError && (
        <p className="rounded-md bg-red-50 p-3 text-sm text-red-700" role="alert">
          Something on this visit couldn’t upload: {queueError}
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
        <div role="tablist" aria-label="Visit sections" className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-1">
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

      {tab === "details" && (
        <VisitInfoForm
          value={details}
          onChange={setDetails}
          readOnly={!visit.can_edit}
          visitId={notUploaded ? undefined : visit.id}
          autoWeather={!splitConditions(details.weather).weather && details.visit_date === ukToday() && !visit.ended_at}
        />
      )}

      {(["photo", "sketch", "paper"] as const).map((k) => {
        const words = IMAGE_TABS[k];
        if (tab !== words.tab) return null;
        const pending = pendingOf(k);
        const saved = visit.photos.filter((p) => p.kind === k);
        return (
          <Card key={k} title={`${words.title} (${saved.length + pending.length})`}>
            {words.intro && visit.can_edit && <p className="-mt-2 text-sm text-slate-600">{words.intro}</p>}
            {visit.can_edit && (
              <div className="flex flex-wrap gap-2">
                <label className="cursor-pointer rounded-md bg-aqua px-4 py-2 font-medium text-white">
                  {uploading ? "Uploading…" : words.take}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleCapture(k)}
                    disabled={uploading}
                    className="hidden"
                    data-kind={k}
                  />
                </label>
                <label className="cursor-pointer rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-700">
                  Add from library
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleCapture(k)}
                    disabled={uploading}
                    className="hidden"
                  />
                </label>
              </div>
            )}
            {uploadStatus && <p className="text-sm text-slate-500">{uploadStatus}</p>}

            {pending.length > 0 && (
              <ul className="flex flex-col gap-4">
                {pending.map((item) => (
                  <PendingPhoto key={item.key} item={item} offline={offline} />
                ))}
              </ul>
            )}

            {saved.length === 0 && pending.length === 0 ? (
              <p className="text-sm text-slate-500">{words.none}</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {saved.map((photo, index) => {
                  const draft = drafts[photo.id] ?? savedDraftOf(photo);
                  const update = (next: PhotoDraft) => setDrafts((d) => ({ ...d, [photo.id]: next }));
                  return (
                    <PhotoCard
                      key={photo.id}
                      index={index}
                      photo={photo}
                      draft={draft}
                      onChange={update}
                      onMarkup={() => setMarkupPhotoId(photo.id)}
                      readOnly={!visit.can_edit}
                      extra={
                        k === "paper" ? (
                          <PaperTranscript
                            photoId={photo.id}
                            value={draft.transcript}
                            onChange={(transcript) => update({ ...draft, transcript })}
                            onTranscribed={(t) => onTranscribed(photo.id, t)}
                            readOnly={!visit.can_edit}
                            offline={offline}
                          />
                        ) : null
                      }
                    />
                  );
                })}
              </ul>
            )}
          </Card>
        );
      })}

      {tab === "report" && (
        <>
          {!visit.ended_at && visit.can_edit && !endQueued && (
            <button
              type="button"
              onClick={() => void finishVisit()}
              className="rounded-md border-2 border-aqua px-4 py-3 font-semibold text-aqua-dark"
            >
              Finish visit
            </button>
          )}
          {!visit.ended_at && endQueued && (
            <p className="rounded-md bg-aqua-light/50 p-3 text-sm text-slate-700" data-testid="finish-queued">
              ✓ Visit finished on this phone. It will be marked as finished once your notes and photos have uploaded.
            </p>
          )}

          {(offline || notUploaded || pendingPhotos.length > 0) && (
            <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
              Reports are made from what’s been uploaded, so they need signal. Your notes and photos are
              safe on this phone and will upload when signal returns.
            </p>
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

// A photo kept on the phone, not uploaded yet. Its description can be
// written now and goes up with it.
function PendingPhoto({ item, offline }: { item: QueuedPhoto; offline: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  const [notes, setNotes] = useState(item.notes);
  useEffect(() => {
    const url = URL.createObjectURL(item.blob);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [item.blob]);
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-dashed border-amber-300 bg-white p-3 shadow-sm" data-testid="pending-photo">
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold text-slate-900">New photo</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${item.error ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
          {item.error ? "Couldn’t upload" : offline ? "Waiting for signal" : "Uploading…"}
        </span>
      </div>
      {item.error && (
        <div className="flex flex-col gap-2 rounded-md bg-red-50 p-2 text-sm text-red-700">
          <p>{item.error}</p>
          <div className="flex gap-2">
            {item.error !== UNREADABLE_PHOTO && (
              <button type="button" onClick={() => void retryQueued(item.key).then(() => flushQueue())}
                className="rounded-md bg-aqua px-3 py-1.5 font-semibold text-white">
                Try again
              </button>
            )}
            <button type="button"
              onClick={() => { if (confirm("Remove this photo from the visit?")) void removeFromQueue(item.key); }}
              className="rounded-md border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-700">
              Remove photo
            </button>
          </div>
        </div>
      )}
      {src && <img src={src} alt="New site photo" className="max-h-80 w-full rounded-md bg-slate-100 object-contain" />}
      <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
        Description
        <AutoTextarea
          minRows={2}
          placeholder="What does this photo show?"
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            void updateQueuedPhoto(item.photoId, { notes: e.target.value });
          }}
        />
      </label>
      <p className="text-xs text-slate-500">Mark-up and dimensions can be added once it’s uploaded.</p>
    </li>
  );
}
