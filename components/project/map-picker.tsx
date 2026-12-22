"use client";

// Full-screen map for choosing a site by hand: tap to drop a pin, drag it to
// fine-tune, then "Use this spot".

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Map as LeafletMap, Marker } from "leaflet";
import { formatGridRef, gpsToGrid, onNationalGrid } from "@/lib/osgb";
import { removeMapSafely } from "@/lib/leaflet-safe";

type Point = { lat: number; lng: number };

const UK_CENTRE: [number, number] = [54.3, -2.5];

function pinIcon(L: typeof import("leaflet")) {
  return L.divIcon({
    className: "",
    html: `<svg width="34" height="45" viewBox="0 0 30 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M15 39s13-14.2 13-24A13 13 0 0 0 2 15c0 9.8 13 24 13 24z" fill="#124B6C" stroke="#fff" stroke-width="2"/>
      <circle cx="15" cy="15" r="5" fill="#8EC14D"/></svg>`,
    iconSize: [34, 45],
    iconAnchor: [17, 44],
  });
}

const gridOf = (p: Point) => {
  const g = gpsToGrid(p.lat, p.lng);
  return onNationalGrid(g.easting, g.northing) && p.lat > 49 && p.lat < 61.5
    ? formatGridRef(g.easting, g.northing)
    : null;
};

export default function MapPicker({
  start,
  onPick,
  onClose,
}: {
  start: Point | null;
  onPick: (p: Point) => void;
  onClose: () => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const markerRef = useRef<Marker | null>(null);
  const [pin, setPin] = useState<Point | null>(start);

  useEffect(() => {
    let map: LeafletMap | null = null;
    let cancelled = false;
    import("leaflet").then((L) => {
      if (cancelled || !el.current) return;
      map = L.map(el.current).setView(start ? [start.lat, start.lng] : UK_CENTRE, start ? 16 : 6);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      const place = (p: Point) => {
        if (!markerRef.current) {
          markerRef.current = L.marker([p.lat, p.lng], { icon: pinIcon(L), draggable: true }).addTo(map!);
          markerRef.current.on("dragend", () => {
            const ll = markerRef.current!.getLatLng();
            setPin({ lat: ll.lat, lng: ll.lng });
          });
        } else {
          markerRef.current.setLatLng([p.lat, p.lng]);
        }
        setPin(p);
      };
      if (start) place(start);
      map.on("click", (e) => place({ lat: e.latlng.lat, lng: e.latlng.lng }));
    });
    return () => {
      cancelled = true;
      markerRef.current = null;
      if (map) removeMapSafely(map);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const grid = pin ? gridOf(pin) : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white" role="dialog" aria-modal="true" aria-label="Pick the site on the map">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 p-3">
        <p className="text-sm text-slate-700">
          <strong>Tap the map</strong> to drop a pin. Drag it to fine-tune. Zoom in for accuracy.
        </p>
        <button type="button" onClick={onClose} className="shrink-0 rounded-md border border-slate-300 px-3 py-1.5 text-sm">
          Cancel
        </button>
      </div>
      <div ref={el} className="z-0 flex-1" data-testid="map-picker" />
      <div className="flex items-center justify-between gap-3 border-t border-slate-200 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <p className="min-w-0 text-sm">
          {pin ? (
            grid ? (
              <>
                Pin at <strong data-testid="picker-grid">{grid}</strong>
              </>
            ) : (
              <span className="text-red-600">That spot is outside Great Britain.</span>
            )
          ) : (
            <span className="text-slate-500">No pin yet</span>
          )}
        </p>
        <button
          type="button"
          disabled={!pin || !grid}
          onClick={() => pin && onPick(pin)}
          className="shrink-0 rounded-md bg-aqua px-4 py-2 font-semibold text-white disabled:bg-slate-300"
        >
          Use this spot
        </button>
      </div>
    </div>
  );
}
