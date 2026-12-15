//! Trackers: custom buttons that log timestamps, stopwatches that time one or more intervals, and
//! trackers that log a number (weight, calories) or words.

use super::trackstats::{self as ts, Kind};
use crate::charts::{bar_chart, combo_chart, time_of_day_chart, Bar, Combo, LineSeries, Series, TodItem, YKind};
use crate::colorpicker::{open_color_picker, read_swatch, swatches};
use crate::dom::{self, field_val, qa, qi, Scope};
use crate::images::{bind_image_fields, has_images, image_field_html, images_busy, images_html, read_images};
use crate::js::{self, num, to_fixed, Dt};
use crate::jv::{find, js_str, n, s, truthy, JMut, J};
use crate::store::{self, new_id, UNDO};
use crate::ui::{self, confirm_delete, item, open_modal, pop_menu, toast, toast_action, toast_undo, Action, MenuItem, ModalOpts};
use crate::util::{
    add_days, color_var, date_key, esc, fmt_ago, fmt_date_opts, fmt_date_time, fmt_duration, fmt_elapsed, fmt_time, icon, minutes_of, pad, parse_local_date_time, start_of_day, to_local_date_time_value, DAY, MIN,
};
use serde_json::{json, Value};
use std::cell::{Cell, RefCell};
use std::rc::Rc;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::{Element, Event};

pub struct Trk {
    pub open_id: Option<String>,
    pub range: f64,
}
struct Ro {
    obs: web_sys::ResizeObserver,
    _cb: Closure<dyn FnMut()>,
}
thread_local! {
    pub static TRK: RefCell<Trk> = const { RefCell::new(Trk { open_id: None, range: 30.0 }) };
    static ROOT: RefCell<Option<Element>> = const { RefCell::new(None) };
    static RO: RefCell<Option<Ro>> = const { RefCell::new(None) };
    static CHART_SCOPE: RefCell<Scope> = RefCell::new(Scope::new());
}

fn tracker(id: &str) -> Option<Value> {
    find(store::data().arr("trackers"), id).cloned()
}
fn entries_of(id: &str) -> Vec<Value> {
    let mut v: Vec<Value> = store::data().arr("entries").iter().filter(|e| e.s("trackerId") == id).cloned().collect();
    v.sort_by(|a, b| (a.f("t") - b.f("t")).partial_cmp(&0.0).unwrap_or(std::cmp::Ordering::Equal));
    v
}
/// Phase colors: a single interval uses the tracker's color; several use the palette in fixed order.
pub fn phase_color(t: &Value, i: usize) -> String {
    if t.arr("phases").len() == 1 {
        return color_var(t.g("color"));
    }
    let pc = t.g("phaseColors").idx(i);
    if pc.is_null() {
        color_var(&json!(i))
    } else {
        color_var(pc)
    }
}
pub fn marks(e: &Value) -> Vec<f64> {
    e.arr("marks").iter().map(|x| x.as_f64().unwrap_or(f64::NAN)).collect()
}
pub fn phase_dur(e: &Value, i: usize) -> f64 {
    let m = marks(e);
    m.get(i + 1).copied().unwrap_or(f64::NAN) - m.get(i).copied().unwrap_or(f64::NAN)
}
pub fn total(e: &Value) -> f64 {
    let m = marks(e);
    m.last().copied().unwrap_or(f64::NAN) - m.first().copied().unwrap_or(f64::NAN)
}
pub fn phases(t: &Value) -> Vec<String> {
    t.arr("phases").iter().map(js_str).collect()
}
/// A number as typed: "182.4", "2,150", "1,234.5", "−3", or "0,5" with a decimal comma. None if it isn't one
/// (commas anywhere else, like "1,2,3", aren't guessed at).
pub fn parse_num(s: &str) -> Option<f64> {
    let c: String = s.trim().replace(['\u{2212}', '\u{2013}'], "-").chars().filter(|c| !c.is_whitespace()).collect();
    if c.is_empty() {
        return None;
    }
    let c = if c.contains(',') {
        let (int, frac) = match c.split_once('.') {
            Some((i, f)) => (i, Some(f)),
            None => (c.as_str(), None),
        };
        let parts: Vec<&str> = int.split(',').collect();
        let head = parts[0].trim_start_matches(['-', '+']);
        let thousands = !head.is_empty() && head.len() <= 3 && parts[1..].iter().all(|p| p.len() == 3);
        if thousands && frac.map_or(true, |f| !f.contains(',')) {
            c.replace(',', "")
        } else if frac.is_none() && parts.len() == 2 && !head.is_empty() && (1..=2).contains(&parts[1].len()) {
            format!("{}.{}", parts[0], parts[1])
        } else {
            return None;
        }
    } else {
        c
    };
    if !c.chars().any(|ch| ch.is_ascii_digit()) || c.chars().any(|ch| ch.is_ascii_alphabetic()) {
        return None;
    }
    c.parse::<f64>().ok().filter(|v| v.is_finite())
}

// ------------------------------------------------------------------ actions
/// Log a number (a weight, the calories in a meal), with an optional note.
pub fn log_value(id: &str, v: f64, note: &str) {
    let Some(t) = tracker(id) else { return };
    let now = js::now();
    let mut e = crate::obj! { "id" => new_id(), "trackerId" => id, "t" => n(now), "v" => n(v) };
    let note = note.trim();
    if !note.is_empty() {
        e.set("note", s(note));
    }
    store::commit_with(UNDO, move |d| d.arr_mut("entries").push(e));
    toast_undo(&format!("Logged {} to “{}”", ts::fmt_v(&t, v), js_str(t.g("name"))));
}
/// Log words (a mood, a meal, what you did).
pub fn log_text(id: &str, text: &str) {
    let Some(t) = tracker(id) else { return };
    let text = text.trim().to_string();
    if text.is_empty() {
        return;
    }
    let now = js::now();
    let e = crate::obj! { "id" => new_id(), "trackerId" => id, "t" => n(now), "text" => text.clone() };
    store::commit_with(UNDO, move |d| d.arr_mut("entries").push(e));
    toast_undo(&format!("Logged “{text}” to “{}”", js_str(t.g("name"))));
}
/// The Log form on a number or words tracker's card (Enter or the Log button).
pub fn handle_card_submit(e: &Event) -> bool {
    let Some(form) = dom::closest(e, "[data-vlog]") else { return false };
    e.prevent_default();
    let Some(card) = dom::el_closest(&form, "[data-tracker]") else { return true };
    let id = dom::data_s(&card, "tracker");
    let Some(t) = tracker(&id) else { return true };
    let bad = |input: &Element, msg: &str| {
        dom::add_class(input, "bad");
        dom::focus(input);
        let i = input.clone();
        dom::later(1500.0, move || dom::remove_class(&i, "bad"));
        toast(msg);
    };
    match ts::kind(&t) {
        Kind::Number => {
            let Some(input) = qi(&form, "[name=v]") else { return true };
            let Some(v) = parse_num(&dom::val(&input)) else {
                bad(&input, "Type a number, like 182.4");
                return true;
            };
            let note_el = qi(&form, "[name=note]");
            let note = note_el.as_ref().map(dom::val).unwrap_or_default();
            // Clear the boxes first so the redraw doesn't bring the old text back.
            dom::set_val(&input, "");
            if let Some(n) = &note_el {
                dom::set_val(n, "");
            }
            log_value(&id, v, &note);
        }
        Kind::Text => {
            let Some(input) = qi(&form, "[name=text]") else { return true };
            let text = dom::val(&input).trim().to_string();
            if text.is_empty() {
                bad(&input, "Type something to log");
                return true;
            }
            dom::set_val(&input, "");
            log_text(&id, &text);
        }
        _ => {}
    }
    true
}
pub fn log_tap(id: &str) {
    let Some(t) = tracker(id) else { return };
    let now = js::now();
    let e = crate::obj! { "id" => new_id(), "trackerId" => id, "t" => n(now) };
    store::commit_with(UNDO, move |d| d.arr_mut("entries").push(e));
    toast_undo(&format!("Logged “{}” at {}", js_str(t.g("name")), fmt_time(&Dt::from_ms(now))));
}
pub fn sw_action(id: &str, act: &str) {
    let Some(t) = tracker(id) else { return };
    let now = js::now();
    let id = id.to_string();
    match act {
        "start" => store::commit(move |d| {
            if let Some(x) = d.find_mut("trackers", &id) {
                x.set("running", json!({ "marks": [n(now)] }));
            }
        }),
        "next" => store::commit(move |d| {
            if let Some(x) = d.find_mut("trackers", &id) {
                if truthy(x.g("running")) {
                    x.gm("running").arr_mut("marks").push(n(now));
                }
            }
        }),
        "stop" => {
            let mut m = marks(t.g("running"));
            m.push(now);
            let mv: Vec<Value> = m.iter().map(|x| n(*x)).collect();
            let entry = crate::obj! { "id" => new_id(), "trackerId" => id.clone(), "t" => n(m[0]), "marks" => Value::Array(mv) };
            store::commit(move |d| {
                if let Some(x) = d.find_mut("trackers", &id) {
                    x.set("running", Value::Null);
                }
                d.arr_mut("entries").push(entry);
            });
            let ps = phases(&t);
            let parts: Vec<String> = ps.iter().enumerate().map(|(i, p)| format!("{}{}", if ps.len() > 1 { format!("{p} ") } else { String::new() }, fmt_duration(m.get(i + 1).copied().unwrap_or(f64::NAN) - m[i]))).collect();
            toast(&format!("Saved “{}”: {}", js_str(t.g("name")), parts.join(" · ")));
        }
        "cancel" => {
            let prev = t.g("running").clone();
            let i2 = id.clone();
            store::commit(move |d| {
                if let Some(x) = d.find_mut("trackers", &i2) {
                    x.set("running", Value::Null);
                }
            });
            toast_action("Stopwatch discarded", "Undo", move || {
                let (id, prev) = (id.clone(), prev.clone());
                store::commit(move |d| {
                    if let Some(x) = d.find_mut("trackers", &id) {
                        if !truthy(x.g("running")) {
                            x.set("running", prev);
                        }
                    }
                });
            });
        }
        _ => {}
    }
}

/// Handles clicks on tracker cards anywhere (Today page and Trackers page).
pub fn handle_card_click(e: &Event, on_open: Rc<dyn Fn(String)>) -> bool {
    let Some(card) = dom::closest(e, "[data-tracker]") else { return false };
    let id = dom::data_s(&card, "tracker");
    if dom::closest(e, "[data-log]").is_some() {
        log_tap(&id);
        return true;
    }
    if let Some(w) = dom::closest(e, "[data-word]") {
        log_text(&id, &dom::data_s(&w, "word"));
        return true;
    }
    // Typing in a card's Log box or pressing its button isn't a click on the card.
    if dom::closest(e, "[data-vlog]").is_some() {
        return false;
    }
    if let Some(sw) = dom::closest(e, "[data-sw]") {
        sw_action(&id, &dom::data_s(&sw, "sw"));
        return true;
    }
    if let Some(mb) = dom::closest(e, "[data-menu]") {
        let (a, b, c) = (id.clone(), id.clone(), id.clone());
        pop_menu(
            &mb,
            vec![
                item("View history & charts", "trackers", move || on_open(a.clone())),
                item("Edit tracker", "edit", move || open_tracker_editor(Some(b.clone()))),
                MenuItem::Sep,
                ui::danger("Delete tracker", "trash", move || delete_tracker(c.clone())),
            ],
        );
        return true;
    }
    if dom::closest(e, "[data-open]").is_some() {
        on_open(id);
        return true;
    }
    false
}

fn delete_tracker(id: String) {
    wasm_bindgen_futures::spawn_local(async move {
        let Some(t) = tracker(&id) else { return };
        let cnt = store::data().arr("entries").iter().filter(|e| e.s("trackerId") == id).count();
        let msg = if cnt > 0 { format!("This also deletes its {cnt} logged {}.", if cnt == 1 { "entry" } else { "entries" }) } else { "This tracker has no entries yet.".into() };
        if !confirm_delete(&format!("Delete “{}”?", js_str(t.g("name"))), &msg).await {
            return;
        }
        let i2 = id.clone();
        store::commit_with(UNDO, move |d| {
            d.arr_mut("trackers").retain(|x| x.s("id") != i2);
            d.arr_mut("entries").retain(|e| e.s("trackerId") != i2);
        });
        TRK.with(|t| {
            let mut t = t.borrow_mut();
            if t.open_id.as_deref() == Some(&id) {
                t.open_id = None;
            }
        });
        toast_undo(&format!("Deleted “{}”", js_str(t.g("name"))));
    });
}

// ------------------------------------------------------------------ cards
pub fn card_html(t: &Value, compact: bool) -> String {
    let now = js::now();
    let d = store::data();
    let tid = t.s("id");
    let ents: Vec<&Value> = d.arr("entries").iter().filter(|e| e.s("trackerId") == tid).collect();
    let today_start = start_of_day(&Dt::now()).ms();
    let mut last: Option<&Value> = None;
    for e in &ents {
        let lt = last.map(|m| m.g("t").as_f64().unwrap_or(f64::NAN)).unwrap_or(f64::NEG_INFINITY);
        if e.f("t") > lt {
            last = Some(e);
        }
    }
    let ps = phases(t);
    let running = truthy(t.g("running"));
    let (stat, control);
    let k = ts::kind(t);
    let ago = |lt: f64| {
        format!(
            r#"{}{} <span class="muted" data-ago="{}">({})</span>"#,
            fmt_time(&Dt::from_ms(lt)),
            if lt < today_start { format!(" · {}", fmt_date_opts(&Dt::from_ms(lt), json!({ "month": "short", "day": "numeric" }))) } else { String::new() },
            num(lt),
            fmt_ago(lt, now)
        )
    };
    if k == Kind::Number {
        let today: Vec<&Value> = ents.iter().copied().filter(|e| e.f("t") >= today_start).collect();
        let u = ts::unit(t);
        let first = if ts::sums(t) {
            let tv = if today.is_empty() { 0.0 } else { ts::day_value(t, k, &today) };
            let gl = match ts::goal(t) {
                Some(g) if ts::goal_at_least(t) => format!(r#" <span class="muted">· {}</span>"#, if tv >= g { "goal met".to_string() } else { format!("{} to go", esc(&ts::fmt_v(t, g - tv))) }),
                Some(g) => format!(r#" <span class="muted">· {}</span>"#, if tv <= g { format!("{} left", esc(&ts::fmt_v(t, g - tv))) } else { format!("{} over", esc(&ts::fmt_v(t, tv - g))) }),
                None => String::new(),
            };
            format!("<span><b>{}</b> today{gl}</span>", esc(&ts::fmt_v(t, tv)))
        } else {
            // A measurement: the latest, and how it changed since the one before.
            let mut vals: Vec<&&Value> = ents.iter().filter(|e| ts::val(e).is_finite()).collect();
            vals.sort_by(|a, b| a.f("t").partial_cmp(&b.f("t")).unwrap_or(std::cmp::Ordering::Equal));
            match vals.last() {
                Some(l) => format!(
                    "<span><b>{}</b>{}</span>",
                    esc(&ts::fmt_v(t, ts::val(l))),
                    if vals.len() > 1 { format!(r#" <span class="muted">· {} since the last one</span>"#, esc(&ts::fmt_signed(t, ts::val(l) - ts::val(vals[vals.len() - 2])))) } else { String::new() }
                ),
                None => r#"<span class="muted">Nothing logged yet</span>"#.into(),
            }
        };
        stat = format!(
            "{first}{}",
            match last {
                Some(l) if ts::sums(t) => format!("<span>Last {} · {}</span>", esc(&ts::fmt_v(t, ts::val(l))), ago(l.f("t"))),
                Some(l) => format!("<span>Logged {}</span>", ago(l.f("t"))),
                None if ts::sums(t) => r#"<span class="muted">Nothing logged yet</span>"#.into(),
                None => String::new(),
            }
        );
        let tid_ = tid.to_string();
        control = format!(
            r#"<form class="tlog" data-vlog autocomplete="off"><input type="text" inputmode="decimal" name="v" class="tlog-in" placeholder="{}" aria-label="{}" data-keep="tv-{tid_}">{}<button class="tbtn" type="submit">{}Log</button></form>"#,
            esc(if u.is_empty() { "Number" } else { &u }),
            esc(&format!("{}{}", js_str(t.g("name")), if u.is_empty() { String::new() } else { format!(" ({u})") })),
            if t.b("notes") { format!(r#"<input type="text" name="note" class="tlog-note" placeholder="Note (optional)" aria-label="Note" maxlength="200" data-keep="tn-{tid_}">"#) } else { String::new() },
            icon("plus", 16)
        );
    } else if k == Kind::Text {
        let today = ents.iter().filter(|e| e.f("t") >= today_start).count();
        stat = format!(
            "<span><b>{today}</b> today</span>{}",
            match last {
                Some(l) => format!("<span>Last “{}” · {}</span>", esc(&ts::word(l)), ago(l.f("t"))),
                None => r#"<span class="muted">Nothing logged yet</span>"#.into(),
            }
        );
        // Quick buttons for the words used most lately.
        let recent: Vec<&Value> = ents.iter().copied().filter(|e| e.f("t") >= now - 90.0 * DAY).collect();
        let words = ts::word_counts(&recent);
        let all_words = ts::word_counts(&ents);
        let tid_ = tid.to_string();
        control = format!(
            r#"<form class="tlog" data-vlog autocomplete="off"><input type="text" name="text" class="tlog-in" list="tw-{tid_}" placeholder="Type a word…" aria-label="{}" maxlength="80" data-keep="tt-{tid_}"><datalist id="tw-{tid_}">{}</datalist><button class="tbtn" type="submit">{}Log</button></form>{}"#,
            esc(&js_str(t.g("name"))),
            all_words.iter().take(200).map(|(w, _)| format!(r#"<option value="{}">"#, esc(w))).collect::<String>(),
            icon("plus", 16),
            if words.is_empty() {
                String::new()
            } else {
                format!(
                    r#"<div class="tchips">{}</div>"#,
                    words.iter().take(if compact { 3 } else { 5 }).map(|(w, _)| format!(r#"<button type="button" class="tchip" data-word="{0}" title="Log “{0}”">{0}</button>"#, esc(w))).collect::<String>()
                )
            }
        );
    } else if t.s("type") == "tap" {
        let today = ents.iter().filter(|e| e.f("t") >= today_start).count();
        stat = format!(
            "<span><b>{today}</b> today</span>{}",
            match last {
                Some(l) => {
                    let lt = l.f("t");
                    format!(
                        r#"<span>Last {}{} <span class="muted" data-ago="{}">({})</span></span>"#,
                        fmt_time(&Dt::from_ms(lt)),
                        if lt < today_start { format!(" · {}", fmt_date_opts(&Dt::from_ms(lt), json!({ "month": "short", "day": "numeric" }))) } else { String::new() },
                        num(lt),
                        fmt_ago(lt, now)
                    )
                }
                None => r#"<span class="muted">Nothing logged yet</span>"#.into(),
            }
        );
        control = format!(r#"<button class="tbtn" data-log>{}Log</button>"#, icon("plus", 18));
    } else if running {
        let m = marks(t.g("running"));
        let phase = m.len() - 1;
        let done: String = m
            .iter()
            .skip(1)
            .enumerate()
            .map(|(i, x)| format!(r#"<span class="sw-done"><i style="background:{}"></i>{} {}</span>"#, phase_color(t, i), esc(ps.get(i).map(|s| s.as_str()).unwrap_or("undefined")), fmt_duration(x - m[i])))
            .collect();
        let is_last = phase + 1 == ps.len();
        let lm = m[m.len() - 1];
        stat = format!(
            r#"<div class="sw-live"><span class="sw-phase"><i style="background:{}"></i>{}</span><span class="sw-clock" data-sw-since="{}">{}</span></div>{}"#,
            phase_color(t, phase),
            esc(ps.get(phase).map(|s| s.as_str()).unwrap_or("undefined")),
            num(lm),
            fmt_elapsed(now - lm),
            if done.is_empty() { String::new() } else { format!(r#"<div class="sw-dones">{done}</div>"#) }
        );
        control = format!(
            "<div class=\"tbtn-row\">\n      <button class=\"tbtn running\" data-sw=\"{}\">{}</button>\n      <button class=\"icon-btn\" data-sw=\"cancel\" title=\"Discard this session\" aria-label=\"Discard\">{}</button></div>",
            if is_last { "stop" } else { "next" },
            if is_last { format!("{}Stop", icon("stop", 16)) } else { format!("{}Start {}", icon("play", 16), esc(ps.get(phase + 1).map(|s| s.as_str()).unwrap_or("undefined"))) },
            icon("close", 16)
        );
    } else {
        stat = match last {
            Some(l) => format!(
                r#"<span>Last: {}</span><span class="muted">{}</span>"#,
                ps.iter().enumerate().map(|(i, p)| format!("{}<b>{}</b>", if ps.len() > 1 { format!("{} ", esc(p)) } else { String::new() }, fmt_duration(phase_dur(l, i)))).collect::<Vec<_>>().join(" · "),
                fmt_ago(marks(l).last().copied().unwrap_or(f64::NAN), now)
            ),
            None => r#"<span class="muted">No sessions yet</span>"#.into(),
        };
        control = format!(r#"<button class="tbtn" data-sw="start">{}Start{}</button>"#, icon("play", 16), if ps.len() > 1 { format!(" {}", esc(&ps[0])) } else { String::new() });
    }
    let hi = has_images(t.g("images"));
    let first: Value = Value::Array(t.arr("images").iter().take(1).cloned().collect());
    let (kind_title, kind_icon) = match k {
        Kind::Tap => ("Tap to log", "tap"),
        Kind::Stopwatch => ("Stopwatch", "stopwatch"),
        Kind::Number => ("Number", "trackers"),
        Kind::Text => ("Words", "edit"),
    };
    format!(
        "<div class=\"tcard {} {}\" data-tracker=\"{tid}\" style=\"--c:{}\">\n    <div class=\"tcard-head\">\n      {}\n      <button class=\"tcard-name\" data-open title=\"View history & charts\">{}{}</button>\n      <span class=\"tcard-kind\" title=\"{}\">{}</span>\n      <button class=\"icon-btn sm\" data-menu aria-label=\"More\">{}</button>\n    </div>\n    <div class=\"tcard-stat\">{stat}</div>\n    {control}\n  </div>",
        if running { "is-running" } else { "" },
        if compact { "compact" } else { "" },
        color_var(t.g("color")),
        if hi { images_html(&first, "tcard-img", true, false) } else { String::new() },
        if hi { "" } else { r#"<span class="tdot"></span>"# },
        esc(&js_str(t.g("name"))),
        kind_title,
        icon(kind_icon, 15),
        icon("more", 16)
    )
}

/// Live-update running stopwatches and "x min ago" labels without re-rendering.
pub fn tick_cards(scope: Option<&Element>) {
    let Some(scope) = scope else { return };
    let now = js::now();
    for el in qa(scope, "[data-sw-since]") {
        dom::text(&el, &fmt_elapsed(now - js::plus(&dom::data_s(&el, "sw-since"))));
    }
    for el in qa(scope, "[data-ago]") {
        dom::text(&el, &format!("({})", fmt_ago(js::plus(&dom::data_s(&el, "ago")), now)));
    }
}

// ------------------------------------------------------------------ tracker editor
struct EdState {
    kind: String,
    phases: Vec<String>,
    pcolors: Vec<Value>,
}

fn first_unused(used: &[Value]) -> Value {
    (0..8).find(|c| !used.iter().any(|u| u.as_f64() == Some(*c as f64))).map(|c| json!(c)).unwrap_or(json!(0))
}

pub fn open_tracker_editor(id: Option<String>) {
    let t = id.as_deref().and_then(tracker);
    let tv = t.clone().unwrap_or(Value::Null);
    let has_entries = t.is_some() && store::data().arr("entries").iter().any(|e| Some(e.s("trackerId")) == id.as_deref());
    let kind = if truthy(tv.g("type")) { js_str(tv.g("type")) } else { "tap".into() };
    let ph: Vec<String> = if t.is_some() { phases(&tv) } else { vec!["Duration".into()] };
    // Each interval's chart color (palette index or "#rrggbb"); defaults follow the palette order.
    let pcolors: Vec<Value> = (0..ph.len()).map(|i| { let c = tv.g("phaseColors").idx(i); if c.is_null() { json!(i) } else { c.clone() } }).collect();
    let used: Vec<Value> = store::data().arr("trackers").iter().map(|x| x.g("color").clone()).collect();
    let color = if tv.g("color").is_null() { first_unused(&used) } else { tv.g("color").clone() };
    let st = Rc::new(RefCell::new(EdState { kind: kind.clone(), phases: ph, pcolors }));
    let dis = |k: &str| if has_entries && kind != k { "disabled" } else { "" };
    // The exact number, so saving without a change keeps it as it was.
    let goal_v = tv.of("goal").filter(|g| g.is_finite()).map(num).unwrap_or_default();
    let number_fields = format!(
        r#"<div data-number-field>
        <div class="field-row">
          <label class="field"><span>Unit <em class="muted">(optional)</em></span><input type="text" name="unit" maxlength="12" placeholder="e.g. lb, kcal, km" value="{}"></label>
          <label class="field"><span>Each day</span><select name="agg"><option value="sum" {}>Add up the entries</option><option value="avg" {}>Average the entries</option></select></label>
        </div>
        <small class="hint tlog-hint">Add up for things like calories, steps or money; average for measurements like weight.</small>
        <div class="field"><span>Goal <em class="muted">(optional)</em></span><div class="goal-row"><select name="goalDir" aria-label="Goal type"><option value="max" {}>At most</option><option value="min" {}>At least</option></select><input type="text" inputmode="decimal" name="goal" placeholder="e.g. 2000" value="{}" aria-label="Goal"></div><small class="hint">Drawn as a line on the charts. A daily goal for totals (calories ≤ 2000), a target for measurements (weight ≤ 170).</small></div>
        <label class="check"><input type="checkbox" name="notes" {}><span>Ask for a note with each entry, like what you ate</span></label>
      </div>"#,
        esc(tv.s("unit")),
        if tv.s("agg") != "avg" { "selected" } else { "" },
        if tv.s("agg") == "avg" { "selected" } else { "" },
        if tv.s("goalDir") != "min" { "selected" } else { "" },
        if tv.s("goalDir") == "min" { "selected" } else { "" },
        esc(&goal_v),
        if tv.b("notes") { "checked" } else { "" }
    );
    let body = format!(
        "\n    <form class=\"form\" autocomplete=\"off\">\n      <label class=\"field\"><span>Name</span><input type=\"text\" name=\"name\" maxlength=\"60\" placeholder=\"e.g. Went to the bathroom, Weight, Calories, Mood\" value=\"{}\" autofocus></label>\n      <div class=\"field\">\n        <span>Type</span>\n        <div class=\"type-cards\">\n          <button type=\"button\" class=\"type-card\" data-type=\"tap\" {}>{}<b>Tap to log</b><small>Each press records the time</small></button>\n          <button type=\"button\" class=\"type-card\" data-type=\"stopwatch\" {}>{}<b>Stopwatch</b><small>Times one or more intervals</small></button>\n          <button type=\"button\" class=\"type-card\" data-type=\"number\" {}>{}<b>Number</b><small>Log a number, like weight or calories</small></button>\n          <button type=\"button\" class=\"type-card\" data-type=\"text\" {}>{}<b>Words</b><small>Log a word or a few, like a mood</small></button>\n        </div>\n        {}\n      </div>\n      {number_fields}\n      <div class=\"field\" data-phases-field>\n        <span>Intervals</span>\n        <div class=\"phase-list\" data-phases></div>\n        <button type=\"button\" class=\"link\" data-add-phase>{}Add interval</button>\n        <small class=\"hint\">Two intervals = press Start, press again when the second part begins, then Stop. Charts show each interval.</small>\n      </div>\n      {}\n      <div class=\"field\"><span>Color</span>{}</div>\n      <div class=\"form-error\" data-err></div>\n    </form>",
        esc(&if truthy(tv.g("name")) { js_str(tv.g("name")) } else { String::new() }),
        dis("tap"),
        icon("tap", 22),
        dis("stopwatch"),
        icon("stopwatch", 22),
        dis("number"),
        icon("trackers", 22),
        dis("text"),
        icon("edit", 22),
        if has_entries { r#"<small class="hint">The type can’t change once entries are logged.</small>"# } else { "" },
        icon("plus", 14),
        image_field_html("images", if truthy(tv.g("images")) { tv.g("images") } else { &Value::Null }, 1, "Picture"),
        swatches("color", &color)
    );
    let save = {
        let (st, t, id) = (st.clone(), t.clone(), id.clone());
        move |m: &ui::Modal| -> bool {
            let el = m.el();
            let err = |msg: &str| {
                if let Some(e) = qi(&el, "[data-err]") {
                    dom::text(&e, msg);
                }
                false
            };
            let name = field_val(&el, "name").trim().to_string();
            if name.is_empty() {
                return err("Give the tracker a name.");
            }
            if images_busy(&el) {
                return err("One moment, the picture is still being added.");
            }
            let images = read_images(&el, "images");
            let s_ = st.borrow();
            let clean_phases: Vec<String> = if s_.kind == "stopwatch" {
                s_.phases.iter().enumerate().map(|(i, p)| { let p = p.trim(); if p.is_empty() { format!("Interval {}", i + 1) } else { p.to_string() } }).collect()
            } else {
                vec!["Duration".into()]
            };
            let c = read_swatch(&el, "color", json!(0));
            let clean_colors: Vec<Value> = (0..clean_phases.len()).map(|i| s_.pcolors.get(i).cloned().filter(|v| !v.is_null()).unwrap_or(json!(i))).collect();
            let kind = s_.kind.clone();
            drop(s_);
            // A number tracker's unit, how a day adds up, its goal, and whether it asks for a note.
            let mut num_fields: Vec<(&str, Value)> = vec![];
            if kind == "number" {
                let goal_raw = field_val(&el, "goal");
                let goal = if goal_raw.trim().is_empty() {
                    Value::Null
                } else {
                    match parse_num(&goal_raw) {
                        Some(g) => n(g),
                        None => return err("The goal must be a number, like 2000."),
                    }
                };
                num_fields = vec![
                    ("unit", s(field_val(&el, "unit").trim())),
                    ("agg", s(if field_val(&el, "agg") == "avg" { "avg" } else { "sum" })),
                    ("goal", goal),
                    ("goalDir", s(if field_val(&el, "goalDir") == "min" { "min" } else { "max" })),
                    ("notes", Value::Bool(dom::field(&el, "notes").is_some_and(|c| dom::checked(&c)))),
                ];
            }
            let cp: Vec<Value> = clean_phases.iter().map(|p| s(p.as_str())).collect();
            match &t {
                Some(_) => {
                    let id = id.clone().unwrap_or_default();
                    store::commit(move |d| {
                        let Some(x) = d.find_mut("trackers", &id) else { return };
                        x.set("name", s(name));
                        x.set("color", c);
                        x.set("images", images);
                        x.set("phaseColors", Value::Array(clean_colors));
                        for (k, v) in num_fields {
                            x.set(k, v);
                        }
                        if !has_entries {
                            x.set("type", s(kind));
                            x.set("phases", Value::Array(cp));
                            x.set("running", Value::Null);
                        } else {
                            let old: Vec<Value> = x.arr("phases").to_vec();
                            let merged: Vec<Value> = old.iter().enumerate().map(|(i, p)| cp.get(i).filter(|v| truthy(v)).cloned().unwrap_or_else(|| p.clone())).collect();
                            x.set("phases", Value::Array(merged));
                        }
                    });
                }
                None => {
                    let mut item = crate::obj! {
                        "id" => new_id(), "name" => name.clone(), "type" => kind, "phases" => Value::Array(cp), "phaseColors" => Value::Array(clean_colors),
                        "color" => c, "images" => images, "running" => Value::Null, "createdAt" => n(js::now()),
                    };
                    for (k, v) in num_fields {
                        item.set(k, v);
                    }
                    store::commit(move |d| d.arr_mut("trackers").push(item));
                    toast(&format!("Created “{name}”"));
                }
            }
            m.close_null();
            true
        }
    };
    let st2 = st.clone();
    open_modal(
        ModalOpts {
            title: if t.is_some() { "Edit tracker" } else { "New tracker" }.into(),
            body,
            width: 480,
            actions: vec![Action::new("Cancel", "ghost"), Action::new(if t.is_some() { "Save" } else { "Create" }, "primary").click(move |m| !save(m))],
            ..Default::default()
        },
        move |el, m| {
            bind_image_fields(&m.0.scope, el);
            let list = qi(el, "[data-phases]").unwrap();
            let draw_phases = {
                let (st, list, el) = (st2.clone(), list.clone(), el.clone());
                Rc::new(move || {
                    let s_ = st.borrow();
                    let np = s_.phases.len();
                    list.set_inner_html(
                        &s_.phases
                            .iter()
                            .enumerate()
                            .map(|(i, p)| {
                                format!(
                                    "<div class=\"phase-row\">{}\n          <input type=\"text\" data-phase=\"{i}\" maxlength=\"30\" value=\"{}\" placeholder=\"Interval {}\">\n          {}</div>",
                                    if np == 1 {
                                        r#"<i style="background:var(--text-3)"></i>"#.to_string()
                                    } else {
                                        format!(
                                            r#"<button type="button" class="phase-dot" data-phase-color="{i}" style="background:{}" title="Change color" aria-label="Change color of interval {}"></button>"#,
                                            color_var(s_.pcolors.get(i).unwrap_or(&Value::Null)),
                                            i + 1
                                        )
                                    },
                                    esc(p),
                                    i + 1,
                                    if np > 1 && !has_entries { format!(r#"<button type="button" class="icon-btn sm" data-rm="{i}" aria-label="Remove">{}</button>"#, icon("close", 14)) } else { String::new() }
                                )
                            })
                            .collect::<String>(),
                    );
                    if let Some(b) = qi(&el, "[data-add-phase]") {
                        dom::set_hidden(&b, np >= 4 || has_entries);
                    }
                })
            };
            let sync = {
                let (st, el) = (st2.clone(), el.clone());
                Rc::new(move || {
                    let k = st.borrow().kind.clone();
                    for b in qa(&el, "[data-type]") {
                        dom::toggle(&b, "on", dom::data_s(&b, "type") == k);
                    }
                    if let Some(f) = qi(&el, "[data-phases-field]") {
                        dom::set_hidden(&f, k != "stopwatch");
                    }
                    if let Some(f) = qi(&el, "[data-number-field]") {
                        dom::set_hidden(&f, k != "number");
                    }
                })
            };
            for b in qa(el, "[data-type]") {
                let (st, sync, b2) = (st2.clone(), sync.clone(), b.clone());
                m.on(&b, "click", move |_| {
                    st.borrow_mut().kind = dom::data_s(&b2, "type");
                    sync();
                });
            }
            {
                let st = st2.clone();
                m.on(&list, "input", move |e| {
                    let Some(t) = dom::target(&e) else { return };
                    if let Some(i) = dom::data(&t, "phase") {
                        let i = js::plus(&i) as usize;
                        let v = dom::val(&t);
                        if let Some(p) = st.borrow_mut().phases.get_mut(i) {
                            *p = v;
                        }
                    }
                });
            }
            {
                let (st, dp) = (st2.clone(), draw_phases.clone());
                m.on(&list, "click", move |e| {
                    if let Some(rm) = dom::closest(&e, "[data-rm]") {
                        let i = js::plus(&dom::data_s(&rm, "rm")) as usize;
                        {
                            let mut s_ = st.borrow_mut();
                            if i < s_.phases.len() {
                                s_.phases.remove(i);
                            }
                            if i < s_.pcolors.len() {
                                s_.pcolors.remove(i);
                            }
                        }
                        dp();
                        return;
                    }
                    if let Some(dot) = dom::closest(&e, "[data-phase-color]") {
                        let i = js::plus(&dom::data_s(&dot, "phase-color")) as usize;
                        let cur = st.borrow().pcolors.get(i).cloned().unwrap_or(Value::Null);
                        let (st, dot2) = (st.clone(), dot.clone());
                        open_color_picker(
                            &dot,
                            &cur,
                            Rc::new(move |c: Value| {
                                dom::style(&dot2, "background", &color_var(&c));
                                if let Some(p) = st.borrow_mut().pcolors.get_mut(i) {
                                    *p = c;
                                }
                            }),
                        );
                    }
                });
            }
            if let Some(add) = qi(el, "[data-add-phase]") {
                let (st, dp, el2) = (st2.clone(), draw_phases.clone(), el.clone());
                m.on(&add, "click", move |_| {
                    {
                        let mut s_ = st.borrow_mut();
                        if s_.phases.len() == 1 && s_.phases[0] == "Duration" {
                            s_.phases = vec!["Part 1".into(), "Part 2".into()];
                            let c0 = s_.pcolors.first().cloned().filter(|v| !v.is_null()).unwrap_or(json!(0));
                            s_.pcolors = vec![c0, json!(1)];
                        } else {
                            let next = format!("Part {}", s_.phases.len() + 1);
                            s_.phases.push(next);
                            let c = (0..8).find(|c| !s_.pcolors.iter().any(|p| p.as_f64() == Some(*c as f64))).map(|c| json!(c)).unwrap_or(json!(0));
                            s_.pcolors.push(c);
                        }
                    }
                    dp();
                    let inputs = qa(&el2, "[data-phase]");
                    if let Some(last) = inputs.last() {
                        dom::focus(last);
                        let _ = js::call(last.as_ref(), "select", &[]);
                    }
                });
            }
            draw_phases();
            sync();
        },
    );
}

// ------------------------------------------------------------------ entry editor
fn open_entry_editor(t: &Value, entry: Option<Value>) {
    let now = js::now();
    let is_sw = t.s("type") == "stopwatch";
    let ps = phases(t);
    let mk: Vec<f64> = match &entry {
        Some(e) => {
            if is_sw {
                marks(e)
            } else {
                vec![e.f("t")]
            }
        }
        None => {
            if is_sw {
                let np = ps.len() as f64;
                let mut v: Vec<f64> = (0..ps.len()).map(|i| now - (np - i as f64) * 5.0 * MIN).collect();
                v.push(now);
                v
            } else {
                vec![now]
            }
        }
    };
    let labels: Vec<String> = if is_sw {
        (0..mk.len())
            .map(|i| {
                if ps.len() == 1 {
                    if i == 0 {
                        "Started".into()
                    } else {
                        "Ended".into()
                    }
                } else if i < ps.len() {
                    format!("{} started", ps[i])
                } else {
                    "Ended".into()
                }
            })
            .collect()
    } else {
        vec!["When".into()]
    };
    let k = ts::kind(t);
    let ev = entry.as_ref().map(|e| ts::val(e)).filter(|v| v.is_finite()).map(num).unwrap_or_default();
    let note = entry.as_ref().map(|e| e.s("note").to_string()).unwrap_or_default();
    let extra = match k {
        Kind::Number => {
            let u = ts::unit(t);
            format!(
                r#"<label class="field"><span>{}</span><input type="text" inputmode="decimal" data-val value="{}" placeholder="{}" autofocus></label>{}"#,
                esc(&if u.is_empty() { "Value".to_string() } else { format!("Value ({u})") }),
                esc(&ev),
                esc(if u.is_empty() { "e.g. 182.4" } else { &u }),
                if t.b("notes") || !note.is_empty() { format!(r#"<label class="field"><span>Note <em class="muted">(optional)</em></span><input type="text" data-note maxlength="200" value="{}"></label>"#, esc(&note)) } else { String::new() }
            )
        }
        Kind::Text => format!(
            r#"<label class="field"><span>Words</span><input type="text" data-text maxlength="80" value="{}" placeholder="e.g. happy" autofocus></label>"#,
            esc(&entry.as_ref().map(|e| ts::word(e)).unwrap_or_default())
        ),
        _ => String::new(),
    };
    let body = format!(
        "<form class=\"form\">\n    {extra}{}\n    <div class=\"form-error\" data-err></div></form>",
        mk.iter()
            .enumerate()
            .map(|(i, m)| format!(
                r#"<label class="field"><span>{}</span><input type="datetime-local" step="1" data-mark="{i}" value="{}" required></label>"#,
                esc(labels.get(i).map(|s| s.as_str()).unwrap_or("undefined")),
                to_local_date_time_value(*m)
            ))
            .collect::<String>()
    );
    let mut actions = vec![];
    if let Some(e) = &entry {
        let eid = e.s("id").to_string();
        actions.push(Action::new("Delete", "danger-ghost").icon("trash").left().click(move |m| {
            m.close_null();
            delete_entry(&eid);
            true
        }));
    }
    actions.push(Action::new("Cancel", "ghost"));
    let tid = t.s("id").to_string();
    let eid = entry.as_ref().map(|e| e.s("id").to_string());
    actions.push(Action::new(if entry.is_some() { "Save" } else { "Add" }, "primary").click(move |m| {
        let el = m.el();
        let err = |msg: &str| {
            if let Some(e) = qi(&el, "[data-err]") {
                dom::text(&e, msg);
            }
            true
        };
        let vals: Vec<Option<f64>> = qa(&el, "[data-mark]").iter().map(|i| parse_local_date_time(&dom::val(i)).filter(|v| !v.is_nan())).collect();
        if vals.iter().any(|v| v.is_none()) {
            return err("Fill in every time.");
        }
        let vals: Vec<f64> = vals.into_iter().flatten().collect();
        for i in 1..vals.len() {
            if vals[i] < vals[i - 1] {
                return err(&format!("“{}” must be after “{}”.", labels[i], labels[i - 1]));
            }
        }
        // What a number or words entry holds.
        let mut fields: Vec<(&str, Value)> = vec![];
        match k {
            Kind::Number => {
                let Some(v) = qi(&el, "[data-val]").and_then(|i| parse_num(&dom::val(&i))) else { return err("Type a number, like 182.4.") };
                fields.push(("v", n(v)));
                if let Some(ni) = qi(&el, "[data-note]") {
                    let nt = dom::val(&ni).trim().to_string();
                    fields.push(("note", if nt.is_empty() { Value::Null } else { s(nt) }));
                }
            }
            Kind::Text => {
                let tx = qi(&el, "[data-text]").map(|i| dom::val(&i).trim().to_string()).unwrap_or_default();
                if tx.is_empty() {
                    return err("Type something.");
                }
                fields.push(("text", s(tx)));
            }
            _ => {}
        }
        let (tid, eid) = (tid.clone(), eid.clone());
        let jv: Vec<Value> = vals.iter().map(|v| n(*v)).collect();
        store::commit_with(UNDO, move |d| match &eid {
            Some(eid) => {
                if let Some(x) = d.find_mut("entries", eid) {
                    x.set("t", jv[0].clone());
                    if is_sw {
                        x.set("marks", Value::Array(jv));
                    }
                    for (k, v) in fields {
                        if v.is_null() {
                            x.del(k);
                        } else {
                            x.set(k, v);
                        }
                    }
                }
            }
            None => {
                let mut e = if is_sw {
                    crate::obj! { "id" => new_id(), "trackerId" => tid, "t" => jv[0].clone(), "marks" => Value::Array(jv) }
                } else {
                    crate::obj! { "id" => new_id(), "trackerId" => tid, "t" => jv[0].clone() }
                };
                for (k, v) in fields {
                    if !v.is_null() {
                        e.set(k, v);
                    }
                }
                d.arr_mut("entries").push(e);
            }
        });
        m.close_null();
        true
    }));
    open_modal(
        ModalOpts {
            title: if entry.is_some() { "Edit entry".to_string() } else { format!("Add “{}” entry", js_str(t.g("name"))) },
            body,
            width: 400,
            actions,
            ..Default::default()
        },
        |_, _| {},
    );
}
fn delete_entry(id: &str) {
    let id = id.to_string();
    store::commit_with(UNDO, move |d| d.arr_mut("entries").retain(|e| e.s("id") != id));
    toast_undo("Entry deleted");
}

// ------------------------------------------------------------------ page
fn disconnect_ro() {
    if let Some(r) = RO.with(|r| r.borrow_mut().take()) {
        r.obs.disconnect();
    }
}
fn rerender() {
    if let Some(r) = ROOT.with(|r| r.borrow().clone()) {
        render(&r);
    }
}
/// The Trackers page showing, for the mouse's forward button: "" for the list, else the open tracker.
pub fn place() -> Option<String> {
    Some(TRK.with(|t| t.borrow().open_id.clone()).unwrap_or_default())
}
/// Opens a page that `place` gave.
pub fn restore(p: &str) {
    TRK.with(|t| t.borrow_mut().open_id = (!p.is_empty()).then(|| p.to_string()));
    rerender();
}
fn open_detail(id: String) {
    TRK.with(|t| t.borrow_mut().open_id = Some(id));
    rerender();
}

pub fn render(container: &Element) {
    let sc = super::fresh_scope();
    ROOT.with(|r| *r.borrow_mut() = Some(container.clone()));
    disconnect_ro();
    let open = TRK.with(|t| t.borrow().open_id.clone());
    if let Some(t) = open.as_deref().and_then(tracker) {
        render_detail(&sc, container, &t);
        return;
    }
    TRK.with(|t| t.borrow_mut().open_id = None);
    let d = store::data();
    let ts = d.arr("trackers");
    container.set_inner_html(&format!(
        "\n    <div class=\"page trackers-page\">\n      <header class=\"toolbar\">\n        <div class=\"tb-left\"><div><h1>Trackers</h1><p class=\"sub\">Press a button to record when something happens, or time it with a stopwatch.</p></div></div>\n        <div class=\"tb-right\"><button class=\"btn primary\" data-new>{}New tracker</button></div>\n      </header>\n      {}\n    </div>",
        icon("plus", 16),
        if ts.is_empty() {
            format!(
                "<div class=\"card empty-state big\">\n          <div class=\"empty-icon\">{}</div>\n          <p><strong>Track anything with one press</strong></p>\n          <p class=\"muted\">Make a button like “Went to the bathroom” or “Drank water”, or a stopwatch like “Commute” that times its parts.</p>\n          <button class=\"btn primary\" data-new>{}Create your first tracker</button>\n        </div>",
                icon("trackers", 30),
                icon("plus", 16)
            )
        } else {
            format!(r#"<div class="tgrid">{}</div>"#, ts.iter().map(|t| card_html(t, false)).collect::<String>())
        }
    ));
    for b in qa(container, "[data-new]") {
        sc.on(&b, "click", |_| open_tracker_editor(None));
    }
    if let Some(p) = qi(container, ".page") {
        sc.on(&p, "click", |e| {
            handle_card_click(&e, Rc::new(open_detail));
        });
        sc.on(&p, "submit", |e| {
            handle_card_submit(&e);
        });
    }
}

pub fn tick() -> bool {
    let r = ROOT.with(|r| r.borrow().clone());
    tick_cards(r.as_ref());
    false
}

pub fn unmount() {
    disconnect_ro();
    ROOT.with(|r| *r.borrow_mut() = None);
    TRK.with(|t| t.borrow_mut().open_id = None); // the sidebar link always lands on the tracker list
}

const RANGES: [(f64, &str); 4] = [(7.0, "7 days"), (30.0, "30 days"), (90.0, "90 days"), (365.0, "1 year")];

fn render_detail(sc: &Scope, container: &Element, t: &Value) {
    let ents = entries_of(t.s("id"));
    let today = start_of_day(&Dt::now());
    let range = TRK.with(|x| x.borrow().range);
    let from = add_days(&today, -(range - 1.0));
    let in_range: Vec<Value> = ents.iter().filter(|e| e.f("t") >= from.ms()).cloned().collect();
    let is_sw = t.s("type") == "stopwatch";
    let n_days = range;
    let ps = phases(t);

    let k = ts::kind(t);
    let range_label = RANGES.iter().find(|r| r.0 == range).map(|r| r.1).unwrap_or("30 days");
    let mut tiles: Vec<(String, String, String)> = vec![];
    if matches!(k, Kind::Number | Kind::Text) {
        tiles = ts::value_tiles(t, &ents, &from, range, range_label);
    } else if !is_sw {
        let today_n = ents.iter().filter(|e| e.f("t") >= today.ms()).count();
        let last = ents.last();
        let avg = in_range.len() as f64 / n_days;
        tiles.push(("Today".into(), today_n.to_string(), String::new()));
        tiles.push((format!("Last {}", RANGES.iter().find(|r| r.0 == range).map(|r| r.1).unwrap_or("")), in_range.len().to_string(), String::new()));
        tiles.push(("Average per day".into(), to_fixed(avg, if avg < 10.0 { 1 } else { 0 }), String::new()));
        tiles.push((
            "Last logged".into(),
            last.map(|l| fmt_time(&Dt::from_ms(l.f("t")))).unwrap_or_else(|| "—".into()),
            last.map(|l| fmt_ago(l.f("t"), js::now())).unwrap_or_default(),
        ));
        tiles.push(ts::streak_tile(t, &ents));
    } else {
        let cnt = in_range.len() as f64;
        let avg = |i: usize| if cnt > 0.0 { in_range.iter().map(|e| phase_dur(e, i)).sum::<f64>() / cnt } else { 0.0 };
        tiles.push(("Sessions".into(), in_range.len().to_string(), String::new()));
        if ps.len() > 1 {
            for (i, p) in ps.iter().enumerate() {
                tiles.push((format!("Avg {p}"), if cnt > 0.0 { fmt_duration(avg(i)) } else { "—".into() }, String::new()));
            }
        }
        tiles.push(("Avg total".into(), if cnt > 0.0 { fmt_duration(in_range.iter().map(total).sum::<f64>() / cnt) } else { "—".into() }, String::new()));
        if tiles.len() < 4 {
            tiles.push(("Longest".into(), if cnt > 0.0 { fmt_duration(in_range.iter().map(total).fold(f64::NEG_INFINITY, |a, b| if b.is_nan() || a.is_nan() { f64::NAN } else { a.max(b) })) } else { "—".into() }, String::new()));
        }
        tiles.push(ts::streak_tile(t, &ents));
    }
    // HTML: the parts that come from the tracker are escaped.
    let subtitle = match k {
        Kind::Number => {
            let u = ts::unit(t);
            format!(
                "Number{} · {}{}",
                if u.is_empty() { String::new() } else { format!(" ({})", esc(&u)) },
                if ts::sums(t) { "adds up each day" } else { "averages each day" },
                match ts::goal(t) {
                    Some(g) => format!(" · goal {} {}", if ts::goal_at_least(t) { "at least" } else { "at most" }, esc(&ts::fmt_v(t, g))),
                    None => String::new(),
                }
            )
        }
        Kind::Text => "Words".to_string(),
        Kind::Stopwatch => format!("Stopwatch{}", if ps.len() > 1 { format!(" · {}", ps.iter().map(|p| esc(p)).collect::<Vec<_>>().join(" → ")) } else { String::new() }),
        Kind::Tap => "Tap to log".to_string(),
    };
    let before = match range as usize {
        7 => "the week before".to_string(),
        365 => "the year before".to_string(),
        _ => format!("the {range_label} before"),
    };
    let hi = has_images(t.g("images"));
    container.set_inner_html(&format!(
        "\n    <div class=\"page tdetail\" style=\"--c:{}\">\n      <header class=\"toolbar\">\n        <div class=\"tb-left\">\n          <button class=\"icon-btn\" data-back aria-label=\"Back to trackers\" title=\"Back\">{}</button>\n          {}\n          <div><h1>{}{}</h1>\n          <p class=\"sub\">{}</p></div>\n        </div>\n        <div class=\"tb-right\">\n          <div class=\"seg\">{}</div>\n          <button class=\"btn\" data-export>{}Export CSV</button>\n          <button class=\"icon-btn\" data-dmenu aria-label=\"More\">{}</button>\n        </div>\n      </header>\n      <div class=\"tdetail-top\">\n        <div class=\"tdetail-card\">{}</div>\n        <div class=\"tiles\">{}</div>\n      </div>\n      <div class=\"chart-grid\">{}</div>\n      <section class=\"card tstats\"><div class=\"card-head\"><h2>Statistics</h2><span class=\"muted\">{}</span></div>{}</section>\n      <section class=\"card history\">\n        <div class=\"card-head\"><h2>History</h2><button class=\"btn sm\" data-add-entry>{}Add entry</button></div>\n        {}\n      </section>\n    </div>",
        color_var(t.g("color")),
        icon("back", 18),
        if hi { images_html(t.g("images"), "tdetail-img", false, false) } else { String::new() },
        if hi { "" } else { r#"<span class="tdot lg"></span>"# },
        esc(&js_str(t.g("name"))),
        subtitle,
        RANGES.iter().map(|(nn, l)| format!(r#"<button data-range="{}" class="{}">{l}</button>"#, num(*nn), if range == *nn { "on" } else { "" })).collect::<String>(),
        icon("download", 16),
        icon("more", 18),
        card_html(t, false),
        tiles
            .iter()
            .map(|(k, v, s_)| {
                let sub = if s_.is_empty() { String::new() } else { format!(r#"<div class="tile-s">{}</div>"#, esc(s_)) };
                // The streak lives here, on the tracker's page: its tile opens the streak window.
                if k == "Streak" {
                    format!(
                        r#"<button class="tile tile-streak{}" data-streak title="See your streaks and choose how they count"><div class="tile-k">{}Streak</div><div class="tile-v">{}</div>{sub}</button>"#,
                        if v.starts_with("0 ") { "" } else { " lit" },
                        icon("flame", 14),
                        esc(v)
                    )
                } else {
                    format!(r#"<div class="tile"><div class="tile-k">{}</div><div class="tile-v">{}</div>{sub}</div>"#, esc(k), esc(v))
                }
            })
            .collect::<String>(),
        ts::charts_html(t),
        esc(&format!("Compared with {before} and with all time")),
        ts::stats_html(t, &ents, &from, range, range_label),
        icon("plus", 14),
        history_html(t, &ents)
    ));

    let draw = {
        let (c, t, all, ir, from) = (container.clone(), t.clone(), ents.clone(), in_range.clone(), from.clone());
        Rc::new(move || draw_charts(&c, &t, &all, &ir, &from, n_days))
    };
    draw();
    // Redraw when the charts' width changes (the window resized).
    let last_w = Rc::new(Cell::new(qi(container, ".chart-grid").map(|c| c.client_width()).unwrap_or(0)));
    let (c2, d2) = (container.clone(), draw.clone());
    let cb = Closure::<dyn FnMut()>::new(move || {
        let w = qi(&c2, ".chart-grid").map(|c| c.client_width()).unwrap_or(0);
        if w != 0 && (w - last_w.get()).abs() > 4 {
            last_w.set(w);
            d2();
        }
    });
    if let (Ok(obs), Some(cg)) = (web_sys::ResizeObserver::new(cb.as_ref().unchecked_ref()), qi(container, ".chart-grid")) {
        obs.observe(&cg);
        RO.with(|r| *r.borrow_mut() = Some(Ro { obs, _cb: cb }));
    }

    if let Some(page) = qi(container, ".page") {
        sc.on(&page, "submit", |e| {
            handle_card_submit(&e);
        });
        let t = t.clone();
        sc.on(&page, "click", move |e| {
            if dom::closest(&e, "[data-back]").is_some() {
                TRK.with(|x| x.borrow_mut().open_id = None);
                rerender();
                return;
            }
            if let Some(r) = dom::closest(&e, "[data-range]") {
                TRK.with(|x| x.borrow_mut().range = js::plus(&dom::data_s(&r, "range")));
                rerender();
                return;
            }
            if dom::closest(&e, "[data-export]").is_some() {
                wasm_bindgen_futures::spawn_local(export_csv(t.clone()));
                return;
            }
            if dom::closest(&e, "[data-add-entry]").is_some() {
                open_entry_editor(&t, None);
                return;
            }
            if dom::closest(&e, "[data-streak]").is_some() {
                super::streak::open_streak(t.s("id"));
                return;
            }
            if let Some(dm) = dom::closest(&e, "[data-dmenu]") {
                let (a, b) = (t.s("id").to_string(), t.s("id").to_string());
                pop_menu(&dm, vec![item("Edit tracker", "edit", move || open_tracker_editor(Some(a.clone()))), MenuItem::Sep, ui::danger("Delete tracker", "trash", move || delete_tracker(b.clone()))]);
                return;
            }
            if let Some(ed) = dom::closest(&e, "[data-entry]") {
                if let Some(en) = find(store::data().arr("entries"), &dom::data_s(&ed, "entry")).cloned() {
                    open_entry_editor(&t, Some(en));
                }
                return;
            }
            handle_card_click(&e, Rc::new(|_| {}));
        });
    }
}

fn history_html(t: &Value, ents: &[Value]) -> String {
    if ents.is_empty() {
        return r#"<div class="empty-state"><p class="muted">No entries yet. Use the button above, or add one by hand.</p></div>"#.into();
    }
    let mut groups: Vec<(String, Vec<&Value>)> = vec![];
    for e in ents.iter().rev() {
        let k = date_key(&Dt::from_ms(e.f("t")));
        match groups.iter_mut().find(|g| g.0 == k) {
            Some(g) => g.1.push(e),
            None => groups.push((k, vec![e])),
        }
    }
    let shown = groups.len().min(60);
    let more = groups.len() - shown;
    let ps = phases(t);
    let this_year = Dt::now().y();
    let days: String = groups[..shown]
        .iter()
        .map(|(_, list)| {
            let d = Dt::from_ms(list[0].f("t"));
            let opts = if d.y() != this_year {
                json!({ "weekday": "short", "month": "short", "day": "numeric", "year": "numeric" })
            } else {
                json!({ "weekday": "short", "month": "short", "day": "numeric" })
            };
            let k = ts::kind(t);
            // A number tracker's day: its total, or its average when there's more than one.
            let day_sum = if k == Kind::Number {
                let dv = ts::day_value(t, k, list);
                if !dv.is_finite() {
                    String::new()
                } else if ts::sums(t) {
                    format!(" · total {}", esc(&ts::fmt_v(t, dv)))
                } else if list.len() > 1 {
                    format!(" · average {}", esc(&ts::fmt_v(t, dv)))
                } else {
                    String::new()
                }
            } else {
                String::new()
            };
            format!(
                "<div class=\"hist-day\">\n      <div class=\"hist-date\">{}<span class=\"muted\"> · {}{day_sum}</span></div>\n      <div class=\"hist-items\">{}</div>\n    </div>",
                esc(&fmt_date_opts(&d, opts)),
                list.len(),
                list.iter()
                    .map(|e| {
                        if k == Kind::Number {
                            let note = e.s("note").trim();
                            format!(
                                r#"<button class="hist-item" data-entry="{}" title="Edit"><span class="muted">{}</span><b>{}</b>{}</button>"#,
                                e.s("id"),
                                fmt_time(&Dt::from_ms(e.f("t"))),
                                esc(&ts::fmt_v(t, ts::val(e))),
                                if note.is_empty() { String::new() } else { format!(r#"<span class="hist-note">{}</span>"#, esc(note)) }
                            )
                        } else if k == Kind::Text {
                            format!(r#"<button class="hist-item" data-entry="{}" title="Edit"><span class="muted">{}</span><b>{}</b></button>"#, e.s("id"), fmt_time(&Dt::from_ms(e.f("t"))), esc(&ts::word(e)))
                        } else if t.s("type") == "tap" {
                            format!(r#"<button class="hist-item" data-entry="{}" title="Edit">{}</button>"#, e.s("id"), fmt_time(&Dt::from_ms(e.f("t"))))
                        } else {
                            let m = marks(e);
                            format!(
                                "<button class=\"hist-item wide\" data-entry=\"{}\" title=\"Edit\">\n          <span>{} – {}</span>\n          <span class=\"hist-phases\">{}</span>\n        </button>",
                                e.s("id"),
                                fmt_time(&Dt::from_ms(m.first().copied().unwrap_or(f64::NAN))),
                                fmt_time(&Dt::from_ms(m.last().copied().unwrap_or(f64::NAN))),
                                ps.iter()
                                    .enumerate()
                                    .map(|(i, p)| format!(
                                        r#"<span><i style="background:{}"></i>{}{}</span>"#,
                                        phase_color(t, i),
                                        if ps.len() > 1 { format!("{} ", esc(p)) } else { String::new() },
                                        fmt_duration(phase_dur(e, i))
                                    ))
                                    .collect::<String>()
                            )
                        }
                    })
                    .collect::<String>()
            )
        })
        .collect();
    format!(
        r#"<div class="hist">{days}{}</div>"#,
        if more > 0 { format!(r#"<p class="muted small">{more} older {} not shown · use Export CSV for everything.</p>"#, if more == 1 { "day" } else { "days" }) } else { String::new() }
    )
}

fn day_label(d: &Dt, n_days: f64) -> String {
    if n_days <= 7.0 {
        return fmt_date_opts(d, json!({ "weekday": "short" }));
    }
    if n_days <= 90.0 {
        return format!("{}/{}", num(d.m() + 1.0), num(d.d()));
    }
    fmt_date_opts(d, json!({ "month": "short" }))
}

fn draw_charts(container: &Element, t: &Value, all: &[Value], in_range: &[Value], from: &Dt, n_days: f64) {
    let sc = CHART_SCOPE.with(|s| {
        let old = std::mem::replace(&mut *s.borrow_mut(), Scope::new());
        old.clear();
        s.borrow().clone()
    });
    ts::draw_extra(&sc, container, t, all, from, n_days);
    if matches!(ts::kind(t), Kind::Number | Kind::Text) {
        ts::draw_value_main(&sc, container, t, in_range, from, n_days);
        return;
    }
    let (Some(c1), Some(c2)) = (qi(container, "[data-c1]"), qi(container, "[data-c2]")) else { return };
    let nd = n_days as usize;
    let days: Vec<Dt> = (0..nd).map(|i| add_days(from, i as f64)).collect();
    let from_ms = from.ms();
    let idx_of = |ms: f64| ((start_of_day(&Dt::from_ms(ms)).ms() - from_ms) / DAY + 0.5).floor(); // DST-safe rounding
    let labels: Vec<String> = days.iter().map(|d| day_label(d, n_days)).collect();
    let ps = phases(t);
    if t.s("type") == "tap" {
        let mut counts = vec![0usize; nd];
        for e in in_range {
            let i = idx_of(e.f("t"));
            if i >= 0.0 && (i as usize) < nd {
                counts[i as usize] += 1;
            }
        }
        let bars: Vec<Bar> = days
            .iter()
            .enumerate()
            .map(|(i, d)| Bar {
                label: labels[i].clone(),
                values: vec![counts[i] as f64],
                tip: format!("<b>{}</b><br>{} {}", esc(&crate::util::fmt_date(d)), counts[i], if counts[i] == 1 { "time" } else { "times" }),
            })
            .collect();
        // Over a month or more, a line shows the 7-day average.
        let lines = if n_days >= 30.0 {
            let pts: Vec<(f64, f64, String)> = (0..nd).map(|i| (i as f64, counts[i.saturating_sub(6)..=i].iter().sum::<usize>() as f64 / (i.min(6) + 1) as f64, String::new())).collect();
            vec![LineSeries { name: "7-day average".into(), color: "var(--text)".into(), points: pts, dots: false, dashed: false, width: 1.75 }]
        } else {
            vec![]
        };
        combo_chart(
            &sc,
            &c1,
            &Combo {
                labels: labels.clone(),
                bars,
                bar_series: vec![Series { name: js_str(t.g("name")), color: color_var(t.g("color")) }],
                lines,
                refs: vec![],
                zero: true,
                y: YKind::Count,
                height: 220.0,
                empty: "Nothing logged in this range yet".into(),
                has_data: counts.iter().any(|c| *c > 0),
            },
        );
        let items: Vec<TodItem> = in_range
            .iter()
            .filter_map(|e| {
                let tt = e.f("t");
                let di = idx_of(tt);
                if di < 0.0 {
                    return None;
                }
                let dt = Dt::from_ms(tt);
                Some(TodItem { day: di as usize, start: minutes_of(&dt) + dt.s() / 60.0, end: None, color: color_var(t.g("color")), tip: format!("<b>{}</b>", esc(&fmt_date_time(tt))) })
            })
            .collect();
        time_of_day_chart(&sc, &c2, &labels, &items, 260.0, "Nothing logged in this range yet");
        return;
    }
    let series: Vec<Series> = ps.iter().enumerate().map(|(i, p)| Series { name: p.clone(), color: phase_color(t, i) }).collect();
    let tip_for = |e: &Value| {
        format!(
            "<b>{}</b>{}{}",
            esc(&fmt_date_time(marks(e).first().copied().unwrap_or(f64::NAN))),
            ps.iter().enumerate().map(|(i, p)| format!(r#"<br><i class="sw" style="background:{}"></i>{}: {}"#, phase_color(t, i), esc(p), fmt_duration(phase_dur(e, i)))).collect::<String>(),
            if ps.len() > 1 { format!("<br>Total: {}", fmt_duration(total(e))) } else { String::new() }
        )
    };
    let bars: Vec<Bar>;
    let title = qi(container, "[data-c1-title]");
    if in_range.len() <= 60 {
        bars = in_range
            .iter()
            .map(|e| {
                let d = Dt::from_ms(e.f("t"));
                Bar { label: format!("{}/{}", num(d.m() + 1.0), num(d.d())), values: (0..ps.len()).map(|i| phase_dur(e, i)).collect(), tip: tip_for(e) }
            })
            .collect();
        if let Some(tt) = &title {
            dom::text(tt, "Duration per session");
        }
    } else {
        let mut sums = vec![vec![0f64; ps.len()]; nd];
        let mut cnt = vec![0usize; nd];
        for e in in_range {
            let i = idx_of(e.f("t"));
            if i < 0.0 || i as usize >= nd {
                continue;
            }
            let i = i as usize;
            cnt[i] += 1;
            for (p, s_) in sums[i].iter_mut().enumerate() {
                *s_ += phase_dur(e, p);
            }
        }
        bars = days
            .iter()
            .enumerate()
            .map(|(i, d)| Bar {
                label: labels[i].clone(),
                values: sums[i].clone(),
                tip: format!(
                    "<b>{}</b> · {} {}{}",
                    esc(&crate::util::fmt_date(d)),
                    cnt[i],
                    if cnt[i] == 1 { "session" } else { "sessions" },
                    ps.iter().enumerate().map(|(j, p)| format!(r#"<br><i class="sw" style="background:{}"></i>{}: {}"#, phase_color(t, j), esc(p), fmt_duration(sums[i][j]))).collect::<String>()
                ),
            })
            .collect();
        if let Some(tt) = &title {
            dom::text(tt, "Total time per day");
        }
    }
    bar_chart(&sc, &c1, &bars, &series, "duration", 220.0, "No sessions in this range yet");

    // Time-of-day spans, split at midnight so each piece sits in its own day column.
    let mut items = vec![];
    for e in in_range {
        let m = marks(e);
        for i in 0..ps.len() {
            let mut s_ = m.get(i).copied().unwrap_or(f64::NAN);
            let end = m.get(i + 1).copied().unwrap_or(f64::NAN);
            let tip = tip_for(e);
            while s_ < end {
                let sod = start_of_day(&Dt::from_ms(s_)).ms();
                let day_end = add_days(&start_of_day(&Dt::from_ms(s_)), 1.0).ms();
                let pe = end.min(day_end);
                let di = idx_of(s_);
                if di >= 0.0 && (di as usize) < nd {
                    items.push(TodItem { day: di as usize, start: (s_ - sod) / MIN, end: Some(if pe == day_end { 1440.0 } else { (pe - sod) / MIN }), color: phase_color(t, i), tip: tip.clone() });
                }
                s_ = pe;
            }
        }
    }
    time_of_day_chart(&sc, &c2, &labels, &items, 260.0, "No sessions in this range yet");
}

fn csv_cell(v: &str) -> String {
    if v.contains(['"', ',', '\n']) {
        format!("\"{}\"", v.replace('"', "\"\""))
    } else {
        v.to_string()
    }
}
async fn export_csv(t: Value) {
    let ents = entries_of(t.s("id"));
    let iso = |ms: f64| {
        let d = Dt::from_ms(ms);
        format!("{} {}:{}:{}", date_key(&d), pad(d.h()), pad(d.mi()), pad(d.s()))
    };
    let ps = phases(&t);
    let rows: Vec<Vec<String>> = if ts::kind(&t) == Kind::Number {
        let u = ts::unit(&t);
        std::iter::once(vec!["Timestamp".to_string(), if u.is_empty() { "Value".to_string() } else { format!("Value ({u})") }, "Note".to_string()])
            .chain(ents.iter().map(|e| {
                let v = ts::val(e);
                vec![iso(e.f("t")), if v.is_finite() { num(v) } else { String::new() }, e.s("note").to_string()]
            }))
            .collect()
    } else if ts::kind(&t) == Kind::Text {
        std::iter::once(vec!["Timestamp".to_string(), "Words".to_string()]).chain(ents.iter().map(|e| vec![iso(e.f("t")), ts::word(e)])).collect()
    } else if t.s("type") == "tap" {
        std::iter::once(vec!["Timestamp".to_string()]).chain(ents.iter().map(|e| vec![iso(e.f("t"))])).collect()
    } else {
        let mut head = vec!["Start".to_string(), "End".to_string()];
        head.extend(ps.iter().map(|p| format!("{p} (minutes)")));
        if ps.len() > 1 {
            head.push("Total (minutes)".into());
        }
        std::iter::once(head)
            .chain(ents.iter().map(|e| {
                let m = marks(e);
                let mut r = vec![iso(m.first().copied().unwrap_or(f64::NAN)), iso(m.last().copied().unwrap_or(f64::NAN))];
                r.extend((0..ps.len()).map(|i| to_fixed(phase_dur(e, i) / MIN, 2)));
                if ps.len() > 1 {
                    r.push(to_fixed(total(e) / MIN, 2));
                }
                r
            }))
            .collect()
    };
    let csv = rows.iter().map(|r| r.iter().map(|c| csv_cell(c)).collect::<Vec<_>>().join(",")).collect::<Vec<_>>().join("\r\n");
    let safe: String = js_str(t.g("name")).chars().filter(|c| !matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|')).collect();
    let safe = safe.trim();
    let safe = if safe.is_empty() { "tracker" } else { safe };
    let p = js::invoke("file_save", json!({ "defaultName": format!("{safe}.csv"), "content": csv, "filters": [{ "name": "CSV", "extensions": ["csv"] }] }))
        .await
        .map(|v| js::from_js(&v))
        .unwrap_or(Value::Null);
    if truthy(&p) {
        toast("Exported CSV");
    }
}
