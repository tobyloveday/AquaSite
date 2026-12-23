"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { SYNC_EVENT, flushQueue, pendingCount, queueItems } from "@/lib/offline/queue";

export const ME_KEY = "aquasite-me";
const WARM_KEY = "aquasite-warmed-at";
const WARM_EVERY_MS = 60 * 60 * 1000;

// Runs on every page once logged in: sets up offline use, uploads anything
// waiting, and shows a small bar when there's no signal or uploads waiting.
export function OfflineSync({ userName }: { userName: string }) {
  const pathname = usePathname();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(0);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    localStorage.setItem(ME_KEY, userName);
  }, [userName]);

  // Service worker: production, or forced on for testing.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production" && localStorage.getItem("aquasite-sw") !== "1") return;
    navigator.serviceWorker
      .register("/sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // Keep the code this page already loaded (including maps and other
        // parts loaded on demand), and do the same for anything loaded later.
        const keep = () =>
          reg.active?.postMessage({
            type: "keep",
            urls: performance
              .getEntriesByType("resource")
              .map((e) => e.name)
              .filter((n) => n.includes("/_next/static/")),
          });
        keep();
        setTimeout(keep, 10000);
        const last = Number(localStorage.getItem(WARM_KEY) ?? 0);
        if (navigator.onLine && Date.now() - last > WARM_EVERY_MS) {
          reg.active?.postMessage({ type: "warm" });
          localStorage.setItem(WARM_KEY, String(Date.now()));
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      const items = await queueItems();
      if (cancelled) return;
      setPending(await pendingCount());
      setFailed(items.filter((i) => i.error).length);
    };
    const sync = async () => {
      const ok = await flushQueue();
      if (cancelled) return;
      setStuck(!ok);
      await refresh();
    };
    const onOnline = () => {
      setOnline(true);
      void sync();
    };
    const onOffline = () => setOnline(false);
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    setOnline(navigator.onLine);
    void sync();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener(SYNC_EVENT, refresh);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => void sync(), 30000);
    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener(SYNC_EVENT, refresh);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, []);

  if (pathname === "/" || pathname.startsWith("/login")) return null;
  const noSignal = !online || stuck;
  const waiting = pending - failed;
  if (!noSignal && pending === 0) return null;

  let text: string;
  if (noSignal) {
    text =
      waiting > 0
        ? `No signal. ${waiting} item${waiting === 1 ? "" : "s"} saved on this phone will upload when signal returns.`
        : "No signal. You can keep working; changes upload when signal returns.";
  } else if (waiting > 0) {
    text = `Uploading ${waiting} item${waiting === 1 ? "" : "s"}…`;
  } else text = "";
  if (failed > 0) text = `${text} ${failed} item${failed === 1 ? "" : "s"} couldn’t upload: open the visit to see why.`.trim();

  return (
    <div
      role="status"
      data-testid="offline-bar"
      className={`fixed inset-x-0 bottom-[calc(3.6rem+env(safe-area-inset-bottom))] z-40 px-3 py-1.5 text-center text-xs font-medium print:hidden ${
        noSignal || failed ? "bg-amber-100 text-amber-900" : "bg-aqua-light text-aqua-dark"
      }`}
    >
      {text}
    </div>
  );
}
