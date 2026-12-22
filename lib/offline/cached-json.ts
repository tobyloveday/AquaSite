// GET JSON from the API, keeping a copy on the phone. With no signal (or a
// very slow one) the last copy is used instead.

import { idbGet, idbPut } from "./store";

const TIMEOUT_MS = 10000;

export class HttpError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`);
  }
}

export type Loaded<T> = { data: T; offline: boolean };

export async function fetchWithTimeout(input: string, init: RequestInit = {}, ms = TIMEOUT_MS) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

export async function getCachedJson<T>(url: string): Promise<Loaded<T>> {
  let res: Response | null = null;
  try {
    res = await fetchWithTimeout(url);
  } catch {
    res = null; // no signal
  }
  if (res) {
    if (res.ok) {
      const data = (await res.json()) as T;
      void idbPut("cache", data, url).catch(() => undefined);
      return { data, offline: false };
    }
    // The server answered: only fall back for server-side faults.
    if (res.status < 500) throw new HttpError(res.status);
  }
  const cached = await idbGet<T>("cache", url).catch(() => undefined);
  if (cached === undefined) throw new HttpError(0);
  return { data: cached, offline: true };
}

export const readCache = <T>(url: string) => idbGet<T>("cache", url).catch(() => undefined);
export const writeCache = (url: string, data: unknown) => idbPut("cache", data, url).catch(() => undefined);
