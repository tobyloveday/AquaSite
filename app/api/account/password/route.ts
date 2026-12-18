import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionFromRequest, hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  const current = typeof body?.currentPassword === "string" ? body.currentPassword : "";
  const next = typeof body?.newPassword === "string" ? body.newPassword : "";

  if (next.length < MIN_PASSWORD_LENGTH) {
    return NextResponse.json(
      { error: `New password must be at least ${MIN_PASSWORD_LENGTH} characters.` },
      { status: 400 }
    );
  }
  if (next === current) {
    return NextResponse.json({ error: "Choose a different password from the current one." }, { status: 400 });
  }

  const db = await getDb();
  const row = await db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .bind(session.id)
    .first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(current, row.password_hash))) {
    return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
  }

  await db
    .prepare("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?")
    .bind(await hashPassword(next), session.id)
    .run();
  return NextResponse.json({ ok: true });
}
