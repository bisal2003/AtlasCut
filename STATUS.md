# Travel Studio — Implementation Status

Independent travel map video editor (**AtlasCut Travel Studio**) built against `TravelStudio.md`.
Zero MapAnim endpoints, logos, source code, copied models, or copyrighted music are used.

## Architecture & Modules

- **`packages/project`** (`packages/project/src/`): Zod schema v1 (`schema.ts`), immutable command reducer & leg/media invariants (`commands.ts`), central entitlement configuration (`entitlements.ts`).
- **`packages/geo`** (`packages/geo/src/`): 16 exact quick destinations + 60+ offline gazetteer entries + coordinate parser (`places.ts`), Haversine & unit-vector great-circle SLERP sampling, date-line unwrapping/splitting, cumulative distance binary search, and local-meter sign route attachment (`math.ts`), GPX/KML/KMZ & Google Maps URL & deterministic pasted-itinerary parsers (`parsers.ts`), browser/fixture provider adapters (`adapters.ts`).
- **`packages/timeline`** (`packages/timeline/src/`): Pure timeline compiler (`compileProject`), random-access frame sampler (`sampleTimelineForProject`), easing curve inversion for sign events, and bisection speed/duration solver for clip constraints (`compiler.ts`).
- **`packages/render`** (`packages/render/src/`): Shared Canvas2D renderer used identically by Preview and MP4 Export (`renderer.ts`), Natural Earth `countries-50m.json` TopoJSON basemap (`worldData.ts`), 41 map styles (40 available in Flat mode) + 20 original vehicle icons + 30 sign templates (`catalogs.ts`), GLB 2.0 header/safety validator (`glbValidator.ts`).
- **`packages/export`** (`packages/export/src/`): WebCodecs H.264/AVC + AAC 48 kHz OfflineAudioContext mixer + Mediabunny MP4 muxer with capability probes, progress, cancellation, and dimension calculation (`exporter.ts`).
- **`apps/api`** (`apps/api/src/index.ts`): Node HTTP server + testable `handleApiRequest` for `/api/health`, `/api/places`, `/api/drive`, `/api/itinerary` with automatic local fixture fallbacks when external provider env vars are unset.
- **`apps/web`** (`apps/web/src/`): React + Vite + Zustand + Dexie/IndexedDB client (`App.tsx`, `HomeView.tsx`, `LeftStopsPanel.tsx`, `CanvasStage.tsx`, `RightInspector.tsx`, `Dialogs.tsx`, `Modal.tsx`, `editorStore.ts`, `storage.ts`, `soundEngine.ts`, `presets.ts`).

## Dependencies

- Workspace: `pnpm` monorepo with TypeScript `5.9.3`, Vite `6.4.6`, Vitest `3.2.7`, ESLint `8.57.1`, Playwright `1.66.1`.
- Runtime libraries: `react@19.3.1`, `lucide-react@0.475.0`, `zustand@5.1.1`, `dexie@4.4.7`, `zod@3.25.76`, `maplibre-gl@5.24.2`, `three@0.173.0`, `topojson-client@3.1.0`, `world-atlas@2.0.2`, `fast-xml-parser@4.5.7`, `fflate@0.8.4`, `mediabunny@1.66.8`.

## Completed Phases

- **Prompt 1 (Vertical slice)**: Home rail (256px), hash navigation (`#`, `#templates`, `#world`, `#editor`), 3-column editor (`69px` header, `330px` left, center canvas, `330px` right at `1363×936`), London & Paris quick-pick + search, pins, chips, Next, 344 km car leg, Preview player, Dexie local persistence.
- **Prompt 2 (Complete route editing)**: Unified `applyProjectCommand` reducer with undo/redo, drag coalescing, stop replacement, label rename preserving distance, reverse, return trip (`A→B→C→B→A`), draw path, midpoint route bending, `/api/places` & `/api/drive` adapters with abort & `no-route` handling.
- **Prompt 3 (Imports & itinerary assistant)**: Deep links (`?new=flyover`, `?import=gpx`, `?import=google`, `?import=ai`, `?template=rovaniemi-christmas`), GPX/KML/KMZ parsing with 50 MB / DOCTYPE / zip-bomb limits and segment-gap preservation, Google Maps URL parser with short-link notice, deterministic pasted-list resolver with user approval.
- **Prompt 4 (Motion engine & map modes)**: Pure `compileProject` + random-access `sampleTimelineForProject`, Flat / 3D Globe / Flyover projections connected to one clock, 28 licensed Natural Earth map styles with category filters, terrain/local-label capability flags, < 2 CSS px line-tip/vehicle alignment verified across all 3 modes, 2D Canvas fallback when WebGL is unavailable.
- **Prompt 5 (Vehicles, weather & signs)**: 5-column Model/Weather dialog, 20 original vehicle icons, category + scope (`current`/`following`/`all`), avatar upload preserving across model changes (including `blank` vehicle), GLB 2.0 validator, seeded weather particles, drag/click sign palette with geographic unprojection, route attachment, and pass selection.
- **Prompt 6 (Inspector & recap)**: Sticky scroll-synchronized `Map / Motion / Labels / Recap` tabs, route color/dashes/width, km/mi/off HUD, country/region highlights, elevation profile HUD with missing-sample gaps, label timing, visited flags, 5 distinct recap themes (`glass`, `magazine`, `neon`, `quest`, `timeline`), auto & editable custom stats, bisection speed/length solver.
- **Prompt 7 (Media & sound)**: Intro, stop, and outro media slots; max 8 photos / max 3 clips per stop; last-stop travel-clip blocking; trim `0.1–30s`; `full`, `pip`, and 15%-fade `blend` layouts with ratio-aware edge revalidation; silent-by-default audio picker with CC0 procedural WebAudio tracks + 15 MB own upload.
- **Prompt 8 (Real MP4 export)**: WebCodecs H.264/AVC + AAC 48 kHz + Mediabunny MP4 muxer, capability probes, central entitlements (`720p30` free with watermark, `1080p/1440p/2160p` & `50/60fps` Pro, plus `Dev All-Unlocked` toggle), progress, cancellation, download, and revision-stale warning.
- **Prompt 9 (Workspace polish & recovery)**: Template cloning, Guides carousel with pause/arrows, local draft thumbnails published on preview, packaged `.atlascut.json` backup export & restore, System/Light/Dark themes, responsive tablet (`768×1024`) & phone (`390×844`) sheets + header overflow, accessible modals, feedback dialog, and configurable `SEASONAL_ARTWORK`.
- **Prompt 10 (Audit & fix)**: Verified desktop, tablet, and phone screenshots; fixed edit-mode HUD/Recap clutter, label frame-edge clamping, 390px header overflow, and upgraded basemap from `110m` to `50m` Natural Earth coastlines.

## Verification & Test Evidence

- **ESLint**: `./node_modules/.bin/eslint.cmd apps packages --ext .ts,.tsx` → 0 errors, 0 warnings.
- **TypeScript (`tsc --noEmit`)**: All 7 TypeScript projects (`packages/project`, `packages/geo`, `packages/timeline`, `packages/render`, `packages/export`, `apps/api`, `apps/web`) → 0 errors.
- **Production Build**: `./apps/web/node_modules/.bin/vite.cmd build apps/web` → built `apps/web/dist/index.html` and `apps/web/dist/assets/index-DyKyQNvK.js`.
- **Unit Tests (Vitest)**: `./node_modules/.bin/vitest.cmd run` → 4 test files, **19/19 passed**:
  - `tests/project-commands.test.ts` (5 tests: London–Paris 344 km + rename, Rome reorder/reverse/return, Silchar–Guwahati–Kolkata 1 country + avatar preserved on blank model, 8-photo/3-clip/last-stop/ratio-edge rules, entitlements).
  - `tests/geo.test.ts` (6 tests: 179°E–179°W ~222 km + unwrap + antimeridian split, duplicates & 89.5°N constant-distance sampling, GPX segment-gap preservation, KML `gx:Track` + KMZ + DOCTYPE/invalid KMZ rejection, Google URL + short link + coordinate ambiguity + deterministic itinerary, sign loop attachments + fixture road coverage).
  - `tests/timeline-render.test.ts` (4 tests: deterministic backward/forward seek, clip-constrained speed bisection solver, `< 2 CSS px` line-tip vs vehicle alignment in Flat/Globe/Flyover, GLB header validator & export dimensions).
  - `tests/api.test.ts` (4 tests: `/api/health`, `/api/places`, `/api/drive` fixture + ocean `no-route`, `/api/itinerary` deterministic list).
- **Playwright E2E + `ffprobe` MP4 Verification** (`node tests/e2e/verify-app.mjs` against Microsoft Edge headless):
  - Verified `0` console errors and `0` page errors across Home, Templates, Editor (`1363×936`), Preview, Export, Reload Persistence, Deep Link (`#editor?template=rovaniemi-christmas`), Simulated WebGL 2D Fallback, Tablet (`768×1024`), and Phone (`390×844`, `scrollWidth <= innerWidth`).
  - Exported `tests/e2e/artifacts/export-720p30.mp4` (505,093 bytes) and verified with `ffprobe`: `codec_name=h264`, `width=1280`, `height=720`, `r_frame_rate=30/1`, `nb_frames=310`, `duration=10.333333s`, plus `ffmpeg` frame 0 decode (`tests/e2e/artifacts/mp4-frame0.png`).
  - Screenshots saved in `tests/e2e/artifacts/`: `home-1363x936.png`, `editor-1363x936.png`, `preview-1363x936.png`, `tablet-768x1024.png`, `phone-390x844.png`, `mp4-frame0.png`.

## Verified vs Partial / Missing Provider Configuration

- **Offline / Fixture Adapters Active**: `GEOCODER_URL`, `ROUTING_URL`, and `AI_API_KEY` are not configured in `.env`, so geocoding uses the bundled `FIXTURE_PLACES` gazetteer, driving routes use deterministic local fixture road curves (with ocean `no-route` detection), and itinerary assistant uses deterministic list parsing.
- **3D Globe / Flyover & Map Tiles**: Implemented deterministically via bundled Natural Earth `countries-50m.json` Canvas2D/3D spherical & perspective projection so Preview and MP4 Export work identically offline and without WebGL. External vector tile URLs and live DEM terrain elevation tiles require configuring an authorized tile provider.
- **Export Codecs**: `720p30` H.264 MP4 export was end-to-end verified with `ffprobe` in Edge Chromium; `1080p`/`1440p`/`2160p` and `50/60 fps` paths use the same WebCodecs + Mediabunny pipeline (gated by central entitlements unless `VITE_UNLOCK_ALL_PRO=true` or Dev Pro toggle is enabled) and depend on host browser/GPU `VideoEncoder` capabilities.
- **Interactive Media Upload & Multi-Tab Conflict**: Photo/clip/audio limits and ratio edge revalidation are unit-tested; interactive `<input type="file">` media uploads, 48 kHz audio-muxed MP4 export, and cross-tab IndexedDB revision conflicts are implemented in `storage.ts`/`exporter.ts`/`Dialogs.tsx` without automated multi-tab browser E2E runs.
