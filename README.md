# AquaSite

Site progress photo capture for civil engineering, water, wastewater, highways and infrastructure projects.

See `AquaSite_Product_Specification.md` (in the repo root, once you add it) for the full product spec, architecture, database design and user journeys.

## What's in this starter

- **Next.js 14** (App Router) + **TypeScript**
- **Tailwind CSS** for styling
- A basic `manifest.json` so the app is installable as a PWA on Android and iPhone
- Empty `lib/` and `components/` folders ready for the real features (auth, camera capture, map, offline sync, etc.)

## Running it locally

You'll need [Node.js](https://nodejs.org) installed (LTS version).

```bash
npm install
npm run dev
```

Then open http://localhost:3000 in your browser.

## Deploying

Runs on **Cloudflare Workers** (free plan), built by Cloudflare straight from this GitHub repo (Workers Builds):

- Build command: `npm run build` (or `npm run cf:build`, the same thing). This runs the OpenNext build, which runs `next build` via `npm run build:next` (see `open-next.config.ts`)
- Deploy command: `npx wrangler deploy` (previews: `npx wrangler preview`)

Already set up on the Cloudflare account: D1 database `aquasite-db` (migrations applied), R2 bucket `aquasite-photos`, and the `SESSION_SECRET` secret.

For local dev, `SESSION_SECRET` comes from `.dev.vars` (not committed). Create it with a line like `SESSION_SECRET=any-local-value`.

New database migrations: `npx wrangler d1 migrations apply aquasite-db --remote`.

> `build` passes `--dangerouslyUseUnsupportedNextVersion` because Next.js 15 is now out of support. Upgrade to Next.js 16 and drop the flag.

## Status

Working: login, projects, site visits, photo capture (online only; photos are resized on the phone to 2,500 px, `lib/compress-photo.ts`), and the **site note report**:

- Visit details: date, time on/off site, attendees, weather, purpose of visit (dropdown, `VISIT_PURPOSES`), actions
- Site notes under standard headings (`NOTE_SECTIONS` in `lib/site-notes.ts`), with voice dictation via the browser's built-in speech recognition (`lib/use-dictation.ts`)
- Per-photo description and dimensions
- Photo markup: arrows, circles, boxes, freehand pen and text labels (`components/visit/markup-editor.tsx`, `lib/markup.ts`). The original is kept; the marked-up JPEG is stored alongside it and used in reports
- Word (.docx) and PDF report built on the phone (`lib/report/`), shared via the phone's share sheet so users can email it to themselves. Styled to the Aqua Consultants report template (`lib/brand.ts`, `public/brand/`, Poppins in `public/fonts/`, OFL licence)
- Export all photos as a .zip (full-size originals, marked-up copies and a photo log CSV), `lib/report/photos-zip.ts`
- Site map (`/map`): every project with a site location, on OpenStreetMap via Leaflet. Each project's location is set from the phone's GPS or a typed OS grid reference; the grid reference is worked out locally (`lib/osgb.ts`) and a what3words address is looked up only if a `W3W_API_KEY` Cloudflare secret is set (optional, currently not used; `lib/site-location.ts`)
- Team logins: admins add people on `/team`, which issues a one-time temporary password; users must set their own on first login (`/account`). Admins can reset passwords, change roles and disable logins (disabling or a role change takes effect immediately for all API calls)
- Permissions: everyone in the organisation can view every visit, create its report and export its photos; only the person who started a visit, or an admin or manager, can change it (`canEditVisit` in `lib/visits.ts`, enforced in every edit route)

Not yet built: PDF documents saved for offline use on site, offline capture/sync, map view.
