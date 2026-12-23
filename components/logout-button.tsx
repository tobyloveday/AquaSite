"use client";

import { useRouter } from "next/navigation";
import { clearOfflineData, pendingCount } from "@/lib/offline/queue";

export default function LogoutButton() {
  const router = useRouter();

  async function handleLogout() {
    const waiting = await pendingCount().catch(() => 0);
    if (
      waiting > 0 &&
      !window.confirm(
        `${waiting} item${waiting === 1 ? " hasn’t" : "s haven’t"} uploaded yet. Logging out deletes ${waiting === 1 ? "it" : "them"} from this phone. Log out anyway?`
      )
    )
      return;
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    await clearOfflineData();
    router.push("/login");
    router.refresh();
  }

  return (
    <button
      onClick={handleLogout}
      className="rounded-md border border-slate-300 px-4 py-2 font-medium text-slate-700"
    >
      Log out
    </button>
  );
}
