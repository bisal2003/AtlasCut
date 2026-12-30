import type {
  Leg,
  Media,
  Point,
  Project,
  Settings,
  Sign,
  Stop,
  Visibility,
  WeatherKind,
} from '@travel-studio/project';
import {
  buildCurvedFlightArc,
  buildWindingLandPath,
  computeBounds,
  cumulativeDistancesM,
  haversineDistanceM,
  samplePathAtFraction,
  smoothPathCorners,
  unwrapLongitudes,
} from '@travel-studio/geo';

export type ShotKind = 'intro' | 'opening' | 'hold' | 'leg' | 'outro' | 'recap';

export type CinematicPhase =
  | 'teaser'
  | 'establish'
  | 'departure'
  | 'tracking'
  | 'turn'
  | 'arrival'
  | 'pullback'
  | 'recap-hold';

export interface CompiledLeg {
  id: string;
  index: number;
  fromStopId: string;
  toStopId: string;
  kind: Leg['kind'];
  sampledPath: Point[];
  cumulativeD: number[];
  totalDistanceM: number;
  baseDurationMs: number;
  clipMinDurationMs: number;
  actualDurationMs: number;
  modelId: string;
  avatarIds: string[];
  weather: WeatherKind;
}

export interface CompiledShot {
  id: string;
  kind: ShotKind;
  startMs: number;
  endMs: number;
  stopIndex?: number;
  legIndex?: number;
}

export interface StopEvent {
  stopIndex: number;
  stop: Stop;
  arrivalMs: number;
  departureMs: number;
  cumulativeDistanceM: number;
}

export interface SignEvent {
  sign: Sign;
  triggerMs: number;
  holdEndMs: number;
}

export interface ElevationSample {
  distanceM: number;
  elevationM: number | null;
}

export interface TimelinePlan {
  projectId: string;
  revision: number;
  settings: Settings;
  stops: Stop[];
  compiledLegs: CompiledLeg[];
  shots: CompiledShot[];
  stopEvents: StopEvent[];
  signEvents: SignEvent[];
  totalDurationMs: number;
  fixedDurationMs: number;
  baseTravelDurationMs: number;
  minDurationMs: number;
  maxDurationMs: number;
  totalDistanceM: number;
  distinctCountries: number;
  allBounds: [number, number, number, number];
  hasElevationSamples: boolean;
  elevationProfile: ElevationSample[];
  hasClipConstraints: boolean;
}

export interface ActiveMediaOverlay {
  media: Media;
  source: 'intro' | 'outro' | 'stop-hold' | 'stop-travel';
  stopIndex?: number;
  localTimeMs: number;
  durationMs: number;
  progress: number;
}

export interface TimelineSample {
  timeMs: number;
  progress: number;
  cinematicPhase: CinematicPhase;
  isTeaserFrame: boolean;
  activeShot: CompiledShot;
  activeLegIndex: number | null;
  activeStopIndex: number | null;
  vehiclePoint: Point;
  vehicleHeadingDeg: number;
  vehicleRollDeg: number;
  vehiclePitchDeg: number;
  vehicleAltitudeM: number;
  vehicleVisible: boolean;
  modelId: string;
  avatarIds: string[];
  weather: WeatherKind;
  completedLegPaths: Point[][];
  activeLegPartialPath: Point[];
  distanceTravelledM: number;
  totalDistanceM: number;
  currentElevationM: number | null;
  visibleStopIndices: number[];
  passedStopIndices: number[];
  passingStopIndices: number[];
  visibleFlagsStopIndices: number[];
  highlightedCountries: string[];
  highlightedRegions: string[];
  visibleSigns: Array<{ sign: Sign; active: boolean }>;
  activeMedia: ActiveMediaOverlay[];
  recapActive: boolean;
  recapProgress: number;
  recapDisplayDistanceM: number;
  recapStats: {
    places: number;
    trips: number;
    countries: number;
    distanceM: number;
  };
}

export const OPENING_MS = 800;
export const DEFAULT_STOP_HOLD_MS = 600;
export const PHOTO_DURATION_MS = 1800;
export const RECAP_MS = 2500;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerpAngleDeg(a: number, b: number, t: number): number {
  const diff = ((((b - a) % 360) + 540) % 360) - 180;
  return (a + diff * clamp(t, 0, 1) + 360) % 360;
}

function signedAngleDeltaDeg(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

export function isAirVehicleModel(modelId: string): boolean {
  return (
    modelId === 'airliner' ||
    modelId === 'airplane' ||
    modelId === 'private-jet' ||
    modelId === 'learjet' ||
    modelId === 'helicopter' ||
    modelId === 'rescue-heli'
  );
}

export function isMarineVehicleModel(modelId: string): boolean {
  return (
    modelId === 'cruise-ship' ||
    modelId === 'ferry' ||
    modelId === 'sailboat' ||
    modelId === 'speedboat'
  );
}

/**
 * Leg easing from TravelStudio.md section 7.5:
 * u = 0.75*x + 0.25*x^2*(3 - 2*x)
 */
export function easeLegProgress(x: number): number {
  const cx = clamp(x, 0, 1);
  return 0.75 * cx + 0.25 * cx * cx * (3 - 2 * cx);
}

/**
 * Monotonic inversion of easeLegProgress via bisection.
 */
export function invertLegEasing(u: number): number {
  const cu = clamp(u, 0, 1);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) * 0.5;
    if (easeLegProgress(mid) < cu) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

export function mediaDurationMs(m: Media): number {
  if (m.kind === 'photo') {
    const explicit = m.endMs - m.startMs;
    return explicit > 0 ? explicit : PHOTO_DURATION_MS;
  }
  return clamp(m.endMs - m.startMs, 100, 30_000);
}

export function legBaseDurationMs(
  distanceM: number,
  presetId: Settings['presetId'] = 'classic',
): number {
  const km = Math.max(0, distanceM / 1000);
  if (presetId === 'satellite-flyover') {
    const ms = 1050 + 425 * Math.log10(1 + km);
    return Math.round(clamp(ms, 1300, 4600));
  }
  if (presetId === 'dark-tracker') {
    const ms = 3000 + 115 * Math.sqrt(km);
    return Math.round(clamp(ms, 3200, 12500));
  }
  const sec = clamp(2 + 1.5 * Math.log10(1 + km), 2, 12);
  return Math.round(sec * 1000);
}

export function computeDurationBounds(
  fixedMs: number,
  legs: Array<{ baseDurationMs: number; clipMinDurationMs: number }>,
): { minDurationMs: number; maxDurationMs: number } {
  const evalAtSpeed = (speed: number) =>
    fixedMs +
    legs.reduce(
      (sum, l) => sum + Math.max(l.baseDurationMs / speed, l.clipMinDurationMs),
      0,
    );
  return {
    minDurationMs: Math.round(evalAtSpeed(4.0)),
    maxDurationMs: Math.round(evalAtSpeed(0.5)),
  };
}

/**
 * Solves for speed in [0.5, 4.0] given a desired total duration in ms,
 * accounting for clip minimum durations monotonically by bisection.
 */
export function solveSpeedForTargetDuration(
  plan: Pick<TimelinePlan, 'fixedDurationMs' | 'compiledLegs'>,
  desiredDurationMs: number,
): number | null {
  const { fixedDurationMs, compiledLegs } = plan;
  const { minDurationMs, maxDurationMs } = computeDurationBounds(
    fixedDurationMs,
    compiledLegs,
  );
  if (desiredDurationMs < minDurationMs - 10 || desiredDurationMs > maxDurationMs + 10) {
    return null;
  }
  if (compiledLegs.length === 0) return 1;

  const hasClips = compiledLegs.some((l) => l.clipMinDurationMs > 0);
  const baseSum = compiledLegs.reduce((s, l) => s + l.baseDurationMs, 0);
  if (!hasClips) {
    const travelBudget = Math.max(1, desiredDurationMs - fixedDurationMs);
    return Number(clamp(baseSum / travelBudget, 0.5, 4.0).toFixed(2));
  }

  let lo = 0.5;
  let hi = 4.0;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) * 0.5;
    const dur =
      fixedDurationMs +
      compiledLegs.reduce(
        (s, l) => s + Math.max(l.baseDurationMs / mid, l.clipMinDurationMs),
        0,
      );
    // Larger speed -> smaller duration
    if (dur > desiredDurationMs) lo = mid;
    else hi = mid;
  }
  return Number(clamp((lo + hi) * 0.5, 0.5, 4.0).toFixed(2));
}

export function compileProject(project: Project): TimelinePlan {
  const speed = clamp(project.settings.speed, 0.5, 4.0);
  const presetId = project.settings.presetId ?? 'classic';
  const stops = project.stops;
  const compiledLegs: CompiledLeg[] = [];
  const elevationProfile: ElevationSample[] = [];
  let hasElevationSamples = false;
  let runningDistanceM = 0;

  for (let i = 0; i < project.legs.length; i++) {
    const leg = project.legs[i]!;
    const fromStop = stops[i];
    const toStop = stops[i + 1];
    const rawPath =
      leg.kind === 'direct' && leg.path.length === 2
        ? isAirVehicleModel(leg.modelId)
          ? buildCurvedFlightArc(leg.path[0]!, leg.path[1]!, 64, 1)
          : isMarineVehicleModel(leg.modelId)
            ? buildCurvedFlightArc(leg.path[0]!, leg.path[1]!, 56, 1.35)
            : buildWindingLandPath(leg.path[0]!, leg.path[1]!, i, 56)
        : leg.path.length >= 2
          ? leg.kind === 'manual' && leg.path.length <= 16
            ? smoothPathCorners(leg.path, 2)
            : leg.path
          : fromStop && toStop
            ? buildWindingLandPath(fromStop.point, toStop.point, i, 56)
            : [];

    const cumulativeD = cumulativeDistancesM(rawPath);
    const totalDistanceM = cumulativeD[cumulativeD.length - 1] ?? 0;
    const baseDurationMs = legBaseDurationMs(totalDistanceM, presetId);

    // Check during-trip clips on the departure stop
    const travelClips =
      fromStop?.media.filter((m) => m.kind === 'video' && m.timing === 'travel') ?? [];
    const clipMinDurationMs = travelClips.reduce(
      (sum, c) => sum + mediaDurationMs(c),
      0,
    );
    const actualDurationMs = Math.round(
      Math.max(baseDurationMs / speed, clipMinDurationMs),
    );

    for (let j = 0; j < rawPath.length; j++) {
      const pt = rawPath[j]!;
      const elev = pt[2] !== undefined && Number.isFinite(pt[2]) ? pt[2] : null;
      if (elev !== null) hasElevationSamples = true;
      elevationProfile.push({
        distanceM: runningDistanceM + (cumulativeD[j] ?? 0),
        elevationM: elev,
      });
    }
    runningDistanceM += totalDistanceM;

    compiledLegs.push({
      id: leg.id,
      index: i,
      fromStopId: leg.from,
      toStopId: leg.to,
      kind: leg.kind,
      sampledPath: rawPath,
      cumulativeD,
      totalDistanceM,
      baseDurationMs,
      clipMinDurationMs,
      actualDurationMs,
      modelId: leg.modelId,
      avatarIds: leg.avatarIds,
      weather: leg.weather,
    });
  }

  const shots: CompiledShot[] = [];
  const stopEvents: StopEvent[] = [];
  let cursorMs = 0;
  let fixedDurationMs = 0;

  // Intro media
  if (project.intro.length > 0) {
    const introDur = project.intro.reduce((s, m) => s + mediaDurationMs(m), 0);
    shots.push({
      id: 'shot_intro',
      kind: 'intro',
      startMs: cursorMs,
      endMs: cursorMs + introDur,
    });
    cursorMs += introDur;
    fixedDurationMs += introDur;
  }

  // Opening fit (preset-aware establish phase)
  const openingDurMs =
    presetId === 'satellite-flyover'
      ? 1433
      : presetId === 'dark-tracker'
        ? 2500
        : OPENING_MS;

  if (stops.length > 0) {
    shots.push({
      id: 'shot_opening',
      kind: 'opening',
      startMs: cursorMs,
      endMs: cursorMs + openingDurMs,
    });
    cursorMs += openingDurMs;
    fixedDurationMs += openingDurMs;
  }

  // Stops and Legs
  let cumStopDistM = 0;
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i]!;
    const holdMedia = stop.media.filter((m) => m.timing === 'hold');
    const holdMediaMs = holdMedia.reduce((s, m) => s + mediaDurationMs(m), 0);
    const isFirst = i === 0;
    const isLast = i === stops.length - 1;
    const baseHoldMs =
      presetId === 'satellite-flyover'
        ? isFirst
          ? 300
          : 500
        : presetId === 'dark-tracker'
          ? isFirst
            ? 500
            : isLast
              ? 700
              : 1433
          : DEFAULT_STOP_HOLD_MS;
    const holdMs = Math.max(baseHoldMs, holdMediaMs);

    const arrivalMs = cursorMs;
    const departureMs = cursorMs + holdMs;
    shots.push({
      id: `shot_hold_${i}`,
      kind: 'hold',
      startMs: arrivalMs,
      endMs: departureMs,
      stopIndex: i,
    });
    stopEvents.push({
      stopIndex: i,
      stop,
      arrivalMs,
      departureMs,
      cumulativeDistanceM: cumStopDistM,
    });
    cursorMs = departureMs;
    fixedDurationMs += holdMs;

    const leg = compiledLegs[i];
    if (leg) {
      shots.push({
        id: `shot_leg_${i}`,
        kind: 'leg',
        startMs: cursorMs,
        endMs: cursorMs + leg.actualDurationMs,
        legIndex: i,
      });
      cursorMs += leg.actualDurationMs;
      cumStopDistM += leg.totalDistanceM;
    }
  }

  // Outro media
  if (project.outro.length > 0) {
    const outroDur = project.outro.reduce((s, m) => s + mediaDurationMs(m), 0);
    shots.push({
      id: 'shot_outro',
      kind: 'outro',
      startMs: cursorMs,
      endMs: cursorMs + outroDur,
    });
    cursorMs += outroDur;
    fixedDurationMs += outroDur;
  }

  // Recap
  const recapDurMs =
    presetId === 'satellite-flyover'
      ? 2970
      : presetId === 'dark-tracker'
        ? 5934
        : RECAP_MS;
  if (project.settings.recap.enabled && stops.length > 0) {
    shots.push({
      id: 'shot_recap',
      kind: 'recap',
      startMs: cursorMs,
      endMs: cursorMs + recapDurMs,
    });
    cursorMs += recapDurMs;
    fixedDurationMs += recapDurMs;
  }

  // Map signs to exact triggerMs
  const signEvents: SignEvent[] = project.signs.map((sign) => {
    if (sign.attachment) {
      const legShot = shots.find(
        (s) =>
          s.kind === 'leg' &&
          compiledLegs[s.legIndex ?? -1]?.id === sign.attachment?.legId,
      );
      if (legShot) {
        const x = invertLegEasing(sign.attachment.fraction);
        const triggerMs =
          legShot.startMs + x * (legShot.endMs - legShot.startMs);
        return { sign, triggerMs, holdEndMs: triggerMs };
      }
    }
    return { sign, triggerMs: 0, holdEndMs: 0 };
  });

  const allPts = [
    ...stops.map((s) => s.point),
    ...compiledLegs.flatMap((l) => l.sampledPath),
  ];
  const allBounds = computeBounds(unwrapLongitudes(allPts));
  const distinctCountries = new Set(
    stops.map((s) => s.iso2?.toUpperCase()).filter((c): c is string => Boolean(c && c !== 'XX')),
  ).size;
  const totalDistanceM = compiledLegs.reduce((s, l) => s + l.totalDistanceM, 0);
  const baseTravelDurationMs = compiledLegs.reduce(
    (s, l) => s + l.baseDurationMs,
    0,
  );
  const { minDurationMs, maxDurationMs } = computeDurationBounds(
    fixedDurationMs,
    compiledLegs,
  );

  return {
    projectId: project.id,
    revision: project.revision,
    settings: project.settings,
    stops,
    compiledLegs,
    shots,
    stopEvents,
    signEvents,
    totalDurationMs: cursorMs,
    fixedDurationMs,
    baseTravelDurationMs,
    minDurationMs,
    maxDurationMs,
    totalDistanceM,
    distinctCountries,
    allBounds,
    hasElevationSamples,
    elevationProfile,
    hasClipConstraints: compiledLegs.some((l) => l.clipMinDurationMs > 0),
  };
}

function collectSequentialMedia(
  list: Media[],
  source: ActiveMediaOverlay['source'],
  localMs: number,
  stopIndex?: number,
): ActiveMediaOverlay[] {
  let cursor = 0;
  for (const m of list) {
    const dur = mediaDurationMs(m);
    if (localMs >= cursor && localMs < cursor + dur) {
      const mLocal = localMs - cursor;
      return [
        {
          media: m,
          source,
          stopIndex,
          localTimeMs: mLocal,
          durationMs: dur,
          progress: clamp(mLocal / dur, 0, 1),
        },
      ];
    }
    cursor += dur;
  }
  return [];
}

function isVisibilityActive(
  vis: Visibility,
  timeMs: number,
  startMs: number,
  endMs: number,
  windowMs = 800,
): boolean {
  if (vis === 'always') return true;
  if (vis === 'passed') return timeMs >= startMs;
  // 'passing': ±800ms around event plus hold duration
  return timeMs >= startMs - windowMs && timeMs <= endMs + windowMs;
}

export function sampleTimeline(plan: TimelinePlan, rawTimeMs: number): TimelineSample {
  const totalMs = Math.max(0, plan.totalDurationMs);
  const timeMs = clamp(rawTimeMs, 0, totalMs);
  const fallbackPoint: Point = plan.stops[0]?.point ?? [0, 0];

  if (plan.shots.length === 0 || plan.stops.length === 0) {
    return {
      timeMs,
      progress: 0,
      cinematicPhase: 'establish',
      isTeaserFrame: false,
      activeShot: { id: 'empty', kind: 'opening', startMs: 0, endMs: 0 },
      activeLegIndex: null,
      activeStopIndex: null,
      vehiclePoint: fallbackPoint,
      vehicleHeadingDeg: 90,
      vehicleRollDeg: 0,
      vehiclePitchDeg: 0,
      vehicleAltitudeM: 0,
      vehicleVisible: false,
      modelId: 'car',
      avatarIds: [],
      weather: 'none',
      completedLegPaths: [],
      activeLegPartialPath: [],
      distanceTravelledM: 0,
      totalDistanceM: 0,
      currentElevationM: null,
      visibleStopIndices: [],
      passedStopIndices: [],
      passingStopIndices: [],
      visibleFlagsStopIndices: [],
      highlightedCountries: [],
      highlightedRegions: [],
      visibleSigns: [],
      activeMedia: [],
      recapActive: false,
      recapProgress: 0,
      recapDisplayDistanceM: 0,
      recapStats: {
        places: plan.stops.length,
        trips: plan.compiledLegs.length,
        countries: plan.distinctCountries,
        distanceM: 0,
      },
    };
  }

  // Deterministic frame-0 teaser snapshot when teaserFrame is enabled on flyover/dark presets
  const isTeaserFrame =
    Boolean(plan.settings.teaserFrame) &&
    rawTimeMs < 18 &&
    plan.compiledLegs.length > 0 &&
    plan.shots.every((s) => s.kind !== 'intro');
  if (isTeaserFrame) {
    const leg0 = plan.compiledLegs[0]!;
    const uTeaser = 0.48;
    const sampled = samplePathAtFraction(leg0.sampledPath, leg0.cumulativeD, uTeaser);
    const partial: Point[] = [];
    const targetM = uTeaser * leg0.totalDistanceM;
    for (let k = 0; k < leg0.sampledPath.length; k++) {
      if ((leg0.cumulativeD[k] ?? 0) <= targetM) partial.push(leg0.sampledPath[k]!);
      else break;
    }
    partial.push(sampled.point);
    const isAir = isAirVehicleModel(leg0.modelId);
    const cruiseAlt = isAir
      ? clamp((leg0.totalDistanceM / 1000) * 65, 18_000, 130_000)
      : 0;
    return {
      timeMs: 0,
      progress: 0,
      cinematicPhase: 'teaser',
      isTeaserFrame: true,
      activeShot: plan.shots[0]!,
      activeLegIndex: 0,
      activeStopIndex: null,
      vehiclePoint: sampled.point,
      vehicleHeadingDeg: sampled.headingDeg,
      vehicleRollDeg: 0,
      vehiclePitchDeg: 0,
      vehicleAltitudeM: cruiseAlt,
      vehicleVisible: true,
      modelId: leg0.modelId,
      avatarIds: leg0.avatarIds,
      weather: leg0.weather,
      completedLegPaths: [],
      activeLegPartialPath: partial,
      distanceTravelledM: sampled.distanceM,
      totalDistanceM: plan.totalDistanceM,
      currentElevationM:
        sampled.point[2] !== undefined && Number.isFinite(sampled.point[2])
          ? sampled.point[2]
          : null,
      visibleStopIndices: plan.stops.length >= 2 ? [0, 1] : [0],
      passedStopIndices: [0],
      passingStopIndices: [0],
      visibleFlagsStopIndices: plan.settings.flags ? [0, 1] : [],
      highlightedCountries: [],
      highlightedRegions: [],
      visibleSigns: [],
      activeMedia: [],
      recapActive: false,
      recapProgress: 0,
      recapDisplayDistanceM: sampled.distanceM,
      recapStats: {
        places: plan.stops.length,
        trips: plan.compiledLegs.length,
        countries: plan.distinctCountries,
        distanceM: plan.totalDistanceM,
      },
    };
  }

  // Half-open shot lookup with endpoint clamp
  let activeShot = plan.shots[plan.shots.length - 1]!;
  for (const shot of plan.shots) {
    if (timeMs >= shot.startMs && timeMs < shot.endMs) {
      activeShot = shot;
      break;
    }
  }

  const completedLegPaths: Point[][] = [];
  let activeLegPartialPath: Point[] = [];
  let activeLegIndex: number | null = null;
  let activeStopIndex: number | null = null;
  let vehiclePoint: Point = fallbackPoint;
  let vehicleHeadingDeg = 90;
  let vehicleRollDeg = 0;
  let vehiclePitchDeg = 0;
  let vehicleAltitudeM = 0;
  let vehicleVisible = false;
  let modelId = plan.compiledLegs[0]?.modelId ?? 'car';
  let avatarIds: string[] = plan.compiledLegs[0]?.avatarIds ?? [];
  let weather: WeatherKind = 'none';
  let distanceTravelledM = 0;
  let currentElevationM: number | null =
    fallbackPoint[2] !== undefined ? fallbackPoint[2] : null;
  const activeMedia: ActiveMediaOverlay[] = [];
  let cinematicPhase: CinematicPhase = 'establish';

  if (activeShot.kind === 'intro') {
    activeMedia.push(
      ...collectSequentialMedia(
        [], // filled below if intro exists; see plan
        'intro',
        timeMs - activeShot.startMs,
      ),
    );
  }

  // Determine exact spatial state
  for (const leg of plan.compiledLegs) {
    const legShot = plan.shots.find(
      (s) => s.kind === 'leg' && s.legIndex === leg.index,
    );
    if (!legShot) continue;
    if (timeMs >= legShot.endMs) {
      completedLegPaths.push(leg.sampledPath);
      distanceTravelledM += leg.totalDistanceM;
    } else if (timeMs >= legShot.startMs && timeMs < legShot.endMs) {
      activeLegIndex = leg.index;
      const x = (timeMs - legShot.startMs) / Math.max(1, legShot.endMs - legShot.startMs);
      const u = easeLegProgress(x);
      const sampled = samplePathAtFraction(leg.sampledPath, leg.cumulativeD, u);
      vehiclePoint = sampled.point;
      vehicleHeadingDeg = sampled.headingDeg;
      vehicleVisible = true;
      modelId = leg.modelId;
      avatarIds = leg.avatarIds;
      weather = leg.weather;
      distanceTravelledM += sampled.distanceM;
      currentElevationM =
        sampled.point[2] !== undefined && Number.isFinite(sampled.point[2])
          ? sampled.point[2]
          : null;

      // Compute continuous turn curvature for banking roll & climb/descent pitch
      const eps = 0.025;
      const sPrev = samplePathAtFraction(leg.sampledPath, leg.cumulativeD, clamp(u - eps, 0, 1));
      const sNext = samplePathAtFraction(leg.sampledPath, leg.cumulativeD, clamp(u + eps, 0, 1));
      const headingRate = signedAngleDeltaDeg(sPrev.headingDeg, sNext.headingDeg);
      const isAir = isAirVehicleModel(leg.modelId);
      vehicleRollDeg = isAir
        ? clamp(headingRate * 2.2, -28, 28)
        : clamp(headingRate * 0.45, -10, 10);

      if (isAir) {
        const cruiseAlt = clamp((leg.totalDistanceM / 1000) * 65, 18_000, 130_000);
        // Smooth parabolic-climb & landing altitude envelope
        const climbEnv = Math.sin(Math.PI * Math.pow(u, 0.85));
        vehicleAltitudeM = cruiseAlt * (0.12 + 0.88 * climbEnv);
        if (u < 0.2) {
          vehiclePitchDeg = 14 * Math.sin((u / 0.2) * Math.PI * 0.5);
        } else if (u > 0.8) {
          vehiclePitchDeg = -13 * Math.sin(((u - 0.8) / 0.2) * Math.PI * 0.5);
        } else {
          vehiclePitchDeg = 0;
        }
      } else {
        vehicleAltitudeM = 0;
        const ePrev = sPrev.point[2] ?? 0;
        const eNext = sNext.point[2] ?? 0;
        const stepDist = Math.max(50, leg.totalDistanceM * (eps * 2));
        vehiclePitchDeg = clamp(
          (Math.atan2(eNext - ePrev, stepDist) * 180) / Math.PI,
          -18,
          18,
        );
      }
      cinematicPhase =
        u < 0.16 ? 'departure' : u > 0.86 ? 'arrival' : 'tracking';

      // Build partial path up to sampled.point
      const targetM = u * leg.totalDistanceM;
      const partial: Point[] = [];
      for (let k = 0; k < leg.sampledPath.length; k++) {
        if ((leg.cumulativeD[k] ?? 0) <= targetM) {
          partial.push(leg.sampledPath[k]!);
        } else {
          break;
        }
      }
      const lastPartial = partial[partial.length - 1];
      if (
        !lastPartial ||
        haversineDistanceM(lastPartial, sampled.point) > 0.1
      ) {
        partial.push(sampled.point);
      }
      activeLegPartialPath = partial;

      // During-trip clips from departure stop
      const depStop = plan.stops[leg.index];
      if (depStop) {
        const travelClips = depStop.media.filter(
          (m) => m.kind === 'video' && m.timing === 'travel',
        );
        activeMedia.push(
          ...collectSequentialMedia(
            travelClips,
            'stop-travel',
            timeMs - legShot.startMs,
            leg.index,
          ),
        );
      }
      break;
    }
  }

  if (activeShot.kind === 'hold' && activeShot.stopIndex !== undefined) {
    activeStopIndex = activeShot.stopIndex;
    const stop = plan.stops[activeStopIndex]!;
    vehiclePoint = stop.point;
    const prevLeg = plan.compiledLegs[activeStopIndex - 1];
    const nextLeg = plan.compiledLegs[activeStopIndex];
    const refLeg = nextLeg ?? prevLeg;
    const holdDur = Math.max(1, activeShot.endMs - activeShot.startMs);
    const holdU = clamp((timeMs - activeShot.startMs) / holdDur, 0, 1);

    if (prevLeg && nextLeg) {
      // Smoothly bank & turn between incoming arrival heading and outgoing departure heading
      const inSample = samplePathAtFraction(prevLeg.sampledPath, prevLeg.cumulativeD, 1);
      const outSample = samplePathAtFraction(nextLeg.sampledPath, nextLeg.cumulativeD, 0);
      const easedTurn = smoothstep(0.08, 0.92, holdU);
      vehicleHeadingDeg = lerpAngleDeg(inSample.headingDeg, outSample.headingDeg, easedTurn);
      const turnDelta = signedAngleDeltaDeg(inSample.headingDeg, outSample.headingDeg);
      const bankBell = Math.sin(Math.PI * easedTurn);
      modelId = holdU < 0.5 ? prevLeg.modelId : nextLeg.modelId;
      avatarIds = holdU < 0.5 ? prevLeg.avatarIds : nextLeg.avatarIds;
      weather = holdU < 0.5 ? prevLeg.weather : nextLeg.weather;
      vehicleRollDeg = isAirVehicleModel(modelId)
        ? clamp((turnDelta / 90) * 26 * bankBell, -30, 30)
        : 0;
      vehiclePitchDeg = 0;
      vehicleAltitudeM = isAirVehicleModel(modelId)
        ? clamp((prevLeg.totalDistanceM / 1000) * 16, 4_000, 28_000)
        : 0;
      cinematicPhase = 'turn';
    } else if (refLeg) {
      modelId = refLeg.modelId;
      avatarIds = refLeg.avatarIds;
      weather = refLeg.weather;
      const endSample = samplePathAtFraction(
        refLeg.sampledPath,
        refLeg.cumulativeD,
        activeStopIndex > 0 && !nextLeg ? 1 : 0,
      );
      vehicleHeadingDeg = endSample.headingDeg;
      vehicleRollDeg = 0;
      vehiclePitchDeg = 0;
      vehicleAltitudeM = 0;
      cinematicPhase = activeStopIndex === 0 ? 'departure' : 'arrival';
    }
    const isFinalDarkArrival =
      activeStopIndex === plan.stops.length - 1 &&
      (plan.settings.presetId === 'dark-tracker' || plan.settings.presetId === 'satellite-flyover');
    vehicleVisible = !isFinalDarkArrival || holdU < 0.35;
    currentElevationM =
      stop.point[2] !== undefined && Number.isFinite(stop.point[2])
        ? stop.point[2]
        : currentElevationM;

    const holdMedia = stop.media.filter((m) => m.timing === 'hold');
    activeMedia.push(
      ...collectSequentialMedia(
        holdMedia,
        'stop-hold',
        timeMs - activeShot.startMs,
        activeStopIndex,
      ),
    );
  } else if (activeShot.kind === 'outro' || activeShot.kind === 'recap') {
    const lastStop = plan.stops[plan.stops.length - 1]!;
    vehiclePoint = lastStop.point;
    vehicleVisible = false;
    const lastLeg = plan.compiledLegs[plan.compiledLegs.length - 1];
    if (lastLeg) {
      const endSample = samplePathAtFraction(
        lastLeg.sampledPath,
        lastLeg.cumulativeD,
        1,
      );
      vehicleHeadingDeg = endSample.headingDeg;
      modelId = lastLeg.modelId;
      avatarIds = lastLeg.avatarIds;
    }
  }

  // Visibility tables for stops, flags, and highlights
  const visibleStopIndices: number[] = [];
  const passedStopIndices: number[] = [];
  const passingStopIndices: number[] = [];
  const visibleFlagsStopIndices: number[] = [];
  const countrySet = new Set<string>();
  const regionSet = new Set<string>();

  for (const ev of plan.stopEvents) {
    if (timeMs >= ev.arrivalMs) {
      passedStopIndices.push(ev.stopIndex);
      if (plan.settings.flags) {
        visibleFlagsStopIndices.push(ev.stopIndex);
      }
      if (ev.stop.iso2 && ev.stop.iso2 !== 'XX') {
        countrySet.add(ev.stop.iso2.toUpperCase());
      }
      if (ev.stop.regionId) {
        regionSet.add(ev.stop.regionId);
      }
    }
    if (timeMs >= ev.arrivalMs - 800 && timeMs <= ev.departureMs + 800) {
      passingStopIndices.push(ev.stopIndex);
    }
    if (
      plan.settings.label !== 'none' &&
      isVisibilityActive(plan.settings.visibility, timeMs, ev.arrivalMs, ev.departureMs)
    ) {
      visibleStopIndices.push(ev.stopIndex);
    }
  }

  const visibleSigns = plan.signEvents.map((se) => ({
    sign: se.sign,
    active: isVisibilityActive(
      se.sign.show,
      timeMs,
      se.triggerMs,
      se.holdEndMs,
    ),
  }));

  const recapActive = activeShot.kind === 'recap';
  const recapProgress = recapActive
    ? clamp(
        (timeMs - activeShot.startMs) /
          Math.max(1, activeShot.endMs - activeShot.startMs),
        0,
        1,
      )
    : 0;
  if (recapActive) {
    cinematicPhase = recapProgress < 0.35 ? 'pullback' : 'recap-hold';
  }
  const recapCounterT = smoothstep(0.06, 0.42, recapProgress);
  const recapDisplayDistanceM = recapActive
    ? plan.totalDistanceM * (0.72 + 0.28 * recapCounterT)
    : distanceTravelledM;

  return {
    timeMs,
    progress: totalMs > 0 ? clamp(timeMs / totalMs, 0, 1) : 0,
    cinematicPhase,
    isTeaserFrame: false,
    activeShot,
    activeLegIndex,
    activeStopIndex,
    vehiclePoint,
    vehicleHeadingDeg,
    vehicleRollDeg,
    vehiclePitchDeg,
    vehicleAltitudeM,
    vehicleVisible,
    modelId,
    avatarIds,
    weather,
    completedLegPaths,
    activeLegPartialPath,
    distanceTravelledM,
    totalDistanceM: plan.totalDistanceM,
    currentElevationM,
    visibleStopIndices,
    passedStopIndices,
    passingStopIndices,
    visibleFlagsStopIndices,
    highlightedCountries: plan.settings.highlight === 1 ? [...countrySet] : [],
    highlightedRegions: plan.settings.highlight === 2 ? [...regionSet] : [],
    visibleSigns,
    activeMedia,
    recapActive,
    recapProgress,
    recapDisplayDistanceM,
    recapStats: {
      places: plan.stops.length,
      trips: plan.compiledLegs.length,
      countries: plan.distinctCountries,
      distanceM: plan.totalDistanceM,
    },
  };
}

/**
 * Helper to include intro/outro project media cleanly inside sampleTimelineWithProject.
 */
export function sampleTimelineForProject(
  project: Project,
  plan: TimelinePlan,
  rawTimeMs: number,
): TimelineSample {
  const sample = sampleTimeline(plan, rawTimeMs);
  if (sample.activeShot.kind === 'intro' && project.intro.length > 0) {
    sample.activeMedia = collectSequentialMedia(
      project.intro,
      'intro',
      sample.timeMs - sample.activeShot.startMs,
    );
  } else if (sample.activeShot.kind === 'outro' && project.outro.length > 0) {
    sample.activeMedia = collectSequentialMedia(
      project.outro,
      'outro',
      sample.timeMs - sample.activeShot.startMs,
    );
  }
  return sample;
}
