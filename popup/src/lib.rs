//! The corner alarm pop-up: renders what the main window sends it and reports clicks back.

use serde_json::Value;
use std::cell::RefCell;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::{Element, HtmlElement};

thread_local! {
    static ITEMS: RefCell<Vec<Value>> = const { RefCell::new(Vec::new()) };
}

fn doc() -> web_sys::Document {
    web_sys::window().unwrap().document().unwrap()
}
fn root() -> Element {
    doc().get_element_by_id("popup").unwrap()
}
fn now() -> f64 {
    js_sys::Date::now()
}
/// A number as JS prints it.
fn num(x: f64) -> String {
    js_sys::Number::from(x).to_string_with_radix(10).map(String::from).unwrap_or_default()
}
fn esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}
fn icon(name: &str, size: u32) -> String {
    let path = match name {
        "close" => r#"<path d="M6 6l12 12M18 6L6 18"/>"#,
        _ => r#"<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>"#,
    };
    format!(
        r#"<svg class="ic" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{path}</svg>"#
    )
}
fn pad(n: f64) -> String {
    if n < 10.0 {
        format!("0{}", num(n))
    } else {
        num(n)
    }
}
/// "45s", "12m 05s", "1h 05m", "2d 3h"
fn fmt_duration(ms: f64) -> String {
    let ms = 0f64.max((ms / 1000.0).round() * 1000.0);
    let s = (ms / 1000.0).floor();
    let d = (s / 86400.0).floor();
    let h = ((s % 86400.0) / 3600.0).floor();
    let m = ((s % 3600.0) / 60.0).floor();
    let sec = s % 60.0;
    if d != 0.0 {
        return format!("{}d {}h", num(d), num(h));
    }
    if h != 0.0 {
        return format!("{}h {}m", num(h), pad(m));
    }
    if m != 0.0 {
        return format!("{}m {}s", num(m), pad(sec));
    }
    format!("{}s", num(sec))
}
fn s<'a>(v: &'a Value, k: &str) -> &'a str {
    v.get(k).and_then(|x| x.as_str()).unwrap_or("")
}
/// `String(v)` for the plain values the main window sends.
fn js_str(v: Option<&Value>) -> String {
    match v {
        None => "undefined".into(),
        Some(Value::Null) => "null".into(),
        Some(Value::String(x)) => x.clone(),
        Some(Value::Number(x)) => num(x.as_f64().unwrap_or(0.0)),
        Some(Value::Bool(b)) => b.to_string(),
        Some(_) => String::new(),
    }
}
fn truthy(v: Option<&Value>) -> bool {
    match v {
        None | Some(Value::Null) => false,
        Some(Value::Bool(b)) => *b,
        Some(Value::Number(x)) => x.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        Some(Value::String(x)) => !x.is_empty(),
        Some(_) => true,
    }
}
/// `+v`
fn plus(v: Option<&Value>) -> f64 {
    match v {
        Some(Value::Number(x)) => x.as_f64().unwrap_or(f64::NAN),
        Some(Value::String(x)) => {
            let t = x.trim();
            if t.is_empty() {
                0.0
            } else {
                t.parse().unwrap_or(f64::NAN)
            }
        }
        Some(Value::Bool(b)) => *b as u8 as f64,
        Some(Value::Null) => 0.0,
        _ => f64::NAN,
    }
}

fn data(el: &Element, k: &str) -> String {
    el.get_attribute(&format!("data-{k}")).unwrap_or_default()
}

fn times() {
    let t = now();
    let list = root().query_selector_all("[data-over]").unwrap();
    for i in 0..list.length() {
        let Some(el) = list.item(i).and_then(|n| n.dyn_into::<Element>().ok()) else { continue };
        let ms = t - data(&el, "over").parse::<f64>().unwrap_or(f64::NAN);
        el.set_text_content(Some(&if ms >= 1000.0 { format!("{} ago", fmt_duration(ms)) } else { "just now".into() }));
    }
}

fn render() {
    let r = root();
    let html = ITEMS.with(|items| {
        let items = items.borrow();
        let n = items.len();
        let label = if n > 1 { "Dismiss all" } else { "Dismiss" };
        format!(
            "\n    <div class=\"pp-head\">\n      <img src=\"../assets/icon.png\" alt=\"\"><span class=\"grow\">Cadence{}</span>\n      <button class=\"btn ghost sm\" data-a=\"open\" title=\"Open Cadence\">Open</button>\n      <button class=\"icon-btn\" data-a=\"all\" aria-label=\"{label}\" title=\"{label}\">{}</button>\n    </div>\n    <div class=\"pp-list\">{}\n    </div>",
            if n > 1 { format!(" · {n} alerts") } else { String::new() },
            icon("close", 16),
            items
                .iter()
                .map(|it| {
                    let acts: String = it
                        .get("actions")
                        .and_then(|a| a.as_array())
                        .map(|a| {
                            a.iter()
                                .map(|b| format!(r#"<button class="btn {}" data-a="{}">{}</button>"#, if truthy(b.get("primary")) { "primary" } else { "" }, esc(&js_str(b.get("a"))), esc(&js_str(b.get("label")))))
                                .collect()
                        })
                        .unwrap_or_default();
                    format!(
                        "\n      <section class=\"pp-item\" data-kind=\"{}\" data-id=\"{}\">\n        <div class=\"pp-kind\">{}{}</div>\n        {}\n        <div class=\"pp-title\">{}</div>\n        {}\n        {}\n        <div class=\"pp-actions\">{acts}</div>\n      </section>",
                        esc(&js_str(it.get("kind"))),
                        esc(&js_str(it.get("id"))),
                        icon("bell", 13),
                        esc(&js_str(it.get("label"))),
                        if truthy(it.get("img")) {
                            format!(
                                r#"<img class="pp-img" src="{}" alt="" {}>"#,
                                esc(s(it, "img")),
                                if truthy(it.get("imgRatio")) { format!(r#"style="aspect-ratio:{}""#, num(plus(it.get("imgRatio")))) } else { String::new() }
                            )
                        } else {
                            String::new()
                        },
                        esc(&js_str(it.get("title"))),
                        if truthy(it.get("sub")) { format!(r#"<div class="pp-sub">{}</div>"#, esc(&js_str(it.get("sub")))) } else { String::new() },
                        if truthy(it.get("over")) { format!(r#"<div class="pp-over" data-over="{}"></div>"#, num(plus(it.get("over")))) } else { String::new() }
                    )
                })
                .collect::<String>()
        )
    });
    r.set_inner_html(&html);
    times();
    // Full content height (the list itself scrolls only past the window size cap).
    let cb = Closure::once_into_js(move || {
        let r = root();
        let head = r.query_selector(".pp-head").ok().flatten().and_then(|e| e.dyn_into::<HtmlElement>().ok()).map(|e| e.offset_height()).unwrap_or(0);
        let mut content = 0;
        if let Some(list) = r.query_selector(".pp-list").ok().flatten() {
            let kids = list.children();
            for i in 0..kids.length() {
                if let Some(c) = kids.item(i).and_then(|e| e.dyn_into::<HtmlElement>().ok()) {
                    content += c.offset_height();
                }
            }
        }
        invoke("popup_size", &format!(r#"{{"h":{}}}"#, head + content + 2));
    });
    let _ = web_sys::window().unwrap().request_animation_frame(cb.unchecked_ref());
}

fn invoke(cmd: &str, args_json: &str) {
    let internals = js_sys::Reflect::get(&js_sys::global(), &"__TAURI_INTERNALS__".into()).unwrap_or(JsValue::UNDEFINED);
    let f = js_sys::Reflect::get(&internals, &"invoke".into()).unwrap_or(JsValue::UNDEFINED);
    if let Some(f) = f.dyn_ref::<js_sys::Function>() {
        let args = js_sys::JSON::parse(args_json).unwrap_or(JsValue::NULL);
        let _ = f.call2(&internals, &JsValue::from_str(cmd), &args);
    }
}

#[wasm_bindgen(start)]
pub fn start() {
    let state = Closure::<dyn Fn(JsValue)>::new(|st: JsValue| {
        let text = js_sys::JSON::stringify(&st).ok().and_then(|s| s.as_string()).unwrap_or_default();
        let st: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        if let Some(html) = doc().document_element() {
            let _ = html.set_attribute("data-theme", if truthy(st.get("dark")) { "dark" } else { "light" });
        }
        ITEMS.with(|i| *i.borrow_mut() = st.get("items").and_then(|x| x.as_array()).cloned().unwrap_or_default());
        render();
        if let Some(b) = doc().body() {
            let _ = b.class_list().add_1("ready");
        }
    });
    let _ = js_sys::Reflect::set(&js_sys::global(), &"__popupState".into(), state.as_ref());
    state.forget();

    let click = Closure::<dyn Fn(web_sys::Event)>::new(|e: web_sys::Event| {
        let Some(t) = e.target().and_then(|t| t.dyn_into::<Element>().ok()) else { return };
        let Some(b) = t.closest("[data-a]").ok().flatten() else { return };
        let it = b.closest("[data-kind]").ok().flatten();
        let payload = serde_json::json!({
            "a": data(&b, "a"),
            "kind": it.as_ref().map(|i| Value::String(data(i, "kind"))).unwrap_or(Value::Null),
            "id": it.as_ref().map(|i| Value::String(data(i, "id"))).unwrap_or(Value::Null),
        });
        invoke("popup_action", &payload.to_string());
    });
    let _ = root().add_event_listener_with_callback("click", click.as_ref().unchecked_ref());
    click.forget();

    let tick = Closure::<dyn Fn()>::new(times);
    let _ = web_sys::window().unwrap().set_interval_with_callback_and_timeout_and_arguments_0(tick.as_ref().unchecked_ref(), 1000);
    tick.forget();
    invoke("popup_ready", "{}");
}
