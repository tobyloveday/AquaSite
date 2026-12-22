// Shown in place of a map whose code couldn't load (no signal).
export function MapOffline() {
  return (
    <div className="flex h-64 w-full items-center justify-center rounded-md bg-slate-100 p-4 text-center text-sm text-slate-500">
      📴 The map needs signal. It will show next time you open this page with signal.
    </div>
  );
}
