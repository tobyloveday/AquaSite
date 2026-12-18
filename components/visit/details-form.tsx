"use client";

import type { Action, VisitDetails } from "@/lib/site-notes";
import { Card, Field, SaveButton, inputClass } from "./fields";

const WEATHER_SUGGESTIONS = [
  "Dry, sunny",
  "Dry, overcast",
  "Light rain",
  "Heavy rain",
  "Windy",
  "Frost / ice",
  "Snow",
  "Fog / poor visibility",
];

type Props = {
  value: VisitDetails;
  onChange: (next: VisitDetails) => void;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
};

export function DetailsForm({ value, onChange, dirty, saving, onSave }: Props) {
  const set = <K extends keyof VisitDetails>(key: K, v: VisitDetails[K]) =>
    onChange({ ...value, [key]: v });

  return (
    <Card title="Visit details" right={<SaveButton dirty={dirty} saving={saving} onClick={onSave} />}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Visit date">
          <input
            type="date"
            required
            value={value.visit_date}
            onChange={(e) => set("visit_date", e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Time on site">
          <input
            type="time"
            value={value.time_on}
            onChange={(e) => set("time_on", e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Time off site">
          <input
            type="time"
            value={value.time_off}
            onChange={(e) => set("time_off", e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>

      <Field label="Attendees">
        <input
          type="text"
          placeholder="e.g. J. Smith (PC site manager), A. Patel (client)"
          value={value.attendees}
          onChange={(e) => set("attendees", e.target.value)}
          className={inputClass}
        />
      </Field>

      <Field label="Weather / ground conditions">
        <input
          type="text"
          list="weather-suggestions"
          value={value.weather}
          onChange={(e) => set("weather", e.target.value)}
          className={inputClass}
        />
        <datalist id="weather-suggestions">
          {WEATHER_SUGGESTIONS.map((w) => (
            <option key={w} value={w} />
          ))}
        </datalist>
      </Field>

      <Field label="Purpose of visit">
        <input
          type="text"
          placeholder="e.g. Progress inspection, chamber installation"
          value={value.purpose}
          onChange={(e) => set("purpose", e.target.value)}
          className={inputClass}
        />
      </Field>

      <Field label="Site notes">
        <textarea
          rows={6}
          placeholder="Progress, observations, H&S, quality, programme…"
          value={value.general_notes}
          onChange={(e) => set("general_notes", e.target.value)}
          className={inputClass}
        />
      </Field>

      <ActionsEditor actions={value.actions} onChange={(actions) => set("actions", actions)} />

      <div className="flex justify-end">
        <SaveButton dirty={dirty} saving={saving} onClick={onSave} label="Save details" />
      </div>
    </Card>
  );
}

function ActionsEditor({ actions, onChange }: { actions: Action[]; onChange: (a: Action[]) => void }) {
  const update = (i: number, patch: Partial<Action>) =>
    onChange(actions.map((a, idx) => (idx === i ? { ...a, ...patch } : a)));

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium text-slate-700">Actions</p>
      {actions.length === 0 && <p className="text-sm text-slate-500">No actions yet.</p>}
      {actions.map((action, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-md border border-slate-200 p-3">
          <div className="flex items-start gap-2">
            <span className="pt-2 text-sm font-medium text-slate-500">{i + 1}.</span>
            <textarea
              rows={2}
              placeholder="What needs doing"
              value={action.description}
              onChange={(e) => update(i, { description: e.target.value })}
              className={inputClass}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-5">
            <input
              type="text"
              placeholder="Owner"
              value={action.owner}
              onChange={(e) => update(i, { owner: e.target.value })}
              className={`${inputClass} flex-1 basis-32`}
            />
            <input
              type="date"
              aria-label="Due date"
              value={action.due}
              onChange={(e) => update(i, { due: e.target.value })}
              className={`${inputClass} w-auto`}
            />
            <button
              type="button"
              onClick={() => onChange(actions.filter((_, idx) => idx !== i))}
              className="rounded-md px-2 py-2 text-sm text-red-600"
            >
              Remove
            </button>
          </div>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...actions, { description: "", owner: "", due: "" }])}
        className="w-fit rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
      >
        + Add action
      </button>
      <p className="text-xs text-slate-500">Actions with no description are left out when saved.</p>
    </div>
  );
}
