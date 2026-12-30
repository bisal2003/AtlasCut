import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const WEB_URL = process.env.WEB_URL || 'http://localhost:5173';
const API_URL = process.env.API_URL || 'http://localhost:8787';
const OUT_DIR = path.resolve('references/out');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function exportProjectViaBrowser(page, projectJson, outFile, ratioOverride) {
  const proj = structuredClone(projectJson);
  if (ratioOverride) proj.settings.ratio = ratioOverride;

  // Save project as active draft in IndexedDB via page evaluate or restore backup flow
  const backupPayload = JSON.stringify({ format: 'atlascut-backup-v1', project: proj, assets: [] });
  await page.goto(`${WEB_URL}/#`, { waitUntil: 'networkidle' });

  // Inject project directly through restore input so it persists cleanly via UI storage
  const restoreInput = page.locator('input[type="file"][accept*="json"]');
  await restoreInput.setInputFiles({
    name: `${proj.id}.atlascut.json`,
    mimeType: 'application/json',
    buffer: Buffer.from(backupPayload, 'utf8'),
  });

  await page.waitForSelector('[data-testid="canvas-stage"]', { timeout: 15000 });
  await page.waitForTimeout(3500);

  // Open Preview and capture mid-flight preview screenshot for Preview == Export parity
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByLabel('Preview timeline scrubber').waitFor({ timeout: 10000 });
  const scrubber = page.getByLabel('Preview timeline scrubber');
  const maxVal = Number(await scrubber.getAttribute('max'));
  await scrubber.fill(String(Math.round(maxVal * 0.35)));
  await page.waitForTimeout(2500);
  await page.screenshot({ path: outFile.replace(/\.mp4$/, '_preview_mid.png') });
  await page.getByLabel('Exit preview to edit map').click();

  // Trigger real MP4 export (720p @ 30fps)
  await page.getByRole('button', { name: 'Export video' }).click();
  await page.getByRole('button', { name: 'Start MP4 Export' }).click();

  await page.getByText('MP4 ready to download').waitFor({ timeout: 180000 });
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.getByRole('button', { name: 'Download MP4' }).click(),
  ]);
  await dl.saveAs(outFile);
  await page.getByRole('button', { name: 'Return to edit' }).click();

  const stat = fs.statSync(outFile);
  assert(stat.size > 10_000, `Expected non-empty MP4 for ${outFile}, got ${stat.size}`);
  return { byteLength: stat.size, outFile };
}

async function main() {
  // 1. Live provider checks against API (/api/health, /api/drive, /api/itinerary)
  const health = await fetch(`${API_URL}/api/health`).then((r) => r.json());
  console.log('API Health:', JSON.stringify(health));
  assert.equal(health.ok, true);

  const driveRes = await fetch(`${API_URL}/api/drive`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: [2.3522, 48.8566], to: [4.9041, 52.3676], profile: 'driving' }),
  }).then((r) => r.json());
  console.log('Live /api/drive Paris->Amsterdam:', {
    ok: driveRes.ok,
    source: driveRes.source,
    providerName: driveRes.providerName,
    pts: driveRes.geometry?.length,
    km: Math.round((driveRes.distanceM || 0) / 1000),
  });
  assert.equal(driveRes.ok, true);

  const aiRes = await fetch(`${API_URL}/api/itinerary`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Fly from London to Rome then take a train to Florence' }),
  }).then((r) => r.json());
  console.log('Live /api/itinerary:', {
    mode: aiRes.mode,
    count: aiRes.items?.length,
    stops: aiRes.items?.map((i) => `${i.query}(${i.suggestedMode})`),
  });
  assert((aiRes.items?.length ?? 0) >= 3, 'Expected >=3 AI itinerary stops');

  // 2. Launch Edge/Chromium with WebGL & WebCodecs for Reference Exports
  const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || (fs.existsSync(edgePath) ? edgePath : undefined),
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
  });

  const consoleErrors = [];
  try {
    const context = await browser.newContext({
      viewport: { width: 1363, height: 936 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => consoleErrors.push(e.message));

    const onlyArg = process.argv.find((a) => a.startsWith('--only='))?.split('=')[1];
    const fixtureA = JSON.parse(fs.readFileSync('references/fixtures/preset-a-satellite.json', 'utf8'));
    const fixtureB = JSON.parse(fs.readFileSync('references/fixtures/preset-b-dark.json', 'utf8'));

    if (!onlyArg || onlyArg === 'A') {
      const resA = await exportProjectViaBrowser(page, fixtureA, path.join(OUT_DIR, 'A.mp4'));
      console.log('Exported A.mp4:', resA);
    }
    if (!onlyArg || onlyArg === 'B') {
      const resB = await exportProjectViaBrowser(page, fixtureB, path.join(OUT_DIR, 'B.mp4'));
      console.log('Exported B.mp4:', resB);
    }

    // 3rd unseen itinerary: Paris -> Zurich (road/rail mix) + media portrait test
    if (!onlyArg || onlyArg === 'C') {
      const unseenEuro = {
        ...fixtureB,
        id: 'unseen_euro_trip',
        title: 'Paris to Milan Alpine Express',
        stops: [
          { id: 's1', point: [2.3522, 48.8566], name: 'Paris', label: 'France, Paris', country: 'France', iso2: 'FR', media: [] },
          { id: 's2', point: [8.5417, 47.3769], name: 'Zurich', label: 'Switzerland, Zurich', country: 'Switzerland', iso2: 'CH', media: [] },
          { id: 's3', point: [9.19, 45.4642], name: 'Milan', label: 'Italy, Milan', country: 'Italy', iso2: 'IT', media: [] },
        ],
        legs: [
          { id: 'l1', from: 's1', to: 's2', kind: 'direct', path: [[2.3522, 48.8566], [8.5417, 47.3769]], modelId: 'fast-train', avatarIds: [], weather: 'snow' },
          { id: 'l2', from: 's2', to: 's3', kind: 'direct', path: [[8.5417, 47.3769], [9.19, 45.4642]], modelId: 'car', avatarIds: [], weather: 'none' },
        ],
        settings: {
          ...fixtureA.settings,
          mode: 'flat',
          styleId: 'sentinel-earth',
          terrain: false,
          trailStyle: 'solid',
          lineColor: '#38BDF8',
          badgeStyle: 'red-pill',
        },
      };
      const resC = await exportProjectViaBrowser(page, unseenEuro, path.join(OUT_DIR, 'C_unseen_euro.mp4'));
      console.log('Exported C_unseen_euro.mp4:', resC);
    }

    if (!onlyArg || onlyArg === 'D') {
      const resD = await exportProjectViaBrowser(page, fixtureA, path.join(OUT_DIR, 'D_portrait_9x16.mp4'), '9:16');
      console.log('Exported D_portrait_9x16.mp4:', resD);
    }

    assert.equal(consoleErrors.length, 0, `Page errors occurred: ${consoleErrors.join('; ')}`);
    await context.close();
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
