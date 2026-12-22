import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { cleanDate, cleanTime, ukNowTime, ukToday } from "@/lib/site-notes";

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const projectId = typeof body?.projectId === "string" ? body.projectId : "";
  if (!projectId) {
    return NextResponse.json({ error: "projectId is required." }, { status: 400 });
  }

  const db = await getDb();

  const project = await db
    .prepare("SELECT id FROM projects WHERE id = ? AND org_id = ?")
    .bind(projectId, session.orgId)
    .first();
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  // The phone sends its own local date/time so the visit is dated as the user
  // sees it; fall back to UK time if it is missing or malformed.
  const visitDate = cleanDate(body?.visitDate) || ukToday();
  const timeOn = cleanTime(body?.timeOn) || ukNowTime();

  // Repeat visits usually have the same people and purpose, so start from the
  // project's last visit. Weather and notes start blank.
  const last = await db
    .prepare(
      `SELECT attendees, purpose FROM site_visits WHERE project_id = ?
       ORDER BY COALESCE(visit_date, date(started_at)) DESC, started_at DESC LIMIT 1`
    )
    .bind(projectId)
    .first<{ attendees: string | null; purpose: string | null }>();

  // A visit started with no signal brings its own id, made on the phone, so
  // the upload can be retried safely.
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const clientId = typeof body?.id === "string" && UUID_RE.test(body.id) ? body.id.toLowerCase() : null;
  if (clientId) {
    const existing = await db
      .prepare("SELECT id, project_id, user_id, started_at, ended_at, visit_date, time_on FROM site_visits WHERE id = ?")
      .bind(clientId)
      .first<{ project_id: string; user_id: string }>();
    if (existing) {
      if (existing.project_id === projectId && existing.user_id === session.id) {
        return NextResponse.json({ visit: existing }, { status: 200 });
      }
      return NextResponse.json({ error: "Visit id already used." }, { status: 409 });
    }
  }

  const id = clientId ?? crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO site_visits (id, project_id, user_id, visit_date, time_on, attendees, purpose)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, projectId, session.id, visitDate, timeOn, last?.attendees || null, last?.purpose || null)
    .run();

  const visit = await db
    .prepare(
      "SELECT id, project_id, user_id, started_at, ended_at, visit_date, time_on FROM site_visits WHERE id = ?"
    )
    .bind(id)
    .first();

  return NextResponse.json({ visit }, { status: 201 });
}
