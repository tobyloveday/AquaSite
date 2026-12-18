import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { generateTempPassword, getSessionFromRequest, hashPassword } from "@/lib/auth";
import { clearLoginAttempts } from "@/lib/rate-limit";

const ROLES = ["admin", "manager", "field_user"];

// Admin actions on a team member: reset password, disable/enable, change role.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "admin") return NextResponse.json({ error: "Admins only." }, { status: 403 });

  const { id } = await params;
  const db = await getDb();
  const user = await db
    .prepare("SELECT id, email FROM users WHERE id = ? AND org_id = ?")
    .bind(id, session.orgId)
    .first<{ id: string; email: string }>();
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const body = await request.json().catch(() => null);
  const action = body?.action;
  const isSelf = id === session.id;

  switch (action) {
    case "reset_password": {
      const tempPassword = generateTempPassword();
      await db
        .prepare("UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?")
        .bind(await hashPassword(tempPassword), id)
        .run();
      await clearLoginAttempts(db, user.email);
      return NextResponse.json({ tempPassword });
    }
    case "disable":
    case "enable": {
      if (isSelf) return NextResponse.json({ error: "You can't disable your own login." }, { status: 400 });
      await db
        .prepare("UPDATE users SET disabled = ? WHERE id = ?")
        .bind(action === "disable" ? 1 : 0, id)
        .run();
      return NextResponse.json({ ok: true });
    }
    case "set_role": {
      if (isSelf) return NextResponse.json({ error: "You can't change your own role." }, { status: 400 });
      if (!ROLES.includes(body?.role)) return NextResponse.json({ error: "Invalid role." }, { status: 400 });
      await db.prepare("UPDATE users SET role = ? WHERE id = ?").bind(body.role, id).run();
      return NextResponse.json({ ok: true });
    }
    default:
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }
}
