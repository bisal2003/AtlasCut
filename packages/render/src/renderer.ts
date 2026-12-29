import type {
  Media,
  Point,
  Project,
  Settings,
  Sign,
} from '@travel-studio/project';
import {
  formatDistance,
  iso2ToFlagEmoji,
  ISO2_TO_NUMERIC,
  splitAtDateLine,
  unwrapLongitudes,
} from '@travel-studio/geo';
import {
  clamp,
  OPENING_MS,
  sampleTimelineForProject,
  TimelinePlan,
  TimelineSample,
} from '@travel-studio/timeline';
import {
  getMapStyle,
  getVehicleModel,
  MapStylePreset,
  SIGN_CATALOG,
} from './catalogs';
import { getWorldCountries } from './worldData';

export interface DecodedMediaMap {
  images: Map<string, CanvasImageSource & { width?: number; height?: number }>;
  videos: Map<string, HTMLVideoElement | ImageBitmap>;
}

export interface RenderOptions {
  width: number;
  height: number;
  dpr?: number;
  reducedMotion?: boolean;
  /** Preview can render at full or reduced scale; export renders at exact output resolution */
  mediaSources?: DecodedMediaMap;
  /** Optional override for interactive free editing viewport vs exact movie frame */
  isMovieFrame?: boolean;
  freeViewport?: { center: [number, number]; zoom: number };
  /** Optional external WebGL/MapLibre canvas composited as basemap before route & overlays */
  basemapImage?: CanvasImageSource;
  /** When true, skip drawing basemap so an underlying MapLibre GL JS layer shows through */
  transparentBasemap?: boolean;
}

export interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
  depth?: number;
}

export interface CameraProjection {
  mode: Settings['mode'];
  project: (p: Point, altM?: number) => ProjectedPoint;
  vehicleScalePx: number;
  mapView?: {
    centerLng: number;
    centerLat: number;
    zoom: number;
    pitch: number;
    bearing: number;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mercatorX(lng: number): number {
  return (lng + 180) / 360;
}

function mercatorY(lat: number): number {
  const clamped = clamp(lat, -85.05112878, 85.05112878);
  const rad = (clamped * Math.PI) / 180;
  return (
    (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2
  );
}

function invMercatorLat(y: number): number {
  const n = Math.PI - 2 * Math.PI * clamp(y, 0.0001, 0.9999);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

/**
 * Computes deterministic camera projection from the timeline plan and current sample.
 * Guarantees zero previous-frame state dependence.
 */
export function buildCameraProjection(
  plan: TimelinePlan,
  sample: TimelineSample,
  width: number,
  height: number,
  opts?: Pick<RenderOptions, 'freeViewport'>,
): CameraProjection {
  const { settings, allBounds } = plan;
  const minDim = Math.min(width, height);

  if (opts?.freeViewport) {
    const [cLng, cLat] = opts.freeViewport.center;
    const worldSize = 512 * Math.pow(2, opts.freeViewport.zoom);
    const cx = mercatorX(cLng) * worldSize;
    const cy = mercatorY(cLat) * worldSize;
    return {
      mode: 'flat',
      vehicleScalePx: Math.max(14, minDim * 0.045) * settings.vehicleScale,
      mapView: {
        centerLng: cLng,
        centerLat: cLat,
        zoom: opts.freeViewport.zoom,
        pitch: 0,
        bearing: 0,
      },
      project: (p: Point) => {
        const px = mercatorX(p[0]) * worldSize - cx + width / 2;
        const py = mercatorY(p[1]) * worldSize - cy + height / 2;
        return { x: px, y: py, visible: Number.isFinite(px) && Number.isFinite(py) };
      },
    };
  }

  // Overview transition factor: 0 during opening, smoothly transitions to follow intensity
  const openingEnd = plan.shots.find((s) => s.kind === 'opening')?.endMs ?? OPENING_MS;
  const followBlend =
    sample.timeMs <= openingEnd
      ? smoothstep(0, openingEnd, sample.timeMs)
      : 1;

  if (settings.mode === 'globe') {
    // Globe orthographic projection centered between route centroid and vehicle
    const midLng = (allBounds[0] + allBounds[2]) * 0.5;
    const midLat = (allBounds[1] + allBounds[3]) * 0.5;
    const targetLng =
      midLng + (sample.vehiclePoint[0] - midLng) * followBlend;
    const targetLat =
      midLat + (sample.vehiclePoint[1] - midLat) * followBlend;

    const zoomFactor = Math.pow(2, settings.distanceStep * 0.25);
    const radius = minDim * 0.38 * clamp(zoomFactor, 0.55, 2.6);
    const lambda0 = (targetLng * Math.PI) / 180;
    const phi0 = (targetLat * Math.PI) / 180;
    const sinPhi0 = Math.sin(phi0);
    const cosPhi0 = Math.cos(phi0);
    const pitchRad = (clamp(settings.pitchStep * 4, -20, 25) * Math.PI) / 180;

    return {
      mode: 'globe',
      vehicleScalePx: Math.max(16, minDim * 0.05) * settings.vehicleScale,
      project: (p: Point, altM = 0) => {
        const phi = (p[1] * Math.PI) / 180;
        const lambda = (p[0] * Math.PI) / 180;
        const dLam = lambda - lambda0;
        const sinPhi = Math.sin(phi);
        const cosPhi = Math.cos(phi);
        const cosDLam = Math.cos(dLam);

        // Orthographic basis
        const x3 = cosPhi * Math.sin(dLam);
        const y3 = cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosDLam;
        const z3 = sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosDLam;

        // Apply subtle camera pitch tilt
        const yTilted = y3 * Math.cos(pitchRad) - z3 * Math.sin(pitchRad);
        const zTilted = y3 * Math.sin(pitchRad) + z3 * Math.cos(pitchRad);

        const rScale = radius * (1 + altM / 6_371_008.8);
        return {
          x: width * 0.5 + x3 * rScale,
          y: height * 0.52 - yTilted * rScale,
          visible: zTilted > -0.02,
          depth: zTilted,
        };
      },
    };
  }

  if (settings.mode === 'flyover') {
    // Pitched chase perspective camera looking toward vehicle / future sample
    const pitchDeg = clamp(35 + 6 * settings.pitchStep, 5, 65);
    const pitchRad = (pitchDeg * Math.PI) / 180;
    const baseSpanDeg = Math.max(
      2.5,
      Math.min(
        45,
        Math.max(allBounds[2] - allBounds[0], allBounds[3] - allBounds[1]) * 0.65,
      ),
    );
    const rangeFactor = Math.pow(2, -settings.distanceStep / 4);
    const viewSpanDeg = baseSpanDeg * rangeFactor * (1.25 - 0.35 * followBlend);

    const lookAheadSample = sampleTimelineForProject(
      {
        schema: 1,
        id: plan.projectId,
        revision: plan.revision,
        title: '',
        stops: plan.stops,
        legs: [],
        signs: [],
        intro: [],
        outro: [],
        settings: plan.settings,
        assetIds: [],
        updatedAt: '',
      },
      plan,
      Math.min(plan.totalDurationMs, sample.timeMs + 450),
    );

    const focusLng =
      sample.vehiclePoint[0] * 0.65 + lookAheadSample.vehiclePoint[0] * 0.35;
    const focusLat =
      sample.vehiclePoint[1] * 0.65 + lookAheadSample.vehiclePoint[1] * 0.35;
    const headingRad = ((sample.vehicleHeadingDeg ?? 0) * Math.PI) / 180;
    // Rotate view mildly toward travel direction
    const yawRad = headingRad * 0.35 * followBlend;
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const cosLat = Math.max(0.25, Math.cos((focusLat * Math.PI) / 180));
    const focalPx = minDim * 1.15;
    const camDist = viewSpanDeg * 0.9;

    return {
      mode: 'flyover',
      vehicleScalePx: Math.max(16, minDim * 0.05) * settings.vehicleScale,
      project: (p: Point, altM = 0) => {
        let dLng = p[0] - focusLng;
        if (dLng > 180) dLng -= 360;
        if (dLng < -180) dLng += 360;
        const dx = dLng * cosLat;
        const dy = p[1] - focusLat;
        const dz = (altM + (p[2] ?? 0)) / 111_320;

        // Rotate in horizontal plane
        const rx = dx * cosY - dy * sinY;
        const ry = dx * sinY + dy * cosY;

        // Camera behind (-ry) and above (+z) looking toward origin
        const camY = -Math.cos(pitchRad) * camDist;
        const camZ = Math.sin(pitchRad) * camDist;

        const relX = rx;
        const relY = ry - camY;
        const relZ = dz - camZ;

        // Transform into camera space (forward = +relY rotated by pitch)
        const forward =
          relY * Math.cos(pitchRad) - relZ * Math.sin(pitchRad);
        const up =
          relY * Math.sin(pitchRad) + relZ * Math.cos(pitchRad);

        if (forward <= 0.05) {
          return { x: -9999, y: -9999, visible: false, depth: forward };
        }
        const scale = focalPx / (forward * (12 / Math.max(2, viewSpanDeg)));
        return {
          x: width * 0.5 + relX * scale,
          y: height * 0.56 - up * scale,
          visible: true,
          depth: forward,
        };
      },
    };
  }

  // Default: Flat Web Mercator fitted to unwrapped bounds with 10% padding
  const minX = mercatorX(allBounds[0]);
  const maxX = mercatorX(allBounds[2]);
  const minY = mercatorY(allBounds[3]); // north is smaller Y
  const maxY = mercatorY(allBounds[1]);

  const spanX = Math.max(0.002, maxX - minX);
  const spanY = Math.max(0.002, maxY - minY);
  const padFactor = 1.22; // ~10% padding each side
  const zoomAdjust = Math.pow(2, settings.distanceStep * 0.2);

  const scaleFit =
    Math.min(width / (spanX * padFactor), height / (spanY * padFactor)) *
    (settings.distanceStep !== 0 ? 1 + (zoomAdjust - 1) * followBlend : 1);

  const fitCenterX = (minX + maxX) * 0.5;
  const fitCenterY = (minY + maxY) * 0.5;

  // When zoomed in via distanceStep, subtly track vehicle
  const zoomFollow = settings.distanceStep > 0 ? followBlend * Math.min(1, settings.distanceStep / 4) : 0;
  const vehX = mercatorX(sample.vehiclePoint[0]);
  const vehY = mercatorY(sample.vehiclePoint[1]);
  const centerX = fitCenterX + (vehX - fitCenterX) * zoomFollow;
  const centerY = fitCenterY + (vehY - fitCenterY) * zoomFollow;

  return {
    mode: 'flat',
    vehicleScalePx: Math.max(15, minDim * 0.048) * settings.vehicleScale,
    mapView: {
      centerLng: centerX * 360 - 180,
      centerLat: invMercatorLat(centerY),
      zoom: clamp(Math.log2(Math.max(512, scaleFit) / 512), 0.5, 16),
      pitch: 0,
      bearing: 0,
    },
    project: (p: Point) => {
      // Choose unwrapped copy closest to centerX so antimeridian routes stay centered
      let rawX = mercatorX(p[0]);
      if (rawX - centerX > 0.5) rawX -= 1;
      if (rawX - centerX < -0.5) rawX += 1;
      const rawY = mercatorY(p[1]);
      return {
        x: width * 0.5 + (rawX - centerX) * scaleFit,
        y: height * 0.5 + (rawY - centerY) * scaleFit,
        visible: true,
      };
    },
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawWorldBasemap(
  ctx: CanvasRenderingContext2D,
  style: MapStylePreset,
  cam: CameraProjection,
  sample: TimelineSample,
  settings: Settings,
  width: number,
  height: number,
  basemapImage?: CanvasImageSource,
  transparentBasemap?: boolean,
) {
  if (transparentBasemap && cam.mode === 'flat' && !style.chromakey) {
    ctx.clearRect(0, 0, width, height);
    if (settings.highlight > 0 && sample.highlightedCountries.length > 0) {
      drawCountriesHighlightOverlay(ctx, cam, sample, settings);
    }
    return;
  }
  if (basemapImage && cam.mode === 'flat' && !style.chromakey) {
    ctx.drawImage(basemapImage, 0, 0, width, height);
    if (settings.highlight > 0 && sample.highlightedCountries.length > 0) {
      drawCountriesHighlightOverlay(ctx, cam, sample, settings);
    }
    return;
  }

  // 1. Ocean / Sky background
  if (cam.mode === 'flyover') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, style.dark ? '#0B172A' : '#8AC4EC');
    grad.addColorStop(0.28, style.ocean);
    grad.addColorStop(1, style.ocean);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = style.ocean;
  }
  ctx.fillRect(0, 0, width, height);

  if (cam.mode === 'globe') {
    // Draw subtle starfield/backdrop & globe sphere fill
    ctx.fillStyle = style.dark ? '#050914' : '#DCE9F5';
    ctx.fillRect(0, 0, width, height);
    const minDim = Math.min(width, height);
    const zoomFactor = Math.pow(2, settings.distanceStep * 0.25);
    const r = minDim * 0.38 * clamp(zoomFactor, 0.55, 2.6);
    const gx = width * 0.5;
    const gy = height * 0.52;

    ctx.save();
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fillStyle = style.ocean;
    ctx.fill();
    ctx.clip();

    // Subtle spherical atmospheric rim shading
    const sphereGrad = ctx.createRadialGradient(
      gx - r * 0.3,
      gy - r * 0.3,
      r * 0.1,
      gx,
      gy,
      r,
    );
    sphereGrad.addColorStop(0, 'rgba(255,255,255,0.16)');
    sphereGrad.addColorStop(0.8, 'rgba(0,0,0,0)');
    sphereGrad.addColorStop(1, 'rgba(0,0,0,0.28)');

    drawCountriesLayer(ctx, style, cam, sample, settings);

    ctx.fillStyle = sphereGrad;
    ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.strokeStyle = style.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    return;
  }

  // Graticule lines for Flat mode
  if (cam.mode === 'flat' && !style.chromakey) {
    ctx.save();
    ctx.strokeStyle = style.grid;
    ctx.lineWidth = 1;
    for (let lng = -150; lng <= 150; lng += 30) {
      ctx.beginPath();
      for (let lat = -80; lat <= 80; lat += 10) {
        const pt = cam.project([lng, lat]);
        if (lat === -80) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      ctx.beginPath();
      for (let lng = -180; lng <= 180; lng += 15) {
        const pt = cam.project([lng, lat]);
        if (lng === -180) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  drawCountriesLayer(ctx, style, cam, sample, settings);
}

function drawCountriesHighlightOverlay(
  ctx: CanvasRenderingContext2D,
  cam: CameraProjection,
  sample: TimelineSample,
  settings: Settings,
) {
  const countries = getWorldCountries();
  const highlightedNumeric = new Set(
    sample.highlightedCountries.map((iso2) => ISO2_TO_NUMERIC[iso2] ?? ''),
  );
  ctx.save();
  ctx.fillStyle = settings.highlightColor + '44';
  for (const country of countries) {
    if (!highlightedNumeric.has(country.id)) continue;
    ctx.beginPath();
    for (const ring of country.rings) {
      ring.forEach((raw, idx) => {
        const p = cam.project([raw[0], raw[1]]);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
    }
    ctx.fill();
  }
  ctx.restore();
}

function drawCountriesLayer(
  ctx: CanvasRenderingContext2D,
  style: MapStylePreset,
  cam: CameraProjection,
  sample: TimelineSample,
  settings: Settings,
) {
  const countries = getWorldCountries();
  const highlightedNumeric = new Set(
    sample.highlightedCountries.map((iso2) => ISO2_TO_NUMERIC[iso2] ?? ''),
  );

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  for (let cIdx = 0; cIdx < countries.length; cIdx++) {
    const country = countries[cIdx]!;
    const isHighlighted =
      settings.highlight > 0 && highlightedNumeric.has(country.id);

    ctx.beginPath();
    let hasVisibleVertex = false;

    for (const ring of country.rings) {
      let started = false;
      let prevPx: ProjectedPoint | null = null;
      for (let i = 0; i < ring.length; i++) {
        const raw = ring[i]!;
        const p = cam.project([raw[0], raw[1]]);
        if (!p.visible) {
          started = false;
          prevPx = null;
          continue;
        }
        hasVisibleVertex = true;
        if (!started || (prevPx && Math.hypot(p.x - prevPx.x, p.y - prevPx.y) > 250)) {
          ctx.moveTo(p.x, p.y);
          started = true;
        } else {
          ctx.lineTo(p.x, p.y);
        }
        prevPx = p;
      }
      if (started) ctx.closePath();
    }

    if (!hasVisibleVertex) continue;

    if (isHighlighted) {
      ctx.fillStyle = settings.highlightColor + '88';
    } else if (settings.terrain && style.supportsTerrain) {
      ctx.fillStyle = cIdx % 2 === 0 ? style.land : style.landAlt;
    } else {
      ctx.fillStyle = style.land;
    }
    ctx.fill();

    ctx.strokeStyle = style.border;
    ctx.lineWidth = cam.mode === 'globe' ? 0.8 : 1;
    ctx.stroke();
  }

  // Optional local labels when enabled
  if (settings.localLabels && style.supportsLocalLabels && !style.chromakey) {
    ctx.font = '500 10px Inter, system-ui, sans-serif';
    ctx.fillStyle = style.text + '99';
    ctx.textAlign = 'center';
    for (let i = 0; i < countries.length; i += 3) {
      const c = countries[i]!;
      if (!c.name) continue;
      const cx = (c.bbox[0] + c.bbox[2]) * 0.5;
      const cy = (c.bbox[1] + c.bbox[3]) * 0.5;
      const proj = cam.project([cx, cy]);
      if (proj.visible && (!proj.depth || proj.depth > 0.25)) {
        ctx.fillText(c.name, proj.x, proj.y);
      }
    }
  }
  ctx.restore();
}

function drawRoutePolyline(
  ctx: CanvasRenderingContext2D,
  path: Point[],
  cam: CameraProjection,
  color: string,
  widthPx: number,
  dashed: boolean,
) {
  if (path.length < 2) return;
  const segments =
    cam.mode === 'flat' ? splitAtDateLine(path) : [unwrapLongitudes(path)];

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = widthPx;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (dashed) {
    ctx.setLineDash([widthPx * 2.5, widthPx * 2]);
  }

  for (const seg of segments) {
    if (seg.length < 2) continue;
    ctx.beginPath();
    let started = false;
    for (const pt of seg) {
      const alt = cam.mode === 'globe' ? 35000 : 0;
      const proj = cam.project(pt, alt);
      if (!proj.visible) {
        started = false;
        continue;
      }
      if (!started) {
        ctx.moveTo(proj.x, proj.y);
        started = true;
      } else {
        ctx.lineTo(proj.x, proj.y);
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawVehicleAndAvatars(
  ctx: CanvasRenderingContext2D,
  sample: TimelineSample,
  cam: CameraProjection,
  mediaSources?: DecodedMediaMap,
) {
  if (!sample.vehicleVisible) return;
  const proj = cam.project(
    sample.vehiclePoint,
    cam.mode === 'globe' ? 60000 : 0,
  );
  if (!proj.visible) return;

  const model = getVehicleModel(sample.modelId);
  const size = cam.vehicleScalePx;

  ctx.save();
  ctx.translate(proj.x, proj.y);

  // Draw vehicle unless Blank
  if (!model.isBlank) {
    ctx.save();
    // Convert geographic bearing (0=North/up, 90=East/right) to canvas rotation
    const angleRad = ((sample.vehicleHeadingDeg - 90) * Math.PI) / 180;
    if (model.id !== 'dot' && model.id !== 'balloon') {
      ctx.rotate(angleRad);
    }

    // Soft drop shadow
    ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;

    if (model.id === 'dot') {
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = model.primaryColor;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = model.accentColor;
      ctx.stroke();
    } else if (model.category === 'aircraft') {
      // Sleek airplane / helicopter / balloon silhouette pointing +X
      if (model.id === 'balloon') {
        ctx.beginPath();
        ctx.arc(0, -size * 0.18, size * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = model.primaryColor;
        ctx.fill();
        ctx.fillStyle = model.accentColor;
        ctx.fillRect(-size * 0.1, size * 0.2, size * 0.2, size * 0.16);
      } else {
        ctx.beginPath();
        ctx.moveTo(size * 0.55, 0);
        ctx.lineTo(size * 0.1, -size * 0.14);
        ctx.lineTo(-size * 0.15, -size * 0.52);
        ctx.lineTo(-size * 0.28, -size * 0.52);
        ctx.lineTo(-size * 0.14, -size * 0.12);
        ctx.lineTo(-size * 0.44, -size * 0.1);
        ctx.lineTo(-size * 0.54, -size * 0.25);
        ctx.lineTo(-size * 0.6, -size * 0.25);
        ctx.lineTo(-size * 0.52, 0);
        ctx.lineTo(-size * 0.6, size * 0.25);
        ctx.lineTo(-size * 0.54, size * 0.25);
        ctx.lineTo(-size * 0.44, size * 0.1);
        ctx.lineTo(-size * 0.14, size * 0.12);
        ctx.lineTo(-size * 0.28, size * 0.52);
        ctx.lineTo(-size * 0.15, size * 0.52);
        ctx.lineTo(size * 0.1, size * 0.14);
        ctx.closePath();
        ctx.fillStyle = model.primaryColor;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = model.accentColor;
        ctx.stroke();
      }
    } else if (model.category === 'rail') {
      drawRoundedRect(ctx, -size * 0.55, -size * 0.24, size * 1.1, size * 0.48, size * 0.16);
      ctx.fillStyle = model.primaryColor;
      ctx.fill();
      ctx.strokeStyle = model.accentColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#E0F2FE';
      drawRoundedRect(ctx, size * 0.18, -size * 0.16, size * 0.25, size * 0.32, 3);
      ctx.fill();
    } else if (model.category === 'boat') {
      ctx.beginPath();
      ctx.moveTo(size * 0.55, 0);
      ctx.quadraticCurveTo(size * 0.15, -size * 0.28, -size * 0.45, -size * 0.2);
      ctx.lineTo(-size * 0.45, size * 0.2);
      ctx.quadraticCurveTo(size * 0.15, size * 0.28, size * 0.55, 0);
      ctx.closePath();
      ctx.fillStyle = model.primaryColor;
      ctx.fill();
      ctx.strokeStyle = model.accentColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      // Road / walking vehicle silhouette pointing +X
      drawRoundedRect(ctx, -size * 0.48, -size * 0.25, size * 0.96, size * 0.5, size * 0.16);
      ctx.fillStyle = model.primaryColor;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Windshield
      ctx.fillStyle = model.accentColor;
      drawRoundedRect(ctx, size * 0.05, -size * 0.18, size * 0.24, size * 0.36, 3);
      ctx.fill();
    }
    ctx.restore();
  }

  // Avatars rendered circularly above vehicle (or centered on anchor if vehicle is blank!)
  if (sample.avatarIds.length > 0) {
    const avatarR = Math.max(11, size * 0.38);
    const baseY = model.isBlank ? 0 : -size * 0.72;
    sample.avatarIds.slice(0, 3).forEach((avId, idx) => {
      const offsetX = (idx - (Math.min(3, sample.avatarIds.length) - 1) / 2) * (avatarR * 1.4);
      ctx.save();
      ctx.translate(offsetX, baseY);
      ctx.beginPath();
      ctx.arc(0, 0, avatarR, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#2563C9';
      ctx.stroke();
      ctx.clip();

      const img = mediaSources?.images.get(avId);
      if (img) {
        ctx.drawImage(img, -avatarR, -avatarR, avatarR * 2, avatarR * 2);
      } else {
        ctx.fillStyle = '#E8F3FF';
        ctx.fillRect(-avatarR, -avatarR, avatarR * 2, avatarR * 2);
        ctx.fillStyle = '#2563C9';
        ctx.font = `700 ${Math.round(avatarR)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('☺', 0, 1);
      }
      ctx.restore();
    });
  }

  ctx.restore();
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function drawWeatherParticles(
  ctx: CanvasRenderingContext2D,
  sample: TimelineSample,
  width: number,
  height: number,
  reducedMotion?: boolean,
) {
  if (sample.weather === 'none') return;
  const t = sample.timeMs / 1000;
  const count = sample.weather === 'snow' ? 65 : 90;

  ctx.save();
  if (sample.weather === 'storm' && !reducedMotion) {
    // Deterministic lightning tint pulse without harsh strobe
    const pulse = Math.sin(t * 2.1) * Math.sin(t * 5.7);
    if (pulse > 0.92) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
      ctx.fillRect(0, 0, width, height);
    }
  }

  for (let i = 0; i < count; i++) {
    const rx = seededRand(i * 3 + 1);
    const ry = seededRand(i * 3 + 2);
    const speed = 0.4 + seededRand(i * 3 + 3) * 0.6;
    const x = ((rx + (sample.weather === 'snow' ? Math.sin(t + i) * 0.03 : -t * 0.12)) % 1 + 1) % 1 * width;
    const y = ((ry + t * speed * (sample.weather === 'snow' ? 0.25 : 0.95)) % 1 + 1) % 1 * height;

    if (sample.weather === 'snow') {
      ctx.beginPath();
      ctx.arc(x, y, 2.2 + (i % 3), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fill();
    } else {
      ctx.strokeStyle =
        sample.weather === 'storm'
          ? 'rgba(186, 230, 253, 0.65)'
          : 'rgba(147, 197, 253, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 6, y + 16);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawStopsAndLabels(
  ctx: CanvasRenderingContext2D,
  plan: TimelinePlan,
  sample: TimelineSample,
  cam: CameraProjection,
  style: MapStylePreset,
  width: number,
  height: number,
  showAllLabels = false,
) {
  const { settings } = plan;
  const occupiedBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];

  const overlaps = (box: { x: number; y: number; w: number; h: number }) =>
    occupiedBoxes.some(
      (b) =>
        box.x < b.x + b.w &&
        box.x + box.w > b.x &&
        box.y < b.y + b.h &&
        box.y + box.h > b.y,
    );

  // Order indices so active stop has collision priority
  const order = plan.stops.map((_, i) => i);
  if (sample.activeStopIndex !== null) {
    order.sort((a, b) =>
      a === sample.activeStopIndex ? -1 : b === sample.activeStopIndex ? 1 : a - b,
    );
  }

  // Draw pins first
  for (let i = 0; i < plan.stops.length; i++) {
    const stop = plan.stops[i]!;
    const proj = cam.project(stop.point, cam.mode === 'globe' ? 35000 : 0);
    if (!proj.visible) continue;
    const isActive = sample.activeStopIndex === i;

    ctx.save();
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, isActive ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fillStyle = isActive ? settings.lineColor : '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = isActive ? '#FFFFFF' : '#202D40';
    ctx.stroke();

    // Visited flag badge when enabled and stop is reached
    if (sample.visibleFlagsStopIndices.includes(i) && stop.iso2) {
      ctx.font = '14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(iso2ToFlagEmoji(stop.iso2), proj.x + 14, proj.y - 10);
    }
    ctx.restore();
  }

  // Draw labels with collision culling
  if (settings.label !== 'none' || showAllLabels) {
    ctx.save();
    ctx.font = '600 12px Inter, system-ui, sans-serif';
    for (const i of order) {
      if (!showAllLabels && !sample.visibleStopIndices.includes(i)) continue;
      const stop = plan.stops[i]!;
      const proj = cam.project(stop.point, cam.mode === 'globe' ? 35000 : 0);
      if (!proj.visible) continue;

      const flagPrefix =
        settings.label === 'flagName' && stop.iso2
          ? `${iso2ToFlagEmoji(stop.iso2)} `
          : '';
      const text = `${flagPrefix}${stop.label || stop.name}`;
      const tw = ctx.measureText(text).width + 16;
      const th = 24;
      const bx = clamp(proj.x - tw / 2, 8, Math.max(8, width - tw - 8));
      const by = clamp(proj.y - 34, 8, Math.max(8, height - th - 8));

      if (overlaps({ x: bx, y: by, w: tw, h: th })) continue;
      occupiedBoxes.push({ x: bx, y: by, w: tw, h: th });

      drawRoundedRect(ctx, bx, by, tw, th, 8);
      ctx.fillStyle = style.dark
        ? 'rgba(25, 36, 56, 0.92)'
        : 'rgba(255, 255, 255, 0.94)';
      ctx.fill();
      ctx.strokeStyle = style.dark ? '#34435A' : '#D8E2EF';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = style.dark ? '#F1F5F9' : '#202D40';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + tw / 2, by + th / 2);
    }
    ctx.restore();
  }
}

function drawSigns(
  ctx: CanvasRenderingContext2D,
  sample: TimelineSample,
  cam: CameraProjection,
  signScale: number,
  mediaSources?: DecodedMediaMap,
  showAllSigns = false,
) {
  for (const item of sample.visibleSigns) {
    if (!showAllSigns && !item.active) continue;
    const sign: Sign = item.sign;
    const proj = cam.project(sign.point, cam.mode === 'globe' ? 40000 : 0);
    if (!proj.visible) continue;

    const meta =
      SIGN_CATALOG.find((s) => s.style === sign.style) ?? SIGN_CATALOG[0]!;
    const color = sign.color || meta.defaultColor;
    const title = sign.title || meta.label;
    const subtitle = sign.subtitle;

    ctx.save();
    ctx.translate(proj.x, proj.y);
    ctx.scale(signScale, signScale);

    if (meta.boardShape === 'badge') {
      // Pin badge with optional title pill
      ctx.beginPath();
      ctx.arc(0, -18, 15, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();

      const customImg = sign.imageId
        ? mediaSources?.images.get(sign.imageId)
        : undefined;
      if (customImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, -18, 13, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(customImg, -13, -31, 26, 26);
        ctx.restore();
      } else {
        ctx.font = '15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(meta.glyph, 0, -18);
      }

      if (sign.title) {
        ctx.font = '600 11px Inter, system-ui, sans-serif';
        const tw = ctx.measureText(sign.title).width + 12;
        drawRoundedRect(ctx, -tw / 2, -52, tw, 18, 6);
        ctx.fillStyle = 'rgba(255,255,255,0.94)';
        ctx.fill();
        ctx.fillStyle = '#202D40';
        ctx.fillText(sign.title, 0, -43);
      }
    } else {
      ctx.font = '600 11px Inter, system-ui, sans-serif';
      const w = Math.max(
        68,
        Math.max(
          ctx.measureText(title).width,
          subtitle ? ctx.measureText(subtitle).width : 0,
        ) + 20,
      );
      const h = subtitle ? 38 : 24;
      const yTop = meta.boardShape === 'standing' ? -h - 14 : -h - 6;

      if (meta.boardShape === 'standing') {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -14);
        ctx.stroke();
      }

      drawRoundedRect(
        ctx,
        -w / 2,
        yTop,
        w,
        h,
        meta.boardShape === 'pill' ? h / 2 : 7,
      );
      ctx.fillStyle = meta.boardShape === 'dark' ? '#0F172A' : color;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(title, 0, yTop + (subtitle ? 13 : h / 2));
      if (subtitle) {
        ctx.font = '400 10px Inter, system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillText(subtitle, 0, yTop + 27);
      }
    }
    ctx.restore();
  }
}

function drawHud(
  ctx: CanvasRenderingContext2D,
  plan: TimelinePlan,
  sample: TimelineSample,
  style: MapStylePreset,
  width: number,
  height: number,
) {
  const { settings } = plan;
  const safeX = Math.round(width * 0.04);
  const safeY = Math.round(height * 0.05);

  if (settings.units !== 'off') {
    const label = formatDistance(sample.distanceTravelledM, settings.units);
    ctx.save();
    ctx.font = '700 15px Inter, system-ui, sans-serif';
    const w = ctx.measureText(label).width + 24;
    drawRoundedRect(ctx, safeX, safeY, w, 34, 10);
    ctx.fillStyle = style.dark
      ? 'rgba(25, 36, 56, 0.88)'
      : 'rgba(255, 255, 255, 0.9)';
    ctx.fill();
    ctx.strokeStyle = style.dark ? '#34435A' : '#D8E2EF';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = style.dark ? '#F1F5F9' : '#202D40';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, safeX + 12, safeY + 17);
    ctx.restore();
  }

  // Elevation profile HUD when enabled and elevation samples exist
  if (settings.elevation && plan.hasElevationSamples && plan.elevationProfile.length > 1) {
    const boxW = Math.min(220, Math.round(width * 0.28));
    const boxH = 54;
    const bx = width - safeX - boxW;
    const by = safeY;

    ctx.save();
    drawRoundedRect(ctx, bx, by, boxW, boxH, 10);
    ctx.fillStyle = style.dark
      ? 'rgba(25, 36, 56, 0.88)'
      : 'rgba(255, 255, 255, 0.9)';
    ctx.fill();
    ctx.strokeStyle = style.dark ? '#34435A' : '#D8E2EF';
    ctx.lineWidth = 1;
    ctx.stroke();

    const validElevs = plan.elevationProfile
      .map((e) => e.elevationM)
      .filter((e): e is number => e !== null);
    const minE = Math.min(...validElevs);
    const maxE = Math.max(...validElevs);
    const spanE = Math.max(10, maxE - minE);
    const totalD = Math.max(1, plan.totalDistanceM);

    ctx.beginPath();
    let drawing = false;
    for (const pt of plan.elevationProfile) {
      if (pt.elevationM === null) {
        drawing = false;
        continue;
      }
      const px = bx + 10 + (pt.distanceM / totalD) * (boxW - 20);
      const py =
        by + boxH - 12 - ((pt.elevationM - minE) / spanE) * (boxH - 26);
      if (!drawing) {
        ctx.moveTo(px, py);
        drawing = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.strokeStyle = settings.lineColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Elevation cursor
    const cx = bx + 10 + (sample.distanceTravelledM / totalD) * (boxW - 20);
    ctx.strokeStyle = '#2563C9';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, by + 8);
    ctx.lineTo(cx, by + boxH - 8);
    ctx.stroke();

    if (sample.currentElevationM !== null) {
      ctx.fillStyle = style.dark ? '#F1F5F9' : '#202D40';
      ctx.font = '600 10px Inter, system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(
        `${Math.round(sample.currentElevationM)} m`,
        bx + boxW - 8,
        by + 14,
      );
    }
    ctx.restore();
  }
}

function drawActiveMediaOverlays(
  ctx: CanvasRenderingContext2D,
  plan: TimelinePlan,
  sample: TimelineSample,
  cam: CameraProjection,
  width: number,
  height: number,
  mediaSources?: DecodedMediaMap,
) {
  for (const active of sample.activeMedia) {
    const m: Media = active.media;
    const src =
      m.kind === 'video'
        ? mediaSources?.videos.get(m.assetId) ??
          mediaSources?.images.get(m.assetId)
        : mediaSources?.images.get(m.assetId);

    if (m.layout === 'full') {
      ctx.save();
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, width, height);
      if (src) {
        drawCoveredMedia(ctx, src, 0, 0, width, height, m.zoom);
      }
      ctx.restore();
      continue;
    }

    if (m.layout === 'blend') {
      const edge = m.edge ?? (plan.settings.ratio === '9:16' ? 'top' : 'left');
      const isHoriz = edge === 'left' || edge === 'right';
      const panelW = isHoriz ? Math.round(width * 0.45) : width;
      const panelH = isHoriz ? height : Math.round(height * 0.45);
      const px = edge === 'right' ? width - panelW : 0;
      const py = edge === 'bottom' ? height - panelH : 0;

      // Render into offscreen/temp or clip with inner 15% alpha gradient fade
      const tmp =
        typeof OffscreenCanvas !== 'undefined'
          ? new OffscreenCanvas(panelW, panelH)
          : document.createElement('canvas');
      if ('width' in tmp) {
        tmp.width = panelW;
        tmp.height = panelH;
      }
      const tctx = tmp.getContext('2d') as CanvasRenderingContext2D | null;
      if (tctx) {
        if (src) {
          drawCoveredMedia(tctx, src, 0, 0, panelW, panelH, m.zoom);
        } else {
          tctx.fillStyle = '#1E293B';
          tctx.fillRect(0, 0, panelW, panelH);
        }
        // Fade alpha across the inner 15% of frame width or height
        tctx.globalCompositeOperation = 'destination-in';
        const grad = isHoriz
          ? tctx.createLinearGradient(
              edge === 'left' ? 0 : panelW,
              0,
              edge === 'left' ? panelW : 0,
              0,
            )
          : tctx.createLinearGradient(
              0,
              edge === 'top' ? 0 : panelH,
              0,
              edge === 'top' ? panelH : 0,
            );
        const fadeSize = isHoriz ? (width * 0.15) / panelW : (height * 0.15) / panelH;
        const stopPos = clamp(1 - fadeSize, 0.4, 0.95);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(stopPos, 'rgba(0,0,0,1)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        tctx.fillStyle = grad;
        tctx.fillRect(0, 0, panelW, panelH);
        ctx.drawImage(tmp as CanvasImageSource, px, py);
      }
      continue;
    }

    // 'photo' or 'pip'
    const boxW = Math.round(Math.min(width, height) * (m.layout === 'pip' ? 0.34 : 0.32));
    const boxH = Math.round(boxW * 0.72);
    const inset = Math.round(Math.min(width, height) * 0.05);

    let bx = inset;
    let by = inset;
    if (m.anchor === 'auto' && active.stopIndex !== null && active.stopIndex !== undefined) {
      const stop = plan.stops[active.stopIndex];
      if (stop) {
        const sp = cam.project(stop.point);
        bx = clamp(sp.x - boxW / 2, inset, width - boxW - inset);
        const aboveY = sp.y - boxH - 28;
        by = aboveY >= inset ? aboveY : clamp(sp.y + 24, inset, height - boxH - inset);
      }
    } else if (typeof m.anchor === 'number') {
      const col = m.anchor % 3;
      const row = Math.floor(m.anchor / 3);
      bx =
        col === 0
          ? inset
          : col === 1
            ? (width - boxW) / 2
            : width - boxW - inset;
      by =
        row === 0
          ? inset
          : row === 1
            ? (height - boxH) / 2
            : height - boxH - inset;
    }

    ctx.save();
    // Apply effect animation (fade / bounce)
    if (m.effect === 'fade') {
      ctx.globalAlpha = clamp(active.progress * 4, 0, 1);
    } else if (m.effect === 'bounce') {
      const s = 0.85 + 0.15 * Math.sin(clamp(active.progress * 3, 0, 1) * Math.PI * 0.5);
      ctx.translate(bx + boxW / 2, by + boxH / 2);
      ctx.scale(s, s);
      ctx.translate(-(bx + boxW / 2), -(by + boxH / 2));
    }

    ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
    ctx.shadowBlur = 16;
    drawRoundedRect(ctx, bx, by, boxW, boxH, 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();
    if (src) {
      drawCoveredMedia(ctx, src, bx, by, boxW, boxH, m.zoom);
    } else {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.kind === 'video' ? 'Video Clip' : 'Photo', bx + boxW / 2, by + boxH / 2);
    }
    ctx.restore();
  }
}

function drawCoveredMedia(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource & { width?: number; height?: number; videoWidth?: number; videoHeight?: number },
  x: number,
  y: number,
  w: number,
  h: number,
  zoom = 1,
) {
  const sw = (src as { videoWidth?: number }).videoWidth ?? Number(src.width ?? w);
  const sh = (src as { videoHeight?: number }).videoHeight ?? Number(src.height ?? h);
  if (!sw || !sh) return;
  const scale = Math.max(w / sw, h / sh) * Math.max(1, zoom);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(src, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawRecapOverlay(
  ctx: CanvasRenderingContext2D,
  plan: TimelinePlan,
  sample: TimelineSample,
  width: number,
  height: number,
) {
  if (!sample.recapActive) return;
  const { recap, units } = plan.settings;
  const stats =
    recap.custom && recap.custom.length > 0
      ? recap.custom
      : [
          { value: String(sample.recapStats.places), label: 'Places' },
          { value: String(sample.recapStats.trips), label: 'Trips' },
          { value: String(sample.recapStats.countries), label: 'Countries' },
          {
            value:
              units === 'off'
                ? `${Math.round(sample.recapStats.distanceM / 1000)} km`
                : formatDistance(sample.recapStats.distanceM, units),
            label: 'Distance',
          },
        ];

  const title = recap.title.trim() || 'Travel Recap';
  const safeW = width * 0.84;
  const cardW = Math.min(safeW, 560);
  const cardH = Math.min(height * 0.62, 320);
  const cx = (width - cardW) / 2;
  const cy = (height - cardH) / 2;
  const alpha = clamp(sample.recapProgress * 4, 0, 1);

  ctx.save();
  ctx.globalAlpha = alpha;

  if (recap.theme === 'magazine') {
    ctx.fillStyle = '#FAF6EE';
    ctx.fillRect(cx, cy, cardW, cardH);
    ctx.strokeStyle = '#202D40';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx + 8, cy + 8, cardW - 16, cardH - 16);
    ctx.fillStyle = '#202D40';
    ctx.font = 'italic 700 28px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, width / 2, cy + 56);
  } else if (recap.theme === 'neon') {
    drawRoundedRect(ctx, cx, cy, cardW, cardH, 16);
    ctx.fillStyle = 'rgba(7, 11, 25, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#00E5FF';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#00E5FF';
    ctx.font = '800 26px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title.toUpperCase(), width / 2, cy + 54);
  } else if (recap.theme === 'quest') {
    drawRoundedRect(ctx, cx, cy, cardW, cardH, 18);
    ctx.fillStyle = '#1E293B';
    ctx.fill();
    ctx.strokeStyle = '#F6AF00';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#F6AF00';
    ctx.font = '700 24px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`★ ${title} ★`, width / 2, cy + 54);
  } else if (recap.theme === 'timeline') {
    drawRoundedRect(ctx, cx, cy, cardW, cardH, 14);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.fill();
    ctx.strokeStyle = '#2563C9';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#2563C9';
    ctx.font = '700 24px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, width / 2, cy + 50);
  } else {
    // Glass (default)
    drawRoundedRect(ctx, cx, cy, cardW, cardH, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(216, 226, 239, 0.95)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#202D40';
    ctx.font = '700 25px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, width / 2, cy + 54);
  }

  // Stats grid
  const cols = Math.min(4, Math.max(1, stats.length));
  const cellW = (cardW - 48) / cols;
  const darkCard = recap.theme === 'neon' || recap.theme === 'quest';
  stats.slice(0, 4).forEach((st, idx) => {
    const sx = cx + 24 + idx * cellW + cellW / 2;
    const sy = cy + cardH * 0.56;
    ctx.fillStyle = darkCard ? '#FFFFFF' : '#202D40';
    ctx.font = '700 22px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(st.value, sx, sy);

    ctx.fillStyle = darkCard ? '#94A3B8' : '#607188';
    ctx.font = '500 12px Inter, system-ui, sans-serif';
    ctx.fillText(st.label, sx, sy + 24);
  });

  ctx.restore();
}

function drawCreditsAndWatermark(
  ctx: CanvasRenderingContext2D,
  plan: TimelinePlan,
  style: MapStylePreset,
  width: number,
  height: number,
  showWatermark: boolean,
  usingTileBasemap = false,
) {
  const safeX = Math.round(width * 0.04);
  const safeY = Math.round(height * 0.04);

  // Mandatory provider & map data attribution (never hidden)
  ctx.save();
  ctx.font = '500 10px Inter, system-ui, sans-serif';
  const creditText = usingTileBasemap
    ? `© MapTiler © OpenStreetMap contributors • AtlasCut ${style.name}`
    : style.credit;
  const cw = ctx.measureText(creditText).width + 14;
  drawRoundedRect(ctx, safeX, height - safeY - 20, cw, 20, 6);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
  ctx.fill();
  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(creditText, safeX + 7, height - safeY - 10);

  // Brand watermark (only in movie frames when hideLogo is false)
  if (showWatermark && !plan.settings.hideLogo) {
    const brand = 'AtlasCut Travel Studio';
    ctx.font = '700 11px Inter, system-ui, sans-serif';
    const bw = ctx.measureText(brand).width + 16;
    drawRoundedRect(ctx, width - safeX - bw, height - safeY - 24, bw, 24, 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.fill();
    ctx.fillStyle = '#202D40';
    ctx.textAlign = 'center';
    ctx.fillText(brand, width - safeX - bw / 2, height - safeY - 12);
  }
  ctx.restore();
}

/**
 * Pure, deterministic frame renderer shared between live Preview and MP4 Export.
 */
export function renderProjectFrame(
  ctx: CanvasRenderingContext2D,
  project: Project,
  plan: TimelinePlan,
  timeMs: number,
  opts: RenderOptions,
): { sample: TimelineSample; camera: CameraProjection } {
  const { width, height } = opts;
  const isMovie = opts.isMovieFrame !== false;
  const sample = sampleTimelineForProject(project, plan, timeMs);
  const style = getMapStyle(project.settings.styleId);
  const cam = buildCameraProjection(plan, sample, width, height, {
    freeViewport: opts.freeViewport,
  });

  // 1-2. Basemap + region fills
  drawWorldBasemap(
    ctx,
    style,
    cam,
    sample,
    project.settings,
    width,
    height,
    opts.basemapImage,
    opts.transparentBasemap,
  );

  // 3. Completed path + active partial line
  const lineWidthPx = Math.max(1.5, Math.min(width, height) * 0.005 * project.settings.lineWidth);
  for (const path of sample.completedLegPaths) {
    drawRoutePolyline(
      ctx,
      path,
      cam,
      project.settings.lineColor,
      lineWidthPx,
      project.settings.dashed,
    );
  }
  if (sample.activeLegPartialPath.length >= 2) {
    drawRoutePolyline(
      ctx,
      sample.activeLegPartialPath,
      cam,
      project.settings.lineColor,
      lineWidthPx,
      project.settings.dashed,
    );
  }

  // 4. Vehicle model + avatars + weather
  drawVehicleAndAvatars(ctx, sample, cam, opts.mediaSources);
  if (isMovie) {
    drawWeatherParticles(ctx, sample, width, height, opts.reducedMotion);
  }

  // 5. Stops, flags, labels, and signs
  drawStopsAndLabels(ctx, plan, sample, cam, style, width, height, !isMovie);
  drawSigns(ctx, sample, cam, project.settings.signScale, opts.mediaSources, !isMovie);

  if (isMovie) {
    // 6. HUD (distance & elevation)
    drawHud(ctx, plan, sample, style, width, height);

    // 7. Media overlays (intro, outro, stop photos/videos)
    drawActiveMediaOverlays(
      ctx,
      plan,
      sample,
      cam,
      width,
      height,
      opts.mediaSources,
    );

    // 8. Ending recap
    drawRecapOverlay(ctx, plan, sample, width, height);
  }

  // 9. Mandatory credits & brand mark
  drawCreditsAndWatermark(
    ctx,
    plan,
    style,
    width,
    height,
    isMovie,
    Boolean(opts.basemapImage || opts.transparentBasemap),
  );

  return { sample, camera: cam };
}
