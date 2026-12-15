//! To-do: a daily list where unfinished items roll over to the next day, plus
//! reminders that repeat N days/weeks/months after each time you complete them.

use crate::dom::{self, field, field_val, qa, qi, Scope};
use crate::images::{bind_image_fields, image_field, images_busy, images_html, img_url, ingest_all, on_image_paste, pick_image_files, read_images};
use crate::js::{self, num, Dt};
use crate::jv::{n, s, truthy, JMut, J};
use crate::store::{self, new_id, UNDO};
use crate::todo::{add_interval, add_task, complete_reminder, days_between, due_label, interval_label, items_for_day, reminder_due, set_task_done, short_date, uncomplete_reminder, Item, UNITS};
use crate::ui::{self, confirm_delete, item, open_modal, pop_menu, toast, toast_undo, Action, MenuItem, ModalOpts};
use crate::util::{add_days, date_key, esc, fmt_date_opts, fmt_time, hhmm_to_min, icon, min_to_hhmm, parse_key};
use serde_json::{json, Value};
use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;
use web_sys::{Element, Event};

thread_local! {
    pub static DAY: RefCell<Option<String>> = const { RefCell::new(None) };
    static ROOT: RefCell<Option<Element>> = const { RefCell::new(None) };
    // Pictures pasted into a quick-add box wait here until the to-do is added (survives re-renders).
    static PENDING: RefCell<HashMap<String, Pending>> = RefCell::new(HashMap::new());
}
#[derive(Default)]
struct Pending {
    list: Vec<Value>,
    busy: usize,
}

fn today_key() -> String {
    date_key(&Dt::now())
}
fn view_day() -> String {
    DAY.with(|d| d.borrow().clone()).unwrap_or_else(today_key)
}

// ---------------------------------------------------------------- shared list (also used on Today)
fn item_html(it: &Item, st: &str, today: &str) -> String {
    let mut meta = String::new();
    if it.kind == "reminder" {
        let r = it.reminder.clone().unwrap_or(Value::Null);
        meta = if st == "done" {
            if r.b("archived") {
                "Reminder · done".into()
            } else {
                format!("Done · next {}", short_date(&reminder_due(&r)))
            }
        } else {
            format!("{} · {}", if r.b("repeat") { format!("Every {}", interval_label(&r)) } else { "One-time reminder".into() }, due_label(&it.due, today))
        };
    } else if st == "carried" {
        meta = "Not done · moved to the next day".into();
    } else if let Some(cf) = &it.carried_from {
        meta = format!("Carried over from {}", short_date(cf));
    }
    if let Some(gid) = &it.goal_id {
        if let Some(goal) = crate::jv::find(store::data().arr("goals"), gid) {
            meta = format!("Goal: {}{}", crate::jv::js_str(goal.g("title")), if meta.is_empty() { String::new() } else { format!(" · {meta}") });
        }
    }
    let overdue = it.kind == "reminder" && st == "open" && it.due.as_str() < today;
    let label = if st == "done" { "Mark not done" } else { "Mark done" };
    format!(
        "<li class=\"todo-item {st} {} {}\" data-kind=\"{}\" data-id=\"{}\" data-state=\"{st}\" {}>\n    <button class=\"todo-check\" data-check aria-label=\"{label}\" title=\"{label}\">{}</button>\n    <div class=\"todo-main\">\n      {}\n      {}\n      {}\n    </div>\n    {}\n  </li>",
        it.kind,
        if overdue { "overdue" } else { "" },
        it.kind,
        it.id,
        if it.on.is_empty() { String::new() } else { format!(r#"data-on="{}""#, it.on) },
        icon("check", 14),
        if !it.title.is_empty() || it.kind == "reminder" {
            format!(r#"<div class="todo-title">{}{}</div>"#, if it.kind == "reminder" { format!(r#"<span class="todo-bell">{}</span>"#, icon("bell", 13)) } else { String::new() }, esc(&it.title))
        } else {
            String::new()
        },
        images_html(&it.images, "todo-imgs", true, false),
        if meta.is_empty() { String::new() } else { format!(r#"<div class="todo-meta">{}</div>"#, esc(&meta)) },
        if st == "carried" { String::new() } else { format!(r#"<button class="icon-btn sm todo-more" data-item-menu aria-label="More">{}</button>"#, icon("more", 16)) }
    )
}

/// The list for day k: quick add, open items, completed items (and, for past days, what rolled over).
pub fn todo_list_html(k: &str, compact: bool) -> String {
    let today = today_key();
    let items = items_for_day(k, &today);
    let past = k < today.as_str();
    let label = if k == today { "today".to_string() } else { short_date(k) };
    let ck = if compact { "c" } else { "p" };
    let add = if past {
        String::new()
    } else {
        format!(
            "<form class=\"todo-add\" data-todo-add=\"{k}\" data-pending-key=\"{ck}:{k}\">\n      <span class=\"todo-add-icon\">{}</span>\n      <input type=\"text\" maxlength=\"120\" data-keep=\"todo-add-{ck}\" placeholder=\"Add a to-do for {}…\" aria-label=\"New to-do\">\n      <button class=\"icon-btn sm todo-add-img\" type=\"button\" data-add-pic title=\"Add a picture (or paste one into the box)\" aria-label=\"Add a picture\">{}</button>\n      <button class=\"btn sm\" type=\"submit\">Add</button>\n      <div class=\"todo-pending\" data-pending>{}</div>\n    </form>",
            icon("plus", 16),
            esc(&label),
            icon("image", 16),
            pending_html(&format!("{ck}:{k}"))
        )
    };
    let open = if !items.open.is_empty() {
        format!(r#"<ul class="todo-list">{}</ul>"#, items.open.iter().map(|it| item_html(it, "open", &today)).collect::<String>())
    } else {
        format!(
            r#"<p class="todo-empty muted">{}</p>"#,
            if past {
                "Nothing was left open on this day.".to_string()
            } else if !items.done.is_empty() {
                "All done. Nice work.".into()
            } else {
                format!("Nothing to do {}.", if k == today { "today" } else { "yet" })
            }
        )
    };
    let done = if items.done.is_empty() {
        String::new()
    } else {
        format!(r#"<div class="todo-sub">Completed · {}</div><ul class="todo-list">{}</ul>"#, items.done.len(), items.done.iter().map(|it| item_html(it, "done", &today)).collect::<String>())
    };
    let carried = if items.carried.is_empty() {
        String::new()
    } else {
        format!(r#"<div class="todo-sub">Moved to the next day · {}</div><ul class="todo-list">{}</ul>"#, items.carried.len(), items.carried.iter().map(|it| item_html(it, "carried", &today)).collect::<String>())
    };
    format!("\n    {add}\n    {open}\n    {done}\n    {carried}")
}

fn pending_html(key: &str) -> String {
    PENDING.with(|p| {
        let p = p.borrow();
        let Some(p) = p.get(key) else { return String::new() };
        let mut h: String = p
            .list
            .iter()
            .enumerate()
            .map(|(i, im)| {
                format!(
                    "<span class=\"img-chip\"><span class=\"img-thumb\"><img class=\"cimg\" src=\"{}\" alt=\"\"></span>\n    <button type=\"button\" class=\"img-rm\" data-pending-rm=\"{i}\" aria-label=\"Remove picture\" title=\"Remove picture\">{}</button></span>",
                    img_url(im.s("id"), true),
                    icon("close", 12)
                )
            })
            .collect();
        if p.busy > 0 {
            h.push_str(r#"<span class="img-chip busy"><span class="spinner"></span></span>"#);
        }
        h
    })
}
fn has_pending(key: &str) -> bool {
    PENDING.with(|p| p.borrow().contains_key(key))
}

/// Wire up quick-add forms inside `root`: type a to-do, and paste or drop pictures into the box.
pub fn bind_todo_add(sc: &Scope, root: &Element) {
    for f in qa(root, "[data-todo-add]") {
        let key = dom::data_s(&f, "pending-key");
        let redraw = {
            let (key, f) = (key.clone(), f.clone());
            Rc::new(move || {
                let live = dom::q(&format!("[data-pending-key=\"{key}\"]")).unwrap_or_else(|| f.clone());
                if let Some(p) = qi(&live, "[data-pending]") {
                    p.set_inner_html(&pending_html(&key));
                }
                dom::toggle(&live, "has-pending", has_pending(&key));
            })
        };
        dom::toggle(&f, "has-pending", has_pending(&key));
        let add_files = {
            let (key, redraw) = (key.clone(), redraw.clone());
            Rc::new(move |files: Vec<web_sys::File>| {
                let (key, redraw) = (key.clone(), redraw.clone());
                wasm_bindgen_futures::spawn_local(async move {
                    let count = files.len();
                    PENDING.with(|p| p.borrow_mut().entry(key.clone()).or_default().busy += count);
                    redraw();
                    let got = ingest_all(files).await;
                    PENDING.with(|p| {
                        let mut m = p.borrow_mut();
                        let e = m.entry(key.clone()).or_default();
                        e.busy = e.busy.saturating_sub(count);
                        e.list.extend(got);
                        if e.list.is_empty() && e.busy == 0 {
                            m.remove(&key);
                        }
                    });
                    redraw();
                    if let Some(i) = dom::q(&format!("[data-pending-key=\"{key}\"] input[type=text]")) {
                        dom::focus(&i);
                    }
                });
            })
        };
        let af = add_files.clone();
        on_image_paste(sc, &f, Rc::new(move |files, _| af(files)));
        if let Some(b) = qi(&f, "[data-add-pic]") {
            let af = add_files.clone();
            sc.on(&b, "click", move |_| {
                let af = af.clone();
                wasm_bindgen_futures::spawn_local(async move {
                    let files = pick_image_files(true).await;
                    if !files.is_empty() {
                        af(files);
                    }
                });
            });
        }
        {
            let (key, redraw) = (key.clone(), redraw.clone());
            sc.on(&f, "click", move |e| {
                let Some(rm) = dom::closest(&e, "[data-pending-rm]") else { return };
                let i: usize = dom::data_s(&rm, "pending-rm").parse().unwrap_or(0);
                PENDING.with(|p| {
                    let mut m = p.borrow_mut();
                    if let Some(e) = m.get_mut(&key) {
                        if i < e.list.len() {
                            e.list.remove(i);
                        }
                        if e.list.is_empty() && e.busy == 0 {
                            m.remove(&key);
                        }
                    }
                });
                redraw();
            });
        }
        let f2 = f.clone();
        sc.on(&f, "submit", move |_| {
            let Some(input) = qi(&f2, "input[type=text]") else { return };
            let title = dom::val(&input).trim().to_string();
            let (busy, images) = PENDING.with(|p| p.borrow().get(&key).map(|e| (e.busy, e.list.clone())).unwrap_or((0, vec![])));
            if busy > 0 {
                return; // still saving a picture
            }
            if title.is_empty() && images.is_empty() {
                return;
            }
            dom::set_val(&input, "");
            PENDING.with(|p| p.borrow_mut().remove(&key));
            let day = dom::data_s(&f2, "todo-add");
            let d2 = day.clone();
            store::commit(move |d| add_task(d, &title, &d2, Value::Array(images)));
            // Keep typing: the list re-rendered, so focus the fresh input.
            if let Some(i) = dom::q(&format!("[data-todo-add=\"{day}\"] input[type=text]")) {
                dom::focus(&i);
            }
        });
    }
}

/// Handles checkbox and menu clicks on to-do items. Returns true if handled.
pub fn handle_todo_click(e: &Event) -> bool {
    let Some(li) = dom::closest(e, ".todo-item") else { return false };
    let (kind, id, st) = (dom::data_s(&li, "kind"), dom::data_s(&li, "id"), dom::data_s(&li, "state"));
    let today = today_key();
    if dom::closest(e, "[data-check]").is_some() {
        if kind == "task" {
            let on = st != "done";
            store::commit(move |d| set_task_done(d, &id, on));
        } else if st == "done" {
            let on = dom::data_s(&li, "on");
            store::commit(move |d| uncomplete_reminder(d, &id, &on));
        } else {
            let r = crate::jv::find(store::data().arr("reminders"), &id).cloned().unwrap_or(Value::Null);
            let (id2, t2) = (id.clone(), today.clone());
            store::commit_with(UNDO, move |d| complete_reminder(d, &id2, &t2));
            let msg = if r.b("repeat") {
                let nr = crate::jv::find(store::data().arr("reminders"), &id).cloned().unwrap_or(Value::Null);
                format!("Done · next reminder {}", short_date(&reminder_due(&nr)))
            } else {
                format!("Done: {}", crate::jv::js_str(r.g("title")))
            };
            toast_undo(&msg);
        }
        return true;
    }
    if let Some(mb) = dom::closest(e, "[data-item-menu]") {
        if kind == "reminder" {
            let (a, b) = (id.clone(), id.clone());
            pop_menu(&mb, vec![item("Edit reminder", "edit", move || open_reminder_editor(Some(a.clone()))), MenuItem::Sep, ui::danger("Delete reminder", "trash", move || delete_reminder(b.clone()))]);
        } else {
            let Some(t) = crate::jv::find(store::data().arr("tasks"), &id).cloned() else { return true };
            let a = id.clone();
            let mut items = vec![item("Edit", "edit", move || open_task_editor(&a))];
            if !t.b("done") {
                let td = t.s("date");
                let base = if td > today.as_str() { td.to_string() } else { today.clone() };
                let tomorrow = date_key(&add_days(&parse_key(&base), 1.0));
                let (b, tm) = (id.clone(), tomorrow.clone());
                items.push(item(format!("Move to {}", short_date(&tomorrow)), "right", move || {
                    let (b, tm) = (b.clone(), tm.clone());
                    store::commit(move |d| {
                        if let Some(x) = d.find_mut("tasks", &b) {
                            x.set("date", s(tm));
                        }
                    });
                }));
            }
            items.push(MenuItem::Sep);
            let c = id.clone();
            items.push(ui::danger("Delete", "trash", move || {
                let c = c.clone();
                store::commit_with(UNDO, move |d| d.arr_mut("tasks").retain(|x| x.s("id") != c));
                toast_undo("To-do deleted");
            }));
            pop_menu(&mb, items);
        }
        return true;
    }
    false
}

fn open_task_editor(id: &str) {
    let Some(t) = crate::jv::find(store::data().arr("tasks"), id).cloned() else { return };
    let today = today_key();
    let date_field = if t.b("done") {
        String::new()
    } else {
        format!(
            "<label class=\"field\"><span>Day</span><input type=\"date\" name=\"date\" value=\"{}\" min=\"{today}\"></label>\n      <div class=\"hint\">If it isn’t done that day, it moves to the next day automatically.</div>",
            if t.s("date") < today.as_str() { today.clone() } else { crate::jv::js_str(t.g("date")) }
        )
    };
    let body = format!(
        "<form class=\"form\">\n      <label class=\"field\"><span>To-do</span><input type=\"text\" name=\"title\" maxlength=\"120\" value=\"{}\" autofocus></label>\n      {}\n      {date_field}\n      <div class=\"form-error\" data-err></div></form>",
        esc(&crate::jv::js_str(t.g("title"))),
        image_field("images", if truthy(t.g("images")) { t.g("images") } else { &Value::Null })
    );
    let (id1, id2) = (id.to_string(), id.to_string());
    open_modal(
        ModalOpts {
            title: "Edit to-do".into(),
            width: 420,
            body,
            actions: vec![
                Action::new("Delete", "danger-ghost").icon("trash").left().click(move |m| {
                    m.close_null();
                    let c = id1.clone();
                    store::commit_with(UNDO, move |d| d.arr_mut("tasks").retain(|x| x.s("id") != c));
                    toast_undo("To-do deleted");
                    true
                }),
                Action::new("Cancel", "ghost"),
                Action::new("Save", "primary").click(move |m| {
                    let el = m.el();
                    let err = |msg: &str| {
                        if let Some(e) = qi(&el, "[data-err]") {
                            dom::text(&e, msg);
                        }
                        true
                    };
                    let title = field_val(&el, "title").trim().to_string();
                    let date_in = field(&el, "date");
                    if images_busy(&el) {
                        return err("One moment, the picture is still being added.");
                    }
                    let images = read_images(&el, "images");
                    if title.is_empty() && images.as_list().is_empty() {
                        return err("The to-do needs a name or a picture.");
                    }
                    if let Some(di) = &date_in {
                        if dom::val(di).is_empty() {
                            return err("Pick a day.");
                        }
                    }
                    let dv = date_in.map(|d| dom::val(&d));
                    let id = id2.clone();
                    store::commit(move |d| {
                        let Some(x) = d.find_mut("tasks", &id) else { return };
                        x.set("title", s(title));
                        if !images.as_list().is_empty() {
                            x.set("images", images);
                        } else {
                            x.del("images");
                        }
                        // Moving an overdue item only changes its day if the user picked a new one.
                        if let Some(dv) = dv {
                            let tk = today_key();
                            if !(x.s("date") < tk.as_str() && dv == tk) {
                                x.set("date", s(dv));
                            }
                        }
                    });
                    m.close_null();
                    true
                }),
            ],
            ..Default::default()
        },
        |el, m| bind_image_fields(&m.0.scope, el),
    );
}

fn delete_reminder(id: String) {
    wasm_bindgen_futures::spawn_local(async move {
        let r = crate::jv::find(store::data().arr("reminders"), &id).cloned().unwrap_or(Value::Null);
        if !confirm_delete(&format!("Delete “{}”?", crate::jv::js_str(r.g("title"))), "The reminder and its history will be removed.").await {
            return;
        }
        store::commit_with(UNDO, move |d| d.arr_mut("reminders").retain(|x| x.s("id") != id));
        toast_undo("Reminder deleted");
    });
}

// ---------------------------------------------------------------- reminder editor
const QUICK: [(i64, &str, &str); 6] = [(1, "weeks", "1 week"), (2, "weeks", "2 weeks"), (30, "days", "30 days"), (90, "days", "90 days"), (6, "months", "6 months"), (12, "months", "1 year")];

pub fn open_reminder_editor(id: Option<String>) {
    let r = id.as_deref().and_then(|i| crate::jv::find(store::data().arr("reminders"), i).cloned());
    let today = today_key();
    let rv = r.clone().unwrap_or(Value::Null);
    let nn = |k: &str, d: Value| if rv.g(k).is_null() { d } else { rv.g(k).clone() };
    let every = nn("every", json!(90));
    let unit = nn("unit", json!("days"));
    let repeat = Rc::new(std::cell::Cell::new(truthy(&nn("repeat", json!(true)))));
    let from = nn("from", s(&today));
    let vtime = nn("time", json!(540)).as_f64().unwrap_or(540.0);
    let mut history: Vec<Value> = rv.arr("history").to_vec();
    history.reverse();
    let body = format!(
        "<form class=\"form\">\n    <label class=\"field\"><span>Remind me to</span><input type=\"text\" name=\"title\" maxlength=\"100\" placeholder=\"e.g. Replace toothbrush head\" value=\"{}\" autofocus></label>\n    <div class=\"field\">\n      <span>Every</span>\n      <div class=\"every-row\">\n        <input type=\"number\" name=\"every\" min=\"1\" max=\"3650\" step=\"1\" value=\"{}\" aria-label=\"How many\">\n        <select name=\"unit\" aria-label=\"Unit\">{}</select>\n      </div>\n      <div class=\"quick-chips\">{}</div>\n    </div>\n    <div class=\"field\">\n      <span>Repeat</span>\n      <div class=\"seg\" data-repeat-seg>\n        <button type=\"button\" data-rep=\"1\">After each time I do it</button>\n        <button type=\"button\" data-rep=\"0\">Just once</button>\n      </div>\n    </div>\n    <div class=\"field-row\">\n      <label class=\"field\"><span data-from-label>Last done</span><input type=\"date\" name=\"from\" value=\"{}\" max=\"{today}\"></label>\n      <label class=\"field\"><span>Notify at</span><input type=\"time\" name=\"time\" value=\"{}\"></label>\n    </div>\n    <div class=\"reminder-preview\" data-preview></div>\n    {}\n    {}\n    <div class=\"form-error\" data-err></div>\n  </form>",
        esc(&if truthy(rv.g("title")) { crate::jv::js_str(rv.g("title")) } else { String::new() }),
        crate::jv::js_str(&every),
        UNITS.iter().map(|u| format!(r#"<option value="{u}" {}>{u}</option>"#, if unit.as_str() == Some(u) { "selected" } else { "" })).collect::<String>(),
        QUICK.iter().map(|(n, u, l)| format!(r#"<button type="button" class="chip-btn" data-quick="{n}|{u}">{l}</button>"#)).collect::<String>(),
        crate::jv::js_str(&from),
        min_to_hhmm(vtime),
        image_field("images", if truthy(rv.g("images")) { rv.g("images") } else { &Value::Null }),
        if history.is_empty() {
            String::new()
        } else {
            format!(
                r#"<div class="field"><span>History</span><div class="rem-history">{}</div></div>"#,
                history.iter().take(12).map(|h| format!("<span>{}</span>", esc(&short_date(h.s("on"))))).collect::<String>()
            )
        }
    );

    let mut actions = vec![];
    if let Some(r) = &r {
        let rid = r.s("id").to_string();
        actions.push(Action::new("Delete", "danger-ghost").icon("trash").left().click(move |m| {
            m.close_null();
            delete_reminder(rid.clone());
            true
        }));
    }
    actions.push(Action::new("Cancel", "ghost"));
    {
        let (r, repeat, today) = (r.clone(), repeat.clone(), today.clone());
        actions.push(Action::new(if r.is_some() { "Save" } else { "Create" }, "primary").click(move |m| !save_reminder(m, r.as_ref(), repeat.get(), &today)));
    }
    let rep2 = repeat.clone();
    open_modal(ModalOpts { title: if r.is_some() { "Edit reminder" } else { "New reminder" }.into(), width: 470, body, actions, ..Default::default() }, move |el, m| {
        bind_image_fields(&m.0.scope, el);
        let sync = {
            let (el, repeat) = (el.clone(), rep2.clone());
            Rc::new(move || {
                let rep = repeat.get();
                for b in qa(&el, "[data-rep]") {
                    dom::toggle(&b, "on", (dom::data_s(&b, "rep") == "1") == rep);
                }
                if let Some(l) = qi(&el, "[data-from-label]") {
                    dom::text(&l, if rep { "Last done" } else { "Counting from" });
                }
                let nv = js::parse_int(&field_val(&el, "every"));
                let unit = field_val(&el, "unit");
                let from = field_val(&el, "from");
                for b in qa(&el, "[data-quick]") {
                    dom::toggle(&b, "on", dom::data_s(&b, "quick") == format!("{}|{unit}", num(nv)));
                }
                let Some(pv) = qi(&el, "[data-preview]") else { return };
                if !(nv >= 1.0) || from.is_empty() {
                    dom::text(&pv, "");
                    return;
                }
                let due = date_key(&add_interval(&parse_key(&from), nv, &unit));
                let today = today_key();
                let d = days_between(&today, &due);
                let t = hhmm_to_min(&field_val(&el, "time")).unwrap_or(vtime);
                let when = if d > 0.0 {
                    format!("in {} {}", num(d), if d == 1.0 { "day" } else { "days" })
                } else if d == 0.0 {
                    "today".into()
                } else {
                    format!("{} days ago (due now)", num(-d))
                };
                let then = if rep {
                    let every = if nv == 1.0 {
                        let mut u: Vec<char> = unit.chars().collect();
                        u.pop();
                        u.into_iter().collect::<String>()
                    } else {
                        format!("{} {unit}", num(nv))
                    };
                    format!(" · then every {every} after you mark it done")
                } else {
                    String::new()
                };
                pv.set_inner_html(&format!("{}<span>{}: <b>{}</b> at {} · {when}{then}</span>", icon("bell", 14), if rep { "Next" } else { "Reminder" }, esc(&short_date(&due)), fmt_time(t)));
            })
        };
        for b in qa(el, "[data-quick]") {
            let (sync, el2, b2) = (sync.clone(), el.clone(), b.clone());
            m.on(&b, "click", move |_| {
                let q = dom::data_s(&b2, "quick");
                let (nv, u) = q.split_once('|').unwrap_or(("", ""));
                if let Some(f) = field(&el2, "every") {
                    dom::set_val(&f, nv);
                }
                if let Some(f) = field(&el2, "unit") {
                    dom::set_val(&f, u);
                }
                sync();
            });
        }
        for b in qa(el, "[data-rep]") {
            let (sync, rep, b2) = (sync.clone(), rep2.clone(), b.clone());
            m.on(&b, "click", move |_| {
                rep.set(dom::data_s(&b2, "rep") == "1");
                sync();
            });
        }
        let s1 = sync.clone();
        m.on(el, "input", move |_| s1());
        let s2 = sync.clone();
        m.on(el, "change", move |_| s2());
        sync();
    });
}

fn save_reminder(m: &ui::Modal, r: Option<&Value>, repeat: bool, today: &str) -> bool {
    let el = m.el();
    let err = |msg: &str| {
        if let Some(e) = qi(&el, "[data-err]") {
            dom::text(&e, msg);
        }
        false
    };
    let title = field_val(&el, "title").trim().to_string();
    let every = js::parse_int(&field_val(&el, "every"));
    let unit = field_val(&el, "unit");
    let from = field_val(&el, "from");
    let time = hhmm_to_min(&field_val(&el, "time"));
    if title.is_empty() {
        return err("What should Cadence remind you to do?");
    }
    if !(every >= 1.0 && every <= 3650.0) {
        return err("Enter how often, from 1 up to 3650.");
    }
    if from.is_empty() {
        return err("Pick the date to count from.");
    }
    let Some(time) = time else { return err("Pick a notification time.") };
    if images_busy(&el) {
        return err("One moment, the picture is still being added.");
    }
    let due = date_key(&add_interval(&parse_key(&from), every, &unit));
    // A reminder that's already due when saved shows on today's list; no need to pop an alarm for it.
    let notified = if due.as_str() <= today { s(&due) } else { Value::Null };
    let fields = crate::obj! { "title" => title, "every" => n(every), "unit" => unit, "from" => from, "time" => n(time), "repeat" => repeat, "images" => read_images(&el, "images") };
    match r {
        Some(r) => {
            let rid = r.s("id").to_string();
            store::commit(move |d| {
                if let Some(x) = d.find_mut("reminders", &rid) {
                    for (k, v) in fields.as_object().unwrap() {
                        x.set(k, v.clone());
                    }
                    x.set("notified", notified);
                    x.set("archived", Value::Bool(false));
                }
            });
        }
        None => {
            let mut item = crate::obj! { "id" => new_id() };
            for (k, v) in fields.as_object().unwrap() {
                item.set(k, v.clone());
            }
            item.set("notified", notified);
            item.set("archived", Value::Bool(false));
            item.set("history", json!([]));
            item.set("createdAt", n(js::now()));
            store::commit(move |d| d.arr_mut("reminders").push(item));
            toast(&format!("Reminder set for {}", short_date(&due)));
        }
    }
    m.close_null();
    true
}

// ---------------------------------------------------------------- page
fn reminders_html() -> String {
    let today = today_key();
    let d = store::data();
    let mut rs: Vec<(Value, String)> = d.arr("reminders").iter().filter(|r| !r.b("archived")).map(|r| (r.clone(), reminder_due(r))).collect();
    rs.sort_by(|a, b| crate::js::locale_compare(&a.1, &b.1));
    if rs.is_empty() {
        return format!(
            "<div class=\"empty-state\"><div class=\"empty-icon\">{}</div>\n      <p class=\"muted\">Reminders repeat after each time you do something, like “Replace toothbrush head” every 90 days.</p></div>",
            icon("bell", 24)
        );
    }
    format!(
        r#"<ul class="rem-list">{}</ul>"#,
        rs.iter()
            .map(|(r, due)| {
                let start = r.s("from");
                let total = 1f64.max(days_between(start, due));
                let pct = 0f64.max(100f64.min((days_between(start, &today) / total) * 100.0));
                let nd = days_between(&today, due);
                format!(
                    "<li class=\"rem {}\" data-rem=\"{}\">\n      <div class=\"rem-top\">\n        <button class=\"rem-title\" data-rem-edit title=\"Edit reminder\">{}</button>\n        <button class=\"btn sm\" data-rem-done title=\"Mark done today{}\">{}Done</button>\n      </div>\n      {}\n      <div class=\"rem-meta\">{} · {} · {}</div>\n      <div class=\"rem-bar\"><div style=\"width:{}%\"></div></div>\n    </li>",
                    if nd < 0.0 {
                        "overdue"
                    } else if nd == 0.0 {
                        "due"
                    } else {
                        ""
                    },
                    r.s("id"),
                    esc(&crate::jv::js_str(r.g("title"))),
                    if r.b("repeat") { " and start counting again" } else { "" },
                    icon("check", 14),
                    images_html(r.g("images"), "todo-imgs", true, false),
                    if r.b("repeat") { format!("Every {}", esc(&interval_label(r))) } else { "Once".into() },
                    esc(&due_label(due, &today)),
                    esc(&short_date(due)),
                    num(pct)
                )
            })
            .collect::<String>()
    )
}

fn rerender() {
    if let Some(r) = ROOT.with(|r| r.borrow().clone()) {
        render(&r);
    }
}

pub fn render(container: &Element) {
    let sc = super::fresh_scope();
    ROOT.with(|r| *r.borrow_mut() = Some(container.clone()));
    let k = view_day();
    let today = today_key();
    let d = parse_key(&k);
    let title = if k == today {
        "Today"
    } else if k == date_key(&add_days(&Dt::now(), 1.0)) {
        "Tomorrow"
    } else if k == date_key(&add_days(&Dt::now(), -1.0)) {
        "Yesterday"
    } else {
        ""
    };
    let active = store::data().arr("reminders").iter().filter(|r| !r.b("archived")).count();
    container.set_inner_html(&format!(
        "\n    <div class=\"page todo-page\">\n      <header class=\"toolbar\">\n        <div class=\"tb-left\"><div><h1>To-do</h1><p class=\"sub\">Anything you don’t finish moves to the next day.</p></div></div>\n        <div class=\"tb-right\">\n          <button class=\"btn primary\" data-new-rem>{}New reminder</button>\n        </div>\n      </header>\n      <div class=\"todo-layout\">\n        <section class=\"card todo-card\">\n          <div class=\"card-head\">\n            <div class=\"day-nav\">\n              <button class=\"icon-btn\" data-day=\"-1\" aria-label=\"Previous day\" title=\"Previous day\">{}</button>\n              <h2>{}{}</h2>\n              <button class=\"icon-btn\" data-day=\"1\" aria-label=\"Next day\" title=\"Next day\">{}</button>\n            </div>\n            {}\n          </div>\n          {}\n        </section>\n        <section class=\"card\">\n          <div class=\"card-head\"><h2>Reminders</h2><span class=\"muted\">{}</span></div>\n          {}\n        </section>\n      </div>\n    </div>",
        icon("bell", 16),
        icon("left", 18),
        if title.is_empty() { String::new() } else { format!("{title} · ") },
        esc(&fmt_date_opts(&d, json!({ "weekday": "long", "month": "long", "day": "numeric" }))),
        icon("right", 18),
        if k != today { r#"<button class="btn sm" data-day="today">Today</button>"# } else { "" },
        todo_list_html(&k, false),
        if active > 0 { active.to_string() } else { String::new() },
        reminders_html()
    ));
    bind_todo_add(&sc, container);
    if let Some(page) = qi(container, ".page") {
        sc.on(&page, "click", |e| {
            if handle_todo_click(&e) {
                return;
            }
            if dom::closest(&e, "[data-new-rem]").is_some() {
                open_reminder_editor(None);
                return;
            }
            if let Some(dn) = dom::closest(&e, "[data-day]") {
                let v = dom::data_s(&dn, "day");
                let next = if v == "today" { None } else { Some(date_key(&add_days(&parse_key(&view_day()), js::plus(&v)))) };
                let next = next.filter(|n| *n != today_key());
                DAY.with(|d| *d.borrow_mut() = next);
                rerender();
                return;
            }
            if let Some(rem) = dom::closest(&e, "[data-rem]") {
                let id = dom::data_s(&rem, "rem");
                if dom::closest(&e, "[data-rem-edit]").is_some() {
                    open_reminder_editor(Some(id));
                    return;
                }
                if dom::closest(&e, "[data-rem-done]").is_some() {
                    let (i2, t) = (id.clone(), today_key());
                    store::commit_with(UNDO, move |dd| complete_reminder(dd, &i2, &t));
                    let r = crate::jv::find(store::data().arr("reminders"), &id).cloned().unwrap_or(Value::Null);
                    toast_undo(&if r.b("archived") { format!("Done: {}", crate::jv::js_str(r.g("title"))) } else { format!("Done · next reminder {}", short_date(&reminder_due(&r))) });
                }
            }
        });
    }
}

pub fn unmount() {
    ROOT.with(|r| *r.borrow_mut() = None);
    DAY.with(|d| *d.borrow_mut() = None);
}
