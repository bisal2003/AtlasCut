import type { Point } from '@travel-studio/project';
import { haversineDistanceM } from './math';
import { PlaceCandidate, searchLocalPlaces } from './places';

export interface DriveRouteRequest {
  from: Point;
  to: Point;
  via?: Point[];
  profile?: 'driving';
}

export interface DriveRouteResult {
  ok: boolean;
  geometry: Point[];
  distanceM: number;
  attribution: string;
  source: 'fixture' | 'provider';
  warnings: string[];
  errorKind?: 'no-route' | 'timeout' | 'quota' | 'network';
  errorMessage?: string;
}

export interface GeoProviderAdapter {
  searchPlaces(
    query: string,
    opts?: { locale?: string; signal?: AbortSignal },
  ): Promise<PlaceCandidate[]>;
  routeDrive(
    req: DriveRouteRequest,
    opts?: { signal?: AbortSignal },
  ): Promise<DriveRouteResult>;
}

/**
 * Generates a realistic deterministic road-like polyline between nearby land points
 * for local offline/fixture mode, and cleanly returns 'no-route' for transoceanic legs
 * (> 3,500 km or crossing large oceans) so tests can verify no-coverage handling.
 */
export function buildFixtureDriveRoute(req: DriveRouteRequest): DriveRouteResult {
  const waypoints = [req.from, ...(req.via ?? []), req.to];
  const directDist = haversineDistanceM(req.from, req.to);

  // Detect obviously non-drivable ocean crossings (e.g., Europe <-> Americas, Honolulu <-> Mainland, etc.)
  const isIslandOrOceanic = (p: Point) => {
    // Honolulu / Pacific islands
    if (p[0] < -140 && p[1] > 15 && p[1] < 25) return true;
    // Bali / Santorini rough bounding checks for long ocean hops
    return false;
  };
  const crossesAtlantic =
    (req.from[0] < -30 && req.to[0] > -15) || (req.to[0] < -30 && req.from[0] > -15);
  const crossesPacific =
    (req.from[0] > 100 && req.to[0] < -100) || (req.to[0] > 100 && req.from[0] < -100);

  if (
    directDist > 4_000_000 ||
    crossesAtlantic ||
    crossesPacific ||
    (directDist > 400_000 && (isIslandOrOceanic(req.from) || isIslandOrOceanic(req.to)))
  ) {
    return {
      ok: false,
      geometry: [req.from, req.to],
      distanceM: directDist,
      attribution: 'Local fixture routing (no road coverage)',
      source: 'fixture',
      warnings: ['No drivable road connection exists between these locations.'],
      errorKind: 'no-route',
      errorMessage: 'No driving coverage between selected stops.',
    };
  }

  // Build deterministic curved road waypoints between consecutive points
  const geometry: Point[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]!;
    const b = waypoints[i + 1]!;
    const steps = 16;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    // Normal vector for gentle realistic highway curvature
    const nx = -dy / len;
    const ny = dx / len;
    const amp = Math.min(0.35, len * 0.08);

    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const wave = Math.sin(t * Math.PI * 2) * amp * Math.sin(t * Math.PI);
      geometry.push([a[0] + dx * t + nx * wave, a[1] + dy * t + ny * wave]);
    }
  }
  geometry.push(waypoints[waypoints.length - 1]!);

  let totalM = 0;
  for (let i = 1; i < geometry.length; i++) {
    totalM += haversineDistanceM(geometry[i - 1]!, geometry[i]!);
  }

  return {
    ok: true,
    geometry,
    distanceM: totalM,
    attribution: 'Local Fixture Road Geometry (configure routing API key for live roads)',
    source: 'fixture',
    warnings: [
      'Using offline fixture road geometry. Configure a routing provider in apps/api for real turn-by-turn roads.',
    ],
  };
}

export function createBrowserGeoAdapter(apiBaseUrl = ''): GeoProviderAdapter {
  const driveCache = new Map<string, DriveRouteResult>();
  const normalizedBase = apiBaseUrl === '/' ? '' : apiBaseUrl.replace(/\/$/, '');
  const useRemote = apiBaseUrl.length > 0;

  return {
    async searchPlaces(query, opts) {
      const local = searchLocalPlaces(query);
      if (!useRemote) {
        return local;
      }
      try {
        const res = await fetch(
          `${normalizedBase}/api/places?q=${encodeURIComponent(query)}&locale=${encodeURIComponent(opts?.locale ?? 'en')}`,
          { signal: opts?.signal },
        );
        if (!res.ok) return local;
        const data = (await res.json()) as { candidates?: PlaceCandidate[] };
        return data.candidates && data.candidates.length > 0 ? data.candidates : local;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        return local;
      }
    },

    async routeDrive(req, opts) {
      const cacheKey = `driving:${[req.from, ...(req.via ?? []), req.to]
        .map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`)
        .join('|')}`;
      const cached = driveCache.get(cacheKey);
      if (cached) return cached;

      if (!useRemote) {
        const fixture = buildFixtureDriveRoute(req);
        if (fixture.ok) driveCache.set(cacheKey, fixture);
        return fixture;
      }

      try {
        const res = await fetch(`${normalizedBase}/api/drive`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(req),
          signal: opts?.signal,
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as {
            errorKind?: DriveRouteResult['errorKind'];
            errorMessage?: string;
          };
          return {
            ok: false,
            geometry: [req.from, req.to],
            distanceM: haversineDistanceM(req.from, req.to),
            attribution: 'Routing provider',
            source: 'provider',
            warnings: [errBody.errorMessage ?? `Routing failed (${res.status}).`],
            errorKind: errBody.errorKind ?? 'network',
            errorMessage: errBody.errorMessage ?? `Routing failed (${res.status}).`,
          };
        }
        const data = (await res.json()) as DriveRouteResult;
        if (data.ok) driveCache.set(cacheKey, data);
        return data;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        return buildFixtureDriveRoute(req);
      }
    },
  };
}
