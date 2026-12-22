"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ClientField } from "@/components/project/client-field";
import { LocationField, type Gps } from "@/components/project/location-field";
import { parseGridRef } from "@/lib/osgb";

const fieldClass = "rounded-md border border-slate-300 px-3 py-2";

export default function NewProjectPage() {
  const router = useRouter();
  const [projectCode, setProjectCode] = useState("");
  const [projectName, setProjectName] = useState("");
  const [client, setClient] = useState("");
  const [otherClient, setOtherClient] = useState(false);
  const [location, setLocation] = useState("");
  const [gps, setGps] = useState<Gps | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);

    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectCode, projectName, client, location }),
    }).catch(() => null);

    if (!res?.ok) {
      const data = await res?.json().catch(() => null);
      setError(data?.error ?? "Something went wrong. Please try again.");
      setSubmitting(false);
      return;
    }
    const { project } = await res.json();

    // Put the site on the map from the phone's GPS or a typed grid reference.
    const pin = gps
      ? { lat: gps.lat, lng: gps.lng, accuracy: gps.accuracy }
      : parseGridRef(location)
        ? { gridRef: location }
        : null;
    if (pin) {
      await fetch(`/api/projects/${project.id}/location`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pin),
      }).catch(() => null);
    }

    router.push(`/projects/${project.id}`);
    router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 p-4 sm:p-8">
      <h1 className="text-2xl font-bold text-aqua">New Project</h1>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          Project code
          <input
            type="text"
            required
            value={projectCode}
            onChange={(event) => setProjectCode(event.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-slate-700">
          Project name
          <input
            type="text"
            required
            value={projectName}
            onChange={(event) => setProjectName(event.target.value)}
            className={fieldClass}
          />
        </label>
        <ClientField
          value={client}
          other={otherClient}
          onChange={(value, other) => {
            setClient(value);
            setOtherClient(other);
          }}
        />
        <LocationField
          value={location}
          gps={gps}
          onChange={(value, next) => {
            setLocation(value);
            setGps(next);
          }}
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-aqua px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {submitting ? "Creating…" : "Create Project"}
        </button>
      </form>
    </main>
  );
}
