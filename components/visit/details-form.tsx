"use client";

import { useRef, useState } from "react";
import {
  GROUND_OPTIONS,
  NOTE_SECTIONS,
  VISIT_PURPOSES,
  WEATHER_OPTIONS,
  joinConditions,
  splitConditions,
  noteText,
  type Action,
  type NoteKey,
  type NoteSection,
  type VisitDetails,
} from "@/lib/site-notes";
import { appendDictation, useDictation } from "@/lib/use-dictation";
import { AutoTextarea, Card, Field, NoteBox, inputClass } from "./fields";

const OTHER = "__other__";

type Props = {
  value: VisitDetails;
  onChange: (next: VisitDetails) => void;
  // Someone else's visit: shown for reference, not editable.
  readOnly?: boolean;
};

// Date, times, purpose, attendees and weather.
export function VisitInfoForm({ value, onChange, readOnly = false }: Props) {
  const set = <K extends keyof VisitDetails>(key: K, v: VisitDetails[K]) => onChange({ ...value, [key]: v });

  return (
    <Card title="Visit details">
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

        <ConditionsFields value={value.weather} onChange={(v) => set("weather", v)} />
      </fieldset>
    </Card>
  );
}

// Quick notes, notes under the standard headings, and actions.
export function NotesForm({ value, onChange, readOnly = false }: Props) {
  const set = <K extends keyof VisitDetails>(key: K, v: VisitDetails[K]) => onChange({ ...value, [key]: v });

  const dictation = useDictation();
  // Sections with notes start open; after that the user controls them.
  const [openKeys, setOpenKeys] = useState<Set<string>>(
    () => new Set(value.notes.filter((n) => n.text.trim() && n.key !== "general").map((n) => n.key))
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

  const dictateInto = (key: NoteKey) => (cur: VisitDetails, spoken: string) => ({
    ...cur,
    notes: setNote(key, appendDictation(noteText(cur.notes, key), spoken), cur.notes),
  });

  const micFor = (id: string, key: NoteKey, big = false) =>
    dictation.supported && !readOnly ? (
      <MicButton big={big} active={dictation.activeId === id} onClick={() => toggleMic(id, dictateInto(key))} />
    ) : null;

  const listeningLine = (id: string) =>
    dictation.activeId === id ? (
      <p className="text-sm text-red-600" aria-live="polite">
        ● Listening… {dictation.interim && <span className="text-slate-500">{dictation.interim}</span>}
      </p>
    ) : null;

  const quick = noteText(value.notes, "general");
  const headings = NOTE_SECTIONS.filter((s) => s.key !== "general");
  const filled = headings.filter((s) => noteText(value.notes, s.key).trim()).length;

  return (
    <>
      <Card title="Quick notes">
        <fieldset disabled={readOnly} className="contents">
          <p className="-mt-2 text-sm text-slate-600">
            {readOnly
              ? "General observations from the visit."
              : dictation.supported
                ? "Tap 🎤 and talk as you walk round. Goes in the report as “General observations”."
                : "Type, or use your keyboard’s 🎤 to talk. Goes in the report as “General observations”."}
          </p>
          {dictation.error && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-800">{dictation.error}</p>}
          <NoteBox
            id="note-general"
            minRows={4}
            placeholder="e.g. Contractor backfilling trench at chamber 3. Barriers missing on north side…"
            value={quick}
            onValueChange={(t) => set("notes", setNote("general", t))}
            side={micFor("note-general", "general", true)}
          />
          {listeningLine("note-general")}
        </fieldset>
      </Card>

      <Card
        title="Notes by heading"
        right={<span className="text-xs text-slate-500">{filled} of {headings.length} filled in</span>}
      >
        <fieldset disabled={readOnly} className="contents">
          <div className="flex flex-col gap-2">
            {headings.map((section) => {
              const text = noteText(value.notes, section.key);
              const id = `note-${section.key}`;
              const listening = dictation.activeId === id;
              const open = openKeys.has(section.key) || listening;
              const firstLine = text.trim().split("\n")[0].replace(/^•\s*/, "");
              return (
                <details
                  key={section.key}
                  open={open}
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
                  className={`group rounded-md border bg-white open:border-aqua/40 ${
                    text.trim() ? "border-aqua-green/60" : "border-slate-200"
                  }`}
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5">
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-sm font-medium text-slate-800">
                        {text.trim() ? (
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-aqua-green text-xs text-white" aria-label="Has notes">
                            ✓
                          </span>
                        ) : (
                          <span className="h-5 w-5 shrink-0 rounded-full border-2 border-slate-200" aria-hidden="true" />
                        )}
                        {section.heading}
                      </span>
                      {!open && firstLine && (
                        <span className="mt-0.5 block truncate pl-7 text-xs text-slate-500" data-testid={`preview-${section.key}`}>
                          {firstLine}
                        </span>
                      )}
                    </span>
                    <span className="text-slate-400 transition group-open:rotate-180">▾</span>
                  </summary>
                  <div className="flex flex-col gap-2 px-3 pb-3">
                    <NoteBox
                      id={id}
                      placeholder={section.hint}
                      value={text}
                      onValueChange={(t) => set("notes", setNote(section.key, t))}
                      side={micFor(id, section.key)}
                    />
                    {listeningLine(id)}
                  </div>
                </details>
              );
            })}

            {value.general_notes && (
              <Field label="General notes (from before headings were added)">
                <AutoTextarea
                  minRows={4}
                  value={value.general_notes}
                  onChange={(e) => set("general_notes", e.target.value)}
                />
              </Field>
            )}
          </div>
        </fieldset>
      </Card>

      <Card title="Actions">
        <fieldset disabled={readOnly} className="contents">
          <ActionsEditor actions={value.actions} onChange={(actions) => set("actions", actions)} readOnly={readOnly} />
        </fieldset>
      </Card>
    </>
  );
}

function MicButton({ active, onClick, big = false }: { active: boolean; onClick: () => void; big?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={active ? "Stop dictation" : "Dictate"}
      aria-pressed={active}
      className={`flex ${big ? "h-14 w-14 text-2xl" : "h-11 w-11 text-lg"} shrink-0 items-center justify-center rounded-full ${
        active ? "animate-pulse bg-red-600 text-white" : "border border-slate-300 bg-white"
      }`}
    >
      {active ? "■" : "🎤"}
    </button>
  );
}

// A dropdown with an "Other" option that reveals a text box.
function SelectWithOther({
  label,
  options,
  value,
  onChange,
  otherPlaceholder,
}: {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (v: string) => void;
  otherPlaceholder: string;
}) {
  const isListed = options.includes(value);
  const [otherChosen, setOtherChosen] = useState(!!value && !isListed);
  const selectValue = isListed ? value : otherChosen ? OTHER : "";
  return (
    <Field label={label}>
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
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
        <option value={OTHER}>Other…</option>
      </select>
      {selectValue === OTHER && (
        <input
          type="text"
          placeholder={otherPlaceholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} mt-2`}
        />
      )}
    </Field>
  );
}

function ConditionsFields({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { weather, ground } = splitConditions(value);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <SelectWithOther
        label="Weather"
        options={WEATHER_OPTIONS}
        value={weather}
        onChange={(w) => onChange(joinConditions(w, ground))}
        otherPlaceholder="Describe the weather"
      />
      <SelectWithOther
        label="Ground conditions"
        options={GROUND_OPTIONS}
        value={ground}
        onChange={(g) => onChange(joinConditions(weather, g))}
        otherPlaceholder="Describe the ground conditions"
      />
    </div>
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
      {actions.length === 0 && <p className="text-sm text-slate-500">No actions yet.</p>}
      {actions.map((action, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-md border border-slate-200 p-3">
          <div className="flex items-start gap-2">
            <span className="pt-2 text-sm font-medium text-slate-500">{i + 1}.</span>
            <AutoTextarea
              minRows={2}
              placeholder="What needs doing"
              value={action.description}
              onChange={(e) => update(i, { description: e.target.value })}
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
