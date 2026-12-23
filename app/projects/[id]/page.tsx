import { redirect } from "next/navigation";
import { projectHref } from "@/lib/links";

// Old project address: send to the current one.
export default async function OldProjectPage({ params }: { params: Promise<{ id: string }> }) {
  redirect(projectHref((await params).id));
}
