// Which county a point is in. England uses ceremonial counties (e.g. West
// Yorkshire, Greater Manchester); Wales and Scotland use council areas.
// Boundaries are simplified (to roughly 300 m), which is plenty for grouping
// site visits. Server only: the boundary file is about 600 KB.

import AREAS from "./gb-counties.json";

type Area = { n: string; b: [number, number, number, number]; r: [number, number][][] };
const areas = AREAS as unknown as Area[];

function inside(x: number, y: number, a: Area): boolean {
  let hit = false;
  for (const ring of a.r) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}

export function countyAt(lat: number, lng: number): string | null {
  for (const a of areas) {
    const [x0, y0, x1, y1] = a.b;
    if (lng < x0 || lng > x1 || lat < y0 || lat > y1) continue;
    if (inside(lng, lat, a)) return a.n;
  }
  // Just off the coast (outfalls, estuaries): the county with the nearest
  // boundary point, within about 5 km.
  let best: string | null = null;
  let bestD = 0.05 * 0.05;
  for (const a of areas) {
    const [x0, y0, x1, y1] = a.b;
    if (lng < x0 - 0.1 || lng > x1 + 0.1 || lat < y0 - 0.1 || lat > y1 + 0.1) continue;
    for (const ring of a.r) {
      for (const [x, y] of ring) {
        const d = (x - lng) ** 2 + (y - lat) ** 2;
        if (d < bestD) {
          bestD = d;
          best = a.n;
        }
      }
    }
  }
  return best;
}
