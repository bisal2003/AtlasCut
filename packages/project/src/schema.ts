import { z } from 'zod';

export const PointSchema = z.union([
  z.tuple([
    z.number().finite().min(-180).max(180),
    z.number().finite().min(-90).max(90),
  ]),
  z.tuple([
    z.number().finite().min(-180).max(180),
    z.number().finite().min(-90).max(90),
    z.number().finite(),
  ]),
]);

export type Point = z.infer<typeof PointSchema>;

export const VisibilitySchema = z.enum(['always', 'passed', 'passing']);
export type Visibility = z.infer<typeof VisibilitySchema>;

export const MediaAnchorSchema = z.union([
  z.literal('auto'),
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
  z.literal(8),
]);
export type MediaAnchor = z.infer<typeof MediaAnchorSchema>;

export const MediaTransitionSchema = z.enum([
  'fade',
  'crossfade',
  'split',
  'blend',
  'slide',
  'zoom',
  'ken-burns',
  'fullscreen',
]);
export type MediaTransition = z.infer<typeof MediaTransitionSchema>;

export const MediaEasingSchema = z.enum(['linear', 'ease-in-out', 'cubic-out']);
export type MediaEasing = z.infer<typeof MediaEasingSchema>;

export const MediaSchema = z.object({
  assetId: z.string().min(1),
  kind: z.enum(['photo', 'video']),
  startMs: z.number().finite().nonnegative(),
  endMs: z.number().finite().nonnegative(),
  timing: z.enum(['hold', 'travel']),
  layout: z.enum(['photo', 'pip', 'blend', 'full']),
  edge: z.enum(['left', 'right', 'top', 'bottom']).optional(),
  anchor: MediaAnchorSchema,
  zoom: z.number().finite().min(0.5).max(4).default(1),
  effect: z.enum(['bounce', 'fade']).optional(),
  transition: MediaTransitionSchema.optional(),
  transitionDurationMs: z.number().finite().min(0).max(5000).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  easing: MediaEasingSchema.optional(),
  x: z.number().finite().min(-1).max(1).optional(),
  y: z.number().finite().min(-1).max(1).optional(),
});
export type Media = z.infer<typeof MediaSchema>;

export const StopSchema = z.object({
  id: z.string().min(1),
  placeId: z.string().optional(),
  point: PointSchema,
  name: z.string().min(1),
  label: z.string(),
  country: z.string().optional(),
  iso2: z.string().length(2).optional(),
  regionId: z.string().optional(),
  media: z.array(MediaSchema),
});
export type Stop = z.infer<typeof StopSchema>;

export const LegKindSchema = z.enum(['direct', 'driving', 'manual', 'track']);
export type LegKind = z.infer<typeof LegKindSchema>;

export const WeatherKindSchema = z.enum(['none', 'rain', 'snow', 'storm']);
export type WeatherKind = z.infer<typeof WeatherKindSchema>;

export const LegSchema = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  kind: LegKindSchema,
  path: z.array(PointSchema).min(2),
  modelId: z.string().min(1),
  avatarIds: z.array(z.string()),
  weather: WeatherKindSchema,
  previousGeometry: z
    .object({
      kind: LegKindSchema,
      path: z.array(PointSchema).min(2),
    })
    .optional(),
  routingWarning: z.string().optional(),
});
export type Leg = z.infer<typeof LegSchema>;

export const SignAttachmentSchema = z.object({
  legId: z.string().min(1),
  fraction: z.number().finite().min(0).max(1),
  passIndex: z.number().int().nonnegative().optional(),
});
export type SignAttachment = z.infer<typeof SignAttachmentSchema>;

export const SignSchema = z.object({
  id: z.string().min(1),
  point: PointSchema,
  style: z.string().min(1),
  title: z.string().optional(),
  subtitle: z.string().optional(),
  color: z.string().optional(),
  imageId: z.string().optional(),
  show: VisibilitySchema,
  attachment: SignAttachmentSchema.optional(),
});
export type Sign = z.infer<typeof SignSchema>;

export const RecapStatSchema = z.object({
  value: z.string(),
  label: z.string(),
});
export type RecapStat = z.infer<typeof RecapStatSchema>;

export const RecapThemeSchema = z.enum([
  'glass',
  'magazine',
  'neon',
  'quest',
  'timeline',
]);
export type RecapTheme = z.infer<typeof RecapThemeSchema>;

export const AnimationPresetSchema = z.enum([
  'classic',
  'satellite-flyover',
  'dark-tracker',
]);
export type AnimationPresetId = z.infer<typeof AnimationPresetSchema>;

export const CameraModeSchema = z.enum([
  'auto',
  'follow',
  'chase',
  'orbit',
  'overhead',
  'departure',
  'arrival',
  'overview',
]);
export type CameraMode = z.infer<typeof CameraModeSchema>;

export const TrailStyleSchema = z.enum([
  'solid',
  'dashed',
  'cyan-glow',
  'red-dashes',
]);
export type TrailStyle = z.infer<typeof TrailStyleSchema>;

export const BadgeStyleSchema = z.enum([
  'none',
  'red-pill',
  'arrival-delta',
]);
export type BadgeStyle = z.infer<typeof BadgeStyleSchema>;

export const ChipThemeSchema = z.enum(['auto', 'light', 'dark']);
export type ChipTheme = z.infer<typeof ChipThemeSchema>;

export const RecapLayoutSchema = z.enum(['card', 'bottom-strip']);
export type RecapLayout = z.infer<typeof RecapLayoutSchema>;

export const SettingsSchema = z.object({
  ratio: z.enum(['16:9', '9:16', '1:1']),
  mode: z.enum(['flat', 'globe', 'flyover']),
  styleId: z.string().min(1),
  terrain: z.boolean(),
  localLabels: z.boolean(),
  vehicleScale: z.number().finite().min(0.1).max(3.0),
  speed: z.number().finite().min(0.5).max(4.0),
  pitchStep: z.number().int().min(-5).max(5),
  distanceStep: z.number().int().min(-5).max(5),
  lineColor: z.string().min(1),
  lineWidth: z.number().finite().min(0.5).max(3.0),
  dashed: z.boolean(),
  units: z.enum(['km', 'mi', 'off']),
  highlight: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  highlightColor: z.string().min(1),
  elevation: z.boolean(),
  label: z.enum(['none', 'name', 'flagName']),
  visibility: VisibilitySchema,
  flags: z.boolean(),
  signScale: z.number().finite().min(0.25).max(3.0),
  hideLogo: z.boolean(),
  audioId: z.string().optional(),
  presetId: AnimationPresetSchema.optional(),
  cameraMode: CameraModeSchema.optional(),
  terrainExaggeration: z.number().finite().min(0.5).max(3.0).optional(),
  shadowStrength: z.number().finite().min(0).max(1).optional(),
  vehicleColor: z.string().optional(),
  trailStyle: TrailStyleSchema.optional(),
  badgeStyle: BadgeStyleSchema.optional(),
  chipTheme: ChipThemeSchema.optional(),
  teaserFrame: z.boolean().optional(),
  recap: z.object({
    enabled: z.boolean(),
    theme: RecapThemeSchema,
    title: z.string(),
    custom: z.array(RecapStatSchema).optional(),
    layout: RecapLayoutSchema.optional(),
  }),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const ProjectSchema = z.object({
  schema: z.literal(1),
  id: z.string().min(1),
  revision: z.number().int().nonnegative(),
  title: z.string(),
  stops: z.array(StopSchema),
  legs: z.array(LegSchema),
  signs: z.array(SignSchema),
  intro: z.array(MediaSchema),
  outro: z.array(MediaSchema),
  settings: SettingsSchema,
  assetIds: z.array(z.string()),
  updatedAt: z.string(),
  hasSuccessfulPreview: z.boolean().optional(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const AssetRecordSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['image', 'video', 'audio', 'glb', 'avatar']),
  name: z.string(),
  mime: z.string(),
  bytes: z.number().int().nonnegative(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  durationMs: z.number().nonnegative().optional(),
  credit: z.string().optional(),
  license: z.string().optional(),
  crop: z
    .object({
      x: z.number(),
      y: z.number(),
      zoom: z.number(),
    })
    .optional(),
  createdAt: z.string(),
});
export type AssetRecord = z.infer<typeof AssetRecordSchema>;

export const DEFAULT_SETTINGS: Settings = {
  ratio: '16:9',
  mode: 'flat',
  styleId: 'sunlit-coast',
  terrain: false,
  localLabels: false,
  vehicleScale: 1,
  speed: 1,
  pitchStep: 0,
  distanceStep: 0,
  lineColor: '#FF0000',
  lineWidth: 1,
  dashed: false,
  units: 'km',
  highlight: 0,
  highlightColor: '#2563C9',
  elevation: false,
  label: 'flagName',
  visibility: 'passing',
  flags: false,
  signScale: 1,
  hideLogo: false,
  audioId: undefined,
  presetId: 'classic',
  cameraMode: 'auto',
  terrainExaggeration: 1.4,
  shadowStrength: 0.72,
  vehicleColor: undefined,
  trailStyle: 'solid',
  badgeStyle: 'none',
  chipTheme: 'auto',
  teaserFrame: false,
  recap: {
    enabled: true,
    theme: 'glass',
    title: '',
    custom: undefined,
    layout: 'card',
  },
};

export interface PresetConfig {
  id: AnimationPresetId;
  name: string;
  description: string;
  settingsPatch: Partial<Settings>;
  defaultModelId: string;
}

export const PRESET_CONFIGS: Record<AnimationPresetId, PresetConfig> = {
  classic: {
    id: 'classic',
    name: 'Classic Atlas',
    description: 'Balanced studio map with red route line and end recap card.',
    defaultModelId: 'car',
    settingsPatch: {
      presetId: 'classic',
      mode: 'flat',
      styleId: 'sunlit-coast',
      terrain: false,
      cameraMode: 'auto',
      trailStyle: 'solid',
      dashed: false,
      lineColor: '#FF0000',
      badgeStyle: 'none',
      chipTheme: 'auto',
      teaserFrame: false,
      recap: {
        enabled: true,
        theme: 'glass',
        title: '',
        layout: 'card',
      },
    },
  },
  'satellite-flyover': {
    id: 'satellite-flyover',
    name: 'Satellite 3D Flyover',
    description: 'Globe-to-satellite 3D DEM flyover, glowing cyan sky arc, and bottom recap strip.',
    defaultModelId: 'airliner',
    settingsPatch: {
      presetId: 'satellite-flyover',
      mode: 'flyover',
      styleId: 'sentinel-earth',
      terrain: true,
      terrainExaggeration: 1.6,
      cameraMode: 'auto',
      trailStyle: 'cyan-glow',
      dashed: false,
      lineColor: '#67E8F9',
      lineWidth: 1.1,
      badgeStyle: 'arrival-delta',
      chipTheme: 'dark',
      teaserFrame: true,
      visibility: 'passed',
      label: 'flagName',
      vehicleScale: 1.15,
      shadowStrength: 0.78,
      recap: {
        enabled: true,
        theme: 'glass',
        title: '',
        layout: 'bottom-strip',
      },
    },
  },
  'dark-tracker': {
    id: 'dark-tracker',
    name: 'Dark Flight Tracker',
    description: 'Crisp dark vector cartography, banking airliner, red dashed trail, and live KM pill.',
    defaultModelId: 'airliner',
    settingsPatch: {
      presetId: 'dark-tracker',
      mode: 'flat',
      styleId: 'midnight-drive',
      terrain: false,
      localLabels: true,
      cameraMode: 'follow',
      trailStyle: 'red-dashes',
      dashed: true,
      lineColor: '#EF4444',
      lineWidth: 1.3,
      badgeStyle: 'red-pill',
      chipTheme: 'light',
      teaserFrame: true,
      visibility: 'passed',
      label: 'flagName',
      vehicleScale: 1.35,
      shadowStrength: 0.85,
      recap: {
        enabled: true,
        theme: 'glass',
        title: '',
        layout: 'bottom-strip',
      },
    },
  },
};

export function applyPresetDefaults(
  current: Settings,
  presetId: AnimationPresetId,
): Settings {
  const cfg = PRESET_CONFIGS[presetId];
  return {
    ...DEFAULT_SETTINGS,
    ...current,
    ...cfg.settingsPatch,
    recap: {
      ...DEFAULT_SETTINGS.recap,
      ...current.recap,
      ...(cfg.settingsPatch.recap ?? {}),
    },
  };
}

export function migrateProject(raw: unknown): Project {
  const candidate = (raw && typeof raw === 'object' ? raw : {}) as Partial<Project>;
  const empty = createEmptyProject();
  const migrated: Project = {
    ...empty,
    ...candidate,
    settings: {
      ...empty.settings,
      ...(candidate.settings ?? {}),
      recap: {
        ...empty.settings.recap,
        ...(candidate.settings?.recap ?? {}),
      },
    },
    stops: Array.isArray(candidate.stops) ? candidate.stops : [],
    legs: Array.isArray(candidate.legs) ? candidate.legs : [],
    signs: Array.isArray(candidate.signs) ? candidate.signs : [],
    intro: Array.isArray(candidate.intro) ? candidate.intro : [],
    outro: Array.isArray(candidate.outro) ? candidate.outro : [],
    assetIds: Array.isArray(candidate.assetIds) ? candidate.assetIds : [],
  };
  return ProjectSchema.parse(migrated);
}

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createEmptyProject(overrides?: Partial<Project>): Project {
  const now = new Date().toISOString();
  return {
    schema: 1,
    id: overrides?.id ?? createId('proj'),
    revision: 0,
    title: 'Untitled journey',
    stops: [],
    legs: [],
    signs: [],
    intro: [],
    outro: [],
    settings: {
      ...DEFAULT_SETTINGS,
      ...(overrides?.settings ?? {}),
      recap: {
        ...DEFAULT_SETTINGS.recap,
        ...(overrides?.settings?.recap ?? {}),
      },
    },
    assetIds: [],
    updatedAt: now,
    hasSuccessfulPreview: false,
    ...overrides,
  };
}
