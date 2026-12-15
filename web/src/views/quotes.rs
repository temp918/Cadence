//! The quote card on Today, and its settings: the list of quotes, adding and editing them, and the daily reminder.

use crate::dom::{self, field, field_val, qi};
use crate::images::{bind_image_fields, clean_images, image_field, images_busy, images_html, img_url, read_images};
use crate::js::{self, Dt};
use crate::jv::{n, s, truthy, JMut, J};
use crate::quotes::{find_quote, quote_label, quote_of_the_day, quotes, shuffle_quote};
use crate::store::{self, new_id, quote_notified_for, UNDO};
use crate::ui::{confirm_delete, open_modal, toast, toast_undo, Action, Modal, ModalOpts};
use crate::util::{date_key, esc, hhmm_to_min, icon, min_to_hhmm};
use serde_json::Value;
use web_sys::Event;

/// The words of a quote (or a picture of them) and who said it.
pub fn quote_body(q: &Value, thumb: bool) -> String {
    format!(
        "{}\n    {}\n    {}",
        images_html(q.g("images"), "quote-imgs", thumb, false),
        if truthy(q.g("text")) { format!(r#"<blockquote class="quote-text">{}</blockquote>"#, esc(&crate::jv::js_str(q.g("text")))) } else { String::new() },
        if truthy(q.g("by")) { format!(r#"<div class="quote-by">— {}</div>"#, esc(&crate::jv::js_str(q.g("by")))) } else { String::new() }
    )
}

/// "Your quote" on Today: one picked at random each day, a button for another, and the settings button.
pub fn quote_card_html() -> String {
    let q = quote_of_the_day(&Dt::now());
    let cnt = quotes().len();
    let head = format!(
        "<div class=\"card-head\"><h2 class=\"quote-label\">{}Your quote</h2>\n      <div class=\"quote-nav\">\n        {}\n        <button class=\"icon-btn sm\" data-quote-settings aria-label=\"Quote settings\" title=\"Quote settings\">{}</button>\n      </div></div>",
        icon("quote", 16),
        if cnt > 1 { format!(r#"<button class="icon-btn sm" data-quote-shuffle aria-label="Show another quote" title="Show another quote">{}</button>"#, icon("shuffle", 16)) } else { String::new() },
        icon("settings", 16)
    );
    match q {
        None => format!(
            "<section class=\"card quote-today empty\">{head}\n      <div class=\"quote-empty\"><p class=\"muted\">Add a quote you want to see every day.</p>\n      <button class=\"btn sm\" data-quote-add>{}Add a quote</button></div></section>",
            icon("plus", 14)
        ),
        Some(q) => format!(r#"<section class="card quote-today" data-quote="{}">{head}{}</section>"#, q.s("id"), quote_body(&q, true)),
    }
}

/// Clicks on the quote card. True when handled.
pub fn handle_quote_click(e: &Event) -> bool {
    if dom::closest(e, "[data-quote-shuffle]").is_some() {
        shuffle_quote(&Dt::now());
        return true;
    }
    if dom::closest(e, "[data-quote-settings]").is_some() {
        open_quote_settings();
        return true;
    }
    if dom::closest(e, "[data-quote-add]").is_some() {
        open_quote_editor(None);
        return true;
    }
    false
}

// ---------------------------------------------------------------- settings
fn list_html() -> String {
    let list = quotes();
    if list.is_empty() {
        return r#"<p class="muted quote-none">No quotes yet. Add one, and Cadence shows it on Today.</p>"#.into();
    }
    let d = store::data();
    let pick = d.g("quotePick");
    let today_id = if !pick.is_null() && pick.s("date") == date_key(&Dt::now()) { Some(pick.s("id").to_string()) } else { None };
    format!(
        r#"<ul class="quote-list">{}</ul>"#,
        list.iter()
            .map(|q| {
                let im = clean_images(q.g("images")).into_iter().next();
                format!(
                    "<li class=\"quote-row\" data-qid=\"{}\">\n      <span class=\"qr-thumb\">{}</span>\n      <span class=\"qr-main\"><span class=\"qr-text\">{}</span>{}</span>\n      {}\n      <button type=\"button\" class=\"icon-btn sm\" data-q-edit aria-label=\"Edit quote\" title=\"Edit\">{}</button>\n      <button type=\"button\" class=\"icon-btn sm\" data-q-del aria-label=\"Delete quote\" title=\"Delete\">{}</button>\n    </li>",
                    q.s("id"),
                    match &im {
                        Some(im) => format!(r#"<img class="cimg" src="{}" alt="" draggable="false">"#, img_url(im.s("id"), true)),
                        None => icon("quote", 18),
                    },
                    esc(&if truthy(q.g("text")) {
                        quote_label(q)
                    } else if im.is_some() {
                        "Picture".into()
                    } else {
                        "Quote".into()
                    }),
                    if truthy(q.g("by")) { format!(r#"<span class="qr-by">— {}</span>"#, esc(&crate::jv::js_str(q.g("by")))) } else { String::new() },
                    if today_id.as_deref() == Some(q.s("id")) { r#"<span class="qr-today">Today</span>"# } else { "" },
                    icon("edit", 16),
                    icon("trash", 16)
                )
            })
            .collect::<String>()
    )
}

fn count_label() -> String {
    let c = quotes().len();
    if c > 0 {
        c.to_string()
    } else {
        String::new()
    }
}

pub fn open_quote_settings() -> Modal {
    let st = store::settings();
    let remind = st.b("quoteRemind");
    let body = format!(
        "<div class=\"form quote-settings\">\n    <div class=\"field\">\n      <span>Daily reminder</span>\n      <div class=\"remind-row\">\n        <label class=\"check\"><input type=\"checkbox\" name=\"qremind\" {}><span>Show me my quote every day at</span></label>\n        <input type=\"time\" name=\"qtime\" value=\"{}\" aria-label=\"Reminder time\" {}>\n      </div>\n      <small class=\"hint\">Each day Cadence picks one of your quotes at random for Today.</small>\n    </div>\n    <div class=\"field\"><span>Your quotes <b class=\"qcount\" data-qcount>{}</b></span><div data-qlist>{}</div></div>\n  </div>",
        if remind { "checked" } else { "" },
        min_to_hhmm(st.f("quoteTime")),
        if remind { "" } else { "disabled" },
        count_label(),
        list_html()
    );
    let m = open_modal(
        ModalOpts {
            title: "Quote settings".into(),
            width: 520,
            body,
            actions: vec![
                Action::new("Add quote", "").icon("plus").left().click(|_| {
                    open_quote_editor(None);
                    true
                }),
                Action::new("Done", "primary"),
            ],
            ..Default::default()
        },
        |el, m| {
            let (remind, time) = (field(el, "qremind").unwrap(), field(el, "qtime").unwrap());
            let save = {
                let (remind, time) = (remind.clone(), time.clone());
                move |_: Event| {
                    let t = hhmm_to_min(&dom::val(&time)).unwrap_or_else(|| store::setting("quoteTime").as_f64().unwrap_or(f64::NAN));
                    let on = dom::checked(&remind);
                    let _ = js::set(time.as_ref(), "disabled", &(!on).into());
                    store::commit(move |d| {
                        let s = d.gm("settings");
                        s.set("quoteRemind", Value::Bool(on));
                        s.set("quoteTime", n(t));
                        // a time already past today waits for tomorrow
                        d.set("quoteNotified", quote_notified_for(t, &Dt::now()));
                    });
                }
            };
            m.on(&remind, "change", save.clone());
            m.on(&time, "change", save);
            m.on(el, "click", |e| {
                let Some(row) = dom::closest(&e, "[data-qid]") else { return };
                let id = dom::data_s(&row, "qid");
                if dom::closest(&e, "[data-q-edit]").is_some() {
                    open_quote_editor(Some(id));
                } else if dom::closest(&e, "[data-q-del]").is_some() {
                    delete_quote(id);
                }
            });
        },
    );
    // Keep the list current while it's open (added, edited, deleted or undone).
    let el = m.el();
    let off = store::on_change(move || {
        if let Some(l) = qi(&el, "[data-qlist]") {
            l.set_inner_html(&list_html());
        }
        if let Some(c) = qi(&el, "[data-qcount]") {
            dom::text(&c, &count_label());
        }
    });
    m.on_close(move || store::off_change(off));
    m
}

fn delete_quote(id: String) {
    wasm_bindgen_futures::spawn_local(async move {
        let Some(q) = find_quote(&id) else { return };
        if !confirm_delete("Delete this quote?", &format!("“{}” will be removed.", quote_label(&q))).await {
            return;
        }
        store::commit_with(UNDO, move |d| d.arr_mut("quotes").retain(|x| x.s("id") != id));
        toast_undo("Quote deleted");
    });
}

// ---------------------------------------------------------------- editor
pub fn open_quote_editor(id: Option<String>) -> Modal {
    let q = id.as_deref().and_then(find_quote);
    let qv = q.clone().unwrap_or(Value::Null);
    let opt = |k: &str| if truthy(qv.g(k)) { crate::jv::js_str(qv.g(k)) } else { String::new() };
    let body = format!(
        "<form class=\"form quote-form\">\n    <label class=\"field\"><span>Quote <em class=\"opt\">or paste a picture of it</em></span><textarea name=\"qtext\" rows=\"3\" maxlength=\"1000\" placeholder=\"Type the quote, or paste a picture of it here (Ctrl+V)\" autofocus>{}</textarea></label>\n    <label class=\"field\"><span>By <em class=\"opt\">optional</em></span><input type=\"text\" name=\"qby\" maxlength=\"100\" placeholder=\"Who said or wrote it\" value=\"{}\"></label>\n    {}\n    <div class=\"form-error\" data-err></div>\n  </form>",
        esc(&opt("text")),
        esc(&opt("by")),
        image_field("images", if truthy(qv.g("images")) { qv.g("images") } else { &Value::Null })
    );
    let mut actions = vec![];
    if let Some(q) = &q {
        let qid = q.s("id").to_string();
        actions.push(Action::new("Delete", "danger-ghost").icon("trash").left().click(move |m| {
            m.close_null();
            delete_quote(qid.clone());
            true
        }));
    }
    actions.push(Action::new("Cancel", "ghost"));
    let editing = q.as_ref().map(|q| q.s("id").to_string());
    actions.push(Action::new(if q.is_some() { "Save" } else { "Add quote" }, "primary").click(move |m| {
        let el = m.el();
        let err = |msg: &str| {
            if let Some(e) = qi(&el, "[data-err]") {
                dom::text(&e, msg);
            }
            true
        };
        if images_busy(&el) {
            return err("One moment, the picture is still being added.");
        }
        let images = read_images(&el, "images");
        let text = field_val(&el, "qtext").trim().to_string();
        if text.is_empty() && images.as_list().is_empty() {
            return err("Type the quote, or paste a picture of it.");
        }
        let by = field_val(&el, "qby").trim().to_string();
        match &editing {
            Some(id) => {
                let id = id.clone();
                store::commit(move |d| {
                    if let Some(x) = d.find_mut("quotes", &id) {
                        x.set("text", s(text));
                        x.set("by", s(by));
                        x.set("images", images);
                    }
                });
            }
            None => {
                let item = crate::obj! { "id" => new_id(), "text" => text, "by" => by, "images" => images, "createdAt" => n(js::now()) };
                store::commit(move |d| d.arr_mut("quotes").push(item));
                toast(if quotes().len() > 1 { "Quote added · one is picked at random each day" } else { "Quote added" });
            }
        }
        m.close_null();
        true
    }));
    open_modal(ModalOpts { title: if q.is_some() { "Edit quote" } else { "New quote" }.into(), width: 480, body, actions, ..Default::default() }, |el, m| bind_image_fields(&m.0.scope, el))
}
