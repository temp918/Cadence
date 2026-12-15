// The Spanish folder's guide: a short, plain introduction to how Spanish sounds, is spelled and
// how its sentences work, organised as a set of grammar rules, written for Cadence, plus links to
// fuller free guides. Shown in Study → Spanish → Guide. Every example has a listen button.
'use strict';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SPEAKER = '<svg class="ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
const say = (text) => `<button type="button" class="icon-btn sm speak-btn" data-speak="${esc(text)}" data-speak-lang="es" aria-label="Listen" title="Listen">${SPEAKER}</button>`;

/** An example: Spanish and English, with a listen button. */
const ex = (es, en) => `<div class="g-ex">${say(es)}<div><span class="g-ja" lang="es">${esc(es)}</span><span class="g-en">${esc(en)}</span></div></div>`;
/** Inline Spanish. */
const s = (es) => `<b lang="es">${esc(es)}</b>`;
const table = (head, rows) => `<div class="g-table"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const tip = (html) => `<p class="g-tip">${html}</p>`;
const rule = (n, html) => `<p class="g-rule"><b>Rule ${n}.</b> ${html}</p>`;

const sections = [
  {
    id: 'start', title: 'How to use this folder',
    html: `
<p>This folder is set up for someone starting from zero. Spanish is one of the easiest languages for English speakers: it’s spelled the way it sounds, and thousands of its words look like English ones (<span lang="es">información, posible, importante</span>). The decks are numbered in the order to take them:</p>
<ol>
  <li><b>1 First 1,000 words</b>: the most used words, most used first. These alone cover most of everyday conversation. Read this guide’s first five sections alongside.</li>
  <li><b>2 Beginner sentences</b> and <b>3 Beginner reading</b>: short sentences and texts using those words. Read them aloud, then check the English.</li>
  <li><b>4 Next 2,500 words</b>, then <b>5–6</b> sentences and reading at the next level; <b>7 Next 5,000 words</b>, then the rest of the path. Each word list holds new words only: together they make 8,500.</li>
  <li>The levels follow the Common European Framework (CEFR): A1 beginner, A2 elementary, B1 intermediate, B2 upper-intermediate, C1 advanced.</li>
</ol>
<p>A few minutes every day does more than a long session once a week.</p>
<p>While you study:</p>
<ul>
  <li>Nouns come with <b>el</b> or <b>la</b>, so you learn each one’s gender with it. Verbs say whether they’re regular, stem-changing or irregular, with their yo forms when those aren’t regular.</li>
  <li>Every word has an example sentence, read aloud with the speaker button. The Spanish voice downloads by itself the first time (about 85 MB) and then works offline.</li>
  <li>When you type a Spanish answer, accent marks are optional: <span lang="es">esta</span> is accepted for <span lang="es">está</span>, and <span lang="es">n</span> for <span lang="es">ñ</span>. They still matter in writing, so notice them on the cards.</li>
</ul>`,
  },
  {
    id: 'sounds', title: 'Sounds and spelling',
    html: `
<p>Spanish has five vowels, and each always makes the same short, clean sound, whatever letters are around it.</p>
${table(['Letter', 'Sounds like', 'Example'], [
  ['a', 'the a in <i>father</i>', s('casa') + ' house'],
  ['e', 'the e in <i>bed</i>', s('mesa') + ' table'],
  ['i', 'the ee in <i>see</i>', s('sí') + ' yes'],
  ['o', 'the o in <i>more</i>, without the w at the end', s('todo') + ' all'],
  ['u', 'the oo in <i>food</i>', s('uno') + ' one'],
])}
${rule(1, 'Every letter is said, except <b>h</b>, which is always silent: ' + s('hola') + ' is “ola”, ' + s('hacer') + ' is “acer”.')}
${rule(2, 'A few consonants change with the vowel after them:')}
${table(['Spelling', 'Sound', 'Examples'], [
  ['<b>c</b> + a, o, u', 'k', s('casa, cosa, cuna')],
  ['<b>c</b> + e, i', 's (in Spain, th as in <i>think</i>)', s('cena, cine')],
  ['<b>qu</b> + e, i', 'k (the u is silent)', s('que, quiero')],
  ['<b>z</b>', 's (in Spain, th)', s('zapato, luz')],
  ['<b>g</b> + a, o, u', 'g as in <i>go</i>', s('gato, gusto')],
  ['<b>g</b> + e, i', 'a breathy h, from the throat', s('gente, girar')],
  ['<b>gu</b> + e, i', 'g as in <i>go</i> (the u is silent)', s('guerra, guitarra')],
  ['<b>j</b>', 'a breathy h, from the throat', s('jugar, hijo')],
  ['<b>ll</b> and <b>y</b>', 'y as in <i>yes</i> (in Argentina, sh)', s('llamar, yo')],
  ['<b>ñ</b>', 'ny as in <i>canyon</i>', s('año, español')],
  ['<b>r</b>', 'a single quick tap, like the tt in American <i>butter</i>', s('pero, caro')],
  ['<b>rr</b>, and <b>r</b> at the start of a word', 'a rolled r', s('perro, rojo')],
  ['<b>b</b> and <b>v</b>', 'the same sound: a soft b', s('vaso, beber')],
  ['<b>d</b> between vowels', 'soft, close to the th in <i>this</i>', s('nada, todo')],
])}
${ex('El perro de mi hijo come en la cocina.', 'My son’s dog eats in the kitchen.')}
${tip('Keep the vowels short and pure. English speakers tend to glide them (“may-sah” for <span lang="es">mesa</span>); Spanish doesn’t.')}`,
  },
  {
    id: 'stress', title: 'Stress and accent marks',
    html: `
<p>Every Spanish word has one syllable said a little louder. Two simple rules tell you which, and the written accent mark (<b>´</b>) shows the exceptions. Once you know them, you can say any word you read.</p>
${rule(3, 'A word ending in a <b>vowel</b>, <b>n</b> or <b>s</b> is stressed on the second-to-last syllable: ' + s('CA-sa, HA-blan, LI-bros') + '.')}
${rule(4, 'A word ending in any other consonant is stressed on the last syllable: ' + s('ha-BLAR, ciu-DAD, es-pa-ÑOL') + '.')}
${rule(5, 'An accent mark overrides both rules: the marked syllable is the stressed one. ' + s('ca-FÉ, MÉ-di-co, a-de-MÁS, ár-bol') + '.')}
<p>The accent also tells apart words that are spelled alike:</p>
${table(['Without', 'With'], [
  [s('el') + ' the', s('él') + ' he'],
  [s('tu') + ' your', s('tú') + ' you'],
  [s('mi') + ' my', s('mí') + ' me (after a preposition)'],
  [s('si') + ' if', s('sí') + ' yes'],
  [s('se') + ' himself, herself…', s('sé') + ' I know'],
  [s('que') + ' that', s('qué') + ' what?'],
  [s('como') + ' like, as', s('cómo') + ' how?'],
  [s('donde') + ' where (in a statement)', s('dónde') + ' where?'],
])}
${tip('Question words always carry an accent: <span lang="es">qué, quién, cuál, cómo, dónde, cuándo, cuánto, por qué</span>.')}`,
  },
  {
    id: 'nouns', title: 'Nouns, gender and articles',
    html: `
${rule(6, 'Every noun is either masculine or feminine, and the words around it (articles, adjectives) match it. Learn each noun with its article.')}
${table(['', 'Masculine', 'Feminine'], [
  ['the (one)', s('el libro'), s('la mesa')],
  ['the (more than one)', s('los libros'), s('las mesas')],
  ['a, an', s('un libro'), s('una mesa')],
  ['some', s('unos libros'), s('unas mesas')],
])}
${rule(7, 'Most nouns ending in <b>-o</b> are masculine and most ending in <b>-a</b> are feminine. Nouns ending in <b>-ción, -sión, -dad, -tad, -tud</b> are feminine (' + s('la canción, la ciudad') + '); those ending in <b>-ma</b> from Greek are often masculine (' + s('el problema, el idioma, el mapa') + '). Some common exceptions: ' + s('el día, la mano, la foto, la radio') + '.')}
${rule(8, 'Plurals: add <b>-s</b> after a vowel (' + s('casa → casas') + '), <b>-es</b> after a consonant (' + s('ciudad → ciudades') + '). A final z becomes c: ' + s('luz → luces') + '.')}
${rule(9, '<b>a + el = al</b> and <b>de + el = del</b>; these are the only two contractions. ' + s('Voy al cine. Vengo del trabajo.'))}
${rule(10, 'A feminine noun that starts with a stressed a takes <b>el</b> in the singular, to keep the two a sounds apart, but stays feminine: ' + s('el agua fría, las aguas') + '.')}
${ex('La ciudad tiene un parque muy bonito.', 'The city has a very pretty park.')}
${tip('Spanish uses the article more than English: with things in general (<span lang="es">Me gusta el café</span>, I like coffee), with titles (<span lang="es">la señora García</span>) and with days (<span lang="es">el lunes</span>, on Monday).')}`,
  },
  {
    id: 'adjectives', title: 'Adjectives',
    html: `
${rule(11, 'Adjectives match their noun in gender and number: ' + s('el coche rojo, la casa roja, los coches rojos, las casas rojas') + '. Adjectives ending in -e or a consonant only change for the plural: ' + s('un chico feliz, unas chicas felices') + '.')}
${rule(12, 'Most adjectives go <b>after</b> the noun: ' + s('una idea interesante') + '. Numbers, quantities and possessives go before: ' + s('dos perros, mucho tiempo, mi casa') + '.')}
${rule(13, 'A few common adjectives shorten before a masculine singular noun: ' + s('bueno → un buen día, malo → un mal día, primero → el primer año, grande → una gran ciudad') + ' (great, before any singular noun).')}
${rule(14, 'Comparing: <b>más … que</b> (more … than), <b>menos … que</b> (less … than), <b>tan … como</b> (as … as). Irregular: ' + s('mejor') + ' better, ' + s('peor') + ' worse, ' + s('mayor') + ' older, ' + s('menor') + ' younger.')}
${ex('Mi hermana es más alta que yo.', 'My sister is taller than me.')}
${ex('Este libro es tan bueno como el otro.', 'This book is as good as the other one.')}`,
  },
  {
    id: 'pronouns', title: 'Who: subject pronouns and “you”',
    html: `
${table(['', 'Singular', 'Plural'], [
  ['I / we', s('yo'), s('nosotros') + ' (' + s('nosotras') + ', all female)'],
  ['you (friends, family)', s('tú'), s('vosotros') + ' (Spain only); ' + s('ustedes') + ' elsewhere'],
  ['you (polite)', s('usted'), s('ustedes')],
  ['he, she', s('él, ella'), s('ellos, ellas')],
])}
${rule(15, 'Use <b>tú</b> with friends, family, children and people your age; <b>usted</b> with strangers, older people and at work. Usted takes the same verb form as él/ella: ' + s('¿Cómo está usted?') + '.')}
${rule(16, 'The verb ending already shows who is doing it, so the pronoun is usually left out: ' + s('Hablo español') + ' (I speak Spanish). Use it for emphasis or contrast: ' + s('Yo hablo español, él no') + '.')}
${tip('In Argentina, Uruguay and parts of Central America people say <span lang="es">vos</span> instead of tú, with its own verb forms (<span lang="es">vos tenés</span>). You’ll understand it easily once you know tú.')}`,
  },
  {
    id: 'present', title: 'Verbs in the present',
    html: `
<p>Verbs are listed by their infinitive, which ends in <b>-ar</b>, <b>-er</b> or <b>-ir</b>. To use one, take off the ending and add the ending for the person.</p>
${rule(17, 'The regular present:')}
${table(['', 'hablar (speak)', 'comer (eat)', 'vivir (live)'], [
  ['yo', 'habl<b>o</b>', 'com<b>o</b>', 'viv<b>o</b>'],
  ['tú', 'habl<b>as</b>', 'com<b>es</b>', 'viv<b>es</b>'],
  ['él, ella, usted', 'habl<b>a</b>', 'com<b>e</b>', 'viv<b>e</b>'],
  ['nosotros', 'habl<b>amos</b>', 'com<b>emos</b>', 'viv<b>imos</b>'],
  ['vosotros', 'habl<b>áis</b>', 'com<b>éis</b>', 'viv<b>ís</b>'],
  ['ellos, ustedes', 'habl<b>an</b>', 'com<b>en</b>', 'viv<b>en</b>'],
])}
${rule(18, 'The present also covers “I am doing” and the near future: ' + s('Como ahora') + ' (I’m eating now), ' + s('Mañana trabajo') + ' (I’m working tomorrow). For something happening right this moment you can also say ' + s('estoy comiendo') + '.')}
${rule(19, 'The most used verbs are irregular. Learn these first:')}
${table(['', 'ser (be)', 'estar (be)', 'tener (have)', 'ir (go)', 'hacer (do)'], [
  ['yo', 'soy', 'estoy', 'tengo', 'voy', 'hago'],
  ['tú', 'eres', 'estás', 'tienes', 'vas', 'haces'],
  ['él, ella, usted', 'es', 'está', 'tiene', 'va', 'hace'],
  ['nosotros', 'somos', 'estamos', 'tenemos', 'vamos', 'hacemos'],
  ['ellos, ustedes', 'son', 'están', 'tienen', 'van', 'hacen'],
])}
${ex('Vivo en una casa pequeña y trabajo en el centro.', 'I live in a small house and I work downtown.')}`,
  },
  {
    id: 'serestar', title: 'Ser, estar and hay',
    html: `
<p>Spanish has two verbs for “to be”. The difference is simple in most cases:</p>
${rule(20, '<b>Ser</b> says what something <i>is</i>: identity, origin, job, what it’s like by nature, time and dates. ' + s('Soy Ana. Es de México. Es médica. Son las tres.'))}
${rule(21, '<b>Estar</b> says <i>where</i> something is and <i>how</i> it is right now: location, feelings, states, and -ando/-iendo forms. ' + s('Estoy en casa. Está cansada. La sopa está fría. Estamos comiendo.'))}
${rule(22, 'The same adjective can change meaning: ' + s('Es aburrido') + ' (he’s boring) / ' + s('Está aburrido') + ' (he’s bored); ' + s('Es listo') + ' (he’s clever) / ' + s('Está listo') + ' (he’s ready).')}
${rule(23, '<b>Hay</b> (from haber) means “there is” and “there are”, and never changes: ' + s('Hay un problema. Hay muchas personas.') + ' Use it to say something exists; use estar for where a specific thing is: ' + s('El banco está en la plaza.'))}
${ex('Mi madre es profesora, pero hoy está en casa porque está enferma.', 'My mother is a teacher, but today she’s at home because she’s ill.')}`,
  },
  {
    id: 'stemchange', title: 'Stem-changing and yo-irregular verbs',
    html: `
${rule(24, 'Many verbs change the vowel of their stem when it’s stressed: in every present form except nosotros and vosotros. There are three patterns:')}
${table(['Change', 'Example', 'Forms'], [
  ['e → ie', 'querer (want)', 'qu<b>ie</b>ro, qu<b>ie</b>res, qu<b>ie</b>re, queremos, qu<b>ie</b>ren'],
  ['o → ue', 'poder (can)', 'p<b>ue</b>do, p<b>ue</b>des, p<b>ue</b>de, podemos, p<b>ue</b>den'],
  ['e → i', 'pedir (ask for)', 'p<b>i</b>do, p<b>i</b>des, p<b>i</b>de, pedimos, p<b>i</b>den'],
])}
<p>Others like them: <span lang="es">pensar, empezar, sentir, preferir (ie); dormir, volver, encontrar, contar (ue); seguir, repetir, servir (i)</span>. Jugar changes u → ue: <span lang="es">juego</span>.</p>
${rule(25, 'Some verbs are irregular only in the yo form: ' + s('hacer → hago, poner → pongo, salir → salgo, traer → traigo, saber → sé, conocer → conozco, ver → veo, dar → doy') + '. Tener, venir and decir are both: ' + s('tengo, tienes; vengo, vienes; digo, dices') + '.')}
${tip('Each verb card says whether the verb is regular, stem-changing or irregular, and gives its yo forms (present and past) when they aren’t the regular ones. A “spelling” note means only the spelling changes to keep the sound: <span lang="es">buscar → busqué</span>.')}`,
  },
  {
    id: 'sentences', title: 'Questions, “no” and word order',
    html: `
${rule(26, 'Questions and exclamations are marked at both ends: <b>¿…?</b> and <b>¡…!</b> The opening mark goes where the question starts: ' + s('Y tú, ¿qué quieres?'))}
${rule(27, 'A yes/no question is often the statement said with a rising voice: ' + s('¿Tienes hambre?') + '. You can also put the subject after the verb: ' + s('¿Viene tu hermano?'))}
${rule(28, 'To say no, put <b>no</b> right before the verb (and before any object pronoun): ' + s('No hablo francés. No lo sé.'))}
${rule(29, 'Negative words need no before the verb when they come after it; this double negative is correct: ' + s('No veo nada') + ' (I don’t see anything), ' + s('No viene nadie') + ', ' + s('No voy nunca') + '. Before the verb, no isn’t used: ' + s('Nadie viene. Nunca voy.'))}
${rule(30, 'Word order is usually subject–verb–object, as in English, but freer: the most important information often goes at the end.')}
${ex('¿Dónde está la estación? No lo sé, no soy de aquí.', 'Where is the station? I don’t know, I’m not from here.')}`,
  },
  {
    id: 'objects', title: 'Object pronouns and gustar',
    html: `
${table(['', 'Direct (it, him…)', 'Indirect (to him…)', 'Reflexive (himself…)'], [
  ['me', s('me'), s('me'), s('me')],
  ['you (tú)', s('te'), s('te'), s('te')],
  ['him, her, it, you (usted)', s('lo, la'), s('le'), s('se')],
  ['us', s('nos'), s('nos'), s('nos')],
  ['them, you (ustedes)', s('los, las'), s('les'), s('se')],
])}
${rule(31, 'Object pronouns go <b>before</b> a conjugated verb: ' + s('Lo veo') + ' (I see it). With an infinitive, -ando form or a positive command they can be attached to its end: ' + s('Voy a verlo. Estoy leyéndolo. ¡Dímelo!'))}
${rule(32, 'With two pronouns, the indirect one comes first, and le/les becomes <b>se</b> before lo/la/los/las: ' + s('Se lo doy') + ' (I give it to him), never “le lo”.')}
${rule(33, '<b>Gustar</b> works backwards from English: the thing you like is the subject, and you are the indirect object. ' + s('Me gusta el café') + ' (coffee pleases me); ' + s('Me gustan los perros') + ' (plural thing, plural verb). Verbs like it: ' + s('encantar, interesar, doler, faltar, parecer, importar') + '.')}
${rule(34, 'A person who is the direct object gets <b>a</b> in front: ' + s('Veo a María') + ' but ' + s('Veo la casa') + '.')}
${ex('A mi hermano le encantan los libros, así que se los regalo.', 'My brother loves books, so I give them to him as presents.')}`,
  },
  {
    id: 'reflexive', title: 'Reflexive verbs and se',
    html: `
${rule(35, 'A verb listed with <b>-se</b> is reflexive: the person does it to themselves, and it takes me, te, se, nos, os, se. ' + s('levantarse') + ' (get up): ' + s('me levanto, te levantas, se levanta') + '. Others: ' + s('llamarse, lavarse, sentarse, acostarse, ducharse, vestirse') + '.')}
${rule(36, 'Some verbs change meaning with se: ' + s('ir') + ' (go) / ' + s('irse') + ' (leave); ' + s('dormir') + ' (sleep) / ' + s('dormirse') + ' (fall asleep); ' + s('quedar') + ' (meet, be left) / ' + s('quedarse') + ' (stay).')}
${rule(37, '<b>Se</b> also makes general statements, like English “one”, “you” or the passive: ' + s('Aquí se habla español') + ' (Spanish is spoken here), ' + s('¿Cómo se dice…?') + ' (How do you say…?).')}
${ex('Me llamo Pablo. Me levanto a las siete y me ducho.', 'My name is Pablo. I get up at seven and take a shower.')}`,
  },
  {
    id: 'past', title: 'The past: preterite and imperfect',
    html: `
<p>Spanish has two simple past tenses, and choosing between them is about how you see the action.</p>
${rule(38, 'The <b>preterite</b> is for finished events, counted or at a point in time: what happened. ' + s('Ayer comí con Ana. Viví tres años en Lima.'))}
${rule(39, 'The <b>imperfect</b> is for background, habits and how things were: what was going on, what used to happen. ' + s('De niño vivía en Lima. Llovía y hacía frío.'))}
${rule(40, 'Together: the imperfect sets the scene, the preterite moves the story. ' + s('Leía cuando sonó el teléfono') + ' (I was reading when the phone rang).')}
${table(['', 'hablar: preterite', 'imperfect', 'comer/vivir: preterite', 'imperfect'], [
  ['yo', 'habl<b>é</b>', 'habl<b>aba</b>', 'com<b>í</b>', 'com<b>ía</b>'],
  ['tú', 'habl<b>aste</b>', 'habl<b>abas</b>', 'com<b>iste</b>', 'com<b>ías</b>'],
  ['él, ella, usted', 'habl<b>ó</b>', 'habl<b>aba</b>', 'com<b>ió</b>', 'com<b>ía</b>'],
  ['nosotros', 'habl<b>amos</b>', 'habl<b>ábamos</b>', 'com<b>imos</b>', 'com<b>íamos</b>'],
  ['ellos, ustedes', 'habl<b>aron</b>', 'habl<b>aban</b>', 'com<b>ieron</b>', 'com<b>ían</b>'],
])}
${rule(41, 'Common irregular preterites: ' + s('ser/ir → fui, fue, fueron; tener → tuve; estar → estuve; hacer → hice, hizo; poder → pude; poner → puse; decir → dije; venir → vine; querer → quise; saber → supe; dar → di') + '. Only three verbs are irregular in the imperfect: ' + s('ser → era, ir → iba, ver → veía') + '.')}
${rule(42, 'The <b>present perfect</b> (' + s('he comido') + ', I have eaten) is <b>haber</b> + a participle (-ado, -ido): ' + s('he, has, ha, hemos, han') + '. It’s used for recent events and experiences, more in Spain than in Latin America. Irregular participles: ' + s('hecho, dicho, visto, escrito, puesto, vuelto, abierto, roto, muerto') + '.')}
${ex('Cuando era pequeño, iba a la playa todos los veranos. Un año, conocí a mi mejor amigo allí.', 'When I was little, I went to the beach every summer. One year, I met my best friend there.')}`,
  },
  {
    id: 'future', title: 'The future and “would”',
    html: `
${rule(43, 'The easiest future is <b>ir a</b> + infinitive, like “going to”: ' + s('Voy a estudiar. Va a llover.'))}
${rule(44, 'The simple future adds endings to the whole infinitive, the same for all three groups: <b>-é, -ás, -á, -emos, -án</b>. ' + s('hablaré, comerás, vivirá') + '. It also guesses about the present: ' + s('¿Dónde estará?') + ' (Where can he be?)')}
${rule(45, 'The conditional (would) uses the same stems with <b>-ía, -ías, -ía, -íamos, -ían</b>: ' + s('hablaría, comería') + '. Polite requests: ' + s('¿Podría ayudarme?'))}
${rule(46, 'A few verbs shorten their stem in both: ' + s('tener → tendré, poder → podré, hacer → haré, decir → diré, salir → saldré, venir → vendré, poner → pondré, saber → sabré, querer → querré') + '.')}
${ex('Mañana voy a ver a mis padres. Te llamaré después.', 'Tomorrow I’m going to see my parents. I’ll call you afterwards.')}`,
  },
  {
    id: 'subjunctive', title: 'The subjunctive: wishes, doubts and feelings',
    html: `
<p>The subjunctive is a second set of verb forms for things that aren’t stated as facts: what someone wants, hopes, doubts or feels about something. You’ll meet it from the intermediate decks on; recognise it first, then use it.</p>
${rule(47, 'Forming the present subjunctive: take the yo form, drop the -o and swap the vowel: -ar verbs take <b>-e</b>, -er and -ir verbs take <b>-a</b>. ' + s('hablo → hable, como → coma, tengo → tenga, hago → haga') + '. Irregular: ' + s('ser → sea, ir → vaya, estar → esté, saber → sepa, dar → dé, haber → haya') + '.')}
${rule(48, 'It’s used after <b>que</b> when the first part expresses a wish, a request, a feeling, a doubt, or that something is necessary, and the subject changes: ' + s('Quiero que vengas') + ' (I want you to come), ' + s('Me alegro de que estés aquí') + ', ' + s('No creo que sea verdad') + ', ' + s('Es importante que lo sepas') + '.')}
${rule(49, 'Also after ' + s('para que') + ' (so that), ' + s('ojalá') + ' (I hope), and after ' + s('cuando') + ' for the future: ' + s('Cuando llegues, llámame') + ' (When you arrive, call me).')}
${ex('Ojalá que haga buen tiempo mañana.', 'I hope the weather is good tomorrow.')}`,
  },
  {
    id: 'commands', title: 'Telling someone to do something',
    html: `
${rule(50, 'A positive <b>tú</b> command is the él/ella present form: ' + s('¡Habla! ¡Come! ¡Escribe!') + '. Irregular: ' + s('di, haz, ve, pon, sal, sé, ten, ven') + '.')}
${rule(51, 'Negative commands and all <b>usted/ustedes</b> commands use the subjunctive: ' + s('¡No hables! ¡Hable usted! ¡No lo toquen!'))}
${rule(52, 'Pronouns attach to the end of a positive command and go before a negative one: ' + s('Dímelo. No me lo digas.'))}
${tip('Softer requests are more common in conversation: <span lang="es">¿Me pasas la sal?</span> (Can you pass me the salt?), <span lang="es">¿Podrías…?</span>')}`,
  },
  {
    id: 'porpara', title: 'Por and para, and other small words',
    html: `
${rule(53, '<b>Para</b> points forward to a goal: purpose, destination, recipient, deadline, opinion. ' + s('Estudio para aprender. Salgo para Madrid. Es para ti. Para mañana. Para mí, es fácil.'))}
${rule(54, '<b>Por</b> looks at the cause or the way: reason, exchange, means, through a place, duration, per. ' + s('Gracias por todo. Lo compré por diez euros. Hablamos por teléfono. Paseo por el parque. Dos veces por semana.'))}
${rule(55, 'Prepositions are followed by an infinitive, not an -ando form: ' + s('antes de salir') + ' (before leaving), ' + s('sin decir nada') + ' (without saying anything).')}
${rule(56, 'Useful pairs: ' + s('saber') + ' (know a fact, know how) / ' + s('conocer') + ' (know a person or place); ' + s('pedir') + ' (ask for) / ' + s('preguntar') + ' (ask a question); ' + s('llevar') + ' (take, carry) / ' + s('traer') + ' (bring).')}
${ex('Trabajo por la mañana para tener las tardes libres.', 'I work in the morning so as to have my afternoons free.')}`,
  },
  {
    id: 'tips', title: 'Tips for learning',
    html: `
<ul>
  <li><b>Say everything out loud.</b> Spanish spelling tells you the sound, so reading aloud trains your ear and your mouth together. Use the speaker button and repeat after it.</li>
  <li><b>Learn nouns with el or la</b>, and verbs with their yo form if they’re irregular. Getting these right from the start saves relearning later.</li>
  <li><b>Use the cognates.</b> Many English words ending in -tion, -ty, -ous, -al are the same in Spanish: -ción, -dad, -oso, -al (<span lang="es">nación, ciudad, famoso, natural</span>). Watch for false friends: <span lang="es">embarazada</span> means pregnant, <span lang="es">librería</span> is a bookshop, <span lang="es">actual</span> means current.</li>
  <li><b>Don’t wait for the subjunctive.</b> With the present, the preterite, ir a and the words in deck 1 you can already say most of what you need.</li>
  <li><b>Listen a lot.</b> Easy videos and podcasts made for learners (linked below) build understanding faster than grammar alone.</li>
  <li><b>Use the scratchpad</b> on each deck for memory tricks and your own example sentences.</li>
</ul>`,
  },
];

const links = [
  { title: 'SpanishDict Grammar Guide', url: 'https://www.spanishdict.com/guide', by: 'SpanishDict', about: 'Clear articles on every grammar point, from articles to the subjunctive, with examples and quizzes.' },
  { title: 'Verb conjugations', url: 'https://www.spanishdict.com/conjugation', by: 'SpanishDict', about: 'Every form of any Spanish verb, in every tense, with the irregular ones highlighted.' },
  { title: 'Spanish grammar lessons', url: 'https://studyspanish.com/grammar', by: 'StudySpanish.com', about: 'A long-standing, structured course of short grammar lessons with practice.' },
  { title: 'Spanish grammar', url: 'https://spanish.kwiziq.com/revision/grammar', by: 'Kwiziq', about: 'Grammar notes organised by CEFR level (A1 to C1), the same levels as these decks.' },
  { title: 'Complete Spanish', url: 'https://www.languagetransfer.org/complete-spanish', by: 'Language Transfer', about: 'A free audio course that builds sentences step by step by thinking them through: a very good start for speaking.' },
  { title: 'Dreaming Spanish', url: 'https://www.dreamingspanish.com/', by: 'Dreaming Spanish', about: 'Thousands of videos in easy, natural Spanish sorted by level, many free: listening practice from the first week.' },
  { title: 'Coffee Break Spanish', url: 'https://coffeebreaklanguages.com/coffeebreakspanish/', by: 'Coffee Break Languages', about: 'A free podcast course for beginners, lesson by lesson.' },
  { title: 'Spanish', url: 'https://en.wikibooks.org/wiki/Spanish', by: 'Wikibooks', about: 'An open textbook with lessons, grammar notes and tables.' },
  { title: 'Diccionario de la lengua española', url: 'https://dle.rae.es/', by: 'Real Academia Española', about: 'The official Spanish dictionary, in Spanish: for when you’re ready to look words up in Spanish itself.' },
  { title: 'Spanish teaching resources', url: 'https://cvc.cervantes.es/ensenanza/', by: 'Centro Virtual Cervantes', about: 'The Instituto Cervantes’ free resources for learners and teachers.' },
  { title: 'DELE exams', url: 'https://examenes.cervantes.es/en/dele/what-is', by: 'Instituto Cervantes', about: 'The official Spanish exams, A1 to C2: what each level means, with sample tests.' },
  { title: 'Tatoeba', url: 'https://tatoeba.org/', by: 'Tatoeba and its contributors', about: 'The collection of translated sentences the sentence decks come from. Search any word to see it used.' },
  { title: 'Spanish in Wiktionary', url: 'https://kaikki.org/dictionary/Spanish/', by: 'kaikki.org, from Wiktionary', about: 'The dictionary data behind the word decks’ meanings, genders and verb forms.' },
  { title: 'wordfreq', url: 'https://github.com/rspeer/wordfreq', by: 'Robyn Speer', about: 'The word frequencies used to put the words in order.' },
];

module.exports = {
  title: 'A short guide to Spanish',
  subtitle: 'How Spanish sounds and how its sentences work: 56 rules in plain words',
  intro: '<p>This is a quick map of the language, organised as numbered rules: enough to make sense of the cards and sentences in this folder. Every example has the English under it and a listen button. Fuller guides, all free, are linked at the end.</p>',
  sections,
  links,
};
