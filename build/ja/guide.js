// The Japanese folder's guide: a short, plain introduction to how Japanese is written and how its
// sentences work, written for Cadence, plus links to fuller free guides. Shown in Study → Japanese →
// Guide. Examples use furigana markup ([漢字|かん|じ]) and come with English and a listen button.
'use strict';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Furigana markup → HTML ruby (the same rules as the app's ruby_html). */
function ruby(rb) {
  return rb.replace(/\[([^\]|]+)((?:\|[^\]|]*)+)\]|([^[]+)/g, (m, base, reads, plain) => {
    if (plain) return esc(plain);
    const rs = reads.slice(1).split('|');
    const chars = [...base];
    if (rs.length > 1 && rs.length === chars.length) return '<ruby>' + chars.map((c, i) => `${esc(c)}<rt>${esc(rs[i])}</rt>`).join('') + '</ruby>';
    return `<ruby>${esc(base)}<rt>${esc(rs.join(''))}</rt></ruby>`;
  });
}
const plain = (rb) => rb.replace(/\[([^\]|]+)(?:\|[^\]]*)?\]/g, '$1');
const SPEAKER = '<svg class="ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
const say = (text) => `<button type="button" class="icon-btn sm speak-btn" data-speak="${esc(text)}" data-speak-lang="ja" aria-label="Listen" title="Listen">${SPEAKER}</button>`;

/** An example: Japanese (with furigana) and English. (The second argument, a spelling in Latin
 * letters, is kept in the source as a note but not shown: the folder teaches from kana.) */
const ex = (rb, rom, en) => `<div class="g-ex">${say(plain(rb))}<div><span class="g-ja" lang="ja">${ruby(rb)}</span><span class="g-en">${esc(en)}</span></div></div>`;
/** Inline Japanese, with its sound in Latin letters (used only in the kana chart). */
const j = (rb, rom) => `<span lang="ja">${ruby(rb)}</span>${rom ? ` <i class="g-rom">${esc(rom)}</i>` : ''}`;
const table = (head, rows) => `<div class="g-table"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const tip = (html) => `<p class="g-tip">${html}</p>`;

const sections = [
  {
    id: 'start', title: 'How to use this folder',
    html: `
<p>This folder is set up for someone starting from zero. Japanese looks hard because of its writing, but its grammar is regular and its sounds are simple. The decks are numbered in the order to take them:</p>
<ol>
  <li><b>1 Hiragana</b> and <b>2 Katakana</b>: the two sound alphabets. Start here; everything else is written with them. Most people know them in one to two weeks. Read this guide’s first four sections alongside.</li>
  <li><b>3 Kanji</b>: all 2,136 daily-use (jōyō) kanji, in the order Japanese children learn them at school. Start once you know the kana and keep going a few a day, at your own pace, next to the other decks. Each shows its meaning, its readings and a common word that uses it. In Learn you first pick its meaning, then write it by hand.</li>
  <li><b>4 First 1,000 words</b>: the most common words, most common first. Each shows its reading in hiragana over any kanji.</li>
  <li><b>5 Beginner sentences</b> and <b>6 Beginner reading</b>: short sentences and texts using those words. Read them aloud, then check the English.</li>
  <li>Then the same three steps again at each level: 2,500 words, 5,000, 10,000 (each bigger list includes the smaller one), with sentences and reading to match. The levels follow the Japanese Language Proficiency Test, from N5 (beginner) up.</li>
</ol>
<p>Don’t rush past a step: a few minutes every day does more than a long session once a week.</p>
<p>While you study:</p>
<ul>
  <li>Words show their reading in small kana over any kanji (this is called <i>furigana</i>).</li>
  <li>The speaker reads a card aloud. The first time, Cadence downloads a free Japanese voice (about 75 MB).</li>
  <li>In <b>Learn</b>, a new card starts as multiple choice. Once you know it, Learn shows you its meaning and you <b>write</b> it by hand on the pad: traced over a faint outline at first, then from memory. Each stroke is checked for shape, direction and order; after three tries the stroke is shown to you and the card comes back later. Learn options → Questions → <b>Writing</b> makes every question a writing question. You can turn the checking off in Settings and judge your own writing.</li>
  <li>When you type a Japanese answer you can use a Japanese keyboard, or type its sounds (“taberu” for <span lang="ja">たべる</span>).</li>
</ul>`,
  },
  {
    id: 'writing', title: 'The writing system',
    html: `
<p>Japanese mixes three scripts in the same sentence:</p>
${table(['Script', 'What it is', 'Used for'], [
  ['Hiragana ' + j('ひらがな'), '46 rounded signs, one per syllable', 'grammar (endings, particles), and words with no common kanji'],
  ['Katakana ' + j('カタカナ'), '46 angular signs for the same sounds', 'words from other languages, names, sound effects, emphasis'],
  ['Kanji ' + j('[漢字|かん|じ]'), 'characters from Chinese, each with a meaning', 'the main part of most words: nouns, and the stems of verbs and adjectives'],
])}
${ex('[私|わたし]はコーヒーを[飲|の]みます。', 'Watashi wa koohii o nomimasu.', 'I drink coffee.')}
<p>Here <span lang="ja">私</span> and <span lang="ja">飲</span> are kanji, <span lang="ja">コーヒー</span> (coffee, from English) is katakana, and the rest is hiragana.</p>
<ul>
  <li>There are <b>no spaces</b> between words. The change from kanji to hiragana shows you where words end.</li>
  <li>The full stop is <span lang="ja">。</span> and the comma <span lang="ja">、</span>. Questions often end in <span lang="ja">か。</span> rather than a question mark.</li>
  <li>Text runs left to right in rows, like English, or top to bottom in columns starting on the right (books, newspapers).</li>
  <li>A kanji usually has two kinds of reading: a Japanese one (<i>kun’yomi</i>), used when it stands alone, and one borrowed from Chinese (<i>on’yomi</i>), used in compounds. <span lang="ja">${ruby('[山|やま]')}</span> is “yama” (mountain) but <span lang="ja">${ruby('[富|ふ][士|じ][山|さん]')}</span> is Fuji-“san”. Learn readings in words, not one character at a time.</li>
  <li>About 2,000 kanji are in everyday use (the <i>jōyō</i> list). You don’t learn them first: you meet them in the words you learn.</li>
</ul>`,
  },
  {
    id: 'sounds', title: 'Sounds',
    html: `
<p>Japanese has five vowels, always said the same way: <b>a</b> as in “father”, <b>i</b> as in “machine”, <b>e</b> as in “bed”, <b>o</b> as in “go” (but short), <b>u</b> as in “food” with the lips relaxed. Every syllable is a vowel alone or a consonant plus a vowel, plus the one consonant that stands alone, <span lang="ja">ん</span> (n).</p>
${table(['', 'a', 'i', 'u', 'e', 'o'], [
  ['', j('あ', 'a'), j('い', 'i'), j('う', 'u'), j('え', 'e'), j('お', 'o')],
  ['k', j('か', 'ka'), j('き', 'ki'), j('く', 'ku'), j('け', 'ke'), j('こ', 'ko')],
  ['s', j('さ', 'sa'), j('し', 'shi'), j('す', 'su'), j('せ', 'se'), j('そ', 'so')],
  ['t', j('た', 'ta'), j('ち', 'chi'), j('つ', 'tsu'), j('て', 'te'), j('と', 'to')],
  ['n', j('な', 'na'), j('に', 'ni'), j('ぬ', 'nu'), j('ね', 'ne'), j('の', 'no')],
  ['h', j('は', 'ha'), j('ひ', 'hi'), j('ふ', 'fu'), j('へ', 'he'), j('ほ', 'ho')],
  ['m', j('ま', 'ma'), j('み', 'mi'), j('む', 'mu'), j('め', 'me'), j('も', 'mo')],
  ['y', j('や', 'ya'), '', j('ゆ', 'yu'), '', j('よ', 'yo')],
  ['r', j('ら', 'ra'), j('り', 'ri'), j('る', 'ru'), j('れ', 're'), j('ろ', 'ro')],
  ['w', j('わ', 'wa'), '', '', '', j('を', 'o')],
  ['', j('ん', 'n'), '', '', '', ''],
])}
<p>Small marks change a sound:</p>
<ul>
  <li><b>Two dots</b> ( ゛) make it voiced: <span lang="ja">か→が</span> ka→ga, <span lang="ja">さ→ざ</span> sa→za, <span lang="ja">た→だ</span> ta→da, <span lang="ja">は→ば</span> ha→ba. <b>A circle</b> ( ゜) turns h into p: <span lang="ja">は→ぱ</span> pa.</li>
  <li><b>Small ゃ ゅ ょ</b> after an i-syllable blend with it: <span lang="ja">き+ゃ = きゃ</span> kya, <span lang="ja">し+ょ = しょ</span> sho, <span lang="ja">ち+ゅ = ちゅ</span> chu.</li>
  <li><b>Small っ</b> doubles the next consonant, a tiny pause: <span lang="ja">${ruby('きって')}</span> kitte (stamp) against <span lang="ja">きて</span> kite (come).</li>
  <li><b>Long vowels</b> are held for twice as long, and the length changes the word: <span lang="ja">${ruby('おばさん')}</span> obasan (aunt), <span lang="ja">${ruby('おばあさん')}</span> obaasan (grandmother). In hiragana a long vowel is written with a second vowel (often う after o: <span lang="ja">${ruby('[東|とう][京|きょう]')}</span> toukyou); in katakana with a dash, <span lang="ja">ー</span>: <span lang="ja">コーヒー</span> koohii.</li>
</ul>
<p>Three little words (particles) are said differently from how they’re spelled: <span lang="ja">は</span> is said “wa”, <span lang="ja">へ</span> “e” and <span lang="ja">を</span> “o”.</p>
${tip('Japanese has a gentle pitch accent rather than stress: syllables are high or low, all about the same length. Listening to the voice and copying it, out loud, is the quickest way to pick it up.')}`,
  },
  {
    id: 'handwriting', title: 'Writing by hand and stroke order',
    html: `
<p>Every kana and kanji is written with a set number of strokes, in a set order and direction. Following it makes your writing look right, makes it readable when written quickly, and helps you remember characters. A few rules cover most of them:</p>
<ol>
  <li><b>Top to bottom</b>, then <b>left to right</b>: <span lang="ja">三</span> (three) is three lines from the top down; <span lang="ja">川</span> (river) is three lines from the left.</li>
  <li><b>Horizontal before vertical</b> when they cross: <span lang="ja">十</span> (ten) is the across stroke, then the down stroke.</li>
  <li><b>Middle before sides</b> when the sides are small: <span lang="ja">小</span> (small) starts with the centre hook.</li>
  <li><b>Outside before inside</b>, but the frame is closed <b>last</b>: <span lang="ja">口</span> (mouth), <span lang="ja">日</span> (sun), <span lang="ja">国</span> (country).</li>
  <li><b>A stroke through the middle comes last</b>: <span lang="ja">中</span> (middle), <span lang="ja">車</span> (car).</li>
</ol>
<p>Strokes go left to right and top to bottom. How a stroke ends matters in neat writing: it can <i>stop</i> firmly (<span lang="ja">止め</span> tome), <i>flick</i> at the end (<span lang="ja">跳ね</span> hane) or <i>sweep</i> away thinly (<span lang="ja">払い</span> harai).</p>
<p>Each character fills the same square, however many strokes it has. Write in an imaginary box, and keep kana a little smaller than kanji.</p>
${tip('On the writing pad: “Stroke order” plays the character, “Outline” shows it faintly to trace, and a hint shows the next stroke. New words start with the outline on; once a card reaches stage 2 you write from memory.')}`,
  },
  {
    id: 'order', title: 'Word order',
    html: `
<p>The basic order is <b>subject – object – verb</b>. The verb (or adjective, or です) always comes <b>last</b>.</p>
${ex('[私|わたし]は[本|ほん]を[読|よ]みます。', 'Watashi wa hon o yomimasu.', 'I read a book. (I – book – read)')}
<p>Small words called <b>particles</b> come after each word and say what it does in the sentence. Because the particles carry the meaning, the order of the other parts can move; only the verb has to stay at the end.</p>
${ex('[明日|あした]、[友|とも][達|だち]と[京|きょう][都|と]に[行|い]きます。', 'Ashita, tomodachi to kyouto ni ikimasu.', 'Tomorrow I’m going to Kyoto with a friend.')}
<ul>
  <li><b>Leave out what’s clear.</b> Japanese drops the subject (and other parts) when the context makes them obvious. <span lang="ja">${ruby('[行|い]きます。')}</span> alone can mean “I’m going”, “we’ll go” or “she’s going”.</li>
  <li><b>Describing words come before the noun</b>, even long ones: <span lang="ja">${ruby('[昨日|きのう][買|か]った[本|ほん]')}</span> “the book (I) bought yesterday” is literally “yesterday bought book”.</li>
  <li>Nouns have no “a” or “the”, and usually no plural: <span lang="ja">本</span> is a book, the book, books.</li>
</ul>`,
  },
  {
    id: 'particles', title: 'Particles',
    html: `
<p>Particles follow the word they mark. These are the ones you’ll see on every page:</p>
${table(['Particle', 'Marks', 'Example'], [
  [j('は', 'wa'), 'the topic: “as for …”', j('[私|わたし]は[学|がく][生|せい]です。', 'Watashi wa gakusei desu.') + '<br>I’m a student.'],
  [j('が', 'ga'), 'the subject, especially new information; also with likes, wants, can', j('[猫|ねこ]が[好|す]きです。', 'Neko ga suki desu.') + '<br>I like cats.'],
  [j('を', 'o'), 'the object of a verb', j('[水|みず]を[飲|の]みます。', 'Mizu o nomimasu.') + '<br>I drink water.'],
  [j('に', 'ni'), 'a time; where to; where something is; to whom', j('[七|しち][時|じ]に[起|お]きます。', 'Shichiji ni okimasu.') + '<br>I get up at seven.'],
  [j('へ', 'e'), 'direction: towards', j('[日|に][本|ほん]へ[行|い]きます。', 'Nihon e ikimasu.') + '<br>I’m going to Japan.'],
  [j('で', 'de'), 'where an action happens; by means of', j('バスで[行|い]きます。', 'Basu de ikimasu.') + '<br>I’ll go by bus.'],
  [j('の', 'no'), 'belonging, like ’s or “of”', j('[私|わたし]の[車|くるま]', 'watashi no kuruma') + '<br>my car'],
  [j('と', 'to'), 'and (between nouns); with', j('[父|ちち]と[母|はは]', 'chichi to haha') + '<br>my father and mother'],
  [j('も', 'mo'), 'also, too (replaces は, が or を)', j('[私|わたし]も[行|い]きます。', 'Watashi mo ikimasu.') + '<br>I’m going too.'],
  [j('から', 'kara') + ' / ' + j('まで', 'made'), 'from / until, as far as', j('[九|く][時|じ]から[五|ご][時|じ]まで', 'kuji kara goji made') + '<br>from nine to five'],
  [j('か', 'ka'), 'at the end: makes a question', j('[学|がく][生|せい]ですか。', 'Gakusei desu ka.') + '<br>Are you a student?'],
  [j('ね', 'ne') + ' / ' + j('よ', 'yo'), 'at the end: “isn’t it?” / “you know!”', j('いい[天|てん][気|き]ですね。', 'Ii tenki desu ne.') + '<br>Nice weather, isn’t it?'],
])}
${tip('は or が? Use は for what you’re talking about (“as for me…”), and が to point something out or answer “who/what?”: <span lang="ja">' + ruby('[誰|だれ]が[来|き]ましたか。') + '</span> “Who came?” – <span lang="ja">' + ruby('[田|た][中|なか]さんが[来|き]ました。') + '</span> “Tanaka came.” Question words are never followed by は.')}`,
  },
  {
    id: 'desu', title: 'Saying what something is: です',
    html: `
<p><span lang="ja">です</span> (desu) is the polite “is / am / are” after a noun. It never changes for person or number.</p>
${table(['', 'Polite', 'Plain (casual)'], [
  ['is', j('[学|がく][生|せい]です', 'gakusei desu'), j('[学|がく][生|せい]だ', 'gakusei da')],
  ['is not', j('[学|がく][生|せい]じゃありません', 'gakusei ja arimasen') + '<br><small>(formal: ではありません)</small>', j('[学|がく][生|せい]じゃない', 'gakusei ja nai')],
  ['was', j('[学|がく][生|せい]でした', 'gakusei deshita'), j('[学|がく][生|せい]だった', 'gakusei datta')],
  ['was not', j('[学|がく][生|せい]じゃありませんでした', 'gakusei ja arimasen deshita'), j('[学|がく][生|せい]じゃなかった', 'gakusei ja nakatta')],
])}
${ex('これは[私|わたし]の[傘|かさ]じゃありません。', 'Kore wa watashi no kasa ja arimasen.', 'This isn’t my umbrella.')}
<p>For where something <b>is</b> (exists), Japanese uses two verbs: <span lang="ja">あります</span> (arimasu) for things and <span lang="ja">います</span> (imasu) for people and animals.</p>
${ex('[駅|えき]の[前|まえ]に[銀|ぎん][行|こう]があります。', 'Eki no mae ni ginkou ga arimasu.', 'There’s a bank in front of the station.')}
${ex('[公|こう][園|えん]に[犬|いぬ]がいます。', 'Kouen ni inu ga imasu.', 'There’s a dog in the park.')}`,
  },
  {
    id: 'verbs', title: 'Verbs',
    html: `
<p>Verbs don’t change for “I / you / she / they”. They change for <b>polite or plain</b>, <b>yes or no</b>, and <b>past or not past</b> (there’s no separate future: “I eat” and “I will eat” are the same).</p>
<h3>The three groups</h3>
<p>Every verb’s dictionary form ends in a u-sound. Which group it’s in tells you how it changes:</p>
<ul>
  <li><b>Ru-verbs</b> (ichidan): end in -iru or -eru. Drop る for the stem. <span lang="ja">${ruby('[食|た]べる')}</span> taberu (eat) → <span lang="ja">${ruby('[食|た]べ')}</span>.</li>
  <li><b>U-verbs</b> (godan): all the others. Change the last u-sound to its i-sound for the stem. <span lang="ja">${ruby('[飲|の]む')}</span> nomu (drink) → <span lang="ja">${ruby('[飲|の]み')}</span>. A few that end in -iru/-eru are u-verbs too: <span lang="ja">${ruby('[帰|かえ]る')}</span> (go home), <span lang="ja">${ruby('[入|はい]る')}</span> (enter), <span lang="ja">${ruby('[知|し]る')}</span> (know), <span lang="ja">${ruby('[走|はし]る')}</span> (run).</li>
  <li><b>Irregular</b>: just two. <span lang="ja">する</span> suru (do) → <span lang="ja">し</span>, and <span lang="ja">${ruby('[来|く]る')}</span> kuru (come) → <span lang="ja">${ruby('[来|き]')}</span>.</li>
</ul>
<h3>Polite forms: stem + ます</h3>
${table(['', 'Ending', ruby('[食|た]べる') + ' eat', ruby('[飲|の]む') + ' drink', 'する do'], [
  ['do', 'ます', j('[食|た]べます', 'tabemasu'), j('[飲|の]みます', 'nomimasu'), j('します', 'shimasu')],
  ['don’t', 'ません', j('[食|た]べません', 'tabemasen'), j('[飲|の]みません', 'nomimasen'), j('しません', 'shimasen')],
  ['did', 'ました', j('[食|た]べました', 'tabemashita'), j('[飲|の]みました', 'nomimashita'), j('しました', 'shimashita')],
  ['didn’t', 'ませんでした', j('[食|た]べませんでした', 'tabemasen deshita'), j('[飲|の]みませんでした', 'nomimasen deshita'), j('しませんでした', 'shimasen deshita')],
  ['let’s', 'ましょう', j('[食|た]べましょう', 'tabemashou'), j('[飲|の]みましょう', 'nomimashou'), j('しましょう', 'shimashou')],
])}
<h3>Plain forms</h3>
<p>Friends and family talk in plain forms, and they’re used inside longer sentences. The dictionary form is the plain “do”. For “don’t”, ru-verbs add ない to the stem (<span lang="ja">${ruby('[食|た]べない')}</span>); u-verbs change the u-sound to its a-sound and add ない (<span lang="ja">${ruby('[飲|の]まない')}</span>; for う, わ: <span lang="ja">${ruby('[買|か]わない')}</span>). <span lang="ja">しない</span>, <span lang="ja">${ruby('[来|こ]ない')}</span>, and <span lang="ja">ある</span> → <span lang="ja">ない</span>.</p>
<h3>The te-form</h3>
<p>The te-form joins actions (“and”), asks for things and makes “-ing”. Ru-verbs: stem + て. U-verbs change by their last sound:</p>
${table(['Ending', 'Becomes', 'Example'], [
  ['う つ る', 'って', j('[買|か]う → [買|か]って', 'katte') + ' (buy)'],
  ['む ぶ ぬ', 'んで', j('[読|よ]む → [読|よ]んで', 'yonde') + ' (read)'],
  ['く', 'いて', j('[書|か]く → [書|か]いて', 'kaite') + ' (write)'],
  ['ぐ', 'いで', j('[泳|およ]ぐ → [泳|およ]いで', 'oyoide') + ' (swim)'],
  ['す', 'して', j('[話|はな]す → [話|はな]して', 'hanashite') + ' (speak)'],
  ['', '', j('[行|い]く → [行|い]って', 'itte') + ' (go) is the exception; ' + j('する → して') + '; ' + j('[来|く]る → [来|き]て')],
])}
<p>The plain past is the te-form with た/だ instead of て/で: <span lang="ja">${ruby('[読|よ]んだ')}</span> (read, past), <span lang="ja">${ruby('[食|た]べた')}</span> (ate).</p>
${ex('[名|な][前|まえ]を[書|か]いてください。', 'Namae o kaite kudasai.', 'Please write your name.')}
${ex('[今|いま]、[雨|あめ]が[降|ふ]っています。', 'Ima, ame ga futte imasu.', 'It’s raining now.')}
${ex('[朝|あさ][起|お]きて、シャワーを[浴|あ]びて、[学|がっ][校|こう]に[行|い]きます。', 'Asa okite, shawaa o abite, gakkou ni ikimasu.', 'In the morning I get up, take a shower and go to school.')}`,
  },
  {
    id: 'adjectives', title: 'Adjectives',
    html: `
<p>Japanese has two kinds of adjective. Both go before a noun, or at the end of a sentence with です.</p>
<h3>い-adjectives</h3>
<p>They end in い, and change themselves for “not” and “past” (です just adds politeness):</p>
${table(['', '[高|たか]い expensive', 'いい good (irregular)'].map((h, i) => i ? ruby(h) : h), [
  ['is', j('[高|たか]いです', 'takai desu'), j('いいです', 'ii desu')],
  ['is not', j('[高|たか]くないです', 'takaku nai desu'), j('よくないです', 'yoku nai desu')],
  ['was', j('[高|たか]かったです', 'takakatta desu'), j('よかったです', 'yokatta desu')],
  ['was not', j('[高|たか]くなかったです', 'takaku nakatta desu'), j('よくなかったです', 'yoku nakatta desu')],
])}
<h3>な-adjectives</h3>
<p>They work like nouns: they change <span lang="ja">です</span> instead of themselves, and take な before a noun.</p>
${ex('[静|しず]かな[町|まち]です。', 'Shizuka na machi desu.', 'It’s a quiet town.')}
${ex('この[町|まち]は[静|しず]かじゃありません。', 'Kono machi wa shizuka ja arimasen.', 'This town isn’t quiet.')}
<p>Turn an adjective into an adverb with く or に: <span lang="ja">${ruby('[早|はや]く[起|お]きる')}</span> get up early, <span lang="ja">${ruby('[静|しず]かに[話|はな]す')}</span> speak quietly.</p>
${tip('Watch for the few な-adjectives that end in い, such as <span lang="ja">' + ruby('[綺|き][麗|れい]') + '</span> (pretty, clean) and <span lang="ja">' + ruby('[嫌|きら]い') + '</span> (dislike). The word decks mark every adjective with its kind.')}`,
  },
  {
    id: 'questions', title: 'Questions, and this / that',
    html: `
<p>To ask a question, put <span lang="ja">か</span> at the end of a statement. The word order doesn’t change.</p>
${ex('[日|に][本|ほん][語|ご]を[話|はな]しますか。', 'Nihongo o hanashimasu ka.', 'Do you speak Japanese?')}
${table(['Question word', '', 'Example'], [
  [j('[何|なに] / [何|なん]', 'nani / nan'), 'what', j('これは[何|なん]ですか。', 'Kore wa nan desu ka.')],
  [j('[誰|だれ]', 'dare'), 'who', j('あの[人|ひと]は[誰|だれ]ですか。', 'Ano hito wa dare desu ka.')],
  [j('どこ', 'doko'), 'where', j('トイレはどこですか。', 'Toire wa doko desu ka.')],
  [j('いつ', 'itsu'), 'when', j('いつ[来|き]ますか。', 'Itsu kimasu ka.')],
  [j('どう', 'dou'), 'how', j('[日|に][本|ほん]はどうでしたか。', 'Nihon wa dou deshita ka.')],
  [j('どれ', 'dore'), 'which (one)', j('どれがいいですか。', 'Dore ga ii desu ka.')],
  [j('どうして / なぜ', 'doushite / naze'), 'why', j('どうして[行|い]きませんか。', 'Doushite ikimasen ka.')],
  [j('いくら', 'ikura'), 'how much (money)', j('これはいくらですか。', 'Kore wa ikura desu ka.')],
])}
<p>“This / that” words come in sets: <b>こ</b> is near me, <b>そ</b> near you, <b>あ</b> over there, away from both of us, and <b>ど</b> asks “which?”.</p>
${table(['', 'こ near me', 'そ near you', 'あ over there', 'ど which?'], [
  ['thing', j('これ', 'kore'), j('それ', 'sore'), j('あれ', 'are'), j('どれ', 'dore')],
  ['+ noun', j('この[本|ほん]', 'kono hon'), j('その[本|ほん]', 'sono hon'), j('あの[本|ほん]', 'ano hon'), j('どの[本|ほん]', 'dono hon')],
  ['place', j('ここ', 'koko'), j('そこ', 'soko'), j('あそこ', 'asoko'), j('どこ', 'doko')],
  ['way', j('こう', 'kou'), j('そう', 'sou'), j('ああ', 'aa'), j('どう', 'dou')],
])}`,
  },
  {
    id: 'numbers', title: 'Numbers and counting',
    html: `
${table(['', '', '', '', ''], [
  [j('[一|いち]', 'ichi') + ' 1', j('[二|に]', 'ni') + ' 2', j('[三|さん]', 'san') + ' 3', j('[四|よん]', 'yon / shi') + ' 4', j('[五|ご]', 'go') + ' 5'],
  [j('[六|ろく]', 'roku') + ' 6', j('[七|なな]', 'nana / shichi') + ' 7', j('[八|はち]', 'hachi') + ' 8', j('[九|きゅう]', 'kyuu / ku') + ' 9', j('[十|じゅう]', 'juu') + ' 10'],
  [j('[百|ひゃく]', 'hyaku') + ' 100', j('[千|せん]', 'sen') + ' 1,000', j('[万|まん]', 'man') + ' 10,000', '', ''],
])}
<p>Bigger numbers are built the way they’re said: <span lang="ja">${ruby('[二|に][十|じゅう][五|ご]')}</span> “two ten five” is 25. Japanese groups by ten-thousands, not thousands: 50,000 is <span lang="ja">${ruby('[五|ご][万|まん]')}</span> “five man”, and a million is <span lang="ja">${ruby('[百|ひゃく][万|まん]')}</span> “a hundred man”. Some combinations shift their sounds: 300 is <span lang="ja">${ruby('[三|さん][百|びゃく]')}</span> sanbyaku, 600 <span lang="ja">${ruby('[六|ろっ][百|ぴゃく]')}</span> roppyaku, 3,000 <span lang="ja">${ruby('[三|さん][千|ぜん]')}</span> sanzen.</p>
<p>When you count things you add a <b>counter</b> that depends on the kind of thing, like “three sheets of paper”:</p>
${table(['Counter', 'For', 'Example'], [
  [j('つ', 'tsu'), 'general things (1 to 9)', j('[一|ひと]つ、[二|ふた]つ、[三|みっ]つ', 'hitotsu, futatsu, mittsu')],
  [j('[人|にん]', 'nin'), 'people', j('[一|ひと][人|り]、[二|ふた][人|り]、[三|さん][人|にん]', 'hitori, futari, sannin')],
  [j('[枚|まい]', 'mai'), 'flat things: paper, tickets, shirts', j('[切|きっ][符|ぷ][二|に][枚|まい]', 'kippu nimai')],
  [j('[本|ほん]', 'hon'), 'long things: pens, bottles, trains', j('ペン[三|さん][本|ぼん]', 'pen sanbon')],
  [j('[匹|ひき]', 'hiki'), 'small animals', j('[猫|ねこ][一|いっ][匹|ぴき]', 'neko ippiki')],
  [j('[時|じ] / [分|ふん]', 'ji / fun'), 'o’clock / minutes', j('[三|さん][時|じ][十|じゅっ][分|ぷん]', 'sanji juppun')],
  [j('[円|えん]', 'en'), 'yen', j('[五|ご][百|ひゃく][円|えん]', 'gohyaku en')],
])}`,
  },
  {
    id: 'politeness', title: 'Politeness',
    html: `
<p>Japanese changes its verbs with the person you’re speaking to, not only its words.</p>
<ul>
  <li><b>Polite</b> (<span lang="ja">です / ます</span>): with strangers, shop staff, teachers, at work, and anyone you’re not close to. This is what to learn first and use by default; the sentences and reading decks mostly use it.</li>
  <li><b>Plain</b> (<span lang="ja">だ</span>, dictionary forms): with friends, family and children, and in writing such as news and novels.</li>
  <li><b>Honorific and humble</b> speech (<i>keigo</i>): special verbs that raise the other person or lower yourself, used in business and service. <span lang="ja">${ruby('[行|い]く')}</span> (go) becomes <span lang="ja">${ruby('いらっしゃる')}</span> for a customer and <span lang="ja">${ruby('[参|まい]る')}</span> for yourself. Recognising it comes later; you’ll hear it in every shop.</li>
</ul>
<p>Call people by their family name plus <span lang="ja">さん</span> (san): <span lang="ja">${ruby('[田|た][中|なか]さん')}</span>. Never add さん to your own name. Japanese avoids “you” (<span lang="ja">あなた</span>); use the person’s name, or leave it out.</p>
${ex('すみません、[駅|えき]はどこですか。', 'Sumimasen, eki wa doko desu ka.', 'Excuse me, where is the station?')}
${ex('ありがとうございます。', 'Arigatou gozaimasu.', 'Thank you very much.')}`,
  },
  {
    id: 'patterns', title: 'Useful patterns',
    html: `
${table(['Pattern', 'Meaning', 'Example'], [
  ['stem + ' + j('たい', 'tai'), 'want to', j('[日|に][本|ほん]に[行|い]きたいです。', 'Nihon ni ikitai desu.') + '<br>I want to go to Japan.'],
  ['stem + ' + j('ませんか', 'masen ka'), 'won’t you…? (inviting)', j('[一|いっ][緒|しょ]に[食|た]べませんか。', 'Isshoni tabemasen ka.') + '<br>Shall we eat together?'],
  ['te-form + ' + j('ください', 'kudasai'), 'please do', j('ゆっくり[話|はな]してください。', 'Yukkuri hanashite kudasai.') + '<br>Please speak slowly.'],
  ['te-form + ' + j('もいいですか', 'mo ii desu ka'), 'may I?', j('[写|しゃ][真|しん]を[撮|と]ってもいいですか。', 'Shashin o totte mo ii desu ka.') + '<br>May I take a photo?'],
  ['plain + ' + j('から', 'kara'), 'because, so', j('[寒|さむ]いから、[窓|まど]を[閉|し]めます。', 'Samui kara, mado o shimemasu.') + '<br>It’s cold, so I’ll close the window.'],
  ['… ' + j('けど / が', 'kedo / ga'), 'but', j('[高|たか]いけど、[美|お][味|い]しいです。', 'Takai kedo, oishii desu.') + '<br>It’s expensive, but tasty.'],
  ['plain + ' + j('と[思|おも]います', 'to omoimasu'), 'I think (that)', j('[明日|あした]は[晴|は]れると[思|おも]います。', 'Ashita wa hareru to omoimasu.') + '<br>I think it’ll be sunny tomorrow.'],
  ['dictionary + ' + j('ことができます', 'koto ga dekimasu'), 'can', j('[泳|およ]ぐことができます。', 'Oyogu koto ga dekimasu.') + '<br>I can swim.'],
  ['plain past + ' + j('ことがあります', 'koto ga arimasu'), 'have done (ever)', j('[富|ふ][士|じ][山|さん]に[登|のぼ]ったことがあります。', 'Fujisan ni nobotta koto ga arimasu.') + '<br>I’ve climbed Mt Fuji.'],
  ['stem + ' + j('[方|かた]', 'kata'), 'how to', j('[漢|かん][字|じ]の[書|か]き[方|かた]', 'kanji no kakikata') + '<br>how to write kanji'],
  ['ない-stem + ' + j('なければなりません', 'nakereba narimasen'), 'have to', j('[帰|かえ]らなければなりません。', 'Kaeranakereba narimasen.') + '<br>I have to go home.'],
])}`,
  },
  {
    id: 'study', title: 'How to study',
    html: `
<ul>
  <li><b>A little every day</b> beats a lot once a week. Learn’s spaced reviews bring each word back just before you’d forget it, so do the reviews that are due first.</li>
  <li><b>Say everything out loud.</b> Listen to the card, then repeat it, copying the rhythm. Slow speech is in Settings → Study.</li>
  <li><b>Learn kanji on their own and in words.</b> The Kanji deck teaches each one with its meaning and a common word; the word decks then show the same kanji at work. Writing it from its meaning ties together its meaning, its sound and its shape. A few new kanji a day, kept up, gets you through all 2,136.</li>
  <li><b>Read early.</b> Start on 5 Beginner sentences and 6 Beginner reading once you know the kana and a few hundred words. Read with furigana, try to understand before you turn the card, then listen.</li>
  <li><b>Use the scratchpad</b> on each deck for memory tricks: a picture for a kanji, a sound-alike for a word.</li>
  <li><b>Read in kana, not in Latin letters.</b> Once you know hiragana, read the furigana rather than spelling words out in the alphabet in your head: reading fluently comes from seeing kana.</li>
</ul>`,
  },
];

const links = [
  { title: 'Tae Kim’s Guide to Learning Japanese', url: 'http://www.guidetojapanese.org/learn/grammar', by: 'Tae Kim', about: 'A complete grammar guide, from the writing system to advanced forms, explained the way Japanese works rather than through English.' },
  { title: 'Learn Hiragana', url: 'https://www.tofugu.com/japanese/learn-hiragana/', by: 'Tofugu', about: 'Memory pictures for every hiragana, with practice. Their katakana guide works the same way.' },
  { title: 'Learn Katakana', url: 'https://www.tofugu.com/japanese/learn-katakana/', by: 'Tofugu', about: 'The katakana version, including the extra combinations used for foreign words.' },
  { title: 'Japanese Grammar', url: 'https://www.tofugu.com/japanese-grammar/', by: 'Tofugu', about: 'Clear, detailed articles on single grammar points and particles, with many examples.' },
  { title: 'Sakubi', url: 'https://sakubi.neocities.org/', by: 'Sakubi', about: 'A short, quick primer on the core grammar for learners who want to start reading fast.' },
  { title: 'IMABI', url: 'https://www.imabi.org/', by: 'Seth Coonrod', about: 'A very thorough grammar reference, from beginner to classical Japanese.' },
  { title: 'Easy Japanese', url: 'https://www3.nhk.or.jp/nhkworld/en/learnjapanese/', by: 'NHK WORLD-JAPAN', about: 'Free lessons with audio for complete beginners, in many languages.' },
  { title: 'NEWS WEB EASY', url: 'https://www3.nhk.or.jp/news/easy/', by: 'NHK', about: 'Real news in simple Japanese, with furigana and audio: good reading practice from about N4.' },
  { title: 'Marugoto Plus', url: 'https://marugotoweb.jp/', by: 'The Japan Foundation', about: 'Free courses built around everyday situations, with videos and listening.' },
  { title: 'Erin’s Challenge! I can speak Japanese', url: 'https://www.erin.jpf.go.jp/en/', by: 'The Japan Foundation', about: 'Video lessons following a student in Japan, with subtitles you can switch.' },
  { title: 'Japanese', url: 'https://en.wikibooks.org/wiki/Japanese', by: 'Wikibooks', about: 'An open textbook with lessons, grammar notes and tables.' },
  { title: 'Jisho', url: 'https://jisho.org/', by: 'Kim Ahlström and others', about: 'A free online dictionary (built on JMdict, like these decks): words, kanji, example sentences and stroke order.' },
  { title: 'Kanji alive', url: 'https://kanjialive.com/', by: 'Kanji alive', about: 'Animated stroke order, meanings, readings and memory hints for the most-used kanji.' },
  { title: 'KanjiVG', url: 'https://kanjivg.tagaini.net/', by: 'Ulrich Apel', about: 'The stroke-order data the writing pad uses.' },
  { title: 'JLPT (Japanese-Language Proficiency Test)', url: 'https://www.jlpt.jp/e/', by: 'The Japan Foundation and JEES', about: 'The official site of the test whose levels (N5 to N1) the sentence and reading decks follow, with sample questions.' },
];

module.exports = {
  title: 'A short guide to Japanese',
  subtitle: 'How Japanese is written and how its sentences work, in plain words',
  intro: '<p>This is a quick map of the language: enough to make sense of the cards and the sentences in this folder. Every example has its reading in hiragana over the kanji, the English under it and a listen button. Fuller guides, all free, are linked at the end.</p>',
  sections,
  links,
};
