//! Color choice for anything color-coded (blocks, trackers, intervals, goals).
//! A color is either a palette index 0–7 (theme-aware light/dark steps) or any "#rrggbb".

use crate::dom::{self, closest, data_s, qa, qi, Listener};
use crate::js::num;
use crate::jv::{n, J};
use crate::store;
use crate::util::{esc, icon, is_hex, is_hex_str, to_int32, COLOR_NAMES};
use serde_json::Value;
use std::cell::{Cell, RefCell};
use std::rc::Rc;
use wasm_bindgen::JsCast;
use web_sys::Element;

/// Custom colors already used anywhere, most common first, so they're one click away.
pub fn custom_colors_in_use() -> Vec<String> {
    let d = store::data();
    let mut count: Vec<(String, usize)> = vec![];
    let mut add = |c: &Value| {
        if let Some(s) = c.as_str().filter(|s| is_hex_str(s)) {
            let k = s.to_lowercase();
            if let Some(e) = count.iter_mut().find(|(x, _)| *x == k) {
                e.1 += 1;
            } else {
                count.push((k, 1));
            }
        }
    };
    for r in d.arr("routines") {
        add(r.g("color"));
    }
    for e in d.arr("events") {
        add(e.g("color"));
    }
    if let Some(ex) = d.g("exceptions").as_object() {
        for days in ex.values() {
            if let Some(days) = days.as_object() {
                for x in days.values() {
                    add(x.g("color"));
                }
            }
        }
    }
    for t in d.arr("trackers") {
        add(t.g("color"));
        for c in t.arr("phaseColors") {
            add(c);
        }
    }
    for g in d.arr("goals") {
        add(g.g("color"));
    }
    count.sort_by(|a, b| b.1.cmp(&a.1));
    count.into_iter().map(|(c, _)| c).take(8).collect()
}

/// Resolve any color (palette index included) to "#rrggbb" for the current theme.
pub fn to_hex(c: &Value) -> String {
    if let Some(s) = c.as_str().filter(|s| is_hex_str(s)) {
        return s.to_lowercase();
    }
    let i = to_int32(c);
    let cs = dom::win().get_computed_style(&dom::doc().document_element().unwrap()).ok().flatten();
    let v = cs.and_then(|cs| cs.get_property_value(&format!("--c{i}")).ok()).unwrap_or_default();
    let v = v.trim();
    if is_hex_str(v) {
        v.to_lowercase()
    } else {
        "#257de0".into()
    }
}

// ---------------------------------------------------------------- HSV helpers
#[derive(Clone, Copy)]
struct Hsv {
    h: f64,
    s: f64,
    v: f64,
}
fn hex_to_hsv(hex: &str) -> Hsv {
    let ch = |i: usize| u8::from_str_radix(&hex[i..i + 2], 16).unwrap_or(0) as f64 / 255.0;
    let (r, g, b) = (ch(1), ch(3), ch(5));
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let dl = max - min;
    let mut h = 0.0;
    if dl != 0.0 {
        h = if max == r {
            ((g - b) / dl) % 6.0
        } else if max == g {
            (b - r) / dl + 2.0
        } else {
            (r - g) / dl + 4.0
        };
        h = (h * 60.0 + 360.0) % 360.0;
    }
    Hsv { h, s: if max != 0.0 { dl / max } else { 0.0 }, v: max }
}
fn hsv_to_hex(c: Hsv) -> String {
    let f = |nn: f64| {
        let k = (nn + c.h / 60.0) % 6.0;
        let x = ((c.v - c.v * c.s * 0f64.max(k.min(4.0 - k).min(1.0))) * 255.0).round();
        format!("{:02x}", x as i64)
    };
    format!("#{}{}{}", f(5.0), f(3.0), f(1.0))
}

// ---------------------------------------------------------------- picker popover

struct Open {
    el: Element,
    anchor: Element,
    listeners: Vec<Listener>,
}
thread_local! {
    static OPEN: RefCell<Option<Open>> = const { RefCell::new(None) };
}

/// A picker is open (it has the keyboard: Escape closes just the picker).
pub fn is_open() -> bool {
    OPEN.with(|o| o.borrow().is_some())
}
pub fn close() {
    let p = OPEN.with(|o| o.borrow_mut().take());
    if let Some(p) = p {
        p.el.remove();
        dom::focus(&p.anchor);
        // Handlers may be running right now; let them finish first.
        let ls = p.listeners;
        dom::later(0.0, move || drop(ls));
    }
}

/// Show the picker next to `anchor`. on_pick(color) runs live as the color changes:
/// a palette index for palette swatches, or "#rrggbb".
pub fn open_color_picker(anchor: &Element, current: &Value, on_pick: Rc<dyn Fn(Value)>) -> Element {
    close();
    let hsv = Rc::new(Cell::new(hex_to_hsv(&to_hex(current))));
    let recent = custom_colors_in_use();
    let el = dom::create("div");
    el.set_class_name("cpick");
    let _ = el.set_attribute("role", "dialog");
    let _ = el.set_attribute("aria-label", "Choose a color");
    let pal: String = (0..8)
        .map(|i| format!(r#"<button type="button" class="cp-sw" data-cp-pal="{i}" style="--sw:var(--c{i})" title="{0}" aria-label="{0}"></button>"#, COLOR_NAMES[i]))
        .collect();
    let rec = if recent.is_empty() {
        String::new()
    } else {
        format!(
            r#"<div class="cp-label">Your colors</div><div class="cp-swatches">{}</div>"#,
            recent.iter().map(|c| format!(r#"<button type="button" class="cp-sw" data-cp-hex="{c}" style="--sw:{c}" title="{c}" aria-label="{c}"></button>"#)).collect::<String>()
        )
    };
    el.set_inner_html(&format!(
        "\n    <div class=\"cp-swatches\">\n      {pal}\n    </div>\n    {rec}\n    <div class=\"cp-label\">Any color</div>\n    <div class=\"cp-sv\" data-cp-sv><div class=\"cp-knob\"></div></div>\n    <input type=\"range\" class=\"cp-hue\" min=\"0\" max=\"359\" step=\"1\" aria-label=\"Hue\" data-cp-hue>\n    <div class=\"cp-row\">\n      <span class=\"cp-preview\"></span>\n      <input type=\"text\" class=\"cp-hex\" maxlength=\"7\" spellcheck=\"false\" aria-label=\"Hex color\" data-cp-text>\n      <button type=\"button\" class=\"btn sm primary\" data-cp-done>Done</button>\n    </div>"
    ));
    let _ = dom::body().append_child(&el);

    let sv = qi(&el, "[data-cp-sv]").unwrap();
    let knob = qi(&el, ".cp-knob").unwrap();
    let hue = qi(&el, "[data-cp-hue]").unwrap();
    let text = qi(&el, "[data-cp-text]").unwrap();
    let preview = qi(&el, ".cp-preview").unwrap();
    let draw = {
        let (sv, knob, hue, text, preview, hsv) = (sv.clone(), knob.clone(), hue.clone(), text.clone(), preview.clone(), hsv.clone());
        Rc::new(move |from_text: bool| -> String {
            let c = hsv.get();
            let hex = hsv_to_hex(c);
            dom::style(&sv, "--hue", &num(c.h));
            dom::style(&knob, "left", &format!("{}%", num(c.s * 100.0)));
            dom::style(&knob, "top", &format!("{}%", num((1.0 - c.v) * 100.0)));
            dom::style(&knob, "background", &hex);
            dom::set_val(&hue, &num(c.h.round()));
            dom::style(&preview, "background", &hex);
            if !from_text {
                dom::set_val(&text, &hex);
            }
            hex
        })
    };
    draw(false);
    let mut ls = vec![];

    // Saturation / brightness square
    let from_pointer = {
        let (sv, hsv, draw, pick) = (sv.clone(), hsv.clone(), draw.clone(), on_pick.clone());
        Rc::new(move |e: &web_sys::MouseEvent| {
            let r = dom::rect(&sv);
            let mut c = hsv.get();
            c.s = 1f64.min(0f64.max((e.client_x() as f64 - r.left()) / r.width()));
            c.v = 1f64.min(0f64.max(1.0 - (e.client_y() as f64 - r.top()) / r.height()));
            hsv.set(c);
            pick(Value::String(draw(false)));
        })
    };
    let dragging = Rc::new(Cell::new(false));
    {
        let (sv2, fp, dr) = (sv.clone(), from_pointer.clone(), dragging.clone());
        ls.push(dom::listen(&sv, "pointerdown", false, move |e| {
            if let Some(pe) = e.dyn_ref::<web_sys::PointerEvent>() {
                let _ = sv2.set_pointer_capture(pe.pointer_id());
                dr.set(true);
                fp(pe);
            }
        }));
        let (fp, dr) = (from_pointer.clone(), dragging.clone());
        ls.push(dom::listen(&sv, "pointermove", false, move |e| {
            if dr.get() {
                if let Some(pe) = e.dyn_ref::<web_sys::MouseEvent>() {
                    fp(pe);
                }
            }
        }));
        let dr = dragging.clone();
        ls.push(dom::listen(&sv, "pointerup", false, move |_| dr.set(false)));
    }
    {
        let (hue2, hsv, draw, pick) = (hue.clone(), hsv.clone(), draw.clone(), on_pick.clone());
        ls.push(dom::listen(&hue, "input", false, move |_| {
            let mut c = hsv.get();
            c.h = crate::js::plus(&dom::val(&hue2));
            // Picking a hue from gray would do nothing visible; give it some color.
            if c.s < 0.05 {
                c.s = 0.65;
            }
            if c.v < 0.05 {
                c.v = 0.85;
            }
            hsv.set(c);
            pick(Value::String(draw(false)));
        }));
    }
    {
        let (text2, hsv, draw, pick) = (text.clone(), hsv.clone(), draw.clone(), on_pick.clone());
        ls.push(dom::listen(&text, "input", false, move |_| {
            let mut v = dom::val(&text2).trim().to_string();
            if !v.starts_with('#') {
                v = format!("#{v}");
            }
            if v.len() == 4 && v[1..].bytes().all(|b| b.is_ascii_hexdigit()) {
                let c: Vec<char> = v.chars().collect();
                v = format!("#{0}{0}{1}{1}{2}{2}", c[1], c[2], c[3]);
            }
            if !is_hex_str(&v) {
                return;
            }
            let lower = v.to_lowercase();
            hsv.set(hex_to_hsv(&lower));
            draw(true);
            pick(Value::String(lower));
        }));
    }
    {
        let pick = on_pick.clone();
        ls.push(dom::listen(&el, "click", false, move |e| {
            if let Some(p) = closest(&e, "[data-cp-pal]") {
                pick(n(crate::js::plus(&data_s(&p, "cp-pal"))));
                close();
                return;
            }
            if let Some(h) = closest(&e, "[data-cp-hex]") {
                pick(Value::String(data_s(&h, "cp-hex")));
                close();
                return;
            }
            if closest(&e, "[data-cp-done]").is_some() {
                close();
            }
        }));
    }

    // Place it below the anchor (or above when there's no room), kept on screen.
    let r = dom::rect(anchor);
    let (w, h) = (dom::offset_w(&el), dom::offset_h(&el));
    let left = (dom::inner_w() - w - 8.0).min(8f64.max(r.left()));
    let mut top = r.bottom() + 6.0;
    if top + h > dom::inner_h() - 8.0 {
        top = 8f64.max(r.top() - h - 6.0);
    }
    dom::style(&el, "left", &format!("{}px", num(left)));
    dom::style(&el, "top", &format!("{}px", num(top)));

    {
        let text2 = text.clone();
        ls.push(dom::listen(&dom::doc(), "keydown", true, move |e| {
            let k = dom::key(&e);
            let on_text = dom::target(&e).is_some_and(|t| t == text2);
            if k == "Escape" || (k == "Enter" && on_text) {
                e.prevent_default();
                e.stop_propagation(); // don't close the dialog underneath
                close();
            }
        }));
    }
    OPEN.with(|o| *o.borrow_mut() = Some(Open { el: el.clone(), anchor: anchor.clone(), listeners: ls }));
    let (el2, anchor2) = (el.clone(), anchor.clone());
    dom::later(0.0, move || {
        let still = OPEN.with(|o| o.borrow().as_ref().is_some_and(|p| p.el == el2));
        if !still {
            return;
        }
        let (el3, a3) = (el2.clone(), anchor2.clone());
        let outside = dom::listen(&dom::doc(), "mousedown", true, move |e| {
            let node = e.target().and_then(|t| t.dyn_into::<web_sys::Node>().ok());
            if !el3.contains(node.as_ref()) && !a3.contains(node.as_ref()) {
                close();
            }
        });
        OPEN.with(|o| {
            if let Some(p) = o.borrow_mut().as_mut() {
                p.listeners.push(outside);
            }
        });
    });
    dom::focus(&text);
    crate::js::call(text.as_ref(), "select", &[]);
    el
}

// ---------------------------------------------------------------- swatch fields in forms

/// Swatch picker markup: the 8 palette colors, your custom colors, and "+" for any color.
pub fn swatches(name: &str, selected: &Value) -> String {
    let sel = if is_hex(selected) { Value::String(selected.as_str().unwrap().to_lowercase()) } else { selected.clone() };
    let mut customs = custom_colors_in_use();
    if let Some(s) = sel.as_str().filter(|s| is_hex_str(s)) {
        if !customs.iter().any(|c| c == s) {
            customs.insert(0, s.to_string());
        }
    }
    let sw = |val: &Value, bg: &str, title: &str| {
        format!(
            "\n    <label class=\"swatch\" style=\"--sw:{bg}\" title=\"{t}\"><input type=\"radio\" name=\"{name}\" value=\"{}\" {} aria-label=\"{t}\"><span></span></label>",
            crate::jv::js_str(val),
            if crate::schedule::js_eq(val, &sel) { "checked" } else { "" },
            t = esc(title)
        )
    };
    let pal: String = (0..8).map(|i| sw(&n(i as f64), &format!("var(--c{i})"), COLOR_NAMES[i])).collect();
    let cus: String = customs.iter().map(|c| sw(&Value::String(c.clone()), c, c)).collect();
    format!(
        "<div class=\"swatches\" role=\"radiogroup\" data-swatches=\"{name}\">\n    {pal}\n    {cus}\n    <button type=\"button\" class=\"swatch-add\" data-swatch-add title=\"Pick any color\" aria-label=\"Pick any color\">{}</button>\n  </div>",
        icon("plus", 14)
    )
}

/// The chosen color from a swatch field: palette index or "#rrggbb".
pub fn read_swatch(root: &Element, name: &str, fallback: Value) -> Value {
    let Some(r) = qi(root, &format!("[data-swatches=\"{name}\"] input[type=radio]:checked")) else { return fallback };
    let v = dom::val(&r);
    if is_hex_str(&v) {
        Value::String(v.to_lowercase())
    } else {
        n(crate::js::plus(&v))
    }
}

fn select_in_group(group: &Element, c: &Value) {
    let name = data_s(group, "swatches");
    let cs = crate::jv::js_str(c);
    let mut input = qa(group, "input[type=radio]").into_iter().find(|i| if is_hex(c) { dom::val(i).to_lowercase() == cs } else { dom::val(i) == cs });
    if input.is_none() {
        // Reuse the swatch made by this picking session, or add a new one before "+".
        let label = qi(group, ".swatch[data-picked]").unwrap_or_else(|| {
            let l = dom::create("label");
            l.set_class_name("swatch");
            dom::set_data(&l, "picked", "1");
            l.set_inner_html(&format!(r#"<input type="radio" name="{name}"><span></span>"#));
            let add = qi(group, "[data-swatch-add]");
            let _ = group.insert_before(&l, add.as_ref().map(|a| a.as_ref()));
            l
        });
        let i = qi(&label, "input").unwrap();
        dom::set_val(&i, &cs);
        dom::style(&label, "--sw", &cs);
        let _ = label.set_attribute("title", &cs);
        let _ = i.set_attribute("aria-label", &cs);
        input = Some(i);
    }
    let input = input.unwrap();
    dom::set_checked(&input, true);
    dom::dispatch(&input, "change");
}

/// "+" next to swatches opens the picker (installed once at startup).
pub fn init() {
    dom::on_forever(&dom::doc(), "click", false, |e| {
        let Some(add) = closest(&e, "[data-swatch-add]") else { return };
        let Some(group) = dom::el_closest(&add, "[data-swatches]") else { return };
        for l in qa(&group, ".swatch[data-picked]") {
            dom::del_data(&l, "picked");
        }
        let parent = group.parent_element().unwrap_or_else(|| group.clone());
        let cur = read_swatch(&parent, &data_s(&group, "swatches"), n(0.0));
        let g2 = group.clone();
        open_color_picker(&add, &cur, Rc::new(move |c| select_in_group(&g2, &c)));
    });
}
