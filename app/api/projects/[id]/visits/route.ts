import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";

type VisitSummaryRow = {
  id: string;
  visit_date: string | null;
  started_at: string;
  ended_at: string | null;
  author_name: string;
  photo_count: number;
};

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: projectId } = await params;
  const db = await getDb();

  const { results } = await db
    .prepare(
      `SELECT v.id, v.visit_date, v.started_at, v.ended_at, u.name AS author_name,
              (SELECT COUNT(*) FROM photos WHERE photos.visit_id = v.id) AS photo_count
       FROM site_visits v
       JOIN projects p ON p.id = v.project_id
       JOIN users u ON u.id = v.user_id
       WHERE v.project_id = ? AND p.org_id = ?
       ORDER BY v.started_at DESC
       LIMIT 200`
    )
    .bind(projectId, session.orgId)
    .all<VisitSummaryRow>();

  return NextResponse.json({ visits: results });
}
