"use client";

import {
  DIMENSION_UNITS,
  UNIT_LABELS,
  formatUkDateTime,
  type Dimension,
  type DimensionUnit,
  type VisitPhoto,
} from "@/lib/site-notes";
import { SaveButton, inputClass } from "./fields";

export type PhotoDraft = { notes: string; dimensions: Dimension[] };

type Props = {
  index: number;
  photo: VisitPhoto;
  draft: PhotoDraft;
  dirty: boolean;
  saving: boolean;
  onChange: (next: PhotoDraft) => void;
  onSave: () => void;
};

export function PhotoCard({ index, photo, draft, dirty, saving, onChange, onSave }: Props) {
  const updateDim = (i: number, patch: Partial<Dimension>) =>
    onChange({
      ...draft,
      dimensions: draft.dimensions.map((d, idx) => (idx === i ? { ...d, ...patch } : d)),
    });

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold text-slate-900">Photo {index + 1}</span>
        <span className="text-slate-500">{formatUkDateTime(photo.captured_at)}</span>
      </div>

      <a href={`/api/photos/${photo.id}`} target="_blank" rel="noreferrer">
        <img
          src={`/api/photos/${photo.id}`}
          alt={draft.notes || `Site photo ${index + 1}`}
          loading="lazy"
          className="max-h-80 w-full rounded-md bg-slate-100 object-contain"
        />
      </a>

      {photo.latitude != null && photo.longitude != null && (
        <p className="text-xs text-slate-500">
          📍 {photo.latitude.toFixed(5)}, {photo.longitude.toFixed(5)}
        </p>
      )}

      <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
        Description
        <textarea
          rows={3}
          placeholder="What does this photo show?"
          value={draft.notes}
          onChange={(e) => onChange({ ...draft, notes: e.target.value })}
          className={inputClass}
        />
      </label>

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
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            onChange({ ...draft, dimensions: [...draft.dimensions, { label: "", value: "", unit: "m" }] })
          }
          className="w-fit rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
        >
          + Add dimension
        </button>
      </div>

      <div className="flex justify-end">
        <SaveButton dirty={dirty} saving={saving} onClick={onSave} />
      </div>
    </li>
  );
}
