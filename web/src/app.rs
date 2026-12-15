//! App shell: navigation, title bar live pills, the tick loop, shortcuts and theme.

use crate::alarms::{self, timer_name};
use crate::dom::{self, qa, qi};
use crate::editor::{open_block_editor, EditorOpts};
use crate::images::referenced_image_ids;
use crate::js::{self, Dt};
use crate::jv::{js_str, J};
use crate::schedule::occurrences_overlapping;
use crate::store;
use crate::ui::{close_menus, toast, top_modal};
use crate::util::{color_var, date_key, esc, fmt_clock, fmt_time, icon, minutes_of, start_of_day};
use crate::views::{self, calendar, cards, goals, quotes, routine, settings, timers, today, todo, trackers};
use serde_json::json;
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::Element;

struct View {
    key: &'static str,
    label: &'static str,
    icon: &'static str,
}
const VIEWS: [View; 9] = [
    View { key: "today", label: "Today", icon: "today" },
    View { key: "todo", label: "To-do", icon: "todo" },
    View { key: "goals", label: "Goals", icon: "goal" },
    View { key: "cards", label: "Study", icon: "cards" },
    View { key: "calendar", label: "Calendar", icon: "calendar" },
    View { key: "routine", label: "Weekly routine", icon: "routine" },
    View { key: "trackers", label: "Trackers", icon: "trackers" },
    View { key: "timers", label: "Timers", icon: "timers" },
    View { key: "settings", label: "Settings", icon: "settings" },
];
const ORDER: [&str; 8] = ["today", "todo", "goals", "cards", "calendar", "routine", "trackers", "timers"];

thread_local! {
    static CURRENT: RefCell<Option<&'static str>> = const { RefCell::new(None) };
    static PILL_SIG: RefCell<String> = const { RefCell::new(String::new()) };
    static LAST_APPLIED: RefCell<String> = const { RefCell::new(String::new()) };
    static MEDIA: RefCell<Option<JsValue>> = const { RefCell::new(None) };
    static LAST_SECOND: Cell<f64> = const { Cell::new(0.0) };
    static LAST_DAY: RefCell<String> = const { RefCell::new(String::new()) };
    static LOOP: RefCell<Option<dom::Interval>> = const { RefCell::new(None) };
}

fn current() -> &'static str {
    CURRENT.with(|c| c.borrow().unwrap_or("today"))
}
fn view_el() -> Option<Element> {
    dom::by_id("view")
}

fn route_name() -> &'static str {
    let h = dom::win().location().hash().unwrap_or_default();
    let h = h.trim_start_matches('#');
    VIEWS.iter().find(|v| v.key == h).map(|v| v.key).unwrap_or("today")
}

fn render_mod(name: &str, el: &Element) {
    match name {
        "today" => today::render(el),
        "todo" => todo::render(el),
        "goals" => goals::render(el),
        "cards" => cards::render(el),
        "calendar" => calendar::render(el),
        "routine" => routine::render(el),
        "trackers" => trackers::render(el),
        "timers" => timers::render(el),
        _ => settings::render(el),
    }
}
fn unmount_mod(name: &str) {
    match name {
        "today" => today::unmount(),
        "todo" => todo::unmount(),
        "goals" => goals::unmount(),
        "cards" => cards::unmount(),
        "calendar" => calendar::unmount(),
        "routine" => routine::unmount(),
        "trackers" => trackers::unmount(),
        "timers" => timers::unmount(),
        _ => settings::unmount(),
    }
}
fn tick_mod(name: &str) -> bool {
    match name {
        "today" => today::tick(),
        "calendar" => calendar::tick(),
        "trackers" => trackers::tick(),
        "timers" => timers::tick(),
        _ => false,
    }
}

/// Re-render the current view, keeping typed text in [data-keep] inputs and the scroll position.
pub fn render_view() {
    let Some(el) = view_el() else { return };
    let active = dom::active_element();
    let mut kept: HashMap<String, String> = HashMap::new();
    let mut focused: Option<String> = None;
    for i in qa(&el, "[data-keep]") {
        let k = dom::data_s(&i, "keep");
        kept.insert(k.clone(), dom::val(&i));
        if active.as_ref() == Some(&i) {
            focused = Some(k);
        }
    }
    let scroll = dom::scroll_top(&el);
    render_mod(current(), &el);
    for i in qa(&el, "[data-keep]") {
        if let Some(v) = kept.get(&dom::data_s(&i, "keep")) {
            dom::set_val(&i, v);
        }
    }
    if let Some(f) = focused {
        if let Some(i) = qi(&el, &format!("[data-keep=\"{}\"]", dom::css_escape(&f))) {
            dom::focus(&i);
        }
    }
    dom::set_scroll_top(&el, scroll);
}

fn navigate() {
    let name = route_name();
    let prev = CURRENT.with(|c| *c.borrow());
    if let Some(p) = prev {
        if p != name {
            unmount_mod(p);
        }
    }
    let changed = prev != Some(name);
    CURRENT.with(|c| *c.borrow_mut() = Some(name));
    for a in dom::qa_doc(".nav-item") {
        dom::toggle(&a, "active", dom::data_s(&a, "view") == name);
    }
    close_menus();
    if changed {
        if let Some(v) = view_el() {
            dom::set_scroll_top(&v, 0.0);
        }
    }
    render_view();
}

fn build_shell() {
    let nav = |k: &str| {
        let v = VIEWS.iter().find(|v| v.key == k).unwrap();
        format!(r##"<a class="nav-item" href="#{k}" data-view="{k}">{}<span>{}</span></a>"##, icon(v.icon, 19), v.label)
    };
    if let Some(app) = dom::by_id("app") {
        app.set_inner_html(&format!(
            "\n    <div class=\"titlebar\">\n      <div class=\"brand\"><img src=\"../assets/icon.png\" alt=\"\" width=\"20\" height=\"20\"><span>Cadence</span></div>\n      <div class=\"live-pills\" data-pills></div>\n    </div>\n    <aside class=\"sidebar\">\n      <nav class=\"nav\">{}</nav>\n      <nav class=\"nav nav-bottom\">{}</nav>\n    </aside>\n    <main class=\"view\" id=\"view\"></main>\n    <div class=\"caption\" data-caption><button class=\"cap-btn\" data-cap=\"min\" title=\"Minimize\" aria-label=\"Minimize\">\u{E921}</button><button class=\"cap-btn\" data-cap=\"max\" title=\"Maximize\" aria-label=\"Maximize\">\u{E922}</button><button class=\"cap-btn cap-close\" data-cap=\"close\" title=\"Close\" aria-label=\"Close\">\u{E8BB}</button></div>",
            ORDER.iter().map(|k| nav(k)).collect::<String>(),
            nav("settings")
        ));
    }
    // Window controls: the title bar drags the window (double-click maximizes); the caption buttons sit at its right end.
    if let Some(tb) = dom::q(".titlebar") {
        dom::on_forever(&tb, "mousedown", false, |e| {
            let Some(m) = dom::mouse(&e) else { return };
            if m.button() != 0 {
                return;
            }
            if dom::closest(&e, "a, button, input, select, textarea, label").is_some() {
                return;
            }
            e.prevent_default();
            js::send(if m.detail() == 2 { "win_toggle_maximize" } else { "win_start_drag" }, json!({}));
        });
    }
    if let Some(cap) = dom::q("[data-caption]") {
        dom::on_forever(&cap, "click", false, |e| {
            let Some(b) = dom::closest(&e, "[data-cap]") else { return };
            let cmd = match dom::data_s(&b, "cap").as_str() {
                "min" => "win_minimize",
                "max" => "win_toggle_maximize",
                _ => "win_close",
            };
            js::send(cmd, json!({}));
        });
    }
    js::expose("__cadenceWindowState", |_| {
        wasm_bindgen_futures::spawn_local(async {
            let max = js::invoke("win_is_maximized", json!({})).await.ok().and_then(|v| v.as_bool()).unwrap_or(false);
            if let Some(b) = dom::q("[data-cap=\"max\"]") {
                dom::text(&b, if max { "\u{E923}" } else { "\u{E922}" });
                let label = if max { "Restore" } else { "Maximize" };
                let _ = b.set_attribute("title", label);
                let _ = b.set_attribute("aria-label", label);
            }
        });
        JsValue::UNDEFINED
    });
}

// ---------- title bar pills: running timers + the current block, always visible ----------
fn update_pills(now: f64) {
    let Some(bx) = dom::q("[data-pills]") else { return };
    let d = store::data();
    let mut ts: Vec<&serde_json::Value> = d.arr("timers").iter().filter(|t| t.s("state") != "ringing").collect();
    ts.sort_by(|a, b| {
        let pa = (a.s("state") == "paused") as i32 - (b.s("state") == "paused") as i32;
        if pa != 0 {
            return pa.cmp(&0);
        }
        let ea = a.g("endAt").as_f64().unwrap_or(f64::INFINITY);
        let eb = b.g("endAt").as_f64().unwrap_or(f64::INFINITY);
        let x = ea - eb;
        if x < 0.0 {
            std::cmp::Ordering::Less
        } else if x > 0.0 {
            std::cmp::Ordering::Greater
        } else {
            std::cmp::Ordering::Equal
        }
    });
    let cur: Vec<_> = occurrences_overlapping(&Dt::from_ms(now), 1).into_iter().filter(|o| o.start <= now && o.end > now).take(1).collect();
    let sig = format!(
        "{}|{}",
        ts.iter().map(|t| format!("{}{}", js_str(t.g("id")), js_str(t.g("state")))).collect::<Vec<_>>().join(","),
        cur.iter().map(|o| o.key.clone()).collect::<Vec<_>>().join(",")
    );
    let changed = PILL_SIG.with(|p| {
        let mut p = p.borrow_mut();
        if *p != sig {
            *p = sig;
            true
        } else {
            false
        }
    });
    if changed {
        let mut timer_pills: Vec<String> = ts
            .iter()
            .take(3)
            .map(|t| {
                let st = t.s("state");
                let name = esc(&timer_name(t));
                format!(
                    "<a class=\"pill-live {st}\" href=\"#timers\" data-pill-timer=\"{}\" title=\"{name}{}\">\n      {}<b data-pill-clock></b><span>{name}</span></a>",
                    t.s("id"),
                    if st == "running" { format!(" · ends {}", fmt_time(&Dt::from_ms(t.f("endAt")))) } else { " · paused".into() },
                    icon(if st == "paused" { "pause" } else { "timers" }, 14)
                )
            })
            .collect();
        if ts.len() > 3 {
            timer_pills.push(format!(r##"<a class="pill-live more" href="#timers">+{}</a>"##, ts.len() - 3));
        }
        let block_pills: Vec<String> = cur
            .iter()
            .map(|o| {
                format!(
                    "<a class=\"pill-live block\" href=\"#today\" style=\"--c:{}\" title=\"{} until {}\" data-pill-until=\"{}\">\n      <i></i><span>{}</span><b data-pill-clock></b></a>",
                    color_var(&o.color),
                    esc(&o.title),
                    fmt_time(&o.end_dt()),
                    js::num(o.end),
                    esc(&o.title)
                )
            })
            .collect();
        bx.set_inner_html(&block_pills.into_iter().chain(timer_pills).collect::<String>());
    }
    for p in qa(&bx, "[data-pill-timer]") {
        if let Some(t) = crate::jv::find(d.arr("timers"), &dom::data_s(&p, "pill-timer")) {
            if let Some(c) = qi(&p, "[data-pill-clock]") {
                let ms = if t.s("state") == "running" { t.f("endAt") - now } else { t.f("remaining") };
                dom::text(&c, &fmt_clock(ms));
            }
        }
    }
    for p in qa(&bx, "[data-pill-until]") {
        if let Some(c) = qi(&p, "[data-pill-clock]") {
            dom::text(&c, &format!("{} left", fmt_clock(js::plus(&dom::data_s(&p, "pill-until")) - now)));
        }
    }
}

// ---------- theme & settings sync ----------
fn media_dark() -> bool {
    MEDIA.with(|m| m.borrow().as_ref().map(|q| js::get(q, "matches").as_bool().unwrap_or(false))).unwrap_or(false)
}
fn apply_theme() {
    let t = store::setting("theme");
    let t = t.as_str().unwrap_or("");
    let v = if t == "system" {
        if media_dark() {
            "dark"
        } else {
            "light"
        }
    } else {
        t
    };
    if let Some(root) = dom::doc().document_element() {
        dom::set_data(&root, "theme", v);
    }
}
fn sync_settings() {
    let s = store::settings();
    apply_theme();
    let payload = json!({ "closeToTray": s.g("closeToTray"), "theme": s.g("theme"), "launchAtLogin": s.g("launchAtLogin") });
    let sig = payload.to_string();
    let changed = LAST_APPLIED.with(|l| {
        let mut l = l.borrow_mut();
        if *l != sig {
            *l = sig;
            true
        } else {
            false
        }
    });
    if changed {
        js::send("settings_apply", payload);
    }
}

// ---------- the mouse's back and forward buttons ----------
/// Left alone, the mouse's back button steps back through the browser history, which in Cadence is
/// the list of sidebar tabs visited. The user wants it to go back *within* the tab instead: close the
/// dialog, leave the Learn / Test / game, or go up from a deck to its folder and to the Study list.
/// So both side buttons are taken over; back does what Escape or the page's own back arrow does.
fn init_mouse_back() {
    // Button 3 is back, 4 is forward. Chromium navigates on the release unless it's cancelled.
    // (Not pointerdown: cancelling that would also swallow the mouseup this acts on.)
    for kind in ["mousedown", "mouseup", "auxclick"] {
        dom::on_forever(&dom::win(), kind, true, move |e| {
            let Some(m) = e.dyn_ref::<web_sys::MouseEvent>() else { return };
            if m.button() != 3 && m.button() != 4 {
                return;
            }
            e.prevent_default();
            e.stop_propagation();
            if kind == "mouseup" && m.button() == 3 {
                back_in_tab();
            }
            if kind == "mouseup" && m.button() == 4 {
                forward_in_tab();
            }
        });
    }
    // Every Back (the page's arrow, or the mouse) remembers the page it left, so Forward can return to it.
    dom::on_forever(&dom::doc(), "click", true, |e| {
        let Some(t) = dom::target(&e) else { return };
        if dom::closest(&e, "[data-back], [data-geo-back]").is_none() || top_modal().is_some() || t.closest("#view").ok().flatten().is_none() {
            return;
        }
        let tab = current();
        let Some(before) = page_place(tab) else { return };
        let scroll = view_el().map(|v| dom::scroll_top(&v)).unwrap_or(0.0);
        // The page's own handler runs after this one; look once it has.
        dom::later(0.0, move || {
            if current() != tab {
                return;
            }
            let Some(after) = page_place(tab) else { return };
            if after != before {
                FORWARD.with(|f| f.borrow_mut().push(Forward { tab, before, scroll, after }));
            }
        });
    });
}

/// A page left by going back, and the page Back went to (Forward only works from there).
struct Forward {
    tab: &'static str,
    before: String,
    scroll: f64,
    after: String,
}
thread_local! {
    static FORWARD: RefCell<Vec<Forward>> = const { RefCell::new(Vec::new()) };
}
/// Which page of a tab is showing, for tabs with pages inside them (Study, Trackers).
fn page_place(tab: &str) -> Option<String> {
    match tab {
        "cards" => views::cards::place(),
        "trackers" => views::trackers::place(),
        _ => None,
    }
}
/// The mouse's forward button: back to the page you last went back from, in the current tab, if you're
/// still where Back took you. (Going somewhere else in between drops it, as in a browser.)
pub fn forward_in_tab() {
    if top_modal().is_some() || dom::by_id("alarm-root").is_some_and(|a| dom::has_class(&a, "open")) {
        return;
    }
    let tab = current();
    let Some(now) = page_place(tab) else { return };
    let Some(f) = FORWARD.with(|f| {
        let mut f = f.borrow_mut();
        let i = f.iter().rposition(|x| x.tab == tab)?;
        let x = f.remove(i);
        if x.after != now {
            f.retain(|y| y.tab != tab);
            return None;
        }
        Some(x)
    }) else {
        return;
    };
    match tab {
        "cards" => views::cards::restore(&f.before),
        "trackers" => views::trackers::restore(&f.before),
        _ => return,
    }
    // Back where you were on the page (a reading may still be filling in, so set it again a moment later).
    let set = move || {
        if let Some(v) = view_el() {
            dom::set_scroll_top(&v, f.scroll);
        }
    };
    set.clone()();
    dom::later(150.0, set);
}
/// Go back one step inside the current tab (never to another tab).
pub fn back_in_tab() {
    if dom::by_id("alarm-root").is_some_and(|a| dom::has_class(&a, "open")) {
        return;
    }
    // Dialogs, Learn, Test, Flashcards and the geography games all go back on Escape, and say so by
    // cancelling the key.
    let init = web_sys::KeyboardEventInit::new();
    init.set_key("Escape");
    init.set_code("Escape");
    init.set_bubbles(true);
    init.set_cancelable(true);
    if let Ok(k) = web_sys::KeyboardEvent::new_with_keyboard_event_init_dict("keydown", &init) {
        if !dom::doc().dispatch_event(&k).unwrap_or(true) {
            return;
        }
    }
    // Otherwise the page's own back arrow (a tracker's history, a guide, a deck or folder).
    if let Some(v) = view_el() {
        if let Some(b) = dom::qa(&v, "[data-back]").into_iter().find(|b| b.client_width() > 0 || b.client_height() > 0) {
            dom::click(&b);
        }
    }
}

// ---------- keyboard ----------
fn typing(e: &web_sys::Event) -> bool {
    let Some(t) = dom::target(e) else { return false };
    let tag = dom::tag(&t);
    tag == "INPUT" || tag == "TEXTAREA" || tag == "SELECT" || t.dyn_ref::<web_sys::HtmlElement>().is_some_and(|h| h.is_content_editable())
}
fn init_keys() {
    dom::on_forever(&dom::doc(), "keydown", false, |e| {
        if top_modal().is_some() || dom::by_id("alarm-root").is_some_and(|a| dom::has_class(&a, "open")) {
            return;
        }
        let Some(k) = dom::kbd(&e) else { return };
        let key = k.key();
        if k.ctrl_key() && !k.shift_key() && !k.alt_key() && key.len() == 1 && ("1"..="8").contains(&key.as_str()) {
            e.prevent_default();
            views::go(&format!("#{}", ORDER[key.parse::<usize>().unwrap() - 1]));
            return;
        }
        if k.ctrl_key() && key == "," {
            e.prevent_default();
            views::go("#settings");
            return;
        }
        if typing(&e) {
            return;
        }
        if k.ctrl_key() && key.to_lowercase() == "z" {
            e.prevent_default();
            if store::can_undo() {
                store::undo();
                toast("Undone");
            }
            return;
        }
        if k.ctrl_key() || k.alt_key() || k.meta_key() {
            return;
        }
        let kl = key.to_lowercase();
        if kl == "n" && current() != "cards" {
            e.prevent_default();
            let d = Dt::now();
            let start = (23.0 * 60.0f64).min(((minutes_of(&d) + 1.0) / 30.0).ceil() * 30.0);
            open_block_editor(EditorOpts { date: Some(date_key(&d)), start: Some(start), end: Some((start + 60.0) % 1440.0), ..Default::default() });
            return;
        }
        if current() == "calendar" {
            let view = match kl.as_str() {
                "d" => Some("day"),
                "w" => Some("week"),
                "m" => Some("month"),
                "y" => Some("year"),
                _ => None,
            };
            if let Some(v) = view {
                calendar::set_view(v);
                render_view();
            } else if kl == "t" {
                calendar::set_anchor(start_of_day(&Dt::now()));
                render_view();
            } else if key == "ArrowLeft" || key == "ArrowRight" {
                calendar::step(if key == "ArrowLeft" { -1.0 } else { 1.0 });
                render_view();
            }
        }
    });
    // Forms never navigate; each form handles its own submit event.
    dom::on_forever(&dom::doc(), "submit", true, |e| e.prevent_default());
}

fn tick_loop() {
    let now = js::now();
    alarms::tick(now);
    let sec = (now / 1000.0).floor();
    if sec != LAST_SECOND.with(|l| l.get()) {
        LAST_SECOND.with(|l| l.set(sec));
        let day = date_key(&Dt::from_ms(now));
        let new_day = LAST_DAY.with(|l| {
            let mut l = l.borrow_mut();
            if *l != day {
                *l = day;
                true
            } else {
                false
            }
        });
        if new_day {
            render_view();
        }
        if tick_mod(current()) {
            render_view();
        }
        update_pills(now);
    }
}

// ---------- boot ----------
pub async fn boot() {
    store::load_store().await;
    crate::ui::init();
    crate::images::init();
    crate::colorpicker::init();
    alarms::init_handlers();
    cards::init();
    crate::speech::init();
    cards::ensure_library();
    init_keys();
    init_mouse_back();
    let mq = dom::win().match_media("(prefers-color-scheme: dark)").ok().flatten();
    if let Some(mq) = &mq {
        dom::on_forever(mq.unchecked_ref::<web_sys::EventTarget>(), "change", false, |_| apply_theme());
        MEDIA.with(|m| *m.borrow_mut() = Some(mq.clone().into()));
    }
    js::expose("__cadenceFlush", |_| {
        store::flush_and_quit();
        JsValue::UNDEFINED
    });
    crate::testing::expose();
    build_shell();
    sync_settings();
    alarms::init_alarms();
    store::on_change(|| {
        sync_settings();
        render_view();
        alarms::render_overlay(false);
        update_pills(js::now());
    });
    dom::on_forever(&dom::win(), "hashchange", false, |_| navigate());
    navigate();
    // Picture files nothing refers to any more (deleted items, replaced pictures) are removed at startup.
    let keep = referenced_image_ids(&store::data());
    wasm_bindgen_futures::spawn_local(async move {
        if let Err(e) = js::invoke("images_gc", json!({ "keep": keep })).await {
            js::log_err("picture cleanup skipped", &e);
        }
    });
    LAST_DAY.with(|l| *l.borrow_mut() = date_key(&Dt::now()));
    tick_loop();
    LOOP.with(|l| *l.borrow_mut() = Some(dom::interval(250.0, tick_loop)));
    dom::body().class_list().add_1("ready").ok();
    js::send("app_ready", json!({}));
    // Keep the maximize button's glyph right from the start.
    let f = js::get(&js_sys::global(), "__cadenceWindowState");
    if let Some(f) = f.dyn_ref::<js_sys::Function>() {
        let _ = f.call0(&JsValue::NULL);
    }
    let _ = quotes::quote_card_html; // linked from Today
    let _ = routine::days_label;
    let _ = timers::parse_duration;
}

pub fn fatal(msg: &str) {
    if let Some(app) = dom::by_id("app") {
        app.set_inner_html(&format!(r#"<div class="fatal"><h1>Cadence couldn’t start</h1><pre>{}</pre></div>"#, esc(msg)));
    }
}
