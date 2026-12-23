import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { D1Database } from "@cloudflare/workers-types";

// Columns added after launch, put in place by the app itself the first time
// it runs, so no one has to run a database migration by hand.
const ADDED_COLUMNS: { table: string; column: string; sql: string }[] = [
  // photo, sketch or paper (a photo of handwritten notes)
  { table: "photos", column: "kind", sql: "ALTER TABLE photos ADD COLUMN kind TEXT NOT NULL DEFAULT 'photo'" },
  // Text read from a photo of paper notes.
  { table: "photos", column: "transcript", sql: "ALTER TABLE photos ADD COLUMN transcript TEXT NOT NULL DEFAULT ''" },
];

let ready: Promise<void> | null = null;

async function addMissingColumns(db: D1Database) {
  for (const table of new Set(ADDED_COLUMNS.map((c) => c.table))) {
    const { results } = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
    const have = new Set(results.map((r) => r.name));
    for (const c of ADDED_COLUMNS.filter((c) => c.table === table && !have.has(c.column))) {
      // Another request may have added it at the same moment: that's fine.
      await db.prepare(c.sql).run().catch(() => undefined);
    }
  }
}

export async function getDb() {
  const { env } = await getCloudflareContext({ async: true });
  if (!ready) ready = addMissingColumns(env.DB).catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  return env.DB;
}
