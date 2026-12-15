//! `window.__cadenceTest`: what the end-to-end tests reach into (the JS build let them import modules).

use crate::js::{self, from_js, to_js, Dt};
use crate::jv::J;
use crate::store;
use crate::util::parse_key;
use crate::views::{calendar, cards};
use js_sys::{Function, Object, Promise};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;

fn add(o: &Object, name: &str, f: impl Fn(JsValue, JsValue) -> JsValue + 'static) {
    let c = Closure::<dyn Fn(JsValue, JsValue) -> JsValue>::new(f);
    js::set(o, name, c.as_ref());
    c.forget();
}

/// Run a JS function on a copy of the data, and return the changed copy.
fn mutated(f: &JsValue) -> Option<Value> {
    let f = f.dyn_ref::<Function>()?;
    let obj = to_js(&store::data());
    if let Err(e) = f.call1(&JsValue::NULL, &obj) {
        js::log_err("test mutate failed", &e);
        return None;
    }
    Some(from_js(&obj))
}

pub fn expose() {
    let o = Object::new();
    add(&o, "data", |_, _| to_js(&store::data()));
    // commit(fn(d), undo?) — like store.commit in the JS build.
    add(&o, "commit", |f, undo| {
        if let Some(nd) = mutated(&f) {
            let opts = if undo.as_bool() == Some(true) { store::UNDO } else { store::Opts::default() };
            store::commit_with(opts, move |d| *d = nd);
        }
        JsValue::UNDEFINED
    });
    // poke(fn(d)) — change live state in place without saving or re-rendering.
    add(&o, "poke", |f, _| {
        if let Some(nd) = mutated(&f) {
            store::poke(move |d| *d = nd);
        }
        JsValue::UNDEFINED
    });
    add(&o, "saveNow", |_, _| wasm_bindgen_futures::future_to_promise(async {
        store::save_now().await;
        Ok(JsValue::UNDEFINED)
    })
    .into());
    add(&o, "startTimer", |secs, label| {
        let v = crate::alarms::start_timer(secs.as_f64().unwrap_or(0.0), &label.as_string().unwrap_or_default(), None);
        to_js(&v)
    });
    add(&o, "finishStopwatch", |id, _| {
        crate::stopwatch::finish_stopwatch(&id.as_string().unwrap_or_default(), js::now());
        JsValue::UNDEFINED
    });
    add(&o, "playSound", |kind, vol| match crate::sounds::play(&kind.as_string().unwrap_or_default(), vol.as_f64().unwrap_or(f64::NAN)) {
        Some(id) => JsValue::from_str(id),
        None => JsValue::NULL,
    });
    add(&o, "sounds", |_, _| {
        to_js(&Value::Array(
            crate::sounds::SOUNDS
                .iter()
                .map(|s| json!({ "id": s.id, "label": s.label, "group": s.group, "file": s.file, "every": s.every, "credit": s.credit.as_ref().is_some_and(|c| !c.license.is_empty() && !c.by.is_empty() && !c.url.is_empty()) }))
                .collect(),
        ))
    });
    add(&o, "geo", |_, _| to_js(&crate::views::geo::test_json()));
    // geoStart(kind, "arg|region")
    add(&o, "geoStart", |kind, rest| {
        let rest = rest.as_string().unwrap_or_default();
        let (arg, region) = rest.split_once('|').unwrap_or((rest.as_str(), "world"));
        crate::views::geo::test_start(&kind.as_string().unwrap_or_default(), arg, region);
        JsValue::UNDEFINED
    });
    add(&o, "geoNorm", |a, _| JsValue::from_str(&crate::views::geo::test_norm(&a.as_string().unwrap_or_default())));
    add(&o, "geoInverse", |x, y| to_js(&crate::views::geo::test_inverse(x.as_f64().unwrap_or(0.0), y.as_f64().unwrap_or(0.0))));
    add(&o, "gradeTyped", |a, b| JsValue::from_str(crate::flashcards::grade_typed(&a.as_string().unwrap_or_default(), &b.as_string().unwrap_or_default())));
    add(&o, "inkOn", |c, _| JsValue::from_str(crate::util::ink_on(&from_js(&c))));
    add(&o, "quoteOfTheDay", |_, _| to_js(&crate::quotes::quote_of_the_day(&Dt::now()).unwrap_or(Value::Null)));
    add(&o, "referencedImageIds", |_, _| to_js(&json!(crate::images::referenced_image_ids(&store::data()))));
    // cal(view, anchorKey): set the calendar's view and/or the day it shows ("today" for today).
    add(&o, "cal", |view, anchor| {
        if let Some(v) = view.as_string().filter(|v| !v.is_empty()) {
            calendar::set_view(&v);
        }
        if let Some(k) = anchor.as_string() {
            calendar::set_anchor(if k == "today" { crate::util::start_of_day(&Dt::now()) } else { parse_key(&k) });
        }
        JsValue::UNDEFINED
    });
    // Ready-made decks whose card text is in memory now.
    add(&o, "libFilled", |_, _| to_js(&serde_json::json!(crate::library::filled())));
    // The Learn session: the open question (when unanswered) and the queue length.
    add(&o, "fcSession", |_, _| {
        cards::FC.with(|f| {
            let f = f.borrow();
            match &f.session {
                None => JsValue::NULL,
                Some(s) => to_js(&cards::session_json(s)),
            }
        })
    });
    // The Study Test: its open question, answers so far and results.
    add(&o, "fcTest", |_, _| {
        cards::FC.with(|f| {
            let f = f.borrow();
            match &f.test {
                None => JsValue::NULL,
                Some(t) => to_js(&cards::test_json(t)),
            }
        })
    });
    // writeTrace({ jitter, wrong, times }): draw the open writing pad's strokes from the model, with
    // some wobble, until it finishes; stroke number `wrong` is drawn backwards `times` times first.
    add(&o, "writeTrace", |opts, _| {
        let o: Value = from_js(&opts);
        let wrong = o.get("wrong").and_then(|w| w.as_u64()).map(|w| w as usize);
        to_js(&crate::views::write::test_trace(o.get("jitter").and_then(|j| j.as_f64()).unwrap_or(0.0), wrong, o.get("times").and_then(|t| t.as_u64()).unwrap_or(1) as usize))
    });
    add(&o, "rings", |_, _| to_js(&crate::alarms::rings_json()));
    js::set(&js_sys::global(), "__cadenceTest", &o);
    let _ = Promise::resolve(&JsValue::UNDEFINED);
    let _ = Value::Null.g("x");
}
