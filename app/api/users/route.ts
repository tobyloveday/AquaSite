import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { generateTempPassword, getSessionFromRequest, hashPassword } from "@/lib/auth";

const ROLES = ["admin", "manager", "field_user"] as const;

type UserRow = {
  id: string;
  name: string;
  email: string;
  role: string;
  disabled: number;
  must_change_password: number;
  created_at: string;
};

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "admin") return NextResponse.json({ error: "Admins only." }, { status: 403 });

  const { results } = await (await getDb())
    .prepare(
      `SELECT id, name, email, role, disabled, must_change_password, created_at
       FROM users WHERE org_id = ? ORDER BY disabled ASC, name COLLATE NOCASE ASC`
    )
    .bind(session.orgId)
    .all<UserRow>();
  return NextResponse.json({ users: results, me: session.id });
}

// Adds a team member with a temporary password, shown once to the admin.
export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "admin") return NextResponse.json({ error: "Admins only." }, { status: 403 });

  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 100) : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase().slice(0, 200) : "";
  const role = (ROLES as readonly string[]).includes(body?.role) ? body.role : "field_user";

  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a name and a valid email address." }, { status: 400 });
  }

  const db = await getDb();
  const existing = await db.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (existing) {
    return NextResponse.json({ error: "Someone with that email already has a login." }, { status: 409 });
  }

  const tempPassword = generateTempPassword();
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO users (id, org_id, name, email, password_hash, role, must_change_password)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    )
    .bind(id, session.orgId, name, email, await hashPassword(tempPassword), role)
    .run();

  return NextResponse.json({ user: { id, name, email, role }, tempPassword }, { status: 201 });
}
