import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { verifySessionCookieValue, SESSION_COOKIE } from "@/lib/auth";
import { firstName } from "@/lib/names";
import { DashboardSummary } from "@/components/dashboard/dashboard-summary";

export default async function DashboardPage() {
  const cookieStore = await cookies();
  const session = await verifySessionCookieValue(cookieStore.get(SESSION_COOKIE.name)?.value);

  if (!session) {
    redirect("/login");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-5 p-4 sm:p-8">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-aqua">Hi, {firstName(session.name)}</h1>
          <p className="text-sm text-slate-600">Here’s what the team has been up to.</p>
        </div>
        <img src="/brand/logo.png" alt="Aqua Consultants" className="w-28 shrink-0 sm:w-36" />
      </header>

      <Link
        href="/projects"
        className="rounded-md bg-aqua px-4 py-3 text-center font-semibold text-white"
      >
        Go to projects to start a site visit
      </Link>

      <DashboardSummary />
    </main>
  );
}
