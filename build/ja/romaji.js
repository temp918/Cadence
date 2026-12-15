// Romaji (Hepburn, long vowels spelled out as in the kana: とうきょう → toukyou) and a small
// dictionary-based word splitter, so sentences read "watashi wa gakusei desu".
const { candidates, pickEntry, kataToHira, hasKanji } = require('./dict');

const BASE = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o', か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko', さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to', な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no', は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo', や: 'ya', ゆ: 'yu', よ: 'yo', ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro', わ: 'wa', ゐ: 'i', ゑ: 'e', を: 'o', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go', ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo', だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo', ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po', ゔ: 'vu',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o', ゎ: 'wa', ゃ: 'ya', ゅ: 'yu', ょ: 'yo',
};
const YOON = { ゃ: 'a', ゅ: 'u', ょ: 'o' };
const SMALL_V = { ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o' };
const PUNCT = { '。': '.', '、': ',', '！': '!', '？': '?', '「': '"', '」': '"', '『': '"', '』': '"', '（': '(', '）': ')', '・': ' ', '～': '~', '…': '...', '：': ':', '；': ';', '　': ' ', '，': ',', '．': '.' };

/** Kana → romaji. Katakana is read like hiragana; ー repeats the vowel before it. */
function kanaToRomaji(kana) {
  const s = kataToHira(kana);
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const n = s[i + 1];
    if (c === 'っ') {
      // Double the next consonant (っち → tchi).
      const next = romajiAt(s, i + 1);
      if (next.r) out += next.r.startsWith('ch') ? 't' : next.r[0];
      continue;
    }
    if (c === 'ー') {
      const v = out.match(/[aeiou]$/);
      if (v) out += v[0];
      continue;
    }
    if (c === 'ん') {
      out += n && /^[あいうえおやゆよ]$/.test(kataToHira(n)) ? "n'" : 'n';
      continue;
    }
    const r = romajiAt(s, i);
    if (r.r) {
      out += r.r;
      i += r.len - 1;
    } else {
      out += PUNCT[c] !== undefined ? PUNCT[c] : c;
    }
  }
  return out;
}
function romajiAt(s, i) {
  const c = s[i];
  const n = s[i + 1];
  if (!BASE[c]) return { r: '', len: 1 };
  if (n && YOON[n] && /[きぎしじちぢにひびぴみり]/.test(c)) {
    const b = BASE[c];
    if (c === 'し') return { r: 'sh' + YOON[n], len: 2 };
    if (c === 'ち') return { r: 'ch' + YOON[n], len: 2 };
    if (c === 'じ' || c === 'ぢ') return { r: 'j' + YOON[n], len: 2 };
    return { r: b.slice(0, -1) + 'y' + YOON[n], len: 2 };
  }
  if (n && SMALL_V[n] && /[ふてでうゔつちしじ]/.test(c)) {
    const v = SMALL_V[n];
    const map = { ふ: 'f', ゔ: 'v', つ: 'ts', う: 'w', ち: 'ch', し: 'sh', じ: 'j' };
    if (c === 'て' && v === 'i') return { r: 'ti', len: 2 };
    if (c === 'で' && v === 'i') return { r: 'di', len: 2 };
    if (c === 'て' && v === 'u') return { r: 'tu', len: 2 };
    if (c === 'で' && v === 'u') return { r: 'du', len: 2 };
    if (map[c]) return { r: map[c] + v, len: 2 };
  }
  return { r: BASE[c], len: 1 };
}

/**
 * Text with readings, from Tatoeba's furigana ("[学生|がく|せい]です", "[今日|きょう]") or plain text:
 * [{ ch, rd, grp }] one per character; a reading for a whole group sits on its first character.
 */
function parseRuby(src) {
  const out = [];
  let grp = 0;
  const re = /\[([^|\]]+)\|([^\]]+)\]/g;
  let last = 0;
  let m;
  const plain = (t) => { for (const ch of t) out.push({ ch, rd: null, grp: ++grp }); };
  while ((m = re.exec(src))) {
    plain(src.slice(last, m.index));
    const chars = [...m[1]];
    const rds = m[2].split('|');
    grp++;
    if (rds.length === chars.length) chars.forEach((ch, i) => out.push({ ch, rd: rds[i], grp: ++grp }));
    else chars.forEach((ch, i) => out.push({ ch, rd: i === 0 ? rds.join('') : '', grp }));
    last = re.lastIndex;
  }
  plain(src.slice(last));
  return out;
}

const AUX = new Set(['ます', 'まし', 'ませ', 'ましょ', 'た', 'だ', 'て', 'で', 'ない', 'なかっ', 'なく', 'なけれ', 'たい', 'たかっ', 'たく', 'れる', 'られる', 'れ', 'られ', 'せる', 'させる', 'せ', 'させ', 'ちゃ', 'じゃ', 'ちゃっ', 'じゃっ', 'ば', 'ず', 'う', 'よう', 'ろ', 'ません', 'ましょう', 'なさい', 'ちゃった', 'ちゃう', 'たら', 'たり', 'だら', 'だり', 'ちゃう', 'じゃう', 'ちゃい']);
// Real verb classes only: "vs" (a noun that takes する), "vt" and "vi" (transitive/intransitive
// flags) also start with v but aren't verbs, so プール|で must not become one word.
const VERBISH = (pos) => pos && pos.some((p) => (p.startsWith('v') && p !== 'vs' && p !== 'vt' && p !== 'vi') || p === 'adj-i' || p === 'aux-v' || p === 'aux-adj' || p === 'aux');
const PARTICLE_WA = new Set(['は']);
// Grammar words and set phrases that are one word when spoken (ください, でしょう, greetings).
const PHRASE = { 'ください': 'ください', 'くださ': 'くださ', 'ですか': 'ですか', 'でしょう': 'でしょう', 'でしょうか': 'でしょうか', 'でした': 'でした', 'のです': 'のです', 'んです': 'んです', 'んだ': 'んだ', 'のだ': 'のだ', 'のでしょう': 'のでしょう', 'んでしょう': 'んでしょう',
  'おやすみなさい': 'おやすみなさい', 'おはよう': 'おはよう', 'ございます': 'ございます', 'いただきます': 'いただきます', 'ごちそうさま': 'ごちそうさま', 'すみません': 'すみません',
  'ただいま': 'ただいま', 'おかえりなさい': 'おかえりなさい', 'いってきます': 'いってきます', 'いってらっしゃい': 'いってらっしゃい', 'おめでとう': 'おめでとう', 'ありがとう': 'ありがとう',
  'なかった': 'なかった', 'なかったら': 'なかったら', 'なくて': 'なくて', 'なければ': 'なければ', 'なくても': 'なくても',
  'さようなら': 'さようなら', 'よろしく': 'よろしく', 'ちょっと': 'ちょっと', 'もちろん': 'もちろん', 'やっぱり': 'やっぱり', 'ずっと': 'ずっと', 'もっと': 'もっと', 'きっと': 'きっと', 'そっと': 'そっと', 'やっと': 'やっと' };
// How grammar phrases are spaced in romaji ("desu ka", not "desuka").
const PHRASE_ROM = { 'なのだ': 'na no da', 'なので': 'na node', 'なのに': 'na noni', 'なのです': 'na no desu', 'なんです': 'na n desu', 'なのか': 'na no ka', 'ですか': 'desu ka', 'でしょうか': 'deshou ka', 'のです': 'no desu', 'んです': 'n desu', 'んだ': 'n da', 'のだ': 'no da', 'のでしょう': 'no deshou', 'んでしょう': 'n deshou',
  'ですが': 'desu ga', 'ですから': 'desu kara', 'ですけど': 'desu kedo', 'ですけれど': 'desu keredo', 'ですけれども': 'desu keredomo', 'ですし': 'desu shi', 'ですので': 'desu node' };
// This, that, here, there: always these words, never a verb stem.
const DEMONSTRATIVE = new Set(['ここ', 'そこ', 'あそこ', 'どこ', 'これ', 'それ', 'あれ', 'どれ', 'この', 'その', 'あの', 'どの', 'こちら', 'そちら', 'あちら', 'どちら', 'こんな', 'そんな', 'あんな', 'どんな']);
// Particles a word rarely starts with right after a noun (誰|も|いません, not 誰|もい|ません).
const PARTICLE_START = /^[はもがを]/;
const GRAMMAR_START = /^[のにがをはでとだたてや]/;
// Helper verbs and adjectives written in kana after another verb (高|すぎる, 食べて|みる, 読み|やすい).
// Verbs written in kana anywhere (いる, なる, できる).
const KANA_VERB = new Set(['いる', 'ある', 'なる', 'できる', 'する', 'くれる', 'もらう', 'あげる', 'やる', 'ござる', 'いく', 'くる', 'くださる', 'いらっしゃる', 'おる', 'ござります']);
// Helpers after a te-form (て|いく, て|みる) and after a stem (高|すぎる, 読み|だす).
const TE_AUX = new Set(['いく', 'くる', 'みる', 'おく', 'しまう', 'あげる', 'くれる', 'もらう', 'いただく', 'みせる', 'いる', 'ある', 'ちゃう', 'さしあげる', 'くださる', 'いらっしゃる', 'まいる', 'おる']);
const KANA_AUX = new Set(['すぎる', 'やすい', 'にくい', 'づらい', 'はじめる', 'おわる', 'つづける', 'だす', 'みる', 'おく', 'しまう', 'いく', 'くる', 'あげる', 'くれる', 'もらう', 'いただく', 'いる', 'ある', 'なる', 'できる', 'ほしい', 'よい', 'いい', 'ない', 'かける', 'きる', 'なおす', 'あう', 'こむ', 'ちゃう', 'みせる', 'おる', 'やる', 'さしあげる', 'くださる', 'いらっしゃる', 'まいる', 'もうす', 'いたす', 'ございます']);
const FUNC = new Set(['です', 'でした', 'でしょう', 'だ', 'だった', 'じゃ', 'じゃない', 'ね', 'よ', 'か', 'は', 'が', 'を', 'に', 'で', 'と', 'も', 'の', 'へ', 'や', 'から', 'まで', 'より', 'けど', 'って', 'ので', 'のに',
  'とか', 'など', 'だけ', 'しか', 'ほど', 'くらい', 'ぐらい', 'でも', 'ながら', 'ばかり', 'かな', 'かも', 'よね', 'わけ', 'はず', 'よう', 'こと', 'もの', 'ところ', 'ため', 'とき', 'ほう', 'そう', 'うち', 'あいだ', 'まま', 'ほか', 'とおり', 'つもり', 'せい', 'おかげ', 'ごろ', 'ころ', 'たび', 'ついで', 'かわり', 'みたい', 'らしい', 'べき', 'がち', 'くせ', 'ない', 'なく', 'うえ', 'もと', 'あたって', 'いる', 'ある', 'する', 'なる', 'いい']);
// Words that end in は and keep it as "ha" (はは is "mother"; the rest are greetings said with "wa").
const NOT_WA = new Set(['はは', 'ちちはは']);

/** Split text into words: [{ s, rd, pos }]. `dict` from loadDict. */
function segment(src, dict, opts = {}) {
  const chars = parseRuby(src);
  const text = chars.map((c) => c.ch).join('');
  const n = chars.length;
  const memo = new Map();
  const lookup = (w) => {
    if (memo.has(w)) return memo.get(w);
    let r = null;
    if (AUX.has(w) && !FUNC.has(w)) r = [{ pos: ['aux'] }];
    else if (PHRASE[w]) r = [{ pos: ['prt'], entry: null, how: 'exact', common: true, rd: PHRASE[w] }];
    else {
      // Whole phrases (今日は, 見渡す限り) are in the dictionary too; split them into their words.
      const c = candidates(w, dict)
        .map((x) => ({ ...x, entries: x.entries.filter((e) => !(e.pos.includes('exp') && [...x.form].length > 1 && !(/^[\u3400-\u9fff々]+[\u3041-\u309f]{0,3}$/.test(x.form) && e.pos.some((q) => /^(v[15krsz]|n$|adj-i$|adj-na$)/.test(q))))) }))
        .filter((x) => x.entries.length);
      // Every reading worth trying: the spelling itself, and the verb or adjective it may be a
      // stem of (殺し is "murder" but also 殺す's stem).
      r = [];
      for (const x of c) {
        const e = pickEntry(x.form, x.entries);
        const verbish = VERBISH(e.pos) && x.how !== 'exact';
        if (r.some((y) => y.verbish === verbish)) continue;
        // A rare word spelled in kana (てくだ "trickery", のこ "saw") is almost never what's meant.
        const kanaW = /^[\u3041-\u309f]+$/.test(w);
        const kanaForm = kanaW && x.form === w;
        const kf = kanaForm ? e.kana.find((k) => k.text === w) : null;
        const odd = kanaForm && w.length > 1 && e.kanji.length > 0 && !e.uk && !(kf && kf.common);
        // A word normally written in kanji, here in kana (法外 as ほうがい, 打つ as うと).
        const kanjiWord = kanaW && w.length > 1 && e.kanji.length > 0 && !e.uk && !KANA_VERB.has(x.form);
        const loan = kanaW && x.how === 'exact' && !e.kana.some((k) => k.text === x.form);
        r.push({ pos: e.pos, entry: e, how: x.how, common: e.common && !odd, odd, kanjiWord, loan, form: x.form, verbish: verbish || VERBISH(e.pos) });
      }
      if ((/^[\u3400-\u9fff々]+[\u3041-\u309f]*$/.test(w) || /^[\u3041-\u309f]{2,}し$/.test(w)) && !w.endsWith('い')) {
        const a = (dict.byForm.get(w + 'い') || []).find((e) => e.pos.includes('adj-i') && !e.pos.includes('exp'));
        if (a && !r.some((y) => y.verbish)) r.push({ pos: a.pos, entry: a, how: 'stem', common: a.common, verbish: true });
      }
      if (DEMONSTRATIVE.has(w)) r = [{ pos: ['pn'], entry: null, how: 'exact', common: true, rd: w }, ...r.filter((y) => y.verbish)];
      if (!r.length) r = null;
    }
    memo.set(w, r);
    return r;
  };
  // Cheapest split, remembering whether the last word was a verb or adjective (state 1): only those
  // take endings (まし, た, ない…), and endings are cheap there, so 殺し|た|って beats 殺し|たって.
  // A word costs 1 (0.9 for particles and the copula, +0.3 if uncommon), an unknown character 4.
  const best = [new Array(n + 1).fill(Infinity), new Array(n + 1).fill(Infinity)];
  const back = [new Array(n + 1).fill(null), new Array(n + 1).fill(null)];
  best[0][0] = 0;
  const relax = (i, st, j, ns, cost, info) => {
    if (cost < best[ns][j]) { best[ns][j] = cost; back[ns][j] = { i, st, info }; }
  };
  for (let i = 0; i < n; i++) {
    for (const st of [0, 1]) {
      const here = best[st][i];
      if (here === Infinity) continue;
      const c0 = chars[i].ch;
      if (PUNCT[c0] !== undefined || /[\s.,!?"'()0-9A-Za-z０-９]/.test(c0)) {
        let j = i + 1;
        if (/[0-9A-Za-z０-９]/.test(c0)) while (j < n && /[0-9A-Za-z０-９.,]/.test(chars[j].ch)) j++;
        relax(i, st, j, 0, here + 0.5, { pos: ['sym'] });
        continue;
      }
      for (let j = Math.min(n, i + 10); j > i; j--) {
        // Never cut through a reading group (今日 = きょう).
        if (j < n && chars[j].grp === chars[j - 1].grp && chars[j].rd === '') continue;
        const w = text.slice(i, j);
        if (w.length > 1 && w.endsWith('は') && !NOT_WA.has(w)) continue; // では, ものは: the は is a particle
        // The same for を and が (何|を, ほう|が; but さすが and ところが are words), and へも (どこ|へ|も).
        if (w.length > 1 && (w.endsWith('を') || (w.endsWith('が') && /^[\u3041-\u309f]+$/.test(w) && (FUNC.has(w.slice(0, -1)) || DEMONSTRATIVE.has(w.slice(0, -1)))))) continue;
        if (w.length > 2 && /[へを]も$/.test(w)) continue;
        // 今|も, 後|に, 雪|が: a kanji word with a particle stuck on is two words (泳が|ない keeps its verb).
        if (/^[\u3400-\u9fff々]+[もにでの]$/.test(w)) continue;
        // Te-form compounds from the dictionary (出て行く) read better as their words.
        if (/[\u3400-\u9fff][っ]?[てで][\u3400-\u9fff]/.test(w) || /[\u3400-\u9fff]っ[てで][\u3041-\u309f]/.test(w)) continue;
        // は right after a particle is the particle (ので|は|ない|か, では).
        if (w.length > 1 && w.startsWith('は') && !FUNC.has(w) && i > 0 && /[でにとてへの]/.test(chars[i - 1].ch)) continue;
        if (/^[\u3400-\u9fff々]+が$/.test(w) && !(j < n && /[なずせれ]/.test(chars[j].ch))) continue;
        // No word starts with a small kana or a long-vowel mark (ちょ|っと).
        if (/^[っゃゅょぁぃぅぇぉゎー]/.test(w)) continue;
        // Kanji の kanji (木の下) reads better as its three words.
        if (/[㐀-鿿々]の[㐀-鿿々]/.test(w)) continue;
        const voicedEnding = /^(で|だ|じゃ|だっ|じゃっ|だら|だり|じゃう)$/.test(w);
        if (/^(せ|せる|せら|せれ)$/.test(w) && !/[あかさたなはまやらわがざだばぱ\u3400-\u9fff]/.test(chars[i - 1].ch) || (/^(せ|させ)$/.test(w) && chars[i + w.length] && chars[i + w.length].ch === 'い')) { /* not causative here */ }
        else if (w === 'ろ' && !/[いきしちにひみりぎじびぴえけせてねへめれげぜでべぺ\u3400-\u9fff]/.test(chars[i - 1].ch)) { /* not an ending here */ }
        else if (AUX.has(w) && st === 1 && !(w === 'よう' && !/[えけせてねへめれげぜでべぺきしちにひみりぎじびぴこ\u3400-\u9fff]/.test(chars[i - 1].ch)) && !(voicedEnding && !/[んい]/.test(chars[i - 1].ch))) {
          relax(i, st, j, 1, here + 0.3, { pos: ['aux'], aux: true });
        }
        const infos = lookup(w);
        if (!infos) continue;
        for (const info0 of infos) {
          if (info0.pos[0] === 'aux' && !info0.entry) continue;
          // A grammar word isn't some verb's stem (せい is "fault", not 急く), except kana verbs.
          if (FUNC.has(w) && info0.verbish && info0.how !== 'exact' && !KANA_VERB.has(info0.form)) continue;
          const afterTe = i > 0 && /[てで]/.test(chars[i - 1].ch);
          if (afterTe && (info0.form === 'いたす' || info0.form === 'もうす')) continue;
          const helper = st === 1 && KANA_AUX.has(info0.form) && (TE_AUX.has(info0.form) ? afterTe : !afterTe);
          const info = helper ? { ...info0, kanjiWord: false } : info0;
          let cost = here + (FUNC.has(w) || PHRASE[w] ? 0.9 : 1);
          if (FUNC.has(w)) { /* particles and the like: never "rare" */ }
          else if (info.entry && !info.common) cost += 0.3;
          if (FUNC.has(w)) { /* */ }
          else if (info.odd) cost += 1;
          else if (info.entry && !info.entry.common && /^[\u3041-\u309f]{2,}$/.test(w)) cost += 0.6;
          // Keep a verb's kana ending on it (行っ|て rather than 行|って).
          if (j < n && /[\u3400-\u9fff々]$/.test(w) && /^[\u3041-\u3096]$/.test(chars[j].ch) && info.how === 'exact' && [...w].length === 1) cost += 0.3;
          // After a noun, a は is the particle (今日|は|いい, not 今日|はい|い).
          if (i > 0 && w.length > 1 && PARTICLE_START.test(w) && !FUNC.has(w) && /[\u3400-\u9fff々\u30a0-\u30ffー]/.test(chars[i - 1].ch)) cost += 1;
          // Right after a verb or an ending, a word in kana is almost always a particle or ending, not
          // a noun (食べました|か, not 食べまし|たか "hawk"; 寒い|です|ね, not 寒い|で|すね "shin").
          if (st === 1 && !FUNC.has(w) && !PHRASE[w] && (!info.verbish || info.kanjiWord) && /^[\u3041-\u309f]+$/.test(w)) cost += 0.7;
          if (info.kanjiWord && !FUNC.has(w) && !PHRASE[w]) cost += 0.5;
          if (info.kanjiWord && !FUNC.has(w) && !PHRASE[w] && GRAMMAR_START.test(w)) cost += 0.4;
          // ...and ends like a particle (鳴門 as なると: なる|と).
          if (info.kanjiWord && !FUNC.has(w) && !PHRASE[w] && /[とにでがをはも]$/.test(w)) cost += 0.5;
          if (info.loan) cost += 2;
          // A verb form in kana that starts like a particle (の|ころ, not のこ|ろ).
          if (info.how !== 'exact' && info.how !== 'stem' && !FUNC.has(w) && !PHRASE[w] && !helper && !KANA_VERB.has(info.form) && /^[\u3041-\u309f]+$/.test(w) && GRAMMAR_START.test(w)) cost += 0.5;
          // A one-kana verb stem other than し, い and the like (に from 似る: 予定|に|なかった).
          if (info.how !== 'exact' && w.length === 1 && /^[\u3041-\u309f]$/.test(w) && info.entry && info.entry.kanji.length > 0 && !info.entry.uk && !KANA_AUX.has(info.form) && !KANA_VERB.has(info.form) && !(i > 0 && /[てで]/.test(chars[i - 1].ch))) cost += 0.8;
          if (info.how === 'exact' && w.length === 1 && /^[\u3041-\u309f]$/.test(w) && !FUNC.has(w) && info.entry && info.entry.kanji.length > 0 && !info.entry.uk) cost += 0.8;
          // 読ん|で|も, not 読ん|でも.
          if (w === 'でも' && i > 0 && /[んい]/.test(chars[i - 1].ch) && st === 1) cost += 0.5;
          // もの|です and もの|で rather than も|のです and も|ので.
          if (['もの', 'こと', 'ところ'].includes(w)) cost -= 0.05;
          // An adjective's stem with its kana (難し|すぎ) over a split inside it.
          if (info.how === 'stem' && /[\u3041-\u309f]$/.test(w)) cost -= 0.15;
          // A question or sentence-ending particle at the end of a sentence.
          if (['か', 'ね', 'よ', 'よね', 'かな', 'わ'].includes(w) && (j === n || PUNCT[chars[j].ch] !== undefined || /[\s.,!?]/.test(chars[j].ch))) cost -= 0.4;
          relax(i, st, j, info.verbish ? 1 : 0, cost, info);
        }
      }
      // An unknown run of katakana is one word; anything else unknown is a single character.
      let j = i + 1;
      if (/[\u30a0-\u30ffー]/.test(c0)) while (j < n && /[\u30a0-\u30ffー]/.test(chars[j].ch)) j++;
      relax(i, st, j, 0, here + 4, { pos: ['unk'] });
    }
  }
  let endSt = best[0][n] <= best[1][n] ? 0 : 1;
  if (best[endSt][n] === Infinity) return null;
  const toks = [];
  for (let j = n, st = endSt; j > 0; ) {
    const { i, st: pst, info } = back[st][j];
    const cs = chars.slice(i, j);
    const s = cs.map((c) => c.ch).join('');
    const known = cs.every((c) => c.rd !== null || !hasKanji(c.ch));
    let rd = known ? cs.map((c) => (c.rd !== null ? c.rd : c.ch)).join('') : null;
    if (rd === null && info.entry) {
      const e = info.entry;
      const k = e.kanji.find((x) => x.text === s);
      const r = e.kana.find((x) => !k || x.appliesToKanji.includes('*') || x.appliesToKanji.includes(s));
      if (k && r) rd = r.text;
    }
    toks.unshift({ s, rd, pos: info.pos, sym: info.pos[0] === 'sym', isAux: !!info.aux, stem: info.how === 'stem', entry: info.entry || null, fixed: info.rd !== undefined });
    j = i;
    st = pst;
  }
  if (opts.raw) return toks;
  // Put inflections back on their word: 食べ|まし|た → 食べました.
  const merged = [];
  for (const t of toks) {
    const prev = merged[merged.length - 1];
    const copula = /^(じゃ|で|だ|だっ|でし|じゃっ)$/.test(t.s);
    const verbPrev = prev && prev.pos && prev.pos.some((p) => /^v(1|5|k|z|r|n|s-)/.test(p) || p === 'adj-i' || p === 'aux' || p === 'aux-v' || p === 'aux-adj');
    const stemTail = prev && prev.stem && /^(さ|そう)$/.test(t.s);
    if (prev && (t.isAux || stemTail) && !prev.sym && !(copula && !verbPrev && !prev.aux)) {
      prev.s += t.s;
      prev.rd = prev.rd === null || t.rd === null ? null : prev.rd + t.rd;
      prev.aux = true;
      continue;
    }
    merged.push({ ...t });
  }
  return merged;
}

/** Romaji for a sentence with or without furigana, or null when a kanji has no known reading. */
function sentenceRomaji(src, dict) {
  const toks = segment(src, dict);
  if (!toks) return null;
  let out = '';
  for (const t of toks) {
    if (t.rd === null) return null;
    let r;
    const prev = toks[toks.indexOf(t) - 1];
    if (t.s === 'は' && PARTICLE_WA.has(t.s) && t.pos.includes('prt') && prev && !prev.sym) r = 'wa';
    else if (t.s === 'へ' && t.pos.includes('prt')) r = 'e';
    else if (t.s === 'を') r = 'o';
    else if (PHRASE_ROM[t.s]) r = PHRASE_ROM[t.s];
    else r = kanaToRomaji(t.rd);
    if (t.sym && /^[「『（]$/.test(t.s)) {
      out += r;
    } else if (t.sym) {
      out = out.replace(/ $/, '') + r + (/[.,!?:;)"]/.test(r) ? ' ' : '');
    } else {
      out += r + ' ';
    }
  }
  out = out.replace(/\s+/g, ' ').replace(/ ([.,!?:;])/g, '$1').trim();
  // Each sentence starts with a capital.
  out = out.replace(/([.!?]["”]? +)([a-z])/g, (m, a, b) => a + b.toUpperCase());
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** Plain text of furigana markup. */
const plainOf = (src) => src.replace(/\[([^|\]]+)\|[^\]]+\]/g, '$1');

module.exports = { kanaToRomaji, parseRuby, segment, sentenceRomaji, plainOf };
