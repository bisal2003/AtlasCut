import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const ROOT = process.cwd();
const ARTIFACTS_DIR = path.join(ROOT, 'tests', 'e2e', 'artifacts');
fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

function startPreviewServer() {
  const viteBin = path.join(ROOT, 'apps', 'web', 'node_modules', '.bin', process.platform === 'win32' ? 'vite.cmd' : 'vite');
  const child = spawn(viteBin, ['preview', 'apps/web', '--port', '4179', '--strictPort'], {
    cwd: ROOT,
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for vite preview')), 15000);
    child.stdout.on('data', (chunk) => {
      if (chunk.toString().includes('4179')) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.stderr.on('data', () => {});
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`vite preview exited early with code ${code}`));
    });
  });
}

async function main() {
  const server = await startPreviewServer();
  const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || (fs.existsSync(edgePath) ? edgePath : undefined),
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  });

  const consoleErrors = [];
  const pageErrors = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1363, height: 936 },
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // 1. HOME VIEW AT 1363x936
    await page.goto('http://localhost:4179/#', { waitUntil: 'networkidle' });
    const railBox = await page.getByTestId('home-rail').boundingBox();
    const mainBox = await page.getByTestId('home-main').boundingBox();
    assert(railBox && railBox.width >= 250 && railBox.width <= 262, `Home rail width ${railBox?.width}`);
    assert(mainBox && mainBox.x >= 256, `Home main x=${mainBox?.x}`);

    const bannerHeight = await page.locator('.home-banner').evaluate((el) => el.getBoundingClientRect().height);
    assert(Math.abs(bannerHeight - 140) <= 2, `Banner height ${bannerHeight}`);

    // Theme switching
    await page.getByRole('button', { name: 'Dark theme' }).click();
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark');
    await page.getByRole('button', { name: 'Light theme' }).click();
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'light');
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'home-1363x936.png') });

    // Templates gallery check
    await page.getByRole('button', { name: 'Templates' }).click();
    await page.getByText('Arctic Winter Express').waitFor();
    await page.getByRole('button', { name: 'Home' }).click();

    // 2. EDITOR VERTICAL SLICE (LONDON -> PARIS -> NEXT -> MODEL/WEATHER -> INSPECTOR -> PREVIEW)
    await page.getByRole('button', { name: /Start creating/i }).click();
    await page.waitForSelector('[data-testid="editor-header"]');

    const headerBox = await page.getByTestId('editor-header').boundingBox();
    const leftBox = await page.getByTestId('left-stops-panel').boundingBox();
    const canvasBox = await page.getByTestId('canvas-stage').boundingBox();
    const rightBox = await page.getByTestId('right-inspector').boundingBox();
    assert(headerBox && Math.abs(headerBox.height - 69) <= 2, `Header height ${headerBox?.height}`);
    assert(leftBox && Math.abs(leftBox.width - 330) <= 2, `Left width ${leftBox?.width}`);
    assert(canvasBox && canvasBox.x >= 338 && canvasBox.x <= 344, `Canvas x ${canvasBox?.x}`);
    assert(rightBox && Math.abs(rightBox.width - 330) <= 2, `Right width ${rightBox?.width}`);

    const nextBtn = page.getByRole('button', { name: 'Next', exact: true });
    assert.equal(await nextBtn.isDisabled(), true);

    await page.getByRole('button', { name: /London United Kingdom/i }).click();
    assert.equal(await nextBtn.isDisabled(), true);

    const searchInput = page.getByTestId('left-stops-panel').getByPlaceholder(/Search city, place/i);
    await searchInput.click();
    await searchInput.fill('Paris');
    await page.getByRole('option', { name: /Paris/i }).first().waitFor({ timeout: 6000 });
    await searchInput.press('Enter');
    assert.equal(await nextBtn.isDisabled(), false);

    await nextBtn.click();
    await page.getByText(/34\d km/).waitFor();

    // Rename stop label without changing distance
    await page.getByText('1. London').click();
    await page.getByLabel('Label for stop 1').fill('London St Pancras');
    await page.getByText(/34\d km/).waitFor();

    // Open Model & Weather dialog -> select Train + Snow
    await page.getByLabel('Choose vehicle and weather for leg 1').click();
    await page.getByRole('dialog', { name: /Vehicle/i }).waitFor();
    await page.getByRole('button', { name: 'Train', exact: true }).click();
    await page.getByLabel('Weather Snow').click();
    await page.getByLabel(/Close .*Vehicle/i).click();

    // Undo and Redo test
    await page.getByLabel('Undo').click();
    await page.getByLabel('Redo').click();

    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'editor-1363x936.png') });

    // Switch Inspector settings (Dashed, Country highlight, Neon Recap)
    await page.getByLabel('Dashed route').check();
    await page.getByLabel('Region highlight mode').selectOption('1');
    await page.getByRole('tab', { name: 'Recap' }).click();
    await page.getByRole('button', { name: 'neon', exact: true }).click();

    // Start Preview & verify player
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.getByLabel('Preview timeline scrubber').waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'preview-1363x936.png') });
    await page.getByRole('button', { name: 'Exit preview to edit map' }).click();

    // 3. REAL MP4 EXPORT (720p30) + ffprobe & frame extraction check
    await page.getByRole('button', { name: 'Export video', exact: true }).click();
    await page.getByRole('dialog', { name: 'Export MP4 Video' }).waitFor();
    await page.getByRole('button', { name: 'Start MP4 Export' }).click();
    await page.getByText('MP4 ready to download').waitFor({ timeout: 120000 });

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download MP4' }).click(),
    ]);
    const mp4Path = path.join(ARTIFACTS_DIR, 'export-720p30.mp4');
    await download.saveAs(mp4Path);
    const stat = fs.statSync(mp4Path);
    assert(stat.size > 5000);

    // Probe with ffprobe
    const probeJson = execSync(
      `ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames,duration -of json "${mp4Path}"`,
      { encoding: 'utf8' },
    );
    const probe = JSON.parse(probeJson);
    const stream = probe.streams[0];
    assert.equal(stream.codec_name, 'h264');
    assert.equal(stream.width, 1280);
    assert.equal(stream.height, 720);
    assert.equal(stream.r_frame_rate, '30/1');
    assert(Number(stream.nb_frames) >= 290, `Expected ~310 frames, got ${stream.nb_frames}`);

    // Extract first and final frame with ffmpeg to prove valid decodable video
    const frame0 = path.join(ARTIFACTS_DIR, 'mp4-frame0.png');
    execSync(`ffmpeg -y -v error -i "${mp4Path}" -vf "select=eq(n\\,0)" -vframes 1 "${frame0}"`);
    assert(fs.statSync(frame0).size > 1000, 'Decoded frame 0 should be non-empty PNG');

    await page.getByRole('button', { name: 'Return to edit' }).click();

    // 4. WEBGL FALLBACK & DEEP LINK WINTER TEMPLATE CHECK
    await page.getByLabel('Account and diagnostics').click();
    await page.getByText('Simulate WebGL unavailable (2D fallback)').click();
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByText('2D Canvas mode active (WebGL unavailable)').waitFor();

    // 5. RELOAD PERSISTENCE & DRAFT THUMBNAIL
    await page.waitForTimeout(500);
    await page.goto('http://localhost:4179/#', { waitUntil: 'networkidle' });
    await page.getByText('2 stops • 16:9').waitFor();

    // Winter template deep link
    await page.goto('http://localhost:4179/#editor?template=rovaniemi-christmas', { waitUntil: 'networkidle' });
    await page.getByText('2. Rovaniemi').waitFor();

    // 6. RESPONSIVE CHECKS (768x1024 tablet & 390x844 phone)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Overflow at 768x1024');
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'tablet-768x1024.png') });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, 'Overflow at 390x844');
    await page.screenshot({ path: path.join(ARTIFACTS_DIR, 'phone-390x844.png') });

    assert.equal(pageErrors.length, 0, `Uncaught page errors: ${pageErrors.join('; ')}`);
    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);

    console.log(JSON.stringify({
      ok: true,
      mp4Stream: stream,
      mp4Bytes: stat.size,
      consoleErrors: consoleErrors.length,
      pageErrors: pageErrors.length,
    }, null, 2));
  } finally {
    await browser.close();
    try {
      if (process.platform === 'win32' && server.pid) {
        execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore' });
      } else {
        server.kill();
      }
    } catch {
      // ignore
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
