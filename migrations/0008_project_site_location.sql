-- Site location for each project, shown on the site map.
-- Grid reference and what3words are worked out when the location is set.
ALTER TABLE projects ADD COLUMN site_lat REAL;
ALTER TABLE projects ADD COLUMN site_lng REAL;
ALTER TABLE projects ADD COLUMN site_easting INTEGER;
ALTER TABLE projects ADD COLUMN site_northing INTEGER;
ALTER TABLE projects ADD COLUMN site_grid_ref TEXT;
ALTER TABLE projects ADD COLUMN site_w3w TEXT;
ALTER TABLE projects ADD COLUMN site_accuracy_m REAL;
ALTER TABLE projects ADD COLUMN site_located_at TEXT;
ALTER TABLE projects ADD COLUMN site_located_by TEXT REFERENCES users(id);
