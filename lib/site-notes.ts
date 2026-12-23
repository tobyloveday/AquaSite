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

// Purpose of visit options. Anything else is stored as free text ("Other").
export const VISIT_PURPOSES = [
  "Site walkover",
  "Visual inspection",
  "Structural inspection",
  "Progress inspection",
  "Condition survey",
  "Asset inspection (e.g. pumping station, WwTW)",
  "Pre-start / pre-construction meeting",
  "Site progress meeting",
  "Health & safety inspection",
  "Environmental inspection",
  "Quality inspection / audit",
  "Testing witness (e.g. pressure / concrete)",
  "CCTV / drainage survey attendance",
  "Defect investigation",
  "Snagging inspection",
  "Handover / completion inspection",
  "Client / stakeholder meeting",
] as const;

// Standard site-note headings used on every visit, in report order.
export const NOTE_SECTIONS = [
  // Filled from the "Quick notes" box at the top of the Notes tab.
  { key: "general", heading: "General observations", hint: "Anything you notice as you walk round" },
  { key: "progress", heading: "Works in progress", hint: "Activities on site, progress since last visit" },
  { key: "health_safety", heading: "Health & safety", hint: "PPE, excavations, edge protection, permits, near misses" },
  { key: "quality", heading: "Quality & workmanship", hint: "Materials, compliance with drawings and specification" },
  { key: "environmental", heading: "Environmental", hint: "Pollution prevention, silt, spills, waste, ecology" },
  { key: "traffic_access", heading: "Traffic management & access", hint: "TM layout, signage, public interface, access routes" },
  { key: "services", heading: "Existing services & utilities", hint: "Located services, permits to dig, strikes or near misses" },
  { key: "programme", heading: "Programme & delays", hint: "Look-ahead, delays, weather impact, resources" },
  { key: "issues", heading: "Issues, defects & risks", hint: "Problems found, risks, items to monitor" },
  { key: "instructions", heading: "Instructions & agreements", hint: "Instructions given, decisions agreed on site" },
  { key: "other", heading: "Other comments", hint: "Anything else" },
] as const;
export type NoteKey = (typeof NOTE_SECTIONS)[number]["key"];
export type NoteSection = { key: NoteKey; text: string };
const NOTE_KEYS = NOTE_SECTIONS.map((s) => s.key) as readonly string[];
export type Action = { description: string; owner: string; due: string };

export type VisitDetails = {
  visit_date: string;
  time_on: string;
  time_off: string;
  attendees: string;
  weather: string;
  purpose: string;
  general_notes: string; // older visits' free-text notes, shown as "General notes"
  notes: NoteSection[];
  actions: Action[];
};

export type ProjectInfo = {
  id: string;
  project_code: string;
  project_name: string;
  client: string;
  location: string;
};

// photo: a site photo · sketch: a photo of a hand-drawn sketch ·
// paper: a photo of handwritten notes, with the text read from it.
export const PHOTO_KINDS = ["photo", "sketch", "paper"] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];
export const photoKind = (v: unknown): PhotoKind =>
  (PHOTO_KINDS as readonly unknown[]).includes(v) ? (v as PhotoKind) : "photo";
export const MAX_TRANSCRIPT = 20000;

export type VisitPhoto = {
  id: string;
  kind: PhotoKind;
  transcript: string;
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
  // Whether the person viewing may change this visit (see canEditVisit).
  can_edit: boolean;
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

export function cleanNotes(value: unknown): NoteSection[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: NoteSection[] = [];
  for (const n of value) {
    const key = n?.key;
    if (typeof key !== "string" || !NOTE_KEYS.includes(key) || seen.has(key)) continue;
    const text = str(n?.text, MAX_LONG);
    if (!text.trim()) continue;
    seen.add(key);
    out.push({ key: key as NoteKey, text });
  }
  // Keep the standard heading order.
  return out.sort((a, b) => NOTE_KEYS.indexOf(a.key) - NOTE_KEYS.indexOf(b.key));
}

export function noteText(notes: NoteSection[], key: NoteKey): string {
  return notes.find((n) => n.key === key)?.text ?? "";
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
    notes: cleanNotes(b.notes),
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

// --- Weather and ground conditions ---
// Both are kept in the visit's single "weather" field as
// "<weather> · Ground: <ground>" so older visits and reports keep working.

export const WEATHER_OPTIONS = [
  "Dry, sunny",
  "Dry, bright",
  "Dry, overcast",
  "Cloudy",
  "Drizzle",
  "Light showers",
  "Light rain",
  "Heavy rain",
  "Thunderstorms",
  "Windy",
  "Strong winds / gales",
  "Hot",
  "Cold",
  "Frost / ice",
  "Sleet / hail",
  "Snow",
  "Fog / mist",
] as const;

export const GROUND_OPTIONS = [
  "Dry / firm",
  "Damp",
  "Wet",
  "Muddy / soft",
  "Waterlogged / standing water",
  "Frozen",
  "Snow covered",
] as const;

const GROUND_SEP = " · Ground: ";

export function splitConditions(value: string): { weather: string; ground: string } {
  const i = value.indexOf(GROUND_SEP);
  if (i === -1) return { weather: value, ground: "" };
  return { weather: value.slice(0, i), ground: value.slice(i + GROUND_SEP.length) };
}

export function joinConditions(weather: string, ground: string): string {
  return ground ? `${weather}${GROUND_SEP}${ground}` : weather;
}

// --- Bullet points in notes ---

export const BULLET = "• ";

// Splits note text into lines, marking those that start with a bullet.
export function noteLines(text: string): { bullet: boolean; text: string }[] {
  return text.split(/\r?\n/).map((line) => {
    const m = /^\s*[•\-*]\s+(.*)$/.exec(line);
    return m ? { bullet: true, text: m[1] } : { bullet: false, text: line };
  });
}
