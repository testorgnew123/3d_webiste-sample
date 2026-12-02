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
| Data | Supabase: Postgres + RLS, Auth, Storage |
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
2. Start local Supabase:
   ```bash
   npm run db:start
   ```
   Ports are 44521–44529 because Windows reserves 54322+ on many machines. The first start applies `supabase/migrations` and `supabase/seed.sql`.
3. Create `.env.local` from `.env.example` and fill in the values printed by:
   ```bash
   npx supabase status -o env
   ```
4. Load the plots and create an admin login:
   ```bash
   npm run plots:sync -- --demo-statuses
   npm run staff:create -- --email you@example.com --password '<12+ chars>'
   ```
   `--demo-statuses` is for sample data only.
5. Start the app:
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
npm test           # units, money, EMI, PLC, geo transform, CSV, public-DTO privacy
npm run test:e2e   # Playwright on the running dev stack, desktop + mobile
```

The end-to-end tests cover:
- deep links and tap-vs-drag picking in 2D and 3D
- search and the map view
- the no-WebGL fallback
- lead validation and storage
- admin edits reaching visitors, with stale edits refused
- the status history
- gallery uploads
- the public key being unable to read or write the database

## Deploying (Netlify)

1. **Supabase**: create a project (Mumbai, ap-south-1, for visitors in India). Then push the schema and the sample content from `supabase/seed.sql`:
   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   npx supabase db push --remote --include-seed
   ```
   Under Auth settings, turn off sign-ups.
2. **Plots and an admin login**: put the hosted project's URL and keys in `.env.production.local` (same names as `.env.example`; git ignores it), then:
   ```bash
   npx tsx --env-file=.env.production.local scripts/sync-plots.mts --demo-statuses
   npx tsx --env-file=.env.production.local scripts/create-staff.mts --email you@example.com --password '<12+ chars>'
   ```
3. **Netlify**: Add new site → Import an existing project → GitHub → this repository. `netlify.toml` sets the build (`npm run build` on Node 24), and Netlify applies its Next.js runtime automatically. Before the first deploy, add these environment variables:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`: the build reads the database, so it fails without them.
   - `LEAD_HASH_SALT`: any random string of 32+ characters.
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`: without them the live site refuses the enquiry and visit forms.
   - Optional: `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`, `RESEND_API_KEY`, `LEAD_FROM_EMAIL`.

   After the first deploy, set `NEXT_PUBLIC_SITE_URL` to the site's address (for example `https://<name>.netlify.app`) and redeploy, so share links and previews point at it. Put the same address in Supabase → Authentication → URL Configuration → Site URL.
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

- **Public access**: the database `anon` role has no grants at all. Every public read and write goes through the Next.js server with the secret key, after validation, Turnstile and an IP-hash rate limit.
- **Staff access**: staff sign in with Supabase Auth, and RLS only lets in users listed in the `staff` table.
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
