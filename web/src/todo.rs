//! To-do logic: daily tasks that roll over until done, and reminders that repeat
//! a set interval after each time you actually complete them.

use crate::js::{self, Dt};
use crate::jv::{n, s, truthy, JMut, J};
use crate::store::{self, new_id};
use crate::util::{add_days, add_months, date_key, fmt_date_opts, parse_key, DAY};
use serde_json::{json, Value};

pub const UNITS: [&str; 3] = ["days", "weeks", "months"];

pub fn add_interval(date: &Dt, num: f64, unit: &str) -> Dt {
    match unit {
        "weeks" => add_days(date, num * 7.0),
        "months" => add_months(date, num),
        _ => add_days(date, num),
    }
}

/// Whole days from a to b (date keys).
pub fn days_between(a: &str, b: &str) -> f64 {
    ((parse_key(b).ms() - parse_key(a).ms()) / DAY).round()
}

/// "week", "3 days", "6 months"
pub fn interval_label(r: &Value) -> String {
    let unit = r.s("unit");
    if r.f("every") == 1.0 {
        let mut u: Vec<char> = unit.chars().collect();
        u.pop();
        u.into_iter().collect()
    } else {
        format!("{} {unit}", crate::jv::js_str(r.g("every")))
    }
}

pub fn reminder_due(r: &Value) -> String {
    date_key(&add_interval(&parse_key(r.s("from")), r.f("every"), r.s("unit")))
}

/// "Due today", "Due tomorrow", "Due in 12 days", "3 days overdue".
pub fn due_label(due: &str, today: &str) -> String {
    let nd = days_between(today, due);
    if nd == 0.0 {
        return "Due today".into();
    }
    if nd == 1.0 {
        return "Due tomorrow".into();
    }
    if nd == -1.0 {
        return "1 day overdue".into();
    }
    if nd < 0.0 {
        return format!("{} days overdue", js::num(-nd));
    }
    format!("Due in {} days", js::num(nd))
}
pub fn today_key() -> String {
    date_key(&Dt::now())
}

pub fn short_date(k: &str) -> String {
    let d = parse_key(k);
    let mut o = json!({ "weekday": "short", "month": "short", "day": "numeric" });
    if d.y() != Dt::now().y() {
        o.set("year", s("numeric"));
    }
    fmt_date_opts(&d, o)
}

#[derive(Clone, Debug)]
pub struct Item {
    pub kind: &'static str,
    pub id: String,
    pub title: String,
    pub date: String,
    pub goal_id: Option<String>,
    pub images: Value,
    pub carried_from: Option<String>,
    pub reminder: Option<Value>,
    pub due: String,
    pub on: String,
}

pub struct DayItems {
    pub open: Vec<Item>,
    pub done: Vec<Item>,
    pub carried: Vec<Item>,
}

fn imgs(v: &Value) -> Value {
    if truthy(v) {
        v.clone()
    } else {
        json!([])
    }
}

/// What the to-do list shows for day `k`:
///  open    – still to do (tasks planned for this day or earlier, and reminders due by then)
///  done    – completed on this day
///  carried – (past days only) items that weren't done that day and moved on
pub fn items_for_day(k: &str, today: &str) -> DayItems {
    let d = store::data();
    let (mut open, mut done, mut carried) = (vec![], vec![], vec![]);
    let done_day = |t: &Value| date_key(&Dt::from_ms(t.f("doneAt")));
    for t in d.arr("tasks") {
        let item = Item {
            kind: "task",
            id: t.s("id").into(),
            title: crate::jv::js_str(t.g("title")),
            date: t.s("date").into(),
            goal_id: t.os("goalId").filter(|g| !g.is_empty()).map(String::from),
            images: imgs(t.g("images")),
            carried_from: None,
            reminder: None,
            due: String::new(),
            on: String::new(),
        };
        let tdate = t.s("date");
        if t.b("done") && done_day(t) == k {
            done.push(item);
            continue;
        }
        if k < today {
            if tdate <= k && (!t.b("done") || done_day(t).as_str() > k) {
                carried.push(item);
            }
        } else if k == today {
            if !t.b("done") && tdate <= k {
                let cf = if tdate < k { Some(tdate.to_string()) } else { None };
                open.push(Item { carried_from: cf, ..item });
            }
        } else if !t.b("done") && tdate == k {
            open.push(item);
        }
    }
    for r in d.arr("reminders") {
        for h in r.arr("history") {
            if h.s("on") == k {
                done.push(Item {
                    kind: "reminder",
                    id: r.s("id").into(),
                    title: crate::jv::js_str(r.g("title")),
                    date: String::new(),
                    goal_id: None,
                    images: imgs(r.g("images")),
                    carried_from: None,
                    reminder: Some(r.clone()),
                    due: String::new(),
                    on: k.into(),
                });
            }
        }
        if r.b("archived") {
            continue;
        }
        let due = reminder_due(r);
        let show = if k == today { due.as_str() <= k } else { k > today && due == k };
        if show {
            open.push(Item {
                kind: "reminder",
                id: r.s("id").into(),
                title: crate::jv::js_str(r.g("title")),
                date: String::new(),
                goal_id: None,
                images: imgs(r.g("images")),
                carried_from: None,
                reminder: Some(r.clone()),
                due,
                on: String::new(),
            });
        }
    }
    // Reminders first (most overdue first), then tasks in the order they were added.
    open.sort_by(|a, b| {
        use std::cmp::Ordering::*;
        if a.kind == b.kind {
            if a.kind == "reminder" {
                a.due.cmp(&b.due)
            } else {
                Equal
            }
        } else if a.kind == "reminder" {
            Less
        } else {
            Greater
        }
    });
    DayItems { open, done, carried }
}

// ---------------------------------------------------------------- mutations (use inside commit)
pub fn add_task(d: &mut Value, title: &str, k: &str, images: Value) {
    let mut t = crate::obj! { "id" => new_id(), "title" => title, "date" => k, "done" => false, "doneAt" => Value::Null, "createdAt" => n(js::now()) };
    if !images.as_list().is_empty() {
        t.set("images", images);
    }
    d.arr_mut("tasks").push(t);
}
pub fn set_task_done(d: &mut Value, id: &str, on: bool) {
    let now = js::now();
    let Some(t) = d.find_mut("tasks", id) else { return };
    t.set("done", Value::Bool(on));
    t.set("doneAt", if on { n(now) } else { Value::Null });
    // A to-do made from a goal step checks the step off too.
    let goal = t.s("goalId").to_string();
    let step = t.g("stepId").clone();
    if truthy(&Value::String(goal.clone())) {
        if let Some(g) = d.find_mut("goals", &goal) {
            if let Some(st) = g.arr_mut("steps").iter_mut().find(|x| crate::schedule::js_eq(x.g("id"), &step)) {
                st.set("done", Value::Bool(on));
                st.set("doneAt", if on { n(js::now()) } else { Value::Null });
            }
        }
    }
}
/// Mark a reminder done on day k; a repeating one starts counting again from k.
pub fn complete_reminder(d: &mut Value, id: &str, k: &str) {
    let Some(r) = d.find_mut("reminders", id) else { return };
    let from = r.g("from").clone();
    r.arr_mut("history").push(crate::obj! { "on" => k, "prevFrom" => from });
    if r.b("repeat") {
        r.set("from", s(k));
    } else {
        r.set("archived", Value::Bool(true));
    }
    r.set("notified", Value::Null);
}
/// Reverse the completion recorded on day k.
pub fn uncomplete_reminder(d: &mut Value, id: &str, k: &str) {
    let Some(r) = d.find_mut("reminders", id) else { return };
    if !r.g("history").is_array() {
        return;
    }
    let Some(i) = r.arr("history").iter().rposition(|h| h.s("on") == k) else { return };
    let h = r.arr_mut("history").remove(i);
    r.set("from", h.g("prevFrom").clone());
    r.set("archived", Value::Bool(false));
    // If it's already due, it was already announced; don't ring again.
    let due = reminder_due(r);
    r.set("notified", if due <= today_key() { s(due) } else { Value::Null });
}
