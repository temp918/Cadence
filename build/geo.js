#!/usr/bin/env node
// Builds the geography game data in ui/renderer/geo/ from public-domain sources downloaded into
// build/.cache (see build/geo-sources.md). Run: node build/geo.js
//   world.json      198 countries: names, capitals, regions, flags, map paths (Natural Earth 1
//                   projection), outlines, neighbours, area, population
//   globle.json     km between every pair of countries (closest borders), for the hot/cold game
//   us.json         50 states: names, capitals, flags, map paths (Albers USA), outlines
//   areacodes.json  US area codes in service, with the map areas each one covers
//   china.json      China's provinces, regions and municipalities, Hong Kong and Macau (build/geo-china.js)
//   zh.json         Chinese names with pinyin for every place (build/geo-zh.js, build/geo-china.js)
//   flags/          country flags (flag-icons, MIT) and state flags (Wikimedia Commons, public domain)
'use strict';
const fs = require('fs');
const path = require('path');
const d3 = require('d3-geo');
const { geoProject } = require('d3-geo-projection');
const topojson = Object.assign({}, require('topojson-server'), require('topojson-client'), require('topojson-simplify'));
const shapefile = require('shapefile');

const ROOT = path.join(__dirname, '..');
const CACHE = path.join(__dirname, '.cache');
const OUT = path.join(ROOT, 'ui', 'renderer', 'geo');
const COUNTRIES = require('./geo-countries.js');
const R = 6371.0088;

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(CACHE, f), 'utf8'));
const r1 = (v) => Math.round(v * 10) / 10;
const log = (...a) => console.log('[geo]', ...a);

// ------------------------------------------------------------------ geometry helpers
function polygonsOf(g) {
  if (!g) return [];
  if (g.type === 'Polygon') return [g.coordinates];
  if (g.type === 'MultiPolygon') return g.coordinates;
  if (g.type === 'GeometryCollection') return g.geometries.flatMap(polygonsOf);
  return [];
}
/** d3-geo wants clockwise outer rings; flip any polygon that came out inside-out. */
function rewind(g) {
  const polys = polygonsOf(g).map((p) => (d3.geoArea({ type: 'Polygon', coordinates: p }) > 2 * Math.PI ? p.map((r) => r.slice().reverse()) : p));
  return { type: 'MultiPolygon', coordinates: polys };
}
const unit = ([lon, lat]) => {
  const l = (lon * Math.PI) / 180, p = (lat * Math.PI) / 180;
  return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)];
};
/** Points along a geometry's rings, about `km` apart, as unit vectors. */
function samplePoints(g, km, cap) {
  const pts = [];
  for (const poly of polygonsOf(g)) for (const ring of poly) {
    let last = null;
    for (const c of ring) {
      if (last && d3.geoDistance(last, c) * R < km) continue;
      pts.push(unit(c));
      last = c;
    }
  }
  if (cap && pts.length > cap) {
    const step = pts.length / cap;
    return Array.from({ length: cap }, (_, i) => pts[Math.floor(i * step)]);
  }
  return pts;
}
function minAngle(a, b) {
  let best = -2;
  for (const p of a) for (const q of b) {
    const d = p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    if (d > best) best = d;
  }
  return Math.acos(Math.min(1, best));
}
/** Simplify projected (planar) features together so shared borders stay shared. */
function simplifyPlanar(features, minArea, quant = 1e5) {
  const objects = {};
  features.forEach((f, i) => (objects['f' + i] = f));
  let topo = topojson.topology(objects, quant);
  topo = topojson.presimplify(topo, topojson.planarTriangleArea);
  topo = topojson.simplify(topo, minArea);
  return features.map((_, i) => topojson.feature(topo, topo.objects['f' + i]));
}
const pathOf = (f) => (f && f.geometry ? d3.geoPath().digits(1)(f) || '' : '');
/** Drop specks: projected polygons (and holes) smaller than `min` px², keeping at least the biggest piece. */
function dropSpecks(f, min) {
  if (!f || !f.geometry) return f;
  const area = (rings) => Math.abs(d3.geoPath().area({ type: 'Polygon', coordinates: rings }));
  const polys = polygonsOf(f.geometry).map((p) => [p[0]].concat(p.slice(1).filter((h) => area([h]) >= min)));
  if (!polys.length) return f;
  const sizes = polys.map((p) => area([p[0]]));
  const best = sizes.indexOf(Math.max(...sizes));
  const kept = polys.filter((p, i) => i === best || sizes[i] >= min);
  return { type: 'Feature', properties: f.properties, geometry: { type: 'MultiPolygon', coordinates: kept } };
}
function bboxOf(f) {
  const b = d3.geoPath().bounds(f);
  return [r1(b[0][0]), r1(b[0][1]), r1(b[1][0]), r1(b[1][1])];
}
/** The part of a place to draw on its own: its biggest piece plus anything within `gapKm` of it
 *  (so far-off islands and overseas territories don't shrink the outline to a dot). */
function homeGeometry(g, gapKm = 600, keep) {
  let polys = polygonsOf(g);
  if (keep) polys = polys.filter(keep);
  if (polys.length <= 1) return { type: 'MultiPolygon', coordinates: polys };
  const areas = polys.map((p) => d3.geoArea({ type: 'Polygon', coordinates: p }));
  const samples = polys.map((p) => samplePoints({ type: 'Polygon', coordinates: p }, 15, 400));
  const inc = new Set([areas.indexOf(Math.max(...areas))]);
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < polys.length; i++) {
      if (inc.has(i)) continue;
      for (const j of inc) {
        if (minAngle(samples[i], samples[j]) * R < gapKm) {
          inc.add(i);
          changed = true;
          break;
        }
      }
    }
  }
  return { type: 'MultiPolygon', coordinates: polys.filter((_, i) => inc.has(i)) };
}
/** A place's outline on its own, fitted into a 200×200 box, plus where `points` land in it. */
function outline(g, points, opts = {}) {
  const home = homeGeometry(g, opts.gap, opts.keep);
  const f = { type: 'Feature', properties: {}, geometry: home };
  const c = d3.geoCentroid(f);
  const proj = d3.geoAzimuthalEqualArea().rotate([-c[0], -c[1]]).fitExtent([[8, 8], [192, 192]], f);
  const projected = geoProject(f, proj);
  const [s] = simplifyPlanar([projected], 0.25, 1e5);
  return { d: pathOf(dropSpecks(s, 0.6)), pts: points.map((p) => (p ? proj(p).map(r1) : null)) };
}

// ------------------------------------------------------------------ flags
async function writeFlag(src, name) {
  const sharp = require('sharp');
  const raw = fs.readFileSync(src);
  if (raw.length <= 6000) {
    fs.writeFileSync(path.join(OUT, 'flags', name + '.svg'), raw);
    return name + '.svg';
  }
  await sharp(raw, { density: 144 }).resize({ width: 360, height: 270, fit: 'inside' }).webp({ quality: 88 }).toFile(path.join(OUT, 'flags', name + '.webp'));
  return name + '.webp';
}

// ------------------------------------------------------------------ world
async function buildWorld() {
  const base = readJson('ne_10m_admin_0_countries.geojson').features;
  const ukr = readJson('ne_10m_admin_0_countries_ukr.geojson').features;
  const pp = readJson('ne_10m_populated_places_simple.geojson').features.map((f) => f.properties);
  // UN position on Crimea (part of Ukraine): Russia and Ukraine come from Natural Earth's Ukraine view.
  const feats = base.filter((f) => !['RUS', 'UKR', 'ATA'].includes(f.properties.ADM0_A3)).concat(ukr.filter((f) => ['RUS', 'UKR'].includes(f.properties.ADM0_A3)));
  // Pieces drawn as part of a country: Somaliland, Northern Cyprus + the UN buffer zone, Baikonur.
  const PART_OF = { SOL: 'SOM', CYN: 'CYP', CNM: 'CYP', KAB: 'KAZ' };
  const quiz = new Set(COUNTRIES.map((c) => c[0]));
  const groupOf = (f) => PART_OF[f.properties.ADM0_A3] || f.properties.ADM0_A3;

  // Lon/lat topology: dissolve the pieces of each country and find who borders whom.
  const objects = { all: { type: 'GeometryCollection', geometries: [] } };
  const topo = topojson.topology({ all: { type: 'FeatureCollection', features: feats.map((f) => ({ type: 'Feature', properties: { g: groupOf(f) }, geometry: f.geometry })) } }, 1e7);
  const geoms = topo.objects.all.geometries;
  const nbIdx = topojson.neighbors(geoms);
  const merged = {};
  const groups = [...new Set(geoms.map((g) => g.properties.g))];
  for (const g of groups) merged[g] = rewind(topojson.merge(topo, geoms.filter((x) => x.properties.g === g)));
  const neighbours = {};
  geoms.forEach((g, i) => {
    const a = g.properties.g;
    for (const j of nbIdx[i]) {
      const b = geoms[j].properties.g;
      if (a !== b && quiz.has(a) && quiz.has(b)) (neighbours[a] = neighbours[a] || new Set()).add(b);
    }
  });
  void objects;

  const proj = d3.geoNaturalEarth1().fitWidth(2000, { type: 'FeatureCollection', features: groups.map((g) => ({ type: 'Feature', geometry: merged[g] })) });
  const height = Math.ceil(d3.geoPath(proj).bounds({ type: 'FeatureCollection', features: groups.map((g) => ({ type: 'Feature', geometry: merged[g] })) })[1][1]);
  const projected = groups.map((g) => geoProject({ type: 'Feature', properties: { g }, geometry: merged[g] }, proj));
  const simple = simplifyPlanar(projected, 0.2, 2e5);
  const byGroup = {};
  groups.forEach((g, i) => (byGroup[g] = dropSpecks(simple[i], 0.25)));
  const land = groups.filter((g) => !quiz.has(g)).map((g) => pathOf(byGroup[g])).join('');

  const props = {};
  for (const f of base.concat(ukr)) props[f.properties.ADM0_A3] = props[f.properties.ADM0_A3] || f.properties;
  const CAPITAL_FIX = {
    'SDS:Juba': [4.829975, 31.580026], 'SAH:Laayoune': [27.149982, -13.200006], 'AND:Andorra la Vella': [42.506, 1.5218],
    "ATG:St. John's": [17.118037, -61.850034], "GRD:St. George's": [12.052633, -61.741643], 'KIR:South Tarawa': [1.338188, 173.017571],
    'NRU:Yaren': [-0.5477, 166.9209], 'PLW:Ngerulmud': [7.5006, 134.6242],
  };
  const norm = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
  const capLatLon = (a3, cap) => {
    if (CAPITAL_FIX[a3 + ':' + cap]) return CAPITAL_FIX[a3 + ':' + cap];
    const p = pp.filter((p) => (p.adm0_a3 === a3 || p.sov_a3 === a3) && [p.name, p.nameascii, p.namealt, p.namepar].some((n) => n && norm(n) === norm(cap)));
    p.sort((x, y) => (/Admin-0 capital/.test(y.featurecla) ? 1 : 0) - (/Admin-0 capital/.test(x.featurecla) ? 1 : 0) || y.pop_max - x.pop_max);
    if (!p.length) throw new Error('no coordinates for ' + a3 + ' ' + cap);
    return [p[0].latitude, p[0].longitude];
  };

  fs.mkdirSync(path.join(OUT, 'flags'), { recursive: true });
  const countries = [];
  const TINY_PX = 60; // countries smaller than this (px² on the 2000px-wide map) also get a dot
  for (const [id, name, alt, caps, capAlt, regions, flag] of COUNTRIES) {
    const p = props[id];
    const f = byGroup[id];
    const g = merged[id];
    if (!g || !polygonsOf(g).length) throw new Error('no shape for ' + id);
    const capLL = caps.map((c) => capLatLon(id, c));
    const capsXY = capLL.map(([la, lo]) => proj([lo, la]).map(r1));
    const bb = f && f.geometry ? bboxOf(f) : null;
    const areaPx = f && f.geometry ? d3.geoPath().area(f) : 0;
    const label = proj([p.LABEL_X, p.LABEL_Y]).map(r1);
    const ol = outline(g, capLL.map(([la, lo]) => [lo, la]), { gap: 600 });
    countries.push({
      id, n: name, a: alt, cap: caps, ca: capAlt, r: regions,
      flag: 'flags/' + (await writeFlag(path.join(ROOT, 'node_modules', 'flag-icons', 'flags', '4x3', flag + '.svg'), flag)),
      d: pathOf(f), bb: bb || [label[0] - 2, label[1] - 2, label[0] + 2, label[1] + 2], lp: label, tiny: areaPx < TINY_PX,
      cp: capsXY, cll: capLL.map((x) => x.map((v) => Math.round(v * 1e4) / 1e4)),
      area: Math.round(d3.geoArea({ type: 'Feature', geometry: g }) * R * R), pop: p.POP_EST, popYear: p.POP_YEAR,
      nb: [...(neighbours[id] || [])].sort(), o: ol.d, ocp: ol.pts,
    });
  }
  // Each country's piece order: biggest first is not needed; keep the table order (by region).
  const world = { w: 2000, h: height, proj: { k: proj.scale(), tx: proj.translate()[0], ty: proj.translate()[1] }, land, countries };
  fs.writeFileSync(path.join(OUT, 'world.json'), JSON.stringify(world));
  log('world.json', (fs.statSync(path.join(OUT, 'world.json')).size / 1024).toFixed(0) + ' KB,', countries.length, 'countries, map', world.w + '×' + world.h);
  log('tiny:', countries.filter((c) => c.tiny).map((c) => c.id).join(' '));
  log('no neighbours:', countries.filter((c) => !c.nb.length).length, '· UKR borders', countries.find((c) => c.id === 'UKR').nb.join(','));

  // Hot/cold distances: closest points between borders; neighbours are 0 km apart.
  const samples = COUNTRIES.map(([id]) => samplePoints(merged[id], 40, 2500));
  const n = COUNTRIES.length;
  const dist = new Array(n * n).fill(0);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = COUNTRIES[i][0], b = COUNTRIES[j][0];
    const km = neighbours[a] && neighbours[a].has(b) ? 0 : Math.round(minAngle(samples[i], samples[j]) * R);
    dist[i * n + j] = dist[j * n + i] = km;
  }
  fs.writeFileSync(path.join(OUT, 'globle.json'), JSON.stringify({ ids: COUNTRIES.map((c) => c[0]), km: dist }));
  log('globle.json', (fs.statSync(path.join(OUT, 'globle.json')).size / 1024).toFixed(0) + ' KB');
  return { proj };
}

// ------------------------------------------------------------------ US states
const STATES = require('./geo-states.js');
const STATE_ALT = { HI: ["Hawai'i", 'Hawaiʻi'] };
const CAPITAL_ALT = { MN: ['St. Paul', 'St Paul'] };

async function readShapes(zip, name) {
  const dir = path.join(CACHE, name);
  if (!fs.existsSync(path.join(dir, name + '.shp'))) {
    fs.mkdirSync(dir, { recursive: true });
    require('child_process').execFileSync(process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar', ['-xf', path.join(CACHE, zip), '-C', dir]);
  }
  return (await shapefile.read(path.join(dir, name + '.shp'), path.join(dir, name + '.dbf'))).features;
}

async function buildUS() {
  const feats = (await readShapes('states5m.zip', 'cb_2023_us_state_5m')).filter((f) => STATES.some((s) => s[0] === f.properties.STUSPS) || f.properties.STUSPS === 'DC');
  for (const f of feats) f.geometry = rewind(f.geometry);
  const pp = readJson('ne_10m_populated_places_simple.geojson').features.map((f) => f.properties).filter((p) => p.adm0_a3 === 'USA');
  const proj = d3.geoAlbersUsa().fitExtent([[10, 10], [990, 610]], { type: 'FeatureCollection', features: feats });
  const projected = feats.map((f) => geoProject(f, proj));
  const simple = simplifyPlanar(projected, 0.04, 2e5);
  const byCode = {};
  feats.forEach((f, i) => (byCode[f.properties.STUSPS] = { geo: f.geometry, map: simple[i] }));
  fs.mkdirSync(path.join(OUT, 'flags'), { recursive: true });
  const states = [];
  // km per map pixel: Albers USA keeps the lower 48 near true scale; Alaska is drawn at 0.35×.
  const kmPerPx = (code) => {
    const lp = code === 'AK' ? [-150, 61] : code === 'HI' ? [-157, 20.5] : [-98, 39];
    const a = proj(lp), b = proj([lp[0] + 1, lp[1]]);
    return (d3.geoDistance(lp, [lp[0] + 1, lp[1]]) * R) / Math.hypot(b[0] - a[0], b[1] - a[1]);
  };
  for (const [code, name, cap] of STATES) {
    const s = byCode[code];
    const capP = pp.find((p) => p.adm1name === name && /Admin-1 capital/.test(p.featurecla) && p.name.replace(/\s+/g, ' ').replace('St. ', 'Saint ') === cap);
    if (!capP) throw new Error('no capital for ' + name);
    const ll = [capP.longitude, capP.latitude];
    if (!d3.geoContains({ type: 'Feature', geometry: s.geo }, ll)) log('note: capital point outside the 5m outline:', name);
    const keep = code === 'HI' ? (p) => d3.geoCentroid({ type: 'Polygon', coordinates: p })[0] > -161 : undefined;
    const ol = outline(s.geo, [ll], { gap: 600, keep });
    const flagSrc = path.join(CACHE, 'stateflags', name.replace(/ /g, '_') + '.svg');
    states.push({
      id: code, n: name, a: STATE_ALT[code] || [], cap: [cap], ca: CAPITAL_ALT[code] || [], r: ['us'],
      flag: 'flags/' + (await writeFlag(flagSrc, 'us-' + code.toLowerCase())),
      d: pathOf(s.map), bb: bboxOf(s.map), lp: d3.geoPath().centroid(s.map).map(r1), tiny: false,
      cp: [proj(ll).map(r1)], cll: [[capP.latitude, capP.longitude]], kpp: Math.round(kmPerPx(code) * 1000) / 1000,
      area: Math.round(d3.geoArea({ type: 'Feature', geometry: s.geo }) * R * R), o: ol.d, ocp: ol.pts,
    });
  }
  // Neighbours (shared borders) between states, for the record (not a game yet).
  const us = { w: 1000, h: 620, land: pathOf(byCode.DC.map), states };
  fs.writeFileSync(path.join(OUT, 'us.json'), JSON.stringify(us));
  log('us.json', (fs.statSync(path.join(OUT, 'us.json')).size / 1024).toFixed(0) + ' KB');
  return { proj, byCode };
}

// ------------------------------------------------------------------ US area codes
function parseCsv(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    const o = [];
    let c = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"') {
          if (line[i + 1] === '"') { c += '"'; i++; } else q = false;
        } else c += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { o.push(c); c = ''; } else c += ch;
    }
    o.push(c);
    rows.push(o);
  }
  return rows;
}

async function buildAreaCodes(usProj, states) {
  const csv = parseCsv(fs.readFileSync(path.join(CACHE, 'npa_report.csv'), 'utf8'));
  const fileDate = csv[0][1];
  const head = csv[1].map((h) => h.trim());
  const rows = csv.slice(2).map((v) => Object.fromEntries(head.map((h, i) => [h, (v[i] || '').trim()])));
  const stateCodes = new Set(STATES.map((s) => s[0]).concat('DC'));
  const live = rows.filter((r) => r.COUNTRY === 'US' && r.IN_SERVICE === 'Y' && r.USE === 'G' && stateCodes.has(r.LOCATION));
  const shapes = readJson('area-codes.geojson').features.filter((f) => f.properties.COUNTRY === 'UNITED STATES');
  // One shape per code (a few codes come in several pieces), on a 1e-4° grid so clipping is exact.
  const pc = require('polygon-clipping');
  const grid = (g) => polygonsOf(g).map((p) => p.map((r) => r.map(([x, y]) => [Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4])));
  const pieces = {};
  for (const f of shapes) (pieces[f.properties.NPA] = pieces[f.properties.NPA] || []).push(grid(f.geometry));
  const shapeOf = {};
  const setShape = (npa, coords) => {
    const g = rewind({ type: 'MultiPolygon', coordinates: coords });
    shapeOf[npa] = { geo: g, coords, area: d3.geoArea({ type: 'Feature', geometry: g }) };
  };
  for (const [npa, list] of Object.entries(pieces)) setShape(npa, list.length > 1 ? pc.union(...list) : pc.union(list[0]));
  const liveSet = new Set(live.map((r) => r.NPA_ID));
  // An overlay complex covers the 2015 shapes of its members that were not themselves overlays and
  // belong to no other complex (e.g. 480/602/623 were three splits of Phoenix, now overlaid; 917
  // spans two complexes so it is never a piece of one). A code covers the union of its complexes,
  // or just its own shape when it isn't an overlay.
  const complexes = (r) => (r.OVERLAY_COMPLEX || '').split(',').map((s) => s.split('/').map((x) => x.trim()).filter(Boolean)).filter((c) => c.length > 1);
  const rowOf = Object.fromEntries(rows.filter((r) => r.COUNTRY === 'US').map((r) => [r.NPA_ID, r]));
  const typeOf = Object.fromEntries(shapes.map((f) => [f.properties.NPA, f.properties.TYPE]));
  const basesOfComplex = (c) => {
    const own = c.filter((x) => shapeOf[x] && typeOf[x] !== 'O' && rowOf[x] && complexes(rowOf[x]).length <= 1);
    if (own.length) return own;
    const any = c.filter((x) => shapeOf[x]).sort((a, b) => shapeOf[a].area - shapeOf[b].area);
    return any.slice(0, 1);
  };
  const bases = new Map(); // base npa -> index
  const codes = [];
  for (const r of live) {
    const cx = complexes(r);
    let b = cx.length ? [...new Set(cx.flatMap(basesOfComplex))] : shapeOf[r.NPA_ID] ? [r.NPA_ID] : [];
    if (!b.length && shapeOf[r.NPA_ID]) b = [r.NPA_ID];
    if (!b.length) { log('area code without a map shape, skipped:', r.NPA_ID, r.LOCATION); continue; }
    for (const x of b) if (!bases.has(x)) bases.set(x, bases.size);
    codes.push({ c: r.NPA_ID, st: r.LOCATION, b: b.map((x) => bases.get(x)), since: (r.IN_SERVICE_DT || '').slice(-4), tz: r.TIME_ZONE });
  }
  // Clean the 2015 shapes into areas that don't overlap: the same shape listed under two codes
  // becomes one area, and an old shape that still includes its later splits loses those parts.
  let baseIds = [...bases.keys()];
  const alias = {};
  const bbOf = (npa) => { const b = d3.geoBounds({ type: 'Feature', geometry: shapeOf[npa].geo }); return b[0].concat(b[1]); };
  for (let i = 0; i < baseIds.length; i++) for (let j = 0; j < i; j++) {
    const a = baseIds[i], b = baseIds[j];
    if (alias[b] || alias[a]) continue;
    const ra = shapeOf[a].area / shapeOf[b].area;
    if (Math.abs(ra - 1) < 0.01 && bbOf(a).every((v, k) => Math.abs(v - bbOf(b)[k]) < 0.05)) alias[a] = b;
  }
  const stateOfBase = (npa) => (rowOf[npa] && stateCodes.has(rowOf[npa].LOCATION) ? rowOf[npa].LOCATION : shapes.find((f) => f.properties.NPA === npa).properties.STATE);
  const realBases = baseIds.filter((x) => !alias[x]);
  const byState = {};
  for (const b of realBases) (byState[stateOfBase(b)] = byState[stateOfBase(b)] || []).push(b);
  for (const list of Object.values(byState)) {
    list.sort((a, b) => shapeOf[a].area - shapeOf[b].area);
    const done = [];
    for (const b of list) {
      if (done.length) {
        const before = shapeOf[b].area;
        setShape(b, pc.difference(shapeOf[b].coords, ...done.map((x) => shapeOf[x].coords)));
        if (shapeOf[b].area < before * 0.01) log('note: area of', b, 'is covered by smaller areas');
      }
      done.push(b);
    }
  }
  // Renumber: codes point at the cleaned areas.
  const newIndex = new Map(realBases.map((b, i) => [b, i]));
  for (const c of codes) c.b = [...new Set(c.b.map((i) => newIndex.get(alias[baseIds[i]] || baseIds[i])))];
  baseIds = realBases;
  const projected = baseIds.map((id) => geoProject({ type: 'Feature', properties: {}, geometry: shapeOf[id].geo }, usProj));
  const simple = simplifyPlanar(projected, 0.04, 2e5);
  // Name each area after the biggest city in it.
  const pp = readJson('ne_10m_populated_places_simple.geojson').features.map((f) => f.properties).filter((p) => p.adm0_a3 === 'USA').sort((a, b) => b.pop_max - a.pop_max);
  const areas = baseIds.map((id, i) => {
    const f = { type: 'Feature', geometry: shapeOf[id].geo };
    const st = codes.find((c) => c.b.includes(i)).st;
    let city = pp.find((p) => d3.geoContains(f, [p.longitude, p.latitude]));
    let near = false;
    if (!city) {
      // No listed city inside: name the closest one instead.
      const c = d3.geoCentroid(f);
      const stName = (STATES.find((x) => x[0] === st) || [])[1];
      const same = pp.filter((p) => p.adm1name === stName);
      city = (same.length ? same : pp).slice().sort((a, b) => d3.geoDistance(c, [a.longitude, a.latitude]) - d3.geoDistance(c, [b.longitude, b.latitude]))[0];
      near = true;
    }
    return { d: pathOf(simple[i]), bb: simple[i].geometry ? bboxOf(simple[i]) : null, city: city.name.replace(/\s+/g, ' '), near, st };
  });
  // Sanity: the areas of each state should add up to about the state (no gaps, no double cover).
  const stArea = {};
  baseIds.forEach((id, i) => (stArea[areas[i].st] = (stArea[areas[i].st] || 0) + shapeOf[id].area));
  for (const [st, a] of Object.entries(stArea)) {
    const real = states[st] ? d3.geoArea({ type: 'Feature', geometry: states[st].geo }) : 0;
    if (real && Math.abs(a / real - 1) > 0.06) log('note: area codes of', st, 'cover', Math.round((a / real) * 100) + '% of the state');
  }
  const missing = areas.map((a, i) => (a.d ? null : baseIds[i])).filter(Boolean);
  if (missing.length) log('areas with no drawable shape:', missing.join(','));
  codes.sort((a, b) => a.c.localeCompare(b.c));
  const out = { date: fileDate, areas, codes, states: Object.fromEntries(STATES.map((s) => [s[0], s[1]]).concat([['DC', 'District of Columbia']])) };
  fs.writeFileSync(path.join(OUT, 'areacodes.json'), JSON.stringify(out));
  log('areacodes.json', (fs.statSync(path.join(OUT, 'areacodes.json')).size / 1024).toFixed(0) + ' KB,', codes.length, 'codes on', areas.length, 'areas (NANPA list of', fileDate + ')');
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const t = Date.now();
  await buildWorld();
  const us = await buildUS();
  await buildAreaCodes(us.proj, us.byCode);
  require('./geo-china.js').build();
  fs.copyFileSync(path.join(__dirname, 'geo-sources.md'), path.join(OUT, 'SOURCES.md'));
  log('done in', ((Date.now() - t) / 1000).toFixed(1) + 's');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
