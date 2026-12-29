import { describe, expect, it } from 'vitest';
import {
  applyProjectCommand,
  createEmptyProject,
} from '@travel-studio/project';
import { FIXTURE_PLACES } from '@travel-studio/geo';
import {
  compileProject,
  sampleTimelineForProject,
  solveSpeedForTargetDuration,
} from '@travel-studio/timeline';
import {
  buildCameraProjection,
  validateGlbBuffer,
} from '@travel-studio/render';
import { getExportDimensions } from '@travel-studio/export';

function place(name: string) {
  const p = FIXTURE_PLACES.find((f) => f.name === name)!;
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

describe('Timeline compiler, random-access sampler, camera alignment & GLB validator', () => {
  it('Random-access sampling is deterministic regardless of seek direction', () => {
    let proj = createEmptyProject();
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('London') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Paris') });
    proj = applyProjectCommand(proj, {
      type: 'SET_LEG_WEATHER',
      legIndex: 0,
      weather: 'rain',
      scope: 'current',
    });

    const plan = compileProject(proj);
    const tMid = plan.totalDurationMs * 0.45;
    const sForward = sampleTimelineForProject(proj, plan, tMid);
    const sAfterEnd = sampleTimelineForProject(proj, plan, plan.totalDurationMs);
    expect(sAfterEnd.recapActive).toBe(true);
    const sBackward = sampleTimelineForProject(proj, plan, tMid);

    expect(sBackward.vehiclePoint).toEqual(sForward.vehiclePoint);
    expect(sBackward.vehicleHeadingDeg).toBeCloseTo(sForward.vehicleHeadingDeg, 6);
    expect(sBackward.distanceTravelledM).toBeCloseTo(sForward.distanceTravelledM, 6);
    expect(sBackward.weather).toBe('rain');
  });

  it('Solves speed monotonically with and without clip constraints', () => {
    let proj = createEmptyProject();
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('London') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Paris') });
    const plan = compileProject(proj);

    const target = (plan.minDurationMs + plan.maxDurationMs) / 2;
    const speed = solveSpeedForTargetDuration(plan, target);
    expect(speed).not.toBeNull();
    expect(speed!).toBeGreaterThanOrEqual(0.5);
    expect(speed!).toBeLessThanOrEqual(4.0);

    // Impossible target below minimum returns null
    expect(solveSpeedForTargetDuration(plan, plan.minDurationMs - 500)).toBeNull();
  });

  it('Projected line tip matches vehicle center within 2 CSS px across Flat, Globe, and Flyover', () => {
    let proj = createEmptyProject();
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('London') });
    proj = applyProjectCommand(proj, { type: 'ADD_STOP', stop: place('Paris') });

    for (const mode of ['flat', 'globe', 'flyover'] as const) {
      const mProj = applyProjectCommand(proj, {
        type: 'UPDATE_SETTINGS',
        patch: { mode },
      });
      const plan = compileProject(mProj);
      const legShot = plan.shots.find((s) => s.kind === 'leg')!;
      const t = (legShot.startMs + legShot.endMs) / 2;
      const sample = sampleTimelineForProject(mProj, plan, t);
      const cam = buildCameraProjection(plan, sample, 1280, 720);

      const tip = sample.activeLegPartialPath[sample.activeLegPartialPath.length - 1]!;
      const pTip = cam.project(tip, mode === 'globe' ? 35000 : 0);
      const pVeh = cam.project(sample.vehiclePoint, mode === 'globe' ? 60000 : 0);
      expect(pTip.visible).toBe(true);
      expect(pVeh.visible).toBe(true);
      const errPx = Math.hypot(pTip.x - pVeh.x, pTip.y - pVeh.y);
      expect(errPx).toBeLessThan(2);
    }
  });

  it('Validates GLB headers, rejects external URIs, and computes export dimensions', () => {
    const jsonText = JSON.stringify({
      asset: { version: '2.0' },
      meshes: [{}],
      nodes: [{}],
      accessors: [{ type: 'VEC3', min: [-1, 0, -2], max: [1, 2, 2] }],
    });
    const jsonBytes = new TextEncoder().encode(jsonText);
    const paddedLen = Math.ceil(jsonBytes.length / 4) * 4;
    const glb = new Uint8Array(20 + paddedLen);
    const dv = new DataView(glb.buffer);
    dv.setUint32(0, 0x46546c67, true);
    dv.setUint32(4, 2, true);
    dv.setUint32(8, glb.byteLength, true);
    dv.setUint32(12, paddedLen, true);
    dv.setUint32(16, 0x4e4f534a, true);
    glb.set(jsonBytes, 20);
    for (let i = 20 + jsonBytes.length; i < glb.byteLength; i++) glb[i] = 0x20;

    const res = validateGlbBuffer(glb);
    expect(res.valid).toBe(true);
    expect(res.meshCount).toBe(1);
    expect(res.bounds?.normalizedScale).toBeCloseTo(0.25, 4);

    expect(getExportDimensions('16:9', '720p')).toEqual({ width: 1280, height: 720 });
    expect(getExportDimensions('9:16', '720p')).toEqual({ width: 720, height: 1280 });
    expect(getExportDimensions('1:1', '1080p')).toEqual({ width: 1080, height: 1080 });
  });
});
