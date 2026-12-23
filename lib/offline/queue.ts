// Work done with no signal, kept on the phone until it uploads: visits
// started offline, photos, "finish visit", and unsaved note edits.

import {
  cleanDimensions,
  cleanVisitDetails,
  type Dimension,
  type FullVisit,
  type PhotoKind,
  type ProjectInfo,
  type VisitDetails,
} from "@/lib/site-notes";
import { fetchWithTimeout, writeCache, readCache, getCachedJson } from "./cached-json";
import { idbAll, idbClear, idbDelete, idbGet, idbPut } from "./store";

type Base = { key: string; createdAt: number; error?: string };
export type QueuedVisit = Base & {
  kind: "visit";
  visitId: string;
  projectId: string;
  visitDate: string;
  timeOn: string;
};
export type QueuedPhoto = Base & {
  kind: "photo";
  photoId: string;
  visitId: string;
  blob: Blob;
  // Missing on photos queued before sketches and paper notes existed.
  photoKind?: PhotoKind;
  capturedAt: string;
  latitude: number | null;
  longitude: number | null;
  notes: string;
  dimensions: Dimension[];
};
export type QueuedEnd = Base & { kind: "end"; visitId: string; timeOff: string };
export type QueueItem = QueuedVisit | QueuedPhoto | QueuedEnd;

export const SYNC_EVENT = "aquasite-sync";
const notify = () => window.dispatchEvent(new Event(SYNC_EVENT));

export const visitUrl = (id: string) => `/api/visits/${id}`;

// --- Unsaved note edits (written by the visit page) ---

export type LocalBackup = {
  details: VisitDetails;
  drafts: Record<string, { notes: string; dimensions: Dimension[]; transcript?: string }>;
  base: { details: VisitDetails; photos: Record<string, { notes: string; dimensions: Dimension[] }> };
};
const BACKUP_PREFIX = "aquasite-unsaved-";
export const backupKey = (visitId: string) => `${BACKUP_PREFIX}${visitId}`;

function backupKeys(): string[] {
  const out: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith(BACKUP_PREFIX)) out.push(k);
  }
  return out;
}

// --- Queue operations ---

export async function queueItems(): Promise<QueueItem[]> {
  const all = await idbAll<QueueItem>("queue").catch(() => []);
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function addToQueue(item: QueueItem) {
  await idbPut("queue", item);
  notify();
}

export async function updateQueuedPhoto(photoId: string, patch: Partial<Pick<QueuedPhoto, "notes" | "dimensions">>) {
  const item = await idbGet<QueuedPhoto>("queue", `photo:${photoId}`);
  if (!item) return false;
  await idbPut("queue", { ...item, ...patch });
  return true;
}

// Clears an upload error so the item is tried again on the next upload.
export async function retryQueued(key: string) {
  const item = await idbGet<QueueItem>("queue", key);
  if (!item) return;
  await idbPut("queue", { ...item, error: undefined });
  notify();
}

// A copy of the photo's bytes held by the app itself. The file a phone hands
// over can point at a temporary file the phone later tidies away, which
// leaves nothing (or half a file) to upload.
export async function ownCopy(blob: Blob): Promise<Blob> {
  const bytes = await blob.arrayBuffer();
  if (!bytes.byteLength) throw new Error("empty photo");
  return new Blob([bytes], { type: blob.type || "image/jpeg" });
}

export const UNREADABLE_PHOTO = "The phone no longer has this photo. Remove it and add it again.";

// Errors from a broken upload rather than a refusal: worth trying again.
// Each is retried once per app load.
const RETRYABLE = ["Expected multipart form data.", "The photo didn’t arrive in one piece. Tap Try again."];
const retried = new Set<string>();

export async function removeFromQueue(key: string) {
  await idbDelete("queue", key);
  notify();
}

// Everything for one visit started offline that never uploaded.
export async function dropOfflineVisit(visitId: string) {
  for (const item of await queueItems()) {
    if (item.visitId === visitId) await idbDelete("queue", item.key);
  }
  localStorage.removeItem(backupKey(visitId));
  notify();
}

export async function pendingCount(): Promise<number> {
  return (await queueItems()).length + backupKeys().length;
}

// Starts a visit on the phone with no signal: queued for upload, and a
// local copy so the visit page can open it.
export async function startVisitOffline(opts: {
  project: ProjectInfo;
  visitDate: string;
  timeOn: string;
  authorName: string;
  carryOver?: { purpose: string };
}): Promise<string> {
  const visitId = crypto.randomUUID();
  const visit: FullVisit = {
    id: visitId,
    project_id: opts.project.id,
    author_name: opts.authorName,
    can_edit: true,
    started_at: new Date().toISOString().replace("T", " ").slice(0, 19),
    ended_at: null,
    project: opts.project,
    photos: [],
    visit_date: opts.visitDate,
    time_on: opts.timeOn,
    time_off: "",
    attendees: opts.authorName,
    weather: "",
    purpose: opts.carryOver?.purpose ?? "",
    general_notes: "",
    notes: [],
    actions: [],
  };
  await writeCache(visitUrl(visitId), { visit });
  await addToQueue({
    key: `visit:${visitId}`,
    kind: "visit",
    visitId,
    projectId: opts.project.id,
    visitDate: opts.visitDate,
    timeOn: opts.timeOn,
    createdAt: Date.now(),
  });
  return visitId;
}

// --- Uploading ---

class Offline extends Error {}

async function send(url: string, init: RequestInit, ms = 20000): Promise<Response> {
  let res: Response;
  try {
    res = await fetchWithTimeout(url, init, ms);
  } catch {
    throw new Offline();
  }
  // Logged out or a server fault: try again later.
  if (res.status === 401 || res.status >= 500) throw new Offline();
  return res;
}

async function failure(item: QueueItem, res: Response) {
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  await idbPut("queue", { ...item, error: data?.error ?? `Upload refused (${res.status}).` });
  notify();
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function flushOnce(): Promise<boolean> {
  for (const item of await queueItems()) {
    if (item.error && RETRYABLE.includes(item.error) && !retried.has(item.key)) {
      retried.add(item.key);
      await idbPut("queue", { ...item, error: undefined });
    }
  }
  const items = await queueItems();
  const failedVisits = new Set(items.filter((i) => i.kind === "visit" && i.error).map((i) => i.visitId));
  const waitingVisits = new Set(items.filter((i) => i.kind === "visit").map((i) => i.visitId));
  const touched = new Set<string>();

  try {
    for (const item of items.filter((i) => i.kind === "visit" && !i.error) as QueuedVisit[]) {
      const res = await send("/api/visits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.visitId, projectId: item.projectId, visitDate: item.visitDate, timeOn: item.timeOn }),
      });
      if (res.ok) {
        await idbDelete("queue", item.key);
        waitingVisits.delete(item.visitId);
        touched.add(item.visitId);
      } else {
        await failure(item, res);
        failedVisits.add(item.visitId);
      }
    }

    for (const item of items.filter((i) => i.kind === "photo" && !i.error) as QueuedPhoto[]) {
      if (waitingVisits.has(item.visitId)) continue;
      let photo: Blob;
      try {
        photo = await ownCopy(item.blob);
      } catch {
        await idbPut("queue", { ...item, error: UNREADABLE_PHOTO });
        notify();
        continue;
      }
      const form = new FormData();
      form.append("photo", photo, `${item.photoId}.jpg`);
      form.append("clientId", item.photoId);
      form.append("kind", item.photoKind ?? "photo");
      form.append("notes", item.notes);
      form.append("capturedAt", item.capturedAt);
      if (item.latitude != null && item.longitude != null) {
        form.append("latitude", String(item.latitude));
        form.append("longitude", String(item.longitude));
      }
      const res = await send(`/api/visits/${item.visitId}/photos`, { method: "POST", body: form }, 90000);
      if (!res.ok) {
        await failure(item, res);
        continue;
      }
      // Re-read: the description may have been edited during the upload.
      const latest = (await idbGet<QueuedPhoto>("queue", item.key)) ?? item;
      const dims = cleanDimensions(latest.dimensions);
      if (dims.length || latest.notes !== item.notes) {
        await send(`/api/photos/${item.photoId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ notes: latest.notes, dimensions: dims }),
        });
      }
      await idbDelete("queue", item.key);
      touched.add(item.visitId);
    }

    for (const key of backupKeys()) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const visitId = key.slice(BACKUP_PREFIX.length);
      if (waitingVisits.has(visitId) || failedVisits.has(visitId)) continue;
      let backup: LocalBackup;
      try {
        backup = JSON.parse(raw);
      } catch {
        localStorage.removeItem(key);
        continue;
      }
      if (!same(cleanVisitDetails(backup.details), backup.base.details)) {
        const res = await send(`/api/visits/${visitId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(backup.details),
        });
        if (!res.ok) continue;
      }
      for (const [photoId, draft] of Object.entries(backup.drafts)) {
        const base = backup.base.photos[photoId];
        const clean = { notes: draft.notes, dimensions: cleanDimensions(draft.dimensions) };
        if (base && same(clean, base)) continue;
        await send(`/api/photos/${photoId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(clean),
        });
      }
      // Only clear it if it wasn't changed meanwhile.
      if (localStorage.getItem(key) === raw) localStorage.removeItem(key);
      touched.add(visitId);
    }

    for (const item of items.filter((i) => i.kind === "end" && !i.error) as QueuedEnd[]) {
      if (waitingVisits.has(item.visitId) || failedVisits.has(item.visitId)) continue;
      if (backupKeys().includes(backupKey(item.visitId))) continue; // notes first
      const res = await send(`/api/visits/${item.visitId}/end`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timeOff: item.timeOff }),
      });
      if (res.ok) await idbDelete("queue", item.key);
      else await failure(item, res);
      touched.add(item.visitId);
    }
    return true;
  } catch (e) {
    if (e instanceof Offline) return false;
    throw e;
  } finally {
    // Refresh the phone's copy of anything that changed.
    for (const id of touched) await getCachedJson(visitUrl(id)).catch(() => undefined);
    if (touched.size) notify();
  }
}

let running: Promise<boolean> | null = null;
let again = false;

// Uploads whatever is waiting. Safe to call often; true if nothing is left
// waiting for signal.
export function flushQueue(): Promise<boolean> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    let ok = false;
    do {
      again = false;
      ok = await flushOnce().catch(() => false);
    } while (again && ok);
    return ok;
  })().finally(() => {
    running = null;
  });
  return running;
}

export { readCache };

// On log out: remove this person's data from the phone.
export async function clearOfflineData() {
  await idbClear("queue").catch(() => undefined);
  await idbClear("cache").catch(() => undefined);
  for (const k of backupKeys()) localStorage.removeItem(k);
  localStorage.removeItem("aquasite-me");
  localStorage.removeItem("aquasite-warmed-at");
  for (const name of await caches.keys().catch(() => [] as string[])) {
    if (name.startsWith("aquasite-") && name !== "aquasite-static-v1") await caches.delete(name);
  }
}
