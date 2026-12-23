"use client";

// Small, single-colour charts for the dashboard. Each chart plots one measure,
// so all bars share the brand navy and no legend is needed.

import { useState } from "react";
import Link from "next/link";

export function StatTile({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-2xl font-bold tabular-nums text-aqua">{value.toLocaleString("en-GB")}</p>
      <p className="text-sm font-medium text-slate-700">{label}</p>
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </div>
  );
}

export function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
      <div>
        <h2 className="font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1];
const monthLong = (ym: string) =>
  new Date(`${ym}-01T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Columns for the last 12 months. Tap or hover a month to see its count.
export function MonthlyColumns({ data }: { data: { month: string; visits: number }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.visits));
  const top = niceMax(max);
  const H = 120;

  return (
    <div>
      <div className="relative" style={{ height: H + 4 }}>
        {/* Gridlines: baseline, half and top */}
        {[0, 0.5, 1].map((f) => (
          <div
            key={f}
            className="absolute inset-x-0 flex items-center gap-1"
            style={{ bottom: f * H - 6 }}
            aria-hidden="true"
          >
            <span className="w-5 text-right text-[10px] tabular-nums text-slate-400">{Math.round(top * f)}</span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>
        ))}
        <div className="absolute bottom-0 left-6 right-0 flex h-full items-end gap-[2px]">
          {data.map((d, i) => {
            const h = d.visits ? Math.max(3, (d.visits / top) * H) : 0;
            const on = active === i;
            return (
              <button
                key={d.month}
                type="button"
                className="relative flex h-full flex-1 items-end justify-center focus:outline-none"
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                onClick={() => setActive(on ? null : i)}
                aria-label={`${monthLong(d.month)}: ${plural(d.visits, "visit")}`}
              >
                {on && (
                  <span
                    className="pointer-events-none absolute z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs text-white shadow"
                    style={{ bottom: h + 6, left: i > data.length / 2 ? "auto" : 0, right: i > data.length / 2 ? 0 : "auto" }}
                  >
                    {monthLong(d.month)}: <strong>{plural(d.visits, "visit")}</strong>
                  </span>
                )}
                <span
                  className={`w-full max-w-[24px] rounded-t ${on ? "bg-aqua-dark" : "bg-aqua"}`}
                  style={{ height: h }}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div className="ml-6 mt-1 flex gap-[2px]" aria-hidden="true">
        {data.map((d) => (
          <span
            key={d.month}
            className="min-w-0 flex-1 text-center text-[9px] leading-tight tracking-tight text-slate-500 sm:text-[11px]"
          >
            {monthName(d.month)}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Site visits per month</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.month}>
              <th scope="row">{monthLong(d.month)}</th>
              <td>{d.visits}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// A round top for the axis whose halfway mark is a whole number too.
function niceMax(n: number) {
  if (n <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(n)));
  for (const m of [1, 2, 3, 4, 5, 6, 8, 10]) {
    const top = m * step;
    if (top >= n && Number.isInteger(top / 2)) return top;
  }
  return 10 * step;
}

export type BarRow = { key: string; label: string; value: number; href?: string; strong?: boolean; detail?: string };

// Ranked horizontal bars with the count at each bar's tip.
export function BarList({ rows, unit = "visit" }: { rows: BarRow[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r) => {
        const label = (
          <span className={`block truncate text-sm ${r.strong ? "font-semibold text-slate-900" : "text-slate-700"}`}>
            {r.label}
          </span>
        );
        return (
          <li key={r.key} title={`${r.label}: ${plural(r.value, unit)}${r.detail ? ` · ${r.detail}` : ""}`}>
            {r.href ? (
              <Link href={r.href} className="hover:underline">
                {label}
              </Link>
            ) : (
              label
            )}
            <div className="mt-1 flex items-center gap-2">
              <span
                className="h-3 rounded-r bg-aqua"
                style={{ width: `${Math.max(2, (r.value / max) * 85)}%` }}
                aria-hidden="true"
              />
              <span className="text-xs font-medium tabular-nums text-slate-700">
                {r.value}
                <span className="sr-only"> {unit}s</span>
              </span>
            </div>
            {r.detail && <p className="text-[11px] text-slate-500">{r.detail}</p>}
          </li>
        );
      })}
    </ul>
  );
}
