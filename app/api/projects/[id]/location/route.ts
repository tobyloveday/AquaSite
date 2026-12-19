import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { formatGridRef, lookupWhat3words, resolveLocationInput } from "@/lib/site-location";

async function findProject(request: NextRequest, id: string) {
  const session = await getSessionFromRequest(request);
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const db = await getDb();
  const project = await db
    .prepare("SELECT id FROM projects WHERE id = ? AND org_id = ?")
    .bind(id, session.orgId)
    .first();
  if (!project) return { error: NextResponse.json({ error: "Project not found." }, { status: 404 }) };
  return { session, db };
}

// Sets the site location from GPS ({lat, lng, accuracy}) or a typed grid
// reference ({gridRef}); works out the grid reference and what3words.
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await findProject(request, id);
  if ("error" in found) return found.error;
  const { session, db } = found;

  const input = resolveLocationInput(await request.json().catch(() => null));
  if (!input.ok) return NextResponse.json({ error: input.error }, { status: 400 });

  const w3w = await lookupWhat3words(input.lat, input.lng);
  await db
    .prepare(
      `UPDATE projects SET site_lat = ?, site_lng = ?, site_easting = ?, site_northing = ?,
         site_grid_ref = ?, site_w3w = ?, site_accuracy_m = ?, site_located_at = datetime('now'),
         site_located_by = ?
       WHERE id = ?`
    )
    .bind(
      input.lat,
      input.lng,
      input.easting,
      input.northing,
      formatGridRef(input.easting, input.northing),
      w3w.words || null,
      input.accuracy,
      session.id,
      id
    )
    .run();

  return NextResponse.json({
    ok: true,
    w3wStatus: w3w.words ? "ok" : (w3w as { reason: string }).reason,
  });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await findProject(request, id);
  if ("error" in found) return found.error;
  await found.db
    .prepare(
      `UPDATE projects SET site_lat = NULL, site_lng = NULL, site_easting = NULL, site_northing = NULL,
         site_grid_ref = NULL, site_w3w = NULL, site_accuracy_m = NULL, site_located_at = NULL,
         site_located_by = NULL
       WHERE id = ?`
    )
    .bind(id)
    .run();
  return NextResponse.json({ ok: true });
}
