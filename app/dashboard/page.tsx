import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { verifySessionCookieValue, SESSION_COOKIE } from "@/lib/auth";
import LogoutButton from "./logout-button";

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const session = await verifySessionCookieValue(cookieStore.get(SESSION_COOKIE.name)?.value);

  if (!session) {
    redirect("/login");
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 sm:p-8 text-center">
      <img src="/brand/logo.png" alt="Aqua Consultants" className="mb-2 w-56" />
      <h1 className="text-2xl font-bold text-aqua">Welcome, {session.name}</h1>
      <p className="text-slate-600">
        Logged in as {session.email} ({session.role.replace("_", " ")})
      </p>
      <p className="max-w-md text-sm text-slate-500">
        Open a project to start a site visit, take photos and create a site
        note report.
      </p>
      <Link
        href="/projects"
        className="rounded-md bg-aqua px-4 py-2 font-medium text-white"
      >
        View Projects
      </Link>
      <Link
        href="/map"
        className="rounded-md border-2 border-aqua px-4 py-2 font-medium text-aqua"
      >
        🗺️ Site map
      </Link>
      <div className="flex flex-wrap justify-center gap-3 text-sm">
        {session.role === "admin" && (
          <Link href="/team" className="rounded-md border border-aqua px-3 py-1.5 text-aqua">
            Team logins
          </Link>
        )}
        <Link href="/account" className="rounded-md border border-aqua px-3 py-1.5 text-aqua">
          Change password
        </Link>
      </div>
      <LogoutButton />
    </main>
  );
}
