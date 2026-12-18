import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default {
  ...defineCloudflareConfig(),
  // `npm run build` runs the OpenNext build (so Cloudflare's production and
  // preview builds both work with their default command), and OpenNext in
  // turn runs the plain Next.js build through this script.
  buildCommand: "npm run build:next",
};
