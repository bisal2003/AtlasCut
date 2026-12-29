import { describe, expect, it } from 'vitest';
import {
  applyProjectCommand,
  checkExportEntitlement,
  createEmptyProject,
  DEFAULT_ENTITLEMENTS,
  Media,
} from '@travel-studio/project';
import { FIXTURE_PLACES, totalLegDistanceM } from '@travel-studio/geo';
import { compileProject } from '@travel-studio/timeline';

function place(name: string) {
  const p = FIXTURE_PLACES.find((f) => f.name === name);
  if (!p) throw new Error(`Missing fixture ${name}`);
  return {
    placeId: p.providerId,
    point: p.point,
    name: p.name,
    label: p.name,
    country: p.country,
    iso2: p.iso2,
    regionId: p.regionId,
  };
}

describe('Project commands and invariants', () => {
  it('London -> Paris: 2 stops produce 1 car leg ~344 km and 2 countries; label edit preserves distance', () => {
    let proj = createEmptyProject();
    expect(proj.stops.length).toBe(0);
    expect(proj.legs.length).toBe(0);

    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('London') });
    expect(proj.stops.length).toBe(1);
    expect(proj.legs.length).toBe(0);

    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Paris') });
    expect(proj.stops.length).toBe(2);
    expect(proj.legs.length).toBe(1);
    expect(proj.legs[0]!.modelId).toBe('car');

    const distKm = totalLegDistanceM(proj.legs[0]!) / 1000;
    expect(distKm).toBeGreaterThan(335);
    expect(distKm).toBeLessThan(355);

    const planBefore = compileProject(proj);
    expect(planBefore.distinctCountries).toBe(2);

    // Rename stop label without rerouting or changing distance
    proj = applyProjectCommand(proj, {
      type: 'RENAME_STOP',
      stopId: proj.stops[0]!.id,
      label: 'LDN St Pancras',
    });
    const planAfter = compileProject(proj);
    expect(proj.stops[0]!.label).toBe('LDN St Pancras');
    expect(proj.stops[0]!.name).toBe('London');
    expect(planAfter.totalDistanceM).toBeCloseTo(planBefore.totalDistanceM, 6);
  });

  it('Add Rome, reorder, reverse, and return preserve leg invariants without orphans', () => {
    let proj = createEmptyProject();
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('London') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Paris') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Rome') });
    expect(proj.stops.length).toBe(3);
    expect(proj.legs.length).toBe(2);

    // Reorder: move Rome (index 2) to index 1
    proj = applyProjectCommand(proj, { type: 'REORDER_STOPS', fromIndex: 2, toIndex: 1 });
    expect(proj.stops.map((s) => s.name)).toEqual(['London', 'Rome', 'Paris']);
    expect(proj.legs.length).toBe(2);
    expect(proj.legs[0]!.from).toBe(proj.stops[0]!.id);
    expect(proj.legs[0]!.to).toBe(proj.stops[1]!.id);

    // Reverse trip
    proj = applyProjectCommand(proj, { type: 'REVERSE_TRIP' });
    expect(proj.stops.map((s) => s.name)).toEqual(['Paris', 'Rome', 'London']);
    expect(proj.legs.length).toBe(2);

    // Return trip from 3 stops -> 5 visits, 4 legs
    proj = applyProjectCommand(proj, { type: 'RETURN_TRIP' });
    expect(proj.stops.map((s) => s.name)).toEqual([
      'Paris',
      'Rome',
      'London',
      'Rome',
      'Paris',
    ]);
    expect(proj.legs.length).toBe(4);
    expect(new Set(proj.stops.map((s) => s.id)).size).toBe(5);
  });

  it('Silchar -> Guwahati -> Kolkata: 1 country, scoped model change, avatar preserved', () => {
    let proj = createEmptyProject();
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Silchar') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Guwahati') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Kolkata') });

    const plan = compileProject(proj);
    expect(plan.distinctCountries).toBe(1);

    // Attach avatar to all legs, then change second leg model to blank
    proj = applyProjectCommand(proj, {
      type: 'SET_LEG_AVATARS',
      legIndex: 0,
      avatarIds: ['av_1'],
      scope: 'all',
    });
    proj = applyProjectCommand(proj, {
      type: 'SET_LEG_MODEL',
      legIndex: 1,
      modelId: 'blank',
      scope: 'current',
    });
    expect(proj.legs[0]!.modelId).toBe('car');
    expect(proj.legs[1]!.modelId).toBe('blank');
    expect(proj.legs[1]!.avatarIds).toEqual(['av_1']);
  });

  it('Enforces photo/clip limits, blocks travel clips on last stop, and revalidates split edges on ratio switch', () => {
    let proj = createEmptyProject();
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('London') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Paris') });

    const photo = (id: string): Media => ({
      assetId: id,
      kind: 'photo',
      startMs: 0,
      endMs: 1800,
      timing: 'hold',
      layout: 'photo',
      anchor: 'auto',
      zoom: 1,
    });

    // 9th photo rejected
    expect(() =>
      applyProjectCommand(proj, {
        type: 'SET_STOP_MEDIA',
        stopId: proj.stops[0]!.id,
        media: Array.from({ length: 9 }, (_, i) => photo(`p${i}`)),
      }),
    ).toThrow(/8 photos/);

    const video = (id: string, timing: 'hold' | 'travel', layout: Media['layout'], edge?: Media['edge']): Media => ({
      assetId: id,
      kind: 'video',
      startMs: 0,
      endMs: 3000,
      timing,
      layout,
      edge,
      anchor: 2,
      zoom: 1,
    });

    // 4th clip rejected
    expect(() =>
      applyProjectCommand(proj, {
        type: 'SET_STOP_MEDIA',
        stopId: proj.stops[0]!.id,
        media: Array.from({ length: 4 }, (_, i) => video(`v${i}`, 'hold', 'pip')),
      }),
    ).toThrow(/3 video clips/);

    // Travel clip on last stop rejected
    expect(() =>
      applyProjectCommand(proj, {
        type: 'SET_STOP_MEDIA',
        stopId: proj.stops[1]!.id,
        media: [video('v1', 'travel', 'pip')],
      }),
    ).toThrow(/following leg/);

    // Valid split blend on first stop with edge='left' at 16:9 -> revalidated to 'top' at 9:16
    proj = applyProjectCommand(proj, {
      type: 'SET_STOP_MEDIA',
      stopId: proj.stops[0]!.id,
      media: [video('v1', 'travel', 'blend', 'left')],
    });
    proj = applyProjectCommand(proj, {
      type: 'UPDATE_SETTINGS',
      patch: { ratio: '9:16' },
    });
    expect(proj.stops[0]!.media[0]!.edge).toBe('top');
  });

  it('Enforces free vs Pro export entitlements cleanly', () => {
    expect(
      checkExportEntitlement(DEFAULT_ENTITLEMENTS, {
        resolution: '720p',
        fps: 30,
        hideLogo: false,
        usesProFeatures: false,
      }).allowed,
    ).toBe(true);

    expect(
      checkExportEntitlement(DEFAULT_ENTITLEMENTS, {
        resolution: '1080p',
        fps: 30,
        hideLogo: false,
        usesProFeatures: false,
      }).allowed,
    ).toBe(false);

    expect(
      checkExportEntitlement(
        { ...DEFAULT_ENTITLEMENTS, unlockAllInDev: true },
        {
          resolution: '2160p',
          fps: 60,
          hideLogo: true,
          usesProFeatures: true,
        },
      ).allowed,
    ).toBe(true);
  });
});
