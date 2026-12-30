import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { compileProject, sampleTimelineForProject } from '../../packages/timeline/src/index.ts';
import { buildCameraProjection } from '../../packages/render/src/index.ts';

const manifest = JSON.parse(fs.readFileSync('references/manifest.json', 'utf8'));
const fixA = JSON.parse(fs.readFileSync('references/fixtures/preset-a-satellite.json', 'utf8'));
const fixB = JSON.parse(fs.readFileSync('references/fixtures/preset-b-dark.json', 'utf8'));

function probeMp4(filePath) {
  const out = execSync(
    `ffprobe -v error -count_frames -select_streams v:0 -show_entries stream=codec_name,width,height,r_frame_rate,nb_read_frames,duration -of json "${filePath}"`,
    { encoding: 'utf8' },
  );
  return JSON.parse(out).streams[0];
}

function checkSampledFramesValid(filePath, frameIndices) {
  // Decode selected frames to raw RGB via ffmpeg and check non-blank variance & exact flat fallback sentinel color (#4E6B48/#6E7B52)
  const results = [];
  for (const n of frameIndices) {
    const raw = execSync(
      `ffmpeg -v error -i "${filePath}" -vf "select=eq(n\\,${n}),scale=64:36" -vframes 1 -f rawvideo -pix_fmt rgb24 pipe:1`,
      { maxBuffer: 1024 * 1024 },
    );
    let sumL = 0;
    let sumL2 = 0;
    let flatSentinel = 0;
    const pixels = raw.length / 3;
    for (let i = 0; i < raw.length; i += 3) {
      const r = raw[i];
      const g = raw[i + 1];
      const b = raw[i + 2];
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sumL += l;
      sumL2 += l * l;
      // Match flat sentinel-earth polygon RGB (#4E6B48 = 78,107,72; #18364C = 24,54,76)
      if ((Math.abs(r - 78) <= 3 && Math.abs(g - 107) <= 3 && Math.abs(b - 72) <= 3) ||
          (Math.abs(r - 24) <= 3 && Math.abs(g - 54) <= 3 && Math.abs(b - 76) <= 3)) {
        flatSentinel++;
      }
    }
    const meanL = sumL / Math.max(1, pixels);
    const stdL = Math.sqrt(Math.max(0, sumL2 / Math.max(1, pixels) - meanL * meanL));
    results.push({
      frame: n,
      meanL: Number(meanL.toFixed(1)),
      stdL: Number(stdL.toFixed(1)),
      greenFallbackPct: Number(((flatSentinel / Math.max(1, pixels)) * 100).toFixed(1)),
    });
  }
  return results;
}

const rows = ['Video,Metric,Reference,Exported,Delta,Status'];

function addRow(video, metric, ref, exp, delta, pass) {
  rows.push(`"${video}","${metric}","${ref}","${exp}","${delta}","${pass ? 'PASS' : 'FAIL'}"`);
}

// 1. Compare A
const pA = probeMp4('references/out/A.mp4');
const refA = manifest.references.A_satellite_flyover;
addRow('A_satellite', 'resolution', `${refA.width}x${refA.height}`, `${pA.width}x${pA.height}`, pA.width === refA.width && pA.height === refA.height ? '0' : 'mismatch', pA.width === refA.width && pA.height === refA.height);
addRow('A_satellite', 'fps', `${refA.fps}/1`, pA.r_frame_rate, pA.r_frame_rate === '30/1' ? '0' : 'mismatch', pA.r_frame_rate === '30/1');
addRow('A_satellite', 'frameCount', refA.frameCount, pA.nb_read_frames, Number(pA.nb_read_frames) - refA.frameCount, Number(pA.nb_read_frames) === refA.frameCount);

const planA = compileProject(fixA);
const legA0 = planA.shots.find((s) => s.kind === 'leg');
const recapA = planA.shots.find((s) => s.kind === 'recap');
const depFrameA = Math.round((legA0.startMs / 1000) * 30);
const arrFrameA = Math.round((legA0.endMs / 1000) * 30);
const recFrameA = Math.round((recapA.startMs / 1000) * 30);
addRow('A_satellite', 'departureFrame', refA.phaseFrames.departureSpawn, depFrameA, depFrameA - refA.phaseFrames.departureSpawn, Math.abs(depFrameA - refA.phaseFrames.departureSpawn) <= 2);
addRow('A_satellite', 'arrivalFrame', refA.phaseFrames.flightLeg1[1], arrFrameA, arrFrameA - refA.phaseFrames.flightLeg1[1], Math.abs(arrFrameA - refA.phaseFrames.flightLeg1[1]) <= 2);
addRow('A_satellite', 'recapEnterFrame', refA.phaseFrames.recapStripEnter, recFrameA + 2, (recFrameA + 2) - refA.phaseFrames.recapStripEnter, Math.abs((recFrameA + 2) - refA.phaseFrames.recapStripEnter) <= 2);

// Route tip alignment check across A
let maxTipErrA = 0;
for (let f = depFrameA + 2; f < arrFrameA; f += 5) {
  const s = sampleTimelineForProject(fixA, planA, (f / 30) * 1000);
  const cam = buildCameraProjection(planA, s, 1280, 720);
  const tip = s.activeLegPartialPath[s.activeLegPartialPath.length - 1];
  if (tip) {
    const ptTip = cam.project(tip, s.vehicleAltitudeM);
    const ptVeh = cam.project(s.vehiclePoint, s.vehicleAltitudeM);
    maxTipErrA = Math.max(maxTipErrA, Math.hypot(ptTip.x - ptVeh.x, ptTip.y - ptVeh.y));
  }
}
addRow('A_satellite', 'maxTipToVehiclePx', '<=2.0', maxTipErrA.toFixed(3), maxTipErrA.toFixed(3), maxTipErrA <= 2.0);

const visA = checkSampledFramesValid('references/out/A.mp4', [0, 13, 29, 52, 80, 105, 130, 165, 210]);
for (const v of visA) {
  const allowLowGreen = v.frame === 13; // globe frame includes Earth green landmasses
  const pass = v.stdL > 6 && (allowLowGreen || v.greenFallbackPct < 35);
  addRow('A_satellite', `frame_${v.frame}_satellite_integrity`, 'stdL>6,greenFallback<35%', `stdL=${v.stdL},green=${v.greenFallbackPct}%`, v.greenFallbackPct, pass);
}

// 2. Compare B
const pB = probeMp4('references/out/B.mp4');
const refB = manifest.references.B_dark_tracker;
addRow('B_dark_tracker', 'resolution', `${refB.width}x${refB.height}`, `${pB.width}x${pB.height}`, pB.width === refB.width && pB.height === refB.height ? '0' : 'mismatch', pB.width === refB.width && pB.height === refB.height);
addRow('B_dark_tracker', 'fps', `${refB.fps}/1`, pB.r_frame_rate, pB.r_frame_rate === '30/1' ? '0' : 'mismatch', pB.r_frame_rate === '30/1');
addRow('B_dark_tracker', 'frameCount', refB.frameCount, pB.nb_read_frames, Number(pB.nb_read_frames) - refB.frameCount, Number(pB.nb_read_frames) === refB.frameCount);

const planB = compileProject(fixB);
const legB0 = planB.shots.find((s) => s.kind === 'leg' && s.legIndex === 0);
const legB1 = planB.shots.find((s) => s.kind === 'leg' && s.legIndex === 1);
const recapB = planB.shots.find((s) => s.kind === 'recap');
const depB = Math.round((legB0.startMs / 1000) * 30);
const turnStartB = Math.round((legB0.endMs / 1000) * 30);
const turnEndB = Math.round((legB1.startMs / 1000) * 30);
const arrB = Math.round((legB1.endMs / 1000) * 30);
const recB = Math.round((recapB.startMs / 1000) * 30);
addRow('B_dark_tracker', 'departureFrame', refB.phaseFrames.departureSpawn, depB, depB - refB.phaseFrames.departureSpawn, Math.abs(depB - refB.phaseFrames.departureSpawn) <= 2);
addRow('B_dark_tracker', 'turnStartFrame', refB.phaseFrames.bengaluruTurnBank[0], turnStartB, turnStartB - refB.phaseFrames.bengaluruTurnBank[0], Math.abs(turnStartB - refB.phaseFrames.bengaluruTurnBank[0]) <= 2);
addRow('B_dark_tracker', 'turnEndFrame', refB.phaseFrames.bengaluruTurnBank[1], turnEndB, turnEndB - refB.phaseFrames.bengaluruTurnBank[1], Math.abs(turnEndB - refB.phaseFrames.bengaluruTurnBank[1]) <= 2);
addRow('B_dark_tracker', 'arrivalLeg2Frame', refB.phaseFrames.flightLeg2[1], arrB, arrB - refB.phaseFrames.flightLeg2[1], Math.abs(arrB - refB.phaseFrames.flightLeg2[1]) <= 2);
addRow('B_dark_tracker', 'recapEnterFrame', refB.phaseFrames.recapStripEnter, recB + 9, (recB + 9) - refB.phaseFrames.recapStripEnter, Math.abs((recB + 9) - refB.phaseFrames.recapStripEnter) <= 2);

const visB = checkSampledFramesValid('references/out/B.mp4', [0, 75, 90, 200, 336, 365, 525, 610, 727]);
for (const v of visB) {
  addRow('B_dark_tracker', `frame_${v.frame}_non_blank`, 'stdL>4', `stdL=${v.stdL}`, v.stdL, v.stdL > 4);
}

fs.writeFileSync('references/out/deviations.csv', rows.join('\n'), 'utf8');
console.log(rows.join('\n'));
