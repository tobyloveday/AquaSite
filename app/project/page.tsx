"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import ProjectDetailPage from "./project-page";

function WithId() {
  const id = useSearchParams().get("id") ?? "";
  return <ProjectDetailPage key={id} projectId={id} />;
}

export default function Page() {
  return (
    <Suspense>
      <WithId />
    </Suspense>
  );
}
