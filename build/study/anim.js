// Helpers for the animated diagrams (SVG with SMIL animation: no script, loops by itself). Every animated
// part of one diagram runs on the same cycle of `D` seconds, and says when in the cycle it happens.
'use strict';

const C = { blue: '#257de0', orange: '#f47230', green: '#00a37a', purple: '#6a4ce2', red: '#e0403f', yellow: '#e8a400', gray: '#8b8b94', light: '#eef0f4', line: '#c9ccd4', text: '#1d1d1f', text2: '#5d5d66', pink: '#e86a9c', teal: '#1a9bb0' };
const FONT = `font-family="Segoe UI, system-ui, sans-serif"`;

// Cycle positions (seconds) as keyTimes; keeps them strictly increasing inside 0..1.
function kt(D, ...ts) {
  let prev = 0;
  const out = ['0'];
  for (const t of ts) {
    let v = Math.min(Math.max(t / D, prev + 0.0005), 0.9995);
    prev = v;
    out.push(v.toFixed(4));
  }
  out.push('1');
  return out.join(';');
}
// Shown from t0 (fading in over `fade` s) until t1 (fading out), hidden otherwise.
function show(D, t0, t1 = D, fade = 0.3) {
  if (t1 >= D - 0.01) return `<animate attributeName="opacity" dur="${D}s" repeatCount="indefinite" values="0;0;1;1;0" keyTimes="${kt(D, t0, t0 + fade, D - 0.35)}"/>`;
  return `<animate attributeName="opacity" dur="${D}s" repeatCount="indefinite" values="0;0;1;1;0;0" keyTimes="${kt(D, t0, t0 + fade, t1, t1 + fade)}"/>`;
}
// An attribute that holds `a`, moves to `b` between t0 and t1, then holds `b` until the cycle restarts.
function slide(D, attr, a, b, t0, t1) {
  return `<animate attributeName="${attr}" dur="${D}s" repeatCount="indefinite" values="${a};${a};${b};${b}" keyTimes="${kt(D, t0, t1)}"/>`;
}
// Steps through `vals` at the times `ts` (vals[0] from 0, vals[i] from ts[i-1]), jumping, not sliding.
function steps(D, attr, vals, ts) {
  return `<animate attributeName="${attr}" dur="${D}s" repeatCount="indefinite" calcMode="discrete" values="${vals.join(';')}" keyTimes="0;${ts.map((t) => (t / D).toFixed(4)).join(';')}"/>`;
}
// A labelled packet travelling from (x1,y1) to (x2,y2) between t0 and t1, shown from t0 until `hide`.
function packet(D, x1, y1, x2, y2, t0, t1, label, color, hide = t1 + 0.6, w = 0) {
  const width = w || Math.max(44, label.length * 7.2 + 16);
  return `<g opacity="0">${show(D, t0, hide, 0.15)}<g><animateTransform attributeName="transform" type="translate" dur="${D}s" repeatCount="indefinite" values="${x1} ${y1};${x1} ${y1};${x2} ${y2};${x2} ${y2}" keyTimes="${kt(D, t0, t1)}"/><rect x="${-width / 2}" y="-12" width="${width}" height="24" rx="12" fill="${color}"/><text x="0" y="4.5" text-anchor="middle" font-size="12.5" font-weight="600" fill="#fff">${label}</text></g></g>`;
}
function svg(w, h, body, label) {
  return `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg" ${FONT} role="img" aria-label="${label}">${body}</svg>`;
}
const text = (x, y, s, o = {}) => `<text x="${x}" y="${y}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''} font-size="${o.size || 13}"${o.weight ? ` font-weight="${o.weight}"` : ''} fill="${o.fill || C.text}"${o.style ? ` font-style="${o.style}"` : ''}>${s}</text>`;
const box = (x, y, w, h, fill, o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 8}" fill="${fill}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw || 1.5}"` : ''}${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}/>`;
const line = (x1, y1, x2, y2, o = {}) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${o.stroke || C.line}" stroke-width="${o.sw || 2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ''}${o.arrow ? ` marker-end="url(#${o.arrow})"` : ''}/>`;
const arrowDef = (id, color) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${color}"/></marker>`;

module.exports = { C, kt, show, slide, steps, packet, svg, text, box, line, arrowDef };
