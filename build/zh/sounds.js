// The first Chinese deck: the sounds of Mandarin as pinyin spells them, for an English speaker.
// Each card: the pinyin, how it sounds (in English terms), and a word that uses it, read aloud.
// [term, how it sounds, example characters, their pinyin, English, note]
'use strict';

const TONES = [
  ['mā', 'Tone 1: high and level, held steady like singing a note', '妈', 'mā', 'mom', 'the mark ˉ'],
  ['má', 'Tone 2: rising, like a surprised “huh?”', '麻', 'má', 'numb; hemp', 'the mark ˊ'],
  ['mǎ', 'Tone 3: low, dipping (in a sentence, usually just low)', '马', 'mǎ', 'horse', 'the mark ˇ'],
  ['mà', 'Tone 4: falling sharply, like a firm “No!”', '骂', 'mà', 'to scold', 'the mark ˋ'],
  ['ma', 'Neutral tone: short and light, no mark', '吗', 'ma', '(turns a sentence into a yes/no question)', 'no mark'],
];

const INITIALS = [
  ['b', 'like the p in “spy”: no puff of air (not a full English b)', '爸', 'bà', 'dad'],
  ['p', 'like the p in “pie”, with a strong puff of air', '怕', 'pà', 'to be afraid'],
  ['m', 'like the m in “me”', '买', 'mǎi', 'to buy'],
  ['f', 'like the f in “fun”', '饭', 'fàn', 'meal; cooked rice'],
  ['d', 'like the t in “sty”: no puff of air', '大', 'dà', 'big'],
  ['t', 'like the t in “top”, with a puff of air', '他', 'tā', 'he; him'],
  ['n', 'like the n in “no”', '你', 'nǐ', 'you'],
  ['l', 'like the l in “let”', '来', 'lái', 'to come'],
  ['g', 'like the k in “sky”: no puff, so it sounds like a soft g', '哥', 'gē', 'older brother'],
  ['k', 'like the k in “kite”, with a puff of air', '看', 'kàn', 'to look; to watch'],
  ['h', 'a raspy h, like the ch in Scottish “loch”', '好', 'hǎo', 'good'],
  ['j', 'like the j in “jeep”, tongue tip down behind the lower teeth', '家', 'jiā', 'home; family'],
  ['q', 'like the ch in “cheese”, tongue tip down, with a puff of air (never “kw”)', '七', 'qī', 'seven'],
  ['x', 'between s and sh: like “she” said with a wide smile', '谢', 'xiè', 'to thank'],
  ['zh', 'like the j in “judge”, tongue tip curled back', '中', 'zhōng', 'middle'],
  ['ch', 'like the ch in “church”, tongue tip curled back, with a puff', '吃', 'chī', 'to eat'],
  ['sh', 'like the sh in “shirt”, tongue tip curled back', '是', 'shì', 'to be'],
  ['r', 'between the r in “run” and the s in “pleasure”, tongue curled back', '人', 'rén', 'person'],
  ['z', 'like the ds in “kids” (not a buzzing z)', '在', 'zài', 'at; in'],
  ['c', 'like the ts in “cats”, with a puff of air', '菜', 'cài', 'dish; vegetable'],
  ['s', 'like the s in “sun”', '三', 'sān', 'three'],
  ['y', 'like the y in “yes”: how i, in and ing are spelled at the start of a syllable', '也', 'yě', 'also'],
  ['w', 'like the w in “way”: how u is spelled at the start of a syllable', '我', 'wǒ', 'I; me'],
];

const FINALS = [
  ['a', 'like the a in “father”', '他', 'tā', 'he; him'],
  ['o', 'like “aw”, with a slight w before it (bo sounds like “bwaw”)', '破', 'pò', 'broken'],
  ['e', 'like the “uh” in “duh”, from the back of the throat', '饿', 'è', 'hungry'],
  ['i', 'like the ee in “see”', '一', 'yī', 'one'],
  ['zi ci si', 'after z, c and s the i isn’t “ee”: hold the buzz of the consonant', '四', 'sì', 'four'],
  ['zhi chi shi ri', 'after zh, ch, sh and r the i isn’t “ee”: a buzzing, r-like sound', '是', 'shì', 'to be'],
  ['u', 'like the oo in “food”', '不', 'bù', 'not'],
  ['ü', 'say “ee” with your lips rounded tight (like German ü, French u)', '女', 'nǚ', 'woman; female'],
  ['ju qu xu yu', 'after j, q, x and y the u is really ü: the dots are left off', '去', 'qù', 'to go'],
  ['ai', 'like “eye”', '爱', 'ài', 'to love'],
  ['ei', 'like the ay in “say”', '黑', 'hēi', 'black'],
  ['ao', 'like the ow in “cow”', '好', 'hǎo', 'good'],
  ['ou', 'like the o in “go”', '走', 'zǒu', 'to walk; to leave'],
  ['an', 'like “ahn”, the a of “father” + n', '饭', 'fàn', 'meal; cooked rice'],
  ['en', 'like the un in “under” + n', '门', 'mén', 'door'],
  ['ang', 'like “ahng”, the a of “father” + ng', '忙', 'máng', 'busy'],
  ['eng', 'like the ung in “lung”', '冷', 'lěng', 'cold'],
  ['ong', 'like “oong”, the oo of “book” + ng', '中', 'zhōng', 'middle'],
  ['er', 'like “are” with the tongue curled back', '二', 'èr', 'two'],
  ['ia (ya)', 'like the ya in “yard”', '家', 'jiā', 'home; family'],
  ['ie (ye)', 'like the ye in “yes”', '谢', 'xiè', 'to thank'],
  ['iao (yao)', 'like the yow in “yowl”', '小', 'xiǎo', 'small'],
  ['iu (you)', 'like “yo”: written iu after a consonant (liu is “lyo”)', '六', 'liù', 'six'],
  ['ian (yan)', 'like “yen”, not “yan”', '钱', 'qián', 'money'],
  ['in (yin)', 'like the een in “seen”', '今', 'jīn', 'now; today'],
  ['iang (yang)', 'like “yahng”', '想', 'xiǎng', 'to think; to want'],
  ['ing (ying)', 'like the ing in “sing”', '听', 'tīng', 'to listen'],
  ['iong (yong)', 'like “yoong”', '用', 'yòng', 'to use'],
  ['ua (wa)', 'like the wa in “water”', '花', 'huā', 'flower'],
  ['uo (wo)', 'like “waw”', '说', 'shuō', 'to say; to speak'],
  ['uai (wai)', 'like “why”', '快', 'kuài', 'fast'],
  ['ui (wei)', 'like “way”: written ui after a consonant (dui is “dway”)', '对', 'duì', 'correct; right'],
  ['uan (wan)', 'like “wahn” (after j, q, x, y it’s üan: “ywen”)', '晚', 'wǎn', 'late; evening'],
  ['un (wen)', 'like “wun”: written un after a consonant (dun is “dwun”)', '问', 'wèn', 'to ask'],
  ['uang (wang)', 'like “wahng”', '黄', 'huáng', 'yellow'],
  ['üe (yue)', 'ü followed by the e of “yet”', '月', 'yuè', 'moon; month'],
  ['üan (yuan)', 'ü followed by “en”: “ywen”', '远', 'yuǎn', 'far'],
  ['ün (yun)', 'ü followed by n', '云', 'yún', 'cloud'],
];

const CHANGES = [
  ['nǐ hǎo → ní hǎo', 'Two 3rd tones in a row: the first is said as a 2nd tone (still written as a 3rd)', '你好', 'nǐ hǎo', 'hello'],
  ['bù → bú', '不 (bù, not) is said bú before a 4th tone', '不是', 'bú shì', 'is not'],
  ['yī → yí / yì', '一 (yī, one) is said yí before a 4th tone and yì before the others', '一个', 'yí ge', 'one (of something)'],
];

function cards() {
  const out = [];
  const add = (kind, [term, def, ex, exPy, exT, note], i) => {
    const c = { id: `zhsound-${kind}-${i + 1}`, term, def, say: ex, ex, exRd: exPy.split(' ').length === [...ex].length ? exPy : '', exPy, exT };
    if (note) c.note = note;
    out.push(c);
  };
  TONES.forEach((x, i) => add('tone', x, i));
  INITIALS.forEach((x, i) => add('initial', [...x, 'starts a syllable'], i));
  FINALS.forEach((x, i) => add('final', [...x, 'ends a syllable'], i));
  CHANGES.forEach((x, i) => add('change', [...x, 'a tone change in speech'], i));
  return out;
}

module.exports = { cards };
