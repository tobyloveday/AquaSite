// Project site locations: grid reference (worked out locally) and
// what3words address (looked up via the what3words API when a key is set).

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { formatGridRef, gpsToGrid, gridToGps, onNationalGrid, parseGridRef } from "@/lib/osgb";

import type { SiteLocation } from "@/lib/site-location-types";
export type { SiteLocation };

// Columns to select (with a JOIN users lb ON lb.id = p.site_located_by).
export const SITE_LOCATION_COLUMNS = `p.site_lat, p.site_lng, p.site_easting, p.site_northing,
  p.site_grid_ref, p.site_w3w, p.site_accuracy_m, p.site_located_at, lb.name AS site_located_by_name`;

export type SiteLocationRow = {
  site_lat: number | null;
  site_lng: number | null;
  site_easting: number | null;
  site_northing: number | null;
  site_grid_ref: string | null;
  site_w3w: string | null;
  site_accuracy_m: number | null;
  site_located_at: string | null;
  site_located_by_name: string | null;
};

export function siteLocationFromRow(row: SiteLocationRow): SiteLocation | null {
  if (row.site_lat == null || row.site_lng == null) return null;
  return {
    lat: row.site_lat,
    lng: row.site_lng,
    easting: row.site_easting ?? 0,
    northing: row.site_northing ?? 0,
    grid_ref: row.site_grid_ref ?? "",
    w3w: row.site_w3w ?? "",
    accuracy_m: row.site_accuracy_m,
    located_at: row.site_located_at ?? "",
    located_by_name: row.site_located_by_name ?? "",
  };
}

export type LocationInput =
  | { ok: true; lat: number; lng: number; easting: number; northing: number; accuracy: number | null }
  | { ok: false; error: string };

// From GPS coordinates or a typed grid reference. Must be in Great Britain.
export function resolveLocationInput(body: unknown): LocationInput {
  const b = (body ?? {}) as Record<string, unknown>;
  if (typeof b.gridRef === "string" && b.gridRef.trim()) {
    const grid = parseGridRef(b.gridRef);
    if (!grid) {
      return { ok: false, error: "That isn't a valid grid reference. Try e.g. SE 2996 3334 or 429960, 433340." };
    }
    const gps = gridToGps(grid.easting, grid.northing);
    return { ok: true, lat: gps.lat, lng: gps.lon, ...grid, accuracy: null };
  }
  const lat = Number(b.lat), lng = Number(b.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return { ok: false, error: "A location is required." };
  }
  const grid = gpsToGrid(lat, lng);
  if (!onNationalGrid(grid.easting, grid.northing) || lat < 49 || lat > 61.5) {
    return { ok: false, error: "That location is outside Great Britain, so it has no OS grid reference." };
  }
  // No accuracy (e.g. a pin dropped on the map) is stored as null, not 0.
  const accuracy = b.accuracy == null || b.accuracy === "" ? NaN : Number(b.accuracy);
  return { ok: true, lat, lng, ...grid, accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? Math.round(accuracy) : null };
}

export { formatGridRef };

export type W3wResult = { words: string } | { words: ""; reason: "no_key" | "failed" };

export async function lookupWhat3words(lat: number, lng: number): Promise<W3wResult> {
  const { env } = await getCloudflareContext({ async: true });
  const key = env.W3W_API_KEY;
  if (!key) return { words: "", reason: "no_key" };
  try {
    const params = new URLSearchParams({
      coordinates: `${lat.toFixed(6)},${lng.toFixed(6)}`,
      language: "en",
      format: "json",
      key,
    });
    const res = await fetch(`https://api.what3words.com/v3/convert-to-3wa?${params}`, {
      signal: AbortSignal.timeout(6000),
    });
    const data = (await res.json().catch(() => null)) as { words?: string; error?: { code?: string } } | null;
    if (!res.ok || !data?.words) {
      console.error("what3words lookup failed", res.status, data?.error?.code);
      return { words: "", reason: "failed" };
    }
    return { words: data.words };
  } catch (e) {
    console.error("what3words lookup error", e);
    return { words: "", reason: "failed" };
  }
}
