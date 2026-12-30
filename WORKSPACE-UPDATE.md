# AtlasCut workspace update

Based on bisal2003/AtlasCut at 851fff40225689eec4c52f5938ff762edcf6d158. Use the ZIP as a complete source tree or apply the patch to that revision. Do not do both.

Run pnpm install --frozen-lockfile and pnpm dev. For configured services run pnpm dev:api in a second terminal. Use pnpm test, pnpm typecheck and pnpm build. Serve apps/web/dist through an HTTP server or rebuild the AppSail package per README. Keep existing environment settings outside version control.

## Changes

- New seasonal artwork, Start creating action, reorganized shortcuts, compact itinerary picker, green project toolbar and whole-world initial zoom.
- Map inspector with three visible previews and 37 additional Flat styles. The 13 new styles use distinct Natural Earth color palettes. These are illustrative vector palettes, not satellite imagery.
- Fixed API workspace dependency and Vite worker typing. Developer plan switching is limited to development mode. The existing build-time VITE_UNLOCK_ALL_PRO setting is preserved. For a free guest build set it to false. There is no payment system.
- The export picker uses 720p, 1080p, 2K and 4K names with dimensions and watermark status.

## Remaining work, by priority

1. Verify live providers on the actual AppSail environment. Mark synthetic directions and offline itinerary parsing clearly. Test service failures and private key handling before inviting users.
2. Align the guide demos, vehicle and media dialogs and detailed itinerary. Static artwork remains in the guides. Replace with original demonstration captures. Keep the active style visible after collapsing expanded results.
3. Add actual GLB rendering and terrain to the shared preview and export pipeline. Validate occlusion, road geometry and camera tracking against a known trip. Current 2D icons, projected globe and color themes differ from MapAnim.
4. Split the large initial JavaScript bundle. Lazy-load heavy map and export modules, then remeasure startup. Check small phones, tablet, touch gestures and text contrast.
5. Verify 4K and 50/60 fps on supported devices, uploaded audio synchronization, and missing codec errors. Only silent 720p30 export was checked in this update.

This is an independent AtlasCut implementation. No MapAnim account integration, private assets or hosted service changes are included.
