"use client";

// Small form building blocks shared by the visit screens.

import { useLayoutEffect, useRef, type ReactNode } from "react";

export const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base focus:border-aqua focus:outline-none focus:ring-1 focus:ring-aqua";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
      {label}
      {children}
    </label>
  );
}

export function Card({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

// A textarea that grows to fit what's typed, so long notes don't need
// scrolling inside a tiny box.
export function AutoTextarea({
  minRows = 3,
  className = inputClass,
  textareaRef,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  minRows?: number;
  textareaRef?: React.MutableRefObject<HTMLTextAreaElement | null>;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [props.value]);
  return (
    <textarea
      ref={(el) => {
        ref.current = el;
        if (textareaRef) textareaRef.current = el;
      }}
      rows={minRows}
      className={`${className} resize-none overflow-hidden`}
      {...props}
    />
  );
}

const BULLET_RE = /^(\s*)• /;

// A note box with a bullet-point button. Enter on a bullet line starts the
// next bullet; Enter on an empty bullet ends the list.
export function NoteBox({
  value,
  onValueChange,
  minRows,
  id,
  placeholder,
  side,
}: {
  value: string;
  onValueChange: (text: string) => void;
  minRows?: number;
  id?: string;
  placeholder?: string;
  side?: ReactNode;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const currentValue = () => value;

  // Updates the box straight away (so fast typing isn't lost), then tells
  // the form.
  function setAndPlace(text: string, caret: number) {
    const el = ref.current;
    if (el) {
      el.value = text;
      el.focus();
      el.setSelectionRange(caret, caret);
    }
    onValueChange(text);
  }

  // Adds or removes "• " at the start of each line in the selection.
  function toggleBullets() {
    const el = ref.current;
    const value = el?.value ?? currentValue();
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const nextBreak = value.indexOf("\n", end);
    const lineEnd = nextBreak === -1 ? value.length : nextBreak;
    const lines = value.slice(lineStart, lineEnd).split("\n");
    const allBullets = lines.every((l) => BULLET_RE.test(l));
    const changed = lines.map((l) => (allBullets ? l.replace(BULLET_RE, "$1") : BULLET_RE.test(l) ? l : `• ${l}`));
    const block = changed.join("\n");
    const text = value.slice(0, lineStart) + block + value.slice(lineEnd);
    setAndPlace(text, lineStart + block.length);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    const value = el.value;
    const pos = el.selectionStart;
    if (pos !== el.selectionEnd) return;
    const lineStart = value.lastIndexOf("\n", pos - 1) + 1;
    const line = value.slice(lineStart, pos);
    const m = BULLET_RE.exec(line);
    if (!m) return;
    e.preventDefault();
    if (line.trim() === "•") {
      // Empty bullet: end the list.
      setAndPlace(value.slice(0, lineStart) + value.slice(pos), lineStart);
    } else {
      const insert = `\n${m[1]}• `;
      setAndPlace(value.slice(0, pos) + insert + value.slice(pos), pos + insert.length);
    }
  }

  return (
    <div className="flex items-start gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <AutoTextarea
          id={id}
          textareaRef={ref}
          minRows={minRows}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggleBullets}
          className="w-fit rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
        >
          • Bullet points
        </button>
      </div>
      {side}
    </div>
  );
}
