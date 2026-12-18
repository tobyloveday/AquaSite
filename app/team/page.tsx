"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { inputClass } from "@/components/visit/fields";

type TeamUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  disabled: number;
  must_change_password: number;
};

const ROLE_LABELS: Record<string, string> = {
  field_user: "Field user",
  manager: "Manager",
  admin: "Admin",
};

export default function TeamPage() {
  const [users, setUsers] = useState<TeamUser[] | null>(null);
  const [me, setMe] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("field_user");
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<{ name: string; email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/users");
    if (res.status === 403) {
      setError("Only admins can manage team logins.");
      return;
    }
    if (!res.ok) {
      setError("Could not load the team.");
      return;
    }
    const data = await res.json();
    setUsers(data.users);
    setMe(data.me);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function addUser(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, role }),
    });
    setBusy(false);
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setError(data?.error ?? "Could not add user.");
      return;
    }
    setIssued({ name: data.user.name, email: data.user.email, password: data.tempPassword });
    setCopied(false);
    setName("");
    setEmail("");
    setRole("field_user");
    load();
  }

  async function act(user: TeamUser, action: string, extra: Record<string, string> = {}) {
    if (action === "reset_password" && !confirm(`Reset the password for ${user.name}?`)) return;
    if (action === "disable" && !confirm(`Disable ${user.name}'s login? They will be signed out.`)) return;
    setError(null);
    const res = await fetch(`/api/users/${user.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setError(data?.error ?? "That didn't work.");
      return;
    }
    if (data?.tempPassword) {
      setIssued({ name: user.name, email: user.email, password: data.tempPassword });
      setCopied(false);
    }
    load();
  }

  const loginUrl = typeof window !== "undefined" ? `${window.location.origin}/login` : "/login";
  const shareText = issued
    ? `Your AquaSite login\n\nLog in at: ${loginUrl}\nEmail: ${issued.email}\nTemporary password: ${issued.password}\n\nYou'll be asked to choose your own password when you first log in.`
    : "";

  async function shareDetails() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "AquaSite login", text: shareText });
        return;
      } catch {
        /* fall through to copy */
      }
    }
    await navigator.clipboard.writeText(shareText);
    setCopied(true);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-5 p-5">
      <div className="flex items-center justify-between">
        <img src="/brand/logo.png" alt="Aqua Consultants" className="w-40" />
        <Link href="/dashboard" className="text-sm text-aqua underline">
          Dashboard
        </Link>
      </div>
      <h1 className="text-xl font-semibold text-aqua">Team logins</h1>
      <p className="text-sm text-slate-600">
        Add a colleague here and send them the temporary password. They choose
        their own password the first time they log in.
      </p>

      {error && <p className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {issued && (
        <section className="rounded-lg border-2 border-aqua-green bg-aqua-green/10 p-4">
          <h2 className="font-semibold text-aqua">Login details for {issued.name}</h2>
          <p className="mt-1 text-sm text-slate-700">
            Email: <strong>{issued.email}</strong>
          </p>
          <p className="text-sm text-slate-700">
            Temporary password:{" "}
            <code className="rounded bg-white px-1.5 py-0.5 text-base" data-testid="temp-password">
              {issued.password}
            </code>
          </p>
          <p className="mt-2 text-xs text-slate-600">
            This is shown once. Send it to them now (e.g. by Teams or text).
          </p>
          <div className="mt-3 flex gap-2">
            <button onClick={shareDetails} className="rounded-md bg-aqua px-3 py-1.5 text-sm font-medium text-white">
              {copied ? "Copied ✓" : "Share / copy details"}
            </button>
            <button onClick={() => setIssued(null)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">
              Done
            </button>
          </div>
        </section>
      )}

      <form onSubmit={addUser} className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="font-semibold text-aqua-blue">Add a team member</h2>
        <input placeholder="Full name" required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        <input placeholder="Work email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
        <select value={role} onChange={(e) => setRole(e.target.value)} className={inputClass} aria-label="Role">
          <option value="field_user">Field user</option>
          <option value="manager">Manager</option>
          <option value="admin">Admin – can also manage team logins</option>
        </select>
        <button type="submit" disabled={busy} className="rounded-md bg-aqua px-4 py-2 font-medium text-white disabled:opacity-60">
          {busy ? "Adding…" : "Add and create temporary password"}
        </button>
      </form>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold text-aqua-blue">Team ({users?.length ?? "…"})</h2>
        {users?.map((u) => (
          <div key={u.id} className={`rounded-lg border bg-white p-3 shadow-sm ${u.disabled ? "opacity-60" : ""}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="font-medium text-slate-800">
                  {u.name} {u.id === me && <span className="text-xs text-slate-500">(you)</span>}
                </p>
                <p className="text-sm text-slate-500">{u.email}</p>
              </div>
              <div className="flex gap-1 text-xs">
                {u.disabled ? (
                  <span className="rounded bg-slate-200 px-2 py-0.5">Disabled</span>
                ) : u.must_change_password ? (
                  <span className="rounded bg-aqua-orange/20 px-2 py-0.5 text-amber-800">Not logged in yet</span>
                ) : null}
              </div>
            </div>
            {u.id !== me && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <select
                  value={u.role}
                  onChange={(e) => act(u, "set_role", { role: e.target.value })}
                  className="rounded-md border border-slate-300 px-2 py-1"
                  aria-label={`Role for ${u.name}`}
                >
                  {Object.entries(ROLE_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
                <button onClick={() => act(u, "reset_password")} className="rounded-md border border-aqua px-2 py-1 text-aqua">
                  Reset password
                </button>
                <button
                  onClick={() => act(u, u.disabled ? "enable" : "disable")}
                  className="rounded-md border border-slate-300 px-2 py-1 text-slate-700"
                >
                  {u.disabled ? "Enable" : "Disable"}
                </button>
              </div>
            )}
            {u.id === me && <p className="mt-1 text-xs text-slate-500">{ROLE_LABELS[u.role] ?? u.role}</p>}
          </div>
        ))}
      </section>
    </main>
  );
}
