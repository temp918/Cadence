//! Lightweight SVG charts with hover tooltips. Colors come from CSS palette vars so
//! light/dark modes each use their own validated steps.

use crate::dom::{self, qa, qi, Scope};
use crate::js::{num, to_fixed};
use crate::util::{esc, fmt_hour_label};
use web_sys::Element;

fn nice_step(raw: f64) -> f64 {
    let p = 10f64.powf(raw.log10().floor());
    let n = raw / p;
    (if n <= 1.0 {
        1.0
    } else if n <= 2.0 {
        2.0
    } else if n <= 2.5 {
        2.5
    } else if n <= 5.0 {
        5.0
    } else {
        10.0
    }) * p
}
fn nice_time_step(max_ms: f64) -> f64 {
    let steps = [1.0, 2.0, 5.0, 10.0, 15.0, 30.0, 60.0, 120.0, 180.0, 240.0, 360.0, 720.0].map(|m| m * 60000.0);
    let target = max_ms / 4.0;
    steps.iter().copied().find(|s| *s >= target).unwrap_or(steps[steps.len() - 1])
}
/// Bar path with 4px rounded top corners, square base.
fn bar_path(x: f64, y: f64, w: f64, h: f64, r: f64) -> String {
    let r = r.min(w / 2.0).min(h);
    if h <= 0.0 {
        return String::new();
    }
    format!(
        "M{},{}V{}Q{},{} {},{}H{}Q{},{} {},{}V{}Z",
        num(x), num(y + h), num(y + r), num(x), num(y), num(x + r), num(y), num(x + w - r), num(x + w), num(y), num(x + w), num(y + r), num(y + h)
    )
}

fn attach_tooltip(scope: &Scope, container: &Element, svg: &Element) {
    let tip = qi(container, ".chart-tip").unwrap_or_else(|| {
        let t = dom::create("div");
        t.set_class_name("chart-tip");
        let _ = container.append_child(&t);
        t
    });
    let hide = {
        let (tip, svg) = (tip.clone(), svg.clone());
        move || {
            dom::style(&tip, "opacity", "0");
            for n in qa(&svg, ".hot") {
                dom::remove_class(&n, "hot");
            }
        }
    };
    let h1 = hide.clone();
    let (svg2, c2) = (svg.clone(), container.clone());
    scope.on(svg, "mousemove", move |e| {
        let Some(t) = dom::closest(&e, "[data-tip]") else {
            h1();
            return;
        };
        for n in qa(&svg2, ".hot") {
            if n != t {
                dom::remove_class(&n, "hot");
            }
        }
        dom::add_class(&t, "hot");
        tip.set_inner_html(&dom::data_s(&t, "tip"));
        dom::style(&tip, "opacity", "1");
        let cr = dom::rect(&c2);
        let Some(m) = dom::mouse(&e) else { return };
        let (cx, cy) = (m.client_x() as f64, m.client_y() as f64);
        let mut x = cx - cr.left() + 14.0;
        let mut y = cy - cr.top() + 14.0;
        if x + dom::offset_w(&tip) > cr.width() - 4.0 {
            x = cx - cr.left() - dom::offset_w(&tip) - 14.0;
        }
        if y + dom::offset_h(&tip) > cr.height() + 40.0 {
            y = cy - cr.top() - dom::offset_h(&tip) - 10.0;
        }
        dom::style(&tip, "transform", &format!("translate({}px, {}px)", num(x), num(y)));
    });
    scope.on(svg, "mouseleave", move |_| hide());
}

pub struct Bar {
    pub label: String,
    pub values: Vec<f64>,
    pub tip: String,
}
pub struct Series {
    pub name: String,
    pub color: String,
}

fn width_of(container: &Element) -> f64 {
    let cw = container.client_width() as f64;
    280f64.max(if cw != 0.0 { cw } else { 600.0 })
}

/// Stacked/simple bar chart. y_kind: "count" | "duration"
pub fn bar_chart(scope: &Scope, container: &Element, bars: &[Bar], series: &[Series], y_kind: &str, height: f64, empty: &str) {
    let w = width_of(container);
    let h = height;
    let (ml, mr, mt, mb) = (44.0, 8.0, 10.0, 26.0);
    let iw = w - ml - mr;
    let ih = h - mt - mb;
    let totals: Vec<f64> = bars.iter().map(|b| b.values.iter().sum()).collect();
    let max = totals.iter().fold(0f64, |a, &b| a.max(b));
    if bars.is_empty() || max == 0.0 {
        container.set_inner_html(&format!(r#"<div class="chart-empty" style="height:{}px">{}</div>"#, num(h), esc(empty)));
        return;
    }
    let step;
    let fmt: Box<dyn Fn(f64) -> String>;
    if y_kind == "duration" {
        step = nice_time_step(max);
        fmt = Box::new(move |v: f64| {
            if step >= 3600000.0 {
                format!("{}h", num(crate::js::plus(&to_fixed(v / 3600000.0, 1))))
            } else {
                format!("{}m", num((v / 60000.0).round()))
            }
        });
    } else {
        step = 1f64.max(nice_step(max / 4.0));
        fmt = Box::new(|v: f64| num(crate::js::plus(&to_fixed(v, 2))));
    }
    let top = (max / step).ceil() * step;
    let y = |v: f64| mt + ih - (v / top) * ih;
    let slot = iw / bars.len() as f64;
    let bw = 2f64.max(28f64.min(slot - 2.0)); // 2px gap between adjacent bars
    let mut g = String::new();
    let mut v = 0.0;
    while v <= top + 1e-9 {
        g += &format!(r#"<line class="grid" x1="{}" x2="{}" y1="{}" y2="{}"/>"#, num(ml), num(w - mr), num(y(v)), num(y(v)));
        g += &format!(r#"<text class="axis" x="{}" y="{}" text-anchor="end">{}</text>"#, num(ml - 8.0), num(y(v) + 4.0), fmt(v));
        v += step;
    }
    let label_every = (bars.len() as f64 / 1f64.max((iw / 64.0).floor())).ceil() as usize;
    let label_every = label_every.max(1);
    for (i, b) in bars.iter().enumerate() {
        let cx = ml + slot * i as f64 + slot / 2.0;
        if i % label_every == 0 {
            g += &format!(r#"<text class="axis" x="{}" y="{}" text-anchor="middle">{}</text>"#, num(cx), num(h - 6.0), esc(&b.label));
        }
        let mut acc = 0.0;
        let last_idx = b.values.iter().enumerate().fold(-1i64, |li, (si, v)| if *v > 0.0 { si as i64 } else { li });
        let mut segs = String::new();
        for (si, &v) in b.values.iter().enumerate() {
            if v <= 0.0 {
                continue;
            }
            let (y0, y1) = (y(acc), y(acc + v));
            acc += v;
            // Lower segments give up 2px at their top: the surface gap between stacked fills.
            let is_last = si as i64 == last_idx;
            let hh = y0 - y1 - if is_last { 0.0 } else { 2.0 };
            if hh <= 0.0 {
                continue;
            }
            let y_top = if is_last { y1 } else { y1 + 2.0 };
            segs += &if is_last {
                format!(r#"<path d="{}" fill="{}"/>"#, bar_path(cx - bw / 2.0, y_top, bw, hh, 4.0), series[si].color)
            } else {
                format!(r#"<rect x="{}" y="{}" width="{}" height="{}" fill="{}"/>"#, num(cx - bw / 2.0), num(y_top), num(bw), num(hh), series[si].color)
            };
        }
        // hit target spans the whole column so thin bars are easy to hover
        g += &format!(
            r#"<g class="bar" data-tip="{}"><rect class="hit" x="{}" y="{}" width="{}" height="{}"/>{segs}</g>"#,
            esc(&b.tip),
            num(ml + slot * i as f64),
            num(mt),
            num(slot),
            num(ih)
        );
    }
    g += &format!(r#"<line class="baseline" x1="{}" x2="{}" y1="{}" y2="{}"/>"#, num(ml), num(w - mr), num(y(0.0)), num(y(0.0)));
    let legend = if series.len() > 1 {
        format!(r#"<div class="legend">{}</div>"#, series.iter().map(|s| format!(r#"<span><i style="background:{}"></i>{}</span>"#, s.color, esc(&s.name))).collect::<String>())
    } else {
        String::new()
    };
    container.set_inner_html(&format!(r#"{legend}<svg class="chart" width="{0}" height="{1}" viewBox="0 0 {0} {1}">{g}</svg>"#, num(w), num(h)));
    if let Some(svg) = qi(container, "svg") {
        attach_tooltip(scope, container, &svg);
    }
}

pub struct TodItem {
    pub day: usize,
    pub start: f64,
    pub end: Option<f64>,
    pub color: String,
    pub tip: String,
}

/// Time-of-day chart: one column per day, midnight at top (like a calendar).
/// Point items (no end) draw as dots; ranges draw as rounded bars.
pub fn time_of_day_chart(scope: &Scope, container: &Element, days: &[String], items: &[TodItem], height: f64, empty: &str) {
    let w = width_of(container);
    let h = height;
    let (ml, mr, mt, mb) = (52.0, 8.0, 8.0, 26.0);
    let iw = w - ml - mr;
    let ih = h - mt - mb;
    if items.is_empty() {
        container.set_inner_html(&format!(r#"<div class="chart-empty" style="height:{}px">{}</div>"#, num(h), esc(empty)));
        return;
    }
    let y = |min: f64| mt + (min / 1440.0) * ih;
    let slot = iw / days.len() as f64;
    let mut g = String::new();
    let mut hr = 0.0;
    while hr <= 24.0 {
        g += &format!(r#"<line class="grid" x1="{}" x2="{}" y1="{}" y2="{}"/>"#, num(ml), num(w - mr), num(y(hr * 60.0)), num(y(hr * 60.0)));
        g += &format!(r#"<text class="axis" x="{}" y="{}" text-anchor="end">{}</text>"#, num(ml - 8.0), num(y(hr * 60.0) + 4.0), fmt_hour_label(hr % 24.0));
        hr += 6.0;
    }
    let label_every = ((days.len() as f64 / 1f64.max((iw / 64.0).floor())).ceil() as usize).max(1);
    for (i, d) in days.iter().enumerate() {
        if i % label_every == 0 {
            g += &format!(r#"<text class="axis" x="{}" y="{}" text-anchor="middle">{}</text>"#, num(ml + slot * i as f64 + slot / 2.0), num(h - 6.0), esc(d));
        }
    }
    let bw = 3f64.max(14f64.min(slot - 2.0));
    let r = 3f64.max(5f64.min(slot / 2.0 - 0.5));
    for it in items {
        let cx = ml + slot * it.day as f64 + slot / 2.0;
        match it.end {
            None => {
                g += &format!(
                    r#"<g data-tip="{}"><circle class="hit" cx="{}" cy="{}" r="{}"/><circle class="dot" cx="{}" cy="{}" r="{}" fill="{}"/></g>"#,
                    esc(&it.tip),
                    num(cx),
                    num(y(it.start)),
                    num(8f64.max(r + 4.0)),
                    num(cx),
                    num(y(it.start)),
                    num(r),
                    it.color
                );
            }
            Some(end) => {
                let y0 = y(it.start);
                let y1 = y(end).max(y0 + 2.0);
                let hb = bw.max(10.0);
                g += &format!(
                    r#"<g data-tip="{}"><rect class="hit" x="{}" y="{}" width="{}" height="{}"/><rect class="span" x="{}" y="{}" width="{}" height="{}" rx="{}" fill="{}"/></g>"#,
                    esc(&it.tip),
                    num(cx - hb / 2.0),
                    num(y0 - 3.0),
                    num(hb),
                    num(y1 - y0 + 6.0),
                    num(cx - bw / 2.0),
                    num(y0),
                    num(bw),
                    num(y1 - y0),
                    num(4f64.min(bw / 2.0).min((y1 - y0) / 2.0)),
                    it.color
                );
            }
        }
    }
    container.set_inner_html(&format!(r#"<svg class="chart" width="{0}" height="{1}" viewBox="0 0 {0} {1}">{g}</svg>"#, num(w), num(h)));
    if let Some(svg) = qi(container, "svg") {
        attach_tooltip(scope, container, &svg);
    }
}

// ------------------------------------------------------------------ combined bars + lines
/// A line on a combined chart: points at (slot position, value). A point with a tip gets a dot you can hover.
pub struct LineSeries {
    pub name: String,
    pub color: String,
    pub points: Vec<(f64, f64, String)>,
    pub dots: bool,
    pub dashed: bool,
    pub width: f64,
}
/// A level across the chart (a goal), dashed, with its label at the right.
pub struct RefLine {
    pub y: f64,
    pub label: String,
    pub color: String,
}
#[derive(Clone, Copy, PartialEq)]
pub enum YKind {
    Count,
    Number,
    Duration,
}
pub struct Combo {
    pub labels: Vec<String>,
    /// Stacked bars, one per label (or none).
    pub bars: Vec<Bar>,
    pub bar_series: Vec<Series>,
    pub lines: Vec<LineSeries>,
    pub refs: Vec<RefLine>,
    /// Start the scale at zero (always, when there are bars).
    pub zero: bool,
    pub y: YKind,
    pub height: f64,
    pub empty: String,
    /// Anything to draw: otherwise the chart says `empty`.
    pub has_data: bool,
}
/// An axis number: "12.5", "2,150", "12k".
pub fn axis_num(v: f64) -> String {
    if v.abs() >= 10000.0 {
        format!("{}k", num(crate::js::plus(&to_fixed(v / 1000.0, 1))))
    } else {
        crate::js::num_locale(crate::js::plus(&to_fixed(v, 2)), &serde_json::json!({ "maximumFractionDigits": 2 }))
    }
}
pub fn combo_chart(scope: &Scope, container: &Element, c: &Combo) {
    let w = width_of(container);
    let h = c.height;
    let (ml, mr, mt, mb) = (48.0, 10.0, 12.0, 26.0);
    let iw = w - ml - mr;
    let ih = h - mt - mb;
    let n = c.labels.len().max(1);
    let totals: Vec<f64> = c.bars.iter().map(|b| b.values.iter().filter(|v| **v > 0.0).sum()).collect();
    let mut vals: Vec<f64> = totals.iter().copied().filter(|v| *v > 0.0).collect();
    for l in &c.lines {
        vals.extend(l.points.iter().map(|p| p.1).filter(|v| v.is_finite()));
    }
    if !c.has_data || (vals.is_empty() && c.bars.is_empty()) {
        container.set_inner_html(&format!(r#"<div class="chart-empty" style="height:{}px">{}</div>"#, num(h), esc(&c.empty)));
        return;
    }
    if vals.is_empty() {
        vals.push(0.0);
    }
    vals.extend(c.refs.iter().map(|r| r.y).filter(|v| v.is_finite()));
    let zero = c.zero || !c.bars.is_empty();
    let mut lo = vals.iter().copied().fold(f64::INFINITY, f64::min);
    let mut hi = vals.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    if zero {
        lo = lo.min(0.0);
        hi = hi.max(0.0);
    }
    if hi - lo <= 0.0 {
        let pad = if hi.abs() > 0.0 { hi.abs() * 0.05 } else { 1.0 };
        hi += pad;
        if !zero {
            lo -= pad;
        }
    }
    let step = match c.y {
        YKind::Duration => nice_time_step(hi - lo),
        YKind::Count => 1f64.max(nice_step((hi - lo) / 4.0)),
        YKind::Number => nice_step((hi - lo) / 4.0),
    };
    let lo = if zero && lo >= 0.0 { 0.0 } else { (lo / step).floor() * step };
    let mut top = (hi / step).ceil() * step;
    if top <= lo {
        top = lo + step;
    }
    let fmt = |v: f64| -> String {
        match c.y {
            YKind::Duration => {
                if step >= 3600000.0 {
                    format!("{}h", num(crate::js::plus(&to_fixed(v / 3600000.0, 1))))
                } else {
                    format!("{}m", num((v / 60000.0).round()))
                }
            }
            _ => axis_num(v),
        }
    };
    let y = |v: f64| mt + ih - ((v - lo) / (top - lo)) * ih;
    let slot = iw / n as f64;
    let xp = |p: f64| ml + slot * p + slot / 2.0;
    let mut g = String::new();
    let mut v = lo;
    let mut guard = 0;
    while v <= top + step * 1e-6 && guard < 60 {
        g += &format!(r#"<line class="grid" x1="{}" x2="{}" y1="{}" y2="{}"/>"#, num(ml), num(w - mr), num(y(v)), num(y(v)));
        g += &format!(r#"<text class="axis" x="{}" y="{}" text-anchor="end">{}</text>"#, num(ml - 8.0), num(y(v) + 4.0), fmt(v));
        v += step;
        guard += 1;
    }
    let label_every = ((n as f64 / 1f64.max((iw / 64.0).floor())).ceil() as usize).max(1);
    for (i, l) in c.labels.iter().enumerate() {
        if i % label_every == 0 {
            g += &format!(r#"<text class="axis" x="{}" y="{}" text-anchor="middle">{}</text>"#, num(xp(i as f64)), num(h - 6.0), esc(l));
        }
    }
    let bw = 2f64.max(28f64.min(slot - 2.0));
    for (i, b) in c.bars.iter().enumerate() {
        let cx = xp(i as f64);
        let mut acc = 0.0;
        let last_idx = b.values.iter().enumerate().fold(-1i64, |li, (si, v)| if *v > 0.0 { si as i64 } else { li });
        let mut segs = String::new();
        for (si, &v) in b.values.iter().enumerate() {
            if v <= 0.0 {
                continue;
            }
            let (y0, y1) = (y(acc), y(acc + v));
            acc += v;
            let is_last = si as i64 == last_idx;
            let hh = y0 - y1 - if is_last { 0.0 } else { 2.0 };
            if hh <= 0.0 {
                continue;
            }
            let y_top = if is_last { y1 } else { y1 + 2.0 };
            let color = c.bar_series.get(si).map(|s| s.color.as_str()).unwrap_or("var(--text-3)");
            segs += &if is_last {
                format!(r#"<path d="{}" fill="{}"/>"#, bar_path(cx - bw / 2.0, y_top, bw, hh, 4.0), color)
            } else {
                format!(r#"<rect x="{}" y="{}" width="{}" height="{}" fill="{}"/>"#, num(cx - bw / 2.0), num(y_top), num(bw), num(hh), color)
            };
        }
        if b.tip.is_empty() && segs.is_empty() {
            continue;
        }
        g += &format!(
            r#"<g class="bar" data-tip="{}"><rect class="hit" x="{}" y="{}" width="{}" height="{}"/>{segs}</g>"#,
            esc(&b.tip),
            num(ml + slot * i as f64),
            num(mt),
            num(slot),
            num(ih)
        );
    }
    for r in &c.refs {
        if !r.y.is_finite() {
            continue;
        }
        let yy = y(r.y);
        g += &format!(r#"<line class="ref" x1="{}" x2="{}" y1="{}" y2="{}" stroke="{}"/>"#, num(ml), num(w - mr), num(yy), num(yy), r.color);
        g += &format!(r#"<text class="axis ref-label" x="{}" y="{}" text-anchor="end">{}</text>"#, num(w - mr - 2.0), num(yy - 5.0), esc(&r.label));
    }
    for l in &c.lines {
        let mut pts: Vec<&(f64, f64, String)> = l.points.iter().filter(|p| p.1.is_finite()).collect();
        pts.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
        if pts.len() > 1 {
            let d: String = pts.iter().enumerate().map(|(i, p)| format!("{}{},{}", if i == 0 { "M" } else { "L" }, num(xp(p.0)), num(y(p.1)))).collect();
            g += &format!(
                r#"<path class="line{}" d="{d}" stroke="{}" stroke-width="{}"/>"#,
                if l.dashed { " dashed" } else { "" },
                l.color,
                num(l.width)
            );
        }
        if l.dots || pts.len() == 1 {
            let r = if pts.len() > 120 { 2.5 } else { 3.5 };
            for p in &pts {
                let (cx, cy) = (xp(p.0), y(p.1));
                g += &format!(
                    r#"<g data-tip="{}"><circle class="hit" cx="{}" cy="{}" r="8"/><circle class="pt" cx="{}" cy="{}" r="{}" fill="{}"/></g>"#,
                    esc(&p.2),
                    num(cx),
                    num(cy),
                    num(cx),
                    num(cy),
                    num(r),
                    l.color
                );
            }
        }
    }
    if zero {
        g += &format!(r#"<line class="baseline" x1="{}" x2="{}" y1="{}" y2="{}"/>"#, num(ml), num(w - mr), num(y(0f64.max(lo))), num(y(0f64.max(lo))));
    }
    let mut leg: Vec<String> = vec![];
    if c.bar_series.len() > 1 || (!c.bar_series.is_empty() && !c.lines.is_empty()) {
        leg.extend(c.bar_series.iter().map(|s| format!(r#"<span><i style="background:{}"></i>{}</span>"#, s.color, esc(&s.name))));
    }
    if !c.lines.is_empty() && (c.lines.len() > 1 || !c.bar_series.is_empty()) {
        leg.extend(c.lines.iter().filter(|l| !l.name.is_empty()).map(|l| format!(r#"<span><i class="ln{}" style="background:{}"></i>{}</span>"#, if l.dashed { " dashed" } else { "" }, l.color, esc(&l.name))));
    }
    let legend = if leg.is_empty() { String::new() } else { format!(r#"<div class="legend">{}</div>"#, leg.concat()) };
    container.set_inner_html(&format!(r#"{legend}<svg class="chart" width="{0}" height="{1}" viewBox="0 0 {0} {1}">{g}</svg>"#, num(w), num(h)));
    if let Some(svg) = qi(container, "svg") {
        attach_tooltip(scope, container, &svg);
    }
}

/// Horizontal bars as HTML rows (label, bar, value): the most used words.
pub fn hbars_html(rows: &[(String, f64, String, String)], max_rows: usize) -> String {
    let max = rows.iter().map(|r| r.1).fold(0f64, f64::max);
    if rows.is_empty() || max <= 0.0 {
        return String::new();
    }
    rows.iter()
        .take(max_rows)
        .map(|(label, v, value, color)| {
            format!(
                r#"<div class="hbar"><span class="hbar-k" title="{0}">{0}</span><span class="hbar-track"><i style="width:{1}%;background:{2}"></i></span><span class="hbar-v">{3}</span></div>"#,
                esc(label),
                num((v / max * 1000.0).round() / 10.0),
                color,
                value
            )
        })
        .collect()
}

/// A year of days as squares (weeks across, Sunday at the top), shaded by `level` 0–4.
/// `days` run from the first Sunday shown to today: (date label, level, tip).
pub fn heatmap(scope: &Scope, container: &Element, days: &[(String, u8, String)], months: &[(usize, String)]) {
    let cols = days.len().div_ceil(7);
    let cells: String = days.iter().map(|(_, l, tip)| format!(r#"<i class="l{l}" data-tip="{}"></i>"#, esc(tip))).collect();
    let mlabels: String = months.iter().map(|(c, m)| format!(r#"<span style="grid-column:{}">{}</span>"#, c + 1, esc(m))).collect();
    container.set_inner_html(&format!(
        r#"<div class="hm" style="--cols:{cols}"><div class="hm-months">{mlabels}</div><div class="hm-grid">{cells}</div><div class="hm-legend">Less <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> More</div></div>"#
    ));
    if let Some(grid) = qi(container, ".hm-grid") {
        attach_tooltip(scope, container, &grid);
    }
}
