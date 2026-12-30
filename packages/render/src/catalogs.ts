import type { Settings } from '@travel-studio/project';

export type TripCategoryFilter =
  | 'all'
  | 'road'
  | 'flight'
  | 'hiking'
  | 'water'
  | 'skiing'
  | 'cycling'
  | 'rail'
  | 'city_walk';

export interface MapStylePreset {
  id: string;
  name: string;
  ocean: string;
  land: string;
  landAlt: string;
  border: string;
  grid: string;
  text: string;
  accent: string;
  dark: boolean;
  chromakey?: boolean;
  modes: Array<Settings['mode']>;
  tags: TripCategoryFilter[];
  supportsTerrain: boolean;
  supportsLocalLabels: boolean;
  credit: string;
}

export const MAP_STYLES: MapStylePreset[] = [
  {
    id: 'sunlit-coast',
    name: 'Sunlit Coast',
    ocean: '#ACD4DF',
    land: '#F2EFE9',
    landAlt: '#E7E2D8',
    border: '#C9D2DC',
    grid: 'rgba(96,113,136,0.14)',
    text: '#202D40',
    accent: '#2563C9',
    dark: false,
    modes: ['flat', 'globe', 'flyover'],
    tags: ['all', 'road', 'flight', 'city_walk', 'rail'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Sunlit Coast',
  },
  {
    id: 'ink-atlas',
    name: 'Ink Atlas',
    ocean: '#E8EEF5',
    land: '#FAFBFD',
    landAlt: '#EFF3F8',
    border: '#607188',
    grid: 'rgba(32,45,64,0.12)',
    text: '#162030',
    accent: '#1E40AF',
    dark: false,
    modes: ['flat', 'globe', 'flyover'],
    tags: ['all', 'rail', 'city_walk', 'road'],
    supportsTerrain: false,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Ink Atlas',
  },
  {
    id: 'sentinel-earth',
    name: 'Sentinel Relief',
    ocean: '#18364C',
    land: '#4E6B48',
    landAlt: '#6E7B52',
    border: 'rgba(255,255,255,0.28)',
    grid: 'rgba(255,255,255,0.1)',
    text: '#F8FAFC',
    accent: '#38BDF8',
    dark: true,
    modes: ['flat', 'globe', 'flyover'],
    tags: ['all', 'flight', 'hiking', 'water'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Natural Earth Bathymetry & Relief • AtlasCut',
  },
  {
    id: 'illustrated-towns',
    name: 'Illustrated Towns',
    ocean: '#9FD2E3',
    land: '#F7EFE1',
    landAlt: '#EADCC6',
    border: '#CBB99E',
    grid: 'rgba(130,105,70,0.12)',
    text: '#3A2E21',
    accent: '#D97706',
    dark: false,
    modes: ['flat'],
    tags: ['all', 'city_walk', 'cycling', 'road'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Illustrated',
  },
  {
    id: 'twilight-harbor',
    name: 'Twilight Harbor',
    ocean: '#13213A',
    land: '#223452',
    landAlt: '#2B4063',
    border: '#465D82',
    grid: 'rgba(148,163,184,0.14)',
    text: '#E2E8F0',
    accent: '#60A5FA',
    dark: true,
    modes: ['flat', 'globe'],
    tags: ['all', 'water', 'flight', 'city_walk'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Twilight',
  },
  {
    id: 'vintage-atlas',
    name: 'Vintage Atlas',
    ocean: '#D5D8C8',
    land: '#EDE2C8',
    landAlt: '#DFCFAF',
    border: '#9C8563',
    grid: 'rgba(110,88,58,0.18)',
    text: '#3E2F1C',
    accent: '#9A3412',
    dark: false,
    modes: ['flat', 'globe'],
    tags: ['all', 'rail', 'road', 'water'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Vintage',
  },
  {
    id: 'quiet-streets',
    name: 'Quiet Streets',
    ocean: '#D9E5F0',
    land: '#F7F8FA',
    landAlt: '#ECEFF4',
    border: '#CBD5E1',
    grid: 'rgba(100,116,139,0.1)',
    text: '#334155',
    accent: '#3B82F6',
    dark: false,
    modes: ['flat'],
    tags: ['all', 'city_walk', 'cycling'],
    supportsTerrain: false,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Quiet Streets',
  },
  {
    id: 'daylight-roads',
    name: 'Daylight Roads',
    ocean: '#A5D8F3',
    land: '#F4F3EE',
    landAlt: '#E5E3DA',
    border: '#B8B8B0',
    grid: 'rgba(71,85,105,0.12)',
    text: '#1E293B',
    accent: '#EA580C',
    dark: false,
    modes: ['flat', 'flyover'],
    tags: ['all', 'road', 'cycling'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Daylight',
  },
  {
    id: 'slate-coast',
    name: 'Slate Coast',
    ocean: '#475E75',
    land: '#CBD5E1',
    landAlt: '#94A3B8',
    border: '#64748B',
    grid: 'rgba(30,41,59,0.14)',
    text: '#0F172A',
    accent: '#0284C7',
    dark: false,
    modes: ['flat', 'globe'],
    tags: ['all', 'water', 'hiking'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Slate',
  },
  {
    id: 'field-journal',
    name: 'Field Journal',
    ocean: '#C9DFDC',
    land: '#F6F1E5',
    landAlt: '#E6DEC8',
    border: '#8B806B',
    grid: 'rgba(100,90,72,0.16)',
    text: '#2F2A22',
    accent: '#15803D',
    dark: false,
    modes: ['flat'],
    tags: ['all', 'hiking', 'cycling'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Field Journal',
  },
  {
    id: 'ridge-trails',
    name: 'Ridge Trails',
    ocean: '#99C7D8',
    land: '#E5ECD9',
    landAlt: '#CBD9B8',
    border: '#768B66',
    grid: 'rgba(63,82,53,0.16)',
    text: '#1F3019',
    accent: '#B45309',
    dark: false,
    modes: ['flat', 'flyover'],
    tags: ['all', 'hiking', 'skiing'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Ridge Trails',
  },
  {
    id: 'harbor-blue',
    name: 'Harbor Blue',
    ocean: '#2563A6',
    land: '#EBF3FA',
    landAlt: '#D5E5F5',
    border: '#7AA3CC',
    grid: 'rgba(255,255,255,0.16)',
    text: '#0F2744',
    accent: '#F59E0B',
    dark: false,
    modes: ['flat', 'globe'],
    tags: ['all', 'water', 'flight'],
    supportsTerrain: false,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Harbor',
  },
  {
    id: 'amber-afterglow',
    name: 'Amber Afterglow',
    ocean: '#2D2638',
    land: '#4A3844',
    landAlt: '#634750',
    border: '#9E736E',
    grid: 'rgba(251,191,36,0.12)',
    text: '#FEF3C7',
    accent: '#F59E0B',
    dark: true,
    modes: ['flat', 'globe'],
    tags: ['all', 'road', 'flight'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Afterglow',
  },
  {
    id: 'sorbet-streets',
    name: 'Sorbet Streets',
    ocean: '#BEE9E8',
    land: '#FFF1E6',
    landAlt: '#FAD2E1',
    border: '#E29578',
    grid: 'rgba(131,197,190,0.2)',
    text: '#3D2B3D',
    accent: '#E11D48',
    dark: false,
    modes: ['flat'],
    tags: ['all', 'city_walk', 'cycling'],
    supportsTerrain: false,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Sorbet',
  },
  {
    id: 'mariners-chart',
    name: "Mariner's Chart",
    ocean: '#BCE0E6',
    land: '#F9F5E3',
    landAlt: '#ECE4C8',
    border: '#2B5B6C',
    grid: 'rgba(43,91,108,0.2)',
    text: '#13323E',
    accent: '#DC2626',
    dark: false,
    modes: ['flat', 'globe'],
    tags: ['all', 'water'],
    supportsTerrain: false,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Chart',
  },
  {
    id: 'frost-atlas',
    name: 'Frost Atlas',
    ocean: '#CFE4F2',
    land: '#F7FAFD',
    landAlt: '#E2EDF7',
    border: '#8EB2CE',
    grid: 'rgba(91,131,166,0.18)',
    text: '#16324A',
    accent: '#0284C7',
    dark: false,
    modes: ['flat', 'globe', 'flyover'],
    tags: ['all', 'skiing', 'hiking', 'flight'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Frost',
  },
  {
    id: 'greenway-trail',
    name: 'Greenway Trail',
    ocean: '#A4D4CC',
    land: '#EBF5DF',
    landAlt: '#D5E8BE',
    border: '#6E9B5B',
    grid: 'rgba(67,108,52,0.14)',
    text: '#1D3316',
    accent: '#16A34A',
    dark: false,
    modes: ['flat', 'flyover'],
    tags: ['all', 'cycling', 'hiking'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Greenway',
  },
  {
    id: 'rail-atlas',
    name: 'Rail Atlas',
    ocean: '#C2D5E8',
    land: '#F5F4F0',
    landAlt: '#E3E2DC',
    border: '#64748B',
    grid: 'rgba(51,65,85,0.16)',
    text: '#1E293B',
    accent: '#2563EB',
    dark: false,
    modes: ['flat'],
    tags: ['all', 'rail'],
    supportsTerrain: false,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Rail',
  },
  {
    id: 'midnight-drive',
    name: 'Midnight Drive',
    ocean: '#090F1A',
    land: '#141D2E',
    landAlt: '#1D2940',
    border: '#334155',
    grid: 'rgba(56,189,248,0.12)',
    text: '#F1F5F9',
    accent: '#38BDF8',
    dark: true,
    modes: ['flat', 'globe', 'flyover'],
    tags: ['all', 'road', 'city_walk', 'flight'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Midnight',
  },
  {
    id: 'alpine-runs',
    name: 'Alpine Runs',
    ocean: '#8CC4DE',
    land: '#FFFFFF',
    landAlt: '#E2EFF8',
    border: '#6B99B8',
    grid: 'rgba(59,106,138,0.16)',
    text: '#0F2940',
    accent: '#E11D48',
    dark: false,
    modes: ['flat', 'flyover'],
    tags: ['all', 'skiing', 'hiking'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Alpine',
  },
  {
    id: 'earth-flyover',
    name: 'Earth Flyover',
    ocean: '#1B4B6B',
    land: '#5A7B50',
    landAlt: '#7B8A5B',
    border: 'rgba(255,255,255,0.28)',
    grid: 'rgba(255,255,255,0.1)',
    text: '#FFFFFF',
    accent: '#38BDF8',
    dark: true,
    modes: ['flyover', 'globe'],
    tags: ['all', 'flight', 'road', 'hiking'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Natural Earth • AtlasCut Flyover',
  },
  {
    id: 'rose-atlas',
    name: 'Rose Atlas',
    ocean: '#F8D7E0',
    land: '#FFF5F7',
    landAlt: '#FCE7EC',
    border: '#D48FA2',
    grid: 'rgba(190,100,125,0.14)',
    text: '#4C1D2B',
    accent: '#E11D48',
    dark: false,
    modes: ['flat', 'globe', 'flyover'],
    tags: ['all', 'city_walk', 'flight'],
    supportsTerrain: false,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Rose',
  },
  {
    id: 'lilac-atlas',
    name: 'Lilac Atlas',
    ocean: '#DDD6FE',
    land: '#F5F3FF',
    landAlt: '#EDE9FE',
    border: '#9F8FEF',
    grid: 'rgba(109,40,217,0.12)',
    text: '#2E1065',
    accent: '#7C3AED',
    dark: false,
    modes: ['flat', 'globe', 'flyover'],
    tags: ['all', 'flight', 'city_walk'],
    supportsTerrain: false,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Lilac',
  },
  {
    id: 'sand-dunes',
    name: 'Sand',
    ocean: '#BFD8D2',
    land: '#F4E7CE',
    landAlt: '#E6CFA7',
    border: '#B59B70',
    grid: 'rgba(145,115,72,0.15)',
    text: '#3D2E1B',
    accent: '#C2410C',
    dark: false,
    modes: ['flat', 'globe', 'flyover'],
    tags: ['all', 'road', 'hiking'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Sand',
  },
  {
    id: 'clay-relief',
    name: 'Clay',
    ocean: '#B5CAD6',
    land: '#E8D5C8',
    landAlt: '#D7B9A6',
    border: '#9A7663',
    grid: 'rgba(120,86,68,0.14)',
    text: '#332018',
    accent: '#B91C1C',
    dark: false,
    modes: ['flat', 'globe', 'flyover'],
    tags: ['all', 'hiking', 'road'],
    supportsTerrain: true,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Clay',
  },
  {
    id: 'neon-grid',
    name: 'Neon',
    ocean: '#070B19',
    land: '#111936',
    landAlt: '#1A264E',
    border: '#00E5FF',
    grid: 'rgba(0,229,255,0.2)',
    text: '#E0F7FA',
    accent: '#FF2A85',
    dark: true,
    modes: ['flat', 'globe', 'flyover'],
    tags: ['all', 'flight', 'rail'],
    supportsTerrain: false,
    supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Neon',
  },
  {
    id: 'chromakey-blue',
    name: 'Chromakey Blue',
    ocean: '#0047FF',
    land: '#0038CC',
    landAlt: '#0030B0',
    border: '#2B6BFF',
    grid: 'rgba(255,255,255,0.08)',
    text: '#FFFFFF',
    accent: '#FACC15',
    dark: true,
    chromakey: true,
    modes: ['flat', 'globe'],
    tags: ['all'],
    supportsTerrain: false,
    supportsLocalLabels: false,
    credit: 'AtlasCut Chromakey Blue',
  },
  {
    id: 'chromakey-green',
    name: 'Chromakey Green',
    ocean: '#00B140',
    land: '#009636',
    landAlt: '#007E2D',
    border: '#2BD468',
    grid: 'rgba(255,255,255,0.08)',
    text: '#FFFFFF',
    accent: '#FDE047',
    dark: true,
    chromakey: true,
    modes: ['flat', 'globe'],
    tags: ['all'],
    supportsTerrain: false,
    supportsLocalLabels: false,
    credit: 'AtlasCut Chromakey Green',
  },
  {
    id: 'relic-atlas', name: 'Relic Atlas', ocean: '#987951', land: '#f4deb2', landAlt: '#ac8450',
    border: '#ac8450', grid: '#15263d12', text: '#202d40', accent: '#205ab5', dark: false,
    modes: ['flat','globe'], tags: ['all','road'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Relic Atlas',
  },
  {
    id: 'rust-horizon', name: 'Rust Horizon', ocean: '#613e38', land: '#d38762', landAlt: '#844b36',
    border: '#844b36', grid: '#15263d12', text: '#202d40', accent: '#205ab5', dark: false,
    modes: ['flat','globe'], tags: ['all','flight'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Rust Horizon',
  },
  {
    id: 'backcountry', name: 'Backcountry', ocean: '#b4d4d0', land: '#abc297', landAlt: '#667e58',
    border: '#667e58', grid: '#15263d12', text: '#202d40', accent: '#205ab5', dark: false,
    modes: ['flat','globe'], tags: ['all','hiking'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Backcountry',
  },
  {
    id: 'road-atlas', name: 'Road Atlas', ocean: '#a4cbe4', land: '#fff4da', landAlt: '#d99973',
    border: '#d99973', grid: '#15263d12', text: '#202d40', accent: '#205ab5', dark: false,
    modes: ['flat','globe'], tags: ['all','road'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Road Atlas',
  },
  {
    id: 'pale-streets', name: 'Pale Streets', ocean: '#d1e6f0', land: '#f9fcfc', landAlt: '#b4c9d3',
    border: '#b4c9d3', grid: '#15263d12', text: '#202d40', accent: '#205ab5', dark: false,
    modes: ['flat','globe'], tags: ['all','city_walk'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Pale Streets',
  },
  {
    id: 'dark-grid', name: 'Dark Grid', ocean: '#091322', land: '#213450', landAlt: '#41617e',
    border: '#41617e', grid: '#ffffff12', text: '#ffffff', accent: '#ffbd68', dark: true,
    modes: ['flat','globe'], tags: ['all','flight'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Dark Grid',
  },
  {
    id: 'clear-route', name: 'Clear Route', ocean: '#eeeeee', land: '#ffffff', landAlt: '#c0c5ca',
    border: '#c0c5ca', grid: '#15263d12', text: '#202d40', accent: '#205ab5', dark: false,
    modes: ['flat','globe'], tags: ['all','cycling'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Clear Route',
  },
  {
    id: 'survey-paper', name: 'Survey Paper', ocean: '#e3dbc7', land: '#faf5ea', landAlt: '#ac9c7e',
    border: '#ac9c7e', grid: '#15263d12', text: '#202d40', accent: '#205ab5', dark: false,
    modes: ['flat','globe'], tags: ['all','hiking'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Survey Paper',
  },
  {
    id: 'timber-pass', name: 'Timber Pass', ocean: '#608890', land: '#577150', landAlt: '#334f42',
    border: '#334f42', grid: '#ffffff12', text: '#ffffff', accent: '#ffbd68', dark: true,
    modes: ['flat','globe'], tags: ['all','skiing'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Timber Pass',
  },
  {
    id: 'tidal-ink', name: 'Tidal Ink', ocean: '#122e45', land: '#436077', landAlt: '#88adbb',
    border: '#88adbb', grid: '#ffffff12', text: '#ffffff', accent: '#ffbd68', dark: true,
    modes: ['flat','globe'], tags: ['all','water'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Tidal Ink',
  },
  {
    id: 'city-lanterns', name: 'City Lanterns', ocean: '#27243a', land: '#594463', landAlt: '#d4ab80',
    border: '#d4ab80', grid: '#ffffff12', text: '#ffffff', accent: '#ffbd68', dark: true,
    modes: ['flat','globe'], tags: ['all','city_walk'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut City Lanterns',
  },
  {
    id: 'candy-district', name: 'Candy District', ocean: '#a9cefb', land: '#ffc9d9', landAlt: '#bd83ad',
    border: '#bd83ad', grid: '#15263d12', text: '#202d40', accent: '#205ab5', dark: false,
    modes: ['flat','globe'], tags: ['all','rail'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Candy District',
  },
  {
    id: 'glacier-passage', name: 'Glacier Passage', ocean: '#377599', land: '#d6f0f9', landAlt: '#88bcc9',
    border: '#88bcc9', grid: '#15263d12', text: '#202d40', accent: '#205ab5', dark: false,
    modes: ['flat','globe'], tags: ['all','skiing'],
    supportsTerrain: false, supportsLocalLabels: true,
    credit: 'Map data © Natural Earth • AtlasCut Glacier Passage',
  },
];

export function getMapStyle(id: string): MapStylePreset {
  return MAP_STYLES.find((s) => s.id === id) ?? MAP_STYLES[0]!;
}

export type VehicleCategory =
  | 'all'
  | 'passenger-aircraft'
  | 'private-jet'
  | 'helicopter'
  | 'car'
  | 'suv'
  | 'motorcycle'
  | 'bus'
  | 'train'
  | 'cruise-ship'
  | 'boat'
  | 'walking-cycling'
  | 'other';

export const VEHICLE_CATEGORY_LABELS: Array<{ id: VehicleCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'passenger-aircraft', label: 'Passenger Aircraft' },
  { id: 'private-jet', label: 'Private Jets' },
  { id: 'helicopter', label: 'Helicopters' },
  { id: 'car', label: 'Cars' },
  { id: 'suv', label: 'SUVs' },
  { id: 'motorcycle', label: 'Motorcycles' },
  { id: 'bus', label: 'Buses' },
  { id: 'train', label: 'Trains' },
  { id: 'cruise-ship', label: 'Cruise Ships' },
  { id: 'boat', label: 'Boats' },
  { id: 'walking-cycling', label: 'Walking & Cycling' },
  { id: 'other', label: 'Markers' },
];

export type GlbArchetype =
  | 'airliner'
  | 'private-jet'
  | 'helicopter'
  | 'car'
  | 'suv'
  | 'motorcycle'
  | 'bus'
  | 'train'
  | 'cruise-ship'
  | 'boat'
  | 'bicycle'
  | 'walker'
  | 'dot'
  | 'blank';

export interface VehicleModelMeta {
  id: string;
  name: string;
  category: VehicleCategory;
  archetype: GlbArchetype;
  pro?: boolean;
  primaryColor: string;
  accentColor: string;
  colorCustomizable?: boolean;
  isBlank?: boolean;
  license?: string;
}

export const VEHICLE_MODELS: VehicleModelMeta[] = [
  // Quick defaults preserving core slot availability
  { id: 'blank', name: 'Blank', category: 'other', archetype: 'blank', primaryColor: '#607188', accentColor: '#94A3B8', isBlank: true, license: 'AtlasCut CC0' },
  { id: 'dot', name: 'Route Dot', category: 'other', archetype: 'dot', primaryColor: '#2563C9', accentColor: '#FFFFFF', colorCustomizable: true, license: 'AtlasCut CC0' },
  { id: 'car', name: 'Car', category: 'car', archetype: 'car', primaryColor: '#EF4444', accentColor: '#1E293B', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'airplane', name: 'Airplane', category: 'passenger-aircraft', archetype: 'airliner', primaryColor: '#F8FAFC', accentColor: '#2563C9', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'airliner', name: 'Jet Airliner', category: 'passenger-aircraft', archetype: 'airliner', primaryColor: '#F8FAFC', accentColor: '#1D4ED8', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'train', name: 'Train', category: 'train', archetype: 'train', primaryColor: '#0EA5E9', accentColor: '#0F172A', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },

  // Passenger Aircraft & Private Jets & Helicopters
  { id: 'private-jet', name: 'Executive Jet', category: 'private-jet', archetype: 'private-jet', primaryColor: '#F1F5F9', accentColor: '#0F172A', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'learjet', name: 'Light Charter Jet', category: 'private-jet', archetype: 'private-jet', primaryColor: '#E2E8F0', accentColor: '#B45309', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'helicopter', name: 'Touring Helicopter', category: 'helicopter', archetype: 'helicopter', primaryColor: '#334155', accentColor: '#38BDF8', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'rescue-heli', name: 'Alpine Helicopter', category: 'helicopter', archetype: 'helicopter', primaryColor: '#DC2626', accentColor: '#FACC15', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },

  // Road: Cars, SUVs, Motorcycles, Buses
  { id: 'taxi', name: 'City Cab', category: 'car', archetype: 'car', primaryColor: '#FACC15', accentColor: '#111827', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'suv', name: 'Expedition SUV', category: 'suv', archetype: 'suv', primaryColor: '#1E3A5F', accentColor: '#94A3B8', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'camper', name: 'Overland 4x4', category: 'suv', archetype: 'suv', primaryColor: '#EA580C', accentColor: '#FFF7ED', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'motorcycle', name: 'Touring Motorcycle', category: 'motorcycle', archetype: 'motorcycle', primaryColor: '#DC2626', accentColor: '#0F172A', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'scooter', name: 'City Scooter', category: 'motorcycle', archetype: 'motorcycle', primaryColor: '#0D9488', accentColor: '#F8FAFC', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'bus', name: 'Coach Bus', category: 'bus', archetype: 'bus', primaryColor: '#F59E0B', accentColor: '#1E293B', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'double-decker', name: 'Sightseeing Bus', category: 'bus', archetype: 'bus', primaryColor: '#B91C1C', accentColor: '#F8FAFC', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },

  // Rail
  { id: 'fast-train', name: 'Bullet Train', category: 'train', archetype: 'train', primaryColor: '#F8FAFC', accentColor: '#2563EB', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'metro', name: 'Metro Tram', category: 'train', archetype: 'train', primaryColor: '#6366F1', accentColor: '#E0E7FF', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },

  // Cruise Ships & Boats
  { id: 'cruise-ship', name: 'Ocean Liner', category: 'cruise-ship', archetype: 'cruise-ship', primaryColor: '#FFFFFF', accentColor: '#1E40AF', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'ferry', name: 'Coastal Ferry', category: 'cruise-ship', archetype: 'cruise-ship', primaryColor: '#0F766E', accentColor: '#F8FAFC', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'sailboat', name: 'Sailing Yacht', category: 'boat', archetype: 'boat', primaryColor: '#F8FAFC', accentColor: '#0284C7', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'speedboat', name: 'Runabout Boat', category: 'boat', archetype: 'boat', primaryColor: '#E11D48', accentColor: '#F8FAFC', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },

  // Walking & Cycling
  { id: 'bike', name: 'Road Bicycle', category: 'walking-cycling', archetype: 'bicycle', primaryColor: '#10B981', accentColor: '#0F172A', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'walker', name: 'Hiker', category: 'walking-cycling', archetype: 'walker', primaryColor: '#8B5CF6', accentColor: '#F5F3FF', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
  { id: 'runner', name: 'Trail Runner', category: 'walking-cycling', archetype: 'walker', primaryColor: '#F97316', accentColor: '#FFF7ED', colorCustomizable: true, license: 'AtlasCut Procedural PBR GLB (CC0)' },
];

export function getVehicleModel(id: string): VehicleModelMeta {
  return VEHICLE_MODELS.find((m) => m.id === id) ?? VEHICLE_MODELS[2]!;
}

export type SignGroup = 'seasonal' | 'boards' | 'route' | 'outdoor' | 'travel' | 'media';

export interface SignTemplateMeta {
  style: string;
  label: string;
  group: SignGroup;
  defaultColor: string;
  glyph: string;
  boardShape: 'pill' | 'pointer' | 'standing' | 'callout' | 'dark' | 'plaque' | 'plain' | 'badge';
}

export const SIGN_CATALOG: SignTemplateMeta[] = [
  // Seasonal (6 festive motifs)
  { style: 'festive-tree', label: 'Winter Pine', group: 'seasonal', defaultColor: '#15803D', glyph: '🎄', boardShape: 'badge' },
  { style: 'festive-snow', label: 'Snowflake', group: 'seasonal', defaultColor: '#0284C7', glyph: '❄️', boardShape: 'badge' },
  { style: 'festive-gift', label: 'Holiday Gift', group: 'seasonal', defaultColor: '#DC2626', glyph: '🎁', boardShape: 'badge' },
  { style: 'festive-star', label: 'North Star', group: 'seasonal', defaultColor: '#D97706', glyph: '⭐', boardShape: 'badge' },
  { style: 'festive-bell', label: 'Sleigh Bell', group: 'seasonal', defaultColor: '#B45309', glyph: '🔔', boardShape: 'badge' },
  { style: 'festive-lantern', label: 'Lantern', group: 'seasonal', defaultColor: '#E11D48', glyph: '🏮', boardShape: 'badge' },
  // Boards (7 designs)
  { style: 'board-plain', label: 'Plain Board', group: 'boards', defaultColor: '#202D40', glyph: '▭', boardShape: 'plain' },
  { style: 'board-standing', label: 'Standing Post', group: 'boards', defaultColor: '#2563C9', glyph: '🪧', boardShape: 'standing' },
  { style: 'board-pointer', label: 'Pointer Arrow', group: 'boards', defaultColor: '#0F766E', glyph: '➤', boardShape: 'pointer' },
  { style: 'board-pill', label: 'Pill Tag', group: 'boards', defaultColor: '#2563C9', glyph: '💊', boardShape: 'pill' },
  { style: 'board-callout', label: 'Callout Bubble', group: 'boards', defaultColor: '#7C3AED', glyph: '💬', boardShape: 'callout' },
  { style: 'board-dark', label: 'Dark Slate', group: 'boards', defaultColor: '#0F172A', glyph: '■', boardShape: 'dark' },
  { style: 'board-plaque', label: 'Brass Plaque', group: 'boards', defaultColor: '#92400E', glyph: '🏛️', boardShape: 'plaque' },
  // Route
  { style: 'route-start', label: 'Start', group: 'route', defaultColor: '#16A34A', glyph: '▶', boardShape: 'pill' },
  { style: 'route-finish', label: 'Finish', group: 'route', defaultColor: '#DC2626', glyph: '🏁', boardShape: 'pill' },
  { style: 'route-summit', label: 'Summit', group: 'route', defaultColor: '#4338CA', glyph: '⛰️', boardShape: 'standing' },
  { style: 'route-milestone', label: 'Milestone', group: 'route', defaultColor: '#0284C7', glyph: '📍', boardShape: 'pointer' },
  { style: 'route-checkpoint', label: 'Checkpoint', group: 'route', defaultColor: '#D97706', glyph: '✓', boardShape: 'pill' },
  // Outdoor
  { style: 'outdoor-camp', label: 'Camp', group: 'outdoor', defaultColor: '#15803D', glyph: '⛺', boardShape: 'badge' },
  { style: 'outdoor-mountain', label: 'Mountain', group: 'outdoor', defaultColor: '#475569', glyph: '🏔️', boardShape: 'badge' },
  { style: 'outdoor-water', label: 'Water', group: 'outdoor', defaultColor: '#0284C7', glyph: '🌊', boardShape: 'badge' },
  { style: 'outdoor-viewpoint', label: 'Viewpoint', group: 'outdoor', defaultColor: '#7C3AED', glyph: '🔭', boardShape: 'badge' },
  { style: 'outdoor-warning', label: 'Warning', group: 'outdoor', defaultColor: '#EA580C', glyph: '⚠️', boardShape: 'badge' },
  { style: 'outdoor-hazard', label: 'Hazard', group: 'outdoor', defaultColor: '#DC2626', glyph: '⚡', boardShape: 'badge' },
  // Travel
  { style: 'travel-pin', label: 'Pin', group: 'travel', defaultColor: '#E11D48', glyph: '📌', boardShape: 'badge' },
  { style: 'travel-hotel', label: 'Hotel', group: 'travel', defaultColor: '#2563C9', glyph: '🏨', boardShape: 'badge' },
  { style: 'travel-dining', label: 'Dining', group: 'travel', defaultColor: '#D97706', glyph: '🍽️', boardShape: 'badge' },
  { style: 'travel-transit', label: 'Transit', group: 'travel', defaultColor: '#0D9488', glyph: '🚉', boardShape: 'badge' },
  // Media
  { style: 'media-photo', label: 'Photo Spot', group: 'media', defaultColor: '#2563C9', glyph: '📷', boardShape: 'badge' },
  { style: 'media-custom', label: 'Custom Image', group: 'media', defaultColor: '#6366F1', glyph: '🖼️', boardShape: 'plaque' },
];
