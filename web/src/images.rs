//! Pictures on blocks, to-dos, reminders, goals, quotes, trackers and flashcards.
//!
//! Paste a picture (Ctrl+V) into a text box, drop one on it, or use "Add picture".
//! Pictures are shrunk to at most 2048 px, saved as files in the data folder (with a small
//! thumbnail for lists), and items keep only a reference: { id, w, h }.

use crate::dom::{self, closest, data, data_s, qa, qi, Scope};
use crate::js::{self, call, get};
use crate::jv::{n, truthy, J};
use crate::ui::toast;
use crate::util::{esc, icon};
use futures_channel::oneshot;
use serde_json::Value;
use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use wasm_bindgen_futures::JsFuture;
use web_sys::{Element, Event, File};

const MAX_SIDE: f64 = 2048.0;
const THUMB_SIDE: f64 = 360.0;
const MAX_INPUT: f64 = 40.0 * 1024.0 * 1024.0;

pub fn img_url(id: &str, thumb: bool) -> String {
    format!("http://cadence-img.localhost/{}/{}", if thumb { "t" } else { "i" }, String::from(js_sys::encode_uri_component(id)))
}
pub fn has_images(list: &Value) -> bool {
    list.as_array().is_some_and(|a| !a.is_empty())
}
pub fn clean_images(list: &Value) -> Vec<Value> {
    list.as_list().iter().filter(|im| truthy(im) && im.g("id").is_string()).cloned().collect()
}
pub fn same_images(a: &Value, b: &Value) -> bool {
    let ids = |l: &Value| clean_images(l).iter().map(|x| x.s("id").to_string()).collect::<Vec<_>>();
    ids(a) == ids(b)
}

fn is_image_id(id: &str) -> bool {
    let Some(rest) = id.strip_prefix("im-") else { return false };
    let Some((body, ext)) = rest.split_once('.') else { return false };
    !body.is_empty() && body.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()) && matches!(ext, "jpg" | "png" | "gif" | "webp")
}
/// Every picture id the data refers to (used to clean up unused files and to build backups).
pub fn referenced_image_ids(data: &Value) -> Vec<String> {
    let mut ids: Vec<String> = vec![];
    fn walk(v: &Value, ids: &mut Vec<String>) {
        match v {
            Value::Object(o) => {
                if let Some(Value::String(id)) = o.get("id") {
                    if is_image_id(id) && !ids.contains(id) {
                        ids.push(id.clone());
                    }
                }
                for x in o.values() {
                    walk(x, ids);
                }
            }
            Value::Array(a) => {
                for x in a {
                    walk(x, ids);
                }
            }
            _ => {}
        }
    }
    walk(data, &mut ids);
    ids
}

// ---------------------------------------------------------------- saving

fn err_msg(e: &JsValue) -> String {
    if let Some(s) = e.as_string() {
        return s;
    }
    get(e, "message").as_string().unwrap_or_default()
}

async fn encode(bmp: &JsValue, w0: f64, h0: f64, side: f64, ty: &str, quality: Option<f64>) -> Result<(Vec<u8>, f64, f64), JsValue> {
    let sc = 1f64.min(side / w0.max(h0));
    let w = 1f64.max((w0 * sc).round());
    let h = 1f64.max((h0 * sc).round());
    let c = web_sys::OffscreenCanvas::new(w as u32, h as u32)?;
    let ctx: JsValue = c.get_context("2d")?.map(JsValue::from).unwrap_or(JsValue::NULL);
    if ty == "image/jpeg" {
        js::set(&ctx, "fillStyle", &"#fff".into());
        call(&ctx, "fillRect", &[0.into(), 0.into(), w.into(), h.into()]);
    }
    js::set(&ctx, "imageSmoothingQuality", &"high".into());
    call(&ctx, "drawImage", &[bmp.clone(), 0.into(), 0.into(), w.into(), h.into()]);
    let opts = js::obj();
    js::set(&opts, "type", &ty.into());
    if let Some(q) = quality {
        js::set(&opts, "quality", &q.into());
    }
    let blob = JsFuture::from(call(c.as_ref(), "convertToBlob", &[opts.into()]).dyn_into::<js_sys::Promise>()?).await?;
    let buf = JsFuture::from(call(&blob, "arrayBuffer", &[]).dyn_into::<js_sys::Promise>()?).await?;
    Ok((js_sys::Uint8Array::new(&buf).to_vec(), w, h))
}

/// Shrink and save one picture file. Resolves to { id, w, h }.
pub async fn ingest(file: &File) -> Result<Value, String> {
    let ty = file.type_();
    if !ty.starts_with("image/") {
        return Err("That isn’t a picture.".into());
    }
    if file.size() > MAX_INPUT {
        return Err("That picture is too big (over 40 MB).".into());
    }
    let p = dom::win().create_image_bitmap_with_blob(file).map_err(|e| err_msg(&e))?;
    let bmp = JsFuture::from(p).await.map_err(|e| err_msg(&e))?;
    let (w0, h0) = (get(&bmp, "width").as_f64().unwrap_or(1.0), get(&bmp, "height").as_f64().unwrap_or(1.0));
    let result = async {
        let (main, ext) = if ty == "image/gif" && file.size() <= 15.0 * 1024.0 * 1024.0 {
            // Keep GIFs as they are so animations still play.
            let buf = JsFuture::from(file.array_buffer()).await?;
            ((js_sys::Uint8Array::new(&buf).to_vec(), w0, h0), "gif")
        } else if ty == "image/png" {
            let mut main = encode(&bmp, w0, h0, MAX_SIDE, "image/png", None).await?; // keeps transparency (screenshots, logos)
            let mut ext = "png";
            // A photo saved as PNG can be enormous; JPEG is plenty for those.
            if main.0.len() > 6 * 1024 * 1024 {
                main = encode(&bmp, w0, h0, MAX_SIDE, "image/jpeg", Some(0.9)).await?;
                ext = "jpg";
            }
            (main, ext)
        } else {
            (encode(&bmp, w0, h0, MAX_SIDE, "image/jpeg", Some(0.9)).await?, "jpg")
        };
        let thumb = if w0.max(h0) > THUMB_SIDE { encode(&bmp, w0, h0, THUMB_SIDE, "image/jpeg", Some(0.85)).await?.0 } else { vec![] };
        let mut body = main.0.clone();
        body.extend_from_slice(&thumb);
        let main_len = main.0.len().to_string();
        let id = js::invoke_raw("images_save", &body, &[("x-ext", ext), ("x-main-len", &main_len)]).await?;
        Ok::<Value, JsValue>(crate::obj! { "id" => id.as_string().unwrap_or_default(), "w" => n(main.1), "h" => n(main.2) })
    }
    .await;
    call(&bmp, "close", &[]);
    result.map_err(|e| err_msg(&e))
}

/// Open the file picker for pictures; resolves to the chosen files (empty if cancelled).
pub async fn pick_image_files(multiple: bool) -> Vec<File> {
    let input: web_sys::HtmlInputElement = dom::create("input").unchecked_into();
    input.set_type("file");
    input.set_accept("image/*");
    input.set_multiple(multiple);
    let (tx, rx) = oneshot::channel::<Vec<File>>();
    let tx = Rc::new(RefCell::new(Some(tx)));
    let (t1, t2) = (tx.clone(), tx.clone());
    let i2 = input.clone();
    let l1 = dom::listen(&input, "change", false, move |_| {
        let mut out = vec![];
        if let Some(fl) = i2.files() {
            for i in 0..fl.length() {
                if let Some(f) = fl.get(i) {
                    out.push(f);
                }
            }
        }
        if let Some(tx) = t1.borrow_mut().take() {
            let _ = tx.send(out);
        }
    });
    let l2 = dom::listen(&input, "cancel", false, move |_| {
        if let Some(tx) = t2.borrow_mut().take() {
            let _ = tx.send(vec![]);
        }
    });
    input.click();
    let files = rx.await.unwrap_or_default();
    drop((l1, l2));
    files
}

/// Picture files in a paste or drop (clipboard pictures from a browser or screenshot tool count too).
pub fn image_files_from(dt: Option<web_sys::DataTransfer>) -> Vec<File> {
    let Some(dt) = dt else { return vec![] };
    let mut out = vec![];
    let items = dt.items();
    for i in 0..items.length() {
        if let Some(it) = items.get(i) {
            if it.kind() == "file" && it.type_().starts_with("image/") {
                if let Ok(Some(f)) = it.get_as_file() {
                    out.push(f);
                }
            }
        }
    }
    if out.is_empty() {
        if let Some(files) = dt.files() {
            for i in 0..files.length() {
                if let Some(f) = files.get(i) {
                    if f.type_().starts_with("image/") {
                        out.push(f);
                    }
                }
            }
        }
    }
    out
}

/// Save several files; failures show a toast and are skipped.
pub async fn ingest_all(files: Vec<File>) -> Vec<Value> {
    let mut out = vec![];
    for f in &files {
        match ingest(f).await {
            Ok(v) => out.push(v),
            Err(m) => {
                js::warn(&format!("picture not added: {m}"));
                let lower = m.to_lowercase();
                toast(if !m.is_empty() && !lower.contains("decode") && !lower.contains("source") { &m } else { "That picture couldn’t be read." });
            }
        }
    }
    out
}

/// Call `on_files(files, target)` when a picture is pasted into, or dropped on, `el`.
/// Pasted text still pastes normally.
pub fn on_image_paste(scope: &Scope, el: &Element, on_files: Rc<dyn Fn(Vec<File>, Option<Element>)>) {
    let f1 = on_files.clone();
    scope.on(el, "paste", move |e| {
        let dt = e.dyn_ref::<web_sys::ClipboardEvent>().and_then(|c| c.clipboard_data());
        let files = image_files_from(dt);
        if files.is_empty() {
            return;
        }
        e.prevent_default();
        f1(files, dom::target(&e));
    });
    scope.on(el, "dragover", move |e| {
        let Some(de) = e.dyn_ref::<web_sys::DragEvent>() else { return };
        let Some(dt) = de.data_transfer() else { return };
        let items = dt.items();
        let any_file = (0..items.length()).any(|i| items.get(i).is_some_and(|it| it.kind() == "file"));
        if any_file {
            e.prevent_default();
            dt.set_drop_effect("copy");
        }
    });
    let f2 = on_files;
    scope.on(el, "drop", move |e| {
        let dt = e.dyn_ref::<web_sys::DragEvent>().and_then(|d| d.data_transfer());
        let files = image_files_from(dt);
        if files.is_empty() {
            return;
        }
        e.prevent_default();
        f2(files, dom::target(&e));
    });
}

// ---------------------------------------------------------------- showing

/// A row of pictures. Clicking one opens it full size.
/// thumb: use thumbnails; still: not clickable (for use inside buttons).
pub fn images_html(list: &Value, cls: &str, thumb: bool, still: bool) -> String {
    let ims = clean_images(list);
    if ims.is_empty() {
        return String::new();
    }
    let ids = Value::Array(ims.iter().map(|x| x.g("id").clone()).collect());
    let inner: String = ims
        .iter()
        .map(|im| {
            let (w, h) = (im.g("w"), im.g("h"));
            let size = if truthy(w) && truthy(h) {
                let (w, h) = (crate::jv::js_str(w), crate::jv::js_str(h));
                format!(r#"width="{w}" height="{h}" style="aspect-ratio:{w}/{h}""#)
            } else {
                String::new()
            };
            let img = format!(r#"<img class="cimg" src="{}" alt="" draggable="false" decoding="async" {size}>"#, img_url(im.s("id"), thumb));
            if still {
                format!(r#"<span class="img-thumb">{img}</span>"#)
            } else {
                format!(r#"<button type="button" class="img-thumb" data-img-view="{}" title="View picture" aria-label="View picture">{img}</button>"#, esc(im.s("id")))
            }
        })
        .collect();
    format!(r#"<div class="imgs {cls}" data-imgs="{}">{inner}</div>"#, esc(&crate::jv::stringify(&ids)))
}
pub fn images_row(list: &Value, cls: &str) -> String {
    images_html(list, cls, true, false)
}

// ---------------------------------------------------------------- full-size viewer

struct Viewer {
    el: Element,
    /// Closed from one of its own handlers: gone from the page, listeners dropped right after.
    closed: Rc<std::cell::Cell<bool>>,
    _listeners: Vec<dom::Listener>,
}
thread_local! {
    static LIGHTBOX: RefCell<Option<Viewer>> = const { RefCell::new(None) };
}

pub fn open_viewer(ids: Vec<String>, start: usize) {
    close_viewer();
    let bx = dom::create("div");
    bx.set_class_name("lightbox");
    let _ = bx.set_attribute("role", "dialog");
    let _ = bx.set_attribute("aria-label", "Picture");
    let ids = Rc::new(ids);
    let i = Rc::new(std::cell::Cell::new(start));
    let draw = {
        let (bx, ids, i) = (bx.clone(), ids.clone(), i.clone());
        Rc::new(move || {
            let cur = i.get();
            let nav = if ids.len() > 1 {
                format!(
                    "<button class=\"icon-btn lb-prev\" data-lb=\"-1\" aria-label=\"Previous picture\">{}</button>\n        <button class=\"icon-btn lb-next\" data-lb=\"1\" aria-label=\"Next picture\">{}</button>\n        <div class=\"lb-count\">{} / {}</div>",
                    icon("left", 18),
                    icon("right", 18),
                    cur + 1,
                    ids.len()
                )
            } else {
                String::new()
            };
            bx.set_inner_html(&format!(
                "<img class=\"lb-img\" src=\"{}\" alt=\"\">\n      <button class=\"icon-btn lb-close\" data-lb-close aria-label=\"Close\" title=\"Close (Esc)\">{}</button>\n      {nav}",
                img_url(&ids[cur], false),
                icon("close", 18)
            ));
        })
    };
    let step = {
        let (ids, i, draw) = (ids.clone(), i.clone(), draw.clone());
        Rc::new(move |d: i64| {
            let len = ids.len() as i64;
            i.set(((i.get() as i64 + d + len) % len) as usize);
            draw();
        })
    };
    // Close at once (as the JS build did); the listeners themselves are dropped just after, outside their own call.
    let closed = Rc::new(std::cell::Cell::new(false));
    let shut = {
        let (bx, closed) = (bx.clone(), closed.clone());
        Rc::new(move || {
            closed.set(true);
            bx.remove();
            dom::later(0.0, close_viewer);
        })
    };
    let (s1, shut1, closed1) = (step.clone(), shut.clone(), closed.clone());
    let click = dom::listen(&bx, "click", false, move |e| {
        if closed1.get() {
            return;
        }
        if let Some(s) = closest(&e, "[data-lb]") {
            s1(data_s(&s, "lb").parse().unwrap_or(0));
            return;
        }
        if closest(&e, ".lb-img").is_some() {
            return;
        }
        shut1();
    });
    let (s2, multi, shut2, closed2) = (step.clone(), ids.len() > 1, shut.clone(), closed.clone());
    let keys = dom::listen(&dom::win(), "keydown", true, move |e| {
        if closed2.get() {
            return;
        }
        let k = dom::key(&e);
        if k == "Escape" {
            shut2();
        } else if k == "ArrowLeft" && multi {
            s2(-1);
        } else if k == "ArrowRight" && multi {
            s2(1);
        } else {
            return;
        }
        e.prevent_default();
        e.stop_propagation();
    });
    draw();
    let _ = dom::body().append_child(&bx);
    LIGHTBOX.with(|l| *l.borrow_mut() = Some(Viewer { el: bx, closed, _listeners: vec![click, keys] }));
}
pub fn close_viewer() {
    let v = LIGHTBOX.with(|l| l.borrow_mut().take());
    if let Some(v) = v {
        v.el.remove();
        drop(v);
    }
}
pub fn viewer_open() -> bool {
    LIGHTBOX.with(|l| l.borrow().as_ref().is_some_and(|v| !v.closed.get()))
}

/// Page-wide handlers: open pictures full size, and hide broken ones.
pub fn init() {
    // A broken picture (e.g. a backup restored without its files) hides instead of showing a broken icon.
    dom::on_forever(&dom::doc(), "error", true, |e| {
        if let Some(t) = dom::target(&e) {
            if t.tag_name() == "IMG" && dom::has_class(&t, "cimg") {
                if let Some(th) = dom::el_closest(&t, ".img-thumb") {
                    dom::add_class(&th, "broken");
                }
            }
        }
    });
    // Capture phase, so opening a picture never also triggers the card or row it sits on.
    dom::on_forever(&dom::doc(), "click", true, |e| {
        let Some(b) = closest(&e, "[data-img-view]") else { return };
        if dom::el_closest(&b, ".img-field").is_some() {
            return;
        }
        e.prevent_default();
        e.stop_propagation();
        let ids: Vec<String> = dom::el_closest(&b, "[data-imgs]")
            .and_then(|x| data(&x, "imgs"))
            .and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok())
            .unwrap_or_default();
        let v = data_s(&b, "img-view");
        let i = ids.iter().position(|x| *x == v).unwrap_or(0);
        open_viewer(if ids.is_empty() { vec![v] } else { ids }, i);
    });
}

// ---------------------------------------------------------------- editing (dialogs)

struct FieldState {
    el: Element,
    list: Vec<Value>,
    max: usize,
    busy: usize,
}
thread_local! {
    static FIELDS: RefCell<HashMap<u32, Rc<RefCell<FieldState>>>> = RefCell::new(HashMap::new());
    static NEXT_FIELD: std::cell::Cell<u32> = const { std::cell::Cell::new(1) };
}
fn field_state(f: &Element) -> Option<Rc<RefCell<FieldState>>> {
    let id: u32 = data(f, "img-fid")?.parse().ok()?;
    FIELDS.with(|m| m.borrow().get(&id).cloned())
}

/// The picture area of a form. Pair with bind_image_fields().
pub fn image_field_html(name: &str, list: &Value, max: usize, label: &str) -> String {
    format!(
        "<div class=\"field img-field\" data-img-field=\"{}\" data-max=\"{max}\" data-init=\"{}\">\n    <span>{} <em class=\"opt\">optional</em></span>\n    <div class=\"img-field-body\">\n      <div class=\"img-field-list\" data-img-list></div>\n      <button type=\"button\" class=\"img-add\" data-img-add title=\"Add a picture from a file\">{}<span>Add picture</span></button>\n    </div>\n    <small class=\"img-hint\">Tip: paste a picture into any box here with Ctrl+V, or drop one on it.</small>\n  </div>",
        esc(name),
        esc(&crate::jv::stringify(&Value::Array(clean_images(list)))),
        esc(label),
        icon("image", 18)
    )
}
pub fn image_field(name: &str, list: &Value) -> String {
    image_field_html(name, list, 8, "Pictures")
}

fn draw_field(st: &FieldState) {
    let f = &st.el;
    if let Some(l) = qi(f, "[data-img-list]") {
        let mut h: String = st
            .list
            .iter()
            .enumerate()
            .map(|(i, im)| {
                format!(
                    "<div class=\"img-chip\">\n      <button type=\"button\" class=\"img-thumb\" data-img-view=\"{}\" data-img-local title=\"View picture\"><img class=\"cimg\" src=\"{}\" alt=\"\" draggable=\"false\"></button>\n      <button type=\"button\" class=\"img-rm\" data-img-rm=\"{i}\" aria-label=\"Remove picture\" title=\"Remove picture\">{}</button>\n    </div>",
                    esc(im.s("id")),
                    img_url(im.s("id"), true),
                    icon("close", 12)
                )
            })
            .collect();
        if st.busy > 0 {
            h.push_str(r#"<div class="img-chip busy" aria-label="Adding picture"><span class="spinner"></span></div>"#);
        }
        l.set_inner_html(&h);
    }
    if let Some(a) = qi(f, "[data-img-add]") {
        dom::set_hidden(&a, st.list.len() + st.busy >= st.max);
    }
}

fn add_to(st: Rc<RefCell<FieldState>>, files: Vec<File>) {
    wasm_bindgen_futures::spawn_local(async move {
        let (room, max) = {
            let s = st.borrow();
            (s.max as i64 - s.list.len() as i64, s.max)
        };
        if room <= 0 && max > 1 {
            toast(&format!("Up to {max} pictures"));
            return;
        }
        // A single-picture field swaps its picture for the new one.
        let take: Vec<File> = files.into_iter().take(room.max(1) as usize).collect();
        st.borrow_mut().busy = take.len();
        draw_field(&st.borrow());
        let added = ingest_all(take).await;
        {
            let mut s = st.borrow_mut();
            s.busy = 0;
            if s.max == 1 {
                if !added.is_empty() {
                    s.list = added.into_iter().take(1).collect();
                }
            } else {
                s.list.extend(added);
            }
        }
        draw_field(&st.borrow());
        let el = st.borrow().el.clone();
        dom::dispatch(&el, "change");
    });
}

/// Wire every picture field inside `root`; pasting or dropping a picture anywhere in `root` adds it.
/// Listeners live in `scope`.
pub fn bind_image_fields(scope: &Scope, root: &Element) {
    // Forget fields that are gone from the page.
    FIELDS.with(|m| m.borrow_mut().retain(|_, st| st.borrow().el.is_connected()));
    let all = qa(root, "[data-img-field]");
    let mut states = vec![];
    for f in &all {
        let id = NEXT_FIELD.with(|c| {
            let v = c.get();
            c.set(v + 1);
            v
        });
        dom::set_data(f, "img-fid", &id.to_string());
        let list: Vec<Value> = data(f, "init").and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
        let max = data(f, "max").and_then(|m| m.parse::<f64>().ok()).filter(|m| *m != 0.0 && !m.is_nan()).unwrap_or(8.0) as usize;
        let st = Rc::new(RefCell::new(FieldState { el: f.clone(), list, max, busy: 0 }));
        FIELDS.with(|m| m.borrow_mut().insert(id, st.clone()));
        draw_field(&st.borrow());
        if let Some(add) = qi(f, "[data-img-add]") {
            let st2 = st.clone();
            scope.on(&add, "click", move |_| {
                let st3 = st2.clone();
                wasm_bindgen_futures::spawn_local(async move {
                    let multiple = st3.borrow().max > 1;
                    let files = pick_image_files(multiple).await;
                    if !files.is_empty() {
                        add_to(st3, files);
                    }
                });
            });
        }
        let st2 = st.clone();
        scope.on(f, "click", move |e: Event| {
            if let Some(rm) = closest(&e, "[data-img-rm]") {
                let i: usize = data_s(&rm, "img-rm").parse().unwrap_or(0);
                {
                    let mut s = st2.borrow_mut();
                    if i < s.list.len() {
                        s.list.remove(i);
                    }
                }
                draw_field(&st2.borrow());
                let el = st2.borrow().el.clone();
                dom::dispatch(&el, "change");
                return;
            }
            if let Some(v) = closest(&e, "[data-img-local]") {
                let ids: Vec<String> = st2.borrow().list.iter().map(|x| x.s("id").to_string()).collect();
                let want = data_s(&v, "img-view");
                let i = ids.iter().position(|x| *x == want).unwrap_or(0);
                open_viewer(ids, i);
            }
        });
        states.push(st);
    }
    if all.is_empty() {
        return;
    }
    let first = states[0].clone();
    on_image_paste(
        scope,
        root,
        Rc::new(move |files, target| {
            let f = target
                .and_then(|t| dom::el_closest(&t, "[data-img-scope]"))
                .and_then(|s| qi(&s, "[data-img-field]"))
                .and_then(|f| field_state(&f))
                .unwrap_or_else(|| first.clone());
            add_to(f, files);
        }),
    );
}

/// The pictures currently in field `name`.
pub fn read_images(root: &Element, name: &str) -> Value {
    let f = qi(root, &format!("[data-img-field=\"{name}\"]"));
    match f.and_then(|f| field_state(&f)) {
        Some(st) => Value::Array(st.borrow().list.clone()),
        None => Value::Array(vec![]),
    }
}
/// True while a picture is still being saved.
pub fn images_busy(root: &Element) -> bool {
    qa(root, "[data-img-field]").iter().any(|f| field_state(f).is_some_and(|s| s.borrow().busy > 0))
}
