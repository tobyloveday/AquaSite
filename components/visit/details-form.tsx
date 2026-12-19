"use client";

import { useRef, useState } from "react";
import {
  NOTE_SECTIONS,
  VISIT_PURPOSES,
  noteText,
  type Action,
  type NoteKey,
  type NoteSection,
  type VisitDetails,
} from "@/lib/site-notes";
import { appendDictation, useDictation } from "@/lib/use-dictation";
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

const OTHER = "__other__";

type Props = {
  value: VisitDetails;
  onChange: (next: VisitDetails) => void;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  // Someone else's visit: shown for reference, not editable.
  readOnly?: boolean;
};

export function DetailsForm({ value, onChange, dirty, saving, onSave, readOnly = false }: Props) {
  const set = <K extends keyof VisitDetails>(key: K, v: VisitDetails[K]) =>
    onChange({ ...value, [key]: v });

  const dictation = useDictation();
  // Sections with notes start open; after that the user controls them.
  const [openKeys, setOpenKeys] = useState<Set<string>>(
    () => new Set(value.notes.filter((n) => n.text.trim()).map((n) => n.key))
  );

  const setNote = (key: NoteKey, text: string, base: NoteSection[] = value.notes) => {
    const others = base.filter((n) => n.key !== key);
    return text ? [...others, { key, text }] : others;
  };

  // Dictated phrases arrive asynchronously, so apply them to the latest value.
  const latest = useRef(value);
  latest.current = value;

  function toggleMic(id: string, apply: (current: VisitDetails, text: string) => VisitDetails) {
    if (dictation.activeId === id) {
      dictation.stop();
      return;
    }
    dictation.start(id, (text) => {
      const next = apply(latest.current, text);
      latest.current = next;
      onChange(next);
    });
  }

  const micFor = (id: string, apply: (current: VisitDetails, text: string) => VisitDetails) =>
    dictation.supported && !readOnly ? (
      <MicButton active={dictation.activeId === id} onClick={() => toggleMic(id, apply)} />
    ) : null;

  return (
    <Card
      title="Visit details"
      right={readOnly ? undefined : <SaveButton dirty={dirty} saving={saving} onClick={onSave} />}
    >
      <fieldset disabled={readOnly} className="contents">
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

      <PurposeField value={value.purpose} onChange={(v) => set("purpose", v)} />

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

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-slate-800">Site notes</p>
          {!readOnly && (
            <p className="text-xs text-slate-500">
              {dictation.supported ? "Tap 🎤 to speak your notes" : "Use your keyboard’s 🎤 to dictate"}
            </p>
          )}
        </div>
        {dictation.error && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-800">{dictation.error}</p>}

        {NOTE_SECTIONS.map((section) => {
          const text = noteText(value.notes, section.key);
          const id = `note-${section.key}`;
          const listening = dictation.activeId === id;
          return (
            <details
              key={section.key}
              open={openKeys.has(section.key) || listening}
              onToggle={(e) => {
                const isOpen = (e.currentTarget as HTMLDetailsElement).open;
                setOpenKeys((prev) => {
                  if (prev.has(section.key) === isOpen) return prev;
                  const next = new Set(prev);
                  if (isOpen) next.add(section.key);
                  else next.delete(section.key);
                  return next;
                });
              }}
              className="group rounded-md border border-slate-200 bg-white open:border-aqua/40"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5">
                <span className="text-sm font-medium text-slate-800">
                  {section.heading}
                  {text && <span className="ml-2 text-xs font-normal text-aqua-green">✓</span>}
                </span>
                <span className="text-slate-400 transition group-open:rotate-180">▾</span>
              </summary>
              <div className="flex flex-col gap-2 px-3 pb-3">
                <div className="flex items-start gap-2">
                  <textarea
                    id={id}
                    rows={3}
                    placeholder={section.hint}
                    value={text}
                    onChange={(e) => set("notes", setNote(section.key, e.target.value))}
                    className={inputClass}
                  />
                  {micFor(id, (cur, spoken) => ({
                    ...cur,
                    notes: setNote(section.key, appendDictation(noteText(cur.notes, section.key), spoken), cur.notes),
                  }))}
                </div>
                {listening && (
                  <p className="text-sm text-red-600" aria-live="polite">
                    ● Listening… {dictation.interim && <span className="text-slate-500">{dictation.interim}</span>}
                  </p>
                )}
              </div>
            </details>
          );
        })}

        {value.general_notes && (
          <Field label="General notes (from before headings were added)">
            <textarea
              rows={4}
              value={value.general_notes}
              onChange={(e) => set("general_notes", e.target.value)}
              className={inputClass}
            />
          </Field>
        )}
      </div>

      <ActionsEditor actions={value.actions} onChange={(actions) => set("actions", actions)} readOnly={readOnly} />
      </fieldset>

      {!readOnly && (
        <div className="flex justify-end">
          <SaveButton dirty={dirty} saving={saving} onClick={onSave} label="Save details" />
        </div>
      )}
    </Card>
  );
}

function MicButton({ active, onClick }: { active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={active ? "Stop dictation" : "Dictate"}
      aria-pressed={active}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg ${
        active ? "animate-pulse bg-red-600 text-white" : "border border-slate-300 bg-white"
      }`}
    >
      {active ? "■" : "🎤"}
    </button>
  );
}

function PurposeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const isListed = (VISIT_PURPOSES as readonly string[]).includes(value);
  const [otherChosen, setOtherChosen] = useState(!!value && !isListed);
  const selectValue = isListed ? value : otherChosen ? OTHER : "";

  return (
    <Field label="Purpose of visit">
      <select
        value={selectValue}
        onChange={(e) => {
          if (e.target.value === OTHER) {
            setOtherChosen(true);
            onChange(isListed ? "" : value);
          } else {
            setOtherChosen(false);
            onChange(e.target.value);
          }
        }}
        className={inputClass}
      >
        <option value="">Select…</option>
        {VISIT_PURPOSES.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
        <option value={OTHER}>Other (please specify)</option>
      </select>
      {selectValue === OTHER && (
        <input
          type="text"
          autoFocus
          placeholder="Describe the purpose of the visit"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} mt-2`}
        />
      )}
    </Field>
  );
}

function ActionsEditor({
  actions,
  onChange,
  readOnly,
}: {
  actions: Action[];
  onChange: (a: Action[]) => void;
  readOnly: boolean;
}) {
  const update = (i: number, patch: Partial<Action>) =>
    onChange(actions.map((a, idx) => (idx === i ? { ...a, ...patch } : a)));

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-slate-800">Actions</p>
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
            {!readOnly && (
              <button
                type="button"
                onClick={() => onChange(actions.filter((_, idx) => idx !== i))}
                className="rounded-md px-2 py-2 text-sm text-red-600"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      ))}
      {!readOnly && (
        <>
          <button
            type="button"
            onClick={() => onChange([...actions, { description: "", owner: "", due: "" }])}
            className="w-fit rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
          >
            + Add action
          </button>
          <p className="text-xs text-slate-500">Actions with no description are left out when saved.</p>
        </>
      )}
    </div>
  );
}
