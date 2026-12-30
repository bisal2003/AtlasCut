import {
  AnimationPresetId,
  applyPresetDefaults,
  createEmptyProject,
  createId,
  Leg,
  Media,
  Point,
  Project,
  Settings,
  Sign,
  Stop,
  WeatherKind,
} from './schema';

export type ModelScope = 'current' | 'following' | 'all';

export interface StopInput {
  id?: string;
  placeId?: string;
  point: Point;
  name: string;
  label?: string;
  country?: string;
  iso2?: string;
  regionId?: string;
  media?: Media[];
}

export function isValidPoint(p: Point): boolean {
  if (!Array.isArray(p) || p.length < 2 || p.length > 3) return false;
  const [lng, lat, elev] = p;
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) return false;
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return false;
  if (elev !== undefined && !Number.isFinite(elev)) return false;
  return true;
}

export function deduplicatePath(points: Point[]): Point[] {
  const result: Point[] = [];
  for (const pt of points) {
    if (!isValidPoint(pt)) continue;
    const prev = result[result.length - 1];
    if (
      prev &&
      Math.abs(prev[0] - pt[0]) < 1e-7 &&
      Math.abs(prev[1] - pt[1]) < 1e-7
    ) {
      continue;
    }
    result.push(pt);
  }
  return result;
}

export function ensureLegEndpoints(
  path: Point[],
  fromPoint: Point,
  toPoint: Point,
): Point[] {
  const cleaned = deduplicatePath(path);
  if (cleaned.length < 2) {
    return [fromPoint, toPoint];
  }
  const next = [...cleaned];
  next[0] = fromPoint;
  next[next.length - 1] = toPoint;
  return next;
}

export function hasShapedLegs(legs: Leg[]): boolean {
  return legs.some(
    (l) => l.kind === 'manual' || l.kind === 'track' || l.kind === 'driving' || l.path.length > 2,
  );
}

/**
 * Reconciles legs so that n stops always produce max(0, n - 1) legs connecting
 * consecutive stop IDs, preserving existing legs when the ordered (from, to) pair matches.
 */
export function reconcileLegs(
  stops: Stop[],
  existingLegs: Leg[],
  defaultModelId = 'car',
): Leg[] {
  if (stops.length < 2) return [];
  const byPair = new Map<string, Leg>();
  for (const leg of existingLegs) {
    byPair.set(`${leg.from}->${leg.to}`, leg);
  }
  const nextLegs: Leg[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const fromStop = stops[i]!;
    const toStop = stops[i + 1]!;
    const key = `${fromStop.id}->${toStop.id}`;
    const existing = byPair.get(key);
    if (existing) {
      nextLegs.push({
        ...existing,
        path: ensureLegEndpoints(existing.path, fromStop.point, toStop.point),
      });
    } else {
      nextLegs.push({
        id: createId('leg'),
        from: fromStop.id,
        to: toStop.id,
        kind: 'direct',
        path: [fromStop.point, toStop.point],
        modelId: existingLegs[i]?.modelId ?? existingLegs[0]?.modelId ?? defaultModelId,
        avatarIds: existingLegs[i]?.avatarIds ?? [],
        weather: 'none',
      });
    }
  }
  return nextLegs;
}

export function revalidateMediaForRatio(
  media: Media[],
  ratio: Settings['ratio'],
): Media[] {
  return media.map((m) => {
    if (m.layout !== 'blend') return m;
    const validEdges: Array<NonNullable<Media['edge']>> =
      ratio === '16:9'
        ? ['left', 'right']
        : ratio === '9:16'
          ? ['top', 'bottom']
          : ['left', 'right', 'top', 'bottom'];
    if (m.edge && validEdges.includes(m.edge)) return m;
    return { ...m, edge: validEdges[0] };
  });
}

export function normalizeStopMediaForPosition(
  stops: Stop[],
  ratio: Settings['ratio'],
): Stop[] {
  return stops.map((stop, idx) => {
    const isLast = idx === stops.length - 1;
    const updatedMedia = revalidateMediaForRatio(stop.media, ratio).map((m) => {
      if (isLast && m.kind === 'video' && m.timing === 'travel') {
        return {
          ...m,
          timing: 'hold' as const,
          layout: m.layout === 'full' ? ('full' as const) : ('pip' as const),
        };
      }
      return m;
    });
    return { ...stop, media: updatedMedia };
  });
}

export type ProjectCommand =
  | { type: 'SET_TITLE'; title: string }
  | { type: 'ADD_STOP'; stop: StopInput; index?: number }
  | { type: 'REPLACE_STOP'; stopId: string; replacement: StopInput }
  | { type: 'RENAME_STOP'; stopId: string; label: string }
  | { type: 'REMOVE_STOP'; stopId: string }
  | { type: 'REORDER_STOPS'; fromIndex: number; toIndex: number }
  | { type: 'REVERSE_TRIP' }
  | { type: 'RETURN_TRIP'; copyMedia?: boolean }
  | {
      type: 'SET_LEG_GEOMETRY';
      legId: string;
      kind: Leg['kind'];
      path: Point[];
      savePrevious?: boolean;
      warning?: string;
    }
  | { type: 'RESTORE_PREVIOUS_LEG_GEOMETRY'; legId: string }
  | {
      type: 'SET_LEG_MODEL';
      legIndex: number;
      modelId: string;
      scope: ModelScope;
    }
  | {
      type: 'SET_LEG_WEATHER';
      legIndex: number;
      weather: WeatherKind;
      scope: ModelScope;
    }
  | {
      type: 'SET_LEG_AVATARS';
      legIndex: number;
      avatarIds: string[];
      scope: ModelScope;
    }
  | {
      type: 'APPEND_DRAWN_PATH';
      stops: StopInput[];
      intermediatePoints: Point[];
    }
  | {
      type: 'APPLY_IMPORT';
      mode: 'append' | 'replace';
      stops: StopInput[];
      legPaths?: Array<{ kind: Leg['kind']; path: Point[] }>;
      title?: string;
    }
  | { type: 'ADD_SIGN'; sign: Sign }
  | { type: 'UPDATE_SIGN'; signId: string; patch: Partial<Sign> }
  | { type: 'REMOVE_SIGN'; signId: string }
  | { type: 'SET_STOP_MEDIA'; stopId: string; media: Media[] }
  | { type: 'SET_INTRO_MEDIA'; media: Media[] }
  | { type: 'SET_OUTRO_MEDIA'; media: Media[] }
  | { type: 'UPDATE_SETTINGS'; patch: Partial<Settings> }
  | { type: 'APPLY_PRESET'; presetId: AnimationPresetId; updateLegModel?: boolean }
  | { type: 'MARK_PREVIEW_READY' }
  | { type: 'REGISTER_ASSET'; assetId: string }
  | { type: 'RESET_PROJECT'; project?: Project };

function makeStop(input: StopInput): Stop {
  if (!isValidPoint(input.point)) {
    throw new Error(`Invalid coordinates for stop ${input.name}`);
  }
  return {
    id: input.id ?? createId('stop'),
    placeId: input.placeId,
    point: input.point,
    name: input.name,
    label: input.label ?? input.name,
    country: input.country,
    iso2: input.iso2,
    regionId: input.regionId,
    media: input.media ?? [],
  };
}

export function applyProjectCommand(
  project: Project,
  cmd: ProjectCommand,
): Project {
  const now = new Date().toISOString();
  const bump = (next: Omit<Project, 'revision' | 'updatedAt'>): Project => ({
    ...next,
    revision: project.revision + 1,
    updatedAt: now,
  });

  switch (cmd.type) {
    case 'SET_TITLE': {
      return bump({ ...project, title: cmd.title });
    }

    case 'ADD_STOP': {
      const stop = makeStop(cmd.stop);
      const stops = [...project.stops];
      if (
        cmd.index !== undefined &&
        cmd.index >= 0 &&
        cmd.index <= stops.length
      ) {
        stops.splice(cmd.index, 0, stop);
      } else {
        stops.push(stop);
      }
      const normalizedStops = normalizeStopMediaForPosition(
        stops,
        project.settings.ratio,
      );
      const legs = reconcileLegs(normalizedStops, project.legs);
      return bump({ ...project, stops: normalizedStops, legs });
    }

    case 'REPLACE_STOP': {
      if (!isValidPoint(cmd.replacement.point)) {
        throw new Error('Invalid coordinates for replacement stop');
      }
      const stops = project.stops.map((s) =>
        s.id === cmd.stopId
          ? {
              ...s,
              placeId: cmd.replacement.placeId,
              point: cmd.replacement.point,
              name: cmd.replacement.name,
              label: cmd.replacement.label ?? cmd.replacement.name,
              country: cmd.replacement.country,
              iso2: cmd.replacement.iso2,
              regionId: cmd.replacement.regionId,
            }
          : s,
      );
      // Reset legs touching the replaced stop to direct straight lines unless recalculated
      const legs = project.legs.map((leg) => {
        if (leg.from === cmd.stopId || leg.to === cmd.stopId) {
          const fromStop = stops.find((s) => s.id === leg.from);
          const toStop = stops.find((s) => s.id === leg.to);
          if (fromStop && toStop) {
            return {
              ...leg,
              kind: 'direct' as const,
              path: [fromStop.point, toStop.point],
              routingWarning: undefined,
            };
          }
        }
        return leg;
      });
      return bump({ ...project, stops, legs });
    }

    case 'RENAME_STOP': {
      // Editing a label never reroutes or changes geographic identity.
      const stops = project.stops.map((s) =>
        s.id === cmd.stopId ? { ...s, label: cmd.label } : s,
      );
      return bump({ ...project, stops });
    }

    case 'REMOVE_STOP': {
      const stops = project.stops.filter((s) => s.id !== cmd.stopId);
      const normalizedStops = normalizeStopMediaForPosition(
        stops,
        project.settings.ratio,
      );
      const legs = reconcileLegs(normalizedStops, project.legs);
      const legIds = new Set(legs.map((l) => l.id));
      const signs = project.signs.map((sign) =>
        sign.attachment && !legIds.has(sign.attachment.legId)
          ? { ...sign, attachment: undefined }
          : sign,
      );
      return bump({ ...project, stops: normalizedStops, legs, signs });
    }

    case 'REORDER_STOPS': {
      const { fromIndex, toIndex } = cmd;
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= project.stops.length ||
        toIndex >= project.stops.length
      ) {
        return project;
      }
      const stops = [...project.stops];
      const [moved] = stops.splice(fromIndex, 1);
      if (!moved) return project;
      stops.splice(toIndex, 0, moved);
      const normalizedStops = normalizeStopMediaForPosition(
        stops,
        project.settings.ratio,
      );
      const legs = reconcileLegs(normalizedStops, project.legs);
      return bump({ ...project, stops: normalizedStops, legs });
    }

    case 'REVERSE_TRIP': {
      if (project.stops.length < 2) {
        return bump({
          ...project,
          stops: [...project.stops].reverse(),
        });
      }
      const reversedStops = [...project.stops].reverse();
      const reversedLegs: Leg[] = [...project.legs]
        .reverse()
        .map((leg) => ({
          ...leg,
          from: leg.to,
          to: leg.from,
          path: [...leg.path].reverse(),
          previousGeometry: leg.previousGeometry
            ? {
                ...leg.previousGeometry,
                path: [...leg.previousGeometry.path].reverse(),
              }
            : undefined,
        }));
      const normalizedStops = normalizeStopMediaForPosition(
        reversedStops,
        project.settings.ratio,
      );
      return bump({
        ...project,
        stops: normalizedStops,
        legs: reconcileLegs(normalizedStops, reversedLegs),
      });
    }

    case 'RETURN_TRIP': {
      if (project.stops.length < 2) return project;
      const returnStops: Stop[] = [];
      for (let i = project.stops.length - 2; i >= 0; i--) {
        const src = project.stops[i]!;
        returnStops.push({
          ...src,
          id: createId('stop'),
          media: cmd.copyMedia ? src.media.map((m) => ({ ...m })) : [],
        });
      }
      const combinedStops = normalizeStopMediaForPosition(
        [...project.stops, ...returnStops],
        project.settings.ratio,
      );

      // Build return legs mirroring original legs in reverse with fresh IDs
      const extraLegs: Leg[] = [];
      for (let i = 0; i < returnStops.length; i++) {
        const prevStop =
          i === 0
            ? project.stops[project.stops.length - 1]!
            : returnStops[i - 1]!;
        const nextStop = returnStops[i]!;
        const origLeg = project.legs[project.legs.length - 1 - i];
        extraLegs.push({
          id: createId('leg'),
          from: prevStop.id,
          to: nextStop.id,
          kind: origLeg?.kind ?? 'direct',
          path: origLeg
            ? [...origLeg.path].reverse()
            : [prevStop.point, nextStop.point],
          modelId: origLeg?.modelId ?? 'car',
          avatarIds: origLeg?.avatarIds ? [...origLeg.avatarIds] : [],
          weather: origLeg?.weather ?? 'none',
        });
      }

      return bump({
        ...project,
        stops: combinedStops,
        legs: [...project.legs, ...extraLegs],
      });
    }

    case 'SET_LEG_GEOMETRY': {
      const legs = project.legs.map((leg) => {
        if (leg.id !== cmd.legId) return leg;
        const fromStop = project.stops.find((s) => s.id === leg.from);
        const toStop = project.stops.find((s) => s.id === leg.to);
        if (!fromStop || !toStop) return leg;
        const path = ensureLegEndpoints(cmd.path, fromStop.point, toStop.point);
        return {
          ...leg,
          previousGeometry: cmd.savePrevious
            ? { kind: leg.kind, path: leg.path }
            : leg.previousGeometry,
          kind: cmd.kind,
          path,
          routingWarning: cmd.warning,
        };
      });
      return bump({ ...project, legs });
    }

    case 'RESTORE_PREVIOUS_LEG_GEOMETRY': {
      const legs = project.legs.map((leg) => {
        if (leg.id !== cmd.legId || !leg.previousGeometry) return leg;
        return {
          ...leg,
          kind: leg.previousGeometry.kind,
          path: leg.previousGeometry.path,
          previousGeometry: undefined,
          routingWarning: undefined,
        };
      });
      return bump({ ...project, legs });
    }

    case 'SET_LEG_MODEL': {
      const legs = project.legs.map((leg, idx) => {
        const matches =
          cmd.scope === 'all' ||
          (cmd.scope === 'current' && idx === cmd.legIndex) ||
          (cmd.scope === 'following' && idx >= cmd.legIndex);
        return matches ? { ...leg, modelId: cmd.modelId } : leg;
      });
      return bump({ ...project, legs });
    }

    case 'SET_LEG_WEATHER': {
      const legs = project.legs.map((leg, idx) => {
        const matches =
          cmd.scope === 'all' ||
          (cmd.scope === 'current' && idx === cmd.legIndex) ||
          (cmd.scope === 'following' && idx >= cmd.legIndex);
        return matches ? { ...leg, weather: cmd.weather } : leg;
      });
      return bump({ ...project, legs });
    }

    case 'SET_LEG_AVATARS': {
      const legs = project.legs.map((leg, idx) => {
        const matches =
          cmd.scope === 'all' ||
          (cmd.scope === 'current' && idx === cmd.legIndex) ||
          (cmd.scope === 'following' && idx >= cmd.legIndex);
        return matches ? { ...leg, avatarIds: [...cmd.avatarIds] } : leg;
      });
      return bump({ ...project, legs });
    }

    case 'APPEND_DRAWN_PATH': {
      if (cmd.stops.length < 2) return project;
      const newStops = cmd.stops.map(makeStop);
      const prevLast = project.stops[project.stops.length - 1];
      const firstNew = newStops[0]!;
      const secondNew = newStops[1]!;

      // If previous trip ended within 5 meters of the first drawn point, merge endpoints
      let mergedStops: Stop[];
      let connectorNeeded = false;
      if (prevLast) {
        const dLat = (prevLast.point[1] - firstNew.point[1]) * 111320;
        const dLng =
          (prevLast.point[0] - firstNew.point[0]) *
          111320 *
          Math.cos((prevLast.point[1] * Math.PI) / 180);
        const distM = Math.hypot(dLat, dLng);
        if (distM <= 5) {
          mergedStops = [...project.stops, ...newStops.slice(1)];
        } else {
          connectorNeeded = true;
          mergedStops = [...project.stops, ...newStops];
        }
      } else {
        mergedStops = newStops;
      }

      const normalizedStops = normalizeStopMediaForPosition(
        mergedStops,
        project.settings.ratio,
      );
      const legs = reconcileLegs(normalizedStops, project.legs);
      // Apply the manual geometry to the drawn leg
      const targetFromId =
        prevLast && !connectorNeeded ? prevLast.id : firstNew.id;
      const targetToId = secondNew.id;
      const fullManualPath = deduplicatePath([
        firstNew.point,
        ...cmd.intermediatePoints,
        secondNew.point,
      ]);
      const finalLegs = legs.map((leg) => {
        if (leg.from === targetFromId && leg.to === targetToId) {
          return {
            ...leg,
            kind: 'manual' as const,
            path: ensureLegEndpoints(
              fullManualPath,
              normalizedStops.find((s) => s.id === leg.from)!.point,
              normalizedStops.find((s) => s.id === leg.to)!.point,
            ),
          };
        }
        return leg;
      });
      return bump({ ...project, stops: normalizedStops, legs: finalLegs });
    }

    case 'APPLY_IMPORT': {
      const importedStops = cmd.stops.map(makeStop);
      const combinedStops =
        cmd.mode === 'replace'
          ? importedStops
          : [...project.stops, ...importedStops];
      const normalizedStops = normalizeStopMediaForPosition(
        combinedStops,
        project.settings.ratio,
      );
      const baseLegs =
        cmd.mode === 'replace'
          ? reconcileLegs(normalizedStops, [])
          : reconcileLegs(normalizedStops, project.legs);

      const offset =
        cmd.mode === 'replace' ? 0 : Math.max(0, project.stops.length);
      const finalLegs = baseLegs.map((leg, idx) => {
        const importIdx = idx - offset;
        const spec = cmd.legPaths?.[importIdx];
        if (spec && spec.path.length >= 2) {
          const fromStop = normalizedStops[idx]!;
          const toStop = normalizedStops[idx + 1]!;
          return {
            ...leg,
            kind: spec.kind,
            path: ensureLegEndpoints(spec.path, fromStop.point, toStop.point),
          };
        }
        return leg;
      });

      return bump({
        ...project,
        title:
          cmd.title && cmd.mode === 'replace' ? cmd.title : project.title,
        stops: normalizedStops,
        legs: finalLegs,
      });
    }

    case 'ADD_SIGN': {
      return bump({ ...project, signs: [...project.signs, cmd.sign] });
    }

    case 'UPDATE_SIGN': {
      const signs = project.signs.map((s) =>
        s.id === cmd.signId ? { ...s, ...cmd.patch } : s,
      );
      return bump({ ...project, signs });
    }

    case 'REMOVE_SIGN': {
      const signs = project.signs.filter((s) => s.id !== cmd.signId);
      return bump({ ...project, signs });
    }

    case 'SET_STOP_MEDIA': {
      const stopIdx = project.stops.findIndex((s) => s.id === cmd.stopId);
      if (stopIdx === -1) return project;
      const isLast = stopIdx === project.stops.length - 1;
      const photos = cmd.media.filter((m) => m.kind === 'photo');
      const videos = cmd.media.filter((m) => m.kind === 'video');
      if (photos.length > 8) {
        throw new Error('Maximum of 8 photos per stop exceeded.');
      }
      if (videos.length > 3) {
        throw new Error('Maximum of 3 video clips per stop exceeded.');
      }
      if (isLast && videos.some((v) => v.timing === 'travel')) {
        throw new Error(
          'During-trip video requires a following leg; switch to at-stop playback.',
        );
      }
      const validated = revalidateMediaForRatio(
        cmd.media,
        project.settings.ratio,
      );
      const stops = project.stops.map((s) =>
        s.id === cmd.stopId ? { ...s, media: validated } : s,
      );
      return bump({ ...project, stops });
    }

    case 'SET_INTRO_MEDIA': {
      return bump({
        ...project,
        intro: revalidateMediaForRatio(cmd.media, project.settings.ratio),
      });
    }

    case 'SET_OUTRO_MEDIA': {
      return bump({
        ...project,
        outro: revalidateMediaForRatio(cmd.media, project.settings.ratio),
      });
    }

    case 'UPDATE_SETTINGS': {
      const nextSettings: Settings = {
        ...project.settings,
        ...cmd.patch,
        recap: cmd.patch.recap
          ? { ...project.settings.recap, ...cmd.patch.recap }
          : project.settings.recap,
      };
      const stops =
        cmd.patch.ratio && cmd.patch.ratio !== project.settings.ratio
          ? normalizeStopMediaForPosition(project.stops, nextSettings.ratio)
          : project.stops;
      const intro =
        cmd.patch.ratio && cmd.patch.ratio !== project.settings.ratio
          ? revalidateMediaForRatio(project.intro, nextSettings.ratio)
          : project.intro;
      const outro =
        cmd.patch.ratio && cmd.patch.ratio !== project.settings.ratio
          ? revalidateMediaForRatio(project.outro, nextSettings.ratio)
          : project.outro;
      return bump({ ...project, settings: nextSettings, stops, intro, outro });
    }

    case 'APPLY_PRESET': {
      const nextSettings = applyPresetDefaults(project.settings, cmd.presetId);
      const nextLegs =
        cmd.updateLegModel && cmd.presetId !== 'classic'
          ? project.legs.map((l) => ({ ...l, modelId: 'airliner' }))
          : project.legs;
      return bump({ ...project, settings: nextSettings, legs: nextLegs });
    }

    case 'MARK_PREVIEW_READY': {
      if (project.hasSuccessfulPreview) return project;
      return {
        ...project,
        hasSuccessfulPreview: true,
        updatedAt: now,
      };
    }

    case 'REGISTER_ASSET': {
      if (project.assetIds.includes(cmd.assetId)) return project;
      return bump({
        ...project,
        assetIds: [...project.assetIds, cmd.assetId],
      });
    }

    case 'RESET_PROJECT': {
      return cmd.project ?? createEmptyProject();
    }
  }
}
