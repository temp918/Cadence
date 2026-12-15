#!/usr/bin/env node
// Checks the Chinese place names (build/geo-zh.js, build/geo-china.js):
//  1. every name has one pinyin syllable per character, each a reading CC-CEDICT gives that character;
//  2. compares them with Wikidata's zh-cn labels (cached in build/.cache/zh/geo-wikidata.json; run with
//     --fetch to download them), listing every difference to review.
// Run: node build/geo-zh-check.js [--fetch]
'use strict';
const fs = require('fs');
const path = require('path');
const CACHE = path.join(__dirname, '.cache');
const { world, us } = require('./geo-zh.js');
const { PROVINCES } = require('./geo-china.js');
const COUNTRIES = require('./geo-countries.js');

// ---- 1. readings
const readings = {};
for (const line of fs.readFileSync(path.join(CACHE, 'zh', 'cedict.txt'), 'utf8').split('\n')) {
  const m = line.match(/^(\S+) (\S+) \[([^\]]+)\] /);
  if (!m) continue;
  const tr = [...m[1]], si = [...m[2]], py = m[3].toLowerCase().replace(/u:/g, 'v').split(' ');
  if (py.length !== si.length) continue;
  si.forEach((c, i) => (readings[c] = readings[c] || new Set()).add(py[i]));
  tr.forEach((c, i) => (readings[c] = readings[c] || new Set()).add(py[i]));
}
let bad = 0;
const all = [];
function check(where, entry) {
  const [zh, py] = entry.split('|');
  if (!py) { console.log('NO PINYIN', where, entry); bad++; return; }
  all.push([where, zh]);
  const chars = [...zh].filter((c) => !'（）()'.includes(c));
  const syl = py.replace(/\//g, ' ').trim().split(/\s+/);
  if (chars.length !== syl.length) { console.log('COUNT', where, entry); bad++; return; }
  chars.forEach((c, i) => {
    const r = readings[c];
    if (!r || !r.has(syl[i])) { console.log('READING', where, c, syl[i], 'cedict:', r ? [...r].join(',') : 'none'); bad++; }
  });
}
for (const [id, [n, alts, caps, capAlts]] of Object.entries(world)) {
  check(id, n); alts.forEach((a) => check(id + ' alt', a)); caps.forEach((a) => check(id + ' cap', a)); capAlts.forEach((a) => check(id + ' cap alt', a));
}
for (const [id, [n, alts, cap, capAlts]] of Object.entries(us)) {
  check('us ' + id, n); alts.forEach((a) => check('us ' + id + ' alt', a)); check('us ' + id + ' cap', cap); capAlts.forEach((a) => check('us ' + id + ' cap alt', a));
}
for (const p of PROVINCES) {
  check('cn ' + p.id, p.zh); (p.zhAlt || []).forEach((a) => check('cn ' + p.id + ' alt', a));
  if (p.capZh) check('cn ' + p.id + ' cap', p.capZh);
}
// Every country and capital is there, in the same order of capitals.
for (const [id, , , caps] of COUNTRIES) {
  if (!world[id]) { console.log('MISSING country', id); bad++; continue; }
  if (world[id][2].length !== caps.length) { console.log('CAPITAL COUNT', id); bad++; }
}
console.log('readings checked:', all.length, 'names,', bad, 'problems');

// ---- 2. Wikidata zh-cn labels
const WD = path.join(CACHE, 'zh', 'geo-wikidata.json');
const norm = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
function targets() {
  const a0 = JSON.parse(fs.readFileSync(path.join(CACHE, 'ne_10m_admin_0_countries.geojson'), 'utf8')).features.map((f) => f.properties);
  const a1 = JSON.parse(fs.readFileSync(path.join(CACHE, 'ne_10m_admin_1_states_provinces.geojson'), 'utf8')).features.map((f) => f.properties);
  const pp = JSON.parse(fs.readFileSync(path.join(CACHE, 'ne_10m_populated_places.geojson'), 'utf8')).features.map((f) => f.properties);
  const out = [];
  const capQ = (a3, name, adm1) => {
    const c = pp.filter((x) => (x.ADM0_A3 === a3 || x.SOV_A3 === a3) && (!adm1 || x.ADM1NAME === adm1) && [x.NAME, x.NAMEASCII, x.NAMEALT, x.NAMEPAR, x.NAME_EN].some((n) => n && norm(n).replace(/^st/, 'saint') === norm(name).replace(/^st/, 'saint')));
    c.sort((x, y) => (/capital/.test(y.FEATURECLA) ? 1 : 0) - (/capital/.test(x.FEATURECLA) ? 1 : 0) || y.POP_MAX - x.POP_MAX);
    return c[0] && c[0].WIKIDATAID;
  };
  for (const [id, , , caps] of COUNTRIES) {
    const p = a0.find((x) => x.ADM0_A3 === id);
    if (p && p.WIKIDATAID) out.push({ q: p.WIKIDATAID, what: id, ours: world[id][0] });
    caps.forEach((c, i) => { const q = capQ(id, c); if (q) out.push({ q, what: id + ' cap ' + c, ours: world[id][2][i] }); });
  }
  const STATES = require('./geo-states.js');
  for (const [code, name, cap] of STATES) {
    const s = a1.find((x) => x.adm0_a3 === 'USA' && x.postal === code);
    if (s && s.wikidataid) out.push({ q: s.wikidataid, what: 'us ' + code, ours: us[code][0] });
    const q = capQ('USA', cap, name);
    if (q) out.push({ q, what: 'us ' + code + ' cap ' + cap, ours: us[code][2] });
  }
  for (const p of PROVINCES) {
    if (p.wd) out.push({ q: p.wd, what: 'cn ' + p.id, ours: p.zh });
    if (p.capWd) out.push({ q: p.capWd, what: 'cn ' + p.id + ' cap', ours: p.capZh });
  }
  return out;
}
(async () => {
  if (process.argv.includes('--fetch')) {
    const t = targets();
    const ids = [...new Set(t.map((x) => x.q))];
    const labels = {};
    for (let i = 0; i < ids.length; i += 50) {
      const url = 'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels&languages=zh-cn|zh-hans|zh&ids=' + ids.slice(i, i + 50).join('|');
      const r = await fetch(url, { headers: { 'User-Agent': 'cadence-build/1.0 (geography names check)' } });
      const j = await r.json();
      for (const [q, e] of Object.entries(j.entities || {})) labels[q] = { cn: e.labels && e.labels['zh-cn'] && e.labels['zh-cn'].value, hans: e.labels && e.labels['zh-hans'] && e.labels['zh-hans'].value, zh: e.labels && e.labels.zh && e.labels.zh.value };
    }
    fs.writeFileSync(WD, JSON.stringify({ targets: t, labels }, null, 1));
    console.log('fetched', Object.keys(labels).length, 'labels');
  }
  if (!fs.existsSync(WD)) return;
  const { targets: t, labels } = JSON.parse(fs.readFileSync(WD, 'utf8'));
  let diff = 0;
  for (const x of t) {
    const l = labels[x.q] || {};
    const ref = l.cn || l.hans || l.zh || '';
    const ours = x.ours.split('|')[0];
    if (ref !== ours && ref.replace(/[州市省]$|自治区$|特别行政区$|壮族自治区$|回族自治区$|维吾尔自治区$/, '') !== ours.replace(/州$/, '')) {
      console.log('DIFF', x.what, 'ours', ours, '| wikidata', JSON.stringify(l));
      diff++;
    }
  }
  console.log('wikidata: compared', t.length, ',', diff, 'differences to review');
})();
