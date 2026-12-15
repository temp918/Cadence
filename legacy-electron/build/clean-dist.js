// Runs after `npm run dist` (postdist): keeps only the installer just built in dist/, so the folder doesn't
// grow by ~120 MB a build and the update folder holds one clear "newest" installer.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const dist = path.join(root, 'dist');
const keep = `Cadence Setup ${version}.exe`;
if (!fs.existsSync(path.join(dist, keep))) process.exit(0); // the build didn't produce it: leave everything

for (const f of fs.readdirSync(dist)) {
  const m = /^Cadence Setup (\d+\.\d+\.\d+)\.exe(\.blockmap)?$/.exec(f);
  if (!m || m[1] === version) continue;
  fs.rmSync(path.join(dist, f), { force: true });
  console.log(`removed old installer ${f}`);
}
