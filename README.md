# AtlasCut — Travel Studio

Independent, local-first travel map video editor built with React, TypeScript, Vite, Zustand, Dexie/IndexedDB, MapLibre GL JS, Natural Earth TopoJSON, WebCodecs, and Mediabunny.

## Live Deployment

- **Zoho Catalyst AppSail**: https://travelstudio-50049625545.development.catalystappsail.in
- **Security Architecture**: All external API keys (`GEMINI_API_KEY`, `MAPTILER_KEY`, `ORS_API_KEY`) stay strictly on the Node.js backend (`apps/api` / Catalyst AppSail). MapTiler vector/satellite styles, TileJSON, sprites, glyphs, and tiles are served via allowlisted same-origin proxy endpoints (`/api/map/style` and `/api/map/proxy`), so **zero API keys** are embedded in the frontend JS bundle or browser network requests.

---

## Workspace Structure

- `apps/web`: React + TypeScript + Vite frontend (Home, Templates gallery, 3-column desktop & responsive tablet/phone editor, MapLibre + Canvas2D shared renderer, audio engine, Dexie persistence, WebCodecs MP4 export UI).
- `apps/api`: Node HTTP API & secure MapTiler proxy (`/api/health`, `/api/places`, `/api/drive`, `/api/itinerary`, `/api/map/style`, `/api/map/proxy`) + static asset serving in production.
- `packages/project`: Zod schema v1, immutable `applyProjectCommand` reducer, leg/media invariants, and central export entitlements.
- `packages/geo`: Place gazetteer & coordinate parser, Haversine & great-circle SLERP sampling, antimeridian unwrapping/splitting, GPX/KML/KMZ parsing, Google Maps link parser, and routing/geocoding adapters.
- `packages/timeline`: Pure shot compiler (`compileProject`), random-access frame sampler (`sampleTimelineForProject`), and clip-constrained speed/duration bisection solver.
- `packages/render`: Shared Canvas2D renderer (Flat, 3D Globe, Flyover modes; 28 map styles; 20 vehicle silhouettes + avatars; 30 sign styles; weather particles; HUD; photo/PiP/split-blend video overlays; 5 ending recap layouts) + GLB 2.0 validator.
- `packages/export`: WebCodecs H.264/AVC + 48 kHz AAC audio mixer + Mediabunny MP4 muxer.
- `scripts/prepare-catalyst.mjs`: Verifies zero API keys exist in `apps/web/dist`, copies the built frontend to `appsail/public`, and generates gitignored `appsail/app-config.json` from `.env`.

---

## How to Get the API Keys

All providers below offer free tiers. **If you skip all keys**, the app still runs in offline/fixture mode using bundled Natural Earth `50m` coastlines, the offline city gazetteer, fixture road geometry, and deterministic list parsing.

1. **Gemini API Key (`GEMINI_API_KEY`)** — *AI Itinerary Assistant*
   - Visit Google AI Studio: https://aistudio.google.com/apikey
   - Sign in, click **Create API key**, and copy the key.
   - Powers natural-language itinerary extraction on `POST /api/itinerary`.

2. **MapTiler Key (`MAPTILER_KEY`)** — *Vector Streets, Satellite, Terrain & Geocoding*
   - Visit MapTiler Cloud: https://cloud.maptiler.com/
   - Create a free account → open **API keys** → copy your key.
   - Used strictly server-side for `GET /api/places` geocoding and `GET /api/map/style` + `/api/map/proxy` tiles.

3. **OpenRouteService Key (`ORS_API_KEY`)** — *Turn-by-Turn Road Driving Routes*
   - Visit OpenRouteService: https://openrouteservice.org/dev/#/signup
   - Sign up → **Dashboard** → **Tokens** → **Create a Token**.
   - Used strictly server-side on `POST /api/drive` via HeiGIT's `api.heigit.org/openrouteservice/v2/directions/driving-car/geojson`.

4. **Optional OpenStreetMap Geocoder (`GEOCODER_URL` / `GEOCODER_USER_AGENT`)**
   - If you don't use MapTiler, you can point `GEOCODER_URL` to a Nominatim-compatible endpoint and set a contact `GEOCODER_USER_AGENT` string.

---

## Running Locally

### Prerequisites
- Node.js `>= 20` (tested on `v22.13.0`)
- `pnpm` (`>= 10`)

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` in the repository root and paste your keys:
```bash
cp .env.example .env
```

Edit `.env`:
```env
GEMINI_API_KEY=your_gemini_api_key
MAPTILER_KEY=your_maptiler_key
ORS_API_KEY=your_openrouteservice_key
GEOCODER_USER_AGENT=AtlasCutTravelStudio/1.0
VITE_UNLOCK_ALL_PRO=false
```

### 3. Start Backend API & Frontend Dev Servers
Run in two terminals:
```bash
# Terminal 1 — Backend API & Map Proxy (port 8787)
./node_modules/.bin/tsx apps/api/src/index.ts

# Terminal 2 — Vite Frontend (port 5173, proxies /api -> 8787)
./apps/web/node_modules/.bin/vite apps/web --port 5173
```
Open **http://localhost:5173/** in your browser.

---

## Checks & Production Build

```bash
# Lint
./node_modules/.bin/eslint apps packages --ext .ts,.tsx

# Unit tests (Vitest)
./node_modules/.bin/vitest run

# Production frontend build
./apps/web/node_modules/.bin/vite build apps/web
```

---

## Deploying to Zoho Catalyst (AppSail)

1. Ensure `.env` has your server keys (`GEMINI_API_KEY`, `MAPTILER_KEY`, `ORS_API_KEY`).
2. Build the frontend, run the zero-key security scan, and bundle `appsail/server.mjs`:
   ```bash
   ./apps/web/node_modules/.bin/vite build apps/web
   node scripts/prepare-catalyst.mjs
   esbuild apps/api/src/index.ts --bundle --platform=node --format=esm --banner:js="import { createRequire } from 'module'; const require = createRequire(import.meta.url);" --outfile=appsail/server.mjs --alias:@travel-studio/geo=./packages/geo/src/index.ts --alias:@travel-studio/project=./packages/project/src/index.ts --alias:@travel-studio/render=./packages/render/src/index.ts --alias:@travel-studio/timeline=./packages/timeline/src/index.ts
   ```
3. Deploy via Catalyst CLI:
   ```bash
   catalyst deploy --only appsail:travelstudio
   ```
   *(Server secrets are written to gitignored `appsail/app-config.json` and can also be managed inside Zoho Catalyst Console → AppSail → Configuration → Environment Variables.)*
