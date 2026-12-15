//! Stopwatches on the Timers page: count up, pause, and finish with "Done". A stopwatch can log to a tracker
//! when it's done (a tap at that moment, or for a stopwatch tracker the time it counted). Discarding one never logs.

use crate::alarms::loggable_trackers;
use crate::js;
use crate::jv::{n, s, truthy, JMut, J};
use crate::store::{self, new_id};
use crate::ui::{toast, toast_action};
use crate::util::fmt_duration;
use serde_json::{json, Value};

pub fn sw_elapsed(sw: &Value, now: f64) -> f64 {
    sw.f("elapsed") + if sw.s("state") == "running" && truthy(sw.g("since")) { now - sw.f("since") } else { 0.0 }
}
pub fn sw_name(sw: &Value) -> String {
    let l = sw.s("label");
    if l.is_empty() {
        "Stopwatch".into()
    } else {
        l.into()
    }
}
pub fn sw_tracker(sw: &Value, d: &Value) -> Option<Value> {
    let id = sw.s("trackerId");
    if id.is_empty() {
        return None;
    }
    loggable_trackers(d).into_iter().find(|t| t.s("id") == id)
}

pub fn start_stopwatch(label: &str, tracker_id: Option<String>) -> Value {
    let now = js::now();
    let sw = crate::obj! {
        "id" => new_id(), "label" => label.trim(), "trackerId" => tracker_id.filter(|t| !t.is_empty()).map(Value::from).unwrap_or(Value::Null),
        "elapsed" => 0, "since" => n(now), "state" => "running", "startedAt" => n(now), "doneAt" => Value::Null, "logged" => false,
    };
    let c = sw.clone();
    store::commit(move |d| d.arr_mut("stopwatches").push(c));
    sw
}
pub fn pause_stopwatch(id: &str, now: f64) {
    let id = id.to_string();
    store::commit(move |d| {
        let Some(sw) = d.find_mut("stopwatches", &id) else { return };
        if sw.s("state") != "running" {
            return;
        }
        let e = sw_elapsed(sw, now);
        sw.set("elapsed", n(e));
        sw.set("since", Value::Null);
        sw.set("state", s("paused"));
    });
}
pub fn resume_stopwatch(id: &str, now: f64) {
    let id = id.to_string();
    store::commit(move |d| {
        let Some(sw) = d.find_mut("stopwatches", &id) else { return };
        if sw.s("state") != "paused" {
            return;
        }
        sw.set("since", n(now));
        sw.set("state", s("running"));
    });
}

/// The tracker entry for a finished stopwatch: a tap when it was stopped, or the time it counted.
fn sw_entry(d: &Value, sw: &Value, now: f64) -> Option<Value> {
    let tr = sw_tracker(sw, d)?;
    if sw.b("logged") {
        return None;
    }
    let el = sw.f("elapsed");
    Some(if tr.s("type") == "tap" {
        crate::obj! { "id" => new_id(), "trackerId" => tr.s("id"), "t" => n(now), "stopwatchId" => sw.s("id") }
    } else {
        crate::obj! { "id" => new_id(), "trackerId" => tr.s("id"), "t" => n(now - el), "marks" => json!([n(now - el), n(now)]), "stopwatchId" => sw.s("id") }
    })
}

/// "Done": stop counting, keep the time on the card, and log it to its tracker (once).
pub fn finish_stopwatch(id: &str, now: f64) {
    let d0 = store::data();
    let Some(s0) = crate::jv::find(d0.arr("stopwatches"), id).cloned() else { return };
    if s0.s("state") == "done" {
        return;
    }
    let before = s0.clone();
    let tr = sw_tracker(&s0, &d0);
    let entry_id = std::rc::Rc::new(std::cell::RefCell::new(None::<String>));
    let (eid, idc) = (entry_id.clone(), id.to_string());
    store::commit(move |d| {
        let snap = d.clone();
        let Some(sw) = d.find_mut("stopwatches", &idc) else { return };
        let e = sw_elapsed(sw, now);
        sw.set("elapsed", n(e));
        sw.set("since", Value::Null);
        sw.set("state", s("done"));
        sw.set("doneAt", n(now));
        let swc = sw.clone();
        if let Some(entry) = sw_entry(&snap, &swc, now) {
            *eid.borrow_mut() = Some(entry.s("id").to_string());
            if let Some(sw) = d.find_mut("stopwatches", &idc) {
                sw.set("logged", Value::Bool(true));
            }
            d.arr_mut("entries").push(entry);
        }
    });
    let d = store::data();
    let Some(sw) = crate::jv::find(d.arr("stopwatches"), id).cloned() else { return };
    let Some(entry_id) = entry_id.borrow().clone() else {
        toast(&format!("{}: {}", sw_name(&sw), fmt_duration(sw.f("elapsed"))));
        return;
    };
    // Undo takes the point back off the tracker and lets the stopwatch carry on as if Done wasn't pressed.
    let id = id.to_string();
    let tr_name = tr.map(|t| crate::jv::js_str(t.g("name"))).unwrap_or_default();
    toast_action(&format!("Logged {} to “{}”", fmt_duration(sw.f("elapsed")), tr_name), "Undo", move || {
        let (entry_id, id, before) = (entry_id.clone(), id.clone(), before.clone());
        store::commit(move |d| {
            d.arr_mut("entries").retain(|x| x.s("id") != entry_id);
            match d.find_mut("stopwatches", &id) {
                Some(cur) => {
                    if let (Some(c), Some(b)) = (cur.as_object_mut(), before.as_object()) {
                        for (k, v) in b {
                            c.insert(k.clone(), v.clone());
                        }
                    }
                }
                None => d.arr_mut("stopwatches").push(before),
            }
        });
    });
}

/// Start a finished stopwatch over from zero (it logs again when it's done).
pub fn restart_stopwatch(id: &str, now: f64) {
    let id = id.to_string();
    store::commit(move |d| {
        let Some(sw) = d.find_mut("stopwatches", &id) else { return };
        sw.set("elapsed", n(0.0));
        sw.set("since", n(now));
        sw.set("state", s("running"));
        sw.set("startedAt", n(now));
        sw.set("doneAt", Value::Null);
        sw.set("logged", Value::Bool(false));
    });
}

/// Remove a stopwatch. One still counting is discarded without logging (Undo puts it back).
pub fn remove_stopwatch(id: &str) {
    let d0 = store::data();
    let Some(sw) = crate::jv::find(d0.arr("stopwatches"), id).cloned() else { return };
    let idc = id.to_string();
    store::commit(move |d| d.arr_mut("stopwatches").retain(|x| x.s("id") != idc));
    if sw.s("state") != "done" {
        let has_tr = sw_tracker(&sw, &store::data()).is_some();
        let id = id.to_string();
        toast_action(&format!("{} discarded{}", sw_name(&sw), if has_tr { ", nothing logged" } else { "" }), "Undo", move || {
            let (sw, id) = (sw.clone(), id.clone());
            store::commit(move |d| {
                if d.find_mut("stopwatches", &id).is_none() {
                    d.arr_mut("stopwatches").push(sw);
                }
            });
        });
    }
}
