-- Structured site notes and team logins.

-- Site notes under standard headings:
-- [{ "key": "progress" | "health_safety" | ..., "text": string }]
-- The old free-text general_notes column is kept and shown as "General notes".
ALTER TABLE site_visits ADD COLUMN notes_json TEXT NOT NULL DEFAULT '[]';

-- Accounts an admin creates get a temporary password that must be changed
-- at first login. Disabled accounts can't log in (kept so past visits still
-- show who wrote them).
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;
