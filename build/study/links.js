// Every outside link in the readings is checked before a library is written: web pages must answer
// (200–399), and a YouTube video must still be up (YouTube's oEmbed answers 4xx for a removed or private
// one), with its real title and channel recorded so a link can't point at the wrong video. Results are
// cached for a week in build/.cache/study-links.json.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const CACHE = path.join(__dirname, '..', '.cache', 'study-links.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const WEEK = 7 * 24 * 3600 * 1000;

async function probe(url) {
  const yt = url.match(/^https:\/\/www\.youtube\.com\/(watch\?v=[\w-]{11}|playlist\?list=[\w-]+)/);
  if (yt) {
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url), { headers: { 'User-Agent': UA } });
    if (!r.ok) return { ok: false, status: r.status };
    const j = await r.json();
    return { ok: true, status: r.status, title: j.title, channel: j.author_name };
  }
  // A paper's DOI: Crossref says what it really is (publishers often refuse scripted visits).
  const doi = url.match(/^https:\/\/doi\.org\/(10\.[^\s]+)$/);
  if (doi) {
    const r = await fetch('https://api.crossref.org/works/' + encodeURIComponent(decodeURIComponent(doi[1])), { headers: { 'User-Agent': 'CadenceStudyBuilder/1.0 (mailto:none@example.invalid)' } });
    if (!r.ok) return { ok: false, status: r.status };
    const m = (await r.json()).message;
    return { ok: true, status: r.status, title: m.title?.[0], channel: `${(m.author?.[0]?.family) || ''} ${m.issued?.['date-parts']?.[0]?.[0] || ''}, ${m['container-title']?.[0] || ''}` };
  }
  let last = 0;
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(url, { method, redirect: 'follow', headers: { 'User-Agent': UA, Accept: 'text/html,application/pdf,*/*' } });
      if (r.status < 400) return { ok: true, status: r.status };
      last = r.status;
    } catch (e) {
      last = String(e.cause?.code || e.message);
    }
  }
  // Some sites turn away Node's requests (bot rules, certificate chains Node doesn't complete) but answer
  // curl, which looks more like a browser: ask it too before calling a link dead.
  const c = spawnSync('curl', ['-s', '-o', process.platform === 'win32' ? 'NUL' : '/dev/null', '-w', '%{http_code}', '-L', '--max-time', '30', '-A', UA, '-H', 'Accept: text/html,application/pdf,*/*', '-H', 'Accept-Language: en-US', url], { encoding: 'utf8' });
  const code = parseInt(c.stdout, 10);
  if (code >= 200 && code < 400) return { ok: true, status: code, via: 'curl' };
  return { ok: false, status: code || last };
}

// Check `urls`; throws listing the dead ones. Returns { url: { title, channel } } for videos.
async function checkLinks(urls, { allowBlocked = [] } = {}) {
  const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {};
  const dead = [];
  const list = [...new Set(urls)];
  let i = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (i < list.length) {
        const url = list[i++];
        const c = cache[url];
        if (c && c.ok && Date.now() - c.at < WEEK) continue;
        let res = await probe(url);
        // 429: too many requests at once (doi.org, Commons); wait and ask again.
        for (let tries = 1; res.status === 429 && tries <= 4; tries++) {
          await new Promise((r) => setTimeout(r, 4000 * tries));
          res = await probe(url);
        }
        // Some sites refuse scripted requests outright (403) while working in a browser; they're listed by
        // hand after being checked in a browser.
        if (!res.ok && res.status === 403 && allowBlocked.some((h) => url.includes(h))) res = { ...res, ok: true, blocked: true };
        cache[url] = { ...res, at: Date.now() };
        if (!res.ok) dead.push(`${res.status} ${url}`);
      }
    })
  );
  fs.mkdirSync(path.dirname(CACHE), { recursive: true });
  fs.writeFileSync(CACHE, JSON.stringify(cache, null, 1));
  if (dead.length) throw new Error('Dead links:\n  ' + dead.join('\n  '));
  return Object.fromEntries(list.filter((u) => cache[u].title).map((u) => [u, { title: cache[u].title, channel: cache[u].channel }]));
}

module.exports = { checkLinks };
