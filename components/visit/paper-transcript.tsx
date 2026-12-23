"use client";

import { useEffect, useRef, useState } from "react";
import { AutoTextarea } from "./fields";

// The typed-up text of a page of handwritten notes. The handwriting is read
// automatically the first time the page is shown; the text can then be
// checked and corrected like any other note.
export function PaperTranscript({
  photoId,
  value,
  onChange,
  onTranscribed,
  readOnly,
  offline,
}: {
  photoId: string;
  value: string;
  onChange: (text: string) => void;
  onTranscribed: (text: string) => void;
  readOnly: boolean;
  offline: boolean;
}) {
  const [state, setState] = useState<"idle" | "reading" | "unavailable">("idle");
  const [error, setError] = useState<string | null>(null);
  const tried = useRef(false);

  async function read() {
    if (value.trim() && !confirm("Read the handwriting again? This replaces the typed-up text below.")) return;
    setState("reading");
    setError(null);
    try {
      const res = await fetch(`/api/photos/${photoId}/transcribe`, {
        method: "POST",
        signal: AbortSignal.timeout(90000),
      });
      const data = (await res.json().catch(() => ({}))) as { transcript?: string; error?: string; code?: string };
      if (res.ok && typeof data.transcript === "string") {
        onTranscribed(data.transcript);
        setState("idle");
        return;
      }
      if (data.code === "no_ai") {
        setState("unavailable");
        return;
      }
      setError(data.error ?? "Couldn’t read the notes just now. Please try again.");
    } catch {
      setError("Couldn’t read the notes: check your signal and try again.");
    }
    setState("idle");
  }

  // First time a page with no text is shown: read it straight away.
  useEffect(() => {
    if (!tried.current && !readOnly && !offline && !value.trim()) {
      tried.current = true;
      void read();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readOnly, offline]);

  return (
    <div className="flex flex-col gap-2 rounded-md border border-aqua/20 bg-aqua-light/20 p-3" data-testid="paper-transcript">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-aqua">Typed-up notes</p>
        {!readOnly && state !== "unavailable" && (
          <button
            type="button"
            onClick={() => void read()}
            disabled={state === "reading" || offline}
            className="shrink-0 rounded-md border border-aqua/40 bg-white px-3 py-1.5 text-sm font-medium text-aqua disabled:opacity-50"
          >
            {state === "reading" ? "Reading…" : value.trim() ? "↻ Read again" : "✍️ Read handwriting"}
          </button>
        )}
      </div>
      {state === "reading" && (
        <p className="text-sm text-slate-600" aria-live="polite">
          Reading the handwriting… this can take up to a minute.
        </p>
      )}
      {state === "unavailable" && (
        <p className="text-sm text-slate-600">Reading handwriting isn’t switched on yet. Type the notes below instead.</p>
      )}
      {offline && !value.trim() && !readOnly && (
        <p className="text-sm text-slate-600">No signal: the handwriting is read once you’re back in signal.</p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <AutoTextarea
        minRows={4}
        placeholder={readOnly ? "Not typed up." : "The typed-up notes appear here. Check them and correct anything misread."}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        readOnly={readOnly}
        aria-label="Typed-up notes"
      />
      {value.trim() && !readOnly && (
        <p className="text-xs text-slate-500">Read by computer: check it against the page before you rely on it.</p>
      )}
    </div>
  );
}
