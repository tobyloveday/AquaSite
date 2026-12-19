import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { findVisitForEdit } from "@/lib/visits";
import { cleanTime, ukNowTime } from "@/lib/site-notes";

export async function POST(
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
  const timeOff = cleanTime(body?.timeOff) || ukNowTime();

  // Keep a time off site the user already typed in; otherwise record now.
  await db
    .prepare(
      `UPDATE site_visits
       SET ended_at = datetime('now'),
           time_off = CASE WHEN time_off IS NULL OR time_off = '' THEN ? ELSE time_off END
       WHERE id = ?`
    )
    .bind(timeOff, id)
    .run();

  return NextResponse.json({ ok: true });
}
