#!/usr/bin/env node
// The China map and the Chinese names for the geography games (run by build/geo.js, or alone:
// node build/geo-china.js):
//   china.json  China's provinces, autonomous regions and municipalities (Natural Earth 1:10m admin-1)
//               plus Hong Kong and Macau (admin-0): names, capitals, map paths (Albers conic, standard
//               parallels 25°N and 47°N), outlines, neighbours, area. Taiwan is drawn as a neighbour,
//               not asked about (the games follow the places each government actually administers).
//   zh.json     Chinese names with pinyin for every place in world.json, us.json and china.json
//               (build/geo-zh.js and the table below), for the games' Chinese mode.
'use strict';
const fs = require('fs');
const path = require('path');
const d3 = require('d3-geo');
const { geoProject } = require('d3-geo-projection');
const topojson = Object.assign({}, require('topojson-server'), require('topojson-client'), require('topojson-simplify'));

const ROOT = path.join(__dirname, '..');
const CACHE = path.join(__dirname, '.cache');
const OUT = path.join(ROOT, 'ui', 'renderer', 'geo');
const R = 6371.0088;
const r1 = (v) => Math.round(v * 10) / 10;
const log = (...a) => console.log('[geo-china]', ...a);
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(CACHE, f), 'utf8'));

// id (ISO 3166-2 suffix), English name, other English names, Chinese 'characters|pinyin', other Chinese
// names, capital (none for the municipalities and the two special administrative regions), its
// other names, Chinese capital, [lat, lon] of the capital (Natural Earth populated places).
const P = (id, n, a, zh, zhAlt, cap, ca, capZh, ll) => ({ id, n, a, zh, zhAlt, cap, ca, capZh, ll });
const PROVINCES = [
  // ---- municipalities
  P('BJ', 'Beijing', ['Peking'], '北京|bei3 jing1', ['北京市|bei3 jing1 / shi4'], '', [], '', null),
  P('TJ', 'Tianjin', [], '天津|tian1 jin1', ['天津市|tian1 jin1 / shi4'], '', [], '', null),
  P('SH', 'Shanghai', [], '上海|shang4 hai3', ['上海市|shang4 hai3 / shi4'], '', [], '', null),
  P('CQ', 'Chongqing', [], '重庆|chong2 qing4', ['重庆市|chong2 qing4 / shi4'], '', [], '', null),
  // ---- provinces
  P('HE', 'Hebei', [], '河北|he2 bei3', ['河北省|he2 bei3 / sheng3'], 'Shijiazhuang', [], '石家庄|shi2 jia1 zhuang1', [38.05, 114.48]),
  P('SX', 'Shanxi', [], '山西|shan1 xi1', ['山西省|shan1 xi1 / sheng3'], 'Taiyuan', [], '太原|tai4 yuan2', [37.88, 112.54]),
  P('LN', 'Liaoning', [], '辽宁|liao2 ning2', ['辽宁省|liao2 ning2 / sheng3'], 'Shenyang', ['Mukden'], '沈阳|shen3 yang2', [41.81, 123.45]),
  P('JL', 'Jilin', [], '吉林|ji2 lin2', ['吉林省|ji2 lin2 / sheng3'], 'Changchun', [], '长春|chang2 chun1', [43.87, 125.34]),
  P('HL', 'Heilongjiang', [], '黑龙江|hei1 long2 jiang1', ['黑龙江省|hei1 long2 jiang1 / sheng3'], 'Harbin', [], '哈尔滨|ha1 er3 bin1', [45.75, 126.65]),
  P('JS', 'Jiangsu', [], '江苏|jiang1 su1', ['江苏省|jiang1 su1 / sheng3'], 'Nanjing', ['Nanking'], '南京|nan2 jing1', [32.05, 118.78]),
  P('ZJ', 'Zhejiang', [], '浙江|zhe4 jiang1', ['浙江省|zhe4 jiang1 / sheng3'], 'Hangzhou', [], '杭州|hang2 zhou1', [30.25, 120.17]),
  P('AH', 'Anhui', [], '安徽|an1 hui1', ['安徽省|an1 hui1 / sheng3'], 'Hefei', [], '合肥|he2 fei2', [31.85, 117.28]),
  P('FJ', 'Fujian', [], '福建|fu2 jian4', ['福建省|fu2 jian4 / sheng3'], 'Fuzhou', [], '福州|fu2 zhou1', [26.08, 119.3]),
  P('JX', 'Jiangxi', [], '江西|jiang1 xi1', ['江西省|jiang1 xi1 / sheng3'], 'Nanchang', [], '南昌|nan2 chang1', [28.68, 115.88]),
  P('SD', 'Shandong', [], '山东|shan1 dong1', ['山东省|shan1 dong1 / sheng3'], 'Jinan', [], '济南|ji3 nan2', [36.68, 116.99]),
  P('HA', 'Henan', [], '河南|he2 nan2', ['河南省|he2 nan2 / sheng3'], 'Zhengzhou', [], '郑州|zheng4 zhou1', [34.76, 113.66]),
  P('HB', 'Hubei', [], '湖北|hu2 bei3', ['湖北省|hu2 bei3 / sheng3'], 'Wuhan', [], '武汉|wu3 han4', [30.58, 114.27]),
  P('HN', 'Hunan', [], '湖南|hu2 nan2', ['湖南省|hu2 nan2 / sheng3'], 'Changsha', [], '长沙|chang2 sha1', [28.2, 112.97]),
  P('GD', 'Guangdong', [], '广东|guang3 dong1', ['广东省|guang3 dong1 / sheng3'], 'Guangzhou', ['Canton'], '广州|guang3 zhou1', [23.15, 113.32]),
  P('HI', 'Hainan', [], '海南|hai3 nan2', ['海南省|hai3 nan2 / sheng3'], 'Haikou', [], '海口|hai3 kou3', [20.05, 110.32]),
  P('SC', 'Sichuan', [], '四川|si4 chuan1', ['四川省|si4 chuan1 / sheng3'], 'Chengdu', [], '成都|cheng2 du1', [30.67, 104.07]),
  P('GZ', 'Guizhou', [], '贵州|gui4 zhou1', ['贵州省|gui4 zhou1 / sheng3'], 'Guiyang', [], '贵阳|gui4 yang2', [26.58, 106.72]),
  P('YN', 'Yunnan', [], '云南|yun2 nan2', ['云南省|yun2 nan2 / sheng3'], 'Kunming', [], '昆明|kun1 ming2', [25.07, 102.68]),
  P('SN', 'Shaanxi', [], '陕西|shan3 xi1', ['陕西省|shan3 xi1 / sheng3'], "Xi'an", ['Xian'], '西安|xi1 an1', [34.28, 108.89]),
  P('GS', 'Gansu', [], '甘肃|gan1 su4', ['甘肃省|gan1 su4 / sheng3'], 'Lanzhou', [], '兰州|lan2 zhou1', [36.06, 103.79]),
  P('QH', 'Qinghai', [], '青海|qing1 hai3', ['青海省|qing1 hai3 / sheng3'], 'Xining', [], '西宁|xi1 ning2', [36.62, 101.77]),
  // ---- autonomous regions
  P('NM', 'Inner Mongolia', ['Nei Mongol', 'Nei Menggu'], '内蒙古|nei4 / meng3 gu3', ['内蒙古自治区|nei4 / meng3 gu3 / zi4 zhi4 qu1'], 'Hohhot', ['Huhehaote', 'Huhhot'], '呼和浩特|hu1 he2 hao4 te4', [40.82, 111.66]),
  P('GX', 'Guangxi', [], '广西|guang3 xi1', ['广西壮族自治区|guang3 xi1 / zhuang4 zu2 / zi4 zhi4 qu1'], 'Nanning', [], '南宁|nan2 ning2', [22.82, 108.32]),
  P('XZ', 'Tibet', ['Xizang'], '西藏|xi1 zang4', ['西藏自治区|xi1 zang4 / zi4 zhi4 qu1'], 'Lhasa', [], '拉萨|la1 sa4', [29.65, 91.1]),
  P('NX', 'Ningxia', [], '宁夏|ning2 xia4', ['宁夏回族自治区|ning2 xia4 / hui2 zu2 / zi4 zhi4 qu1'], 'Yinchuan', [], '银川|yin2 chuan1', [38.47, 106.27]),
  P('XJ', 'Xinjiang', [], '新疆|xin1 jiang1', ['新疆维吾尔自治区|xin1 jiang1 / wei2 wu2 er3 / zi4 zhi4 qu1'], 'Ürümqi', ['Urumqi', 'Urumchi', 'Wulumuqi'], '乌鲁木齐|wu1 lu3 mu4 qi2', [43.81, 87.57]),
  // ---- special administrative regions
  P('HK', 'Hong Kong', [], '香港|xiang1 gang3', ['香港特别行政区|xiang1 gang3 / te4 bie2 / xing2 zheng4 qu1'], '', [], '', null),
  P('MO', 'Macau', ['Macao'], '澳门|ao4 men2', ['澳门特别行政区|ao4 men2 / te4 bie2 / xing2 zheng4 qu1'], '', [], '', null),
];

// ---------------------------------------------------------------- pinyin for display
const MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', v: 'ǖǘǚǜ' };
function markSyl(syl) {
  const m = syl.match(/^([a-z]+?)([1-5])$/);
  if (!m) throw new Error('bad syllable ' + syl);
  let [, s, t] = m;
  const tone = Number(t);
  if (tone === 5) return s.replace(/v/g, 'ü');
  let at = s.search(/[ae]/);
  if (at < 0) at = s.indexOf('ou');
  if (at < 0) for (let i = s.length - 1; i >= 0; i--) if ('iouv'.includes(s[i])) { at = i; break; }
  if (at < 0) throw new Error('no vowel in ' + syl);
  return (s.slice(0, at) + MARKS[s[at]][tone - 1] + s.slice(at + 1)).replace(/v/g, 'ü');
}
/** "sha1 te4 / a1 la1 bo2" → "Shātè Ālābó" ("hé" between two names stays lower case). */
function display(py) {
  return py
    .split('/')
    .map((w) => w.trim().split(/\s+/))
    .map((syls) => {
      const word = syls.map((s, i) => (i > 0 && /^[aoe]/.test(s) ? "'" : '') + markSyl(s)).join('');
      return syls.join(' ') === 'he2' ? word : word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}
const pair = (e) => {
  const [zh, py] = e.split('|');
  return [zh, display(py)];
};

// ---------------------------------------------------------------- geometry
function polygonsOf(g) {
  if (!g) return [];
  if (g.type === 'Polygon') return [g.coordinates];
  if (g.type === 'MultiPolygon') return g.coordinates;
  if (g.type === 'GeometryCollection') return g.geometries.flatMap(polygonsOf);
  return [];
}
function rewind(g) {
  const polys = polygonsOf(g).map((p) => (d3.geoArea({ type: 'Polygon', coordinates: p }) > 2 * Math.PI ? p.map((r) => r.slice().reverse()) : p));
  return { type: 'MultiPolygon', coordinates: polys };
}
function simplifyPlanar(features, minArea, quant = 1e5) {
  const objects = {};
  features.forEach((f, i) => (objects['f' + i] = f));
  let topo = topojson.topology(objects, quant);
  topo = topojson.presimplify(topo, topojson.planarTriangleArea);
  topo = topojson.simplify(topo, minArea);
  return features.map((_, i) => topojson.feature(topo, topo.objects['f' + i]));
}
const pathOf = (f) => (f && f.geometry ? d3.geoPath().digits(1)(f) || '' : '');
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
/** The outline on its own in a 200×200 box (its biggest piece and pieces near it), and where `points` land. */
function outline(g, points) {
  let polys = polygonsOf(g);
  if (polys.length > 1) {
    const areas = polys.map((p) => d3.geoArea({ type: 'Polygon', coordinates: p }));
    const big = polys[areas.indexOf(Math.max(...areas))];
    const c = d3.geoCentroid({ type: 'Polygon', coordinates: big });
    polys = polys.filter((p) => d3.geoDistance(c, d3.geoCentroid({ type: 'Polygon', coordinates: p })) * R < 900);
  }
  const f = { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: polys } };
  const c = d3.geoCentroid(f);
  const proj = d3.geoAzimuthalEqualArea().rotate([-c[0], -c[1]]).fitExtent([[8, 8], [192, 192]], f);
  const [s] = simplifyPlanar([geoProject(f, proj)], 0.25, 1e5);
  return { d: pathOf(dropSpecks(s, 0.6)), pts: points.map((p) => proj(p).map(r1)) };
}

// ---------------------------------------------------------------- china.json
function buildChina() {
  const a1 = readJson('ne_10m_admin_1_states_provinces.geojson').features;
  const a0 = readJson('ne_10m_admin_0_countries.geojson').features;
  const shapes = {};
  for (const p of PROVINCES) {
    let feats;
    if (p.id === 'HK') feats = a0.filter((f) => f.properties.ADM0_A3 === 'HKG');
    else if (p.id === 'MO') feats = a0.filter((f) => f.properties.ADM0_A3 === 'MAC');
    else feats = a1.filter((f) => f.properties.adm0_a3 === 'CHN' && f.properties.iso_3166_2 === 'CN-' + p.id);
    if (feats.length !== 1) throw new Error(`${feats.length} shapes for ${p.id}`);
    shapes[p.id] = { geo: rewind(feats[0].geometry), props: feats[0].properties };
  }
  // Province borders from one topology, so neighbours share their edges.
  const topo = topojson.topology({ all: { type: 'FeatureCollection', features: PROVINCES.map((p) => ({ type: 'Feature', properties: { id: p.id }, geometry: shapes[p.id].geo })) } }, 1e7);
  const geoms = topo.objects.all.geometries;
  const nbIdx = topojson.neighbors(geoms);
  const nb = {};
  geoms.forEach((g, i) => (nb[g.properties.id] = nbIdx[i].map((j) => geoms[j].properties.id)));
  // Macau's border (an admin-0 shape) doesn't share its line with Guangdong's (admin-1): add it.
  for (const [x, y] of [['MO', 'GD'], ['HK', 'GD']]) {
    if (!nb[x].includes(y)) nb[x].push(y);
    if (!nb[y].includes(x)) nb[y].push(x);
  }
  for (const k of Object.keys(nb)) nb[k].sort();

  const proj = d3.geoConicEqualArea().parallels([25, 47]).rotate([-105, 0]);
  const fc = { type: 'FeatureCollection', features: PROVINCES.map((p) => ({ type: 'Feature', geometry: shapes[p.id].geo })) };
  const W = 1000;
  proj.fitWidth(W - 40, fc);
  const [[, y0], [, y1]] = d3.geoPath(proj).bounds(fc);
  const H = Math.ceil(y1 - y0 + 40);
  proj.fitExtent([[20, 20], [W - 20, H - 20]], fc);
  const projected = PROVINCES.map((p) => geoProject({ type: 'Feature', properties: {}, geometry: shapes[p.id].geo }, proj));
  const simple = simplifyPlanar(projected, 0.04, 2e5);
  // Neighbouring countries (and Taiwan) in grey around it.
  const around = a0.filter((f) => !['CHN', 'HKG', 'MAC'].includes(f.properties.ADM0_A3)).filter((f) => {
    const b = d3.geoBounds(f);
    return b[1][0] > 60 && b[0][0] < 150 && b[1][1] > 0 && b[0][1] < 60;
  });
  // Only what can come into view (a margin around the map), drawn coarser than the provinces.
  proj.clipExtent([[-400, -300], [W + 400, H + 300]]);
  const landProj = simplifyPlanar(around.map((f) => geoProject({ type: 'Feature', properties: {}, geometry: rewind(f.geometry) }, proj)), 0.3, 1e5);
  proj.clipExtent(null);
  const land = landProj.map((f) => pathOf(dropSpecks(f, 2))).join('');
  const kmPerPx = (ll) => {
    const a = proj([ll[1], ll[0]]), b = proj([ll[1] + 1, ll[0]]);
    return (d3.geoDistance([ll[1], ll[0]], [ll[1] + 1, ll[0]]) * R) / Math.hypot(b[0] - a[0], b[1] - a[1]);
  };
  const places = PROVINCES.map((p, i) => {
    const s = shapes[p.id];
    const f = dropSpecks(simple[i], 0.3);
    const areaPx = d3.geoPath().area(f);
    const lab = s.props.longitude != null && s.props.latitude != null && !['HK', 'MO'].includes(p.id) ? proj([s.props.longitude, s.props.latitude]) : d3.geoPath().centroid(f);
    if (p.ll && !d3.geoContains({ type: 'Feature', geometry: s.geo }, [p.ll[1], p.ll[0]])) log('note: capital outside its shape:', p.id);
    const ol = outline(s.geo, p.ll ? [[p.ll[1], p.ll[0]]] : []);
    const centre = p.ll || [d3.geoCentroid({ type: 'Feature', geometry: s.geo })[1], d3.geoCentroid({ type: 'Feature', geometry: s.geo })[0]];
    return {
      id: p.id, n: p.n, a: p.a, cap: p.cap ? [p.cap] : [], ca: p.ca, r: ['cn'], flag: '',
      d: pathOf(f), bb: bboxOf(f), lp: lab.map(r1), tiny: areaPx < 60,
      cp: p.ll ? [proj([p.ll[1], p.ll[0]]).map(r1)] : [], cll: p.ll ? [p.ll] : [], kpp: Math.round(kmPerPx(centre) * 1000) / 1000,
      area: Math.round(d3.geoArea({ type: 'Feature', geometry: s.geo }) * R * R), nb: nb[p.id], o: ol.d, ocp: ol.pts,
    };
  });
  const china = { w: W, h: H, land, places };
  fs.writeFileSync(path.join(OUT, 'china.json'), JSON.stringify(china));
  log('china.json', (fs.statSync(path.join(OUT, 'china.json')).size / 1024).toFixed(0) + ' KB,', places.length, 'places, map', W + '×' + H);
  log('tiny:', places.filter((p) => p.tiny).map((p) => p.id).join(' '), '· areas km²:', places.map((p) => p.id + ' ' + p.area).join(', '));
  return china;
}

// ---------------------------------------------------------------- zh.json
function buildZh() {
  const { world, us } = require('./geo-zh.js');
  const out = {};
  for (const [id, [n, alts, caps, capAlts]] of Object.entries(world)) out['w:' + id] = { n: pair(n), a: alts.map(pair), c: caps.map(pair), ca: capAlts.map(pair) };
  for (const [id, [n, alts, cap, capAlts]] of Object.entries(us)) {
    // A state is also named without 州 ("加利福尼亚" as well as "加利福尼亚州").
    const [zh, py] = n.split('|');
    const bare = zh.replace(/州$/, '') + '|' + py.replace(/\s*\/\s*zhou1$/, '');
    out['us:' + id] = { n: pair(n), a: [pair(bare)].concat(alts.map(pair)), c: [pair(cap)], ca: capAlts.map(pair) };
  }
  for (const p of PROVINCES) out['cn:' + p.id] = { n: pair(p.zh), a: (p.zhAlt || []).map(pair), c: p.capZh ? [pair(p.capZh)] : [], ca: [] };
  // 陕西 is spelled Shaanxi in official romanization (to tell it from 山西 Shanxi): accept that spelling too.
  out['cn:SN'].a.push(['陕西', 'Shaanxi']);
  fs.writeFileSync(path.join(OUT, 'zh.json'), JSON.stringify(out));
  log('zh.json', (fs.statSync(path.join(OUT, 'zh.json')).size / 1024).toFixed(0) + ' KB,', Object.keys(out).length, 'places');
}

function build() {
  fs.mkdirSync(OUT, { recursive: true });
  buildChina();
  buildZh();
}
module.exports = { PROVINCES, build, display };
if (require.main === module) build();
