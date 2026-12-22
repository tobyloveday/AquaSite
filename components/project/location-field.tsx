"use client";

import { useState } from "react";
import { MapOffline } from "@/components/map/map-offline";
import dynamic from "next/dynamic";
import { formatGridRef, gpsToGrid, gridToGps, parseGridRef } from "@/lib/osgb";
import { getPosition, positionErrorMessage, POOR_ACCURACY_M } from "@/lib/geolocation";

const MapPicker = dynamic(() => import("./map-picker").catch(() => ({ default: MapOffline })), { ssr: false });

// A pinned point. accuracy is the GPS accuracy in metres, or null when the
// pin was dropped on the map or came from a grid reference.
export type Pin = { lat: number; lng: number; accuracy: number | null };

const fieldClass = "rounded-md border border-slate-300 bg-white px-3 py-2";

// One location box: type a place name or OS grid reference, tap
// "Use my location" for the phone's GPS, or pick the spot on a map.
export function LocationField({
  value,
  pin,
  onChange,
}: {
  value: string;
  pin: Pin | null;
  onChange: (value: string, pin: Pin | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const typedGrid = !pin && value.trim() ? parseGridRef(value) : null;

  // Keep a typed place name; otherwise show the pin's grid reference in the box.
  const textFor = (lat: number, lng: number) => {
    if (value.trim() && !parseGridRef(value)) return value;
    const g = gpsToGrid(lat, lng);
    return formatGridRef(g.easting, g.northing);
  };

  async function useMyLocation() {
    setError(null);
    setBusy(true);
    try {
      const pos = await getPosition();
      const accuracy = Math.round(pos.coords.accuracy);
      if (
        accuracy > POOR_ACCURACY_M &&
        !confirm(
          `Your phone's location is only accurate to about ±${accuracy} m right now. ` +
            "Stepping outside or waiting a moment usually helps. Use it anyway?"
        )
      ) {
        return;
      }
      const { latitude: lat, longitude: lng } = pos.coords;
      onChange(textFor(lat, lng), { lat, lng, accuracy });
    } catch (e) {
      setError(positionErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const pinGrid = pin ? gpsToGrid(pin.lat, pin.lng) : null;
  // Open the map picker on the current pin or typed grid reference, if any.
  const startPoint = pin
    ? { lat: pin.lat, lng: pin.lng }
    : typedGrid
      ? (({ lat, lon }) => ({ lat, lng: lon }))(gridToGps(typedGrid.easting, typedGrid.northing))
      : null;

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm text-slate-700">
        Location
        <input
          type="text"
          required
          value={value}
          onChange={(e) => {
            // Typing a grid reference moves the pin to it.
            const text = e.target.value;
            onChange(text, parseGridRef(text) ? null : pin);
          }}
          placeholder="Town, site address or grid ref (e.g. SE 2996 3334)"
          className={fieldClass}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void useMyLocation()}
          disabled={busy}
          className="rounded-md border-2 border-aqua px-3 py-1.5 text-sm font-semibold text-aqua disabled:opacity-50"
        >
          {busy ? "Getting your location…" : "📍 Use my location"}
        </button>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setPicking(true);
          }}
          className="rounded-md border-2 border-aqua px-3 py-1.5 text-sm font-semibold text-aqua"
        >
          🗺️ Pick on map
        </button>
      </div>
      {pin && pinGrid && (
        <p className="text-xs text-slate-600">
          ✓ Site pinned at <strong data-testid="pin-grid">{formatGridRef(pinGrid.easting, pinGrid.northing)}</strong>
          {pin.accuracy != null ? ` (GPS ±${pin.accuracy} m)` : ""}. It’ll go on the site map.{" "}
          <button type="button" className="text-aqua underline" onClick={() => onChange(value, null)}>
            Remove pin
          </button>
        </p>
      )}
      {typedGrid && (
        <p className="text-xs text-slate-600">
          ✓ Grid reference recognised. The site will go on the map at{" "}
          <strong>{formatGridRef(typedGrid.easting, typedGrid.northing)}</strong>.
        </p>
      )}
      {!pin && !typedGrid && (
        <p className="text-xs text-slate-500">
          Use your location, pick the spot on the map or type a grid reference to put the site on the map.
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {picking && (
        <MapPicker
          start={startPoint}
          onClose={() => setPicking(false)}
          onPick={(p) => {
            setPicking(false);
            onChange(textFor(p.lat, p.lng), { lat: p.lat, lng: p.lng, accuracy: null });
          }}
        />
      )}
    </div>
  );
}
