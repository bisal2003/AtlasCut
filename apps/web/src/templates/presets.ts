import { createEmptyProject, createId, Project } from '@travel-studio/project';
import { FIXTURE_PLACES } from '@travel-studio/geo';

export interface SeasonalBannerConfig {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHash: string;
  gradient: string;
  accentGlyph: string;
}

export const SEASONAL_ARTWORK: SeasonalBannerConfig = {
  id: 'winter-2026',
  eyebrow: 'SEASONAL COLLECTION',
  title: 'Chart a Snowy Nordic Expedition',
  subtitle: 'Crisp winter styles, falling snow weather, and animated pins ready in one click.',
  ctaLabel: 'Try Winter Journey',
  ctaHash: '#editor?template=rovaniemi-christmas',
  gradient: 'linear-gradient(135deg, #14532D 0%, #166534 55%, #0F766E 100%)',
  accentGlyph: '❄️',
};

export interface TemplateDefinition {
  id: string;
  title: string;
  category: 'Seasonal' | 'Road Trip' | 'Rail' | 'Flight' | 'City Walk';
  durationLabel: string;
  ratio: '16:9' | '9:16' | '1:1';
  accentColor: string;
  summary: string;
  buildProject: () => Project;
}

function findPlace(name: string) {
  return FIXTURE_PLACES.find((p) => p.name.toLowerCase() === name.toLowerCase())!;
}

export const TEMPLATES_CATALOG: TemplateDefinition[] = [
  {
    id: 'rovaniemi-christmas',
    title: 'Arctic Winter Express',
    category: 'Seasonal',
    durationLabel: '0:14',
    ratio: '16:9',
    accentColor: '#0284C7',
    summary: 'Helsinki to Rovaniemi and Tromsø with snow weather and Frost Atlas.',
    buildProject: () => {
      const hel = findPlace('Helsinki');
      const rvn = findPlace('Rovaniemi');
      const tos = findPlace('Tromsø');
      const s1 = createId('stop');
      const s2 = createId('stop');
      const s3 = createId('stop');
      return createEmptyProject({
        title: 'Arctic Winter Express',
        stops: [
          { id: s1, placeId: hel.providerId, point: hel.point, name: hel.name, label: hel.name, country: hel.country, iso2: hel.iso2, regionId: hel.regionId, media: [] },
          { id: s2, placeId: rvn.providerId, point: rvn.point, name: rvn.name, label: 'Rovaniemi', country: rvn.country, iso2: rvn.iso2, regionId: rvn.regionId, media: [] },
          { id: s3, placeId: tos.providerId, point: tos.point, name: tos.name, label: tos.name, country: tos.country, iso2: tos.iso2, regionId: tos.regionId, media: [] },
        ],
        legs: [
          { id: createId('leg'), from: s1, to: s2, kind: 'direct', path: [hel.point, rvn.point], modelId: 'train', avatarIds: [], weather: 'snow' },
          { id: createId('leg'), from: s2, to: s3, kind: 'direct', path: [rvn.point, tos.point], modelId: 'car', avatarIds: [], weather: 'snow' },
        ],
        signs: [
          { id: createId('sign'), point: rvn.point, style: 'festive-snow', title: 'Arctic Circle', show: 'always' },
        ],
        settings: {
          ...createEmptyProject().settings,
          styleId: 'frost-atlas',
          lineColor: '#0284C7',
          flags: true,
          recap: { enabled: true, theme: 'glass', title: 'Winter Expedition' },
        },
      });
    },
  },
  {
    id: 'london-paris-classic',
    title: 'Channel Express',
    category: 'Rail',
    durationLabel: '0:09',
    ratio: '16:9',
    accentColor: '#2563C9',
    summary: 'Classic London to Paris crossing in Sunlit Coast.',
    buildProject: () => {
      const lon = findPlace('London');
      const par = findPlace('Paris');
      const s1 = createId('stop');
      const s2 = createId('stop');
      return createEmptyProject({
        title: 'London to Paris',
        stops: [
          { id: s1, placeId: lon.providerId, point: lon.point, name: lon.name, label: lon.name, country: lon.country, iso2: lon.iso2, regionId: lon.regionId, media: [] },
          { id: s2, placeId: par.providerId, point: par.point, name: par.name, label: par.name, country: par.country, iso2: par.iso2, regionId: par.regionId, media: [] },
        ],
        legs: [
          { id: createId('leg'), from: s1, to: s2, kind: 'direct', path: [lon.point, par.point], modelId: 'train', avatarIds: [], weather: 'none' },
        ],
      });
    },
  },
  {
    id: 'pacific-coast-drive',
    title: 'Pacific Coast Flyover',
    category: 'Road Trip',
    durationLabel: '0:12',
    ratio: '9:16',
    accentColor: '#EA580C',
    summary: 'San Francisco to Los Angeles & Las Vegas in vertical 9:16 Flyover.',
    buildProject: () => {
      const sf = findPlace('San Francisco');
      const la = findPlace('Los Angeles');
      const lv = findPlace('Las Vegas');
      const s1 = createId('stop');
      const s2 = createId('stop');
      const s3 = createId('stop');
      return createEmptyProject({
        title: 'West Coast Loop',
        stops: [
          { id: s1, placeId: sf.providerId, point: sf.point, name: sf.name, label: sf.name, country: sf.country, iso2: sf.iso2, regionId: sf.regionId, media: [] },
          { id: s2, placeId: la.providerId, point: la.point, name: la.name, label: la.name, country: la.country, iso2: la.iso2, regionId: la.regionId, media: [] },
          { id: s3, placeId: lv.providerId, point: lv.point, name: lv.name, label: lv.name, country: lv.country, iso2: lv.iso2, regionId: lv.regionId, media: [] },
        ],
        legs: [
          { id: createId('leg'), from: s1, to: s2, kind: 'direct', path: [sf.point, la.point], modelId: 'car', avatarIds: [], weather: 'none' },
          { id: createId('leg'), from: s2, to: s3, kind: 'direct', path: [la.point, lv.point], modelId: 'car', avatarIds: [], weather: 'none' },
        ],
        settings: {
          ...createEmptyProject().settings,
          ratio: '9:16',
          mode: 'flyover',
          styleId: 'earth-flyover',
          lineColor: '#F97316',
          recap: { enabled: true, theme: 'magazine', title: 'West Coast' },
        },
      });
    },
  },
  {
    id: 'northeast-india-loop',
    title: 'Brahmaputra to Bay',
    category: 'Flight',
    durationLabel: '0:11',
    ratio: '1:1',
    accentColor: '#16A34A',
    summary: 'Silchar → Guwahati → Kolkata square format journey.',
    buildProject: () => {
      const sil = findPlace('Silchar');
      const gau = findPlace('Guwahati');
      const ccu = findPlace('Kolkata');
      const s1 = createId('stop');
      const s2 = createId('stop');
      const s3 = createId('stop');
      return createEmptyProject({
        title: 'Northeast India',
        stops: [
          { id: s1, placeId: sil.providerId, point: sil.point, name: sil.name, label: sil.name, country: sil.country, iso2: sil.iso2, regionId: sil.regionId, media: [] },
          { id: s2, placeId: gau.providerId, point: gau.point, name: gau.name, label: gau.name, country: gau.country, iso2: gau.iso2, regionId: gau.regionId, media: [] },
          { id: s3, placeId: ccu.providerId, point: ccu.point, name: ccu.name, label: ccu.name, country: ccu.country, iso2: ccu.iso2, regionId: ccu.regionId, media: [] },
        ],
        legs: [
          { id: createId('leg'), from: s1, to: s2, kind: 'direct', path: [sil.point, gau.point], modelId: 'car', avatarIds: [], weather: 'none' },
          { id: createId('leg'), from: s2, to: s3, kind: 'direct', path: [gau.point, ccu.point], modelId: 'airplane', avatarIds: [], weather: 'none' },
        ],
        settings: {
          ...createEmptyProject().settings,
          ratio: '1:1',
          styleId: 'greenway-trail',
        },
      });
    },
  },
];

export interface GuideCardItem {
  id: string;
  tag: string;
  title: string;
  description: string;
  actionHash: string;
  gradient: string;
}

export const GUIDES_CAROUSEL: GuideCardItem[] = [
  {
    id: 'guide-winter',
    tag: 'Seasonal',
    title: 'Winter & Holiday Styles',
    description: 'Pair Frost Atlas with snow particles and festive route pins.',
    actionHash: '#editor?template=rovaniemi-christmas',
    gradient: 'linear-gradient(135deg, #0369A1, #0EA5E9)',
  },
  {
    id: 'guide-split-blend',
    tag: 'Media',
    title: 'Photo & Split-Blend Video',
    description: 'Anchor photos to stops or blend trip footage along frame edges.',
    actionHash: '#editor',
    gradient: 'linear-gradient(135deg, #6D28D9, #9333EA)',
  },
  {
    id: 'guide-featured',
    tag: 'Featured',
    title: '3D Globe & Flyover Mode',
    description: 'Switch projections and tune camera angle & distance in Motion.',
    actionHash: '#editor?new=flyover',
    gradient: 'linear-gradient(135deg, #0F172A, #1E3A8A)',
  },
  {
    id: 'guide-start',
    tag: 'Getting Started',
    title: 'From Two Cities to MP4',
    description: 'Pick two stops, hit Next, customize vehicles, and export.',
    actionHash: '#editor',
    gradient: 'linear-gradient(135deg, #1D4ED8, #2563EB)',
  },
  {
    id: 'guide-glinks',
    tag: 'Import',
    title: 'Google Maps & GPX Tracks',
    description: 'Bring existing directions URLs or GPS track files into the canvas.',
    actionHash: '#editor?import=google',
    gradient: 'linear-gradient(135deg, #047857, #10B981)',
  },
  {
    id: 'guide-roadtrips',
    tag: 'Road Trips',
    title: 'Bend & Draw Custom Paths',
    description: 'Drag any leg midpoint or draw freehand waypoints across the map.',
    actionHash: '#editor',
    gradient: 'linear-gradient(135deg, #B45309, #F59E0B)',
  },
];
