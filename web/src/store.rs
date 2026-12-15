//! Single source of truth for app data, persisted to disk by the native side.
//!
//! The data is kept as JSON (in the same shape as the saved file), shared copy-on-write: reading takes a cheap
//! snapshot (`data()`), `commit` changes it, saves (debounced) and re-renders.

use crate::dom::{self, Timeout};
use crate::js::{self, Dt};
use crate::jv::{n, s, truthy, JMut, J};
use crate::obj;
use serde_json::{json, Map, Value};
use std::cell::{Cell, RefCell};
use std::rc::Rc;

pub fn default_settings() -> Value {
    json!({
        "theme": "system",
        "hour12": true,
        "scrollHour": 7,
        "sound": "bowl",
        "volume": 0.7,
        "popup": true,
        "bringToFront": false,
        "closeToTray": true,
        "launchAtLogin": false,
        "gpu": false,
        "quoteRemind": true,
        "quoteTime": 540,
        "updateDir": null,
    })
}

fn defaults() -> Value {
    json!({
        "version": 1,
        "settings": default_settings(),
        "routines": [],
        "exceptions": {},
        "events": [],
        "trackers": [],
        "entries": [],
        "presets": [60, 300, 600, 900, 1500, 1800, 2700, 3600],
        "timers": [],
        "stopwatches": [],
        "tasks": [],
        "reminders": [],
        "goals": [],
        "decks": [],
        "quotes": [],
        "quotePick": null,
        "quoteNotified": null,
        "seeded": {},
        "folders": [],
        "libraryAdded": {},
        "geo": {},
    })
}

/// Ready-made folders by library: a deck from one always lives in its folder.
const LIBRARY_FOLDERS: [(&str, &str, &str, i64); 6] = [
    ("german", "lib-german", "German", 5),
    ("japanese", "lib-japanese", "Japanese", 8),
    ("spanish", "lib-spanish", "Spanish", 1),
    ("chinese", "lib-chinese", "Mandarin Chinese", 3),
    ("aplus", "lib-aplus", "CompTIA A+", 6),
    ("exercise", "lib-exercise", "Exercise basics", 2),
];

/// Study folders: a deck whose folder went missing (Cadence 2.0.5 lost the folder list when it
/// restarted) gets it back, and the ready-made decks remember they were added.
fn repair_folders(d: &mut Value) {
    let mut have: Vec<String> = d.arr("folders").iter().map(|f| f.s("id").to_string()).collect();
    let mut add: Vec<Value> = vec![];
    let mut added: Vec<&str> = vec![];
    for deck in d.arr("decks") {
        let lib = deck.s("library");
        let Some(&(name, fid, title, color)) = LIBRARY_FOLDERS.iter().find(|x| x.0 == lib) else { continue };
        if !added.contains(&name) {
            added.push(name);
        }
        let folder = if deck.s("folder").is_empty() { fid } else { deck.s("folder") };
        if folder == fid && !have.iter().any(|h| h == fid) {
            have.push(fid.to_string());
            add.push(json!({ "id": fid, "title": title, "color": color, "library": name }));
        }
    }
    // A user folder that went missing comes back too, under a plain name.
    let mut n = 0;
    let lost: Vec<String> = d.arr("decks").iter().map(|x| x.s("folder").to_string()).filter(|f| !f.is_empty()).collect();
    for f in lost {
        if !have.contains(&f) {
            n += 1;
            have.push(f.clone());
            add.push(json!({ "id": f, "title": if n == 1 { "Folder".to_string() } else { format!("Folder {n}") }, "color": 0 }));
        }
    }
    if !add.is_empty() {
        d.arr_mut("folders").extend(add);
    }
    // Library decks go back into their folder if they ended up loose.
    for deck in d.arr_mut("decks") {
        let lib = deck.s("library").to_string();
        if let Some(&(_, fid, _, _)) = LIBRARY_FOLDERS.iter().find(|x| x.0 == lib) {
            if deck.s("folder").is_empty() {
                deck.set("folder", s(fid));
            }
        }
    }
    for name in added {
        if d.g("libraryAdded").g(name).is_null() {
            d.gm("libraryAdded").set(name, json!(1));
        }
    }
}

/// The starter quote every Cadence begins with (a picture of the text).
pub fn default_quote_image() -> Value {
    json!({ "id": "quote-default.jpg", "w": 928, "h": 287 })
}
pub fn default_quote(now: &Dt) -> Value {
    obj! { "id" => js::uid(), "text" => "", "by" => "Leonardo da Vinci", "images" => Value::Array(vec![default_quote_image()]), "createdAt" => n(now.ms()) }
}
fn key_of(now: &Dt) -> String {
    crate::util::date_key(now)
}
/// "Already came up today" when the reminder time has passed, so a new reminder doesn't ring right away.
pub fn quote_notified_for(time: f64, now: &Dt) -> Value {
    if now.h() * 60.0 + now.mi() >= time {
        s(key_of(now))
    } else {
        Value::Null
    }
}
fn as_quote(q: &Value) -> Value {
    obj! {
        "id" => q.os("id").map(String::from).unwrap_or_else(js::uid),
        "text" => q.os("text").unwrap_or(""),
        "by" => q.os("by").unwrap_or(""),
        "images" => if q.g("images").is_array() { q.g("images").clone() } else { json!([]) },
        "createdAt" => if truthy(q.g("createdAt")) { q.g("createdAt").clone() } else { n(js::now()) },
    }
}

struct Store {
    data: Rc<Value>,
    rev: u64,
    undo: Option<String>,
    save_timer: Option<Timeout>,
    listeners: Vec<(u32, Rc<dyn Fn()>)>,
    next_listener: u32,
}

thread_local! {
    static STORE: RefCell<Store> = RefCell::new(Store {
        data: Rc::new(defaults()),
        rev: 0,
        undo: None,
        save_timer: None,
        listeners: vec![],
        next_listener: 1,
    });
    static SAVING: Cell<u32> = const { Cell::new(0) };
}

/// A snapshot of the data (cheap; later changes don't affect it).
pub fn data() -> Rc<Value> {
    STORE.with(|s| s.borrow().data.clone())
}
pub fn rev() -> u64 {
    STORE.with(|s| s.borrow().rev)
}
pub fn settings() -> Value {
    data().g("settings").clone()
}
pub fn setting(k: &str) -> Value {
    data().g("settings").g(k).clone()
}

/// Starter content, added once.
fn seed(d: &mut Value) {
    if !d.g("seeded").b("quote") {
        d.arr_mut("quotes").insert(0, default_quote(&Dt::now()));
        if d.g("quoteNotified").is_null() {
            let t = d.g("settings").f("quoteTime");
            d.set("quoteNotified", quote_notified_for(t, &Dt::now()));
        }
        d.obj_mut("seeded").insert("quote".into(), Value::Bool(true));
    }
}

/// Quotes were briefly a kind of goal (2026-12-10); they have their own list now.
fn move_quote_goals(d: &mut Value, raw: &Value) {
    let is_q = |g: &Value| g.is_object() && g.s("kind") == "quote";
    let old: Vec<Value> = d.arr("goals").iter().filter(|g| is_q(g)).cloned().collect();
    if old.is_empty() {
        return;
    }
    d.arr_mut("goals").retain(|g| !is_q(g));
    let have: std::collections::HashSet<String> = d.arr("quotes").iter().map(|q| q.s("id").to_string()).collect();
    let mut list: Vec<Value> = old.iter().filter(|g| !have.contains(g.s("id"))).map(as_quote).collect();
    list.extend(d.arr("quotes").iter().cloned());
    d.set("quotes", Value::Array(list));
    if raw.g("settings").g("quoteRemind").is_null() && !raw.g("settings").has("quoteRemind") {
        // Each old quote had its own daily reminder; the section keeps one, at the first reminded quote's time.
        let r = old.iter().find(|g| g.b("remind")).cloned();
        d.gm("settings").set("quoteRemind", Value::Bool(r.is_some()));
        if let Some(r) = r {
            let time = if r.g("time").is_null() { n(540.0) } else { r.g("time").clone() };
            d.gm("settings").set("quoteTime", time);
            d.set("quoteNotified", r.g("notified").clone());
        }
    }
}

pub fn normalize(raw: &Value) -> Value {
    let mut d = defaults();
    if !raw.is_object() {
        seed(&mut d);
        return d;
    }
    // Every field comes along, including ones this version doesn't know (a newer Cadence's data
    // must survive a trip through an older one).
    if let Some(o) = raw.as_object() {
        for (k, v) in o {
            d.set(k, v.clone());
        }
    }
    let mut st = default_settings();
    if let Some(rs) = raw.g("settings").as_object() {
        for (k, v) in rs {
            st.set(k, v.clone());
        }
    }
    d.set("settings", st);
    // Data from before the corner pop-up existed: the pop-up replaces jumping the whole window to the front.
    // The old default sound (chime) moves to the new gentle default.
    if truthy(raw.g("settings")) && raw.g("settings").get("popup").is_none() {
        let st = d.gm("settings");
        st.set("bringToFront", Value::Bool(false));
        if st.s("sound") == "chime" {
            st.set("sound", s("bowl"));
        }
        st.set("popup", Value::Bool(true));
    }
    let defs = defaults();
    for k in ["routines", "events", "trackers", "entries", "presets", "timers", "stopwatches", "tasks", "reminders", "goals", "decks", "quotes"] {
        if !d.g(k).is_array() {
            d.set(k, defs.g(k).clone());
        }
    }
    if !d.g("exceptions").is_object() {
        d.set("exceptions", json!({}));
    }
    for k in ["folders"] {
        if !d.g(k).is_array() {
            d.set(k, json!([]));
        }
    }
    for k in ["libraryAdded", "geo"] {
        if !d.g(k).is_object() {
            d.set(k, json!({}));
        }
    }
    repair_folders(&mut d);
    crate::library::restore_defaults(&mut d);
    if !d.g("seeded").is_object() {
        d.set("seeded", json!({}));
    }
    let quotes: Vec<Value> = d.arr("quotes").iter().filter(|q| q.is_object()).map(as_quote).collect();
    d.set("quotes", Value::Array(quotes));
    let pick = d.g("quotePick");
    if !pick.is_object() || !pick.g("id").is_string() {
        d.set("quotePick", Value::Null);
    }
    if !d.g("quoteNotified").is_string() {
        d.set("quoteNotified", Value::Null);
    }
    move_quote_goals(&mut d, raw);
    seed(&mut d);
    for t in d.arr_mut("trackers") {
        if !t.is_object() {
            continue;
        }
        if t.arr("phases").is_empty() {
            t.set("phases", json!(["Duration"]));
        }
        if truthy(t.g("running")) && !t.g("running").g("marks").is_array() {
            t.set("running", Value::Null);
        }
    }
    d
}

fn set_prefs(d: &Value) {
    crate::util::HOUR12.with(|h| h.set(d.g("settings").b("hour12")));
}

pub async fn load_store() {
    let raw = match js::invoke("data_load", json!({})).await {
        Ok(v) => v.as_string().and_then(|t| serde_json::from_str::<Value>(&t).ok()).unwrap_or(Value::Null),
        Err(e) => {
            js::log_err("Could not load data", &e);
            Value::Null
        }
    };
    let d = normalize(&raw);
    set_prefs(&d);
    STORE.with(|s| s.borrow_mut().data = Rc::new(d));
}

pub fn replace_data(raw: &Value) {
    let d = normalize(raw);
    set_prefs(&d);
    STORE.with(|s| {
        let mut s = s.borrow_mut();
        s.data = Rc::new(d);
        s.rev += 1;
    });
    let _ = save_now();
    emit();
}

pub fn on_change(f: impl Fn() + 'static) -> u32 {
    STORE.with(|s| {
        let mut s = s.borrow_mut();
        let id = s.next_listener;
        s.next_listener += 1;
        s.listeners.push((id, Rc::new(f)));
        id
    })
}
pub fn off_change(id: u32) {
    STORE.with(|s| s.borrow_mut().listeners.retain(|(i, _)| *i != id));
}
fn emit() {
    let ls: Vec<Rc<dyn Fn()>> = STORE.with(|s| s.borrow().listeners.iter().map(|(_, f)| f.clone()).collect());
    for f in ls {
        f();
    }
}

fn schedule_save() {
    let t = dom::timeout(250.0, || {
        let _ = save_now();
    });
    STORE.with(|s| s.borrow_mut().save_timer = Some(t));
}

/// Write the data now. The returned future completes when it's on disk.
pub fn save_now() -> impl std::future::Future<Output = ()> {
    let json = STORE.with(|s| {
        let mut s = s.borrow_mut();
        s.save_timer = None;
        serde_json::to_string(&crate::library::Disk(&s.data)).unwrap_or_default()
    });
    SAVING.with(|c| c.set(c.get() + 1));
    let fut = async move {
        if let Err(e) = js::invoke_raw("data_save", json.as_bytes(), &[]).await {
            js::log_err("save failed", &e);
        }
        SAVING.with(|c| c.set(c.get().saturating_sub(1)));
    };
    // Start it right away (like a JS promise), and let callers await completion if they want.
    let (tx, rx) = futures_channel::oneshot::channel::<()>();
    wasm_bindgen_futures::spawn_local(async move {
        fut.await;
        let _ = tx.send(());
    });
    async move {
        let _ = rx.await;
    }
}
pub fn save_pending() -> bool {
    STORE.with(|s| s.borrow().save_timer.is_some())
}

#[derive(Default, Clone, Copy)]
pub struct Opts {
    pub undo: bool,
    pub silent: bool,
}
pub const UNDO: Opts = Opts { undo: true, silent: false };
pub const SILENT: Opts = Opts { undo: false, silent: true };

/// Apply a change, persist, and re-render.
/// `undo` keeps a snapshot so the change can be undone from a toast; `silent` skips the re-render
/// (for live state like ticking timers).
pub fn commit_with(opts: Opts, mutator: impl FnOnce(&mut Value)) {
    STORE.with(|st| {
        let mut st = st.borrow_mut();
        let snap = if opts.undo { Some(serde_json::to_string(&*st.data).unwrap_or_default()) } else { None };
        // A later content change makes an older undo snapshot unsafe (undoing would drop the newer change).
        let before = if !opts.undo && st.undo.is_some() { Some(content_sig(&st.data)) } else { None };
        let mut data = std::mem::replace(&mut st.data, Rc::new(Value::Null));
        mutator(Rc::make_mut(&mut data));
        st.data = data;
        if snap.is_some() {
            st.undo = snap;
        } else if let Some(b) = before {
            if content_sig(&st.data) != b {
                st.undo = None;
            }
        }
        set_prefs(&st.data);
        st.rev += 1;
    });
    schedule_save();
    if !opts.silent {
        emit();
    }
}
pub fn commit(mutator: impl FnOnce(&mut Value)) {
    commit_with(Opts::default(), mutator)
}

/// Schedule + tracker content (live state like timers, stopwatches, settings and presets excluded).
fn content_sig(d: &Value) -> String {
    let with = |list: &[Value], k: &str| -> Value {
        Value::Array(
            list.iter()
                .map(|x| {
                    let mut x = x.clone();
                    if x.is_object() {
                        x.set(k, Value::Null);
                    }
                    x
                })
                .collect(),
        )
    };
    let v = Value::Array(vec![
        d.g("routines").clone(),
        d.g("exceptions").clone(),
        d.g("events").clone(),
        d.g("entries").clone(),
        with(d.arr("trackers"), "running"),
        d.g("tasks").clone(),
        with(d.arr("reminders"), "notified"),
        d.g("goals").clone(),
        d.g("quotes").clone(),
    ]);
    // Decks can be big: compare them as saved (without the ready-made cards' text), without copying.
    serde_json::to_string(&v).unwrap_or_default() + &serde_json::to_string(&crate::library::Decks(d.g("decks"))).unwrap_or_default()
}

pub fn can_undo() -> bool {
    STORE.with(|s| s.borrow().undo.is_some())
}
pub fn undo() -> bool {
    let Some(snap) = STORE.with(|s| s.borrow_mut().undo.take()) else { return false };
    let Ok(mut restored) = serde_json::from_str::<Value>(&snap) else { return false };
    let cur = data();
    // Live state (running timers/stopwatches) must not roll back with an undo.
    for k in ["timers", "stopwatches", "settings", "presets"] {
        restored.set(k, cur.g(k).clone());
    }
    let running: Map<String, Value> = cur.arr("trackers").iter().map(|t| (t.s("id").to_string(), t.g("running").clone())).collect();
    for t in restored.arr_mut("trackers") {
        if let Some(r) = running.get(t.s("id")) {
            t.set("running", r.clone());
        }
    }
    // Keep "already announced" state so an undo doesn't re-ring a reminder.
    let notified: Map<String, Value> = cur.arr("reminders").iter().map(|r| (r.s("id").to_string(), r.g("notified").clone())).collect();
    for r in restored.arr_mut("reminders") {
        if let Some(nv) = notified.get(r.s("id")) {
            if truthy(nv) {
                r.set("notified", nv.clone());
            }
        }
    }
    restored.set("quotePick", cur.g("quotePick").clone());
    restored.set("quoteNotified", cur.g("quoteNotified").clone());
    let d = normalize(&restored);
    STORE.with(|s| {
        let mut s = s.borrow_mut();
        s.data = Rc::new(d);
        s.rev += 1;
    });
    schedule_save();
    emit();
    true
}

pub fn new_id() -> String {
    js::uid()
}

/// Quit: save what's pending, then tell the native side it can close.
pub fn flush_and_quit() {
    wasm_bindgen_futures::spawn_local(async {
        save_now().await;
        let _ = js::invoke("flushed", json!({})).await;
    });
}

/// Change the data in place without saving or re-rendering (tests: like editing live state directly).
pub fn poke(mutator: impl FnOnce(&mut Value)) {
    STORE.with(|st| {
        let mut st = st.borrow_mut();
        let mut data = std::mem::replace(&mut st.data, Rc::new(Value::Null));
        mutator(Rc::make_mut(&mut data));
        st.data = data;
        st.rev += 1;
    });
}
