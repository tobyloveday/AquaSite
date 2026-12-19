import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { cleanProjectInput, PROJECT_CODE_TAKEN, PROJECT_FIELDS_REQUIRED } from "@/lib/projects";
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

// Anyone in the organisation can change a project's details.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const input = cleanProjectInput(await request.json().catch(() => null));
  if (!input) {
    return NextResponse.json({ error: PROJECT_FIELDS_REQUIRED }, { status: 400 });
  }

  const db = await getDb();
  const project = await db
    .prepare("SELECT id FROM projects WHERE id = ? AND org_id = ?")
    .bind(id, session.orgId)
    .first();
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const clash = await db
    .prepare("SELECT id FROM projects WHERE org_id = ? AND project_code = ? AND id != ?")
    .bind(session.orgId, input.projectCode, id)
    .first();
  if (clash) {
    return NextResponse.json({ error: PROJECT_CODE_TAKEN }, { status: 409 });
  }

  await db
    .prepare(
      "UPDATE projects SET project_code = ?, project_name = ?, client = ?, location = ? WHERE id = ?"
    )
    .bind(input.projectCode, input.projectName, input.client, input.location, id)
    .run();

  return NextResponse.json({ ok: true });
}

// Anyone in the organisation can delete a project, but only once it has no
// site visits, so nobody's reports are lost by accident.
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
  const project = await db
    .prepare(
      `SELECT p.id, (SELECT COUNT(*) FROM site_visits WHERE project_id = p.id) AS visit_count
       FROM projects p WHERE p.id = ? AND p.org_id = ?`
    )
    .bind(id, session.orgId)
    .first<{ id: string; visit_count: number }>();
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  if (project.visit_count > 0) {
    return NextResponse.json(
      { error: "This project still has site visits. Delete them first, then delete the project." },
      { status: 409 }
    );
  }

  await db.prepare("DELETE FROM projects WHERE id = ?").bind(id).run();
  return NextResponse.json({ ok: true });
}
