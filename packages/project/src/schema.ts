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
  recap: z.object({
    enabled: z.boolean(),
    theme: RecapThemeSchema,
    title: z.string(),
    custom: z.array(RecapStatSchema).optional(),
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
  recap: {
    enabled: true,
    theme: 'glass',
    title: '',
    custom: undefined,
  },
};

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
