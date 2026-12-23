import { NextRequest, NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb } from "@/lib/db";
import { getPhotosBucket } from "@/lib/storage";
import { getSessionFromRequest } from "@/lib/auth";
import { findPhotoForEdit } from "@/lib/visits";
import { MAX_TRANSCRIPT } from "@/lib/site-notes";

// Reads the handwriting in a photo of paper notes (Cloudflare Workers AI)
// and saves it as the photo's text.
const MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";

const PROMPT = `This is a photo of handwritten site notes taken by a civil engineer on a UK construction site visit.
Transcribe the handwriting exactly as written, keeping the original line breaks, lists and numbering.
Use British English spelling. Keep abbreviations, measurements and units as written.
If a word can't be read, write [illegible]. Don't describe the photo, add headings or add anything that isn't written.
Reply with the transcription only.`;

function toBase64(bytes: ArrayBuffer): string {
  const u8 = new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < u8.length; i += 0x8000) {
    bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { env } = await getCloudflareContext({ async: true });
  if (!env.AI) {
    return NextResponse.json({ error: "Reading handwriting isn't set up yet.", code: "no_ai" }, { status: 503 });
  }

  const { id } = await params;
  const db = await getDb();
  const check = await findPhotoForEdit<{ r2_object_key: string }>(db, id, session, "photos.r2_object_key");
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const object = await (await getPhotosBucket()).get(check.value.r2_object_key);
  if (!object) return NextResponse.json({ error: "Photo file missing." }, { status: 404 });
  const type = object.httpMetadata?.contentType || "image/jpeg";
  const dataUrl = `data:${type};base64,${toBase64(await object.arrayBuffer())}`;

  let text = "";
  try {
    const result = (await env.AI.run(MODEL, {
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: PROMPT },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
      max_tokens: 2048,
      temperature: 0.1,
    })) as { response?: unknown };
    text = typeof result?.response === "string" ? result.response.trim() : "";
  } catch (e) {
    console.error("transcribe failed", e);
    return NextResponse.json({ error: "Couldn't read the notes just now. Please try again." }, { status: 502 });
  }
  if (!text) return NextResponse.json({ error: "No writing found in this photo." }, { status: 422 });

  const transcript = text.slice(0, MAX_TRANSCRIPT);
  await db.prepare("UPDATE photos SET transcript = ? WHERE id = ?").bind(transcript, id).run();
  return NextResponse.json({ transcript });
}
