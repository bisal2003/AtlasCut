import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { z } from 'zod';
import {
  buildFixtureDriveRoute,
  parseCoordinateInput,
  parseDeterministicItinerary,
  PlaceCandidate,
  searchLocalPlaces,
} from '@travel-studio/geo';
import { PointSchema } from '@travel-studio/project';
import { resolveMapTilerStyleName } from '@travel-studio/render';

function loadRootEnv(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    try {
      const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx <= 0) continue;
        const key = trimmed.slice(0, eqIdx).trim();
        const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
        if (key && !(key in process.env)) {
          process.env[key] = val;
        }
      }
      break;
    } catch {
      // ignore env read error
    }
  }
}

if (process.env.VITEST !== 'true') {
  loadRootEnv();
}

const PORT = Number(
  process.env.X_ZOHO_CATALYST_LISTEN_PORT ??
    process.env.PORT ??
    process.env.API_PORT ??
    8787,
);

const DriveBodySchema = z.object({
  from: PointSchema,
  to: PointSchema,
  via: z.array(PointSchema).max(20).optional(),
  profile: z
    .enum(['driving', 'motorcycle', 'cycling', 'walking', 'rail', 'marine'])
    .optional(),
  requireProvider: z.boolean().optional(),
});

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs = 7000,
  retries = 2,
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status < 500 || attempt === retries) {
        return res;
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
      if (attempt === retries) throw err;
    }
    await new Promise((r) => setTimeout(r, 180 * (attempt + 1)));
  }
  throw lastErr;
}

const ItineraryBodySchema = z.object({
  text: z.string().min(1).max(8000),
  locale: z.string().optional(),
});

const driveCache = new Map<string, ReturnType<typeof buildFixtureDriveRoute>>();

export interface ApiDispatchResult {
  status: number;
  body: unknown;
  rawBytes?: Uint8Array;
  contentType?: string;
  cacheControl?: string;
}

function getMapTilerKey(): string {
  return process.env.MAPTILER_KEY || process.env.VITE_MAPTILER_KEY || '';
}

function sanitizeMapTilerUrl(raw: string): string {
  const u = new URL(raw);
  u.searchParams.delete('key');
  return u.toString().replace(/%7B/gi, '{').replace(/%7D/gi, '}');
}

function rewriteMapTilerUrlsDeep(
  node: unknown,
  proxyBase: string,
): unknown {
  if (typeof node === 'string') {
    if (node.startsWith('https://api.maptiler.com/')) {
      const encoded = encodeURIComponent(sanitizeMapTilerUrl(node))
        .replace(/%7B/gi, '{')
        .replace(/%7D/gi, '}');
      return `${proxyBase}/api/map/proxy?url=${encoded}`;
    }
    return node;
  }
  if (Array.isArray(node)) {
    return node.map((item) => rewriteMapTilerUrlsDeep(item, proxyBase));
  }
  if (node && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      out[k] = rewriteMapTilerUrlsDeep(v, proxyBase);
    }
    return out;
  }
  return node;
}

async function geocodePlacesLive(
  q: string,
  locale = 'en',
): Promise<{ candidates: PlaceCandidate[]; source: 'maptiler' | 'provider' | 'fixture' }> {
  const trimmed = q.trim();
  const coordCands = parseCoordinateInput(trimmed);
  const local = searchLocalPlaces(trimmed, 8);

  if (trimmed.length < 2) {
    return { candidates: local, source: 'fixture' };
  }

  const maptilerKey = getMapTilerKey();
  if (maptilerKey && process.env.VITEST !== 'true') {
    try {
      const upstream = await fetch(
        `https://api.maptiler.com/geocoding/${encodeURIComponent(trimmed)}.json?key=${encodeURIComponent(maptilerKey)}&language=${encodeURIComponent(locale)}&limit=8`,
        { signal: AbortSignal.timeout(4000) },
      );
      if (upstream.ok) {
        const data = (await upstream.json()) as {
          features?: Array<{
            id?: string;
            text?: string;
            place_name?: string;
            center?: [number, number];
            bbox?: [number, number, number, number];
            context?: Array<{ id?: string; text?: string; country_code?: string }>;
            properties?: { country_code?: string };
          }>;
        };
        const cands: PlaceCandidate[] = [];
        for (const f of data.features ?? []) {
          if (!f.center || f.center.length < 2) continue;
          const countryCtx = f.context?.find((c) => c.id?.startsWith('country'));
          const iso2 = (
            countryCtx?.country_code ??
            f.properties?.country_code ??
            'XX'
          ).toUpperCase();
          cands.push({
            providerId: f.id ?? `mt_${f.center[0]}_${f.center[1]}`,
            name: f.text || f.place_name?.split(',')[0] || trimmed,
            country: countryCtx?.text || f.place_name?.split(',').slice(-1)[0]?.trim() || 'Unknown',
            iso2: iso2.length === 2 ? iso2 : 'XX',
            point: [f.center[0], f.center[1]],
            bounds: f.bbox,
            source: 'provider',
          });
        }
        if (cands.length > 0) {
          return { candidates: [...coordCands, ...cands].slice(0, 8), source: 'maptiler' };
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  if (process.env.GEOCODER_URL && process.env.VITEST !== 'true') {
    try {
      const upstream = await fetch(
        `${process.env.GEOCODER_URL}?q=${encodeURIComponent(trimmed)}&format=json&addressdetails=1&accept-language=${encodeURIComponent(locale)}`,
        {
          headers: {
            'User-Agent': process.env.GEOCODER_USER_AGENT || 'AtlasCutTravelStudio/1.0',
          },
          signal: AbortSignal.timeout(4000),
        },
      );
      if (upstream.ok) {
        const items = (await upstream.json()) as Array<{
          place_id?: string | number;
          display_name?: string;
          lat?: string;
          lon?: string;
          address?: { country?: string; country_code?: string };
        }>;
        const candidates: PlaceCandidate[] = items
          .slice(0, 8)
          .map((it) => ({
            providerId: String(it.place_id ?? Math.random()),
            name: (it.display_name ?? trimmed).split(',')[0] ?? trimmed,
            country: it.address?.country ?? 'Unknown',
            iso2: (it.address?.country_code ?? 'XX').toUpperCase(),
            point: [Number(it.lon), Number(it.lat)] as [number, number],
            source: 'provider' as const,
          }))
          .filter((c) => Number.isFinite(c.point[0]) && Number.isFinite(c.point[1]));
        if (candidates.length > 0) {
          return { candidates: [...coordCands, ...candidates].slice(0, 8), source: 'provider' };
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  return { candidates: local, source: 'fixture' };
}

export async function handleApiRequest(
  method: string,
  rawUrl: string,
  rawBody?: unknown,
  originBase = '',
): Promise<ApiDispatchResult> {
  if (method === 'OPTIONS') {
    return { status: 204, body: {} };
  }

  const url = new URL(rawUrl, `http://localhost:${PORT}`);
  const hasGemini = Boolean(process.env.GEMINI_API_KEY || process.env.AI_API_KEY);
  const hasOrs = Boolean(process.env.ORS_API_KEY || process.env.ROUTING_URL);
  const maptilerKey = getMapTilerKey();
  const hasMapTiler = Boolean(maptilerKey);

  try {
    if (method === 'GET' && url.pathname === '/api/health') {
      return {
        status: 200,
        body: {
          ok: true,
          providers: {
            geocoding: hasMapTiler ? 'maptiler' : process.env.GEOCODER_URL ? 'configured' : 'fixture',
            routing: hasOrs ? 'openrouteservice' : 'fixture',
            aiItinerary: hasGemini ? 'gemini' : 'deterministic-fallback',
            mapTiles: hasMapTiler ? 'maptiler' : 'natural-earth-fallback',
          },
        },
      };
    }

    // Secure MapTiler style proxy (never exposes MAPTILER_KEY to the browser)
    if (method === 'GET' && url.pathname === '/api/map/style') {
      if (!maptilerKey) {
        return { status: 404, body: { error: 'MapTiler key not configured on server.' } };
      }
      const styleId = url.searchParams.get('styleId') ?? 'sunlit-coast';
      const terrain = url.searchParams.get('terrain') === '1';
      const exaggerationRaw = Number(url.searchParams.get('exaggeration') ?? '1.5');
      const exaggeration = Number.isFinite(exaggerationRaw)
        ? Math.max(0.5, Math.min(3, exaggerationRaw))
        : 1.5;
      const mtStyle = resolveMapTilerStyleName(styleId, terrain);
      if (!mtStyle) {
        return { status: 400, body: { error: 'Chromakey styles do not use vector tiles.' } };
      }
      const upstream = await fetchWithRetry(
        `https://api.maptiler.com/maps/${encodeURIComponent(mtStyle)}/style.json?key=${encodeURIComponent(maptilerKey)}`,
        {},
        6000,
        1,
      );
      if (!upstream.ok) {
        return { status: upstream.status, body: { error: 'Failed to load upstream map style.' } };
      }
      const styleJson = (await upstream.json()) as Record<string, unknown>;
      const rewritten = rewriteMapTilerUrlsDeep(styleJson, originBase) as Record<string, unknown>;
      if (terrain) {
        const sources =
          rewritten.sources && typeof rewritten.sources === 'object'
            ? { ...(rewritten.sources as Record<string, unknown>) }
            : {};
        if (!sources['atlascut-terrain']) {
          sources['atlascut-terrain'] = {
            type: 'raster-dem',
            url: `${originBase}/api/map/proxy?url=${encodeURIComponent('https://api.maptiler.com/tiles/terrain-rgb-v2/tiles.json')}`,
            tileSize: 256,
          };
        }
        rewritten.sources = sources;
        rewritten.terrain = {
          source: 'atlascut-terrain',
          exaggeration,
        };
      }
      return {
        status: 200,
        body: rewritten,
        cacheControl: 'public, max-age=3600',
      };
    }

    // Secure MapTiler resource proxy (strictly allowlisted to api.maptiler.com, supporting MapLibre sprite suffixes)
    if (method === 'GET' && url.pathname.startsWith('/api/map/proxy')) {
      if (!maptilerKey) {
        return { status: 404, body: { error: 'MapTiler key not configured on server.' } };
      }
      const suffix = url.pathname.slice('/api/map/proxy'.length);
      const targetRaw = url.searchParams.get('url') ?? '';
      let targetUrl: URL;
      try {
        targetUrl = new URL(targetRaw);
      } catch {
        return { status: 400, body: { error: 'Invalid proxy target URL.' } };
      }
      if (targetUrl.protocol !== 'https:' || targetUrl.hostname !== 'api.maptiler.com') {
        return { status: 403, body: { error: 'Forbidden proxy target host.' } };
      }
      if (suffix && /^(@2x)?\.(json|png)$/.test(suffix) && !targetUrl.pathname.endsWith(suffix)) {
        targetUrl.pathname = `${targetUrl.pathname}${suffix}`;
      }
      targetUrl.searchParams.set('key', maptilerKey);

      const upstream = await fetch(targetUrl.toString(), {
        signal: AbortSignal.timeout(8000),
      });
      const ct = upstream.headers.get('content-type') || 'application/octet-stream';
      if (!upstream.ok) {
        return { status: upstream.status, body: { error: 'Upstream tile request failed.' } };
      }
      if (ct.includes('application/json')) {
        const json = (await upstream.json()) as unknown;
        return {
          status: 200,
          body: rewriteMapTilerUrlsDeep(json, originBase),
          cacheControl: 'public, max-age=3600',
        };
      }
      const buf = new Uint8Array(await upstream.arrayBuffer());
      return {
        status: 200,
        body: null,
        rawBytes: buf,
        contentType: ct,
        cacheControl: 'public, max-age=86400',
      };
    }

    if (method === 'GET' && url.pathname === '/api/places') {
      const q = url.searchParams.get('q') ?? '';
      const locale = url.searchParams.get('locale') ?? 'en';
      const result = await geocodePlacesLive(q, locale);
      return { status: 200, body: result };
    }

    if (method === 'POST' && url.pathname === '/api/drive') {
      const body = DriveBodySchema.parse(rawBody ?? {});
      const profile = body.profile ?? 'driving';
      const key = `${profile}:${[body.from, ...(body.via ?? []), body.to]
        .map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`)
        .join('|')}`;
      const cached = driveCache.get(key);
      if (cached) {
        return { status: 200, body: cached };
      }

      if (profile === 'rail' || profile === 'marine') {
        const ghKey = process.env.GRAPHHOPPER_API_KEY;
        const ghBase = process.env.GRAPHHOPPER_URL || 'https://graphhopper.com/api/1';
        if (profile === 'rail' && ghKey && process.env.VITEST !== 'true') {
          try {
            const pts = [body.from, ...(body.via ?? []), body.to]
              .map((p) => `point=${p[1]},${p[0]}`)
              .join('&');
            const ghRes = await fetchWithRetry(
              `${ghBase}/route?${pts}&profile=train&points_encoded=false&key=${encodeURIComponent(ghKey)}`,
              {},
              7000,
              1,
            );
            if (ghRes.ok) {
              const ghData = (await ghRes.json()) as {
                paths?: Array<{
                  distance?: number;
                  points?: { coordinates?: Array<[number, number]> };
                }>;
              };
              const p0 = ghData.paths?.[0];
              if (p0?.points?.coordinates && p0.points.coordinates.length >= 2) {
                const resBody = {
                  ok: true,
                  geometry: p0.points.coordinates,
                  distanceM: p0.distance ?? 0,
                  attribution: '© GraphHopper • OpenStreetMap contributors',
                  source: 'provider' as const,
                  providerName: 'graphhopper' as const,
                  warnings: [],
                };
                driveCache.set(key, resBody);
                return { status: 200, body: resBody };
              }
            }
          } catch {
            // Fall through to corridor geometry with attribution
          }
        }
        const corridor = buildFixtureDriveRoute({ ...body, profile });
        driveCache.set(key, corridor);
        return { status: 200, body: corridor };
      }

      const orsKey = process.env.ORS_API_KEY;
      const orsProfile =
        profile === 'cycling'
          ? 'cycling-regular'
          : profile === 'walking'
            ? 'foot-walking'
            : 'driving-car';
      if (orsKey && process.env.VITEST !== 'true') {
        try {
          const coordinates = [body.from, ...(body.via ?? []), body.to].map((p) => [p[0], p[1]]);
          const upstream = await fetchWithRetry(
            `https://api.heigit.org/openrouteservice/v2/directions/${orsProfile}/geojson`,
            {
              method: 'POST',
              headers: {
                Authorization: orsKey,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ coordinates }),
            },
            7000,
            2,
          );
          if (upstream.status === 429) {
            return {
              status: 429,
              body: {
                ok: false,
                errorKind: 'quota',
                errorMessage: 'OpenRouteService rate limit reached.',
              },
            };
          }
          if (upstream.ok) {
            const data = (await upstream.json()) as {
              features?: Array<{
                geometry?: { coordinates?: Array<[number, number]> };
                properties?: { summary?: { distance?: number } };
              }>;
            };
            const feat = data.features?.[0];
            const coords = feat?.geometry?.coordinates;
            if (coords && coords.length >= 2) {
              const resBody = {
                ok: true,
                geometry: coords,
                distanceM: feat?.properties?.summary?.distance ?? 0,
                attribution: '© OpenRouteService contributors • OpenStreetMap data',
                source: 'provider' as const,
                providerName: 'openrouteservice' as const,
                warnings: [],
              };
              driveCache.set(key, resBody);
              return { status: 200, body: resBody };
            }
          } else {
            const errJson = (await upstream.json().catch(() => ({}))) as {
              error?: { code?: number; message?: string };
            };
            if (upstream.status === 404 || errJson.error?.code === 2009 || errJson.error?.code === 2010) {
              return {
                status: 422,
                body: {
                  ok: false,
                  errorKind: 'no-route',
                  errorMessage: errJson.error?.message || 'No drivable road connection found between stops.',
                },
              };
            }
          }
        } catch (err) {
          if (err instanceof DOMException && err.name === 'TimeoutError') {
            return {
              status: 504,
              body: {
                ok: false,
                errorKind: 'timeout',
                errorMessage: 'OpenRouteService routing timed out.',
              },
            };
          }
        }
      }

      const ghKey = process.env.GRAPHHOPPER_API_KEY;
      const ghBase = process.env.GRAPHHOPPER_URL || 'https://graphhopper.com/api/1';
      if (ghKey && process.env.VITEST !== 'true') {
        try {
          const ghProfile =
            profile === 'cycling' ? 'bike' : profile === 'walking' ? 'foot' : 'car';
          const pts = [body.from, ...(body.via ?? []), body.to]
            .map((p) => `point=${p[1]},${p[0]}`)
            .join('&');
          const upstream = await fetchWithRetry(
            `${ghBase}/route?${pts}&profile=${ghProfile}&points_encoded=false&key=${encodeURIComponent(ghKey)}`,
            {},
            6000,
            1,
          );
          if (upstream.ok) {
            const ghData = (await upstream.json()) as {
              paths?: Array<{
                distance?: number;
                points?: { coordinates?: Array<[number, number]> };
              }>;
            };
            const p0 = ghData.paths?.[0];
            if (p0?.points?.coordinates && p0.points.coordinates.length >= 2) {
              const resBody = {
                ok: true,
                geometry: p0.points.coordinates,
                distanceM: p0.distance ?? 0,
                attribution: '© GraphHopper • OpenStreetMap contributors',
                source: 'provider' as const,
                providerName: 'graphhopper' as const,
                warnings: [],
              };
              driveCache.set(key, resBody);
              return { status: 200, body: resBody };
            }
          }
        } catch {
          // fall through cleanly
        }
      }

      const osrmBase = process.env.ROUTING_URL || (process.env.OSRM_PUBLIC === '1' ? 'https://router.project-osrm.org' : '');
      if (osrmBase && process.env.VITEST !== 'true') {
        try {
          const osrmProf =
            profile === 'cycling' ? 'bicycle' : profile === 'walking' ? 'foot' : 'driving';
          const coords = [body.from, ...(body.via ?? []), body.to]
            .map((p) => `${p[0]},${p[1]}`)
            .join(';');
          const upstream = await fetchWithRetry(
            `${osrmBase}/route/v1/${osrmProf}/${coords}?overview=full&geometries=geojson`,
            {},
            6000,
            1,
          );
          if (upstream.ok) {
            const data = (await upstream.json()) as {
              routes?: Array<{
                distance?: number;
                geometry?: { coordinates?: Array<[number, number]> };
              }>;
            };
            const route = data.routes?.[0];
            if (route?.geometry?.coordinates && route.geometry.coordinates.length >= 2) {
              const resBody = {
                ok: true,
                geometry: route.geometry.coordinates,
                distanceM: route.distance ?? 0,
                attribution: 'OSRM • OpenStreetMap contributors',
                source: 'provider' as const,
                providerName: 'osrm' as const,
                warnings: [],
              };
              driveCache.set(key, resBody);
              return { status: 200, body: resBody };
            }
          }
        } catch {
          // fall through
        }
      }

      if (body.requireProvider) {
        return {
          status: 503,
          body: {
            ok: false,
            errorKind: 'network',
            errorMessage: 'Configured live road routing provider returned no route; straight-line substitution disabled.',
          },
        };
      }

      const fixture = buildFixtureDriveRoute({ ...body, profile });
      if (fixture.ok) {
        driveCache.set(key, fixture);
        return { status: 200, body: fixture };
      }
      return { status: 422, body: fixture };
    }

    if (method === 'POST' && url.pathname === '/api/itinerary') {
      const body = ItineraryBodySchema.parse(rawBody ?? {});
      const geminiKey = process.env.GEMINI_API_KEY || process.env.AI_API_KEY;

      if (geminiKey && process.env.VITEST !== 'true') {
        try {
          const prompt = [
            'Extract an ordered travel itinerary from the user text.',
            'Return ONLY valid JSON with shape:',
            '{ "stops": [{ "name": "City or landmark", "country": "Country", "suggestedMode": "direct" | "driving" | "rail" | "marine", "suggestedVehicle": "airliner" | "car" | "train" | "cruise-ship" | "motorcycle" | "bicycle" | "walk" }], "uncertainties": ["optional note"] }',
            'Never invent stops not implied by the user. Preserve visit order.',
            `User text: ${body.text}`,
          ].join('\n');

          const upstream = await fetchWithRetry(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                generationConfig: {
                  responseMimeType: 'application/json',
                  temperature: 0.1,
                  thinkingConfig: { thinkingBudget: 0 },
                },
              }),
            },
            15000,
            1,
          );

          if (upstream.ok) {
            const payload = (await upstream.json()) as {
              candidates?: Array<{
                content?: { parts?: Array<{ text?: string }> };
              }>;
            };
            const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
            const cleanedJson = rawText
              .replace(/^```json\s*/i, '')
              .replace(/```$/i, '')
              .trim();
            if (cleanedJson) {
              const parsedRaw = JSON.parse(cleanedJson) as unknown;
              let stopList: Array<{
                name?: string;
                country?: string;
                suggestedMode?: string;
                suggestedVehicle?: string;
              }> = [];
              let uncertainties: string[] = [];

              if (Array.isArray(parsedRaw)) {
                for (let idx = 0; idx < parsedRaw.length; idx++) {
                  const seg = parsedRaw[idx] as Record<string, unknown>;
                  const dep = typeof seg.departure === 'string' ? seg.departure : typeof seg.from === 'string' ? seg.from : undefined;
                  const arr = typeof seg.arrival === 'string' ? seg.arrival : typeof seg.to === 'string' ? seg.to : undefined;
                  const modeStr = String(seg.transport_mode ?? seg.mode ?? '').toLowerCase();
                  const mappedMode = modeStr.includes('train') || modeStr.includes('rail')
                    ? 'rail'
                    : modeStr.includes('ship') || modeStr.includes('boat') || modeStr.includes('ferry')
                      ? 'marine'
                      : modeStr.includes('car') || modeStr.includes('drive') || modeStr.includes('bus')
                        ? 'driving'
                        : 'direct';
                  if (idx === 0 && dep) stopList.push({ name: dep, suggestedMode: mappedMode });
                  if (arr) stopList.push({ name: arr, suggestedMode: mappedMode });
                  if (typeof seg.name === 'string') stopList.push(seg as { name?: string; country?: string; suggestedMode?: string });
                }
              } else if (parsedRaw && typeof parsedRaw === 'object') {
                const obj = parsedRaw as {
                  stops?: typeof stopList;
                  uncertainties?: string[];
                };
                stopList = Array.isArray(obj.stops) ? obj.stops : [];
                uncertainties = Array.isArray(obj.uncertainties) ? obj.uncertainties : [];
              }

              const resolved = await Promise.all(
                stopList
                  .filter((s) => typeof s.name === 'string' && s.name.trim().length > 0)
                  .slice(0, 25)
                  .map(async (s) => {
                    const qStr = s.country ? `${s.name}, ${s.country}` : s.name!;
                    const geo = await geocodePlacesLive(qStr, body.locale ?? 'en');
                    const matches = geo.candidates.slice(0, 4);
                    const modeNormalized =
                      s.suggestedMode === 'driving' ||
                      s.suggestedMode === 'rail' ||
                      s.suggestedMode === 'marine'
                        ? s.suggestedMode
                        : 'direct';
                    return {
                      rawText: qStr,
                      query: s.name!,
                      suggestedMode: modeNormalized,
                      suggestedVehicle: s.suggestedVehicle,
                      candidates: matches,
                      ambiguous:
                        matches.length > 1 &&
                        matches[0]?.name.toLowerCase() !== s.name!.toLowerCase(),
                      unresolved: matches.length === 0,
                    };
                  }),
              );

              if (resolved.length > 0) {
                return {
                  status: 200,
                  body: {
                    mode: 'gemini-ai',
                    items: resolved,
                    uncertainties,
                    notice: 'Extracted via Gemini AI and geocoded for your approval.',
                  },
                };
              }
            }
          }
        } catch {
          // Fall through cleanly to deterministic list parsing
        }
      }

      const items = parseDeterministicItinerary(body.text);
      const resolved = await Promise.all(
        items.map(async (item) => {
          const geo = await geocodePlacesLive(item.query, body.locale ?? 'en');
          const matches = geo.candidates.slice(0, 4);
          return {
            rawText: item.rawText,
            query: item.query,
            suggestedMode: item.suggestedMode,
            candidates: matches,
            ambiguous:
              matches.length > 1 &&
              matches[0]?.name.toLowerCase() !== item.query.toLowerCase(),
            unresolved: matches.length === 0,
          };
        }),
      );

      return {
        status: 200,
        body: {
          mode: 'deterministic-list',
          items: resolved,
          notice: hasGemini
            ? 'Gemini fell back to deterministic list parser for this input.'
            : 'Parsed deterministically from pasted list.',
        },
      };
    }

    return { status: 404, body: { error: 'Not found' } };
  } catch (err) {
    return {
      status: 400,
      body: { error: err instanceof Error ? err.message : 'Bad request' },
    };
  }
}

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function sendSecurityHeaders(res: http.ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
}

function tryServeStatic(
  staticDir: string,
  reqPath: string,
  res: http.ServerResponse,
): boolean {
  if (!fs.existsSync(staticDir)) return false;
  const cleanRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const resolved = path.resolve(staticDir, cleanRel);
  if (!resolved.startsWith(path.resolve(staticDir))) return false;

  let fileToServe = resolved;
  if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
    // SPA fallback to index.html
    fileToServe = path.join(staticDir, 'index.html');
    if (!fs.existsSync(fileToServe)) return false;
  }

  const ext = path.extname(fileToServe).toLowerCase();
  const mime = MIME_MAP[ext] ?? 'application/octet-stream';
  const cacheControl = ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable';
  sendSecurityHeaders(res);
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': cacheControl,
  });
  fs.createReadStream(fileToServe).pipe(res);
  return true;
}

function sendJson(
  res: http.ServerResponse,
  status: number,
  body: unknown,
  cacheControl?: string,
): void {
  sendSecurityHeaders(res);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
  if (cacheControl) headers['Cache-Control'] = cacheControl;
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 1024 * 1024) {
      throw new Error('Request payload too large.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export function createApiServer(): http.Server {
  const staticCandidates = [
    process.env.STATIC_DIR || '',
    path.resolve(process.cwd(), 'public'),
    path.resolve(process.cwd(), 'apps/web/dist'),
  ].filter(Boolean);
  const staticDir = staticCandidates.find((d) => fs.existsSync(d)) ?? '';

  return http.createServer(async (req, res) => {
    const rawUrl = req.url ?? '/';
    const pathname = rawUrl.split('?')[0] ?? '/';

    if (!pathname.startsWith('/api/') && (req.method === 'GET' || req.method === 'HEAD')) {
      if (staticDir && tryServeStatic(staticDir, pathname, res)) {
        return;
      }
    }

    const rawBody =
      req.method === 'POST' || req.method === 'PUT'
        ? await readJsonBody(req).catch(() => ({}))
        : undefined;

    const rawHost = String(req.headers['host'] ?? `localhost:${PORT}`);
    const isLocalHost =
      rawHost.startsWith('localhost') || rawHost.startsWith('127.0.0.1');
    const forwardedProto = String(req.headers['x-forwarded-proto'] ?? '')
      .split(',')[0]
      ?.trim();
    const protoHeader =
      forwardedProto || (rawHost.endsWith(':443') || !isLocalHost ? 'https' : 'http');
    const cleanHost =
      protoHeader === 'https' ? rawHost.replace(/:443$/, '') : rawHost;
    const originBase = `${protoHeader}://${cleanHost}`;

    const result = await handleApiRequest(
      req.method ?? 'GET',
      rawUrl,
      rawBody,
      originBase,
    );

    if (result.rawBytes) {
      sendSecurityHeaders(res);
      res.writeHead(result.status, {
        'Content-Type': result.contentType ?? 'application/octet-stream',
        'Cache-Control': result.cacheControl ?? 'public, max-age=86400',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(result.rawBytes);
      return;
    }

    sendJson(res, result.status, result.body, result.cacheControl);
  });
}

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))
) {
  const server = createApiServer();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `AtlasCut Travel Studio server listening on http://0.0.0.0:${PORT}`,
    );
  });
}
