import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'apps', 'web', 'dist');
const appsailDir = path.join(root, 'appsail');
const publicDir = path.join(appsailDir, 'public');

// 1. Parse .env secrets in memory without printing them
const envMap = {};
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i > 0) {
      const k = t.slice(0, i).trim();
      const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
      if (k && v) envMap[k] = v;
    }
  }
}

// 2. Scan apps/web/dist to guarantee ZERO API keys leaked into frontend bundle
const secretKeys = ['GEMINI_API_KEY', 'ORS_API_KEY', 'VITE_MAPTILER_KEY', 'MAPTILER_KEY'];
const distFiles = [];
function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full);
    else distFiles.push(full);
  }
}
walk(distDir);

for (const sk of secretKeys) {
  const val = envMap[sk];
  if (!val || val.length < 8) continue;
  for (const file of distFiles) {
    if (!/\.(js|css|html|json|map)$/i.test(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    if (content.includes(val)) {
      throw new Error(`SECURITY FAILURE: Secret ${sk} found inside built frontend file ${file}`);
    }
  }
}
console.log('Security scan passed: 0 API keys found in apps/web/dist.');

// 3. Copy apps/web/dist -> appsail/public
fs.rmSync(publicDir, { recursive: true, force: true });
fs.cpSync(distDir, publicDir, { recursive: true });
console.log(`Copied frontend dist (${distFiles.length} files) to appsail/public.`);

// 4. Write appsail/app-config.json with server-only env_variables
const appConfig = {
  command: 'node server.mjs',
  build_path: '.',
  stack: 'node20',
  memory: 512,
  env_variables: {
    NODE_ENV: 'production',
    GEMINI_API_KEY: envMap.GEMINI_API_KEY || '',
    ORS_API_KEY: envMap.ORS_API_KEY || '',
    MAPTILER_KEY: envMap.MAPTILER_KEY || envMap.VITE_MAPTILER_KEY || '',
    GEOCODER_USER_AGENT: envMap.GEOCODER_USER_AGENT || 'AtlasCutTravelStudio/1.0',
  },
};
fs.writeFileSync(path.join(appsailDir, 'app-config.json'), JSON.stringify(appConfig, null, 2));
console.log('Generated appsail/app-config.json (gitignored) with server-side env_variables.');
