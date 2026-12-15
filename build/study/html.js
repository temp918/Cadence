// Building blocks for the reading guides of the CompTIA A+ and Exercise folders (build/aplus.js,
// build/exercise.js), and the checks every guide and deck goes through before it's written.
'use strict';
const fs = require('fs');
const path = require('path');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// A picture from the library folder (`src` is its file name in <lib>/img), with a caption and its credit.
function fig(lib, src, caption, credit, cls = '') {
  return `<figure class="g-fig${cls ? ' ' + cls : ''}"><img src="library/${lib}/img/${src}" alt="${esc(caption.replace(/<[^>]+>/g, ''))}" loading="lazy"><figcaption>${caption}${credit ? `<span class="g-credit">${credit}</span>` : ''}</figcaption></figure>`;
}
// An animated (or plain) diagram drawn for Cadence: inline SVG.
function demo(svg, caption, still = false) {
  return `<figure class="g-fig${still ? '' : ' demo'}">${svg.trim()}<figcaption>${caption}</figcaption></figure>`;
}
function table(head, rows, cls = '') {
  return `<div class="g-table${cls ? ' ' + cls : ''}"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const key = (title, html) => `<div class="g-key"><b>${title}</b>${html}</div>`;
const warn = (title, html) => `<div class="g-warn"><b>${title}</b>${html}</div>`;
const tip = (title, html) => `<div class="g-tip"><b>${title}</b>${html}</div>`;
// "Check yourself": questions whose answers open on a click.
function check(qa) {
  return `<div class="g-check"><h4>Check yourself</h4>${qa.map(([q, a]) => `<details><summary>${q}</summary><div>${a}</div></details>`).join('')}</div>`;
}
const steps = (items) => `<ol class="g-steps">${items.map((i) => `<li>${i}</li>`).join('')}</ol>`;
const ul = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
// An outside link (opens in the browser: Cadence's click handler looks for data-ext).
const link = (url, label) => `<a href="${esc(url)}" data-ext>${label}</a>`;
// "Go deeper" lists: [kind, title, by, url, about] with kind Watch, Read, Paper, Reference or Practice.
function res(items) {
  return `<ul class="g-res">${items.map(([kind, title, by, url, about]) => `<li><span class="g-res-k k-${kind.toLowerCase()}">${kind}</span><div>${link(url, title)} <span class="muted">· ${by}</span>${about ? `<p>${about}</p>` : ''}</div></li>`).join('')}</ul>`;
}
const meta = (items) => `<div class="g-meta">${items.map((i) => `<span>${i}</span>`).join('')}</div>`;

// ---------------------------------------------------------------- checks
const VOID = new Set(['img', 'br', 'hr', 'input', 'meta', 'link', 'source', 'wbr', 'col']);
// Every tag closed in order (SVG's self-closing tags too), no stray < or & that isn't an entity.
function checkHtml(html, where) {
  const stack = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>/g;
  let m;
  let last = 0;
  const bad = (msg) => { throw new Error(`${where}: ${msg}`); };
  const text = (t) => {
    if (/<|>/.test(t)) bad(`stray angle bracket near “${t.slice(0, 60)}”`);
    const amp = t.match(/&(?!(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);)/);
    if (amp) bad(`bare & near “${t.slice(Math.max(0, amp.index - 20), amp.index + 20)}”`);
  };
  while ((m = re.exec(html))) {
    text(html.slice(last, m.index));
    last = re.lastIndex;
    const [, close, tag0, , self] = m;
    const tag = tag0.toLowerCase();
    if (close) {
      const top = stack.pop();
      if (top !== tag) bad(`</${tag}> closes <${top}>`);
    } else if (!self && !VOID.has(tag)) stack.push(tag);
  }
  text(html.slice(last));
  if (stack.length) bad(`unclosed <${stack.join('>, <')}>`);
}
// A guide: its sections have ids and titles, its HTML is sound and the pictures it uses exist.
function checkGuide(g, lib, imgDir) {
  if (!g.key || !g.title || !g.subtitle || !g.sections?.length) throw new Error(`guide ${g.key}: key, title, subtitle and sections needed`);
  const ids = new Set();
  const used = new Set();
  for (const s of g.sections) {
    if (!s.id || !s.title || !s.html) throw new Error(`guide ${g.key}: a section lacks id, title or html`);
    if (ids.has(s.id)) throw new Error(`guide ${g.key}: section id ${s.id} twice`);
    ids.add(s.id);
    checkHtml(s.html, `${g.key}/${s.id}`);
    for (const m of s.html.matchAll(/<a [^>]*>/g)) if (!/ data-ext/.test(m[0]) || !/href="https:\/\//.test(m[0])) throw new Error(`${g.key}/${s.id}: a link must be https and open outside (data-ext): ${m[0]}`);
    for (const m of s.html.matchAll(/src="library\/([\w-]+)\/img\/([^"]+)"/g)) {
      if (m[1] !== lib) throw new Error(`${g.key}/${s.id}: picture from another library ${m[1]}`);
      if (!fs.existsSync(path.join(imgDir, m[2]))) throw new Error(`${g.key}/${s.id}: no picture ${m[2]}`);
      used.add(m[2]);
    }
  }
  if (g.intro) checkHtml(g.intro, `${g.key}/intro`);
  for (const l of g.links || []) if (!/^https:\/\//.test(l.url) || !l.title || !l.by || !l.about) throw new Error(`guide ${g.key}: bad link ${JSON.stringify(l)}`);
  return used;
}
const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
// A deck's cards from [term, def, note?] rows: ids from the term (so a card keeps its progress when the
// deck is reordered), no term twice (it would make two right answers), nothing empty.
function cards(prefix, rows) {
  const seen = new Set();
  const terms = new Set();
  return rows.map(([term, def, note]) => {
    if (!term || !def) throw new Error(`${prefix}: empty card ${JSON.stringify([term, def])}`);
    for (const t of [term, def, note || '']) if (/[<>]/.test(t)) throw new Error(`${prefix}: angle bracket in card “${term}”`);
    const k = term.toLowerCase();
    if (terms.has(k)) throw new Error(`${prefix}: “${term}” twice`);
    terms.add(k);
    let id = `${prefix}-${slug(term)}`;
    for (let n = 2; seen.has(id); n++) id = `${prefix}-${slug(term)}-${n}`;
    seen.add(id);
    return note ? { id, term, def, note } : { id, term, def };
  });
}
// No answer twice in a deck either: multiple choice would offer two right-looking answers.
function checkDefs(key, list) {
  const seen = new Map();
  for (const c of list) {
    const d = c.def.toLowerCase();
    if (seen.has(d)) throw new Error(`${key}: “${c.term}” and “${seen.get(d)}” have the same answer`);
    seen.set(d, c.term);
  }
}

module.exports = { esc, fig, demo, table, key, warn, tip, check, steps, ul, meta, link, res, checkHtml, checkGuide, cards, checkDefs, slug };
