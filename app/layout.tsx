import type { Metadata } from "next";
import { Suspense } from "react";
import { cookies } from "next/headers";
import "./globals.css";
import { AppNav } from "@/components/app-nav";
import { OfflineSync } from "@/components/offline-sync";
import { verifySessionCookieValue, SESSION_COOKIE } from "@/lib/auth";

export const metadata: Metadata = {
  title: "AquaSite",
  description: "Site progress photo capture for civil & water infrastructure projects",
  manifest: "/manifest.json",
};

export const viewport = {
  themeColor: "#124B6C",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await verifySessionCookieValue((await cookies()).get(SESSION_COOKIE.name)?.value);
  return (
    <html lang="en-GB">
      <body className={`bg-slate-50 text-slate-900 antialiased ${session ? "pb-20" : ""}`}>
        {children}
        {session && (
          <Suspense>
            <AppNav isAdmin={session.role === "admin"} />
            <OfflineSync userName={session.name} />
          </Suspense>
        )}
      </body>
    </html>
  );
}
