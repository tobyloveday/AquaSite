"use client";

import { Suspense, useState } from "react";
import LogoutButton from "@/components/logout-button";
import { useRouter, useSearchParams } from "next/navigation";
import { inputClass } from "@/components/visit/fields";

function AccountForm() {
  const router = useRouter();
  const first = useSearchParams().get("first") === "1";
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (next !== confirm) {
      setError("The new passwords don't match.");
      return;
    }
    setSaving(true);
    const res = await fetch("/api/account/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: current, newPassword: next }),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      setError(data?.error ?? "Could not change password.");
      return;
    }
    setDone(true);
    if (first) router.push("/dashboard");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-5 p-6">
      <img src="/brand/logo.png" alt="Aqua Consultants" className="w-48" />
      <h1 className="text-xl font-semibold text-aqua">
        {first ? "Set your own password" : "Account · change password"}
      </h1>
      {first && (
        <p className="text-sm text-slate-600">
          You logged in with a temporary password. Choose a new one (at least
          10 characters) to carry on.
        </p>
      )}
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
          {first ? "Temporary password" : "Current password"}
          <input type={show ? "text" : "password"} autoCapitalize="none" spellCheck={false} autoComplete="current-password" required value={current}
            onChange={(e) => setCurrent(e.target.value)} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
          New password
          <input type={show ? "text" : "password"} autoCapitalize="none" spellCheck={false} autoComplete="new-password" required minLength={10} value={next}
            onChange={(e) => setNext(e.target.value)} className={inputClass} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
          Confirm new password
          <input type={show ? "text" : "password"} autoCapitalize="none" spellCheck={false} autoComplete="new-password" required minLength={10} value={confirm}
            onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4 accent-aqua" />
          Show passwords
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {done && !first && <p className="text-sm text-aqua-green">Password changed.</p>}
        <button type="submit" disabled={saving}
          className="rounded-md bg-aqua px-4 py-2 font-medium text-white disabled:opacity-60">
          {saving ? "Saving…" : "Save new password"}
        </button>
      </form>
      {!first && (
        <div className="border-t border-slate-200 pt-4">
          <LogoutButton />
        </div>
      )}
    </main>
  );
}

export default function AccountPage() {
  return (
    <Suspense>
      <AccountForm />
    </Suspense>
  );
}
