import type { D1Database } from "@cloudflare/workers-types";
import {
  photoKind,
  cleanActions,
  cleanDimensions,
  cleanNotes,
  parseJsonList,
  type FullVisit,
} from "@/lib/site-notes";
import { parseShapes } from "@/lib/markup";
import type { SessionUser } from "@/lib/auth";

// Everyone in the organisation can view every visit; only the person who
// started it, or an admin or manager, can change it.
export function canEditVisit(viewer: Pick<SessionUser, "id" | "role">, ownerId: string): boolean {
  return viewer.id === ownerId || viewer.role === "admin" || viewer.role === "manager";
}

export type EditCheck<T> = { ok: true; value: T } | { ok: false; status: 403 | 404; error: string };

export const NOT_YOURS =
  "Only the person who did this visit, or an admin or manager, can change it.";

// For routes that change a visit: finds it in the caller's organisation and
// checks they may edit it.
export async function findVisitForEdit(
  db: D1Database,
  visitId: string,
  viewer: Pick<SessionUser, "id" | "role" | "orgId">
): Promise<EditCheck<{ id: string; project_id: string }>> {
  const visit = await findVisitInOrg(db, visitId, viewer.orgId);
  if (!visit) return { ok: false, status: 404, error: "Visit not found." };
  if (!canEditVisit(viewer, visit.user_id)) return { ok: false, status: 403, error: NOT_YOURS };
  return { ok: true, value: visit };
}

// Same check for routes that change a photo (via the visit it belongs to).
export async function findPhotoForEdit<T extends Record<string, unknown>>(
  db: D1Database,
  photoId: string,
  viewer: Pick<SessionUser, "id" | "role" | "orgId">,
  extraColumns = ""
): Promise<EditCheck<T & { id: string; project_id: string }>> {
  const row = await db
    .prepare(
      `SELECT photos.id, photos.project_id, site_visits.user_id AS owner_id${extraColumns ? `, ${extraColumns}` : ""}
       FROM photos
       JOIN projects ON projects.id = photos.project_id
       JOIN site_visits ON site_visits.id = photos.visit_id
       WHERE photos.id = ? AND projects.org_id = ?`
    )
    .bind(photoId, viewer.orgId)
    .first<T & { id: string; project_id: string; owner_id: string }>();
  if (!row) return { ok: false, status: 404, error: "Photo not found." };
  if (!canEditVisit(viewer, row.owner_id)) return { ok: false, status: 403, error: NOT_YOURS };
  return { ok: true, value: row };
}

type VisitRow = {
  id: string;
  project_id: string;
  user_id: string;
  started_at: string;
  ended_at: string | null;
  visit_date: string | null;
  time_on: string | null;
  time_off: string | null;
  attendees: string | null;
  weather: string | null;
  purpose: string | null;
  general_notes: string | null;
  notes_json: string | null;
  actions_json: string | null;
  author_name: string;
  project_code: string;
  project_name: string;
  client: string;
  location: string;
};

type PhotoRow = {
  id: string;
  kind: string | null;
  transcript: string | null;
  latitude: number | null;
  longitude: number | null;
  notes: string | null;
  captured_at: string;
  dimensions_json: string | null;
  annotations_json: string | null;
  annotated_at: string | null;
};

// Returns the visit only if it belongs to a project in the caller's organisation.
export async function findVisitInOrg(
  db: D1Database,
  visitId: string,
  orgId: string
): Promise<{ id: string; project_id: string; user_id: string } | null> {
  return db
    .prepare(
      `SELECT site_visits.id, site_visits.project_id, site_visits.user_id FROM site_visits
       JOIN projects ON projects.id = site_visits.project_id
       WHERE site_visits.id = ? AND projects.org_id = ?`
    )
    .bind(visitId, orgId)
    .first<{ id: string; project_id: string; user_id: string }>();
}

export async function loadFullVisit(
  db: D1Database,
  visitId: string,
  viewer: Pick<SessionUser, "id" | "role" | "orgId">
): Promise<FullVisit | null> {
  const row = await db
    .prepare(
      `SELECT v.id, v.project_id, v.user_id, v.started_at, v.ended_at, v.visit_date, v.time_on, v.time_off,
              v.attendees, v.weather, v.purpose, v.general_notes, v.notes_json, v.actions_json,
              u.name AS author_name,
              p.project_code, p.project_name, p.client, p.location
       FROM site_visits v
       JOIN projects p ON p.id = v.project_id
       JOIN users u ON u.id = v.user_id
       WHERE v.id = ? AND p.org_id = ?`
    )
    .bind(visitId, viewer.orgId)
    .first<VisitRow>();
  if (!row) return null;

  const { results } = await db
    .prepare(
      `SELECT id, kind, transcript, latitude, longitude, notes, captured_at, dimensions_json,
              annotations_json, annotated_at
       FROM photos WHERE visit_id = ? ORDER BY captured_at ASC`
    )
    .bind(visitId)
    .all<PhotoRow>();

  return {
    id: row.id,
    project_id: row.project_id,
    author_name: row.author_name,
    can_edit: canEditVisit(viewer, row.user_id),
    started_at: row.started_at,
    ended_at: row.ended_at,
    visit_date: row.visit_date ?? row.started_at.slice(0, 10),
    time_on: row.time_on ?? "",
    time_off: row.time_off ?? "",
    attendees: row.attendees ?? "",
    weather: row.weather ?? "",
    purpose: row.purpose ?? "",
    general_notes: row.general_notes ?? "",
    notes: parseJsonList(row.notes_json, cleanNotes),
    actions: parseJsonList(row.actions_json, cleanActions),
    project: {
      id: row.project_id,
      project_code: row.project_code,
      project_name: row.project_name,
      client: row.client,
      location: row.location,
    },
    photos: results.map((p) => ({
      id: p.id,
      kind: photoKind(p.kind),
      transcript: p.transcript ?? "",
      latitude: p.latitude,
      longitude: p.longitude,
      notes: p.notes ?? "",
      captured_at: p.captured_at,
      dimensions: parseJsonList(p.dimensions_json, cleanDimensions),
      markup: parseShapes(p.annotations_json),
      markup_version: p.annotated_at ?? "",
    })),
  };
}
