import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifySessionCookieValue, SESSION_COOKIE } from "@/lib/auth";

// Landing page for people who aren't logged in. Logged-in users go straight
// to their dashboard.
export default async function Home() {
  const session = await verifySessionCookieValue((await cookies()).get(SESSION_COOKIE.name)?.value);
  if (session) redirect("/dashboard");

  return (
    <main className="relative flex min-h-[100dvh] flex-col overflow-hidden bg-aqua-dark text-white">
      {/* Map of Great Britain with the OS 100 km grid */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-br from-aqua via-aqua-dark to-[#0b2a45]"
      />
      <img
        src="/brand/gb-map.svg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[55%_60%] scale-[1.7] origin-[52%_64%] lg:scale-100 lg:object-contain lg:object-[75%_50%]"
      />
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#0b2a45] via-transparent to-transparent" />

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center gap-6 px-5 py-10 lg:items-start lg:pl-[10%]">
        <div className="w-full max-w-sm rounded-2xl bg-white/95 p-6 text-center shadow-2xl ring-1 ring-white/40 backdrop-blur">
          <img src="/brand/logo.png" alt="Aqua Consultants" className="mx-auto w-56" />
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-aqua">AquaSite</h1>
          <p className="mt-2 text-sm text-slate-600">
            Site notes, photos and reports for civil, water and infrastructure projects.
          </p>
          <Link
            href="/login"
            className="mt-6 block rounded-lg bg-aqua px-4 py-3 text-lg font-semibold text-white shadow hover:bg-aqua-dark"
          >
            Log in
          </Link>
        </div>

        <ul className="flex max-w-sm flex-wrap justify-center gap-2 lg:justify-start text-xs font-medium text-white/90">
          {["📝 Site notes", "📷 Photos & mark-up", "📍 OS grid references", "📄 Word & PDF reports", "📴 Works offline"].map(
            (t) => (
              <li key={t} className="rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/20 backdrop-blur-sm">
                {t}
              </li>
            )
          )}
        </ul>
      </div>

      <p className="relative z-10 pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-xs text-white/60">
        For Aqua Consultants staff
      </p>
    </main>
  );
}
