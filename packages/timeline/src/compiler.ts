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
  computeBounds,
  cumulativeDistancesM,
  haversineDistanceM,
  sampleGreatCircle,
  samplePathAtFraction,
  unwrapLongitudes,
} from '@travel-studio/geo';

export type ShotKind = 'intro' | 'opening' | 'hold' | 'leg' | 'outro' | 'recap';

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
  activeShot: CompiledShot;
  activeLegIndex: number | null;
  activeStopIndex: number | null;
  vehiclePoint: Point;
  vehicleHeadingDeg: number;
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

export function legBaseDurationMs(distanceM: number): number {
  const km = Math.max(0, distanceM / 1000);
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
        ? sampleGreatCircle(leg.path[0]!, leg.path[1]!, 64)
        : leg.path.length >= 2
          ? leg.path
          : fromStop && toStop
            ? [fromStop.point, toStop.point]
            : [];

    const cumulativeD = cumulativeDistancesM(rawPath);
    const totalDistanceM = cumulativeD[cumulativeD.length - 1] ?? 0;
    const baseDurationMs = legBaseDurationMs(totalDistanceM);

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

  // Opening fit
  if (stops.length > 0) {
    shots.push({
      id: 'shot_opening',
      kind: 'opening',
      startMs: cursorMs,
      endMs: cursorMs + OPENING_MS,
    });
    cursorMs += OPENING_MS;
    fixedDurationMs += OPENING_MS;
  }

  // Stops and Legs
  let cumStopDistM = 0;
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i]!;
    const holdMedia = stop.media.filter((m) => m.timing === 'hold');
    const holdMediaMs = holdMedia.reduce((s, m) => s + mediaDurationMs(m), 0);
    const holdMs = Math.max(DEFAULT_STOP_HOLD_MS, holdMediaMs);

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
  if (project.settings.recap.enabled && stops.length > 0) {
    shots.push({
      id: 'shot_recap',
      kind: 'recap',
      startMs: cursorMs,
      endMs: cursorMs + RECAP_MS,
    });
    cursorMs += RECAP_MS;
    fixedDurationMs += RECAP_MS;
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
      activeShot: { id: 'empty', kind: 'opening', startMs: 0, endMs: 0 },
      activeLegIndex: null,
      activeStopIndex: null,
      vehiclePoint: fallbackPoint,
      vehicleHeadingDeg: 90,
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
      recapStats: {
        places: plan.stops.length,
        trips: plan.compiledLegs.length,
        countries: plan.distinctCountries,
        distanceM: 0,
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
  let vehicleVisible = false;
  let modelId = plan.compiledLegs[0]?.modelId ?? 'car';
  let avatarIds: string[] = plan.compiledLegs[0]?.avatarIds ?? [];
  let weather: WeatherKind = 'none';
  let distanceTravelledM = 0;
  let currentElevationM: number | null =
    fallbackPoint[2] !== undefined ? fallbackPoint[2] : null;
  const activeMedia: ActiveMediaOverlay[] = [];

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
    const refLeg =
      plan.compiledLegs[activeStopIndex] ??
      plan.compiledLegs[activeStopIndex - 1];
    if (refLeg) {
      modelId = refLeg.modelId;
      avatarIds = refLeg.avatarIds;
      weather = refLeg.weather;
      const endSample = samplePathAtFraction(
        refLeg.sampledPath,
        refLeg.cumulativeD,
        activeStopIndex > 0 && !plan.compiledLegs[activeStopIndex] ? 1 : 0,
      );
      vehicleHeadingDeg = endSample.headingDeg;
    }
    vehicleVisible = true;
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

  return {
    timeMs,
    progress: totalMs > 0 ? clamp(timeMs / totalMs, 0, 1) : 0,
    activeShot,
    activeLegIndex,
    activeStopIndex,
    vehiclePoint,
    vehicleHeadingDeg,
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
