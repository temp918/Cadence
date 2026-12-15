//! Weekly routine: the Sunday–Saturday template that repeats every week.

use crate::dom::{self, qi};
use crate::editor::{open_block_editor, EditorOpts};
use crate::images::{has_images, images_html};
use crate::js::{num, Dt};
use crate::jv::{n, truthy, J};
use crate::schedule::{block_length, crosses_midnight, edit_routine, Occ};
use crate::store::{self, UNDO};
use crate::timegrid::{bind_grid_drag, time_grid_html, DropFut, Handlers, HH};
use crate::ui::toast_undo;
use crate::util::{add_days, at_minutes, color_var, date_key, esc, fmt_duration_opt, icon, start_of_week, DAY_SHORT, MIN};
use serde_json::{json, Map, Value};
use std::cell::{Cell, RefCell};
use std::rc::Rc;
use web_sys::Element;

thread_local! {
    static ROOT: RefCell<Option<Element>> = const { RefCell::new(None) };
    static SCROLL_TOP: Cell<Option<f64>> = const { Cell::new(None) };
}

/// Routines in effect from today onward (ended series from "this and following" splits are hidden).
fn active_routines() -> Vec<Value> {
    let today = date_key(&Dt::now());
    store::data().arr("routines").iter().filter(|r| !truthy(r.g("until")) || r.s("until") >= today.as_str()).cloned().collect()
}

pub fn days_label(days: &Value) -> String {
    // [...days].sort() compares as text.
    let mut ds: Vec<String> = days.as_list().iter().map(crate::jv::js_str).collect();
    ds.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    let s = ds.join(",");
    match s.as_str() {
        "0,1,2,3,4,5,6" => "Every day".into(),
        "1,2,3,4,5" => "Weekdays".into(),
        "0,6" => "Weekends".into(),
        _ => ds.iter().map(|d| d.parse::<usize>().ok().and_then(|i| DAY_SHORT.get(i).copied()).unwrap_or("")).collect::<Vec<_>>().join(", "),
    }
}

fn tpl_occ(r: &Value, key: String, day: &Dt, start: Dt, end: Dt) -> Occ {
    Occ {
        key,
        kind: "routine",
        id: r.s("id").into(),
        date: date_key(day),
        start_min: r.f("start"),
        end_min: r.f("end"),
        start: start.ms(),
        end: end.ms(),
        title: crate::jv::js_str(r.g("title")),
        color: r.g("color").clone(),
        notes: String::new(),
        images: if truthy(r.g("images")) { r.g("images").clone() } else { json!([]) },
        alarm_start: r.b("alarmStart"),
        alarm_end: r.b("alarmEnd"),
        modified: false,
    }
}

/// Template occurrences on a reference week (exceptions and date limits ignored).
fn template_occs(week: &[Dt], routines: &[Value]) -> Vec<Occ> {
    let mut out = vec![];
    for r in routines {
        for wd in r.arr("days") {
            let Some(w) = wd.as_f64() else { continue };
            let Some(day) = week.get(w as usize) else { continue };
            let (rs, re) = (r.f("start"), r.f("end"));
            let start = at_minutes(day, rs);
            let end = at_minutes(&if crosses_midnight(rs, re) { add_days(day, 1.0) } else { day.clone() }, re);
            out.push(tpl_occ(r, format!("tpl:{}:{}", r.s("id"), num(w)), day, start, end));
        }
    }
    // Overnight blocks from Saturday wrap around to Sunday morning of the template.
    for r in routines {
        if r.arr("days").iter().any(|d| d.as_f64() == Some(6.0)) && crosses_midnight(r.f("start"), r.f("end")) {
            let day = add_days(&week[0], -1.0);
            let (s, e) = (at_minutes(&day, r.f("start")), at_minutes(&week[0], r.f("end")));
            out.push(tpl_occ(r, format!("tpl:{}:-1", r.s("id")), &day, s, e));
        }
    }
    out
}

pub fn render(container: &Element) {
    let sc = super::fresh_scope();
    ROOT.with(|r| *r.borrow_mut() = Some(container.clone()));
    let mut routines = active_routines();
    routines.sort_by(|a, b| {
        let x = a.f("start") - b.f("start");
        if x != 0.0 && !x.is_nan() {
            return x.partial_cmp(&0.0).unwrap();
        }
        crate::js::locale_compare(&crate::jv::js_str(a.g("title")), &crate::jv::js_str(b.g("title")))
    });
    let week: Vec<Dt> = (0..7).map(|i| add_days(&start_of_week(&Dt::now()), i as f64)).collect();
    let occs = template_occs(&week, &routines);
    let list = if routines.is_empty() {
        format!(
            "<div class=\"empty-state\">\n              <div class=\"empty-icon\">{}</div>\n              <p><strong>No routine yet</strong></p>\n              <p class=\"muted\">Add things you do every week, like sleep or work hours. Drag on the grid or press <em>Add block</em>.</p>\n            </div>",
            icon("routine", 28)
        )
    } else {
        format!(
            r#"<ul class="rlist">{}</ul>"#,
            routines
                .iter()
                .map(|r| {
                    let (s, e) = (r.f("start"), r.f("end"));
                    let first: Value = Value::Array(r.arr("images").iter().take(1).cloned().collect());
                    format!(
                        "\n            <li><button class=\"rrow {}\" data-edit=\"{}\">\n              <i class=\"rbar\" style=\"background:{}\"></i>\n              <span class=\"rmain\">\n                <span class=\"rtitle\">{}{}</span>\n                <span class=\"rmeta\">{} · {}</span>\n                <span class=\"rdays\">{}</span>\n              </span>\n              {}\n            </button></li>",
                        if has_images(r.g("images")) { "has-img" } else { "" },
                        r.s("id"),
                        color_var(r.g("color")),
                        esc(&crate::jv::js_str(r.g("title"))),
                        if r.b("alarmStart") || r.b("alarmEnd") { format!(r#"<span class="ev-bell">{}</span>"#, icon("bell", 12)) } else { String::new() },
                        esc(&fmt_range_min(s, e)),
                        fmt_duration_opt(block_length(s, e) * MIN, false),
                        esc(&days_label(r.g("days"))),
                        images_html(&first, "row-img", true, true)
                    )
                })
                .collect::<String>()
        )
    };
    container.set_inner_html(&format!(
        "\n    <div class=\"page routine-page\">\n      <header class=\"toolbar\">\n        <div class=\"tb-left\">\n          <div>\n            <h1>Weekly routine</h1>\n            <p class=\"sub\">Blocks here repeat every week, Sunday to Saturday, on every calendar view.</p>\n          </div>\n        </div>\n        <div class=\"tb-right\">\n          <button class=\"btn primary\" data-add>{}Add block</button>\n        </div>\n      </header>\n      <div class=\"routine-layout\">\n        <div class=\"card routine-grid\" data-grid>{}</div>\n        <aside class=\"card routine-list\">\n          <div class=\"card-head\"><h2>Blocks</h2><span class=\"muted\">{}</span></div>\n          {list}\n        </aside>\n      </div>\n    </div>",
        icon("plus", 16),
        time_grid_html(&week, &occs, true),
        routines.len()
    ));

    let grid = qi(container, "[data-grid]").unwrap();
    if let Some(scroll) = qi(&grid, "[data-scroll]") {
        let st = SCROLL_TOP.with(|s| s.get()).unwrap_or_else(|| 0f64.max(store::setting("scrollHour").as_f64().unwrap_or(f64::NAN) * HH - 10.0));
        dom::set_scroll_top(&scroll, st);
        let s2 = scroll.clone();
        sc.on(&scroll, "scroll", move |_| SCROLL_TOP.with(|s| s.set(Some(dom::scroll_top(&s2)))));
    }

    let wk = week.clone();
    bind_grid_drag(
        &sc,
        &grid,
        week.clone(),
        occs,
        Handlers {
            can_change_day: Rc::new(|_| false),
            on_create: Rc::new(move |col, s, e, _| {
                open_block_editor(EditorOpts { new_routine: true, days: Some(vec![wk[col].dow() as i64]), start: Some(s), end: Some(e), ..Default::default() });
            }),
            on_open: Rc::new(|occ| {
                open_block_editor(EditorOpts { routine_id: Some(occ.id), ..Default::default() });
            }),
            on_drop: Rc::new(|occ, res| -> DropFut {
                Box::pin(async move {
                    let mut changes = Map::new();
                    changes.insert("start".into(), n(res.start_min));
                    changes.insert("end".into(), n(res.end_min));
                    let id = occ.id.clone();
                    store::commit_with(UNDO, move |d| edit_routine(d, &id, None, &changes, "all"));
                    toast_undo(&format!("Updated “{}” on all its days", occ.title));
                    true
                })
            }),
            redraw: Rc::new(|| {
                if let Some(r) = ROOT.with(|r| r.borrow().clone()) {
                    render(&r);
                }
            }),
        },
    );

    if let Some(b) = qi(container, "[data-add]") {
        sc.on(&b, "click", |_| {
            open_block_editor(EditorOpts { new_routine: true, days: Some(vec![0, 1, 2, 3, 4, 5, 6]), start: Some(9.0 * 60.0), end: Some(10.0 * 60.0), ..Default::default() });
        });
    }
    if let Some(l) = qi(container, ".routine-list") {
        sc.on(&l, "click", |e| {
            if let Some(b) = dom::closest(&e, "[data-edit]") {
                open_block_editor(EditorOpts { routine_id: Some(dom::data_s(&b, "edit")), ..Default::default() });
            }
        });
    }
}

/// fmtRange for minute values.
fn fmt_range_min(s: f64, e: f64) -> String {
    format!("{} – {}", crate::util::fmt_time(s), crate::util::fmt_time(e))
}

pub fn unmount() {
    ROOT.with(|r| *r.borrow_mut() = None);
}
