// Animated stick figures for the exercise demos. Each exercise gives key poses (joint angles at points in
// the cycle); the figure is solved at FRAMES moments in between (eased), so limbs keep their lengths,
// and every bone becomes an SVG line whose ends are animated through those positions (SMIL, no script).
'use strict';
const { C, show, svg, text } = require('../study/anim');

const FRAMES = 40;
const G = 252; // ground line
const LEN = { shin: 48, thigh: 50, torso: 64, upper: 34, fore: 32, head: 11, neck: 9 };
const COL = { body: '#3b3f4a', work: C.orange, far: '#b4b8c2' };
const rad = (d) => (d * Math.PI) / 180;
// Angles in degrees, counter-clockwise from pointing right (so 90 is straight up), as in maths.
const from = (p, len, deg) => ({ x: p.x + len * Math.cos(rad(deg)), y: p.y - len * Math.sin(rad(deg)) });
// The middle joint of a two-bone limb from a to b; `pick` chooses which of the two bends.
function ik(a, b, l1, l2, pick) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.01);
  const ang = Math.atan2(dy, dx);
  const off = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const j1 = { x: a.x + l1 * Math.cos(ang + off), y: a.y + l1 * Math.sin(ang + off) };
  const j2 = { x: a.x + l1 * Math.cos(ang - off), y: a.y + l1 * Math.sin(ang - off) };
  return pick(j1, j2);
}
const ease = (u) => u * u * (3 - 2 * u);
// Pose parameters at cycle position u (0..1) from keys [{ t, ...params }] (first t 0, last t 1).
function at(keys, u) {
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1].t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const f = b.t > a.t ? ease(Math.min(1, Math.max(0, (u - a.t) / (b.t - a.t)))) : 0;
  const out = {};
  for (const k of Object.keys(a)) if (k !== 't') out[k] = a[k] + (b[k] - a[k]) * f;
  return out;
}
const n = (v) => v.toFixed(1);
const anim = (attr, vals, D) => `<animate attributeName="${attr}" values="${vals.join(';')}" dur="${D}s" repeatCount="indefinite"/>`;

// spec: { D, keys, pose(params) -> points, bones: [[a, b, role]], head: [neckPoint, headPoint], weights: [{ at, kind }],
//         title, works, phases: [[t0, t1, label]], floor?: true, extra?: svg }
function figure(spec) {
  const { D } = spec;
  const frames = [];
  for (let i = 0; i <= FRAMES; i++) frames.push(spec.pose(at(spec.keys, i / FRAMES)));
  const track = (p, axis) => frames.map((f) => n(f[p][axis]));
  let body = '';
  body += `<line x1="20" y1="${G}" x2="400" y2="${G}" stroke="${C.line}" stroke-width="2"/>`;
  if (spec.floor) body += `<rect x="40" y="${G - 3}" width="320" height="5" rx="2" fill="#d9dde6"/>`;
  const order = ['far', 'body', 'work'];
  const bones = [...spec.bones].sort((a, b) => order.indexOf(a[2]) - order.indexOf(b[2]));
  for (const [a, b, role] of bones) {
    const w = role === 'far' ? 8 : 9;
    body += `<line x1="${n(frames[0][a].x)}" y1="${n(frames[0][a].y)}" x2="${n(frames[0][b].x)}" y2="${n(frames[0][b].y)}" stroke="${COL[role]}" stroke-width="${w}" stroke-linecap="round">${anim('x1', track(a, 'x'), D)}${anim('y1', track(a, 'y'), D)}${anim('x2', track(b, 'x'), D)}${anim('y2', track(b, 'y'), D)}</line>`;
  }
  // Head: a circle on the end of the neck.
  body += `<circle cx="${n(frames[0].head.x)}" cy="${n(frames[0].head.y)}" r="${LEN.head}" fill="${COL.body}">${anim('cx', track('head', 'x'), D)}${anim('cy', track('head', 'y'), D)}</circle>`;
  for (const wgt of spec.weights || []) {
    const shape = wgt.kind === 'db' ? `<rect x="-11" y="-3" width="22" height="6" rx="2" fill="#6b6f7a"/><rect x="-13" y="-8" width="7" height="16" rx="2" fill="#2c2f36"/><rect x="6" y="-8" width="7" height="16" rx="2" fill="#2c2f36"/>` : `<rect x="-8" y="-11" width="16" height="22" rx="3" fill="#2c2f36"/><rect x="-11" y="-4" width="22" height="8" rx="2" fill="#6b6f7a"/>`;
    const vals = frames.map((f) => `${n(f[wgt.at].x)} ${n(f[wgt.at].y)}`);
    body += `<g transform="translate(${vals[0]})"><animateTransform attributeName="transform" type="translate" values="${vals.join(';')}" dur="${D}s" repeatCount="indefinite"/>${shape}</g>`;
  }
  if (spec.extra) body += spec.extra(frames);
  // The panel on the right: name, what it works, and the phase as it happens.
  body += text(410, 44, spec.title, { size: 17, weight: 700 });
  spec.works.forEach((w, i) => (body += text(410, 70 + i * 19, w, { size: 12.5, fill: C.text2 })));
  body += `<rect x="410" y="${78 + spec.works.length * 19}" width="14" height="6" rx="3" fill="${COL.work}"/>` + text(430, 84 + spec.works.length * 19, 'main muscles working', { size: 11.5, fill: C.text2 });
  for (const [t0, t1, label] of spec.phases) {
    const lines = label.split('\n');
    body += `<g opacity="0">${show(D, t0 * D, Math.max(t0 * D + 0.3, t1 * D - 0.2), 0.2)}${lines.map((l, i) => text(410, 156 + i * 20, l, { size: i ? 13 : 14.5, weight: i ? 400 : 650, fill: i ? C.text2 : C.text })).join('')}</g>`;
  }
  return svg(640, 272, body, `${spec.title}: animated demonstration`);
}

// ---- The exercises (facing right) ----
const standing = (A, p) => {
  const knee = from(A, LEN.shin, p.shin);
  const hip = from(knee, LEN.thigh, p.thigh);
  const sh = from(hip, LEN.torso, p.torso);
  const neck = from(sh, LEN.neck, p.torso + (p.nod || 0));
  const head = from(sh, LEN.neck + LEN.head, p.torso + (p.nod || 0));
  return { ankle: A, toe: { x: A.x + 17, y: G - 2 }, knee, hip, sh, neck, head };
};
const LEGS = [['toe', 'ankle', 'body'], ['ankle', 'knee', 'body']];

const squat = figure({
  D: 5,
  title: 'Goblet squat',
  works: ['Thighs (quadriceps) and', 'buttocks (glutes); core holds'],
  keys: [
    { t: 0, shin: 90, thigh: 90, torso: 90, up: 282, fo: 72 },
    { t: 0.08, shin: 90, thigh: 90, torso: 90, up: 282, fo: 72 },
    { t: 0.5, shin: 62, thigh: 172, torso: 58, up: 290, fo: 70 },
    { t: 0.58, shin: 62, thigh: 172, torso: 58, up: 290, fo: 70 },
    { t: 0.86, shin: 90, thigh: 90, torso: 90, up: 282, fo: 72 },
    { t: 1, shin: 90, thigh: 90, torso: 90, up: 282, fo: 72 },
  ],
  pose(p) {
    const s = standing({ x: 200, y: G - 5 }, p);
    const elbow = from(s.sh, LEN.upper, p.up);
    return { ...s, elbow, wrist: from(elbow, LEN.fore, p.fo) };
  },
  bones: [...LEGS, ['knee', 'hip', 'work'], ['hip', 'sh', 'body'], ['sh', 'neck', 'body'], ['sh', 'elbow', 'body'], ['elbow', 'wrist', 'body']],
  weights: [{ at: 'wrist', kind: 'kb' }],
  phases: [[0, 0.1, 'Stand tall\nfeet shoulder-width apart,\nweight held at the chest'], [0.1, 0.5, 'Sit down and back\nabout 2 seconds; knees\nfollow the toes'], [0.5, 0.6, 'Bottom\nheels down, chest up'], [0.6, 0.86, 'Drive up\npush the floor away'], [0.86, 1, 'Breathe\nthen the next rep']],
});

const hinge = figure({
  D: 5,
  title: 'Romanian deadlift',
  works: ['Back of thighs (hamstrings),', 'glutes; back muscles hold'],
  keys: [
    { t: 0, shin: 89, thigh: 92, torso: 90, arm: 270 },
    { t: 0.08, shin: 89, thigh: 92, torso: 90, arm: 270 },
    { t: 0.5, shin: 80, thigh: 125, torso: 35, arm: 256 },
    { t: 0.58, shin: 80, thigh: 125, torso: 35, arm: 256 },
    { t: 0.86, shin: 89, thigh: 92, torso: 90, arm: 270 },
    { t: 1, shin: 89, thigh: 92, torso: 90, arm: 270 },
  ],
  pose(p) {
    const s = standing({ x: 200, y: G - 5 }, p);
    const elbow = from(s.sh, LEN.upper, p.arm);
    return { ...s, elbow, wrist: from(elbow, LEN.fore, p.arm) };
  },
  bones: [...LEGS, ['knee', 'hip', 'work'], ['hip', 'sh', 'body'], ['sh', 'neck', 'body'], ['sh', 'elbow', 'body'], ['elbow', 'wrist', 'body']],
  weights: [{ at: 'wrist', kind: 'db' }],
  phases: [[0, 0.1, 'Stand tall\nsoft knees, weights at thighs'], [0.1, 0.5, 'Push the hips back\nback flat, weights slide\ndown the legs'], [0.5, 0.6, 'Stretch\nfelt in the back of the thighs'], [0.6, 0.86, 'Hips forward\nsqueeze the glutes to stand'], [0.86, 1, 'Tall again\nno leaning back']],
});

function proneBody(A, a) {
  const knee = from(A, LEN.shin, a);
  const hip = from(knee, LEN.thigh, a);
  const sh = from(hip, LEN.torso, a);
  return { ankle: A, toe: { x: A.x - 3, y: G - 1 }, knee, hip, sh, neck: from(sh, LEN.neck, a), head: from(sh, LEN.neck + LEN.head, a) };
}
const PA = { x: 90, y: G - 7 };
const pushTop = proneBody(PA, 21.7);
const pushHand = { x: pushTop.sh.x - 3, y: G - 3 };
const pushup = figure({
  D: 4.4,
  title: 'Push-up',
  works: ['Chest (pectorals), front of', 'shoulders, triceps; core holds'],
  keys: [
    { t: 0, a: 21.7 },
    { t: 0.08, a: 21.7 },
    { t: 0.5, a: 3.2 },
    { t: 0.56, a: 3.2 },
    { t: 0.86, a: 21.7 },
    { t: 1, a: 21.7 },
  ],
  pose(p) {
    const b = proneBody(PA, p.a);
    const elbow = ik(b.sh, pushHand, LEN.upper, LEN.fore, (j1, j2) => (j1.y < j2.y ? j1 : j2));
    return { ...b, elbow, wrist: pushHand };
  },
  bones: [['toe', 'ankle', 'body'], ['ankle', 'knee', 'body'], ['knee', 'hip', 'body'], ['hip', 'sh', 'work'], ['sh', 'neck', 'body'], ['sh', 'elbow', 'work'], ['elbow', 'wrist', 'body']],
  floor: true,
  phases: [[0, 0.1, 'Plank\nhands under the shoulders,\nbody straight'], [0.1, 0.5, 'Lower\nelbows back at about 45°'], [0.5, 0.58, 'Chest near the floor\nhips stay in line'], [0.58, 0.86, 'Push away\nthe whole body moves as one'], [0.86, 1, 'Top\nstill a straight line']],
});

// Forearm plank: held still; the core glows as it works.
const plankA = 10.1;
const pk = proneBody(PA, plankA);
const plankElbow = { x: pk.sh.x, y: G - 5 };
const plank = figure({
  D: 6,
  title: 'Forearm plank',
  works: ['Abdominals and the deep', 'core; shoulders and glutes'],
  keys: [{ t: 0, a: plankA }, { t: 1, a: plankA }],
  pose(p) {
    const b = proneBody(PA, p.a);
    return { ...b, elbow: plankElbow, wrist: { x: plankElbow.x + LEN.fore, y: G - 5 } };
  },
  bones: [['toe', 'ankle', 'body'], ['ankle', 'knee', 'body'], ['knee', 'hip', 'body'], ['hip', 'sh', 'work'], ['sh', 'neck', 'body'], ['sh', 'elbow', 'body'], ['elbow', 'wrist', 'body']],
  floor: true,
  extra: (f) => `<line x1="${n(f[0].hip.x)}" y1="${n(f[0].hip.y)}" x2="${n(f[0].sh.x)}" y2="${n(f[0].sh.y)}" stroke="#ffd2b8" stroke-width="18" stroke-linecap="round" opacity="0"><animate attributeName="opacity" values="0;0.55;0" dur="2s" repeatCount="indefinite"/></line><line x1="${n(f[0].hip.x)}" y1="${n(f[0].hip.y)}" x2="${n(f[0].sh.x)}" y2="${n(f[0].sh.y)}" stroke="${C.orange}" stroke-width="9" stroke-linecap="round"/>`,
  phases: [[0, 0.5, 'Hold a straight line\nheels to head; don’t let\nthe hips sag'], [0.5, 1, 'Brace and breathe\nslow breaths; start with\n20–30 seconds']],
});

// Glute bridge: lying on the back, shoulders and feet stay put, hips rise.
const BS = { x: 120, y: G - 8 };
const BA = { x: 250, y: G - 6 };
const bridge = figure({
  D: 4.4,
  title: 'Glute bridge',
  works: ['Buttocks (glutes) and', 'hamstrings'],
  keys: [
    { t: 0, th: 5 },
    { t: 0.1, th: 5 },
    { t: 0.42, th: 30 },
    { t: 0.6, th: 30 },
    { t: 0.9, th: 5 },
    { t: 1, th: 5 },
  ],
  pose(p) {
    const hip = from(BS, LEN.torso, p.th);
    const knee = ik(hip, BA, LEN.thigh, LEN.shin, (j1, j2) => (j1.y < j2.y ? j1 : j2));
    return { sh: BS, hip, knee, ankle: BA, toe: { x: BA.x + 16, y: G - 2 }, neck: { x: BS.x - 9, y: G - 9 }, head: { x: BS.x - 20, y: G - 12 }, elbow: { x: BS.x + 32, y: G - 4 }, wrist: { x: BS.x + 62, y: G - 4 } };
  },
  bones: [['sh', 'elbow', 'far'], ['elbow', 'wrist', 'far'], ['sh', 'hip', 'body'], ['hip', 'knee', 'work'], ['knee', 'ankle', 'body'], ['ankle', 'toe', 'body'], ['sh', 'neck', 'body']],
  floor: true,
  phases: [[0, 0.12, 'Lie on your back\nknees bent, feet flat'], [0.12, 0.42, 'Drive the hips up\npush through the heels'], [0.42, 0.62, 'Squeeze at the top\nshoulders to knees in a line'], [0.62, 0.9, 'Lower slowly'], [0.9, 1, 'Reset']],
});

// Bent-over row: a held hip hinge while the arms pull.
const rowLegs = { shin: 82, thigh: 122, torso: 32 };
const row = figure({
  D: 4,
  title: 'Dumbbell row',
  works: ['Upper back and lats,', 'back of shoulders, biceps'],
  keys: [
    { t: 0, up: 266, fo: 268 },
    { t: 0.1, up: 266, fo: 268 },
    { t: 0.4, up: 204, fo: 268 },
    { t: 0.5, up: 204, fo: 268 },
    { t: 0.85, up: 266, fo: 268 },
    { t: 1, up: 266, fo: 268 },
  ],
  pose(p) {
    const s = standing({ x: 200, y: G - 5 }, rowLegs);
    const elbow = from(s.sh, LEN.upper, p.up);
    return { ...s, elbow, wrist: from(elbow, LEN.fore, p.fo) };
  },
  bones: [...LEGS, ['knee', 'hip', 'body'], ['hip', 'sh', 'work'], ['sh', 'neck', 'body'], ['sh', 'elbow', 'work'], ['elbow', 'wrist', 'body']],
  weights: [{ at: 'wrist', kind: 'db' }],
  phases: [[0, 0.12, 'Hinge and hold\nback flat, arms hanging'], [0.12, 0.42, 'Pull the elbows back\ntowards the hips'], [0.42, 0.52, 'Squeeze\nshoulder blades together'], [0.52, 0.85, 'Lower under control'], [0.85, 1, 'Arms long again']],
});

// Overhead press: the hands travel straight up; the elbows follow.
const press = figure({
  D: 4.4,
  title: 'Overhead press',
  works: ['Shoulders (deltoids),', 'triceps, upper back; core holds'],
  keys: [
    { t: 0, lift: 0 },
    { t: 0.1, lift: 0 },
    { t: 0.42, lift: 62 },
    { t: 0.52, lift: 62 },
    { t: 0.88, lift: 0 },
    { t: 1, lift: 0 },
  ],
  pose(p) {
    const s = standing({ x: 200, y: G - 5 }, { shin: 90, thigh: 90, torso: 90 });
    const wrist = { x: s.sh.x + 8, y: s.sh.y + 2 - p.lift };
    const elbow = ik(s.sh, wrist, LEN.upper, LEN.fore, (j1, j2) => (j1.x > j2.x ? j1 : j2));
    return { ...s, elbow, wrist };
  },
  bones: [...LEGS, ['knee', 'hip', 'body'], ['hip', 'sh', 'body'], ['sh', 'neck', 'body'], ['sh', 'elbow', 'work'], ['elbow', 'wrist', 'body']],
  weights: [{ at: 'wrist', kind: 'db' }],
  phases: [[0, 0.12, 'Weights at the shoulders\nribs down, glutes tight'], [0.12, 0.42, 'Press straight up\nhead moves back, then\nthrough under the weights'], [0.42, 0.54, 'Lock out overhead\narms by the ears'], [0.54, 0.88, 'Lower to the shoulders'], [0.88, 1, 'Reset']],
});

// Split squat: front foot flat, back heel up; straight down and up.
const FA = { x: 236, y: G - 5 };
const BKA = { x: 140, y: G - 11 };
const split = figure({
  D: 5,
  title: 'Split squat',
  works: ['Front thigh (quadriceps),', 'glutes; balance'],
  keys: [
    { t: 0, shin: 82, thigh: 117, torso: 88 },
    { t: 0.1, shin: 82, thigh: 117, torso: 88 },
    { t: 0.5, shin: 70, thigh: 172, torso: 84 },
    { t: 0.58, shin: 70, thigh: 172, torso: 84 },
    { t: 0.88, shin: 82, thigh: 117, torso: 88 },
    { t: 1, shin: 82, thigh: 117, torso: 88 },
  ],
  pose(p) {
    const s = standing(FA, p);
    const bk = ik(s.hip, BKA, LEN.thigh, LEN.shin, (j1, j2) => (j1.x > j2.x ? j1 : j2));
    const elbow = from(s.sh, LEN.upper, 268);
    return { ...s, bk, bka: BKA, btoe: { x: BKA.x + 14, y: G - 1 }, elbow, wrist: from(elbow, LEN.fore, 268) };
  },
  bones: [['hip', 'bk', 'far'], ['bk', 'bka', 'far'], ['bka', 'btoe', 'far'], ...LEGS, ['knee', 'hip', 'work'], ['hip', 'sh', 'body'], ['sh', 'neck', 'body'], ['sh', 'elbow', 'body'], ['elbow', 'wrist', 'body']],
  phases: [[0, 0.12, 'Long stance\nback heel up, torso tall'], [0.12, 0.5, 'Drop straight down\nback knee towards the floor'], [0.5, 0.6, 'Bottom\nfront thigh about level'], [0.6, 0.88, 'Push through the front foot'], [0.88, 1, 'Up\ndo all reps, then switch legs']],
});

module.exports = { squat, hinge, pushup, plank, bridge, row, press, split };
