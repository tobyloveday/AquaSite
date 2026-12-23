import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb } from "@/lib/db";
import { getSessionFromRequest } from "@/lib/auth";
import { fetchSiteWeather, WeatherError } from "@/lib/weather";

// Current Met Office weather at the visit's project site.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { env } = await getCloudflareContext({ async: true });
  const apiKey = env.METOFFICE_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Met Office weather isn't set up.", code: "no_key" }, { status: 503 });
  }

  const { id } = await params;
  const site = await (await getDb())
    .prepare(
      `SELECT p.site_lat AS lat, p.site_lng AS lng
       FROM site_visits v JOIN projects p ON p.id = v.project_id
       WHERE v.id = ? AND p.org_id = ?`
    )
    .bind(id, session.orgId)
    .first<{ lat: number | null; lng: number | null }>();
  if (!site) {
    return NextResponse.json({ error: "Visit not found." }, { status: 404 });
  }
  if (site.lat == null || site.lng == null) {
    return NextResponse.json(
      { error: "This project has no site location.", code: "no_location" },
      { status: 422 }
    );
  }

  try {
    const weather = await fetchSiteWeather(site.lat, site.lng, apiKey);
    return NextResponse.json({ weather }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const status = e instanceof WeatherError ? e.status : 502;
    const message = e instanceof Error ? e.message : "Weather lookup failed.";
    return NextResponse.json({ error: message }, { status });
  }
}
