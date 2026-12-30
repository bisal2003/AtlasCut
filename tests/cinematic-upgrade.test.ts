import { describe, expect, it } from 'vitest';
import {
  applyPresetDefaults,
  applyProjectCommand,
  createEmptyProject,
  migrateProject,
  PRESET_CONFIGS,
} from '@travel-studio/project';
import {
  buildCurvedFlightArc,
  buildFixtureDriveRoute,
  buildWindingLandPath,
  createBrowserGeoAdapter,
  FIXTURE_PLACES,
} from '@travel-studio/geo';
import { compileProject, sampleTimelineForProject } from '@travel-studio/timeline';
import { VEHICLE_CATEGORY_LABELS, VEHICLE_MODELS } from '@travel-studio/render';

function place(name: string) {
  const p = FIXTURE_PLACES.find((f) => f.name === name);
  if (!p) throw new Error(`Missing fixture ${name}`);
  return {
    placeId: p.providerId,
    point: p.point,
    name: p.name,
    label: `${p.country}, ${p.name}`,
    country: p.country,
    iso2: p.iso2,
    regionId: p.regionId,
  };
}

describe('Cinematic presets, banking physics, multi-mode routing & vehicle catalog', () => {
  it('Migrates legacy projects and applies satellite-flyover and dark-tracker presets safely', () => {
    const legacy = migrateProject({ id: 'old_1', title: 'Legacy' });
    expect(legacy.schema).toBe(1);
    expect(legacy.settings.presetId).toBe('classic');

    const sat = applyPresetDefaults(legacy.settings, 'satellite-flyover');
    expect(sat.mode).toBe('flyover');
    expect(sat.terrain).toBe(true);
    expect(sat.trailStyle).toBe('cyan-glow');
    expect(sat.recap.layout).toBe('bottom-strip');

    let proj = createEmptyProject();
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Silchar') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Bengaluru') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Chennai') });
    proj = applyProjectCommand(proj, {
      type: 'APPLY_PRESET',
      presetId: 'dark-tracker',
      updateLegModel: true,
    });

    expect(proj.settings.presetId).toBe('dark-tracker');
    expect(proj.settings.badgeStyle).toBe('red-pill');
    expect(proj.legs.every((l) => l.modelId === PRESET_CONFIGS['dark-tracker'].defaultModelId)).toBe(true);
  });

  it('Compiles frame-0 teaser, turn banking, climb pitch, and animated recap counter deterministically', () => {
    let proj = createEmptyProject();
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Silchar') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Bengaluru') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Chennai') });
    proj = applyProjectCommand(proj, {
      type: 'APPLY_PRESET',
      presetId: 'dark-tracker',
      updateLegModel: true,
    });

    const plan = compileProject(proj);
    const teaser = sampleTimelineForProject(proj, plan, 0);
    expect(teaser.isTeaserFrame).toBe(true);
    expect(teaser.cinematicPhase).toBe('teaser');
    expect(teaser.vehicleVisible).toBe(true);

    const holdTurn = plan.shots.find((s) => s.kind === 'hold' && s.stopIndex === 1)!;
    const turnMid = sampleTimelineForProject(proj, plan, (holdTurn.startMs + holdTurn.endMs) / 2);
    expect(turnMid.cinematicPhase).toBe('turn');
    expect(Math.abs(turnMid.vehicleRollDeg)).toBeGreaterThan(2);

    const leg0 = plan.shots.find((s) => s.kind === 'leg' && s.legIndex === 0)!;
    const climb = sampleTimelineForProject(proj, plan, leg0.startMs + 200);
    expect(climb.vehiclePitchDeg).toBeGreaterThan(0);

    const recap = plan.shots.find((s) => s.kind === 'recap')!;
    const recapStart = sampleTimelineForProject(proj, plan, recap.startMs + 50);
    const recapEnd = sampleTimelineForProject(proj, plan, recap.endMs);
    expect(recapEnd.recapDisplayDistanceM).toBeGreaterThanOrEqual(recapStart.recapDisplayDistanceM);
    expect(recapEnd.recapDisplayDistanceM).toBeCloseTo(plan.totalDistanceM, 1);
  });

  it('Covers all 11 requested vehicle categories and supports rail/marine/strict road errors', async () => {
    const requiredCats = [
      'passenger-aircraft',
      'private-jet',
      'helicopter',
      'car',
      'suv',
      'motorcycle',
      'bus',
      'train',
      'cruise-ship',
      'boat',
      'walking-cycling',
    ];
    for (const cat of requiredCats) {
      expect(VEHICLE_CATEGORY_LABELS.some((c) => c.id === cat)).toBe(true);
      expect(VEHICLE_MODELS.some((m) => m.category === cat)).toBe(true);
    }

    const rail = buildFixtureDriveRoute({ from: [2.3522, 48.8566], to: [8.5417, 47.3769], profile: 'rail' });
    expect(rail.ok).toBe(true);
    expect(rail.geometry.length).toBeGreaterThan(10);

    const marine = buildFixtureDriveRoute({ from: [12.3155, 45.4408], to: [25.4615, 36.3932], profile: 'marine' });
    expect(marine.ok).toBe(true);
    expect(marine.geometry.length).toBeGreaterThan(10);

    const strictAdapter = createBrowserGeoAdapter('');
    const blocked = await strictAdapter.routeDrive({
      from: [2.3522, 48.8566],
      to: [8.5417, 47.3769],
      profile: 'driving',
      requireProvider: true,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.errorKind).toBe('network');

    // Flight paths curve off the straight chord; land paths synthesize multi-bend zigzag curves
    const arc = buildCurvedFlightArc([77.5946, 12.9716], [80.2707, 13.0827], 48);
    expect(arc.length).toBeGreaterThan(20);
    const midArcLat = arc[Math.floor(arc.length / 2)]![1];
    expect(Math.abs(midArcLat - 13.027)).toBeGreaterThan(0.05);

    const zigzag = buildWindingLandPath([2.3522, 48.8566], [8.5417, 47.3769], 0, 48);
    expect(zigzag.length).toBeGreaterThan(25);
    const lats = zigzag.map((p) => p[1] - (48.8566 + (47.3769 - 48.8566) * ((p[0] - 2.3522) / (8.5417 - 2.3522))));
    expect(Math.max(...lats)).toBeGreaterThan(0.1);
    expect(Math.min(...lats)).toBeLessThan(-0.1);
  });
});
