import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { findVisitForEdit, loadFullVisit } from "@/lib/visits";
import { cleanVisitDetails } from "@/lib/site-notes";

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
