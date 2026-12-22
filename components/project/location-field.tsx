"use client";

import { useState } from "react";
import { formatGridRef, gpsToGrid, parseGridRef } from "@/lib/osgb";
import { getPosition, positionErrorMessage, POOR_ACCURACY_M } from "@/lib/geolocation";

export type Gps = { lat: number; lng: number; accuracy: number };

const fieldClass = "rounded-md border border-slate-300 bg-white px-3 py-2";

// One location box: type a place name or OS grid reference, or tap
// "Use my location" to take the phone's GPS position.
export function LocationField({
  value,
  gps,
  onChange,
}: {
  value: string;
  gps: Gps | null;
  onChange: (value: string, gps: Gps | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typedGrid = !gps && value.trim() ? parseGridRef(value) : null;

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
      const grid = gpsToGrid(lat, lng);
      // Fill the box with the grid reference unless a place name is already typed.
      const text = value.trim() && !parseGridRef(value) ? value : formatGridRef(grid.easting, grid.northing);
      onChange(text, { lat, lng, accuracy });
    } catch (e) {
      setError(positionErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const gpsGrid = gps ? gpsToGrid(gps.lat, gps.lng) : null;

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm text-slate-700">
        Location
        <input
          type="text"
          required
          value={value}
          onChange={(e) => onChange(e.target.value, gps)}
          placeholder="Town, site address or grid ref (e.g. SE 2996 3334)"
          className={fieldClass}
        />
      </label>
      <button
        type="button"
        onClick={() => void useMyLocation()}
        disabled={busy}
        className="self-start rounded-md border-2 border-aqua px-3 py-1.5 text-sm font-semibold text-aqua disabled:opacity-50"
      >
        {busy ? "Getting your location…" : gps ? "📍 Update to my location" : "📍 Use my location"}
      </button>
      {gps && gpsGrid && (
        <p className="text-xs text-slate-600">
          ✓ Site pinned at <strong>{formatGridRef(gpsGrid.easting, gpsGrid.northing)}</strong> (±{gps.accuracy} m).
          It’ll go on the site map.{" "}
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
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
