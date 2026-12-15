//! Study: make decks of cards, then study them three ways: flip through them as flashcards,
//! Learn them with spaced repetition (multiple choice → typing from memory → spaced reviews),
//! or take a multiple-choice Test on every card (which never changes your Learn progress).

use crate::colorpicker::{read_swatch, swatches};
use crate::dom::{self, field_val, qa, qi, Scope};
use crate::flashcards::{card_has_content, days_until, find_set, grade_typed, learn_style, new_card, next_round, parse_import, question_for, record_answer, replay_answers, reset_progress, set_stats, shuffle, side_of, style_json, style_summary, test_cards, test_question, Question, Side, Stats, LISTEN_STYLES, QUESTION_STYLES, ROUND_SIZES, STAGES};
use crate::images::{images_html, ingest_all, on_image_paste, pick_image_files};
use crate::js::{self, num, Dt};
use crate::jv::{find, js_str, n, s, truthy, JMut, J};
use crate::sortable::make_sortable;
use crate::store::{self, new_id, SILENT, UNDO};
use crate::todo::short_date;
use crate::ui::{self, confirm_dialog, item, open_modal, pop_menu, toast, toast_undo, Action, MenuItem, ModalOpts};
use crate::speech;
use crate::util::{color_var, date_key, esc, icon};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;
use super::cardsearch;
use web_sys::Element;

pub struct Answered {
    given: String,
    grade: &'static str,
    correct: bool,
}
/// One answer given in a Learn round, kept so a miss can be marked right at the end.
pub struct Attempt {
    card_id: String,
    correct: bool,
    /// What the app graded it; `correct` differs once you mark it right.
    graded: bool,
    practice: bool,
    prompt: String,
    prompt_images: Value,
    answer: String,
    answer_images: Value,
    given: String,
    given_images: Value,
}
pub struct Session {
    set_id: String,
    practice: bool,
    round: u32,
    queue: Vec<String>,
    idx: usize,
    q: Option<Question>,
    answered: Option<Answered>,
    log: Vec<Attempt>,
    /// Each card's progress before its first answer this round.
    before_round: HashMap<String, Value>,
    repeats: HashMap<String, u32>,
    summary: bool,
    empty: bool,
    revealed: bool,
    /// A Writing question from memory: you peeked at the character.
    peeked: bool,
    /// A Tones question: the tone picked for each syllable so far (0 = not yet).
    tone_pick: Vec<u8>,
    /// A Listen and translate question: what you wrote before seeing the answer.
    translation: String,
    /// Bumped on every new session so a pending auto-advance can't touch a later one.
    gen: u32,
}
pub struct Flip {
    order: Vec<String>,
    i: usize,
    flipped: bool,
    shuffled: bool,
    /// The writing pad is open under the card (Japanese decks).
    writing: bool,
}
/// One answered Test question, kept for the results screen.
pub struct TestAnswer {
    card_id: String,
    prompt: String,
    prompt_images: Value,
    answer: String,
    answer_images: Value,
    given: String,
    given_images: Value,
    correct: bool,
    /// What the app graded it; `correct` differs once you mark it right.
    graded: bool,
}
/// A multiple-choice Test on every card of a deck (or just the ones missed last time).
pub struct TestSession {
    set_id: String,
    order: Vec<String>,
    idx: usize,
    q: Option<Question>,
    /// The option key picked for the current question.
    picked: Option<String>,
    results: Vec<TestAnswer>,
    streak: u32,
    done: bool,
    missed_only: bool,
    gen: u32,
}
/// Page state survives switching tabs, so a Learn session or Test can be resumed.
pub struct Fc {
    pub mode: String,
    pub set_id: Option<String>,
    /// The folder page being shown (mode "folder").
    pub folder_id: Option<String>,
    /// Big decks show their cards a page at a time: how many are showing, and for which deck.
    pub shown: usize,
    pub shown_for: String,
    pub session: Option<Session>,
    pub flip: Option<Flip>,
    pub test: Option<TestSession>,
    /// The library whose guide is showing (mode "guide").
    pub guide: String,
    /// A deck page's search, and the deck it's for.
    pub query: String,
    pub query_for: String,
    /// The deck whose page has shown all its cards (it draws them all at once when redrawn).
    pub full_for: String,
    /// The search across Study (the list) or a folder, and which of them it's for ("" = the list).
    pub study_q: String,
    pub study_scope: String,
}
thread_local! {
    pub static FC: RefCell<Fc> = RefCell::new(Fc { mode: "list".into(), set_id: None, folder_id: None, shown: PAGE, shown_for: String::new(), session: None, flip: None, test: None, guide: String::new(), query: String::new(), query_for: String::new(), full_for: String::new(), study_q: String::new(), study_scope: String::new() });
    static SET_GEN: std::cell::Cell<u32> = const { std::cell::Cell::new(0) };
    static SEARCH_WAIT: RefCell<Option<dom::Timeout>> = const { RefCell::new(None) };
    static ROOT: RefCell<Option<Element>> = const { RefCell::new(None) };
    static ADVANCE: RefCell<Option<dom::Timeout>> = const { RefCell::new(None) };
    static GEN: std::cell::Cell<u32> = const { std::cell::Cell::new(0) };
    /// The listening question last played on its own (session, round, question), so redrawing it
    /// (picking a tone) doesn't play it again.
    static PLAYED: RefCell<String> = const { RefCell::new(String::new()) };
}
const STAGE_COLORS: [&str; 4] = ["var(--text-3)", "var(--c1)", "var(--c3)", "var(--c5)"];
/// Cards drawn at first on a deck's page (the rest follow straight after) and in its editor (more
/// as you scroll down).
const PAGE: usize = 150;
/// Cards added to a deck's page at a time after the first ones.
const CHUNK: usize = 400;

fn root() -> Option<Element> {
    ROOT.with(|r| r.borrow().clone())
}
fn rerender() {
    if let Some(r) = root() {
        render(&r);
    }
}
/// Draw Study again if it's on screen (the pinyin converter, once its dictionary has loaded).
pub fn rerender_pub() {
    if root().is_some_and(|r| r.is_connected()) {
        rerender();
    }
}
/// A Chinese deck's pinyin switch in a session's header: one button that goes through the three ways.
fn pinyin_btn(set: &Value) -> String {
    if !crate::zh::is_zh(set) {
        return String::new();
    }
    let m = crate::zh::mode(set);
    format!(
        r#"<button class="btn sm py-btn" data-pinyin-cycle title="How Chinese shows: {} (P to change)"><span class="py-glyph" lang="zh">拼</span>{}</button>"#,
        crate::zh::mode_label(m),
        crate::zh::mode_label(m)
    )
}
/// A Chinese deck's literal-English switch (英): a word or two of English under each word.
fn gloss_btn(set: &Value) -> String {
    if !crate::zh::is_zh(set) {
        return String::new();
    }
    let on = crate::zh::gloss_on(set);
    format!(
        r#"<button class="btn sm gloss-btn{}" data-gloss-toggle aria-pressed="{on}" title="Literal English under each word: {} (E to change)"><span class="py-glyph" lang="zh">英</span>English</button>"#,
        if on { " on" } else { "" },
        if on { "on" } else { "off" }
    )
}
/// Turn a Chinese deck's literal English on or off.
fn toggle_gloss(set_id: &str) {
    let sid = set_id.to_string();
    silent(move |d| {
        if let Some(x) = d.find_mut("decks", &sid) {
            let on = x.b("gloss");
            x.set("gloss", Value::Bool(!on));
        }
    });
    rerender();
}
/// A Chinese deck's pinyin switch on its page: the three ways side by side.
fn pinyin_modes(set: &Value) -> String {
    if !crate::zh::is_zh(set) {
        return String::new();
    }
    let m = crate::zh::mode(set);
    format!(
        r#"<div class="py-modes" role="group" aria-label="Pinyin">{}</div>{}"#,
        crate::zh::MODES
            .iter()
            .map(|(k, label, about)| format!(r#"<button class="btn sm{}" data-pinyin-mode="{k}" aria-pressed="{}" title="{about}">{label}</button>"#, if *k == m { " on" } else { " ghost" }, *k == m))
            .collect::<String>(),
        gloss_btn(set)
    )
}
/// Show a Chinese deck with pinyin above the characters, without it, or in pinyin only.
fn set_pinyin_mode(set_id: &str, m: &str) {
    let (sid, m) = (set_id.to_string(), m.to_string());
    silent(move |d| {
        if let Some(x) = d.find_mut("decks", &sid) {
            x.set("pinyin", s(&m));
        }
    });
    rerender();
}
/// The text a card is read aloud with: its own (a pinyin card says its example word), else `text`.
fn say_text(set: &Value, text: &str) -> String {
    set.arr("cards").iter().find(|c| c.s("term") == text).map(|c| c.s("say")).filter(|x| !x.is_empty()).unwrap_or(text).to_string()
}
fn mode() -> String {
    FC.with(|f| f.borrow().mode.clone())
}
fn set_id() -> Option<String> {
    FC.with(|f| f.borrow().set_id.clone())
}
/// The Study page showing, for the mouse's forward button: the list, a folder, a deck, a reading, the
/// Archive or the geography games (None during Learn, Test, Flashcards or editing).
pub fn place() -> Option<String> {
    FC.with(|f| {
        let f = f.borrow();
        matches!(f.mode.as_str(), "list" | "folder" | "set" | "guide" | "archive" | "geo").then(|| {
            [f.mode.as_str(), f.folder_id.as_deref().unwrap_or(""), f.set_id.as_deref().unwrap_or(""), f.guide.as_str()].join("\u{1}")
        })
    })
}
/// Opens a page that `place` gave.
pub fn restore(p: &str) {
    let v: Vec<&str> = p.split('\u{1}').collect();
    let [mode, folder, set, guide] = v[..] else { return };
    let some = |s: &str| (!s.is_empty()).then(|| s.to_string());
    FC.with(|f| {
        let mut f = f.borrow_mut();
        f.folder_id = some(folder);
        f.guide = guide.to_string();
    });
    go(mode, Some(some(set)));
}
fn go(mode: &str, set_id: Option<Option<String>>) {
    FC.with(|f| {
        let mut f = f.borrow_mut();
        f.mode = mode.into();
        if let Some(id) = set_id {
            f.set_id = id;
        }
    });
    rerender();
}
fn silent(f: impl FnOnce(&mut Value)) {
    store::commit_with(SILENT, f);
}
fn today() -> String {
    date_key(&Dt::now())
}
fn stats(s: &Value) -> Stats {
    set_stats(s, &today())
}
fn clear_advance() {
    ADVANCE.with(|a| {
        if let Some(mut t) = a.borrow_mut().take() {
            t.cancel();
        }
    });
}

// ---------------------------------------------------------------- shared bits
fn mastery_bar(st: &Stats, big: bool) -> String {
    if st.total == 0 {
        return format!(r#"<div class="fc-bar {}"></div>"#, if big { "big" } else { "" });
    }
    format!(
        r#"<div class="fc-bar {}" role="img" aria-label="{}">{}</div>"#,
        if big { "big" } else { "" },
        STAGES.iter().enumerate().map(|(i, s)| format!("{} {s}", st.counts[i])).collect::<Vec<_>>().join(", "),
        [3, 2, 1, 0]
            .iter()
            .map(|&i| if st.counts[i] > 0 {
                format!(r#"<div style="width:{}%;background:{}" title="{} {}"></div>"#, num((st.counts[i] as f64 / st.total as f64) * 100.0), STAGE_COLORS[i], st.counts[i], STAGES[i])
            } else {
                String::new()
            })
            .collect::<String>()
    )
}
fn review_line(st: &Stats) -> String {
    if st.total == 0 {
        return "No cards yet".into();
    }
    if st.due > 0 {
        return format!(r#"<b class="fc-due">{} due for review</b>"#, st.due);
    }
    if st.mastered == st.total {
        if let Some(next) = &st.next {
            let d = days_until(next);
            return format!("All mastered · next review {}", if d <= 1.0 { "tomorrow".to_string() } else { format!("in {} days", num(d)) });
        }
    }
    format!("{} of {} mastered", st.mastered, st.total)
}
/// The picture on one side of a card in the editor, with a remove button.
fn side_img_html(c: &Value, side: &str) -> String {
    let ims = c.g(&format!("{side}Images"));
    if ims.as_list().is_empty() {
        return String::new();
    }
    format!(
        r#"<span class="img-chip">{}<button type="button" class="img-rm" data-side-rm aria-label="Remove picture" title="Remove picture">{}</button></span>"#,
        images_html(ims, "", true, false),
        icon("close", 12)
    )
}
fn stage_of(c: &Value) -> usize {
    let st = c.g("stage").as_f64().unwrap_or(0.0);
    if st.is_nan() || st == 0.0 {
        0
    } else {
        (st as usize).min(3)
    }
}
fn stage_pill(c: &Value) -> String {
    let i = stage_of(c);
    format!(r#"<span class="fc-pill" style="--pc:{}">{}</span>"#, STAGE_COLORS[i], STAGES[i])
}
fn stages_html(st: &Stats, sep: &str) -> String {
    STAGES
        .iter()
        .enumerate()
        .map(|(i, name)| format!(r#"{sep}<div class="fc-stage"><span class="dot" style="background:{}"></span><b>{}</b><span>{name}</span></div>"#, STAGE_COLORS[i], st.counts[i]))
        .collect()
}
fn title_or(s: &Value) -> String {
    let t = js_str(s.g("title"));
    if truthy(s.g("title")) {
        t
    } else {
        "Untitled deck".into()
    }
}
fn cards_word(n: usize) -> &'static str {
    if n == 1 {
        "card"
    } else {
        "cards"
    }
}

// ---------------------------------------------------------------- deck list and folders
fn deck_tile(s: &Value) -> String {
    let st = stats(s);
    format!(
        "<button class=\"card fc-set\" data-open-set=\"{}\" style=\"--sc:{}\">\n          <div class=\"fc-set-title\">{}</div>\n          <div class=\"fc-set-meta\">{} {}{}</div>\n          {}\n          <div class=\"fc-set-foot\">{}</div>\n        </button>",
        s.s("id"),
        color_var(s.g("color")),
        esc(&title_or(s)),
        fmt_count(st.total),
        cards_word(st.total),
        if truthy(s.g("description")) { format!(" · {}", esc(&js_str(s.g("description")))) } else { String::new() },
        mastery_bar(&st, false),
        review_line(&st)
    )
}
/// 1234 → "1,234"
fn fmt_count(n: usize) -> String {
    let d = n.to_string();
    let mut out = String::new();
    for (i, c) in d.chars().enumerate() {
        if i > 0 && (d.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    out
}
fn folders() -> Vec<Value> {
    store::data().arr("folders").to_vec()
}
/// The search scope of the Archive page (folder ids are never this).
const ARCHIVE: &str = "~archive";
/// A folder you put in the Archive: kept with everything in it, but not shown in Study.
fn folder_archived(f: &Value) -> bool {
    truthy(f.g("archived"))
}
/// A deck that's in the Archive: archived itself, or in an archived folder.
fn archived(d: &Value) -> bool {
    if truthy(d.g("archived")) {
        return true;
    }
    let fid = d.s("folder");
    !fid.is_empty() && store::data().arr("folders").iter().any(|f| f.s("id") == fid && folder_archived(f))
}
/// Put a folder or deck (`what`: "folders" or "decks") in the Archive, or take it out.
fn set_archived(what: &'static str, id: &str, on: bool) {
    let id = id.to_string();
    store::commit_with(UNDO, move |d| {
        if let Some(x) = d.arr_mut(what).iter_mut().find(|x| x.s("id") == id) {
            if on {
                x.set("archived", n(js::now()));
            } else {
                x.del("archived");
            }
        }
    });
}
fn open_archive() {
    FC.with(|f| f.borrow_mut().folder_id = None);
    go("archive", Some(None));
}
/// Where Back goes from a folder: the Archive for an archived one.
fn folder_back(fid: &str) {
    if store::data().arr("folders").iter().any(|f| f.s("id") == fid && folder_archived(f)) {
        open_archive();
    } else {
        back_to_list();
    }
}
/// Where Back goes from a deck: its folder, else the Archive (an archived deck) or Study.
fn deck_back(set_id: &str) {
    match find_set(set_id) {
        Some(x) => match folder_of(&x) {
            Some(fid) => open_folder(&fid),
            None if archived(&x) => open_archive(),
            None => back_to_list(),
        },
        None => back_to_list(),
    }
}
/// The folder a deck is in (if that folder still exists).
fn folder_of(set: &Value) -> Option<String> {
    let f = set.s("folder");
    (!f.is_empty() && store::data().arr("folders").iter().any(|x| x.s("id") == f)).then(|| f.to_string())
}
fn folder_title(f: &Value) -> String {
    if f.s("title").trim().is_empty() {
        "Untitled folder".into()
    } else {
        f.s("title").to_string()
    }
}
fn folder_tile(f: &Value, decks: &[Value]) -> String {
    let fid = f.s("id");
    // A folder in Study counts the decks it shows (its archived ones are in the Archive).
    let all_of_it = folder_archived(f);
    let inside: Vec<&Value> = decks.iter().filter(|d| d.s("folder") == fid && (all_of_it || !truthy(d.g("archived")))).collect();
    let cards: usize = inside.iter().map(|d| d.arr("cards").len()).sum();
    let due: usize = inside.iter().map(|d| stats(d).due).sum();
    format!(
        r#"<button class="card fc-set fc-folder" data-open-folder="{fid}" style="--sc:{}"><div class="fc-folder-top"><span class="fc-folder-icon">{}</span><div class="fc-set-title">{}</div></div><div class="fc-set-meta">{} {} · {} {}</div><div class="fc-set-foot">{}</div></button>"#,
        color_var(f.g("color")),
        icon("folder", 20),
        esc(&folder_title(f)),
        inside.len(),
        if inside.len() == 1 { "deck" } else { "decks" },
        fmt_count(cards),
        cards_word(cards),
        if due > 0 { format!(r#"<b class="fc-due">{due} due for review</b>"#) } else if inside.is_empty() { "Empty".to_string() } else { "Open folder".to_string() }
    )
}
fn geo_tile() -> String {
    format!(
        r#"<button class="card fc-set fc-folder geo-tile" data-open-geo style="--sc:var(--c2)"><div class="fc-folder-top"><span class="fc-folder-icon">{}</span><div class="fc-set-title">Geography</div></div><div class="fc-set-meta">Maps, capitals and flags · English or <span lang="zh-CN">中文</span></div><div class="fc-set-foot">{}</div></button>"#,
        icon("globe", 20),
        super::geo::tile_line()
    )
}

/// The search box for all of Study (`folder`: only that folder's decks).
fn study_search_box(folder: Option<&str>) -> String {
    let q = FC.with(|f| {
        let mut f = f.borrow_mut();
        let scope = folder.unwrap_or("").to_string();
        if f.study_scope != scope {
            f.study_scope = scope;
            f.study_q.clear();
        }
        f.study_q.clone()
    });
    let what = match folder {
        None => "Search all decks",
        Some(ARCHIVE) => "Search the Archive",
        Some(_) => "Search this folder",
    };
    format!(r#"<input type="search" class="fc-search" data-study-search data-keep="fc-study-search" placeholder="{what}" aria-label="{what}" value="{}">"#, esc(&q))
}
/// Show the cards matching the Study search (loading ready-made decks' text the first time).
fn run_study_search(p: &Element, folder: Option<String>) {
    let q = FC.with(|f| f.borrow().study_q.clone());
    let Some(res) = qi(p, "[data-study-results]") else { return };
    let on = !q.trim().is_empty();
    dom::toggle(p, "fc-searching", on);
    dom::set_hidden(&res, !on);
    if !on {
        res.set_inner_html("");
        return;
    }
    // Study searches what it shows (not the Archive); the Archive searches what's archived; a folder its own decks.
    let keep = {
        let folder = folder.clone();
        move |d: &Value| match folder.as_deref() {
            None => !archived(d),
            Some(ARCHIVE) => archived(d),
            Some(f) => d.s("folder") == f,
        }
    };
    let libs = cardsearch::lib_decks(&keep);
    if cardsearch::missing(&libs) {
        res.set_inner_html(r#"<p class="muted pad" data-searching>Searching…</p>"#);
        let (p, folder) = (p.clone(), folder.clone());
        wasm_bindgen_futures::spawn_local(async move {
            cardsearch::load_for(&libs).await;
            if p.is_connected() && FC.with(|f| f.borrow().study_q == q) {
                run_study_search(&p, folder);
            }
        });
        return;
    }
    let (hits, total) = cardsearch::search(&q, &keep, 200);
    let d = store::data();
    let deck_of = |id: &str| d.arr("decks").iter().find(|x| x.s("id") == id).cloned().unwrap_or(Value::Null);
    let rows: String = hits
        .iter()
        .map(|h| {
            let deck = deck_of(&h.deck);
            let lang = deck.s("lang");
            format!(
                r#"<li class="fc-row fc-hit" data-hit-deck="{}" data-hit-term="{}"><div class="fc-term"><span{}>{}</span>{}</div><div class="fc-def">{}</div><div class="fc-row-meta"><small class="fc-hit-deck">{}</small></div></li>"#,
                esc(&h.deck),
                esc(&h.term),
                if lang.is_empty() { String::new() } else { format!(r#" lang="{}""#, esc(lang)) },
                esc(&h.term),
                if h.py.is_empty() || h.py == h.term { String::new() } else { format!(r#" <small class="fc-hit-py">{}</small>"#, esc(&h.py)) },
                esc(&h.def),
                esc(&title_or(&deck))
            )
        })
        .collect();
    res.set_inner_html(&format!(
        r#"<div class="card-head"><h2>Search</h2><span class="muted" data-hit-count>{}</span></div>{}"#,
        match total {
            0 => format!("No cards match “{}”", esc(q.trim())),
            1 => "1 card matches · click it to open its deck".to_string(),
            n if n > hits.len() => format!("{} cards match · the best {} shown · click one to open its deck", fmt_count(n), hits.len()),
            n => format!("{} cards match · click one to open its deck", fmt_count(n)),
        },
        if rows.is_empty() { String::new() } else { format!(r#"<ol class="fc-list fc-hits">{rows}</ol>"#) }
    ));
}
/// Typing in a Study search box, or clicking a card it found. True if the event was one of those.
fn study_search_event(e: &web_sys::Event, p: &Element, folder: Option<String>) -> bool {
    if e.type_() == "input" {
        let Some(t) = dom::target(e).filter(|t| t.matches("[data-study-search]").unwrap_or(false)) else { return false };
        FC.with(|f| f.borrow_mut().study_q = dom::val(&t));
        let p = p.clone();
        let t = dom::timeout(150.0, move || run_study_search(&p, folder));
        SEARCH_WAIT.with(|w| {
            if let Some(mut old) = w.borrow_mut().replace(t) {
                old.cancel();
            }
        });
        return true;
    }
    let Some(h) = dom::closest(e, "[data-hit-deck]") else { return false };
    let (deck, term) = (dom::data_s(&h, "hit-deck"), dom::data_s(&h, "hit-term"));
    FC.with(|f| {
        let mut f = f.borrow_mut();
        f.query = term;
        f.query_for = deck.clone();
    });
    go("set", Some(Some(deck)));
    true
}

fn render_list(sc: &Scope, container: &Element) {
    let d = store::data();
    let all = d.arr("decks");
    let fl: Vec<Value> = folders().into_iter().filter(|f| !folder_archived(f)).collect();
    let loose: Vec<&Value> = all.iter().filter(|s| folder_of(s).is_none() && !archived(s)).collect();
    let folder_grid = format!(r#"<div class="fc-grid">{}{}</div>"#, geo_tile(), fl.iter().map(|f| folder_tile(f, all)).collect::<String>());
    // What's in the Archive: folders, and decks not inside one of them.
    let arch_folders = folders().iter().filter(|f| folder_archived(f)).count();
    let arch_decks = all.iter().filter(|x| truthy(x.g("archived")) && !folder_of(x).is_some_and(|fid| d.arr("folders").iter().any(|f| f.s("id") == fid && folder_archived(f)))).count();
    let archive = if arch_folders + arch_decks == 0 {
        String::new()
    } else {
        let mut parts = vec![];
        if arch_folders > 0 {
            parts.push(format!("{arch_folders} {}", if arch_folders == 1 { "folder" } else { "folders" }));
        }
        if arch_decks > 0 {
            parts.push(format!("{arch_decks} {}", if arch_decks == 1 { "deck" } else { "decks" }));
        }
        format!(r#"<div class="fc-archive-row"><button class="btn ghost" data-open-archive>{}Archive <span class="muted">· {}</span></button></div>"#, icon("archive", 16), parts.join(", "))
    };
    let search = if all.is_empty() { String::new() } else { study_search_box(None) };
    let decks = if all.is_empty() {
        format!(
            "<div class=\"card empty-state fc-empty\">\n        <div class=\"empty-icon\">{}</div>\n        <h3>Make your first deck</h3>\n        <p class=\"muted\">A deck is a group of cards on one topic, like “Spanish verbs” or “Biology ch. 4”. Type the cards in, or paste a list to import them.</p>\n        <button class=\"btn primary\" data-new-set>{}New deck</button>\n      </div>",
            icon("cards", 24),
            icon("plus", 16)
        )
    } else if loose.is_empty() {
        String::new()
    } else {
        format!(r#"<h2 class="fc-section">Decks</h2><div class="fc-grid">{}</div>"#, loose.iter().map(|s| deck_tile(s)).collect::<String>())
    };
    container.set_inner_html(&format!(
        "\n    <div class=\"page fc-page\">\n      <header class=\"toolbar\">\n        <div class=\"tb-left\"><div><h1>Study</h1><p class=\"sub\">Make decks of cards, then study them as flashcards, learn them with spaced repetition, or take a multiple-choice test.</p></div></div>\n        <div class=\"tb-right\">\n          {search}<button class=\"btn\" data-import-new>{}Import</button>\n          <button class=\"btn\" data-new-folder>{}New folder</button>\n          <button class=\"btn primary\" data-new-set>{}New deck</button>\n          <button class=\"icon-btn\" data-list-menu aria-label=\"More\" title=\"More\">{}</button>\n        </div>\n      </header>\n      <section class=\"card fc-results\" data-study-results hidden></section>\n      <div class=\"fc-browse\"><h2 class=\"fc-section\">Folders</h2>{folder_grid}\n      {decks}{archive}</div>\n    </div>",
        icon("upload", 16),
        icon("folder", 16),
        icon("plus", 16),
        icon("more", 18)
    ));
    if let Some(p) = qi(container, ".page") {
        run_study_search(&p, None);
        let p2 = p.clone();
        sc.on(&p, "input", move |e| {
            study_search_event(&e, &p2, None);
        });
        let p2 = p.clone();
        sc.on(&p, "click", move |e| {
            if study_search_event(&e, &p2, None) {
                return;
            }
            if dom::closest(&e, "[data-new-set]").is_some() {
                create_set(None, None);
                return;
            }
            if dom::closest(&e, "[data-new-folder]").is_some() {
                new_folder(None);
                return;
            }
            if dom::closest(&e, "[data-import-new]").is_some() {
                open_import(None);
                return;
            }
            if let Some(b) = dom::closest(&e, "[data-list-menu]") {
                if LIBRARY.is_empty() {
                    pop_menu(&b, vec![item("Import a list of cards", "upload", || open_import(None))]);
                } else {
                    pop_menu(&b, vec![item("Ready-made decks", "cards", open_library)]);
                }
                return;
            }
            if dom::closest(&e, "[data-open-geo]").is_some() {
                super::geo::open_hub();
                return;
            }
            if dom::closest(&e, "[data-open-archive]").is_some() {
                open_archive();
                return;
            }
            if let Some(o) = dom::closest(&e, "[data-open-folder]") {
                open_folder(&dom::data_s(&o, "open-folder"));
                return;
            }
            if let Some(o) = dom::closest(&e, "[data-open-set]") {
                go("set", Some(Some(dom::data_s(&o, "open-set"))));
            }
        });
    }
}

/// The Archive: folders and decks put away from Study. They keep their cards and progress and open
/// as usual from here.
fn render_archive(sc: &Scope, container: &Element) {
    let d = store::data();
    let all = d.arr("decks");
    let fl: Vec<Value> = folders().into_iter().filter(folder_archived).collect();
    let decks: Vec<&Value> = all.iter().filter(|x| truthy(x.g("archived")) && !folder_of(x).is_some_and(|fid| fl.iter().any(|f| f.s("id") == fid))).collect();
    let in_archive = fl.len() + decks.len();
    let body = if in_archive == 0 {
        format!(
            r#"<div class="card empty-state fc-empty"><div class="empty-icon">{}</div><h3>Nothing in the Archive</h3><p class="muted">Archive a folder or deck you’re not using (More → Archive on its page). It leaves Study but keeps its cards and progress, and you can open it here any time.</p></div>"#,
            icon("archive", 24)
        )
    } else {
        format!(
            "{}{}",
            if fl.is_empty() { String::new() } else { format!(r#"<h2 class="fc-section">Folders</h2><div class="fc-grid">{}</div>"#, fl.iter().map(|f| folder_tile(f, all)).collect::<String>()) },
            if decks.is_empty() { String::new() } else { format!(r#"<h2 class="fc-section">Decks</h2><div class="fc-grid">{}</div>"#, decks.iter().map(|s| deck_tile(s)).collect::<String>()) }
        )
    };
    container.set_inner_html(&format!(
        r#"<div class="page fc-page fc-archive-page"><header class="toolbar"><div class="tb-left"><button class="icon-btn" data-back aria-label="Back to Study" title="Back to Study">{}</button><div><h1>Archive</h1><p class="sub">Put away from Study, with all their cards and progress. Open them here, or bring them back with More → Unarchive.</p></div></div><div class="tb-right">{}</div></header><section class="card fc-results" data-study-results hidden></section><div class="fc-browse">{body}</div></div>"#,
        icon("back", 18),
        if in_archive == 0 { String::new() } else { study_search_box(Some(ARCHIVE)) }
    ));
    let Some(p) = qi(container, ".page") else { return };
    run_study_search(&p, Some(ARCHIVE.to_string()));
    {
        let p2 = p.clone();
        sc.on(&p, "input", move |e| {
            study_search_event(&e, &p2, Some(ARCHIVE.to_string()));
        });
    }
    let p2 = p.clone();
    sc.on(&p, "click", move |e| {
        if study_search_event(&e, &p2, Some(ARCHIVE.to_string())) {
            return;
        }
        if dom::closest(&e, "[data-back]").is_some() {
            back_to_list();
            return;
        }
        if let Some(o) = dom::closest(&e, "[data-open-folder]") {
            open_folder(&dom::data_s(&o, "open-folder"));
            return;
        }
        if let Some(o) = dom::closest(&e, "[data-open-set]") {
            go("set", Some(Some(dom::data_s(&o, "open-set"))));
        }
    });
}

fn open_folder(id: &str) {
    FC.with(|f| f.borrow_mut().folder_id = Some(id.to_string()));
    go("folder", Some(None));
}
/// Back to the Study list (from a folder or the geography games).
pub fn back_to_list() {
    FC.with(|f| f.borrow_mut().folder_id = None);
    go("list", Some(None));
}
/// Show the geography games (they draw inside the Study page).
pub fn show_geo() {
    go("geo", Some(None));
}

fn render_folder(sc: &Scope, container: &Element, folder: &Value) {
    let d = store::data();
    let fid = folder.s("id").to_string();
    let is_arch = folder_archived(folder);
    // In a folder you use, decks you archived are in the Archive; an archived folder shows them all.
    let inside: Vec<&Value> = d.arr("decks").iter().filter(|s| s.s("folder") == fid && (is_arch || !truthy(s.g("archived")))).collect();
    let hidden = if is_arch { 0 } else { d.arr("decks").iter().filter(|s| s.s("folder") == fid && truthy(s.g("archived"))).count() };
    let cards: usize = inside.iter().map(|s| s.arr("cards").len()).sum();
    container.set_inner_html(&format!(
        "\n    <div class=\"page fc-page fc-folder-page\" style=\"--sc:{}\">\n      <header class=\"toolbar\">\n        <div class=\"tb-left\">\n          <button class=\"icon-btn\" data-back aria-label=\"All of Study\" title=\"Back to Study\">{}</button>\n          <div><h1>{}</h1><p class=\"sub\">{} · {} {} · {} {}</p></div>\n        </div>\n        <div class=\"tb-right\">\n          {}<button class=\"btn primary\" data-new-set>{}New deck</button>\n          <button class=\"icon-btn\" data-folder-menu aria-label=\"More\" title=\"More\">{}</button>\n        </div>\n      </header>\n      <section class=\"card fc-results\" data-study-results hidden></section>\n      <div class=\"fc-browse\">{}</div>\n    </div>",
        color_var(folder.g("color")),
        icon("back", 18),
        esc(&folder_title(folder)),
        if is_arch { "Archived folder" } else { "Folder" },
        inside.len(),
        if inside.len() == 1 { "deck" } else { "decks" },
        fmt_count(cards),
        cards_word(cards),
        if inside.is_empty() { String::new() } else { study_search_box(Some(&fid)) },
        icon("plus", 16),
        icon("more", 18),
        if inside.is_empty() {
            format!(
                r#"<div class="card empty-state fc-empty"><div class="empty-icon">{}</div><h3>This folder is empty</h3><p class="muted">Make a deck here, or move one in from its page (More → Move to folder).</p><button class="btn primary" data-new-set>{}New deck</button></div>"#,
                icon("folder", 24),
                icon("plus", 16)
            )
        } else {
            format!(r#"<div class="fc-grid">{}</div>"#, inside.iter().map(|s| deck_tile(s)).collect::<String>())
        }
    ));
    let Some(p) = qi(container, ".page") else { return };
    let note = match (is_arch, hidden) {
        (true, _) => format!(r#"<div class="fc-archive-note card">{}<span>This folder is in the Archive, so it doesn’t show in Study. Its decks keep their progress.</span><button class="btn sm" data-unarchive-folder>Unarchive</button></div>"#, icon("archive", 16)),
        (false, 0) => String::new(),
        (false, n) => format!(r#"<div class="fc-archive-row"><button class="btn ghost" data-open-archive>{}{n} archived {} from this folder</button></div>"#, icon("archive", 16), if n == 1 { "deck" } else { "decks" }),
    };
    if !note.is_empty() {
        if let Some(b) = qi(&p, ".fc-browse") {
            let _ = b.insert_adjacent_html(if is_arch { "afterbegin" } else { "beforeend" }, &note);
        }
    }
    // A ready-made folder with a guide (Japanese) gets a Guide tile first; one with several readings
    // (CompTIA A+, Exercise) gets a tile for each, in order, before its decks.
    let lib = folder.s("library").to_string();
    if !lib.is_empty() {
        let p2 = p.clone();
        wasm_bindgen_futures::spawn_local(async move {
            let Some(ix) = crate::library::index(&lib).await else { return };
            if !p2.is_connected() || qi(&p2, "[data-guide]").is_some() {
                return;
            }
            let tile = |id: &str, g: &Value| {
                format!(
                    r#"<button class="card fc-set guide-tile" data-guide="{}"><span class="gt-icon">{}</span><span class="gt-text"><b>{}</b><small>{}</small></span></button>"#,
                    esc(id),
                    icon("book", 22),
                    esc(g.s("title")),
                    esc(g.s("subtitle"))
                )
            };
            let mut tiles = String::new();
            if ix.g("guide").is_object() {
                tiles.push_str(&tile(&lib, ix.g("guide")));
            }
            for g in ix.arr("guides") {
                tiles.push_str(&tile(&format!("{lib}:{}", g.s("key")), g));
            }
            if tiles.is_empty() {
                return;
            }
            if let Some(grid) = qi(&p2, ".fc-grid") {
                let _ = grid.insert_adjacent_html("afterbegin", &tiles);
            }
        });
    }
    run_study_search(&p, Some(fid.clone()));
    {
        let (p2, f2) = (p.clone(), fid.clone());
        sc.on(&p, "input", move |e| {
            study_search_event(&e, &p2, Some(f2.clone()));
        });
    }
    let p2 = p.clone();
    sc.on(&p, "click", move |e| {
        if study_search_event(&e, &p2, Some(fid.clone())) {
            return;
        }
        if dom::closest(&e, "[data-back]").is_some() {
            folder_back(&fid);
            return;
        }
        if dom::closest(&e, "[data-open-archive]").is_some() {
            open_archive();
            return;
        }
        if dom::closest(&e, "[data-unarchive-folder]").is_some() {
            set_archived("folders", &fid, false);
            toast_undo("Folder is back in Study");
            return;
        }
        if let Some(g) = dom::closest(&e, "[data-guide]") {
            FC.with(|f| f.borrow_mut().guide = dom::data_s(&g, "guide"));
            go("guide", Some(None));
            return;
        }
        if dom::closest(&e, "[data-new-set]").is_some() {
            create_set(None, Some(fid.clone()));
            return;
        }
        if let Some(o) = dom::closest(&e, "[data-open-set]") {
            go("set", Some(Some(dom::data_s(&o, "open-set"))));
            return;
        }
        let Some(mb) = dom::closest(&e, "[data-folder-menu]") else { return };
        let (a, b, c, x) = (fid.clone(), fid.clone(), fid.clone(), fid.clone());
        let is_arch = store::data().arr("folders").iter().any(|f| f.s("id") == fid && folder_archived(f));
        pop_menu(
            &mb,
            vec![
                item("Rename folder", "edit", move || rename_folder(&a)),
                if is_arch {
                    item("Unarchive (back to Study)", "archive", move || {
                        set_archived("folders", &x, false);
                        toast_undo("Folder is back in Study");
                    })
                } else {
                    item("Archive folder (hide from Study)", "archive", move || {
                        set_archived("folders", &x, true);
                        back_to_list();
                        toast_undo("Folder archived · it’s in the Archive at the bottom of Study");
                    })
                },
                MenuItem::Sep,
                ui::danger("Delete folder (keep its decks)", "folder", move || delete_folder(&b, false)),
                ui::danger("Delete folder and its decks", "trash", move || delete_folder(&c, true)),
            ],
        );
    });
}

/// Ask for a folder name; with `then_move`, the deck goes into the new folder.
fn new_folder(then_move: Option<String>) {
    let body = r#"<form class="form"><label class="field"><span>Folder name</span><input type="text" name="title" maxlength="60" placeholder="e.g. Spanish, Biology" autofocus></label></form>"#.to_string();
    open_modal(
        ModalOpts {
            title: "New folder".into(),
            width: 420,
            body,
            actions: vec![
                Action::new("Cancel", "ghost"),
                Action::new("Make folder", "primary").click(move |m| {
                    let title = field_val(&m.el(), "title").trim().to_string();
                    if title.is_empty() {
                        if let Some(i) = dom::field(&m.el(), "title") {
                            dom::focus(&i);
                        }
                        return true;
                    }
                    let d = store::data();
                    let used: Vec<f64> = d.arr("folders").iter().filter_map(|f| f.g("color").as_f64()).collect();
                    let color = (0..8).find(|i| !used.contains(&(*i as f64))).unwrap_or(0);
                    drop(d);
                    let id = new_id();
                    let folder = crate::obj! { "id" => id.clone(), "title" => title, "color" => color, "createdAt" => n(js::now()) };
                    let mv = then_move.clone();
                    let id2 = id.clone();
                    store::commit(move |d| {
                        d.arr_mut("folders").push(folder);
                        if let Some(sid) = &mv {
                            if let Some(x) = d.find_mut("decks", sid) {
                                x.set("folder", s(id2));
                            }
                        }
                    });
                    m.close_null();
                    if then_move.is_some() {
                        toast("Moved to the new folder");
                    } else {
                        open_folder(&id);
                    }
                    true
                }),
            ],
            ..Default::default()
        },
        |_, _| {},
    );
}
fn rename_folder(id: &str) {
    let Some(f) = store::data().arr("folders").iter().find(|x| x.s("id") == id).cloned() else { return };
    let body = format!(r#"<form class="form"><label class="field"><span>Folder name</span><input type="text" name="title" maxlength="60" value="{}" autofocus></label></form>"#, esc(f.s("title")));
    let id = id.to_string();
    open_modal(
        ModalOpts {
            title: "Rename folder".into(),
            width: 420,
            body,
            actions: vec![
                Action::new("Cancel", "ghost"),
                Action::new("Save", "primary").click(move |m| {
                    let title = field_val(&m.el(), "title").trim().to_string();
                    if !title.is_empty() {
                        let id = id.clone();
                        store::commit(move |d| {
                            if let Some(f) = d.arr_mut("folders").iter_mut().find(|x| x.s("id") == id) {
                                f.set("title", s(title));
                            }
                        });
                    }
                    false
                }),
            ],
            ..Default::default()
        },
        |_, _| {},
    );
}
fn delete_folder(id: &str, with_decks: bool) {
    let Some(f) = store::data().arr("folders").iter().find(|x| x.s("id") == id).cloned() else { return };
    let n_decks = store::data().arr("decks").iter().filter(|d| d.s("folder") == id).count();
    let id = id.to_string();
    wasm_bindgen_futures::spawn_local(async move {
        let (title, msg) = if with_decks {
            (format!("Delete “{}” and its decks?", folder_title(&f)), format!("The folder and its {n_decks} {} (with all their cards and progress) will be removed.", if n_decks == 1 { "deck" } else { "decks" }))
        } else {
            (format!("Delete the folder “{}”?", folder_title(&f)), format!("Its {n_decks} {} will move out of the folder; nothing else changes.", if n_decks == 1 { "deck" } else { "decks" }))
        };
        if !confirm_dialog(&title, &msg, "Delete", "danger").await {
            return;
        }
        let was_archived = folder_archived(&f);
        store::commit_with(UNDO, move |d| {
            d.arr_mut("folders").retain(|x| x.s("id") != id);
            if with_decks {
                d.arr_mut("decks").retain(|x| x.s("folder") != id);
            } else {
                for x in d.arr_mut("decks").iter_mut().filter(|x| x.s("folder") == id) {
                    x.del("folder");
                }
            }
        });
        if was_archived {
            open_archive();
        } else {
            back_to_list();
        }
        toast_undo("Folder deleted");
    });
}
/// "Move to folder…" from a deck's More menu.
fn move_to_folder(set_id: &str) {
    let Some(set) = find_set(set_id) else { return };
    let cur = folder_of(&set).unwrap_or_default();
    let fl = folders();
    let opt = |v: &str, label: &str| format!(r#"<label class="style-opt"><input type="radio" name="folder" value="{}"{}><span><b>{}</b></span></label>"#, esc(v), if v == cur { " checked" } else { "" }, esc(label));
    let body = format!(
        r#"<form class="form"><div class="style-opts folder-opts">{}{}</div><p class="hint">Or <button type="button" class="link" data-new-folder-move>make a new folder</button> for this deck.</p></form>"#,
        opt("", "No folder"),
        fl.iter().map(|f| opt(f.s("id"), &if folder_archived(f) { format!("{} (archived)", folder_title(f)) } else { folder_title(f) })).collect::<String>()
    );
    let sid = set_id.to_string();
    let sid2 = sid.clone();
    open_modal(
        ModalOpts {
            title: format!("Move “{}”", title_or(&set)),
            width: 440,
            body,
            actions: vec![
                Action::new("Cancel", "ghost"),
                Action::new("Move", "primary").click(move |m| {
                    let to = qi(&m.el(), "[name=folder]:checked").map(|e| dom::val(&e)).unwrap_or_default();
                    let sid = sid.clone();
                    store::commit(move |d| {
                        if let Some(x) = d.find_mut("decks", &sid) {
                            if to.is_empty() {
                                x.del("folder");
                            } else {
                                x.set("folder", s(to));
                            }
                        }
                    });
                    toast("Deck moved");
                    false
                }),
            ],
            ..Default::default()
        },
        move |el, m| {
            if let Some(b) = qi(el, "[data-new-folder-move]") {
                let (m2, sid) = (m.clone(), sid2.clone());
                m.on(&b, "click", move |_| {
                    m2.close_null();
                    new_folder(Some(sid.clone()));
                });
            }
        },
    );
}

// ---------------------------------------------------------------- ready-made decks (German, Japanese, Spanish, Chinese, CompTIA A+, Exercise)
/// Built-in decks in ui/renderer/library: added to your data once, then they're your decks. Their
/// card text stays in the library files (filled in when a deck is opened), so your data file holds
/// only your progress. A "clean" build (`node build/build.js clean`) ships none.
const LIBRARY: &[&str] = if option_env!("CADENCE_NO_LIBRARY").is_some() { &[] } else { &["german", "japanese", "spanish", "chinese", "aplus", "exercise"] };

/// Put a library's folder and decks into the data (the decks you don't have yet).
async fn add_library(name: &str, only: Option<&str>) -> usize {
    let Some(lib) = crate::library::index(name).await else { return 0 };
    let have: Vec<String> = store::data().arr("decks").iter().map(|x| x.s("id").to_string()).collect();
    let mut new: Vec<Value> = vec![];
    for d in lib.arr("decks") {
        if only.is_some_and(|k| d.s("key") != k) || have.iter().any(|h| *h == format!("lib-{}", d.s("key"))) {
            continue;
        }
        if let Some(cards) = crate::library::deck_cards(lib.s("id"), d.s("key")).await {
            new.push(crate::library::new_deck(&lib, d, &cards));
        }
    }
    let count = new.len();
    let folder = lib.g("folder").clone();
    let (lib_id, ver) = (lib.s("id").to_string(), lib.g("version").clone());
    store::commit_with(SILENT, move |d| {
        if !d.arr("folders").iter().any(|f| f.s("id") == folder.s("id")) {
            let mut f = folder.clone();
            f.set("createdAt", n(js::now()));
            f.set("library", s(&lib_id));
            d.arr_mut("folders").push(f);
        }
        let have: Vec<String> = d.arr("decks").iter().map(|x| x.s("id").to_string()).collect();
        d.arr_mut("decks").extend(new.into_iter().filter(|x| !have.iter().any(|h| h == x.s("id"))));
        if !d.g("libraryAdded").is_object() {
            d.set("libraryAdded", json!({}));
        }
        if only.is_none() || d.g("libraryAdded").g(&lib_id).is_null() {
            d.gm("libraryAdded").set(&lib_id, ver);
        }
    });
    count
}
/// Bring the decks of a library you have up to date with it, if it asks for that (`library::upgrade`).
async fn upgrade_library(name: &str) -> bool {
    let added = store::data().g("libraryAdded").g(name).clone();
    let Some(lib) = crate::library::index(name).await else { return false };
    if !crate::library::needs_upgrade(&lib, &added) {
        return false;
    }
    let mut cards = std::collections::HashMap::new();
    for d in lib.arr("decks") {
        let Some(c) = crate::library::deck_cards(lib.s("id"), d.s("key")).await else { return false };
        cards.insert(d.s("key").to_string(), c);
    }
    store::commit_with(SILENT, move |d| crate::library::upgrade(d, &lib, &cards, js::now()));
    true
}
/// Once per library: add its decks for everyone (a fixture or a user who has it already is skipped).
pub fn ensure_library() {
    wasm_bindgen_futures::spawn_local(async {
        let info = js::invoke("app_info", json!({})).await.map(|v| js::from_js(&v)).unwrap_or(Value::Null);
        if info.g("library") == &Value::Bool(false) {
            return;
        }
        // A library you have that changed its decks (Chinese 2: the HSK lists): yours follow it.
        for &name in LIBRARY {
            if upgrade_library(name).await && matches!(mode().as_str(), "list" | "folder" | "archive") {
                rerender();
            }
        }
        for &name in LIBRARY {
            if store::data().g("libraryAdded").g(name).is_null() && add_library(name, None).await > 0 && matches!(mode().as_str(), "list" | "folder" | "archive") {
                rerender();
            }
        }
        // A folder whose voice installs by itself (Spanish), once it's there.
        for &name in LIBRARY {
            if store::data().g("libraryAdded").g(name).is_null() {
                continue;
            }
            if let Some(ix) = crate::library::index(name).await {
                if ix.b("autoVoice") && !ix.s("voice").is_empty() {
                    speech::auto_install(ix.s("voice"));
                }
            }
        }
        crate::library::slim_old_decks().await;
    });
}
fn open_library() {
    wasm_bindgen_futures::spawn_local(async {
        let mut libs = vec![];
        for &name in LIBRARY {
            if let Some(l) = crate::library::index(name).await {
                libs.push(l);
            }
        }
        let have: Vec<String> = store::data().arr("decks").iter().map(|x| x.s("id").to_string()).collect();
        let rows: String = libs
            .iter()
            .map(|lib| {
                format!(
                    r#"<h3 class="lib-head">{}{}</h3><ul class="lib-list">{}</ul><p class="muted small">{}</p>"#,
                    icon("folder", 16),
                    esc(lib.g("folder").s("title")),
                    lib.arr("decks")
                        .iter()
                        .map(|d| {
                            let added = have.iter().any(|h| *h == format!("lib-{}", d.s("key")));
                            format!(
                                r#"<li><div><b>{}</b><small>{} cards · {}</small></div>{}</li>"#,
                                esc(d.s("title")),
                                fmt_count(d.g("count").as_u64().unwrap_or(0) as usize),
                                esc(d.s("description")),
                                if added { r#"<span class="muted small">Added</span>"#.to_string() } else { format!(r#"<button class="btn sm" data-lib-add="{}" data-lib="{}">Add</button>"#, esc(d.s("key")), esc(lib.s("id"))) }
                            )
                        })
                        .collect::<String>(),
                    esc(lib.s("credit"))
                )
            })
            .collect();
        let libs = Rc::new(libs);
        open_modal(
            ModalOpts { title: "Ready-made decks".into(), width: 600, class_name: "lib-modal".into(), body: format!(r#"<div class="lib">{rows}</div>"#), actions: vec![Action::new("Done", "primary")], ..Default::default() },
            move |el, m| {
                let libs = libs.clone();
                m.on(el, "click", move |e| {
                    let Some(b) = dom::closest(&e, "[data-lib-add]") else { return };
                    let (key, lid) = (dom::data_s(&b, "lib-add"), dom::data_s(&b, "lib"));
                    if libs.iter().any(|l| l.s("id") == lid) {
                        let _ = b.set_attribute("disabled", "");
                        wasm_bindgen_futures::spawn_local(async move {
                            add_library(&lid, Some(&key)).await;
                            b.set_outer_html(r#"<span class="muted small">Added</span>"#);
                            rerender();
                        });
                    }
                });
            },
        );
    });
}

fn create_set(cards: Option<Vec<Value>>, folder: Option<String>) {
    let d = store::data();
    let used: Vec<&Value> = d.arr("decks").iter().map(|s| s.g("color")).collect();
    let color = (0..8).find(|i| !used.iter().any(|u| u.as_f64() == Some(*i as f64))).unwrap_or(0);
    let id = new_id();
    let mut set = crate::obj! {
        "id" => id.clone(), "title" => "", "description" => "", "color" => color, "answerWithTerm" => false,
        "cards" => Value::Array(cards.unwrap_or_else(|| vec![new_card("", ""), new_card("", ""), new_card("", "")])), "createdAt" => n(js::now()),
    };
    let folder = folder.or_else(|| if mode() == "folder" { FC.with(|f| f.borrow().folder_id.clone()) } else { None });
    if let Some(fid) = folder {
        set.set("folder", s(fid));
    }
    drop(d);
    silent(move |d| d.arr_mut("decks").insert(0, set));
    go("edit", Some(Some(id)));
    if let Some(i) = root().and_then(|r| qi(&r, "[data-set-title]")) {
        dom::focus(&i);
    }
}

/// Decks left with no title and no card text are dropped (e.g. "New deck" then leaving).
fn drop_if_empty(id: &str) -> bool {
    if let Some(s) = find_set(id) {
        if s.s("title").trim().is_empty() && s.s("description").trim().is_empty() && s.arr("cards").iter().all(|c| !card_has_content(c)) {
            let id = id.to_string();
            silent(move |d| d.arr_mut("decks").retain(|x| x.s("id") != id));
            return true;
        }
    }
    false
}
/// Drop blank rows and give an untitled deck a name.
fn tidy(id: &str) {
    let id = id.to_string();
    silent(move |d| {
        let Some(s) = d.find_mut("decks", &id) else { return };
        s.arr_mut("cards").retain(card_has_content);
        if s.s("title").trim().is_empty() {
            s.set("title", s_("Untitled deck"));
        }
    });
}
fn s_(x: &str) -> Value {
    s(x)
}

// ---------------------------------------------------------------- one deck
/// How many of a deck's cards to show (a page at a time for big decks).
fn shown_for(set: &Value) -> usize {
    FC.with(|f| {
        let mut f = f.borrow_mut();
        if f.shown_for != set.s("id") {
            f.shown_for = set.s("id").to_string();
            f.shown = PAGE;
        }
        f.shown
    })
}
fn show_more() {
    FC.with(|f| f.borrow_mut().shown += PAGE * 2);
    let y = root().map(|r| r.scroll_top());
    rerender();
    if let (Some(y), Some(r)) = (y, root()) {
        r.set_scroll_top(y);
    }
}
/// The editor's note that more cards come as you scroll.
fn more_note(total: usize, shown: usize) -> String {
    if total <= shown {
        return String::new();
    }
    format!(r#"<div class="fc-more" data-auto-more><small class="muted">{} of {} cards · more as you scroll down</small></div>"#, fmt_count(shown), fmt_count(total))
}
/// A deck page's search: hide the cards that don't match, and say how many do.
fn filter_rows(page: &Element) {
    let Some(list) = qi(page, "[data-card-list]") else { return };
    let q = FC.with(|f| f.borrow().query.clone());
    let fq = cardsearch::fold(&q);
    let rows = qa(&list, "li.fc-row");
    let mut shown = 0;
    for r in &rows {
        let hit = fq.is_empty() || dom::data_s(r, "q").contains(&fq);
        dom::set_hidden(r, !hit);
        shown += usize::from(hit);
    }
    if let Some(m) = qi(page, "[data-card-match]") {
        let total: usize = dom::data_s(&list, "total").parse().unwrap_or(rows.len());
        let done = rows.len() >= total;
        dom::text(
            &m,
            &if fq.is_empty() {
                String::new()
            } else if shown == 0 && done {
                format!("No cards match “{}”", q.trim())
            } else {
                format!("{} of {} {} match{}", fmt_count(shown), fmt_count(total), cards_word(total), if done { "" } else { " so far" })
            },
        );
    }
}
/// Draw the rest of a deck page's cards a chunk at a time, straight after the first ones.
fn add_rows(page: Element, rows: Rc<Vec<String>>, from: usize, gen: u32, set_id: String) {
    dom::later(0.0, move || {
        if SET_GEN.with(|g| g.get()) != gen || !page.is_connected() {
            return;
        }
        let Some(list) = qi(&page, "[data-card-list]") else { return };
        let to = (from + CHUNK).min(rows.len());
        let _ = list.insert_adjacent_html("beforeend", &rows[from..to].concat());
        filter_rows(&page);
        if to < rows.len() {
            add_rows(page, rows, to, gen, set_id);
        } else {
            FC.with(|f| f.borrow_mut().full_for = set_id);
        }
    });
}
/// A card's grammar note and example sentence (built-in German decks have them).
fn card_extra_html(set: &Value, c: &Value, lang: Option<&str>, compact: bool) -> String {
    let (note, ex, ext) = (c.s("note"), c.s("ex"), c.s("exT"));
    if note.is_empty() && ex.is_empty() {
        return String::new();
    }
    let ex_html = crate::ja::example_html_in(set, c);
    format!(
        r#"<div class="fc-extra{}">{}{}</div>"#,
        if compact { " compact" } else { "" },
        if note.is_empty() { String::new() } else { format!(r#"<span class="fc-note">{}</span>"#, esc(note)) },
        if ex.is_empty() {
            String::new()
        } else {
            format!(
                r#"<span class="fc-ex">{}<i>{}</i>{}</span>"#,
                match lang {
                    Some(l) if !compact => speech::btn_in(l, ex),
                    _ => String::new(),
                },
                ex_html,
                if ext.is_empty() { String::new() } else { format!(r#" <span class="fc-ext">{}</span>"#, esc(ext)) }
            )
        }
    )
}
/// A card's recording (a real speaker), if it has one.
fn card_audio(set: &Value, text: &str) -> Option<String> {
    set.arr("cards").iter().find(|c| c.s("term") == text).map(|c| c.s("audio").to_string()).filter(|a| !a.is_empty())
}
/// Read a card aloud on its own (Settings → "Play automatically"): its recording, else the voice.
fn auto_say(set: &Value, l: &str, text: &str) {
    match card_audio(set, text) {
        Some(a) => speech::auto_clip(&a),
        None => speech::auto_speak(l, &say_text(set, text)),
    }
}
/// A listening question's buttons: the recording, or the voice (and the voice slowly).
fn listen_buttons(set: &Value, q: &Question) -> String {
    match card_audio(set, &q.prompt) {
        Some(a) => format!(r#"<button type="button" class="btn listen-play" data-clip="{}" title="Play the recording again">{}Play again</button>"#, esc(&a), icon("speaker", 18)),
        None => {
            let say = if q.kind == "tones" || q.kind == "dictate" { q.prompt.clone() } else { say_text(set, &q.prompt) };
            format!(
                r#"<button type="button" class="btn listen-play" data-speak="{}" data-speak-lang="zh" title="Hear it again">{}Play again</button><button type="button" class="btn ghost listen-slow" data-speak-slow="{}" title="Hear it slowly">Slowly</button>"#,
                esc(&say),
                icon("speaker", 18),
                esc(&say)
            )
        }
    }
}
const TONE_NAMES: [&str; 5] = ["1st tone: high and level", "2nd tone: rising", "3rd tone: low, dipping", "4th tone: falling", "light (neutral) tone"];
/// A Tones question: each syllable's letters with its five tones to pick from.
fn tones_html(ses: &Session, set: &Value, q: &Question) -> String {
    let Some(syl) = find(set.arr("cards"), &q.card_id).and_then(crate::zh::tone_syllables) else { return String::new() };
    let next = (0..syl.len()).find(|&i| ses.tone_pick.get(i).copied().unwrap_or(0) == 0);
    let rows: String = syl
        .iter()
        .enumerate()
        .map(|(i, (b, _))| {
            let picked = ses.tone_pick.get(i).copied().unwrap_or(0);
            let opts: String = (1..=5u8)
                .map(|t| {
                    format!(
                        r#"<button type="button" class="lt-opt{}" data-tone="{i}:{t}" aria-pressed="{}" title="{}"><span lang="zh-Latn">{}</span><small>{}</small></button>"#,
                        if picked == t { " on" } else { "" },
                        picked == t,
                        TONE_NAMES[t as usize - 1],
                        esc(&crate::zh::mark(&format!("{b}{t}"))),
                        if t == 5 { "·".to_string() } else { t.to_string() }
                    )
                })
                .collect();
            format!(r#"<div class="lt-syl{}"><span class="lt-n">{}</span><div class="lt-opts">{opts}</div></div>"#, if next == Some(i) { " next" } else { "" }, i + 1)
        })
        .collect();
    format!(
        r#"<div class="learn-tones" data-tones>{rows}<p class="muted small lt-help">Keys 1–4 pick the tones in order (5 for a light one), Backspace takes one back.</p><div class="learn-actions"><button type="button" class="btn ghost" data-dont-know>Don’t know</button><button type="button" class="btn primary" data-tones-check{}>Check <kbd class="kbd-inline">Enter</kbd></button></div></div>"#,
        if next.is_none() { "" } else { " disabled" }
    )
}
/// Pick a tone on a Tones question: for syllable `i`, or the first one without a tone yet.
fn pick_tone(i: Option<usize>, t: u8) {
    let changed = FC.with(|f| {
        let mut f = f.borrow_mut();
        let Some(ses) = f.session.as_mut() else { return false };
        if ses.answered.is_some() || !(1..=5).contains(&t) {
            return false;
        }
        let Some(n) = ses.q.as_ref().filter(|q| q.kind == "tones").map(|q| q.answer_key.chars().count()) else { return false };
        if ses.tone_pick.len() != n {
            ses.tone_pick = vec![0; n];
        }
        let Some(i) = i.or_else(|| ses.tone_pick.iter().position(|x| *x == 0)).filter(|i| *i < n) else { return false };
        ses.tone_pick[i] = t;
        true
    });
    if changed {
        rerender();
    }
}
/// Take back the last tone picked.
fn unpick_tone() {
    let changed = FC.with(|f| {
        let mut f = f.borrow_mut();
        let Some(ses) = f.session.as_mut().filter(|s| s.answered.is_none()) else { return false };
        match ses.tone_pick.iter().rposition(|x| *x != 0) {
            Some(i) => {
                ses.tone_pick[i] = 0;
                true
            }
            None => false,
        }
    });
    if changed {
        rerender();
    }
}
/// Check the tones once every syllable has one.
fn check_tones() {
    let given = FC.with(|f| {
        let f = f.borrow();
        let ses = f.session.as_ref()?;
        let n = ses.q.as_ref().filter(|q| q.kind == "tones" && ses.answered.is_none())?.answer_key.chars().count();
        (ses.tone_pick.len() == n && ses.tone_pick.iter().all(|x| *x != 0)).then(|| ses.tone_pick.iter().map(|t| char::from_digit(*t as u32, 10).unwrap_or('5')).collect::<String>())
    });
    if let Some(g) = given {
        answer(g);
    }
}
/// A speaker button for a deck that's read aloud (German or Japanese), else nothing. A card with a
/// recording plays that.
fn spk(set: &Value, text: &str) -> String {
    if let Some(a) = card_audio(set, text) {
        return speech::clip_btn(&a);
    }
    match speech::deck_lang(set) {
        Some(l) => speech::btn_in(l, &say_text(set, text)),
        None => String::new(),
    }
}
/// Card text as HTML: Japanese with its reading, anything else as text.
fn jt(set: &Value, text: &str) -> String {
    crate::ja::text_html(set, text)
}
fn write_check() -> bool {
    store::setting("writeCheck") != Value::Bool(false)
}
fn render_set(sc: &Scope, container: &Element, set: &Value) {
    let st = stats(set);
    let today_k = today();
    let learn_badge = if st.due > 0 {
        format!(r#"<em class="sm-badge due">Review {} due</em>"#, st.due)
    } else if st.mastered == st.total && st.total > 0 {
        r#"<em class="sm-badge">All mastered</em>"#.into()
    } else {
        String::new()
    };
    let cards = set.arr("cards");
    let dis = if st.total > 0 { "" } else { "disabled" };
    // The search box keeps its words for this deck (and a search from Study arrives here).
    let query = FC.with(|f| {
        let mut f = f.borrow_mut();
        if f.query_for != set.s("id") {
            f.query_for = set.s("id").to_string();
            f.query.clear();
        }
        f.query.clone()
    });
    let search = if cards.is_empty() {
        String::new()
    } else {
        format!(r#"<small class="muted fc-match" data-card-match></small><input type="search" class="fc-search" data-card-search data-keep="fc-card-search" placeholder="Search this deck" aria-label="Search this deck" value="{}">"#, esc(&query))
    };
    // Every card is drawn: the first ones now, the rest straight after (all at once if this deck
    // was showing them all already).
    let gen = SET_GEN.with(|g| {
        g.set(g.get().wrapping_add(1));
        g.get()
    });
    let all_now = FC.with(|f| f.borrow().full_for == set.s("id"));
    let rows: Rc<Vec<String>> = Rc::new({
        let lang = speech::deck_lang(set);
        let ja = crate::ja::is_script(set);
        cards
            .iter()
            .map(|c| {
                let due = c.s("due");
                format!(
                    "\n          <li class=\"fc-row\" data-q=\"{}\">\n            <div class=\"fc-term\">{}{}{}</div>\n            <div class=\"fc-def\">{}{}{}</div>\n            <div class=\"fc-row-meta\">{}{}</div>\n          </li>",
                    esc(&cardsearch::fold(&cardsearch::card_text(c))),
                    spk(set, c.s("term")),
                    if ja { crate::ja::card_html_in(set, c) } else { esc(&js_str(c.g("term"))) },
                    images_html(c.g("termImages"), "fc-row-imgs", true, false),
                    esc(&js_str(c.g("def"))),
                    images_html(c.g("defImages"), "fc-row-imgs", true, false),
                    card_extra_html(set, c, lang, true),
                    stage_pill(c),
                    if c.g("stage").as_f64() == Some(3.0) && !due.is_empty() {
                        format!("<small>{}</small>", if due <= today_k.as_str() { "Review due".to_string() } else { format!("Review {}", esc(&short_date(due))) })
                    } else {
                        String::new()
                    }
                )
            })
            .collect()
    });
    let first = if all_now { rows.len() } else { PAGE.min(rows.len()) };
    let testable = test_cards(set).len();
    let test_sub = if testable < 2 {
        "Needs 2 or more cards with different answers".to_string()
    } else {
        let last = set.g("lastTest");
        let (r, t) = (last.f("right"), last.f("total"));
        if truthy(last) && t > 0.0 && r.is_finite() {
            format!("{testable} questions · last score {}%", num((r / t * 100.0).round()))
        } else {
            format!("Multiple choice on all {testable} cards")
        }
    };
    container.set_inner_html(&format!(
        "\n    <div class=\"page fc-page fc-set-page\" style=\"--sc:{}\">\n      <header class=\"toolbar\">\n        <div class=\"tb-left\">\n          <button class=\"icon-btn\" data-back aria-label=\"All decks\" title=\"All decks\">{}</button>\n          <div><h1>{}</h1><p class=\"sub\">{}{} {}</p></div>\n        </div>\n        <div class=\"tb-right\">\n          {}<button class=\"btn\" data-edit>{}Edit</button>\n          <button class=\"icon-btn\" data-set-menu aria-label=\"More\" title=\"More\">{}</button>\n        </div>\n      </header>\n      <section class=\"study-modes\" aria-label=\"Study modes\">\n        <button class=\"card study-mode\" data-flip {dis}><span class=\"sm-icon\">{}</span><span class=\"sm-text\"><b>Flashcards</b><small>Flip through the cards</small></span></button>\n        <div class=\"study-mode-wrap\"><button class=\"card study-mode\" data-learn {dis}><span class=\"sm-icon\">{}</span><span class=\"sm-text\"><b>Learn{learn_badge}</b><small>Flashcards with spaced repetition</small><small class=\"sm-style\">{}</small></span></button><button class=\"icon-btn sm sm-opt\" data-learn-options aria-label=\"Learn options\" title=\"Choose how Learn goes through this deck\">{}</button></div>\n        <button class=\"card study-mode\" data-test {}><span class=\"sm-icon\">{}</span><span class=\"sm-text\"><b>Test</b><small>{}</small></span></button>\n      </section>\n      <section class=\"card fc-notes\">\n        <div class=\"card-head\"><h2>Scratchpad</h2><span class=\"muted\">Mnemonics, memory tricks, anything. Saves as you type.</span></div>\n        <textarea data-notes data-keep=\"fc-notes\" rows=\"3\" maxlength=\"20000\" placeholder=\"Write anything that helps you remember this deck…\" aria-label=\"Scratchpad\">{}</textarea>\n      </section>\n      <section class=\"card fc-progress\">\n        <div class=\"card-head\"><h2>Progress</h2><span class=\"fc-progress-r\"><span class=\"muted\">{}</span>{}</span></div>\n        {}\n        <div class=\"fc-stages\">{}\n        </div>\n      </section>\n      <section class=\"card fc-cards\">\n        <div class=\"card-head\"><h2>Cards</h2><span class=\"muted\">{}</span>{search}</div>\n        {}\n      </section>\n    </div>",
        color_var(set.g("color")),
        icon("back", 18),
        esc(&title_or(set)),
        if truthy(set.g("description")) { format!("{} · ", esc(&js_str(set.g("description")))) } else { String::new() },
        st.total,
        cards_word(st.total),
        pinyin_modes(set),
        icon("edit", 16),
        icon("more", 18),
        icon("cards", 22),
        icon("learn", 22),
        esc(&style_summary(&learn_style(set))),
        icon("settings", 16),
        if testable < 2 { "disabled" } else { "" },
        icon("test", 22),
        test_sub,
        esc(set.s("notes")),
        review_line(&st),
        if has_progress(set) { format!(r#"<button class="btn ghost sm" data-reset-progress title="Start this deck over: every card back to Not studied">{}Reset</button>"#, icon("restart", 14)) } else { String::new() },
        mastery_bar(&st, true),
        stages_html(&st, "\n          "),
        if set.b("answerWithTerm") { "You see the definition and answer with the term" } else { "You see the term and answer with the definition" },
        if cards.is_empty() {
            r#"<p class="muted pad">No cards yet. <button class="link" data-edit>Add some</button></p>"#.to_string()
        } else {
            format!(r#"<ol class="fc-list" data-card-list data-total="{}">{}</ol>"#, rows.len(), rows[..first].concat())
        }
    ));
    if let Some(p) = qi(container, ".page") {
        filter_rows(&p);
        if first < rows.len() {
            add_rows(p, rows.clone(), first, gen, set.s("id").to_string());
        } else {
            FC.with(|f| f.borrow_mut().full_for = set.s("id").to_string());
        }
    }
    let sid = set.s("id").to_string();
    // An archived deck says so, with a way back to Study (a deck in an archived folder goes back with its folder).
    if truthy(set.g("archived")) {
        if let Some(h) = qi(container, ".fc-set-page > .toolbar") {
            let _ = h.insert_adjacent_html(
                "afterend",
                &format!(r#"<div class="fc-archive-note card">{}<span>This deck is in the Archive, so it doesn’t show in Study. Its cards and progress are kept.</span><button class="btn sm" data-unarchive-deck>Unarchive</button></div>"#, icon("archive", 16)),
            );
        }
    }
    if let Some(ta) = qi(container, "[data-notes]") {
        grow(&ta);
        let (ta2, sid) = (ta.clone(), sid.clone());
        sc.on(&ta, "input", move |_| {
            grow(&ta2);
            save_notes(&sid, dom::val(&ta2));
        });
    }
    if let Some(p) = qi(container, ".page") {
        let p2 = p.clone();
        sc.on(&p, "input", move |e| {
            if let Some(t) = dom::target(&e).filter(|t| t.matches("[data-card-search]").unwrap_or(false)) {
                FC.with(|f| f.borrow_mut().query = dom::val(&t));
                filter_rows(&p2);
            }
        });
        sc.on(&p, "click", move |e| {
            if dom::closest(&e, "[data-back]").is_some() {
                deck_back(&sid);
                return;
            }
            if dom::closest(&e, "[data-unarchive-deck]").is_some() {
                set_archived("decks", &sid, false);
                toast_undo("Deck is back in Study");
                return;
            }
            if dom::closest(&e, "[data-learn-options]").is_some() {
                open_learn_options(&sid, false);
                return;
            }
            if dom::closest(&e, "[data-reset-progress]").is_some() {
                reset_deck(&sid);
                return;
            }
            if dom::closest(&e, "[data-edit]").is_some() {
                go("edit", None);
                return;
            }
            if dom::closest(&e, "[data-learn]").is_some() {
                start_learn(&sid, false);
                return;
            }
            if dom::closest(&e, "[data-flip]").is_some() {
                start_flip(&sid);
                return;
            }
            if dom::closest(&e, "[data-test]").is_some() {
                start_test(&sid, None);
                return;
            }
            let Some(mb) = dom::closest(&e, "[data-set-menu]") else { return };
            let Some(set) = find_set(&sid) else { return };
            let (a, b, c, d1, e1, f1, g1) = (sid.clone(), sid.clone(), sid.clone(), sid.clone(), sid.clone(), sid.clone(), sid.clone());
            let title = title_or(&set);
            let ncards = set.arr("cards").len();
            let deck_arch = truthy(set.g("archived"));
            pop_menu(
                &mb,
                vec![
                    item("Practice all cards (doesn’t change progress)", "restart", move || start_learn(&a, true)),
                    item(if set.b("answerWithTerm") { "Answer with the definition" } else { "Answer with the term" }, "routine", move || {
                        let b = b.clone();
                        store::commit(move |d| {
                            if let Some(x) = d.find_mut("decks", &b) {
                                let v = x.b("answerWithTerm");
                                x.set("answerWithTerm", Value::Bool(!v));
                            }
                        });
                    }),
                    item("Add cards from a list", "upload", move || open_import(Some(c.clone()))),
                    item("Move to folder…", "folder", move || move_to_folder(&f1)),
                    if deck_arch {
                        item("Unarchive (back to Study)", "archive", move || {
                            set_archived("decks", &g1, false);
                            toast_undo("Deck is back in Study");
                        })
                    } else {
                        item("Archive deck (hide from Study)", "archive", move || {
                            // Back to where it was shown: its folder, or Study.
                            let fid = find_set(&g1).and_then(|x| folder_of(&x));
                            set_archived("decks", &g1, true);
                            match fid {
                                Some(fid) => open_folder(&fid),
                                None => back_to_list(),
                            }
                            toast_undo("Deck archived · it’s in the Archive at the bottom of Study");
                        })
                    },
                    MenuItem::Sep,
                    item("Reset progress", "restart", move || reset_deck(&d1)),
                    ui::danger("Delete deck", "trash", move || {
                        let (e1, title) = (e1.clone(), title.clone());
                        wasm_bindgen_futures::spawn_local(async move {
                            if !confirm_dialog(&format!("Delete “{title}”?"), &format!("All {ncards} cards and their progress will be removed."), "Delete", "danger").await {
                                return;
                            }
                            let back = find_set(&e1).map(|x| (folder_of(&x), archived(&x)));
                            store::commit_with(UNDO, move |d| d.arr_mut("decks").retain(|x| x.s("id") != e1));
                            match back {
                                Some((Some(fid), _)) => open_folder(&fid),
                                Some((None, true)) => open_archive(),
                                _ => back_to_list(),
                            }
                            toast_undo("Deck deleted");
                        });
                    }),
                ],
            );
        });
    }
}

// ---------------------------------------------------------------- editor (saves as you type)
fn grow(ta: &Element) {
    dom::style(ta, "height", "auto");
    dom::style(ta, "height", &format!("{}px", ta.scroll_height()));
}

fn render_edit(sc: &Scope, container: &Element, set: &Value) {
    let sid = set.s("id").to_string();
    let shown = shown_for(set);
    let total = set.arr("cards").len();
    let rows: String = set
        .arr("cards")
        .iter()
        .take(shown)
        .enumerate()
        .map(|(i, c)| {
            let cid = c.s("id");
            let sides: String = ["term", "def"]
                .iter()
                .map(|side| {
                    let term = *side == "term";
                    format!(
                        "<div class=\"fc-edit-field\" data-side=\"{side}\">\n            <div class=\"fc-edit-box\">\n              <textarea rows=\"1\" {} data-keep=\"fc-{}-{cid}\" maxlength=\"{}\" placeholder=\"{}\" aria-label=\"{}\">{}</textarea>\n              <button type=\"button\" class=\"icon-btn sm fc-pic\" data-side-pic tabindex=\"-1\" title=\"Add a picture (or paste one into the box)\" aria-label=\"Add a picture to the {}\">{}</button>\n            </div>\n            <div class=\"fc-side-img\" data-side-img>{}</div>\n            <small>{}</small>\n          </div>",
                        if term { "data-term" } else { "data-def" },
                        if term { "t" } else { "d" },
                        if term { 500 } else { 1000 },
                        if term { "Term" } else { "Definition" },
                        if term { "Term" } else { "Definition" },
                        esc(&js_str(c.g(side))),
                        if term { "term" } else { "definition" },
                        icon("image", 16),
                        side_img_html(c, side),
                        if term { "Term" } else { "Definition" }
                    )
                })
                .collect();
            format!(
                "\n        <li class=\"card fc-edit-row\" data-card=\"{cid}\">\n          <div class=\"fc-edit-num\"><span class=\"grip\" data-card-grip title=\"Drag to reorder\">{}</span><b>{}</b></div>\n          {sides}\n          <button class=\"icon-btn sm\" data-del-card aria-label=\"Delete card\" title=\"Delete card\">{}</button>\n        </li>",
                icon("grip", 15),
                i + 1,
                icon("trash", 15)
            )
        })
        .collect();
    container.set_inner_html(&format!(
        "\n    <div class=\"page fc-page fc-edit\" style=\"--sc:{}\">\n      <header class=\"toolbar\">\n        <div class=\"tb-left\"><div><h1>{}</h1><p class=\"sub\">Changes save as you type. Press Tab in the last box to add another card.</p></div></div>\n        <div class=\"tb-right\">\n          <button class=\"btn\" data-import>{}Import list</button>\n          <button class=\"btn primary\" data-done>{}Done</button>\n        </div>\n      </header>\n      <section class=\"card fc-meta\">\n        <label class=\"field\"><span>Title</span><input type=\"text\" data-set-title data-keep=\"fc-title\" maxlength=\"80\" placeholder=\"e.g. Spanish verbs\" value=\"{}\"></label>\n        <label class=\"field\"><span>Description <em class=\"opt\">optional</em></span><input type=\"text\" data-set-desc data-keep=\"fc-desc\" maxlength=\"160\" placeholder=\"What's this deck for?\" value=\"{}\"></label>\n        <div class=\"field\"><span>Color</span>{}</div>\n        <label class=\"field\"><span>Read aloud</span><select data-set-lang aria-label=\"Read aloud\"><option value=\"\">No</option><option value=\"de\"{}>The terms are German</option><option value=\"ja\"{}>The terms are Japanese</option><option value=\"es\"{}>The terms are Spanish</option></select></label>\n      </section>\n      <ol class=\"fc-edit-list\" data-edit-list>{rows}\n      </ol>\n      {}\n      <button class=\"btn fc-add\" data-add-card>{}Add card</button>\n      <p class=\"muted small center\">Paste a picture into a term or definition box (Ctrl+V) to put it on that side of the card.</p>\n    </div>",
        color_var(set.g("color")),
        if truthy(set.g("title")) { "Edit deck" } else { "New deck" },
        icon("upload", 16),
        icon("check", 16),
        esc(&js_str(set.g("title"))),
        esc(&js_str(set.g("description"))),
        swatches("setcolor", set.g("color")),
        if set.s("lang") == "de" { " selected" } else { "" },
        if set.s("lang") == "ja" { " selected" } else { "" },
        if set.s("lang") == "es" { " selected" } else { "" },
        more_note(total, shown),
        icon("plus", 16)
    ));
    for ta in qa(container, "textarea") {
        grow(&ta);
    }
    let Some(page) = qi(container, ".page") else { return };
    // More cards as you scroll down (no button to press).
    {
        let (pg, view) = (page.clone(), container.clone());
        sc.on(container, "scroll", move |_| {
            if qi(&pg, "[data-auto-more]").is_some() && f64::from(view.scroll_top()) + dom::offset_h(&view) > f64::from(view.scroll_height()) - 900.0 {
                show_more();
            }
        });
    }
    {
        let sid = sid.clone();
        sc.on(&page, "input", move |e| {
            let Some(t) = dom::target(&e) else { return };
            if t.matches("[data-set-title]").unwrap_or(false) {
                let (v, sid) = (dom::val(&t), sid.clone());
                silent(move |d| {
                    if let Some(x) = d.find_mut("decks", &sid) {
                        x.set("title", s(v));
                    }
                });
                return;
            }
            if t.matches("[data-set-desc]").unwrap_or(false) {
                let (v, sid) = (dom::val(&t), sid.clone());
                silent(move |d| {
                    if let Some(x) = d.find_mut("decks", &sid) {
                        x.set("description", s(v));
                    }
                });
                return;
            }
            let row = dom::el_closest(&t, "[data-card]");
            if let Some(row) = row {
                if dom::tag(&t) == "TEXTAREA" {
                    grow(&t);
                    let field = if t.matches("[data-term]").unwrap_or(false) { "term" } else { "def" };
                    let (v, sid, cid) = (dom::val(&t), sid.clone(), dom::data_s(&row, "card"));
                    silent(move |d| {
                        if let Some(c) = d.find_mut("decks", &sid).and_then(|x| x.find_mut("cards", &cid)) {
                            c.set(field, s(v));
                            // Your own wording now: save the card in full.
                            c.del("l");
                        }
                    });
                }
            }
        });
    }
    {
        let (sid, p2, c0) = (sid.clone(), page.clone(), set.g("color").clone());
        sc.on(&page, "change", move |e| {
            if let Some(sel) = dom::closest(&e, "[data-set-lang]") {
                let (v, sid) = (dom::val(&sel), sid.clone());
                silent(move |d| {
                    if let Some(x) = d.find_mut("decks", &sid) {
                        if v.is_empty() {
                            x.del("lang");
                        } else {
                            x.set("lang", s(v));
                        }
                    }
                });
                return;
            }
            if dom::closest(&e, "[data-swatches=\"setcolor\"]").is_some() {
                let c = read_swatch(&p2, "setcolor", c0.clone());
                let (sid, c2) = (sid.clone(), c.clone());
                silent(move |d| {
                    if let Some(x) = d.find_mut("decks", &sid) {
                        x.set("color", c2);
                    }
                });
                dom::style(&p2, "--sc", &color_var(&c));
            }
        });
    }
    let add_card = {
        let sid = sid.clone();
        Rc::new(move || {
            let sid = sid.clone();
            // In a big deck only some cards are showing: the new one goes right after them.
            let at = FC.with(|f| f.borrow().shown);
            silent(move |d| {
                if let Some(x) = d.find_mut("decks", &sid) {
                    let cards = x.arr_mut("cards");
                    let at = at.min(cards.len());
                    cards.insert(at, new_card("", ""));
                }
            });
            FC.with(|f| f.borrow_mut().shown += 1);
            rerender();
            if let Some(r) = root() {
                if let Some(last) = qa(&r, "[data-card]").last() {
                    if let Some(t) = qi(last, "[data-term]") {
                        dom::focus(&t);
                    }
                }
            }
        })
    };
    {
        let (ac, p2) = (add_card.clone(), page.clone());
        sc.on(&page, "keydown", move |e| {
            let Some(k) = dom::kbd(&e) else { return };
            if k.key() != "Tab" || k.shift_key() {
                return;
            }
            let Some(t) = dom::target(&e) else { return };
            if !t.matches("[data-def]").unwrap_or(false) {
                return;
            }
            let rows = qa(&p2, "[data-card]");
            if dom::el_closest(&t, "[data-card]").as_ref() == rows.last() {
                e.prevent_default();
                ac();
            }
        });
    }
    // Pictures: paste or drop into a term/definition box, or use the picture button beside it.
    let set_picture = {
        let (sid, page) = (sid.clone(), page.clone());
        Rc::new(move |card_id: String, side: String, files: Vec<web_sys::File>| {
            let (sid, page) = (sid.clone(), page.clone());
            wasm_bindgen_futures::spawn_local(async move {
                let sel = format!("[data-card=\"{card_id}\"] [data-side=\"{side}\"] [data-side-img]");
                if let Some(b) = qi(&page, &sel) {
                    b.set_inner_html(r#"<span class="img-chip busy"><span class="spinner"></span></span>"#);
                }
                let got = ingest_all(files.into_iter().take(1).collect()).await;
                if let Some(im) = got.into_iter().next() {
                    let (sid, cid, side) = (sid.clone(), card_id.clone(), side.clone());
                    silent(move |d| {
                        if let Some(c) = d.find_mut("decks", &sid).and_then(|x| x.find_mut("cards", &cid)) {
                            c.set(&format!("{side}Images"), json!([im]));
                        }
                    });
                }
                let c = find_set(&sid).and_then(|x| find(x.arr("cards"), &card_id).cloned());
                if let (Some(b), Some(c)) = (qi(&page, &sel), c) {
                    b.set_inner_html(&side_img_html(&c, &side));
                }
            });
        })
    };
    {
        let sp = set_picture.clone();
        on_image_paste(
            sc,
            &page,
            Rc::new(move |files, target| {
                let Some(target) = target else { return };
                let row = dom::el_closest(&target, "[data-card]");
                let side = dom::el_closest(&target, "[data-side]").map(|x| dom::data_s(&x, "side"));
                if let (Some(row), Some(side)) = (row, side) {
                    sp(dom::data_s(&row, "card"), side, files);
                }
            }),
        );
    }
    {
        let (sid, ac, sp) = (sid.clone(), add_card.clone(), set_picture.clone());
        sc.on(&page, "click", move |e| {
            if dom::closest(&e, "[data-add-card]").is_some() {
                ac();
                return;
            }
            if dom::closest(&e, "[data-import]").is_some() {
                open_import(Some(sid.clone()));
                return;
            }
            if let Some(pic) = dom::closest(&e, "[data-side-pic]") {
                let card_id = dom::el_closest(&pic, "[data-card]").map(|x| dom::data_s(&x, "card")).unwrap_or_default();
                let side = dom::el_closest(&pic, "[data-side]").map(|x| dom::data_s(&x, "side")).unwrap_or_default();
                let sp = sp.clone();
                wasm_bindgen_futures::spawn_local(async move {
                    let files = pick_image_files(false).await;
                    if !files.is_empty() {
                        sp(card_id, side, files);
                    }
                });
                return;
            }
            if let Some(rm) = dom::closest(&e, "[data-side-rm]") {
                let cid = dom::el_closest(&rm, "[data-card]").map(|x| dom::data_s(&x, "card")).unwrap_or_default();
                let side = dom::el_closest(&rm, "[data-side]").map(|x| dom::data_s(&x, "side")).unwrap_or_default();
                let sid = sid.clone();
                silent(move |d| {
                    if let Some(c) = d.find_mut("decks", &sid).and_then(|x| x.find_mut("cards", &cid)) {
                        c.del(&format!("{side}Images"));
                    }
                });
                if let Some(b) = dom::el_closest(&rm, "[data-side-img]") {
                    b.set_inner_html("");
                }
                return;
            }
            if dom::closest(&e, "[data-done]").is_some() {
                if drop_if_empty(&sid) {
                    go("list", Some(None));
                    return;
                }
                tidy(&sid);
                go("set", None);
                return;
            }
            if let Some(del) = dom::closest(&e, "[data-del-card]") {
                let cid = dom::el_closest(&del, "[data-card]").map(|x| dom::data_s(&x, "card")).unwrap_or_default();
                let sid = sid.clone();
                store::commit_with(UNDO, move |d| {
                    if let Some(x) = d.find_mut("decks", &sid) {
                        x.arr_mut("cards").retain(|c| c.s("id") != cid);
                    }
                });
                toast_undo("Card deleted");
            }
        });
    }
    let sid2 = sid.clone();
    make_sortable(
        sc,
        qi(container, "[data-edit-list]"),
        ".fc-edit-row",
        "[data-card-grip]",
        Rc::new(|el| dom::data_s(el, "card")),
        Rc::new(move |ids| {
            let sid = sid2.clone();
            store::commit(move |d| {
                if let Some(x) = d.find_mut("decks", &sid) {
                    let cards = x.arr_mut("cards");
                    // Only the cards showing were dragged; the rest keep their places after them.
                    let order: Vec<String> = cards.iter().map(|c| c.s("id").to_string()).collect();
                    let mut by_id: HashMap<String, Value> = cards.drain(..).map(|c| (c.s("id").to_string(), c)).collect();
                    let mut out: Vec<Value> = ids.iter().filter_map(|id| by_id.remove(id)).collect();
                    out.extend(order.iter().filter_map(|id| by_id.remove(id)));
                    *cards = out;
                }
            });
        }),
    );
}

fn open_import(set_id: Option<String>) {
    let body = "<form class=\"form\">\n      <label class=\"field\"><span>Paste your cards, one per line</span>\n        <textarea name=\"text\" rows=\"9\" placeholder=\"hola - hello&#10;gracias - thank you&#10;perro: dog\" autofocus></textarea></label>\n      <p class=\"hint\">Put the term and definition on one line, separated by a tab (as copied from a spreadsheet), “ - ”, “ = ” or “:”.</p>\n      <div class=\"fc-import-count muted\" data-count>No cards found yet.</div>\n    </form>".to_string();
    let sid = set_id.clone();
    open_modal(
        ModalOpts {
            title: if set_id.is_some() { "Add cards from a list" } else { "Import a deck" }.into(),
            width: 560,
            body,
            actions: vec![
                Action::new("Cancel", "ghost"),
                Action::new("Import", "primary").click(move |m| {
                    let el = m.el();
                    let found = parse_import(&field_val(&el, "text"));
                    if found.is_empty() {
                        if let Some(c) = qi(&el, "[data-count]") {
                            dom::text(&c, "No cards found. Use one line per card, like “term - definition”.");
                        }
                        return true;
                    }
                    let cards: Vec<Value> = found.iter().map(|(t, d)| new_card(t, d)).collect();
                    let cnt = cards.len();
                    match &sid {
                        Some(id) => {
                            let id = id.clone();
                            silent(move |d| {
                                if let Some(s) = d.find_mut("decks", &id) {
                                    let list = s.arr_mut("cards");
                                    list.retain(card_has_content);
                                    list.extend(cards);
                                }
                            });
                            rerender();
                        }
                        None => create_set(Some(cards), None),
                    }
                    m.close_null();
                    toast(&format!("Imported {cnt} {}", cards_word(cnt)));
                    true
                }),
            ],
            ..Default::default()
        },
        |el, m| {
            if let Some(ta) = dom::field(el, "text") {
                let (el2, ta2) = (el.clone(), ta.clone());
                m.on(&ta, "input", move |_| {
                    let k = parse_import(&dom::val(&ta2)).len();
                    if let Some(c) = qi(&el2, "[data-count]") {
                        dom::text(&c, &if k > 0 { format!("{k} {} found", cards_word(k)) } else { "No cards found yet.".into() });
                    }
                });
            }
        },
    );
}

// ---------------------------------------------------------------- scratchpad + Learn options
fn save_notes(set_id: &str, v: String) {
    let sid = set_id.to_string();
    silent(move |d| {
        if let Some(x) = d.find_mut("decks", &sid) {
            x.set("notes", s(v));
        }
    });
}
fn notes_btn() -> String {
    format!(r#"<button class="btn sm" data-notes-open title="This deck’s scratchpad">{}Scratchpad</button>"#, icon("note", 14))
}
/// The deck's scratchpad in a dialog, so it can be read and written mid-study.
fn open_notes(set_id: &str) {
    let Some(set) = find_set(set_id) else { return };
    let body = format!(
        r#"<div class="form"><textarea class="notes-area" name="notes" rows="12" maxlength="20000" placeholder="Write anything that helps you remember this deck…" aria-label="Scratchpad" autofocus>{}</textarea><p class="hint">Mnemonics, memory tricks, anything. Saves as you type.</p></div>"#,
        esc(set.s("notes"))
    );
    let sid = set_id.to_string();
    open_modal(
        ModalOpts { title: format!("Scratchpad · {}", title_or(&set)), width: 620, body, actions: vec![Action::new("Done", "primary")], ..Default::default() },
        move |el, m| {
            if let Some(ta) = dom::field(el, "notes") {
                let (ta2, sid) = (ta.clone(), sid.clone());
                m.on(&ta, "input", move |_| save_notes(&sid, dom::val(&ta2)));
            }
        },
    );
}
/// Choose how Learn goes through a deck. From a Learn session, saving starts a fresh round in the new style.
fn open_learn_options(set_id: &str, restart: bool) {
    let Some(set) = find_set(set_id) else { return };
    let st = learn_style(&set);
    let awt = set.b("answerWithTerm");
    let sel = |on: bool| if on { " selected" } else { "" };
    let ja = crate::ja::is_script(&set);
    let zh = crate::zh::is_zh(&set);
    let body = format!(
        "<form class=\"form learn-style-form\">\n      <div class=\"field\"><span>Questions</span><div class=\"style-opts\">{}</div></div>\n      <div class=\"field-row\">\n        <label class=\"field\"><span>New cards come</span><select name=\"order\"><option value=\"deck\"{}>In deck order</option><option value=\"random\"{}>Shuffled</option></select></label>\n        <label class=\"field\"><span>Cards per round</span><select name=\"round\">{}</select></label>\n      </div>\n      <div class=\"field-row\">\n        <label class=\"field\"><span>Answer with</span><select name=\"answer\"><option value=\"def\"{}>The definition</option><option value=\"term\"{}>The term</option></select></label>\n        <label class=\"field\"><span>Missed cards</span><select name=\"retry\"><option value=\"1\"{}>Come back later in the round</option><option value=\"0\"{}>Wait for the next round</option></select></label>\n      </div>\n      <p class=\"hint\">However you study, each right answer moves a card up a stage, and mastered cards still come back for spaced reviews.</p>\n    </form>",
        QUESTION_STYLES
            .iter()
            // Writing is for Japanese and Chinese decks; there it also takes the place of typing in Mixed.
            .filter(|(k, _, _)| (ja || *k != "write") && (zh || !LISTEN_STYLES.contains(k)))
            .map(|(k, label, desc)| (k, label, if ja && *k == "mixed" { crate::flashcards::MIXED_JA } else { desc }))
            .map(|(k, label, desc)| format!(r#"<label class="style-opt"><input type="radio" name="questions" value="{k}"{}><span><b>{label}</b><small>{desc}</small></span></label>"#, if st.questions == *k { " checked" } else { "" }))
            .collect::<String>(),
        sel(!st.shuffle),
        sel(st.shuffle),
        ROUND_SIZES.iter().map(|n| format!(r#"<option value="{n}"{}>{}</option>"#, sel(st.round == *n), if *n == 0 { "The whole deck".to_string() } else { n.to_string() })).collect::<String>(),
        sel(!awt),
        sel(awt),
        sel(st.retry),
        sel(!st.retry)
    );
    let sid = set_id.to_string();
    open_modal(
        ModalOpts {
            title: "Learn options".into(),
            width: 560,
            body,
            actions: vec![
                Action::new("Cancel", "ghost"),
                Action::new("Save", "primary").click(move |m| {
                    let el = m.el();
                    let questions = qi(&el, "[name=questions]:checked").map(|e| dom::val(&e)).unwrap_or_else(|| "mixed".into());
                    let style = crate::flashcards::LearnStyle {
                        questions: QUESTION_STYLES.iter().find(|x| x.0 == questions).map(|x| x.0).unwrap_or("mixed"),
                        shuffle: field_val(&el, "order") == "random",
                        round: field_val(&el, "round").parse().unwrap_or(crate::flashcards::ROUND_SIZE),
                        retry: field_val(&el, "retry") != "0",
                    };
                    let awt = field_val(&el, "answer") == "term";
                    let sid = sid.clone();
                    let sid2 = sid.clone();
                    store::commit(move |d| {
                        if let Some(x) = d.find_mut("decks", &sid) {
                            x.set("learn", style_json(&style));
                            x.set("answerWithTerm", Value::Bool(awt));
                        }
                    });
                    if restart {
                        let practice = FC.with(|f| f.borrow().session.as_ref().is_some_and(|s| s.practice));
                        start_learn(&sid2, practice);
                    }
                    false
                }),
            ],
            ..Default::default()
        },
        |_, _| {},
    );
}

// ---------------------------------------------------------------- Learn
/// Whether any card in the deck has been studied (or a test taken): there's something to reset.
fn has_progress(set: &Value) -> bool {
    truthy(set.g("lastTest")) || set.arr("cards").iter().any(|c| c.f("stage") > 0.0 || c.f("seen") > 0.0 || c.f("right") > 0.0 || c.f("wrong") > 0.0 || truthy(c.g("due")))
}

/// Ask, then start a deck over (Undo puts the progress back).
fn reset_deck(set_id: &str) {
    let Some(set) = find_set(set_id) else { return };
    let studied = set.arr("cards").iter().filter(|c| c.f("stage") > 0.0 || c.f("seen") > 0.0).count();
    let title = title_or(&set);
    let id = set_id.to_string();
    wasm_bindgen_futures::spawn_local(async move {
        let msg = format!(
            "{} back to Not studied, and review dates and the last test score are cleared. The cards, your scratchpad and the deck’s settings stay. You can undo this straight after.",
            match studied {
                0 => "Every card goes".to_string(),
                1 => "The 1 card you’ve studied goes".to_string(),
                n => format!("The {} cards you’ve studied go", js::num_locale(n as f64, &json!({}))),
            }
        );
        if !confirm_dialog(&format!("Reset progress on “{title}”?"), &msg, "Reset progress", "danger").await {
            return;
        }
        // A Learn round or Test left open on this deck would put old answers back: end it.
        FC.with(|f| {
            let mut f = f.borrow_mut();
            if f.session.as_ref().is_some_and(|s| s.set_id == id) {
                f.session = None;
            }
            if f.test.as_ref().is_some_and(|t| t.set_id == id) {
                f.test = None;
            }
        });
        let i2 = id.clone();
        store::commit_with(UNDO, move |d| {
            if let Some(x) = d.find_mut("decks", &i2) {
                reset_progress(x);
            }
        });
        toast_undo("Progress reset");
    });
}

fn start_learn(set_id: &str, practice: bool) {
    let Some(s) = find_set(set_id) else { return };
    if s.arr("cards").is_empty() {
        return;
    }
    let gen = GEN.with(|g| {
        g.set(g.get() + 1);
        g.get()
    });
    FC.with(|f| {
        f.borrow_mut().session = Some(Session {
            set_id: set_id.into(),
            practice,
            round: 0,
            queue: vec![],
            idx: 0,
            q: None,
            answered: None,
            log: vec![],
            before_round: HashMap::new(),
            repeats: HashMap::new(),
            summary: false,
            empty: false,
            revealed: false,
            peeked: false,
            tone_pick: vec![],
            translation: String::new(),
            gen,
        })
    });
    new_round();
    go("learn", Some(Some(set_id.into())));
}
fn new_round() {
    FC.with(|f| {
        let mut f = f.borrow_mut();
        let Some(ses) = f.session.as_mut() else { return };
        let Some(s) = find_set(&ses.set_id) else { return };
        ses.queue = next_round(&s, ses.practice);
        ses.idx = 0;
        ses.log.clear();
        ses.before_round.clear();
        ses.repeats.clear();
        ses.summary = false;
        ses.round += 1;
        ses.empty = ses.queue.is_empty();
        ses.answered = None;
        ses.revealed = false;
        ses.peeked = false;
        ses.tone_pick.clear();
        ses.translation.clear();
        ses.q = if ses.empty { None } else { find(s.arr("cards"), &ses.queue[0]).map(|c| question_for(&s, c, ses.practice)) };
    });
}
fn answer(given: String) {
    let res = FC.with(|f| {
        let mut f = f.borrow_mut();
        let ses = f.session.as_mut()?;
        if ses.answered.is_some() {
            return None;
        }
        let q = ses.q.clone()?;
        let set = find_set(&ses.set_id).unwrap_or(Value::Null);
        let card = find(set.arr("cards"), &q.card_id).cloned().unwrap_or(Value::Null);
        let ja = crate::ja::is_ja(&set);
        let zh = crate::zh::is_zh(&set);
        let grade: &'static str = match q.kind {
            "choice" => {
                if given == q.answer_key {
                    "exact"
                } else {
                    "wrong"
                }
            }
            "self" => {
                if given == "yes" {
                    "exact"
                } else {
                    "wrong"
                }
            }
            // Listening: the tones picked ("34"), or what was heard, typed.
            "tones" => crate::zh::grade_tones(&given, &card),
            "dictate" => crate::zh::grade_dictation(&given, &card),
            // The writing pad: "written" (right), "help" (strokes needed help) or "" (didn't know).
            "write" => {
                if given == "written" {
                    "exact"
                } else {
                    "wrong"
                }
            }
            _ => {
                let g = grade_typed(&given, &q.answer);
                // Japanese answers can be typed in kana, or as their sounds in Latin letters, as well
                // as in Japanese script; Chinese ones in characters or pinyin (tones by mark, by
                // number, or left out: then it counts, with a word about the tones).
                if zh && g != "exact" && card.s("term") == q.answer {
                    match crate::zh::grade(&given, &card) {
                        "wrong" => g,
                        z => z,
                    }
                } else if ja && g == "wrong" && card.s("term") == q.answer {
                    if crate::ja::matches(&given, card.s("term"), card.s("rd")) {
                        "exact"
                    } else if !card.s("rd").is_empty() && !crate::ja::has_japanese(&given) {
                        grade_typed(&given, &crate::ja::romaji(card.s("rd")))
                    } else {
                        g
                    }
                } else {
                    g
                }
            }
        };
        let correct = grade != "wrong";
        let before = card.clone();
        let retry = learn_style(&set).retry;
        let (set_id, card_id, practice) = (ses.set_id.clone(), q.card_id.clone(), ses.practice);
        ses.before_round.entry(card_id.clone()).or_insert(before);
        let (gtext, gimages) = match q.kind {
            "choice" => q.options.iter().find(|o| o.key == given).map(|o| (o.text.clone(), o.images.clone())).unwrap_or_default(),
            "self" => (if correct { "I knew it" } else { "Not yet" }.to_string(), Value::Null),
            "tones" => (if given.is_empty() { String::new() } else { crate::zh::tones_text(&given, &card) }, Value::Null),
            "write" => (
                match given.as_str() {
                    "written" => "Written",
                    "help" => "Writing needed help",
                    "peek" => "Written after a peek",
                    _ => "",
                }
                .to_string(),
                Value::Null,
            ),
            _ => (given.clone(), Value::Null),
        };
        ses.log.push(Attempt {
            card_id: card_id.clone(),
            correct,
            graded: correct,
            practice,
            prompt: q.prompt.clone(),
            prompt_images: q.prompt_images.clone(),
            answer: q.answer.clone(),
            answer_images: q.answer_images.clone(),
            given: gtext,
            given_images: gimages,
        });
        ses.answered = Some(Answered { given, grade, correct });
        // Missed cards come back later this round (up to twice), unless the deck's style says not to.
        if !correct && retry && ses.repeats.get(&card_id).copied().unwrap_or(0) < 2 {
            *ses.repeats.entry(card_id.clone()).or_insert(0) += 1;
            ses.queue.push(card_id.clone());
        }
        Some((set_id, card_id, practice, correct, grade, ses.gen))
    });
    let Some((set_id, card_id, practice, correct, grade, gen)) = res else { return };
    silent(move |d| {
        if let Some(c) = d.find_mut("decks", &set_id).and_then(|x| x.find_mut("cards", &card_id)) {
            record_answer(c, correct, practice);
        }
    });
    rerender();
    clear_advance();
    if grade == "exact" {
        let t = dom::timeout(1100.0, move || {
            let ok = FC.with(|f| f.borrow().session.as_ref().is_some_and(|s| s.gen == gen && s.answered.is_some()));
            if ok {
                advance();
            }
        });
        ADVANCE.with(|a| *a.borrow_mut() = Some(t));
    }
}
/// "I was right": count a typed answer that was marked wrong as correct.
fn override_correct() {
    let res = FC.with(|f| {
        let mut f = f.borrow_mut();
        let ses = f.session.as_mut()?;
        let a = ses.answered.as_mut()?;
        if a.correct {
            return None;
        }
        let q = ses.q.clone()?;
        a.correct = true;
        a.grade = "override";
        if let Some(qi) = ses.queue.iter().rposition(|x| *x == q.card_id) {
            if qi > ses.idx {
                ses.queue.remove(qi);
            }
        }
        let r = ses.repeats.get(&q.card_id).copied().unwrap_or(1);
        ses.repeats.insert(q.card_id.clone(), r.saturating_sub(1));
        if let Some(last) = ses.log.last_mut() {
            last.correct = true;
        }
        Some((ses.set_id.clone(), q.card_id))
    });
    let Some((set_id, card_id)) = res else { return };
    rescore(&set_id, &card_id);
    advance();
}
/// Re-score one card from the round's log (after an answer was marked right or back to wrong).
fn rescore(set_id: &str, card_id: &str) {
    let plan = FC.with(|f| {
        let f = f.borrow();
        let ses = f.session.as_ref()?;
        let before = ses.before_round.get(card_id)?.clone();
        let answers: Vec<(bool, bool)> = ses.log.iter().filter(|a| a.card_id == card_id).map(|a| (a.correct, a.practice)).collect();
        Some((before, answers))
    });
    let Some((before, answers)) = plan else { return };
    let (set_id, card_id) = (set_id.to_string(), card_id.to_string());
    silent(move |d| {
        if let Some(c) = d.find_mut("decks", &set_id).and_then(|x| x.find_mut("cards", &card_id)) {
            replay_answers(c, &before, &answers);
        }
    });
}
/// At the end of a round: count a missed answer as right after all (or undo that).
fn mark_attempt(i: usize, right: bool) {
    let res = FC.with(|f| {
        let mut f = f.borrow_mut();
        let ses = f.session.as_mut()?;
        let a = ses.log.get_mut(i)?;
        if a.graded || a.correct == right {
            return None;
        }
        a.correct = right;
        Some((ses.set_id.clone(), a.card_id.clone()))
    });
    let Some((set_id, card_id)) = res else { return };
    rescore(&set_id, &card_id);
    rerender();
}
fn advance() {
    clear_advance();
    let ok = FC.with(|f| {
        let mut f = f.borrow_mut();
        let Some(ses) = f.session.as_mut() else { return false };
        ses.idx += 1;
        ses.answered = None;
        ses.revealed = false;
        ses.peeked = false;
        ses.tone_pick.clear();
        ses.translation.clear();
        let s = find_set(&ses.set_id).unwrap_or(Value::Null);
        // Skip cards deleted mid-session.
        while ses.idx < ses.queue.len() && find(s.arr("cards"), &ses.queue[ses.idx]).is_none() {
            ses.idx += 1;
        }
        if ses.idx >= ses.queue.len() {
            ses.summary = true;
            ses.q = None;
        } else {
            ses.q = find(s.arr("cards"), &ses.queue[ses.idx]).map(|c| question_for(&s, c, ses.practice));
        }
        true
    });
    if ok {
        rerender();
    }
}
fn exit_learn() {
    clear_advance();
    FC.with(|f| f.borrow_mut().session = None);
    go("set", None);
}

/// How a Writing question is written, by how well the card is known: 0 trace over an outline,
/// 1 copy it (the character shown next to the pad), 2 from memory (only a Peek).
/// Mixed asks a new card as multiple choice first, so its writing starts a stage later.
fn write_level(set: &Value, card: &Value) -> u8 {
    let st = card.f("stage").max(0.0) as u8;
    let st = if learn_style(set).questions == "write" { st } else { st.saturating_sub(1) };
    st.min(2)
}
fn write_opts(set: &Value, level: u8) -> super::write::Opts {
    super::write::Opts { outline: level == 0, check: write_check(), hide: true, bare: level == 2, lang: if crate::zh::is_zh(set) { "zh" } else { "ja" } }
}
/// Show the character for a moment (writing from memory). The answer then counts as a peek.
fn peek() {
    let gen = FC.with(|f| {
        let mut f = f.borrow_mut();
        let s = f.session.as_mut()?;
        if s.answered.is_some() {
            return None;
        }
        s.peeked = true;
        Some(s.gen)
    });
    let Some(gen) = gen else { return };
    let Some(r) = root() else { return };
    if let Some(t) = qi(&r, "[data-peek-target]") {
        let _ = t.remove_attribute("hidden");
    }
    dom::later(1500.0, move || {
        let same = FC.with(|f| f.borrow().session.as_ref().is_some_and(|s| s.gen == gen && s.answered.is_none()));
        if let (true, Some(r)) = (same, root()) {
            if let Some(t) = qi(&r, "[data-peek-target]") {
                let _ = t.set_attribute("hidden", "");
            }
        }
    });
}
fn render_learn(sc: &Scope, container: &Element, set: &Value) {
    let st = stats(set);
    let body = FC.with(|f| {
        let f = f.borrow();
        let ses = f.session.as_ref().unwrap();
        // A question graded for you shows no literal English until it's answered (it would give it away).
        let quiz = ses.answered.is_none() && ses.q.as_ref().is_some_and(|q| matches!(q.kind, "choice" | "written" | "write"));
        if quiz {
            crate::zh::without_gloss(|| learn_html(ses, set, &st))
        } else {
            learn_html(ses, set, &st)
        }
    });
    container.set_inner_html(&format!(r#"<div class="page fc-page learn-page" style="--sc:{}">{}</div>"#, color_var(set.g("color")), body));
    if let Some(l) = speech::deck_lang(set) {
        let say = FC.with(|f| f.borrow().session.as_ref().and_then(|s| s.q.as_ref().filter(|q| q.prompt_label == "Term" && s.answered.is_none()).map(|q| q.prompt.clone())));
        if let Some(t) = say {
            auto_say(set, l, &t);
        }
    }
    // A listening question plays as soon as it's shown (once: picking a tone redraws it).
    let heard = FC.with(|f| {
        let f = f.borrow();
        let s = f.session.as_ref()?;
        let q = s.q.as_ref().filter(|q| q.listen && s.answered.is_none() && !(q.kind == "self" && s.revealed))?;
        Some((format!("{}:{}:{}", s.gen, s.round, s.idx), q.prompt.clone(), q.kind))
    });
    if let Some((key, prompt, kind)) = heard {
        if PLAYED.with(|p| p.replace(key.clone())) != key {
            match card_audio(set, &prompt) {
                Some(a) => speech::play_clip(None, &a),
                None => speech::speak("zh", &if kind == "tones" || kind == "dictate" { prompt } else { say_text(set, &prompt) }),
            }
        }
    }
    let Some(page) = qi(container, ".page") else { return };
    // A Writing question: the pad (traced while the card is new, then from memory).
    let pad = FC.with(|f| {
        let f = f.borrow();
        let s = f.session.as_ref()?;
        let q = s.q.as_ref().filter(|q| q.kind == "write" && s.answered.is_none())?;
        let card = find(set.arr("cards"), &q.card_id)?;
        Some((q.answer.trim().to_string(), write_level(set, card)))
    });
    if let (Some((text, level)), Some(el)) = (pad, qi(&page, "[data-learn-pad] [data-wpad]")) {
        super::write::mount(&el, &text, write_opts(set, level), |d| {
            let peeked = FC.with(|f| f.borrow().session.as_ref().is_some_and(|s| s.peeked));
            answer(if !d.ok { "help" } else if peeked { "peek" } else { "written" }.to_string())
        });
    }
    let sid = set.s("id").to_string();
    sc.on(&page, "click", move |e| {
        if dom::closest(&e, "[data-exit]").is_some() {
            exit_learn();
            return;
        }
        if dom::closest(&e, "[data-peek]").is_some() {
            peek();
            return;
        }
        if let Some(b) = dom::closest(&e, "[data-tone]") {
            if let Some((i, t)) = dom::data_s(&b, "tone").split_once(':') {
                pick_tone(i.parse().ok(), t.parse().unwrap_or(0));
            }
            return;
        }
        if dom::closest(&e, "[data-tones-check]").is_some() {
            check_tones();
            return;
        }
        if let Some(b) = dom::closest(&e, "[data-speak-slow]") {
            speech::speak_slowly("zh", &dom::data_s(&b, "speak-slow"));
            return;
        }
        if dom::closest(&e, "[data-notes-open]").is_some() {
            open_notes(&sid);
            return;
        }
        if dom::closest(&e, "[data-learn-options]").is_some() {
            open_learn_options(&sid, true);
            return;
        }
        if dom::closest(&e, "[data-practice]").is_some() {
            FC.with(|f| {
                if let Some(s) = f.borrow_mut().session.as_mut() {
                    s.practice = true;
                }
            });
            new_round();
            rerender();
            return;
        }
        if dom::closest(&e, "[data-continue]").is_some() {
            new_round();
            rerender();
            return;
        }
        if let Some(b) = dom::closest(&e, "[data-mark]") {
            mark_attempt(js::plus(&dom::data_s(&b, "mark")) as usize, !b.has_attribute("data-unmark"));
            return;
        }
        if let Some(o) = dom::closest(&e, "[data-opt]") {
            let i = js::plus(&dom::data_s(&o, "opt")) as usize;
            let key = FC.with(|f| f.borrow().session.as_ref().and_then(|s| s.q.as_ref()).and_then(|q| q.options.get(i)).map(|o| o.key.clone()));
            if let Some(k) = key {
                answer(k);
            }
            return;
        }
        if dom::closest(&e, "[data-reveal]").is_some() {
            FC.with(|f| {
                if let Some(s) = f.borrow_mut().session.as_mut() {
                    s.revealed = true;
                }
            });
            rerender();
            return;
        }
        if let Some(sf) = dom::closest(&e, "[data-self]") {
            answer(dom::data_s(&sf, "self"));
            return;
        }
        if dom::closest(&e, "[data-dont-know]").is_some() {
            answer(String::new());
            return;
        }
        if dom::closest(&e, "[data-override]").is_some() {
            override_correct();
            return;
        }
        if dom::closest(&e, "[data-next]").is_some() {
            advance();
        }
    });
    if let Some(wf) = qi(&page, "[data-write]") {
        let w2 = wf.clone();
        sc.on(&wf, "submit", move |_| {
            let Some(inp) = qi(&w2, "[data-answer]") else { return };
            let v = dom::val(&inp);
            if v.trim().is_empty() {
                return;
            }
            dom::set_val(&inp, "");
            answer(v);
        });
        let p2 = page.clone();
        dom::raf(move || {
            if let Some(a) = qi(&p2, "[data-answer]") {
                dom::focus(&a);
            }
        });
    }
    if let Some(tf) = qi(&page, "[data-translate]") {
        let t2 = tf.clone();
        sc.on(&tf, "submit", move |_| {
            let v = qi(&t2, "[data-translation]").map(|i| dom::val(&i)).unwrap_or_default();
            FC.with(|f| {
                if let Some(s) = f.borrow_mut().session.as_mut() {
                    s.translation = v.trim().to_string();
                    s.revealed = true;
                }
            });
            rerender();
        });
    }
    if let Some(af) = qi(&page, "[autofocus]") {
        dom::raf(move || dom::focus(&af));
    }
}

fn learn_html(ses: &Session, set: &Value, st: &Stats) -> String {
    let head = format!(
        "\n    <header class=\"learn-top\">\n      <button class=\"icon-btn\" data-exit aria-label=\"End session\" title=\"End session (Esc)\">{}</button>\n      <div class=\"learn-title\"><b>{}</b><span>{}{}</span></div>\n      <div class=\"learn-tools\">{}<button class=\"icon-btn\" data-learn-options aria-label=\"Learn options\" title=\"Learn options\">{}</button></div>\n      <div class=\"learn-progress\" title=\"{} of {} mastered\">{}<small>{}/{} mastered</small></div>\n    </header>",
        icon("close", 18),
        esc(&js_str(set.g("title"))),
        if ses.practice { "Practice" } else { "Learn" },
        if ses.empty { String::new() } else { format!(" · Round {}", ses.round) },
        pinyin_btn(set) + &gloss_btn(set) + &notes_btn(),
        icon("settings", 18),
        st.mastered,
        st.total,
        mastery_bar(st, false),
        st.mastered,
        st.total
    );
    let body = if ses.empty {
        let next = match &st.next {
            Some(nx) => format!(
                "The next review is {}. Reviews show up here when they’re due.",
                if days_until(nx) <= 1.0 { "tomorrow".to_string() } else { format!("on {}", esc(&short_date(nx))) }
            ),
            None => String::new(),
        };
        format!(
            "<div class=\"learn-card learn-done\">\n      <div class=\"learn-done-icon\">{}</div>\n      <h2>You’re all caught up</h2>\n      <p class=\"muted\">Every card is mastered. {next}</p>\n      <div class=\"learn-actions\"><button class=\"btn\" data-exit>Back to deck</button><button class=\"btn primary\" data-practice>Practice anyway</button></div>\n    </div>",
            icon("check", 30)
        )
    } else if ses.summary {
        let right = ses.log.iter().filter(|r| r.correct).count();
        let all_done = !ses.practice && st.mastered == st.total && st.due == 0;
        let missed: Vec<MissRow> = ses
            .log
            .iter()
            .enumerate()
            .filter(|(_, a)| !a.graded)
            .map(|(i, a)| MissRow { i, card_id: &a.card_id, prompt: &a.prompt, prompt_images: &a.prompt_images, answer: &a.answer, answer_images: &a.answer_images, given: &a.given, given_images: &a.given_images, marked: a.correct })
            .collect();
        let list = missed_html(&missed, "mark", "Missed this round", "Close enough? Mark it right and the card moves up as if you’d got it.");
        format!(
            "<div class=\"learn-card learn-done{}\">\n      <div class=\"learn-done-icon {}\">{}</div>\n      <h2>{}</h2>\n      <p class=\"muted\">{right} of {} answers right this round.{}</p>\n      <div class=\"fc-stages compact\">{}</div>\n      <div class=\"learn-actions\">\n        <button class=\"btn\" data-exit>Back to deck</button>\n        {}\n      </div>{list}\n    </div>",
            if missed.is_empty() { "" } else { " with-missed" },
            if all_done { "gold" } else { "" },
            icon(if all_done { "goal" } else { "check" }, 30),
            if all_done { "You mastered this deck!".to_string() } else { format!("Round {} done", ses.round) },
            ses.log.len(),
            if all_done { " These cards will come back for spaced review, starting tomorrow." } else { "" },
            stages_html(st, ""),
            if all_done {
                String::new()
            } else {
                format!(r#"<button class="btn primary" data-continue autofocus>Continue{}</button>"#, if ses.practice { String::new() } else { format!(" · round {}", ses.round + 1) })
            }
        )
    } else {
        let q = ses.q.as_ref().unwrap();
        let a = ses.answered.as_ref();
        let tag = if q.review {
            r#"<span class="learn-tag review">Spaced review</span>"#
        } else if q.kind == "tones" {
            r#"<span class="learn-tag">Pick the tones</span>"#
        } else if q.kind == "dictate" {
            r#"<span class="learn-tag">Type what you hear</span>"#
        } else if q.listen && q.kind == "self" {
            r#"<span class="learn-tag">Listen and translate</span>"#
        } else if q.listen && q.kind == "choice" {
            r#"<span class="learn-tag">Listen and choose</span>"#
        } else if q.listen {
            r#"<span class="learn-tag">Listen and type the meaning</span>"#
        } else if q.kind == "written" {
            r#"<span class="learn-tag">Type the answer</span>"#
        } else if q.kind == "write" {
            r#"<span class="learn-tag">Write it</span>"#
        } else if q.kind == "self" {
            r#"<span class="learn-tag">Grade yourself</span>"#
        } else {
            r#"<span class="learn-tag">Choose the answer</span>"#
        };
        let lang = speech::deck_lang(set);
        let prompt_de = lang.is_some() && q.prompt_label == "Term";
        // The answer is said when it's the Chinese (German…): not a heard question's meaning or tones.
        let answer_de = lang.is_some() && q.prompt_label != "Term" && (!q.listen || q.kind == "dictate");
        let answer_side = format!(
            "{}{}",
            if q.answer.is_empty() { String::new() } else { format!(r#"<div class="lw-answer">{}{}</div>"#, if answer_de { spk(set, &q.answer) } else { String::new() }, jt(set, &q.answer)) },
            images_html(&q.answer_images, "learn-imgs", false, false)
        );
        let extra = match a {
            Some(_) => find(set.arr("cards"), &q.card_id).map(|c| card_extra_html(set, c, lang, false)).unwrap_or_default(),
            None => String::new(),
        };
        let answer_ui = if q.kind == "choice" {
            format!(
                r#"<div class="learn-options {}">{}</div>"#,
                if q.options.iter().any(|o| !o.images.as_list().is_empty()) { "with-imgs" } else { "" },
                q.options
                    .iter()
                    .enumerate()
                    .map(|(i, o)| {
                        let cls = match a {
                            Some(a) => {
                                if o.key == q.answer_key {
                                    "right"
                                } else if o.key == a.given {
                                    "wrong"
                                } else {
                                    "dim"
                                }
                            }
                            None => "",
                        };
                        format!(
                            r#"<button class="learn-opt {cls}" data-opt="{i}" {}><kbd>{}</kbd><span>{}{}</span></button>"#,
                            if a.is_some() { "disabled" } else { "" },
                            i + 1,
                            jt(set, &o.text),
                            images_html(&o.images, "opt-imgs", true, true)
                        )
                    })
                    .collect::<String>()
            )
        } else if q.kind == "write" && a.is_none() {
            // What to write: the script, and the reading for a word with kanji.
            let card = find(set.arr("cards"), &q.card_id).cloned().unwrap_or(Value::Null);
            let term = q.answer.trim();
            let hira = |c: char| ('\u{3041}'..='\u{309f}').contains(&c);
            let kata = |c: char| ('\u{30a0}'..='\u{30ff}').contains(&c);
            let how = if crate::zh::is_zh(set) {
                match crate::zh::pinyin_of(&card) {
                    Some(py) if crate::zh::mode(set) != "off" => format!(r#"Write the characters · <span lang="zh-Latn">{}</span>"#, esc(&py)),
                    _ => "Write the characters".to_string(),
                }
            } else if term.chars().any(crate::ja::is_kanji) {
                let rd = card.s("rd");
                if !rd.is_empty() && rd != term {
                    format!(r#"Write it in kanji · read <span lang="ja">{}</span>"#, esc(rd))
                } else {
                    "Write the kanji".to_string()
                }
            } else if term.chars().all(hira) {
                "Write it in hiragana".to_string()
            } else if term.chars().all(|c| kata(c) || c == 'ー') {
                "Write it in katakana".to_string()
            } else {
                "Write it".to_string()
            };
            let n = term.chars().count();
            let level = write_level(set, &card);
            let target = format!(r#"<span lang="{}">{}</span>"#, if crate::zh::is_zh(set) { "zh" } else { "ja" }, esc(term));
            let (step, shown, peek) = match level {
                0 => ("Trace it", String::new(), String::new()),
                1 => ("Copy it", format!(r#"<div class="lwr-target lwr-copy">{target}</div>"#), String::new()),
                _ => (
                    "From memory",
                    format!(r#"<div class="lwr-target lwr-peek" data-peek-target hidden>{target}</div>"#),
                    format!(r#"<button type="button" class="btn ghost" data-peek title="Show the character for a moment (it then counts as a peek)">{}Peek</button>"#, icon("eye", 14)),
                ),
            };
            format!(
                r#"<div class="learn-writing lw-level-{level}" data-learn-pad data-write-level="{level}"><div class="lwr-head"><small><b>{step}</b> · {how}{}</small>{shown}</div>{}<div class="learn-actions">{peek}<button type="button" class="btn ghost" data-dont-know>Don’t know</button></div></div>"#,
                if n > 1 { format!(" · {n} characters") } else { String::new() },
                super::write::pad_html(term, &write_opts(set, level))
            )
        } else if q.kind == "tones" && a.is_none() {
            tones_html(ses, set, q)
        } else if q.kind == "self" && q.listen && !ses.revealed {
            r#"<form class="learn-write learn-translate" data-translate><input type="text" data-translation data-keep="learn-translation" autocomplete="off" spellcheck="true" placeholder="What does it mean? Write it in English (optional)" aria-label="Your translation" autofocus><div class="learn-actions"><button type="submit" class="btn primary">Show the answer <kbd class="kbd-inline">Enter</kbd></button></div></form>"#.to_string()
        } else if q.kind == "self" {
            if !ses.revealed {
                format!(r#"<div class="learn-actions"><button class="btn primary" data-reveal autofocus>Show the {} <kbd class="kbd-inline">Enter</kbd></button></div>"#, esc(q.answer_label))
            } else {
                format!(
                    "<div class=\"learn-written {}\"><div class=\"lw-row\"><small>{}</small>{answer_side}</div>{}</div>\n          {}",
                    match a {
                        Some(a) => {
                            if a.correct {
                                "right"
                            } else {
                                "wrong"
                            }
                        }
                        None => "",
                    },
                    if q.listen {
                        "Meaning"
                    } else if q.prompt_label == "Term" {
                        "Definition"
                    } else {
                        "Term"
                    },
                    if q.listen && !ses.translation.is_empty() { format!(r#"<div class="lw-row"><small>You wrote</small><div class="lw-answer lw-diff">{}</div></div>"#, esc(&ses.translation)) } else { String::new() },
                    if a.is_some() {
                        ""
                    } else if q.listen {
                        r#"<div class="learn-actions"><button class="btn" data-self="no">Not yet</button><button class="btn primary" data-self="yes">I understood it</button></div>"#
                    } else {
                        r#"<div class="learn-actions"><button class="btn" data-self="no">Not yet</button><button class="btn primary" data-self="yes">I knew it</button></div>"#
                    }
                )
            }
        } else if let Some(a) = a {
            // Heard questions (the text itself is shown above once answered): where a dictation went wrong, and the meaning.
            let card = find(set.arr("cards"), &q.card_id);
            let heard = if q.kind == "dictate" || q.kind == "tones" {
                format!(
                    "{}{}",
                    if q.kind == "dictate" && a.grade != "exact" {
                        crate::zh::dictation_diff_html(&a.given, &q.answer).map(|d| format!(r#"<div class="lw-row"><small>What you missed</small><div class="lw-answer lw-diff">{d}</div></div>"#)).unwrap_or_default()
                    } else {
                        String::new()
                    },
                    card.map(|c| format!(r#"<div class="lw-row"><small>Meaning</small><div class="lw-answer lw-meaning">{}</div></div>"#, esc(c.s("def")))).unwrap_or_default()
                )
            } else {
                String::new()
            };
            format!(
                "<div class=\"learn-written {}\">\n        {}\n        <div class=\"lw-row\"><small>{}</small>{answer_side}</div>{heard}\n      </div>",
                if a.correct { "right" } else { "wrong" },
                if a.correct && a.grade != "typo" && a.grade != "tones" && a.grade != "spoken" {
                    String::new()
                } else {
                    format!(
                        r#"<div class="lw-row"><small>You said</small><div class="lw-given {}">{}</div></div>"#,
                        if a.grade == "typo" || a.grade == "tones" || a.grade == "spoken" { "typo" } else { "" },
                        if a.given.is_empty() {
                            "<em>Skipped</em>".to_string()
                        } else if q.kind == "write" {
                            match a.given.as_str() {
                                "help" => "Some strokes needed help".to_string(),
                                "peek" => "Written after a peek".to_string(),
                                _ => "Written".to_string(),
                            }
                        } else if q.kind == "tones" {
                            esc(&card.map(|c| crate::zh::tones_text(&a.given, c)).unwrap_or_default())
                        } else {
                            esc(&a.given)
                        }
                    )
                },
                if a.correct { "Answer" } else { "Correct answer" }
            )
        } else {
            format!(
                "<form class=\"learn-write\" data-write>\n        <input type=\"text\" data-answer data-keep=\"learn-answer\" autocomplete=\"off\" spellcheck=\"false\" placeholder=\"{}\" aria-label=\"Your answer\">\n        <div class=\"learn-actions\"><button type=\"button\" class=\"btn ghost\" data-dont-know>Don’t know</button><button type=\"submit\" class=\"btn primary\">Answer</button></div>\n      </form>",
                if q.kind == "dictate" { "Type what you hear (characters or pinyin)".to_string() } else { format!("Type the {}", q.answer_label) }
            )
        };
        let fb = match a {
            None => String::new(),
            Some(a) if a.grade == "exact" => format!(r#"<div class="learn-fb right">{}{}</div>"#, icon("check", 16), ["Nice!", "Correct!", "You got it!", "Great job!"][ses.idx % 4]),
            Some(a) if a.grade == "typo" => format!(r#"<div class="learn-fb right">{}Correct. Watch the spelling: <b>{}</b></div>"#, icon("check", 16), esc(&q.answer)),
            Some(a) if a.grade == "spoken" => format!(r#"<div class="learn-fb right">{}Right, as it’s said. As it’s written: <b>{}</b></div>"#, icon("check", 16), esc(&q.answer)),
            Some(a) if a.grade == "tones" => format!(
                r#"<div class="learn-fb right">{}Right sounds. Watch the tones: <b>{}</b></div>"#,
                icon("check", 16),
                esc(&find(set.arr("cards"), &q.card_id).and_then(crate::zh::pinyin_of).unwrap_or_default())
            ),
            Some(a) => format!(
                r#"<div class="learn-fb wrong">{}{} It’ll come back later this round.</div>"#,
                icon("close", 16),
                if q.kind == "write" && a.given == "help" {
                    "Some strokes needed help."
                } else if q.kind == "write" && a.given == "peek" {
                    "Written, with a peek."
                } else if (q.kind == "written" || q.kind == "dictate" || q.kind == "tones") && !a.given.is_empty() {
                    "Not quite."
                } else if q.kind == "self" {
                    "No problem."
                } else {
                    "Let’s learn this one."
                }
            ),
        };
        let next = match a {
            Some(a) if a.grade != "exact" => format!(
                "<div class=\"learn-actions\">\n        {}\n        <button class=\"btn primary\" data-next autofocus>Continue <kbd class=\"kbd-inline\">Enter</kbd></button></div>",
                if !a.correct && (q.kind == "written" || q.kind == "dictate") && !a.given.is_empty() {
                    r#"<button class="btn ghost" data-override>I was right</button>"#
                } else if !a.correct && q.kind == "write" && (a.given == "help" || a.given == "peek") {
                    r#"<button class="btn ghost" data-override>I wrote it right</button>"#
                } else {
                    ""
                }
            ),
            Some(_) => r#"<div class="learn-actions"><button class="btn ghost" data-next>Next <kbd class="kbd-inline">Enter</kbd></button></div>"#.into(),
            None => String::new(),
        };
        format!(
            "<div class=\"learn-card\" data-q=\"{}\">\n      <div class=\"learn-meta\"><small>{}</small>{tag}<span class=\"learn-count\">{} / {}</span></div>\n      {}\n      {}\n      {answer_ui}\n      {fb}\n      {extra}\n      {next}\n    </div>",
            q.card_id,
            esc(q.prompt_label),
            ses.idx + 1,
            ses.queue.len(),
            if q.listen {
                // Heard, not seen: the play buttons, and the text once it's answered.
                let shown = a.is_some() || (q.kind == "self" && ses.revealed);
                let hint = match q.kind {
                    "tones" => "Pick the tone of each syllable",
                    "dictate" => "Type what you hear, in characters or in pinyin",
                    "self" => "What does it mean?",
                    "choice" => "Pick what it means",
                    _ => "Type what it means",
                };
                format!(
                    r#"<div class="learn-listen{}">{}{}</div>"#,
                    if shown { " shown" } else { "" },
                    listen_buttons(set, q),
                    if shown { format!(r#"<div class="learn-prompt{}">{}</div>"#, if q.prompt.chars().count() > 80 { " long" } else { "" }, jt(set, &q.prompt)) } else { format!(r#"<small class="muted">{hint}</small>"#) }
                )
            } else if q.prompt.is_empty() {
                String::new()
            } else {
                format!(r#"<div class="learn-prompt{}">{}{}</div>"#, if q.prompt.chars().count() > 80 { " long" } else { "" }, if prompt_de { spk(set, &q.prompt) } else { String::new() }, jt(set, &q.prompt))
            },
            images_html(&q.prompt_images, "learn-imgs prompt", false, false)
        )
    };
    format!(r#"{head}<div class="learn-wrap">{body}</div>"#)
}

// ---------------------------------------------------------------- Test (multiple choice on every card)
const TEST_PRAISE: [&str; 4] = ["Correct!", "Nice!", "You got it!", "Great job!"];

/// Start a Test on every testable card of a deck, or only on `only` (retaking the missed ones).
/// Questions come in a random order; a Test never changes Learn progress.
fn start_test(set_id: &str, only: Option<Vec<String>>) {
    let Some(s) = find_set(set_id) else { return };
    let eligible = test_cards(&s);
    if eligible.len() < 2 {
        return;
    }
    let missed_only = only.is_some();
    let mut order: Vec<String> = match only {
        Some(ids) => ids.into_iter().filter(|id| eligible.contains(id)).collect(),
        None => eligible,
    };
    if order.is_empty() {
        return;
    }
    shuffle(&mut order);
    clear_advance();
    let gen = GEN.with(|g| {
        g.set(g.get() + 1);
        g.get()
    });
    let mut t = TestSession { set_id: set_id.into(), order, idx: 0, q: None, picked: None, results: vec![], streak: 0, done: false, missed_only, gen };
    load_test_q(&mut t, &s);
    FC.with(|f| f.borrow_mut().test = Some(t));
    go("test", Some(Some(set_id.into())));
}
/// Load the question at t.idx, skipping cards deleted (or emptied) mid-test; past the end, finish.
fn load_test_q(t: &mut TestSession, s: &Value) {
    while t.idx < t.order.len() {
        if let Some(q) = find(s.arr("cards"), &t.order[t.idx]).and_then(|c| test_question(s, c)) {
            t.q = Some(q);
            return;
        }
        t.idx += 1;
    }
    t.q = None;
    t.done = true;
}
fn test_pick(key: String) {
    let res = FC.with(|f| {
        let mut f = f.borrow_mut();
        let t = f.test.as_mut()?;
        if t.picked.is_some() || t.done {
            return None;
        }
        let q = t.q.clone()?;
        let given = q.options.iter().find(|o| o.key == key)?.clone();
        let correct = key == q.answer_key;
        t.picked = Some(key);
        t.streak = if correct { t.streak + 1 } else { 0 };
        t.results.push(TestAnswer {
            card_id: q.card_id,
            prompt: q.prompt,
            prompt_images: q.prompt_images,
            answer: q.answer,
            answer_images: q.answer_images,
            given: given.text,
            given_images: given.images,
            correct,
            graded: correct,
        });
        Some((correct, t.gen))
    });
    let Some((correct, gen)) = res else { return };
    rerender();
    clear_advance();
    if correct {
        let tm = dom::timeout(1100.0, move || {
            let ok = FC.with(|f| f.borrow().test.as_ref().is_some_and(|t| t.gen == gen && t.picked.is_some()));
            if ok && mode() == "test" {
                test_next();
            }
        });
        ADVANCE.with(|a| *a.borrow_mut() = Some(tm));
    }
}
fn test_next() {
    clear_advance();
    let res = FC.with(|f| {
        let mut f = f.borrow_mut();
        let t = f.test.as_mut()?;
        t.picked.as_ref()?;
        t.picked = None;
        t.idx += 1;
        let s = find_set(&t.set_id).unwrap_or(Value::Null);
        load_test_q(t, &s);
        // A finished full Test is remembered on the deck ("last score").
        let save = (t.done && !t.missed_only && !t.results.is_empty()).then(|| (t.set_id.clone(), t.results.iter().filter(|r| r.correct).count(), t.results.len()));
        Some(save)
    });
    let Some(save) = res else { return };
    if let Some((sid, right, total)) = save {
        silent(move |d| {
            if let Some(x) = d.find_mut("decks", &sid) {
                x.set("lastTest", json!({ "right": right, "total": total, "at": js::now() }));
            }
        });
    }
    rerender();
}
/// On the results screen: count a missed question as right after all (or undo that).
fn test_mark(i: usize, right: bool) {
    let save = FC.with(|f| {
        let mut f = f.borrow_mut();
        let t = f.test.as_mut()?;
        let r = t.results.get_mut(i)?;
        if r.graded || r.correct == right || !t.done {
            return None;
        }
        r.correct = right;
        Some((!t.missed_only).then(|| (t.set_id.clone(), t.results.iter().filter(|r| r.correct).count(), t.results.len())))
    });
    let Some(save) = save else { return };
    if let Some((sid, right, total)) = save {
        silent(move |d| {
            if let Some(x) = d.find_mut("decks", &sid) {
                if let Some(lt) = x.get_mut("lastTest").filter(|v| v.is_object()) {
                    lt.set("right", json!(right));
                    lt.set("total", json!(total));
                }
            }
        });
    }
    rerender();
}
fn exit_test() {
    clear_advance();
    FC.with(|f| f.borrow_mut().test = None);
    go("set", None);
}
fn missed_ids() -> Vec<String> {
    FC.with(|f| f.borrow().test.as_ref().map(|t| t.results.iter().filter(|r| !r.correct).map(|r| r.card_id.clone()).collect()).unwrap_or_default())
}

fn render_test(sc: &Scope, container: &Element, set: &Value) {
    let body = FC.with(|f| {
        let f = f.borrow();
        let t = f.test.as_ref().unwrap();
        // No literal English until the question is answered (it would give it away).
        if t.picked.is_none() {
            crate::zh::without_gloss(|| test_html(t, set))
        } else {
            test_html(t, set)
        }
    });
    container.set_inner_html(&format!(r#"<div class="page fc-page learn-page test-page" style="--sc:{}">{}</div>"#, color_var(set.g("color")), body));
    if let Some(l) = speech::deck_lang(set) {
        let say = FC.with(|f| f.borrow().test.as_ref().and_then(|t| t.q.as_ref().filter(|q| q.prompt_label == "Term" && t.picked.is_none()).map(|q| q.prompt.clone())));
        if let Some(t) = say {
            auto_say(set, l, &t);
        }
    }
    let Some(page) = qi(container, ".page") else { return };
    let sid = set.s("id").to_string();
    sc.on(&page, "click", move |e| {
        if dom::closest(&e, "[data-exit]").is_some() {
            exit_test();
            return;
        }
        if let Some(o) = dom::closest(&e, "[data-topt]") {
            let i = js::plus(&dom::data_s(&o, "topt")) as usize;
            let key = FC.with(|f| f.borrow().test.as_ref().and_then(|t| t.q.as_ref()).and_then(|q| q.options.get(i)).map(|o| o.key.clone()));
            if let Some(k) = key {
                test_pick(k);
            }
            return;
        }
        if dom::closest(&e, "[data-tnext]").is_some() {
            test_next();
            return;
        }
        if dom::closest(&e, "[data-notes-open]").is_some() {
            open_notes(&sid);
            return;
        }
        if let Some(b) = dom::closest(&e, "[data-tmark]") {
            test_mark(js::plus(&dom::data_s(&b, "tmark")) as usize, !b.has_attribute("data-unmark"));
            return;
        }
        if dom::closest(&e, "[data-retake-missed]").is_some() {
            start_test(&sid, Some(missed_ids()));
            return;
        }
        if dom::closest(&e, "[data-retake]").is_some() {
            start_test(&sid, None);
        }
    });
    if let Some(af) = qi(&page, "[autofocus]") {
        dom::raf(move || dom::focus(&af));
    }
}

fn test_html(t: &TestSession, set: &Value) -> String {
    let total = t.order.len().max(1);
    let answered = t.results.len();
    let right = t.results.iter().filter(|r| r.correct).count();
    let shown = if t.done { answered } else { answered.max(t.idx + if t.picked.is_some() { 1 } else { 0 }) };
    let pct_done = if t.done { 100.0 } else { (shown as f64 / total as f64 * 100.0).min(100.0) };
    let head = format!(
        "\n    <header class=\"learn-top\">\n      <button class=\"icon-btn\" data-exit aria-label=\"End test\" title=\"End test (Esc)\">{}</button>\n      <div class=\"learn-title\"><b>{}</b><span>{}</span></div>\n      <div class=\"learn-tools\">{}</div>\n      <div class=\"learn-progress test-progress\"><div class=\"fc-bar\" role=\"progressbar\" aria-valuemin=\"0\" aria-valuemax=\"100\" aria-valuenow=\"{}\"><div style=\"width:{}%;background:var(--sc)\"></div></div><small>{}</small></div>\n    </header>",
        icon("close", 18),
        esc(&js_str(set.g("title"))),
        if t.missed_only { "Test · missed cards" } else { "Test" },
        pinyin_btn(set) + &gloss_btn(set) + &notes_btn(),
        num(pct_done.round()),
        num(pct_done),
        if t.done { "Finished".to_string() } else { format!("Question {} of {}", (t.idx + 1).min(t.order.len()), t.order.len()) }
    );
    let body = if t.done {
        test_results_html(t, right)
    } else {
        let q = t.q.as_ref().unwrap();
        let picked = t.picked.as_deref();
        let last = t.idx + 1 >= t.order.len();
        let opts: String = q
            .options
            .iter()
            .enumerate()
            .map(|(i, o)| {
                let (cls, mark) = match picked {
                    Some(p) if o.key == q.answer_key => (if p == o.key { "right picked" } else { "right" }, icon("check", 18)),
                    Some(p) if o.key == p => ("wrong picked", icon("close", 18)),
                    Some(_) => ("dim", String::new()),
                    None => ("", String::new()),
                };
                format!(
                    r#"<button class="test-opt t{i} {cls}" data-topt="{i}" {}><kbd>{}</kbd><span class="to-text">{}{}</span>{}</button>"#,
                    if picked.is_some() { "disabled" } else { "" },
                    i + 1,
                    jt(set, &o.text),
                    images_html(&o.images, "opt-imgs", true, true),
                    if mark.is_empty() { String::new() } else { format!(r#"<span class="to-mark">{mark}</span>"#) }
                )
            })
            .collect();
        let streak = if t.streak >= 3 { format!(r#"<span class="test-streak">{} in a row</span>"#, t.streak) } else { String::new() };
        let (fb, next) = match t.results.last().filter(|_| picked.is_some()) {
            None => (String::new(), String::new()),
            Some(a) if a.correct => (
                format!(r#"<div class="learn-fb right">{}{}{streak}</div>"#, icon("check", 16), TEST_PRAISE[(answered - 1) % 4]),
                format!(r#"<div class="learn-actions"><button class="btn ghost" data-tnext>{} <kbd class="kbd-inline">Enter</kbd></button></div>"#, if last { "See results" } else { "Next" }),
            ),
            Some(_) => (
                format!(
                    r#"<div class="learn-fb wrong">{}{}</div>"#,
                    icon("close", 16),
                    if q.answer.trim().is_empty() { "<span>Not quite. The right answer is highlighted.</span>".to_string() } else { format!("<span>Not quite. The answer is <b>{}</b></span>", esc(&q.answer)) }
                ),
                format!(r#"<div class="learn-actions"><button class="btn primary" data-tnext autofocus>{} <kbd class="kbd-inline">Enter</kbd></button></div>"#, if last { "See results" } else { "Continue" }),
            ),
        };
        format!(
            "<div class=\"learn-card test-card\" data-q=\"{}\">\n      <div class=\"learn-meta\"><small>{}</small><span class=\"learn-tag\">Choose the {}</span><span class=\"learn-count test-score\" title=\"Correct answers so far\">Score <b>{right}</b></span></div>\n      {}\n      {}\n      <div class=\"test-options{}\">{opts}</div>\n      {fb}\n      {next}\n    </div>",
            q.card_id,
            esc(q.prompt_label),
            esc(q.answer_label),
            if q.prompt.is_empty() {
                String::new()
            } else {
                format!(
                    r#"<div class="learn-prompt{}">{}{}</div>"#,
                    if q.prompt.chars().count() > 80 { " long" } else { "" },
                    if q.prompt_label == "Term" { spk(set, &q.prompt) } else { String::new() },
                    jt(set, &q.prompt)
                )
            },
            images_html(&q.prompt_images, "learn-imgs prompt", false, false),
            if q.options.iter().any(|o| !o.images.as_list().is_empty()) { " with-imgs" } else { "" }
        )
    };
    format!(r#"{head}<div class="learn-wrap">{body}</div>"#)
}

/// A missed answer on a results screen, with a button to count it as right.
struct MissRow<'a> {
    i: usize,
    card_id: &'a str,
    prompt: &'a str,
    prompt_images: &'a Value,
    answer: &'a str,
    answer_images: &'a Value,
    given: &'a str,
    given_images: &'a Value,
    marked: bool,
}
/// The list of missed answers (Learn round summary and Test results). `attr` names the button's
/// data attribute (its value is the answer's index); an Undo button also carries data-unmark.
fn missed_html(rows: &[MissRow], attr: &str, title: &str, hint: &str) -> String {
    if rows.is_empty() {
        return String::new();
    }
    let side = |text: &str, ims: &Value| format!("{}{}", if text.is_empty() { String::new() } else { format!("<span>{}</span>", esc(text)) }, images_html(ims, "tm-imgs", true, false));
    format!(
        "\n      <div class=\"test-missed\">\n        <h3>{title} <span class=\"qcount\">{}</span></h3>\n        <p class=\"muted small\">{hint}</p>\n        <ol>{}</ol>\n      </div>",
        rows.len(),
        rows.iter()
            .map(|r| format!(
                "\n          <li class=\"tm-row{}\" data-missed=\"{}\">\n            <div class=\"tm-prompt\">{}</div>\n            <div class=\"tm-answers\"><div class=\"tm-right\">{}<div>{}</div></div><div class=\"tm-given\">{}<div><small>You said</small>{}</div></div></div>\n            <div class=\"tm-act\">{}</div>\n          </li>",
                if r.marked { " marked" } else { "" },
                r.card_id,
                side(r.prompt, r.prompt_images),
                icon("check", 15),
                side(r.answer, r.answer_images),
                icon("close", 15),
                if r.given.is_empty() && clean_list_empty(r.given_images) { "<em>Skipped</em>".to_string() } else { side(r.given, r.given_images) },
                if r.marked {
                    format!(r#"<span class="tm-marked">{}Marked right</span><button class="link" data-{attr}="{}" data-unmark>Undo</button>"#, icon("check", 14), r.i)
                } else {
                    format!(r#"<button class="btn sm" data-{attr}="{}">Mark right</button>"#, r.i)
                }
            ))
            .collect::<String>()
    )
}
fn clean_list_empty(v: &Value) -> bool {
    v.as_list().is_empty()
}

fn test_results_html(t: &TestSession, right: usize) -> String {
    let n = t.results.len().max(1);
    let pct = (right as f64 / n as f64 * 100.0).round();
    let (title, ring) = if pct >= 100.0 {
        ("Perfect score!", "var(--c5)")
    } else if pct >= 90.0 {
        ("Excellent!", "var(--c5)")
    } else if pct >= 70.0 {
        ("Nice work!", "var(--c5)")
    } else if pct >= 50.0 {
        ("Keep practicing", "var(--c3)")
    } else {
        ("Keep studying, you’ll get there", "var(--danger)")
    };
    let missed: Vec<MissRow> = t
        .results
        .iter()
        .enumerate()
        .filter(|(_, r)| !r.graded)
        .map(|(i, r)| MissRow { i, card_id: &r.card_id, prompt: &r.prompt, prompt_images: &r.prompt_images, answer: &r.answer, answer_images: &r.answer_images, given: &r.given, given_images: &r.given_images, marked: r.correct })
        .collect();
    let still_missed = missed.iter().filter(|m| !m.marked).count();
    let list = missed_html(&missed, "tmark", "Missed", "Knew it after all? Mark it right and your score updates.");
    format!(
        "<div class=\"learn-card learn-done test-results\">\n      <div class=\"test-ring\" style=\"--p:{};--rc:{ring}\"><b>{}%</b></div>\n      <h2>{title}</h2>\n      <p class=\"muted\">{right} of {} correct{}.</p>\n      <div class=\"learn-actions\">\n        <button class=\"btn\" data-exit>Back to deck</button>\n        {}\n        <button class=\"btn {}\" data-retake {}>Retake test</button>\n      </div>{list}\n    </div>",
        num(pct),
        num(pct),
        t.results.len(),
        if t.missed_only { " on the cards you missed" } else { "" },
        if still_missed == 0 { String::new() } else { format!(r#"<button class="btn primary" data-retake-missed autofocus>Retake missed ({still_missed})</button>"#) },
        if still_missed == 0 { "primary" } else { "" },
        if still_missed == 0 { "autofocus" } else { "" }
    )
}

// ---------------------------------------------------------------- classic flip cards
fn start_flip(set_id: &str) {
    let Some(s) = find_set(set_id) else { return };
    if s.arr("cards").is_empty() {
        return;
    }
    let order = s.arr("cards").iter().map(|c| c.s("id").to_string()).collect();
    FC.with(|f| f.borrow_mut().flip = Some(Flip { order, i: 0, flipped: false, shuffled: false, writing: false }));
    go("flip", Some(Some(set_id.into())));
}
fn render_flip(sc: &Scope, container: &Element, set: &Value) {
    let cards = set.arr("cards");
    let snap = FC.with(|f| {
        let mut f = f.borrow_mut();
        let fl = f.flip.as_mut()?;
        fl.order.retain(|id| find(cards, id).is_some());
        if fl.order.is_empty() {
            return None;
        }
        fl.i = fl.i.min(fl.order.len() - 1);
        Some((fl.order[fl.i].clone(), fl.i, fl.order.len(), fl.flipped, fl.shuffled))
    });
    let Some((cid, i, len, flipped, shuffled)) = snap else {
        go("set", None);
        return;
    };
    let c = find(cards, &cid).cloned().unwrap_or(Value::Null);
    let awt = set.b("answerWithTerm");
    let front = side_of(&c, if awt { "def" } else { "term" });
    let back = side_of(&c, if awt { "term" } else { "def" });
    let face = |sd: &Side| format!("{}{}", if sd.text.is_empty() { String::new() } else { format!("<div>{}</div>", jt(set, &sd.text)) }, images_html(&sd.images, "flip-imgs", false, true));
    let lang = speech::deck_lang(set);
    let ja = crate::ja::is_script(set);
    let wlang: &'static str = if crate::zh::is_zh(set) { "zh" } else { "ja" };
    let german = if lang.is_some() { say_text(set, c.s("term")) } else { String::new() };
    let writing = FC.with(|f| f.borrow().flip.as_ref().is_some_and(|x| x.writing));
    let can_write = ja && super::write::writable_in(wlang, c.s("term"));
    // Buttons can't go inside the card (it's a button itself), so they sit just under it.
    let listen = if german.trim().is_empty() {
        String::new()
    } else {
        let l = lang.unwrap_or("de");
        format!(
            r#"<div class="flip-listen"><button class="btn sm" {}>{}Listen</button>{}{}</div>"#,
            match card_audio(set, c.s("term")) {
                Some(a) => format!(r#"data-clip="{}""#, esc(&a)),
                None => format!(r#"data-speak="{}" data-speak-lang="{l}""#, esc(&german)),
            },
            icon("speaker", 14),
            if c.s("ex").is_empty() { String::new() } else { format!(r#"<button class="btn sm ghost" data-speak="{}" data-speak-lang="{l}">{}Example</button>"#, esc(c.s("ex")), icon("speaker", 14)) },
            if can_write { format!(r#"<button class="btn sm {}" data-flip-write aria-pressed="{writing}" title="Practise writing it (W)">{}Write</button>"#, if writing { "on" } else { "ghost" }, icon("pen", 14)) } else { String::new() }
        )
    };
    let back_extra = card_extra_html(set, &c, None, false);
    let pad = if writing && can_write {
        format!(r#"<div class="flip-pad" data-flip-pad><div class="lwr-head"><small>Write it</small><div class="lwr-target">{}</div></div>{}</div>"#, crate::ja::card_html_in(set, &c), super::write::pad_html(c.s("term").trim(), &super::write::Opts { outline: true, check: write_check(), hide: false, bare: false, lang: wlang }))
    } else {
        String::new()
    };
    container.set_inner_html(&format!(
        "\n    <div class=\"page fc-page flip-page\" style=\"--sc:{}\">\n      <header class=\"learn-top\">\n        <button class=\"icon-btn\" data-exit aria-label=\"Back to deck\" title=\"Back to deck (Esc)\">{}</button>\n        <div class=\"learn-title\"><b>{}</b><span>Flashcards</span></div>\n        <div class=\"flip-tools\">{}<button class=\"btn sm {}\" data-shuffle aria-pressed=\"{shuffled}\">{}Shuffle</button></div>\n      </header>\n      <div class=\"flip-wrap\">\n        <button class=\"flip-card {}\" data-flip-card aria-label=\"Flip card\">\n          <div class=\"flip-face front\"><small>{}</small>{}</div>\n          <div class=\"flip-face back\"><small>{}</small>{}{back_extra}</div>\n        </button>\n        {listen}\n        {pad}\n        <div class=\"flip-nav\">\n          <button class=\"icon-btn\" data-prev aria-label=\"Previous card\" {}>{}</button>\n          <span class=\"flip-count\">{} / {len}</span>\n          <button class=\"icon-btn\" data-next-card aria-label=\"Next card\" {}>{}</button>\n        </div>\n        <p class=\"muted small center\">Click the card or press Space to flip · ← → to move</p>\n      </div>\n    </div>",
        color_var(set.g("color")),
        icon("close", 18),
        esc(&js_str(set.g("title"))),
        pinyin_btn(set) + &gloss_btn(set) + &notes_btn(),
        if shuffled { "on" } else { "" },
        icon("routine", 14),
        if flipped { "flipped" } else { "" },
        if awt { "Definition" } else { "Term" },
        face(&front),
        if awt { "Term" } else { "Definition" },
        face(&back),
        if i == 0 { "disabled" } else { "" },
        icon("left", 18),
        i + 1,
        if i + 1 == len { "disabled" } else { "" },
        icon("right", 18)
    ));
    if !german.is_empty() && !flipped && !awt {
        match card_audio(set, c.s("term")) {
            Some(a) => speech::auto_clip(&a),
            None => speech::auto_speak(lang.unwrap_or("de"), &german),
        }
    }
    let Some(page) = qi(container, ".page") else { return };
    if let Some(el) = qi(&page, "[data-flip-pad] [data-wpad]") {
        super::write::mount(&el, c.s("term").trim(), super::write::Opts { outline: true, check: write_check(), hide: false, bare: false, lang: wlang }, |_| {});
    }
    let (c2, sid) = (container.clone(), set.s("id").to_string());
    sc.on(&page, "click", move |e| {
        if dom::closest(&e, "[data-exit]").is_some() {
            go("set", None);
            return;
        }
        if dom::closest(&e, "[data-notes-open]").is_some() {
            open_notes(&sid);
            return;
        }
        if dom::closest(&e, "[data-flip-write]").is_some() {
            toggle_flip_write();
            return;
        }
        if dom::closest(&e, "[data-flip-card]").is_some() {
            let on = FC.with(|f| {
                let mut f = f.borrow_mut();
                let fl = f.flip.as_mut().unwrap();
                fl.flipped = !fl.flipped;
                fl.flipped
            });
            if let Some(fc) = qi(&c2, "[data-flip-card]") {
                dom::toggle(&fc, "flipped", on);
            }
            return;
        }
        if dom::closest(&e, "[data-prev]").is_some() {
            flip_step(-1);
            return;
        }
        if dom::closest(&e, "[data-next-card]").is_some() {
            flip_step(1);
            return;
        }
        if dom::closest(&e, "[data-shuffle]").is_some() {
            let mut ids: Vec<String> = find_set(&sid).map(|s| s.arr("cards").iter().map(|x| x.s("id").to_string()).collect()).unwrap_or_default();
            FC.with(|f| {
                let mut f = f.borrow_mut();
                let fl = f.flip.as_mut().unwrap();
                fl.shuffled = !fl.shuffled;
                if fl.shuffled {
                    for i in (1..ids.len()).rev() {
                        let j = (js::random() * (i + 1) as f64).floor() as usize;
                        ids.swap(i, j);
                    }
                }
                fl.order = ids;
                fl.i = 0;
                fl.flipped = false;
            });
            rerender();
        }
    });
}
fn toggle_flip_write() {
    FC.with(|f| {
        if let Some(fl) = f.borrow_mut().flip.as_mut() {
            fl.writing = !fl.writing;
        }
    });
    rerender();
}
fn flip_step(d: i64) {
    let changed = FC.with(|f| {
        let mut f = f.borrow_mut();
        let Some(fl) = f.flip.as_mut() else { return false };
        let nx = (fl.i as i64 + d).clamp(0, fl.order.len() as i64 - 1).max(0) as usize;
        if nx == fl.i {
            return false;
        }
        fl.i = nx;
        fl.flipped = false;
        true
    });
    if changed {
        rerender();
    }
}

// ---------------------------------------------------------------- keyboard
pub fn init() {
    // A Chinese deck's pinyin switch, on its page and in every session.
    dom::on_forever(&dom::doc(), "click", false, |e| {
        let Some(sid) = set_id() else { return };
        if let Some(b) = dom::closest(&e, "[data-pinyin-mode]") {
            set_pinyin_mode(&sid, &dom::data_s(&b, "pinyin-mode"));
        } else if dom::closest(&e, "[data-pinyin-cycle]").is_some() {
            if let Some(set) = find_set(&sid) {
                set_pinyin_mode(&sid, crate::zh::next_mode(crate::zh::mode(&set)));
            }
        } else if dom::closest(&e, "[data-gloss-toggle]").is_some() {
            toggle_gloss(&sid);
        }
    });
    dom::on_forever(&dom::doc(), "keydown", false, |e| {
        let Some(root) = root() else { return };
        if !root.is_connected() || qi(&root, ".fc-page").is_none() {
            return;
        }
        // A dialog (e.g. the scratchpad) took this key already: Esc that closed it mustn't also end the session.
        if e.default_prevented() || dom::q(".modal-backdrop, #alarm-root.open").is_some() {
            return;
        }
        let Some(k) = dom::kbd(&e) else { return };
        if k.ctrl_key() || k.alt_key() || k.meta_key() {
            return;
        }
        let key = k.key();
        let target = dom::target(&e);
        let in_input = target.as_ref().is_some_and(|t| t.matches("input, textarea, select").unwrap_or(false));
        let m = mode();
        // P: how a Chinese deck shows (pinyin above, characters only, pinyin only).
        if (key == "p" || key == "P") && !in_input && matches!(m.as_str(), "learn" | "test" | "flip" | "set") {
            if let Some(set) = set_id().and_then(|id| find_set(&id)).filter(crate::zh::is_zh) {
                e.prevent_default();
                set_pinyin_mode(set.s("id"), crate::zh::next_mode(crate::zh::mode(&set)));
                return;
            }
        }
        // E: literal English under each word, on or off.
        if (key == "e" || key == "E") && !in_input && matches!(m.as_str(), "learn" | "test" | "flip" | "set") {
            if let Some(set) = set_id().and_then(|id| find_set(&id)).filter(crate::zh::is_zh) {
                e.prevent_default();
                toggle_gloss(set.s("id"));
                return;
            }
        }
        let has_session = FC.with(|f| f.borrow().session.is_some());
        let has_flip = FC.with(|f| f.borrow().flip.is_some());
        let has_test = FC.with(|f| f.borrow().test.is_some());
        if m == "test" && has_test {
            if key == "Escape" {
                e.prevent_default();
                exit_test();
                return;
            }
            // 1–4 picks an answer; Enter moves on once you've answered.
            let (pick, next) = FC.with(|f| {
                let f = f.borrow();
                let t = f.test.as_ref().unwrap();
                let mut pick = None;
                if let Some(q) = t.q.as_ref().filter(|_| t.picked.is_none() && !t.done) {
                    if key.len() == 1 && ("1"..="4").contains(&key.as_str()) {
                        pick = q.options.get(key.parse::<usize>().unwrap() - 1).map(|o| o.key.clone());
                    }
                }
                (pick, key == "Enter" && !in_input && t.picked.is_some() && !t.done)
            });
            if let Some(k) = pick {
                e.prevent_default();
                test_pick(k);
            } else if next {
                e.prevent_default();
                test_next();
            }
        } else if m == "learn" && has_session {
            if key == "Escape" {
                e.prevent_default();
                exit_learn();
                return;
            }
            enum Act {
                Answer(String),
                Tone(u8),
                ToneBack,
                ToneCheck,
                Reveal,
                Advance,
                Round,
                None,
            }
            let act = FC.with(|f| {
                let f = f.borrow();
                let ses = f.session.as_ref().unwrap();
                if let Some(q) = &ses.q {
                    // Tones: 1–5 picks the next syllable's tone, Backspace takes one back, Enter checks.
                    if ses.answered.is_none() && q.kind == "tones" && !in_input {
                        if key.len() == 1 && ("1"..="5").contains(&key.as_str()) {
                            return Act::Tone(key.parse().unwrap_or(0));
                        }
                        if key == "Backspace" {
                            return Act::ToneBack;
                        }
                        if key == "Enter" && !target.as_ref().is_some_and(|t| dom::el_closest(t, "button").is_some()) {
                            return Act::ToneCheck;
                        }
                    }
                    if ses.answered.is_none() && q.kind == "choice" && key.len() == 1 && ("1"..="4").contains(&key.as_str()) {
                        if let Some(o) = q.options.get(key.parse::<usize>().unwrap() - 1) {
                            return Act::Answer(o.key.clone());
                        }
                    }
                    if q.kind == "self" && !ses.revealed && key == "Enter" && !in_input {
                        return Act::Reveal;
                    }
                }
                if key == "Enter" && !in_input && ses.answered.is_some() {
                    return Act::Advance;
                }
                if key == "Enter" && !in_input && ses.summary && !target.as_ref().is_some_and(|t| dom::el_closest(t, "button").is_some()) {
                    return Act::Round;
                }
                Act::None
            });
            match act {
                Act::Answer(k) => {
                    e.prevent_default();
                    answer(k);
                }
                Act::Tone(t) => {
                    e.prevent_default();
                    pick_tone(None, t);
                }
                Act::ToneBack => {
                    e.prevent_default();
                    unpick_tone();
                }
                Act::ToneCheck => {
                    e.prevent_default();
                    check_tones();
                }
                Act::Reveal => {
                    e.prevent_default();
                    FC.with(|f| {
                        if let Some(s) = f.borrow_mut().session.as_mut() {
                            s.revealed = true;
                        }
                    });
                    rerender();
                }
                Act::Advance => {
                    e.prevent_default();
                    advance();
                }
                Act::Round => {
                    e.prevent_default();
                    new_round();
                    rerender();
                }
                Act::None => {}
            }
        } else if m == "flip" && has_flip && !in_input {
            match key.as_str() {
                "Escape" => {
                    e.prevent_default();
                    go("set", None);
                }
                " " | "Enter" | "ArrowUp" | "ArrowDown" => {
                    e.prevent_default();
                    if let Some(c) = qi(&root, "[data-flip-card]") {
                        dom::click(&c);
                    }
                }
                "ArrowLeft" => {
                    e.prevent_default();
                    flip_step(-1);
                }
                "ArrowRight" => {
                    e.prevent_default();
                    flip_step(1);
                }
                "w" | "W" if qi(&root, "[data-flip-write]").is_some() => {
                    e.prevent_default();
                    toggle_flip_write();
                }
                _ => {}
            }
        }
    });
}

// ---------------------------------------------------------------- page entry
pub fn render(container: &Element) {
    let sc = super::fresh_scope();
    ROOT.with(|r| *r.borrow_mut() = Some(container.clone()));
    let m = mode();
    // Ready-made decks you've left give their card text back (it comes again when you open them);
    // the one open and any with a Learn session, flip-through or Test to come back to keep it.
    let keep: Vec<String> = FC.with(|f| {
        let f = f.borrow();
        let mut k: Vec<String> = vec![];
        if matches!(m.as_str(), "set" | "edit" | "learn" | "flip" | "test") || f.flip.is_some() {
            k.extend(f.set_id.clone());
        }
        k.extend(f.session.as_ref().map(|x| x.set_id.clone()));
        k.extend(f.test.as_ref().map(|x| x.set_id.clone()));
        k
    });
    crate::library::unload_except(&keep);
    if m == "geo" {
        super::geo::render(&sc, container);
        return;
    }
    if m == "guide" {
        let lib = FC.with(|f| f.borrow().guide.clone());
        super::guide::render(&sc, container, &lib, || match FC.with(|f| f.borrow().folder_id.clone()) {
            Some(fid) => open_folder(&fid),
            None => back_to_list(),
        });
        return;
    }
    if m == "archive" {
        render_archive(&sc, container);
        return;
    }
    if m == "folder" {
        let fid = FC.with(|f| f.borrow().folder_id.clone()).unwrap_or_default();
        if let Some(folder) = store::data().arr("folders").iter().find(|x| x.s("id") == fid).cloned() {
            render_folder(&sc, container, &folder);
            return;
        }
        FC.with(|f| f.borrow_mut().mode = "list".into());
    }
    let s = set_id().and_then(|id| find_set(&id));
    if s.is_none() && mode() != "list" {
        FC.with(|f| {
            let mut f = f.borrow_mut();
            f.mode = "list".into();
            f.set_id = None;
            f.session = None;
            f.test = None;
        });
    }
    let m = mode();
    // A ready-made deck's card text lives in its library file: bring it in first.
    if let Some(set) = s.as_ref().filter(|x| m != "list" && crate::library::key_of(x).is_some()) {
        if crate::library::is_missing(set) && crate::library::needs_text(set) {
            container.set_inner_html(&format!(
                r#"<div class="page fc-page"><header class="toolbar"><div class="tb-left"><button class="icon-btn" data-lib-back aria-label="Back" title="Back">{}</button><h1>{}</h1></div></header><p class="muted pad">This ready-made deck’s cards aren’t in this copy of Cadence. Your progress on it is kept.</p></div>"#,
                icon("back", 18),
                esc(set.s("title"))
            ));
            if let Some(b) = qi(container, "[data-lib-back]") {
                sc.on(&b, "click", |_| go("list", Some(None)));
            }
            return;
        }
        if crate::library::needs_text(set) {
            container.set_inner_html(&format!(r#"<div class="page fc-page"><header class="toolbar"><div class="tb-left"><h1>{}</h1></div></header><p class="muted pad" data-lib-loading>Loading the cards…</p></div>"#, esc(set.s("title"))));
            crate::library::fill(set, rerender);
            return;
        }
    }
    match (m.as_str(), &s) {
        ("edit", Some(s)) => render_edit(&sc, container, s),
        ("learn", Some(s)) if FC.with(|f| f.borrow().session.as_ref().is_some_and(|x| x.set_id == s.s("id"))) => render_learn(&sc, container, s),
        ("flip", Some(s)) if FC.with(|f| f.borrow().flip.is_some()) => render_flip(&sc, container, s),
        ("test", Some(s)) if FC.with(|f| f.borrow().test.as_ref().is_some_and(|x| x.set_id == s.s("id"))) => render_test(&sc, container, s),
        (m, Some(s)) if m != "list" => {
            FC.with(|f| f.borrow_mut().mode = "set".into());
            render_set(&sc, container, s);
        }
        _ => render_list(&sc, container),
    }
}

pub fn unmount() {
    clear_advance();
    cardsearch::unload();
    super::geo::unmount();
    // Leaving the editor: drop a set that never got any content, tidy the rest.
    if mode() == "edit" {
        if let Some(id) = set_id() {
            if drop_if_empty(&id) {
                FC.with(|f| {
                    let mut f = f.borrow_mut();
                    f.mode = "list".into();
                    f.set_id = None;
                });
            } else {
                tidy(&id);
                FC.with(|f| f.borrow_mut().mode = "set".into());
            }
        }
    }
    // A Learn session, flip-through or Test is kept so you can come back to it.
    ROOT.with(|r| *r.borrow_mut() = None);
}

/// The Learn session as JSON (for tests).
pub fn session_json(s: &Session) -> Value {
    let q = s.q.as_ref().map(|q| {
        json!({
            "cardId": q.card_id, "prompt": q.prompt, "promptImages": q.prompt_images, "answer": q.answer, "answerImages": q.answer_images,
            "answerKey": q.answer_key, "type": q.kind, "promptLabel": q.prompt_label, "answerLabel": q.answer_label, "review": q.review, "listen": q.listen,
            "options": q.options.iter().map(|o| json!({ "key": o.key, "text": o.text, "images": o.images })).collect::<Vec<_>>(),
        })
    });
    json!({
        "setId": s.set_id, "q": q, "answered": s.answered.is_some(), "grade": s.answered.as_ref().map(|a| a.grade), "tonePick": s.tone_pick, "revealed": s.revealed, "translation": s.translation, "queueLength": s.queue.len(), "queue": s.queue, "idx": s.idx, "summary": s.summary, "round": s.round, "practice": s.practice,
        "log": s.log.iter().map(|a| json!({ "cardId": a.card_id, "correct": a.correct, "graded": a.graded, "given": a.given })).collect::<Vec<_>>(),
    })
}

/// The Test as JSON (for tests).
pub fn test_json(t: &TestSession) -> Value {
    let q = t.q.as_ref().map(|q| {
        json!({
            "cardId": q.card_id, "prompt": q.prompt, "answer": q.answer, "answerKey": q.answer_key, "type": q.kind,
            "promptLabel": q.prompt_label, "answerLabel": q.answer_label,
            "options": q.options.iter().map(|o| json!({ "key": o.key, "text": o.text, "images": o.images })).collect::<Vec<_>>(),
        })
    });
    json!({
        "setId": t.set_id, "q": q, "picked": t.picked, "idx": t.idx, "total": t.order.len(), "order": t.order,
        "right": t.results.iter().filter(|r| r.correct).count(), "answered": t.results.len(), "streak": t.streak,
        "done": t.done, "missedOnly": t.missed_only,
        "results": t.results.iter().map(|r| json!({ "cardId": r.card_id, "correct": r.correct, "graded": r.graded, "given": r.given })).collect::<Vec<_>>(),
    })
}
