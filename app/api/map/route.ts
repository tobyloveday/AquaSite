import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { SITE_LOCATION_COLUMNS, siteLocationFromRow, type SiteLocationRow } from "@/lib/site-location";

type Row = SiteLocationRow & {
  id: string;
  project_code: string;
  project_name: string;
  client: string;
  location: string;
  visit_count: number;
  last_visit: string | null;
};

// Every project in the organisation, with its site location (if set) and
// visit stats, for the site map.
export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { results } = await (await getDb())
    .prepare(
      `SELECT p.id, p.project_code, p.project_name, p.client, p.location, ${SITE_LOCATION_COLUMNS},
              (SELECT COUNT(*) FROM site_visits v WHERE v.project_id = p.id) AS visit_count,
              (SELECT MAX(COALESCE(v.visit_date, substr(v.started_at, 1, 10)))
                 FROM site_visits v WHERE v.project_id = p.id) AS last_visit
       FROM projects p
       LEFT JOIN users lb ON lb.id = p.site_located_by
       WHERE p.org_id = ?
       ORDER BY p.project_code COLLATE NOCASE`
    )
    .bind(session.orgId)
    .all<Row>();

  return NextResponse.json({
    sites: results.map((r) => ({
      id: r.id,
      project_code: r.project_code,
      project_name: r.project_name,
      client: r.client,
      location: r.location,
      visit_count: r.visit_count,
      last_visit: r.last_visit,
      site: siteLocationFromRow(r),
    })),
  });
}
