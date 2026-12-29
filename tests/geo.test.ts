import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import {
  buildFixtureDriveRoute,
  cumulativeDistancesM,
  findSignRouteAttachments,
  haversineDistanceM,
  parseCoordinateInput,
  parseDeterministicItinerary,
  parseGoogleMapsUrl,
  parseGpxString,
  parseKmlString,
  parseKmzBytes,
  sampleGreatCircle,
  samplePathAtFraction,
  splitAtDateLine,
  unwrapLongitudes,
} from '@travel-studio/geo';
import type { Leg, Point } from '@travel-studio/project';

describe('Geo math, date line, tracks, and parsers', () => {
  it('179E to 179W on equator is ~222 km with continuous unwrap and clean split', () => {
    const a: Point = [179, 0];
    const b: Point = [-179, 0];
    const distKm = haversineDistanceM(a, b) / 1000;
    expect(distKm).toBeGreaterThan(220);
    expect(distKm).toBeLessThan(225);

    const arc = sampleGreatCircle(a, b, 16);
    const unwrapped = unwrapLongitudes(arc);
    for (let i = 1; i < unwrapped.length; i++) {
      expect(Math.abs(unwrapped[i]![0] - unwrapped[i - 1]![0])).toBeLessThan(1);
    }

    const split = splitAtDateLine(arc);
    expect(split.length).toBe(2);
    expect(split[0]![split[0]!.length - 1]![0]).toBe(180);
    expect(split[1]![0]![0]).toBe(-180);
  });

  it('Handles unequally spaced vertices, duplicates, and near-pole track without NaN or jumps', () => {
    const path: Point[] = [
      [0, 89.5],
      [0, 89.5], // duplicate point
      [10, 89.6],
      [10, 89.6], // duplicate point
      [40, 89.7],
      [90, 89.5],
    ];
    const cum = cumulativeDistancesM(path);
    const total = cum[cum.length - 1]!;
    expect(Number.isFinite(total)).toBe(true);
    expect(total).toBeGreaterThan(0);

    let prevDist = -1;
    for (let i = 0; i <= 10; i++) {
      const s = samplePathAtFraction(path, cum, i / 10);
      expect(Number.isFinite(s.point[0])).toBe(true);
      expect(Number.isFinite(s.point[1])).toBe(true);
      expect(Number.isFinite(s.headingDeg)).toBe(true);
      expect(s.distanceM).toBeGreaterThanOrEqual(prevDist - 1e-6);
      prevDist = s.distanceM;
    }
  });

  it('Parses GPX with disconnected segment gaps without inventing distance across gaps', () => {
    const gpx = `<?xml version="1.0" encoding="UTF-8"?>
      <gpx version="1.1">
        <metadata><name>Gap Track</name></metadata>
        <trk>
          <name>Leg A</name>
          <trkseg>
            <trkpt lat="51.5000" lon="-0.1200"><ele>15</ele></trkpt>
            <trkpt lat="51.5100" lon="-0.1200"><ele>22</ele></trkpt>
          </trkseg>
          <trkseg>
            <trkpt lat="48.8500" lon="2.3500"><ele>35</ele></trkpt>
            <trkpt lat="48.8600" lon="2.3500"><ele>40</ele></trkpt>
          </trkseg>
        </trk>
      </gpx>`;

    const parsed = parseGpxString(gpx);
    expect(parsed.segments.length).toBe(2);
    expect(parsed.segmentBreakCount).toBe(1);
    // ~1.11 km per 0.01 deg lat -> total ~2.22 km, NOT ~344 km!
    expect(parsed.totalDistanceM).toBeGreaterThan(2000);
    expect(parsed.totalDistanceM).toBeLessThan(2500);
    expect(parsed.segments[0]!.points[0]![2]).toBe(15);
  });

  it('Parses KML gx:Track and KMZ archives while rejecting malformed/DOCTYPE XML', () => {
    const kml = `<?xml version="1.0" encoding="UTF-8"?>
      <kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">
        <Document>
          <name>Alpine Walk</name>
          <Placemark>
            <name>Ridge</name>
            <gx:Track>
              <when>2026-01-01T10:00:00Z</when>
              <when>2026-01-01T10:05:00Z</when>
              <gx:coord>7.7491 46.0207 1620</gx:coord>
              <gx:coord>7.7591 46.0307 1750</gx:coord>
            </gx:Track>
          </Placemark>
        </Document>
      </kml>`;

    const parsedKml = parseKmlString(kml);
    expect(parsedKml.segments.length).toBe(1);
    expect(parsedKml.segments[0]!.points[0]![2]).toBe(1620);

    const kmzBytes = zipSync({ 'doc.kml': strToU8(kml) });
    const parsedKmz = parseKmzBytes(kmzBytes);
    expect(parsedKmz.format).toBe('kmz');
    expect(parsedKmz.segments.length).toBe(1);

    expect(() =>
      parseGpxString('<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><gpx/>'),
    ).toThrow(/DOCTYPE|ENTITY/);
    expect(() => parseKmzBytes(new Uint8Array([1, 2, 3, 4]))).toThrow(/Invalid KMZ/);
  });

  it('Parses Google Maps URLs, detects short links, parses coordinates & pasted itineraries', () => {
    const okUrl = parseGoogleMapsUrl(
      'https://www.google.com/maps/dir/London/Paris/Rome/@48,2,5z',
    );
    expect(okUrl.ok).toBe(true);
    expect(okUrl.stops).toEqual(['London', 'Paris', 'Rome']);

    const shortUrl = parseGoogleMapsUrl('https://maps.app.goo.gl/xyz123');
    expect(shortUrl.ok).toBe(false);
    expect(shortUrl.needsExpandedUrl).toBe(true);

    const coordCands = parseCoordinateInput('51.5072, -0.1276');
    expect(coordCands.length).toBe(2);
    expect(coordCands[0]!.point).toEqual([-0.1276, 51.5072]);

    const items = parseDeterministicItinerary('1. London\n2. Paris -> Rome');
    expect(items.map((i) => i.query)).toEqual(['London', 'Paris', 'Rome']);
  });

  it('Finds sign attachment along loop legs and handles fixture driving coverage', () => {
    const legs: Leg[] = [
      {
        id: 'leg_1',
        from: 'a',
        to: 'b',
        kind: 'direct',
        path: [
          [0, 0],
          [2, 0],
        ],
        modelId: 'car',
        avatarIds: [],
        weather: 'none',
      },
      {
        id: 'leg_2',
        from: 'b',
        to: 'a',
        kind: 'direct',
        path: [
          [2, 0],
          [0, 0],
        ],
        modelId: 'car',
        avatarIds: [],
        weather: 'none',
      },
    ];
    const cands = findSignRouteAttachments([1, 0.01], legs);
    expect(cands.length).toBe(2);
    expect(cands[0]!.fraction).toBeCloseTo(0.5, 2);

    const driveOk = buildFixtureDriveRoute({
      from: [-0.1276, 51.5072],
      to: [2.3522, 48.8566],
    });
    expect(driveOk.ok).toBe(true);
    expect(driveOk.geometry.length).toBeGreaterThan(2);

    const driveOcean = buildFixtureDriveRoute({
      from: [-0.1276, 51.5072],
      to: [-74.006, 40.7128],
    });
    expect(driveOcean.ok).toBe(false);
    expect(driveOcean.errorKind).toBe('no-route');
  });
});
