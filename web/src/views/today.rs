//! Today: what's happening now, today's agenda, running timers and quick tracker buttons.

use super::quotes::{handle_quote_click, quote_card_html};
use super::timers::{handle_timer_click, sorted_stopwatches, sw_card_html, tick_timers, timer_card_html};
use super::todo::{bind_todo_add, handle_todo_click, todo_list_html};
use super::trackers::{card_html, handle_card_click, handle_card_submit, tick_cards, TRK};
use crate::alarms::{start_timer, timer_remaining};
use crate::dom::{self, qa, qi};
use crate::editor::{open_block_editor, EditorOpts};
use crate::images::{has_images, images_html};
use crate::js::{self, num, Dt};
use crate::jv::J;
use crate::schedule::occurrences_overlapping;
use crate::store;
use crate::todo::items_for_day;
use crate::ui::toast;
use crate::util::{color_var, date_key, esc, fmt_clock, fmt_in, fmt_length, fmt_range, fmt_time, icon, ink_on, same_day, start_of_day};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::rc::Rc;
use web_sys::Element;

thread_local! {
    static ROOT: RefCell<Option<Element>> = const { RefCell::new(None) };
    static NOW_SIG: RefCell<String> = const { RefCell::new(String::new()) };
}

fn todo_count() -> String {
    let k = date_key(&Dt::now());
    let open = items_for_day(&k, &k).open.len();
    if open > 0 {
        format!("{open} left · Open list")
    } else {
        "Open list".into()
    }
}

fn greeting(h: f64) -> &'static str {
    if h < 5.0 {
        "Good night"
    } else if h < 12.0 {
        "Good morning"
    } else if h < 17.0 {
        "Good afternoon"
    } else {
        "Good evening"
    }
}

fn current_sig(now: f64) -> String {
    occurrences_overlapping(&Dt::from_ms(now), 1)
        .iter()
        .map(|o| format!("{}:{}", o.key, if o.start <= now { if o.end > now { "n" } else { "p" } } else { "f" }))
        .collect::<Vec<_>>()
        .join("|")
}

pub fn render(container: &Element) {
    let sc = super::fresh_scope();
    ROOT.with(|r| *r.borrow_mut() = Some(container.clone()));
    let now_d = Dt::now();
    let now = now_d.ms();
    let today = start_of_day(&now_d);
    let occs = occurrences_overlapping(&today, 1);
    NOW_SIG.with(|s| *s.borrow_mut() = current_sig(now));
    let current: Vec<_> = occs.iter().filter(|o| o.start <= now && o.end > now).collect();
    let next = occs.iter().find(|o| o.start > now);
    let d = store::data();
    let mut timers: Vec<Value> = d.arr("timers").to_vec();
    timers.sort_by(|a, b| (timer_remaining(a, now) - timer_remaining(b, now)).partial_cmp(&0.0).unwrap_or(std::cmp::Ordering::Equal));
    let sws = sorted_stopwatches();
    let mut presets: Vec<f64> = d.arr("presets").iter().filter_map(|x| x.as_f64()).collect();
    presets.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    presets.truncate(8);
    let trackers = d.arr("trackers");

    let now_html = if !current.is_empty() {
        current
            .iter()
            .map(|o| {
                format!(
                    "\n              <div class=\"now-block\" style=\"--c:{}\">\n                <div class=\"now-label\">Now</div>\n                <div class=\"now-title\">{}</div>\n                <div class=\"now-meta\">{}{}</div>\n                {}\n                <div class=\"cd-bar big\"><div data-prog-from=\"{}\" data-prog-to=\"{}\" style=\"width:{}%\"></div></div>\n                <div class=\"now-left\"><b data-until=\"{}\">{}</b> left · ends at {}</div>\n              </div>",
                    color_var(&o.color),
                    esc(&o.title),
                    esc(&fmt_range(&o.start_dt(), &o.end_dt())),
                    if o.alarm_end { format!(" · {} rings at end", icon("bell", 13)) } else { String::new() },
                    images_html(&o.images, "now-imgs", true, false),
                    num(o.start),
                    num(o.end),
                    num(((now - o.start) / (o.end - o.start)) * 100.0),
                    num(o.end),
                    fmt_clock(o.end - now),
                    fmt_time(&o.end_dt())
                )
            })
            .collect::<String>()
    } else {
        format!(
            "<div class=\"now-block free\">\n                <div class=\"now-label\">Now</div>\n                <div class=\"now-title\">Free time</div>\n                <div class=\"now-meta\">{}</div>\n              </div>",
            match next {
                Some(nx) => format!(r#"Next: <b>{}</b> at {} (<span data-in="{}">{}</span>)"#, esc(&nx.title), fmt_time(&nx.start_dt()), num(nx.start), fmt_in(nx.start - now)),
                None => "Nothing else scheduled today".into(),
            }
        )
    };
    let up_next = match (current.is_empty(), next) {
        (false, Some(nx)) => format!(r#"<div class="now-next">Up next: <b>{}</b> at {} · <span data-in="{}">{}</span></div>"#, esc(&nx.title), fmt_time(&nx.start_dt()), num(nx.start), fmt_in(nx.start - now)),
        _ => String::new(),
    };
    let agenda = if occs.is_empty() {
        r##"<div class="empty-state"><p class="muted">Nothing scheduled today.</p><p class="muted small">Set up your <a href="#routine">weekly routine</a> so it shows up every day.</p></div>"##.to_string()
    } else {
        format!(
            r#"<ul class="agenda-list">{}</ul>"#,
            occs.iter()
                .map(|o| {
                    let st = if o.end <= now {
                        "past"
                    } else if o.start <= now {
                        "current"
                    } else {
                        ""
                    };
                    let from_yesterday = !same_day(&o.start_dt(), &today);
                    format!(
                        "<li><button class=\"agenda-item {st}\" data-occ=\"{}\" style=\"--c:{}; --c-ink:{}\">\n                <span class=\"ag-time\">{}<small>{}</small></span>\n                <i class=\"ag-bar\"></i>\n                <span class=\"ag-main\"><span class=\"ag-title\">{}{}{}</span>\n                <span class=\"ag-sub\">{}{}{}</span></span>\n                {}\n              </button></li>",
                        esc(&o.key),
                        color_var(&o.color),
                        ink_on(&o.color),
                        fmt_time(&o.start_dt()),
                        fmt_time(&o.end_dt()),
                        esc(&o.title),
                        if o.alarm_start || o.alarm_end { format!(r#"<span class="ev-bell">{}</span>"#, icon("bell", 12)) } else { String::new() },
                        if has_images(&o.images) { format!(r#"<span class="ev-bell" title="Has pictures">{}</span>"#, icon("image", 12)) } else { String::new() },
                        if from_yesterday { "Since yesterday · " } else { "" },
                        if o.kind == "routine" { "Routine" } else { "One-time" },
                        if o.modified { " · changed today" } else { "" },
                        if st == "current" { r#"<span class="pill now">Now</span>"# } else { "" }
                    )
                })
                .collect::<String>()
        )
    };

    container.set_inner_html(&format!(
        "\n    <div class=\"page today-page\">\n      <header class=\"today-hero\">\n        <div>\n          <div class=\"hero-greet\">{}</div>\n          <h1 class=\"hero-date\">{}</h1>\n        </div>\n        <div class=\"hero-clock\" data-clock>{}</div>\n      </header>\n      <div class=\"today-layout\">\n        <div class=\"today-main\">\n          {}\n          <section class=\"card now-card\">\n            {now_html}\n            {up_next}\n          </section>\n          <section class=\"card todo-card compact\">\n            <div class=\"card-head\"><h2>To-do</h2><a class=\"link\" href=\"#todo\">{}</a></div>\n            {}\n          </section>\n          <section class=\"card agenda\">\n            <div class=\"card-head\"><h2>Today’s schedule</h2><button class=\"btn sm\" data-add>{}Add</button></div>\n            {agenda}\n          </section>\n        </div>\n        <div class=\"today-side\">\n          <section class=\"card\">\n            <div class=\"card-head\"><h2>Timers</h2><a class=\"link\" href=\"#timers\">All timers</a></div>\n            {}\n            <div class=\"presets quick\">{}</div>\n          </section>\n          <section class=\"card\">\n            <div class=\"card-head\"><h2>Trackers</h2><a class=\"link\" href=\"#trackers\">{}</a></div>\n            {}\n          </section>\n        </div>\n      </div>\n    </div>",
        greeting(now_d.h()),
        esc(&now_d.locale_date(&json!({ "weekday": "long", "month": "long", "day": "numeric" }))),
        fmt_time(&now_d),
        quote_card_html(),
        todo_count(),
        todo_list_html(&date_key(&today), true),
        icon("plus", 14),
        if timers.is_empty() && sws.is_empty() {
            String::new()
        } else {
            format!(
                r#"<div class="timer-list compact">{}{}</div>"#,
                timers.iter().map(|t| timer_card_html(t, now, true)).collect::<String>(),
                sws.iter().map(|x| sw_card_html(x, now, true)).collect::<String>()
            )
        },
        presets.iter().map(|s| format!(r#"<button class="preset" data-quick="{}" title="Start a {} timer">{}{}</button>"#, num(*s), fmt_length(*s), icon("play", 12), esc(&fmt_length(*s)))).collect::<String>(),
        if trackers.is_empty() { "Create one" } else { "Charts & history" },
        if trackers.is_empty() {
            r#"<p class="muted pad">Make buttons for things you want to log, like “Went to the bathroom”.</p>"#.to_string()
        } else {
            format!(r#"<div class="tgrid compact">{}</div>"#, trackers.iter().map(|t| card_html(t, true)).collect::<String>())
        }
    ));

    let occs = Rc::new(occs);
    bind_todo_add(&sc, container);
    if let Some(page) = qi(container, ".page") {
        // The Log box on a number or words tracker.
        sc.on(&page, "submit", |e| {
            handle_card_submit(&e);
        });
        sc.on(&page, "click", move |e| {
            if handle_todo_click(&e) {
                return;
            }
            if handle_timer_click(&e) {
                return;
            }
            if handle_card_click(
                &e,
                Rc::new(|id| {
                    TRK.with(|t| t.borrow_mut().open_id = Some(id));
                    super::go("#trackers");
                }),
            ) {
                return;
            }
            if handle_quote_click(&e) {
                return;
            }
            if let Some(q) = dom::closest(&e, "[data-quick]") {
                let secs = js::plus(&dom::data_s(&q, "quick"));
                start_timer(secs, "", None);
                toast(&format!("Started {} timer", fmt_length(secs)));
                return;
            }
            if let Some(it) = dom::closest(&e, "[data-occ]") {
                let key = dom::data_s(&it, "occ");
                open_block_editor(EditorOpts { occ: occs.iter().find(|o| o.key == key).cloned(), ..Default::default() });
                return;
            }
            if dom::closest(&e, "[data-add]").is_some() {
                let nd = Dt::from_ms(now);
                let start = (23.0 * 60.0f64).min(((nd.h() * 60.0 + nd.mi() + 1.0) / 30.0).ceil() * 30.0);
                open_block_editor(EditorOpts { date: Some(date_key(&today)), start: Some(start), end: Some((start + 60.0) % 1440.0), ..Default::default() });
            }
        });
    }
}

/// Returns true when the view needs a full re-render (a block started or ended).
pub fn tick() -> bool {
    let Some(root) = ROOT.with(|r| r.borrow().clone()) else { return false };
    let now = js::now();
    if let Some(c) = qi(&root, "[data-clock]") {
        dom::text(&c, &fmt_time(&Dt::from_ms(now)));
    }
    for el in qa(&root, "[data-in]") {
        dom::text(&el, &fmt_in(js::plus(&dom::data_s(&el, "in")) - now));
    }
    tick_timers(Some(&root));
    tick_cards(Some(&root));
    let sig = current_sig(now);
    let changed = NOW_SIG.with(|s| {
        let mut s = s.borrow_mut();
        if *s != sig {
            *s = sig;
            true
        } else {
            false
        }
    });
    changed
}

pub fn unmount() {
    ROOT.with(|r| *r.borrow_mut() = None);
}
