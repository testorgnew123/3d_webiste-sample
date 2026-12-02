# Township Showroom

An interactive 3D master plan for a plotted township with live plot availability and a lead-capture flow, plus a small admin for the sales team.

- **Showroom (`/`)**: 3D and 2D plan, satellite map, plot details with every side measured, filters, search, live status, EMI calculator, enquiry and site-visit forms, WhatsApp, guided tour, gallery and amenities. RERA details are shown on every page.
- **Plot pages (`/plot/<no>`)**: shareable links with their own preview image, so brokers can send a single plot on WhatsApp.
- **Admin (`/admin`)**:
  - Plots: status, rates, fixed prices, PLC, facing and type overrides, notes, bulk updates, CSV import and export.
  - Leads.
  - Content: amenities, tour stops (camera captured in 3D), gallery and brochure uploads, nearby places.
  - Settings: project details, legal text, contacts, pricing visibility, map placement.
- **Layout importer (`tools/`)**: turns the architect's DXF (or a vector PDF, or QGIS GeoJSON) into the plan geometry, plus an HTML report that flags problems.

This repository is the demo build: "Sample Township", generated from the synthetic layout in `tools/sample/`, with demo plot statuses. Nothing in it is a real project.

## Stack

| Part | Technology |
|---|---|
| Web | Next.js 16 (App Router, Cache Components), React 19, Tailwind 4, shadcn/ui |
| 3D | three.js, React Three Fiber, drei, camera-controls, troika text |
| Data | Neon Postgres (postgres.js); Docker Postgres for local development |
| Staff login | Neon Auth (managed Better Auth) |
| Uploads | Netlify Blobs; a local `.media/` folder in development |
| Map | Google Maps JS (loaded only when the Map tab opens) |
| Forms | Cloudflare Turnstile; Resend for lead emails |
| Importer | Python 3.12: ezdxf, shapely, PyMuPDF (run with uv) |
| Tests | pytest, Vitest, Playwright |

## Run it locally

You need Node 24, Python 3.12 with [uv](https://docs.astral.sh/uv/), and Docker.

1. Install dependencies:
   ```bash
   npm install
   (cd tools && uv sync)
   ```
2. Create `.env.local` from `.env.example`. The default `DATABASE_URL` already points at the local database.
3. Start Postgres in Docker, then create the tables and load the sample content:
   ```bash
   npm run db:start
   npm run db:reset
   ```
   The database listens on port 44522. `db:reset` drops everything, applies `db/migrations` and loads `db/seed.sql`. It refuses to run against anything but a local database. Later schema changes go in new files under `db/migrations` and are applied with `npm run db:migrate`.
4. Load the plots:
   ```bash
   npm run plots:sync -- --demo-statuses
   ```
   `--demo-statuses` is for sample data only.
5. For the admin, staff log in through Neon Auth, which is hosted by Neon even in development:
   - In your Neon project, create a `dev` branch and turn on Auth for it.
   - Put its Auth URL in `NEON_AUTH_BASE_URL`, and a random 32+ character string in `NEON_AUTH_COOKIE_SECRET`.
   - Then create a login:
     ```bash
     npm run staff:create -- --email you@example.com --password '<12+ chars>'
     ```

   Without these settings the showroom works normally and the admin stays locked.
6. Start the app:
   ```bash
   npm run dev
   ```
   Open http://localhost:3001. The admin is at http://localhost:3001/admin.

## Importing the client's layout

1. Send the architect `docs/architect-layer-contract.md` and ask for a DXF plus the area statement.
2. Run the importer:
   ```bash
   npm run layout:import -- path/to/plan.dxf --statement path/to/area-statement.csv --north 0
   ```
   - `--north` is the clockwise angle from "up" on the drawing to true north.
   - Use `--units ft|m` if the DXF has no units set.
   - Use `--config my-layers.json` if layer names differ.
3. Open `tools/out/import-report.html` and fix anything flagged:
   - plot numbers without a polygon
   - area mismatches above 2% against the statement
   - unnumbered polygons
   - unit doubts

   Re-run the importer until the report is clean.
4. Sync the database:
   ```bash
   npm run plots:sync
   ```
   New plots are added and missing ones are deactivated. Status and prices of existing plots are never touched.
5. Commit `src/data/layout.json` and deploy.

DWG files must be converted to DXF first (ODA File Converter, free). For raster scans, trace the plots in QGIS and export GeoJSON with a `role` property (`plot`, `boundary`, `road`, `park`, `amenity`) and `no` on each plot.

## Tests

```bash
npm run test:py    # importer: geometry, DXF edge cases (gaps, arcs, mirrored blocks, OCS), units
npm test           # units, money, EMI, PLC, geo transform, CSV, public-DTO privacy, upload rules
npm run test:e2e   # Playwright on the running dev stack, desktop + mobile
```

The end-to-end tests cover:
- deep links and tap-vs-drag picking in 2D and 3D
- search and the map view
- the no-WebGL fallback
- lead validation and storage
- signed-out visitors being kept out of the admin, and sign-up being refused
- with a Neon Auth `dev` branch configured: admin edits reaching visitors, stale edits refused, the status history, and gallery uploads. These tests are skipped, with a reason, until it is configured.

## Deploying (Netlify)

1. **Neon**: create a project in AWS us-east-2, next to Netlify's default functions region, and turn on **Auth** for its `main` branch (email and password).
   - Put the branch's **pooled** connection string as `DATABASE_URL` in `.env.production.local`, along with its Auth URL as `NEON_AUTH_BASE_URL`. Use the same names as `.env.example`; git ignores the file.
   - Then create the tables and load the sample content and plots:
     ```bash
     npx tsx --env-file=.env.production.local scripts/db.mts migrate
     npx tsx --env-file=.env.production.local scripts/db.mts seed
     npx tsx --env-file=.env.production.local scripts/sync-plots.mts --demo-statuses
     ```
2. **An admin login** on the live branch:
   ```bash
   npx tsx --env-file=.env.production.local scripts/create-staff.mts --email you@example.com --password '<12+ chars>'
   ```
   Afterwards you can switch off "Sign-up with Email" for the branch in the Neon Console. The site already refuses sign-ups, and only people in the `staff` table can open the admin.
3. **Netlify**: Add new site → Import an existing project → GitHub → this repository. `netlify.toml` sets the build (`npm run build` on Node 24), and Netlify applies its Next.js runtime automatically. Uploads go to the site's Netlify Blobs store, which needs no setup. Before the first deploy, add these environment variables:
   - `DATABASE_URL`: the pooled connection string. The build reads the database, so it fails without it.
   - `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`: the admin stays locked without them.
   - `LEAD_HASH_SALT`: any random string of 32+ characters.
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`: without them the live site refuses the enquiry and visit forms.
   - Optional: `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`, `RESEND_API_KEY`, `LEAD_FROM_EMAIL`.

   After the first deploy:
   - Set `NEXT_PUBLIC_SITE_URL` to the site's address (for example `https://<name>.netlify.app`) and redeploy, so share links and previews point at it.
   - Add the same address to the trusted domains in Neon Auth. Sign-in from any other domain is refused.
4. **Google Maps**: in the client's Google Cloud account:
   - Create a key restricted by HTTP referrer.
   - Set daily quotas per API.
   - Create a Map ID and put it in `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`.
5. **Cloudflare Turnstile** and **Resend**: use production keys, and verify the sender domain in Resend.
6. **In `/admin`**: fill in Settings:
   - RERA and approval numbers, disclaimer
   - WhatsApp number and lead email
   - pricing visibility
   - map control points (the surveyor's DGPS corners)

   Then upload media and set the tour stops.

## Security model

- **Public access**: browsers never reach the database; it has no public API. Every public read and write goes through the Next.js server, after validation, Turnstile and an IP-hash rate limit.
- **Staff access**:
  - Staff sign in with Neon Auth.
  - Only users listed in the `staff` table get into the admin, and every admin page, action, export and upload checks this.
  - The site refuses sign-ups.
  - Failed sign-ins are throttled: 5 per email and 10 per network in 15 minutes.
- **Uploads**: images and PDFs only, 4 MB at most, served from `/media/...` with their stored content type.
- **Edits**: plot edits use optimistic locking, so a stale edit is refused. A trigger records every status change in `plot_status_history`.
- **What visitors receive**:
  - Explicit DTOs only.
  - Prices and rates are never sent unless "Show prices" is on.
  - Internal notes and the lead email never leave the server.
- **Lead records**: each lead stores the consent text version it agreed to (DPDP), its UTM and broker `?ref=`, and a hashed IP. Raw IPs are never stored.

## Known limits

- The map shows a development watermark until a Google Maps key is set.
- Unknown plot URLs return a "not found" page with `noindex` but HTTP 200, because streaming starts before the check.
- Not in v1 (planned later):
  - GLB scenery
  - automatic hold expiry
  - full cost sheet
  - OTP verification
  - partner password and referral dashboards
  - lead assignment
  - an in-admin polygon tracer
