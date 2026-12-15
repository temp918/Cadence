//! Searching cards: inside a deck (its list filters as you type) and across all of Study.
//!
//! Text is compared "folded": lower case, without accents or tone marks, spaces or tone numbers, so
//! "feiji", "fei1ji1" and "fēijī" all find 飞机, and "cafe" finds "café".

use crate::jv::J;
use crate::store;
use serde_json::Value;
use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;

/// Text folded for searching.
pub fn fold(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut prev_letter = false;
    for ch in s.chars().flat_map(|c| c.to_lowercase()) {
        let c = match ch {
            'ā' | 'á' | 'ǎ' | 'à' | 'â' | 'ä' | 'ã' | 'å' => 'a',
            'ē' | 'é' | 'ě' | 'è' | 'ê' | 'ë' => 'e',
            'ī' | 'í' | 'ǐ' | 'ì' | 'î' | 'ï' => 'i',
            'ō' | 'ó' | 'ǒ' | 'ò' | 'ô' | 'ö' | 'õ' => 'o',
            'ū' | 'ú' | 'ǔ' | 'ù' | 'û' | 'ü' | 'ǖ' | 'ǘ' | 'ǚ' | 'ǜ' | 'v' => 'u',
            'ñ' => 'n',
            'ç' => 'c',
            'ß' => 's',
            c => c,
        };
        // Tone numbers after a syllable (ni3), spaces and joining marks go.
        if c.is_whitespace() || matches!(c, '\'' | '’' | '-' | '·' | '.' | ',' | ';') || (prev_letter && ('1'..='5').contains(&c)) {
            prev_letter = false;
            continue;
        }
        prev_letter = c.is_ascii_alphabetic();
        out.push(c);
    }
    out
}

/// The text a card is found by: what's on it and how it's read (not its example sentence).
pub fn card_text(c: &Value) -> String {
    ["term", "def", "py", "rd", "rom", "note"].iter().map(|k| c.s(k)).filter(|x| !x.is_empty()).collect::<Vec<_>>().join(" ")
}

/// How well a card matches, best first (None: not at all). `q` is folded.
pub fn score(q: &str, term: &str, def: &str, py: &str, all: &str) -> Option<u32> {
    if q.is_empty() {
        return None;
    }
    let (t, p) = (fold(term), fold(py));
    if t == q || p == q {
        return Some(0);
    }
    let fd = fold(def);
    if fd.contains(q) {
        // The whole meaning is the word ("airplane"), then a meaning among others ("airplane;
        // aeroplane", "to fly" for "fly"), earlier ones first.
        let bare = |x: &str| fold(x.trim().trim_start_matches("to ").trim_start_matches("a ").trim_start_matches("the "));
        let d = def.to_lowercase();
        if bare(&d) == q {
            return Some(1);
        }
        if let Some(i) = d.split([';', ',', '/']).position(|x| bare(x) == q) {
            return Some(2 + (i as u32).min(3));
        }
    }
    if t.starts_with(q) || p.starts_with(q) {
        return Some(6);
    }
    if t.contains(q) || p.contains(q) {
        return Some(7);
    }
    if fd.starts_with(q) {
        return Some(8);
    }
    if fd.contains(q) {
        return Some(9);
    }
    if fold(all).contains(q) {
        return Some(10);
    }
    None
}

/// One card found across Study.
pub struct Hit {
    pub deck: String,
    pub term: String,
    pub def: String,
    pub py: String,
    pub score: u32,
    pub order: usize,
}

struct Text {
    term: String,
    def: String,
    py: String,
    all: String,
}

thread_local! {
    /// Ready-made decks' card text for searching, by deck key: loaded on the first search, dropped
    /// when you leave Study.
    static LIB_TEXT: RefCell<HashMap<String, Rc<HashMap<String, Text>>>> = RefCell::new(HashMap::new());
}

/// Forget the loaded text (leaving Study).
pub fn unload() {
    LIB_TEXT.with(|m| m.borrow_mut().clear());
}

/// Whether some of these ready-made decks' text isn't loaded yet.
pub fn missing(decks: &[(String, String)]) -> bool {
    LIB_TEXT.with(|m| decks.iter().any(|(_, k)| !m.borrow().contains_key(k)))
}

/// Load the text of every ready-made deck in `decks` that isn't loaded yet.
pub async fn load_for(decks: &[(String, String)]) {
    for (lib, key) in decks {
        if LIB_TEXT.with(|m| m.borrow().contains_key(key)) {
            continue;
        }
        let Some(cards) = crate::library::deck_cards(lib, key).await else { continue };
        let map: HashMap<String, Text> = cards
            .iter()
            .map(|c| (c.s("id").to_string(), Text { term: c.s("term").to_string(), def: c.s("def").to_string(), py: c.s("py").to_string(), all: card_text(c) }))
            .collect();
        LIB_TEXT.with(|m| m.borrow_mut().insert(key.clone(), Rc::new(map)));
    }
}

/// The ready-made decks (library, key) among those that pass `keep`.
pub fn lib_decks(keep: impl Fn(&Value) -> bool) -> Vec<(String, String)> {
    store::data()
        .arr("decks")
        .iter()
        .filter(|d| keep(d))
        .filter_map(|d| crate::library::key_of(d).map(|k| (d.s("library").to_string(), k.to_string())))
        .collect()
}

/// Cards matching `query` in the decks that pass `keep`, best first, at most `max` (and how many in all).
pub fn search(query: &str, keep: impl Fn(&Value) -> bool, max: usize) -> (Vec<Hit>, usize) {
    let q = fold(query);
    let mut hits: Vec<Hit> = vec![];
    if q.is_empty() {
        return (hits, 0);
    }
    let d = store::data();
    let mut order = 0;
    LIB_TEXT.with(|m| {
        let m = m.borrow();
        for deck in d.arr("decks").iter().filter(|x| keep(x)) {
            let lib = crate::library::key_of(deck).and_then(|k| m.get(k).cloned());
            for c in deck.arr("cards") {
                order += 1;
                let from_lib = c.g("l") == &serde_json::json!(1);
                let t = if from_lib { lib.as_ref().and_then(|l| l.get(c.s("id"))) } else { None };
                let (term, def, py, all) = match t {
                    Some(t) => (t.term.as_str(), t.def.as_str(), t.py.as_str(), t.all.clone()),
                    None if from_lib => continue,
                    None => (c.s("term"), c.s("def"), c.s("py"), card_text(c)),
                };
                if let Some(score) = score(&q, term, def, py, &all) {
                    hits.push(Hit { deck: deck.s("id").to_string(), term: term.to_string(), def: def.to_string(), py: py.to_string(), score, order });
                }
            }
        }
    });
    let total = hits.len();
    hits.sort_by(|a, b| a.score.cmp(&b.score).then(a.order.cmp(&b.order)));
    hits.truncate(max);
    (hits, total)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn folding_and_scores() {
        assert_eq!(fold("fēijī"), "feiji");
        assert_eq!(fold("fei1 ji1"), "feiji");
        assert_eq!(fold("Nǚ'ér"), "nuer");
        assert_eq!(fold("Café 1,000"), "cafe1000");
        let q = fold("airplane");
        assert_eq!(score(&q, "飞机", "airplane", "fēijī", ""), Some(1));
        assert_eq!(score(&q, "飛行機", "airplane; aeroplane; plane", "", ""), Some(2));
        assert!(score(&q, "机场", "airport", "jīchǎng", "").is_none());
        assert!(score(&q, "客机", "passenger airplane", "kèjī", "").unwrap() > 2);
        assert_eq!(score(&fold("feiji"), "飞机", "airplane", "fēijī", ""), Some(0));
        assert_eq!(score(&fold("飞"), "飞机", "airplane", "fēijī", ""), Some(6));
        assert_eq!(score(&fold("fly"), "飞", "to fly", "fēi", ""), Some(1));
    }
}
