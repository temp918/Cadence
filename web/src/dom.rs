//! DOM helpers and event listeners that clean up after themselves.

use std::cell::RefCell;
use std::rc::Rc;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use web_sys::{Document, Element, Event, EventTarget, HtmlElement, HtmlInputElement, Window};

pub fn win() -> Window {
    web_sys::window().unwrap()
}
pub fn doc() -> Document {
    win().document().unwrap()
}
pub fn body() -> HtmlElement {
    doc().body().unwrap()
}
pub fn by_id(id: &str) -> Option<Element> {
    doc().get_element_by_id(id)
}
/// document.querySelector
pub fn q(sel: &str) -> Option<Element> {
    doc().query_selector(sel).ok().flatten()
}
/// root.querySelector
pub fn qi(root: &Element, sel: &str) -> Option<Element> {
    root.query_selector(sel).ok().flatten()
}
/// root.querySelectorAll as a Vec
pub fn qa(root: &Element, sel: &str) -> Vec<Element> {
    let mut out = vec![];
    if let Ok(list) = root.query_selector_all(sel) {
        for i in 0..list.length() {
            if let Some(n) = list.item(i).and_then(|n| n.dyn_into::<Element>().ok()) {
                out.push(n);
            }
        }
    }
    out
}
pub fn qa_doc(sel: &str) -> Vec<Element> {
    let mut out = vec![];
    if let Ok(list) = doc().query_selector_all(sel) {
        for i in 0..list.length() {
            if let Some(n) = list.item(i).and_then(|n| n.dyn_into::<Element>().ok()) {
                out.push(n);
            }
        }
    }
    out
}
/// The element an event happened on.
pub fn target(e: &Event) -> Option<Element> {
    e.target().and_then(|t| t.dyn_into::<Element>().ok())
}
/// e.target.closest(sel)
pub fn closest(e: &Event, sel: &str) -> Option<Element> {
    target(e).and_then(|t| t.closest(sel).ok().flatten())
}
pub fn el_closest(el: &Element, sel: &str) -> Option<Element> {
    el.closest(sel).ok().flatten()
}
/// el.dataset[camel] via the attribute name (data-foo-bar).
pub fn data(el: &Element, name: &str) -> Option<String> {
    el.get_attribute(&format!("data-{name}"))
}
pub fn data_s(el: &Element, name: &str) -> String {
    data(el, name).unwrap_or_default()
}
pub fn set_data(el: &Element, name: &str, v: &str) {
    let _ = el.set_attribute(&format!("data-{name}"), v);
}
pub fn del_data(el: &Element, name: &str) {
    let _ = el.remove_attribute(&format!("data-{name}"));
}
pub fn html(el: &Element, h: &str) {
    el.set_inner_html(h);
}
pub fn text(el: &Element, t: &str) {
    el.set_text_content(Some(t));
}
pub fn toggle(el: &Element, cls: &str, on: bool) {
    let _ = el.class_list().toggle_with_force(cls, on);
}
pub fn add_class(el: &Element, cls: &str) {
    let _ = el.class_list().add_1(cls);
}
pub fn remove_class(el: &Element, cls: &str) {
    let _ = el.class_list().remove_1(cls);
}
pub fn has_class(el: &Element, cls: &str) -> bool {
    el.class_list().contains(cls)
}
pub fn style(el: &Element, prop: &str, v: &str) {
    if let Some(h) = el.dyn_ref::<HtmlElement>() {
        let _ = h.style().set_property(prop, v);
    } else {
        let st = js_get(el, "style");
        crate::js::call(&st, "setProperty", &[prop.into(), v.into()]);
    }
}
pub fn set_hidden(el: &Element, on: bool) {
    if let Some(h) = el.dyn_ref::<HtmlElement>() {
        h.set_hidden(on);
    }
}
pub fn is_hidden(el: &Element) -> bool {
    el.dyn_ref::<HtmlElement>().is_some_and(|h| h.hidden())
}
pub fn focus(el: &Element) {
    if let Some(h) = el.dyn_ref::<HtmlElement>() {
        let _ = h.focus();
    }
}
pub fn click(el: &Element) {
    if let Some(h) = el.dyn_ref::<HtmlElement>() {
        h.click();
    }
}
pub fn active_element() -> Option<Element> {
    doc().active_element()
}
pub fn js_get(o: &impl AsRef<JsValue>, k: &str) -> JsValue {
    crate::js::get(o.as_ref(), k)
}
pub fn offset_w(el: &Element) -> f64 {
    el.dyn_ref::<HtmlElement>().map_or(0.0, |h| h.offset_width() as f64)
}
pub fn offset_h(el: &Element) -> f64 {
    el.dyn_ref::<HtmlElement>().map_or(0.0, |h| h.offset_height() as f64)
}

/// The value of an input, textarea or select.
pub fn val(el: &Element) -> String {
    js_get(el, "value").as_string().unwrap_or_default()
}
pub fn set_val(el: &Element, v: &str) {
    crate::js::set(el.as_ref(), "value", &JsValue::from_str(v));
}
pub fn checked(el: &Element) -> bool {
    el.dyn_ref::<HtmlInputElement>().is_some_and(|i| i.checked())
}
pub fn set_checked(el: &Element, on: bool) {
    if let Some(i) = el.dyn_ref::<HtmlInputElement>() {
        i.set_checked(on);
    }
}
/// `$('[name=x]', root)`
pub fn field(root: &Element, name: &str) -> Option<Element> {
    qi(root, &format!("[name={name}]"))
}
pub fn field_val(root: &Element, name: &str) -> String {
    field(root, name).map(|e| val(&e)).unwrap_or_default()
}
pub fn tag(el: &Element) -> String {
    el.tag_name()
}
pub fn create(tagname: &str) -> Element {
    doc().create_element(tagname).unwrap()
}

// ---------------------------------------------------------------- listeners

/// An event listener that is removed when dropped.
pub struct Listener {
    target: EventTarget,
    kind: String,
    capture: bool,
    cb: Closure<dyn Fn(Event)>,
}
impl Drop for Listener {
    fn drop(&mut self) {
        let _ = self.target.remove_event_listener_with_callback_and_bool(&self.kind, self.cb.as_ref().unchecked_ref(), self.capture);
    }
}

pub fn listen(target: &impl AsRef<EventTarget>, kind: &str, capture: bool, f: impl Fn(Event) + 'static) -> Listener {
    // Fn (not FnMut): a handler may safely cause its own event again (e.g. a synthetic click).
    let cb = Closure::<dyn Fn(Event)>::new(f);
    let t: &EventTarget = target.as_ref();
    let _ = t.add_event_listener_with_callback_and_bool(kind, cb.as_ref().unchecked_ref(), capture);
    Listener { target: t.clone(), kind: kind.to_string(), capture, cb }
}

/// A group of listeners that live as long as something on screen (a view render, a dialog).
#[derive(Clone, Default)]
pub struct Scope(Rc<RefCell<Vec<Listener>>>);
impl Scope {
    pub fn new() -> Scope {
        Scope::default()
    }
    pub fn on(&self, target: &impl AsRef<EventTarget>, kind: &str, f: impl Fn(Event) + 'static) {
        let l = listen(target, kind, false, f);
        self.0.borrow_mut().push(l);
    }
    pub fn on_capture(&self, target: &impl AsRef<EventTarget>, kind: &str, f: impl Fn(Event) + 'static) {
        let l = listen(target, kind, true, f);
        self.0.borrow_mut().push(l);
    }
    pub fn clear(&self) {
        let old = std::mem::take(&mut *self.0.borrow_mut());
        drop(old);
    }
    pub fn add(&self, l: Listener) {
        self.0.borrow_mut().push(l);
    }
}

/// A listener that stays for the whole life of the page.
pub fn on_forever(target: &impl AsRef<EventTarget>, kind: &str, capture: bool, f: impl Fn(Event) + 'static) {
    std::mem::forget(listen(target, kind, capture, f));
}

// ---------------------------------------------------------------- timers

/// A setTimeout that is cancelled when dropped (or with `cancel`).
pub struct Timeout {
    id: Option<i32>,
    _cb: Closure<dyn FnMut()>,
}
impl Timeout {
    pub fn cancel(&mut self) {
        if let Some(id) = self.id.take() {
            win().clear_timeout_with_handle(id);
        }
    }
}
impl Drop for Timeout {
    fn drop(&mut self) {
        self.cancel();
    }
}
pub fn timeout(ms: f64, f: impl FnOnce() + 'static) -> Timeout {
    let mut f = Some(f);
    let cb = Closure::<dyn FnMut()>::new(move || {
        if let Some(f) = f.take() {
            f()
        }
    });
    let id = win().set_timeout_with_callback_and_timeout_and_arguments_0(cb.as_ref().unchecked_ref(), ms as i32).ok();
    Timeout { id, _cb: cb }
}
/// Fire-and-forget setTimeout.
pub fn later(ms: f64, f: impl FnOnce() + 'static) {
    let mut f = Some(f);
    let cb = Closure::once_into_js(move || {
        if let Some(f) = f.take() {
            f()
        }
    });
    let _ = win().set_timeout_with_callback_and_timeout_and_arguments_0(cb.unchecked_ref(), ms as i32);
}
pub struct Interval {
    id: Option<i32>,
    _cb: Closure<dyn FnMut()>,
}
impl Drop for Interval {
    fn drop(&mut self) {
        if let Some(id) = self.id.take() {
            win().clear_interval_with_handle(id);
        }
    }
}
pub fn interval(ms: f64, f: impl FnMut() + 'static) -> Interval {
    let cb = Closure::<dyn FnMut()>::new(f);
    let id = win().set_interval_with_callback_and_timeout_and_arguments_0(cb.as_ref().unchecked_ref(), ms as i32).ok();
    Interval { id, _cb: cb }
}
/// requestAnimationFrame (one shot).
pub fn raf(f: impl FnOnce() + 'static) {
    let cb = Closure::once_into_js(f);
    let _ = win().request_animation_frame(cb.unchecked_ref());
}

/// Dispatch a bubbling event of the given type on el.
pub fn dispatch(el: &Element, kind: &str) {
    let init = web_sys::EventInit::new();
    init.set_bubbles(true);
    if let Ok(e) = Event::new_with_event_init_dict(kind, &init) {
        let _ = el.dispatch_event(&e);
    }
}

pub fn rect(el: &Element) -> web_sys::DomRect {
    el.get_bounding_client_rect()
}
pub fn inner_w() -> f64 {
    win().inner_width().ok().and_then(|v| v.as_f64()).unwrap_or(0.0)
}
pub fn inner_h() -> f64 {
    win().inner_height().ok().and_then(|v| v.as_f64()).unwrap_or(0.0)
}
pub fn scroll_top(el: &Element) -> f64 {
    el.scroll_top() as f64
}
pub fn set_scroll_top(el: &Element, v: f64) {
    crate::js::set(el.as_ref(), "scrollTop", &JsValue::from_f64(v));
}
/// The key of a KeyboardEvent.
pub fn key(e: &Event) -> String {
    e.dyn_ref::<web_sys::KeyboardEvent>().map(|k| k.key()).unwrap_or_default()
}
pub fn kbd(e: &Event) -> Option<&web_sys::KeyboardEvent> {
    e.dyn_ref::<web_sys::KeyboardEvent>()
}
pub fn mouse(e: &Event) -> Option<&web_sys::MouseEvent> {
    e.dyn_ref::<web_sys::MouseEvent>()
}
pub fn css_escape(s: &str) -> String {
    let css = crate::js::get(&js_sys::global(), "CSS");
    crate::js::call(&css, "escape", &[JsValue::from_str(s)]).as_string().unwrap_or_default()
}
