import { XMLParser } from 'fast-xml-parser';
import { unzipSync } from 'fflate';
import type { Point } from '@travel-studio/project';
import { computeBounds, cumulativeDistancesM, haversineDistanceM } from './math';

export const MAX_IMPORT_BYTES = 50 * 1024 * 1024;
export const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
export const MAX_KMZ_ENTRIES = 100;
export const MAX_IMPORT_POINTS = 200_000;

export interface ParsedSegment {
  name?: string;
  points: Point[];
  times?: Array<string | undefined>;
  distanceM: number;
}

export interface ParsedTrackFile {
  format: 'gpx' | 'kml' | 'kmz';
  title?: string;
  waypoints: Array<{ name: string; point: Point }>;
  segments: ParsedSegment[];
  totalDistanceM: number;
  segmentBreakCount: number;
  pointCount: number;
  bounds: [number, number, number, number];
}

function asArray<T = Record<string, unknown>>(v: unknown): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? (v as T[]) : [v as T];
}

function rejectUnsafeXml(xmlText: string): void {
  const head = xmlText.slice(0, 4096);
  if (/<!DOCTYPE\b/i.test(head) || /<!ENTITY\b/i.test(head)) {
    throw new Error('Rejected XML containing DOCTYPE or external ENTITY declarations.');
  }
  if (!xmlText.trim().startsWith('<')) {
    throw new Error('Malformed XML: file does not begin with a valid XML element.');
  }
}

export function simplifyPath(points: Point[], toleranceDeg = 0.0002): Point[] {
  if (points.length <= 2) return points;
  let maxDist = 0;
  let idx = 0;
  const a = points[0]!;
  const b = points[points.length - 1]!;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;

  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    let dist: number;
    if (lenSq < 1e-12) {
      dist = Math.hypot(p[0] - a[0], p[1] - a[1]);
    } else {
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
      dist = Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
    }
    if (dist > maxDist) {
      maxDist = dist;
      idx = i;
    }
  }

  if (maxDist > toleranceDeg) {
    const left = simplifyPath(points.slice(0, idx + 1), toleranceDeg);
    const right = simplifyPath(points.slice(idx), toleranceDeg);
    return [...left.slice(0, -1), ...right];
  }
  return [a, b];
}

function segmentDistance(pts: Point[]): number {
  if (pts.length < 2) return 0;
  const cum = cumulativeDistancesM(pts);
  return cum[cum.length - 1] ?? 0;
}

export function parseGpxString(xmlText: string): ParsedTrackFile {
  rejectUnsafeXml(xmlText);
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    processEntities: false,
    parseTagValue: true,
    trimValues: true,
  });

  let doc: Record<string, unknown>;
  try {
    doc = parser.parse(xmlText) as Record<string, unknown>;
  } catch (err) {
    throw new Error(
      `Malformed GPX XML: ${err instanceof Error ? err.message : 'parse failed'}`,
    );
  }

  const gpx = doc['gpx'] as Record<string, unknown> | undefined;
  if (!gpx || typeof gpx !== 'object') {
    throw new Error('Malformed GPX: missing <gpx> root element.');
  }

  const segments: ParsedSegment[] = [];
  const waypoints: Array<{ name: string; point: Point }> = [];
  let totalPoints = 0;

  const parsePt = (pt: Record<string, unknown>): { point: Point; time?: string } | null => {
    const lat = Number(pt['@_lat']);
    const lon = Number(pt['@_lon']);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return null;
    }
    const eleRaw = pt['ele'];
    const ele = eleRaw !== undefined ? Number(eleRaw) : undefined;
    const point: Point =
      ele !== undefined && Number.isFinite(ele) ? [lon, lat, ele] : [lon, lat];
    const time = typeof pt['time'] === 'string' ? pt['time'] : undefined;
    totalPoints++;
    if (totalPoints > MAX_IMPORT_POINTS) {
      throw new Error(`Track exceeds maximum point limit (${MAX_IMPORT_POINTS}).`);
    }
    return { point, time };
  };

  for (const wpt of asArray(gpx['wpt'] as Record<string, unknown>)) {
    const parsed = parsePt(wpt);
    if (parsed) {
      waypoints.push({
        name: String(wpt['name'] ?? `Waypoint ${waypoints.length + 1}`),
        point: parsed.point,
      });
    }
  }

  for (const trk of asArray(gpx['trk'] as Record<string, unknown>)) {
    const trkName = typeof trk['name'] === 'string' ? trk['name'] : undefined;
    for (const seg of asArray(trk['trkseg'] as Record<string, unknown>)) {
      const pts: Point[] = [];
      const times: Array<string | undefined> = [];
      for (const trkpt of asArray(seg['trkpt'] as Record<string, unknown>)) {
        const parsed = parsePt(trkpt);
        if (parsed) {
          pts.push(parsed.point);
          times.push(parsed.time);
        }
      }
      if (pts.length >= 2) {
        segments.push({
          name: trkName,
          points: pts,
          times,
          distanceM: segmentDistance(pts),
        });
      } else if (pts.length === 1) {
        waypoints.push({
          name: trkName ?? `Track point ${waypoints.length + 1}`,
          point: pts[0]!,
        });
      }
    }
  }

  for (const rte of asArray(gpx['rte'] as Record<string, unknown>)) {
    const rteName = typeof rte['name'] === 'string' ? rte['name'] : undefined;
    const pts: Point[] = [];
    const times: Array<string | undefined> = [];
    for (const rtept of asArray(rte['rtept'] as Record<string, unknown>)) {
      const parsed = parsePt(rtept);
      if (parsed) {
        pts.push(parsed.point);
        times.push(parsed.time);
      }
    }
    if (pts.length >= 2) {
      segments.push({
        name: rteName,
        points: pts,
        times,
        distanceM: segmentDistance(pts),
      });
    }
  }

  if (segments.length === 0 && waypoints.length === 0) {
    throw new Error('GPX file contains no valid tracks, routes, or waypoints.');
  }

  const allPts = [
    ...segments.flatMap((s) => s.points),
    ...waypoints.map((w) => w.point),
  ];
  const totalDistanceM = segments.reduce((acc, s) => acc + s.distanceM, 0);
  const metadata = gpx['metadata'] as Record<string, unknown> | undefined;
  const title =
    typeof metadata?.['name'] === 'string'
      ? metadata['name']
      : segments[0]?.name;

  return {
    format: 'gpx',
    title,
    waypoints,
    segments,
    totalDistanceM,
    segmentBreakCount: Math.max(0, segments.length - 1),
    pointCount: totalPoints,
    bounds: computeBounds(allPts),
  };
}

function parseKmlCoordinateTuple(raw: string): Point | null {
  const parts = raw.trim().split(',');
  if (parts.length < 2) return null;
  const lng = Number(parts[0]);
  const lat = Number(parts[1]);
  const elev = parts[2] !== undefined ? Number(parts[2]) : undefined;
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return null;
  }
  return elev !== undefined && Number.isFinite(elev) ? [lng, lat, elev] : [lng, lat];
}

function parseKmlCoordinatesList(raw: unknown): Point[] {
  if (typeof raw !== 'string') return [];
  const tokens = raw.trim().split(/\s+/);
  const pts: Point[] = [];
  for (const tok of tokens) {
    const p = parseKmlCoordinateTuple(tok);
    if (p) pts.push(p);
  }
  return pts;
}

export function parseKmlString(
  xmlText: string,
  format: 'kml' | 'kmz' = 'kml',
): ParsedTrackFile {
  rejectUnsafeXml(xmlText);
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    processEntities: false,
    parseTagValue: true,
    trimValues: true,
  });

  let doc: Record<string, unknown>;
  try {
    doc = parser.parse(xmlText) as Record<string, unknown>;
  } catch (err) {
    throw new Error(
      `Malformed KML XML: ${err instanceof Error ? err.message : 'parse failed'}`,
    );
  }

  const kml = doc['kml'] as Record<string, unknown> | undefined;
  if (!kml || typeof kml !== 'object') {
    throw new Error('Malformed KML: missing <kml> root element.');
  }

  const segments: ParsedSegment[] = [];
  const waypoints: Array<{ name: string; point: Point }> = [];
  let totalPoints = 0;

  const visitNode = (node: unknown, inheritedName?: string) => {
    if (!node || typeof node !== 'object') return;
    const obj = node as Record<string, unknown>;
    const nodeName = typeof obj['name'] === 'string' ? obj['name'] : inheritedName;

    if (obj['Point'] && typeof obj['Point'] === 'object') {
      const coords = (obj['Point'] as Record<string, unknown>)['coordinates'];
      const pts = parseKmlCoordinatesList(coords);
      for (const p of pts) {
        totalPoints++;
        if (totalPoints > MAX_IMPORT_POINTS) {
          throw new Error(`KML exceeds maximum point limit (${MAX_IMPORT_POINTS}).`);
        }
        waypoints.push({
          name: nodeName ?? `Place ${waypoints.length + 1}`,
          point: p,
        });
      }
    }

    if (obj['LineString'] && typeof obj['LineString'] === 'object') {
      const coords = (obj['LineString'] as Record<string, unknown>)['coordinates'];
      const pts = parseKmlCoordinatesList(coords);
      totalPoints += pts.length;
      if (totalPoints > MAX_IMPORT_POINTS) {
        throw new Error(`KML exceeds maximum point limit (${MAX_IMPORT_POINTS}).`);
      }
      if (pts.length >= 2) {
        segments.push({
          name: nodeName,
          points: pts,
          distanceM: segmentDistance(pts),
        });
      }
    }

    if (obj['gx:Track'] && typeof obj['gx:Track'] === 'object') {
      const track = obj['gx:Track'] as Record<string, unknown>;
      const whens = asArray<string>(track['when']);
      const coordStrings = asArray<string>(track['gx:coord']);
      const pts: Point[] = [];
      const times: Array<string | undefined> = [];
      coordStrings.forEach((line, idx) => {
        if (typeof line !== 'string') return;
        const parts = line.trim().split(/\s+/);
        const lng = Number(parts[0]);
        const lat = Number(parts[1]);
        const elev = parts[2] !== undefined ? Number(parts[2]) : undefined;
        if (
          Number.isFinite(lng) &&
          Number.isFinite(lat) &&
          lat >= -90 &&
          lat <= 90 &&
          lng >= -180 &&
          lng <= 180
        ) {
          pts.push(elev !== undefined && Number.isFinite(elev) ? [lng, lat, elev] : [lng, lat]);
          times.push(typeof whens[idx] === 'string' ? whens[idx] : undefined);
        }
      });
      totalPoints += pts.length;
      if (totalPoints > MAX_IMPORT_POINTS) {
        throw new Error(`KML exceeds maximum point limit (${MAX_IMPORT_POINTS}).`);
      }
      if (pts.length >= 2) {
        segments.push({
          name: nodeName,
          points: pts,
          times,
          distanceM: segmentDistance(pts),
        });
      }
    }

    for (const key of ['Document', 'Folder', 'Placemark', 'MultiGeometry', 'gx:MultiTrack']) {
      for (const child of asArray(obj[key])) {
        visitNode(child, nodeName);
      }
    }
  };

  visitNode(kml);

  if (segments.length === 0 && waypoints.length === 0) {
    throw new Error('KML contains no valid LineString, gx:Track, or Point placemarks.');
  }

  const allPts = [
    ...segments.flatMap((s) => s.points),
    ...waypoints.map((w) => w.point),
  ];
  const docObj = kml['Document'] as Record<string, unknown> | undefined;
  const title = typeof docObj?.['name'] === 'string' ? docObj['name'] : segments[0]?.name;

  return {
    format,
    title,
    waypoints,
    segments,
    totalDistanceM: segments.reduce((acc, s) => acc + s.distanceM, 0),
    segmentBreakCount: Math.max(0, segments.length - 1),
    pointCount: totalPoints,
    bounds: computeBounds(allPts),
  };
}

export function parseKmzBytes(bytes: Uint8Array): ParsedTrackFile {
  if (bytes.byteLength > MAX_IMPORT_BYTES) {
    throw new Error('KMZ file exceeds 50 MB size limit.');
  }

  let files: Record<string, Uint8Array>;
  try {
    let totalBytes = 0;
    let entryCount = 0;
    files = unzipSync(bytes, {
      filter: (file) => {
        entryCount++;
        if (entryCount > MAX_KMZ_ENTRIES) {
          throw new Error('KMZ archive exceeds entry count limit.');
        }
        totalBytes += file.originalSize;
        if (totalBytes > MAX_UNCOMPRESSED_BYTES) {
          throw new Error('KMZ decompressed content exceeds 50 MB safety limit.');
        }
        return file.name.toLowerCase().endsWith('.kml');
      },
    });
  } catch (err) {
    throw new Error(
      `Invalid KMZ archive: ${err instanceof Error ? err.message : 'could not unpack'}`,
    );
  }

  const kmlNames = Object.keys(files).sort((a, b) =>
    a.endsWith('doc.kml') ? -1 : b.endsWith('doc.kml') ? 1 : a.localeCompare(b),
  );
  const firstKml = kmlNames[0];
  if (!firstKml) {
    throw new Error('Invalid KMZ archive: no .kml file found inside.');
  }

  const xmlText = new TextDecoder('utf-8').decode(files[firstKml]!);
  return parseKmlString(xmlText, 'kmz');
}

export function parseTrackBuffer(
  fileName: string,
  bytes: Uint8Array,
): ParsedTrackFile {
  if (bytes.byteLength > MAX_IMPORT_BYTES) {
    throw new Error('File exceeds the 50 MB import limit.');
  }
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.kmz')) {
    return parseKmzBytes(bytes);
  }
  const text = new TextDecoder('utf-8').decode(bytes);
  if (lower.endsWith('.kml')) {
    return parseKmlString(text, 'kml');
  }
  if (lower.endsWith('.gpx')) {
    return parseGpxString(text);
  }
  if (text.includes('<kml')) return parseKmlString(text, 'kml');
  if (text.includes('<gpx')) return parseGpxString(text);
  throw new Error('Unsupported track file format. Please upload .gpx, .kml, or .kmz.');
}

export interface ParsedGoogleMapsUrl {
  ok: boolean;
  needsExpandedUrl?: boolean;
  error?: string;
  stops: string[];
  mode?: 'driving' | 'direct';
}

const KNOWN_GOOGLE_MAPS_HOSTS = new Set([
  'www.google.com',
  'google.com',
  'maps.google.com',
  'www.google.co.uk',
  'www.google.de',
  'www.google.fr',
  'www.google.co.jp',
  'www.google.co.in',
]);

export function parseGoogleMapsUrl(rawUrl: string): ParsedGoogleMapsUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a Google Maps URL.', stops: [] };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid URL format.', stops: [] };
  }

  const host = parsed.hostname.toLowerCase();
  if (host === 'maps.app.goo.gl' || host === 'goo.gl') {
    return {
      ok: false,
      needsExpandedUrl: true,
      error:
        'Short Google Maps links cannot be expanded safely in the browser. Open the link and paste the full google.com/maps URL.',
      stops: [],
    };
  }

  if (!KNOWN_GOOGLE_MAPS_HOSTS.has(host) || !parsed.pathname.includes('/maps')) {
    return {
      ok: false,
      error: 'Only known Google Maps directions/place URLs are supported.',
      stops: [],
    };
  }

  const stops: string[] = [];

  // 1) /maps/dir/Origin/Waypoint/Destination/...
  const dirIndex = parsed.pathname.indexOf('/dir/');
  if (dirIndex !== -1) {
    const tail = parsed.pathname.slice(dirIndex + 5);
    const parts = tail.split('/').filter(Boolean);
    for (const part of parts) {
      if (part.startsWith('@') || part.startsWith('data=') || part.startsWith('am=')) {
        break;
      }
      const decoded = decodeURIComponent(part.replace(/\+/g, ' ')).trim();
      if (decoded) stops.push(decoded);
    }
  }

  // 2) Documented Directions URL API parameters: origin, destination, waypoints
  const origin = parsed.searchParams.get('origin');
  const destination = parsed.searchParams.get('destination');
  const waypoints = parsed.searchParams.get('waypoints');
  if (origin || destination) {
    if (origin) stops.push(origin.trim());
    if (waypoints) {
      for (const wp of waypoints.split('|')) {
        const cleaned = wp.trim();
        if (cleaned) stops.push(cleaned);
      }
    }
    if (destination) stops.push(destination.trim());
  }

  // 3) Single place query ?q= or /place/...
  if (stops.length === 0) {
    const q = parsed.searchParams.get('q') ?? parsed.searchParams.get('destination');
    if (q) stops.push(q.trim());
    const placeIdx = parsed.pathname.indexOf('/place/');
    if (placeIdx !== -1 && stops.length === 0) {
      const seg = parsed.pathname.slice(placeIdx + 7).split('/')[0];
      if (seg) stops.push(decodeURIComponent(seg.replace(/\+/g, ' ')).trim());
    }
  }

  if (stops.length === 0) {
    return {
      ok: false,
      error: 'Could not extract stops from this Google Maps URL.',
      stops: [],
    };
  }

  const travelmode = parsed.searchParams.get('travelmode');
  return {
    ok: true,
    stops,
    mode: travelmode === 'driving' ? 'driving' : 'direct',
  };
}

export interface ParsedItineraryItem {
  rawText: string;
  query: string;
  suggestedMode: 'direct' | 'driving';
}

/**
 * Deterministic pasted-list itinerary parser (does not pretend to be LLM AI).
 * Handles lines, numbered lists ("1. London"), bullet lists, or arrow/dash chains ("London -> Paris -> Rome").
 */
export function parseDeterministicItinerary(text: string): ParsedItineraryItem[] {
  const cleaned = text.trim();
  if (!cleaned) return [];

  const rawTokens: string[] = [];
  const lines = cleaned.split(/\r?\n/);
  for (const line of lines) {
    const stripped = line
      .replace(/^\s*(?:\d+[.)]|[-*•])\s+/, '')
      .replace(/^(?:day\s*\d+\s*[:\-–]\s*)/i, '')
      .trim();
    if (!stripped) continue;

    if (/(?:->|→|=>|\s+to\s+)/i.test(stripped)) {
      const parts = stripped.split(/\s*(?:->|→|=>|\s+to\s+)\s*/i);
      for (const p of parts) {
        if (p.trim()) rawTokens.push(p.trim());
      }
    } else {
      rawTokens.push(stripped);
    }
  }

  return rawTokens.map((tok) => {
    const driveHint = /\b(drive|driving|car|road\s*trip|highway)\b/i.test(tok);
    const query = tok
      .replace(/\((?:drive|driving|flight|fly|train|rail|ferry|boat)[^)]*\)/gi, '')
      .trim();
    return {
      rawText: tok,
      query,
      suggestedMode: driveHint ? 'driving' : 'direct',
    };
  });
}

export function distanceBetweenPointsM(a: Point, b: Point): number {
  return haversineDistanceM(a, b);
}
