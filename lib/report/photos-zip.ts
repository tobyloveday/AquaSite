// Bundles every photo from a visit into one .zip, built in the browser:
// full-resolution originals, marked-up copies where there is markup, and a
// photo log (CSV) with each photo's time, description, dimensions and location.

import { zipSync, strToU8, type Zippable } from "fflate";
import {
  formatDimension,
  formatUkDateTime,
  photoUrl,
  type FullVisit,
} from "@/lib/site-notes";
import { reportFileBase } from "./common";

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

async function fetchBytes(url: string): Promise<{ bytes: Uint8Array; ext: string } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const type = (res.headers.get("Content-Type") ?? "image/jpeg").split(";")[0].trim();
    return { bytes: new Uint8Array(await res.arrayBuffer()), ext: EXT[type] ?? "jpg" };
  } catch {
    return null;
  }
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function photosZipName(visit: FullVisit): string {
  return `${reportFileBase(visit).replace("_SiteNote_", "_Photos_")}.zip`;
}

export async function buildPhotosZip(
  visit: FullVisit,
  onProgress?: (done: number, total: number) => void
): Promise<{ blob: Blob; missing: number }> {
  const base = reportFileBase(visit).replace("_SiteNote_", "_");
  const files: Zippable = {};
  const rows: string[][] = [
    ["File", "Marked-up copy", "Taken", "Description", "Dimensions", "Latitude", "Longitude"],
  ];
  let missing = 0;

  for (const [index, photo] of visit.photos.entries()) {
    const num = String(index + 1).padStart(2, "0");
    const name = `${base}_Photo${num}`;
    const original = await fetchBytes(photoUrl(photo, true));
    let originalFile = "";
    let markupFile = "";
    if (original) {
      originalFile = `${name}.${original.ext}`;
      // Photos are already compressed, so store them without re-compressing.
      files[originalFile] = [original.bytes, { level: 0 }];
    } else {
      missing += 1;
    }
    if (photo.markup.length > 0) {
      const marked = await fetchBytes(photoUrl(photo));
      if (marked) {
        markupFile = `Marked up/${name}_markup.${marked.ext}`;
        files[markupFile] = [marked.bytes, { level: 0 }];
      }
    }
    rows.push([
      originalFile || "(could not download)",
      markupFile,
      formatUkDateTime(photo.captured_at),
      photo.notes,
      photo.dimensions.map(formatDimension).join("; "),
      photo.latitude?.toFixed(6) ?? "",
      photo.longitude?.toFixed(6) ?? "",
    ]);
    onProgress?.(index + 1, visit.photos.length);
  }

  // BOM so Excel opens the CSV as UTF-8.
  const csv = "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  files[`${base}_Photo log.csv`] = strToU8(csv);

  const zipped = zipSync(files);
  return { blob: new Blob([zipped as BlobPart], { type: "application/zip" }), missing };
}
