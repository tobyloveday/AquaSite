// Photo markup shapes: shared types, validation (server) and drawing (browser).
//
// Coordinates are fractions of the image width/height (0..1), so the same
// shapes draw correctly on the small on-screen preview and the full-size
// export. Stroke widths and text sizes are fractions of the image's shorter
// side for the same reason.

export const MARKUP_COLOURS = ["#ef4444", "#facc15", "#22c55e", "#3b82f6", "#ffffff", "#000000"] as const;
export type MarkupColour = (typeof MARKUP_COLOURS)[number];

export const MARKUP_COLOUR_NAMES: Record<MarkupColour, string> = {
  "#ef4444": "Red",
  "#facc15": "Yellow",
  "#22c55e": "Green",
  "#3b82f6": "Blue",
  "#ffffff": "White",
  "#000000": "Black",
};

export type Point = { x: number; y: number };

export type Shape =
  | { type: "arrow" | "ellipse" | "rect"; colour: MarkupColour; width: number; from: Point; to: Point }
  | { type: "pen"; colour: MarkupColour; width: number; points: Point[] }
  | { type: "text"; colour: MarkupColour; size: number; at: Point; text: string };

export type Tool = Shape["type"];

// Defaults, as fractions of the image's shorter side.
export const STROKE_WIDTH = 0.012;
export const TEXT_SIZE = 0.05;

const MAX_SHAPES = 200;
const MAX_POINTS = 2000;
const MAX_TEXT = 200;

function num(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null;
}

function point(v: unknown): Point | null {
  const p = v as { x?: unknown; y?: unknown } | null;
  const x = num(p?.x, -0.2, 1.2);
  const y = num(p?.y, -0.2, 1.2);
  return x === null || y === null ? null : { x, y };
}

function colour(v: unknown): MarkupColour {
  return (MARKUP_COLOURS as readonly string[]).includes(v as string) ? (v as MarkupColour) : "#ef4444";
}

// Server-side validation of shapes sent by the browser.
export function cleanShapes(value: unknown): Shape[] {
  if (!Array.isArray(value)) return [];
  const out: Shape[] = [];
  for (const raw of value.slice(0, MAX_SHAPES)) {
    const s = raw as Record<string, unknown>;
    const width = num(s?.width, 0.001, 0.05) ?? STROKE_WIDTH;
    switch (s?.type) {
      case "arrow":
      case "ellipse":
      case "rect": {
        const from = point(s.from);
        const to = point(s.to);
        if (from && to) out.push({ type: s.type, colour: colour(s.colour), width, from, to });
        break;
      }
      case "pen": {
        const points = Array.isArray(s.points)
          ? s.points.slice(0, MAX_POINTS).map(point).filter((p): p is Point => p !== null)
          : [];
        if (points.length >= 2) out.push({ type: "pen", colour: colour(s.colour), width, points });
        break;
      }
      case "text": {
        const at = point(s.at);
        const text = typeof s.text === "string" ? s.text.trim().slice(0, MAX_TEXT) : "";
        const size = num(s.size, 0.01, 0.2) ?? TEXT_SIZE;
        if (at && text) out.push({ type: "text", colour: colour(s.colour), size, at, text });
        break;
      }
    }
  }
  return out;
}

export function parseShapes(raw: string | null | undefined): Shape[] {
  try {
    return cleanShapes(JSON.parse(raw ?? "[]"));
  } catch {
    return [];
  }
}

// Outline colour that keeps a shape readable on any photo.
function outlineFor(c: MarkupColour): string {
  return c === "#ffffff" || c === "#facc15" ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.7)";
}

type Ctx = CanvasRenderingContext2D;

function strokeWithOutline(ctx: Ctx, path: () => void, c: MarkupColour, w: number) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = outlineFor(c);
  ctx.lineWidth = w * 1.6;
  path();
  ctx.stroke();
  ctx.strokeStyle = c;
  ctx.lineWidth = w;
  path();
  ctx.stroke();
}

// Draws shapes onto a canvas area of the given size (in canvas pixels).
export function drawShapes(ctx: Ctx, shapes: Shape[], width: number, height: number) {
  const unit = Math.min(width, height);
  const P = (p: Point) => ({ x: p.x * width, y: p.y * height });

  for (const s of shapes) {
    ctx.save();
    if (s.type === "text") {
      const size = Math.max(10, s.size * unit);
      const at = P(s.at);
      ctx.font = `bold ${size}px Arial, Helvetica, sans-serif`;
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = size * 0.18;
      ctx.strokeStyle = outlineFor(s.colour);
      ctx.fillStyle = s.colour;
      ctx.strokeText(s.text, at.x, at.y);
      ctx.fillText(s.text, at.x, at.y);
      ctx.restore();
      continue;
    }

    const w = Math.max(1.5, s.width * unit);

    if (s.type === "pen") {
      const pts = s.points.map(P);
      strokeWithOutline(
        ctx,
        () => {
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
        },
        s.colour,
        w
      );
    } else {
      const a = P(s.from);
      const b = P(s.to);
      if (s.type === "rect") {
        strokeWithOutline(
          ctx,
          () => {
            ctx.beginPath();
            ctx.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
          },
          s.colour,
          w
        );
      } else if (s.type === "ellipse") {
        strokeWithOutline(
          ctx,
          () => {
            ctx.beginPath();
            ctx.ellipse(
              (a.x + b.x) / 2,
              (a.y + b.y) / 2,
              Math.max(1, Math.abs(b.x - a.x) / 2),
              Math.max(1, Math.abs(b.y - a.y) / 2),
              0,
              0,
              Math.PI * 2
            );
          },
          s.colour,
          w
        );
      } else {
        // Arrow pointing from `from` to `to`.
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const head = Math.max(w * 4, 12);
        const left = { x: b.x - head * Math.cos(angle - Math.PI / 7), y: b.y - head * Math.sin(angle - Math.PI / 7) };
        const right = { x: b.x - head * Math.cos(angle + Math.PI / 7), y: b.y - head * Math.sin(angle + Math.PI / 7) };
        strokeWithOutline(
          ctx,
          () => {
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.moveTo(left.x, left.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineTo(right.x, right.y);
          },
          s.colour,
          w
        );
      }
    }
    ctx.restore();
  }
}
