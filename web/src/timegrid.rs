//! Shared hour-by-hour grid used by the calendar (Day/Week) and the weekly routine editor.
//! Supports click/drag to create, drag to move, and dragging the bottom edge to resize.

use crate::dom::{self, qi, Scope};
use crate::js::{self, num, Dt};
use crate::schedule::{segments_for_day, Occ, Seg};
use crate::util::{add_days, at_minutes, clamp, color_var, date_key, esc, fmt_hour_label, fmt_range, fmt_time, icon, minutes_of, same_day, start_of_day, DAY_SHORT, MIN};
use serde_json::Value;
use std::cell::RefCell;
use std::future::Future;
use std::pin::Pin;
use std::rc::Rc;
use wasm_bindgen::JsCast;
use web_sys::Element;

pub const HH: f64 = 48.0; // pixels per hour
const SNAP: f64 = 15.0; // minutes

fn snap_round(min: f64) -> f64 {
    (min / SNAP).round() * SNAP
}
fn snap_floor(min: f64) -> f64 {
    (min / SNAP).floor() * SNAP
}

pub fn time_grid_html(days: &[Dt], occs: &[Occ], template: bool) -> String {
    let today = Dt::now();
    let now = js::now();
    let heads: String = days
        .iter()
        .map(|d| {
            if template {
                format!(r#"<div class="tg-dayhead static"><span class="dow wide">{}</span></div>"#, DAY_SHORT[d.dow()])
            } else {
                format!(
                    "<button class=\"tg-dayhead {}\" data-goto=\"{}\" title=\"Open day\">\n            <span class=\"dow\">{}</span><span class=\"num\">{}</span></button>",
                    if same_day(d, &today) { "today" } else { "" },
                    date_key(d),
                    DAY_SHORT[d.dow()],
                    num(d.d())
                )
            }
        })
        .collect();
    let hours: String = (0..24)
        .map(|h| format!(r#"<div class="tg-hour" style="top:{}px">{}</div>"#, num(h as f64 * HH), if h != 0 { fmt_hour_label(h as f64) } else { String::new() }))
        .collect();
    let cols: String = days
        .iter()
        .enumerate()
        .map(|(i, d)| {
            let is_today = !template && same_day(d, &today);
            format!(
                "<div class=\"tg-col {}\" data-col=\"{i}\" data-date=\"{}\">\n              {}\n              {}\n            </div>",
                if is_today { "today" } else { "" },
                date_key(d),
                segments_for_day(occs, d).iter().map(|s| seg_html(s, !template && s.occ.end < now)).collect::<String>(),
                if is_today { format!(r#"<div class="now-line" style="top:{}px"></div>"#, num((minutes_of(&today) / 60.0) * HH)) } else { String::new() }
            )
        })
        .collect();
    format!(
        "\n    <div class=\"tg {}\" style=\"--cols:{}; --hh:{}px\">\n      <div class=\"tg-head\">\n        <div class=\"tg-gutter\"></div>\n        {heads}\n      </div>\n      <div class=\"tg-scroll\" data-scroll>\n        <div class=\"tg-grid\" style=\"height:{}px\">\n          <div class=\"tg-hours\">{hours}</div>\n          <div class=\"tg-cols\" data-cols>\n            {cols}\n          </div>\n        </div>\n      </div>\n    </div>",
        if days.len() == 1 { "tg-single" } else { "" },
        days.len(),
        num(HH),
        num(24.0 * HH)
    )
}

fn seg_html(s: &Seg, past: bool) -> String {
    let o = &s.occ;
    let h = ((s.bottom - s.top) / 60.0) * HH;
    let compact = h < 40.0;
    let cls = ["ev", o.kind, if compact { "compact" } else { "" }, if s.is_start { "" } else { "cont-top" }, if s.is_end { "" } else { "cont-bottom" }, if past { "past" } else { "" }, if o.modified { "modified" } else { "" }].join(" ");
    let time = fmt_range(&o.start_dt(), &o.end_dt());
    let bell = if o.alarm_start || o.alarm_end { format!(r#"<span class="ev-bell">{}</span>"#, icon("bell", 11)) } else { String::new() };
    let pic = if o.images.as_array().is_some_and(|a| !a.is_empty()) { format!(r#"<span class="ev-bell" title="Has pictures">{}</span>"#, icon("image", 11)) } else { String::new() };
    format!(
        "<div class=\"{cls}\" data-key=\"{}\" style=\"--c:{}; top:{}px; height:{}px; left:calc({}% + 2px); width:calc({}% - 4px)\" title=\"{} · {}\">\n    <div class=\"ev-title\">{bell}{pic}{}</div>\n    {}\n    {}\n  </div>",
        esc(&o.key),
        color_var(&o.color),
        num((s.top / 60.0) * HH + 1.0),
        num(14f64.max(h - 2.0)),
        num((s.col as f64 / s.cols as f64) * 100.0),
        num(100.0 / s.cols as f64),
        esc(&o.title),
        esc(&time),
        esc(&o.title),
        if compact { String::new() } else { format!(r#"<div class="ev-time">{}</div>"#, esc(&time)) },
        if s.is_end { r#"<div class="ev-resize" data-resize></div>"# } else { "" }
    )
}

pub fn update_now_line(root: Option<&Element>) {
    if let Some(line) = root.and_then(|r| qi(r, ".now-line")) {
        dom::style(&line, "top", &format!("{}px", num((minutes_of(&Dt::now()) / 60.0) * HH)));
    }
}

pub struct DropRes {
    pub start_min: f64,
    pub end_min: f64,
    pub date: Option<String>,
}
pub type DropFut = Pin<Box<dyn Future<Output = bool>>>;
pub struct Handlers {
    pub on_create: Rc<dyn Fn(usize, f64, f64, bool)>,
    pub on_open: Rc<dyn Fn(Occ)>,
    pub on_drop: Rc<dyn Fn(Occ, DropRes) -> DropFut>,
    pub redraw: Rc<dyn Fn()>,
    pub can_change_day: Rc<dyn Fn(&Occ) -> bool>,
}

enum Kind {
    Create { col: usize, start_min: f64, range: Option<(f64, f64)> },
    Move { occ: Occ, p0: (usize, f64), result: Option<(f64, f64)> },
    Resize { occ: Occ, el: Element, result: Option<f64> },
}
struct Drag {
    kind: Kind,
    x: f64,
    y: f64,
    moved: bool,
}

pub fn bind_grid_drag(scope: &Scope, grid_root: &Element, days: Vec<Dt>, occs: Vec<Occ>, h: Handlers) {
    let Some(cols) = qi(grid_root, "[data-cols]") else { return };
    let days = Rc::new(days);
    let occs = Rc::new(occs);
    let h = Rc::new(h);
    let drag: Rc<RefCell<Option<Drag>>> = Rc::new(RefCell::new(None));
    let pointer_pos = {
        let (cols, days) = (cols.clone(), days.clone());
        Rc::new(move |e: &web_sys::MouseEvent| -> (usize, f64) {
            let r = dom::rect(&cols);
            let col_w = r.width() / days.len() as f64;
            let col = clamp(((e.client_x() as f64 - r.left()) / col_w).floor(), 0.0, (days.len() - 1) as f64);
            let min = clamp(((e.client_y() as f64 - r.top()) / HH) * 60.0, 0.0, 1440.0);
            (if col.is_nan() { 0 } else { col as usize }, min)
        })
    };
    let set_ghosted = {
        let cols = cols.clone();
        Rc::new(move |key: &str, on: bool| {
            for el in dom::qa(&cols, &format!(".ev[data-key=\"{}\"]", dom::css_escape(key))) {
                dom::toggle(&el, "ghosted", on);
            }
        })
    };
    let show_ghost = {
        let cols = cols.clone();
        Rc::new(move |col_idx: usize, s: f64, en: f64, label: &str, color: &Value, time_text: Option<String>| {
            let g = qi(&cols, ".ev-ghost").unwrap_or_else(|| {
                let g = dom::create("div");
                g.set_class_name("ev ev-ghost");
                g
            });
            let Some(col) = qi(&cols, &format!("[data-col=\"{col_idx}\"]")) else { return };
            if g.parent_element().as_ref() != Some(&col) {
                let _ = col.append_child(&g);
            }
            let css = format!(
                "--c:{}; top:{}px; height:{}px; left:2px; width:calc(100% - 4px)",
                color_var(color),
                num((s / 60.0) * HH + 1.0),
                num(14f64.max(((en - s) / 60.0) * HH - 2.0))
            );
            crate::js::set(&dom::js_get(&g, "style"), "cssText", &css.into());
            g.set_inner_html(&format!(
                r#"<div class="ev-title">{}</div><div class="ev-time">{}</div>"#,
                esc(if label.is_empty() { "New block" } else { label }),
                esc(&time_text.unwrap_or_else(|| format!("{} – {}", fmt_time(s), fmt_time(en % 1440.0))))
            ));
        })
    };
    let remove_ghost = {
        let cols = cols.clone();
        Rc::new(move || {
            if let Some(g) = qi(&cols, ".ev-ghost") {
                g.remove();
            }
        })
    };

    {
        let (drag, occs, pp, cols2) = (drag.clone(), occs.clone(), pointer_pos.clone(), cols.clone());
        scope.on(&cols, "pointerdown", move |e| {
            let Some(pe) = e.dyn_ref::<web_sys::PointerEvent>() else { return };
            if pe.button() != 0 {
                return;
            }
            let p = pp(pe);
            let (x, y) = (pe.client_x() as f64, pe.client_y() as f64);
            if let Some(ev_el) = dom::closest(&e, ".ev") {
                let key = dom::data_s(&ev_el, "key");
                let Some(occ) = occs.iter().find(|o| o.key == key).cloned() else { return };
                let kind = if dom::closest(&e, "[data-resize]").is_some() { Kind::Resize { occ, el: ev_el, result: None } } else { Kind::Move { occ, p0: p, result: None } };
                *drag.borrow_mut() = Some(Drag { kind, x, y, moved: false });
            } else {
                *drag.borrow_mut() = Some(Drag { kind: Kind::Create { col: p.0, start_min: (1440.0 - SNAP).min(snap_floor(p.1)), range: None }, x, y, moved: false });
            }
            let _ = cols2.set_pointer_capture(pe.pointer_id());
            e.prevent_default();
        });
    }
    {
        let (drag, pp, h, days, sg, shg, rg) = (drag.clone(), pointer_pos.clone(), h.clone(), days.clone(), set_ghosted.clone(), show_ghost.clone(), remove_ghost.clone());
        scope.on(&cols, "pointermove", move |e| {
            let Some(pe) = e.dyn_ref::<web_sys::MouseEvent>() else { return };
            let mut dg = drag.borrow_mut();
            let Some(d) = dg.as_mut() else { return };
            let (cx, cy) = (pe.client_x() as f64, pe.client_y() as f64);
            if !d.moved && (cx - d.x).hypot(cy - d.y) < 5.0 {
                return;
            }
            d.moved = true;
            let p = pp(pe);
            match &mut d.kind {
                Kind::Create { col, start_min, range } => {
                    let a = *start_min;
                    let b = snap_round(p.1);
                    let r = if b < a { (b, a + SNAP) } else { (a, b.max(a + SNAP)) };
                    *range = Some(r);
                    let c = *col;
                    drop(dg);
                    shg(c, r.0, r.1, "", &Value::from(0), None);
                }
                Kind::Move { occ, p0, result } => {
                    let o = occ.clone();
                    let mut delta = snap_round(p.1 - p0.1);
                    let can = (h.can_change_day)(&o);
                    let d_days = if can { p.0 as f64 - p0.0 as f64 } else { 0.0 };
                    // A block that can't change day stays anchored to its own day.
                    if !can {
                        delta = clamp(delta, -o.start_min, 1440.0 - SNAP - o.start_min);
                    }
                    let ns = Dt::from_ms(o.start + delta * MIN);
                    let start = at_minutes(&add_days(&ns, d_days), minutes_of(&ns));
                    let len = ((o.end - o.start) / MIN).round();
                    *result = Some((start.ms(), len));
                    drop(dg);
                    sg(&o.key, true);
                    match days.iter().position(|d| same_day(d, &start)) {
                        Some(ci) => {
                            let sm = minutes_of(&start);
                            shg(ci, sm, 1440f64.min(sm + len), &o.title, &o.color, Some(format!("{} – {}", fmt_time(&start), fmt_time(&Dt::from_ms(start.ms() + len * MIN)))));
                        }
                        None => rg(),
                    }
                }
                Kind::Resize { occ, el, result } => {
                    let o = occ.clone();
                    let end_day = start_of_day(&Dt::from_ms(o.end - 1.0));
                    let day_start = days.iter().find(|d| same_day(d, &end_day)).cloned().unwrap_or(end_day);
                    let mut end = day_start.ms() + snap_round(p.1) * MIN;
                    end = clamp(end, o.start + SNAP * MIN, o.start + (1440.0 - SNAP) * MIN);
                    *result = Some(end);
                    let top = if o.start < day_start.ms() { 0.0 } else { minutes_of(&o.start_dt()) };
                    let bottom_min = 1440f64.min((end - day_start.ms()) / MIN);
                    dom::style(el, "height", &format!("{}px", num(14f64.max(((bottom_min - top) / 60.0) * HH - 2.0))));
                    dom::add_class(el, "resizing");
                    if let Some(t) = qi(el, ".ev-time") {
                        dom::text(&t, &fmt_range(&o.start_dt(), &Dt::from_ms(end)));
                    }
                }
            }
        });
    }
    let finish = {
        let (drag, cols, h, pp, rg) = (drag.clone(), cols.clone(), h.clone(), pointer_pos.clone(), remove_ghost.clone());
        Rc::new(move |e: web_sys::Event| {
            let Some(d) = drag.borrow_mut().take() else { return };
            let Some(pe) = e.dyn_ref::<web_sys::PointerEvent>() else { return };
            let _ = cols.release_pointer_capture(pe.pointer_id());
            if e.type_() == "pointercancel" {
                rg();
                (h.redraw)();
                return;
            }
            let res = match d.kind {
                Kind::Create { col, range, .. } => {
                    rg();
                    if !d.moved {
                        let s = 1410f64.min((pp(pe).1 / 30.0).floor() * 30.0);
                        (h.on_create)(col, s, (s + 60.0) % 1440.0, false);
                    } else if let Some((s, en)) = range {
                        (h.on_create)(col, s, en % 1440.0, true);
                    }
                    return;
                }
                Kind::Move { occ, result, .. } => {
                    if !d.moved {
                        (h.on_open)(occ);
                        return;
                    }
                    match result {
                        Some((start, len)) if start != occ.start => {
                            let sd = Dt::from_ms(start);
                            let end = Dt::from_ms(start + len * MIN);
                            Some((occ, DropRes { start_min: minutes_of(&sd), end_min: minutes_of(&end), date: Some(date_key(&sd)) }))
                        }
                        _ => None.map(|x: (Occ, DropRes)| x),
                    }
                }
                Kind::Resize { occ, result, .. } => {
                    if !d.moved {
                        (h.on_open)(occ);
                        return;
                    }
                    match result {
                        Some(end) if end != occ.end => {
                            let sm = occ.start_min;
                            Some((occ, DropRes { start_min: sm, end_min: minutes_of(&Dt::from_ms(end)), date: None }))
                        }
                        _ => None,
                    }
                }
            };
            let Some((occ, res)) = res else {
                rg();
                (h.redraw)();
                return;
            };
            let h2 = h.clone();
            wasm_bindgen_futures::spawn_local(async move {
                let ok = (h2.on_drop)(occ, res).await;
                if !ok {
                    (h2.redraw)();
                }
            });
        })
    };
    let f1 = finish.clone();
    scope.on(&cols, "pointerup", move |e| f1(e));
    scope.on(&cols, "pointercancel", move |e| finish(e));
}
