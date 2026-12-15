// Diagrams drawn for the CompTIA A+ readings: inline SVG, most of them animated (they loop on their own).
'use strict';
const { C, kt, show, steps, packet, svg, text, box, line, arrowDef } = require('../study/anim');

// Two machines talking: lifelines and the messages between them, each at its own time in the cycle.
function ladder(id, D, leftName, leftSub, rightName, rightSub, msgs, extra = '', h = 0) {
  const L = 120;
  const R = 520;
  const top = 74;
  const rowH = 46;
  const H = h || top + msgs.length * rowH + 40;
  let body = `<defs>${arrowDef(id + 'a', C.gray)}</defs>`;
  body += box(L - 85, 14, 170, 46, C.light, { stroke: C.line }) + text(L, 34, leftName, { anchor: 'middle', weight: 650 }) + text(L, 51, leftSub, { anchor: 'middle', size: 11.5, fill: C.text2 });
  body += box(R - 85, 14, 170, 46, C.light, { stroke: C.line }) + text(R, 34, rightName, { anchor: 'middle', weight: 650 }) + text(R, 51, rightSub, { anchor: 'middle', size: 11.5, fill: C.text2 });
  body += line(L, 60, L, H - 12, { dash: '4 4' }) + line(R, 60, R, H - 12, { dash: '4 4' });
  msgs.forEach((m, i) => {
    const y = top + 20 + i * rowH;
    const [x1, x2] = m.dir === '>' ? [L + 4, R - 4] : [R - 4, L + 4];
    const t0 = m.t;
    const t1 = m.t + (m.len || 1.4);
    body += `<g opacity="0">${show(D, t1 - 0.2)}${line(x1, y, x2, y, { stroke: C.gray, sw: 1.6, arrow: id + 'a' })}${text(320, y + 17, m.note, { anchor: 'middle', size: 12, fill: C.text2 })}</g>`;
    body += packet(D, x1 + (m.dir === '>' ? 30 : -30), y, x2 - (m.dir === '>' ? 30 : -30), y, t0, t1, m.label, m.color, t1 + 0.25);
  });
  return svg(640, H, body + extra, msgs.map((m) => m.label).join(', '));
}

const tcp = ladder('tcp', 12, 'Your PC', 'client, port 51000', 'Web server', 'port 443 (HTTPS)', [
  { dir: '>', label: 'SYN', note: '“Can we talk? I’ll number my bytes from 1000.”', color: C.blue, t: 0.6 },
  { dir: '<', label: 'SYN-ACK', note: '“Yes. Got your 1000. I’ll number mine from 5000.”', color: C.purple, t: 2.4 },
  { dir: '>', label: 'ACK', note: '“Got your 5000.” Connection open: handshake done.', color: C.blue, t: 4.2 },
  { dir: '>', label: 'Data', note: 'The request goes out, in numbered segments…', color: C.green, t: 6.0 },
  { dir: '<', label: 'ACK + data', note: '…each one acknowledged; anything lost is sent again.', color: C.purple, t: 7.8 },
]);

const dhcp = ladder('dhcp', 12, 'New laptop', 'no address yet (0.0.0.0)', 'DHCP server', 'often your router', [
  { dir: '>', label: 'Discover', note: 'Broadcast to everyone (to 255.255.255.255, UDP 67): “any DHCP server?”', color: C.orange, t: 0.6 },
  { dir: '<', label: 'Offer', note: '“You can have 192.168.1.50, mask /24, for 24 hours.”', color: C.purple, t: 2.4 },
  { dir: '>', label: 'Request', note: 'Broadcast again: “I’ll take 192.168.1.50” (so other servers know).', color: C.orange, t: 4.2 },
  { dir: '<', label: 'Ack', note: '“It’s yours.” Gateway and DNS servers come with it.', color: C.purple, t: 6.0 },
], `<g opacity="0">${show(12, 7.6)}${box(30, 262, 580, 34, '#e7f6ef', { stroke: C.green })}${text(320, 284, 'Laptop: 192.168.1.50 · 255.255.255.0 · gateway 192.168.1.1 · DNS 192.168.1.1 · renews at half the lease', { anchor: 'middle', size: 12.5, weight: 600, fill: '#0b6b4c' })}</g>`, 310);

function dns() {
  const D = 15;
  const P = { pc: [90, 250], res: [320, 250], root: [130, 70], tld: [320, 70], auth: [510, 70] };
  const node = (k, name, sub) => {
    const [x, y] = P[k];
    return box(x - 80, y - 26, 160, 52, C.light, { stroke: C.line }) + text(x, y - 4, name, { anchor: 'middle', weight: 650 }) + text(x, y + 13, sub, { anchor: 'middle', size: 11.5, fill: C.text2 });
  };
  const go = (a, b, t, label, color) => packet(D, P[a][0], P[a][1] + (a === 'res' || a === 'pc' ? -36 : 36), P[b][0], P[b][1] + (b === 'res' || b === 'pc' ? -36 : 36), t, t + 1.2, label, color, t + 1.45);
  let body = node('pc', 'Your PC', 'asks once') + node('res', 'DNS resolver', 'ISP, router or 1.1.1.1') + node('root', 'Root server', '“.”') + node('tld', '.com server', 'top-level domain') + node('auth', 'example.com’s', 'authoritative server');
  body += line(170, 250, 240, 250, { dash: '3 4' }) + ['root', 'tld', 'auth'].map((k) => line(320, 224, P[k][0], 96, { dash: '3 4' })).join('');
  body += go('pc', 'res', 0.5, 'www.example.com?', C.blue);
  body += go('res', 'root', 2.2, 'www.example.com?', C.orange) + go('root', 'res', 3.6, 'ask .com’s servers', C.purple);
  body += go('res', 'tld', 5.1, 'www.example.com?', C.orange) + go('tld', 'res', 6.5, 'ask example.com’s', C.purple);
  body += go('res', 'auth', 8.0, 'www.example.com?', C.orange) + go('auth', 'res', 9.4, 'A 203.0.113.80', C.green);
  body += go('res', 'pc', 11.0, 'A 203.0.113.80', C.green);
  body += `<g opacity="0">${show(D, 12.4)}${box(400, 212, 230, 76, '#e7f6ef', { stroke: C.green })}${text(515, 236, 'Both keep the answer', { anchor: 'middle', weight: 650, size: 12.5, fill: '#0b6b4c' })}${text(515, 254, 'until its TTL runs out, so the', { anchor: 'middle', size: 12, fill: '#0b6b4c' })}${text(515, 271, 'next lookup takes one step.', { anchor: 'middle', size: 12, fill: '#0b6b4c' })}</g>`;
  return svg(640, 300, body, 'A DNS lookup: your PC asks a resolver, which asks a root server, a .com server and the domain’s own server, then answers and caches it');
}

// The laser printer's seven steps, around a turning drum.
function laser() {
  const D = 21;
  const cx = 300;
  const cy = 160;
  const r = 60;
  const stepsList = [
    ['1 Processing', 'The printer turns the page into a bitmap (raster image) of dots in its memory.', [70, 28]],
    ['2 Charging', 'The primary charge roller gives the whole drum surface an even negative charge.', [118, 96]],
    ['3 Exposing', 'The laser, steered by a spinning mirror, neutralizes the charge wherever ink should go.', [300, 40]],
    ['4 Developing', 'Negatively charged toner jumps from the developer roller onto those exposed spots only.', [478, 112]],
    ['5 Transferring', 'The transfer roller charges the paper positively, so it pulls the toner off the drum.', [300, 292]],
    ['6 Fusing', 'Heat and pressure rollers (around 180–220 °C) melt the toner into the paper.', [540, 292]],
    ['7 Cleaning', 'A blade scrapes off leftover toner and the drum’s charge is removed, ready to go round again.', [92, 214]],
  ];
  let body = '';
  // Drum, turning.
  body += `<g><animateTransform attributeName="transform" type="rotate" values="0 ${cx} ${cy};360 ${cx} ${cy}" dur="7s" repeatCount="indefinite"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="#5b8f3c"/><circle cx="${cx}" cy="${cy}" r="${r - 8}" fill="#6ea64a"/>${[0, 60, 120, 180, 240, 300].map((a) => `<line x1="${cx}" y1="${cy}" x2="${cx + (r - 8) * Math.cos((a * Math.PI) / 180)}" y2="${cy + (r - 8) * Math.sin((a * Math.PI) / 180)}" stroke="#4d7a32" stroke-width="2"/>`).join('')}</g>`;
  body += text(cx, cy + 4, 'drum', { anchor: 'middle', fill: '#fff', weight: 650 });
  // Rollers and parts around it.
  body += `<circle cx="${cx - 58}" cy="${cy - 58}" r="15" fill="#9aa0ab"/>`; // charge roller
  body += `<circle cx="${cx + r + 22}" cy="${cy}" r="21" fill="#3b3f47"/><circle cx="${cx + r + 22}" cy="${cy}" r="9" fill="#55595f"/>`; // developer
  body += `<path d="M${cx + r + 44} ${cy - 30} h50 v60 h-50 z" fill="#2b2e34"/>` + text(cx + r + 69, cy + 4, 'toner', { anchor: 'middle', size: 11, fill: '#fff' });
  body += `<circle cx="${cx}" cy="${cy + r + 18}" r="16" fill="#9aa0ab"/>`; // transfer roller
  body += `<rect x="${cx - r - 26}" y="${cy - 3}" width="26" height="6" fill="#3b3f47" transform="rotate(-20 ${cx - r} ${cy})"/>`; // cleaning blade
  // Laser beam.
  body += `<g opacity="0">${show(D, 6, 9)}<line x1="${cx + 150}" y1="${cy - 120}" x2="${cx + 10}" y2="${cy - r + 2}" stroke="${C.red}" stroke-width="3"><animate attributeName="x2" values="${cx - 25};${cx + 25};${cx - 25}" dur="0.6s" repeatCount="indefinite"/></line><polygon points="${cx + 140},${cy - 132} ${cx + 162},${cy - 132} ${cx + 162},${cy - 110} ${cx + 140},${cy - 110}" fill="#9aa0ab"/></g>`;
  // Paper path along the bottom, through the transfer point to the fuser.
  body += line(20, cy + r + 2 + 34, 640, cy + r + 2 + 34, { stroke: '#d8dbe2', sw: 1, dash: '2 4' });
  const py = cy + r + 34;
  body += `<g opacity="0">${show(D, 12, 20.4)}<g><animateTransform attributeName="transform" type="translate" dur="${D}s" repeatCount="indefinite" values="-150 0;-150 0;370 0;370 0" keyTimes="${kt(D, 12, 19)}"/><rect x="0" y="${py - 4}" width="120" height="8" fill="#fff" stroke="${C.line}"/><rect x="40" y="${py - 7}" width="40" height="3" fill="#222"/></g></g>`;
  body += `<circle cx="540" cy="${py - 16}" r="12" fill="#c2563a"/><circle cx="540" cy="${py + 16}" r="12" fill="#9aa0ab"/>`;
  // Step labels: the current one lights up, its explanation shows underneath.
  const at = (i) => 0.4 + i * 2.9;
  stepsList.forEach(([name, , [x, y]], i) => {
    const w = name.length * 7.3 + 20;
    body += `<rect x="${x - w / 2}" y="${y - 15}" width="${w}" height="24" rx="12" fill="${C.light}" stroke="${C.line}">${steps(D, 'fill', [C.light, C.blue, C.light], [at(i), at(i) + 2.9])}</rect>`;
    body += `<text x="${x}" y="${y + 2}" text-anchor="middle" font-size="12.5" font-weight="650" fill="${C.text}">${steps(D, 'fill', [C.text, '#fff', C.text], [at(i), at(i) + 2.9])}${name}</text>`;
  });
  stepsList.forEach(([name, what], i) => {
    body += `<g opacity="0">${show(D, at(i), at(i) + 2.75, 0.15)}${box(20, 318, 600, 32, '#eef4fd', { stroke: C.blue })}${text(320, 339, what, { anchor: 'middle', size: 12.5, fill: '#14498a' })}</g>`;
  });
  return svg(640, 358, body, 'The seven steps of laser printing around the drum: processing, charging, exposing, developing, transferring, fusing, cleaning');
}

// RAID levels: blocks being written across the disks, then a disk fails.
function raid() {
  const D = 12;
  const levels = [
    { name: 'RAID 0', sub: 'striping', disks: [['A1', 'A3', 'A5'], ['A2', 'A4', 'A6']], fail: 1, ok: false, cap: '2 × 1 TB = 2 TB usable', min: 'min 2 disks' },
    { name: 'RAID 1', sub: 'mirroring', disks: [['A1', 'A2', 'A3'], ['A1', 'A2', 'A3']], fail: 1, ok: true, cap: '2 × 1 TB = 1 TB usable', min: 'min 2 disks' },
    { name: 'RAID 5', sub: 'striping + parity', disks: [['A1', 'B1', 'Cp'], ['A2', 'Bp', 'C1'], ['Ap', 'B2', 'C2']], fail: 2, ok: true, cap: '3 × 1 TB = 2 TB usable', min: 'min 3 disks' },
    { name: 'RAID 6', sub: 'double parity', disks: [['A1', 'B1', 'Cp'], ['A2', 'Bp', 'Cq'], ['Ap', 'Bq', 'C1'], ['Aq', 'B2', 'C2']], fail: [1, 3], ok: true, cap: '4 × 1 TB = 2 TB usable', min: 'min 4 disks' },
    { name: 'RAID 10', sub: 'mirrors, striped', disks: [['A1', 'A3', 'A5'], ['A1', 'A3', 'A5'], ['A2', 'A4', 'A6'], ['A2', 'A4', 'A6']], fail: [0, 2], ok: true, cap: '4 × 1 TB = 2 TB usable', min: 'min 4 disks' },
  ];
  const PW = 128;
  let body = '';
  levels.forEach((lv, li) => {
    const x0 = 6 + li * PW;
    const n = lv.disks.length;
    const dw = n === 2 ? 40 : n === 3 ? 34 : 26;
    const gap = n === 2 ? 12 : n === 3 ? 6 : 4;
    const total = n * dw + (n - 1) * gap;
    const sx = x0 + (PW - total) / 2;
    body += text(x0 + PW / 2, 22, lv.name, { anchor: 'middle', weight: 700, size: 14 }) + text(x0 + PW / 2, 39, lv.sub, { anchor: 'middle', size: 11.5, fill: C.text2 });
    const fails = [].concat(lv.fail);
    lv.disks.forEach((blocks, di) => {
      const x = sx + di * (dw + gap);
      body += box(x, 52, dw, 132, '#f1f2f5', { stroke: C.line, rx: 6 }) + text(x + dw / 2, 198, n === 4 ? `D${di + 1}` : `Disk ${di + 1}`, { anchor: 'middle', size: 10, fill: C.text2 });
      blocks.forEach((b, bi) => {
        const parity = /p|q/.test(b);
        const t = 0.5 + bi * 1.4 + (lv.name === 'RAID 1' || lv.name === 'RAID 10' ? 0 : di * 0.12);
        body += `<g opacity="0">${show(D, t, D, 0.25)}${box(x + 3, 60 + bi * 40, dw - 6, 32, parity ? C.orange : lv.name === 'RAID 1' || lv.name === 'RAID 10' ? C.purple : C.blue, { rx: 5 })}${text(x + dw / 2, 81 + bi * 40, b, { anchor: 'middle', size: dw < 30 ? 10.5 : 12, weight: 650, fill: '#fff' })}</g>`;
      });
      if (fails.includes(di)) {
        body += `<g opacity="0">${show(D, 6.2, D, 0.2)}<rect x="${x}" y="52" width="${dw}" height="132" rx="6" fill="rgba(224,64,63,.25)" stroke="${C.red}" stroke-width="2"/><path d="M${x + 4} 56 L${x + dw - 4} 180 M${x + dw - 4} 56 L${x + 4} 180" stroke="${C.red}" stroke-width="3"/></g>`;
      }
    });
    body += `<g opacity="0">${show(D, 7.2, D, 0.3)}${box(x0 + 6, 210, PW - 12, 30, lv.ok ? '#e7f6ef' : '#fdecea', { stroke: lv.ok ? C.green : C.red })}${text(x0 + PW / 2, 230, lv.ok ? (fails.length === 2 ? 'Still works (2 lost)' : 'Still works') : 'All data lost', { anchor: 'middle', size: 12, weight: 650, fill: lv.ok ? '#0b6b4c' : '#a32524' })}</g>`;
    body += text(x0 + PW / 2, 258, lv.cap, { anchor: 'middle', size: 10.5, fill: C.text2 }) + text(x0 + PW / 2, 274, lv.min, { anchor: 'middle', size: 10.5, fill: C.text2 });
  });
  body += `<g>${box(150, 284, 12, 12, C.blue, { rx: 3 })}${text(168, 294, 'data', { size: 11.5 })}${box(212, 284, 12, 12, C.purple, { rx: 3 })}${text(230, 294, 'mirrored copy', { size: 11.5 })}${box(330, 284, 12, 12, C.orange, { rx: 3 })}${text(348, 294, 'parity (p, q: rebuild data)', { size: 11.5 })}</g>`;
  return svg(646, 300, body, 'RAID 0, 1, 5, 6 and 10: how blocks are spread over the disks, and what happens when a disk fails');
}

// NAT: a private address swapped for the router's public one on the way out, and back on the way in.
function nat() {
  const D = 12;
  let body = '';
  body += box(14, 96, 150, 64, C.light, { stroke: C.line }) + text(89, 120, 'Laptop', { anchor: 'middle', weight: 650 }) + text(89, 139, '192.168.1.20', { anchor: 'middle', size: 12, fill: C.text2 }) + text(89, 154, 'private', { anchor: 'middle', size: 11, fill: C.text2 });
  body += box(245, 70, 150, 116, '#eef4fd', { stroke: C.blue }) + text(320, 92, 'Router (NAT)', { anchor: 'middle', weight: 650 }) + text(320, 112, 'inside 192.168.1.1', { anchor: 'middle', size: 11.5, fill: C.text2 }) + text(320, 128, 'outside 203.0.113.5', { anchor: 'middle', size: 11.5, fill: C.text2 });
  body += `<g opacity="0">${show(D, 2.4)}${box(253, 138, 134, 40, '#fff', { stroke: C.line, rx: 5 })}${text(320, 154, '.20:51000 ⇄ :62001', { anchor: 'middle', size: 11.5, weight: 600 })}${text(320, 170, 'translation table', { anchor: 'middle', size: 10.5, fill: C.text2 })}</g>`;
  body += box(476, 96, 150, 64, C.light, { stroke: C.line }) + text(551, 120, 'Web server', { anchor: 'middle', weight: 650 }) + text(551, 139, '198.51.100.7', { anchor: 'middle', size: 12, fill: C.text2 }) + text(551, 154, 'public internet', { anchor: 'middle', size: 11, fill: C.text2 });
  body += line(164, 128, 245, 128) + line(395, 128, 476, 128);
  body += packet(D, 120, 50, 290, 50, 0.4, 1.9, 'from 192.168.1.20:51000', C.blue, 2.1, 176);
  body += packet(D, 350, 50, 520, 50, 2.6, 4.1, 'from 203.0.113.5:62001', C.orange, 4.3, 170);
  body += packet(D, 520, 214, 350, 214, 5.6, 7.1, 'to 203.0.113.5:62001', C.purple, 7.3, 170);
  body += packet(D, 290, 214, 120, 214, 7.8, 9.3, 'to 192.168.1.20:51000', C.green, 11.6, 176);
  body += `<g opacity="0">${show(D, 9.5)}${text(320, 252, 'The web server only ever sees the router’s public address.', { anchor: 'middle', size: 12.5, fill: C.text2 })}</g>`;
  return svg(640, 262, body, 'Network address translation: the router swaps the laptop’s private address for its public one and back');
}

// The 2.4 GHz band: channels 5 MHz apart but about 20 MHz wide, so only 1, 6 and 11 don’t overlap.
function wifi24() {
  let body = '';
  const x = (ch) => 40 + (ch - 1) * 50;
  for (let ch = 1; ch <= 11; ch++) {
    const main = ch === 1 || ch === 6 || ch === 11;
    const col = ch === 1 ? C.blue : ch === 6 ? C.green : ch === 11 ? C.orange : C.line;
    body += `<path d="M${x(ch) - 50} 200 Q${x(ch)} ${main ? 40 : 90} ${x(ch) + 50} 200" fill="${main ? col : 'none'}" fill-opacity="${main ? 0.18 : 0}" stroke="${col}" stroke-width="${main ? 2.5 : 1.3}"${main ? '' : ' stroke-dasharray="4 3"'}/>`;
    body += text(x(ch), 222, String(ch), { anchor: 'middle', weight: main ? 700 : 400, fill: main ? col : C.text2 });
  }
  body += line(0, 200, 600, 200, { stroke: C.text2, sw: 1.2 });
  body += text(300, 248, 'Channel (2.412 GHz for 1, then 5 MHz apart; each signal is about 20–22 MHz wide)', { anchor: 'middle', size: 12, fill: C.text2 });
  body += text(300, 22, 'Only channels 1, 6 and 11 sit side by side without overlapping (in the US)', { anchor: 'middle', size: 13, weight: 650 });
  return svg(600, 258, body, '2.4 GHz Wi-Fi channels: 1, 6 and 11 don’t overlap');
}

// T568A and T568B: the pin order of the eight wires in an RJ45 plug (clip facing away, pins up, pin 1 on the left).
function t568() {
  const A = [['white', 'green'], ['green'], ['white', 'orange'], ['blue'], ['white', 'blue'], ['orange'], ['white', 'brown'], ['brown']];
  const B = [['white', 'orange'], ['orange'], ['white', 'green'], ['blue'], ['white', 'blue'], ['green'], ['white', 'brown'], ['brown']];
  const col = { green: '#2f9e44', orange: '#f08c00', blue: '#1c7ed6', brown: '#8b5a2b', white: '#ffffff' };
  const draw = (x0, name, wires) => {
    let b = text(x0 + 140, 26, name, { anchor: 'middle', weight: 700, size: 15 });
    wires.forEach((w, i) => {
      const x = x0 + 18 + i * 32;
      const c = col[w[w.length - 1]];
      b += `<rect x="${x}" y="40" width="22" height="150" rx="4" fill="${w.length === 2 ? '#fff' : c}" stroke="#9aa0ab"/>`;
      if (w.length === 2) for (let y = 46; y < 186; y += 18) b += `<rect x="${x + 1}" y="${y}" width="20" height="8" fill="${c}"/>`;
      b += text(x + 11, 208, String(i + 1), { anchor: 'middle', weight: 650 });
    });
    b += text(x0 + 140, 250, wires.map((w) => (w.length === 2 ? 'W/' + w[1][0].toUpperCase() : w[0][0].toUpperCase() + w[0].slice(1, 2))).join(' · '), { anchor: 'middle', size: 11.5, fill: C.text2 });
    return b;
  };
  const body = draw(10, 'T568A', A) + draw(330, 'T568B', B) + text(320, 276, 'Only the green and orange pairs swap places (pins 1, 2 with pins 3, 6).', { anchor: 'middle', size: 12, fill: C.text2 }) + text(320, 294, 'The same standard on both ends makes a straight-through cable; A on one end and B on the other, a crossover.', { anchor: 'middle', size: 12, fill: C.text2 });
  return svg(640, 304, body, 'T568A and T568B wiring: pin 1 white-green or white-orange through pin 8 brown');
}

// Hard drive versus SSD: a spinning platter and a moving head, against chips with no moving parts.
function hddSsd() {
  let body = '';
  const cx = 150;
  const cy = 140;
  body += box(30, 24, 240, 230, '#e3e5ea', { stroke: C.line, rx: 14 });
  body += `<g><animateTransform attributeName="transform" type="rotate" values="0 ${cx} ${cy};360 ${cx} ${cy}" dur="1.4s" repeatCount="indefinite"/><circle cx="${cx}" cy="${cy}" r="92" fill="#b7bcc7"/><circle cx="${cx}" cy="${cy}" r="88" fill="#cfd3db"/>${[0, 45, 90, 135].map((a) => `<line x1="${cx + 88 * Math.cos((a * Math.PI) / 180)}" y1="${cy + 88 * Math.sin((a * Math.PI) / 180)}" x2="${cx - 88 * Math.cos((a * Math.PI) / 180)}" y2="${cy - 88 * Math.sin((a * Math.PI) / 180)}" stroke="#bfc4ce" stroke-width="1"/>`).join('')}<circle cx="${cx}" cy="${cy}" r="18" fill="#8d939f"/></g>`;
  body += `<g><animateTransform attributeName="transform" type="rotate" values="0 250 230;-22 250 230;-6 250 230;-30 250 230;0 250 230" dur="3s" repeatCount="indefinite"/><line x1="250" y1="230" x2="170" y2="110" stroke="#4a4f58" stroke-width="7" stroke-linecap="round"/><circle cx="250" cy="230" r="11" fill="#4a4f58"/></g>`;
  body += text(150, 274, 'HDD: platters spin (5,400–15,000 rpm)', { anchor: 'middle', size: 12, weight: 600 }) + text(150, 291, 'and a head swings to each spot', { anchor: 'middle', size: 12, fill: C.text2 });
  body += box(360, 90, 240, 110, '#2f6a3f', { rx: 8 });
  for (let i = 0; i < 4; i++) body += `<rect x="${380 + i * 54}" y="112" width="42" height="56" rx="3" fill="#1c1f24"><animate attributeName="fill" values="#1c1f24;#2b6cb0;#1c1f24" dur="1.2s" begin="${i * 0.15}s" repeatCount="indefinite"/></rect>`;
  body += `<rect x="372" y="178" width="46" height="14" fill="#d4a017"/>` + text(480, 188, 'NAND flash chips + controller', { size: 10.5, fill: '#e6f2e9', anchor: 'middle' });
  body += text(480, 274, 'SSD: no moving parts; any cell', { anchor: 'middle', size: 12, weight: 600 }) + text(480, 291, 'is reached electronically, at once', { anchor: 'middle', size: 12, fill: C.text2 });
  return svg(640, 300, body, 'A hard drive’s spinning platter and moving head beside an SSD’s flash chips');
}

// Type 1 and type 2 hypervisors, as layers.
function hypervisors() {
  const layer = (x, y, w, label, fill, color = '#fff') => box(x, y, w, 36, fill, { rx: 6 }) + text(x + w / 2, y + 23, label, { anchor: 'middle', weight: 650, fill: color, size: 12.5 });
  const vms = (x, y) => [0, 1, 2].map((i) => layer(x + i * 88, y, 82, `VM ${i + 1}`, C.purple)).join('');
  let body = text(140, 22, 'Type 1 (bare metal)', { anchor: 'middle', weight: 700, size: 14 }) + text(140, 40, 'ESXi, Hyper-V, Proxmox', { anchor: 'middle', size: 11.5, fill: C.text2 });
  body += vms(10, 56) + layer(10, 98, 258, 'Hypervisor', C.orange) + layer(10, 140, 258, 'Hardware', '#5d6470');
  body += text(500, 22, 'Type 2 (hosted)', { anchor: 'middle', weight: 700, size: 14 }) + text(500, 40, 'VirtualBox, VMware Workstation', { anchor: 'middle', size: 11.5, fill: C.text2 });
  body += vms(370, 56) + layer(370, 98, 258, 'Hypervisor (an app)', C.orange) + layer(370, 140, 258, 'Host OS (Windows, macOS, Linux)', C.blue) + layer(370, 182, 258, 'Hardware', '#5d6470');
  body += text(140, 204, 'Runs straight on the hardware:', { anchor: 'middle', size: 12, fill: C.text2 }) + text(140, 220, 'faster, for servers and data centres', { anchor: 'middle', size: 12, fill: C.text2 });
  return svg(640, 232, body, 'Type 1 hypervisor runs on the hardware; type 2 runs as an app on a host operating system');
}

module.exports = { tcp, dhcp, dns: dns(), laser: laser(), raid: raid(), nat: nat(), wifi24: wifi24(), t568: t568(), hddSsd: hddSsd(), hypervisors: hypervisors() };
