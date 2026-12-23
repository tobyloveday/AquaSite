"use client";

import {
  DIMENSION_UNITS,
  UNIT_LABELS,
  formatUkDateTime,
  photoUrl,
  type Dimension,
  type DimensionUnit,
  type VisitPhoto,
} from "@/lib/site-notes";
import { AutoTextarea, inputClass } from "./fields";

export type PhotoDraft = { notes: string; dimensions: Dimension[]; transcript: string };

const WORDING = {
  photo: { label: "Photo", alt: "Site photo", describe: "What does this photo show?" },
  sketch: { label: "Sketch", alt: "Sketch", describe: "What does this sketch show?" },
  paper: { label: "Page", alt: "Paper notes", describe: "Optional: what are these notes about?" },
} as const;

type Props = {
  index: number;
  photo: VisitPhoto;
  draft: PhotoDraft;
  onChange: (next: PhotoDraft) => void;
  onMarkup: () => void;
  // Shown under the picture (the typed-up text for paper notes).
  extra?: React.ReactNode;
  // Someone else's visit: shown for reference, not editable.
  readOnly?: boolean;
};

export function PhotoCard({
  index,
  photo,
  draft,
  onChange,
  onMarkup,
  extra,
  readOnly = false,
}: Props) {
  const words = WORDING[photo.kind];
  const isPaper = photo.kind === "paper";
  const updateDim = (i: number, patch: Partial<Dimension>) =>
    onChange({
      ...draft,
      dimensions: draft.dimensions.map((d, idx) => (idx === i ? { ...d, ...patch } : d)),
    });

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold text-slate-900">
          {words.label} {index + 1}
        </span>
        <span className="text-slate-500">{formatUkDateTime(photo.captured_at)}</span>
      </div>

      <a href={photoUrl(photo)} target="_blank" rel="noreferrer">
        <img
          src={photoUrl(photo)}
          alt={draft.notes || `${words.alt} ${index + 1}`}
          loading="lazy"
          className="max-h-80 w-full rounded-md bg-slate-100 object-contain"
        />
      </a>

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          {photo.latitude != null && photo.longitude != null
            ? `📍 ${photo.latitude.toFixed(5)}, ${photo.longitude.toFixed(5)}`
            : "No location"}
          {photo.markup.length > 0 && (
            <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 font-medium text-red-700">Marked up</span>
          )}
        </p>
        {!readOnly && !isPaper && (
          <button
            type="button"
            onClick={onMarkup}
            className="shrink-0 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
          >
            ✏️ {photo.markup.length > 0 ? "Edit markup" : "Mark up"}
          </button>
        )}
      </div>

      {extra}

      <fieldset disabled={readOnly} className="contents">
      <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
        Description
        <AutoTextarea
          minRows={isPaper ? 1 : 2}
          placeholder={words.describe}
          value={draft.notes}
          onChange={(e) => onChange({ ...draft, notes: e.target.value })}
        />
      </label>

      {!isPaper && (
      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-slate-700">Dimensions</p>
        {draft.dimensions.map((d, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_5rem_2rem] items-center gap-2 rounded-md bg-slate-50 p-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_5rem_2rem]">
            <input
              type="text"
              placeholder="e.g. Chamber depth"
              value={d.label}
              onChange={(e) => updateDim(i, { label: e.target.value })}
              className={`${inputClass} col-span-3 sm:col-span-1`}
            />
            <input
              type="text"
              inputMode="decimal"
              placeholder="Value"
              value={d.value}
              onChange={(e) => updateDim(i, { value: e.target.value })}
              className={inputClass}
            />
            <select
              value={d.unit}
              aria-label="Unit"
              onChange={(e) => updateDim(i, { unit: e.target.value as DimensionUnit })}
              className={`${inputClass} px-1`}
            >
              {DIMENSION_UNITS.map((u) => (
                <option key={u} value={u}>
                  {UNIT_LABELS[u]}
                </option>
              ))}
            </select>
            {!readOnly && (
              <button
                type="button"
                aria-label="Remove dimension"
                onClick={() =>
                  onChange({ ...draft, dimensions: draft.dimensions.filter((_, idx) => idx !== i) })
                }
                className="rounded-md py-2 text-sm text-red-600"
              >
                ✕
              </button>
            )}
          </div>
        ))}
        {readOnly && draft.dimensions.length === 0 && <p className="text-sm text-slate-500">None</p>}
        {!readOnly && (
          <button
            type="button"
            onClick={() =>
              onChange({ ...draft, dimensions: [...draft.dimensions, { label: "", value: "", unit: "m" }] })
            }
            className="w-fit rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
          >
            + Add dimension
          </button>
        )}
      </div>
      )}
      </fieldset>
    </li>
  );
}
