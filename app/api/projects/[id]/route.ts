import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { SITE_LOCATION_COLUMNS, siteLocationFromRow, type SiteLocationRow } from "@/lib/site-location";

type ProjectRow = SiteLocationRow & {
  id: string;
  project_code: string;
  project_name: string;
  client: string;
  location: string;
  created_at: string;
};

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const db = await getDb();
  const project = await db
    .prepare(
      `SELECT p.id, p.project_code, p.project_name, p.client, p.location, p.created_at,
              ${SITE_LOCATION_COLUMNS}
       FROM projects p
       LEFT JOIN users lb ON lb.id = p.site_located_by
       WHERE p.id = ? AND p.org_id = ?`
    )
    .bind(id, session.orgId)
    .first<ProjectRow>();

  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  return NextResponse.json({
    project: {
      id: project.id,
      project_code: project.project_code,
      project_name: project.project_name,
      client: project.client,
      location: project.location,
      created_at: project.created_at,
      site: siteLocationFromRow(project),
    },
  });
}
