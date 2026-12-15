// Animated diagrams for the Exercise readings (SVG with SMIL animation: no script, they loop by themselves).
'use strict';
const { C, kt, show, slide, steps, packet, svg, text, box, line, arrowDef } = require('../study/anim');

const RED = '#d63a3a';
const BLUE_BLOOD = '#3a64d6';
const caption = (D, t0, t1, lines, y = 0) => `<g opacity="0">${show(D, t0, Math.max(t0 + 0.3, t1 - 0.25), 0.25)}${lines.map((l, i) => text(320, y + i * 19, l, { anchor: 'middle', size: i ? 13 : 14.5, weight: i ? 400 : 650, fill: i ? C.text2 : C.text })).join('')}</g>`;
const move = (D, vals, times) => `<animateTransform attributeName="transform" type="translate" dur="${D}s" repeatCount="indefinite" values="${vals.join(';')}" keyTimes="${kt(D, ...times)}"/>`;

// 1. How a muscle contracts: actin slides over myosin inside one sarcomere.
function sarcomere() {
  const D = 7;
  const SH = 44; // how far each end slides in
  const L = 90;
  const R = 550;
  const ys = [78, 106, 134, 162];
  const thick = [92, 120, 148];
  const half = (side) => {
    const z = side < 0 ? L : R;
    const dir = side < 0 ? 1 : -1;
    let g = `<rect x="${z - 4}" y="56" width="8" height="128" rx="3" fill="${C.text}"/>`;
    for (const y of ys) g += `<line x1="${z}" y1="${y}" x2="${z + dir * 178}" y2="${y}" stroke="${C.blue}" stroke-width="5" stroke-linecap="round"/>`;
    const dx = side < 0 ? SH : -SH;
    return `<g>${move(D, ['0 0', '0 0', `${dx} 0`, `${dx} 0`, '0 0', '0 0'], [1, 3.2, 4.4, 6.2])}${g}</g>`;
  };
  let body = half(-1) + half(1);
  // Myosin with its heads, which flick while the filaments slide.
  for (const y of thick) {
    body += `<line x1="200" y1="${y}" x2="440" y2="${y}" stroke="${C.purple}" stroke-width="9" stroke-linecap="round"/>`;
    for (let x = 210; x <= 430; x += 22) {
      if (x > 296 && x < 344) continue;
      const s = x < 320 ? -1 : 1; // heads lean towards the middle
      for (const dy of [-1, 1]) {
        const y1 = y + dy * 4;
        const y2 = y + dy * 12;
        const a = x + s * 7;
        const b = x - s * 4;
        body += `<line x1="${x}" y1="${y1}" x2="${a}" y2="${y2}" stroke="${C.purple}" stroke-width="2.5" stroke-linecap="round">${steps(D, 'x2', [a, b, a, b, a, b, a, a], [1.2, 1.6, 2.0, 2.4, 2.8, 3.1, 3.3])}</line>`;
      }
    }
  }
  // The sarcomere's length, which shrinks.
  const kts = kt(D, 1, 3.2, 4.4, 6.2);
  body += `<line x1="${L}" y1="204" x2="${R}" y2="204" stroke="${C.gray}" stroke-width="1.5"><animate attributeName="x1" dur="${D}s" repeatCount="indefinite" values="${L};${L};${L + SH};${L + SH};${L};${L}" keyTimes="${kts}"/><animate attributeName="x2" dur="${D}s" repeatCount="indefinite" values="${R};${R};${R - SH};${R - SH};${R};${R}" keyTimes="${kts}"/></line>`;
  body += text(320, 222, 'one sarcomere: about 2–3 thousandths of a millimetre', { anchor: 'middle', size: 12, fill: C.text2 });
  body += text(L, 44, 'Z-disc', { anchor: 'middle', size: 12, fill: C.text2 }) + text(R, 44, 'Z-disc', { anchor: 'middle', size: 12, fill: C.text2 });
  body += `<rect x="236" y="236" width="12" height="5" rx="2" fill="${C.blue}"/>` + text(254, 242, 'actin (thin)', { size: 12, fill: C.text2 });
  body += `<rect x="340" y="236" width="12" height="5" rx="2" fill="${C.purple}"/>` + text(358, 242, 'myosin (thick)', { size: 12, fill: C.text2 });
  body += caption(D, 0, 1.1, ['Relaxed', ''], 18);
  body += caption(D, 1.1, 3.2, ['Contracting: myosin heads grab actin and pull, using ATP', ''], 18);
  body += caption(D, 3.2, 4.4, ['Contracted: the sarcomere is shorter, yet no filament shrank', ''], 18);
  body += caption(D, 4.4, 6.4, ['Relaxing: the heads let go and the filaments slide back', ''], 18);
  return svg(640, 252, body, 'A sarcomere contracting: thin actin filaments slide over thick myosin filaments, pulling the Z-discs together');
}

// 2. The size principle: more and bigger motor units join in as the effort rises.
function recruitment() {
  const D = 12;
  const phases = [[0, 4, 'Light effort', 'a few small, slow-twitch units: they can work for hours', 0.3], [4, 8, 'Moderate effort', 'medium units join in', 0.6], [8, 12, 'Heavy, or a lighter weight taken close to failure', 'the big fast-twitch units finally join: the ones that grow most', 1]];
  let body = '';
  const groups = [
    { n: 8, r: 7, y: 92, x0: 60, gap: 22, color: C.teal, label: 'small units (slow-twitch)', from: 0.2 },
    { n: 5, r: 11, y: 136, x0: 60, gap: 30, color: C.orange, label: 'medium units', from: 4.2 },
    { n: 3, r: 16, y: 188, x0: 60, gap: 42, color: C.red, label: 'large units (fast-twitch)', from: 8.2 },
  ];
  for (const g of groups) {
    for (let i = 0; i < g.n; i++) {
      const x = g.x0 + i * g.gap;
      const on = g.from + i * 0.12;
      body += `<circle cx="${x}" cy="${g.y}" r="${g.r}" fill="${C.light}" stroke="${C.line}" stroke-width="1.5"/>`;
      body += `<circle cx="${x}" cy="${g.y}" r="${g.r}" fill="${g.color}" opacity="0">${show(D, on, 11.6, 0.2)}</circle>`;
    }
    body += text(g.x0 + g.n * g.gap - g.gap / 2 + 18, g.y + 4, g.label, { size: 12.5, fill: C.text2 });
  }
  // Force produced.
  body += box(520, 60, 44, 150, C.light, { stroke: C.line, rx: 6 });
  body += `<rect x="524" y="206" width="36" height="0" rx="4" fill="${C.green}"><animate attributeName="height" dur="${D}s" repeatCount="indefinite" values="0;40;40;90;90;142;142;0" keyTimes="${kt(D, 0.6, 4, 4.6, 8, 8.6, 11.6)}"/><animate attributeName="y" dur="${D}s" repeatCount="indefinite" values="206;166;166;116;116;64;64;206" keyTimes="${kt(D, 0.6, 4, 4.6, 8, 8.6, 11.6)}"/></rect>`;
  body += text(542, 228, 'force', { anchor: 'middle', size: 12.5, fill: C.text2 });
  for (const [t0, t1, a, b] of phases) body += caption(D, t0, t1 - 0.3, [a, b], 28);
  return svg(640, 240, body, 'Motor unit recruitment: small units work at light effort, medium join at moderate effort, large fast-twitch units only at heavy effort or near failure');
}

// 3. The two circulations: heart to lungs and back, heart to body and back.
function circulation() {
  const D = 8;
  const lungs = 'M300 178 C 150 178, 150 54, 250 54 L 390 54 C 490 54, 490 150, 352 150';
  const bodyLoop = 'M352 196 C 520 196, 520 316, 400 316 L 240 316 C 120 316, 120 150, 290 150';
  let b = '';
  const organs = box(250, 30, 140, 46, '#fde9ec', { stroke: '#f3b8c2' }) + text(320, 52, 'Lungs', { anchor: 'middle', weight: 650 }) + text(320, 68, 'blood picks up oxygen', { anchor: 'middle', size: 11.5, fill: C.text2 }) + box(230, 294, 180, 46, '#fff1e2', { stroke: '#f6cfa6' }) + text(320, 314, 'Body: muscles and organs', { anchor: 'middle', weight: 650, size: 13 }) + text(320, 331, 'oxygen used, CO₂ picked up', { anchor: 'middle', size: 11.5, fill: C.text2 });
  b += `<path d="${lungs}" fill="none" stroke="${C.line}" stroke-width="10" stroke-linecap="round"/><path d="${bodyLoop}" fill="none" stroke="${C.line}" stroke-width="10" stroke-linecap="round"/>`;
  // The heart: right side (viewer's left) and left side, beating.
  const heart = `${box(282, 138, 36, 26, BLUE_BLOOD, { rx: 6 })}${box(282, 168, 36, 34, BLUE_BLOOD, { rx: 6 })}${box(322, 138, 36, 26, RED, { rx: 6 })}${box(322, 168, 36, 34, RED, { rx: 6 })}`;
  b += `<g transform="translate(320 170)"><g><animateTransform attributeName="transform" type="scale" values="1;1.1;1;1;1" keyTimes="0;0.12;0.3;0.6;1" dur="1s" repeatCount="indefinite"/><g transform="translate(-320 -170)">${heart}</g></g></g>`;
  b += text(300, 156, 'RA', { anchor: 'middle', size: 10.5, fill: '#fff', weight: 700 }) + text(300, 190, 'RV', { anchor: 'middle', size: 10.5, fill: '#fff', weight: 700 }) + text(340, 156, 'LA', { anchor: 'middle', size: 10.5, fill: '#fff', weight: 700 }) + text(340, 190, 'LV', { anchor: 'middle', size: 10.5, fill: '#fff', weight: 700 });
  const dots = (path, n, a, z, at) => {
    let s = '';
    for (let i = 0; i < n; i++) {
      const begin = `-${((D / n) * i).toFixed(2)}s`;
      s += `<circle r="5" fill="${a}"><animateMotion dur="${D}s" begin="${begin}" repeatCount="indefinite" path="${path}"/><animate attributeName="fill" dur="${D}s" begin="${begin}" repeatCount="indefinite" values="${a};${a};${z};${z}" keyTimes="0;${at[0]};${at[1]};1"/></circle>`;
    }
    return s;
  };
  b += dots(lungs, 10, BLUE_BLOOD, RED, [0.46, 0.56]) + dots(bodyLoop, 12, RED, BLUE_BLOOD, [0.5, 0.6]);
  b += organs;
  b += text(122, 118, 'Right side pumps', { anchor: 'middle', size: 12.5, weight: 650 }) + text(122, 135, 'used blood to the lungs', { anchor: 'middle', size: 12, fill: C.text2 });
  b += text(526, 118, 'Left side pumps', { anchor: 'middle', size: 12.5, weight: 650 }) + text(526, 135, 'fresh blood to the body', { anchor: 'middle', size: 12, fill: C.text2 });
  b += `<circle cx="26" cy="356" r="5" fill="${RED}"/>` + text(36, 360, 'oxygen-rich', { size: 12, fill: C.text2 }) + `<circle cx="126" cy="356" r="5" fill="${BLUE_BLOOD}"/>` + text(136, 360, 'oxygen-poor (shown blue; really dark red)', { size: 12, fill: C.text2 });
  return svg(640, 370, b, 'The double circulation: the right side of the heart pumps blood through the lungs, the left side pumps it round the body');
}

// 4. Oxygen's journey from the air to the mitochondria, and carbon dioxide's back.
function oxygen() {
  const D = 14;
  const st = [['Air', '21% oxygen'], ['Lungs', 'alveoli'], ['Blood', 'haemoglobin'], ['Heart', 'pumps it'], ['Capillaries', 'in the muscle'], ['Mitochondria', 'make ATP']];
  const x = (i) => 62 + i * 103;
  let b = `<defs>${arrowDef('oxa', C.line)}</defs>`;
  st.forEach(([a, s], i) => {
    b += box(x(i) - 46, 70, 92, 50, C.light, { stroke: C.line }) + text(x(i), 92, a, { anchor: 'middle', weight: 650, size: 13 }) + text(x(i), 109, s, { anchor: 'middle', size: 11.5, fill: C.text2 });
    if (i < st.length - 1) b += line(x(i) + 48, 95, x(i + 1) - 50, 95, { stroke: C.line, sw: 1.5, arrow: 'oxa' });
  });
  for (let i = 0; i < 5; i++) b += packet(D, x(i), 50, x(i + 1), 50, 0.4 + i * 1.3, 1.5 + i * 1.3, 'O₂', RED, 1.7 + i * 1.3);
  b += `<g opacity="0">${show(D, 7.1, 8.8)}<circle cx="${x(5)}" cy="95" r="30" fill="none" stroke="${C.yellow}" stroke-width="4"><animate attributeName="r" values="26;34;26" dur="0.8s" repeatCount="indefinite"/></circle></g>`;
  b += packet(D, x(5), 140, x(0), 140, 8.6, 12.6, 'CO₂', C.gray, 12.9);
  b += caption(D, 0.2, 7.0, ['Oxygen in', 'breathed in, crosses into the blood, rides on red cells to the working muscle'], 186);
  b += caption(D, 7.0, 8.6, ['Used', 'mitochondria burn fuel with oxygen to make ATP, the energy muscles run on'], 186);
  b += caption(D, 8.6, 13.4, ['Carbon dioxide out', 'the waste gas travels back the same way and is breathed out'], 186);
  return svg(640, 226, b, 'Oxygen travels from the air through the lungs, blood and heart to the muscle’s mitochondria; carbon dioxide goes back the other way');
}

// 5. Which energy system supplies an all-out effort, by how long the effort lasts (after Gastin 2001).
function energy() {
  const D = 14;
  const X0 = 70;
  const W = 470;
  const Y0 = 50;
  const H = 190;
  const lx = (t) => X0 + (W * (Math.log(t) - Math.log(5))) / (Math.log(240) - Math.log(5));
  // [seconds, aerobic %, glycolytic %, phosphocreatine %]: approximate, for all-out efforts of that length.
  const data = [[5, 5, 35, 60], [10, 8, 45, 47], [20, 18, 52, 30], [30, 27, 52, 21], [60, 45, 43, 12], [75, 50, 40, 10], [120, 63, 31, 6], [180, 73, 23, 4], [240, 79, 18, 3]];
  const y = (pct) => Y0 + H - (H * pct) / 100;
  const area = (lo, hi, color) => {
    const top = data.map((d) => `${lx(d[0]).toFixed(1)},${y(hi(d)).toFixed(1)}`);
    const bot = data.map((d) => `${lx(d[0]).toFixed(1)},${y(lo(d)).toFixed(1)}`).reverse();
    return `<polygon points="${[...top, ...bot].join(' ')}" fill="${color}"/>`;
  };
  let b = '';
  b += area(() => 0, (d) => d[1], '#7fd1b4') + area((d) => d[1], (d) => d[1] + d[2], '#f9b98e') + area((d) => d[1] + d[2], () => 100, '#b8a6f0');
  b += text(lx(150), y(30), 'Aerobic', { anchor: 'middle', weight: 650, size: 13 }) + text(lx(150), y(30) + 16, '(oxygen)', { anchor: 'middle', size: 11.5, fill: C.text2 });
  b += text(lx(18), y(45), 'Glycolysis', { anchor: 'middle', weight: 650, size: 13 }) + text(lx(18), y(45) + 16, '(carbs, fast, makes lactate)', { anchor: 'middle', size: 11.5, fill: C.text2 });
  b += text(lx(7.5), y(85), 'Phosphocreatine', { anchor: 'start', weight: 650, size: 13 });
  for (const [t, l] of [[5, '5 s'], [10, '10 s'], [30, '30 s'], [60, '1 min'], [120, '2 min'], [240, '4 min']]) b += line(lx(t), Y0 + H, lx(t), Y0 + H + 5, { stroke: C.gray, sw: 1 }) + text(lx(t), Y0 + H + 19, l, { anchor: 'middle', size: 11.5, fill: C.text2 });
  for (const p of [0, 50, 100]) b += text(X0 - 8, y(p) + 4, `${p}%`, { anchor: 'end', size: 11.5, fill: C.text2 });
  b += line(X0, y(50), X0 + W, y(50), { stroke: '#ffffff', sw: 1, dash: '3 4' });
  b += text(X0 + W / 2, Y0 + H + 38, 'how long the all-out effort lasts', { anchor: 'middle', size: 12, fill: C.text2 });
  const stops = [[10, 'A 10-second sprint', 'about half from phosphocreatine'], [30, 'A 30-second all-out effort', 'glycolysis leads; lactate builds fast'], [75, 'About 75 seconds', 'aerobic and anaerobic roughly equal'], [180, 'Three minutes or more', 'mostly aerobic: the longer, the more']];
  const T = [0.5, 3.8, 7.1, 10.4];
  const xs = stops.map((s) => lx(s[0]).toFixed(1));
  b += `<line x1="${xs[0]}" y1="${Y0 - 6}" x2="${xs[0]}" y2="${Y0 + H}" stroke="${C.text}" stroke-width="2"><animate attributeName="x1" dur="${D}s" repeatCount="indefinite" values="${xs[0]};${xs[0]};${xs[1]};${xs[1]};${xs[2]};${xs[2]};${xs[3]};${xs[3]};${xs[0]}" keyTimes="${kt(D, 2.9, 3.6, 6.2, 6.9, 9.5, 10.2, 13.4)}"/><animate attributeName="x2" dur="${D}s" repeatCount="indefinite" values="${xs[0]};${xs[0]};${xs[1]};${xs[1]};${xs[2]};${xs[2]};${xs[3]};${xs[3]};${xs[0]}" keyTimes="${kt(D, 2.9, 3.6, 6.2, 6.9, 9.5, 10.2, 13.4)}"/></line>`;
  stops.forEach(([, a, s], i) => (b += caption(D, T[i], i < 3 ? T[i + 1] - 0.4 : 13.3, [a, s], 22)));
  return svg(640, 300, b, 'Share of energy from each system in an all-out effort, by its length: phosphocreatine leads for seconds, glycolysis for under a minute, aerobic from about 75 seconds on');
}

// 6. Stress, recovery, adaptation: why training works and timing matters.
function adaptation() {
  const D = 12;
  const X0 = 50;
  const SX = 150; // pixels per training cycle unit
  const BASE = 176;
  const A = 1.5; // pixels per point
  const pts = [];
  const cyc = 0.75;
  for (let k = 0; k < 4; k++) {
    const end = k < 3 ? cyc : 1.25;
    for (let u = 0; u <= end + 1e-9; u += 0.025) {
      let v = 12 * k;
      if (u < 0.5) v -= 30 * Math.sin((Math.PI * u) / 0.5);
      else if (u < 1) v += 12 * Math.sin((Math.PI * (u - 0.5)) / 0.5); // after u = 1 the gain has faded
      pts.push([X0 + SX * (k * cyc + u), BASE - A * v]);
    }
  }
  const d = 'M' + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L');
  let b = '';
  b += line(X0, BASE, 590, BASE, { stroke: C.gray, sw: 1, dash: '4 4' }) + text(588, BASE + 16, 'where you started', { anchor: 'end', size: 11.5, fill: C.text2 });
  b += `<path d="${d}" fill="none" stroke="${C.blue}" stroke-width="3" stroke-linejoin="round"/>`;
  for (let k = 0; k < 4; k++) {
    const x = X0 + SX * k * cyc;
    const yv = BASE - A * 12 * k;
    b += `<rect x="${(x - 25).toFixed(1)}" y="${(yv - 36).toFixed(1)}" width="50" height="20" rx="10" fill="${C.orange}"/>` + text(x, yv - 22, 'train', { anchor: 'middle', size: 11.5, weight: 650, fill: '#fff' });
  }
  b += `<circle r="7" fill="${C.text}"><animateMotion dur="${D}s" repeatCount="indefinite" path="${d}"/></circle>`;
  b += text(X0 + SX * 0.25, BASE - A * -30 + 20, 'fatigue', { anchor: 'middle', size: 12, fill: C.text2 });
  b += text(X0 + SX * (3 * cyc + 1.1), BASE - A * 36 + 26, 'no new workout:', { anchor: 'middle', size: 12, fill: C.text2 }) + text(X0 + SX * (3 * cyc + 1.1), BASE - A * 36 + 42, 'the gain fades', { anchor: 'middle', size: 12, fill: C.text2 });
  b += caption(D, 0, 2.8, ['A workout is a stress', 'right after it you are weaker and more tired than before'], 252);
  b += caption(D, 2.8, 5.6, ['Recovery rebuilds a little more than was lost', 'with food, sleep and time: that extra is the adaptation'], 252);
  b += caption(D, 5.6, 9.2, ['Train again once recovered, and the gains stack up', 'too soon and fatigue piles up; too rare and each gain fades'], 252);
  b += caption(D, 9.2, 11.8, ['Then raise the challenge a little', 'the body only adapts to what it isn’t used to yet'], 252);
  return svg(640, 296, b, 'Training, fatigue, recovery and adaptation: each workout dips fitness, recovery brings it back a little higher, and well-timed workouts stack the gains');
}

// 7. From the brain to the muscle.
function nerve() {
  const D = 9;
  let b = '';
  b += `<ellipse cx="100" cy="66" rx="62" ry="42" fill="#f6e3ef" stroke="#e3b5d0" stroke-width="2"/>` + text(100, 62, 'Brain', { anchor: 'middle', weight: 650 }) + text(100, 78, 'motor cortex', { anchor: 'middle', size: 11.5, fill: C.text2 });
  b += `<path d="M100 108 L100 214" stroke="#e3b5d0" stroke-width="14" stroke-linecap="round"/>` + text(80, 200, 'spinal', { anchor: 'end', size: 11.5, fill: C.text2 }) + text(80, 214, 'cord', { anchor: 'end', size: 11.5, fill: C.text2 });
  b += `<path d="M100 182 C 180 182, 200 150, 300 150" stroke="${C.yellow}" stroke-width="3" fill="none"/>` + text(200, 140, 'motor neuron', { anchor: 'middle', size: 11.5, fill: C.text2 });
  // A bone, and a muscle spanning the joint, that shortens and lifts the forearm.
  b += `<g><ellipse cx="390" cy="150" rx="88" ry="22" fill="#f2a49a" stroke="#d9786d" stroke-width="2"><animate attributeName="rx" dur="${D}s" repeatCount="indefinite" values="88;88;70;70;88;88" keyTimes="${kt(D, 3.4, 4.0, 6.4, 7.2)}"/><animate attributeName="ry" dur="${D}s" repeatCount="indefinite" values="22;22;30;30;22;22" keyTimes="${kt(D, 3.4, 4.0, 6.4, 7.2)}"/><animate attributeName="cx" dur="${D}s" repeatCount="indefinite" values="390;390;372;372;390;390" keyTimes="${kt(D, 3.4, 4.0, 6.4, 7.2)}"/></ellipse></g>`;
  b += text(390, 196, 'muscle', { anchor: 'middle', size: 12, fill: C.text2 });
  b += line(296, 150, 302, 150, { stroke: C.yellow, sw: 3 });
  b += `<circle r="7" fill="${C.yellow}" stroke="#fff" stroke-width="2"><animateMotion dur="${D}s" repeatCount="indefinite" path="M100 70 L100 182 C 180 182, 200 150, 300 150" keyPoints="0;0;1;1" keyTimes="${kt(D, 0.6, 3.4)}" calcMode="linear"/><animate attributeName="opacity" dur="${D}s" repeatCount="indefinite" values="0;1;1;0;0" keyTimes="${kt(D, 0.6, 3.4, 3.6)}"/></circle>`;
  b += caption(D, 0.2, 1.6, ['You decide to move', 'the motor cortex sends an electrical signal'], 254);
  b += caption(D, 1.6, 3.4, ['Down the spinal cord and out along a motor neuron', 'at up to about 100 metres a second'], 254);
  b += caption(D, 3.4, 6.6, ['The muscle fibres it reaches all contract', 'each motor neuron and its fibres is a motor unit'], 254);
  b += caption(D, 6.6, 8.8, ['Practice makes the signals stronger and better timed', 'much of the strength gained in the first weeks comes from this'], 254);
  return svg(640, 296, b, 'A signal travels from the brain down the spinal cord and along a motor neuron to the muscle, which contracts');
}

// 8. Breathing: the diaphragm does most of the work.
function breathing() {
  const D = 6;
  let b = `<defs>${arrowDef('bra', C.blue)}</defs>`;
  b += `<rect x="170" y="40" width="300" height="190" rx="70" fill="#f7f7fa" stroke="${C.line}" stroke-width="2"><animate attributeName="width" dur="${D}s" repeatCount="indefinite" values="300;300;318;318;300;300" keyTimes="${kt(D, 0.3, 2.6, 3.2, 5.5)}"/><animate attributeName="x" dur="${D}s" repeatCount="indefinite" values="170;170;161;161;170;170" keyTimes="${kt(D, 0.3, 2.6, 3.2, 5.5)}"/></rect>`;
  for (const cx of [262, 378]) b += `<ellipse cx="${cx}" cy="128" rx="46" ry="66" fill="#f8c3cc" stroke="#e8909e" stroke-width="2"><animate attributeName="ry" dur="${D}s" repeatCount="indefinite" values="62;62;78;78;62;62" keyTimes="${kt(D, 0.3, 2.6, 3.2, 5.5)}"/><animate attributeName="cy" dur="${D}s" repeatCount="indefinite" values="124;124;138;138;124;124" keyTimes="${kt(D, 0.3, 2.6, 3.2, 5.5)}"/><animate attributeName="rx" dur="${D}s" repeatCount="indefinite" values="44;44;50;50;44;44" keyTimes="${kt(D, 0.3, 2.6, 3.2, 5.5)}"/></ellipse>`;
  b += `<path d="M320 50 L320 96" stroke="#e8909e" stroke-width="8" stroke-linecap="round"/>`;
  const dome = 'M180 214 C 230 150, 410 150, 460 214';
  const flat = 'M180 222 C 230 206, 410 206, 460 222';
  b += `<path d="${dome}" fill="none" stroke="${C.red}" stroke-width="6" stroke-linecap="round"><animate attributeName="d" dur="${D}s" repeatCount="indefinite" values="${dome};${dome};${flat};${flat};${dome};${dome}" keyTimes="${kt(D, 0.3, 2.6, 3.2, 5.5)}"/></path>`;
  b += text(520, 208, 'diaphragm', { size: 12.5, fill: C.red, weight: 650 });
  b += `<g opacity="0">${show(D, 0.3, 2.9)}${line(320, 6, 320, 40, { stroke: C.blue, sw: 3, arrow: 'bra' })}</g>`;
  b += `<g opacity="0">${show(D, 3.2, 5.8)}${line(320, 44, 320, 8, { stroke: C.blue, sw: 3, arrow: 'bra' })}</g>`;
  b += caption(D, 0, 3.0, ['Breathe in', 'the diaphragm contracts and flattens, the ribs lift; air is drawn in'], 262);
  b += caption(D, 3.0, 5.9, ['Breathe out', 'at rest it just relaxes and the lungs spring back; hard exercise adds muscles both ways'], 262);
  return svg(640, 300, b, 'Breathing: the diaphragm contracts and flattens to draw air in, and relaxes to let it out');
}

// 9. How the systems work together in one set of squats.
function together() {
  const D = 15;
  const C0 = [320, 160];
  const nodes = [
    ['Nervous system', 'tells muscles when', [320, 44], C.purple, 'signal'],
    ['Bones and joints', 'the levers they pull', [520, 96], C.gray, 'levers'],
    ['Energy systems', 'keep ATP topped up', [520, 228], C.yellow, 'ATP'],
    ['Heart and blood', 'deliver and remove', [320, 284], C.red, 'blood'],
    ['Lungs', 'oxygen in, CO₂ out', [120, 228], C.blue, 'O₂'],
    ['Recovery', 'food, sleep: rebuild', [120, 96], C.green, 'repair'],
  ];
  const texts = [
    ['1 · The brain decides to squat', 'signals run down the spinal cord to the thigh and hip muscles'],
    ['2 · Muscles pull on bones', 'shortening across the knees and hips to lift you'],
    ['3 · Contraction burns ATP', 'phosphocreatine and glycolysis refill it in seconds; aerobic over minutes'],
    ['4 · Heart rate climbs', 'more blood to the working muscles, waste and heat carried away'],
    ['5 · Breathing deepens', 'more oxygen in to make ATP aerobically, more CO₂ out'],
    ['6 · Afterwards: recovery', 'protein, food and sleep rebuild the muscle a little stronger'],
  ];
  let b = '';
  b += `<circle cx="${C0[0]}" cy="${C0[1]}" r="52" fill="#fde7dc" stroke="${C.orange}" stroke-width="2.5"/>` + text(320, 156, 'Working', { anchor: 'middle', weight: 700 }) + text(320, 174, 'muscle', { anchor: 'middle', weight: 700 });
  nodes.forEach(([a, s, [x, y], color, word], i) => {
    b += line(x, y, C0[0], C0[1], { stroke: C.line, sw: 1.5, dash: '4 5' });
    b += box(x - 74, y - 24, 148, 48, '#ffffff', { stroke: C.line });
    b += `<rect x="${x - 74}" y="${y - 24}" width="148" height="48" rx="8" fill="none" stroke="${color}" stroke-width="3" opacity="0">${show(D, i * 2.4, i * 2.4 + 2.3, 0.2)}</rect>`;
    b += text(x, y - 3, a, { anchor: 'middle', weight: 650, size: 13 }) + text(x, y + 14, s, { anchor: 'middle', size: 11.5, fill: C.text2 });
    const out = i === 5;
    const [fx, fy] = out ? C0 : [x, y];
    const [tx, ty] = out ? [x, y] : C0;
    const k = 0.62;
    b += packet(D, fx + (tx - fx) * (out ? 0.35 : 0.15), fy + (ty - fy) * (out ? 0.35 : 0.15), fx + (tx - fx) * k, fy + (ty - fy) * k, i * 2.4 + 0.3, i * 2.4 + 1.5, word, color, i * 2.4 + 2.0);
  });
  texts.forEach(([a, s], i) => (b += caption(D, i * 2.4, i * 2.4 + 2.35, [a, s], 336)));
  return svg(640, 374, b, 'How the body systems work together in one set of squats: nerves signal, muscles pull on bones, energy systems supply ATP, heart and lungs deliver oxygen, recovery rebuilds');
}

module.exports = { sarcomere: sarcomere(), recruitment: recruitment(), circulation: circulation(), oxygen: oxygen(), energy: energy(), adaptation: adaptation(), nerve: nerve(), breathing: breathing(), together: together() };
