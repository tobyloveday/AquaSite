"use client";

import { useEffect, useRef, useState } from "react";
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
import { AQUA_STAFF, joinAttendees, splitAttendees } from "@/lib/staff";
import { AutoTextarea, Card, Field, NoteBox, inputClass } from "./fields";

const OTHER = "__other__";

type Props = {
  value: VisitDetails;
  onChange: (next: VisitDetails) => void;
  // Someone else's visit: shown for reference, not editable.
  readOnly?: boolean;
};

// Date, times, purpose, attendees and weather.
export function VisitInfoForm({
  value,
  onChange,
  readOnly = false,
  visitId,
  autoWeather = false,
}: Props & {
  // Lets the weather be looked up from the Met Office for this visit's site.
  visitId?: string;
  // Fill in the weather straight away (a new visit with none set yet).
  autoWeather?: boolean;
}) {
  const set = <K extends keyof VisitDetails>(key: K, v: VisitDetails[K]) => onChange({ ...value, [key]: v });
  // Latest value, for when the weather lookup comes back.
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  // What the Met Office filled in, so it can be shown as such.
  const [filled, setFilled] = useState<Filled | null>(null);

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

        <AttendeesField value={value.attendees} onChange={(v) => set("attendees", v)} readOnly={readOnly} />

        <ConditionsFields
          value={value.weather}
          onChange={(v) => set("weather", v)}
          filled={filled}
          metOffice={
            visitId && !readOnly ? (
              <MetOfficeWeather
                visitId={visitId}
                auto={autoWeather}
                filled={!!filled}
                onWeather={(w, mode) => {
                  const { value: cur, onChange: change } = latest.current;
                  const now = splitConditions(cur.weather);
                  // Filling on its own only fills what's blank; the button replaces both.
                  const weather = mode === "replace" || !now.weather ? w.option : now.weather;
                  const ground = mode === "replace" || !now.ground ? w.ground : now.ground;
                  setFilled({ weather: weather === w.option ? w.option : undefined, ground: ground === w.ground ? w.ground : undefined });
                  change({ ...cur, weather: joinConditions(weather, ground) });
                }}
              />
            ) : null
          }
        />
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
            active={dictation.activeId === "note-general"}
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
                      active={dictation.activeId === id}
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
          <ActionsEditor
            actions={value.actions}
            onChange={(actions) => set("actions", actions)}
            readOnly={readOnly}
            activeIndex={dictation.activeId?.startsWith("action-") ? Number(dictation.activeId.slice(7)) : null}
            micFor={(i) =>
              dictation.supported && !readOnly ? (
                <MicButton
                  active={dictation.activeId === `action-${i}`}
                  onClick={() =>
                    toggleMic(`action-${i}`, (cur, spoken) => ({
                      ...cur,
                      actions: cur.actions.map((a, idx) =>
                        idx === i ? { ...a, description: appendDictation(a.description, spoken) } : a
                      ),
                    }))
                  }
                />
              ) : null
            }
            listening={(i) => listeningLine(`action-${i}`)}
          />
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

type SiteWeather = { option: string; ground: string; summary: string; time: string };
type Filled = { weather?: string; ground?: string };

// Looks up the weather at the site from the Met Office and fills in the
// weather and ground conditions.
function MetOfficeWeather({
  visitId,
  auto,
  filled,
  onWeather,
}: {
  visitId: string;
  auto: boolean;
  filled: boolean;
  onWeather: (w: SiteWeather, mode: "blanks" | "replace") => void;
}) {
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "done"; weather: SiteWeather }
    | { kind: "error"; message: string; code?: string }
  >({ kind: "idle" });
  const tried = useRef(false);

  const lookUp = async (mode: "blanks" | "replace") => {
    setState({ kind: "loading" });
    try {
      const res = await fetch(`/api/visits/${visitId}/weather`, { signal: AbortSignal.timeout(12000) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setState({ kind: "error", message: data.error || "Weather lookup failed.", code: data.code });
        return;
      }
      setState({ kind: "done", weather: data.weather });
      onWeather(data.weather, mode);
    } catch {
      setState({ kind: "error", message: "No signal: pick the weather by hand." });
    }
  };

  useEffect(() => {
    if (auto && !tried.current && navigator.onLine) {
      tried.current = true;
      void lookUp("blanks");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  // Not set up yet: say nothing rather than show a button that can't work.
  if (state.kind === "error" && state.code === "no_key") return null;

  const at = (iso: string) =>
    new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  const done = state.kind === "done" && filled;

  return (
    <div
      className={`flex flex-col gap-2 rounded-md border p-3 text-sm ${
        done ? "border-aqua-green/50 bg-aqua-green/10" : "border-aqua/20 bg-aqua-light/30"
      }`}
      data-testid="met-office"
      aria-live="polite"
    >
      {state.kind === "done" && (
        <>
          <p className="font-semibold text-aqua">
            {done ? "✓ Filled in from the Met Office" : "Met Office forecast"}
            <span className="font-normal text-slate-600"> · site forecast for {at(state.weather.time)}</span>
          </p>
          <p className="text-slate-700">{state.weather.summary}</p>
          <p className="text-xs text-slate-500">Ground conditions are a best guess from the weather. Check on site.</p>
        </>
      )}
      {state.kind === "idle" && (
        <p className="text-slate-600">Fill in the weather and ground conditions from the Met Office forecast for this site.</p>
      )}
      {state.kind === "error" && <p className="text-slate-600">{state.message}</p>}
      {!(state.kind === "error" && state.code === "no_location") && (
        <button
          type="button"
          onClick={() => void lookUp("replace")}
          disabled={state.kind === "loading"}
          className="self-start rounded-md border border-aqua/40 bg-white px-3 py-2 font-medium text-aqua disabled:opacity-50"
        >
          {state.kind === "loading"
            ? "Checking the Met Office…"
            : state.kind === "done"
              ? "↻ Check Met Office again"
              : "☁️ Fill from Met Office"}
        </button>
      )}
    </div>
  );
}

// Attendees as a list: Aqua staff picked from a dropdown, anyone else typed.
function AttendeesField({
  value,
  onChange,
  readOnly,
}: {
  value: string;
  onChange: (v: string) => void;
  readOnly: boolean;
}) {
  const names = splitAttendees(value);
  const [other, setOther] = useState("");
  const has = (n: string) => names.some((x) => x.toLowerCase() === n.toLowerCase());
  const add = (n: string) => {
    const name = n.trim();
    if (name && !has(name)) onChange(joinAttendees([...names, name]));
  };
  const remove = (i: number) => onChange(joinAttendees(names.filter((_, idx) => idx !== i)));
  const staffLeft = AQUA_STAFF.filter((n) => !has(n));

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium text-slate-700">Attendees</p>
      {names.length === 0 ? (
        <p className="text-sm text-slate-500">No attendees yet.</p>
      ) : (
        <ul className="flex flex-wrap gap-2" data-testid="attendees">
          {names.map((n, i) => (
            <li
              key={`${n}-${i}`}
              className={`flex items-center gap-1 rounded-full py-1 pl-3 text-sm ${readOnly ? "pr-3" : "pr-1"} ${
                (AQUA_STAFF as readonly string[]).includes(n) ? "bg-aqua/10 text-aqua" : "bg-slate-100 text-slate-800"
              }`}
            >
              {n}
              {!readOnly && (
                <button
                  type="button"
                  aria-label={`Remove ${n}`}
                  onClick={() => remove(i)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-slate-500 hover:bg-white"
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!readOnly && (
        <>
          <select
            aria-label="Add Aqua staff"
            value=""
            onChange={(e) => add(e.target.value)}
            className={inputClass}
          >
            <option value="">+ Add Aqua Consultants staff…</option>
            {staffLeft.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <input
              type="text"
              aria-label="Add someone else"
              placeholder="Someone else, e.g. J. Smith (PC site manager)"
              value={other}
              onChange={(e) => setOther(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add(other);
                  setOther("");
                }
              }}
              className={`${inputClass} min-w-0 flex-1`}
            />
            <button
              type="button"
              onClick={() => {
                add(other);
                setOther("");
              }}
              disabled={!other.trim()}
              className="shrink-0 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-40"
            >
              Add
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// A dropdown with an "Other" option that reveals a text box.
function SelectWithOther({
  label,
  options,
  value,
  onChange,
  otherPlaceholder,
  fromMetOffice = false,
}: {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (v: string) => void;
  otherPlaceholder: string;
  // Filled in by the Met Office lookup and not changed since.
  fromMetOffice?: boolean;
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
        className={`${inputClass} ${fromMetOffice ? "border-aqua-green bg-aqua-green/10 ring-1 ring-aqua-green" : ""}`}
      >
        <option value="">Select…</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
        <option value={OTHER}>Other…</option>
      </select>
      {fromMetOffice && (
        <span className="mt-1 block text-xs font-medium text-aqua" data-testid="from-met-office">
          ✓ From the Met Office
        </span>
      )}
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

function ConditionsFields({
  value,
  onChange,
  filled,
  metOffice,
}: {
  value: string;
  onChange: (v: string) => void;
  filled?: Filled | null;
  metOffice?: React.ReactNode;
}) {
  const { weather, ground } = splitConditions(value);
  return (
    <div className="flex flex-col gap-3">
      <SelectWithOther
        label="Weather"
        options={WEATHER_OPTIONS}
        value={weather}
        onChange={(w) => onChange(joinConditions(w, ground))}
        otherPlaceholder="Describe the weather"
        fromMetOffice={!!weather && filled?.weather === weather}
      />
      {metOffice}
      <SelectWithOther
        label="Ground conditions"
        options={GROUND_OPTIONS}
        value={ground}
        onChange={(g) => onChange(joinConditions(weather, g))}
        otherPlaceholder="Describe the ground conditions"
        fromMetOffice={!!ground && filled?.ground === ground}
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
  micFor,
  activeIndex,
  listening,
}: {
  actions: Action[];
  onChange: (a: Action[]) => void;
  readOnly: boolean;
  micFor: (i: number) => React.ReactNode;
  activeIndex: number | null;
  listening: (i: number) => React.ReactNode;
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
              active={activeIndex === i}
            />
            {micFor(i)}
          </div>
          <div className="pl-5">{listening(i)}</div>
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
