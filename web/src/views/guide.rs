//! A ready-made folder's guide (Japanese, Spanish and Chinese have one; CompTIA A+ and Exercise have
//! several readings, `guides` in the library file): written for Cadence, with links to fuller guides
//! elsewhere. Links open in your browser. The Chinese guide has a pinyin converter in it; the A+ and
//! Exercise readings have pictures (files in the library folder) and animated diagrams (inline SVG).

use crate::dom::{self, qi, Scope};
use crate::jv::J;
use crate::util::{esc, icon};
use serde_json::Value;
use web_sys::Element;

/// Draw the guide of library `name` into `container`; `back` returns to the folder.
pub fn render(sc: &Scope, container: &Element, name: &str, back: impl Fn() + 'static) {
    container.set_inner_html(r#"<div class="page fc-page guide-page"><p class="muted pad">Loading the guide…</p></div>"#);
    let (container, name) = (container.clone(), name.to_string());
    let sc = sc.clone();
    let back = std::rc::Rc::new(back);
    wasm_bindgen_futures::spawn_local(async move {
        // "aplus:core1-networking" is one of a library's several guides; a bare name is its one guide.
        let (lib_name, key) = name.split_once(':').unwrap_or((name.as_str(), ""));
        let missing = r#"<div class="page fc-page guide-page"><p class="muted pad">This guide isn’t in this copy of Cadence.</p></div>"#;
        let Some(lib) = crate::library::index(lib_name).await else {
            container.set_inner_html(missing);
            return;
        };
        let g = if key.is_empty() { lib.g("guide").clone() } else { lib.arr("guides").iter().find(|g| g.s("key") == key).cloned().unwrap_or(Value::Null) };
        if !container.is_connected() {
            return;
        }
        if !g.is_object() {
            container.set_inner_html(missing);
            return;
        }
        container.set_inner_html(&page_html(&g));
        let Some(page) = qi(&container, ".guide-page") else { return };
        if let Some(tool) = qi(&page, "[data-pinyin-tool]") {
            pinyin_tool(&sc, &tool);
        }
        let back2 = back.clone();
        sc.on(&page, "click", move |e| {
            if dom::closest(&e, "[data-back]").is_some() {
                back2();
                return;
            }
            if let Some(a) = dom::closest(&e, "[data-toc]") {
                e.prevent_default();
                if let Some(t) = dom::by_id(&format!("g-{}", dom::data_s(&a, "toc"))) {
                    t.scroll_into_view();
                }
            }
        });
    });
}

/// The heading over a guide's links ("More guides" unless the guide names it).
fn links_title(g: &Value) -> String {
    if g.s("linksTitle").is_empty() { "More guides".into() } else { g.s("linksTitle").to_string() }
}

fn page_html(g: &Value) -> String {
    let sections = g.arr("sections");
    let toc: String = sections.iter().map(|s| format!(r##"<li><a href="#" data-toc="{}">{}</a></li>"##, esc(s.s("id")), esc(s.s("title")))).collect::<String>()
        + &if g.arr("links").is_empty() { String::new() } else { format!(r##"<li><a href="#" data-toc="more">{}</a></li>"##, esc(&links_title(g))) };
    let body: String = sections.iter().map(|s| format!(r#"<section class="guide-sec" id="g-{}"><h2>{}</h2>{}</section>"#, esc(s.s("id")), esc(s.s("title")), s.s("html"))).collect();
    let links: String = g
        .arr("links")
        .iter()
        .map(|l| {
            format!(
                r#"<li><a href="{}" data-ext>{}</a> <span class="muted">· {}</span><p>{}</p></li>"#,
                esc(l.s("url")),
                esc(l.s("title")),
                esc(l.s("by")),
                esc(l.s("about"))
            )
        })
        .collect();
    format!(
        r#"<div class="page fc-page guide-page">
  <header class="toolbar">
    <div class="tb-left"><button class="icon-btn" data-back aria-label="Back to the folder" title="Back">{}</button><div><h1>{}</h1><p class="sub">{}</p></div></div>
  </header>
  <div class="guide">
    <nav class="card guide-toc" aria-label="Contents"><h3>Contents</h3><ol>{toc}</ol></nav>
    <article class="card guide-body">{}{body}{}</article>
  </div>
</div>"#,
        icon("back", 18),
        esc(g.s("title")),
        esc(g.s("subtitle")),
        if g.s("intro").is_empty() { String::new() } else { format!(r#"<div class="guide-intro">{}</div>"#, g.s("intro")) },
        if links.is_empty() {
            String::new()
        } else {
            format!(
                r#"<section class="guide-sec" id="g-more"><h2>{}</h2><p>{}</p><ul class="guide-links">{links}</ul></section>"#,
                esc(&links_title(g)),
                if g.s("linksIntro").is_empty() { "Fuller guides by other people, all free to read. They open in your browser." } else { g.s("linksIntro") }
            )
        }
    )
}

/// The pinyin converter: type or paste Chinese to see its pinyin (above the characters and as a
/// line to copy), or type pinyin with tone numbers ("ni3 hao3") to get the tone marks.
fn pinyin_tool(sc: &Scope, tool: &Element) {
    tool.set_inner_html(&format!(
        r#"<textarea data-py-in rows="2" lang="zh" placeholder="Paste or type Chinese here (你好), or pinyin with tone numbers (ni3 hao3)" aria-label="Chinese or pinyin to convert"></textarea>
<div class="py-out" data-py-ruby aria-live="polite"></div>
<div class="py-line" data-py-line></div>
<div class="py-actions"><button type="button" class="btn sm" data-py-copy disabled>{}Copy pinyin</button><button type="button" class="btn sm ghost" data-py-say disabled>{}Listen</button><small class="muted" data-py-status></small></div>"#,
        icon("note", 14),
        icon("speaker", 14)
    ));
    let Some(inp) = qi(tool, "[data-py-in]") else { return };
    let t = tool.clone();
    let update = std::rc::Rc::new(move || {
        let Some(inp) = qi(&t, "[data-py-in]") else { return };
        let text = dom::val(&inp);
        let (ruby, line) = if crate::zh::has_han(&text) {
            match crate::zh::convert(&text) {
                Some((syl, py)) => {
                    let mut k = 0;
                    let r: String = text
                        .chars()
                        .map(|c| {
                            if crate::zh::is_han(c) {
                                let s = syl.get(k).cloned().unwrap_or_default();
                                k += 1;
                                format!("<ruby>{}<rt>{}</rt></ruby>", esc(&c.to_string()), esc(&s))
                            } else if c == '\n' {
                                "<br>".to_string()
                            } else {
                                esc(&c.to_string())
                            }
                        })
                        .collect();
                    (format!(r#"<span lang="zh">{r}</span>"#), py)
                }
                None => (String::new(), String::new()),
            }
        } else {
            (String::new(), crate::zh::numbers_to_marks(&text))
        };
        if let Some(o) = qi(&t, "[data-py-ruby]") {
            o.set_inner_html(&ruby);
        }
        if let Some(o) = qi(&t, "[data-py-line]") {
            o.set_text_content(Some(&line));
        }
        if let Some(b) = qi(&t, "[data-py-copy]") {
            set_disabled(&b, line.trim().is_empty());
        }
        if let Some(b) = qi(&t, "[data-py-say]") {
            set_disabled(&b, !crate::zh::has_han(&text));
            let _ = b.set_attribute("data-speak", text.trim());
            let _ = b.set_attribute("data-speak-lang", "zh");
        }
    });
    {
        let u = update.clone();
        sc.on(&inp, "input", move |_| u());
    }
    {
        let t = tool.clone();
        sc.on(tool, "click", move |e| {
            if dom::closest(&e, "[data-py-copy]").is_some() {
                let line = qi(&t, "[data-py-line]").and_then(|l| l.text_content()).unwrap_or_default();
                copy_text(&line);
                crate::ui::toast("Pinyin copied");
            }
        });
    }
    if let Some(st) = qi(tool, "[data-py-status]") {
        st.set_text_content(Some("Loading the dictionary…"));
    }
    let (t, u) = (tool.clone(), update.clone());
    crate::zh::when_loaded(move || {
        if let Some(st) = qi(&t, "[data-py-status]") {
            st.set_text_content(Some(""));
        }
        u();
    });
}

fn set_disabled(b: &Element, off: bool) {
    if off {
        let _ = b.set_attribute("disabled", "");
    } else {
        let _ = b.remove_attribute("disabled");
    }
}
/// Put text on the clipboard.
fn copy_text(text: &str) {
    use wasm_bindgen::JsCast;
    let Ok(nav) = js_sys::Reflect::get(&dom::win(), &"navigator".into()) else { return };
    let Ok(cb) = js_sys::Reflect::get(&nav, &"clipboard".into()) else { return };
    if let Some(f) = js_sys::Reflect::get(&cb, &"writeText".into()).ok().and_then(|f| f.dyn_into::<js_sys::Function>().ok()) {
        let _ = f.call1(&cb, &text.into());
    }
}
