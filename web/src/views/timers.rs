//! Timers: presets, custom durations, running timers, and today's schedule countdowns & alarms.

use crate::alarms::{add_time, cancel_timer, loggable_trackers, pause_timer, restart_timer, resume_timer, start_timer, timer_name, timer_remaining, timer_tracker};
use crate::dom::{self, qa, qi};
use crate::js::{self, num, Dt};
use crate::jv::{find, js_str, n, J};
use crate::schedule::{alarm_points, occurrences_overlapping};
use crate::stopwatch::{finish_stopwatch, pause_stopwatch, remove_stopwatch, restart_stopwatch, resume_stopwatch, start_stopwatch, sw_elapsed, sw_name, sw_tracker};
use crate::store::{self, SILENT};
use crate::ui::toast;
use crate::util::{add_days, at_minutes, color_var, esc, fmt_clock, fmt_duration_opt, fmt_length, fmt_range, fmt_time, hhmm_to_min, icon, min_to_hhmm, start_of_day, MIN};
use serde_json::{json, Value};
use std::cell::{Cell, RefCell};
use web_sys::{Element, Event};

thread_local! {
    static ROOT: RefCell<Option<Element>> = const { RefCell::new(None) };
    static EDITING_PRESETS: Cell<bool> = const { Cell::new(false) };
    /// Custom timer input: 'length' (hr / min / sec) or 'until' (a clock time like 3:00 PM).
    pub static MODE: RefCell<String> = RefCell::new("length".into());
}
fn mode() -> String {
    MODE.with(|m| m.borrow().clone())
}
fn root() -> Option<Element> {
    ROOT.with(|r| r.borrow().clone())
}

/// When a timer set "until HH:MM" should end: today, or tomorrow if that time has passed.
pub fn until_target(hhmm: &str, now: f64) -> Option<Dt> {
    let min = hhmm_to_minutes(hhmm)?;
    let mut t = at_minutes(&start_of_day(&Dt::from_ms(now)), min);
    if t.ms() <= now {
        t = at_minutes(&add_days(&start_of_day(&Dt::from_ms(now)), 1.0), min);
    }
    Some(t)
}
fn hhmm_to_minutes(v: &str) -> Option<f64> {
    if v.is_empty() {
        None
    } else {
        hhmm_to_min(v)
    }
}
fn is_current_minute(hhmm: &str, now: f64) -> bool {
    let d = Dt::from_ms(now);
    hhmm_to_minutes(hhmm) == Some(d.h() * 60.0 + d.mi())
}
fn now_hhmm() -> String {
    let d = Dt::now();
    min_to_hhmm(d.h() * 60.0 + d.mi())
}

fn until_hint(now: f64) {
    let Some(root) = root() else { return };
    let input = qi(&root, "[data-until-time]");
    if let Some(now_el) = qi(&root, "[data-now-clock]") {
        let h12 = store::setting("hour12");
        dom::text(&now_el, &Dt::from_ms(now).locale_time(&json!({ "hour": "numeric", "minute": "2-digit", "second": "2-digit", "hour12": h12 })));
    }
    let (Some(hint), Some(input)) = (qi(&root, "[data-until-hint]"), input) else { return };
    let v = dom::val(&input);
    let Some(t) = until_target(&v, now) else {
        dom::text(&hint, "Pick the time it should ring.");
        return;
    };
    if is_current_minute(&v, now) {
        dom::text(&hint, "That’s the time right now. Set when it should ring.");
        return;
    }
    let tomorrow = t.d() != Dt::from_ms(now).d();
    let left = t.ms() - now;
    hint.set_inner_html(&format!(
        "Rings at <b>{}</b>{} · in <b>{}</b>",
        esc(&fmt_time(&t)),
        if tomorrow { " tomorrow" } else { "" },
        esc(&fmt_duration_opt(left, left < 3600000.0))
    ));
}

const R: f64 = 54.0;
const C: f64 = 2.0 * std::f64::consts::PI * R;

fn is_digits(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())
}
fn is_word(c: u8) -> bool {
    c.is_ascii_alphanumeric() || c == b'_'
}
const UNIT_ALTS: [&str; 15] = ["h", "hr", "hrs", "hour", "hours", "m", "min", "mins", "minute", "minutes", "s", "sec", "secs", "second", "seconds"];

/// Accepts "25" (minutes), "1:30" (h:mm), "1:30:00", "1h 30m", "90m", "45s", "1.5h". Returns seconds or None.
pub fn parse_duration(input: &str) -> Option<f64> {
    let s = input.trim().to_lowercase();
    if s.is_empty() {
        return None;
    }
    // /^\d+(\.\d+)?$/
    {
        let mut parts = s.splitn(2, '.');
        let a = parts.next().unwrap_or("");
        let b = parts.next();
        if is_digits(a) && b.is_none_or(is_digits) {
            return Some(js::round(js::parse_float(&s) * 60.0));
        }
    }
    // /^\d+:\d{1,2}(:\d{1,2})?$/
    {
        let p: Vec<&str> = s.split(':').collect();
        if (p.len() == 2 || p.len() == 3) && is_digits(p[0]) && p[1..].iter().all(|x| is_digits(x) && x.len() <= 2) {
            let v: Vec<f64> = p.iter().map(|x| x.parse::<f64>().unwrap_or(0.0)).collect();
            return Some(if v.len() == 2 { v[0] * 3600.0 + v[1] * 60.0 } else { v[0] * 3600.0 + v[1] * 60.0 + v[2] });
        }
    }
    // /(\d+(?:\.\d+)?)\s*(h|hr|…|seconds)\b/g
    let b = s.as_bytes();
    let mut total = 0.0;
    let mut matched = String::new();
    let mut i = 0;
    while i < b.len() {
        if let Some((end, v, unit)) = match_at(&s, i) {
            total += match unit.as_bytes()[0] {
                b'h' => v * 3600.0,
                b'm' => v * 60.0,
                _ => v,
            };
            matched.push_str(&s[i..end]);
            i = end.max(i + 1);
        } else {
            i += s[i..].chars().next().map(|c| c.len_utf8()).unwrap_or(1);
        }
    }
    let strip = |x: &str| x.chars().filter(|c| !c.is_whitespace()).map(|c| c.len_utf16()).sum::<usize>();
    if matched.is_empty() || strip(&matched) != strip(&s) {
        return None;
    }
    Some(js::round(total))
}
fn match_at(s: &str, start: usize) -> Option<(usize, f64, &'static str)> {
    let b = s.as_bytes();
    let mut j = start;
    while j < b.len() && b[j].is_ascii_digit() {
        j += 1;
    }
    if j == start {
        return None;
    }
    if j + 1 < b.len() && b[j] == b'.' && b[j + 1].is_ascii_digit() {
        j += 1;
        while j < b.len() && b[j].is_ascii_digit() {
            j += 1;
        }
    }
    let num_end = j;
    let rest = &s[num_end..];
    let ws: usize = rest.chars().take_while(|c| c.is_whitespace()).map(|c| c.len_utf8()).sum();
    let k = num_end + ws;
    for u in UNIT_ALTS {
        if s[k..].starts_with(u) {
            let e = k + u.len();
            let boundary = e >= b.len() || !is_word(b[e]);
            if boundary {
                return Some((e, js::parse_float(&s[start..num_end]), u));
            }
        }
    }
    None
}

pub fn timer_card_html(t: &Value, now: f64, compact: bool) -> String {
    let d = store::data();
    let left = timer_remaining(t, now);
    let dur = t.f("duration");
    let frac = if dur != 0.0 && !dur.is_nan() { 0f64.max(1f64.min(left / dur)) } else { 0.0 };
    let state = t.s("state");
    let status = match state {
        "paused" => "Paused".to_string(),
        "ringing" => "Done".to_string(),
        _ => {
            let end = Dt::from_ms(t.f("endAt"));
            format!("Ends {}{}", if end.date_string() != Dt::from_ms(now).date_string() { "tomorrow " } else { "" }, fmt_time(&end))
        }
    };
    let logs = match timer_tracker(t, &d) {
        Some(tr) => {
            let logged = t.b("logged");
            format!(
                "<div class=\"timer-logs\" data-logs>{}{} “{}”{}</div>",
                icon(if tr.s("type") == "tap" { "tap" } else { "stopwatch" }, 12),
                if logged { "Logged to" } else { "Logs to" },
                esc(&js_str(tr.g("name"))),
                if logged { "" } else { " when it ends" }
            )
        }
        None => String::new(),
    };
    format!(
        "<div class=\"timer-card {state} {}\" data-timer=\"{}\">\n    <div class=\"timer-ring\">\n      <svg viewBox=\"0 0 128 128\" aria-hidden=\"true\"><circle class=\"ring-track\" cx=\"64\" cy=\"64\" r=\"{r}\"/>\n        <circle class=\"ring-fill\" cx=\"64\" cy=\"64\" r=\"{r}\" stroke-dasharray=\"{c}\" stroke-dashoffset=\"{}\" data-ring/></svg>\n      <div class=\"timer-clock {}\" data-clock>{}</div>\n    </div>\n    <div class=\"timer-info\">\n      <div class=\"timer-name\">{}</div>\n      <div class=\"timer-status\" data-status>{status}</div>\n      {logs}\n      <div class=\"timer-actions\">\n        {}\n        {}\n        <button class=\"btn sm\" data-t=\"add1\" title=\"Add one minute\">+1 min</button>\n        <button class=\"icon-btn\" data-t=\"restart\" title=\"Restart\" aria-label=\"Restart\">{}</button>\n        <button class=\"icon-btn\" data-t=\"cancel\" title=\"Remove timer\" aria-label=\"Remove timer\">{}</button>\n      </div>\n    </div>\n  </div>",
        if compact { "compact" } else { "" },
        t.s("id"),
        num(C * (1.0 - frac)),
        if left >= 36000000.0 { "long" } else { "" },
        if state == "ringing" { "0:00".to_string() } else { fmt_clock(left) },
        esc(&timer_name(t)),
        if state == "running" { format!(r#"<button class="icon-btn" data-t="pause" title="Pause" aria-label="Pause">{}</button>"#, icon("pause", 16)) } else { String::new() },
        if state == "paused" { format!(r#"<button class="icon-btn" data-t="resume" title="Resume" aria-label="Resume">{}</button>"#, icon("play", 16)) } else { String::new() },
        icon("restart", 16),
        icon("close", 16),
        r = num(R),
        c = num(C)
    )
}

/// A stopwatch card: counts up; Done stops it (and logs it to its tracker), ✕ discards it.
pub fn sw_card_html(sw: &Value, now: f64, compact: bool) -> String {
    let d = store::data();
    let el = sw_elapsed(sw, now);
    let tr = sw_tracker(sw, &d);
    let state = sw.s("state");
    let status = match state {
        "paused" => "Paused".to_string(),
        "done" => format!("Done at {}", fmt_time(&Dt::from_ms(sw.f("doneAt")))),
        _ => format!("Started {}", fmt_time(&Dt::from_ms(sw.f("startedAt")))),
    };
    let logged = sw.b("logged");
    let logs = match &tr {
        Some(tr) => format!(
            "<div class=\"timer-logs\" data-logs>{}{} “{}”{}</div>",
            icon(if tr.s("type") == "tap" { "tap" } else { "stopwatch" }, 12),
            if logged { "Logged to" } else { "Logs to" },
            esc(&js_str(tr.g("name"))),
            if logged || state == "done" { "" } else { " when done" }
        ),
        None => String::new(),
    };
    let frac = if state == "done" { 1.0 } else { (el % 60000.0) / 60000.0 };
    let done_btn = if state == "done" {
        format!(r#"<button class="icon-btn" data-swa="restart" title="Start again from zero" aria-label="Start again">{}</button>"#, icon("restart", 16))
    } else {
        format!(
            r#"<button class="btn sm primary" data-swa="done" title="{}">{}Done</button>"#,
            match &tr {
                Some(tr) => format!("Stop and log to “{}”", esc(&js_str(tr.g("name")))),
                None => "Stop".into(),
            },
            icon("check", 14)
        )
    };
    format!(
        "<div class=\"timer-card sw-card {state} {}\" data-stopwatch=\"{}\">\n    <div class=\"timer-ring\">\n      <svg viewBox=\"0 0 128 128\" aria-hidden=\"true\"><circle class=\"ring-track\" cx=\"64\" cy=\"64\" r=\"{r}\"/>\n        <circle class=\"ring-fill\" cx=\"64\" cy=\"64\" r=\"{r}\" stroke-dasharray=\"{c}\" stroke-dashoffset=\"{}\" data-ring/></svg>\n      <div class=\"timer-clock {}\" data-clock>{}</div>\n    </div>\n    <div class=\"timer-info\">\n      <div class=\"timer-name\">{}<span>{}</span></div>\n      <div class=\"timer-status\">{status}</div>\n      {logs}\n      <div class=\"timer-actions\">\n        {}\n        {}\n        {done_btn}\n        <button class=\"icon-btn\" data-swa=\"remove\" title=\"{}\" aria-label=\"{}\">{}</button>\n      </div>\n    </div>\n  </div>",
        if compact { "compact" } else { "" },
        sw.s("id"),
        num(C * (1.0 - frac)),
        if el >= 36000000.0 { "long" } else { "" },
        fmt_clock(el),
        icon("stopwatch", 14),
        esc(&sw_name(sw)),
        if state == "running" { format!(r#"<button class="icon-btn" data-swa="pause" title="Pause" aria-label="Pause">{}</button>"#, icon("pause", 16)) } else { String::new() },
        if state == "paused" { format!(r#"<button class="icon-btn" data-swa="resume" title="Resume" aria-label="Resume">{}</button>"#, icon("play", 16)) } else { String::new() },
        if state == "done" { "Remove" } else { "Discard (nothing is logged)" },
        if state == "done" { "Remove stopwatch" } else { "Discard stopwatch" },
        icon("close", 16),
        r = num(R),
        c = num(C)
    )
}

pub fn handle_timer_click(e: &Event) -> bool {
    if let Some(sb) = dom::closest(e, "[data-swa]") {
        let id = dom::el_closest(&sb, "[data-stopwatch]").map(|x| dom::data_s(&x, "stopwatch")).unwrap_or_default();
        let now = js::now();
        match dom::data_s(&sb, "swa").as_str() {
            "pause" => pause_stopwatch(&id, now),
            "resume" => resume_stopwatch(&id, now),
            "done" => finish_stopwatch(&id, now),
            "restart" => restart_stopwatch(&id, now),
            "remove" => remove_stopwatch(&id),
            _ => {}
        }
        return true;
    }
    let Some(b) = dom::closest(e, "[data-t]") else { return false };
    let id = dom::el_closest(&b, "[data-timer]").map(|x| dom::data_s(&x, "timer")).unwrap_or_default();
    match dom::data_s(&b, "t").as_str() {
        "pause" => pause_timer(&id),
        "resume" => resume_timer(&id),
        "add1" => add_time(&id, MIN),
        "restart" => restart_timer(&id),
        "cancel" => cancel_timer(&id),
        _ => {}
    }
    true
}

/// Live-update timer cards in `scope` without re-rendering.
pub fn tick_timers(scope: Option<&Element>) {
    let Some(scope) = scope else { return };
    let now = js::now();
    let d = store::data();
    for el in qa(scope, "[data-timer]") {
        let Some(t) = find(d.arr("timers"), &dom::data_s(&el, "timer")) else { continue };
        let left = timer_remaining(t, now);
        if let Some(clock) = qi(&el, "[data-clock]") {
            if t.s("state") != "ringing" {
                dom::text(&clock, &fmt_clock(left));
            }
        }
        let dur = t.f("duration");
        if let Some(ring) = qi(&el, "[data-ring]") {
            if dur != 0.0 && !dur.is_nan() {
                let _ = ring.set_attribute("stroke-dashoffset", &num(C * (1.0 - 0f64.max(1f64.min(left / dur)))));
            }
        }
    }
    for el in qa(scope, "[data-stopwatch]") {
        let Some(sw) = find(d.arr("stopwatches"), &dom::data_s(&el, "stopwatch")) else { continue };
        if sw.s("state") != "running" {
            continue;
        }
        let ms = sw_elapsed(sw, now);
        if let Some(clock) = qi(&el, "[data-clock]") {
            dom::text(&clock, &fmt_clock(ms));
            dom::toggle(&clock, "long", ms >= 36000000.0);
        }
        if let Some(ring) = qi(&el, "[data-ring]") {
            let _ = ring.set_attribute("stroke-dashoffset", &num(C * (1.0 - (ms % 60000.0) / 60000.0)));
        }
    }
    for el in qa(scope, "[data-until]") {
        dom::text(&el, &fmt_clock(js::plus(&dom::data_s(&el, "until")) - now));
    }
    for el in qa(scope, "[data-prog-from]") {
        let (a, b) = (js::plus(&dom::data_s(&el, "prog-from")), js::plus(&dom::data_s(&el, "prog-to")));
        dom::style(&el, "width", &format!("{}%", num(0f64.max(100f64.min(((now - a) / (b - a)) * 100.0)))));
    }
}

/// "Log to a tracker" picker for a new timer or stopwatch.
fn tracker_field(attr: &str, keep: &str, label: &str) -> String {
    let trs = loggable_trackers(&store::data());
    if trs.is_empty() {
        return r##"<p class="muted small log-none">Make a <a href="#trackers">tracker</a>, and this can add a point to it when it’s done.</p>"##.into();
    }
    format!(
        "<label class=\"field\"><span>{label} <em class=\"muted\">(optional)</em></span>\n    <select {attr} data-keep=\"{keep}\"><option value=\"\">Don’t log anything</option>{}</select></label>",
        trs.iter().map(|tr| format!(r#"<option value="{}">{}{}</option>"#, tr.s("id"), esc(&js_str(tr.g("name"))), if tr.s("type") == "tap" { "" } else { " (its length)" })).collect::<String>()
    )
}

fn presets_html() -> String {
    let editing = EDITING_PRESETS.with(|e| e.get());
    let mut ps: Vec<f64> = store::data().arr("presets").iter().filter_map(|x| x.as_f64()).collect();
    ps.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    format!(
        "<div class=\"presets {}\">\n    {}\n    {}\n    {}\n  </div>",
        if editing { "editing" } else { "" },
        ps.iter()
            .map(|sec| format!(
                r#"<button class="preset" data-preset="{}" title="{}">{}{}</button>"#,
                num(*sec),
                if editing { "Remove preset".to_string() } else { format!("Start a {} timer", fmt_length(*sec)) },
                esc(&fmt_length(*sec)),
                if editing { icon("close", 13) } else { String::new() }
            ))
            .collect::<String>(),
        if editing { r#"<form class="preset-add" data-preset-form><input type="text" placeholder="e.g. 20 or 1:30" aria-label="New preset length" data-preset-input><button class="btn sm" type="submit">Add</button></form>"# } else { "" },
        if ps.is_empty() && !editing { r#"<span class="muted">No presets. Press Edit to add some.</span>"# } else { "" }
    )
}

fn state_order(st: &str, list: &[&str]) -> f64 {
    list.iter().position(|x| *x == st).map(|i| i as f64).unwrap_or(f64::NAN)
}
fn cmp_num(x: f64) -> std::cmp::Ordering {
    // JS sort comparator: NaN counts as 0 (equal).
    if x < 0.0 {
        std::cmp::Ordering::Less
    } else if x > 0.0 {
        std::cmp::Ordering::Greater
    } else {
        std::cmp::Ordering::Equal
    }
}
/// a || b for numeric comparator values (NaN and 0 are falsy).
fn or_cmp(a: f64, b: impl FnOnce() -> f64) -> f64 {
    if a != 0.0 && !a.is_nan() {
        a
    } else {
        b()
    }
}

/// Timers in display order: ringing, running, paused; soonest first.
pub fn sorted_timers(now: f64) -> Vec<Value> {
    let mut timers: Vec<Value> = store::data().arr("timers").to_vec();
    let ord = ["ringing", "running", "paused"];
    timers.sort_by(|a, b| cmp_num(or_cmp(state_order(a.s("state"), &ord) - state_order(b.s("state"), &ord), || timer_remaining(a, now) - timer_remaining(b, now))));
    timers
}

/// Stopwatches still counting first, finished ones after.
pub fn sorted_stopwatches() -> Vec<Value> {
    let mut sws: Vec<Value> = store::data().arr("stopwatches").to_vec();
    let ord = ["running", "paused", "done"];
    sws.sort_by(|a, b| cmp_num(or_cmp(state_order(a.s("state"), &ord) - state_order(b.s("state"), &ord), || b.f("startedAt") - a.f("startedAt"))));
    sws
}

pub fn render(container: &Element) {
    let sc = super::fresh_scope();
    ROOT.with(|r| *r.borrow_mut() = Some(container.clone()));
    let now = js::now();
    let timers = sorted_timers(now);
    let sws = sorted_stopwatches();
    let m = mode();
    let editing = EDITING_PRESETS.with(|e| e.get());
    let count = timers.len() + sws.len();
    container.set_inner_html(&format!(
        "\n    <div class=\"page timers-page\">\n      <header class=\"toolbar\">\n        <div class=\"tb-left\"><div><h1>Timers</h1><p class=\"sub\">Start a timer from a preset or any length. It rings when done, even when Cadence is in the background.</p></div></div>\n      </header>\n      <div class=\"timers-layout\">\n        <div class=\"timers-left\">\n        <section class=\"card start-card\">\n          <div class=\"card-head\"><h2>Start a timer</h2></div>\n          <label class=\"field\"><span>Label <em class=\"muted\">(optional)</em></span><input type=\"text\" data-label data-keep=\"timer-label\" maxlength=\"60\" placeholder=\"e.g. Laundry, Focus, Tea\"></label>\n          {}\n          <div class=\"field\">\n            <div class=\"field-head\"><span>Presets</span><button class=\"link\" data-edit-presets>{}</button></div>\n            <div data-presets>{}</div>\n          </div>\n          <div class=\"field\">\n            <div class=\"field-head\"><span>Custom</span>\n              <div class=\"seg sm\" role=\"tablist\" aria-label=\"Custom timer type\">\n                <button type=\"button\" data-cmode=\"length\" class=\"{}\" role=\"tab\" aria-selected=\"{}\">Hr · Min · Sec</button>\n                <button type=\"button\" data-cmode=\"until\" class=\"{}\" role=\"tab\" aria-selected=\"{}\">End time</button>\n              </div>\n            </div>\n            <form class=\"custom-until\" data-until-form {}>\n              <label class=\"until-field\"><input type=\"time\" data-until-time data-keep=\"timer-until\" aria-label=\"Ring at\"><small>ring at</small></label>\n              <div class=\"until-now\"><small>now</small><b data-now-clock></b></div>\n              <button class=\"btn primary\" type=\"submit\">{}Start</button>\n            </form>\n            <div class=\"until-hint\" data-until-hint {}></div>\n            <form class=\"custom-time\" data-custom {}>\n              <label><input type=\"number\" min=\"0\" max=\"99\" step=\"1\" data-h data-keep=\"timer-h\" placeholder=\"0\" aria-label=\"Hours\"><small>hr</small></label>\n              <label><input type=\"number\" min=\"0\" max=\"59\" step=\"1\" data-m data-keep=\"timer-m\" placeholder=\"0\" aria-label=\"Minutes\"><small>min</small></label>\n              <label><input type=\"number\" min=\"0\" max=\"59\" step=\"1\" data-s data-keep=\"timer-s\" placeholder=\"0\" aria-label=\"Seconds\"><small>sec</small></label>\n              <button class=\"btn primary\" type=\"submit\">{}Start</button>\n            </form>\n            <div class=\"form-error\" data-err></div>\n          </div>\n        </section>\n        <section class=\"card sw-start-card\">\n          <div class=\"card-head\"><h2>Stopwatch</h2></div>\n          <label class=\"field\"><span>Label <em class=\"muted\">(optional)</em></span><input type=\"text\" data-sw-label data-keep=\"sw-label\" maxlength=\"60\" placeholder=\"e.g. Fasting, Reading\"></label>\n          {}\n          <button class=\"btn primary\" data-sw-start>{}Start stopwatch</button>\n        </section>\n        </div>\n        <div class=\"timers-right\">\n          <section class=\"card\">\n            <div class=\"card-head\"><h2>Running</h2><span class=\"muted\">{}</span></div>\n            {}\n          </section>\n          {}\n        </div>\n      </div>\n    </div>",
        tracker_field("data-timer-tracker", "timer-tracker", "When it ends, log to"),
        if editing { "Done" } else { "Edit" },
        presets_html(),
        if m == "length" { "on" } else { "" },
        m == "length",
        if m == "until" { "on" } else { "" },
        m == "until",
        if m == "until" { "" } else { "hidden" },
        icon("play", 16),
        if m == "until" { "" } else { "hidden" },
        if m == "length" { "" } else { "hidden" },
        icon("play", 16),
        tracker_field("data-sw-tracker", "sw-tracker", "When you press Done, log to"),
        icon("stopwatch", 16),
        if count > 0 { count.to_string() } else { String::new() },
        if count > 0 {
            format!(
                r#"<div class="timer-list">{}{}</div>"#,
                timers.iter().map(|t| timer_card_html(t, now, false)).collect::<String>(),
                sws.iter().map(|x| sw_card_html(x, now, false)).collect::<String>()
            )
        } else {
            format!(r#"<div class="empty-state"><div class="empty-icon">{}</div><p class="muted">No timers or stopwatches running. Pick a preset to start one.</p></div>"#, icon("timers", 26))
        },
        schedule_section(now)
    ));
    bind(&sc, container);
    // After the shell restores what you typed (data-keep), fill in "now" only if the box is still empty.
    wasm_bindgen_futures::spawn_local(async {
        let Some(root) = root() else { return };
        let Some(until) = qi(&root, "[data-until-time]") else { return };
        if dom::val(&until).is_empty() {
            dom::set_val(&until, &now_hhmm());
        }
        until_hint(js::now());
    });
}

/// Countdown to the end of whatever is scheduled now, plus today's block alarms.
pub fn schedule_section(now: f64) -> String {
    let today = start_of_day(&Dt::from_ms(now));
    let current: Vec<_> = occurrences_overlapping(&today, 1).into_iter().filter(|o| o.start <= now && o.end > now).collect();
    let tomorrow = add_days(&today, 1.0).ms();
    let pts: Vec<_> = alarm_points(&today, 1).into_iter().filter(|p| p.at >= today.ms() && p.at < tomorrow).collect();
    format!(
        "<section class=\"card\">\n    <div class=\"card-head\"><h2>Schedule countdowns</h2><button class=\"link\" data-go-cal>Open today</button></div>\n    {}\n    <div class=\"sub-head\">Today’s alarms</div>\n    {}\n  </section>",
        if current.is_empty() {
            r#"<p class="muted pad">Nothing scheduled right now.</p>"#.to_string()
        } else {
            current
                .iter()
                .map(|o| format!(
                    "<div class=\"countdown\" style=\"--c:{}\">\n      <div class=\"cd-top\"><span class=\"cd-title\"><i></i>{}</span><span class=\"cd-left\"><b data-until=\"{}\">{}</b> left</span></div>\n      <div class=\"cd-bar\"><div data-prog-from=\"{}\" data-prog-to=\"{}\" style=\"width:{}%\"></div></div>\n      <div class=\"cd-sub\">{} · ends {}{}</div>\n    </div>",
                    color_var(&o.color),
                    esc(&o.title),
                    num(o.end),
                    fmt_clock(o.end - now),
                    num(o.start),
                    num(o.end),
                    num(((now - o.start) / (o.end - o.start)) * 100.0),
                    esc(&fmt_range(&o.start_dt(), &o.end_dt())),
                    fmt_time(&o.end_dt()),
                    if o.alarm_end { format!(" · {} rings at end", icon("bell", 12)) } else { String::new() }
                ))
                .collect::<String>()
        },
        if pts.is_empty() {
            r#"<p class="muted pad">No alarms today. Turn on “Ring when it ends” on any block to get one.</p>"#.to_string()
        } else {
            format!(
                r#"<ul class="alarm-list">{}</ul>"#,
                pts.iter()
                    .map(|p| format!(
                        "<li class=\"{}\">\n      <span class=\"al-time\">{}</span>\n      <span class=\"al-name\"><i style=\"background:{}\"></i>{} {}</span>\n      <span class=\"al-in\">{}</span></li>",
                        if p.at <= now { "past" } else { "" },
                        fmt_time(&Dt::from_ms(p.at)),
                        color_var(&p.occ.color),
                        esc(&p.occ.title),
                        if p.start_edge { "starts" } else { "ends" },
                        if p.at > now { format!(r#"in <b data-until="{}">{}</b>"#, num(p.at), fmt_clock(p.at - now)) } else { "done".into() }
                    ))
                    .collect::<String>()
            )
        }
    )
}

fn tracker_name(id: &Option<String>) -> String {
    match id {
        Some(id) => find(store::data().arr("trackers"), id).map(|t| js_str(t.g("name"))).unwrap_or_default(),
        None => String::new(),
    }
}
fn logs_to(id: &Option<String>) -> String {
    if id.is_some() {
        format!(" · logs to “{}”", tracker_name(id))
    } else {
        String::new()
    }
}
/// A timer with no label but a tracker is named after the tracker ("Fasting").
fn name_for(lbl: &str, trk: &Option<String>) -> String {
    let t = lbl.trim();
    if t.is_empty() {
        tracker_name(trk)
    } else {
        t.to_string()
    }
}
fn set_err(c: &Element, msg: &str) {
    if let Some(e) = qi(c, "[data-err]") {
        dom::text(&e, msg);
    }
}
/// The tracker picked for the next timer (cleared once it starts, so later timers don't log by accident).
fn take_tracker(c: &Element) -> Option<String> {
    let sel = qi(c, "[data-timer-tracker]")?;
    let v = dom::val(&sel);
    dom::set_val(&sel, "");
    if v.is_empty() {
        None
    } else {
        Some(v)
    }
}
fn redraw_presets(sc: &crate::dom::Scope, c: &Element) {
    if let Some(p) = qi(c, "[data-presets]") {
        p.set_inner_html(&presets_html());
    }
    bind_preset_form(sc, c);
}
fn bind_preset_form(sc: &crate::dom::Scope, c: &Element) {
    let Some(f) = qi(c, "[data-preset-form]") else { return };
    let Some(input) = qi(&f, "[data-preset-input]") else { return };
    dom::focus(&input);
    let (sc2, c2) = (sc.clone(), c.clone());
    sc.on(&f, "submit", move |_| {
        let secs = parse_duration(&dom::val(&input));
        let ok = secs.filter(|s| *s != 0.0 && *s >= 1.0 && *s <= 99.0 * 3600.0);
        let Some(secs) = ok else {
            set_err(&c2, "Preset not understood. Try 20, 1:30, or 45s.");
            return;
        };
        set_err(&c2, "");
        if !store::data().arr("presets").iter().any(|x| x.as_f64() == Some(secs)) {
            store::commit_with(SILENT, move |d| crate::jv::JMut::arr_mut(d, "presets").push(n(secs)));
        }
        redraw_presets(&sc2, &c2);
    });
}

fn bind(sc: &crate::dom::Scope, container: &Element) {
    let Some(page) = qi(container, ".page") else { return };
    {
        let (c, sc2) = (container.clone(), sc.clone());
        sc.on(&page, "click", move |e| {
            if handle_timer_click(&e) {
                return;
            }
            if dom::closest(&e, "[data-sw-start]").is_some() {
                let lbl_in = qi(&c, "[data-sw-label]");
                let sel = qi(&c, "[data-sw-tracker]");
                let trk = sel.as_ref().map(dom::val).filter(|v| !v.is_empty());
                let lbl = name_for(&lbl_in.as_ref().map(dom::val).unwrap_or_default(), &trk);
                if let Some(i) = &lbl_in {
                    dom::set_val(i, "");
                }
                if let Some(s) = &sel {
                    dom::set_val(s, "");
                }
                start_stopwatch(&lbl, trk.clone());
                toast(&format!("Stopwatch started{}{}", if lbl.is_empty() { String::new() } else { format!(" · {lbl}") }, logs_to(&trk)));
                return;
            }
            if dom::closest(&e, "[data-go-cal]").is_some() {
                super::calendar::go_to_day(&Dt::now(), "day");
                super::go("#calendar");
                return;
            }
            if let Some(b) = dom::closest(&e, "[data-edit-presets]") {
                let on = !EDITING_PRESETS.with(|x| x.get());
                EDITING_PRESETS.with(|x| x.set(on));
                dom::text(&b, if on { "Done" } else { "Edit" });
                redraw_presets(&sc2, &c);
                return;
            }
            if let Some(p) = dom::closest(&e, "[data-preset]") {
                let secs = js::plus(&dom::data_s(&p, "preset"));
                if EDITING_PRESETS.with(|x| x.get()) {
                    store::commit_with(SILENT, move |d| crate::jv::JMut::arr_mut(d, "presets").retain(|x| x.as_f64() != Some(secs)));
                    redraw_presets(&sc2, &c);
                } else {
                    let trk = take_tracker(&c);
                    let label = qi(&c, "[data-label]");
                    let lbl = name_for(&label.as_ref().map(dom::val).unwrap_or_default(), &trk);
                    if let Some(l) = &label {
                        dom::set_val(l, "");
                    }
                    start_timer(secs, &lbl, trk.clone());
                    let lt = lbl.trim();
                    toast(&format!("Started {} timer{}{}", fmt_length(secs), if lt.is_empty() { String::new() } else { format!(" · {lt}") }, logs_to(&trk)));
                }
            }
        });
    }
    for b in qa(container, "[data-cmode]") {
        let (c, b2) = (container.clone(), b.clone());
        sc.on(&b, "click", move |_| {
            let m = dom::data_s(&b2, "cmode");
            MODE.with(|x| *x.borrow_mut() = m.clone());
            let is_until = m == "until";
            for x in qa(&c, "[data-cmode]") {
                let same = x == b2;
                dom::toggle(&x, "on", same);
                let _ = x.set_attribute("aria-selected", if same { "true" } else { "false" });
            }
            if let Some(x) = qi(&c, "[data-custom]") {
                dom::set_hidden(&x, is_until);
            }
            if let Some(x) = qi(&c, "[data-until-form]") {
                dom::set_hidden(&x, !is_until);
            }
            if let Some(x) = qi(&c, "[data-until-hint]") {
                dom::set_hidden(&x, !is_until);
            }
            set_err(&c, "");
            if is_until {
                // Start from the current time so you only nudge it to when you want it to ring.
                if let Some(input) = qi(&c, "[data-until-time]") {
                    dom::set_val(&input, &now_hhmm());
                    until_hint(js::now());
                    dom::focus(&input);
                }
            } else if let Some(h) = qi(&c, "[data-h]") {
                dom::focus(&h);
            }
        });
    }
    if let Some(u) = qi(container, "[data-until-time]") {
        sc.on(&u, "input", |_| until_hint(js::now()));
    }
    if let Some(f) = qi(container, "[data-until-form]") {
        let c = container.clone();
        sc.on(&f, "submit", move |_| {
            let now = js::now();
            let v = qi(&c, "[data-until-time]").map(|x| dom::val(&x)).unwrap_or_default();
            let Some(t) = until_target(&v, now) else {
                set_err(&c, "Pick the time it should ring.");
                return;
            };
            if is_current_minute(&v, now) {
                set_err(&c, "Set a time later than now.");
                return;
            }
            set_err(&c, "");
            let trk = take_tracker(&c);
            let label = qi(&c, "[data-label]");
            let mut lbl = name_for(&label.as_ref().map(dom::val).unwrap_or_default(), &trk);
            if lbl.is_empty() {
                lbl = format!("Until {}", fmt_time(&t));
            }
            if let Some(l) = &label {
                dom::set_val(l, "");
            }
            start_timer((t.ms() - now) / 1000.0, &lbl, trk.clone());
            toast(&format!("Timer set for {}{}{}", fmt_time(&t), if t.d() != Dt::from_ms(now).d() { " tomorrow" } else { "" }, logs_to(&trk)));
        });
    }
    if let Some(f) = qi(container, "[data-custom]") {
        let c = container.clone();
        sc.on(&f, "submit", move |_| {
            let v = |sel: &str, max: f64| {
                let raw = qi(&c, sel).map(|x| dom::val(&x)).unwrap_or_default();
                let p = js::parse_int(if raw.is_empty() { "0" } else { &raw });
                0f64.max(max.min(if p.is_nan() { 0.0 } else { p }))
            };
            let secs = v("[data-h]", 99.0) * 3600.0 + v("[data-m]", 59.0) * 60.0 + v("[data-s]", 59.0);
            if secs == 0.0 {
                set_err(&c, "Enter how long the timer should run.");
                return;
            }
            set_err(&c, "");
            let trk = take_tracker(&c);
            let lbl = name_for(&qi(&c, "[data-label]").map(|x| dom::val(&x)).unwrap_or_default(), &trk);
            for sel in ["[data-label]", "[data-h]", "[data-m]", "[data-s]"] {
                if let Some(x) = qi(&c, sel) {
                    dom::set_val(&x, "");
                }
            }
            start_timer(secs, &lbl, trk.clone());
            toast(&format!("Started {} timer{}", fmt_length(secs), logs_to(&trk)));
        });
    }
    bind_preset_form(sc, container);
}

pub fn tick() -> bool {
    let r = root();
    tick_timers(r.as_ref());
    if mode() == "until" {
        until_hint(js::now());
    }
    false
}

pub fn unmount() {
    ROOT.with(|r| *r.borrow_mut() = None);
}
