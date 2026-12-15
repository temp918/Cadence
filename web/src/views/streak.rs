//! Streaks: how many intervals in a row (days, weeks, months, or every few of them) a tracker was
//! done, where "done" is a rule the tracker keeps in `streak`:
//! `{ every: 1, unit: "day"|"week"|"month", by: "times"|"minutes"|"goal", need: 1 }`.
//! Every tracker has one (the default is "logged at least once a day"). The Streak tile on the
//! tracker's page opens the streak: the current and longest runs, the recent intervals, the best runs,
//! the rule. (The cards stay simple: no streak on them.)
use super::trackers::total;
use super::trackstats::{self as ts, Kind};
use crate::dom::{self, field_val, qi};
use crate::js::{num, num_locale, Dt};
use crate::jv::{js_str, JMut, J};
use crate::store;
use crate::ui::{open_modal, Action, ModalOpts};
use crate::util::{add_days, esc, fmt_date_opts, icon, start_of_week};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Unit {
    Day,
    Week,
    Month,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum By {
    Times,
    Minutes,
    Goal,
}
#[derive(Clone, Debug)]
pub struct Rule {
    pub every: i64,
    pub unit: Unit,
    pub by: By,
    pub need: f64,
}

/// Intervals are counted from a fixed Sunday, so "every 2 days" or "every 2 weeks" don't shift
/// around as entries come and go.
fn epoch() -> Dt {
    Dt::ymd(2000.0, 0.0, 2.0)
}

/// Whether "met the goal" can be the rule: a number tracker with a goal. A daily total (calories)
/// is only judged a day at a time; an average (weight) can be judged over any interval.
pub fn goal_allowed(t: &Value, unit: Unit, every: i64) -> bool {
    ts::kind(t) == Kind::Number && ts::goal(t).is_some() && (!ts::sums(t) || (unit == Unit::Day && every == 1))
}

pub fn rule(t: &Value) -> Rule {
    let s = t.g("streak");
    let unit = match s.s("unit") {
        "week" => Unit::Week,
        "month" => Unit::Month,
        _ => Unit::Day,
    };
    let every = s.of("every").filter(|n| n.is_finite() && *n >= 1.0).map(|n| n.min(366.0).floor() as i64).unwrap_or(1);
    let by = match s.s("by") {
        "minutes" if ts::kind(t) == Kind::Stopwatch => By::Minutes,
        "goal" if goal_allowed(t, unit, every) => By::Goal,
        _ => By::Times,
    };
    let need = if by == By::Goal { 1.0 } else { s.of("need").filter(|n| n.is_finite() && *n > 0.0).unwrap_or(1.0) };
    Rule { every, unit, by, need }
}

/// The interval a moment falls in, counted from the epoch.
pub fn idx(r: &Rule, ms: f64) -> i64 {
    let e = epoch().ms();
    match r.unit {
        Unit::Day => ts::day_idx(e, ms).div_euclid(r.every),
        Unit::Week => ts::day_idx(e, start_of_week(&Dt::from_ms(ms)).ms()).div_euclid(7).div_euclid(r.every),
        Unit::Month => {
            let d = Dt::from_ms(ms);
            (((d.y() - 2000.0) * 12.0 + d.m()) as i64).div_euclid(r.every)
        }
    }
}
/// The first day of interval `i`.
pub fn start(r: &Rule, i: i64) -> Dt {
    match r.unit {
        Unit::Day => add_days(&epoch(), (i * r.every) as f64),
        Unit::Week => add_days(&epoch(), (i * r.every * 7) as f64),
        Unit::Month => Dt::ymd(2000.0, (i * r.every) as f64, 1.0),
    }
}
/// The last day of interval `i`.
pub fn last_day(r: &Rule, i: i64) -> Dt {
    add_days(&start(r, i + 1), -1.0)
}

/// What was logged in one interval.
#[derive(Clone, Copy, Default, Debug)]
pub struct Got {
    pub count: usize,
    pub minutes: f64,
    pub sum: f64,
    pub valued: usize,
}

pub struct Info {
    pub rule: Rule,
    /// The interval we're in now.
    pub now: i64,
    pub got: BTreeMap<i64, Got>,
    pub done: BTreeSet<i64>,
    /// Runs of done intervals in a row: (first interval, length), oldest first.
    pub runs: Vec<(i64, usize)>,
    pub cur: usize,
    pub longest: usize,
    pub first: Option<i64>,
}
impl Info {
    pub fn done_now(&self) -> bool {
        self.done.contains(&self.now)
    }
    pub fn got(&self, i: i64) -> Got {
        self.got.get(&i).copied().unwrap_or_default()
    }
    /// Intervals done out of those since the first entry (the one we're in counts once it's done).
    pub fn rate(&self) -> (usize, usize) {
        let Some(f) = self.first else { return (0, 0) };
        let upto = if self.done_now() { self.now } else { self.now - 1 };
        let total = (upto - f + 1).max(0) as usize;
        let done = self.done.iter().filter(|i| **i >= f && **i <= upto).count();
        (done, total)
    }
}

/// The value an interval is judged on (for the goal rule): the total, or the average entry.
fn goal_value(t: &Value, g: &Got) -> f64 {
    if g.valued == 0 {
        f64::NAN
    } else if ts::sums(t) {
        g.sum
    } else {
        g.sum / g.valued as f64
    }
}
fn is_done(t: &Value, r: &Rule, g: &Got) -> bool {
    match r.by {
        By::Times => g.count as f64 >= r.need,
        By::Minutes => g.minutes >= r.need,
        By::Goal => g.valued > 0 && ts::meets(t, goal_value(t, g)),
    }
}

pub fn compute<'a>(t: &Value, ents: impl IntoIterator<Item = &'a Value>) -> Info {
    let r = rule(t);
    let now = idx(&r, crate::js::now());
    let mut got: BTreeMap<i64, Got> = BTreeMap::new();
    for e in ents {
        let ms = e.f("t");
        if !ms.is_finite() {
            continue;
        }
        let g = got.entry(idx(&r, ms)).or_default();
        g.count += 1;
        let d = total(e);
        if d.is_finite() && d > 0.0 {
            g.minutes += d / 60_000.0;
        }
        let v = ts::val(e);
        if v.is_finite() {
            g.sum += v;
            g.valued += 1;
        }
    }
    let done: BTreeSet<i64> = got.iter().filter(|(_, g)| is_done(t, &r, g)).map(|(i, _)| *i).collect();
    let mut runs: Vec<(i64, usize)> = vec![];
    for &i in &done {
        match runs.last_mut() {
            Some((s, n)) if *s + *n as i64 == i => *n += 1,
            _ => runs.push((i, 1)),
        }
    }
    // The run still going: it ends now, or (while this interval isn't done yet) at the last one.
    let tail = if done.contains(&now) { now } else { now - 1 };
    let cur = runs.iter().find(|(s, n)| *s + *n as i64 - 1 == tail).map(|(_, n)| *n).unwrap_or(0);
    let longest = runs.iter().map(|(_, n)| *n).max().unwrap_or(0);
    let first = got.keys().next().copied();
    Info { rule: r, now, got, done, runs, cur, longest, first }
}

// ------------------------------------------------------------------ words
fn n_fmt(n: f64) -> String {
    num_locale(n, &json!({ "maximumFractionDigits": 1 }))
}
fn unit_words(u: Unit) -> (&'static str, &'static str) {
    match u {
        Unit::Day => ("day", "days"),
        Unit::Week => ("week", "weeks"),
        Unit::Month => ("month", "months"),
    }
}
/// "5 days", "1 week"; for every few: "5 (every 2 days)".
pub fn count_label(r: &Rule, n: usize) -> String {
    let (one, many) = unit_words(r.unit);
    if r.every == 1 {
        format!("{} {}", num_locale(n as f64, &json!({})), if n == 1 { one } else { many })
    } else {
        format!("{} × {} {many}", num_locale(n as f64, &json!({})), r.every)
    }
}
/// "every day", "every 2 weeks".
pub fn every_label(r: &Rule) -> String {
    let (one, many) = unit_words(r.unit);
    if r.every == 1 {
        format!("every {one}")
    } else {
        format!("every {} {many}", r.every)
    }
}
/// What counts: "logged at least once", "at least 2 times", "at least 30 minutes", "goal met (at most 2,000 kcal)".
pub fn need_label(t: &Value, r: &Rule) -> String {
    match r.by {
        By::Times if r.need <= 1.0 => "logged at least once".into(),
        By::Times => format!("logged at least {} times", n_fmt(r.need)),
        By::Minutes => format!("at least {} minutes", n_fmt(r.need)),
        By::Goal => format!(
            "goal met ({} {})",
            if ts::goal_at_least(t) { "at least" } else { "at most" },
            ts::goal(t).map(|g| ts::fmt_v(t, g)).unwrap_or_default()
        ),
    }
}
fn short(d: &Dt) -> String {
    let mut o = json!({ "month": "short", "day": "numeric" });
    if d.y() != Dt::now().y() {
        o.set("year", json!("numeric"));
    }
    fmt_date_opts(d, o)
}
/// "Dec 14", "Dec 8 – Dec 14", "December 2026".
pub fn span_label(r: &Rule, i: i64) -> String {
    let (a, b) = (start(r, i), last_day(r, i));
    if r.unit == Unit::Month && r.every == 1 {
        return fmt_date_opts(&a, json!({ "month": "long", "year": "numeric" }));
    }
    if a.ms() == b.ms() {
        short(&a)
    } else {
        format!("{} – {}", short(&a), short(&b))
    }
}
/// "today", "this week", "this month", or "this stretch (Dec 13 – Dec 14)".
fn now_name(r: &Rule) -> String {
    match (r.unit, r.every) {
        (Unit::Day, 1) => "today".into(),
        (Unit::Week, 1) => "this week".into(),
        (Unit::Month, 1) => "this month".into(),
        _ => format!("this stretch ({})", span_label(r, idx(r, crate::js::now()))),
    }
}
/// How far an interval got: "1 of 2 times", "12 of 30 min", "1,850 kcal".
fn progress(t: &Value, r: &Rule, g: &Got) -> String {
    match r.by {
        By::Times => format!("{} of {} {}", g.count, n_fmt(r.need), if r.need == 1.0 { "time" } else { "times" }),
        By::Minutes => format!("{} of {} min", n_fmt(g.minutes.floor()), n_fmt(r.need)),
        By::Goal => {
            let v = goal_value(t, g);
            if v.is_finite() {
                format!("{}{}", ts::fmt_r(t, v), if ts::sums(t) { "" } else { " on average" })
            } else {
                "nothing logged".into()
            }
        }
    }
}

/// The Streak tile on a tracker's page.
pub fn tile(t: &Value, ents: &[Value]) -> (String, String, String) {
    let info = compute(t, ents.iter());
    ("Streak".into(), count_label(&info.rule, info.cur), format!("longest {} · {}", count_label(&info.rule, info.longest), every_label(&info.rule)))
}

// ------------------------------------------------------------------ the streak window
fn view_html(t: &Value, info: &Info) -> String {
    let r = &info.rule;
    let g_now = info.got(info.now);
    let status = if info.done_now() {
        format!(r#"<p class="stk-now done">{} Done {} ({}). The streak is {}.</p>"#, icon("check", 16), esc(&now_name(r)), esc(&progress(t, r, &g_now)), esc(&count_label(r, info.cur)))
    } else if info.cur > 0 {
        format!(
            r#"<p class="stk-now due">Not done {} yet ({}). Do it to make the streak {}.</p>"#,
            esc(&now_name(r)),
            esc(&progress(t, r, &g_now)),
            esc(&count_label(r, info.cur + 1))
        )
    } else {
        format!(r#"<p class="stk-now">Not done {} yet ({}). Do it to start a streak.</p>"#, esc(&now_name(r)), esc(&progress(t, r, &g_now)))
    };
    // The recent intervals, oldest first, ending with the one we're in.
    let n = match r.unit {
        Unit::Day => 35,
        Unit::Week => 26,
        Unit::Month => 24,
    } as i64;
    let squares: String = (info.now - n + 1..=info.now)
        .map(|i| {
            let g = info.got(i);
            let done = info.done.contains(&i);
            let before = info.first.map_or(true, |f| i < f);
            let cls = format!("{}{}{}", if done { "done" } else if before { "pre" } else { "miss" }, if i == info.now { " now" } else { "" }, "");
            let tip = format!(
                "{} · {}{}",
                span_label(r, i),
                if g.count == 0 { "nothing logged".to_string() } else { progress(t, r, &g) },
                if done { " · done" } else if i == info.now { " · not done yet" } else { "" }
            );
            format!(r#"<i class="{cls}" title="{}"></i>"#, esc(&tip))
        })
        .collect();
    let mut best: Vec<&(i64, usize)> = info.runs.iter().collect();
    best.sort_by(|a, b| b.1.cmp(&a.1).then(b.0.cmp(&a.0)));
    let tail = if info.done_now() { info.now } else { info.now - 1 };
    let best_html: String = best
        .iter()
        .take(5)
        .map(|(s, len)| {
            let end = *s + *len as i64 - 1;
            let going = end == tail && info.cur > 0;
            format!(
                r#"<li><b>{}</b><span>{} – {}</span>{}</li>"#,
                esc(&count_label(r, *len)),
                esc(&short(&start(r, *s))),
                esc(&if going { "now".to_string() } else { short(&last_day(r, end)) }),
                if going { r#"<em>going</em>"# } else { "" }
            )
        })
        .collect();
    let (dn, tot) = info.rate();
    let since = info.first.map(|f| short(&start(r, f))).unwrap_or_default();
    format!(
        r#"<div class="stk-top">
      <div class="stk-big"><span class="stk-flame{}">{}</span><div><b data-stk-cur>{}</b><span>{}</span></div></div>
      <div class="stk-facts">
        <div><small>Longest</small><b data-stk-longest>{}</b></div>
        <div><small>Done</small><b>{}</b><small>{}</small></div>
      </div>
    </div>
    {status}
    <div class="stk-strip-wrap"><div class="stk-strip">{squares}</div><div class="stk-strip-axis"><span>{}</span><span>{}</span></div></div>
    <div class="stk-legend"><span><i class="done"></i>Done</span><span><i class="miss"></i>Missed</span><span><i class="now"></i>{}</span></div>
    {}"#,
        if info.cur > 0 { " lit" } else { "" },
        icon("flame", 30),
        info.cur,
        esc(&if r.every == 1 {
            format!("{} in a row", if info.cur == 1 { unit_words(r.unit).0 } else { unit_words(r.unit).1 })
        } else {
            format!("in a row · {}", every_label(r))
        }),
        esc(&count_label(r, info.longest)),
        if tot == 0 { "—".to_string() } else { format!("{}%", num((dn as f64 / tot as f64 * 100.0).round())) },
        if tot == 0 { String::new() } else { esc(&format!("{dn} of {tot} since {since}")) },
        esc(&span_label(r, info.now - n + 1)),
        esc(&span_label(r, info.now)),
        match (r.unit, r.every) {
            (Unit::Day, 1) => "Today",
            (Unit::Week, 1) => "This week",
            (Unit::Month, 1) => "This month",
            _ => "Now",
        },
        if best_html.is_empty() { String::new() } else { format!(r#"<h3 class="stk-h">Best streaks</h3><ol class="stk-best">{best_html}</ol>"#) }
    )
}

fn rule_html(t: &Value, r: &Rule) -> String {
    let k = ts::kind(t);
    let unit_opt = |u: Unit, v: &str| {
        let (one, many) = unit_words(u);
        format!(r#"<option value="{v}" {}>{}</option>"#, if r.unit == u { "selected" } else { "" }, if r.every == 1 { one } else { many })
    };
    let mut by_opts = vec![(By::Times, "times", "logged at least")];
    if k == Kind::Stopwatch {
        by_opts.push((By::Minutes, "minutes", "timed at least"));
    }
    let goal_possible = k == Kind::Number && ts::goal(t).is_some();
    if goal_possible {
        by_opts.push((By::Goal, "goal", "the goal is met"));
    }
    let by_sel = if by_opts.len() > 1 {
        format!(
            r#"<select name="by" aria-label="What counts">{}</select>"#,
            by_opts
                .iter()
                .map(|(b, v, l)| format!(
                    r#"<option value="{v}" {}{}>{l}</option>"#,
                    if r.by == *b { "selected" } else { "" },
                    if *b == By::Goal && !goal_allowed(t, r.unit, r.every) { " disabled" } else { "" }
                ))
                .collect::<String>()
        )
    } else {
        r#"<span>logged at least</span>"#.into()
    };
    let need_unit = match r.by {
        By::Minutes => "minutes",
        _ if r.need == 1.0 => "time",
        _ => "times",
    };
    format!(
        r#"<form class="stk-rule" data-stk-rule autocomplete="off">
      <h3 class="stk-h">How the streak counts</h3>
      <div class="stk-row"><span>One step every</span><input type="number" name="every" min="1" max="366" step="1" value="{}" aria-label="How many"><select name="unit" aria-label="Interval">{}{}{}</select></div>
      <div class="stk-row"><span>It counts when</span>{by_sel}<span class="stk-need" {}><input type="number" name="need" min="1" step="1" value="{}" aria-label="How many"><span data-need-unit>{need_unit}</span></span></div>
      <small class="hint">{}</small>
    </form>"#,
        r.every,
        unit_opt(Unit::Day, "day"),
        unit_opt(Unit::Week, "week"),
        unit_opt(Unit::Month, "month"),
        if r.by == By::Goal { "hidden" } else { "" },
        n_fmt(r.need),
        if goal_possible && ts::sums(t) {
            "Most of the time a streak is a day: brushed your teeth at least twice, did a workout. Weeks start on Sunday. A goal for a daily total can only be judged a day at a time."
        } else {
            "Most of the time a streak is a day: brushed your teeth at least twice, did a workout. Weeks start on Sunday."
        }
    )
}

/// Read the rule form into the tracker's `streak`.
fn save_rule(id: &str, form: &web_sys::Element) {
    let every = field_val(form, "every").trim().parse::<f64>().ok().filter(|n| n.is_finite() && *n >= 1.0).map(|n| n.min(366.0).floor()).unwrap_or(1.0);
    let unit = match field_val(form, "unit").as_str() {
        "week" => "week",
        "month" => "month",
        _ => "day",
    };
    let by = match field_val(form, "by").as_str() {
        "minutes" => "minutes",
        "goal" => "goal",
        _ => "times",
    };
    let need = field_val(form, "need").trim().parse::<f64>().ok().filter(|n| n.is_finite() && *n > 0.0).unwrap_or(1.0);
    let id = id.to_string();
    store::commit(move |d| {
        if let Some(t) = d.find_mut("trackers", &id) {
            t.set("streak", json!({ "every": every, "unit": unit, "by": by, "need": need }));
        }
    });
}

fn tracker_ents(id: &str) -> (Option<Value>, Vec<Value>) {
    let d = store::data();
    let t = crate::jv::find(d.arr("trackers"), id).cloned();
    let ents = d.arr("entries").iter().filter(|e| e.s("trackerId") == id).cloned().collect();
    (t, ents)
}

/// The streak window for a tracker: its streaks, and the rule, which can be changed right there.
pub fn open_streak(id: &str) {
    let (Some(t), ents) = tracker_ents(id) else { return };
    let info = compute(&t, ents.iter());
    let body = format!(r#"<div class="stk" data-stk-for="{}"><div data-stk-view>{}</div>{}</div>"#, esc(id), view_html(&t, &info), rule_html(&t, &info.rule));
    let id = id.to_string();
    open_modal(
        ModalOpts { title: format!("{} streak", js_str(t.g("name"))), body, width: 520, actions: vec![Action::new("Done", "primary")], class_name: "stk-modal".into(), ..Default::default() },
        move |el, m| {
            let Some(form) = qi(el, "[data-stk-rule]") else { return };
            let redraw = {
                let (id, el, form) = (id.clone(), el.clone(), form.clone());
                move || {
                    save_rule(&id, &form);
                    let (Some(t), ents) = tracker_ents(&id) else { return };
                    let info = compute(&t, ents.iter());
                    if let Some(v) = qi(&el, "[data-stk-view]") {
                        v.set_inner_html(&view_html(&t, &info));
                    }
                    // Keep the boxes as typed; only the words around them follow.
                    let r = &info.rule;
                    if let Some(sel) = qi(&form, "[name=unit]") {
                        for (o, u) in dom::qa(&sel, "option").iter().zip([Unit::Day, Unit::Week, Unit::Month]) {
                            let (one, many) = unit_words(u);
                            dom::text(o, if r.every == 1 { one } else { many });
                        }
                    }
                    if let Some(o) = qi(&form, "option[value=goal]") {
                        let ok = goal_allowed(&t, r.unit, r.every);
                        if ok {
                            let _ = o.remove_attribute("disabled");
                        } else {
                            let _ = o.set_attribute("disabled", "");
                        }
                        if !ok && field_val(&form, "by") == "goal" {
                            if let Some(s) = qi(&form, "[name=by]") {
                                dom::set_val(&s, "times");
                            }
                        }
                    }
                    if let Some(s) = qi(&form, ".stk-need") {
                        dom::set_hidden(&s, r.by == By::Goal);
                    }
                    if let Some(u) = qi(&form, "[data-need-unit]") {
                        dom::text(&u, match r.by {
                            By::Minutes => "minutes",
                            _ if r.need == 1.0 => "time",
                            _ => "times",
                        });
                    }
                }
            };
            let redraw = std::rc::Rc::new(redraw);
            let r2 = redraw.clone();
            m.0.scope.on(&form, "input", move |_| r2());
            let r3 = redraw.clone();
            m.0.scope.on(&form, "change", move |_| r3());
            m.0.scope.on(&form, "submit", |e| e.prevent_default());
        },
    );
}
