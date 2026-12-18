// Small form building blocks shared by the visit screens.

import type { ReactNode } from "react";

export const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base focus:border-aqua focus:outline-none focus:ring-1 focus:ring-aqua";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium text-slate-700">
      {label}
      {children}
    </label>
  );
}

export function Card({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export function SaveButton({
  dirty,
  saving,
  onClick,
  label = "Save",
}: {
  dirty: boolean;
  saving: boolean;
  onClick: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!dirty || saving}
      className="rounded-md bg-aqua px-4 py-2 text-sm font-medium text-white disabled:bg-slate-300"
    >
      {saving ? "Saving…" : dirty ? label : "Saved ✓"}
    </button>
  );
}
