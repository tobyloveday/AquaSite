-- Site note report (phase 1): visit details, actions and per-photo dimensions.
-- Actions and dimensions are small ordered lists that are only ever read and
-- written whole with their parent row, so they are stored as JSON text rather
-- than in separate tables.

ALTER TABLE site_visits ADD COLUMN visit_date TEXT;      -- YYYY-MM-DD (UK local date)
ALTER TABLE site_visits ADD COLUMN time_on TEXT;         -- HH:MM
ALTER TABLE site_visits ADD COLUMN time_off TEXT;        -- HH:MM
ALTER TABLE site_visits ADD COLUMN attendees TEXT;
ALTER TABLE site_visits ADD COLUMN weather TEXT;
ALTER TABLE site_visits ADD COLUMN purpose TEXT;
ALTER TABLE site_visits ADD COLUMN general_notes TEXT;
-- [{ "description": string, "owner": string, "due": "YYYY-MM-DD" | "" }]
ALTER TABLE site_visits ADD COLUMN actions_json TEXT NOT NULL DEFAULT '[]';

-- Backfill the date for visits created before this migration.
UPDATE site_visits SET visit_date = date(started_at) WHERE visit_date IS NULL;

-- [{ "label": string, "value": string, "unit": "mm" | "m" | "m2" | "m3" | "" }]
ALTER TABLE photos ADD COLUMN dimensions_json TEXT NOT NULL DEFAULT '[]';
