import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { findVisitForEdit, loadFullVisit } from "@/lib/visits";
import { cleanVisitDetails } from "@/lib/site-notes";
import { getPhotosBucket } from "@/lib/storage";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const visit = await loadFullVisit(await getDb(), id, session);
  if (!visit) {
    return NextResponse.json({ error: "Visit not found." }, { status: 404 });
  }
  return NextResponse.json({ visit });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const db = await getDb();
  const check = await findVisitForEdit(db, id, session);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Expected JSON body." }, { status: 400 });
  }
  const details = cleanVisitDetails(body);
  if (!details.visit_date) {
    return NextResponse.json({ error: "A valid visit date is required." }, { status: 400 });
  }

  await db
    .prepare(
      `UPDATE site_visits
       SET visit_date = ?, time_on = ?, time_off = ?, attendees = ?, weather = ?,
           purpose = ?, general_notes = ?, notes_json = ?, actions_json = ?
       WHERE id = ?`
    )
    .bind(
      details.visit_date,
      details.time_on,
      details.time_off,
      details.attendees,
      details.weather,
      details.purpose,
      details.general_notes,
      JSON.stringify(details.notes),
      JSON.stringify(details.actions),
      id
    )
    .run();

  return NextResponse.json({ visit: await loadFullVisit(db, id, session) });
}

// Deletes a visit added by mistake, with its photos and marked-up copies.
// Same rule as editing: the person who did the visit, or an admin or manager.
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const db = await getDb();
  const check = await findVisitForEdit(db, id, session);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { results } = await db
    .prepare("SELECT r2_object_key, annotated_r2_key FROM photos WHERE visit_id = ?")
    .bind(id)
    .all<{ r2_object_key: string; annotated_r2_key: string | null }>();

  await db.batch([
    db.prepare("DELETE FROM photos WHERE visit_id = ?").bind(id),
    db.prepare("DELETE FROM site_visits WHERE id = ?").bind(id),
  ]);

  const keys = results.flatMap((r) => [r.r2_object_key, r.annotated_r2_key ?? ""]).filter(Boolean);
  if (keys.length) {
    const bucket = await getPhotosBucket();
    for (let i = 0; i < keys.length; i += 1000) {
      await bucket.delete(keys.slice(i, i + 1000));
    }
  }

  return NextResponse.json({ ok: true });
}
