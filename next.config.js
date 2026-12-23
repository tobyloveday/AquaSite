/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
};

module.exports = nextConfig;

// Lets `next dev` read Cloudflare bindings (D1, etc.) from wrangler.jsonc
// via local Miniflare emulation, so no live Cloudflare account is needed
// for local development. No-ops in production.
const { initOpenNextCloudflareForDev } = require("@opennextjs/cloudflare");
// Locally, Cloudflare AI isn't connected (reading handwriting needs the live
// site), so `npm run dev` works without a Cloudflare login. Set
// CF_REMOTE_BINDINGS=1 to use the real one.
initOpenNextCloudflareForDev({ remoteBindings: process.env.CF_REMOTE_BINDINGS === "1" });
