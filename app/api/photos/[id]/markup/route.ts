import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getPhotosBucket } from "@/lib/storage";
import { getSessionFromRequest } from "@/lib/auth";
import { cleanShapes } from "@/lib/markup";
import { findPhotoForEdit } from "@/lib/visits";

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

type PhotoRow = { id: string; project_id: string; annotated_r2_key: string | null };

async function findPhoto(request: NextRequest, id: string) {
  const session = await getSessionFromRequest(request);
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const db = await getDb();
  const check = await findPhotoForEdit<{ annotated_r2_key: string | null }>(
    db,
    id,
    session,
    "photos.annotated_r2_key"
  );
  if (!check.ok) return { error: NextResponse.json({ error: check.error }, { status: check.status }) };
  const photo: PhotoRow = check.value;
  return { db, photo };
}

// Saves the marked-up copy (a flattened JPEG made in the browser) and the
// shapes, so the markup can be edited again. The original is left untouched.
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const found = await findPhoto(request, id);
  if ("error" in found) return found.error;
  const { db, photo } = found;

  const formData = await request.formData().catch(() => null);
  const image = formData?.get("image");
  const shapesRaw = formData?.get("shapes");
  if (!(image instanceof File) || image.type !== "image/jpeg" || typeof shapesRaw !== "string") {
    return NextResponse.json({ error: "A JPEG image and shapes are required." }, { status: 400 });
  }
  if (image.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "Image is too large." }, { status: 413 });
  }

  let shapes;
  try {
    shapes = cleanShapes(JSON.parse(shapesRaw));
  } catch {
    return NextResponse.json({ error: "Invalid shapes." }, { status: 400 });
  }
  if (shapes.length === 0) {
    return NextResponse.json({ error: "No markup to save." }, { status: 400 });
  }

  const key = `photos/${photo.project_id}/${photo.id}.markup.jpg`;
  const bucket = await getPhotosBucket();
  await bucket.put(key, await image.arrayBuffer(), {
    httpMetadata: { contentType: "image/jpeg" },
  });

  const annotatedAt = new Date().toISOString();
  await db
    .prepare(
      "UPDATE photos SET annotated_r2_key = ?, annotations_json = ?, annotated_at = ? WHERE id = ?"
    )
    .bind(key, JSON.stringify(shapes), annotatedAt, photo.id)
    .run();

  return NextResponse.json({ markup: { shapes, version: annotatedAt } });
}

// Removes the markup, so the original photo is used again.
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const found = await findPhoto(request, id);
  if ("error" in found) return found.error;
  const { db, photo } = found;

  if (photo.annotated_r2_key) {
    const bucket = await getPhotosBucket();
    await bucket.delete(photo.annotated_r2_key);
  }
  const annotatedAt = new Date().toISOString();
  await db
    .prepare(
      "UPDATE photos SET annotated_r2_key = NULL, annotations_json = NULL, annotated_at = ? WHERE id = ?"
    )
    .bind(annotatedAt, photo.id)
    .run();

  return NextResponse.json({ markup: { shapes: [], version: annotatedAt } });
}
