"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import VisitPage from "./visit-page";

function WithId() {
  const id = useSearchParams().get("id") ?? "";
  return <VisitPage key={id} visitId={id} />;
}

export default function Page() {
  return (
    <Suspense>
      <WithId />
    </Suspense>
  );
}
