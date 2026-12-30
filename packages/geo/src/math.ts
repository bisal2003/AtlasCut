import type { Leg, Point } from '@travel-studio/project';

export const EARTH_RADIUS_M = 6371008.8;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function haversineDistanceM(a: Point, b: Point): number {
  const lat1 = a[1] * DEG2RAD;
  const lat2 = b[1] * DEG2RAD;
  const dLat = (b[1] - a[1]) * DEG2RAD;
  const dLng = (b[0] - a[0]) * DEG2RAD;

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return EARTH_RADIUS_M * c;
}

export function cumulativeDistancesM(path: Point[]): number[] {
  const out: number[] = [0];
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    const seg = haversineDistanceM(path[i - 1]!, path[i]!);
    acc += Number.isFinite(seg) ? seg : 0;
    out.push(acc);
  }
  return out;
}

export function totalLegDistanceM(leg: Pick<Leg, 'kind' | 'path'>): number {
  if (leg.path.length < 2) return 0;
  if (leg.kind === 'direct' && leg.path.length === 2) {
    return haversineDistanceM(leg.path[0]!, leg.path[1]!);
  }
  const cum = cumulativeDistancesM(leg.path);
  return cum[cum.length - 1] ?? 0;
}

export function formatDistance(
  meters: number,
  units: 'km' | 'mi' | 'off',
): string {
  if (units === 'off') return '';
  if (units === 'mi') {
    const miles = meters / 1609.344;
    return miles >= 10 ? `${Math.round(miles).toLocaleString()} mi` : `${miles.toFixed(1)} mi`;
  }
  const km = meters / 1000;
  return km >= 10 ? `${Math.round(km).toLocaleString()} km` : `${km.toFixed(1)} km`;
}

function toCartesian(p: Point): [number, number, number] {
  const lat = p[1] * DEG2RAD;
  const lng = p[0] * DEG2RAD;
  const cosLat = Math.cos(lat);
  return [cosLat * Math.cos(lng), cosLat * Math.sin(lng), Math.sin(lat)];
}

function fromCartesian(v: [number, number, number], elev?: number): Point {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  const x = v[0] / len;
  const y = v[1] / len;
  const z = Math.max(-1, Math.min(1, v[2] / len));
  const lat = Math.asin(z) * RAD2DEG;
  const lng = Math.atan2(y, x) * RAD2DEG;
  return elev !== undefined ? [lng, lat, elev] : [lng, lat];
}

/**
 * Samples the shorter great-circle arc between two points using spherical linear interpolation.
 * Uses a deterministic orthogonal fallback axis for nearly antipodal pairs.
 */
export function sampleGreatCircle(a: Point, b: Point, segments = 48): Point[] {
  const dist = haversineDistanceM(a, b);
  if (dist < 1) return [a, b];

  const va = toCartesian(a);
  const vb = toCartesian(b);
  const dot = Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  const omega = Math.acos(dot);

  if (omega < 1e-6) {
    return [a, b];
  }

  const out: Point[] = [];
  const count = Math.max(2, segments);

  // Antipodal fallback: rotate around an orthogonal axis
  if (Math.PI - omega < 1e-4) {
    const ref: [number, number, number] = Math.abs(va[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const ax: [number, number, number] = [
      va[1] * ref[2] - va[2] * ref[1],
      va[2] * ref[0] - va[0] * ref[2],
      va[0] * ref[1] - va[1] * ref[0],
    ];
    const axLen = Math.hypot(ax[0], ax[1], ax[2]) || 1;
    const ortho: [number, number, number] = [ax[0] / axLen, ax[1] / axLen, ax[2] / axLen];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const theta = t * Math.PI;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      const v: [number, number, number] = [
        va[0] * c + ortho[0] * s,
        va[1] * c + ortho[1] * s,
        va[2] * c + ortho[2] * s,
      ];
      out.push(fromCartesian(v));
    }
    out[0] = a;
    out[out.length - 1] = b;
    return out;
  }

  const sinOmega = Math.sin(omega);
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const w1 = Math.sin((1 - t) * omega) / sinOmega;
    const w2 = Math.sin(t * omega) / sinOmega;
    const v: [number, number, number] = [
      w1 * va[0] + w2 * vb[0],
      w1 * va[1] + w2 * vb[1],
      w1 * va[2] + w2 * vb[2],
    ];
    const elev =
      a[2] !== undefined && b[2] !== undefined
        ? a[2] + (b[2] - a[2]) * t
        : undefined;
    out.push(fromCartesian(v, elev));
  }
  out[0] = a;
  out[out.length - 1] = b;
  return out;
}

/**
 * Unwraps consecutive longitudes so paths crossing ±180° stay continuous (e.g., 179 -> 181).
 */
export function unwrapLongitudes(path: Point[]): Point[] {
  if (path.length === 0) return [];
  const out: Point[] = [[...path[0]!] as Point];
  for (let i = 1; i < path.length; i++) {
    const prevLng = out[i - 1]![0];
    let lng = path[i]![0];
    while (lng - prevLng > 180) lng -= 360;
    while (lng - prevLng < -180) lng += 360;
    const p = path[i]!;
    out.push(p[2] !== undefined ? [lng, p[1], p[2]] : [lng, p[1]]);
  }
  return out;
}

/**
 * Splits a path at the ±180° antimeridian for clean 2D flat map rendering without wrap-around streaks.
 */
export function splitAtDateLine(path: Point[]): Point[][] {
  if (path.length < 2) return path.length === 1 ? [path] : [];
  const unwrapped = unwrapLongitudes(path);
  const segments: Point[][] = [];
  let current: Point[] = [];

  const pushPoint = (p: Point) => {
    let lng = p[0];
    while (lng > 180) lng -= 360;
    while (lng < -180) lng += 360;
    current.push(p[2] !== undefined ? [lng, p[1], p[2]] : [lng, p[1]]);
  };

  pushPoint(unwrapped[0]!);
  for (let i = 1; i < unwrapped.length; i++) {
    const a = unwrapped[i - 1]!;
    const b = unwrapped[i]!;
    const kA = Math.floor((a[0] + 180) / 360);
    const kB = Math.floor((b[0] + 180) / 360);
    if (kA !== kB && Math.abs(b[0] - a[0]) > 1e-9) {
      const boundary = kB > kA ? (kA + 1) * 360 - 180 : kA * 360 - 180;
      const t = (boundary - a[0]) / (b[0] - a[0]);
      const crossLat = a[1] + (b[1] - a[1]) * t;
      const crossElev =
        a[2] !== undefined && b[2] !== undefined
          ? a[2] + (b[2] - a[2]) * t
          : undefined;
      const exitLng = kB > kA ? 180 : -180;
      const enterLng = kB > kA ? -180 : 180;
      current.push(
        crossElev !== undefined
          ? [exitLng, crossLat, crossElev]
          : [exitLng, crossLat],
      );
      segments.push(current);
      current = [
        crossElev !== undefined
          ? [enterLng, crossLat, crossElev]
          : [enterLng, crossLat],
      ];
    }
    pushPoint(b);
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

export function normalizeAngleDeg(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

export function lerpAngleDeg(a: number, b: number, t: number): number {
  const diff = normalizeAngleDeg(b - a);
  return normalizeAngleDeg(a + diff * t);
}

/**
 * Bearing in degrees clockwise from true north (0 = North, 90 = East).
 */
export function bearingDeg(a: Point, b: Point): number {
  const lat1 = a[1] * DEG2RAD;
  const lat2 = b[1] * DEG2RAD;
  const dLng = (b[0] - a[0]) * DEG2RAD;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * RAD2DEG) + 360) % 360;
}

export interface PathSample {
  point: Point;
  headingDeg: number;
  distanceM: number;
  segmentIndex: number;
}

/**
 * Samples a polyline at normalized distance fraction u in [0, 1].
 * Uses binary search over cumulative meters, skips zero-length intervals,
 * and computes deterministic look-ahead heading.
 */
export function samplePathAtFraction(
  path: Point[],
  cumulativeD: number[],
  u: number,
  fallbackHeadingDeg = 90,
): PathSample {
  if (path.length === 0) {
    return { point: [0, 0], headingDeg: fallbackHeadingDeg, distanceM: 0, segmentIndex: 0 };
  }
  if (path.length === 1) {
    return { point: path[0]!, headingDeg: fallbackHeadingDeg, distanceM: 0, segmentIndex: 0 };
  }

  const clampedU = Math.max(0, Math.min(1, u));
  const totalM = cumulativeD[cumulativeD.length - 1] ?? 0;
  if (totalM <= 1e-6) {
    return {
      point: path[0]!,
      headingDeg: fallbackHeadingDeg,
      distanceM: 0,
      segmentIndex: 0,
    };
  }

  const targetM = clampedU * totalM;

  // Binary search for segment i where cumulativeD[i] <= targetM <= cumulativeD[i+1]
  let lo = 0;
  let hi = cumulativeD.length - 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((cumulativeD[mid + 1] ?? 0) < targetM) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }

  // Advance past any zero-length intervals if targetM sits on a duplicate point
  let segIdx = lo;
  while (
    segIdx < path.length - 2 &&
    (cumulativeD[segIdx + 1] ?? 0) - (cumulativeD[segIdx] ?? 0) < 1e-6
  ) {
    segIdx++;
  }

  const d0 = cumulativeD[segIdx] ?? 0;
  const d1 = cumulativeD[segIdx + 1] ?? d0;
  const span = d1 - d0;
  const localT = span > 1e-6 ? Math.max(0, Math.min(1, (targetM - d0) / span)) : 0;

  const p0 = path[segIdx]!;
  const p1 = path[segIdx + 1]!;
  // Interpolate across unwrapped delta so antimeridian segments stay accurate
  let dLng = p1[0] - p0[0];
  if (dLng > 180) dLng -= 360;
  if (dLng < -180) dLng += 360;
  let lng = p0[0] + dLng * localT;
  if (lng > 180) lng -= 360;
  if (lng < -180) lng += 360;
  const lat = p0[1] + (p1[1] - p0[1]) * localT;
  const elev =
    p0[2] !== undefined && p1[2] !== undefined
      ? p0[2] + (p1[2] - p0[2]) * localT
      : p0[2] ?? p1[2];
  const point: Point = elev !== undefined ? [lng, lat, elev] : [lng, lat];

  // Deterministic look-ahead sample for smooth tangent heading without frame history
  const lookAheadM = Math.min(totalM, targetM + Math.max(totalM * 0.015, 50));
  const lookBehindM = Math.max(0, targetM - Math.max(totalM * 0.015, 50));

  const sampleRawPoint = (distM: number): Point => {
    let l = 0;
    let r = cumulativeD.length - 2;
    while (l < r) {
      const m = (l + r) >> 1;
      if ((cumulativeD[m + 1] ?? 0) < distM) l = m + 1;
      else r = m;
    }
    const sd0 = cumulativeD[l] ?? 0;
    const sd1 = cumulativeD[l + 1] ?? sd0;
    const sSpan = sd1 - sd0;
    const st = sSpan > 1e-6 ? Math.max(0, Math.min(1, (distM - sd0) / sSpan)) : 0;
    const a = path[l]!;
    const b = path[l + 1]!;
    let dl = b[0] - a[0];
    if (dl > 180) dl -= 360;
    if (dl < -180) dl += 360;
    return [a[0] + dl * st, a[1] + (b[1] - a[1]) * st];
  };

  let heading = fallbackHeadingDeg;
  if (lookAheadM - lookBehindM > 1) {
    const pBack = sampleRawPoint(lookBehindM);
    const pFront = sampleRawPoint(lookAheadM);
    if (haversineDistanceM(pBack, pFront) > 0.5) {
      heading = bearingDeg(pBack, pFront);
    } else if (haversineDistanceM(p0, p1) > 0.5) {
      heading = bearingDeg(p0, p1);
    }
  } else if (haversineDistanceM(p0, p1) > 0.5) {
    heading = bearingDeg(p0, p1);
  }

  return { point, headingDeg: heading, distanceM: targetM, segmentIndex: segIdx };
}

export interface SignRouteCandidate {
  legId: string;
  legIndex: number;
  fraction: number;
  distanceFromRouteM: number;
  projectedPoint: Point;
}

/**
 * Projects a geographic coordinate onto local meter plane around the segment midpoint
 * to find the closest attachment on each leg and overall best attachment.
 */
export function findSignRouteAttachments(
  signPoint: Point,
  legs: Leg[],
): SignRouteCandidate[] {
  const candidates: SignRouteCandidate[] = [];

  for (let legIndex = 0; legIndex < legs.length; legIndex++) {
    const leg = legs[legIndex]!;
    const expanded =
      leg.kind === 'direct' && leg.path.length === 2
        ? sampleGreatCircle(leg.path[0]!, leg.path[1]!, 32)
        : leg.path;
    if (expanded.length < 2) continue;

    const cum = cumulativeDistancesM(expanded);
    const totalM = cum[cum.length - 1] ?? 0;
    if (totalM <= 0) continue;

    let bestDistM = Infinity;
    let bestFraction = 0;
    let bestPoint: Point = expanded[0]!;

    for (let i = 0; i < expanded.length - 1; i++) {
      const a = expanded[i]!;
      const b = expanded[i + 1]!;
      const midLatRad = ((a[1] + b[1]) * 0.5) * DEG2RAD;
      const mPerDegLat = 111320;
      const mPerDegLng = Math.max(1e-3, 111320 * Math.cos(midLatRad));

      let abLng = b[0] - a[0];
      if (abLng > 180) abLng -= 360;
      if (abLng < -180) abLng += 360;
      let apLng = signPoint[0] - a[0];
      if (apLng > 180) apLng -= 360;
      if (apLng < -180) apLng += 360;

      const ax = 0;
      const ay = 0;
      const bx = abLng * mPerDegLng;
      const by = (b[1] - a[1]) * mPerDegLat;
      const px = apLng * mPerDegLng;
      const py = (signPoint[1] - a[1]) * mPerDegLat;

      const ab2 = bx * bx + by * by;
      const t =
        ab2 > 1e-6
          ? Math.max(0, Math.min(1, ((px - ax) * bx + (py - ay) * by) / ab2))
          : 0;
      const projX = ax + bx * t;
      const projY = ay + by * t;
      const distM = Math.hypot(px - projX, py - projY);

      if (distM < bestDistM) {
        bestDistM = distM;
        const segLen = (cum[i + 1] ?? 0) - (cum[i] ?? 0);
        const alongM = (cum[i] ?? 0) + segLen * t;
        bestFraction = Math.max(0, Math.min(1, alongM / totalM));
        let projLng = a[0] + abLng * t;
        if (projLng > 180) projLng -= 360;
        if (projLng < -180) projLng += 360;
        bestPoint = [projLng, a[1] + (b[1] - a[1]) * t];
      }
    }

    candidates.push({
      legId: leg.id,
      legIndex,
      fraction: bestFraction,
      distanceFromRouteM: bestDistM,
      projectedPoint: bestPoint,
    });
  }

  candidates.sort((a, b) => a.distanceFromRouteM - b.distanceFromRouteM);
  return candidates;
}

/**
 * Smooths sharp intermediate vertices while preserving exact start and end points.
 */
export function smoothPathCorners(points: Point[], iterations = 2): Point[] {
  if (points.length <= 2) return points;
  let cur = points;
  for (let it = 0; it < iterations; it++) {
    const next: Point[] = [cur[0]!];
    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i]!;
      const b = cur[i + 1]!;
      if (i > 0) {
        next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      }
      if (i < cur.length - 2) {
        next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
    }
    next.push(cur[cur.length - 1]!);
    cur = next;
  }
  return cur;
}

/**
 * Generates a graceful bowed great-circle arc so short and north-south flights
 * also trace an expressive aerial curve rather than a ruler-straight segment.
 */
export function buildCurvedFlightArc(
  a: Point,
  b: Point,
  segments = 64,
  bowFactor = 1,
): Point[] {
  const base = sampleGreatCircle(a, b, segments);
  if (base.length < 3) return base;
  const unwrapped = unwrapLongitudes(base);
  const start = unwrapped[0]!;
  const end = unwrapped[unwrapped.length - 1]!;
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const chordDeg = Math.hypot(dx, dy);
  if (chordDeg < 1e-4) return base;

  const nx = -dy / chordDeg;
  const ny = dx / chordDeg;
  // Subtle north/upward arc bow scaled to chord length
  const bowSign = nx * 0.25 + ny >= 0 ? 1 : -1;
  const amp = Math.min(2.4, Math.max(0.18, chordDeg * 0.085)) * bowFactor * bowSign;

  const n = unwrapped.length - 1;
  const curved: Point[] = [a];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const p = unwrapped[i]!;
    const offset = Math.sin(t * Math.PI) * amp;
    let lng = p[0] + nx * offset;
    if (lng > 180) lng -= 360;
    if (lng < -180) lng += 360;
    const lat = Math.max(-85, Math.min(85, p[1] + ny * offset));
    curved.push(p[2] !== undefined ? [lng, lat, p[2]] : [lng, lat]);
  }
  curved.push(b);
  return curved;
}

/**
 * Builds an organic multi-bend zigzag / S-curve road or rail path between two points
 * so land transport routes read naturally as winding routes rather than straight lines.
 */
export function buildWindingLandPath(
  a: Point,
  b: Point,
  seed = 0,
  segments = 56,
): Point[] {
  const unwrapped = unwrapLongitudes([a, b]);
  const sPt = unwrapped[0]!;
  const ePt = unwrapped[1]!;
  const dx = ePt[0] - sPt[0];
  const dy = ePt[1] - sPt[1];
  const chordDeg = Math.hypot(dx, dy);
  if (chordDeg < 1e-5) return [a, b];

  const nx = -dy / chordDeg;
  const ny = dx / chordDeg;
  const count = Math.max(24, segments);
  const sign = seed % 2 === 0 ? 1 : -1;
  const amp = Math.min(1.6, Math.max(0.06, chordDeg * 0.095)) * sign;

  const out: Point[] = [a];
  for (let i = 1; i < count; i++) {
    const t = i / count;
    const envelope = Math.sin(t * Math.PI);
    // Multi-harmonic alternating zigzag bends smoothed cleanly by sine envelope
    const zigzag =
      Math.sin(t * Math.PI * 3.0) * 0.65 +
      Math.sin(t * Math.PI * 5.0 + seed * 0.9) * 0.35 +
      Math.sin(t * Math.PI * 9.0) * 0.14;
    const offset = envelope * zigzag * amp;
    let lng = sPt[0] + dx * t + nx * offset;
    if (lng > 180) lng -= 360;
    if (lng < -180) lng += 360;
    const lat = Math.max(-85, Math.min(85, sPt[1] + dy * t + ny * offset));
    out.push([lng, lat]);
  }
  out.push(b);
  return out;
}

export function computeBounds(points: Point[]): [number, number, number, number] {
  if (points.length === 0) return [-180, -60, 180, 75];
  const unwrapped = unwrapLongitudes(points);
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const p of unwrapped) {
    if (p[0] < minLng) minLng = p[0];
    if (p[0] > maxLng) maxLng = p[0];
    if (p[1] < minLat) minLat = p[1];
    if (p[1] > maxLat) maxLat = p[1];
  }
  return [minLng, minLat, maxLng, maxLat];
}
