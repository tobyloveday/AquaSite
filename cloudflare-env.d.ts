// Declares the bindings available on `env` at runtime, matching wrangler.jsonc.
// Imports only the specific types needed from @cloudflare/workers-types rather
// than referencing the whole package, since its ambient globals (Request,
// Response, fetch, ...) conflict with the DOM types Next.js needs elsewhere.
import type { Ai, D1Database, R2Bucket } from "@cloudflare/workers-types";

declare global {
  interface CloudflareEnv {
    DB: D1Database;
    PHOTOS: R2Bucket;
    SESSION_SECRET: string;
    // Optional: what3words API key (Cloudflare secret). Without it, sites get
    // a grid reference but no what3words address.
    W3W_API_KEY?: string;
    // Optional: Met Office Weather DataHub key (Cloudflare secret) for
    // filling in a visit's weather. Without it, weather is picked by hand.
    METOFFICE_API_KEY?: string;
    // Cloudflare Workers AI, used to read photos of handwritten notes.
    AI?: Ai;
  }
}

export {};
