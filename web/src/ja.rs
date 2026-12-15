//! Japanese helpers for Study: kana → romaji (the same spelling the ready-made decks use, so
//! とうきょう is "toukyou"), and loose matching of typed answers in romaji, kana or kanji.

fn base(c: char) -> Option<&'static str> {
    Some(match c {
        'あ' => "a", 'い' => "i", 'う' => "u", 'え' => "e", 'お' => "o",
        'か' => "ka", 'き' => "ki", 'く' => "ku", 'け' => "ke", 'こ' => "ko",
        'さ' => "sa", 'し' => "shi", 'す' => "su", 'せ' => "se", 'そ' => "so",
        'た' => "ta", 'ち' => "chi", 'つ' => "tsu", 'て' => "te", 'と' => "to",
        'な' => "na", 'に' => "ni", 'ぬ' => "nu", 'ね' => "ne", 'の' => "no",
        'は' => "ha", 'ひ' => "hi", 'ふ' => "fu", 'へ' => "he", 'ほ' => "ho",
        'ま' => "ma", 'み' => "mi", 'む' => "mu", 'め' => "me", 'も' => "mo",
        'や' => "ya", 'ゆ' => "yu", 'よ' => "yo",
        'ら' => "ra", 'り' => "ri", 'る' => "ru", 'れ' => "re", 'ろ' => "ro",
        'わ' => "wa", 'ゐ' => "i", 'ゑ' => "e", 'を' => "o", 'ん' => "n",
        'が' => "ga", 'ぎ' => "gi", 'ぐ' => "gu", 'げ' => "ge", 'ご' => "go",
        'ざ' => "za", 'じ' => "ji", 'ず' => "zu", 'ぜ' => "ze", 'ぞ' => "zo",
        'だ' => "da", 'ぢ' => "ji", 'づ' => "zu", 'で' => "de", 'ど' => "do",
        'ば' => "ba", 'び' => "bi", 'ぶ' => "bu", 'べ' => "be", 'ぼ' => "bo",
        'ぱ' => "pa", 'ぴ' => "pi", 'ぷ' => "pu", 'ぺ' => "pe", 'ぽ' => "po", 'ゔ' => "vu",
        'ぁ' => "a", 'ぃ' => "i", 'ぅ' => "u", 'ぇ' => "e", 'ぉ' => "o", 'ゎ' => "wa",
        'ゃ' => "ya", 'ゅ' => "yu", 'ょ' => "yo",
        _ => return None,
    })
}

/// Katakana → hiragana (ー stays).
pub fn to_hira(s: &str) -> String {
    s.chars().map(|c| if ('\u{30a1}'..='\u{30f6}').contains(&c) { char::from_u32(c as u32 - 0x60).unwrap_or(c) } else { c }).collect()
}
pub fn is_kana(c: char) -> bool {
    ('\u{3041}'..='\u{30ff}').contains(&c)
}
pub fn is_kanji(c: char) -> bool {
    ('\u{3400}'..='\u{9fff}').contains(&c) || c == '々'
}
/// Whether text has any Japanese in it.
pub fn has_japanese(s: &str) -> bool {
    s.chars().any(|c| is_kana(c) || is_kanji(c))
}

fn at(s: &[char], i: usize) -> (String, usize) {
    let c = s[i];
    let n = s.get(i + 1).copied();
    let Some(b) = base(c) else { return (String::new(), 1) };
    if let Some(n) = n {
        let yv = match n {
            'ゃ' => Some('a'),
            'ゅ' => Some('u'),
            'ょ' => Some('o'),
            _ => None,
        };
        if let Some(v) = yv {
            if "きぎしじちぢにひびぴみり".contains(c) {
                return match c {
                    'し' => (format!("sh{v}"), 2),
                    'ち' => (format!("ch{v}"), 2),
                    'じ' | 'ぢ' => (format!("j{v}"), 2),
                    _ => (format!("{}y{v}", &b[..b.len() - 1]), 2),
                };
            }
        }
        let sv = match n {
            'ぁ' => Some('a'),
            'ぃ' => Some('i'),
            'ぅ' => Some('u'),
            'ぇ' => Some('e'),
            'ぉ' => Some('o'),
            _ => None,
        };
        if let Some(v) = sv {
            match (c, v) {
                ('て', 'i') => return ("ti".into(), 2),
                ('で', 'i') => return ("di".into(), 2),
                ('て', 'u') => return ("tu".into(), 2),
                ('で', 'u') => return ("du".into(), 2),
                _ => {}
            }
            let pre = match c {
                'ふ' => Some("f"),
                'ゔ' => Some("v"),
                'つ' => Some("ts"),
                'う' => Some("w"),
                'ち' => Some("ch"),
                'し' => Some("sh"),
                'じ' => Some("j"),
                _ => None,
            };
            if let Some(p) = pre {
                return (format!("{p}{v}"), 2);
            }
        }
    }
    (b.to_string(), 1)
}

/// Kana → romaji. Other characters pass through (kanji too: they need a reading first).
pub fn romaji(kana: &str) -> String {
    let s: Vec<char> = to_hira(kana).chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < s.len() {
        let c = s[i];
        match c {
            'っ' => {
                if i + 1 < s.len() {
                    let (r, _) = at(&s, i + 1);
                    if let Some(f) = r.chars().next() {
                        out.push(if r.starts_with("ch") { 't' } else { f });
                    }
                }
                i += 1;
            }
            'ー' => {
                if let Some(v) = out.chars().last().filter(|v| "aeiou".contains(*v)) {
                    out.push(v);
                }
                i += 1;
            }
            'ん' => {
                let next_vowel = s.get(i + 1).is_some_and(|n| "あいうえおやゆよ".contains(*n));
                out.push_str(if next_vowel { "n'" } else { "n" });
                i += 1;
            }
            _ => {
                let (r, len) = at(&s, i);
                if r.is_empty() {
                    out.push(match c {
                        '。' => '.',
                        '、' => ',',
                        '！' => '!',
                        '？' => '?',
                        '　' => ' ',
                        _ => c,
                    });
                } else {
                    out.push_str(&r);
                }
                i += len;
            }
        }
    }
    out
}

/// A spelling-insensitive key for comparing answers: romaji without spaces, apostrophes, long-vowel
/// marks or doubled vowels (Tōkyō, tokyo, toukyou and とうきょう all match).
pub fn answer_key(s: &str) -> String {
    let lower = s.trim().to_lowercase();
    let r = if has_japanese(&lower) { romaji(&lower) } else { lower };
    let mut out = String::new();
    for c in r.chars() {
        let c = match c {
            'ā' | 'â' => 'a',
            'ī' | 'î' => 'i',
            'ū' | 'û' => 'u',
            'ē' | 'ê' => 'e',
            'ō' | 'ô' => 'o',
            _ => c,
        };
        if c.is_alphanumeric() {
            out.push(c);
        }
    }
    // Long vowels however they're spelled: ou/oo → o, uu → u, aa → a, ii → i, ee/ei → e.
    let mut o = out.replace("ou", "o").replace("oo", "o").replace("uu", "u").replace("aa", "a").replace("ii", "i").replace("ee", "e");
    // "n'" and "nn" (as typed on a Japanese keyboard) are the same ん.
    o = o.replace("nn", "n");
    o
}

/// Whether a typed answer matches a Japanese card: its written form, its reading, or its sounds
/// typed in Latin letters ("taberu" for たべる).
pub fn matches(typed: &str, term: &str, reading: &str) -> bool {
    let t = typed.trim();
    if t.is_empty() {
        return false;
    }
    let plain = |s: &str| s.chars().filter(|c| !c.is_whitespace()).collect::<String>();
    if plain(t) == plain(term) || (!reading.is_empty() && to_hira(&plain(t)) == to_hira(&plain(reading))) {
        return true;
    }
    let k = answer_key(t);
    if k.is_empty() {
        return false;
    }
    let targets = [reading, term];
    targets.iter().filter(|x| !x.is_empty()).any(|x| {
        // Kanji can't be read without the reading; only compare spellings in kana.
        !x.chars().any(is_kanji) && answer_key(x) == k
    })
}

// ---------------------------------------------------------------- showing Japanese

use crate::jv::J;
use crate::util::esc;
use serde_json::Value;

pub fn is_ja(set: &Value) -> bool {
    set.s("lang") == "ja"
}
/// A deck written in characters with readings over them (Japanese or Chinese): it can be written
/// on the pad and shows its readings.
pub fn is_script(set: &Value) -> bool {
    is_ja(set) || crate::zh::is_zh(set)
}
/// A card's term as HTML for its deck: Japanese with furigana, Chinese with pinyin as the deck
/// shows it, anything else as text.
pub fn card_html_in(set: &Value, card: &Value) -> String {
    if crate::zh::is_zh(set) {
        crate::zh::card_html(set, card)
    } else if is_ja(set) {
        card_html(card)
    } else {
        esc(card.s("term"))
    }
}
/// A card's example sentence as HTML for its deck.
pub fn example_html_in(set: &Value, card: &Value) -> String {
    if crate::zh::is_zh(set) {
        crate::zh::example_html(set, card)
    } else if is_ja(set) {
        example_html(card)
    } else {
        esc(card.s("ex"))
    }
}

/// Furigana markup ("[東京|とう|きょう]に…": one reading per character, or one for the group)
/// as HTML ruby.
pub fn ruby_html(rb: &str) -> String {
    let mut out = String::new();
    let mut rest = rb;
    while let Some(a) = rest.find('[') {
        out.push_str(&esc(&rest[..a]));
        let Some(b) = rest[a..].find(']') else {
            out.push_str(&esc(&rest[a..]));
            return out;
        };
        let inner = &rest[a + 1..a + b];
        let mut parts = inner.split('|');
        let base = parts.next().unwrap_or("");
        let reads: Vec<&str> = parts.collect();
        let chars: Vec<char> = base.chars().collect();
        if reads.is_empty() {
            out.push_str(&esc(base));
        } else if reads.len() == chars.len() && reads.len() > 1 {
            out.push_str("<ruby>");
            for (c, r) in chars.iter().zip(&reads) {
                out.push_str(&format!("{}<rt>{}</rt>", esc(&c.to_string()), esc(r)));
            }
            out.push_str("</ruby>");
        } else {
            out.push_str(&format!("<ruby>{}<rt>{}</rt></ruby>", esc(base), esc(&reads.join(""))));
        }
        rest = &rest[a + b + 1..];
    }
    out.push_str(&esc(rest));
    out
}

/// A card's term in Japanese script (with its reading over any kanji).
pub fn script_html(card: &Value) -> String {
    let (term, rd, rb) = (card.s("term"), card.s("rd"), card.s("rb"));
    if !rb.is_empty() {
        return ruby_html(rb);
    }
    if !rd.is_empty() && rd != term && term.chars().any(is_kanji) {
        return format!("<ruby>{}<rt>{}</rt></ruby>", esc(term), esc(rd));
    }
    esc(term)
}

fn ja_span(script: &str) -> String {
    format!(r#"<span lang="ja">{script}</span>"#)
}
/// A card's term in Japanese script, with its reading over any kanji.
pub fn card_html(card: &Value) -> String {
    ja_span(&script_html(card))
}
/// A card's example sentence, with furigana when it has them.
pub fn example_html(card: &Value) -> String {
    let ex = card.s("ex");
    ja_span(&if card.s("exRb").is_empty() { esc(ex) } else { ruby_html(card.s("exRb")) })
}

/// Text from a Japanese deck (a prompt, an answer, an option): if it's one of the deck's terms,
/// shown with its reading; anything else just as text.
pub fn text_html(set: &Value, text: &str) -> String {
    if crate::zh::is_zh(set) {
        return crate::zh::text_html(set, text);
    }
    if !is_ja(set) || !has_japanese(text) {
        return esc(text);
    }
    if let Some(c) = set.arr("cards").iter().find(|c| c.s("term") == text) {
        return card_html(c);
    }
    ja_span(&esc(text))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn romaji_basics() {
        assert_eq!(romaji("とうきょう"), "toukyou");
        assert_eq!(romaji("きっぷ"), "kippu");
        assert_eq!(romaji("まっちゃ"), "matcha");
        assert_eq!(romaji("ラーメン"), "raamen");
        assert_eq!(romaji("しんいち"), "shin'ichi");
        assert_eq!(romaji("ファイル"), "fairu");
    }
    #[test]
    fn answers() {
        assert!(matches("tokyo", "東京", "とうきょう"));
        assert!(matches("Tōkyō", "東京", "とうきょう"));
        assert!(matches("とうきょう", "東京", "とうきょう"));
        assert!(matches("東京", "東京", "とうきょう"));
        assert!(!matches("kyoto", "東京", "とうきょう"));
    }
}
