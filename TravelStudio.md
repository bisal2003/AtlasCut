# Travel Studio | Workspace reconstruction guide

Reference audit • 29 December 2026 • Desktop guest session • 1363 × 936 CSS pixels

Read sections 1–5 as the product brief. Sections 6–9 define an independent implementation. Section 10 contains the prompts. Put this file in the repository root and give your coding agent Prompt 0 first. Keep the file available across sessions.

## 1. Scope and evidence

- **Observed** means a visible control, measurement or actual guest interaction in [Home](https://mapanim.com/workspace) or [Editor](https://mapanim.com/workspace#editor). A visible option alone does not establish that the underlying operation succeeded.
- **Guide** means described in the [official illustrated walkthrough](https://mapanim.com/mapanim-guides). Use its full-size images to compare the media, drawing and preview states. [Product overview](https://mapanim.com/) separates Travel from World Map Animator. Keep World as a separate destination. Historical territories are outside this workspace.
- **Proposed** means a build decision. Original backend, renderer, storage format, exact easing, fonts, mobile breakpoints, complete asset collections and private account flows are unknown. Recreate the behavior with your own branding, licensed maps, models and media.
- I selected London then Paris, entered the detailed editor, opened stop, sign, model, weather, scope, style, audio, recap and export controls and switched to Flyover. WebGL initialization failed here. No successful movie render, paid purchase, sign-in, AI generation, real routing, media upload, draft recovery or mobile test. Template cards and entry points were visible. The full gallery and account submenus were not audited. Do not claim pixel parity or all features tested.

## 2. Workspace and visual layout

**Observed Home.** A cool off-white navigation rail ends around x=255. Logo and product descriptor share a horizontal lockup. A rounded account card has a circular user outline, guest name, sign-in/plan text and right chevron. Home uses a pale blue active row and blue dot. Templates follows. Lower rail has a related World product card and System/Light/Dark choices, System initially. Main surface starts around x=294, y=36. A 140px-tall seasonal green banner centers a white pill CTA. The next row has one double-width dark illustrated recap card then three white quick actions. A horizontal Guides carousel includes seasonal promotion, photo and split-blend demos, featured routes, getting started, Google links and road trips. Give autoplay previews pause and slide controls. Local drafts follow with a first-use message. Feedback floats along the right edge. Keep seasonal art configurable.

| Observed hash after /workspace | Intended entry |
|---|---|
| # | Home |
| #templates | Browse examples. Proposed gallery uses category chips, motion thumbnail, duration, ratio, preview and Use a copy |
| #editor | New trip |
| #editor?new=flyover | Annual recap |
| #editor?import=gpx | Track file |
| #editor?import=google | Shared map URL |
| #editor?import=ai | Itinerary assistant |
| #editor?template=rovaniemi-christmas | Featured example. Substitute an original winter journey |

**Observed editor.** Home navigation disappears. Header spans y=0–69. Left to right are a home logo, divider, disk/status, editable title initially “Untitled journey”, outlined New project with plus, flexible space, format dropdown, warm light export button, gold upgrade action and account. A green snowy theme appeared during inspection. The core editor remains cool white and blue. The map occupies the middle, not a background behind the whole page.

| Region | Observed bounds / placement | Build behavior |
|---|---|---|
| Left | x=0–329. First card x=13–317 y=81. AI box around y=822–886 and action y=896–940 in initial layout | Scroll only the list. Reserve a sticky footer so the last button fits fully |
| Map | x=340–1023 y=79–926. Rounded pale frame. Search x=353 y=92 width 268. Undo/redo x=641. Signs x=855. Draw below search. Zoom stacked bottom right, attribution bottom left | Fill remaining height. Keep overlay tools out of the movie. Distinguish free editing viewport from exact movie frame |
| Right | x=1034–1362. Top tab strip about 42 high. Inner cards about 294 wide | Map, Motion, Labels, Recap are anchors over one scrolling inspector. Keep active underline synchronized. Controls stay mounted |
| Dialog | Export content about 434 wide, two columns of options. Model panel around 526 wide | Use centered overlay, internal scroll, close X, Escape, focus trap, return focus to opener |

**Proposed design tokens.** Use Inter or system sans, 12px auxiliary copy, 13–14px controls, 16px semibold headings, 19px modal titles. Page #EEF4FC, card #FFFFFF, ink #202D40, muted #607188, border #D8E2EF, active #2563C9, selected fill #E8F3FF, focus #159DFF, Pro #F6AF00. Approximate initial ocean #ACD4DF and land #F2EFE9. Use 1px strokes on cards, radii 10–14px, 8/12/16px spacing, floating control shadow 0 4px 14px #20395520. Light blue rails, white panels, no excessive gradients except assistant border. Dark theme uses #101827 page, #192438 cards, #34435A borders and #F1F5F9 text. Leave map colors independently selectable.

Proposed grid above 1199px is 330px minmax(0,1fr) 330px. At 900–1199 use 288px left and a collapsible inspector. Below 900 show the map with a bottom sheet for Stops, Map, Motion, Labels and Recap. Put secondary header actions in overflow. Show exact frame in Preview, fit by contain, respect safe areas. Test 390×844 and 768×1024. Use 44px touch targets.

## 3. Icon and interaction contract

**Proposed Lucide React equivalents.** Verify named exports against the installed version. Use one SVG family, 18px default, stroke 1.8, 16px inline, 20px toolbar. Use actual thumbnails for map presets and vehicles. Give each icon-only action a tooltip and accessible name. Disabled icons should explain the prerequisite. Use a crown plus text for paid controls and a check plus border for selection.

| Surface | Controls in order → icon names |
|---|---|
| Navigation | Home → House, Templates → PanelsTopLeft, account → UserRound, related product → Earth, appearance → Monitor / Sun / Moon, help → Headset |
| Home actions | Start → Plus, recap → Orbit, track → Upload, maps → Link2, AI → Sparkles, carousel → ChevronLeft / ChevronRight |
| Header | Save → Save, writing → LoaderCircle, saved → Check, error → CircleAlert, new → Plus, aspect → RectangleHorizontal / RectangleVertical / Square, open → ChevronDown, export → Download, paid → Crown |
| Stops | Import → FileInput, reverse → ArrowDownUp, return → Undo2, add → Plus, search → Search, drag → GripVertical, remove → X, leg direction → ArrowDown, model → actual thumbnail + ChevronRight, driving → Route |
| Media | Intro → Clapperboard, outro → Film, photo → ImagePlus, clip → Video, trim → Scissors, upload → Upload, crop → Crop, position → Grid3X3 |
| Canvas | Undo / redo → Undo2 / Redo2, path → Spline, sign → Signpost, zoom → Plus / Minus, complete → Check, cancel → X, center → LocateFixed |
| Map | Flat → Map, globe → Globe, flyover → Plane, filter → ListFilter, terrain → Mountain, source → Info, color → Palette |
| Models | None → Ban, dot → Circle, road → Car, air → Plane, train → TrainFront, water → Ship, on foot → Footprints, import → Box, avatar → CircleUserRound |
| Weather and music | Clear → CircleOff, rain → CloudRain, snow → Snowflake, storm → CloudLightning, audio → Music2, silent → VolumeX, lock → LockKeyhole |
| Playback | Start → Play, pause → Pause, reset → RotateCcw, expand → Maximize2, close → X, retry → RefreshCw, download → Download |

## 4. Journey editor behavior

### From zero to two stops • observed

1. The left heading shows the count, import dropdown and searchable input. Search accepts cities, places or coordinates. The canvas has another entry point. Import offers Google link and GPX/KML/KMZ file. AI has its own textarea and button at the foot.
2. Two-column quick cards contain a flag, bold city, smaller country and circular plus. Row pairs in order were New York / Miami, Los Angeles / Cancún, London / Paris, Rome / Tokyo, San Francisco / Las Vegas, Barcelona / Honolulu, Amsterdam / Santorini, Bali / Sydney. Use ISO flag assets and country text. Keep full names accessible when truncated.
3. Selected stops appear as numbered removable chips. The map adds corresponding markers. At zero show the two-place minimum. At one keep Next unavailable. At two show reorder guidance. Next changes the left panel to a vertical itinerary. The header export was enabled in this detailed state before manually playing Preview.
4. London → Paris displayed Start, Destination, 344 km, a car model and a crowned driving option. The detail view has reverse/return menu, import, brief help, dashed intro slot, numbered stop cards, intervening leg controls, dashed outro, Add stop, Draw path, AI and Preview. The map has undo/redo and sign tools. Stop cards have grip, flag, index, name, role and X. Support arrow-key reordering and Escape cancellation.
5. Clicking London expanded a blue-edged card with replacement search, editable label, photos and Pro video. Maintain separate geographic identity and display name. Save indicators included a preview hint, saving and saved on device. The guide links draft listing to first preview. Proposed solution stores recovery state immediately, publishes a draft thumbnail on successful preview, and always indicates which state exists.

### Route operations • guide plus proposed implementation

- Map click adds a stop in add mode. Dragging the route bends it. Draw accepts two or more points. Done converts endpoints to stops and intermediate vertices to geometry. Append after existing stops. Proposed behavior joins a disconnected first vertex with an explicit connector, merging endpoints within 5m. Cancel leaves the previous trip untouched.
- Driving follows roads regardless of chosen vehicle. Switching a car to a train must never silently request rail directions. Keep direct and driving distinct. Offer restore previous geometry after replacing a track. No driving coverage means keep the old path with an actionable warning.
- GPX guide limit 50 MB. Preview stop count, segment breaks, distance and bounds. Append or replace only after confirmation. For KML parse LineString and gx:Track, for KMZ unpack locally with expansion limits. Preserve GPX elevation, times and segment boundaries. Never invent a road between disconnected recordings.
- Google links represent stops. Original turns can differ. Show extracted origin, waypoints and destination for correction. AI accepts prose or itinerary, generates editable ordered candidates, then requests approval. Never let a model directly mutate the project.
- Proposed reverse operation reverses stop order, each manual path and its corresponding leg configuration. Request fresh one-way road directions. Return trip duplicates the reversed sequence excluding the turnaround, with fresh IDs. A→B→C becomes A→B→C→B→A. Preserve intro/outro and avoid copying private media without a clear choice.

### Models, signs and weather

Observed model dialog has dark preview, weather at lower right, filter and scope above a five-column tile grid. Initial row Blank, Dot, Car, Airplane, Train. Car checked. Two premium collections, then custom GLB and avatar areas. Include road, aircraft, boat, rail, walking and other filters. Build an original catalog covering buses, bikes, taxis, rickshaws, campers, cable cars, balloons, helicopters, airliners, sailboats, metro, fast trains, walkers and runners. Scopes are current leg, current through end, or all. Weather choices none, rain, snow, rain with lightning. Guide describes circular face crop, zoom, multiple avatars, independent scope, avatar alone with blank or above a vehicle.

Observed sign palette overlays the map. Drag from a category and adjust global size initially 1×. Include seasonal, boards, route, outdoor, travel and media groups. Supply 6 festive motifs, 7 board designs (plain, standing, pointer, pill, callout, dark, plaque), start/finish/summit, milestone, checkpoint, camp, mountain, water, viewpoint, warning, hazard, pin, hotel, dining, transit, photo and custom image. Guide supports style-dependent title, subtitle, color and image. Proposed placement stores geographic coordinates from unproject, not screen pixels. Find the closest projected point on each route segment in local meters. Store leg ID and fractional distance for timed signs. On loops offer a pass selector. Recompute attachments after editing, warning if far from the path.

## 5. Inspector and media

| Observed setting | Initial | Options or range |
|---|---|---|
| Mode | Flat | Globe, Flyover. Flyover displayed a five-place free limit. Do not infer a universal limit |
| Style | Sunlit Coast | Ink Map, Sentinel Satellite, 37 more in Flat. Filter by road, flight, hiking, water, skiing, cycling, rail or city walk |
| Terrain / local labels | Both switches off | Independent capabilities per style, info popovers and source credits |
| Vehicle size | 1× | 0.10–3.00 step 0.05 |
| Video length | Locked | Guide requires preview first. Derive bounds after compiling the trip |
| Speed | 1× | 0.50–4.00 step 0.05 |
| Camera angle / distance | 0 / 0 | Each −5 to +5 step 1. Overhead to cinematic, farther to closer |
| Hide watermark / audio | Off / none | Crown on removal. Provide audio picker |
| Route | Red #FF0000, solid, 1× | Emerald, blue, purple, orange, gray, white, custom. Dashed option. Width 0.5–3 step 0.1 |
| Distance | Kilometers | Off or miles |
| Region | Off | Country or state/region with color where available |
| Elevation | Off | Requires height samples |
| Place labels | Flag + name | Off or name only. Initially while passing, alternatives always or once passed |
| Visited flags | Off in initial Flat | Independent of place labels. Recheck mode-specific defaults |
| Ending recap | On, Glass | Magazine, Neon, Quest, Timeline. Title input with Travel Recap hint. Auto, Customize, Add stat, remove, reset |

Observed Flat expansion, grouped here for building visually distinct presets. These names are reference labels only. Use your own styles and titles.

- Illustrated Towns, Twilight Towns, Vintage Atlas, Quiet Streets, Daylight Roads, Slate Coast, Field Journal, Ridge Trails, Harbor Blue, Amber Afterglow, Sorbet Streets, Mariner’s Chart, Frost Atlas, Relic Atlas, Rust Horizon, Greenway, Rail Atlas.
- Backcountry, Road Atlas, Pale Streets, Dark Grid, Satellite View, Aerial Roads, Clear Route, Midnight Drive, Survey Paper, Timber Pass, Tidal Ink, City Lanterns, Candy District, Admiralty Chart, Glacier Passage, Corsair Atlas, Cinder Orbit, Alpine Runs, Chromakey Blue, Chromakey Green.
- Flyover showed Earth Flyover, Sentinel Satellite, Atlas, Rose, Ink, Lilac, Sand, Clay, Neon and a subset of shared styles. Camera controls disappeared in the observed Flyover state although the guide mentions them. Use a capability matrix and test with working graphics. Globe-specific catalog was not confirmed.
- London–Paris custom stats populated 2 places, 1 trip, 2 countries, 344 km. Preserve custom text on route edits. Reset recalculates. Proposed styles use translucent blur, editorial serif, glowing dark, badge-based and ordered chronological designs respectively.

**Guide media requirements**

- At a stop allow up to 8 JPEG, PNG or WebP photos, with one shared style. Auto places them above the marker. Alternative is a fixed 3×3 anchor, zoom, bounce or fade. Add live preview. Intro and outro have their own media slots.
- Up to 3 Pro clips per stop. Trim each to 0.1–30s. At-stop playback freezes movement. During-trip playback requires a following leg and either picture-in-picture or split blend. Full screen plays at stop only. PiP supports position and zoom. Blend edges are left/right for wide, top/bottom for portrait, all four for square. Revalidate after ratio changes or reordering.
- Audio dialog showed Off and 31 tracks grouped Christmas 11, Travel 6, Upbeat 7, Chill 4, Cinematic 3. Each row has title, duration, category, use or unlock. Own uploads are Pro, MP3/M4A/WAV up to 15 MB. Use only authorized audio. Start silent. Never fetch the reference catalog.

**Export dialog observed, workflow from guide.** Format options portrait 9:16, square 1:1 and default landscape 16:9. At 16:9 the cards were 1280×720 free with watermark, 1920×1080, 2560×1440 and 3840×2160 Pro without watermark. 30 fps free, 50/60 Pro. Pro content can require upgrade even at 720p. Guide says keep the tab open until ready, download MP4 before closing and re-export after edits. Portrait proposal swaps dimensions. Square proposal uses the short edge on both axes until confirmed. Configure entitlements centrally, including optional all-unlocked development mode for your own app.

## 6. Proposed engineering plan

Use a React + TypeScript + Vite client. Keep the geographical model and timeline in pure TS packages without React. Use Zustand for editor commands, Zod for validated files and API results, Dexie/IndexedDB for projects and binary assets, MapLibre GL JS for interactive map editing and Three.js for models and globe shots. Use a 2D canvas renderer with a bundled, licensed world outline and simple vehicle silhouettes when WebGL is unavailable. For high fidelity across preview and export use the same renderer in both. Use a small Node API for provider calls. Start with local fixtures, then attach authorized geocoding, road routing, tile, terrain and AI services. Do not depend on MapAnim endpoints.

Suggested modules and ownership

| Module | Responsibility |
|---|---|
| apps/web | Home, template browser, editor shell, accessible dialogs, media controls, player |
| packages/project | Schema versions, commands, undo, migrations, derived totals and permissions |
| packages/geo | Input parsing, great-circle sampling, road adapter, cumulative distances, sign attachment |
| packages/timeline | Compile immutable shot plan, sample any timestamp, schedule media and audio |
| packages/render | Flat, globe and flyover adapters, camera, model transforms, compositing, credits |
| packages/export | Feature probes, frame loop, encoder, MP4 muxing, cancellation, download |
| apps/api | Provider adapters, validation, quotas and optional authenticated export worker |
| fixtures and tests | Tiny synthetic tracks, original models, visual baselines, output probes |

### Suggested persisted schema

Use longitude first everywhere internally. A human coordinate input explicitly labeled latitude, longitude must be converted on entry.

~~~ts
type Point = [lng:number, lat:number, elevationM?:number]
type Visibility = 'always'|'passed'|'passing'
type Media = {
  assetId:string, kind:'photo'|'video', startMs:number, endMs:number,
  timing:'hold'|'travel', layout:'photo'|'pip'|'blend'|'full',
  edge?:'left'|'right'|'top'|'bottom', anchor:'auto'|0|1|2|3|4|5|6|7|8,
  zoom:number, effect?:'bounce'|'fade'
}
type Stop = {id:string, point:Point, name:string, label:string,
  iso2?:string, regionId?:string, media:Media[]}
type Leg = {id:string, from:string, to:string,
  kind:'direct'|'driving'|'manual'|'track', path:Point[],
  modelId:string, avatarIds:string[], weather:'none'|'rain'|'snow'|'storm'}
type Sign = {id:string, point:Point, style:string, title?:string,
  subtitle?:string, color?:string, imageId?:string, show:Visibility,
  attachment?:{legId:string, fraction:number}}
type Settings = {
  ratio:'16:9'|'9:16'|'1:1', mode:'flat'|'globe'|'flyover',
  styleId:string, terrain:boolean, localLabels:boolean, vehicleScale:number,
  speed:number, pitchStep:number, distanceStep:number, lineColor:string,
  lineWidth:number, dashed:boolean, units:'km'|'mi'|'off',
  highlight:0|1|2, highlightColor:string, elevation:boolean,
  label:'none'|'name'|'flagName', visibility:Visibility, flags:boolean,
  signScale:number, hideLogo:boolean, audioId?:string,
  recap:{enabled:boolean, theme:string, title:string,
         custom?:{value:string,label:string}[]}
}
type Project = {schema:1, id:string, revision:number, title:string,
  stops:Stop[], legs:Leg[], signs:Sign[], intro:Media[], outro:Media[],
  settings:Settings, assetIds:string[], updatedAt:string}
~~~

Assets are separate records with ID, MIME, bytes, dimensions, duration, credit and license. Keep object URLs, map instances, decoded textures, active tool, selection, popover state and playback time out of project JSON. Save immutable revisions atomically with asset references. Coalesce each drag into one history entry. Debounce writes 350ms, flush on navigation, show quota errors and provide a downloadable packaged backup. Check revision on cross-tab updates. Clone templates under fresh IDs.

### Data invariants and API contracts

- With n stops, exactly max(0,n−1) legs join consecutive IDs. Each path starts and ends at its stop locations. Separate visit IDs from place IDs. Keep revisits. Reject invalid coordinates and skip repeated neighboring geometry points. Preserve unchanged ordered pairs on reorder. Ask before discarding a shaped leg. Rebuild changed pairs only. Editing a label never reroutes.
- Search after 250ms debounce. Abort stale requests. GET /api/places?q=&locale= returns candidates with provider ID, name, country, ISO code, point and bounds. Arrow keys navigate, Enter commits, Escape closes. Provide offline quick cities. Coordinate ambiguity requires confirmation.
- POST /api/drive accepts from, to and via points. Return geometry, distanceM, attribution and warnings. Validate endpoints, key cache by profile plus ordered points, ignore stale revisions. Surface no-route, timeout and quota separately. Never label a fallback as a real road.
- POST /api/itinerary accepts text and locale. Return ordered names, countries, suggested modes and uncertainties. Resolve to candidates through search. Confirm ambiguous results before applying one transaction. Do not send local media. For link parsing accept known Maps hosts and documented directions parameters only. If short links cannot be resolved safely, request the expanded URL.
- File parsing in workers. Bound decompression, point count and image dimensions. Reject malformed XML and external resources. Review before commit. Keep raw geometry for distance, simplified versions for drawing. Accumulate along each connected segment only.
- Validate GLB size, animations, texture budget, axis convention, bounding box and embedded resources. Center the ground contact, normalize scale, store heading offset in a manifest. Show a thumbnail or silhouette if decoding fails. Cap simultaneous GPU resources and dispose on project switch.
- Distinguish product watermark from required provider attribution. Keep credits visible in exports according to asset permissions. Review map/video redistribution rights before release. Keep private provider tokens server-side. Sign-in is optional for local use.

## 7. Proposed motion specification

All timing constants below are starting values for your implementation. They are not measurements of the source animation.

1. Sample direct routes along the shorter great circle. Convert points to unit vectors, interpolate on the sphere, normalize and convert back. Use a stable fallback axis for antipodes. Unwrap longitudes before flat projection and split at the date line for display. For tracks and roads follow the original vertex order.
2. For segment i compute Haversine length with R=6371008.8m. Build cumulative meters D starting at zero. To sample u in [0,1] find target=u×D[last], binary-search the containing interval, interpolate locally. Skip zero-length intervals. Use this same point for vehicle, path tip, distance and elevation cursor. Convert meters to miles by dividing by 1609.344. Round only for display.
3. Compile intro → opening fit → first stop hold → leg → arrival hold → repeat → outro → recap. Suggested opening 0.8s, each ordinary stop 0.6s, recap 2.5s, photos 1.8s each, clips use trimmed duration. Let each leg base seconds be clamp(2 + 1.5×log10(1+km), 2, 12). A hold with media lasts max(0.6, sum of media durations). During-trip clips overlay travel. If too long, offer trim or extend that leg.
4. Let F be fixed seconds, B the sum of base travel seconds. Without clip constraints total = F + B/speed. Video Length sets speed = clamp(B/(desired−F),0.5,4). Disable impossible targets. With clip minima compute F + sum(max(base/speed,clipMinimum)) and solve monotonically by bisection. Recalculate after every edit. Never let speed and length update each other in a loop.
5. Implement sample(plan,timeMs) with no dependence on previous frames. Use half-open shots and clamp the final endpoint. For leg time x use u=0.75x+0.25x²(3−2x). Sample heading from nearby distinct positions, blend shortest angular differences across ±180°. Use deterministic look-ahead samples rather than frame-dependent smoothing. For a stationary point retain the last valid route tangent.
6. Flat mode fits unwrapped bounds with 10% padding. Globe uses earth-centered coordinates, radial up, tangent forward, limb occlusion and route slightly above the sphere. Flyover uses a pitched chase view looking toward a future sample. Suggested pitch clamp(35+6×angle,5,65) degrees and follow range base×2^(−distanceStep/4). Avoid camera clipping over mountains. Transition between overview and follow with smoothstep. Disable unsupported controls explicitly.
7. Compose basemap → region fills → completed path → active partial line → model and weather → signs and labels → HUD → media → recap → mandatory credits and applicable brand mark. Render text at output resolution. Prioritize active stop when labels collide. Hide far-side globe labels. Use a seed plus time for particles. Offer reduced motion without flashes.
8. Always means visible throughout the trip. Passed starts at arrival and persists. Passing uses an initial ±0.8s window around the event plus any hold. Map a sign's distance fraction to time by inverting the easing curve. Use the same event table for flags and highlights. Show missing elevation as gaps. In Auto recap count visits, legs, distinct known countries and total distance. Custom stats remain independent.
9. Split blend crops video to cover its assigned edge and fades alpha across the inner 15% of frame width or height. PiP uses a safe inset and clamped anchor. For Auto photos move below if above would clip. Keep titles within 6% safe margins. Render preview at reduced resolution with the final aspect ratio.

## 8. Proposed preview and export implementation

- State machine idle → validating → loading assets → ready → playing / paused / ended. Seek by absolute time. Recompile on edits. Keep an immutable snapshot per export. Report failed asset names, retry and cancel. Provide a 2D mode if WebGL initialization fails. Never show raw graphics errors as the only feedback.
- Export sequence validate plan and access → probe resolution and codec → prepare assets and fonts → render → mix audio → mux → verify → download. Use WebCodecs where supported with a compatible MP4 muxer such as Mediabunny, or an explicitly enabled FFmpeg worker with authorized inputs. Do not upload local trips silently. Verify versions against current documentation before implementing.
- For duration T seconds, fps f, render ceil(T×f) frames. For i starting at 0 use timestampUs=round(i×1000000/f), durationUs=round((i+1)×1000000/f)−timestampUs. Sample the same plan as preview. Wait for required tiles, model poses and decoded video frames. Use preloaded assets or an explicit missing-tile error. Include overlays in the composited frame, never DOM controls. Preserve credit text.
- Use bounded encode queues and close each frame. A single 3840×2160 RGBA frame occupies about 31.6 MiB. Avoid holding whole movies in RAM. Stream output when possible. Mix user-authorized audio at 48 kHz with gain control, fade out at end and synchronize clip audio. Offer silent export if no music. Handle unsupported AAC or AVC honestly. Do not rename WebM to MP4.
- Progress is completed frames divided by total, then a separate finalization stage. Cancel must dispose workers, URLs and temporary files. On success show dimensions, fps, duration, size, download and return to edit. Warn if the current revision differs. On failures retain edits.
- Check implementation references during development: [MapLibre](https://maplibre.org/maplibre-gl-js/docs/), [Three.js](https://threejs.org/docs/), [Lucide](https://lucide.dev/icons/), [WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API), [Mediabunny](https://mediabunny.dev/), [FFmpeg](https://ffmpeg.org/documentation.html).

## 9. Acceptance tests

| Test | Expected result |
|---|---|
| Guest → London [−0.1276,51.5072] → Paris [2.3522,48.8566] | 0/1 stops block Next. 2 enable it. One car leg, about 344 km, 2 countries. Name edit preserves distance |
| Add Rome, reorder, undo, reverse, return | No orphan leg. Return from 3 stops gives 5 visits and 4 legs. Undo restores original geometry |
| Silchar → Guwahati → Kolkata | Multiple Indian stops, one country. Change second model only. Country count remains 1 |
| 179°E to 179°W on equator | About 222 km, no whole-world line or camera spin |
| Unequally spaced vertices, duplicates, near-pole track | Constant distance sampling, finite output, no jumps from repeated points |
| GPX with gaps, invalid KMZ, canceled append | No invented distance. Errors actionable. Cancel leaves project identical |
| Weather current/following/all, avatar plus blank | Exact leg scope. Avatar remains when model changes. Seek reproduces particles |
| Last stop has a during-trip clip | Block and offer at-stop. Ratio switch revalidates blend edge. Ninth photo and fourth clip rejected in parity mode |
| 9:16, 1:1, 16:9 | No clipping, no editor chrome, attribution remains present |
| 10s at 30/50/60 fps | 300/500/600 frames respectively. Verify codec, frame count, dimensions and duration with ffprobe. Compare decoded first, middle and final frames to renderer within compression tolerance |
| WebGL unavailable, network offline, storage full, cancel at 50% | Friendly fallback or retry, no false success, no lost edits or leaked workers |
| Keyboard and touch | All actions reachable, arrow reorder, Escape cancels, focus restored, visible labels and no horizontal overflow |

## 10. Copy-ready coding prompts

### Prompt 0 • Start here

~~~text
Read TravelStudio.md in full and inspect this repository. Build a working independently branded travel map video editor. Preserve the observed interaction sequence and the explicit defaults. Use proposed choices wherever the reference is uncertain. Do not use MapAnim private endpoints, logos, source code, copied models or music. Keep existing unrelated work intact. Create STATUS.md with requirements, dependencies, tests, limitations and completed phases. Implement Prompt 1 now, then continue through Prompts 2–10 in order if the session permits. Never stop after a plan or a screenshot. Run checks at every phase, fix failures, and record evidence. If credentials are missing use clearly labeled local fixtures and implement the real provider adapter separately. Never simulate an export success. On resumption read STATUS.md and this file and pick the first unmet acceptance test.
~~~

### Prompt 1 • Ship a working vertical slice

~~~text
Implement sections 2–4 with the project schema in section 6. Build home, hash navigation, three-column editor and a bundled geographic fallback. Make London and Paris selectable, show pins, chips, distance, Next, leg card, Preview, moving marker and red growing path. Persist locally. Use real SVG icons. At 1363×936 compare rail and canvas bounds against the brief. Test keyboard selection and reload. Make this journey usable without API keys.
~~~

### Prompt 2 • Complete route editing

~~~text
Build a single command layer for search, map click, replacement, rename, deletion, chip and card reorder, reverse, return, draw, bend and undo/redo. Enforce adjacent leg IDs and immutable snapshots. Add autocomplete and driving adapters with cancellation, fallback and clear status. Unit-test date-line crossing, repeated visits, no coverage, stale responses and restoring a shaped leg. Verify the three-city India test.
~~~

### Prompt 3 • Imports and itinerary assistant

~~~text
Implement the four deep links, review dialog, GPX/KML/KMZ worker and Google directions URL parser. Include append, replace, undo and file limits. Add a structured itinerary endpoint with geocoding and user approval. Distinguish deterministic pasted-list parsing from actual AI. Test malformed data, ambiguous cities, disconnected tracks and cancel. Commit synthetic fixtures only.
~~~

### Prompt 4 • Motion engine and map modes

~~~text
Implement the pure compiler and random-access sampler from section 7. Connect Flat, Globe and Flyover to one clock. Add camera controls, style manifests with trip filters, projection compatibility, terrain, local labels and credit metadata. Provide distinct licensed styles and document any missing catalog coverage. Check projected line tip versus vehicle center to within 2 CSS pixels in a fixed test view. Test jumping backward and graphics fallback.
~~~

### Prompt 5 • Vehicles, weather and signs

~~~text
Build the five-column model dialog, original basic vehicle assets, category and scope controls, GLB validation, avatar crop and seeded weather. Add the sign palette, drag placement, editing, size, nearest route event and pass selection. Use screen-space labels anchored in geography. Test changing one leg versus following versus all. Verify a blank vehicle still shows its avatar and that signs survive zoom and reload.
~~~

### Prompt 6 • Inspector and recap

~~~text
Wire every setting from section 5 to persisted data and the actual rendered frame. Implement sticky tab navigation, custom color, dashes, units, administrative highlights, elevation gaps, label visibility, flags and five distinct recap layouts. Build automatic and editable summary values. Verify speed and duration calculations respect clip constraints. Take visual tests in all three ratios. No decorative sliders or inert buttons.
~~~

### Prompt 7 • Media and sound

~~~text
Implement intro, stop and outro slots, image decoding, shared photo styles, crop grid, clip trimming and timing rules. Add full, PiP and gradient split layouts. Implement a silent-by-default audio picker for owned uploads and explicitly licensed assets only. Integrate with the sampler, including accurate seeking, cleanup and storage limits. Test ratio changes, last-stop restrictions, clip limits and an audio-free project.
~~~

### Prompt 8 • Real MP4 export

~~~text
Implement section 8. First prove a playable 720p30 MP4 with a short local fixture. Then add capability-tested resolutions, frame rates, provider credits, configurable plan gates, progress, cancellation and retry. Test the downloaded file using ffprobe and decode representative frames. Compare duration to within one frame. Simulate WebGL and codec failure. Record exact output metadata and any unsupported environments in STATUS.md.
~~~

### Prompt 9 • Workspace polish and recovery

~~~text
Finish template cloning, guide previews, local draft thumbnails, rename, backup, recovery, theme switching, responsive sheets, accessible dialogs and feedback entry. Configure seasonal artwork separately. Ensure a new project never overwrites a previous draft. Test quota failures and concurrent tabs. Keep account and billing adapters optional. Never use fake paid transactions.
~~~

### Prompt 10 • Audit and fix

~~~text
Run the full section 9 matrix. Inspect desktop, tablet and phone screenshots. Test a clean install, a saved journey and a restored backup. Run type checks, lint, unit, browser and production builds. Exercise all visible controls. Fix any control that changes UI state without changing the intended output. Report verified, partial and blocked features separately, with commands, screenshots, file paths, output metadata and exact missing provider configuration. Update README and STATUS.md. Never call an untested feature complete.
~~~

### Recovery prompt • Use if the agent loses context

~~~text
Read TravelStudio.md, STATUS.md and the current diff. Preserve functioning code. Reproduce the first failed acceptance test with the smallest fixture. Trace the state change through command, project, timeline sample, rendered frame and encoded output. Fix the earliest divergence, add a regression test and rerun dependent tests. Continue from the earliest incomplete phase. Do not regenerate the entire application.
~~~
