import type {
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
  isAirVehicleModel,
  isMarineVehicleModel,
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
import { renderVehicleSprite3D } from './vehicle3d';
import { renderMediaOverlaysWithTransitions } from './mediaTransitions';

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
  /** Optional MapLibre live/export ground projection for 1:1 satellite/DEM alignment */
  projectGround?: (p: Point) => { x: number; y: number } | null;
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
  pitchDeg?: number;
  globeMix?: number;
  globeCenter?: { x: number; y: number };
  globeRadiusPx?: number;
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
  opts?: Pick<RenderOptions, 'freeViewport' | 'projectGround'>,
): CameraProjection {
  const { settings, allBounds } = plan;
  const minDim = Math.min(width, height);
  const presetId = settings.presetId ?? 'classic';
  const cameraMode = settings.cameraMode ?? 'auto';

  if (opts?.freeViewport) {
    const [cLng, cLat] = opts.freeViewport.center;
    const worldSize = 512 * Math.pow(2, opts.freeViewport.zoom);
    const cx = mercatorX(cLng) * worldSize;
    const cy = mercatorY(cLat) * worldSize;
    return {
      mode: 'flat',
      vehicleScalePx: Math.max(14, minDim * 0.045) * settings.vehicleScale,
      pitchDeg: 90,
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

  const openingShot = plan.shots.find((s) => s.kind === 'opening');
  const openingEnd = openingShot?.endMs ?? OPENING_MS;
  const openingU =
    sample.timeMs <= openingEnd
      ? smoothstep(0, Math.max(1, openingEnd), sample.timeMs)
      : 1;

  // Compute look-ahead target for zero-jitter smooth camera lead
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
    Math.min(plan.totalDurationMs, sample.timeMs + 420),
  );

  // Globe mode OR initial globe-to-regional flyover phase
  const isGlobeMode = settings.mode === 'globe';
  const isSatelliteFlyover = settings.mode === 'flyover' && presetId === 'satellite-flyover';
  const globeMix = isGlobeMode
    ? 1
    : isSatelliteFlyover && !sample.isTeaserFrame
      ? 1 - smoothstep(0.06, 0.52, openingU)
      : 0;

  if (isGlobeMode || (settings.mode === 'flyover' && globeMix > 0.35)) {
    const startPt = plan.stops[0]?.point ?? [(allBounds[0] + allBounds[2]) * 0.5, (allBounds[1] + allBounds[3]) * 0.5];
    const midLng = (allBounds[0] + allBounds[2]) * 0.5;
    const midLat = (allBounds[1] + allBounds[3]) * 0.5;

    const targetLng = isGlobeMode
      ? midLng + (sample.vehiclePoint[0] - midLng) * openingU
      : midLng + (startPt[0] - midLng) * smoothstep(0, 0.8, openingU);
    const targetLat = isGlobeMode
      ? midLat + (sample.vehiclePoint[1] - midLat) * openingU
      : midLat + (startPt[1] - midLat) * smoothstep(0, 0.8, openingU);

    const orbitOffsetDeg =
      cameraMode === 'orbit' ? Math.sin(sample.progress * Math.PI * 2) * 18 : 0;
    const zoomFactor = Math.pow(2, settings.distanceStep * 0.25);
    const flyZoomIn = isGlobeMode
      ? 1
      : 0.92 + Math.pow(smoothstep(0.04, 0.75, openingU), 1.45) * 2.85;
    const radius = minDim * 0.37 * clamp(zoomFactor, 0.55, 2.6) * flyZoomIn;
    const lambda0 = ((targetLng + orbitOffsetDeg) * Math.PI) / 180;
    const phi0 = (targetLat * Math.PI) / 180;
    const sinPhi0 = Math.sin(phi0);
    const cosPhi0 = Math.cos(phi0);
    const pitchRad = (clamp(settings.pitchStep * 4, -20, 25) * Math.PI) / 180;
    const gx = width * 0.5;
    const gy = height * 0.5;

    return {
      mode: 'globe',
      vehicleScalePx: Math.max(16, minDim * 0.05) * settings.vehicleScale,
      pitchDeg: 75,
      globeMix,
      globeCenter: { x: gx, y: gy },
      globeRadiusPx: radius,
      mapView: {
        centerLng: targetLng,
        centerLat: targetLat,
        zoom: clamp(Math.log2(radius / 180), 0.6, 5.5),
        pitch: 12,
        bearing: orbitOffsetDeg * 0.4,
      },
      project: (p: Point, altM = 0) => {
        const phi = (p[1] * Math.PI) / 180;
        const lambda = (p[0] * Math.PI) / 180;
        const dLam = lambda - lambda0;
        const sinPhi = Math.sin(phi);
        const cosPhi = Math.cos(phi);
        const cosDLam = Math.cos(dLam);

        const x3 = cosPhi * Math.sin(dLam);
        const y3 = cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosDLam;
        const z3 = sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosDLam;

        const yTilted = y3 * Math.cos(pitchRad) - z3 * Math.sin(pitchRad);
        const zTilted = y3 * Math.sin(pitchRad) + z3 * Math.cos(pitchRad);

        const rScale = radius * (1 + altM / 6_371_008.8);
        return {
          x: gx + x3 * rScale,
          y: gy - yTilted * rScale,
          visible: zTilted > -0.02,
          depth: zTilted,
        };
      },
    };
  }

  if (settings.mode === 'flyover') {
    const isOverviewMode = cameraMode === 'overview';
    const isOverheadMode = cameraMode === 'overhead';
    const basePitchDeg = isOverheadMode
      ? 12
      : clamp(40 + 6 * settings.pitchStep, 8, 62);

    const legSpanDeg =
      sample.activeLegIndex !== null && plan.compiledLegs[sample.activeLegIndex]
        ? clamp((plan.compiledLegs[sample.activeLegIndex]!.totalDistanceM / 1000) / 110, 4.5, 22)
        : clamp(Math.max(allBounds[2] - allBounds[0], allBounds[3] - allBounds[1]) * 0.72, 4.5, 28);
    const overviewSpanDeg = clamp(
      Math.max(allBounds[2] - allBounds[0], allBounds[3] - allBounds[1]) * 1.48,
      7,
      50,
    );
    const rangeFactor = Math.pow(2, -settings.distanceStep / 4);

    // Pull back cleanly and lower pitch slightly so all pins sit nicely above bottom strip
    const recapPullT = sample.recapActive
      ? smoothstep(0.0, 0.36, sample.recapProgress)
      : 0;
    const pitchDeg = isOverviewMode
      ? 20
      : basePitchDeg + (66 - basePitchDeg) * recapPullT;
    const pitchRad = (pitchDeg * Math.PI) / 180;

    const activeSpan = isOverviewMode
      ? overviewSpanDeg
      : legSpanDeg * (1.1 - 0.18 * openingU);
    const viewSpanDeg =
      (activeSpan + (overviewSpanDeg - activeSpan) * recapPullT) * rangeFactor;

    const fitCenterLng = (allBounds[0] + allBounds[2]) * 0.5;
    const fitCenterLat = (allBounds[1] + allBounds[3]) * 0.5 - viewSpanDeg * 0.16;

    const trackLng = sample.isTeaserFrame
      ? (allBounds[0] + allBounds[2]) * 0.5
      : sample.vehiclePoint[0] * 0.68 + lookAheadSample.vehiclePoint[0] * 0.32;
    const trackLat = sample.isTeaserFrame
      ? (allBounds[1] + allBounds[3]) * 0.5
      : sample.vehiclePoint[1] * 0.68 + lookAheadSample.vehiclePoint[1] * 0.32;

    const focusLng = isOverviewMode
      ? fitCenterLng
      : trackLng + (fitCenterLng - trackLng) * recapPullT;
    const focusLat = isOverviewMode
      ? fitCenterLat
      : trackLat + (fitCenterLat - trackLat) * recapPullT;

    const headingRad = ((sample.vehicleHeadingDeg ?? 0) * Math.PI) / 180;
    const yawFactor =
      cameraMode === 'chase'
        ? 0.55
        : cameraMode === 'follow' || isOverviewMode || isOverheadMode
          ? 0.05
          : cameraMode === 'orbit'
            ? 0.35
            : 0.14;
    const orbitYaw =
      cameraMode === 'orbit' ? Math.sin(sample.progress * Math.PI * 2) * 0.32 : 0;
    const yawRad =
      (headingRad * yawFactor * openingU + orbitYaw) * (1 - recapPullT);
    const cosY = Math.cos(yawRad);
    const sinY = Math.sin(yawRad);
    const cosLat = Math.max(0.25, Math.cos((focusLat * Math.PI) / 180));
    const focalPx = minDim * 1.18;
    const camDist = viewSpanDeg * 0.92;

    const mapZoom = sample.isTeaserFrame
      ? clamp(Math.log2(360 / Math.max(4, legSpanDeg)) + 0.9, 3.8, 12)
      : clamp(Math.log2(360 / Math.max(2.5, viewSpanDeg)) + 0.95, 2.2, 14);

    const minDimRef = minDim;
    const altLiftFor = (altM: number) =>
      (altM / 120_000) * minDimRef * 0.055;
    const analyticalFlyover = (p: Point, altM = 0): ProjectedPoint => {
      let dLng = p[0] - focusLng;
      if (dLng > 180) dLng -= 360;
      if (dLng < -180) dLng += 360;
      const dx = dLng * cosLat;
      const dy = p[1] - focusLat;
      const dz = (altM + (p[2] ?? 0)) / 111_320;

      const rx = dx * cosY - dy * sinY;
      const ry = dx * sinY + dy * cosY;

      const camY = -Math.cos(pitchRad) * camDist;
      const camZ = Math.sin(pitchRad) * camDist;

      const relX = rx;
      const relY = ry - camY;
      const relZ = dz - camZ;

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
        y: height * 0.53 - up * scale,
        visible: true,
        depth: forward,
      };
    };

    return {
      mode: 'flyover',
      vehicleScalePx: Math.max(18, minDim * 0.055) * settings.vehicleScale,
      pitchDeg: 90 - pitchDeg,
      globeMix: 0,
      mapView: {
        centerLng: focusLng,
        centerLat: focusLat,
        zoom: mapZoom,
        pitch: clamp(90 - pitchDeg, 15, 60),
        bearing: -(yawRad * 180) / Math.PI,
      },
      project: (p: Point, altM = 0) => {
        if (opts?.projectGround) {
          const g = opts.projectGround(p);
          if (g && Number.isFinite(g.x) && Number.isFinite(g.y)) {
            return { x: g.x, y: g.y - altLiftFor(altM), visible: true };
          }
        }
        return analyticalFlyover(p, altM);
      },
    };
  }

  // Flat Web Mercator with smooth tracking + overview pullback
  const minX = mercatorX(allBounds[0]);
  const maxX = mercatorX(allBounds[2]);
  const minY = mercatorY(allBounds[3]);
  const maxY = mercatorY(allBounds[1]);

  const spanX = Math.max(0.002, maxX - minX);
  const spanY = Math.max(0.002, maxY - minY);
  const hasBottomStrip = settings.recap.enabled && settings.recap.layout === 'bottom-strip';
  const padFactor = hasBottomStrip ? 1.38 : 1.22;
  const zoomAdjust = Math.pow(2, settings.distanceStep * 0.22);

  const overviewScaleFit = Math.min(
    width / (spanX * padFactor),
    height / (spanY * padFactor),
  );
  const overviewCenterX = (minX + maxX) * 0.5;
  const overviewCenterY = (minY + maxY) * 0.5 + (hasBottomStrip ? spanY * 0.09 : 0);

  const isTrackerCamera =
    cameraMode === 'follow' ||
    cameraMode === 'chase' ||
    cameraMode === 'orbit' ||
    cameraMode === 'overhead' ||
    presetId === 'dark-tracker' ||
    settings.distanceStep > 0;

  let centerX = overviewCenterX;
  let centerY = overviewCenterY;
  let scaleFit =
    overviewScaleFit *
    (settings.distanceStep !== 0 ? 1 + (zoomAdjust - 1) * openingU : 1);

  if (isTrackerCamera && cameraMode !== 'overview' && plan.stops.length > 0) {
    // Target zoom based on current leg distance so city/road geography stays sharp
    const refDistKm =
      sample.activeLegIndex !== null && plan.compiledLegs[sample.activeLegIndex]
        ? plan.compiledLegs[sample.activeLegIndex]!.totalDistanceM / 1000
        : plan.totalDistanceM / 1000;
    const autoTrackZoom =
      presetId === 'dark-tracker'
        ? clamp(7.9 - Math.log10(1 + Math.max(5, refDistKm)) * 0.52, 5.4, 8.8)
        : clamp(7.4 - Math.log10(1 + Math.max(5, refDistKm)) * 0.72, 4.4, 9.2);
    const desiredTrackZoom =
      sample.isTeaserFrame
        ? clamp(autoTrackZoom + 0.75, 5.8, 10.5)
        : clamp(autoTrackZoom + settings.distanceStep * 0.35, 3.6, 12.0);
    const trackScaleFit = 512 * Math.pow(2, desiredTrackZoom);

    const stop0 = plan.stops[0]!.point;
    const stop0X = mercatorX(stop0[0]);
    const stop0Y = mercatorY(stop0[1]);

    const vehX = mercatorX(
      sample.vehiclePoint[0] * 0.78 + lookAheadSample.vehiclePoint[0] * 0.22,
    );
    const vehY = mercatorY(
      sample.vehiclePoint[1] * 0.78 + lookAheadSample.vehiclePoint[1] * 0.22,
    );

    const recapPullT = sample.recapActive
      ? smoothstep(0.0, 0.36, sample.recapProgress)
      : 0;

    if (sample.isTeaserFrame) {
      centerX = vehX;
      centerY = vehY + 0.0018;
      scaleFit = Math.max(overviewScaleFit, trackScaleFit);
    } else if (sample.timeMs <= openingEnd) {
      // Smoothly glide from wider regional view toward departure stop
      const startScale = overviewScaleFit * 1.15;
      const enterScale = Math.max(overviewScaleFit * 1.4, trackScaleFit * 0.94);
      const easeIn = smoothstep(0.06, 0.96, openingU);
      centerX = overviewCenterX + (stop0X - overviewCenterX) * easeIn;
      centerY = overviewCenterY + (stop0Y - overviewCenterY) * easeIn;
      scaleFit = startScale + (enterScale - startScale) * easeIn;
    } else {
      const activeScale = Math.max(overviewScaleFit * 1.25, trackScaleFit);
      centerX = vehX + (overviewCenterX - vehX) * recapPullT;
      centerY = vehY + (overviewCenterY - vehY) * recapPullT;
      scaleFit = activeScale + (overviewScaleFit - activeScale) * recapPullT;
    }
  } else {
    const zoomFollow = settings.distanceStep > 0 ? openingU * Math.min(1, settings.distanceStep / 4) : 0;
    const vehX = mercatorX(sample.vehiclePoint[0]);
    const vehY = mercatorY(sample.vehiclePoint[1]);
    centerX = overviewCenterX + (vehX - overviewCenterX) * zoomFollow;
    centerY = overviewCenterY + (vehY - overviewCenterY) * zoomFollow;
  }

  return {
    mode: 'flat',
    vehicleScalePx:
      Math.max(15, minDim * (presetId === 'dark-tracker' ? 0.105 : 0.048)) *
      settings.vehicleScale,
    pitchDeg: presetId === 'dark-tracker' ? 76 : 90,
    mapView: {
      centerLng: centerX * 360 - 180,
      centerLat: invMercatorLat(centerY),
      zoom: clamp(Math.log2(Math.max(256, scaleFit) / 512), 0.5, 16),
      pitch: 0,
      bearing: 0,
    },
    project: (p: Point, altM = 0) => {
      let rawX = mercatorX(p[0]);
      if (rawX - centerX > 0.5) rawX -= 1;
      if (rawX - centerX < -0.5) rawX += 1;
      const rawY = mercatorY(p[1]);
      // Subtle isometric height lift for elevated aircraft in oblique views
      const altLiftPx = (altM / 120_000) * Math.min(width, height) * 0.04;
      const gProj = opts?.projectGround?.(p);
      if (gProj && Number.isFinite(gProj.x) && Number.isFinite(gProj.y)) {
        return { x: gProj.x, y: gProj.y - altLiftPx, visible: true };
      }
      return {
        x: width * 0.5 + (rawX - centerX) * scaleFit,
        y: height * 0.5 + (rawY - centerY) * scaleFit - altLiftPx,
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
  if (transparentBasemap && !style.chromakey && cam.mode !== 'globe') {
    ctx.clearRect(0, 0, width, height);
    if (settings.highlight > 0 && sample.highlightedCountries.length > 0) {
      drawCountriesHighlightOverlay(ctx, cam, sample, settings);
    }
    return;
  }
  if (basemapImage && !style.chromakey && cam.mode !== 'globe') {
    ctx.drawImage(basemapImage, 0, 0, width, height);
    if (settings.highlight > 0 && sample.highlightedCountries.length > 0) {
      drawCountriesHighlightOverlay(ctx, cam, sample, settings);
    }
    return;
  }

  // 1. Ocean / Sky background
  if (cam.mode === 'flyover') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, style.dark ? '#0B1220' : '#8AC4EC');
    grad.addColorStop(0.28, style.ocean);
    grad.addColorStop(1, style.ocean);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = style.ocean;
  }
  ctx.fillRect(0, 0, width, height);

  if (cam.mode === 'globe') {
    // Space backdrop & physically motivated atmospheric Rayleigh glow
    ctx.fillStyle = style.dark ? '#0B0D12' : '#DCE9F5';
    ctx.fillRect(0, 0, width, height);
    const minDim = Math.min(width, height);
    const zoomFactor = Math.pow(2, settings.distanceStep * 0.25);
    const r = cam.globeRadiusPx ?? minDim * 0.37 * clamp(zoomFactor, 0.55, 2.6);
    const gx = cam.globeCenter?.x ?? width * 0.5;
    const gy = cam.globeCenter?.y ?? height * 0.5;

    // Subtle outer atmospheric scattering limb halo
    if (r < Math.max(width, height) * 1.45) {
      const atmoOuter = ctx.createRadialGradient(gx, gy, r * 0.94, gx, gy, r * 1.13);
      atmoOuter.addColorStop(0, style.dark ? 'rgba(96, 165, 250, 0.32)' : 'rgba(59, 130, 246, 0.24)');
      atmoOuter.addColorStop(0.55, style.dark ? 'rgba(56, 189, 248, 0.10)' : 'rgba(147, 197, 253, 0.08)');
      atmoOuter.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = atmoOuter;
      ctx.beginPath();
      ctx.arc(gx, gy, r * 1.13, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(gx, gy, r, 0, Math.PI * 2);
    ctx.fillStyle = style.ocean;
    ctx.fill();
    ctx.clip();

    if (basemapImage && !style.chromakey) {
      ctx.drawImage(basemapImage, 0, 0, width, height);
    } else if (transparentBasemap && !style.chromakey) {
      // Allow underlying WebGL globe layer inside sphere if needed
      ctx.clearRect(gx - r, gy - r, r * 2, r * 2);
    } else {
      drawCountriesLayer(ctx, style, cam, sample, settings);
    }

    // Sunlight terminator + inner Fresnel atmospheric limb glow
    const sunGrad = ctx.createRadialGradient(
      gx - r * 0.34,
      gy - r * 0.28,
      r * 0.08,
      gx + r * 0.1,
      gy + r * 0.1,
      r * 1.05,
    );
    sunGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    sunGrad.addColorStop(0.62, 'rgba(0, 0, 0, 0)');
    sunGrad.addColorStop(0.92, 'rgba(5, 10, 20, 0.32)');
    sunGrad.addColorStop(1, 'rgba(96, 165, 250, 0.30)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(Math.max(0, gx - r), Math.max(0, gy - r), r * 2, r * 2);
    ctx.restore();

    if (r < Math.max(width, height) * 1.45) {
      ctx.beginPath();
      ctx.arc(gx, gy, r, 0, Math.PI * 2);
      ctx.strokeStyle = style.dark ? 'rgba(147, 197, 253, 0.38)' : style.border;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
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
  trailStyle: Settings['trailStyle'] = 'solid',
  elevatedPeakAltM = 0,
  endFraction = 1,
  routeCategory: 'air' | 'rail' | 'road' | 'marine' = 'air',
) {
  if (path.length < 2) return;
  const segments =
    cam.mode === 'flat' ? splitAtDateLine(path) : [unwrapLongitudes(path)];

  const drawPass = (
    stroke: string,
    w: number,
    dashPattern: number[],
    shadowBlurPx: number,
    shadowColor: string,
    useAltArc: boolean,
  ) => {
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(dashPattern);
    if (shadowBlurPx > 0) {
      ctx.shadowBlur = shadowBlurPx;
      ctx.shadowColor = shadowColor;
    }

    for (const seg of segments) {
      if (seg.length < 2) continue;
      ctx.beginPath();
      let started = false;
      const nPts = seg.length - 1;
      for (let i = 0; i < seg.length; i++) {
        const pt = seg[i]!;
        const arcU = (i / Math.max(1, nPts)) * endFraction;
        const alt = useAltArc
          ? elevatedPeakAltM > 0
            ? elevatedPeakAltM * (0.12 + 0.88 * Math.sin(Math.PI * Math.pow(arcU, 0.85)))
            : cam.mode === 'globe'
              ? 35000
              : 0
          : 0;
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
  };

  if (trailStyle === 'cyan-glow') {
    drawPass('rgba(255, 255, 255, 0.22)', Math.max(1, widthPx * 0.55), [], 0, 'transparent', false);
    drawPass('rgba(34, 211, 238, 0.42)', widthPx * 2.1, [], 14, 'rgba(34, 211, 238, 0.78)', true);
    drawPass('#ECFEFF', Math.max(1.6, widthPx * 0.85), [], 4, '#67E8F9', true);
    return;
  }

  if (trailStyle === 'red-dashes' || (dashed && color.toUpperCase() === '#EF4444')) {
    const dash = [Math.max(4, widthPx * 2.8), Math.max(3, widthPx * 2.3)];
    drawPass('rgba(255, 225, 225, 0.25)', widthPx * 1.45, dash, 0, 'transparent', true);
    drawPass(color, widthPx * 1.05, dash, 0, 'transparent', true);
    return;
  }

  if (routeCategory === 'rail') {
    // Realistic railway sleeper casing + bright track line
    drawPass('rgba(15, 23, 42, 0.5)', widthPx * 2.1, [], 0, 'transparent', false);
    drawPass('rgba(255, 255, 255, 0.75)', widthPx * 1.5, [2, Math.max(4, widthPx * 2.2)], 0, 'transparent', false);
    drawPass(color, Math.max(1.8, widthPx * 0.9), [], 0, 'transparent', false);
    return;
  }

  if (routeCategory === 'road') {
    // Realistic road corridor with crisp dark outline casing + bright route ribbon
    drawPass('rgba(15, 23, 42, 0.36)', widthPx * 1.9, [], 0, 'transparent', false);
    drawPass(color, widthPx * 1.08, dashed ? [widthPx * 2.5, widthPx * 2] : [], 3, 'rgba(255,255,255,0.35)', false);
    return;
  }

  const dash = dashed ? [widthPx * 2.5, widthPx * 2] : [];
  drawPass(color, widthPx, dash, 0, 'transparent', true);
}

function drawVehicleAndAvatars(
  ctx: CanvasRenderingContext2D,
  sample: TimelineSample,
  cam: CameraProjection,
  settings: Settings,
  mediaSources?: DecodedMediaMap,
) {
  if (!sample.vehicleVisible) return;
  const airAlt =
    cam.mode === 'globe'
      ? Math.max(60000, sample.vehicleAltitudeM)
      : sample.vehicleAltitudeM;
  const proj = cam.project(sample.vehiclePoint, airAlt);
  if (!proj.visible) return;

  const model = getVehicleModel(sample.modelId);
  const size = cam.vehicleScalePx;
  const shadowStrength = settings.shadowStrength ?? 0.72;
  const groundProj = cam.project(sample.vehiclePoint, 0);

  ctx.save();

  // Realistic altitude-dependent ground-projected shadow
  if (!model.isBlank && model.id !== 'dot' && shadowStrength > 0.02 && groundProj.visible) {
    const altFrac = clamp(sample.vehicleAltitudeM / 110_000, 0, 1);
    const angleRad = ((sample.vehicleHeadingDeg - 90) * Math.PI) / 180;
    const sunShiftX = (6 + 18 * altFrac) * (size / 42);
    const sunShiftY = (10 + 22 * altFrac) * (size / 42);
    ctx.save();
    ctx.translate(groundProj.x + sunShiftX, groundProj.y + sunShiftY);
    ctx.rotate(angleRad);
    ctx.globalAlpha = shadowStrength * (0.38 - 0.14 * altFrac);
    ctx.fillStyle = '#030712';
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.48, size * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    if (isAirVehicleModel(model.id)) {
      ctx.beginPath();
      ctx.ellipse(-size * 0.06, 0, size * 0.14, size * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.translate(proj.x, proj.y);

  // Draw real 3D PBR GLB vehicle sprite via Three.js WebGL (identical in Preview & Export!)
  if (!model.isBlank) {
    const spriteCanvas = renderVehicleSprite3D({
      modelId: sample.modelId,
      colorOverride: settings.vehicleColor,
      headingDeg: sample.vehicleHeadingDeg,
      rollDeg: sample.vehicleRollDeg,
      pitchDeg: sample.vehiclePitchDeg,
      cameraPitchDeg: cam.pitchDeg ?? 80,
    });

    if (spriteCanvas) {
      const spriteDrawSize = size * 1.65;
      ctx.drawImage(
        spriteCanvas,
        -spriteDrawSize / 2,
        -spriteDrawSize / 2,
        spriteDrawSize,
        spriteDrawSize,
      );
    } else {
      // Deterministic Canvas2D shaded fallback for headless Node Vitest runs without WebGL
      ctx.save();
      const angleRad = ((sample.vehicleHeadingDeg - 90) * Math.PI) / 180;
      if (model.id !== 'dot') {
        ctx.rotate(angleRad);
      }
      const bankScale = clamp(Math.cos((sample.vehicleRollDeg * Math.PI) / 180), 0.72, 1);
      ctx.scale(1, bankScale);

      const primary = settings.vehicleColor || model.primaryColor;
      if (model.id === 'dot') {
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.38, 0, Math.PI * 2);
        ctx.fillStyle = primary;
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = model.accentColor;
        ctx.stroke();
      } else if (isAirVehicleModel(model.id)) {
        ctx.beginPath();
        ctx.moveTo(size * 0.58, 0);
        ctx.lineTo(size * 0.12, -size * 0.12);
        ctx.lineTo(-size * 0.18, -size * 0.56);
        ctx.lineTo(-size * 0.32, -size * 0.56);
        ctx.lineTo(-size * 0.14, -size * 0.1);
        ctx.lineTo(-size * 0.46, -size * 0.08);
        ctx.lineTo(-size * 0.58, -size * 0.24);
        ctx.lineTo(-size * 0.64, -size * 0.24);
        ctx.lineTo(-size * 0.54, 0);
        ctx.lineTo(-size * 0.64, size * 0.24);
        ctx.lineTo(-size * 0.58, size * 0.24);
        ctx.lineTo(-size * 0.46, size * 0.08);
        ctx.lineTo(-size * 0.14, size * 0.1);
        ctx.lineTo(-size * 0.32, size * 0.56);
        ctx.lineTo(-size * 0.18, size * 0.56);
        ctx.lineTo(size * 0.12, size * 0.12);
        ctx.closePath();
        ctx.fillStyle = primary;
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = model.accentColor;
        ctx.stroke();
      } else {
        drawRoundedRect(ctx, -size * 0.48, -size * 0.25, size * 0.96, size * 0.5, size * 0.16);
        ctx.fillStyle = primary;
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }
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

  // Draw labels with smart 4-direction stagger collision avoidance
  const chipTheme = settings.chipTheme ?? 'auto';
  const useDarkChip = chipTheme === 'dark' || (chipTheme === 'auto' && style.dark);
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
      const tw = ctx.measureText(text).width + 18;
      const th = 25;

      // Try candidate offsets around the pin so nearby hubs (e.g. Bengaluru & Chennai) never collide
      const candidates = [
        { x: proj.x - tw / 2, y: proj.y - 36 },
        { x: proj.x + 12, y: proj.y - 12 },
        { x: proj.x - tw / 2, y: proj.y + 14 },
        { x: proj.x - tw - 12, y: proj.y - 12 },
      ];
      let chosen: { x: number; y: number } | null = null;
      for (const c of candidates) {
        const bx = clamp(c.x, 8, Math.max(8, width - tw - 8));
        const by = clamp(c.y, 8, Math.max(8, height - th - 8));
        if (!overlaps({ x: bx, y: by, w: tw, h: th })) {
          chosen = { x: bx, y: by };
          occupiedBoxes.push({ x: bx, y: by, w: tw, h: th });
          break;
        }
      }
      if (!chosen) continue;

      drawRoundedRect(ctx, chosen.x, chosen.y, tw, th, 8);
      ctx.fillStyle = useDarkChip
        ? 'rgba(20, 24, 32, 0.86)'
        : 'rgba(241, 245, 249, 0.94)';
      ctx.fill();
      ctx.strokeStyle = useDarkChip ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = useDarkChip ? '#F8FAFC' : '#0F172A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, chosen.x + tw / 2, chosen.y + th / 2);
    }

    // Arrival delta sub-label (+2063 km) matching Reference A
    if (
      settings.badgeStyle === 'arrival-delta' &&
      !sample.isTeaserFrame &&
      plan.stops.length >= 2 &&
      sample.passedStopIndices.includes(plan.stops.length - 1) &&
      (!sample.recapActive || sample.recapProgress < 0.25)
    ) {
      const destStop = plan.stops[plan.stops.length - 1]!;
      const dp = cam.project(destStop.point, 0);
      if (dp.visible) {
        const val =
          settings.units === 'mi'
            ? `${Math.round(plan.totalDistanceM / 1609.344)} mi`
            : `${Math.round(plan.totalDistanceM / 1000)} km`;
        const deltaText = `+${val}`;
        ctx.font = '700 12px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillText(deltaText, dp.x + 1, dp.y + 19);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(deltaText, dp.x, dp.y + 18);
      }
    }

    // Country anchor badge during initial globe establishment on satellite-flyover
    if (
      settings.presetId === 'satellite-flyover' &&
      sample.activeShot.kind === 'opening' &&
      !sample.isTeaserFrame &&
      plan.stops[0]?.country
    ) {
      const opU =
        (sample.timeMs - sample.activeShot.startMs) /
        Math.max(1, sample.activeShot.endMs - sample.activeShot.startMs);
      if (opU > 0.15 && opU < 0.92) {
        const s0 = plan.stops[0]!;
        const sp = cam.project(s0.point, 35000);
        if (sp.visible) {
          const cText = `${s0.iso2 ? iso2ToFlagEmoji(s0.iso2) + ' ' : ''}${s0.country}`;
          const cw = ctx.measureText(cText).width + 18;
          const cx = clamp(sp.x - cw / 2, 12, width - cw - 12);
          const cy = clamp(sp.y + 58, 12, height - 42);
          ctx.globalAlpha = clamp(1 - Math.max(0, (opU - 0.72) / 0.2), 0, 1);
          drawRoundedRect(ctx, cx, cy, cw, 24, 8);
          ctx.fillStyle = 'rgba(20, 24, 32, 0.86)';
          ctx.fill();
          ctx.fillStyle = '#F8FAFC';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cText, cx + cw / 2, cy + 12);
          ctx.globalAlpha = 1;
        }
      }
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
  cam: CameraProjection,
  style: MapStylePreset,
  width: number,
  height: number,
) {
  const { settings } = plan;
  const safeX = Math.round(width * 0.04);
  const safeY = Math.round(height * 0.05);
  const badgeStyle = settings.badgeStyle ?? 'none';

  // Tracked red KM pill (Reference B dark-tracker)
  if (badgeStyle === 'red-pill' && settings.units !== 'off') {
    const showPill =
      sample.isTeaserFrame ||
      (sample.activeShot.kind !== 'opening' &&
        (!sample.recapActive || sample.recapProgress < 0.08));
    if (showPill) {
      const proj = cam.project(sample.vehiclePoint, 0);
      if (proj.visible) {
        const kmVal = Math.round(
          settings.units === 'mi'
            ? sample.distanceTravelledM / 1609.344
            : sample.distanceTravelledM / 1000,
        );
        const unitStr = settings.units === 'mi' ? 'MI' : 'KM';
        const pillText = `${kmVal} ${unitStr}`;
        ctx.save();
        ctx.font = '800 12px Inter, system-ui, sans-serif';
        const pw = ctx.measureText(pillText).width + 18;
        const ph = 24;
        const px = clamp(proj.x - pw / 2, 10, width - pw - 10);
        const py = clamp(proj.y + cam.vehicleScalePx * 0.72, 10, height - ph - 12);
        const fade = sample.recapActive ? clamp(1 - sample.recapProgress / 0.08, 0, 1) : 1;
        ctx.globalAlpha = fade;
        drawRoundedRect(ctx, px, py, pw, ph, 12);
        ctx.fillStyle = '#EF4444';
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pillText, px + pw / 2, py + ph / 2);
        ctx.restore();
      }
    }
  } else if (badgeStyle === 'none' && settings.units !== 'off') {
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
  renderMediaOverlaysWithTransitions(
    ctx,
    plan,
    sample.activeMedia,
    cam,
    width,
    height,
    mediaSources,
  );
}

function formatSpaceThousands(n: number): string {
  const s = String(Math.round(n));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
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
  const distValNum =
    units === 'mi'
      ? sample.recapDisplayDistanceM / 1609.344
      : sample.recapDisplayDistanceM / 1000;
  const tripUnitLabel = plan.compiledLegs.every((l) => isAirVehicleModel(l.modelId))
    ? 'FLIGHTS'
    : 'TRIPS';

  if (recap.layout === 'bottom-strip') {
    const enterT = smoothstep(0.05, 0.22, sample.recapProgress);
    if (enterT <= 0.01) return;
    const barW = Math.min(width * 0.82, 480);
    const barH = 66;
    const bx = (width - barW) / 2;
    const by = height - barH - Math.round(height * 0.045) + (1 - enterT) * 24;

    ctx.save();
    ctx.globalAlpha = enterT;
    drawRoundedRect(ctx, bx, by, barW, barH, 12);
    ctx.fillStyle = 'rgba(18, 22, 29, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const cols = [
      { value: String(sample.recapStats.places), label: 'PLACES' },
      { value: String(sample.recapStats.trips), label: tripUnitLabel },
      { value: String(sample.recapStats.countries), label: 'COUNTRIES' },
      {
        value: formatSpaceThousands(distValNum),
        label: units === 'mi' ? 'MI' : 'KM',
      },
    ];
    const cellW = barW / 4;
    cols.forEach((col, idx) => {
      const cx = bx + idx * cellW + cellW / 2;
      if (idx > 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.beginPath();
        ctx.moveTo(bx + idx * cellW, by + 14);
        ctx.lineTo(bx + idx * cellW, by + barH - 14);
        ctx.stroke();
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 21px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(col.value, cx, by + 26);

      ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.font = '600 9.5px Inter, system-ui, sans-serif';
      ctx.fillText(col.label, cx, by + 48);
    });
    ctx.restore();
    return;
  }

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
                ? `${Math.round(sample.recapDisplayDistanceM / 1000)} km`
                : formatDistance(sample.recapDisplayDistanceM, units),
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
    if (plan.settings.presetId && plan.settings.presetId !== 'classic') {
      const brand = 'AtlasCut';
      ctx.font = '700 13px Inter, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(brand, width - safeX, height - safeY);
    } else {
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
    projectGround: opts.projectGround,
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
  const trailStyle =
    project.settings.trailStyle ?? (project.settings.dashed ? 'dashed' : 'solid');
  const classifyRouteCat = (mId: string): 'air' | 'rail' | 'road' | 'marine' => {
    if (isAirVehicleModel(mId)) return 'air';
    if (isMarineVehicleModel(mId)) return 'marine';
    if (mId === 'train' || mId === 'fast-train' || mId === 'metro') return 'rail';
    return 'road';
  };
  let completedDistM = 0;
  for (let li = 0; li < sample.completedLegPaths.length; li++) {
    const legMeta = plan.compiledLegs[li];
    completedDistM += legMeta?.totalDistanceM ?? 0;
    const peakAlt =
      legMeta && isAirVehicleModel(legMeta.modelId)
        ? clamp((legMeta.totalDistanceM / 1000) * 65, 18_000, 130_000)
        : 0;
    drawRoutePolyline(
      ctx,
      sample.completedLegPaths[li]!,
      cam,
      project.settings.lineColor,
      lineWidthPx,
      project.settings.dashed,
      trailStyle,
      peakAlt,
      1,
      legMeta ? classifyRouteCat(legMeta.modelId) : 'air',
    );
  }
  if (sample.activeLegPartialPath.length >= 2) {
    const activeLeg =
      sample.activeLegIndex !== null ? plan.compiledLegs[sample.activeLegIndex] : undefined;
    const peakAlt =
      activeLeg && isAirVehicleModel(activeLeg.modelId)
        ? clamp((activeLeg.totalDistanceM / 1000) * 65, 18_000, 130_000)
        : 0;
    const activeLegTravelledM = Math.max(0, sample.distanceTravelledM - completedDistM);
    const endFrac =
      activeLeg && activeLeg.totalDistanceM > 0
        ? clamp(activeLegTravelledM / activeLeg.totalDistanceM, 0, 1)
        : 1;
    drawRoutePolyline(
      ctx,
      sample.activeLegPartialPath,
      cam,
      project.settings.lineColor,
      lineWidthPx,
      project.settings.dashed,
      trailStyle,
      peakAlt,
      endFrac,
      activeLeg ? classifyRouteCat(activeLeg.modelId) : 'air',
    );
  }

  // 4. Vehicle model + avatars + weather
  drawVehicleAndAvatars(ctx, sample, cam, project.settings, opts.mediaSources);
  if (isMovie) {
    drawWeatherParticles(ctx, sample, width, height, opts.reducedMotion);
  }

  // 5. Stops, flags, labels, and signs
  drawStopsAndLabels(ctx, plan, sample, cam, style, width, height, !isMovie);
  drawSigns(ctx, sample, cam, project.settings.signScale, opts.mediaSources, !isMovie);

  if (isMovie) {
    // 6. HUD (distance & elevation)
    drawHud(ctx, plan, sample, cam, style, width, height);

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
