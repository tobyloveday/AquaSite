// Ordnance Survey National Grid conversions, done locally (no API).
// GPS (WGS84) <-> OSGB36 uses the standard 7-parameter Helmert transform,
// accurate to a few metres: fine for locating a site, not for setting out.

type Ellipsoid = { a: number; b: number };
const WGS84: Ellipsoid = { a: 6378137, b: 6356752.314245 };
const AIRY1830: Ellipsoid = { a: 6377563.396, b: 6356256.909 };

// WGS84 -> OSGB36 (metres, ppm, arc-seconds).
const HELMERT = { tx: -446.448, ty: 125.157, tz: -542.06, s: 20.4894, rx: -0.1502, ry: -0.247, rz: -0.8421 };

// National Grid projection.
const F0 = 0.9996012717;
const LAT0 = (49 * Math.PI) / 180;
const LON0 = (-2 * Math.PI) / 180;
const N0 = -100000;
const E0 = 400000;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const secToRad = (s: number) => rad(s / 3600);

function toCartesian(lat: number, lon: number, e: Ellipsoid) {
  const φ = rad(lat), λ = rad(lon);
  const eSq = 1 - (e.b * e.b) / (e.a * e.a);
  const ν = e.a / Math.sqrt(1 - eSq * Math.sin(φ) ** 2);
  return { x: ν * Math.cos(φ) * Math.cos(λ), y: ν * Math.cos(φ) * Math.sin(λ), z: ν * (1 - eSq) * Math.sin(φ) };
}

function fromCartesian(p: { x: number; y: number; z: number }, e: Ellipsoid) {
  const eSq = 1 - (e.b * e.b) / (e.a * e.a);
  const pXY = Math.sqrt(p.x * p.x + p.y * p.y);
  let φ = Math.atan2(p.z, pXY * (1 - eSq));
  for (let i = 0; i < 10; i++) {
    const ν = e.a / Math.sqrt(1 - eSq * Math.sin(φ) ** 2);
    const next = Math.atan2(p.z + eSq * ν * Math.sin(φ), pXY);
    if (Math.abs(next - φ) < 1e-12) { φ = next; break; }
    φ = next;
  }
  return { lat: deg(φ), lon: deg(Math.atan2(p.y, p.x)) };
}

function helmert(p: { x: number; y: number; z: number }, sign: 1 | -1) {
  const t = HELMERT;
  const tx = sign * t.tx, ty = sign * t.ty, tz = sign * t.tz;
  const s = (sign * t.s) / 1e6 + 1;
  const rx = sign * secToRad(t.rx), ry = sign * secToRad(t.ry), rz = sign * secToRad(t.rz);
  return {
    x: tx + p.x * s - p.y * rz + p.z * ry,
    y: ty + p.x * rz + p.y * s - p.z * rx,
    z: tz - p.x * ry + p.y * rx + p.z * s,
  };
}

function meridionalArc(φ: number) {
  const { a, b } = AIRY1830;
  const n = (a - b) / (a + b), n2 = n * n, n3 = n2 * n;
  const Ma = (1 + n + (5 / 4) * n2 + (5 / 4) * n3) * (φ - LAT0);
  const Mb = (3 * n + 3 * n2 + (21 / 8) * n3) * Math.sin(φ - LAT0) * Math.cos(φ + LAT0);
  const Mc = ((15 / 8) * n2 + (15 / 8) * n3) * Math.sin(2 * (φ - LAT0)) * Math.cos(2 * (φ + LAT0));
  const Md = (35 / 24) * n3 * Math.sin(3 * (φ - LAT0)) * Math.cos(3 * (φ + LAT0));
  return b * F0 * (Ma - Mb + Mc - Md);
}

function projectOsgb(lat: number, lon: number) {
  const { a, b } = AIRY1830;
  const φ = rad(lat), λ = rad(lon);
  const eSq = 1 - (b * b) / (a * a);
  const cosφ = Math.cos(φ), sinφ = Math.sin(φ), tanφ = Math.tan(φ);
  const ν = (a * F0) / Math.sqrt(1 - eSq * sinφ * sinφ);
  const ρ = (a * F0 * (1 - eSq)) / Math.pow(1 - eSq * sinφ * sinφ, 1.5);
  const η2 = ν / ρ - 1;
  const M = meridionalArc(φ);
  const I = M + N0;
  const II = (ν / 2) * sinφ * cosφ;
  const III = (ν / 24) * sinφ * cosφ ** 3 * (5 - tanφ ** 2 + 9 * η2);
  const IIIA = (ν / 720) * sinφ * cosφ ** 5 * (61 - 58 * tanφ ** 2 + tanφ ** 4);
  const IV = ν * cosφ;
  const V = (ν / 6) * cosφ ** 3 * (ν / ρ - tanφ ** 2);
  const VI = (ν / 120) * cosφ ** 5 * (5 - 18 * tanφ ** 2 + tanφ ** 4 + 14 * η2 - 58 * tanφ ** 2 * η2);
  const Δλ = λ - LON0;
  return {
    northing: I + II * Δλ ** 2 + III * Δλ ** 4 + IIIA * Δλ ** 6,
    easting: E0 + IV * Δλ + V * Δλ ** 3 + VI * Δλ ** 5,
  };
}

function unprojectOsgb(E: number, N: number) {
  const { a, b } = AIRY1830;
  const eSq = 1 - (b * b) / (a * a);
  let φ = LAT0, M = 0;
  do {
    φ = (N - N0 - M) / (a * F0) + φ;
    M = meridionalArc(φ);
  } while (Math.abs(N - N0 - M) >= 0.00001);
  const cosφ = Math.cos(φ), sinφ = Math.sin(φ), tanφ = Math.tan(φ);
  const ν = (a * F0) / Math.sqrt(1 - eSq * sinφ * sinφ);
  const ρ = (a * F0 * (1 - eSq)) / Math.pow(1 - eSq * sinφ * sinφ, 1.5);
  const η2 = ν / ρ - 1;
  const VII = tanφ / (2 * ρ * ν);
  const VIII = (tanφ / (24 * ρ * ν ** 3)) * (5 + 3 * tanφ ** 2 + η2 - 9 * tanφ ** 2 * η2);
  const IX = (tanφ / (720 * ρ * ν ** 5)) * (61 + 90 * tanφ ** 2 + 45 * tanφ ** 4);
  const X = 1 / (cosφ * ν);
  const XI = (1 / (cosφ * 6 * ν ** 3)) * (ν / ρ + 2 * tanφ ** 2);
  const XII = (1 / (cosφ * 120 * ν ** 5)) * (5 + 28 * tanφ ** 2 + 24 * tanφ ** 4);
  const XIIA = (1 / (cosφ * 5040 * ν ** 7)) * (61 + 662 * tanφ ** 2 + 1320 * tanφ ** 4 + 720 * tanφ ** 6);
  const dE = E - E0;
  return {
    lat: deg(φ - VII * dE ** 2 + VIII * dE ** 4 - IX * dE ** 6),
    lon: deg(LON0 + X * dE - XI * dE ** 3 + XII * dE ** 5 - XIIA * dE ** 7),
  };
}

// Is the point within the National Grid's 700 x 1300 km extent?
export function onNationalGrid(easting: number, northing: number): boolean {
  return easting >= 0 && easting < 700000 && northing >= 0 && northing < 1300000;
}

export function gpsToGrid(lat: number, lon: number): { easting: number; northing: number } {
  const osgb = fromCartesian(helmert(toCartesian(lat, lon, WGS84), 1), AIRY1830);
  const { easting, northing } = projectOsgb(osgb.lat, osgb.lon);
  return { easting: Math.round(easting), northing: Math.round(northing) };
}

export function gridToGps(easting: number, northing: number): { lat: number; lon: number } {
  const osgb = unprojectOsgb(easting, northing);
  const wgs = fromCartesian(helmert(toCartesian(osgb.lat, osgb.lon, AIRY1830), -1), WGS84);
  return { lat: wgs.lat, lon: wgs.lon };
}

// 10-figure (1 m) reference, e.g. "SE 29960 33340". Empty if off the grid.
export function formatGridRef(easting: number, northing: number, digits = 10): string {
  if (!onNationalGrid(easting, northing)) return "";
  const e100k = Math.floor(easting / 100000);
  const n100k = Math.floor(northing / 100000);
  let l1 = 19 - n100k - ((19 - n100k) % 5) + Math.floor((e100k + 10) / 5);
  let l2 = (((19 - n100k) * 5) % 25) + (e100k % 5);
  if (l1 > 7) l1++; // no letter I
  if (l2 > 7) l2++;
  const letters = String.fromCharCode(65 + l1) + String.fromCharCode(65 + l2);
  const half = digits / 2;
  const scale = Math.pow(10, 5 - half);
  const e = String(Math.floor((easting % 100000) / scale)).padStart(half, "0");
  const n = String(Math.floor((northing % 100000) / scale)).padStart(half, "0");
  return `${letters} ${e} ${n}`;
}

// Accepts "SE 2996 3334", "se29963334", "SE 29960 33340" (2–10 figures), or
// full numeric "429960, 433340". Returns the centre of the referenced square.
export function parseGridRef(input: string): { easting: number; northing: number } | null {
  const text = input.trim().toUpperCase();
  const numeric = text.match(/^(\d{6})(?:\.\d+)?\s*[, ]\s*(\d{6,7})(?:\.\d+)?$/);
  if (numeric) {
    const easting = Number(numeric[1]), northing = Number(numeric[2]);
    return onNationalGrid(easting, northing) ? { easting, northing } : null;
  }
  const m = text.replace(/\s+/g, " ").match(/^([A-HJ-Z])([A-HJ-Z])\s?(\d+)(?:\s(\d+))?$/);
  if (!m) return null;
  const digits = m[4] !== undefined ? m[3] + m[4] : m[3];
  if (m[4] !== undefined && m[3].length !== m[4].length) return null;
  if (digits.length % 2 !== 0 || digits.length > 10) return null;
  let l1 = m[1].charCodeAt(0) - 65;
  let l2 = m[2].charCodeAt(0) - 65;
  if (l1 > 7) l1--;
  if (l2 > 7) l2--;
  const e100k = ((l1 - 2) % 5) * 5 + (l2 % 5);
  const n100k = 19 - Math.floor(l1 / 5) * 5 - Math.floor(l2 / 5);
  if (e100k < 0 || e100k > 6 || n100k < 0 || n100k > 12) return null;
  const half = digits.length / 2;
  const scale = Math.pow(10, 5 - half);
  const centre = half === 5 ? 0 : scale / 2;
  const e = (half ? Number(digits.slice(0, half)) : 0) * scale + centre;
  const n = (half ? Number(digits.slice(half)) : 0) * scale + centre;
  return { easting: e100k * 100000 + e, northing: n100k * 100000 + n };
}
