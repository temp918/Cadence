//! Ready-made decks (German, Japanese, Spanish, Chinese) ship with Cadence in ui/renderer/library: `<name>.json` is the
//! folder, its decks and (for Japanese) a guide; `<name>/<deck key>.json` holds a deck's cards.
//!
//! The cards' text stays in those files, not in your data: a ready-made card in your data is marked
//! `"l": 1` and keeps only its id and your progress, so saving stays quick however big the decks are.
//! When you open such a deck its text is filled in from the file (in memory only; saving leaves it
//! out again). Edit a card's text and it becomes your own: it loses the mark and saves in full.

use crate::js;
use crate::jv::{n, J, JMut};
use crate::store::{self, SILENT};
use serde_json::{json, Map, Value};
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

/// The card fields that come from the library file.
pub const CONTENT: [&str; 15] = ["term", "def", "note", "ex", "exT", "exRb", "exRom", "rd", "rom", "rb", "py", "exRd", "exPy", "say", "audio"];
/// Progress fields a new card starts with; the ones still at these values aren't saved.
pub fn progress_defaults() -> [(&'static str, Value); 7] {
    [("stage", json!(0)), ("level", json!(-1)), ("due", Value::Null), ("seen", json!(0)), ("right", json!(0)), ("wrong", json!(0)), ("last", Value::Null)]
}

thread_local! {
    static INDEX: RefCell<HashMap<String, Rc<Value>>> = RefCell::new(HashMap::new());
    static DECKS: RefCell<Vec<(String, Rc<Vec<Value>>)>> = const { RefCell::new(Vec::new()) };
    /// Decks whose file couldn't be loaded (a copy of Cadence without the ready-made decks).
    static MISSING: RefCell<HashSet<String>> = RefCell::new(HashSet::new());
    static LOADING: RefCell<HashSet<String>> = RefCell::new(HashSet::new());
    /// Decks whose card text is filled in (in memory), to drop again once you've left them.
    static FILLED: RefCell<HashSet<String>> = RefCell::new(HashSet::new());
}

/// Drop the card text of ready-made decks you've left (all filled ones but `keep`): it stays in the
/// library file and comes back when you open the deck again, so a big folder doesn't pile up in memory.
pub fn unload_except(keep: &[String]) {
    let drop: Vec<String> = FILLED.with(|f| f.borrow().iter().filter(|id| !keep.contains(id)).cloned().collect());
    if drop.is_empty() {
        return;
    }
    FILLED.with(|f| f.borrow_mut().retain(|id| keep.contains(id)));
    store::commit_with(SILENT, move |d| {
        for x in d.arr_mut("decks").iter_mut().filter(|x| drop.iter().any(|id| id == x.s("id"))) {
            for c in x.arr_mut("cards").iter_mut().filter(|c| c.g("l") == &json!(1)) {
                if let Some(o) = c.as_object_mut() {
                    for k in CONTENT {
                        o.remove(k);
                    }
                }
            }
        }
    });
}
/// The decks whose text is in memory now (for tests).
pub fn filled() -> Vec<String> {
    FILLED.with(|f| f.borrow().iter().cloned().collect())
}

/// A library's folder, decks and guide.
pub async fn index(name: &str) -> Option<Rc<Value>> {
    if let Some(v) = INDEX.with(|m| m.borrow().get(name).cloned()) {
        return Some(v);
    }
    let text = js::fetch_text(&format!("library/{name}.json")).await?;
    let v: Value = serde_json::from_str(&text).ok()?;
    let v = Rc::new(v);
    INDEX.with(|m| m.borrow_mut().insert(name.to_string(), v.clone()));
    Some(v)
}

/// A ready-made deck's cards. The last few are kept, so going back and forth is instant.
pub async fn deck_cards(lib: &str, key: &str) -> Option<Rc<Vec<Value>>> {
    let id = format!("{lib}/{key}");
    if let Some(c) = DECKS.with(|d| d.borrow().iter().find(|(k, _)| *k == id).map(|(_, c)| c.clone())) {
        return Some(c);
    }
    let text = js::fetch_text(&format!("library/{lib}/{key}.json")).await?;
    let v: Value = serde_json::from_str(&text).ok()?;
    let cards = Rc::new(match v.get("cards") {
        Some(Value::Array(a)) => a.clone(),
        _ => return None,
    });
    DECKS.with(|d| {
        let mut d = d.borrow_mut();
        d.retain(|(k, _)| *k != id);
        d.insert(0, (id, cards.clone()));
        d.truncate(3);
    });
    Some(cards)
}

/// The deck key of a ready-made deck ("lib-ja-words-1000" → "ja-words-1000").
pub fn key_of(deck: &Value) -> Option<&str> {
    if deck.s("library").is_empty() {
        return None;
    }
    deck.s("id").strip_prefix("lib-")
}

/// Whether a deck still needs its cards' text from the library file.
pub fn needs_text(deck: &Value) -> bool {
    key_of(deck).is_some() && deck.arr("cards").iter().any(|c| c.g("l") == &json!(1) && !c.has("term"))
}
pub fn is_missing(deck: &Value) -> bool {
    MISSING.with(|m| m.borrow().contains(deck.s("id")))
}

/// Fill in a deck's card text from its library file. Calls `done` once the text is there (or
/// can't be found), only if the deck needed it.
pub fn fill(deck: &Value, done: impl FnOnce() + 'static) {
    let (Some(key), lib, id) = (key_of(deck).map(String::from), deck.s("library").to_string(), deck.s("id").to_string()) else { return };
    if !needs_text(deck) || is_missing(deck) {
        return;
    }
    if !LOADING.with(|l| l.borrow_mut().insert(id.clone())) {
        return;
    }
    wasm_bindgen_futures::spawn_local(async move {
        let cards = deck_cards(&lib, &key).await;
        LOADING.with(|l| l.borrow_mut().remove(&id));
        match cards {
            Some(cards) => {
                let by_id: HashMap<&str, &Value> = cards.iter().map(|c| (c.s("id"), c)).collect();
                let mut fills: Vec<(String, Map<String, Value>)> = vec![];
                if let Some(d) = crate::flashcards::find_set(&id) {
                    for c in d.arr("cards") {
                        if c.g("l") == &json!(1) && !c.has("term") {
                            if let Some(src) = by_id.get(c.s("id")) {
                                let m: Map<String, Value> = CONTENT.iter().filter_map(|k| src.get(*k).map(|v| (k.to_string(), v.clone()))).collect();
                                fills.push((c.s("id").to_string(), m));
                            }
                        }
                    }
                }
                let fills: HashMap<String, Map<String, Value>> = fills.into_iter().collect();
                FILLED.with(|f| f.borrow_mut().insert(id.clone()));
                store::commit_with(SILENT, move |d| {
                    if let Some(x) = d.find_mut("decks", &id) {
                        for c in x.arr_mut("cards") {
                            if let Some(m) = fills.get(c.s("id")) {
                                if let Some(o) = c.as_object_mut() {
                                    for (k, v) in m {
                                        o.insert(k.clone(), v.clone());
                                    }
                                }
                            }
                        }
                    }
                });
            }
            None => {
                MISSING.with(|m| m.borrow_mut().insert(id));
            }
        }
        done();
    });
}

/// A ready-made deck as it goes into your data: its cards marked and without text (filled in when opened).
pub fn new_deck(lib: &Value, d: &Value, cards: &[Value]) -> Value {
    new_deck_at(lib, d, cards, js::now())
}
fn new_deck_at(lib: &Value, d: &Value, cards: &[Value], now: f64) -> Value {
    let cards: Vec<Value> = cards
        .iter()
        .map(|c| {
            let mut m = Map::new();
            m.insert("id".into(), c.g("id").clone());
            m.insert("l".into(), json!(1));
            for (k, v) in progress_defaults() {
                m.insert(k.into(), v);
            }
            Value::Object(m)
        })
        .collect();
    let mut deck = crate::obj! {
        "id" => format!("lib-{}", d.s("key")), "title" => d.s("title"), "description" => d.s("description"),
        "color" => d.g("color").clone(), "answerWithTerm" => false, "cards" => Value::Array(cards), "createdAt" => n(now),
        "folder" => lib.g("folder").s("id"), "library" => lib.s("id"),
    };
    for k in ["lang", "learn", "write", "pinyin"] {
        if !d.g(k).is_null() {
            deck.set(k, d.g(k).clone());
        }
    }
    deck
}

/// Whether a library you have needs `upgrade`: its index sets `resync`, and the version you added is
/// older (Chinese 2 replaced the word decks by frequency with the HSK lists).
pub fn needs_upgrade(lib: &Value, added: &Value) -> bool {
    let Some(resync) = lib.g("resync").as_f64() else { return false };
    let had = added.as_f64().unwrap_or(if added.is_null() { f64::MAX } else { 1.0 });
    had < resync
}

/// Bring a library's decks in your data in line with a newer library, keeping your progress by card
/// id: a card that moved to another deck takes its progress along. Decks the library no longer has
/// go (a deck holding cards of your own stays, with just those); new decks are added; the decks keep
/// your settings, and their titles, descriptions and colours follow the library unless you renamed
/// them. The folder's decks end up in the library's order, where the first of them was.
/// `cards` holds each of the library's decks' cards by key.
pub fn upgrade(d: &mut Value, lib: &Value, cards: &HashMap<String, Rc<Vec<Value>>>, now: f64) {
    let lib_id = lib.s("id").to_string();
    let keys: Vec<String> = lib.arr("decks").iter().map(|x| x.s("key").to_string()).collect();
    if keys.iter().any(|k| !cards.contains_key(k)) {
        return; // a deck file is missing: try again another time
    }
    let ours = |x: &Value| x.s("library") == lib_id && x.s("id").starts_with("lib-");
    let strip = |c: &Value| -> Value {
        let mut c = c.clone();
        if let Some(o) = c.as_object_mut() {
            for k in CONTENT {
                o.remove(k);
            }
        }
        c
    };
    let progress = |c: &Value| c.g("seen").as_f64().unwrap_or(0.0) + c.g("stage").as_f64().unwrap_or(0.0);
    // Cards leaving their deck, by id (the one with more progress if an id leaves two decks).
    let mut carry: HashMap<String, Value> = HashMap::new();
    let mut put = |c: &Value| {
        let id = c.s("id").to_string();
        if carry.get(&id).is_none_or(|o| progress(o) < progress(c)) {
            carry.insert(id, strip(c));
        }
    };
    let mut retired_pinyin: Vec<String> = vec![];
    for x in d.arr("decks").iter().filter(|x| ours(x)) {
        let key = x.s("id").trim_start_matches("lib-");
        let keep: HashSet<&str> = cards.get(key).map(|c| c.iter().map(|c| c.s("id")).collect()).unwrap_or_default();
        for c in x.arr("cards").iter().filter(|c| c.g("l") == &json!(1) && !keep.contains(c.s("id"))) {
            put(c);
        }
        if !cards.contains_key(key) && !x.s("pinyin").is_empty() {
            retired_pinyin.push(x.s("pinyin").to_string());
        }
    }
    retired_pinyin.dedup();
    // Where the folder's decks start, and the decks that stay as they are (not this library's).
    let decks = std::mem::take(d.arr_mut("decks"));
    let at = decks.iter().position(|x| ours(x)).unwrap_or(decks.len());
    let (mine, rest): (Vec<Value>, Vec<Value>) = decks.into_iter().partition(|x| ours(x));
    let mut by_id: HashMap<String, Value> = mine.into_iter().map(|x| (x.s("id").to_string(), x)).collect();
    let mut out: Vec<Value> = vec![];
    let renamed = |old: &str| {
        // "Chinese 3 · First 1,000 words": a title the library gave (its word, a number, " · ").
        let mut w = old.splitn(2, " · ");
        let (head, tail) = (w.next().unwrap_or(""), w.next());
        let num = head.rsplit(' ').next().unwrap_or("");
        tail.is_none() || num.is_empty() || !num.chars().all(|c| c.is_ascii_digit())
    };
    for dk in lib.arr("decks") {
        let key = dk.s("key");
        let id = format!("lib-{key}");
        let list = &cards[key];
        let card_for = |old: Option<&Value>, carry: &mut HashMap<String, Value>, c: &Value| -> Value {
            if let Some(o) = old {
                return o.clone();
            }
            if let Some(o) = carry.remove(c.s("id")) {
                return o;
            }
            let mut m = Map::new();
            m.insert("id".into(), c.g("id").clone());
            m.insert("l".into(), json!(1));
            for (k, v) in progress_defaults() {
                m.insert(k.into(), v);
            }
            Value::Object(m)
        };
        let deck = match by_id.remove(&id) {
            Some(mut x) => {
                let old: HashMap<String, Value> = x.arr("cards").iter().filter(|c| c.g("l") == &json!(1)).map(|c| (c.s("id").to_string(), c.clone())).collect();
                let own: Vec<Value> = x.arr("cards").iter().filter(|c| c.g("l") != &json!(1)).cloned().collect();
                let own_ids: HashSet<String> = own.iter().map(|c| c.s("id").to_string()).collect();
                let mut new: Vec<Value> = list.iter().filter(|c| !own_ids.contains(c.s("id"))).map(|c| card_for(old.get(c.s("id")), &mut carry, c)).collect();
                new.extend(own);
                x.set("cards", Value::Array(new));
                if !renamed(x.s("title")) {
                    x.set("title", json!(dk.s("title")));
                    x.set("description", json!(dk.s("description")));
                    x.set("color", dk.g("color").clone());
                }
                x
            }
            None => {
                let mut x = new_deck_at(lib, dk, &[], now);
                let new: Vec<Value> = list.iter().map(|c| card_for(None, &mut carry, c)).collect();
                x.set("cards", Value::Array(new));
                if retired_pinyin.len() == 1 && !x.s("lang").is_empty() {
                    x.set("pinyin", json!(retired_pinyin[0]));
                }
                x
            }
        };
        out.push(deck);
    }
    // Decks the library dropped: kept only for cards of your own, as your own deck in the folder.
    let mut gone: Vec<Value> = by_id.into_values().collect();
    gone.sort_by(|a, b| a.g("createdAt").as_f64().partial_cmp(&b.g("createdAt").as_f64()).unwrap_or(std::cmp::Ordering::Equal));
    for mut x in gone {
        x.arr_mut("cards").retain(|c| c.g("l") != &json!(1));
        if !x.arr("cards").is_empty() {
            x.del("library");
            x.set("id", json!(format!("{}-own", x.s("id").trim_start_matches("lib-"))));
            out.push(x);
        }
    }
    let mut decks = rest;
    let at = at.min(decks.len());
    decks.splice(at..at, out);
    d.set("decks", Value::Array(decks));
    if !d.g("libraryAdded").is_object() {
        d.set("libraryAdded", json!({}));
    }
    d.gm("libraryAdded").set(&lib_id, lib.g("version").clone());
}

/// Ready-made decks saved before the text moved out of the data (2.0.5's German decks): cards whose
/// text still matches the library get the mark, so the next save drops their text.
pub async fn slim_old_decks() {
    let todo: Vec<(String, String, String)> = store::data()
        .arr("decks")
        .iter()
        .filter(|d| key_of(d).is_some() && d.arr("cards").iter().any(|c| !c.has("l") && c.has("term")))
        .map(|d| (d.s("id").to_string(), d.s("library").to_string(), key_of(d).unwrap_or_default().to_string()))
        .collect();
    for (id, lib, key) in todo {
        let Some(cards) = deck_cards(&lib, &key).await else { continue };
        let by_id: HashMap<String, Value> = cards.iter().map(|c| (c.s("id").to_string(), c.clone())).collect();
        store::commit_with(SILENT, move |d| {
            if let Some(x) = d.find_mut("decks", &id) {
                for c in x.arr_mut("cards") {
                    if c.has("l") {
                        continue;
                    }
                    let Some(src) = by_id.get(c.s("id")) else { continue };
                    let same = CONTENT.iter().all(|k| src.g(k) == c.g(k) || (src.g(k).is_null() && c.g(k).as_str() == Some("")));
                    if same {
                        c.set("l", json!(1));
                    }
                }
            }
        });
    }
}

// ---------------------------------------------------------------- saving

/// Your data as it's written to disk: ready-made cards without their text, and without progress
/// that's still at its starting values.
pub struct Disk<'a>(pub &'a Value);

pub struct Decks<'a>(pub &'a Value);
struct Deck<'a>(&'a Value);
struct Cards<'a>(&'a Value);
struct Card<'a>(&'a Value);

use serde::ser::{Serialize, SerializeMap, SerializeSeq, Serializer};

impl Serialize for Disk<'_> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let Some(o) = self.0.as_object() else { return self.0.serialize(s) };
        let mut m = s.serialize_map(Some(o.len()))?;
        for (k, v) in o {
            if k == "decks" {
                m.serialize_entry(k, &Decks(v))?;
            } else {
                m.serialize_entry(k, v)?;
            }
        }
        m.end()
    }
}
impl Serialize for Decks<'_> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let Some(a) = self.0.as_array() else { return self.0.serialize(s) };
        let mut q = s.serialize_seq(Some(a.len()))?;
        for d in a {
            q.serialize_element(&Deck(d))?;
        }
        q.end()
    }
}
impl Serialize for Deck<'_> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let Some(o) = self.0.as_object() else { return self.0.serialize(s) };
        let lib = o.get("library").and_then(|v| v.as_str()).is_some_and(|x| !x.is_empty());
        let mut m = s.serialize_map(Some(o.len()))?;
        for (k, v) in o {
            if k == "cards" && lib {
                m.serialize_entry(k, &Cards(v))?;
            } else {
                m.serialize_entry(k, v)?;
            }
        }
        m.end()
    }
}
impl Serialize for Cards<'_> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let Some(a) = self.0.as_array() else { return self.0.serialize(s) };
        let mut q = s.serialize_seq(Some(a.len()))?;
        for c in a {
            q.serialize_element(&Card(c))?;
        }
        q.end()
    }
}
impl Serialize for Card<'_> {
    fn serialize<S: Serializer>(&self, s: S) -> Result<S::Ok, S::Error> {
        let Some(o) = self.0.as_object() else { return self.0.serialize(s) };
        if o.get("l") != Some(&json!(1)) {
            return self.0.serialize(s);
        }
        let defaults = progress_defaults();
        let keep = |k: &str, v: &Value| !CONTENT.contains(&k) && !defaults.iter().any(|(dk, dv)| *dk == k && dv == v);
        let mut m = s.serialize_map(None)?;
        for (k, v) in o {
            if keep(k, v) {
                m.serialize_entry(k, v)?;
            }
        }
        m.end()
    }
}

/// Cards that once shared an id with another in the same ready-made deck (を and お were both
/// "hira-o"): the later one of each pair gets its own id, so each keeps its own text and progress.
const RENAMED: [(&str, &str); 6] = [("hira-o", "hira-wo"), ("hira-ji", "hira-di"), ("hira-zu", "hira-du"), ("kata-o", "kata-wo"), ("kata-ji", "kata-di"), ("kata-zu", "kata-du")];

/// Fill in progress fields a saved ready-made card left out (on load).
pub fn restore_defaults(d: &mut Value) {
    for deck in d.arr_mut("decks") {
        if deck.s("library").is_empty() {
            continue;
        }
        if deck.s("library") == "japanese" {
            for (old, new) in RENAMED {
                let at: Vec<usize> = deck.arr("cards").iter().enumerate().filter(|(_, c)| c.s("id") == old).map(|(i, _)| i).collect();
                if at.len() > 1 && !deck.arr("cards").iter().any(|c| c.s("id") == new) {
                    if let Some(c) = deck.arr_mut("cards").get_mut(at[at.len() - 1]) {
                        c.set("id", json!(new));
                        // The text filled in was the other card's: fetch it again.
                        if c.g("l") == &json!(1) {
                            if let Some(o) = c.as_object_mut() {
                                for k in CONTENT {
                                    o.remove(k);
                                }
                            }
                        }
                    }
                }
            }
        }
        for c in deck.arr_mut("cards") {
            if c.g("l") != &json!(1) {
                continue;
            }
            if let Some(o) = c.as_object_mut() {
                for (k, v) in progress_defaults() {
                    o.entry(k.to_string()).or_insert(v);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn kana_pairs_get_their_own_ids() {
        let mut d = json!({ "decks": [{ "id": "lib-ja-hiragana", "library": "japanese", "cards": [
            { "id": "hira-o", "l": 1, "stage": 2, "term": "を", "def": "o" },
            { "id": "hira-ka", "l": 1 },
            { "id": "hira-o", "l": 1, "term": "を", "def": "o" },
        ] }] });
        restore_defaults(&mut d);
        let cards = d["decks"][0]["cards"].as_array().unwrap();
        assert_eq!(cards[0]["id"], "hira-o");
        assert_eq!(cards[0]["stage"], 2);
        assert_eq!(cards[2]["id"], "hira-wo");
        assert!(cards[2].get("term").is_none(), "the wrong text is dropped, to be filled again");
        // Once fixed, nothing more changes.
        let again = d.clone();
        restore_defaults(&mut d);
        assert_eq!(d, again);
    }

    #[test]
    fn an_upgraded_library_keeps_progress_by_card_id() {
        let lib = json!({ "id": "chinese", "version": 2, "resync": 2, "folder": { "id": "lib-chinese" }, "decks": [
            { "key": "zh-sounds", "title": "Chinese 1 · Pinyin", "color": 0, "lang": "zh" },
            { "key": "zh-words-hsk1", "title": "Chinese 2 · HSK 1 words", "description": "new", "color": 4, "lang": "zh" },
            { "key": "zh-sentences-hsk2", "title": "Chinese 3 · Beginner sentences", "color": 4, "lang": "zh" },
        ] });
        let mut cards: HashMap<String, Rc<Vec<Value>>> = HashMap::new();
        cards.insert("zh-sounds".into(), Rc::new(vec![json!({ "id": "s-a" })]));
        cards.insert("zh-words-hsk1".into(), Rc::new(vec![json!({ "id": "zh-的" }), json!({ "id": "zh-你好" })]));
        cards.insert("zh-sentences-hsk2".into(), Rc::new(vec![json!({ "id": "t-2" }), json!({ "id": "t-3" })]));
        let deck = |id: &str, title: &str, cards: Value| json!({ "id": id, "title": title, "library": "chinese", "folder": "lib-chinese", "lang": "zh", "cards": cards, "createdAt": 1 });
        let mut d = json!({ "libraryAdded": { "chinese": 1, "german": 1 }, "decks": [
            { "id": "mine", "title": "Mine", "cards": [] },
            deck("lib-zh-sounds", "Chinese 1 · Pinyin and tones", json!([{ "id": "s-a", "l": 1, "stage": 2, "seen": 3 }])),
            deck("lib-zh-words-1", "Chinese 3 · First 1,000 words", json!([{ "id": "zh-的", "l": 1, "stage": 1, "seen": 1, "term": "的" }, { "id": "zh-是", "l": 1 }])),
            deck("lib-zh-words-2", "Chinese 6 · Next 2,500 words", json!([{ "id": "zh-x", "l": 1 }, { "id": "own-1", "term": "我的", "def": "mine" }])),
            { "id": "after", "title": "After", "cards": [] },
            { "id": "lib-zh-sentences-hsk2", "title": "My sentences", "library": "chinese", "folder": "lib-chinese", "lang": "zh", "pinyin": "over",
              "cards": [{ "id": "t-1", "l": 1, "seen": 4 }, { "id": "t-2", "l": 1, "seen": 2 }] },
        ] });
        assert!(needs_upgrade(&lib, d.g("libraryAdded").g("chinese")));
        assert!(!needs_upgrade(&json!({ "version": 2 }), d.g("libraryAdded").g("german")), "no resync, no upgrade");
        upgrade(&mut d, &lib, &cards, 5.0);
        let ids: Vec<&str> = d.arr("decks").iter().map(|x| x.s("id")).collect();
        assert_eq!(ids, ["mine", "lib-zh-sounds", "lib-zh-words-hsk1", "lib-zh-sentences-hsk2", "zh-words-2-own", "after"]);
        let w = &d.arr("decks")[2];
        assert_eq!(w.s("title"), "Chinese 2 · HSK 1 words");
        assert_eq!(w.s("library"), "chinese");
        assert_eq!(w.arr("cards")[0], json!({ "id": "zh-的", "l": 1, "stage": 1, "seen": 1 }), "progress carried, text left to fill in");
        assert_eq!(w.arr("cards")[1].s("id"), "zh-你好");
        assert_eq!(w.arr("cards")[1].g("stage"), &json!(0));
        assert_eq!(d.arr("decks")[1].s("title"), "Chinese 1 · Pinyin", "a library title follows the library");
        assert_eq!(d.arr("decks")[1].arr("cards")[0].g("stage"), &json!(2));
        let s2 = &d.arr("decks")[3];
        assert_eq!(s2.s("title"), "My sentences", "a title you gave stays");
        assert_eq!(s2.s("pinyin"), "over");
        assert_eq!(s2.arr("cards").iter().map(|c| c.s("id")).collect::<Vec<_>>(), ["t-2", "t-3"]);
        assert_eq!(s2.arr("cards")[0].g("seen"), &json!(2));
        let own = &d.arr("decks")[4];
        assert!(own.s("library").is_empty());
        assert_eq!(own.arr("cards").len(), 1);
        assert_eq!(d.g("libraryAdded").g("chinese"), &json!(2));
        assert!(!needs_upgrade(&lib, d.g("libraryAdded").g("chinese")));
        // Done once: running it again changes nothing.
        let again = d.clone();
        upgrade(&mut d, &lib, &cards, 5.0);
        assert_eq!(d, again);
    }
}
