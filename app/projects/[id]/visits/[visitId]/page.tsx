import { redirect } from "next/navigation";
import { visitHref } from "@/lib/links";

// Old visit address: send to the current one.
export default async function OldVisitPage({ params }: { params: Promise<{ visitId: string }> }) {
  redirect(visitHref((await params).visitId));
}
