//! Flashcard sets and the Learn engine.
//!
//! Every card climbs four mastery stages while you study:
//!   0 Not studied → 1 Still learning → 2 Almost done → 3 Mastered
//! New and "still learning" cards are asked as multiple choice; "almost done" cards
//! must be typed from memory. A wrong answer drops the card back to Still learning
//! and it comes back later in the same round.
//! Mastered cards then come back for spaced review after 1, 3, 7, 16, 35, 75, 150 days;
//! each correct review waits longer, a miss sends the card back to Still learning.

use crate::js::{self, Dt};
use crate::jv::{n, s, truthy, JMut, J};
use crate::store::{self, new_id};
use crate::util::{add_days, date_key, parse_key, DAY};
use serde_json::{json, Value};

pub const STAGES: [&str; 4] = ["Not studied", "Still learning", "Almost done", "Mastered"];
pub const REVIEW_DAYS: [f64; 7] = [1.0, 3.0, 7.0, 16.0, 35.0, 75.0, 150.0];
pub const ROUND_SIZE: usize = 7;

/// How Learn goes through a deck (saved on the deck as `learn`).
#[derive(Clone, Debug, PartialEq)]
pub struct LearnStyle {
    /// "mixed" (multiple choice, then typing) | "choice" | "typed" | "self" (flip it and say if you knew it)
    pub questions: &'static str,
    /// New cards shuffled instead of in deck order.
    pub shuffle: bool,
    /// Cards per round; 0 = the whole deck.
    pub round: usize,
    /// Missed cards come back later in the same round.
    pub retry: bool,
}
pub const QUESTION_STYLES: [(&str, &str, &str); 9] = [
    ("mixed", "Mixed", "Multiple choice for new cards, then type the answer once you almost know it"),
    ("choice", "Multiple choice", "Always pick the answer from 4 choices"),
    ("typed", "Typing", "Always type the answer from memory"),
    ("write", "Writing", "See the meaning and write the characters by hand on a pad; every stroke is checked"),
    ("self", "Flip and grade yourself", "See the card, think of the answer, flip it and say whether you knew it"),
    ("listen", "Listening", "Hear it without seeing it, then pick its meaning (typed once you almost know it)"),
    ("dictation", "Dictation", "Hear it and type what you hear, in characters or in pinyin"),
    ("tones", "Tones", "Hear a word and pick the tone of each syllable"),
    ("translate", "Listen and translate", "Hear it, write what you understood, then see the answer and grade yourself"),
];
/// The styles that are heard instead of read (Chinese decks only).
pub const LISTEN_STYLES: [&str; 4] = ["listen", "dictation", "tones", "translate"];
/// The Mixed description for a Japanese or Chinese deck, where writing takes the place of typing.
pub const MIXED_JA: &str = "Multiple choice for new cards, then write them by hand (traced at first, then from memory)";
pub const ROUND_SIZES: [usize; 6] = [5, 7, 10, 15, 20, 0];
pub fn learn_style(set: &Value) -> LearnStyle {
    let l = set.g("learn");
    let q = l.s("questions");
    LearnStyle {
        questions: QUESTION_STYLES.iter().find(|x| x.0 == q).map(|x| x.0).unwrap_or("mixed"),
        shuffle: l.s("order") == "random",
        round: l.g("round").as_f64().filter(|n| n.is_finite() && *n >= 0.0).map(|n| n as usize).unwrap_or(ROUND_SIZE),
        retry: l.g("retry").as_bool().unwrap_or(true),
    }
}
pub fn style_json(st: &LearnStyle) -> Value {
    json!({ "questions": st.questions, "order": if st.shuffle { "random" } else { "deck" }, "round": st.round, "retry": st.retry })
}
/// "Mixed · 7 per round" and the like, for the Learn tile.
pub fn style_summary(st: &LearnStyle) -> String {
    let q = QUESTION_STYLES.iter().find(|x| x.0 == st.questions).map(|x| x.1).unwrap_or("Mixed");
    let r = if st.round == 0 { "whole deck per round".to_string() } else { format!("{} per round", st.round) };
    format!("{q} · {r}{}", if st.shuffle { " · shuffled" } else { "" })
}

pub fn find_set(id: &str) -> Option<Value> {
    crate::jv::find(store::data().arr("decks"), id).cloned()
}
pub fn today() -> String {
    date_key(&Dt::now())
}
fn stage(c: &Value) -> f64 {
    c.of("stage").unwrap_or(0.0)
}

pub fn is_due(c: &Value, today: &str) -> bool {
    c.f("stage") == 3.0 && truthy(c.g("due")) && c.s("due") <= today
}
pub struct Stats {
    pub counts: [usize; 4],
    pub due: usize,
    pub total: usize,
    pub mastered: usize,
    pub next: Option<String>,
}
pub fn set_stats(set: &Value, today: &str) -> Stats {
    let mut counts = [0usize; 4];
    let mut due = 0;
    for c in set.arr("cards") {
        let st = if truthy(c.g("stage")) { c.f("stage") } else { 0.0 };
        if (0.0..=3.0).contains(&st) && st.fract() == 0.0 {
            counts[st as usize] += 1;
        }
        if is_due(c, today) {
            due += 1;
        }
    }
    let mut next: Vec<String> = set.arr("cards").iter().filter(|c| c.f("stage") == 3.0 && truthy(c.g("due")) && c.s("due") > today).map(|c| c.s("due").to_string()).collect();
    next.sort();
    Stats { counts, due, total: set.arr("cards").len(), mastered: counts[3], next: next.into_iter().next() }
}
pub fn new_card(term: &str, def: &str) -> Value {
    crate::obj! { "id" => new_id(), "term" => term, "def" => def, "stage" => 0, "level" => -1, "due" => Value::Null, "seen" => 0, "right" => 0, "wrong" => 0, "last" => Value::Null }
}

// ---------------------------------------------------------------- answers

/// Lowercase, drop punctuation and extra spaces, so "The Mitochondria." matches "the mitochondria".
pub fn normalize(st: &str) -> String {
    let lower = js::call(&wasm_bindgen::JsValue::from_str(st), "toLowerCase", &[]).as_string().unwrap_or_default();
    let nfkd = js::call(&wasm_bindgen::JsValue::from_str(&lower), "normalize", &["NFKD".into()]).as_string().unwrap_or_default();
    let mut out = String::with_capacity(nfkd.len());
    for c in nfkd.chars() {
        if ('\u{300}'..='\u{36f}').contains(&c) {
            continue;
        }
        if "“”\"'‘’`.,;:!?()[]{}".contains(c) {
            continue;
        }
        out.push(c);
    }
    // .replace(/\s+/g, ' ').trim()
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}
/// Edit distance where a missing, extra, wrong, or swapped pair of letters each count as one typo.
fn lev(a: &[u16], b: &[u16]) -> usize {
    if a == b {
        return 0;
    }
    let mut d = vec![vec![0usize; b.len() + 1]; a.len() + 1];
    for (i, row) in d.iter_mut().enumerate() {
        row[0] = i;
    }
    for j in 0..=b.len() {
        d[0][j] = j;
    }
    for i in 1..=a.len() {
        for j in 1..=b.len() {
            let cost = if a[i - 1] == b[j - 1] { 0 } else { 1 };
            d[i][j] = (d[i - 1][j] + 1).min(d[i][j - 1] + 1).min(d[i - 1][j - 1] + cost);
            if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] {
                d[i][j] = d[i][j].min(d[i - 2][j - 2] + 1);
            }
        }
    }
    d[a.len()][b.len()]
}
/// Split on /\s*[/;]\s*/
fn split_options(answer: &str) -> Vec<String> {
    let mut out = vec![];
    let mut cur = String::new();
    for c in answer.chars() {
        if c == '/' || c == ';' {
            out.push(cur.trim_end().to_string());
            cur = String::new();
        } else if cur.is_empty() && !out.is_empty() && c.is_whitespace() {
            continue;
        } else {
            cur.push(c);
        }
    }
    out.push(cur);
    out
}
/// Grade a typed answer. Small typos in longer answers still count (and are pointed out).
/// Answers written as "a / b" or "a; b" accept either part. Returns "exact" | "typo" | "wrong".
pub fn grade_typed(typed: &str, answer: &str) -> &'static str {
    let t = normalize(typed);
    if t.is_empty() {
        return "wrong";
    }
    let mut options = vec![normalize(answer)];
    options.extend(split_options(answer).iter().map(|o| normalize(o)));
    let options: Vec<String> = options.into_iter().filter(|o| !o.is_empty()).collect();
    if options.contains(&t) {
        return "exact";
    }
    let tu: Vec<u16> = t.encode_utf16().collect();
    for o in &options {
        let ou: Vec<u16> = o.encode_utf16().collect();
        let allowed = if ou.len() >= 12 { 2 } else if ou.len() >= 5 { 1 } else { 0 };
        if allowed > 0 && lev(&tu, &ou) <= allowed {
            return "typo";
        }
    }
    "wrong"
}

// ---------------------------------------------------------------- Learn sessions

pub fn shuffle<T>(a: &mut [T]) {
    let mut i = a.len();
    while i > 1 {
        i -= 1;
        let j = (js::random() * (i + 1) as f64).floor() as usize;
        a.swap(i, j);
    }
}

#[derive(Clone, Debug)]
pub struct Side {
    pub text: String,
    pub images: Value,
}
/// One side of a card: its text and its picture(s). side = "term" | "def".
pub fn side_of(card: &Value, side: &str) -> Side {
    let (t, im) = if side == "term" { ("term", "termImages") } else { ("def", "defImages") };
    Side { text: crate::jv::js_str(card.g(t)), images: if truthy(card.g(im)) { card.g(im).clone() } else { json!([]) } }
}
pub fn card_has_content(c: &Value) -> bool {
    !c.s("term").trim().is_empty() || !c.s("def").trim().is_empty() || !c.arr("termImages").is_empty() || !c.arr("defImages").is_empty()
}
/// What makes two answers the same: their text, or (for a picture-only side) the picture.
fn answer_key(sd: &Side) -> String {
    let t = normalize(&sd.text);
    if !t.is_empty() {
        return t;
    }
    let first = sd.images.idx(0);
    if truthy(first) {
        format!("img:{}", crate::jv::js_str(first.g("id")))
    } else {
        String::new()
    }
}

#[derive(Clone, Debug)]
pub struct Opt {
    pub key: String,
    pub text: String,
    pub images: Value,
}
#[derive(Clone, Debug)]
pub struct Question {
    pub card_id: String,
    pub prompt: String,
    pub prompt_images: Value,
    pub answer: String,
    pub answer_images: Value,
    pub answer_key: String,
    pub kind: &'static str,
    pub prompt_label: &'static str,
    pub answer_label: &'static str,
    pub review: bool,
    pub options: Vec<Opt>,
    /// The prompt is heard, not seen, until it's answered (the listening styles).
    pub listen: bool,
}

/// What a card asks: prompt side, answer side, and how you answer.
/// kind: "choice" (pick one), "written" (type it), or "self" (a picture-only answer can't be typed:
/// show it and say whether you knew it).
pub fn question_for(set: &Value, card: &Value, practice: bool) -> Question {
    question(set, card, practice, false)
}

/// The cards a Test can ask, in deck order: each needs something to show and an answer, and the
/// deck needs at least two different answers so every question has a wrong option to pick from.
pub fn test_cards(set: &Value) -> Vec<String> {
    let flip = set.b("answerWithTerm");
    let mut keys: Vec<String> = vec![];
    let mut ok = vec![];
    for c in set.arr("cards") {
        let p = side_of(c, if flip { "def" } else { "term" });
        let k = answer_key(&side_of(c, if flip { "term" } else { "def" }));
        if k.is_empty() {
            continue;
        }
        if !keys.contains(&k) {
            keys.push(k);
        }
        if !p.text.trim().is_empty() || !p.images.as_list().is_empty() {
            ok.push(c.s("id").to_string());
        }
    }
    if keys.len() < 2 {
        return vec![];
    }
    ok
}

/// A Test question: always multiple choice (the right answer plus up to 3 others from the deck).
/// None when the deck has no other answer to offer.
pub fn test_question(set: &Value, card: &Value) -> Option<Question> {
    let q = question(set, card, false, true);
    (q.kind == "choice").then_some(q)
}

fn question(set: &Value, card: &Value, practice: bool, test: bool) -> Question {
    let style = if test { "choice" } else { learn_style(set).questions };
    // A listening style: hear the term (a Chinese deck read aloud), whichever side the deck answers with.
    let listen = !test && crate::zh::is_zh(set) && LISTEN_STYLES.contains(&style);
    let flip = set.b("answerWithTerm") && !listen; // default: see the term, answer with the definition
    let ps = side_of(card, if flip { "def" } else { "term" });
    let asd = side_of(card, if flip { "term" } else { "def" });
    let key = answer_key(&asd);
    // Unique other answers (a Map keeps the first position of a key, with the last value for it).
    let mut others: Vec<(String, Side)> = vec![];
    for c in set.arr("cards") {
        if c.s("id") == card.s("id") {
            continue;
        }
        let sd = side_of(c, if flip { "term" } else { "def" });
        let k = answer_key(&sd);
        if let Some(e) = others.iter_mut().find(|(kk, _)| *kk == k) {
            e.1 = sd;
        } else {
            others.push((k, sd));
        }
    }
    let mut others: Vec<Opt> = others.into_iter().filter(|(k, _)| !k.is_empty() && *k != key).map(|(k, sd)| Opt { key: k, text: sd.text, images: sd.images }).collect();
    let st = card.f("stage");
    // Japanese or Chinese that can go on the writing pad is answered by writing it (from its meaning).
    let writable = !test && !listen && crate::ja::is_script(set) && crate::views::write::writable_in(set.s("lang"), card.s("term"));
    if listen && (style == "dictation" || (style == "tones" && crate::zh::tone_syllables(card).is_some())) {
        // Hear it, then type it (dictation) or pick its tones.
        let term = side_of(card, "term");
        let tones = style == "tones";
        return Question {
            card_id: card.s("id").into(),
            answer_key: if tones { crate::zh::tone_syllables(card).map(|v| v.iter().map(|x| char::from_digit(x.1 as u32, 10).unwrap_or('5')).collect()).unwrap_or_default() } else { answer_key(&term) },
            prompt: term.text.clone(),
            prompt_images: json!([]),
            answer: if tones { crate::zh::pinyin_of(card).unwrap_or_default() } else { term.text },
            answer_images: json!([]),
            kind: if tones { "tones" } else { "dictate" },
            prompt_label: "Listen",
            answer_label: if tones { "tones" } else { "what you hear" },
            review: is_due(card, &today()),
            options: vec![],
            listen: true,
        };
    }
    let mut kind = match style {
        "translate" if listen => "self",
        "listen" | "tones" if listen => {
            if st >= 2.0 || (practice && st == 3.0) {
                "written"
            } else {
                "choice"
            }
        }
        "choice" => "choice",
        "typed" => "written",
        "self" => "self",
        "write" => {
            if writable {
                "write"
            } else {
                "written"
            }
        }
        _ => {
            if writable && st >= 1.0 {
                "write"
            } else if st >= 2.0 || (practice && st == 3.0) {
                "written"
            } else {
                "choice"
            }
        }
    };
    if kind == "write" {
        // See the meaning, write the term.
        let def = side_of(card, "def");
        let term = side_of(card, "term");
        return Question {
            card_id: card.s("id").into(),
            answer_key: answer_key(&term),
            prompt: def.text,
            prompt_images: def.images,
            answer: term.text,
            answer_images: term.images,
            kind,
            prompt_label: "Meaning",
            answer_label: "term",
            review: is_due(card, &today()),
            options: vec![],
            listen: false,
        };
    }
    if kind == "choice" && others.is_empty() {
        kind = "written";
    }
    if kind == "written" && normalize(&asd.text).is_empty() {
        kind = "self";
    }
    // Nothing to show on the back either: nothing to grade but yourself.
    if kind == "choice" && key.is_empty() {
        kind = "self";
    }
    let mut q = Question {
        card_id: card.s("id").into(),
        prompt: ps.text,
        prompt_images: ps.images,
        answer: asd.text.clone(),
        answer_images: asd.images.clone(),
        answer_key: key.clone(),
        kind,
        prompt_label: if listen { "Listen" } else if flip { "Definition" } else { "Term" },
        answer_label: if flip { "term" } else { "definition" },
        review: !test && is_due(card, &today()),
        options: vec![],
        listen,
    };
    if kind == "choice" {
        shuffle(&mut others);
        let mut opts = vec![Opt { key, text: asd.text, images: asd.images }];
        opts.extend(others.into_iter().take(3));
        shuffle(&mut opts);
        q.options = opts;
    }
    q
}

/// Cards for the next round: due reviews, then cards you're learning, then new ones
/// (in the order you wrote them, or shuffled if the deck's Learn style says so).
pub fn next_round(set: &Value, practice: bool) -> Vec<String> {
    let today = today();
    let cards = set.arr("cards");
    let style = learn_style(set);
    let size = if style.round == 0 { usize::MAX } else { style.round };
    if practice {
        let mut all: Vec<&Value> = cards.iter().collect();
        shuffle(&mut all);
        return all.into_iter().take(size).map(|c| c.s("id").to_string()).collect();
    }
    let mut due: Vec<&Value> = cards.iter().filter(|c| is_due(c, &today)).collect();
    shuffle(&mut due);
    let mut learning: Vec<&Value> = cards.iter().filter(|c| c.f("stage") == 1.0 || c.f("stage") == 2.0).collect();
    shuffle(&mut learning);
    learning.sort_by(|a, b| b.f("stage").partial_cmp(&a.f("stage")).unwrap_or(std::cmp::Ordering::Equal));
    let mut fresh: Vec<&Value> = cards.iter().filter(|c| !truthy(c.g("stage"))).collect(); // new cards in the order you wrote them
    if style.shuffle {
        shuffle(&mut fresh);
    }
    due.into_iter().chain(learning).chain(fresh).take(size).map(|c| c.s("id").to_string()).collect()
}

/// Record an answer on a card (inside commit). Returns the card's new stage.
pub fn record_answer(card: &mut Value, correct: bool, practice: bool) -> f64 {
    let seen = if truthy(card.g("seen")) { card.f("seen") } else { 0.0 };
    card.set("seen", n(seen + 1.0));
    card.set("last", n(js::now()));
    if correct {
        let r = if truthy(card.g("right")) { card.f("right") } else { 0.0 };
        card.set("right", n(r + 1.0));
    } else {
        let w = if truthy(card.g("wrong")) { card.f("wrong") } else { 0.0 };
        card.set("wrong", n(w + 1.0));
    }
    if practice {
        return card.f("stage");
    }
    let today = today();
    if !correct {
        card.set("stage", n(1.0));
        card.set("level", n(-1.0));
        card.set("due", Value::Null);
        return 1.0;
    }
    if card.f("stage") == 3.0 {
        // A spaced review: wait longer next time.
        let level = if card.g("level").is_null() { -1.0 } else { card.f("level") };
        let level = ((REVIEW_DAYS.len() - 1) as f64).min(level + 1.0);
        card.set("level", n(level));
        card.set("due", s(date_key(&add_days(&parse_key(&today), REVIEW_DAYS[level.max(0.0) as usize]))));
        return 3.0;
    }
    let st = stage(card);
    let st = if st.is_nan() { 0.0 } else { st } + 1.0;
    card.set("stage", n(st));
    if st == 3.0 {
        card.set("level", n(0.0));
        card.set("due", s(date_key(&add_days(&parse_key(&today), REVIEW_DAYS[0]))));
    }
    st
}

/// The fields Learn changes on a card.
pub const PROGRESS_KEYS: [&str; 7] = ["stage", "level", "due", "seen", "right", "wrong", "last"];

/// Start a deck over: every card back to Not studied, review dates and answer counts cleared, and
/// the last test score forgotten. The cards themselves, the notes and the deck's settings stay.
pub fn reset_progress(set: &mut Value) {
    set.del("lastTest");
    for c in set.arr_mut("cards") {
        for (k, v) in [("stage", json!(0)), ("level", json!(-1)), ("due", Value::Null), ("seen", json!(0)), ("right", json!(0)), ("wrong", json!(0)), ("last", Value::Null)] {
            c.set(k, v);
        }
    }
}

/// Re-score a card from its progress before the round, replaying every answer given this round
/// (oldest first) as (correct, practice). Only progress fields change, so edits to the card stay.
pub fn replay_answers(card: &mut Value, before: &Value, answers: &[(bool, bool)]) {
    for k in PROGRESS_KEYS {
        match before.get(k) {
            Some(v) => card.set(k, v.clone()),
            None => card.del(k),
        }
    }
    for &(correct, practice) in answers {
        record_answer(card, correct, practice);
    }
}

/// Days from today until date key k (negative = overdue).
pub fn days_until(k: &str) -> f64 {
    ((parse_key(k).ms() - parse_key(&today()).ms()) / DAY).round()
}

/// Parse pasted text: one card per line, term and definition separated by a tab, " - ", " = ", or ":".
pub fn parse_import(text: &str) -> Vec<(String, String)> {
    let mut out = vec![];
    for raw in text.split('\n') {
        let raw = raw.strip_suffix('\r').unwrap_or(raw);
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        let mut m: Vec<String> = line.split('\t').map(String::from).collect();
        if m.len() < 2 {
            m = split_dash(line);
        }
        if m.len() < 2 {
            m = match line.find(':') {
                Some(i) if i > 0 => vec![line[..i].to_string(), line[i + 1..].to_string()],
                _ => vec![line.to_string()],
            };
        }
        let term = m[0].trim().to_string();
        let def = m[1..].join(" - ").trim().to_string();
        if !term.is_empty() && !def.is_empty() {
            out.push((term, def));
        }
    }
    out
}
/// line.split(/\s+[-–—=]\s+/)
fn split_dash(line: &str) -> Vec<String> {
    let chars: Vec<char> = line.chars().collect();
    let mut out = vec![];
    let mut start = 0;
    let mut i = 0;
    while i < chars.len() {
        if chars[i].is_whitespace() {
            // run of whitespace, a dash, run of whitespace
            let mut j = i;
            while j < chars.len() && chars[j].is_whitespace() {
                j += 1;
            }
            if j < chars.len() && "-–—=".contains(chars[j]) {
                let mut k = j + 1;
                let ws0 = k;
                while k < chars.len() && chars[k].is_whitespace() {
                    k += 1;
                }
                if k > ws0 {
                    out.push(chars[start..i].iter().collect());
                    start = k;
                    i = k;
                    continue;
                }
            }
            i = j.max(i + 1);
            continue;
        }
        i += 1;
    }
    out.push(chars[start..].iter().collect());
    out
}
