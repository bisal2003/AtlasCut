import type { Point } from '@travel-studio/project';

export interface PlaceCandidate {
  providerId: string;
  name: string;
  country: string;
  iso2: string;
  regionId?: string;
  point: Point;
  bounds?: [number, number, number, number];
  source: 'fixture' | 'coordinate' | 'provider';
  ambiguousCoordinate?: boolean;
}

/**
 * Exact 16 quick cities in observed row-pair order from TravelStudio.md section 4:
 * New York / Miami, Los Angeles / Cancún, London / Paris, Rome / Tokyo,
 * San Francisco / Las Vegas, Barcelona / Honolulu, Amsterdam / Santorini, Bali / Sydney.
 */
export const QUICK_CITIES: PlaceCandidate[] = [
  { providerId: 'qc-nyc', name: 'New York', country: 'United States', iso2: 'US', regionId: 'US-NY', point: [-74.006, 40.7128], source: 'fixture' },
  { providerId: 'qc-mia', name: 'Miami', country: 'United States', iso2: 'US', regionId: 'US-FL', point: [-80.1918, 25.7617], source: 'fixture' },
  { providerId: 'qc-lax', name: 'Los Angeles', country: 'United States', iso2: 'US', regionId: 'US-CA', point: [-118.2437, 34.0522], source: 'fixture' },
  { providerId: 'qc-cun', name: 'Cancún', country: 'Mexico', iso2: 'MX', regionId: 'MX-ROO', point: [-86.8515, 21.1619], source: 'fixture' },
  { providerId: 'qc-lon', name: 'London', country: 'United Kingdom', iso2: 'GB', regionId: 'GB-ENG', point: [-0.1276, 51.5072], source: 'fixture' },
  { providerId: 'qc-par', name: 'Paris', country: 'France', iso2: 'FR', regionId: 'FR-IDF', point: [2.3522, 48.8566], source: 'fixture' },
  { providerId: 'qc-rom', name: 'Rome', country: 'Italy', iso2: 'IT', regionId: 'IT-62', point: [12.4964, 41.9028], source: 'fixture' },
  { providerId: 'qc-tyo', name: 'Tokyo', country: 'Japan', iso2: 'JP', regionId: 'JP-13', point: [139.6917, 35.6895], source: 'fixture' },
  { providerId: 'qc-sfo', name: 'San Francisco', country: 'United States', iso2: 'US', regionId: 'US-CA', point: [-122.4194, 37.7749], source: 'fixture' },
  { providerId: 'qc-las', name: 'Las Vegas', country: 'United States', iso2: 'US', regionId: 'US-NV', point: [-115.1398, 36.1699], source: 'fixture' },
  { providerId: 'qc-bcn', name: 'Barcelona', country: 'Spain', iso2: 'ES', regionId: 'ES-CT', point: [2.1734, 41.3851], source: 'fixture' },
  { providerId: 'qc-hnl', name: 'Honolulu', country: 'United States', iso2: 'US', regionId: 'US-HI', point: [-157.8583, 21.3069], source: 'fixture' },
  { providerId: 'qc-ams', name: 'Amsterdam', country: 'Netherlands', iso2: 'NL', regionId: 'NL-NH', point: [4.9041, 52.3676], source: 'fixture' },
  { providerId: 'qc-jtr', name: 'Santorini', country: 'Greece', iso2: 'GR', regionId: 'GR-L', point: [25.4615, 36.3932], source: 'fixture' },
  { providerId: 'qc-dps', name: 'Bali', country: 'Indonesia', iso2: 'ID', regionId: 'ID-BA', point: [115.1889, -8.4095], source: 'fixture' },
  { providerId: 'qc-syd', name: 'Sydney', country: 'Australia', iso2: 'AU', regionId: 'AU-NSW', point: [151.2093, -33.8688], source: 'fixture' },
];

export const FIXTURE_PLACES: PlaceCandidate[] = [
  ...QUICK_CITIES,
  // India test & travel hubs
  { providerId: 'fx-ixs', name: 'Silchar', country: 'India', iso2: 'IN', regionId: 'IN-AS', point: [92.7789, 24.8333], source: 'fixture' },
  { providerId: 'fx-gau', name: 'Guwahati', country: 'India', iso2: 'IN', regionId: 'IN-AS', point: [91.7362, 26.1445], source: 'fixture' },
  { providerId: 'fx-ccu', name: 'Kolkata', country: 'India', iso2: 'IN', regionId: 'IN-WB', point: [88.3639, 22.5726], source: 'fixture' },
  { providerId: 'fx-del', name: 'New Delhi', country: 'India', iso2: 'IN', regionId: 'IN-DL', point: [77.209, 28.6139], source: 'fixture' },
  { providerId: 'fx-bom', name: 'Mumbai', country: 'India', iso2: 'IN', regionId: 'IN-MH', point: [72.8777, 19.076], source: 'fixture' },
  { providerId: 'fx-blr', name: 'Bengaluru', country: 'India', iso2: 'IN', regionId: 'IN-KA', point: [77.5946, 12.9716], source: 'fixture' },
  { providerId: 'fx-maa', name: 'Chennai', country: 'India', iso2: 'IN', regionId: 'IN-TN', point: [80.2707, 13.0827], source: 'fixture' },
  { providerId: 'fx-jai', name: 'Jaipur', country: 'India', iso2: 'IN', regionId: 'IN-RJ', point: [75.7873, 26.9124], source: 'fixture' },
  { providerId: 'fx-ixl', name: 'Leh', country: 'India', iso2: 'IN', regionId: 'IN-LA', point: [77.5771, 34.1526], source: 'fixture' },
  // Winter / Nordic / Alps
  { providerId: 'fx-rvn', name: 'Rovaniemi', country: 'Finland', iso2: 'FI', regionId: 'FI-10', point: [25.7294, 66.5039], source: 'fixture' },
  { providerId: 'fx-hel', name: 'Helsinki', country: 'Finland', iso2: 'FI', regionId: 'FI-18', point: [24.9384, 60.1699], source: 'fixture' },
  { providerId: 'fx-tos', name: 'Tromsø', country: 'Norway', iso2: 'NO', regionId: 'NO-54', point: [18.9553, 69.6492], source: 'fixture' },
  { providerId: 'fx-rek', name: 'Reykjavik', country: 'Iceland', iso2: 'IS', regionId: 'IS-1', point: [-21.9426, 64.1466], source: 'fixture' },
  { providerId: 'fx-zrh', name: 'Zurich', country: 'Switzerland', iso2: 'CH', regionId: 'CH-ZH', point: [8.5417, 47.3769], source: 'fixture' },
  { providerId: 'fx-zermatt', name: 'Zermatt', country: 'Switzerland', iso2: 'CH', regionId: 'CH-VS', point: [7.7491, 46.0207], source: 'fixture' },
  // Europe
  { providerId: 'fx-ber', name: 'Berlin', country: 'Germany', iso2: 'DE', regionId: 'DE-BE', point: [13.405, 52.52], source: 'fixture' },
  { providerId: 'fx-muc', name: 'Munich', country: 'Germany', iso2: 'DE', regionId: 'DE-BY', point: [11.582, 48.1351], source: 'fixture' },
  { providerId: 'fx-mad', name: 'Madrid', country: 'Spain', iso2: 'ES', regionId: 'ES-MD', point: [-3.7038, 40.4168], source: 'fixture' },
  { providerId: 'fx-lis', name: 'Lisbon', country: 'Portugal', iso2: 'PT', regionId: 'PT-11', point: [-9.1393, 38.7223], source: 'fixture' },
  { providerId: 'fx-flr', name: 'Florence', country: 'Italy', iso2: 'IT', regionId: 'IT-52', point: [11.2558, 43.7696], source: 'fixture' },
  { providerId: 'fx-vce', name: 'Venice', country: 'Italy', iso2: 'IT', regionId: 'IT-34', point: [12.3155, 45.4408], source: 'fixture' },
  { providerId: 'fx-mil', name: 'Milan', country: 'Italy', iso2: 'IT', regionId: 'IT-25', point: [9.19, 45.4642], source: 'fixture' },
  { providerId: 'fx-vie', name: 'Vienna', country: 'Austria', iso2: 'AT', regionId: 'AT-9', point: [16.3738, 48.2082], source: 'fixture' },
  { providerId: 'fx-prg', name: 'Prague', country: 'Czechia', iso2: 'CZ', regionId: 'CZ-10', point: [14.4378, 50.0755], source: 'fixture' },
  { providerId: 'fx-ath', name: 'Athens', country: 'Greece', iso2: 'GR', regionId: 'GR-I', point: [23.7275, 37.9838], source: 'fixture' },
  { providerId: 'fx-ist', name: 'Istanbul', country: 'Turkey', iso2: 'TR', regionId: 'TR-34', point: [28.9784, 41.0082], source: 'fixture' },
  { providerId: 'fx-edi', name: 'Edinburgh', country: 'United Kingdom', iso2: 'GB', regionId: 'GB-SCT', point: [-3.1883, 55.9533], source: 'fixture' },
  { providerId: 'fx-dub', name: 'Dublin', country: 'Ireland', iso2: 'IE', regionId: 'IE-L', point: [-6.2603, 53.3498], source: 'fixture' },
  // Asia & Oceania
  { providerId: 'fx-kyo', name: 'Kyoto', country: 'Japan', iso2: 'JP', regionId: 'JP-26', point: [135.7681, 35.0116], source: 'fixture' },
  { providerId: 'fx-osa', name: 'Osaka', country: 'Japan', iso2: 'JP', regionId: 'JP-27', point: [135.5023, 34.6937], source: 'fixture' },
  { providerId: 'fx-icn', name: 'Seoul', country: 'South Korea', iso2: 'KR', regionId: 'KR-11', point: [126.978, 37.5665], source: 'fixture' },
  { providerId: 'fx-sin', name: 'Singapore', country: 'Singapore', iso2: 'SG', regionId: 'SG-01', point: [103.8198, 1.3521], source: 'fixture' },
  { providerId: 'fx-bkk', name: 'Bangkok', country: 'Thailand', iso2: 'TH', regionId: 'TH-10', point: [100.5018, 13.7563], source: 'fixture' },
  { providerId: 'fx-hkt', name: 'Phuket', country: 'Thailand', iso2: 'TH', regionId: 'TH-83', point: [98.3923, 7.8804], source: 'fixture' },
  { providerId: 'fx-han', name: 'Hanoi', country: 'Vietnam', iso2: 'VN', regionId: 'VN-HN', point: [105.8342, 21.0278], source: 'fixture' },
  { providerId: 'fx-dxb', name: 'Dubai', country: 'United Arab Emirates', iso2: 'AE', regionId: 'AE-DU', point: [55.2708, 25.2048], source: 'fixture' },
  { providerId: 'fx-akl', name: 'Auckland', country: 'New Zealand', iso2: 'NZ', regionId: 'NZ-AUK', point: [174.7633, -36.8485], source: 'fixture' },
  { providerId: 'fx-zqn', name: 'Queenstown', country: 'New Zealand', iso2: 'NZ', regionId: 'NZ-OTA', point: [168.6626, -45.0312], source: 'fixture' },
  { providerId: 'fx-mel', name: 'Melbourne', country: 'Australia', iso2: 'AU', regionId: 'AU-VIC', point: [144.9631, -37.8136], source: 'fixture' },
  { providerId: 'fx-suva', name: 'Suva', country: 'Fiji', iso2: 'FJ', regionId: 'FJ-C', point: [178.4419, -18.1416], source: 'fixture' },
  // Americas & Africa
  { providerId: 'fx-yvr', name: 'Vancouver', country: 'Canada', iso2: 'CA', regionId: 'CA-BC', point: [-123.1207, 49.2827], source: 'fixture' },
  { providerId: 'fx-yyz', name: 'Toronto', country: 'Canada', iso2: 'CA', regionId: 'CA-ON', point: [-79.3832, 43.6532], source: 'fixture' },
  { providerId: 'fx-banff', name: 'Banff', country: 'Canada', iso2: 'CA', regionId: 'CA-AB', point: [-115.5708, 51.1784], source: 'fixture' },
  { providerId: 'fx-mex', name: 'Mexico City', country: 'Mexico', iso2: 'MX', regionId: 'MX-CMX', point: [-99.1332, 19.4326], source: 'fixture' },
  { providerId: 'fx-rio', name: 'Rio de Janeiro', country: 'Brazil', iso2: 'BR', regionId: 'BR-RJ', point: [-43.1729, -22.9068], source: 'fixture' },
  { providerId: 'fx-cuz', name: 'Cusco', country: 'Peru', iso2: 'PE', regionId: 'PE-CUS', point: [-71.9675, -13.5319], source: 'fixture' },
  { providerId: 'fx-bue', name: 'Buenos Aires', country: 'Argentina', iso2: 'AR', regionId: 'AR-C', point: [-58.3816, -34.6037], source: 'fixture' },
  { providerId: 'fx-cai', name: 'Cairo', country: 'Egypt', iso2: 'EG', regionId: 'EG-C', point: [31.2357, 30.0444], source: 'fixture' },
  { providerId: 'fx-cpt', name: 'Cape Town', country: 'South Africa', iso2: 'ZA', regionId: 'ZA-WC', point: [18.4241, -33.9249], source: 'fixture' },
  { providerId: 'fx-rak', name: 'Marrakech', country: 'Morocco', iso2: 'MA', regionId: 'MA-07', point: [-7.9811, 31.6295], source: 'fixture' },
  { providerId: 'fx-nbo', name: 'Nairobi', country: 'Kenya', iso2: 'KE', regionId: 'KE-30', point: [36.8219, -1.2921], source: 'fixture' },
  // Ambiguous names for disambiguation tests
  { providerId: 'fx-lon-ca', name: 'London (Ontario)', country: 'Canada', iso2: 'CA', regionId: 'CA-ON', point: [-81.2453, 42.9849], source: 'fixture' },
  { providerId: 'fx-par-tx', name: 'Paris (Texas)', country: 'United States', iso2: 'US', regionId: 'US-TX', point: [-95.5555, 33.6609], source: 'fixture' },
  { providerId: 'fx-spf-il', name: 'Springfield (IL)', country: 'United States', iso2: 'US', regionId: 'US-IL', point: [-89.6501, 39.7817], source: 'fixture' },
  { providerId: 'fx-spf-mo', name: 'Springfield (MO)', country: 'United States', iso2: 'US', regionId: 'US-MO', point: [-93.2923, 37.209], source: 'fixture' },
  { providerId: 'fx-alx-eg', name: 'Alexandria', country: 'Egypt', iso2: 'EG', regionId: 'EG-ALX', point: [29.9187, 31.2001], source: 'fixture' },
  { providerId: 'fx-alx-va', name: 'Alexandria (VA)', country: 'United States', iso2: 'US', regionId: 'US-VA', point: [-77.0469, 38.8048], source: 'fixture' },
];

export function iso2ToFlagEmoji(iso2?: string): string {
  if (!iso2 || iso2.length !== 2) return '📍';
  const upper = iso2.toUpperCase();
  const a = upper.charCodeAt(0);
  const b = upper.charCodeAt(1);
  if (a < 65 || a > 90 || b < 65 || b > 90) return '📍';
  return String.fromCodePoint(127397 + a, 127397 + b);
}

/**
 * ISO 3166-1 alpha-2 to numeric string (3-digit zero-padded) for matching world-atlas TopoJSON IDs.
 */
export const ISO2_TO_NUMERIC: Record<string, string> = {
  US: '840', MX: '484', GB: '826', FR: '250', IT: '380', JP: '392',
  ES: '724', NL: '528', GR: '300', ID: '360', AU: '036', IN: '356',
  FI: '246', NO: '578', IS: '352', CH: '756', DE: '276', PT: '620',
  AT: '040', CZ: '203', TR: '792', IE: '372', KR: '410', SG: '702',
  TH: '764', VN: '704', AE: '784', NZ: '554', FJ: '242', CA: '124',
  BR: '076', PE: '604', AR: '032', EG: '818', ZA: '710', MA: '504',
  KE: '404', CN: '156', SE: '752', DK: '208', PL: '616',
};

/**
 * Parses coordinate strings like "51.5072, -0.1276" or "179°E, 0°N" or "lat: 51.5, lng: -0.12".
 * Human coordinates without explicit lng/lat labels default to [lat, lng] first, and offer
 * [lng, lat] as a second ambiguous candidate when both numbers fit within [-90, 90].
 */
export function parseCoordinateInput(raw: string): PlaceCandidate[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // Cardinal format e.g. "0°N 179°E" or "179E, 0N"
  const cardinalRe =
    /^\s*(-?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?\s*[,\s;]+\s*(-?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?\s*$/i;
  const m = trimmed.match(cardinalRe);
  if (m) {
    const v1 = parseFloat(m[1]!);
    const d1 = m[2]?.toUpperCase();
    const v2 = parseFloat(m[3]!);
    const d2 = m[4]?.toUpperCase();

    if (d1 || d2) {
      let lat: number | null = null;
      let lng: number | null = null;
      const applyDir = (val: number, dir?: string) => {
        const abs = Math.abs(val);
        if (dir === 'S' || dir === 'W') return -abs;
        return val < 0 ? val : abs;
      };
      if ((d1 === 'N' || d1 === 'S') && (d2 === 'E' || d2 === 'W' || !d2)) {
        lat = applyDir(v1, d1);
        lng = applyDir(v2, d2);
      } else if ((d1 === 'E' || d1 === 'W') && (d2 === 'N' || d2 === 'S' || !d2)) {
        lng = applyDir(v1, d1);
        lat = applyDir(v2, d2);
      } else if ((d2 === 'N' || d2 === 'S') && !d1) {
        lat = applyDir(v2, d2);
        lng = v1;
      } else if ((d2 === 'E' || d2 === 'W') && !d1) {
        lng = applyDir(v2, d2);
        lat = v1;
      }
      if (
        lat !== null &&
        lng !== null &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180
      ) {
        return [
          {
            providerId: `coord_${lng.toFixed(4)}_${lat.toFixed(4)}`,
            name: `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`,
            country: 'Coordinates',
            iso2: 'XX',
            point: [lng, lat],
            source: 'coordinate',
          },
        ];
      }
      return [];
    }

    // Bare numeric pair
    const results: PlaceCandidate[] = [];
    const latFirstValid = v1 >= -90 && v1 <= 90 && v2 >= -180 && v2 <= 180;
    const lngFirstValid = v2 >= -90 && v2 <= 90 && v1 >= -180 && v1 <= 180;
    const ambiguous = latFirstValid && lngFirstValid && Math.abs(v1 - v2) > 1e-6;

    if (latFirstValid) {
      results.push({
        providerId: `coord_${v2.toFixed(4)}_${v1.toFixed(4)}`,
        name: ambiguous ? `${v1.toFixed(4)}° lat, ${v2.toFixed(4)}° lng` : `${v1.toFixed(4)}°, ${v2.toFixed(4)}°`,
        country: ambiguous ? 'Coordinates (lat, lng)' : 'Coordinates',
        iso2: 'XX',
        point: [v2, v1],
        source: 'coordinate',
        ambiguousCoordinate: ambiguous,
      });
    }
    if (ambiguous) {
      results.push({
        providerId: `coord_${v1.toFixed(4)}_${v2.toFixed(4)}`,
        name: `${v2.toFixed(4)}° lat, ${v1.toFixed(4)}° lng`,
        country: 'Coordinates (lng, lat)',
        iso2: 'XX',
        point: [v1, v2],
        source: 'coordinate',
        ambiguousCoordinate: true,
      });
    }
    return results;
  }

  // Explicit labeled format: "lat: 51.5, lng: -0.12" or "lng -0.12, lat 51.5"
  const latMatch = trimmed.match(/lat(?:itude)?\s*[:= ]\s*(-?\d+(?:\.\d+)?)/i);
  const lngMatch = trimmed.match(/l(?:on|ng)(?:gitude)?\s*[:= ]\s*(-?\d+(?:\.\d+)?)/i);
  if (latMatch && lngMatch) {
    const lat = parseFloat(latMatch[1]!);
    const lng = parseFloat(lngMatch[1]!);
    if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      return [
        {
          providerId: `coord_${lng.toFixed(4)}_${lat.toFixed(4)}`,
          name: `${lat.toFixed(4)}°, ${lng.toFixed(4)}°`,
          country: 'Coordinates',
          iso2: 'XX',
          point: [lng, lat],
          source: 'coordinate',
        },
      ];
    }
  }

  return [];
}

export function searchLocalPlaces(query: string, limit = 8): PlaceCandidate[] {
  const q = query.trim();
  if (!q) return QUICK_CITIES.slice(0, limit);

  const coordCandidates = parseCoordinateInput(q);
  const lower = q.toLowerCase();
  const scored: Array<{ score: number; place: PlaceCandidate }> = [];

  for (const place of FIXTURE_PLACES) {
    const nameLower = place.name.toLowerCase();
    const countryLower = place.country.toLowerCase();
    let score = 0;
    if (nameLower === lower) score = 100;
    else if (nameLower.startsWith(lower)) score = 80;
    else if (nameLower.includes(lower)) score = 60;
    else if (countryLower.startsWith(lower)) score = 40;
    else if (countryLower.includes(lower)) score = 20;

    if (score > 0) {
      scored.push({ score, place });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.place.name.localeCompare(b.place.name));
  return [...coordCandidates, ...scored.map((s) => s.place)].slice(0, limit);
}
