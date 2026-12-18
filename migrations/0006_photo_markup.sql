-- Photo markup (phase 2). The original photo is never changed: the marked-up
-- copy is a separate JPEG in R2, and the shapes are kept as JSON so the markup
-- can be edited again later.

ALTER TABLE photos ADD COLUMN annotated_r2_key TEXT;
-- [{ "type": "arrow" | "ellipse" | "rect" | "pen" | "text", ... }] in 0..1 image coordinates
ALTER TABLE photos ADD COLUMN annotations_json TEXT;
-- Changes whenever the markup is saved or removed; used to bust image caches.
ALTER TABLE photos ADD COLUMN annotated_at TEXT;
