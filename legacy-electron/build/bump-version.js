// Runs before `npm run dist` (predist): every installer gets a new patch version (1.0.1, 1.0.2, ...),
// so Settings > Updates can tell a newer "Cadence Setup X.Y.Z.exe" from the app that's running.
// CADENCE_NO_BUMP=1 rebuilds the same version.
const fs = require('fs');
const path = require('path');

if (process.env.CADENCE_NO_BUMP === '1') process.exit(0);
const root = path.join(__dirname, '..');
const pkgFile = path.join(root, 'package.json');
const lockFile = path.join(root, 'package-lock.json');

const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
const [maj, min, patch] = pkg.version.split('.').map((n) => parseInt(n, 10) || 0);
const next = `${maj}.${min}.${patch + 1}`;
pkg.version = next;
fs.writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);

if (fs.existsSync(lockFile)) {
  const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
  lock.version = next;
  if (lock.packages && lock.packages['']) lock.packages[''].version = next;
  fs.writeFileSync(lockFile, `${JSON.stringify(lock, null, 2)}\n`);
}
console.log(`Cadence version ${next}`);
