import { NextRequest, NextResponse } from "next/server";
import { countyAt } from "@/lib/geo/county";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { firstName } from "@/lib/names";
import type { D1Result } from "@cloudflare/workers-types";

// Team-wide summary for the dashboard: everyone's visits, not just the viewer's.
export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const org = session.orgId;
  // Visits in this organisation, with their UK visit date.
  const V = `FROM site_visits v JOIN projects p ON p.id = v.project_id
             WHERE p.org_id = ?`;
  const vdate = "COALESCE(v.visit_date, date(v.started_at))";

  const now = new Date();
  const ukMonth = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit" })
    .format(now)
    .slice(0, 7);
  const months: string[] = [];
  {
    let [y, m] = ukMonth.split("-").map(Number);
    for (let i = 0; i < 12; i++) {
      months.unshift(`${y}-${String(m).padStart(2, "0")}`);
      m -= 1;
      if (m === 0) {
        m = 12;
        y -= 1;
      }
    }
  }

  const [totals, photos, projects, monthly, topProjects, areas, recent, located] =
    await db.batch([
      db.prepare(
        `SELECT COUNT(*) AS visits,
                SUM(CASE WHEN substr(${vdate}, 1, 7) = ? THEN 1 ELSE 0 END) AS this_month,
                COUNT(DISTINCT v.user_id) AS people
         ${V}`
      ).bind(ukMonth, org),
      db.prepare(
        "SELECT COUNT(*) AS photos FROM photos JOIN projects p ON p.id = photos.project_id WHERE p.org_id = ?"
      ).bind(org),
      db.prepare(
        `SELECT COUNT(*) AS projects, SUM(CASE WHEN site_lat IS NOT NULL THEN 1 ELSE 0 END) AS located
         FROM projects WHERE org_id = ?`
      ).bind(org),
      db.prepare(
        `SELECT substr(${vdate}, 1, 7) AS month, COUNT(*) AS visits ${V} AND ${vdate} >= ?
         GROUP BY month`
      ).bind(org, `${months[0]}-01`),
      db.prepare(
        `SELECT p.id, p.project_code, p.project_name, COUNT(*) AS visits ${V}
         GROUP BY p.id ORDER BY visits DESC, p.project_code LIMIT 5`
      ).bind(org),
      db.prepare(
        `SELECT p.site_lat AS lat, p.site_lng AS lng, COUNT(*) AS visits ${V} GROUP BY p.id`
      ).bind(org),
      db.prepare(
        `SELECT v.id, p.id AS project_id, p.project_code, p.project_name, u.name, ${vdate} AS date,
                v.ended_at IS NOT NULL AS finished
         ${V.replace("WHERE", "JOIN users u ON u.id = v.user_id WHERE")}
         ORDER BY date DESC, v.started_at DESC LIMIT 5`
      ).bind(org),
      db.prepare(
        `SELECT p.id, p.project_code, p.project_name, p.site_lat AS lat, p.site_lng AS lng,
                (SELECT COUNT(*) FROM site_visits WHERE project_id = p.id) AS visits
         FROM projects p WHERE p.org_id = ? AND p.site_lat IS NOT NULL`
      ).bind(org),
    ]);

  type Row = Record<string, unknown>;
  const rows = (r: D1Result) => (r.results ?? []) as Row[];
  const t = rows(totals)[0] ?? {};
  const pr = rows(projects)[0] ?? {};
  // Areas: the county each project's site location falls in.
  const areaMap = new Map<string, number>();
  let unlocatedVisits = 0;
  for (const r of rows(areas)) {
    const county = r.lat != null && r.lng != null ? countyAt(Number(r.lat), Number(r.lng)) : null;
    if (!county) {
      unlocatedVisits += Number(r.visits);
      continue;
    }
    areaMap.set(county, (areaMap.get(county) ?? 0) + Number(r.visits));
  }
  const topAreas = [...areaMap.entries()]
    .map(([label, visits]) => ({ label, visits }))
    .sort((a, b) => b.visits - a.visits || a.label.localeCompare(b.label))
    .slice(0, 6);

  const byMonth = new Map(rows(monthly).map((r) => [r.month as string, Number(r.visits)]));

  return NextResponse.json({
    totals: {
      visits: Number(t.visits ?? 0),
      thisMonth: Number(t.this_month ?? 0),
      people: Number(t.people ?? 0),
      photos: Number(rows(photos)[0]?.photos ?? 0),
      projects: Number(pr.projects ?? 0),
      located: Number(pr.located ?? 0),
    },
    monthly: months.map((month) => ({ month, visits: byMonth.get(month) ?? 0 })),
    projects: rows(topProjects).map((r) => ({
      id: r.id as string,
      label: `${r.project_code} — ${r.project_name}`,
      visits: Number(r.visits),
    })),
    areas: topAreas,
    unlocatedVisits,
    recent: rows(recent).map((r) => ({
      id: r.id as string,
      projectId: r.project_id as string,
      project: `${r.project_code} — ${r.project_name}`,
      name: firstName(r.name as string),
      date: r.date as string,
      finished: Boolean(r.finished),
    })),
    sites: rows(located).map((r) => ({
      id: r.id as string,
      label: `${r.project_code} — ${r.project_name}`,
      lat: Number(r.lat),
      lng: Number(r.lng),
      visits: Number(r.visits),
    })),
  });
}
