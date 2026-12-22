"use client";

import { CLIENTS } from "@/lib/clients";

const OTHER = "__other__";
const fieldClass = "rounded-md border border-slate-300 bg-white px-3 py-2";

// Client dropdown, with "Other" opening a box to type a client not on the list.
// `value` is the client name itself; `other` says whether "Other" is chosen.
export function ClientField({
  value,
  other,
  onChange,
}: {
  value: string;
  other: boolean;
  onChange: (value: string, other: boolean) => void;
}) {
  const selected = other ? OTHER : CLIENTS.includes(value) ? value : "";
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm text-slate-700">
        Client
        <select
          required
          value={selected}
          onChange={(e) =>
            e.target.value === OTHER ? onChange("", true) : onChange(e.target.value, false)
          }
          className={fieldClass}
        >
          <option value="" disabled>
            Choose a client…
          </option>
          {CLIENTS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
          <option value={OTHER}>Other…</option>
        </select>
      </label>
      {other && (
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          Client name
          <input
            type="text"
            required
            autoFocus
            value={value}
            onChange={(e) => onChange(e.target.value, true)}
            placeholder="Type the client's name"
            className={fieldClass}
          />
        </label>
      )}
    </div>
  );
}

// Splits a saved client name into the dropdown's state.
export function clientState(saved: string): { client: string; other: boolean } {
  return { client: saved, other: saved !== "" && !CLIENTS.includes(saved) };
}
