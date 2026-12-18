"use client";

// Voice dictation using the browser's built-in speech recognition (free, no
// account needed). Supported in Chrome on Android and Safari on iPhone; where
// it isn't, the phone keyboard's own microphone button still works.

import { useCallback, useEffect, useRef, useState } from "react";

type SpeechRecognitionResultLike = { isFinal: boolean; 0: { transcript: string } };
type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
};
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getRecognitionClass(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as
    | (new () => SpeechRecognitionLike)
    | null;
}

// Tidies a spoken phrase: capital first letter and a full stop at the end.
function sentence(text: string): string {
  const t = text.trim();
  if (!t) return "";
  const capped = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(capped) ? capped : `${capped}.`;
}

export function useDictation() {
  const [supported, setSupported] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => setSupported(getRecognitionClass() !== null), []);

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  // Starts listening for field `id`; each finished phrase is passed to onText.
  const start = useCallback((id: string, onText: (text: string) => void) => {
    const Recognition = getRecognitionClass();
    if (!Recognition) return;
    recRef.current?.stop();

    const rec = new Recognition();
    rec.lang = "en-GB";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let pending = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) onText(sentence(r[0].transcript));
        else pending += r[0].transcript;
      }
      setInterim(pending);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        setError("Microphone access was blocked. Allow it in your browser settings, or use the keyboard's mic button.");
      } else if (e.error !== "no-speech" && e.error !== "aborted") {
        setError("Voice input stopped. Tap the mic to try again.");
      }
    };
    rec.onend = () => {
      if (recRef.current === rec) {
        recRef.current = null;
        setActiveId(null);
        setInterim("");
      }
    };
    recRef.current = rec;
    setError(null);
    setInterim("");
    setActiveId(id);
    try {
      rec.start();
    } catch {
      setActiveId(null);
      setError("Couldn't start voice input. Tap the mic to try again.");
    }
  }, []);

  useEffect(() => () => recRef.current?.stop(), []);

  return { supported, activeId, interim, error, start, stop };
}

// Appends dictated text to existing text with sensible spacing.
export function appendDictation(existing: string, addition: string): string {
  if (!addition) return existing;
  if (!existing.trim()) return addition;
  return /\n$/.test(existing) ? existing + addition : `${existing.replace(/\s+$/, "")} ${addition}`;
}
