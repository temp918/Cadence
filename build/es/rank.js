// Ranks Spanish dictionary words by how often they're used: wordfreq's Spanish list counts each
// written form (tengo, tiene, tuvo…); each form's frequency goes to the word it belongs to (tener).
'use strict';
const path = require('path');
const { loadFreq } = require('../ja/freq');
const DEFS = require('./defs');

const CACHE = path.join(__dirname, '..', '.cache', 'es');
const LETTERS = /^[a-záéíóúüñ]+$/;
// Kept out of the word decks: letters, and interjections or fillers that wordfreq counts from chat.
// Slurs and the crudest words are left out of a learner's decks too.
const CRUDE = ['puto', 'puta', 'coño', 'joder', 'cabrón', 'pendejo', 'polla', 'verga', 'chingar', 'follar', 'marica', 'maricón', 'gilipollas', 'culero', 'pinche', 'putear', 'mamón', 'zorra', 'hijueputa', 'chingada', 'carajo', 'cojones', 'huevón', 'boludo', 'pajero', 'culiar', 'sudaca', 'negrata'];
const SKIP = new Set([...CRUDE, 'jaja', 'jajaja', 'jajajaja', 'xd', 'ok', 'eh', 'ah', 'oh', 'uh', 'mm', 'ja', 'je', 'ay', 'bla', 'q', 'x', 'k', 'd', 'pq', 'xq', 'tb', 'ke', 'osear', 'disney', 'er', 'ea', 'aprox', 'co', 'page', 'miss', 'mall', 'stock', 'we', 'wey', 'veras', 'ros', ...'bcfghjklmnpqrstvwxzñ']);

// Nouns used only (or almost only) in the plural: kept as they are, with los or las.
const PLURAL_ONLY = new Set(['afueras', 'celos', 'gafas', 'vacaciones', 'tijeras', 'víveres', 'modales', 'ganas', 'alrededores', 'finanzas', 'nupcias', 'jeans', 'anteojos', 'cosquillas', 'añicos', 'enseres', 'prismáticos', 'agujetas', 'creces', 'entrañas', 'expensas', 'albricias', 'exequias']);

// Articles, determiners and possessives are filed under their masculine singular, as dictionaries do.
const MERGE = Object.assign(Object.create(null), {
  notas: 'nota', mas: 'más', veces: 'vez',
  la: 'el', los: 'el', las: 'el', una: 'un', unos: 'un', unas: 'un',
  esta: 'este', estos: 'este', estas: 'este', esa: 'ese', esos: 'ese', esas: 'ese', aquella: 'aquel', aquellos: 'aquel', aquellas: 'aquel',
  sus: 'su', mis: 'mi', tus: 'tu', nuestra: 'nuestro', nuestros: 'nuestro', nuestras: 'nuestro', vuestra: 'vuestro', vuestros: 'vuestro', vuestras: 'vuestro',
  suya: 'suyo', suyos: 'suyo', suyas: 'suyo', mía: 'mío', míos: 'mío', mías: 'mío', tuya: 'tuyo', tuyos: 'tuyo', tuyas: 'tuyo',
  otra: 'otro', otros: 'otro', otras: 'otro', toda: 'todo', todos: 'todo', todas: 'todo', mucha: 'mucho', muchos: 'mucho', muchas: 'mucho',
  poca: 'poco', pocos: 'poco', pocas: 'poco', alguna: 'alguno', algunos: 'alguno', algunas: 'alguno', algún: 'alguno', ninguna: 'ninguno', ningún: 'ninguno',
  tanta: 'tanto', tantos: 'tanto', tantas: 'tanto', misma: 'mismo', mismos: 'mismo', mismas: 'mismo', cierta: 'cierto', ciertos: 'cierto', ciertas: 'cierto',
  varias: 'varios', ambas: 'ambos', cuales: 'cual', quienes: 'quien', cuya: 'cuyo', cuyos: 'cuyo', cuyas: 'cuyo', demasiada: 'demasiado', demasiados: 'demasiado', demasiadas: 'demasiado',
  cuánta: 'cuánto', cuántos: 'cuánto', cuántas: 'cuánto', primera: 'primero', primeros: 'primero', primeras: 'primero', primer: 'primero',
  tercera: 'tercero', tercer: 'tercero', buen: 'bueno', mal: 'malo', gran: 'grande', cualquiera: 'cualquier',
  // Forms two verbs share, given to the one they almost always are.
  pasa: 'pasar', pasas: 'pasar', creo: 'creer', cree: 'creer', crees: 'creer', creen: 'creer', creemos: 'creer', creía: 'creer', creí: 'creer',
});
/** An adjective's other forms: rojo → roja, rojos, rojas; feliz → felices; grande → grandes. */
function genderNumber(a) {
  if (/o$/.test(a)) { const st = a.slice(0, -1); return [st + 'a', st + 'os', st + 'as']; }
  if (/[aeéiíuú]$/.test(a)) return [a + 's'];
  if (/z$/.test(a)) return [a.slice(0, -1) + 'ces'];
  const unacc = a.normalize('NFD').replace(/[\u0300-\u0301]/g, '').normalize('NFC');
  return [a + 'es', unacc + 'es', a + 'a', unacc + 'a', unacc + 'as'];
}

/** Entries that are only a pointer to another word: a spelling variant, an abbreviation. */
const POINTER = /^(?:alternative (?:form|spelling)|alternative letter-case form|obsolete (?:form|spelling)|archaic (?:form|spelling)|abbreviation|initialism|acronym|clipping)\b|\babbreviation of\b/i;
function usable(entries) {
  return (entries || []).filter((e) => !e.rare && !POINTER.test(e.gl[0]));
}

/** rank(dict) → { order: [lemma…] most used first, lemmaOf(form) → lemma or '' , freq } */
function rank(dict) {
  const list = loadFreq(path.join(CACHE, 'large_es.msgpack.gz'));
  const freq = new Map();
  for (const { word, freq: f } of list) if (!freq.has(word)) freq.set(word, f);
  const fq = (w) => freq.get(w) || 0;
  const lemmaOfCache = new Map();
  /** The word a written form belongs to. */
  const lemmaOf = (w) => {
    if (lemmaOfCache.has(w)) return lemmaOfCache.get(w);
    const out = decide(w);
    lemmaOfCache.set(w, out);
    return out;
  };
  const isLemma = (x) => usable(dict.lemmas[x]).length > 0 || Object.hasOwn(DEFS, x);
  const has = (x, pos) => usable(dict.lemmas[x]).some((e) => e.pos === pos);
  function decide(w) {
    if (MERGE[w]) return MERGE[w];
    const own = isLemma(w);
    const targets = (dict.forms[w] || []).filter((t) => t !== w && isLemma(t));
    // A spelling variant counts for the main spelling (vídeo → video, sólo → solo).
    if (!own) {
      const altE = (dict.lemmas[w] || []).find((e) => /^(?:alternative|obsolete|archaic|superseded) (?:form|spelling) of /i.test(e.gl[0]));
      const alt = altE && altE.gl[0].replace(/^.*? of /i, '').replace(/[\s.:,(].*$/, '').toLowerCase();
      if (alt && isLemma(alt)) return alt;
    }
    // A noun or adjective whose plural is common in its own right is that word, even when it's also
    // a verb form (parte, paso, casa); one whose plural is rare is mostly the verb (son → ser).
    const realNoun = own && usable(dict.lemmas[w]).some((e) => (e.pos === 'noun' || e.pos === 'adj') && e.pl && fq(e.pl) >= 0.04 * fq(w));
    // A plural goes to its noun (casas → casa, not casar), even when the plural has an entry of its own
    // for a special sense (datos, clases, jefes), unless it's a word used only in the plural (las afueras).
    if (own && PLURAL_ONLY.has(w)) return w;
    const ownOnlyNoun = own && usable(dict.lemmas[w]).every((e) => e.pos === 'noun');
    let nounOf = (!own || ownOnlyNoun) && targets.find((t) => usable(dict.lemmas[t]).some((e) => e.pos === 'noun' && e.pl === w));
    // …but not a rare noun over a common verb (hemos → haber, not hemo), nor a noun that is itself an
    // adjective's form (nuevas → nuevo, not la nueva “news”).
    if (nounOf && targets.some((t) => t !== nounOf && has(t, 'verb') && fq(nounOf) < 0.02 * fq(t))) nounOf = null;
    if (nounOf && targets.some((t) => t !== nounOf && has(t, 'adj') && genderNumber(t).includes(nounOf) && genderNumber(t).includes(w))) nounOf = null;
    if (nounOf) return nounOf;
    const verbT = targets.filter((t) => has(t, 'verb')).sort((a, b) => fq(b) - fq(a))[0];
    if (verbT && !realNoun && (!own || (fq(verbT) >= 0.05 * fq(w) && !Object.hasOwn(DEFS, w)))) return verbT;
    // An adjective's feminine or plural (mala, buenos) goes to the adjective.
    const adj = targets.find((t) => has(t, 'adj') && genderNumber(t).includes(w));
    // A participle's feminine that is a noun in its own right stays (vista, salida, comida, respuesta).
    const nounFromParticiple = realNoun && adj && /(?:ado|ido|to|cho|so)$/.test(adj);
    if (adj && !nounFromParticiple && fq(adj) >= 0.3 * fq(w)) return adj;
    if (own) return w;
    // Otherwise the form's most used word (casas → casa rather than casar).
    return targets.sort((a, b) => fq(b) - fq(a))[0] || '';
  }
  const score = new Map();
  let n = 0;
  for (const { word, freq: f } of list) {
    if (++n > 120000) break;
    if (!LETTERS.test(word) || SKIP.has(word) || word.length < 1) continue;
    const l = lemmaOf(word);
    if (!l || SKIP.has(l)) continue;
    // A word that's also a name (Chile, Ortega, Rosa) is mostly read as the name: count a quarter.
    score.set(l, (score.get(l) || 0) + (dict.names.has(word) ? f / 4 : f));
  }
  const order = [...score.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w);
  return { order, lemmaOf, freq: fq };
}

module.exports = { rank, usable, CRUDE, PLURAL_ONLY };

if (require.main === module) {
  const dict = require('./dict').load();
  const { order } = rank(dict);
  console.log(order.length, 'words');
  for (const at of [0, 100, 500, 1000, 2000, 3500, 6000, 8500]) console.log(at + 1, order.slice(at, at + 40).join(' '));
}
