// Browser-only helpers shared by the Word and PDF report builders.

import { BRAND } from "@/lib/brand";
import {
  NOTE_SECTIONS,
  formatDimension,
  formatUkDate,
  formatUkDateTime,
  formatUkTime,
  photoUrl,
  type FullVisit,
  type VisitPhoto,
} from "@/lib/site-notes";

export type ReportImage = {
  photoId: string;
  jpeg: Uint8Array;
  dataUrl: string;
  width: number;
  height: number;
};

const MAX_IMAGE_EDGE = 1600;
const JPEG_QUALITY = 0.8;

// Fetches a photo and re-encodes it as a downscaled JPEG, so reports stay small
// enough to email and HEIC/PNG originals still embed. Returns null if the
// browser can't decode the image.
export async function loadReportImage(
  photo: Pick<VisitPhoto, "id" | "markup_version">
): Promise<ReportImage | null> {
  const photoId = photo.id;
  try {
    // The marked-up copy when there is one.
    const res = await fetch(photoUrl(photo));
    if (!res.ok) return null;
    const blob = await res.blob();

    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });

      const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
      const width = Math.max(1, Math.round(img.naturalWidth * scale));
      const height = Math.max(1, Math.round(img.naturalHeight * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
      const base64 = dataUrl.split(",")[1] ?? "";
      const binary = atob(base64);
      const jpeg = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) jpeg[i] = binary.charCodeAt(i);

      return { photoId, jpeg, dataUrl, width, height };
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

export async function loadReportImages(
  photos: VisitPhoto[],
  onProgress?: (done: number, total: number) => void
): Promise<Map<string, ReportImage>> {
  const images = new Map<string, ReportImage>();
  let done = 0;
  // Sequential keeps memory use low on phones with many large photos.
  for (const photo of photos) {
    const image = await loadReportImage(photo);
    if (image) images.set(photo.id, image);
    done += 1;
    onProgress?.(done, photos.length);
  }
  return images;
}

export function reportTitle(): string {
  return "Site Visit Note";
}

export function reportFileBase(visit: FullVisit): string {
  const code = visit.project.project_code.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return `${code || "Project"}_SiteNote_${visit.visit_date}`;
}

// Key/value rows for the header table, in report order.
export function detailRows(visit: FullVisit): [string, string][] {
  const timeOnOff =
    visit.time_on || visit.time_off
      ? `${visit.time_on || "—"} to ${visit.time_off || "—"}`
      : "";
  return [
    ["Project code", visit.project.project_code],
    ["Project name", visit.project.project_name],
    ["Client", visit.project.client],
    ["Location", visit.project.location],
    ["Visit date", formatUkDate(visit.visit_date)],
    ["Time on / off site", timeOnOff],
    ["Prepared by", visit.author_name],
    ["Attendees", visit.attendees],
    ["Weather / conditions", visit.weather],
    ["Purpose of visit", visit.purpose],
  ];
}

const KIND_LABEL = { photo: "Photo", sketch: "Sketch", paper: "Page" } as const;

export function photoHeading(photo: VisitPhoto, index: number): string {
  return `${KIND_LABEL[photo.kind] ?? "Photo"} ${index + 1} — ${formatUkDateTime(photo.captured_at)}`;
}

// The report's picture sections, numbered on from Site notes and Actions.
// Photo log always appears; sketches and paper notes only when there are any.
export function imageSections(visit: FullVisit): { num: number; title: string; photos: VisitPhoto[] }[] {
  const of = (k: VisitPhoto["kind"]) => visit.photos.filter((p) => p.kind === k);
  const list = [
    { title: "Photo log", photos: of("photo"), always: true },
    { title: "Sketches", photos: of("sketch"), always: false },
    { title: "Paper notes", photos: of("paper"), always: false },
  ].filter((s) => s.always || s.photos.length);
  return list.map((s, i) => ({ num: 3 + i, title: `${s.title} (${s.photos.length})`, photos: s.photos }));
}

export function photoLocation(photo: VisitPhoto): string {
  if (photo.latitude == null || photo.longitude == null) return "";
  return `Location: ${photo.latitude.toFixed(6)}, ${photo.longitude.toFixed(6)}`;
}

export function photoDimensionLines(photo: VisitPhoto): string[] {
  return photo.dimensions.map(formatDimension);
}

// Site notes as [heading, text] pairs, in the standard heading order, skipping
// empty headings. Older visits' free-text notes come last.
export function noteSections(visit: FullVisit): [string, string][] {
  const out: [string, string][] = [];
  for (const section of NOTE_SECTIONS) {
    const text = visit.notes.find((n) => n.key === section.key)?.text.trim();
    if (text) out.push([section.heading, text]);
  }
  if (visit.general_notes.trim()) out.push(["General notes", visit.general_notes.trim()]);
  return out;
}

export type ReportLogo = { png: Uint8Array; dataUrl: string };

export async function loadLogo(): Promise<ReportLogo | null> {
  try {
    const res = await fetch(BRAND.logoUrl);
    if (!res.ok) return null;
    const png = new Uint8Array(await res.arrayBuffer());
    let binary = "";
    for (let i = 0; i < png.length; i += 0x8000) {
      binary += String.fromCharCode(...png.subarray(i, i + 0x8000));
    }
    return { png, dataUrl: `data:image/png;base64,${btoa(binary)}` };
  } catch {
    return null;
  }
}

export function generatedLine(): string {
  return `Generated by AquaSite on ${formatUkDateTime(new Date().toISOString())}`;
}

export { formatUkDate, formatUkTime };
