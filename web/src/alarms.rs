//! Timers, schedule alarms, alarm sounds, the ringing overlay, and window/taskbar status.

use crate::dom::{self, closest, qa_doc};
use crate::images::{images_html, img_url};
use crate::js::{self, num, Dt};
use crate::jv::{n, s, truthy, JMut, J};
use crate::quotes::{quote_label, quote_of_the_day};
use crate::schedule::{alarm_points, occurrences_overlapping, AlarmPoint};
use crate::sounds::{play_sound, repeat_every, stop_sound};
use crate::store::{self, new_id, SILENT};
use crate::todo::{complete_reminder, due_label, interval_label, reminder_due, short_date};
use crate::util::{at_minutes, date_key, esc, fmt_clock, fmt_duration, fmt_length, fmt_ms_time, fmt_time, icon, minutes_of, parse_key, MIN};
use serde_json::{json, Value};
use std::cell::RefCell;

// ---------------------------------------------------------------- timers

/// tracker_id: when the timer runs out, a point is added to that tracker (see timer_entry).
pub fn start_timer(seconds: f64, label: &str, tracker_id: Option<String>) -> Value {
    let now = js::now();
    let t = crate::obj! {
        "id" => new_id(), "label" => label.trim(), "duration" => n(seconds * 1000.0), "endAt" => n(now + seconds * 1000.0), "remaining" => Value::Null,
        "state" => "running", "createdAt" => n(now), "trackerId" => tracker_id.filter(|t| !t.is_empty()).map(Value::from).unwrap_or(Value::Null), "logged" => false,
    };
    let c = t.clone();
    store::commit(move |d| d.arr_mut("timers").push(c));
    t
}

/// Trackers a timer can log to: tap trackers, and stopwatch trackers with one interval (the timer's length).
/// Number and words trackers need something typed, so a timer can't log to them.
pub fn loggable_trackers(d: &Value) -> Vec<Value> {
    d.arr("trackers").iter().filter(|tr| !matches!(tr.s("type"), "number" | "text") && (tr.s("type") == "tap" || tr.arr("phases").len() <= 1)).cloned().collect()
}
/// The tracker a timer logs to, if it still exists.
pub fn timer_tracker(t: &Value, d: &Value) -> Option<Value> {
    let id = t.s("trackerId");
    if id.is_empty() {
        return None;
    }
    loggable_trackers(d).into_iter().find(|tr| tr.s("id") == id)
}
/// The entry a timer adds when it runs out: a tap at the moment it ended, or for a stopwatch tracker
/// (a fast, say) the time the timer ran. Only once per run, and only for a timer that actually ran out.
fn timer_entry(d: &Value, t: &Value) -> Option<Value> {
    if t.b("logged") {
        return None;
    }
    let tr = timer_tracker(t, d)?;
    let (end, dur) = (t.f("endAt"), t.f("duration"));
    Some(if tr.s("type") == "tap" {
        crate::obj! { "id" => new_id(), "trackerId" => tr.s("id"), "t" => n(end), "timerId" => t.s("id") }
    } else {
        crate::obj! { "id" => new_id(), "trackerId" => tr.s("id"), "t" => n(end - dur), "marks" => json!([n(end - dur), n(end)]), "timerId" => t.s("id") }
    })
}
fn with_timer(id: &str, f: impl FnOnce(&mut Value) + 'static) {
    let id = id.to_string();
    store::commit(move |d| {
        if let Some(t) = d.find_mut("timers", &id) {
            f(t);
        }
    });
}
pub fn pause_timer(id: &str) {
    with_timer(id, |t| {
        if t.s("state") != "running" {
            return;
        }
        let rem = 0f64.max(t.f("endAt") - js::now());
        t.set("remaining", n(rem));
        t.set("endAt", Value::Null);
        t.set("state", s("paused"));
    });
}
pub fn resume_timer(id: &str) {
    with_timer(id, |t| {
        if t.s("state") != "paused" {
            return;
        }
        let end = js::now() + t.f("remaining");
        t.set("endAt", n(end));
        t.set("remaining", Value::Null);
        t.set("state", s("running"));
    });
}
/// Add time. On a ringing timer this snoozes it for `ms`.
pub fn add_time(id: &str, ms: f64) {
    with_timer(id, move |t| match t.s("state") {
        "running" => {
            let (e, d) = (t.f("endAt") + ms, t.f("duration") + ms);
            t.set("endAt", n(e));
            t.set("duration", n(d));
        }
        "paused" => {
            let (r, d) = (t.f("remaining") + ms, t.f("duration") + ms);
            t.set("remaining", n(r));
            t.set("duration", n(d));
        }
        "ringing" => {
            t.set("state", s("running"));
            t.set("endAt", n(js::now() + ms));
            t.set("duration", n(ms));
            t.set("remaining", Value::Null);
        }
        _ => {}
    });
}
pub fn restart_timer(id: &str) {
    with_timer(id, |t| {
        t.set("state", s("running"));
        let end = js::now() + t.f("duration");
        t.set("endAt", n(end));
        t.set("remaining", Value::Null);
        t.set("logged", Value::Bool(false)); // a new run logs again when it ends
    });
}
pub fn cancel_timer(id: &str) {
    let id = id.to_string();
    store::commit(move |d| d.arr_mut("timers").retain(|t| t.s("id") != id));
}
pub fn timer_remaining(t: &Value, now: f64) -> f64 {
    match t.s("state") {
        "running" => t.f("endAt") - now,
        "paused" => t.f("remaining"),
        _ => 0.0,
    }
}
pub fn timer_name(t: &Value) -> String {
    let l = t.s("label");
    if !l.is_empty() {
        return l.to_string();
    }
    format!("{} timer", fmt_length((t.f("duration") / 1000.0).round()))
}

// ---------------------------------------------------------------- ringing

#[derive(Clone)]
struct Ring {
    id: String,
    title: String,
    sub: String,
    at: f64,
    reminder_id: Option<String>,
    quote_id: Option<String>,
    images: Value,
    text: String,
    by: String,
}

struct St {
    rings: Vec<Ring>,
    sound_until: f64,
    last_sound: f64,
    last_check: f64,
    cache_key: String,
    cache_pts: Vec<AlarmPoint>,
    popup_sig: String,
    overlay_sig: String,
    last_status: String,
}
thread_local! {
    static ST: RefCell<St> = RefCell::new(St {
        rings: vec![], sound_until: 0.0, last_sound: 0.0, last_check: js::now(), cache_key: String::new(), cache_pts: vec![],
        popup_sig: String::new(), overlay_sig: String::new(), last_status: String::new(),
    });
}

fn ring_new(title: &str, body: &str, looped: bool) {
    if looped {
        let now = js::now();
        ST.with(|s| {
            let mut s = s.borrow_mut();
            if !(s.sound_until > now) {
                s.last_sound = 0.0; // start right away unless a sound is already going
            }
            s.sound_until = js::now() + 3.0 * MIN;
        });
    } else {
        play_sound(); // reminders chime once; they wait on the to-do list instead of nagging
    }
    js::send("notify_cmd", json!({ "title": title, "body": body }));
    js::send("attention", json!({ "focus": store::setting("bringToFront").as_bool().unwrap_or(false) }));
}

pub fn dismiss_timer(id: &str) {
    cancel_timer(id);
}
pub fn dismiss_alarm(id: &str) {
    ST.with(|s| s.borrow_mut().rings.retain(|a| a.id != id));
    render_overlay(false);
}
pub fn snooze_alarm(id: &str, minutes: f64) {
    let Some(a) = ST.with(|s| s.borrow().rings.iter().find(|x| x.id == id).cloned()) else { return };
    dismiss_alarm(id);
    start_timer(minutes * 60.0, &format!("{} (snoozed)", a.title), None);
}
fn dismiss_all() {
    ST.with(|s| s.borrow_mut().rings.clear());
    store::commit(|d| d.arr_mut("timers").retain(|t| t.s("state") != "ringing"));
    render_overlay(false);
}

fn logged_note(t: &Value) -> String {
    if !t.b("logged") {
        return String::new();
    }
    match timer_tracker(t, &store::data()) {
        Some(tr) => format!(" · logged to “{}”", crate::jv::js_str(tr.g("name"))),
        None => String::new(),
    }
}

fn is_dark() -> bool {
    dom::doc().document_element().and_then(|e| e.get_attribute("data-theme")).as_deref() == Some("dark")
}

fn sync_popup(ringing: &[Value]) {
    let dark = is_dark();
    let rings = ST.with(|s| s.borrow().rings.clone());
    let items: Vec<Value> = if store::setting("popup") == Value::Bool(false) {
        vec![]
    } else {
        let mut v: Vec<Value> = ringing
            .iter()
            .map(|t| {
                json!({
                    "kind": "timer", "id": t.s("id"), "label": "Timer", "title": timer_name(t),
                    "sub": format!("Time's up · {}{}", fmt_ms_time(t.f("endAt")), logged_note(t)), "over": t.g("endAt"),
                    "actions": [{ "a": "add1", "label": "+1 min" }, { "a": "add5", "label": "+5 min" }, { "a": "restart", "label": "Restart" }, { "a": "dismiss", "label": "Dismiss", "primary": true }],
                })
            })
            .collect();
        for al in &rings {
            v.push(if al.quote_id.is_some() {
                let im = al.images.idx(0);
                let img = if truthy(im) { s(img_url(im.s("id"), false)) } else { Value::Null };
                let ratio = if truthy(im) && truthy(im.g("w")) { n(im.f("w") / im.f("h")) } else { Value::Null };
                json!({ "kind": "alarm", "id": al.id, "label": "Quote", "title": al.title, "sub": al.sub, "over": null, "img": img, "imgRatio": ratio, "actions": [{ "a": "dismiss", "label": "Got it", "primary": true }] })
            } else if al.reminder_id.is_some() {
                json!({ "kind": "alarm", "id": al.id, "label": "Reminder", "title": al.title, "sub": al.sub, "over": null, "actions": [{ "a": "dismiss", "label": "Later" }, { "a": "rdone", "label": "Mark done", "primary": true }] })
            } else {
                json!({ "kind": "alarm", "id": al.id, "label": "Alarm", "title": al.title, "sub": al.sub, "over": n(al.at), "actions": [{ "a": "snooze5", "label": "Snooze 5 min" }, { "a": "dismiss", "label": "Dismiss", "primary": true }] })
            });
        }
        v
    };
    let sig = crate::jv::stringify(&json!([dark, items.iter().map(|i| json!([i.g("kind"), i.g("id"), i.g("title"), i.g("sub")])).collect::<Vec<_>>()]));
    let changed = ST.with(|s| {
        let mut s = s.borrow_mut();
        if s.popup_sig == sig {
            false
        } else {
            s.popup_sig = sig;
            true
        }
    });
    if changed {
        js::send("popup_update", json!({ "items": items, "dark": dark }));
    }
}

pub fn render_overlay(force: bool) {
    let Some(root) = dom::by_id("alarm-root") else { return };
    let d = store::data();
    let ringing: Vec<Value> = d.arr("timers").iter().filter(|t| t.s("state") == "ringing").cloned().collect();
    sync_popup(&ringing);
    let rings = ST.with(|s| s.borrow().rings.clone());
    let sig = format!("{}|{}", ringing.iter().map(|t| t.s("id")).collect::<Vec<_>>().join(","), rings.iter().map(|a| a.id.as_str()).collect::<Vec<_>>().join(","));
    if ringing.is_empty() && rings.is_empty() {
        root.set_inner_html("");
        dom::remove_class(&root, "open");
        ST.with(|s| s.borrow_mut().overlay_sig = String::new());
        return;
    }
    let same = ST.with(|s| s.borrow().overlay_sig == sig);
    if same && !force {
        update_overlay_times();
        return;
    }
    ST.with(|s| s.borrow_mut().overlay_sig = sig);
    dom::add_class(&root, "open");
    let mut cards: Vec<String> = ringing
        .iter()
        .map(|t| {
            format!(
                "\n      <div class=\"ring-card\" data-timer=\"{}\">\n        <div class=\"ring-icon\">{}</div>\n        <div class=\"ring-title\">{}</div>\n        <div class=\"ring-sub\">Time's up · {}{}</div>\n        <div class=\"ring-over\" data-over=\"{}\"></div>\n        <div class=\"ring-actions\">\n          <button class=\"btn\" data-ta=\"add1\">+1 min</button>\n          <button class=\"btn\" data-ta=\"add5\">+5 min</button>\n          <button class=\"btn\" data-ta=\"restart\">{}Restart</button>\n          <button class=\"btn primary\" data-ta=\"dismiss\">Dismiss</button>\n        </div>\n      </div>",
                t.s("id"),
                icon("bell", 26),
                esc(&timer_name(t)),
                fmt_ms_time(t.f("endAt")),
                esc(&logged_note(t)),
                crate::jv::js_str(t.g("endAt")),
                icon("restart", 16)
            )
        })
        .collect();
    for a in &rings {
        cards.push(if a.quote_id.is_some() {
            format!(
                "\n      <div class=\"ring-card quote-ring\" data-alarm=\"{}\">\n        <div class=\"ring-icon calm\">{}</div>\n        {}\n        {}\n        {}\n        <div class=\"ring-actions\">\n          <button class=\"btn primary\" data-aa=\"dismiss\">Got it</button>\n        </div>\n      </div>",
                a.id,
                icon("quote", 26),
                images_html(&a.images, "quote-imgs", false, false),
                if a.text.is_empty() { String::new() } else { format!(r#"<blockquote class="quote-text">{}</blockquote>"#, esc(&a.text)) },
                if a.by.is_empty() { String::new() } else { format!(r#"<div class="quote-by">— {}</div>"#, esc(&a.by)) }
            )
        } else if a.reminder_id.is_some() {
            format!(
                "\n      <div class=\"ring-card\" data-alarm=\"{}\">\n        <div class=\"ring-icon\">{}</div>\n        <div class=\"ring-title\">{}</div>\n        <div class=\"ring-sub\">{}</div>\n        <div class=\"ring-actions\">\n          <button class=\"btn\" data-aa=\"dismiss\">Later</button>\n          <button class=\"btn primary\" data-aa=\"rdone\">{}Mark done</button>\n        </div>\n      </div>",
                a.id,
                icon("bell", 26),
                esc(&a.title),
                esc(&a.sub),
                icon("check", 16)
            )
        } else {
            format!(
                "\n      <div class=\"ring-card\" data-alarm=\"{}\">\n        <div class=\"ring-icon\">{}</div>\n        <div class=\"ring-title\">{}</div>\n        <div class=\"ring-sub\">{}</div>\n        <div class=\"ring-over\" data-over=\"{}\"></div>\n        <div class=\"ring-actions\">\n          <button class=\"btn\" data-aa=\"snooze5\">Snooze 5 min</button>\n          <button class=\"btn primary\" data-aa=\"dismiss\">Dismiss</button>\n        </div>\n      </div>",
                a.id,
                icon("bell", 26),
                esc(&a.title),
                esc(&a.sub),
                num(a.at)
            )
        });
    }
    let total = cards.len();
    root.set_inner_html(&format!(
        r#"<div class="ring-stack">{}{}</div>"#,
        cards.join(""),
        if total > 1 { format!(r#"<button class="btn ghost ring-all" data-all>Dismiss all ({total})</button>"#) } else { String::new() }
    ));
    update_overlay_times();
    if let Some(p) = dom::qi(&root, ".btn.primary") {
        dom::focus(&p);
    }
}
fn update_overlay_times() {
    let now = js::now();
    for el in qa_doc("#alarm-root [data-over]") {
        let ms = now - js::plus(&dom::data_s(&el, "over"));
        dom::text(&el, &if ms >= 1000.0 { format!("{} ago", fmt_duration(ms)) } else { "now".into() });
    }
}

/// Run an alarm button: kind "timer" | "alarm", or a = "all".
pub fn alarm_action(kind: &str, id: &str, a: &str) {
    if a == "all" {
        dismiss_all();
        return;
    }
    if kind == "timer" {
        let ringing = store::data().arr("timers").iter().any(|t| t.s("id") == id && t.s("state") == "ringing");
        if !ringing {
            render_overlay(false);
            return;
        }
        match a {
            "dismiss" => dismiss_timer(id),
            "add1" => add_time(id, MIN),
            "add5" => add_time(id, 5.0 * MIN),
            "restart" => restart_timer(id),
            _ => {}
        }
    } else if kind == "alarm" {
        let Some(al) = ST.with(|s| s.borrow().rings.iter().find(|x| x.id == id).cloned()) else {
            render_overlay(false);
            return;
        };
        match a {
            "dismiss" => dismiss_alarm(id),
            "rdone" => {
                dismiss_alarm(id);
                let rid = al.reminder_id.clone().unwrap_or_default();
                let k = date_key(&Dt::now());
                store::commit(move |dd| complete_reminder(dd, &rid, &k));
            }
            "snooze5" => snooze_alarm(id, 5.0),
            _ => {}
        }
    }
    render_overlay(false);
}

/// Page-wide handlers for the overlay and the pop-up (installed once).
pub fn init_handlers() {
    dom::on_forever(&dom::doc(), "click", false, |e| {
        let Some(root) = dom::by_id("alarm-root") else { return };
        let Some(t) = dom::target(&e) else { return };
        if !root.contains(Some(&t)) {
            return;
        }
        if closest(&e, "[data-all]").is_some() {
            alarm_action("", "", "all");
            return;
        }
        if let Some(tb) = closest(&e, "[data-ta]") {
            let id = dom::el_closest(&tb, "[data-timer]").map(|x| dom::data_s(&x, "timer")).unwrap_or_default();
            alarm_action("timer", &id, &dom::data_s(&tb, "ta"));
            return;
        }
        if let Some(ab) = closest(&e, "[data-aa]") {
            let id = dom::el_closest(&ab, "[data-alarm]").map(|x| dom::data_s(&x, "alarm")).unwrap_or_default();
            alarm_action("alarm", &id, &dom::data_s(&ab, "aa"));
        }
    });
    js::expose("__cadencePopupAction", |act| {
        let a = crate::js::from_js(&act);
        alarm_action(a.s("kind"), a.s("id"), a.s("a"));
        wasm_bindgen::JsValue::UNDEFINED
    });
    dom::on_forever(&dom::doc(), "keydown", true, |e| {
        let Some(root) = dom::by_id("alarm-root") else { return };
        if dom::key(&e) == "Escape" && dom::has_class(&root, "open") {
            e.stop_propagation();
            if let Some(first) = dom::qi(&root, "[data-ta=\"dismiss\"], [data-aa=\"dismiss\"]") {
                dom::click(&first);
            }
        }
    });
}

// ---------------------------------------------------------------- main loop

pub fn tick(now: f64) {
    // 1) Timers that reached zero (including ones that ended while the app was closed).
    let d = store::data();
    let due: Vec<Value> = d.arr("timers").iter().filter(|t| t.s("state") == "running" && t.f("endAt") <= now).cloned().collect();
    if !due.is_empty() {
        store::commit(move |d| {
            let snap = d.clone();
            let mut entries = vec![];
            for t in d.arr_mut("timers") {
                if t.s("state") != "running" || t.f("endAt") > now {
                    continue;
                }
                t.set("state", s("ringing"));
                if let Some(e) = timer_entry(&snap, t) {
                    entries.push(e);
                    t.set("logged", Value::Bool(true));
                }
            }
            d.arr_mut("entries").extend(entries);
        });
        let t = &due[0];
        let title = if due.len() > 1 { format!("{} timers are done", due.len()) } else { format!("{} is done", timer_name(t)) };
        ring_new(&title, &format!("Finished at {}", fmt_ms_time(t.f("endAt"))), true);
    }

    // 2) Schedule alarms crossing since the last check (ignore ones missed long ago, e.g. after sleep).
    let nowd = Dt::from_ms(now);
    let key = format!("{}|{}", date_key(&nowd), store::rev());
    let stale = ST.with(|s| s.borrow().cache_key != key);
    if stale {
        let pts = alarm_points(&nowd, 1);
        ST.with(|s| {
            let mut s = s.borrow_mut();
            s.cache_key = key;
            s.cache_pts = pts;
        });
    }
    let last_check = ST.with(|s| s.borrow().last_check);
    let hits: Vec<(f64, crate::schedule::Occ, bool)> =
        ST.with(|s| s.borrow().cache_pts.iter().filter(|p| p.at > last_check && p.at <= now && now - p.at < 10.0 * MIN).map(|p| (p.at, p.occ.clone(), p.start_edge)).collect());
    for (at, o, start_edge) in hits {
        let title = if start_edge { format!("{} starts", o.title) } else { format!("{} ends", o.title) };
        let sub = format!("{} at {} · {} – {}", if start_edge { "Started" } else { "Ended" }, fmt_ms_time(at), fmt_time(&o.start_dt()), fmt_time(&o.end_dt()));
        ST.with(|s| {
            s.borrow_mut().rings.push(Ring { id: new_id(), title: title.clone(), sub: sub.clone(), at, reminder_id: None, quote_id: None, images: json!([]), text: String::new(), by: String::new() })
        });
        ring_new(&title, &sub, true);
    }
    ST.with(|s| s.borrow_mut().last_check = now);

    // 3) Reminders: announce each due date once, at its notify time (or right away if it came due while closed).
    let today = date_key(&nowd);
    let d = store::data();
    let due_rs: Vec<Value> = d
        .arr("reminders")
        .iter()
        .filter(|r| {
            if r.b("archived") {
                return false;
            }
            let due = reminder_due(r);
            if due > today || r.os("notified") == Some(due.as_str()) {
                return false;
            }
            let time = if r.g("time").is_null() { 540.0 } else { r.f("time") };
            due < today || now >= at_minutes(&parse_key(&due), time).ms()
        })
        .cloned()
        .collect();
    if !due_rs.is_empty() {
        let ids: Vec<String> = due_rs.iter().map(|r| r.s("id").to_string()).collect();
        store::commit_with(SILENT, move |d| {
            for r in d.arr_mut("reminders") {
                if ids.iter().any(|i| i == r.s("id")) {
                    let due = reminder_due(r);
                    r.set("notified", s(due));
                }
            }
        });
        for r in &due_rs {
            let due = reminder_due(r);
            let sub = format!("{}{} · it’s on your to-do list", due_label(&due, &today), if r.b("repeat") { format!(" · every {}", interval_label(r)) } else { String::new() });
            let title = crate::jv::js_str(r.g("title"));
            ST.with(|s| {
                s.borrow_mut().rings.push(Ring { id: new_id(), title: title.clone(), sub, at: now, reminder_id: Some(r.s("id").into()), quote_id: None, images: json!([]), text: String::new(), by: String::new() })
            });
            ring_new(&format!("Reminder: {title}"), &format!("{} ({})", due_label(&due, &today), short_date(&due)), false);
        }
    }

    // 3b) Today's quote, once a day at the set time (or on opening Cadence later that day).
    let st = store::settings();
    let qtime = if st.g("quoteTime").is_null() { 540.0 } else { st.f("quoteTime") };
    if st.b("quoteRemind") && store::data().os("quoteNotified") != Some(today.as_str()) && minutes_of(&nowd) >= qtime {
        let g = quote_of_the_day(&nowd);
        let tk = today.clone();
        store::commit_with(SILENT, move |d| d.set("quoteNotified", s(tk)));
        if let Some(g) = g {
            let text = g.s("text").to_string();
            let by = g.s("by").to_string();
            let ring = Ring {
                id: new_id(),
                title: if !text.is_empty() { quote_label(&g) } else { "Your quote".into() },
                sub: if !by.is_empty() { format!("— {by}") } else { "Your daily reminder".into() },
                at: now,
                reminder_id: None,
                quote_id: Some(g.s("id").into()),
                images: if truthy(g.g("images")) { g.g("images").clone() } else { json!([]) },
                text,
                by,
            };
            ST.with(|s| s.borrow_mut().rings.push(ring));
            ring_new("A quote for you", &quote_label(&g), false);
        }
    }

    // 4) Sound loop while a timer or block alarm is ringing (stops after 3 minutes; the card stays).
    let any_ringing = ST.with(|s| s.borrow().rings.iter().any(|a| a.reminder_id.is_none() && a.quote_id.is_none())) || store::data().arr("timers").iter().any(|t| t.s("state") == "ringing");
    let (sound_until, last_sound) = ST.with(|s| {
        let s = s.borrow();
        (s.sound_until, s.last_sound)
    });
    if any_ringing && now < sound_until && now - last_sound > repeat_every() {
        ST.with(|s| s.borrow_mut().last_sound = now);
        play_sound();
    } else if !any_ringing && sound_until != 0.0 {
        ST.with(|s| s.borrow_mut().sound_until = 0.0);
        stop_sound(400.0);
    }
    render_overlay(false);
    update_status(now);
}

/// On startup, timers that finished while closed should ring (without a 3-minute sound loop if long ago).
pub fn init_alarms() {
    let now = js::now();
    let d = store::data();
    let overdue = d.arr("timers").iter().any(|t| t.s("state") == "running" && t.f("endAt") <= now);
    let ringing = d.arr("timers").iter().any(|t| t.s("state") == "ringing");
    ST.with(|s| {
        let mut s = s.borrow_mut();
        s.last_check = now;
        if overdue || ringing {
            s.sound_until = now + 30.0 * 1000.0;
        }
    });
}

fn update_status(now: f64) {
    let d = store::data();
    let timers = d.arr("timers");
    let mut title = "Cadence".to_string();
    let mut progress: Option<f64> = None;
    let mut mode = "normal";
    let tooltip;
    let ringing_t = timers.iter().find(|t| t.s("state") == "ringing");
    let first_ring = ST.with(|s| s.borrow().rings.first().cloned());
    let mut running: Vec<&Value> = timers.iter().filter(|t| t.s("state") == "running").collect();
    running.sort_by(|a, b| a.f("endAt").partial_cmp(&b.f("endAt")).unwrap_or(std::cmp::Ordering::Equal));
    if ringing_t.is_some() || first_ring.is_some() {
        let name = match ringing_t {
            Some(t) => format!("{} is done", timer_name(t)),
            None => {
                let r = first_ring.unwrap();
                if r.title.is_empty() {
                    " is done".into()
                } else {
                    r.title
                }
            }
        };
        title = format!("🔔 {name} — Cadence");
        progress = Some(1.0);
        mode = "error";
        tooltip = name;
    } else if let Some(t) = running.first() {
        let left = t.f("endAt") - now;
        title = format!("{} · {} — Cadence", fmt_clock(left), timer_name(t));
        let dur = t.f("duration");
        progress = Some(if truthy(t.g("duration")) { 1.0 - left / dur } else { 0.0 });
        tooltip = format!("{}: {} left (ends {})", timer_name(t), fmt_clock(left), fmt_ms_time(t.f("endAt")));
    } else {
        let paused = timers.iter().find(|t| t.s("state") == "paused");
        let cur = occurrences_overlapping(&Dt::from_ms(now), 1).into_iter().find(|o| o.start <= now && o.end > now);
        if let Some(p) = paused {
            title = format!("⏸ {} · {} — Cadence", fmt_clock(p.f("remaining")), timer_name(p));
            progress = Some(if truthy(p.g("duration")) { 1.0 - p.f("remaining") / p.f("duration") } else { 0.0 });
            mode = "paused";
        } else if let Some(c) = cur {
            title = format!("{} until {} — Cadence", c.title, fmt_time(&c.end_dt()));
        }
        tooltip = title.replacen(" — Cadence", "", 1);
    }
    let sig = format!("{title}|{}|{mode}|{tooltip}", progress.map(|p| js::to_fixed(p, 3)).unwrap_or_default());
    let changed = ST.with(|s| {
        let mut s = s.borrow_mut();
        if s.last_status == sig {
            false
        } else {
            s.last_status = sig;
            true
        }
    });
    if changed {
        js::send("status", json!({ "title": title, "progress": progress, "mode": mode, "tooltip": tooltip }));
    }
}

/// For tests: the alarm cards currently ringing (not timers).
pub fn rings_json() -> Value {
    ST.with(|s| Value::Array(s.borrow().rings.iter().map(|r| json!({ "id": r.id, "title": r.title, "sub": r.sub, "at": r.at, "reminderId": r.reminder_id, "quoteId": r.quote_id })).collect()))
}
