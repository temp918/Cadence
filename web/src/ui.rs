//! Reusable UI primitives: modal dialogs, choice prompts, toasts, popover menus.

use crate::dom::{self, closest, data, qi, Listener, Scope, Timeout};
use crate::util::{esc, icon};
use futures_channel::oneshot;
use serde_json::Value;
use std::cell::{Cell, RefCell};
use std::rc::Rc;
use wasm_bindgen::JsCast;
use web_sys::{Element, Event};

pub type ClickFn = Rc<dyn Fn(&Modal) -> bool>;

/// A footer button. `on_click` returns true to keep the dialog open.
pub struct Action {
    pub label: String,
    pub kind: &'static str,
    pub value: Option<Value>,
    pub on_click: Option<ClickFn>,
    pub left: bool,
    pub icon: Option<&'static str>,
}
impl Action {
    pub fn new(label: impl Into<String>, kind: &'static str) -> Action {
        Action { label: label.into(), kind, value: None, on_click: None, left: false, icon: None }
    }
    pub fn value(mut self, v: Value) -> Action {
        self.value = Some(v);
        self
    }
    pub fn click(mut self, f: impl Fn(&Modal) -> bool + 'static) -> Action {
        self.on_click = Some(Rc::new(f));
        self
    }
    pub fn left(mut self) -> Action {
        self.left = true;
        self
    }
    pub fn icon(mut self, i: &'static str) -> Action {
        self.icon = Some(i);
        self
    }
}

pub struct ModalOpts {
    pub title: String,
    pub body: String,
    pub actions: Vec<Action>,
    pub width: u32,
    pub class_name: String,
    pub dismissible: bool,
}
impl Default for ModalOpts {
    fn default() -> Self {
        ModalOpts { title: String::new(), body: String::new(), actions: vec![], width: 460, class_name: String::new(), dismissible: true }
    }
}

pub struct ModalInner {
    pub el: Element,
    wrap: Element,
    closed: Cell<bool>,
    tx: RefCell<Option<oneshot::Sender<Value>>>,
    rx: RefCell<Option<oneshot::Receiver<Value>>>,
    pub scope: Scope,
    pub dismissible: bool,
    has_submit: Cell<Option<usize>>,
    prev_focus: Option<Element>,
    on_close: RefCell<Vec<Box<dyn FnOnce()>>>,
    /// Things that live as long as the dialog (state shared by its handlers).
    pub keep: RefCell<Vec<Box<dyn std::any::Any>>>,
}
#[derive(Clone)]
pub struct Modal(pub Rc<ModalInner>);

thread_local! {
    static STACK: RefCell<Vec<Modal>> = const { RefCell::new(vec![]) };
}

impl Modal {
    pub fn el(&self) -> Element {
        self.0.el.clone()
    }
    pub fn is_closed(&self) -> bool {
        self.0.closed.get()
    }
    pub fn close(&self, value: Value) {
        let m = &self.0;
        if m.closed.replace(true) {
            return;
        }
        crate::colorpicker::close();
        dom::add_class(&m.wrap, "closing");
        STACK.with(|s| s.borrow_mut().retain(|x| !Rc::ptr_eq(&x.0, &self.0)));
        let wrap = m.wrap.clone();
        dom::later(120.0, move || wrap.remove());
        if let Some(p) = &m.prev_focus {
            dom::focus(p);
        }
        if let Some(tx) = m.tx.borrow_mut().take() {
            let _ = tx.send(value);
        }
        let fs: Vec<Box<dyn FnOnce()>> = std::mem::take(&mut *m.on_close.borrow_mut());
        for f in fs {
            f();
        }
        // Handlers go once the dialog has faded out.
        let scope = m.scope.clone();
        let keep: Vec<Box<dyn std::any::Any>> = std::mem::take(&mut *m.keep.borrow_mut());
        dom::later(130.0, move || {
            scope.clear();
            drop(keep);
        });
    }
    pub fn close_null(&self) {
        self.close(Value::Null)
    }
    /// Resolves with the value the dialog closed with.
    pub async fn done(&self) -> Value {
        let rx = self.0.rx.borrow_mut().take();
        match rx {
            Some(rx) => rx.await.unwrap_or(Value::Null),
            None => Value::Null,
        }
    }
    pub fn submit(&self) {
        if let Some(i) = self.0.has_submit.get() {
            if let Some(b) = qi(&self.0.wrap, &format!("[data-act=\"{i}\"]")) {
                dom::click(&b);
            }
        }
    }
    pub fn can_submit(&self) -> bool {
        self.0.has_submit.get().is_some()
    }
    pub fn on_close(&self, f: impl FnOnce() + 'static) {
        self.0.on_close.borrow_mut().push(Box::new(f));
    }
    pub fn keep(&self, x: impl std::any::Any) {
        self.0.keep.borrow_mut().push(Box::new(x));
    }
    pub fn on(&self, target: &impl AsRef<web_sys::EventTarget>, kind: &str, f: impl Fn(Event) + 'static) {
        self.0.scope.on(target, kind, f);
    }
}

fn btn(i: usize, a: &Action) -> String {
    format!(
        r#"<button class="btn {}" data-act="{i}">{}{}</button>"#,
        a.kind,
        a.icon.map(|ic| icon(ic, 16)).unwrap_or_default(),
        esc(&a.label)
    )
}

/// Open a modal. `body` is an HTML string. `on_mount` runs once it's in the page.
pub fn open_modal(opts: ModalOpts, on_mount: impl FnOnce(&Element, &Modal)) -> Modal {
    let root = dom::by_id("modal-root").unwrap();
    let wrap = dom::create("div");
    wrap.set_class_name("modal-backdrop");
    let actions = Rc::new(opts.actions);
    let head = if opts.title.is_empty() {
        String::new()
    } else {
        format!(
            r#"<div class="modal-head"><h2>{}</h2>{}</div>"#,
            esc(&opts.title),
            if opts.dismissible { format!(r#"<button class="icon-btn" data-x aria-label="Close">{}</button>"#, icon("close", 18)) } else { String::new() }
        )
    };
    let foot = if actions.is_empty() {
        String::new()
    } else {
        format!(
            "<div class=\"modal-foot\">\n        <div class=\"left\">{}</div>\n        <div class=\"right\">{}</div>\n      </div>",
            actions.iter().enumerate().filter(|(_, a)| a.left).map(|(i, a)| btn(i, a)).collect::<String>(),
            actions.iter().enumerate().filter(|(_, a)| !a.left).map(|(i, a)| btn(i, a)).collect::<String>()
        )
    };
    wrap.set_inner_html(&format!(
        "\n    <div class=\"modal {}\" role=\"dialog\" aria-modal=\"true\" style=\"width:{}px\">\n      {}\n      <div class=\"modal-body\">{}</div>\n      {}\n    </div>",
        opts.class_name, opts.width, head, opts.body, foot
    ));
    let (tx, rx) = oneshot::channel();
    let el = qi(&wrap, ".modal").unwrap_or_else(|| wrap.clone());
    let m = Modal(Rc::new(ModalInner {
        el: el.clone(),
        wrap: wrap.clone(),
        closed: Cell::new(false),
        tx: RefCell::new(Some(tx)),
        rx: RefCell::new(Some(rx)),
        scope: Scope::new(),
        dismissible: opts.dismissible,
        has_submit: Cell::new(None),
        prev_focus: dom::active_element(),
        on_close: RefCell::new(vec![]),
        keep: RefCell::new(vec![]),
    }));
    STACK.with(|s| s.borrow_mut().push(m.clone()));
    let _ = root.append_child(&wrap);

    let dismissible = opts.dismissible;
    {
        let w = wrap.clone();
        m.on(&wrap, "mousedown", move |e| {
            let on_backdrop = dom::target(&e).is_some_and(|t| t == w);
            if on_backdrop && dismissible {
                dom::set_data(&w, "down-on-backdrop", "1");
            }
        });
    }
    {
        let w = wrap.clone();
        let weak = Rc::downgrade(&m.0);
        let actions = actions.clone();
        m.on(&wrap, "click", move |e| {
            let Some(inner) = weak.upgrade() else { return };
            let m = Modal(inner);
            let on_backdrop = dom::target(&e).is_some_and(|t| t == w);
            if on_backdrop && data(&w, "down-on-backdrop").is_some() {
                m.close_null();
            }
            dom::del_data(&w, "down-on-backdrop");
            if closest(&e, "[data-x]").is_some() {
                m.close_null();
            }
            if let Some(b) = closest(&e, "[data-act]") {
                let i: usize = dom::data_s(&b, "act").parse().unwrap_or(0);
                let Some(a) = actions.get(i) else { return };
                if let Some(f) = &a.on_click {
                    if f(&m) {
                        return;
                    }
                }
                m.close(a.value.clone().unwrap_or_else(|| Value::String(a.label.clone())));
            }
        });
    }
    if let Some(i) = actions.iter().position(|a| a.kind == "primary") {
        m.0.has_submit.set(Some(i));
    }
    on_mount(&el, &m);
    let el2 = el.clone();
    dom::raf(move || {
        let f = qi(&el2, "[autofocus]").or_else(|| qi(&el2, "input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select"));
        if let Some(f) = f {
            dom::focus(&f);
            let ty = dom::js_get(&f, "type").as_string().unwrap_or_default();
            if ty == "text" {
                crate::js::call(f.as_ref(), "select", &[]);
            }
        }
    });
    m
}

pub fn top_modal() -> Option<Modal> {
    STACK.with(|s| s.borrow().last().cloned())
}
pub fn modal_open() -> bool {
    STACK.with(|s| !s.borrow().is_empty())
}

/// Escape closes, Enter submits the top dialog (installed once at startup).
pub fn init() {
    dom::on_forever(&dom::doc(), "keydown", true, |e| {
        let Some(m) = top_modal() else { return };
        if dom::by_id("alarm-root").is_some_and(|r| dom::has_class(&r, "open")) {
            return; // the ringing alarm has the keyboard
        }
        let k = dom::key(&e);
        if k == "Escape" && crate::colorpicker::is_open() {
            return; // the color picker on top of the dialog closes on its own
        }
        let shift = dom::kbd(&e).is_some_and(|k| k.shift_key());
        let tag = dom::target(&e).map(|t| t.tag_name()).unwrap_or_default();
        if k == "Escape" && m.0.dismissible {
            e.prevent_default();
            m.close_null();
        } else if k == "Enter" && m.can_submit() && !shift && tag != "TEXTAREA" && tag != "BUTTON" {
            e.prevent_default();
            m.submit();
        }
    });
}

pub struct Choice {
    pub label: String,
    pub hint: Option<String>,
    pub value: Value,
    pub kind: &'static str,
}
impl Choice {
    pub fn new(label: impl Into<String>, hint: Option<&str>, value: Value) -> Choice {
        Choice { label: label.into(), hint: hint.map(String::from), value, kind: "" }
    }
}

/// Ask the user to pick one option. Resolves to the option's value, or null if dismissed.
pub async fn choose(title: &str, message: Option<&str>, options: Vec<Choice>) -> Value {
    let body = format!(
        "{}\n      <div class=\"choice-list\">{}</div>",
        message.map(|m| format!(r#"<p class="muted">{}</p>"#, esc(m))).unwrap_or_default(),
        options
            .iter()
            .enumerate()
            .map(|(i, o)| format!(
                "<button class=\"choice {}\" data-choice=\"{i}\">\n        <span class=\"choice-label\">{}</span>{}</button>",
                o.kind,
                esc(&o.label),
                o.hint.as_ref().map(|h| format!(r#"<span class="choice-hint">{}</span>"#, esc(h))).unwrap_or_default()
            ))
            .collect::<String>()
    );
    let values: Vec<Value> = options.into_iter().map(|o| o.value).collect();
    let m = open_modal(
        ModalOpts { title: title.into(), width: 420, body, actions: vec![Action::new("Cancel", "ghost").value(Value::Null)], ..Default::default() },
        |el, m| {
            let weak = Rc::downgrade(&m.0);
            m.on(el, "click", move |e| {
                if let Some(b) = closest(&e, "[data-choice]") {
                    let i: usize = dom::data_s(&b, "choice").parse().unwrap_or(0);
                    if let Some(inner) = weak.upgrade() {
                        Modal(inner).close(values.get(i).cloned().unwrap_or(Value::Null));
                    }
                }
            });
        },
    );
    m.done().await
}

pub async fn confirm_dialog(title: &str, message: &str, ok_label: &str, kind: &'static str) -> bool {
    let m = open_modal(
        ModalOpts {
            title: title.into(),
            width: 400,
            body: format!(r#"<p class="muted">{}</p>"#, esc(message)),
            actions: vec![Action::new("Cancel", "ghost").value(Value::Bool(false)), Action::new(ok_label, kind).value(Value::Bool(true))],
            ..Default::default()
        },
        |_, _| {},
    );
    m.done().await == Value::Bool(true)
}
pub async fn confirm_delete(title: &str, message: &str) -> bool {
    confirm_dialog(title, message, "Delete", "danger").await
}

/// Scope prompt for editing/deleting one day of a repeating block: "one" | "following" | "all" (None = cancelled).
pub async fn choose_scope(verb: &str, allow_one: bool) -> Option<String> {
    let mut opts = vec![];
    if allow_one {
        opts.push(Choice::new("This day only", Some("Other days stay as they are"), Value::from("one")));
    }
    opts.push(Choice::new("This and following days", Some("Earlier days keep the old schedule"), Value::from("following")));
    opts.push(Choice::new("All days", Some("Change the whole weekly routine"), Value::from("all")));
    choose(&format!("{verb} repeating block"), None, opts).await.as_str().map(String::from)
}

// ---------------------------------------------------------------- toast

thread_local! {
    static TOAST_TIMER: RefCell<Option<Timeout>> = const { RefCell::new(None) };
    static TOAST_BTN: RefCell<Option<Listener>> = const { RefCell::new(None) };
}

pub struct ToastAction {
    pub label: String,
    pub f: Rc<dyn Fn()>,
}

pub fn toast(message: &str) {
    toast_with(message, None, 4500.0);
}
pub fn toast_undo(message: &str) {
    toast_action(message, "Undo", || {
        crate::store::undo();
    });
}
pub fn toast_action(message: &str, label: &str, f: impl Fn() + 'static) {
    toast_with(message, Some(ToastAction { label: label.into(), f: Rc::new(f) }), 4500.0);
}
pub fn toast_with(message: &str, action: Option<ToastAction>, timeout: f64) {
    let Some(el) = dom::by_id("toast") else { return };
    el.set_inner_html(&format!(
        "<span>{}</span>{}",
        esc(message),
        action.as_ref().map(|a| format!(r#"<button class="toast-btn">{}</button>"#, esc(&a.label))).unwrap_or_default()
    ));
    dom::add_class(&el, "show");
    let l = action.and_then(|a| {
        let b = qi(&el, ".toast-btn")?;
        let f = a.f.clone();
        Some(dom::listen(&b, "click", false, move |_| {
            hide_toast();
            f();
        }))
    });
    TOAST_BTN.with(|t| *t.borrow_mut() = l);
    let t = dom::timeout(timeout, hide_toast);
    TOAST_TIMER.with(|tt| *tt.borrow_mut() = Some(t));
}
pub fn hide_toast() {
    if let Some(el) = dom::by_id("toast") {
        dom::remove_class(&el, "show");
    }
}

// ---------------------------------------------------------------- menus

pub enum MenuItem {
    Sep,
    Item { label: String, icon: Option<&'static str>, danger: bool, f: Rc<dyn Fn()> },
}
pub fn item(label: impl Into<String>, icon: &'static str, f: impl Fn() + 'static) -> MenuItem {
    MenuItem::Item { label: label.into(), icon: Some(icon), danger: false, f: Rc::new(f) }
}
pub fn danger(label: impl Into<String>, icon: &'static str, f: impl Fn() + 'static) -> MenuItem {
    MenuItem::Item { label: label.into(), icon: Some(icon), danger: true, f: Rc::new(f) }
}

thread_local! {
    static MENU: RefCell<Option<(Element, Vec<Listener>)>> = const { RefCell::new(None) };
}

/// Small popover menu anchored to an element.
pub fn pop_menu(anchor: &Element, items: Vec<MenuItem>) {
    close_menus();
    let m = dom::create("div");
    m.set_class_name("menu");
    m.set_inner_html(
        &items
            .iter()
            .enumerate()
            .map(|(i, it)| match it {
                MenuItem::Sep => r#"<div class="menu-sep"></div>"#.to_string(),
                MenuItem::Item { label, icon: ic, danger, .. } => format!(
                    r#"<button class="menu-item {}" data-i="{i}">{}<span>{}</span></button>"#,
                    if *danger { "danger" } else { "" },
                    ic.map(|x| icon(x, 16)).unwrap_or_default(),
                    esc(label)
                ),
            })
            .collect::<String>(),
    );
    let _ = dom::body().append_child(&m);
    let r = dom::rect(anchor);
    let (mw, mh) = (dom::offset_w(&m), dom::offset_h(&m));
    let mut left = r.right() - mw;
    let mut top = r.bottom() + 4.0;
    if left < 8.0 {
        left = r.left();
    }
    if top + mh > dom::inner_h() - 8.0 {
        top = r.top() - mh - 4.0;
    }
    dom::style(&m, "left", &format!("{}px", crate::js::num(left)));
    dom::style(&m, "top", &format!("{}px", crate::js::num(top)));
    let fns: Vec<Option<Rc<dyn Fn()>>> = items.into_iter().map(|it| if let MenuItem::Item { f, .. } = it { Some(f) } else { None }).collect();
    let click = dom::listen(&m, "click", false, move |e| {
        let Some(b) = closest(&e, "[data-i]") else { return };
        let i: usize = dom::data_s(&b, "i").parse().unwrap_or(0);
        let f = fns.get(i).cloned().flatten();
        close_menus();
        if let Some(f) = f {
            f();
        }
    });
    MENU.with(|x| *x.borrow_mut() = Some((m.clone(), vec![click])));
    let m2 = m.clone();
    dom::later(0.0, move || {
        let still = MENU.with(|x| x.borrow().as_ref().is_some_and(|(el, _)| *el == m2));
        if !still {
            return;
        }
        let m3 = m2.clone();
        let outside = dom::listen(&dom::doc(), "mousedown", true, move |e| {
            let inside = e.target().and_then(|t| t.dyn_into::<web_sys::Node>().ok()).is_some_and(|t| m3.contains(Some(&t)));
            if !inside {
                close_menus();
            }
        });
        MENU.with(|x| {
            if let Some((_, ls)) = x.borrow_mut().as_mut() {
                ls.push(outside);
            }
        });
    });
}
pub fn close_menus() {
    crate::colorpicker::close();
    let old = MENU.with(|x| x.borrow_mut().take());
    if let Some((el, ls)) = old {
        el.remove();
        // Listeners may be running right now (a menu item click); drop them after this event.
        dom::later(0.0, move || drop(ls));
    }
    for el in dom::qa_doc(".menu") {
        el.remove();
    }
}
