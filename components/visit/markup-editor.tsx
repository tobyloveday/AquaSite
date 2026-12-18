"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  MARKUP_COLOURS,
  MARKUP_COLOUR_NAMES,
  STROKE_WIDTH,
  TEXT_SIZE,
  drawShapes,
  type MarkupColour,
  type Point,
  type Shape,
  type Tool,
} from "@/lib/markup";
import { photoUrl, type VisitPhoto } from "@/lib/site-notes";

const TOOLS: { tool: Tool; label: string; icon: string }[] = [
  { tool: "arrow", label: "Arrow", icon: "↗" },
  { tool: "ellipse", label: "Circle", icon: "◯" },
  { tool: "rect", label: "Box", icon: "▭" },
  { tool: "pen", label: "Pen", icon: "✎" },
  { tool: "text", label: "Text", icon: "T" },
];

// Longest edge of the saved marked-up JPEG.
const EXPORT_MAX_EDGE = 2400;
const MIN_DRAG = 0.01;

type Props = {
  photo: VisitPhoto;
  index: number;
  onClose: () => void;
  onSaved: (markup: Shape[], version: string) => void;
};

export function MarkupEditor({ photo, index, onClose, onSaved }: Props) {
  const areaRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [display, setDisplay] = useState<{ w: number; h: number } | null>(null);

  const [shapes, setShapes] = useState<Shape[]>(photo.markup);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [tool, setTool] = useState<Tool>("arrow");
  const [colour, setColour] = useState<MarkupColour>("#ef4444");
  const [textAt, setTextAt] = useState<Point | null>(null);
  const [textValue, setTextValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drawing = useRef(false);
  const draftRef = useRef<Shape | null>(null);
  const updateDraft = (d: Shape | null) => {
    draftRef.current = d;
    setDraft(d);
  };

  const changed = JSON.stringify(shapes) !== JSON.stringify(photo.markup);

  // Stop the page behind from scrolling while the editor is open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Load the original (un-marked) photo to draw on.
  useEffect(() => {
    const img = new Image();
    img.onload = () => setImage(img);
    img.onerror = () => setLoadError(true);
    img.src = photoUrl(photo, true);
  }, [photo]);

  // Fit the photo into the available space.
  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area || !image) return;
    const fit = () => {
      const { width, height } = area.getBoundingClientRect();
      const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
      setDisplay({ w: Math.floor(image.naturalWidth * scale), h: Math.floor(image.naturalHeight * scale) });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(area);
    return () => ro.disconnect();
  }, [image]);

  // Redraw whenever anything changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || !display) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(display.w * dpr);
    canvas.height = Math.round(display.h * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    drawShapes(ctx, draft ? [...shapes, draft] : shapes, canvas.width, canvas.height);
  }, [image, display, shapes, draft]);

  const toPoint = useCallback((e: React.PointerEvent): Point => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
  }, []);

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (textAt || saving) return;
    e.preventDefault();
    const p = toPoint(e);
    if (tool === "text") {
      setTextAt(p);
      setTextValue("");
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    updateDraft(
      tool === "pen"
        ? { type: "pen", colour, width: STROKE_WIDTH, points: [p] }
        : { type: tool, colour, width: STROKE_WIDTH, from: p, to: p }
    );
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    e.preventDefault();
    const p = toPoint(e);
    const d = draftRef.current;
    if (!d || d.type === "text") return;
    updateDraft(d.type === "pen" ? { ...d, points: [...d.points, p] } : { ...d, to: p });
  }

  function onPointerUp() {
    if (!drawing.current) return;
    drawing.current = false;
    const d = draftRef.current;
    updateDraft(null);
    if (!d || d.type === "text") return;
    const keep =
      d.type === "pen" ? d.points.length >= 2 : Math.hypot(d.to.x - d.from.x, d.to.y - d.from.y) > MIN_DRAG;
    if (keep) setShapes((s) => [...s, d]);
  }

  function addText() {
    const text = textValue.trim();
    if (textAt && text) {
      setShapes((s) => [...s, { type: "text", colour, size: TEXT_SIZE, at: textAt, text }]);
    }
    setTextAt(null);
    setTextValue("");
  }

  function cancel() {
    if (changed && !window.confirm("Discard your markup changes?")) return;
    onClose();
  }

  async function save() {
    if (!image) return;
    setSaving(true);
    setError(null);
    try {
      let res: Response;
      if (shapes.length === 0) {
        // Everything was cleared: go back to the original photo.
        res = await fetch(`/api/photos/${photo.id}/markup`, { method: "DELETE" });
      } else {
        const scale = Math.min(1, EXPORT_MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.naturalWidth * scale);
        canvas.height = Math.round(image.naturalHeight * scale);
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        drawShapes(ctx, shapes, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
        if (!blob) throw new Error("export failed");

        const form = new FormData();
        form.append("image", new File([blob], `${photo.id}.markup.jpg`, { type: "image/jpeg" }));
        form.append("shapes", JSON.stringify(shapes));
        res = await fetch(`/api/photos/${photo.id}/markup`, { method: "PUT", body: form });
      }
      if (!res.ok) throw new Error("save failed");
      const data = (await res.json()) as { markup: { shapes: Shape[]; version: string } };
      onSaved(data.markup.shapes, data.markup.version);
    } catch {
      setError("Couldn't save the markup. Check your signal and try again.");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white" role="dialog" aria-modal="true">
      {/* Top bar */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button type="button" onClick={cancel} className="rounded-md px-3 py-2 text-sm font-medium text-slate-200">
          Cancel
        </button>
        <span className="text-sm font-semibold">Mark up photo {index + 1}</span>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !image || !changed}
          className="rounded-md bg-aqua px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-600"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>

      {error && <p className="bg-red-600 px-3 py-2 text-center text-sm">{error}</p>}

      {/* Drawing area */}
      <div ref={areaRef} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-2">
        {loadError ? (
          <p className="px-6 text-center text-sm text-slate-300">
            This photo can&apos;t be opened for markup in this browser.
          </p>
        ) : !image || !display ? (
          <p className="text-sm text-slate-400">Loading photo…</p>
        ) : (
          <canvas
            ref={canvasRef}
            style={{ width: display.w, height: display.h, touchAction: "none" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            aria-label="Photo markup canvas"
          />
        )}

        {textAt && (
          <div className="absolute inset-x-3 top-3 flex gap-2 rounded-lg bg-white p-2 shadow-lg">
            <input
              autoFocus
              type="text"
              maxLength={200}
              placeholder="Label text"
              value={textValue}
              onChange={(e) => setTextValue(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addText()}
              className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 text-base text-slate-900"
            />
            <button type="button" onClick={addText} className="rounded-md bg-aqua px-3 py-2 text-sm font-semibold">
              Add
            </button>
            <button
              type="button"
              onClick={() => setTextAt(null)}
              className="rounded-md px-2 py-2 text-sm text-slate-600"
            >
              ✕
            </button>
          </div>
        )}
      </div>

      {/* Tools */}
      <div className="flex flex-col gap-2 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-center gap-3">
          {MARKUP_COLOURS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={MARKUP_COLOUR_NAMES[c]}
              aria-pressed={colour === c}
              onClick={() => setColour(c)}
              className={`h-8 w-8 rounded-full border-2 ${colour === c ? "border-white ring-2 ring-aqua" : "border-slate-500"}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
        <div className="flex items-stretch justify-between gap-1">
          {TOOLS.map((t) => (
            <button
              key={t.tool}
              type="button"
              aria-pressed={tool === t.tool}
              onClick={() => setTool(t.tool)}
              className={`flex flex-1 flex-col items-center rounded-md py-1.5 text-xs ${
                tool === t.tool ? "bg-aqua text-white" : "bg-slate-800 text-slate-200"
              }`}
            >
              <span className="text-lg leading-6">{t.icon}</span>
              {t.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShapes((s) => s.slice(0, -1))}
            disabled={shapes.length === 0}
            className="flex flex-1 flex-col items-center rounded-md bg-slate-800 py-1.5 text-xs text-slate-200 disabled:opacity-40"
          >
            <span className="text-lg leading-6">↶</span>
            Undo
          </button>
          <button
            type="button"
            onClick={() => window.confirm("Remove all markup from this photo?") && setShapes([])}
            disabled={shapes.length === 0}
            className="flex flex-1 flex-col items-center rounded-md bg-slate-800 py-1.5 text-xs text-slate-200 disabled:opacity-40"
          >
            <span className="text-lg leading-6">🗑</span>
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}
