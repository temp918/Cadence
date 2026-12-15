//! Schedule engine: expands weekly routines + one-off events into dated occurrences,
//! and applies scoped edits ("this day" / "this and following" / "all days").

use crate::js::Dt;
use crate::jv::{s, truthy, JMut, J};
use crate::store::{self, new_id};
use crate::util::{add_days, at_minutes, date_key, minutes_of, parse_key, start_of_day};
use serde_json::{Map, Value};

/// End minute that is <= start means the block runs past midnight into the next day.
pub fn crosses_midnight(start: f64, end: f64) -> bool {
    end <= start
}
pub fn block_length(start: f64, end: f64) -> f64 {
    let len = end - start;
    if len > 0.0 {
        len
    } else {
        len + 1440.0
    }
}

/// JS `===` for JSON values (numbers compare by value).
pub fn js_eq(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Number(x), Value::Number(y)) => x.as_f64() == y.as_f64(),
        (Value::Array(_), _) | (Value::Object(_), _) => false,
        _ => a == b,
    }
}
/// `a ?? b`
pub fn nn<'a>(a: &'a Value, b: &'a Value) -> &'a Value {
    if a.is_null() {
        b
    } else {
        a
    }
}

pub fn routine_applies_on(r: &Value, date: &Dt) -> bool {
    let dow = date.dow() as f64;
    if !r.arr("days").iter().any(|d| d.as_f64() == Some(dow)) {
        return false;
    }
    let k = date_key(date);
    if truthy(r.g("since")) && k.as_str() < r.s("since") {
        return false;
    }
    if truthy(r.g("until")) && k.as_str() > r.s("until") {
        return false;
    }
    true
}

#[derive(Clone, Debug)]
pub struct Occ {
    pub key: String,
    pub kind: &'static str,
    pub id: String,
    pub date: String,
    pub start_min: f64,
    pub end_min: f64,
    /// ms
    pub start: f64,
    pub end: f64,
    pub title: String,
    pub color: Value,
    pub notes: String,
    pub images: Value,
    pub alarm_start: bool,
    pub alarm_end: bool,
    pub modified: bool,
}
impl Occ {
    pub fn start_dt(&self) -> Dt {
        Dt::from_ms(self.start)
    }
    pub fn end_dt(&self) -> Dt {
        Dt::from_ms(self.end)
    }
}

fn make_occ(kind: &'static str, src: &Value, date: &Dt, over: &Value) -> Occ {
    let start_min = nn(over.g("start"), src.g("start")).as_f64().unwrap_or(f64::NAN);
    let end_min = nn(over.g("end"), src.g("end")).as_f64().unwrap_or(f64::NAN);
    let start = at_minutes(date, start_min);
    let end_day = if crosses_midnight(start_min, end_min) { add_days(date, 1.0) } else { date.clone() };
    let end = at_minutes(&end_day, end_min);
    let empty = Value::Array(vec![]);
    let notes = nn(over.g("notes"), nn(src.g("notes"), &Value::Null));
    let images = nn(over.g("images"), nn(src.g("images"), &empty)).clone();
    let title = nn(over.g("title"), src.g("title"));
    let k = date_key(date);
    Occ {
        key: format!("{kind}:{}:{k}", src.s("id")),
        kind,
        id: src.s("id").to_string(),
        date: k,
        start_min,
        end_min,
        start: start.ms(),
        end: end.ms(),
        title: if title.is_null() { String::new() } else { crate::jv::js_str(title) },
        color: nn(over.g("color"), src.g("color")).clone(),
        notes: if notes.is_null() { String::new() } else { crate::jv::js_str(notes) },
        images,
        alarm_start: if over.g("alarmStart").is_null() { src.b("alarmStart") } else { truthy(over.g("alarmStart")) },
        alarm_end: if over.g("alarmEnd").is_null() { src.b("alarmEnd") } else { truthy(over.g("alarmEnd")) },
        modified: kind == "routine" && over.as_object().is_some_and(|o| !o.is_empty()),
    }
}

/// All occurrences anchored on days [from, from+days).
pub fn occurrences_anchored(from: &Dt, days: i32) -> Vec<Occ> {
    let d = store::data();
    let mut out = vec![];
    let first = date_key(from);
    let last = date_key(&add_days(from, (days - 1) as f64));
    let empty = Value::Object(Map::new());
    for i in 0..days {
        let day = add_days(from, i as f64);
        let k = date_key(&day);
        for r in d.arr("routines") {
            if !routine_applies_on(r, &day) {
                continue;
            }
            let ex = d.g("exceptions").g(r.s("id")).g(&k);
            if truthy(ex.g("skip")) {
                continue;
            }
            out.push(make_occ("routine", r, &day, if ex.is_null() { &empty } else { ex }));
        }
    }
    for e in d.arr("events") {
        let ed = e.s("date");
        if e.g("date").is_string() && ed >= first.as_str() && ed <= last.as_str() {
            out.push(make_occ("event", e, &parse_key(ed), &empty));
        }
    }
    out.sort_by(|a, b| {
        let x = a.start - b.start;
        let x = if x != 0.0 { x } else { b.end - a.end };
        x.partial_cmp(&0.0).unwrap_or(std::cmp::Ordering::Equal)
    });
    out
}

/// Occurrences that overlap the time window [from 00:00, from+days 00:00).
pub fn occurrences_overlapping(from: &Dt, days: i32) -> Vec<Occ> {
    let s0 = start_of_day(from);
    let e0 = add_days(&s0, days as f64);
    let (s, e) = (s0.ms(), e0.ms());
    occurrences_anchored(&add_days(&s0, -1.0), days + 1).into_iter().filter(|o| o.end > s && o.start < e).collect()
}

#[derive(Clone, Debug)]
pub struct Seg {
    pub occ: Occ,
    pub top: f64,
    pub bottom: f64,
    pub is_start: bool,
    pub is_end: bool,
    pub col: usize,
    pub cols: usize,
}

/// Pieces of each occurrence that fall on `day`, in minutes from midnight.
pub fn segments_for_day(occs: &[Occ], day: &Dt) -> Vec<Seg> {
    let s = start_of_day(day).ms();
    let e = add_days(&start_of_day(day), 1.0).ms();
    let mut segs = vec![];
    for o in occs {
        if !(o.end > s && o.start < e) {
            continue;
        }
        let top = if o.start <= s { 0.0 } else { minutes_of(&o.start_dt()) };
        let bottom = if o.end >= e { 1440.0 } else { minutes_of(&o.end_dt()) };
        if bottom <= top {
            continue;
        }
        segs.push(Seg { occ: o.clone(), top, bottom, is_start: o.start >= s, is_end: o.end <= e, col: 0, cols: 0 });
    }
    layout_columns(&mut segs);
    segs
}

/// Side-by-side layout for overlapping segments (Google-Calendar style).
pub fn layout_columns(segs: &mut Vec<Seg>) {
    segs.sort_by(|a, b| {
        let x = a.top - b.top;
        let x = if x != 0.0 { x } else { b.bottom - a.bottom };
        x.partial_cmp(&0.0).unwrap_or(std::cmp::Ordering::Equal)
    });
    let mut cluster: Vec<usize> = vec![];
    let mut cols_end: Vec<f64> = vec![];
    let mut cluster_end = -1.0;
    for i in 0..segs.len() {
        if !cluster.is_empty() && segs[i].top >= cluster_end {
            for &c in &cluster {
                segs[c].cols = cols_end.len();
            }
            cluster.clear();
            cols_end.clear();
        }
        let col = match cols_end.iter().position(|&end| end <= segs[i].top) {
            None => {
                cols_end.push(segs[i].bottom);
                cols_end.len() - 1
            }
            Some(c) => {
                cols_end[c] = segs[i].bottom;
                c
            }
        };
        segs[i].col = col;
        cluster.push(i);
        cluster_end = if cluster.len() == 1 { segs[i].bottom } else { cluster_end.max(segs[i].bottom) };
    }
    if !cluster.is_empty() {
        for &c in &cluster {
            segs[c].cols = cols_end.len();
        }
    }
}

pub fn get_routine(id: &str) -> Option<Value> {
    crate::jv::find(store::data().arr("routines"), id).cloned()
}
pub fn get_event(id: &str) -> Option<Value> {
    crate::jv::find(store::data().arr("events"), id).cloned()
}

pub const ROUTINE_FIELDS: [&str; 8] = ["title", "start", "end", "color", "notes", "images", "alarmStart", "alarmEnd"];

/// Comparable form of a block field (alarms as booleans, notes as text, pictures by id).
pub fn norm_field(f: &str, v: &Value) -> Value {
    if f.starts_with("alarm") {
        Value::Bool(truthy(v))
    } else if f == "notes" {
        if truthy(v) {
            v.clone()
        } else {
            s("")
        }
    } else if f == "images" {
        let ids: Vec<Value> = v.as_list().iter().map(|x| x.get("id").cloned().unwrap_or(Value::Null)).collect();
        s(crate::jv::stringify(&Value::Array(ids)))
    } else {
        v.clone()
    }
}

/// Apply `changes` (title/start/end/color/notes/alarms/days) to a routine.
/// scope: "one" (only the occurrence on date_k), "following" (date_k onward), "all".
pub fn edit_routine(data: &mut Value, id: &str, date_k: Option<&str>, changes: &Map<String, Value>, scope: &str) {
    let Some(r) = data.find_mut("routines", id).map(|r| r.clone()) else { return };
    let dk = date_k.unwrap_or("");
    if scope == "one" {
        let ex = data.obj_mut("exceptions").entry(id.to_string()).or_insert_with(|| Value::Object(Map::new()));
        if !ex.is_object() {
            *ex = Value::Object(Map::new());
        }
        let cur = ex.g(dk);
        let mut next = if truthy(cur) && !truthy(cur.g("skip")) && cur.is_object() { cur.as_object().unwrap().clone() } else { Map::new() };
        for f in ROUTINE_FIELDS {
            if let Some(v) = changes.get(f) {
                next.insert(f.to_string(), v.clone());
            }
        }
        // Only keep the fields that actually differ from the routine.
        let keys: Vec<String> = next.keys().cloned().collect();
        for f in keys {
            if js_eq(&norm_field(&f, &next[&f]), &norm_field(&f, r.g(&f))) {
                next.shift_remove(&f);
            }
        }
        let exo = ex.as_object_mut().unwrap();
        if !next.is_empty() {
            exo.insert(dk.to_string(), Value::Object(next));
        } else {
            exo.shift_remove(dk);
        }
        if exo.is_empty() {
            data.obj_mut("exceptions").shift_remove(id);
        }
        return;
    }
    if scope == "following" && !(truthy(r.g("since")) && r.s("since") >= dk) {
        let mut copy = r.clone();
        let new = new_id();
        copy.set("id", s(&new));
        copy.set("since", s(dk));
        copy.set("days", r.g("days").clone());
        let until = date_key(&add_days(&parse_key(dk), -1.0));
        if let Some(rm) = data.find_mut("routines", id) {
            rm.set("until", s(until));
        }
        // Overrides on or after the split belong to the new series' dates; keep them there.
        if let Some(ex) = data.g("exceptions").g(id).as_object().cloned() {
            let mut keep = Map::new();
            let mut moved = Map::new();
            for (k, v) in ex {
                if k.as_str() >= dk {
                    moved.insert(k, v);
                } else {
                    keep.insert(k, v);
                }
            }
            let exs = data.obj_mut("exceptions");
            if !moved.is_empty() {
                let target = exs.entry(new.clone()).or_insert_with(|| Value::Object(Map::new()));
                if let Some(t) = target.as_object_mut() {
                    for (k, v) in moved {
                        t.insert(k, v);
                    }
                }
            }
            if keep.is_empty() {
                exs.shift_remove(id);
            } else {
                exs.insert(id.to_string(), Value::Object(keep));
            }
        }
        apply_routine_changes(&mut copy, changes);
        data.arr_mut("routines").push(copy);
        clear_overrides(data, &new, date_k, changes);
        return;
    }
    if let Some(rm) = data.find_mut("routines", id) {
        apply_routine_changes(rm, changes);
    }
    clear_overrides(data, id, date_k, changes);
}

/// The day the user edited from shouldn't keep a stale override for a field they just changed.
fn clear_overrides(data: &mut Value, id: &str, date_k: Option<&str>, changes: &Map<String, Value>) {
    let Some(dk) = date_k.filter(|d| !d.is_empty()) else { return };
    let exs = data.obj_mut("exceptions");
    let Some(ex) = exs.get_mut(id) else { return };
    let day = ex.g(dk);
    if !truthy(day) || truthy(day.g("skip")) {
        return;
    }
    if let Some(dayo) = ex.get_mut(dk).and_then(|d| d.as_object_mut()) {
        for f in changes.keys() {
            dayo.shift_remove(f);
        }
        if dayo.is_empty() {
            ex.del(dk);
        }
    }
    if ex.as_object().is_some_and(|o| o.is_empty()) {
        exs.shift_remove(id);
    }
}

fn apply_routine_changes(r: &mut Value, changes: &Map<String, Value>) {
    for f in ROUTINE_FIELDS.iter().chain(["days"].iter()) {
        if let Some(v) = changes.get(*f) {
            r.set(f, v.clone());
        }
    }
}

/// scope: "one" | "following" | "all"
pub fn delete_routine(data: &mut Value, id: &str, date_k: Option<&str>, scope: &str) {
    let Some(r) = data.find_mut("routines", id).map(|r| r.clone()) else { return };
    let dk = date_k.unwrap_or("");
    if scope == "one" {
        let ex = data.obj_mut("exceptions").entry(id.to_string()).or_insert_with(|| Value::Object(Map::new()));
        ex.set(dk, serde_json::json!({ "skip": true }));
        return;
    }
    if scope == "following" && !(truthy(r.g("since")) && r.s("since") >= dk) {
        let until = date_key(&add_days(&parse_key(dk), -1.0));
        if let Some(rm) = data.find_mut("routines", id) {
            rm.set("until", s(until));
        }
        if let Some(ex) = data.obj_mut("exceptions").get_mut(id).and_then(|e| e.as_object_mut()) {
            ex.retain(|k, _| k.as_str() < dk);
        }
        return;
    }
    data.arr_mut("routines").retain(|x| x.s("id") != id);
    data.obj_mut("exceptions").shift_remove(id);
}

pub struct AlarmPoint {
    pub at: f64,
    pub occ: Occ,
    pub start_edge: bool,
}
/// Today's (and overnight-from-yesterday) occurrences that have alarms.
pub fn alarm_points(from: &Dt, days: i32) -> Vec<AlarmPoint> {
    let mut pts = vec![];
    for o in occurrences_anchored(&add_days(&start_of_day(from), -1.0), days + 1) {
        if o.alarm_start {
            pts.push(AlarmPoint { at: o.start, occ: o.clone(), start_edge: true });
        }
        if o.alarm_end {
            pts.push(AlarmPoint { at: o.end, occ: o.clone(), start_edge: false });
        }
    }
    pts.sort_by(|a, b| a.at.partial_cmp(&b.at).unwrap_or(std::cmp::Ordering::Equal));
    pts
}
