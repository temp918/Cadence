//! Mandarin helpers for Study.
//!
//! - The pinyin converter: any Chinese text gets its pinyin by splitting it into its likeliest
//!   words (ui/renderer/library/pinyin.json, from CC-CEDICT: each word read the way it's most often
//!   read, with how common it is) and reading each word. The ready-made cards already carry their pinyin
//!   (`rd`: one syllable per character; `py`: as it's written); anything else uses the converter.
//! - How a Chinese deck shows its text (the deck's `pinyin`): "over" (pinyin above each character,
//!   the default), "off" (characters only) or "only" (pinyin instead of the characters).
//! - Typed answers in characters or in pinyin, with tone marks, tone numbers ("ni3 hao3") or none.
//! - Literal English (the deck's `gloss`, the 英 switch): a word or two of English under each word
//!   (ui/renderer/library/gloss-zh.json, loaded when first needed).

use crate::js;
use crate::jv::J;
use crate::util::esc;
use serde_json::Value;
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::rc::Rc;

type Dict = Rc<HashMap<String, String>>;

thread_local! {
    static DICT: RefCell<Option<Dict>> = const { RefCell::new(None) };
    static LOADING: Cell<bool> = const { Cell::new(false) };
    static WAITING: RefCell<Vec<Box<dyn FnOnce()>>> = const { RefCell::new(Vec::new()) };
    static REDRAW: Cell<bool> = const { Cell::new(false) };
    static GLOSS: RefCell<Option<Dict>> = const { RefCell::new(None) };
    static GLOSS_LOADING: Cell<bool> = const { Cell::new(false) };
    /// Drawing a question that isn't answered yet: no English under the words (it would give it away).
    static HIDE_GLOSS: Cell<bool> = const { Cell::new(false) };
}

/// The converter's dictionary (about 2.7 MB, loaded once, when first needed).
pub async fn load() -> Option<Dict> {
    if let Some(d) = loaded() {
        return Some(d);
    }
    let text = js::fetch_text("library/pinyin.json").await?;
    let map: HashMap<String, String> = serde_json::from_str(&text).ok()?;
    let rc = Rc::new(map);
    DICT.with(|d| *d.borrow_mut() = Some(rc.clone()));
    Some(rc)
}
pub fn loaded() -> Option<Dict> {
    DICT.with(|d| d.borrow().clone())
}
/// Load the dictionary in the background and call `then` once it's there (not at all if it can't
/// be loaded). Calls made while it loads wait for the same load.
pub fn when_loaded(then: impl FnOnce() + 'static) {
    if loaded().is_some() {
        then();
        return;
    }
    WAITING.with(|w| w.borrow_mut().push(Box::new(then)));
    if LOADING.with(|l| l.replace(true)) {
        return;
    }
    wasm_bindgen_futures::spawn_local(async {
        let ok = load().await.is_some();
        LOADING.with(|l| l.set(false));
        let waiting: Vec<Box<dyn FnOnce()>> = WAITING.with(|w| std::mem::take(&mut *w.borrow_mut()));
        if ok {
            for f in waiting {
                f();
            }
        }
    });
}

pub fn is_han(c: char) -> bool {
    ('\u{3400}'..='\u{9fff}').contains(&c) || ('\u{f900}'..='\u{faff}').contains(&c) || c == '〇'
}
pub fn has_han(s: &str) -> bool {
    s.chars().any(is_han)
}

// ---------------------------------------------------------------- pinyin spelling

const MARKS: [(char, [char; 4]); 6] = [('a', ['ā', 'á', 'ǎ', 'à']), ('e', ['ē', 'é', 'ě', 'è']), ('i', ['ī', 'í', 'ǐ', 'ì']), ('o', ['ō', 'ó', 'ǒ', 'ò']), ('u', ['ū', 'ú', 'ǔ', 'ù']), ('ü', ['ǖ', 'ǘ', 'ǚ', 'ǜ'])];

/// One numbered syllable ("hao3", "lv4", "lu:4", "de5", "r5") with its tone mark ("hǎo", "lǜ").
pub fn mark(syl: &str) -> String {
    let (body, tone) = match syl.chars().last() {
        Some(d @ '0'..='5') => (&syl[..syl.len() - 1], d.to_digit(10).unwrap_or(5)),
        _ => (syl, 5),
    };
    let s = body.replace("u:", "ü").replace('v', "ü").replace("U:", "Ü").replace('V', "Ü");
    if s.eq_ignore_ascii_case("r") || tone == 0 || tone == 5 {
        return s;
    }
    let low: Vec<char> = s.to_lowercase().chars().collect();
    let chars: Vec<char> = s.chars().collect();
    // a or e takes the mark; in "ou" the o; otherwise the last vowel.
    let at = low
        .iter()
        .position(|c| *c == 'a' || *c == 'e')
        .or_else(|| low.windows(2).position(|w| w == ['o', 'u']))
        .or_else(|| low.iter().rposition(|c| "iouü".contains(*c)));
    let Some(at) = at else { return s };
    let Some((_, m)) = MARKS.iter().find(|(v, _)| *v == low[at]) else { return s };
    let mut ch = m[tone as usize - 1];
    if chars[at].is_uppercase() {
        ch = ch.to_uppercase().next().unwrap_or(ch);
    }
    chars.iter().enumerate().map(|(i, c)| if i == at { ch } else { *c }).collect()
}

/// Typed pinyin with tone numbers ("ni3 hao3", "lv4") → tone marks ("nǐ hǎo", "lǜ"). Anything else
/// stays as it is.
pub fn numbers_to_marks(text: &str) -> String {
    let mut out = String::new();
    let mut word = String::new();
    let flush = |w: &mut String, out: &mut String| {
        if !w.is_empty() {
            out.push_str(w);
            w.clear();
        }
    };
    for c in text.chars() {
        if c.is_ascii_alphabetic() || c == 'ü' || c == 'Ü' || c == ':' {
            word.push(c);
        } else if c.is_ascii_digit() && ('0'..='5').contains(&c) && word.chars().any(|x| "aeiouvüAEIOUVÜ".contains(x)) {
            word.push(c);
            out.push_str(&mark(&word));
            word.clear();
        } else {
            flush(&mut word, &mut out);
            out.push(c);
        }
    }
    flush(&mut word, &mut out);
    out
}

/// A word's syllables written together, with ' before one starting with a, o or e (xī'ān), and a
/// space before a capital (Tàipíng Yáng).
pub fn join_word(syls: &[String]) -> String {
    let mut out = String::new();
    for (i, s) in syls.iter().enumerate() {
        let first = s.chars().next().unwrap_or(' ');
        if i > 0 && first.is_uppercase() {
            out.push(' ');
        } else if i > 0 && "aoeāáǎàōóǒòēéěè".contains(first.to_lowercase().next().unwrap_or(' ')) {
            out.push('\'');
        }
        out.push_str(s);
    }
    out
}

// ---------------------------------------------------------------- the converter

/// A piece of text: a dictionary word with its numbered syllables, or anything else (`py` None).
pub struct Seg {
    pub text: String,
    pub py: Option<Vec<String>>,
}

/// A dictionary entry ("ni3 hao3|7"): its numbered syllables and how common it is (0–8).
fn entry(v: &str) -> (Vec<String>, u32) {
    let (py, f) = v.split_once('|').unwrap_or((v, "0"));
    (py.split(' ').map(String::from).collect(), f.parse().unwrap_or(0))
}

/// Split a run of Chinese characters into the likeliest words: each word costs less the more
/// common it is, a character outside the dictionary costs most, and the cheapest split wins (so
/// 说中文 is 说 + 中文, not 说中 + 文).
fn split(chars: &[char], dict: &HashMap<String, String>, out: &mut Vec<Seg>) {
    const UNKNOWN: u32 = 12;
    let n = chars.len();
    let mut best = vec![u32::MAX; n + 1];
    let mut from: Vec<Option<(usize, Option<Vec<String>>)>> = vec![None; n + 1];
    best[0] = 0;
    for i in 0..n {
        if best[i] == u32::MAX {
            continue;
        }
        for k in 1..=6.min(n - i) {
            let w: String = chars[i..i + k].iter().collect();
            let e = dict.get(&w).map(|v| entry(v)).filter(|(py, _)| py.len() == k);
            if e.is_none() && k > 1 {
                continue;
            }
            let c = best[i] + e.as_ref().map(|(_, f)| 10 - (*f).min(8)).unwrap_or(UNKNOWN);
            if c < best[i + k] {
                best[i + k] = c;
                from[i + k] = Some((i, e.map(|x| x.0)));
            }
        }
    }
    let mut segs = vec![];
    let mut j = n;
    while j > 0 {
        let Some((i, py)) = from[j].clone() else { break };
        segs.push(Seg { text: chars[i..j].iter().collect(), py });
        j = i;
    }
    segs.reverse();
    out.extend(segs);
}

/// Split text into words (Chinese) and the bits between them (anything else).
pub fn segment(text: &str, dict: &HashMap<String, String>) -> Vec<Seg> {
    let chars: Vec<char> = text.chars().collect();
    let mut out = vec![];
    let mut i = 0;
    while i < chars.len() {
        let han = is_han(chars[i]);
        let mut j = i;
        while j < chars.len() && is_han(chars[j]) == han {
            j += 1;
        }
        if han {
            split(&chars[i..j], dict, &mut out);
        } else {
            out.push(Seg { text: chars[i..j].iter().collect(), py: None });
        }
        i = j;
    }
    out
}

fn punct(c: char) -> Option<&'static str> {
    Some(match c {
        '，' | '、' => ",",
        '。' => ".",
        '？' => "?",
        '！' => "!",
        '：' => ":",
        '；' => ";",
        '“' | '”' | '「' | '」' | '《' | '》' => "\"",
        '‘' | '’' => "'",
        '（' => "(",
        '）' => ")",
        '～' => "~",
        _ => return None,
    })
}

/// Pinyin as it's written: each word's syllables together, words apart, punctuation in English.
/// `syl`: marked syllables, one per Chinese character ("" for one it doesn't know).
pub fn display(segs: &[Seg], syl: &[String]) -> String {
    let mut k = 0;
    let mut out = String::new();
    for t in segs {
        let han: Vec<char> = t.text.chars().filter(|c| is_han(*c)).collect();
        if !han.is_empty() {
            let w: Vec<String> = han
                .iter()
                .map(|_| {
                    let s = syl.get(k).cloned().filter(|s| !s.is_empty()).unwrap_or_else(|| "?".into());
                    k += 1;
                    s
                })
                .collect();
            if !out.is_empty() && !out.ends_with([' ', '(', '"']) {
                out.push(' ');
            }
            out.push_str(&join_word(&w));
        } else {
            for c in t.text.chars() {
                match punct(c) {
                    Some(p) => out.push_str(p),
                    None => out.push(c),
                }
            }
        }
    }
    // A space after , . ? ! : ; and none before them.
    let chars: Vec<char> = out.chars().collect();
    let mut tidy = String::new();
    for (i, c) in chars.iter().enumerate() {
        if c.is_whitespace() && chars.get(i + 1).is_some_and(|n| ",.?!:;)".contains(*n)) {
            continue;
        }
        if c.is_whitespace() && tidy.ends_with(' ') {
            continue;
        }
        tidy.push(*c);
        if ",.?!:;…".contains(*c) && chars.get(i + 1).is_some_and(|n| !n.is_whitespace() && !",.?!:;…\")'".contains(*n) && !n.is_ascii_digit()) {
            tidy.push(' ');
        }
    }
    tidy.trim().to_string()
}

/// The pinyin of any text with the converter: (marked syllables, one per Chinese character; the
/// pinyin as it's written). None until the dictionary is loaded.
pub fn convert(text: &str) -> Option<(Vec<String>, String)> {
    let dict = loaded()?;
    let segs = segment(text, &dict);
    let mut syl = vec![];
    for s in &segs {
        let n = s.text.chars().filter(|c| is_han(*c)).count();
        match &s.py {
            Some(p) => syl.extend(p.iter().map(|x| mark(x))),
            None => syl.extend(std::iter::repeat_n(String::new(), n)),
        }
    }
    let py = display(&segs, &syl);
    Some((syl, py))
}

// ---------------------------------------------------------------- literal English

/// The literal-English dictionary, once loaded.
pub fn gloss_loaded() -> Option<Dict> {
    GLOSS.with(|d| d.borrow().clone())
}
/// Load the literal-English dictionary (about 2.7 MB) in the background, then redraw.
fn load_gloss() {
    if gloss_loaded().is_some() || GLOSS_LOADING.with(|l| l.replace(true)) {
        return;
    }
    wasm_bindgen_futures::spawn_local(async {
        let map = js::fetch_text("library/gloss-zh.json").await.and_then(|t| serde_json::from_str::<HashMap<String, String>>(&t).ok());
        GLOSS_LOADING.with(|l| l.set(false));
        if let Some(m) = map {
            GLOSS.with(|d| *d.borrow_mut() = Some(Rc::new(m)));
            crate::views::cards::rerender_pub();
        }
    });
}
/// Whether a deck shows literal English under its Chinese.
pub fn gloss_on(set: &Value) -> bool {
    is_zh(set) && set.b("gloss")
}
/// Draw something without the literal English (a question not yet answered).
pub fn without_gloss<R>(f: impl FnOnce() -> R) -> R {
    let before = HIDE_GLOSS.with(|h| h.replace(true));
    let r = f();
    HIDE_GLOSS.with(|h| h.set(before));
    r
}
/// The English for a word: its own, else its characters' one by one.
pub fn gloss_of(word: &str, gl: &HashMap<String, String>) -> String {
    if let Some(g) = gl.get(word) {
        return g.clone();
    }
    word.chars().filter_map(|c| gl.get(&c.to_string()).cloned()).collect::<Vec<_>>().join(" + ")
}
/// Chinese text word by word, each with its English under it, in the deck's pinyin mode. None
/// until both dictionaries are loaded (they're fetched then).
fn gloss_html(m: &str, text: &str, rd: &str, py: &str) -> Option<String> {
    let (Some(dict), Some(gl)) = (loaded(), gloss_loaded()) else {
        load_gloss();
        if loaded().is_none() && !REDRAW.with(|r| r.replace(true)) {
            when_loaded(|| {
                REDRAW.with(|r| r.set(false));
                crate::views::cards::rerender_pub();
            });
        }
        return None;
    };
    let syl = if m == "off" { vec![] } else { reading(text, rd, py)?.0 };
    let mut out = String::from(r#"<span class="zg-line" lang="zh">"#);
    let mut k = 0;
    for seg in segment(text, &dict) {
        let chars: Vec<char> = seg.text.chars().collect();
        if !chars.first().is_some_and(|c| is_han(*c)) {
            let t: String = if m == "only" { chars.iter().map(|c| punct(*c).map(String::from).unwrap_or_else(|| c.to_string())).collect() } else { seg.text.clone() };
            out.push_str(&format!(r#"<span class="zg-p">{}</span>"#, esc(&t)));
            continue;
        }
        let ss: Vec<String> = (0..chars.len()).map(|i| syl.get(k + i).cloned().unwrap_or_default()).collect();
        k += chars.len();
        let word = match m {
            "off" => esc(&seg.text),
            "only" if ss.iter().all(|x| !x.is_empty()) => format!(r#"<span class="py-only" lang="zh-Latn">{}</span>"#, esc(&join_word(&ss))),
            _ => chars
                .iter()
                .zip(&ss)
                .map(|(c, x)| if x.is_empty() { esc(&c.to_string()) } else { format!("<ruby>{}<rt>{}</rt></ruby>", esc(&c.to_string()), esc(x)) })
                .collect(),
        };
        let g = gloss_of(&seg.text, &gl);
        out.push_str(&format!(r#"<span class="zg"><span class="zg-w">{word}</span><span class="zg-e" lang="en">{}</span></span>"#, if g.is_empty() { "&nbsp;".to_string() } else { esc(&g) }));
    }
    out.push_str("</span>");
    Some(out)
}

// ---------------------------------------------------------------- showing a deck

pub fn is_zh(set: &Value) -> bool {
    set.s("lang") == "zh"
}

/// How a deck shows Chinese: "over" (pinyin above the characters), "off" or "only" (pinyin alone).
pub fn mode(set: &Value) -> &'static str {
    match set.s("pinyin") {
        "off" => "off",
        "only" => "only",
        _ => "over",
    }
}
pub const MODES: [(&str, &str, &str); 3] = [
    ("over", "Pinyin above", "Characters with pinyin above them"),
    ("off", "Characters only", "Characters without pinyin, to practise reading them"),
    ("only", "Pinyin only", "Pinyin in place of the characters"),
];
pub fn next_mode(m: &str) -> &'static str {
    match m {
        "over" => "off",
        "off" => "only",
        _ => "over",
    }
}
pub fn mode_label(m: &str) -> &'static str {
    MODES.iter().find(|x| x.0 == m).map(|x| x.1).unwrap_or("Pinyin above")
}

/// The syllables and written pinyin of a text: from the card when it has them, else the converter.
fn reading(text: &str, rd: &str, py: &str) -> Option<(Vec<String>, String)> {
    let n = text.chars().filter(|c| is_han(*c)).count();
    let syl: Vec<String> = rd.split(' ').map(String::from).collect();
    if !rd.trim().is_empty() && syl.len() == n {
        let py = if py.is_empty() {
            match loaded() {
                Some(d) => display(&segment(text, &d), &syl),
                None => join_word(&syl),
            }
        } else {
            py.to_string()
        };
        return Some((syl, py));
    }
    convert(text)
}

/// Chinese text as HTML in the deck's mode. Without pinyin yet (the dictionary still loading), the
/// characters show alone and the dictionary is fetched.
pub fn html(set: &Value, text: &str, rd: &str, py: &str) -> String {
    if !has_han(text) {
        return esc(text);
    }
    let m = mode(set);
    if gloss_on(set) && !HIDE_GLOSS.with(|h| h.get()) {
        if let Some(h) = gloss_html(m, text, rd, py) {
            return h;
        }
    }
    if m == "off" {
        return format!(r#"<span lang="zh">{}</span>"#, esc(text));
    }
    let Some((syl, py)) = reading(text, rd, py) else {
        // Show it again once the converter can read it (one redraw however many texts wait).
        if !REDRAW.with(|r| r.replace(true)) {
            when_loaded(|| {
                REDRAW.with(|r| r.set(false));
                crate::views::cards::rerender_pub();
            });
        }
        return format!(r#"<span lang="zh">{}</span>"#, esc(text));
    };
    if m == "only" {
        return format!(r#"<span class="py-only" lang="zh-Latn">{}</span>"#, esc(&py));
    }
    let mut out = String::from(r#"<span lang="zh">"#);
    let mut k = 0;
    for c in text.chars() {
        if is_han(c) {
            let s = syl.get(k).cloned().unwrap_or_default();
            k += 1;
            if s.is_empty() {
                out.push_str(&esc(&c.to_string()));
            } else {
                out.push_str(&format!("<ruby>{}<rt>{}</rt></ruby>", esc(&c.to_string()), esc(&s)));
            }
        } else {
            out.push_str(&esc(&c.to_string()));
        }
    }
    out.push_str("</span>");
    out
}

pub fn card_html(set: &Value, card: &Value) -> String {
    html(set, card.s("term"), card.s("rd"), card.s("py"))
}
pub fn example_html(set: &Value, card: &Value) -> String {
    html(set, card.s("ex"), card.s("exRd"), card.s("exPy"))
}
/// Text from a Chinese deck: one of its terms with that card's pinyin, anything else converted.
pub fn text_html(set: &Value, text: &str) -> String {
    if !has_han(text) {
        return esc(text);
    }
    if let Some(c) = set.arr("cards").iter().find(|c| c.s("term") == text) {
        return card_html(set, c);
    }
    html(set, text, "", "")
}
/// A card's pinyin as it's written ("nǐ hǎo"), if it has or can get one.
pub fn pinyin_of(card: &Value) -> Option<String> {
    reading(card.s("term"), card.s("rd"), card.s("py")).map(|x| x.1)
}

// ---------------------------------------------------------------- typed answers

/// Pinyin split into its letters and its tones: "nǐ hǎo", "ni3hao3" and "Ni3 hao3" all give
/// ("nihao", "33"); a neutral tone (no mark, 5 or 0) adds no tone.
pub fn letters_tones(s: &str) -> (String, String) {
    let mut letters = String::new();
    let mut tones = String::new();
    let s = s.to_lowercase().replace("u:", "ü");
    for c in s.chars() {
        if let Some((v, t)) = MARKS.iter().find_map(|(v, m)| m.iter().position(|x| *x == c).map(|t| (*v, t + 1))) {
            letters.push(if v == 'ü' { 'v' } else { v });
            tones.push(char::from_digit(t as u32, 10).unwrap_or('5'));
        } else if c == 'ü' || c == 'v' {
            letters.push('v');
        } else if c.is_ascii_alphabetic() {
            letters.push(c);
        } else if ('1'..='4').contains(&c) {
            tones.push(c);
        }
    }
    (letters, tones)
}

/// How a typed answer matches a Chinese card: "exact" (its characters, or its pinyin with the right
/// tones, marks or numbers), "tones" (the right sounds with tones missing or wrong) or "wrong".
pub fn grade(typed: &str, card: &Value) -> &'static str {
    let t: String = typed.chars().filter(|c| !c.is_whitespace()).collect();
    if t.is_empty() {
        return "wrong";
    }
    let term: String = card.s("term").chars().filter(|c| !c.is_whitespace() && !matches!(c, '。' | '？' | '！' | '，')).collect();
    let t_plain: String = t.chars().filter(|c| !matches!(c, '。' | '？' | '！' | '，')).collect();
    if t_plain == term {
        return "exact";
    }
    if has_han(&t) {
        return "wrong";
    }
    let Some(py) = pinyin_of(card) else { return "wrong" };
    let (tl, tt) = letters_tones(&t);
    let (pl, pt) = letters_tones(&py);
    if tl.is_empty() || tl != pl {
        return "wrong";
    }
    if tt == pt {
        "exact"
    } else {
        "tones"
    }
}

// ---------------------------------------------------------------- listening

/// One syllable with a tone mark ("hǎo") → its letters and tone ("hao", 3); a neutral one is tone 5.
fn split_tone(s: &str) -> Option<(String, u8)> {
    let mut base = String::new();
    let mut tone = 5u8;
    for c in s.to_lowercase().chars() {
        if let Some((v, t)) = MARKS.iter().find_map(|(v, m)| m.iter().position(|x| *x == c).map(|t| (*v, t as u8 + 1))) {
            base.push(v);
            tone = t;
        } else if c.is_alphabetic() {
            base.push(c);
        } else {
            return None;
        }
    }
    if base.is_empty() || base == "r" {
        return None;
    }
    Some((base, tone))
}
/// A word whose tones can be asked (1 to 4 characters, each with its syllable): each syllable's letters
/// and its tone as written (5 = neutral).
pub fn tone_syllables(card: &Value) -> Option<Vec<(String, u8)>> {
    let term: Vec<char> = card.s("term").trim().chars().collect();
    if term.is_empty() || term.len() > 4 || !term.iter().all(|c| is_han(*c)) {
        return None;
    }
    let syl: Vec<&str> = card.s("rd").split(' ').filter(|x| !x.is_empty()).collect();
    if syl.len() != term.len() {
        return None;
    }
    syl.iter().map(|s| split_tone(s)).collect()
}
/// The tones that count for each syllable: as written first, then as it's said (two 3rd tones: the
/// first is said 2nd; 不 and 一 change before another tone) and, for a light (neutral) syllable, the
/// character's own tone.
pub fn tone_choices(card: &Value) -> Option<Vec<Vec<u8>>> {
    let syl = tone_syllables(card)?;
    let chars: Vec<char> = card.s("term").trim().chars().collect();
    let n = syl.len();
    let mut out = vec![];
    for i in 0..n {
        let t = syl[i].1;
        let next = syl.get(i + 1).map(|x| x.1);
        let mut ok = vec![t];
        if t == 3 && next == Some(3) {
            ok.push(2);
        }
        if chars[i] == '不' && t == 4 && next == Some(4) {
            ok.push(2);
        }
        if chars[i] == '一' && t == 1 {
            match next {
                Some(4) => ok.push(2),
                Some(1..=3) => ok.push(4),
                _ => {}
            }
        }
        if t == 5 {
            if let Some(own) = loaded().and_then(|d| d.get(&chars[i].to_string()).cloned()) {
                let first = own.split(['|', ' ']).next().unwrap_or("");
                if let Some(d) = first.chars().last().and_then(|c| c.to_digit(10)).filter(|d| (1..=4).contains(d)) {
                    ok.push(d as u8);
                }
            }
        }
        out.push(ok);
    }
    Some(out)
}
/// Grade picked tones ("34"): "exact" (as written), "spoken" (as it's said, which counts) or "wrong".
pub fn grade_tones(given: &str, card: &Value) -> &'static str {
    let Some(choices) = tone_choices(card) else { return "wrong" };
    let picked: Vec<u8> = given.chars().filter_map(|c| c.to_digit(10)).map(|d| d as u8).collect();
    if picked.len() != choices.len() {
        return "wrong";
    }
    if picked.iter().zip(&choices).all(|(p, c)| *p == c[0]) {
        "exact"
    } else if picked.iter().zip(&choices).all(|(p, c)| c.contains(p)) {
        "spoken"
    } else {
        "wrong"
    }
}
/// Picked tones as pinyin: "34" on 好看 → "hǎo kàn".
pub fn tones_text(given: &str, card: &Value) -> String {
    let Some(syl) = tone_syllables(card) else { return given.to_string() };
    let picked: Vec<char> = given.chars().collect();
    syl.iter().enumerate().map(|(i, (b, _))| match picked.get(i) { Some(d) => mark(&format!("{b}{d}")), None => format!("{b}?") }).collect::<Vec<_>>().join(" ")
}
/// The letters, digits and characters of a text, for comparing what was typed with what was said.
fn plain_chars(s: &str) -> Vec<char> {
    s.chars()
        .map(|c| match c {
            '０'..='９' => char::from_u32(c as u32 - '０' as u32 + '0' as u32).unwrap_or(c),
            _ => c,
        })
        .filter(|c| is_han(*c) || c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_lowercase())
        .collect()
}
fn edits(a: &[char], b: &[char]) -> usize {
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut cur = vec![i; b.len() + 1];
        for j in 1..=b.len() {
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + usize::from(a[i - 1] != b[j - 1]));
        }
        prev = cur;
    }
    prev[b.len()]
}
/// Grade a dictation: what was heard, typed in characters or in pinyin. "exact"; "typo" (a slip
/// or two in a longer sentence, which counts); "tones" (pinyin with the right sounds, tones missing
/// or wrong, which counts); or "wrong". Punctuation and spaces never matter.
pub fn grade_dictation(typed: &str, card: &Value) -> &'static str {
    let t = plain_chars(typed);
    if t.is_empty() {
        return "wrong";
    }
    if has_han(typed) {
        let a = plain_chars(card.s("term"));
        if t == a {
            return "exact";
        }
        let allowed = if a.len() >= 16 { 2 } else if a.len() >= 6 { 1 } else { 0 };
        return if allowed > 0 && edits(&t, &a) <= allowed { "typo" } else { "wrong" };
    }
    let Some(py) = pinyin_of(card) else { return "wrong" };
    let (tl, tt) = letters_tones(typed);
    let (pl, pt) = letters_tones(&py);
    if tl.is_empty() {
        return "wrong";
    }
    if tl == pl {
        return if tt == pt { "exact" } else { "tones" };
    }
    let (tc, pc): (Vec<char>, Vec<char>) = (tl.chars().collect(), pl.chars().collect());
    let allowed = if pc.len() >= 30 { 2 } else if pc.len() >= 10 { 1 } else { 0 };
    if allowed > 0 && edits(&tc, &pc) <= allowed {
        "typo"
    } else {
        "wrong"
    }
}
/// The sentence with what the typed answer left out or got wrong marked (characters typed only).
pub fn dictation_diff_html(typed: &str, answer: &str) -> Option<String> {
    if !has_han(typed) {
        return None;
    }
    let t = plain_chars(typed);
    let a: Vec<char> = answer.chars().collect();
    let ai: Vec<usize> = (0..a.len()).filter(|&i| !plain_chars(&a[i].to_string()).is_empty()).collect();
    let av: Vec<char> = ai.iter().map(|&i| plain_chars(&a[i].to_string())[0]).collect();
    // Longest common subsequence: the characters typed right, in order.
    let (n, m) = (av.len(), t.len());
    let mut l = vec![vec![0u16; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            l[i][j] = if av[i] == t[j] { l[i + 1][j + 1] + 1 } else { l[i + 1][j].max(l[i][j + 1]) };
        }
    }
    let mut hit = vec![false; n];
    let (mut i, mut j) = (0, 0);
    while i < n && j < m {
        if av[i] == t[j] {
            hit[i] = true;
            i += 1;
            j += 1;
        } else if l[i + 1][j] >= l[i][j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    let mut out = String::new();
    let mut k = 0;
    for (idx, c) in a.iter().enumerate() {
        let s = esc(&c.to_string());
        if ai.get(k) == Some(&idx) {
            if hit[k] {
                out.push_str(&s);
            } else {
                out.push_str(&format!("<mark>{s}</mark>"));
            }
            k += 1;
        } else {
            out.push_str(&s);
        }
    }
    Some(format!(r#"<span lang="zh" class="dict-diff">{out}</span>"#))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn marks() {
        assert_eq!(mark("hao3"), "hǎo");
        assert_eq!(mark("lv4"), "lǜ");
        assert_eq!(mark("lu:4"), "lǜ");
        assert_eq!(mark("xiong2"), "xióng");
        assert_eq!(mark("gou3"), "gǒu");
        assert_eq!(mark("gui4"), "guì");
        assert_eq!(mark("liu2"), "liú");
        assert_eq!(mark("de5"), "de");
        assert_eq!(mark("r5"), "r");
        assert_eq!(mark("Zhong1"), "Zhōng");
        assert_eq!(numbers_to_marks("ni3 hao3, wo3 shi4 lv4"), "nǐ hǎo, wǒ shì lǜ");
        assert_eq!(numbers_to_marks("Xi1'an1"), "Xī'ān");
    }
    #[test]
    fn converts() {
        let mut d = HashMap::new();
        for (w, p) in [("我", "wo3|8"), ("喜欢", "xi3 huan5|6"), ("吃", "chi1|6"), ("苹果", "ping2 guo3|5"), ("西安", "Xi1 an1|5"), ("银行", "yin2 hang2|5"), ("行", "xing2|6"), ("说", "shuo1|7"), ("说中", "shuo1 zhong4|2"), ("中文", "Zhong1 wen2|5"), ("文", "wen2|5")] {
            d.insert(w.to_string(), p.to_string());
        }
        let segs = segment("我喜欢吃苹果。", &d);
        let syl: Vec<String> = segs.iter().flat_map(|s| s.py.clone().unwrap_or_default()).map(|x| mark(&x)).collect();
        assert_eq!(display(&segs, &syl), "wǒ xǐhuan chī píngguǒ.");
        let segs = segment("西安银行，行！", &d);
        let syl: Vec<String> = segs.iter().flat_map(|s| s.py.clone().unwrap_or_default()).map(|x| mark(&x)).collect();
        assert_eq!(display(&segs, &syl), "Xī'ān yínháng, xíng!");
        let segs = segment("我说中文", &d);
        let syl: Vec<String> = segs.iter().flat_map(|s| s.py.clone().unwrap_or_default()).map(|x| mark(&x)).collect();
        assert_eq!(display(&segs, &syl), "wǒ shuō Zhōngwén");
    }
    #[test]
    fn answers() {
        let card = serde_json::json!({ "term": "你好", "rd": "nǐ hǎo", "py": "nǐhǎo" });
        assert_eq!(grade("你好", &card), "exact");
        assert_eq!(grade("nǐ hǎo", &card), "exact");
        assert_eq!(grade("ni3hao3", &card), "exact");
        assert_eq!(grade("Ni3 Hao3", &card), "exact");
        assert_eq!(grade("nihao", &card), "tones");
        assert_eq!(grade("ni2hao3", &card), "tones");
        assert_eq!(grade("nihau", &card), "wrong");
        assert_eq!(grade("您好", &card), "wrong");
        let card = serde_json::json!({ "term": "喜欢", "rd": "xǐ huan", "py": "xǐhuan" });
        assert_eq!(grade("xi3huan5", &card), "exact");
        assert_eq!(grade("xi3huan", &card), "exact");
        let card = serde_json::json!({ "term": "你好", "rd": "nǐ hǎo", "py": "nǐhǎo" });
        assert_eq!(grade_tones("33", &card), "exact");
        assert_eq!(grade_tones("23", &card), "spoken");
        assert_eq!(grade_tones("34", &card), "wrong");
        assert_eq!(tones_text("23", &card), "ní hǎo");
        let card = serde_json::json!({ "term": "不是", "rd": "bù shì", "py": "bùshì" });
        assert_eq!(grade_tones("44", &card), "exact");
        assert_eq!(grade_tones("24", &card), "spoken");
        let card = serde_json::json!({ "term": "我很好。", "rd": "wǒ hěn hǎo", "py": "wǒ hěn hǎo." });
        assert_eq!(grade_dictation("我很好", &card), "exact");
        assert_eq!(grade_dictation("wo3 hen3 hao3", &card), "exact");
        assert_eq!(grade_dictation("wo hen hao", &card), "tones");
        assert_eq!(grade_dictation("我很忙", &card), "wrong");
        let card = serde_json::json!({ "term": "我们明天一起去看电影吧。", "rd": "", "py": "" });
        assert_eq!(grade_dictation("我们明天一起去看电影吗", &card), "typo");
        assert_eq!(dictation_diff_html("我们明天去看电影吧", "我们明天一起去看电影吧。").unwrap(), r#"<span lang="zh" class="dict-diff">我们明天<mark>一</mark><mark>起</mark>去看电影吧。</span>"#);
        let card = serde_json::json!({ "term": "女", "rd": "nǚ", "py": "nǚ" });
        assert_eq!(grade("nv3", &card), "exact");
        assert_eq!(grade("nü3", &card), "exact");
        assert_eq!(grade("nu:3", &card), "exact");
    }
}
