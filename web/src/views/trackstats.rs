//! Trackers that log a number (weight, calories) or words, and the extra charts and statistics every
//! tracker's page shows: streaks, patterns by day of the week and by hour, distributions, a year of days,
//! and a table comparing this range with the one before it and with all time.

use super::trackers::{phase_dur, phases, total};
use crate::charts::{combo_chart, hbars_html, heatmap, time_of_day_chart, Bar, Combo, LineSeries, RefLine, Series, TodItem, YKind};
use crate::dom::{qi, Scope};
use crate::js::{num, num_locale, Dt};
use crate::jv::{js_str, J};
use crate::util::{add_days, color_var, esc, fmt_ago, fmt_date, fmt_date_opts, fmt_date_time, fmt_duration, fmt_duration_opt, fmt_hour_label, minutes_of, start_of_day, start_of_week, DAY, MIN};
use serde_json::{json, Value};
use std::collections::HashMap;
use web_sys::Element;

// ------------------------------------------------------------------ kinds and values
#[derive(Clone, Copy, PartialEq)]
pub enum Kind {
    Tap,
    Stopwatch,
    Number,
    Text,
}
pub fn kind(t: &Value) -> Kind {
    match t.s("type") {
        "stopwatch" => Kind::Stopwatch,
        "number" => Kind::Number,
        "text" => Kind::Text,
        _ => Kind::Tap,
    }
}
/// A number tracker adds up each day's entries (calories) unless it averages them (weight).
pub fn sums(t: &Value) -> bool {
    t.s("agg") != "avg"
}
pub fn unit(t: &Value) -> String {
    t.s("unit").trim().to_string()
}
/// A number with thousands separators and at most two decimals: "2,150", "182.4".
pub fn fmt_n(v: f64) -> String {
    if !v.is_finite() {
        return "—".into();
    }
    num_locale(v, &json!({ "maximumFractionDigits": 2 }))
}
/// A number with the tracker's unit: "182.4 lb", "2,150 kcal", "12%".
pub fn fmt_v(t: &Value, v: f64) -> String {
    if !v.is_finite() {
        return "—".into();
    }
    let u = unit(t);
    if u.is_empty() {
        fmt_n(v)
    } else if u.starts_with(['%', '°']) {
        format!("{}{u}", fmt_n(v))
    } else {
        format!("{} {u}", fmt_n(v))
    }
}
/// A change with its sign: "+1.2 lb", "−0.8 lb".
pub fn fmt_signed(t: &Value, v: f64) -> String {
    if !v.is_finite() {
        return "—".into();
    }
    let r = (v * 100.0).round() / 100.0;
    if r == 0.0 {
        return fmt_v(t, 0.0);
    }
    format!("{}{}", if r > 0.0 { "+" } else { "−" }, fmt_v(t, r.abs()))
}
/// Rounds a worked-out number (an average, a trend) to what's worth reading: 2,098 · 184.8 · 1.39.
fn round_r(v: f64) -> f64 {
    let a = v.abs();
    let p = if a >= 1000.0 {
        1.0
    } else if a >= 10.0 {
        10.0
    } else {
        100.0
    };
    (v * p).round() / p
}
pub fn fmt_r(t: &Value, v: f64) -> String {
    if !v.is_finite() {
        return "—".into();
    }
    fmt_v(t, round_r(v))
}
fn fmt_signed_r(t: &Value, v: f64) -> String {
    if !v.is_finite() {
        return "—".into();
    }
    fmt_signed(t, round_r(v))
}
pub fn goal(t: &Value) -> Option<f64> {
    t.of("goal").filter(|g| g.is_finite())
}
/// The goal is a floor (steps, water) rather than a ceiling (calories).
pub fn goal_at_least(t: &Value) -> bool {
    t.s("goalDir") == "min"
}
pub fn meets(t: &Value, v: f64) -> bool {
    match goal(t) {
        Some(g) if goal_at_least(t) => v >= g,
        Some(g) => v <= g,
        None => false,
    }
}
fn goal_text(t: &Value) -> String {
    match goal(t) {
        Some(g) => format!("{} {}", if goal_at_least(t) { "at least" } else { "at most" }, fmt_v(t, g)),
        None => String::new(),
    }
}
pub fn val(e: &Value) -> f64 {
    e.f("v")
}
pub fn word(e: &Value) -> String {
    e.s("text").trim().to_string()
}
fn word_key(w: &str) -> String {
    w.trim().to_lowercase()
}
/// Words with how often each was used, most used first; each shown as it was last typed.
pub fn word_counts(list: &[&Value]) -> Vec<(String, usize)> {
    let mut map: HashMap<String, (String, usize, f64)> = HashMap::new();
    for e in list {
        let w = word(e);
        if w.is_empty() {
            continue;
        }
        let k = word_key(&w);
        let x = map.entry(k).or_insert((w.clone(), 0, f64::NEG_INFINITY));
        x.1 += 1;
        if e.f("t") >= x.2 {
            x.0 = w;
            x.2 = e.f("t");
        }
    }
    let mut v: Vec<(String, usize)> = map.into_values().map(|(w, c, _)| (w, c)).collect();
    v.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.to_lowercase().cmp(&b.0.to_lowercase())));
    v
}
/// One value for a day: how many entries (taps, words), the time (stopwatch), or the day's total or
/// average (numbers).
pub fn day_value(t: &Value, k: Kind, list: &[&Value]) -> f64 {
    match k {
        Kind::Tap | Kind::Text => list.len() as f64,
        Kind::Stopwatch => list.iter().map(|e| total(e)).filter(|x| x.is_finite()).sum(),
        Kind::Number => {
            let vs: Vec<f64> = list.iter().map(|e| val(e)).filter(|x| x.is_finite()).collect();
            if vs.is_empty() {
                f64::NAN
            } else if sums(t) {
                vs.iter().sum()
            } else {
                vs.iter().sum::<f64>() / vs.len() as f64
            }
        }
    }
}
/// A day's value as text.
fn fmt_day(t: &Value, k: Kind, v: f64) -> String {
    match k {
        Kind::Tap => format!("{} {}", fmt_n(v), if v == 1.0 { "time" } else { "times" }),
        Kind::Text => format!("{} {}", fmt_n(v), if v == 1.0 { "entry" } else { "entries" }),
        Kind::Stopwatch => fmt_duration(v),
        Kind::Number => fmt_v(t, v),
    }
}
/// Days since `base` (a midnight), counted by calendar day so DST doesn't shift them.
pub fn day_idx(base: f64, ms: f64) -> i64 {
    ((start_of_day(&Dt::from_ms(ms)).ms() - base) / DAY + 0.5).floor() as i64
}
fn short_date(ms: f64) -> String {
    let d = Dt::from_ms(ms);
    if d.y() == Dt::now().y() {
        fmt_date_opts(&d, json!({ "month": "short", "day": "numeric" }))
    } else {
        fmt_date_opts(&d, json!({ "month": "short", "day": "numeric", "year": "numeric" }))
    }
}
fn weekday_name(w: usize, plural: bool) -> String {
    // 1 January 2023 was a Sunday.
    let n = fmt_date_opts(&Dt::ymd(2023.0, 0.0, 1.0 + w as f64), json!({ "weekday": if plural { "long" } else { "short" } }));
    if plural {
        format!("{n}s")
    } else {
        n
    }
}
fn median(v: &[f64]) -> f64 {
    if v.is_empty() {
        return f64::NAN;
    }
    let mut s = v.to_vec();
    s.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let m = s.len() / 2;
    if s.len() % 2 == 1 {
        s[m]
    } else {
        (s[m - 1] + s[m]) / 2.0
    }
}
fn mean(v: &[f64]) -> f64 {
    if v.is_empty() {
        f64::NAN
    } else {
        v.iter().sum::<f64>() / v.len() as f64
    }
}
fn std_dev(v: &[f64]) -> f64 {
    if v.len() < 2 {
        return f64::NAN;
    }
    let m = mean(v);
    (v.iter().map(|x| (x - m).powi(2)).sum::<f64>() / (v.len() - 1) as f64).sqrt()
}
/// Least-squares line through (day, value): (slope per day, value at day 0). Needs 3 days spread over
/// at least 3 calendar days.
fn regression(pts: &[(f64, f64)]) -> Option<(f64, f64)> {
    if pts.len() < 3 {
        return None;
    }
    let (minx, maxx) = pts.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |a, p| (a.0.min(p.0), a.1.max(p.0)));
    if maxx - minx < 2.0 {
        return None;
    }
    let n = pts.len() as f64;
    let mx = pts.iter().map(|p| p.0).sum::<f64>() / n;
    let my = pts.iter().map(|p| p.1).sum::<f64>() / n;
    let sxx: f64 = pts.iter().map(|p| (p.0 - mx).powi(2)).sum();
    let sxy: f64 = pts.iter().map(|p| (p.0 - mx) * (p.1 - my)).sum();
    if sxx == 0.0 {
        return None;
    }
    let slope = sxy / sxx;
    Some((slope, my - slope * mx))
}
fn pct(a: f64, b: f64) -> String {
    if b <= 0.0 {
        return "0%".into();
    }
    format!("{}%", num((a / b * 100.0).round()))
}
fn plural(n: usize, one: &str, many: &str) -> String {
    format!("{} {}", fmt_n(n as f64), if n == 1 { one } else { many })
}

// ------------------------------------------------------------------ windows of days
/// The entries of `days` calendar days from `a` (a midnight), grouped by day.
struct Win<'a> {
    a: f64,
    days: usize,
    list: Vec<&'a Value>,
    by_day: Vec<Vec<&'a Value>>,
}
fn window<'a>(ents: &'a [Value], a: &Dt, days: usize) -> Win<'a> {
    let a_ms = start_of_day(a).ms();
    let mut by_day: Vec<Vec<&Value>> = vec![vec![]; days];
    let mut list = vec![];
    for e in ents {
        let i = day_idx(a_ms, e.f("t"));
        if i >= 0 && (i as usize) < days {
            by_day[i as usize].push(e);
            list.push(e);
        }
    }
    Win { a: a_ms, days, list, by_day }
}
impl Win<'_> {
    fn logged(&self) -> usize {
        self.by_day.iter().filter(|d| !d.is_empty()).count()
    }
    /// (day index, value) for each day with an entry.
    fn day_vals(&self, t: &Value, k: Kind) -> Vec<(usize, f64)> {
        self.by_day.iter().enumerate().filter(|(_, d)| !d.is_empty()).map(|(i, d)| (i, day_value(t, k, d))).filter(|x| x.1.is_finite()).collect()
    }
    fn day_ms(&self, i: usize) -> f64 {
        add_days(&Dt::from_ms(self.a), i as f64).ms()
    }
    fn longest(&self) -> usize {
        let (mut best, mut run) = (0, 0);
        for d in &self.by_day {
            if d.is_empty() {
                run = 0;
            } else {
                run += 1;
                best = best.max(run);
            }
        }
        best
    }
}

/// The Streak tile: by the tracker's own streak rule (a day by default).
pub fn streak_tile(t: &Value, ents: &[Value]) -> (String, String, String) {
    super::streak::tile(t, ents)
}

// ------------------------------------------------------------------ tiles
/// The tiles at the top of a number or words tracker's page.
pub fn value_tiles(t: &Value, ents: &[Value], from: &Dt, range: f64, range_label: &str) -> Vec<(String, String, String)> {
    let k = kind(t);
    let now = crate::js::now();
    let today = start_of_day(&Dt::now());
    let tw = window(ents, &today, 1);
    let w = window(ents, from, range as usize);
    let mut tiles = vec![];
    if k == Kind::Text {
        let words = word_counts(&w.list);
        tiles.push(("Today".into(), tw.list.len().to_string(), String::new()));
        tiles.push((format!("Last {range_label}"), w.list.len().to_string(), plural(w.logged(), "day logged", "days logged")));
        tiles.push(("Different words".into(), words.len().to_string(), String::new()));
        match words.first() {
            Some((wd, c)) => tiles.push(("Most common".into(), wd.clone(), format!("{} · {}", plural(*c, "time", "times"), pct(*c as f64, w.list.len() as f64)))),
            None => tiles.push(("Most common".into(), "—".into(), String::new())),
        }
        tiles.push(streak_tile(t, ents));
        return tiles;
    }
    let dv = w.day_vals(t, k);
    let vals: Vec<f64> = dv.iter().map(|x| x.1).collect();
    let trend = regression(&dv.iter().map(|(i, v)| (*i as f64, *v)).collect::<Vec<_>>());
    let trend_tile = (
        "Trend".to_string(),
        trend.map(|(s, _)| fmt_signed_r(t, s * 7.0)).unwrap_or_else(|| "—".into()),
        if trend.is_some() { format!("per week · last {range_label}") } else { "needs 3 days or more".into() },
    );
    if sums(t) {
        let today_total = day_value(t, k, &tw.by_day[0]);
        let today_v = if today_total.is_finite() { today_total } else { 0.0 };
        let sub = match goal(t) {
            Some(g) if goal_at_least(t) => {
                if today_v >= g {
                    "goal met".to_string()
                } else {
                    format!("{} to go", fmt_v(t, g - today_v))
                }
            }
            Some(g) => {
                if today_v <= g {
                    format!("{} left", fmt_v(t, g - today_v))
                } else {
                    format!("{} over", fmt_v(t, today_v - g))
                }
            }
            None => plural(tw.list.len(), "entry", "entries"),
        };
        tiles.push(("Today".into(), fmt_v(t, today_v), sub));
        tiles.push(("Average per day".into(), if vals.is_empty() { "—".into() } else { fmt_r(t, mean(&vals)) }, format!("{} of {} days logged", fmt_n(w.logged() as f64), fmt_n(w.days as f64))));
        if goal(t).is_some() {
            let met = vals.iter().filter(|v| meets(t, **v)).count();
            tiles.push(("Goal met".into(), format!("{met} of {}", w.logged()), format!("days {}", goal_text(t))));
        } else {
            match dv.iter().cloned().fold(None, |a: Option<(usize, f64)>, x| if a.is_none_or(|a| x.1 > a.1) { Some(x) } else { a }) {
                Some((i, v)) => tiles.push(("Highest day".into(), fmt_v(t, v), short_date(w.day_ms(i)))),
                None => tiles.push(("Highest day".into(), "—".into(), String::new())),
            }
        }
        tiles.push(trend_tile);
        tiles.push(streak_tile(t, ents));
    } else {
        let last = ents.iter().filter(|e| val(e).is_finite()).max_by(|a, b| a.f("t").partial_cmp(&b.f("t")).unwrap_or(std::cmp::Ordering::Equal));
        tiles.push(("Latest".into(), last.map(|e| fmt_v(t, val(e))).unwrap_or_else(|| "—".into()), last.map(|e| fmt_ago(e.f("t"), now)).unwrap_or_default()));
        let in_r: Vec<&Value> = w.list.iter().copied().filter(|e| val(e).is_finite()).collect();
        if in_r.len() >= 2 {
            let (a, b) = (in_r[0], in_r[in_r.len() - 1]);
            tiles.push(("Change".into(), fmt_signed(t, val(b) - val(a)), format!("since {}", short_date(a.f("t")))));
        } else {
            tiles.push(("Change".into(), "—".into(), format!("in the last {range_label}")));
        }
        let ev: Vec<f64> = in_r.iter().map(|e| val(e)).collect();
        let (lo, hi) = ev.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |a, v| (a.0.min(*v), a.1.max(*v)));
        tiles.push(("Average".into(), if ev.is_empty() { "—".into() } else { fmt_r(t, mean(&ev)) }, if ev.is_empty() { String::new() } else { format!("low {} · high {}", fmt_n(lo), fmt_n(hi)) }));
        if let (Some(g), Some(l)) = (goal(t), last) {
            let lv = val(l);
            if meets(t, lv) {
                tiles.push(("Goal".into(), "Reached".into(), goal_text(t)));
            } else {
                tiles.push(("To goal".into(), fmt_v(t, (lv - g).abs()), goal_text(t)));
            }
        }
        tiles.push(trend_tile);
    }
    tiles
}

// ------------------------------------------------------------------ chart layout
/// The charts on a tracker's page: (key, title, note, full width). "c1" and "c2" are the main chart and
/// the time of day.
pub fn chart_slots(t: &Value) -> Vec<(&'static str, String, String, bool)> {
    let k = kind(t);
    let dow_note = match k {
        Kind::Tap | Kind::Text => "Average per day".to_string(),
        Kind::Stopwatch => "Average time per day".to_string(),
        Kind::Number if sums(t) => "Average daily total".to_string(),
        Kind::Number => "Average".to_string(),
    };
    let dow = ("dow", "By day of the week".to_string(), dow_note, false);
    let hour = ("hour", "By hour".to_string(), "Entries in each hour of the day".to_string(), false);
    let hm = ("hm", "Consistency".to_string(), "The past year · each square is a day".to_string(), true);
    let tod = ("c2", "Time of day".to_string(), "When each entry was logged".to_string(), false);
    match k {
        Kind::Tap => vec![("c1", "Times per day".into(), String::new(), false), ("c2", "Time of day".into(), "When each press happened".into(), false), dow, hour, hm],
        Kind::Stopwatch => vec![
            ("c1", "Duration per session".into(), String::new(), false),
            ("c2", "Time of day".into(), "When each interval ran".into(), false),
            dow,
            ("dist", "Session lengths".into(), "How many sessions lasted how long".into(), false),
            hm,
        ],
        Kind::Number => {
            let (title, note) = if sums(t) { ("Total per day", "With the 7-day average") } else { ("Every entry", "With the 7-day average and the trend") };
            vec![
                ("c1", title.into(), note.into(), true),
                dow,
                ("dist", "Distribution".into(), if sums(t) { "How often each daily total came up".into() } else { "How often each value came up".into() }, false),
                tod,
                hour,
                hm,
            ]
        }
        Kind::Text => vec![("c1", "Words per day".into(), "The 5 most used and the rest".into(), true), ("top", "Most used".into(), "In this range".into(), false), dow, tod, hour, hm],
    }
}
pub fn charts_html(t: &Value) -> String {
    chart_slots(t)
        .iter()
        .map(|(key, title, note, wide)| {
            let attr = match *key {
                "c1" => "data-c1".to_string(),
                "c2" => "data-c2".to_string(),
                k => format!(r#"data-cx="{k}""#),
            };
            format!(
                r#"<section class="card{}"><div class="card-head"><h2{}>{}</h2><span class="muted">{}</span></div><div class="chart-box" {attr}></div></section>"#,
                if *wide { " wide" } else { "" },
                if *key == "c1" { " data-c1-title" } else { "" },
                esc(title),
                esc(note)
            )
        })
        .collect()
}
fn slot(container: &Element, key: &str) -> Option<Element> {
    qi(container, &format!(r#"[data-cx="{key}"]"#))
}

// ------------------------------------------------------------------ the charts
fn day_labels(days: &[Dt], n_days: f64) -> Vec<String> {
    days.iter()
        .map(|d| {
            if n_days <= 7.0 {
                fmt_date_opts(d, json!({ "weekday": "short" }))
            } else if n_days <= 90.0 {
                format!("{}/{}", num(d.m() + 1.0), num(d.d()))
            } else {
                fmt_date_opts(d, json!({ "month": "short" }))
            }
        })
        .collect()
}
/// The average of the days with a value among each day and the 6 before it.
fn moving_avg(vals: &[Option<f64>]) -> Vec<(f64, f64, String)> {
    (0..vals.len())
        .filter_map(|i| {
            let w: Vec<f64> = vals[i.saturating_sub(6)..=i].iter().flatten().copied().collect();
            if w.is_empty() {
                None
            } else {
                Some((i as f64, mean(&w), String::new()))
            }
        })
        .collect()
}
fn text_colors(words: &[(String, usize)]) -> HashMap<String, String> {
    words.iter().take(5).enumerate().map(|(i, (w, _))| (word_key(w), color_var(&json!(i)))).collect()
}
fn word_color(colors: &HashMap<String, String>, w: &str) -> String {
    colors.get(&word_key(w)).cloned().unwrap_or_else(|| "var(--text-3)".into())
}

/// The main chart and the time of day for number and words trackers.
pub fn draw_value_main(sc: &Scope, container: &Element, t: &Value, in_range: &[Value], from: &Dt, n_days: f64) {
    let k = kind(t);
    let nd = n_days as usize;
    let w = window(in_range, from, nd);
    let days: Vec<Dt> = (0..nd).map(|i| add_days(from, i as f64)).collect();
    let labels = day_labels(&days, n_days);
    let color = color_var(t.g("color"));
    if let Some(c1) = qi(container, "[data-c1]") {
        if k == Kind::Number {
            let per_day: Vec<Option<f64>> = w.by_day.iter().map(|d| if d.is_empty() { None } else { Some(day_value(t, k, d)).filter(|v| v.is_finite()) }).collect();
            let mut lines = vec![];
            let mut bars = vec![];
            let mut bar_series = vec![];
            if sums(t) {
                bar_series.push(Series { name: js_str(t.g("name")), color: color.clone() });
                bars = days
                    .iter()
                    .enumerate()
                    .map(|(i, d)| match per_day[i] {
                        Some(v) => Bar {
                            label: labels[i].clone(),
                            values: vec![v],
                            tip: format!(
                                "<b>{}</b><br>{} · {}{}",
                                esc(&fmt_date(d)),
                                esc(&fmt_v(t, v)),
                                plural(w.by_day[i].len(), "entry", "entries"),
                                match goal(t) {
                                    Some(_) => format!("<br>{}", if meets(t, v) { "Goal met" } else { "Goal not met" }),
                                    None => String::new(),
                                }
                            ),
                        },
                        None => Bar { label: labels[i].clone(), values: vec![], tip: String::new() },
                    })
                    .collect();
            } else {
                let pts: Vec<(f64, f64, String)> = w
                    .list
                    .iter()
                    .filter(|e| val(e).is_finite())
                    .map(|e| {
                        let tt = e.f("t");
                        let i = day_idx(w.a, tt) as f64;
                        let note = e.s("note").trim().to_string();
                        (
                            i + minutes_of(&Dt::from_ms(tt)) / 1440.0 - 0.5,
                            val(e),
                            format!("<b>{}</b><br>{}{}", esc(&fmt_date_time(tt)), esc(&fmt_v(t, val(e))), if note.is_empty() { String::new() } else { format!("<br>{}", esc(&note)) }),
                        )
                    })
                    .collect();
                lines.push(LineSeries { name: js_str(t.g("name")), color: color.clone(), points: pts, dots: true, dashed: false, width: 2.0 });
                let dv: Vec<(f64, f64)> = per_day.iter().enumerate().filter_map(|(i, v)| v.map(|v| (i as f64, v))).collect();
                if let Some((slope, b)) = regression(&dv) {
                    let (x0, x1) = (dv[0].0, dv[dv.len() - 1].0);
                    lines.push(LineSeries { name: "Trend".into(), color: "var(--text-3)".into(), points: vec![(x0, b + slope * x0, String::new()), (x1, b + slope * x1, String::new())], dots: false, dashed: true, width: 1.5 });
                }
            }
            if n_days >= 30.0 {
                let at = if sums(t) { 0 } else { 1usize.min(lines.len()) };
                lines.insert(at, LineSeries { name: "7-day average".into(), color: "var(--text)".into(), points: moving_avg(&per_day), dots: false, dashed: false, width: 1.75 });
            }
            let refs = goal(t).map(|g| vec![RefLine { y: g, label: format!("Goal {}", fmt_v(t, g)), color: "var(--text-2)".into() }]).unwrap_or_default();
            combo_chart(
                sc,
                &c1,
                &Combo { labels: labels.clone(), bars, bar_series, lines, refs, zero: sums(t), y: YKind::Number, height: 260.0, empty: "Nothing logged in this range yet".into(), has_data: per_day.iter().any(|v| v.is_some()) },
            );
        } else {
            let words = word_counts(&w.list);
            let top: Vec<(String, usize)> = words.iter().take(5).cloned().collect();
            let colors = text_colors(&words);
            let mut series: Vec<Series> = top.iter().map(|(wd, _)| Series { name: wd.clone(), color: word_color(&colors, wd) }).collect();
            let other = words.len() > 5;
            if other {
                series.push(Series { name: "Other".into(), color: "var(--text-3)".into() });
            }
            let bars: Vec<Bar> = days
                .iter()
                .enumerate()
                .map(|(i, d)| {
                    let dw = word_counts(&w.by_day[i]);
                    let mut vals: Vec<f64> = top.iter().map(|(wd, _)| dw.iter().find(|x| word_key(&x.0) == word_key(wd)).map(|x| x.1 as f64).unwrap_or(0.0)).collect();
                    if other {
                        vals.push(dw.iter().filter(|x| !colors.contains_key(&word_key(&x.0))).map(|x| x.1 as f64).sum());
                    }
                    Bar {
                        label: labels[i].clone(),
                        values: vals,
                        tip: if dw.is_empty() {
                            String::new()
                        } else {
                            format!("<b>{}</b>{}", esc(&fmt_date(d)), dw.iter().map(|(wd, c)| format!(r#"<br><i class="sw" style="background:{}"></i>{}: {c}"#, word_color(&colors, wd), esc(wd))).collect::<String>())
                        },
                    }
                })
                .collect();
            combo_chart(
                sc,
                &c1,
                &Combo { labels: labels.clone(), bars, bar_series: series, lines: vec![], refs: vec![], zero: true, y: YKind::Count, height: 240.0, empty: "Nothing logged in this range yet".into(), has_data: !w.list.is_empty() },
            );
        }
    }
    if let Some(c2) = qi(container, "[data-c2]") {
        let colors = text_colors(&word_counts(&w.list));
        let items: Vec<TodItem> = w
            .list
            .iter()
            .map(|e| {
                let tt = e.f("t");
                let dt = Dt::from_ms(tt);
                let (c, what) = if k == Kind::Text { (word_color(&colors, &word(e)), word(e)) } else { (color.clone(), fmt_v(t, val(e))) };
                TodItem { day: day_idx(w.a, tt) as usize, start: minutes_of(&dt) + dt.s() / 60.0, end: None, color: c, tip: format!("<b>{}</b><br>{}", esc(&fmt_date_time(tt)), esc(&what)) }
            })
            .collect();
        time_of_day_chart(sc, &c2, &labels, &items, 260.0, "Nothing logged in this range yet");
    }
    if let Some(top) = slot(container, "top") {
        let words = word_counts(&w.list);
        let colors = text_colors(&words);
        let n = w.list.len() as f64;
        let rows: Vec<(String, f64, String, String)> = words.iter().map(|(wd, c)| (wd.clone(), *c as f64, format!("{c} · {}", pct(*c as f64, n)), word_color(&colors, wd))).collect();
        let html = hbars_html(&rows, 12);
        top.set_inner_html(&if html.is_empty() {
            r#"<div class="chart-empty" style="height:220px">Nothing logged in this range yet</div>"#.to_string()
        } else {
            format!(r#"<div class="hbars">{html}</div>{}"#, if words.len() > 12 { format!(r#"<p class="muted small">and {} more</p>"#, words.len() - 12) } else { String::new() })
        });
    }
}

/// The charts every tracker has: by day of the week, by hour, distribution, and a year of days.
pub fn draw_extra(sc: &Scope, container: &Element, t: &Value, all: &[Value], from: &Dt, n_days: f64) {
    let k = kind(t);
    let nd = n_days as usize;
    let w = window(all, from, nd);
    let color = color_var(t.g("color"));
    if let Some(el) = slot(container, "dow") {
        let mut n_wd = [0usize; 7];
        let mut sum_wd = [0f64; 7];
        let mut logged_wd = [0usize; 7];
        for i in 0..nd {
            let wd = add_days(from, i as f64).dow();
            n_wd[wd] += 1;
            if !w.by_day[i].is_empty() {
                let v = day_value(t, k, &w.by_day[i]);
                if v.is_finite() {
                    sum_wd[wd] += v;
                    logged_wd[wd] += 1;
                }
            }
        }
        // Numbers average the days that were logged; counts and times average every day.
        let avg = |wd: usize| if k == Kind::Number { if logged_wd[wd] > 0 { sum_wd[wd] / logged_wd[wd] as f64 } else { 0.0 } } else if n_wd[wd] > 0 { sum_wd[wd] / n_wd[wd] as f64 } else { 0.0 };
        let bars: Vec<Bar> = (0..7)
            .map(|wd| {
                let a = avg(wd);
                Bar {
                    label: weekday_name(wd, false),
                    values: vec![a],
                    tip: format!(
                        "<b>{}</b><br>{}<br>{} of {}",
                        esc(&weekday_name(wd, true)),
                        if logged_wd[wd] == 0 { "Nothing logged".to_string() } else { format!("Average {}", esc(&if k == Kind::Stopwatch { fmt_duration(a) } else if k == Kind::Number { fmt_r(t, a) } else { fmt_n((a * 10.0).round() / 10.0) })) },
                        plural(logged_wd[wd], "day logged", "days logged"),
                        n_wd[wd]
                    ),
                }
            })
            .collect();
        let y = if k == Kind::Stopwatch { YKind::Duration } else { YKind::Number };
        // A measurement (weight) is drawn as points so small differences show; the rest as bars from 0.
        let measure = k == Kind::Number && !sums(t);
        let (bars, lines) = if measure {
            let pts: Vec<(f64, f64, String)> = bars.into_iter().enumerate().filter(|(wd, _)| logged_wd[*wd] > 0).map(|(wd, b)| (wd as f64, b.values[0], b.tip)).collect();
            (vec![], vec![LineSeries { name: js_str(t.g("name")), color: color.clone(), points: pts, dots: true, dashed: false, width: 2.0 }])
        } else {
            (bars, vec![])
        };
        combo_chart(
            sc,
            &el,
            &Combo {
                labels: (0..7).map(|wd| weekday_name(wd, false)).collect(),
                bars,
                bar_series: if measure { vec![] } else { vec![Series { name: js_str(t.g("name")), color: color.clone() }] },
                lines,
                refs: vec![],
                zero: !measure,
                y,
                height: 220.0,
                empty: "Nothing logged in this range yet".into(),
                has_data: logged_wd.iter().any(|c| *c > 0),
            },
        );
    }
    if let Some(el) = slot(container, "hour") {
        let mut hours = [0usize; 24];
        for e in &w.list {
            hours[Dt::from_ms(e.f("t")).h() as usize % 24] += 1;
        }
        let n = w.list.len() as f64;
        let bars: Vec<Bar> = (0..24)
            .map(|h| Bar {
                label: fmt_hour_label(h as f64),
                values: vec![hours[h] as f64],
                tip: format!("<b>{} – {}</b><br>{} · {}", fmt_hour_label(h as f64), fmt_hour_label(((h + 1) % 24) as f64), plural(hours[h], "entry", "entries"), pct(hours[h] as f64, n)),
            })
            .collect();
        combo_chart(
            sc,
            &el,
            &Combo {
                labels: (0..24).map(|h| fmt_hour_label(h as f64)).collect(),
                bars,
                bar_series: vec![Series { name: js_str(t.g("name")), color: color.clone() }],
                lines: vec![],
                refs: vec![],
                zero: true,
                y: YKind::Count,
                height: 220.0,
                empty: "Nothing logged in this range yet".into(),
                has_data: !w.list.is_empty(),
            },
        );
    }
    if let Some(el) = slot(container, "dist") {
        // Values in the unit they're shown in (minutes for sessions).
        let (vals, what): (Vec<f64>, (&str, &str)) = match k {
            Kind::Stopwatch => (w.list.iter().map(|e| total(e) / MIN).filter(|v| v.is_finite()).collect(), ("session", "sessions")),
            Kind::Number if sums(t) => (w.day_vals(t, k).iter().map(|x| x.1).collect(), ("day", "days")),
            _ => (w.list.iter().map(|e| val(e)).filter(|v| v.is_finite()).collect(), ("entry", "entries")),
        };
        let fmt = |v: f64| if k == Kind::Stopwatch { fmt_duration_opt(v * MIN, v < 10.0) } else { fmt_n(v) };
        if vals.len() < 2 {
            el.set_inner_html(r#"<div class="chart-empty" style="height:220px">Needs at least 2 entries in this range</div>"#);
        } else {
            let (lo, hi) = vals.iter().fold((f64::INFINITY, f64::NEG_INFINITY), |a, v| (a.0.min(*v), a.1.max(*v)));
            let step = if hi > lo { nice(((hi - lo) / 8.0).max(1e-9)) } else { 1f64.max(nice(lo.abs() / 10.0)) };
            let start = (lo / step).floor() * step;
            let nb = (((hi - start) / step).floor() as usize + 1).clamp(1, 40);
            let mut counts = vec![0usize; nb];
            for v in &vals {
                let i = (((v - start) / step).floor().max(0.0) as usize).min(nb - 1);
                counts[i] += 1;
            }
            let total_n = vals.len() as f64;
            let labels: Vec<String> = (0..nb).map(|i| fmt(start + step * i as f64)).collect();
            let bars: Vec<Bar> = (0..nb)
                .map(|i| {
                    let (a, b) = (start + step * i as f64, start + step * (i + 1) as f64);
                    Bar {
                        label: labels[i].clone(),
                        values: vec![counts[i] as f64],
                        tip: format!(
                            "<b>{} – {}{}</b><br>{} · {}",
                            esc(&fmt(a)),
                            esc(&fmt(b)),
                            if k == Kind::Number && !unit(t).is_empty() { format!(" {}", esc(&unit(t))) } else { String::new() },
                            plural(counts[i], what.0, what.1),
                            pct(counts[i] as f64, total_n)
                        ),
                    }
                })
                .collect();
            combo_chart(
                sc,
                &el,
                &Combo {
                    labels,
                    bars,
                    bar_series: vec![Series { name: js_str(t.g("name")), color: color.clone() }],
                    lines: vec![],
                    refs: vec![],
                    zero: true,
                    y: YKind::Count,
                    height: 220.0,
                    empty: "Nothing logged in this range yet".into(),
                    has_data: true,
                },
            );
        }
    }
    if let Some(el) = slot(container, "hm") {
        let today = start_of_day(&Dt::now());
        let start = start_of_week(&add_days(&today, -364.0));
        let n = (day_idx(start.ms(), today.ms()) + 1).max(1) as usize;
        let yw = window(all, &start, n);
        let vals: Vec<f64> = yw
            .by_day
            .iter()
            .map(|d| {
                if d.is_empty() {
                    0.0
                } else if k == Kind::Number && !sums(t) {
                    // Measurements: a day counts by how many times it was logged.
                    d.len() as f64
                } else {
                    let v = day_value(t, k, d);
                    if v.is_finite() && v > 0.0 {
                        v
                    } else {
                        // A logged day always shows, even when its total is 0.
                        f64::MIN_POSITIVE
                    }
                }
            })
            .collect();
        let max = vals.iter().copied().fold(0f64, f64::max);
        let days: Vec<(String, u8, String)> = (0..n)
            .map(|i| {
                let d = add_days(&start, i as f64);
                let v = vals[i];
                let level = if v <= 0.0 || max <= 0.0 { 0 } else { ((v / max * 4.0).ceil() as u8).clamp(1, 4) };
                let what = if yw.by_day[i].is_empty() {
                    "Nothing logged".to_string()
                } else if k == Kind::Number && !sums(t) {
                    let dv = day_value(t, k, &yw.by_day[i]);
                    format!("{}{}", fmt_v(t, dv), if yw.by_day[i].len() > 1 { format!(" (average of {})", yw.by_day[i].len()) } else { String::new() })
                } else {
                    fmt_day(t, k, day_value(t, k, &yw.by_day[i]))
                };
                (fmt_date(&d), level, format!("<b>{}</b><br>{}", esc(&fmt_date(&d)), esc(&what)))
            })
            .collect();
        let mut months = vec![];
        let mut prev_m = -1.0;
        for c in 0..n.div_ceil(7) {
            let d = add_days(&start, (c * 7) as f64);
            // A month is named over the first week that starts in it.
            if d.m() != prev_m {
                if c > 0 || d.d() <= 7.0 {
                    months.push((c, fmt_date_opts(&d, json!({ "month": "short" }))));
                }
                prev_m = d.m();
            }
        }
        // Drop a first label that would run into the next one.
        if months.len() > 1 && months[1].0 - months[0].0 < 3 {
            months.remove(0);
        }
        heatmap(sc, &el, &days, &months);
    }
}
fn nice(raw: f64) -> f64 {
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

// ------------------------------------------------------------------ the statistics table
/// A table of statistics: the range shown, the same length of time before it, and all time.
pub fn stats_html(t: &Value, ents: &[Value], from: &Dt, range: f64, range_label: &str) -> String {
    if ents.is_empty() {
        return r#"<p class="muted">Statistics show up once something is logged.</p>"#.into();
    }
    let k = kind(t);
    let nd = range as usize;
    let today = start_of_day(&Dt::now());
    let first = ents.iter().map(|e| e.f("t")).fold(f64::INFINITY, f64::min);
    let last = ents.iter().map(|e| e.f("t")).fold(f64::NEG_INFINITY, f64::max);
    let a_all = start_of_day(&Dt::from_ms(first));
    let end_all = if last > today.ms() { start_of_day(&Dt::from_ms(last)) } else { today.clone() };
    let all_days = (day_idx(a_all.ms(), end_all.ms()) + 1).max(1) as usize;
    let wins = [window(ents, from, nd), window(ents, &add_days(from, -range), nd), window(ents, &a_all, all_days)];
    let before = match nd {
        7 => "The week before".to_string(),
        365 => "The year before".to_string(),
        _ => format!("The {range_label} before"),
    };
    let heads = [format!("Last {range_label}"), before, "All time".to_string()];
    let mut rows: Vec<(String, Vec<String>)> = vec![];
    let mut row = |label: &str, f: &dyn Fn(&Win) -> String| rows.push((label.to_string(), wins.iter().map(|w| if w.list.is_empty() { "—".to_string() } else { f(w) }).collect()));
    let ent_word = match k {
        Kind::Stopwatch => "Sessions",
        _ => "Entries",
    };
    row(ent_word, &|w| fmt_n(w.list.len() as f64));
    row("Days logged", &|w| format!("{} of {}", fmt_n(w.logged() as f64), fmt_n(w.days as f64)));
    row("Most days in a row", &|w| plural(w.longest(), "day", "days"));
    let best_day = |w: &Win, high: bool| -> String {
        let dv = w.day_vals(t, k);
        let pick = dv.iter().cloned().fold(None, |a: Option<(usize, f64)>, x| if a.is_none_or(|a| if high { x.1 > a.1 } else { x.1 < a.1 }) { Some(x) } else { a });
        match pick {
            Some((i, v)) => format!("{} · {}", fmt_day(t, k, v), short_date(w.day_ms(i))),
            None => "—".into(),
        }
    };
    let gap = |w: &Win| -> String {
        let ts: Vec<f64> = w.list.iter().map(|e| e.f("t")).collect();
        if ts.len() < 2 {
            return "—".into();
        }
        let g: Vec<f64> = ts.windows(2).map(|p| p[1] - p[0]).collect();
        fmt_duration_opt(mean(&g), false)
    };
    let top_hour = |w: &Win| -> String {
        let mut hours = [0usize; 24];
        for e in &w.list {
            hours[Dt::from_ms(e.f("t")).h() as usize % 24] += 1;
        }
        let (h, c) = hours.iter().enumerate().fold((0, 0), |a, (h, c)| if *c > a.1 { (h, *c) } else { a });
        if c == 0 {
            "—".into()
        } else {
            format!("{} – {}", fmt_hour_label(h as f64), fmt_hour_label(((h + 1) % 24) as f64))
        }
    };
    let top_weekday = |w: &Win| -> String {
        let mut sum = [0f64; 7];
        let mut cnt = [0usize; 7];
        for (i, d) in w.by_day.iter().enumerate() {
            if d.is_empty() {
                continue;
            }
            let v = day_value(t, k, d);
            if v.is_finite() {
                let wd = Dt::from_ms(w.day_ms(i)).dow();
                sum[wd] += v;
                cnt[wd] += 1;
            }
        }
        // Counts and times: the weekday with the most in all; numbers: the highest average day.
        let score = |wd: usize| if k == Kind::Number { if cnt[wd] > 0 { sum[wd] / cnt[wd] as f64 } else { f64::NEG_INFINITY } } else { sum[wd] };
        let best = (0..7).fold(None, |a: Option<usize>, wd| if cnt[wd] > 0 && a.is_none_or(|b| score(wd) > score(b)) { Some(wd) } else { a });
        best.map(|wd| weekday_name(wd, true)).unwrap_or_else(|| "—".into())
    };
    match k {
        Kind::Tap => {
            row("Average per day", &|w| fmt_n((w.list.len() as f64 / w.days as f64 * 10.0).round() / 10.0));
            row("Busiest day", &|w| best_day(w, true));
            row("Average time between", &gap);
            row("Busiest weekday", &top_weekday);
            row("Busiest hour", &top_hour);
        }
        Kind::Text => {
            row("Average per day", &|w| fmt_n((w.list.len() as f64 / w.days as f64 * 10.0).round() / 10.0));
            row("Different words", &|w| fmt_n(word_counts(&w.list).len() as f64));
            row("Most common", &|w| {
                let wc = word_counts(&w.list);
                wc.first().map(|(wd, c)| format!("{} · {}", wd, pct(*c as f64, w.list.len() as f64))).unwrap_or_else(|| "—".into())
            });
            row("Average time between", &gap);
            row("Busiest weekday", &top_weekday);
            row("Busiest hour", &top_hour);
        }
        Kind::Stopwatch => {
            let ps = phases(t);
            let totals = |w: &Win| -> Vec<f64> { w.list.iter().map(|e| total(e)).filter(|x| x.is_finite()).collect() };
            row("Total time", &|w| fmt_duration(totals(w).iter().sum()));
            row("Time per day", &|w| fmt_duration(totals(w).iter().sum::<f64>() / w.days as f64));
            row("Average session", &|w| fmt_duration(mean(&totals(w))));
            row("Median session", &|w| fmt_duration(median(&totals(w))));
            row("Shortest", &|w| fmt_duration(totals(w).iter().copied().fold(f64::INFINITY, f64::min)));
            row("Longest", &|w| fmt_duration(totals(w).iter().copied().fold(f64::NEG_INFINITY, f64::max)));
            if ps.len() > 1 {
                for (i, p) in ps.iter().enumerate() {
                    row(&format!("Average {p}"), &|w| fmt_duration(mean(&w.list.iter().map(|e| phase_dur(e, i)).filter(|x| x.is_finite()).collect::<Vec<_>>())));
                }
            }
            row("Most time on", &top_weekday);
            row("Usual start", &top_hour);
        }
        Kind::Number => {
            let ev = |w: &Win| -> Vec<f64> { w.list.iter().map(|e| val(e)).filter(|x| x.is_finite()).collect() };
            let dvs = |w: &Win| -> Vec<f64> { w.day_vals(t, k).iter().map(|x| x.1).collect() };
            if sums(t) {
                row("Total", &|w| fmt_v(t, ev(w).iter().sum()));
                row("Average per logged day", &|w| fmt_r(t, mean(&dvs(w))));
                row("Median day", &|w| fmt_r(t, median(&dvs(w))));
                row("Lowest day", &|w| best_day(w, false));
                row("Highest day", &|w| best_day(w, true));
                row("Average entry", &|w| fmt_r(t, mean(&ev(w))));
                if goal(t).is_some() {
                    row(&format!("Goal met ({})", goal_text(t)), &|w| {
                        let d = dvs(w);
                        format!("{} of {} days", d.iter().filter(|v| meets(t, **v)).count(), d.len())
                    });
                }
            } else {
                row("Average", &|w| fmt_r(t, mean(&ev(w))));
                row("Median", &|w| fmt_r(t, median(&ev(w))));
                let pick = |w: &Win, high: bool| -> String {
                    let best = w.list.iter().filter(|e| val(e).is_finite()).fold(None, |a: Option<&&Value>, e| if a.is_none_or(|a| if high { val(e) > val(a) } else { val(e) < val(a) }) { Some(e) } else { a });
                    best.map(|e| format!("{} · {}", fmt_v(t, val(e)), short_date(e.f("t")))).unwrap_or_else(|| "—".into())
                };
                row("Lowest", &|w| pick(w, false));
                row("Highest", &|w| pick(w, true));
                row("Spread (std. deviation)", &|w| fmt_r(t, std_dev(&ev(w))));
                row("Change", &|w| {
                    let v = ev(w);
                    if v.len() < 2 {
                        "—".into()
                    } else {
                        fmt_signed(t, v[v.len() - 1] - v[0])
                    }
                });
                if goal(t).is_some() {
                    row(&format!("Days at goal ({})", goal_text(t)), &|w| {
                        let d = dvs(w);
                        format!("{} of {} days", d.iter().filter(|v| meets(t, **v)).count(), d.len())
                    });
                }
            }
            row("Trend", &|w| {
                let pts: Vec<(f64, f64)> = w.day_vals(t, k).iter().map(|(i, v)| (*i as f64, *v)).collect();
                regression(&pts).map(|(s, _)| format!("{} per week", fmt_signed_r(t, s * 7.0))).unwrap_or_else(|| "—".into())
            });
            row("Highest weekday", &top_weekday);
            row("Usual time", &top_hour);
        }
    }
    let first_last = format!("First logged {} · last logged {}", esc(&short_date(first)), esc(&short_date(last)));
    format!(
        r#"<div class="stats-wrap"><table class="stats"><thead><tr><th></th>{}</tr></thead><tbody>{}</tbody></table></div><p class="muted small">{first_last}</p>"#,
        heads.iter().map(|h| format!("<th>{}</th>", esc(h))).collect::<String>(),
        rows.iter().map(|(l, cells)| format!("<tr><th>{}</th>{}</tr>", esc(l), cells.iter().map(|c| format!("<td>{}</td>", esc(c))).collect::<String>())).collect::<String>()
    )
}
