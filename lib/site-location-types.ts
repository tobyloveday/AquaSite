// Client-side copy of the site location shape (see lib/site-location.ts).
export type SiteLocation = {
  lat: number;
  lng: number;
  easting: number;
  northing: number;
  grid_ref: string;
  w3w: string;
  accuracy_m: number | null;
  located_at: string;
  located_by_name: string;
};

export function w3wUrl(words: string): string {
  return `https://what3words.com/${encodeURIComponent(words)}`;
}

export function directionsUrl(site: Pick<SiteLocation, "lat" | "lng">): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${site.lat.toFixed(6)},${site.lng.toFixed(6)}`;
}
