//! Goal logic: progress by steps, by a number (start → target), or simply done / not done.

use crate::js::{self, Dt};
use crate::jv::{n, JMut, J};
use crate::store::{self, new_id};
use crate::util::{clamp, date_key, parse_key, DAY};
use serde_json::{json, Value};

pub fn active_goals() -> Vec<Value> {
    store::data().arr("goals").iter().filter(|g| g.s("status") != "achieved").cloned().collect()
}
pub fn achieved_goals() -> Vec<Value> {
    store::data().arr("goals").iter().filter(|g| g.s("status") == "achieved").cloned().collect()
}

/// Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })
pub fn fmt_num(v: &Value) -> String {
    let x = match v {
        Value::Number(x) => x.as_f64().unwrap_or(0.0),
        Value::Null => 0.0,
        Value::String(s) => js::plus(s),
        Value::Bool(b) => {
            if *b {
                1.0
            } else {
                0.0
            }
        }
        _ => f64::NAN,
    };
    js::num_locale(x, &json!({ "maximumFractionDigits": 2 }))
}
fn numv(v: &Value) -> f64 {
    match v {
        Value::Number(x) => x.as_f64().unwrap_or(0.0),
        Value::Null => 0.0,
        Value::String(s) => js::plus(s),
        Value::Bool(b) => {
            if *b {
                1.0
            } else {
                0.0
            }
        }
        _ => f64::NAN,
    }
}

pub struct Progress {
    pub pct: f64,
    pub label: String,
    pub complete: bool,
}

pub fn goal_progress(g: &Value) -> Progress {
    let m = g.s("measure");
    if m == "steps" {
        let total = g.arr("steps").len();
        let done = g.arr("steps").iter().filter(|s| s.b("done")).count();
        return Progress {
            pct: if total > 0 { done as f64 / total as f64 } else { 0.0 },
            label: if total > 0 { format!("{done} of {total} steps") } else { "No steps yet".into() },
            complete: total > 0 && done == total,
        };
    }
    if m == "number" {
        let (target, start, current) = (numv(g.g("target")), numv(g.g("start")), numv(g.g("current")));
        let span = target - start;
        let pct = if span == 0.0 {
            if crate::schedule::js_eq(g.g("current"), g.g("target")) {
                1.0
            } else {
                0.0
            }
        } else {
            clamp((current - start) / span, 0.0, 1.0)
        };
        let unit = g.s("unit");
        return Progress {
            pct,
            label: format!("{} of {}{}", fmt_num(g.g("current")), fmt_num(g.g("target")), if unit.is_empty() { String::new() } else { format!(" {unit}") }),
            complete: pct >= 1.0,
        };
    }
    Progress { pct: if g.s("status") == "achieved" { 1.0 } else { 0.0 }, label: String::new(), complete: false }
}

/// "84 days left", "Due today", "3 days past target" (None without a date).
pub fn goal_date_label(g: &Value, today: &str) -> Option<(String, bool)> {
    let due = g.s("due");
    if due.is_empty() {
        return None;
    }
    let nd = ((parse_key(due).ms() - parse_key(today).ms()) / DAY).round();
    if nd == 0.0 {
        return Some(("Target date is today".into(), false));
    }
    if nd == 1.0 {
        return Some(("1 day left".into(), false));
    }
    if nd > 0.0 {
        return Some((format!("{} days left", js::num(nd)), false));
    }
    Some((format!("{} {} past target", js::num(-nd), if nd == -1.0 { "day" } else { "days" }), true))
}
pub fn today() -> String {
    date_key(&Dt::now())
}

fn reorder(list: &mut Vec<Value>, ids: &[String]) {
    let mut moved = vec![];
    for id in ids {
        if let Some(i) = list.iter().position(|x| x.s("id") == id) {
            moved.push(list.remove(i));
        }
    }
    moved.append(list);
    *list = moved;
}
/// Put active goals in the given order (achieved goals keep their place after them).
pub fn reorder_goals(d: &mut Value, ids: &[String]) {
    reorder(d.arr_mut("goals"), ids);
}
pub fn reorder_steps(d: &mut Value, goal_id: &str, ids: &[String]) {
    if let Some(g) = d.find_mut("goals", goal_id) {
        reorder(g.arr_mut("steps"), ids);
    }
}
pub fn set_step_done(d: &mut Value, goal_id: &str, step_id: &str, on: bool) {
    let now = js::now();
    let Some(g) = d.find_mut("goals", goal_id) else { return };
    let Some(s) = g.find_mut("steps", step_id) else { return };
    s.set("done", Value::Bool(on));
    s.set("doneAt", if on { n(now) } else { Value::Null });
    // A to-do made from this step follows along.
    for t in d.arr_mut("tasks") {
        if t.s("goalId") == goal_id && t.s("stepId") == step_id && t.g("goalId").is_string() && t.g("stepId").is_string() && t.g("done") != &Value::Bool(on) {
            t.set("done", Value::Bool(on));
            t.set("doneAt", if on { n(js::now()) } else { Value::Null });
        }
    }
}
pub fn add_step(d: &mut Value, goal_id: &str, title: &str) {
    if let Some(g) = d.find_mut("goals", goal_id) {
        g.arr_mut("steps").push(crate::obj! { "id" => new_id(), "title" => title, "done" => false, "doneAt" => Value::Null });
    }
}
pub fn set_achieved(d: &mut Value, goal_id: &str, on: bool) {
    if let Some(g) = d.find_mut("goals", goal_id) {
        g.set("status", Value::from(if on { "achieved" } else { "active" }));
        g.set("achievedAt", if on { n(js::now()) } else { Value::Null });
    }
}
