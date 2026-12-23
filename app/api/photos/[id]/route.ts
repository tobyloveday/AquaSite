import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getPhotosBucket } from "@/lib/storage";
import { getSessionFromRequest } from "@/lib/auth";
import { findPhotoForEdit } from "@/lib/visits";
import { cleanDimensions, MAX_PHOTO_NOTES, MAX_TRANSCRIPT } from "@/lib/site-notes";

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

  const photo = await db
    .prepare(
      `SELECT photos.r2_object_key, photos.annotated_r2_key FROM photos
       JOIN projects ON projects.id = photos.project_id
       WHERE photos.id = ? AND projects.org_id = ?`
    )
    .bind(id, session.orgId)
    .first<{ r2_object_key: string; annotated_r2_key: string | null }>();
  if (!photo) {
    return NextResponse.json({ error: "Photo not found." }, { status: 404 });
  }

  // Serves the marked-up copy when there is one, unless ?original=1.
  const wantOriginal = request.nextUrl.searchParams.get("original") === "1";
  const key = !wantOriginal && photo.annotated_r2_key ? photo.annotated_r2_key : photo.r2_object_key;

  const bucket = await getPhotosBucket();
  const object = await bucket.get(key);
  if (!object) {
    return NextResponse.json({ error: "Photo file missing." }, { status: 404 });
  }

  return new NextResponse(object.body as unknown as BodyInit, {
    headers: {
      "Content-Type": object.httpMetadata?.contentType ?? "image/jpeg",
      // Callers add ?v=<markup version>, so a changed image gets a new URL.
      "Cache-Control": "private, max-age=86400",
    },
  });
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

  const check = await findPhotoForEdit(db, id, session);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const body = await request.json().catch(() => null);
  const notes = typeof body?.notes === "string" ? body.notes.slice(0, MAX_PHOTO_NOTES) : "";
  const dimensions = cleanDimensions(body?.dimensions);

  // Only paper notes send their text; left alone otherwise.
  const transcript = typeof body?.transcript === "string" ? body.transcript.slice(0, MAX_TRANSCRIPT) : null;

  if (transcript === null) {
    await db
      .prepare("UPDATE photos SET notes = ?, dimensions_json = ? WHERE id = ?")
      .bind(notes, JSON.stringify(dimensions), id)
      .run();
  } else {
    await db
      .prepare("UPDATE photos SET notes = ?, dimensions_json = ?, transcript = ? WHERE id = ?")
      .bind(notes, JSON.stringify(dimensions), transcript, id)
      .run();
  }
  const saved = await db.prepare("SELECT transcript FROM photos WHERE id = ?").bind(id).first<{ transcript: string }>();

  return NextResponse.json({ photo: { id, notes, dimensions, transcript: saved?.transcript ?? "" } });
}
