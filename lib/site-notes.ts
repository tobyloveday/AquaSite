// Shared types and validation for site visit details, actions and photo
// dimensions. Used by both the API routes and the browser.

import type { Shape } from "@/lib/markup";

export const DIMENSION_UNITS = ["mm", "m", "m2", "m3", ""] as const;
export type DimensionUnit = (typeof DIMENSION_UNITS)[number];

export const UNIT_LABELS: Record<DimensionUnit, string> = {
  mm: "mm",
  m: "m",
  m2: "m²",
  m3: "m³",
  "": "—",
};

export type Dimension = { label: string; value: string; unit: DimensionUnit };
export type Action = { description: string; owner: string; due: string };

export type VisitDetails = {
  visit_date: string;
  time_on: string;
  time_off: string;
  attendees: string;
  weather: string;
  purpose: string;
  general_notes: string;
  actions: Action[];
};

export type ProjectInfo = {
  id: string;
  project_code: string;
  project_name: string;
  client: string;
  location: string;
};

export type VisitPhoto = {
  id: string;
  latitude: number | null;
  longitude: number | null;
  notes: string;
  captured_at: string;
  dimensions: Dimension[];
  // Markup drawn on the photo (empty when none) and a version that changes on
  // every save, used in image URLs so phones don't show a stale cached copy.
  markup: Shape[];
  markup_version: string;
};

// URL of the photo as it should appear (marked-up if there is markup).
export function photoUrl(photo: Pick<VisitPhoto, "id" | "markup_version">, original = false): string {
  const params = new URLSearchParams();
  if (photo.markup_version) params.set("v", photo.markup_version);
  if (original) params.set("original", "1");
  const qs = params.toString();
  return `/api/photos/${photo.id}${qs ? `?${qs}` : ""}`;
}

export type FullVisit = VisitDetails & {
  id: string;
  project_id: string;
  author_name: string;
  started_at: string;
  ended_at: string | null;
  project: ProjectInfo;
  photos: VisitPhoto[];
};

const MAX_SHORT = 200;
const MAX_LONG = 10000;
const MAX_LIST = 50;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function str(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

export function cleanDate(value: unknown): string {
  return typeof value === "string" && DATE_RE.test(value) ? value : "";
}

export function cleanTime(value: unknown): string {
  return typeof value === "string" && TIME_RE.test(value) ? value : "";
}

export function cleanDimensions(value: unknown): Dimension[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, MAX_LIST)
    .map((d) => ({
      label: str(d?.label, MAX_SHORT).trim(),
      value: str(d?.value, 50).trim(),
      unit: (DIMENSION_UNITS as readonly string[]).includes(d?.unit) ? (d.unit as DimensionUnit) : "",
    }))
    .filter((d) => d.label || d.value);
}

export function cleanActions(value: unknown): Action[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, MAX_LIST)
    .map((a) => ({
      description: str(a?.description, 2000).trim(),
      owner: str(a?.owner, MAX_SHORT).trim(),
      due: cleanDate(a?.due),
    }))
    .filter((a) => a.description);
}

export function cleanVisitDetails(body: unknown): VisitDetails {
  const b = (body ?? {}) as Record<string, unknown>;
  return {
    visit_date: cleanDate(b.visit_date),
    time_on: cleanTime(b.time_on),
    time_off: cleanTime(b.time_off),
    attendees: str(b.attendees, 2000),
    weather: str(b.weather, MAX_SHORT),
    purpose: str(b.purpose, 2000),
    general_notes: str(b.general_notes, MAX_LONG),
    actions: cleanActions(b.actions),
  };
}

export function parseJsonList<T>(raw: string | null | undefined, clean: (v: unknown) => T[]): T[] {
  try {
    return clean(JSON.parse(raw ?? "[]"));
  } catch {
    return [];
  }
}

export const MAX_PHOTO_NOTES = 5000;

// --- UK date/time formatting (browser and server) ---

export function ukToday(): string {
  // en-CA formats as YYYY-MM-DD.
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

export function ukNowTime(): string {
  return new Date().toLocaleTimeString("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatUkDate(isoDate: string): string {
  if (!DATE_RE.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

export function formatUkDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-GB", {
    timeZone: "Europe/London",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatUkTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDimension(d: Dimension): string {
  const unit = d.unit ? ` ${UNIT_LABELS[d.unit]}` : "";
  return `${d.label || "Dimension"}: ${d.value}${unit}`;
}
