//! Calendar: Day / Week / Month / Year views with drag-to-create, drag-to-move and drag-to-resize.

use crate::dom::{self, qa, qi, Scope};
use crate::editor::{apply_drag, open_block_editor, EditorOpts};
use crate::goals::active_goals;
use crate::js::{num, Dt};
use crate::jv::J;
use crate::schedule::{occurrences_anchored, occurrences_overlapping};
use crate::store;
use crate::timegrid::{bind_grid_drag, time_grid_html, update_now_line, DropFut, Handlers, HH};
use crate::todo::reminder_due;
use crate::util::{add_days, add_months, color_var, date_key, esc, fmt_date_opts, fmt_range, fmt_time_opt, icon, minutes_of, parse_key, same_day, start_of_day, start_of_week, DAY_LETTER, DAY_SHORT, MONTHS, MONTHS_SHORT};
use serde_json::json;
use std::cell::RefCell;
use std::rc::Rc;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::Element;

pub struct Cal {
    pub view: String,
    pub anchor: Dt,
    pub scroll_top: Option<f64>,
    pub heat_tracker: String,
}
struct Ro {
    obs: web_sys::ResizeObserver,
    _cb: Closure<dyn FnMut()>,
}
thread_local! {
    pub static CAL: RefCell<Cal> = RefCell::new(Cal { view: "week".into(), anchor: start_of_day(&Dt::now()), scroll_top: None, heat_tracker: String::new() });
    static ROOT: RefCell<Option<Element>> = const { RefCell::new(None) };
    static RO: RefCell<Option<Ro>> = const { RefCell::new(None) };
}

fn view() -> String {
    CAL.with(|c| c.borrow().view.clone())
}
fn anchor() -> Dt {
    CAL.with(|c| c.borrow().anchor.clone())
}
pub fn set_view(v: &str) {
    CAL.with(|c| c.borrow_mut().view = v.to_string());
}
pub fn set_anchor(d: Dt) {
    CAL.with(|c| c.borrow_mut().anchor = d);
}
pub fn go_to_day(date: &Dt, v: &str) {
    set_anchor(start_of_day(date));
    set_view(v);
}

fn title() -> String {
    let a = anchor();
    match view().as_str() {
        "day" => a.locale_date(&json!({ "weekday": "long", "month": "long", "day": "numeric", "year": "numeric" })),
        "week" => {
            let s = start_of_week(&a);
            let e = add_days(&s, 6.0);
            let (sm, em) = (s.m() as usize, e.m() as usize);
            if sm == em {
                format!("{} {} – {}, {}", MONTHS[sm], num(s.d()), num(e.d()), num(e.y()))
            } else if s.y() == e.y() {
                format!("{} {} – {} {}, {}", MONTHS_SHORT[sm], num(s.d()), MONTHS_SHORT[em], num(e.d()), num(e.y()))
            } else {
                format!("{} {}, {} – {} {}, {}", MONTHS_SHORT[sm], num(s.d()), num(s.y()), MONTHS_SHORT[em], num(e.d()), num(e.y()))
            }
        }
        "month" => format!("{} {}", MONTHS[a.m() as usize], num(a.y())),
        _ => num(a.y()),
    }
}

pub fn step(dir: f64) {
    let a = anchor();
    let next = match view().as_str() {
        "day" => add_days(&a, dir),
        "week" => add_days(&a, 7.0 * dir),
        "month" => add_months(&a, dir),
        _ => Dt::ymd(a.y() + dir, a.m(), 1.0),
    };
    set_anchor(next);
}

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

pub fn render(container: &Element) {
    let sc = super::fresh_scope();
    ROOT.with(|r| *r.borrow_mut() = Some(container.clone()));
    disconnect_ro();
    let v = view();
    let seg: String = ["day", "week", "month", "year"]
        .iter()
        .map(|x| {
            let up = x[..1].to_uppercase();
            format!(r#"<button data-view="{x}" class="{}" title="{up}">{up}{}</button>"#, if v == *x { "on" } else { "" }, &x[1..])
        })
        .collect();
    container.set_inner_html(&format!(
        "\n    <div class=\"page cal-page\">\n      <header class=\"toolbar\">\n        <div class=\"tb-left\">\n          <button class=\"btn\" data-nav=\"today\" title=\"Go to today (T)\">Today</button>\n          <div class=\"nav-pair\">\n            <button class=\"icon-btn\" data-nav=\"prev\" aria-label=\"Previous\" title=\"Previous (←)\">{}</button>\n            <button class=\"icon-btn\" data-nav=\"next\" aria-label=\"Next\" title=\"Next (→)\">{}</button>\n          </div>\n          <h1 class=\"cal-title\">{}</h1>\n        </div>\n        <div class=\"tb-right\">\n          {}\n          <div class=\"seg\" role=\"tablist\">{seg}</div>\n          <button class=\"btn primary\" data-new>{}New</button>\n        </div>\n      </header>\n      <div class=\"cal-body\" data-body></div>\n    </div>",
        icon("left", 18),
        icon("right", 18),
        esc(&title()),
        if v == "year" { heat_select() } else { String::new() },
        icon("plus", 16)
    ));
    let body = qi(container, "[data-body]").unwrap();
    match v.as_str() {
        "day" => render_time_grid(&sc, &body, vec![anchor()]),
        "week" => {
            let s = start_of_week(&anchor());
            render_time_grid(&sc, &body, (0..7).map(|i| add_days(&s, i as f64)).collect())
        }
        "month" => render_month(&sc, &body),
        _ => render_year(&sc, &body),
    }

    if let Some(tb) = qi(container, ".toolbar") {
        sc.on(&tb, "click", |e| {
            if let Some(nav) = dom::closest(&e, "[data-nav]") {
                let which = dom::data_s(&nav, "nav");
                if which == "today" {
                    set_anchor(start_of_day(&Dt::now()));
                } else {
                    step(if which == "prev" { -1.0 } else { 1.0 });
                }
                rerender();
                return;
            }
            if let Some(vb) = dom::closest(&e, "[data-view]") {
                set_view(&dom::data_s(&vb, "view"));
                rerender();
                return;
            }
            if dom::closest(&e, "[data-new]").is_some() {
                let base = default_new_date();
                let now = Dt::now();
                let start = if same_day(&base, &now) { (23.0 * 60.0f64).min(((minutes_of(&now) + 1.0) / 30.0).ceil() * 30.0) } else { 9.0 * 60.0 };
                open_block_editor(EditorOpts { date: Some(date_key(&base)), start: Some(start), end: Some((start + 60.0) % 1440.0), ..Default::default() });
            }
        });
    }
    if let Some(hs) = qi(container, "[data-heat]") {
        let h2 = hs.clone();
        sc.on(&hs, "change", move |_| {
            CAL.with(|c| c.borrow_mut().heat_tracker = dom::val(&h2));
            rerender();
        });
    }
}

/// Today if it's in the period on screen, otherwise the first day of that period.
fn default_new_date() -> Dt {
    let a = anchor();
    let now = start_of_day(&Dt::now());
    match view().as_str() {
        "day" => a,
        "week" => {
            if same_day(&start_of_week(&a), &start_of_week(&now)) {
                now
            } else {
                start_of_week(&a)
            }
        }
        "month" => {
            if a.m() == now.m() && a.y() == now.y() {
                now
            } else {
                Dt::ymd(a.y(), a.m(), 1.0)
            }
        }
        _ => {
            if a.y() == now.y() {
                now
            } else {
                Dt::ymd(a.y(), 0.0, 1.0)
            }
        }
    }
}

pub fn tick() -> bool {
    let r = ROOT.with(|r| r.borrow().clone());
    update_now_line(r.as_ref());
    false
}

pub fn unmount() {
    disconnect_ro();
    ROOT.with(|r| *r.borrow_mut() = None);
}

// ---------------------------------------------------------------- time grid
fn render_time_grid(sc: &Scope, body: &Element, days: Vec<Dt>) {
    let occs = occurrences_overlapping(&days[0], days.len() as i32);
    body.set_inner_html(&time_grid_html(&days, &occs, false));
    if let Some(scroll) = qi(body, "[data-scroll]") {
        // Open at the preferred hour, or earlier if that would hide the current time.
        let now_d = Dt::now();
        let pref = store::setting("scrollHour").as_f64().unwrap_or(f64::NAN);
        let hour = if days.iter().any(|d| same_day(d, &now_d)) { pref.min(0f64.max(now_d.h() - 1.0)) } else { pref };
        let st = CAL.with(|c| c.borrow().scroll_top).unwrap_or_else(|| 0f64.max(hour * HH - 10.0));
        dom::set_scroll_top(&scroll, st);
        let s2 = scroll.clone();
        sc.on(&scroll, "scroll", move |_| CAL.with(|c| c.borrow_mut().scroll_top = Some(dom::scroll_top(&s2))));
    }
    for b in qa(body, "[data-goto]") {
        let b2 = b.clone();
        sc.on(&b, "click", move |_| {
            go_to_day(&parse_key(&dom::data_s(&b2, "goto")), "day");
            rerender();
        });
    }
    let d2 = days.clone();
    bind_grid_drag(
        sc,
        body,
        days,
        occs,
        Handlers {
            can_change_day: Rc::new(|o| o.kind == "event"),
            on_create: Rc::new(move |col, s, e, _| {
                open_block_editor(EditorOpts { date: Some(date_key(&d2[col])), start: Some(s), end: Some(e), ..Default::default() });
            }),
            on_open: Rc::new(|occ| {
                open_block_editor(EditorOpts { occ: Some(occ), ..Default::default() });
            }),
            on_drop: Rc::new(|occ, res| -> DropFut { Box::pin(apply_drag(occ, res.start_min, res.end_min, res.date)) }),
            redraw: Rc::new(rerender),
        },
    );
}

// ---------------------------------------------------------------- month
fn render_month(sc: &Scope, body: &Element) {
    let a = anchor();
    let first = Dt::ymd(a.y(), a.m(), 1.0);
    let grid_start = start_of_week(&first);
    let today = Dt::now();
    let occs = occurrences_anchored(&grid_start, 42);
    let d = store::data();
    let mut cells = String::new();
    for i in 0..42 {
        let day = add_days(&grid_start, i as f64);
        let k = date_key(&day);
        let items: Vec<&crate::schedule::Occ> = occs.iter().filter(|o| o.date == k).collect();
        // Reminders show on their next due date.
        let rems: Vec<&serde_json::Value> = d.arr("reminders").iter().filter(|r| !r.b("archived") && reminder_due(r) == k).collect();
        // Active goals show on their target date.
        let goals: Vec<serde_json::Value> = active_goals().into_iter().filter(|g| !g.s("due").is_empty() && g.s("due") == k).collect();
        let num_label = if day.d() == 1.0 { format!("{} 1", MONTHS_SHORT[day.m() as usize]) } else { num(day.d()) };
        cells += &format!(
            "<div class=\"mc {} {}\" data-date=\"{k}\">\n      <button class=\"mc-num\" data-goto=\"{k}\" title=\"Open day\">{num_label}</button>\n      <div class=\"mc-items\">{}{}{}</div>\n      <button class=\"mc-more\" data-goto=\"{k}\" hidden></button>\n    </div>",
            if day.m() != a.m() { "other" } else { "" },
            if same_day(&day, &today) { "today" } else { "" },
            goals
                .iter()
                .map(|g| format!(
                    r#"<button class="chip goal-chip" data-goal-chip="{}" style="--gc:{}" title="Goal target: {}">{}<span class="chip-title">{}</span></button>"#,
                    g.s("id"),
                    color_var(g.g("color")),
                    esc(&crate::jv::js_str(g.g("title"))),
                    icon("goal", 11),
                    esc(&crate::jv::js_str(g.g("title")))
                ))
                .collect::<String>(),
            rems.iter()
                .map(|r| format!(
                    r#"<button class="chip reminder" data-rem="{}" title="Reminder: {}">{}<span class="chip-title">{}</span></button>"#,
                    r.s("id"),
                    esc(&crate::jv::js_str(r.g("title"))),
                    icon("bell", 11),
                    esc(&crate::jv::js_str(r.g("title")))
                ))
                .collect::<String>(),
            items
                .iter()
                .map(|o| format!(
                    "<button class=\"chip {}\" data-key=\"{}\" style=\"--c:{}\" title=\"{} · {}\">\n        <i></i><span class=\"chip-time\">{}</span><span class=\"chip-title\">{}</span></button>",
                    o.kind,
                    esc(&o.key),
                    color_var(&o.color),
                    esc(&o.title),
                    esc(&fmt_range(&o.start_dt(), &o.end_dt())),
                    fmt_time_opt(&o.start_dt(), true),
                    esc(&o.title)
                ))
                .collect::<String>()
        );
    }
    body.set_inner_html(&format!(
        "\n    <div class=\"month\">\n      <div class=\"month-head\">{}</div>\n      <div class=\"month-grid\">{cells}</div>\n    </div>",
        DAY_SHORT.iter().map(|d| format!("<div>{d}</div>")).collect::<String>()
    ));
    let occs = Rc::new(occs);
    if let Some(mg) = qi(body, ".month-grid") {
        sc.on(&mg, "click", move |e| {
            if let Some(rem) = dom::closest(&e, "[data-rem]") {
                super::todo::open_reminder_editor(Some(dom::data_s(&rem, "rem")));
                return;
            }
            if let Some(gc) = dom::closest(&e, "[data-goal-chip]") {
                super::goals::open_goal_editor(Some(dom::data_s(&gc, "goal-chip")));
                return;
            }
            if let Some(chip) = dom::closest(&e, ".chip") {
                let key = dom::data_s(&chip, "key");
                if let Some(o) = occs.iter().find(|o| o.key == key).cloned() {
                    open_block_editor(EditorOpts { occ: Some(o), ..Default::default() });
                } else {
                    open_block_editor(EditorOpts::default());
                }
                return;
            }
            if let Some(g) = dom::closest(&e, "[data-goto]") {
                go_to_day(&parse_key(&dom::data_s(&g, "goto")), "day");
                rerender();
                return;
            }
            if let Some(cell) = dom::closest(&e, ".mc") {
                open_block_editor(EditorOpts { date: Some(dom::data_s(&cell, "date")), start: Some(9.0 * 60.0), end: Some(10.0 * 60.0), ..Default::default() });
            }
        });
    }
    fit_month(body);
    let b2 = body.clone();
    let cb = Closure::<dyn FnMut()>::new(move || fit_month(&b2));
    if let Ok(obs) = web_sys::ResizeObserver::new(cb.as_ref().unchecked_ref()) {
        obs.observe(body);
        RO.with(|r| *r.borrow_mut() = Some(Ro { obs, _cb: cb }));
    }
}

/// Show as many chips as fit in each cell; the rest collapse into "+N more".
fn fit_month(body: &Element) {
    let cells = qa(body, ".mc");
    if cells.is_empty() {
        return;
    }
    let cell_h = cells[0].client_height() as f64;
    let chip_h = 20.0;
    for c in &cells {
        let chips = qa(c, ".chip");
        let mut cap = 0f64.max(((cell_h - 30.0) / chip_h).floor()) as usize;
        if chips.len() > cap {
            cap = cap.saturating_sub(1); // leave room for the "+N more" line
        }
        for (i, ch) in chips.iter().enumerate() {
            dom::set_hidden(ch, i >= cap);
        }
        if let Some(more) = qi(c, ".mc-more") {
            let hidden_n = chips.len() - cap.min(chips.len());
            dom::set_hidden(&more, hidden_n == 0);
            dom::text(&more, &format!("+{hidden_n} more"));
        }
    }
}

// ---------------------------------------------------------------- year
fn heat_select() -> String {
    let d = store::data();
    let ts = d.arr("trackers");
    if ts.is_empty() {
        return String::new();
    }
    let ht = CAL.with(|c| c.borrow().heat_tracker.clone());
    format!(
        "<label class=\"inline-select\">Shade by\n    <select data-heat><option value=\"\">Nothing</option>{}</select></label>",
        ts.iter()
            .map(|t| format!(r#"<option value="{}" {}>{}</option>"#, t.s("id"), if ht == t.s("id") { "selected" } else { "" }, esc(&crate::jv::js_str(t.g("name")))))
            .collect::<String>()
    )
}

fn render_year(sc: &Scope, body: &Element) {
    let y = anchor().y();
    let today = Dt::now();
    let d = store::data();
    let event_days: std::collections::HashSet<String> = d.arr("events").iter().map(|e| crate::jv::js_str(e.g("date"))).collect();
    // Heatmap: tracker activity per day, binned into 4 steps of one sequential hue.
    let mut counts: std::collections::HashMap<String, f64> = std::collections::HashMap::new();
    let mut max_count = 0f64;
    let ht = CAL.with(|c| c.borrow().heat_tracker.clone());
    let tr = d.arr("trackers").iter().find(|t| t.s("id") == ht).cloned();
    // A number tracker that adds up (calories) shades by the day's total; the rest by how often.
    let sums = tr.as_ref().is_some_and(|t| t.s("type") == "number" && super::trackstats::sums(t));
    if let Some(tr) = &tr {
        for en in d.arr("entries") {
            if en.s("trackerId") != tr.s("id") {
                continue;
            }
            let k = date_key(&Dt::from_ms(en.f("t")));
            let add = if sums { super::trackstats::val(en).max(0.0) } else { 1.0 };
            let add = if add.is_finite() { add } else { 0.0 };
            let c = counts.get(&k).copied().unwrap_or(0.0) + add;
            counts.insert(k, c);
            max_count = max_count.max(c);
        }
    }
    let level = |c: f64| if c != 0.0 { 4f64.min(((c / max_count) * 4.0).ceil()) } else { 0.0 };
    let tr_name = tr.as_ref().map(|t| crate::jv::js_str(t.g("name"))).unwrap_or_default();
    let mut months = String::new();
    for m in 0..12 {
        let first = Dt::ymd(y, m as f64, 1.0);
        let start = start_of_week(&first);
        let mut cells = String::new();
        for i in 0..42 {
            let day = add_days(&start, i as f64);
            if day.m() != m as f64 {
                cells += r#"<span class="yd empty"></span>"#;
                continue;
            }
            let k = date_key(&day);
            let c = counts.get(&k).copied().unwrap_or(0.0);
            cells += &format!(
                r#"<button class="yd {} {}" data-goto="{k}" title="{}{}">{}{}</button>"#,
                if same_day(&day, &today) { "today" } else { "" },
                if c != 0.0 { format!("heat{}", num(level(c))) } else { String::new() },
                esc(&fmt_date_opts(&day, json!({ "weekday": "long", "month": "long", "day": "numeric" }))),
                match &tr {
                    Some(t) if sums => format!(" · {}: {}", esc(&tr_name), esc(&super::trackstats::fmt_v(t, c))),
                    Some(_) => format!(" · {} {}", num(c), esc(&tr_name)),
                    None => String::new(),
                },
                num(day.d()),
                if event_days.contains(&k) { r#"<i class="yd-dot"></i>"# } else { "" }
            );
        }
        months += &format!(
            "<div class=\"ym\">\n      <button class=\"ym-name\" data-month=\"{m}\">{}</button>\n      <div class=\"ym-grid\">{}{cells}</div>\n    </div>",
            MONTHS[m],
            DAY_LETTER.iter().map(|l| format!(r#"<span class="yd head">{l}</span>"#)).collect::<String>()
        );
    }
    body.set_inner_html(&format!(
        "\n    <div class=\"year\">{months}</div>\n    <div class=\"year-foot\">\n      <span class=\"legend-item\"><i class=\"yd-dot static\"></i>One-time block</span>\n      {}\n    </div>",
        if tr.is_some() {
            format!(r#"<span class="legend-item heat-legend">Less <i class="heat1"></i><i class="heat2"></i><i class="heat3"></i><i class="heat4"></i> More {}</span>"#, esc(&tr_name))
        } else {
            String::new()
        }
    ));
    if let Some(yr) = qi(body, ".year") {
        sc.on(&yr, "click", move |e| {
            if let Some(g) = dom::closest(&e, "[data-goto]") {
                go_to_day(&parse_key(&dom::data_s(&g, "goto")), "day");
                rerender();
                return;
            }
            if let Some(mo) = dom::closest(&e, "[data-month]") {
                set_anchor(Dt::ymd(y, crate::js::plus(&dom::data_s(&mo, "month")), 1.0));
                set_view("month");
                rerender();
            }
        });
    }
}
