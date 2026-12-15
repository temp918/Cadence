// Builds Cadence (Rust): the two WebAssembly UI crates, then the native app and its installer.
//
//   node build/build.js ui     the UI only (ui/renderer/pkg), for `cargo run` / tests
//   node build/build.js app    UI + release exe (target/release/Cadence.exe), no installer
//   node build/build.js dist   bump the patch version, build everything, put "Cadence Setup X.Y.Z.exe" in dist/
//                              (CADENCE_NO_BUMP=1 rebuilds the same version) and keep only that installer there.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const mode = process.argv[2] || 'dist';
const run = (cmd, args, cwd = root) => {
  console.log(`> ${cmd} ${args.join(' ')}`);
  execFileSync(cmd, args, { cwd, stdio: 'inherit', shell: false });
};

function version() {
  return /\[workspace\.package\][^[]*?version\s*=\s*"(\d+\.\d+\.\d+)"/.exec(fs.readFileSync(path.join(root, 'Cargo.toml'), 'utf8'))[1];
}

function bump() {
  const file = path.join(root, 'Cargo.toml');
  const src = fs.readFileSync(file, 'utf8');
  const [maj, min, patch] = version().split('.').map(Number);
  const next = `${maj}.${min}.${patch + 1}`;
  fs.writeFileSync(file, src.replace(/(\[workspace\.package\][^[]*?version\s*=\s*")\d+\.\d+\.\d+(")/, `$1${next}$2`));
  const pkgFile = path.join(root, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  pkg.version = next;
  fs.writeFileSync(pkgFile, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(`Cadence version ${next}`);
}

function buildUi() {
  run('cargo', ['build', '-p', 'cadence-web', '-p', 'cadence-popup', '--target', 'wasm32-unknown-unknown', '--release']);
  const out = path.join(root, 'ui', 'renderer', 'pkg');
  for (const name of ['cadence_web', 'cadence_popup']) {
    run('wasm-bindgen', ['--target', 'web', '--no-typescript', '--out-dir', out, path.join(root, 'target', 'wasm32-unknown-unknown', 'release', `${name}.wasm`)]);
  }
}

// node build/build.js clean   the same version as an installer with no ready-made decks (German, Japanese, Spanish, Chinese), for a fresh
//                              install on another computer: dist-clean/"Cadence Setup X.Y.Z (clean).exe".
//                              No one's data is ever in an installer (it lives in %APPDATA%\Cadence).
if (mode === 'clean') {
  const lib = path.join(root, 'ui', 'renderer', 'library');
  const stash = path.join(root, 'build', '.library-stash');
  if (fs.existsSync(stash)) throw new Error(`${stash} is left from an earlier run: move it back to ${lib} first`);
  process.env.CADENCE_NO_LIBRARY = '1';
  fs.renameSync(lib, stash);
  try {
    buildUi();
    run('cargo', ['tauri', 'build', '--bundles', 'nsis'], path.join(root, 'app'));
  } finally {
    fs.renameSync(stash, lib);
    delete process.env.CADENCE_NO_LIBRARY;
  }
  const v = version();
  const nsisDir = path.join(root, 'target', 'release', 'bundle', 'nsis');
  const built = fs.readdirSync(nsisDir).find((f) => f.includes(`_${v}_`) && f.endsWith('-setup.exe'));
  if (!built) throw new Error(`no installer for ${v} in ${nsisDir}`);
  const out = path.join(root, 'dist-clean');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const name = `Cadence Setup ${v} (clean).exe`;
  fs.copyFileSync(path.join(nsisDir, built), path.join(out, name));
  // Put the normal interface back for development and tests.
  buildUi();
  run('cargo', ['build', '-p', 'cadence', '--release']);
  console.log(`built dist-clean/${name} (${(fs.statSync(path.join(out, name)).size / 1048576).toFixed(1)} MB)`);
  process.exit(0);
}

if (mode === 'dist' && process.env.CADENCE_NO_BUMP !== '1') bump();
buildUi();
if (mode === 'app') run('cargo', ['build', '-p', 'cadence', '--release']);
if (mode === 'dist') {
  run('cargo', ['tauri', 'build', '--bundles', 'nsis'], path.join(root, 'app'));
  const v = version();
  const nsisDir = path.join(root, 'target', 'release', 'bundle', 'nsis');
  const built = fs.readdirSync(nsisDir).find((f) => f.includes(`_${v}_`) && f.endsWith('-setup.exe'));
  if (!built) throw new Error(`no installer for ${v} in ${nsisDir}`);
  const dist = path.join(root, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  const keep = `Cadence Setup ${v}.exe`;
  fs.copyFileSync(path.join(nsisDir, built), path.join(dist, keep));
  // Only the newest installer stays, so the update folder has one clear "newest".
  for (const f of fs.readdirSync(dist)) {
    if (/^Cadence Setup \d+\.\d+\.\d+\.exe(\.blockmap)?$/.test(f) && f !== keep) {
      fs.rmSync(path.join(dist, f), { force: true });
      console.log(`removed old installer ${f}`);
    }
  }
  console.log(`built dist/${keep} (${(fs.statSync(path.join(dist, keep)).size / 1048576).toFixed(1)} MB)`);
}
