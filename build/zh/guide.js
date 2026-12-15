// The Mandarin Chinese folder's guide, written for Cadence for someone who speaks only English and
// is starting from zero: how pinyin and the tones work, how characters are built, and how sentences
// are put together, as numbered rules in plain words. Every example has its pinyin (from the same
// converter as the decks; a reading can be set in the text: 还[huan2]), its English and a listen
// button. Shown in Study → Mandarin Chinese → Guide, with the pinyin converter near the top.
'use strict';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SPEAKER = '<svg class="ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';

module.exports = function guide(read) {
  const say = (text) => `<button type="button" class="icon-btn sm speak-btn" data-speak="${esc(text)}" data-speak-lang="zh" aria-label="Listen" title="Listen">${SPEAKER}</button>`;
  /** An example: characters, pinyin, English, and a listen button. */
  const ex = (raw, en) => {
    const r = read(raw);
    return `<div class="g-ex">${say(r.text)}<div><span class="g-ja" lang="zh">${esc(r.text)}</span><span class="g-py">${esc(r.py)}</span><span class="g-en">${esc(en)}</span></div></div>`;
  };
  /** Inline Chinese with its pinyin: 你好 (nǐhǎo). */
  const z = (raw) => {
    const r = read(raw);
    return `<b lang="zh">${esc(r.text)}</b> <i>${esc(r.py)}</i>`;
  };
  /** Inline pinyin. */
  const p = (py) => `<i>${esc(py)}</i>`;
  const table = (head, rows) => `<div class="g-table"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const tip = (html) => `<p class="g-tip">${html}</p>`;
  let n = 0;
  const rule = (html) => `<p class="g-rule"><b>Rule ${++n}.</b> ${html}</p>`;

  const sections = [
    {
      id: 'start', title: 'How to use this folder',
      html: `
<p>This folder is set up for an English speaker starting from zero. Chinese looks hard from the outside, but a lot of it is simpler than English: verbs never change, there are no plurals, no genders and no “a” or “the”. The two real hurdles are the <b>tones</b> and the <b>characters</b>, and both get easier with a little practice every day. The decks are numbered in the order to take them:</p>
<ol>
  <li><b>1 Pinyin and tones</b>: how every sound is spelled in the Latin alphabet, with a word to hear for each. Start here, and read this guide’s sections on sounds and tones alongside.</li>
  <li><b>2 Characters</b>: the 2,500 most used characters, most used first, each with a memory aid from its parts. Keep a few going every day, alongside everything else; you don’t need to finish it first.</li>
  <li><b>3 HSK 1 words</b> and <b>4 HSK 2 words</b>, then <b>5 Beginner sentences</b> and <b>6 Beginner reading</b>: the first words of the official list and short texts that use only them. Read them aloud, then check the English.</li>
  <li>Then each level in turn: its <b>words</b>, <b>sentences</b> and <b>reading</b>, from <b>7–9 HSK 3</b> up to <b>19–21 HSK 7–9</b>. Each level’s sentences and reading use only words from that level or below, apart from names.</li>
  <li>The word decks are the official HSK 3.0 lists, as tested from 2026 (the HSK is China’s exam for learners; HSK 1 is the first level, 7–9 the top band, taken as one exam). Each word is in one deck, at the level where it’s first tested, most used first: 10,057 words in all, about 5,200 of them before HSK 7–9.</li>
</ol>
<p>A few minutes every day does more than a long session once a week. Say everything out loud.</p>
<p>While you study:</p>
<ul>
  <li><b>Pinyin</b>: each Chinese deck has a switch at the top (and the <b>P</b> key): <b>Pinyin above</b> the characters (best to start), <b>Characters only</b> (to practise reading them) or <b>Pinyin only</b> (to study by sound alone).</li>
  <li><b>Typing answers</b>: type the characters, or pinyin with tone marks (<i>nǐ hǎo</i>), tone numbers (<i>ni3 hao3</i>) or no tones at all (<i>nihao</i>). Without the right tones it still counts, and Cadence shows you the tones to notice.</li>
  <li><b>Writing</b>: the Characters deck and the word decks ask you to write by hand: first by tracing, then copying, then from memory. Every stroke is checked, in order.</li>
  <li><b>Listening</b>: every word, example and sentence has a speaker button. The Chinese voice downloads by itself the first time (about 85 MB) and then works offline. It’s a computer voice: good for the sounds, not perfect for every tone.</li>
</ul>`,
    },
    {
      id: 'converter', title: 'Pinyin converter',
      html: `
<p>Paste or type any Chinese here to see its pinyin, above each character and as a line you can copy. Or type pinyin with tone numbers (<i>ni3 hao3</i>, <i>lv4</i> for <i>lǜ</i>) to get the tone marks.</p>
<div class="py-tool" data-pinyin-tool></div>
<p class="muted small">It reads each word the way it’s most often read. A few characters change their reading with the meaning (${z('还')} “still”, but ${z('还[huan2]')} “to give back”), so now and then a reading can be off.</p>`,
    },
    {
      id: 'what', title: 'What Chinese is like',
      html: `
${rule(`<b>Mandarin</b> (${z('普通话')}, “the common language”) is the standard Chinese of mainland China and Taiwan, spoken by over a billion people. Cantonese and the other Chinese languages are written much the same way but sound very different. This folder is all Mandarin.`)}
${rule(`Chinese is written in <b>characters</b> (${z('汉字')}), not letters. Each character is <b>one syllable</b> and usually carries a meaning of its own: ${z('人')} person, ${z('口')} mouth, ${z('人口')} population.`)}
${rule(`Most words are one or two characters long, made from parts you already know: ${z('电')} electric + ${z('脑')} brain = ${z('电脑')} computer; ${z('火')} fire + ${z('车')} vehicle = ${z('火车')} train.`)}
${rule(`Words never change form. No “I am / he is”, no “go / went”, no “book / books”: ${z('我去')} I go, ${z('他去')} he goes, ${z('他去了')} he went. Time is shown with words like “yesterday”, and with a few small grammar words.`)}
${rule(`There are no articles and no plurals. ${z('书')} is “a book”, “the book” or “books”: the context says which.`)}
${rule(`Every syllable has a <b>tone</b>: its pitch. The same sounds with another tone are another word: ${z('妈')} mother, ${z('马')} horse. Learn each word with its tone from the start.`)}
${rule(`Mainland China writes <b>simplified</b> characters (${z('说')}); Taiwan and Hong Kong write <b>traditional</b> ones (說). This folder uses simplified; the word cards note the traditional form when it’s different.`)}
${rule(`<b>Pinyin</b> is the official way to spell Chinese in the Latin alphabet. Chinese people learn it at school and type Chinese with it, but they read and write in characters. Use pinyin to learn the sounds, then lean on it less and less.`)}`,
    },
    {
      id: 'sounds', title: 'Pinyin: the sounds',
      html: `
<p>A Chinese syllable is a beginning sound (the <b>initial</b>), the rest (the <b>final</b>) and a tone. Most letters sound roughly as in English. These are the ones that don’t:</p>
${table(['Pinyin', 'Sounds like', 'Example'], [
  ['<b>b, d, g</b>', 'p, t, k <i>without</i> a puff of air: like the p in “spy”', z('爸爸') + ' dad'],
  ['<b>p, t, k</b>', 'p, t, k with a strong puff of air', z('怕') + ' to fear'],
  ['<b>j</b>', 'j as in “jeep”, tongue tip down', z('家') + ' home'],
  ['<b>q</b>', 'ch as in “cheese” (never “kw”)', z('七') + ' seven'],
  ['<b>x</b>', 'between s and sh, with a smile', z('谢谢') + ' thank you'],
  ['<b>zh</b>', 'j as in “judge”, tongue curled back', z('中国') + ' China'],
  ['<b>ch</b>', 'ch as in “church”, tongue curled back', z('吃') + ' to eat'],
  ['<b>sh</b>', 'sh as in “shirt”, tongue curled back', z('是') + ' to be'],
  ['<b>r</b>', 'between r in “run” and s in “pleasure”', z('人') + ' person'],
  ['<b>z</b>', 'ds as in “kids”', z('再见') + ' goodbye'],
  ['<b>c</b>', 'ts as in “cats”', z('菜') + ' dish'],
  ['<b>h</b>', 'a raspy h, as in Scottish “loch”', z('好') + ' good'],
])}
${rule(`<b>q</b>, <b>x</b>, <b>zh</b> and <b>c</b> are the letters English speakers misread most. ${p('qī')} is “chee”, ${p('xiè')} is “sh-yeh”, ${p('cài')} is “tsai”.`)}
${table(['Pinyin', 'Sounds like', 'Example'], [
  ['<b>a</b>', 'a in “father”', z('他') + ' he'],
  ['<b>e</b>', 'uh, from the back of the throat', z('饿') + ' hungry'],
  ['<b>i</b>', 'ee in “see”', z('你') + ' you'],
  ['<b>u</b>', 'oo in “food”', z('不') + ' not'],
  ['<b>ü</b>', 'ee with lips rounded (German ü)', z('女') + ' woman'],
  ['<b>ai, ei, ao, ou</b>', '“eye”, “ay”, “ow”, “oh”', z('爱') + ', ' + z('黑') + ', ' + z('好') + ', ' + z('走')],
  ['<b>an, ang</b>', '“ahn”, “ahng”', z('饭') + ', ' + z('忙')],
  ['<b>en, eng, ong</b>', '“un”, “ung”, “oong”', z('门') + ', ' + z('冷') + ', ' + z('中')],
  ['<b>ian</b>', '“yen” (not “yan”)', z('钱') + ' money'],
  ['<b>ui, iu, un</b>', '“way”, “yo”, “wun” (short spellings of uei, iou, uen)', z('对') + ', ' + z('六') + ', ' + z('春')],
])}
${rule(`After <b>z, c, s, zh, ch, sh</b> and <b>r</b>, the letter <b>i</b> isn’t “ee”: it just carries the buzz of the consonant. ${z('四')} is close to “sz”, ${z('是')} close to “shr”.`)}
${rule(`After <b>j, q, x</b> and <b>y</b>, <b>u</b> is really <b>ü</b>, and the dots are left off: ${z('去')} ${p('qù')} sounds like “chü”. Elsewhere the dots are written: ${z('女')} ${p('nǚ')}, ${z('绿')} ${p('lǜ')}. When typing, write ü as <b>v</b> (${p('nv3')}).`)}
${rule(`At the start of a syllable, <b>i</b> is written <b>y</b> and <b>u</b> is written <b>w</b>: ${p('ia')} → ${p('yā')}, ${p('uo')} → ${p('wǒ')}. They sound the same.`)}
${tip(`Deck 1 has every sound with a word to hear. Listen, copy, and exaggerate: the curled-back zh, ch, sh and the flat j, q, x are two different tongue positions.`)}`,
    },
    {
      id: 'tones', title: 'The four tones',
      html: `
${rule(`Mandarin has four tones and a light “neutral” one. The mark over the vowel shows which:`)}
${table(['Tone', 'Mark', 'How it sounds', 'Example'], [
  ['1st', 'ā', 'high and level, held steady, like singing a note', z('妈') + ' mom'],
  ['2nd', 'á', 'rising, like a surprised “huh?”', z('麻') + ' numb'],
  ['3rd', 'ǎ', 'low, dipping (in a sentence, usually just low)', z('马') + ' horse'],
  ['4th', 'à', 'falling sharply, like a firm “No!”', z('骂') + ' to scold'],
  ['neutral', 'a', 'short and light, no mark', z('吗') + ' (a question)'],
])}
${ex('妈妈骂马吗？', 'Is mom scolding the horse?')}
${rule(`The tone is part of the word, like the spelling of an English word. ${z('买')} ${p('mǎi')} is “to buy” and ${z('卖')} ${p('mài')} is “to sell”: same sounds, opposite meanings.`)}
${rule(`A tone mark sits on the main vowel: on <b>a</b> or <b>e</b> if there is one, on the <b>o</b> of <b>ou</b>, otherwise on the last vowel (${p('guì')}, ${p('liù')}).`)}
${rule(`Grammar words and the second half of many two-syllable words take the neutral tone: ${z('的')}, ${z('了')}, ${z('吗')}, ${z('东西')}, ${z('朋友')}.`)}
${tip(`Practise tones in pairs, not one at a time: words of two syllables are the most common in Chinese. Say a word, hold your hand flat for tone 1, up for 2, down-up for 3, down for 4. When typing answers, tone numbers work: <i>ma1 ma2 ma3 ma4</i>.`)}`,
    },
    {
      id: 'sandhi', title: 'Tone changes',
      html: `
<p>In speech a few tones change, while the written pinyin stays the same. The voice in this folder makes these changes; the pinyin on the cards shows the tones as written.</p>
${rule(`Two 3rd tones in a row: the first becomes a 2nd tone. ${z('你好')} is written ${p('nǐ hǎo')} and said “ní hǎo”.`)}
${ex('我很好。', 'I’m fine. (said wó hén hǎo)')}
${rule(`${z('不')} ${p('bù')} becomes ${p('bú')} before a 4th tone: ${z('不是')} is said “bú shì”, ${z('不对')} “bú duì”.`)}
${rule(`${z('一')} ${p('yī')} becomes ${p('yí')} before a 4th tone (${z('一个')}, said “yí ge”) and ${p('yì')} before the others (${z('一天')}, said “yì tiān”). Counting, it stays ${p('yī')}.`)}
${rule(`A 3rd tone before any other tone is said just low, without the rise at the end: ${z('很忙')}, ${z('好吃')}.`)}`,
    },
    {
      id: 'characters', title: 'Characters',
      html: `
${rule(`Characters are built from <b>strokes</b>, written in a fixed order. The order matters: it makes writing faster and handwriting readable. The pad checks it for you.`)}
${table(['Stroke order', 'Example'], [
  ['Top before bottom', z('三')],
  ['Left before right', z('明')],
  ['Across before down, when they cross', z('十')],
  ['Outside before inside, then close the box', z('国') + ': the frame, the inside, the bottom last'],
  ['Middle before the sides, when they mirror', z('小')],
  ['Down-left before down-right', z('人')],
])}
${rule(`Most characters are made of smaller parts, and the parts repeat. Learn the common ones and new characters become combinations of old friends: ${z('好')} is ${z('女')} woman + ${z('子')} child.`)}
${rule(`Most characters (about 80%) have a <b>meaning part</b> and a <b>sound part</b>. In ${z('妈')} mother, ${z('女')} woman gives the meaning and ${z('马')} ${p('mǎ')} the sound. The Characters deck names both on every card that has them.`)}
${rule(`The meaning part is often the <b>radical</b>, which dictionaries sort by. A few to know: ${z('亻')} person, ${z('氵')} water, ${z('口')} mouth, ${z('扌')} hand, ${z('木')} tree, ${z('讠')} speech, ${z('女')} woman, ${z('心')} and ${z('忄')} heart.`)}
${rule(`Don’t learn characters alone for long. Learn them in words (${z('学')} through ${z('学生')}, ${z('学习')}, ${z('大学')}): the Characters deck gives a common word for each.`)}
${tip(`About 1,000 characters cover around 90% of everyday text, and 2,500 cover about 98%. Those are the first 1,000 and all 2,500 of deck 2.`)}`,
    },
    {
      id: 'order', title: 'Word order',
      html: `
${rule(`The basic order is the same as English: <b>who</b>, <b>does</b>, <b>what</b>.`)}
${ex('我喜欢茶。', 'I like tea.')}
${rule(`<b>When</b> comes early: before the verb, often at the very start. Never at the end as in English.`)}
${ex('我明天去北京。', 'I’m going to Beijing tomorrow.')}
${ex('昨天我们在家吃饭。', 'Yesterday we ate at home.')}
${rule(`<b>Where</b> something happens comes before the verb too, with ${z('在')}: who, when, where, does, what.`)}
${ex('我在学校学中文。', 'I study Chinese at school.')}
${rule(`Describing words come <b>before</b> what they describe, always, however long they are. ${z('我昨天买的书')} is “the book I bought yesterday”.`)}
${ex('这是我昨天买的书。', 'This is the book I bought yesterday.')}
${rule(`Words like “also”, “all”, “often” and “not” go right before the verb: ${z('也')}, ${z('都')}, ${z('常常')}, ${z('不')}.`)}
${ex('我们也都很喜欢。', 'We all like it too.')}`,
    },
    {
      id: 'shi', title: '是 and describing words',
      html: `
${rule(`${z('是')} means “to be” only between two nouns: A is B.`)}
${ex('她是老师。', 'She is a teacher.')}
${rule(`With a describing word (big, tired, good), there’s <b>no</b> ${z('是')}. Put ${z('很')} in front instead. ${z('很')} means “very”, but here it’s mostly just the link: ${z('我很好')} is simply “I’m fine”.`)}
${ex('今天很冷。', 'It’s cold today.')}
${ex('这个菜太好吃了！', 'This dish is delicious!')}
${rule(`Without ${z('很')} or another word before it, a bare describing word sounds like a comparison: ${z('这个大')} “this one is the bigger one”.`)}
${rule(`${z('有')} is “to have” and also “there is / there are”.`)}
${ex('桌子上有一本书。', 'There is a book on the table.')}`,
    },
    {
      id: 'no', title: 'Saying no',
      html: `
${rule(`${z('不')} makes the present, habits and the future negative: “don’t”, “won’t”, “isn’t”.`)}
${ex('我不喝咖啡。', 'I don’t drink coffee.')}
${rule(`${z('没')} (or ${z('没有')}) makes the past negative: “didn’t”, “haven’t”.`)}
${ex('他昨天没来。', 'He didn’t come yesterday.')}
${rule(`${z('有')} is the one verb that only takes ${z('没')}: ${z('我没有钱')} “I don’t have any money”, never 不有.`)}
${rule(`${z('别')} is “don’t!” when you tell someone: ${z('别走！')} “Don’t go!”.`)}
${rule(`To answer yes or no, repeat the verb: “Are you busy?” ${z('忙')} (yes) or ${z('不忙')} (no). ${z('对')} “right” and ${z('不对')} “not right” work for facts.`)}
${ex('你忙吗？不忙。', 'Are you busy? No.')}`,
    },
    {
      id: 'questions', title: 'Questions',
      html: `
${rule(`Put ${z('吗')} at the end of a sentence to make it a yes-or-no question. Nothing else moves.`)}
${ex('你是学生吗？', 'Are you a student?')}
${rule(`Question words stay where the answer would go. “You go <i>where</i>?”, not “where do you go?”.`)}
${table(['Question word', 'Meaning', 'Example'], [
  [z('什么'), 'what', z('你吃什么？')],
  [z('谁'), 'who', z('他是谁？')],
  [z('哪里') + ', ' + z('哪儿'), 'where', z('你去哪儿？')],
  [z('什么时候'), 'when', z('你什么时候来？')],
  [z('为什么'), 'why', z('你为什么学中文？')],
  [z('怎么'), 'how', z('这个字怎么写？')],
  [z('几') + ', ' + z('多少'), 'how many', z('你几岁？')],
])}
${rule(`Another way to ask: say the verb, then ${z('不')} and the verb again. ${z('你去不去？')} “Are you going or not?”`)}
${rule(`${z('呢')} asks “and you?”, “what about …?”: ${z('我很好，你呢？')} “I’m fine, and you?”`)}
${rule(`${z('吧')} at the end suggests (“let’s …”) or checks (“…, right?”): ${z('我们走吧')} “let’s go”.`)}
${rule(`For “or” in a question, use ${z('还是')}: ${z('你喝茶还是咖啡？')} “Tea or coffee?” (In a statement, “or” is ${z('或者')}.)`)}`,
    },
    {
      id: 'numbers', title: 'Numbers and measure words',
      html: `
${table(['', '', '', '', ''], [
  [z('一') + ' 1', z('二') + ' 2', z('三') + ' 3', z('四') + ' 4', z('五') + ' 5'],
  [z('六') + ' 6', z('七') + ' 7', z('八') + ' 8', z('九') + ' 9', z('十') + ' 10'],
])}
${rule(`Bigger numbers are built the way they’re said: ${z('十一')} 11 is “ten one”, ${z('二十')} 20 is “two ten”, ${z('二十五')} 25. ${z('一百')} is 100, ${z('一千')} 1,000, and ${z('一万')} is 10,000: big numbers count in ten-thousands.`)}
${rule(`Between a number (or “this”, “that”) and a noun there’s always a <b>measure word</b>, like “a <i>cup</i> of tea” or “two <i>sheets</i> of paper” in English, but for every noun.`)}
${table(['Measure word', 'For', 'Example'], [
  [z('个'), 'people and most things: the one to use when unsure', z('一个人')],
  [z('本'), 'books', z('两本书')],
  [z('张'), 'flat things: paper, tables, tickets', z('一张票')],
  [z('只'), 'many animals', z('三只猫')],
  [z('杯'), 'cups and glasses', z('一杯水')],
  [z('件'), 'clothes on top, matters', z('一件衣服')],
  [z('位'), 'people, politely', z('这位老师')],
  [z('条'), 'long thin things: rivers, roads, fish', z('一条鱼')],
])}
${rule(`“Two of something” is ${z('两')}, not ${z('二')}: ${z('两个人')} two people. ${z('二')} is for counting and inside bigger numbers.`)}
${rule(`“This” and “that” take a measure word too: ${z('这个')} this one, ${z('那本书')} that book.`)}
${rule(`Ask “how many” with ${z('几')} (for small numbers, with a measure word) or ${z('多少')} (any number): ${z('多少钱？')} “How much is it?”`)}`,
    },
    {
      id: 'owning', title: 'Describing and owning',
      html: `
${rule(`${z('的')} links a describer to a noun. It works like “’s”, and like “that/which”: ${z('我的书')} my book, ${z('妈妈的车')} mom’s car, ${z('红色的车')} the red car.`)}
${ex('这是我朋友的电脑。', 'This is my friend’s computer.')}
${rule(`With close family, friends and places you belong to, ${z('的')} is usually left out: ${z('我妈妈')} my mom, ${z('我们学校')} our school.`)}
${rule(`Three grammar words are all said ${p('de')}: ${z('的')} before a noun, ${z('地')} before a verb (“-ly”: ${z('慢慢地走')} walk slowly) and ${z('得')} after a verb, to say how it’s done (see “Complements”).`)}`,
    },
    {
      id: 'time', title: 'Time without tenses',
      html: `
${rule(`Verbs don’t change for time. A time word does the work: ${z('我昨天去')} I went yesterday, ${z('我明天去')} I’ll go tomorrow.`)}
${rule(`${z('了')} after a verb marks a finished action: it happened.`)}
${ex('我买了一本书。', 'I bought a book.')}
${rule(`${z('了')} at the end of a sentence marks a change: something is now so. ${z('下雨了')} “It’s raining (now)”, ${z('我饿了')} “I’m hungry (now)”.`)}
${ex('他会说中文了。', 'He can speak Chinese now.')}
${rule(`${z('过')} after a verb means “have ever done”: experience.`)}
${ex('你去过中国吗？', 'Have you ever been to China?')}
${rule(`${z('在')} or ${z('正在')} before a verb means “in the middle of doing”: ${z('我在吃饭')} “I’m eating”.`)}
${rule(`${z('着')} after a verb marks a lasting state: ${z('门开着')} “The door is open”, ${z('他笑着说')} “he said, smiling”.`)}
${rule(`For the future, ${z('要')} (going to), ${z('会')} (will, likely) or ${z('快…了')} (about to): ${z('快下雨了')} “it’s about to rain”.`)}`,
    },
    {
      id: 'place', title: 'Places and directions',
      html: `
${rule(`${z('在')} + a place says where something is, or (before a verb) where it happens.`)}
${ex('我的手机在桌子上。', 'My phone is on the table.')}
${rule(`Position words come <b>after</b> the place: ${z('桌子上')} “table-on”, on the table; ${z('房间里')} in the room; ${z('门外')} outside the door; ${z('学校旁边')} next to the school.`)}
${rule(`${z('来')} is “to come” (towards the speaker), ${z('去')} “to go” (away). The place follows directly, with no “to”: ${z('去北京')} go to Beijing.`)}
${rule(`“From … to …” is ${z('从……到……')}.`)}
${ex('从我家到学校很近。', 'It’s close from my home to school.')}
${rule(`${z('来')} and ${z('去')} after a verb give its direction: ${z('进来')} come in, ${z('出去')} go out, ${z('回来')} come back, ${z('上去')} go up.`)}`,
    },
    {
      id: 'modals', title: 'Can, want, must',
      html: `
${table(['Word', 'Meaning', 'Example'], [
  [z('会'), 'can, having learned how; will (likely)', z('我会游泳。') + ' I can swim.'],
  [z('能'), 'can, being able or allowed', z('你明天能来吗？') + ' Can you come tomorrow?'],
  [z('可以'), 'may, can (permission)', z('我可以坐这儿吗？') + ' May I sit here?'],
  [z('想'), 'would like to, want to', z('我想喝水。') + ' I’d like some water.'],
  [z('要'), 'want (firmly); going to; need to', z('我要这个。') + ' I want this one.'],
  [z('应该'), 'should', z('你应该休息。') + ' You should rest.'],
  [z('得[dei3]'), 'must, have to', z('我得[dei3]走了。') + ' I have to go.'],
])}
${rule(`These go right before the verb, and ${z('不')} goes before them: ${z('我不会开车')} I can’t drive.`)}
${rule(`“Don’t have to” is ${z('不用')}, not 不要 (which means “don’t!”): ${z('你不用来')} you don’t have to come.`)}`,
    },
    {
      id: 'compare', title: 'Comparing',
      html: `
${rule(`A ${z('比')} B + describing word: A is more … than B. No ${z('很')} here.`)}
${ex('今天比昨天冷。', 'Today is colder than yesterday.')}
${rule(`Say how much more after it: ${z('他比我高一点儿')} he’s a little taller than me, ${z('…多了')} much more.`)}
${rule(`“Not as … as” is ${z('没有')}: ${z('我没有他高')} I’m not as tall as him.`)}
${rule(`“The same as” is ${z('跟……一样')}: ${z('我跟你一样高')} I’m as tall as you.`)}
${rule(`${z('更')} is “even more”, ${z('最')} is “the most”: ${z('最好')} the best.`)}`,
    },
    {
      id: 'complements', title: 'Complements',
      html: `
<p>Chinese often adds a second word after a verb to say how it turned out. English does the same with “up”, “out” or “through”.</p>
${rule(`A <b>result</b> after the verb says what came of it: ${z('看')} look → ${z('看见')} see; ${z('听')} listen → ${z('听懂')} understand (by listening); ${z('做完')} finish doing; ${z('找到')} find.`)}
${ex('我听懂了。', 'I understood (what I heard).')}
${rule(`${z('得')} or ${z('不')} in the middle says whether it <b>can</b> happen: ${z('听得懂')} can understand, ${z('听不懂')} can’t understand, ${z('看不见')} can’t see.`)}
${ex('我听不懂。', 'I don’t understand (what I hear).')}
${rule(`Verb + ${z('得')} + description says <b>how</b> it’s done: ${z('他跑得很快')} he runs fast, ${z('你说得很好')} you speak well.`)}`,
    },
    {
      id: 'ba', title: '把 and 被',
      html: `
${rule(`${z('把')} puts the object before the verb, to say what’s done to it: “take X and …”. It’s used when the action moves or changes something.`)}
${ex('请把门关上。', 'Please close the door.')}
${ex('我把作业做完了。', 'I finished my homework.')}
${rule(`${z('被')} makes a passive: “X was … by Y”. It’s mostly for things that went wrong.`)}
${ex('我的自行车被偷了。', 'My bike was stolen.')}`,
    },
    {
      id: 'patterns', title: 'Useful patterns',
      html: `
${rule(`${z('和')} joins nouns (“you and I”), never sentences. To join actions, just put them side by side, or use ${z('也')}, ${z('还')} or ${z('然后')}.`)}
${ex('我和我妹妹去了，还吃了饭。', 'My sister and I went, and we had a meal too.')}
${rule(`Many joining words come in pairs, one in each half of the sentence:`)}
${table(['Pair', 'Meaning', 'Example'], [
  [z('因为……所以……'), 'because … so …', z('因为下雨，所以我没去。')],
  [z('虽然……但是……'), 'although … (but) …', z('虽然很贵，但是很好。')],
  [z('如果……就……'), 'if … then …', z('如果你累，就休息吧。')],
  [z('一……就……'), 'as soon as …', z('我一到家就睡觉了。')],
  [z('先……然后……'), 'first … then …', z('先吃饭，然后去看电影。')],
  [z('又……又……'), 'both … and …', z('又便宜又好吃。')],
  [z('越来越……'), 'more and more …', z('天气越来越冷了。')],
])}
${rule(`${z('是……的')} around the details stresses when, where or how something happened (that you already know did): ${z('你是怎么来的？')} “How did you get here?”`)}
${ex('我是坐飞机来的。', 'I came by plane.')}
${rule(`${z('就')} means it happened sooner or more easily than expected; ${z('才')} later or with more trouble: ${z('他八点就来了')} he came as early as eight; ${z('他十点才来')} he didn’t come until ten.`)}`,
    },
    {
      id: 'dates', title: 'Dates, times and money',
      html: `
${rule(`Dates go from big to small: year, month, day. ${z('二〇二六年十二月十三日')} is 13 December 2026. Months are numbers: ${z('一月')} January, ${z('十二月')} December.`)}
${rule(`Weekdays are numbered from Monday: ${z('星期一')} Monday … ${z('星期六')} Saturday, and ${z('星期天')} Sunday.`)}
${rule(`Clock time: ${z('点')} for the hour, ${z('分')} for minutes, ${z('半')} for half past. ${z('三点半')} half past three.`)}
${rule(`Money is ${z('块')} in speech (${z('元')} in writing): ${z('十块钱')} ten yuan. ${z('多少钱？')} How much?`)}
${ex('现在几点？三点十分。', 'What time is it? Ten past three.')}`,
    },
    {
      id: 'phrases', title: 'Everyday phrases',
      html: `
${ex('你好！', 'Hello!')}
${ex('谢谢！不客气。', 'Thank you! You’re welcome.')}
${ex('对不起。没关系。', 'Sorry. That’s all right.')}
${ex('再见！', 'Goodbye!')}
${ex('我叫安娜。你叫什么名字？', 'My name is Anna. What’s your name?')}
${ex('很高兴认识你。', 'Nice to meet you.')}
${ex('我听不懂，请再说一遍。', 'I don’t understand, please say it again.')}
${ex('请说慢一点儿。', 'Please speak a little more slowly.')}
${ex('这个用中文怎么说？', 'How do you say this in Chinese?')}
${rule(`${z('您')} is a polite “you”, for older people and strangers you want to honour. ${z('请')} (please) goes at the start: ${z('请坐')} please sit down.`)}`,
    },
    {
      id: 'mistakes', title: 'Mistakes English speakers make',
      html: `
<ul>
  <li><b>Using 是 with describing words.</b> “I am tired” is ${z('我很累')}, not 我是累.</li>
  <li><b>Putting time at the end.</b> “I went yesterday” is ${z('我昨天去了')}, not 我去了昨天.</li>
  <li><b>Using 和 to join sentences.</b> ${z('和')} joins nouns only.</li>
  <li><b>Leaving out the measure word.</b> ${z('三本书')}, never 三书.</li>
  <li><b>Saying 二 for “two of”.</b> It’s ${z('两个')}.</li>
  <li><b>Using 不 for the past.</b> “I didn’t go” is ${z('我没去')}.</li>
  <li><b>Treating 了 as “-ed”.</b> It marks a finished action or a change, not past time: ${z('我昨天很忙')} has no ${z('了')}.</li>
  <li><b>Reading pinyin as English.</b> ${p('q')} is “ch”, ${p('x')} is close to “sh”, ${p('c')} is “ts”, ${p('zh')} is “j”.</li>
  <li><b>Learning words without their tones.</b> A wrong tone is a different word to a listener.</li>
</ul>`,
    },
  ];

  const links = [
    { title: 'Chinese Grammar Wiki', url: 'https://resources.allsetlearning.com/chinese/grammar/', by: 'AllSet Learning', about: 'The best free reference for Chinese grammar, sorted by level (A1 to C1) with many examples, each with pinyin and English.' },
    { title: 'Chinese Pronunciation Wiki', url: 'https://resources.allsetlearning.com/chinese/pronunciation/', by: 'AllSet Learning', about: 'Every sound and tone explained for English speakers, with the common mistakes.' },
    { title: 'Pinyin chart', url: 'https://yoyochinese.com/chinese-learning-tools/Mandarin-Chinese-pronunciation-lesson/pinyin-chart-table', by: 'Yoyo Chinese', about: 'Every syllable of Mandarin in one table: click any to hear it in all four tones.' },
    { title: 'Pinyin.info', url: 'https://pinyin.info/', by: 'Mark Swofford', about: 'Everything about pinyin: the spelling rules, where tone marks go, how words are written.' },
    { title: 'Hacking Chinese', url: 'https://www.hackingchinese.com/', by: 'Olle Linge', about: 'Clear advice on how to learn Chinese well: tones, characters, listening and keeping going.' },
    { title: 'Chinese (Mandarin)', url: 'https://en.wikibooks.org/wiki/Chinese_(Mandarin)', by: 'Wikibooks', about: 'An open textbook with lessons, grammar notes and dialogues.' },
    { title: 'Coffee Break Chinese', url: 'https://coffeebreaklanguages.com/coffeebreakchinese/', by: 'Coffee Break Languages', about: 'A free podcast course for beginners, lesson by lesson.' },
    { title: 'Mandarin Corner', url: 'https://www.mandarincorner.org/', by: 'Mandarin Corner', about: 'Free videos of natural Chinese sorted by level, with characters, pinyin and English: listening practice from early on.' },
    { title: 'Du Chinese', url: 'https://www.duchinese.net/', by: 'Du Chinese', about: 'Short graded stories from HSK 1 up, with audio and pinyin you can turn off; some free.' },
    { title: 'Pleco', url: 'https://www.pleco.com/', by: 'Pleco Software', about: 'The dictionary app almost every learner uses: look words up by typing, drawing or pointing the camera. The basic app is free.' },
    { title: 'MDBG Chinese dictionary', url: 'https://www.mdbg.net/chinese/dictionary', by: 'MDBG', about: 'A free online dictionary built on CC-CEDICT, the dictionary behind this folder’s meanings and pinyin.' },
    { title: 'HSK exams', url: 'https://www.chinesetest.cn/', by: 'Chinese Testing International', about: 'The official Chinese exams for learners: what each level means, with sample tests.' },
    { title: 'Hanzi Writer', url: 'https://hanziwriter.org/', by: 'David Chanin', about: 'Stroke-order animations for thousands of characters, from the same data as this folder’s writing pad.' },
    { title: 'Make Me a Hanzi', url: 'https://github.com/skishore/makemeahanzi', by: 'Shaunak Kishore', about: 'The open stroke-order and character data behind the writing pad and the Characters deck’s memory aids.' },
    { title: 'CC-CEDICT', url: 'https://cc-cedict.org/wiki/', by: 'MDBG and contributors', about: 'The open Chinese–English dictionary the word decks’ meanings, measure words and pinyin come from.' },
    { title: 'Tatoeba', url: 'https://tatoeba.org/', by: 'Tatoeba and its contributors', about: 'The collection of translated sentences the sentence decks come from. Search any word to see it used.' },
    { title: 'wordfreq', url: 'https://github.com/rspeer/wordfreq', by: 'Robyn Speer', about: 'The word frequencies used to put the words in order.' },
  ];

  return {
    title: 'A short guide to Mandarin Chinese',
    subtitle: `For English speakers starting from zero: how pinyin, the tones and the characters work, and how sentences are built, in ${n} rules`,
    intro: '<p>This is a quick map of the language, organised as numbered rules: enough to make sense of the cards and sentences in this folder. Every example has its pinyin, its English and a listen button. A pinyin converter is just below, and fuller guides, all free, are linked at the end.</p>',
    sections,
    links,
  };
};
