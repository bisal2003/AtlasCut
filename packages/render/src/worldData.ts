import { feature } from 'topojson-client';
import countries50m from 'world-atlas/countries-50m.json';

export interface WorldCountryFeature {
  id: string;
  name: string;
  rings: Array<Array<[number, number]>>;
  bbox: [number, number, number, number];
}

let cachedCountries: WorldCountryFeature[] | null = null;

function extractRings(geom: {
  type: string;
  coordinates: unknown;
}): Array<Array<[number, number]>> {
  const rings: Array<Array<[number, number]>> = [];
  if (geom.type === 'Polygon') {
    const coords = geom.coordinates as Array<Array<[number, number]>>;
    if (coords[0]) rings.push(coords[0]);
  } else if (geom.type === 'MultiPolygon') {
    const polys = geom.coordinates as Array<Array<Array<[number, number]>>>;
    for (const poly of polys) {
      if (poly[0]) rings.push(poly[0]);
    }
  }
  return rings;
}

export function getWorldCountries(): WorldCountryFeature[] {
  if (cachedCountries) return cachedCountries;
  const topo = countries50m as unknown as Parameters<typeof feature>[0];
  const obj = (topo as unknown as { objects: Record<string, Parameters<typeof feature>[1]> }).objects['countries'];
  if (!obj) {
    cachedCountries = [];
    return cachedCountries;
  }
  const fc = feature(topo, obj) as unknown as {
    features: Array<{
      id?: string | number;
      properties?: { name?: string };
      geometry: { type: string; coordinates: unknown } | null;
    }>;
  };
  const out: WorldCountryFeature[] = [];
  for (const f of fc.features) {
    if (!f.geometry) continue;
    const rings = extractRings(f.geometry);
    if (rings.length === 0) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const ring of rings) {
      for (const pt of ring) {
        if (pt[0] < minX) minX = pt[0];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[1] > maxY) maxY = pt[1];
      }
    }
    out.push({
      id: String(f.id ?? '').padStart(3, '0'),
      name: f.properties?.name ?? '',
      rings,
      bbox: [minX, minY, maxX, maxY],
    });
  }
  cachedCountries = out;
  return out;
}
