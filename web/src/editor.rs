//! Create / edit dialog for schedule blocks (one-time events and weekly routines).

use crate::colorpicker::{read_swatch, swatches};
use crate::dom::{self, field, field_val, qa, qi};
use crate::images::{bind_image_fields, image_field, images_busy, read_images};
use crate::js::Dt;
use crate::jv::{n, s, truthy, JMut, J};
use crate::schedule::{block_length, crosses_midnight, delete_routine, edit_routine, get_event, get_routine, js_eq, norm_field, Occ};
use crate::store::{self, new_id, UNDO};
use crate::ui::{choose_scope, open_modal, toast, toast_undo, Action, Modal, ModalOpts};
use crate::util::{date_key, esc, fmt_date_opts, fmt_duration_opt, hhmm_to_min, min_to_hhmm, parse_key, DAY_LETTER, DAY_NAMES, MIN};
use serde_json::{json, Map, Value};
use std::cell::RefCell;
use std::rc::Rc;
use web_sys::Element;

const ALL_DAYS: [i64; 7] = [0, 1, 2, 3, 4, 5, 6];

/// New blocks get the first palette color not already used by the routine, so blocks are easy to tell apart.
fn next_color() -> Value {
    let today = date_key(&Dt::now());
    let d = store::data();
    let used: Vec<&Value> = d.arr("routines").iter().filter(|r| !truthy(r.g("until")) || r.s("until") >= today.as_str()).map(|r| r.g("color")).collect();
    match (0..8).find(|c| !used.iter().any(|u| js_eq(u, &n(*c as f64)))) {
        Some(c) => n(c as f64),
        None => n((d.arr("routines").len() % 8) as f64),
    }
}
fn same_set(a: &[i64], b: &[i64]) -> bool {
    a.len() == b.len() && a.iter().all(|x| b.contains(x))
}
fn days_of(v: &Value) -> Vec<i64> {
    v.as_list().iter().filter_map(|x| x.as_f64()).map(|x| x as i64).collect()
}

#[derive(Default)]
pub struct EditorOpts {
    pub occ: Option<Occ>,
    pub date: Option<String>,
    pub start: Option<f64>,
    pub end: Option<f64>,
    pub routine_id: Option<String>,
    pub new_routine: bool,
    pub days: Option<Vec<i64>>,
    pub repeat: Option<String>,
}

struct State {
    days: Vec<i64>,
    repeat: String,
}

/// Open the block editor.
///  { date, start, end } -> new block; { occ } -> edit an occurrence shown on the calendar;
///  { routine_id } -> edit a routine as a whole (weekly routine page);
///  { new_routine, days, start, end } -> new routine from the weekly template.
pub fn open_block_editor(opts: EditorOpts) -> Modal {
    let occ = opts.occ.clone();
    let routine = match &occ {
        Some(o) if o.kind == "routine" => get_routine(&o.id),
        Some(_) => None,
        None => opts.routine_id.as_deref().and_then(get_routine),
    };
    let event = match &occ {
        Some(o) if o.kind == "event" => get_event(&o.id),
        _ => None,
    };
    let is_new = routine.is_none() && event.is_none();
    let whole_routine = opts.routine_id.is_some(); // editing from the weekly routine page

    let date = occ.as_ref().map(|o| o.date.clone()).or(opts.date.clone()).filter(|d| !d.is_empty()).unwrap_or_else(|| date_key(&Dt::now()));
    let r = routine.clone().unwrap_or(Value::Null);
    let ev = event.clone().unwrap_or(Value::Null);
    let title = match &occ {
        Some(o) => o.title.clone(),
        None => if r.g("title").is_null() { String::new() } else { crate::jv::js_str(r.g("title")) },
    };
    let start = occ.as_ref().map(|o| o.start_min).or(r.of("start")).or(opts.start).unwrap_or(9.0 * 60.0);
    let end = occ.as_ref().map(|o| o.end_min).or(r.of("end")).or(opts.end).unwrap_or(opts.start.unwrap_or(9.0 * 60.0) + 60.0);
    let color = match &occ {
        Some(o) if !o.color.is_null() => o.color.clone(),
        _ if !r.g("color").is_null() => r.g("color").clone(),
        _ if !ev.g("color").is_null() => ev.g("color").clone(),
        _ => next_color(),
    };
    let notes = match &occ {
        Some(o) => o.notes.clone(),
        None => if r.g("notes").is_null() { String::new() } else { crate::jv::js_str(r.g("notes")) },
    };
    let images = match &occ {
        Some(o) => o.images.clone(),
        None if !r.g("images").is_null() => r.g("images").clone(),
        None if !ev.g("images").is_null() => ev.g("images").clone(),
        None => json!([]),
    };
    let alarm_start = occ.as_ref().map(|o| o.alarm_start).unwrap_or(r.b("alarmStart"));
    let alarm_end = occ.as_ref().map(|o| o.alarm_end).unwrap_or(r.b("alarmEnd"));
    let mut days = if routine.is_some() {
        days_of(r.g("days"))
    } else if let Some(d) = &opts.days {
        d.clone()
    } else {
        vec![parse_key(&date).dow() as i64]
    };
    let mut repeat = if routine.is_some() || opts.new_routine {
        if same_set(&days, &ALL_DAYS) {
            "daily".to_string()
        } else {
            "custom".to_string()
        }
    } else {
        opts.repeat.clone().unwrap_or_else(|| "once".into())
    };
    if repeat == "daily" {
        days = ALL_DAYS.to_vec();
    }
    let _ = &mut repeat;

    let title_text = if is_new {
        if opts.new_routine {
            "New routine block"
        } else {
            "New block"
        }
    } else if routine.is_some() {
        if whole_routine {
            "Edit routine block"
        } else {
            "Edit block"
        }
    } else {
        "Edit block"
    };
    let show_once = routine.is_none() && !opts.new_routine; // a routine can't be turned into a one-off

    let part_of = match (&occ, &routine) {
        (Some(o), Some(_)) if !whole_routine => format!(
            r#"<div class="hint">Part of a weekly routine · {}{}</div>"#,
            esc(&fmt_date_opts(&parse_key(&date), json!({ "weekday": "long", "month": "long", "day": "numeric" }))),
            if o.modified { " · changed for this day" } else { "" }
        ),
        _ => String::new(),
    };
    let body = format!(
        "\n    <form class=\"form\" autocomplete=\"off\">\n      <label class=\"field\">\n        <span>Title</span>\n        <input type=\"text\" name=\"title\" maxlength=\"80\" placeholder=\"e.g. Sleep, Work, Gym\" value=\"{}\" autofocus>\n      </label>\n      <div class=\"field\">\n        <span>Repeat</span>\n        <div class=\"seg\" data-repeat>\n          {}\n          <button type=\"button\" data-r=\"daily\">Every day</button>\n          <button type=\"button\" data-r=\"custom\">Specific days</button>\n        </div>\n      </div>\n      <div class=\"field\" data-days-row>\n        <span>On</span>\n        <div class=\"day-toggles\">{}</div>\n        <div class=\"quick-days\"><button type=\"button\" class=\"link\" data-q=\"wk\">Weekdays</button><button type=\"button\" class=\"link\" data-q=\"we\">Weekends</button></div>\n      </div>\n      <label class=\"field\" data-date-row>\n        <span>Date</span>\n        <input type=\"date\" name=\"date\" value=\"{}\" required>\n      </label>\n      <div class=\"field-row\">\n        <label class=\"field\"><span>Start</span><input type=\"time\" name=\"start\" value=\"{}\" required></label>\n        <label class=\"field\"><span>End</span><input type=\"time\" name=\"end\" value=\"{}\" required></label>\n      </div>\n      <div class=\"hint\" data-len></div>\n      <div class=\"field\"><span>Color</span>{}</div>\n      <div class=\"field\">\n        <span>Alarm</span>\n        <div class=\"checks\">\n          <label class=\"check\"><input type=\"checkbox\" name=\"alarmStart\" {}><span>Ring when it starts</span></label>\n          <label class=\"check\"><input type=\"checkbox\" name=\"alarmEnd\" {}><span>Ring when it ends</span></label>\n        </div>\n      </div>\n      <label class=\"field\"><span>Notes</span><textarea name=\"notes\" rows=\"2\" placeholder=\"Optional · paste a picture here too\">{}</textarea></label>\n      {}\n      {part_of}\n      <div class=\"form-error\" data-err></div>\n    </form>",
        esc(&title),
        if show_once { r#"<button type="button" data-r="once">Once</button>"# } else { "" },
        ALL_DAYS.iter().map(|&d| format!(r#"<button type="button" class="day-toggle" data-day="{d}" title="{0}" aria-label="{0}">{1}</button>"#, DAY_NAMES[d as usize], DAY_LETTER[d as usize])).collect::<String>(),
        date,
        min_to_hhmm(start),
        min_to_hhmm(end),
        swatches("color", &color),
        if alarm_start { "checked" } else { "" },
        if alarm_end { "checked" } else { "" },
        esc(&notes),
        image_field("images", &images),
    );

    let st = Rc::new(RefCell::new(State { days, repeat }));
    let ctx = Rc::new(Ctx { occ, routine, event, is_new, whole_routine, date: date.clone(), st: st.clone() });

    let mut actions = vec![];
    if !is_new {
        let c = ctx.clone();
        actions.push(Action::new("Delete", "danger-ghost").left().icon("trash").click(move |m| {
            m.close_null();
            do_delete(c.clone());
            true
        }));
    }
    actions.push(Action::new("Cancel", "ghost"));
    {
        let c = ctx.clone();
        actions.push(Action::new(if is_new { "Create" } else { "Save" }, "primary").click(move |m| !save(&c, m)));
    }

    open_modal(ModalOpts { title: title_text.into(), body, actions, width: 480, ..Default::default() }, move |el, m| mount(el, m, st, date))
}

struct Ctx {
    occ: Option<Occ>,
    routine: Option<Value>,
    event: Option<Value>,
    is_new: bool,
    whole_routine: bool,
    #[allow(dead_code)]
    date: String,
    st: Rc<RefCell<State>>,
}

fn mount(el: &Element, m: &Modal, st: Rc<RefCell<State>>, date: String) {
    bind_image_fields(&m.0.scope, el);
    let seg_btns = qa(el, "[data-r]");
    let days_row = qi(el, "[data-days-row]").unwrap();
    let date_row = qi(el, "[data-date-row]").unwrap();
    let sync = {
        let (el, st, seg_btns) = (el.clone(), st.clone(), seg_btns.clone());
        Rc::new(move || {
            let s = st.borrow();
            for b in &seg_btns {
                dom::toggle(b, "on", dom::data_s(b, "r") == s.repeat);
            }
            dom::set_hidden(&days_row, s.repeat != "custom");
            dom::set_hidden(&date_row, s.repeat != "once");
            for b in qa(&el, "[data-day]") {
                let d: i64 = dom::data_s(&b, "day").parse().unwrap_or(-1);
                dom::toggle(&b, "on", s.days.contains(&d));
            }
        })
    };
    for b in &seg_btns {
        let (st, sync, el2, b2, date) = (st.clone(), sync.clone(), el.clone(), b.clone(), date.clone());
        m.on(b, "click", move |_| {
            {
                let mut s = st.borrow_mut();
                s.repeat = dom::data_s(&b2, "r");
                if s.repeat == "daily" {
                    s.days = ALL_DAYS.to_vec();
                }
                if s.repeat == "custom" && same_set(&s.days, &ALL_DAYS) {
                    let dv = field_val(&el2, "date");
                    s.days = vec![parse_key(if dv.is_empty() { &date } else { &dv }).dow() as i64];
                }
            }
            sync();
        });
    }
    for b in qa(el, "[data-day]") {
        let (st, sync, b2) = (st.clone(), sync.clone(), b.clone());
        m.on(&b, "click", move |_| {
            let d: i64 = dom::data_s(&b2, "day").parse().unwrap_or(0);
            {
                let mut s = st.borrow_mut();
                if s.days.contains(&d) {
                    s.days.retain(|x| *x != d);
                } else {
                    s.days.push(d);
                    // [...].sort() sorts as text; single digits sort the same as numbers.
                    s.days.sort();
                }
            }
            sync();
        });
    }
    for b in qa(el, "[data-q]") {
        let (st, sync, b2) = (st.clone(), sync.clone(), b.clone());
        m.on(&b, "click", move |_| {
            st.borrow_mut().days = if dom::data_s(&b2, "q") == "wk" { vec![1, 2, 3, 4, 5] } else { vec![0, 6] };
            sync();
        });
    }
    let len_el = qi(el, "[data-len]").unwrap();
    let upd_len = {
        let el = el.clone();
        Rc::new(move || {
            let s = hhmm_to_min(&field_val(&el, "start"));
            let e = hhmm_to_min(&field_val(&el, "end"));
            let (Some(s), Some(e)) = (s, e) else {
                dom::text(&len_el, "");
                return;
            };
            if s == e {
                dom::text(&len_el, "Start and end are the same time");
                return;
            }
            dom::text(&len_el, &format!("{}{}", fmt_duration_opt(block_length(s, e) * MIN, false), if crosses_midnight(s, e) { " · ends the next day" } else { "" }));
        })
    };
    for name in ["start", "end"] {
        if let Some(f) = field(el, name) {
            let u = upd_len.clone();
            m.on(&f, "input", move |_| u());
        }
    }
    upd_len();
    sync();
}

struct Read {
    title: String,
    date: String,
    start: Option<f64>,
    end: Option<f64>,
    color: Value,
    notes: String,
    images: Value,
    alarm_start: bool,
    alarm_end: bool,
}
fn read(el: &Element) -> Read {
    Read {
        title: field_val(el, "title").trim().to_string(),
        date: field_val(el, "date"),
        start: hhmm_to_min(&field_val(el, "start")),
        end: hhmm_to_min(&field_val(el, "end")),
        color: read_swatch(el, "color", n(0.0)),
        notes: field_val(el, "notes").trim().to_string(),
        images: read_images(el, "images"),
        alarm_start: field(el, "alarmStart").is_some_and(|f| dom::checked(&f)),
        alarm_end: field(el, "alarmEnd").is_some_and(|f| dom::checked(&f)),
    }
}
fn fail(el: &Element, msg: &str) -> bool {
    if let Some(e) = qi(el, "[data-err]") {
        dom::text(&e, msg);
    }
    false
}

/// Returns true when the dialog should close.
fn save(c: &Rc<Ctx>, m: &Modal) -> bool {
    let el = m.el();
    if images_busy(&el) {
        return fail(&el, "One moment, the picture is still being added.");
    }
    let nr = read(&el);
    if nr.title.is_empty() {
        return fail(&el, "Give this block a title.");
    }
    let (Some(start), Some(end)) = (nr.start, nr.end) else { return fail(&el, "Enter a start and end time.") };
    if start == end {
        return fail(&el, "End time must be different from the start time.");
    }
    let (repeat, vdays) = {
        let s = c.st.borrow();
        (s.repeat.clone(), s.days.clone())
    };
    if repeat == "once" && nr.date.is_empty() {
        return fail(&el, "Pick a date.");
    }
    if repeat != "once" && vdays.is_empty() {
        return fail(&el, "Pick at least one day.");
    }
    let mut days = if repeat == "daily" { ALL_DAYS.to_vec() } else { vdays.clone() };
    days.sort();
    let days_v = Value::Array(days.iter().map(|d| n(*d as f64)).collect());
    let fields = crate::obj! {
        "title" => nr.title.clone(), "start" => n(start), "end" => n(end), "color" => nr.color.clone(), "notes" => nr.notes.clone(),
        "images" => nr.images.clone(), "alarmStart" => nr.alarm_start, "alarmEnd" => nr.alarm_end,
    };
    let with = |head: Vec<(&str, Value)>| {
        let mut o = Map::new();
        for (k, v) in head {
            o.insert(k.into(), v);
        }
        for (k, v) in fields.as_object().unwrap() {
            o.insert(k.clone(), v.clone());
        }
        Value::Object(o)
    };

    if c.is_new {
        let item = if repeat == "once" {
            with(vec![("id", s(new_id())), ("date", s(&nr.date))])
        } else {
            with(vec![("id", s(new_id())), ("days", days_v.clone()), ("since", Value::Null), ("until", Value::Null)])
        };
        let once = repeat == "once";
        store::commit(move |d| d.arr_mut(if once { "events" } else { "routines" }).push(item));
        m.close_null();
        toast(&if once { format!("Added “{}”", nr.title) } else { format!("Added “{}” to your weekly routine", nr.title) });
        return true;
    }

    if let Some(event) = &c.event {
        let eid = event.s("id").to_string();
        let routine_item = with(vec![("id", s(new_id())), ("days", days_v.clone()), ("since", Value::Null), ("until", Value::Null)]);
        let (once, date, f2) = (repeat == "once", nr.date.clone(), fields.clone());
        store::commit_with(UNDO, move |d| {
            if d.find_mut("events", &eid).is_none() {
                return;
            }
            if once {
                let e = d.find_mut("events", &eid).unwrap();
                for (k, v) in f2.as_object().unwrap() {
                    e.set(k, v.clone());
                }
                e.set("date", s(date));
            } else {
                d.arr_mut("events").retain(|x| x.s("id") != eid);
                d.arr_mut("routines").push(routine_item);
            }
        });
        m.close_null();
        if repeat != "once" {
            toast_undo(&format!("“{}” now repeats weekly", nr.title));
        }
        return true;
    }

    // Routine
    let routine = c.routine.clone().unwrap_or(Value::Null);
    let days_changed = !same_set(&days, &days_of(routine.g("days")));
    let mut changes = Map::new();
    let occ = c.occ.clone();
    for (k, v) in fields.as_object().unwrap() {
        let base: Value = match k.as_str() {
            "start" => {
                if c.whole_routine {
                    routine.g("start").clone()
                } else {
                    n(occ.as_ref().map(|o| o.start_min).unwrap_or(f64::NAN))
                }
            }
            "end" => {
                if c.whole_routine {
                    routine.g("end").clone()
                } else {
                    n(occ.as_ref().map(|o| o.end_min).unwrap_or(f64::NAN))
                }
            }
            _ => {
                if c.whole_routine {
                    routine.g(k).clone()
                } else {
                    occ_field(occ.as_ref(), k)
                }
            }
        };
        if !js_eq(&norm_field(k, v), &norm_field(k, &base)) {
            changes.insert(k.clone(), v.clone());
        }
    }
    if days_changed {
        changes.insert("days".into(), days_v);
    }
    if changes.is_empty() {
        m.close_null();
        return true;
    }
    let rid = routine.s("id").to_string();
    if c.whole_routine {
        store::commit_with(UNDO, move |d| edit_routine(d, &rid, None, &changes, "all"));
        m.close_null();
        return true;
    }
    m.close_null();
    let date = occ.map(|o| o.date).unwrap_or_default();
    wasm_bindgen_futures::spawn_local(async move {
        let Some(scope) = choose_scope("Edit", !days_changed).await else { return };
        store::commit_with(UNDO, move |d| edit_routine(d, &rid, Some(&date), &changes, &scope));
        toast_undo("Schedule updated");
    });
    true
}

/// A field of an occurrence, as the JS object would have it.
fn occ_field(o: Option<&Occ>, k: &str) -> Value {
    let Some(o) = o else { return Value::Null };
    match k {
        "title" => s(&o.title),
        "color" => o.color.clone(),
        "notes" => s(&o.notes),
        "images" => o.images.clone(),
        "alarmStart" => Value::Bool(o.alarm_start),
        "alarmEnd" => Value::Bool(o.alarm_end),
        _ => Value::Null,
    }
}

fn do_delete(c: Rc<Ctx>) {
    wasm_bindgen_futures::spawn_local(async move {
        if let Some(event) = &c.event {
            let eid = event.s("id").to_string();
            store::commit_with(UNDO, move |d| d.arr_mut("events").retain(|x| x.s("id") != eid));
            toast_undo(&format!("Deleted “{}”", crate::jv::js_str(event.g("title"))));
            return;
        }
        let Some(routine) = &c.routine else { return };
        let rid = routine.s("id").to_string();
        if c.whole_routine {
            store::commit_with(UNDO, move |d| delete_routine(d, &rid, None, "all"));
            toast_undo(&format!("Deleted “{}” from your routine", crate::jv::js_str(routine.g("title"))));
            return;
        }
        let Some(scope) = choose_scope("Delete", true).await else { return };
        let date = c.occ.as_ref().map(|o| o.date.clone()).unwrap_or_default();
        let sc = scope.clone();
        store::commit_with(UNDO, move |d| delete_routine(d, &rid, Some(&date), &sc));
        toast_undo(if scope == "one" { "Removed for this day" } else { "Deleted" });
    });
}

/// Move/resize from a drag on the calendar.
pub async fn apply_drag(occ: Occ, start_min: f64, end_min: f64, date: Option<String>) -> bool {
    if occ.kind == "event" {
        let id = occ.id.clone();
        store::commit_with(UNDO, move |d| {
            if let Some(e) = d.find_mut("events", &id) {
                e.set("start", n(start_min));
                e.set("end", n(end_min));
                if let Some(dt) = date.filter(|x| !x.is_empty()) {
                    e.set("date", s(dt));
                }
            }
        });
        toast_undo(&format!("Moved “{}”", occ.title));
        return true;
    }
    let Some(scope) = choose_scope("Change", true).await else { return false };
    let mut changes = Map::new();
    changes.insert("start".into(), n(start_min));
    changes.insert("end".into(), n(end_min));
    let (id, dk) = (occ.id.clone(), occ.date.clone());
    store::commit_with(UNDO, move |d| edit_routine(d, &id, Some(&dk), &changes, &scope));
    toast_undo("Schedule updated");
    true
}
