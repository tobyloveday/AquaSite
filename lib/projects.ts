export type ProjectInput = {
  projectCode: string;
  projectName: string;
  client: string;
  location: string;
};

// Reads and trims the project fields from a request body. Returns null if any is missing.
export function cleanProjectInput(body: unknown): ProjectInput | null {
  const b = (body ?? {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
  const input = {
    projectCode: text(b.projectCode),
    projectName: text(b.projectName),
    client: text(b.client),
    location: text(b.location),
  };
  return input.projectCode && input.projectName && input.client && input.location ? input : null;
}

export const PROJECT_FIELDS_REQUIRED = "Project code, name, client and location are all required.";
export const PROJECT_CODE_TAKEN = "A project with that code already exists.";
