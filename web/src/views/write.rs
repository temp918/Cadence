//! A writing pad for Japanese and Chinese: write a word character by character and each stroke is
//! checked against the real one (Japanese from KanjiVG, ui/renderer/library/strokes.json; Chinese
//! from Make Me a Hanzi, strokes-zh.json, in the same 109-unit box).
//!
//! The check is plain geometry, no AI model: each stroke you draw is resampled and compared with the
//! expected stroke's shape and position, in order and direction. A stroke that's close enough snaps
//! to its clean shape; one drawn backwards, out of order or off target is pointed out. After three
//! misses on one stroke the pad shows it. With checking turned off (Settings → Study) you write
//! freely and compare with the model yourself.

use crate::dom;
use crate::js;
use crate::util::{esc, icon};
use serde_json::Value;
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::rc::Rc;
use wasm_bindgen::JsCast;
use web_sys::{CanvasRenderingContext2d, Element, HtmlCanvasElement};

const BOX: f64 = 109.0;
const SAMPLES: usize = 32;

type Pt = (f64, f64);

type Strokes = Rc<HashMap<String, Vec<String>>>;

thread_local! {
    /// Each language's strokes as SVG paths, per character (loaded once).
    static STROKES: RefCell<HashMap<&'static str, Strokes>> = RefCell::new(HashMap::new());
    /// Sampled strokes per language and character.
    static SAMPLED: RefCell<HashMap<(&'static str, char), Rc<Vec<Vec<Pt>>>>> = RefCell::new(HashMap::new());
    static PADS: RefCell<Vec<Rc<RefCell<Pad>>>> = const { RefCell::new(Vec::new()) };
    /// The language of the pad on screen ("ja" or "zh"): whose strokes it draws.
    static ACTIVE: Cell<&'static str> = const { Cell::new("ja") };
}

fn lang_of(lang: &str) -> &'static str {
    if lang == "zh" {
        "zh"
    } else {
        "ja"
    }
}

/// Load a language's stroke data (2 to 4 MB, once).
pub async fn load_for(lang: &str) -> Option<Strokes> {
    let lang = lang_of(lang);
    if let Some(s) = loaded_for(lang) {
        return Some(s);
    }
    let text = js::fetch_text(if lang == "zh" { "library/strokes-zh.json" } else { "library/strokes.json" }).await?;
    let map: HashMap<String, Vec<String>> = serde_json::from_str(&text).ok()?;
    let rc = Rc::new(map);
    STROKES.with(|s| s.borrow_mut().insert(lang, rc.clone()));
    Some(rc)
}
/// Load the stroke data of the pad on screen.
pub async fn load() -> Option<Strokes> {
    load_for(ACTIVE.with(|a| a.get())).await
}
fn loaded_for(lang: &str) -> Option<Strokes> {
    STROKES.with(|s| s.borrow().get(lang_of(lang)).cloned())
}
fn loaded() -> Option<Strokes> {
    loaded_for(ACTIVE.with(|a| a.get()))
}

/// Whether every character of Japanese `text` can be written on the pad.
pub fn writable(text: &str) -> bool {
    writable_in("ja", text)
}
/// Whether every character of `text` can be written on the pad: kana and kanji for Japanese,
/// hanzi for Chinese, each with stroke data. Before the data is loaded, any short text counts.
pub fn writable_in(lang: &str, text: &str) -> bool {
    let t = text.trim();
    let n = t.chars().count();
    let ok = |c: char| if lang == "zh" { crate::zh::is_han(c) } else { crate::ja::is_kana(c) || crate::ja::is_kanji(c) };
    if n == 0 || n > 8 || !t.chars().all(ok) {
        return false;
    }
    match loaded_for(lang) {
        Some(m) => t.chars().all(|c| m.contains_key(&c.to_string())),
        None => true,
    }
}

fn strokes_of(c: char) -> Option<Rc<Vec<Vec<Pt>>>> {
    let lang = ACTIVE.with(|a| a.get());
    if let Some(s) = SAMPLED.with(|m| m.borrow().get(&(lang, c)).cloned()) {
        return Some(s);
    }
    let paths = loaded()?.get(&c.to_string())?.clone();
    let s: Vec<Vec<Pt>> = paths.iter().map(|d| resample(&flatten(d), SAMPLES)).collect();
    let rc = Rc::new(s);
    SAMPLED.with(|m| m.borrow_mut().insert((lang, c), rc.clone()));
    Some(rc)
}
/// The detailed outline of a stroke for drawing (more points than for matching).
fn fine(c: char, i: usize) -> Vec<Pt> {
    loaded().and_then(|m| m.get(&c.to_string()).and_then(|p| p.get(i).cloned())).map(|d| flatten(&d)).unwrap_or_default()
}

// ---------------------------------------------------------------- geometry

/// An SVG path (M, C, S, L, H, V, Z, absolute or relative) as a polyline.
pub fn flatten(d: &str) -> Vec<Pt> {
    let mut toks: Vec<String> = vec![];
    let mut cur = String::new();
    for ch in d.chars() {
        if ch.is_ascii_alphabetic() && ch != 'e' && ch != 'E' {
            if !cur.is_empty() {
                toks.push(std::mem::take(&mut cur));
            }
            toks.push(ch.to_string());
        } else if ch == ',' || ch.is_whitespace() {
            if !cur.is_empty() {
                toks.push(std::mem::take(&mut cur));
            }
        } else if ch == '-' && !cur.is_empty() && !cur.ends_with('e') && !cur.ends_with('E') {
            toks.push(std::mem::take(&mut cur));
            cur.push(ch);
        } else if ch == '.' && cur.contains('.') {
            toks.push(std::mem::take(&mut cur));
            cur.push(ch);
        } else {
            cur.push(ch);
        }
    }
    if !cur.is_empty() {
        toks.push(cur);
    }
    let mut out: Vec<Pt> = vec![];
    let (mut x, mut y) = (0.0, 0.0);
    let (mut sx, mut sy) = (0.0, 0.0);
    let mut last_c2: Option<Pt> = None;
    let mut cmd = 'M';
    let mut i = 0;
    let num = |i: &mut usize| -> Option<f64> {
        let v = toks.get(*i)?.parse::<f64>().ok()?;
        *i += 1;
        Some(v)
    };
    let cubic = |out: &mut Vec<Pt>, p0: Pt, p1: Pt, p2: Pt, p3: Pt| {
        for k in 1..=10 {
            let t = k as f64 / 10.0;
            let u = 1.0 - t;
            out.push((
                u * u * u * p0.0 + 3.0 * u * u * t * p1.0 + 3.0 * u * t * t * p2.0 + t * t * t * p3.0,
                u * u * u * p0.1 + 3.0 * u * u * t * p1.1 + 3.0 * u * t * t * p2.1 + t * t * t * p3.1,
            ));
        }
    };
    while i < toks.len() {
        if let Some(c) = toks[i].chars().next().filter(|c| c.is_ascii_alphabetic()) {
            cmd = c;
            i += 1;
            if c == 'Z' || c == 'z' {
                x = sx;
                y = sy;
                out.push((x, y));
                continue;
            }
        }
        let rel = cmd.is_ascii_lowercase();
        let (ox, oy) = if rel { (x, y) } else { (0.0, 0.0) };
        match cmd.to_ascii_uppercase() {
            'M' => {
                let (Some(a), Some(b)) = (num(&mut i), num(&mut i)) else { break };
                x = ox + a;
                y = oy + b;
                sx = x;
                sy = y;
                out.push((x, y));
                last_c2 = None;
                cmd = if rel { 'l' } else { 'L' };
            }
            'L' => {
                let (Some(a), Some(b)) = (num(&mut i), num(&mut i)) else { break };
                x = ox + a;
                y = oy + b;
                out.push((x, y));
                last_c2 = None;
            }
            'H' => {
                let Some(a) = num(&mut i) else { break };
                x = ox + a;
                out.push((x, y));
                last_c2 = None;
            }
            'V' => {
                let Some(b) = num(&mut i) else { break };
                y = (if rel { y } else { 0.0 }) + b;
                out.push((x, y));
                last_c2 = None;
            }
            'C' => {
                let v: Vec<f64> = (0..6).filter_map(|_| num(&mut i)).collect();
                if v.len() < 6 {
                    break;
                }
                let p1 = (ox + v[0], oy + v[1]);
                let p2 = (ox + v[2], oy + v[3]);
                let p3 = (ox + v[4], oy + v[5]);
                cubic(&mut out, (x, y), p1, p2, p3);
                last_c2 = Some(p2);
                x = p3.0;
                y = p3.1;
            }
            'S' => {
                let v: Vec<f64> = (0..4).filter_map(|_| num(&mut i)).collect();
                if v.len() < 4 {
                    break;
                }
                let p1 = match last_c2 {
                    Some((cx, cy)) => (2.0 * x - cx, 2.0 * y - cy),
                    None => (x, y),
                };
                let p2 = (ox + v[0], oy + v[1]);
                let p3 = (ox + v[2], oy + v[3]);
                cubic(&mut out, (x, y), p1, p2, p3);
                last_c2 = Some(p2);
                x = p3.0;
                y = p3.1;
            }
            _ => {
                i += 1;
            }
        }
    }
    out
}

fn dist(a: Pt, b: Pt) -> f64 {
    ((a.0 - b.0).powi(2) + (a.1 - b.1).powi(2)).sqrt()
}
fn length(p: &[Pt]) -> f64 {
    p.windows(2).map(|w| dist(w[0], w[1])).sum()
}
/// `n` points evenly spaced along a polyline.
pub fn resample(p: &[Pt], n: usize) -> Vec<Pt> {
    if p.is_empty() {
        return vec![];
    }
    let total = length(p);
    if total < 1e-6 {
        return vec![p[0]; n];
    }
    let step = total / (n - 1) as f64;
    let mut out = vec![p[0]];
    let mut acc = 0.0;
    let mut prev = p[0];
    let mut i = 1;
    while out.len() < n - 1 && i < p.len() {
        let d = dist(prev, p[i]);
        if acc + d >= step {
            let t = (step - acc) / d;
            let q = (prev.0 + (p[i].0 - prev.0) * t, prev.1 + (p[i].1 - prev.1) * t);
            out.push(q);
            prev = q;
            acc = 0.0;
        } else {
            acc += d;
            prev = p[i];
            i += 1;
        }
    }
    while out.len() < n {
        out.push(*p.last().unwrap());
    }
    out
}
fn avg_dist(a: &[Pt], b: &[Pt]) -> f64 {
    a.iter().zip(b).map(|(x, y)| dist(*x, *y)).sum::<f64>() / a.len().max(1) as f64
}

#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Verdict {
    Ok,
    Backwards,
    /// Matches a later stroke: written out of order.
    Order(usize),
    Off,
}
/// How a drawn stroke (in 109-unit box coordinates) compares with stroke `k` of a character.
pub fn judge(drawn: &[Pt], strokes: &[Vec<Pt>], k: usize, offset: Pt) -> Verdict {
    if drawn.len() < 2 || k >= strokes.len() {
        return Verdict::Off;
    }
    let mine: Vec<Pt> = resample(&drawn.iter().map(|p| (p.0 - offset.0, p.1 - offset.1)).collect::<Vec<_>>(), SAMPLES);
    let rev: Vec<Pt> = mine.iter().rev().copied().collect();
    let fits = |exp: &[Pt], pts: &[Pt]| {
        let el = length(exp);
        let tol = 12.0 + 0.14 * el;
        // Lengths along a coarse outline of each stroke, so a shaky hand's wobble doesn't count as
        // extra length (it can more than double a short stroke's measured length).
        let ratio = length(&resample(pts, 8)) / length(&resample(exp, 8)).max(4.0);
        avg_dist(exp, pts) <= tol && dist(exp[0], pts[0]) <= tol * 1.6 && dist(exp[exp.len() - 1], pts[pts.len() - 1]) <= tol * 1.6 && (0.3..=3.0).contains(&ratio)
    };
    let exp = &strokes[k];
    if fits(exp, &mine) {
        return Verdict::Ok;
    }
    if fits(exp, &rev) {
        return Verdict::Backwards;
    }
    for (j, s) in strokes.iter().enumerate().skip(k + 1) {
        if fits(s, &mine) {
            return Verdict::Order(j);
        }
    }
    Verdict::Off
}

// ---------------------------------------------------------------- the pad

/// How the pad starts and what it reports.
pub struct Opts {
    /// Show the character faintly to trace over.
    pub outline: bool,
    /// Check strokes (Settings → Study); without it you write and compare with the model.
    pub check: bool,
    /// Keep the characters out of the boxes above the pad until each is written (a Learn question).
    pub hide: bool,
    /// Writing from memory: no outline, stroke-order or hint buttons (Learn's last level).
    pub bare: bool,
    /// "ja" or "zh": whose strokes to check against.
    pub lang: &'static str,
}
/// The result of writing a whole word: right (by the check or by you) and how many slips.
#[derive(Clone, Copy, Debug)]
pub struct Done {
    pub ok: bool,
    pub misses: u32,
}

struct Pad {
    root: Element,
    canvas: HtmlCanvasElement,
    chars: Vec<char>,
    ci: usize,
    /// Strokes finished on the current character.
    k: usize,
    ink: Vec<Pt>,
    drawing: bool,
    /// Your own strokes, when checking is off.
    free: Vec<Vec<Pt>>,
    misses_here: u32,
    misses: u32,
    helped: u32,
    /// Strokes filled in for you on the current character (after three misses).
    shown: Vec<usize>,
    offset: Pt,
    outline: bool,
    check: bool,
    hide: bool,
    hint: Option<usize>,
    finished: bool,
    revealed: bool,
    on_done: Option<Box<dyn Fn(Done)>>,
    /// Stroke-order animation: (stroke, progress 0..1).
    anim: Option<(usize, f64)>,
}

pub fn pad_html(text: &str, opts: &Opts) -> String {
    let chips: String = text.chars().enumerate().map(|(i, c)| format!(r#"<span class="wpad-chip{}" data-w-chip="{i}">{}</span>"#, if i == 0 { " now" } else { "" }, if opts.hide { String::new() } else { esc(&c.to_string()) })).collect();
    format!(
        r#"<div class="wpad" data-wpad lang="{}">
  <div class="wpad-chips">{chips}</div>
  <div class="wpad-box"><canvas class="wpad-canvas" aria-label="Writing pad: draw the character with your mouse, pen or finger"></canvas></div>
  <div class="wpad-msg" data-w-msg aria-live="polite">{}</div>
  <div class="wpad-tools">
    {}
    {}
    <button type="button" class="btn sm ghost" data-w-undo>{}Undo</button>
    <button type="button" class="btn sm ghost" data-w-clear>{}Start over</button>
  </div>
</div>"#,
        if opts.lang == "zh" { "zh" } else { "ja" },
        if opts.check { "Write the first stroke." } else { "Write it, then compare." },
        if opts.check {
            if opts.bare { String::new() } else { format!(r#"<button type="button" class="btn sm ghost" data-w-hint>{}Hint</button>"#, icon("info", 14)) }
        } else {
            format!(r#"<button type="button" class="btn sm" data-w-reveal>{}Compare</button>"#, icon("eye", 14))
        },
        if opts.bare {
            String::new()
        } else {
            format!(
                r#"<button type="button" class="btn sm ghost" data-w-outline aria-pressed="{}">{}Outline</button>
    <button type="button" class="btn sm ghost" data-w-anim>{}Stroke order</button>"#,
                opts.outline,
                icon("eye", 14),
                icon("play", 14)
            )
        },
        icon("undo", 14),
        icon("restart", 14)
    )
}

/// Bring a pad built with `pad_html` to life. `on_done` gets the result once the word is written
/// (or, with checking off, once you say how it went).
pub fn mount(root: &Element, text: &str, opts: Opts, on_done: impl Fn(Done) + 'static) {
    let Some(canvas) = dom::qi(root, ".wpad-canvas").and_then(|c| c.dyn_into::<HtmlCanvasElement>().ok()) else { return };
    ACTIVE.with(|a| a.set(lang_of(opts.lang)));
    let pad = Rc::new(RefCell::new(Pad {
        root: root.clone(),
        canvas: canvas.clone(),
        chars: text.trim().chars().collect(),
        ci: 0,
        k: 0,
        ink: vec![],
        drawing: false,
        free: vec![],
        misses_here: 0,
        misses: 0,
        helped: 0,
        shown: vec![],
        offset: (0.0, 0.0),
        outline: opts.outline,
        check: opts.check,
        hide: opts.hide,
        hint: None,
        finished: false,
        revealed: false,
        on_done: Some(Box::new(on_done)),
        anim: None,
    }));
    PADS.with(|p| {
        let mut p = p.borrow_mut();
        p.retain(|x| x.borrow().root.is_connected());
        p.push(pad.clone());
    });
    // Size the canvas for the screen's pixel density.
    let size = dom::offset_w(&canvas).max(200.0);
    let dpr = dom::win().device_pixel_ratio().max(1.0);
    canvas.set_width((size * dpr) as u32);
    canvas.set_height((size * dpr) as u32);
    let to_box = {
        let canvas = canvas.clone();
        move |e: &web_sys::PointerEvent| -> Pt {
            let r = canvas.get_bounding_client_rect();
            ((e.client_x() as f64 - r.left()) / r.width() * BOX, (e.client_y() as f64 - r.top()) / r.height() * BOX)
        }
    };
    {
        let (p, to_box) = (pad.clone(), to_box.clone());
        dom::on_forever(&canvas, "pointerdown", false, move |e| {
            let Ok(pe) = e.dyn_into::<web_sys::PointerEvent>() else { return };
            let mut pd = p.borrow_mut();
            if pd.finished || pd.anim.is_some() {
                return;
            }
            pe.prevent_default();
            let _ = pd.canvas.set_pointer_capture(pe.pointer_id());
            pd.drawing = true;
            pd.ink = vec![to_box(&pe)];
            pd.hint = None;
            drop(pd);
            draw(&p);
        });
    }
    {
        let (p, to_box) = (pad.clone(), to_box.clone());
        dom::on_forever(&canvas, "pointermove", false, move |e| {
            let Ok(pe) = e.dyn_into::<web_sys::PointerEvent>() else { return };
            let mut pd = p.borrow_mut();
            if !pd.drawing {
                return;
            }
            let pt = to_box(&pe);
            if pd.ink.last().is_none_or(|l| dist(*l, pt) > 0.6) {
                pd.ink.push(pt);
            }
            drop(pd);
            draw(&p);
        });
    }
    for kind in ["pointerup", "pointercancel"] {
        let p = pad.clone();
        dom::on_forever(&canvas, kind, false, move |_| {
            let was = std::mem::replace(&mut p.borrow_mut().drawing, false);
            if was {
                stroke_done(&p);
            }
        });
    }
    {
        let p = pad.clone();
        dom::on_forever(root, "click", false, move |e| {
            if dom::closest(&e, "[data-w-hint]").is_some() {
                let k = p.borrow().k;
                p.borrow_mut().hint = Some(k);
                p.borrow_mut().misses_here += 1;
                draw(&p);
            } else if let Some(b) = dom::closest(&e, "[data-w-outline]") {
                let on = !p.borrow().outline;
                p.borrow_mut().outline = on;
                let _ = b.set_attribute("aria-pressed", if on { "true" } else { "false" });
                draw(&p);
            } else if dom::closest(&e, "[data-w-anim]").is_some() {
                animate(&p);
            } else if dom::closest(&e, "[data-w-undo]").is_some() {
                undo(&p);
            } else if dom::closest(&e, "[data-w-clear]").is_some() {
                restart_char(&p);
            } else if dom::closest(&e, "[data-w-reveal]").is_some() {
                p.borrow_mut().revealed = true;
                set_msg(&p, "How did it go?");
                show_self_grade(&p);
                draw(&p);
            } else if let Some(b) = dom::closest(&e, "[data-w-self]") {
                let ok = dom::data_s(&b, "w-self") == "yes";
                finish(&p, ok);
            } else if dom::closest(&e, "[data-w-next]").is_some() {
                next_char(&p);
            }
        });
    }
    wasm_bindgen_futures::spawn_local({
        let p = pad.clone();
        async move {
            if load().await.is_none() {
                set_msg(&p, "The stroke data couldn’t be loaded, so this can’t be checked. Write it and judge it yourself.");
                p.borrow_mut().check = false;
            }
            draw(&p);
        }
    });
}

fn set_msg(p: &Rc<RefCell<Pad>>, m: &str) {
    if let Some(el) = dom::qi(&p.borrow().root, "[data-w-msg]") {
        el.set_inner_html(m);
    }
}
fn chips(p: &Rc<RefCell<Pad>>) {
    let pd = p.borrow();
    for el in dom::qa(&pd.root, "[data-w-chip]") {
        let i = js::plus(&dom::data_s(&el, "w-chip")) as usize;
        dom::toggle(&el, "now", i == pd.ci && !pd.finished);
        let done = i < pd.ci || pd.finished;
        dom::toggle(&el, "done", done);
        if pd.hide && done && el.text_content().unwrap_or_default().is_empty() {
            el.set_text_content(pd.chars.get(i).map(|c| c.to_string()).as_deref());
        }
    }
}

fn current(pd: &Pad) -> Option<(char, Rc<Vec<Vec<Pt>>>)> {
    let c = *pd.chars.get(pd.ci)?;
    Some((c, strokes_of(c)?))
}

fn stroke_done(p: &Rc<RefCell<Pad>>) {
    let (check, ink) = {
        let pd = p.borrow();
        (pd.check, pd.ink.clone())
    };
    if length(&ink) < 1.5 {
        // A tap: treat as a dot only if it's long enough to see.
        p.borrow_mut().ink.clear();
        draw(p);
        return;
    }
    if !check {
        let mut pd = p.borrow_mut();
        pd.free.push(ink);
        pd.ink.clear();
        drop(pd);
        draw(p);
        return;
    }
    let Some((_, strokes)) = current(&p.borrow()) else { return };
    let (k, offset) = {
        let pd = p.borrow();
        (pd.k, pd.offset)
    };
    let v = judge(&ink, &strokes, k, offset);
    let total = strokes.len();
    {
        let mut pd = p.borrow_mut();
        pd.ink.clear();
        match v {
            Verdict::Ok => {
                // Learn where you write, so a word written a little off-centre still checks out.
                let mine = resample(&ink, SAMPLES);
                let exp = &strokes[k];
                let dx = mine.iter().zip(exp).map(|(a, b)| a.0 - b.0).sum::<f64>() / SAMPLES as f64;
                let dy = mine.iter().zip(exp).map(|(a, b)| a.1 - b.1).sum::<f64>() / SAMPLES as f64;
                pd.offset = ((pd.offset.0 * 0.5 + dx * 0.5).clamp(-18.0, 18.0), (pd.offset.1 * 0.5 + dy * 0.5).clamp(-18.0, 18.0));
                pd.k += 1;
                pd.misses_here = 0;
                pd.hint = None;
            }
            _ => {
                pd.misses_here += 1;
                pd.misses += 1;
                if pd.misses_here >= 3 {
                    // Show it and move on: this stroke counts as needing help.
                    pd.shown.push(k);
                    pd.helped += 1;
                    pd.k += 1;
                    pd.misses_here = 0;
                    pd.hint = None;
                } else {
                    pd.hint = if pd.misses_here >= 2 { Some(k) } else { None };
                }
            }
        }
    }
    let (k_now, shown_now) = {
        let pd = p.borrow();
        (pd.k, pd.shown.contains(&k))
    };
    let msg = match v {
        Verdict::Ok if k_now >= total => String::new(),
        Verdict::Ok => format!("Stroke {} of {total}.", k_now + 1),
        _ if shown_now => format!("That stroke goes like this (shown in red). Stroke {} of {total}.", (k_now + 1).min(total)),
        Verdict::Backwards => "That stroke goes the other way: start from the other end.".into(),
        Verdict::Order(j) => format!("That’s stroke {}. Stroke {} comes first.", j + 1, k + 1),
        Verdict::Off => format!("Not quite. Try stroke {} again{}.", k + 1, if p.borrow().misses_here >= 2 { " (it’s shown in blue)" } else { "" }),
    };
    if k_now >= total {
        char_done(p);
    } else {
        set_msg(p, &msg);
    }
    draw(p);
}

fn char_done(p: &Rc<RefCell<Pad>>) {
    let last = {
        let pd = p.borrow();
        pd.ci + 1 >= pd.chars.len()
    };
    if last {
        let ok = {
            let pd = p.borrow();
            pd.helped == 0 && pd.misses <= 2 + pd.chars.len() as u32
        };
        finish(p, ok);
    } else {
        let c = p.borrow().chars[p.borrow().ci];
        set_msg(p, &format!(r#"{} written. <button type="button" class="link" data-w-next>Next character</button>"#, esc(&c.to_string())));
        // Move on by itself after a moment, so writing a word flows.
        let p2 = p.clone();
        let ci = p.borrow().ci;
        dom::later(700.0, move || {
            if p2.borrow().ci == ci && !p2.borrow().finished {
                next_char(&p2);
            }
        });
    }
}
fn next_char(p: &Rc<RefCell<Pad>>) {
    {
        let mut pd = p.borrow_mut();
        if pd.ci + 1 >= pd.chars.len() {
            return;
        }
        pd.ci += 1;
        pd.k = 0;
        pd.shown.clear();
        pd.free.clear();
        pd.misses_here = 0;
        pd.hint = None;
        pd.revealed = false;
    }
    let check = p.borrow().check;
    set_msg(p, if check { "Write the first stroke." } else { "Write it, then compare." });
    chips(p);
    draw(p);
}
fn finish(p: &Rc<RefCell<Pad>>, ok: bool) {
    let done = {
        let mut pd = p.borrow_mut();
        if pd.finished {
            return;
        }
        pd.finished = true;
        pd.revealed = true;
        Done { ok, misses: pd.misses + pd.helped }
    };
    let check = p.borrow().check;
    let msg = if !check {
        if ok { "Marked right." } else { "Marked as not yet." }
    } else if ok {
        if done.misses == 0 { "Perfect: every stroke right." } else { "Well written." }
    } else {
        "Some strokes needed help. Keep practising this one."
    };
    set_msg(p, &format!(r#"<b class="{}">{}</b>"#, if ok { "w-ok" } else { "w-miss" }, msg));
    if let Some(el) = dom::qi(&p.borrow().root, ".wpad-tools") {
        dom::set_hidden(&el, true);
    }
    chips(p);
    draw(p);
    let cb = p.borrow_mut().on_done.take();
    if let Some(cb) = cb {
        cb(done);
    }
}
fn show_self_grade(p: &Rc<RefCell<Pad>>) {
    let c = p.borrow().chars.get(p.borrow().ci).copied();
    let more = p.borrow().ci + 1 < p.borrow().chars.len();
    let html = if more {
        format!(r#"Compare with {}. <button type="button" class="link" data-w-next>Next character</button>"#, esc(&c.map(|c| c.to_string()).unwrap_or_default()))
    } else {
        r#"How did it go? <button type="button" class="btn sm" data-w-self="yes">I wrote it right</button> <button type="button" class="btn sm ghost" data-w-self="no">Not yet</button>"#.to_string()
    };
    set_msg(p, &html);
}
fn undo(p: &Rc<RefCell<Pad>>) {
    {
        let mut pd = p.borrow_mut();
        if pd.finished {
            return;
        }
        if !pd.check {
            pd.free.pop();
        } else if pd.k > 0 {
            pd.k -= 1;
            let k = pd.k;
            pd.shown.retain(|x| *x != k);
        }
        pd.hint = None;
    }
    draw(p);
}
fn restart_char(p: &Rc<RefCell<Pad>>) {
    {
        let mut pd = p.borrow_mut();
        if pd.finished {
            return;
        }
        pd.k = 0;
        pd.shown.clear();
        pd.free.clear();
        pd.hint = None;
        pd.revealed = false;
    }
    let check = p.borrow().check;
    set_msg(p, if check { "Write the first stroke." } else { "Write it, then compare." });
    draw(p);
}

fn animate(p: &Rc<RefCell<Pad>>) {
    if p.borrow().anim.is_some() || current(&p.borrow()).is_none() {
        return;
    }
    p.borrow_mut().anim = Some((0, 0.0));
    fn step(p: Rc<RefCell<Pad>>) {
        let total = current(&p.borrow()).map(|(_, s)| s.len()).unwrap_or(0);
        let next = {
            let mut pd = p.borrow_mut();
            match pd.anim {
                Some((i, t)) => {
                    let t = t + 0.06;
                    if t >= 1.0 {
                        if i + 1 >= total {
                            pd.anim = None;
                        } else {
                            pd.anim = Some((i + 1, 0.0));
                        }
                    } else {
                        pd.anim = Some((i, t));
                    }
                    pd.anim.is_some()
                }
                None => false,
            }
        };
        draw(&p);
        if next && p.borrow().root.is_connected() {
            let p2 = p.clone();
            dom::raf(move || step(p2));
        } else {
            let _ = p;
        }
    }
    let p2 = p.clone();
    dom::raf(move || step(p2));
}

fn css(name: &str, fallback: &str) -> String {
    let v = dom::win()
        .get_computed_style(&dom::doc().document_element().unwrap())
        .ok()
        .flatten()
        .and_then(|s| s.get_property_value(name).ok())
        .map(|v| v.trim().to_string())
        .unwrap_or_default();
    if v.is_empty() {
        fallback.into()
    } else {
        v
    }
}

fn draw(p: &Rc<RefCell<Pad>>) {
    let pd = p.borrow();
    let Ok(Some(ctx)) = pd.canvas.get_context("2d") else { return };
    let Ok(ctx) = ctx.dyn_into::<CanvasRenderingContext2d>() else { return };
    let w = pd.canvas.width() as f64;
    let sc = w / BOX;
    ctx.set_transform(1.0, 0.0, 0.0, 1.0, 0.0, 0.0).ok();
    ctx.clear_rect(0.0, 0.0, w, w);
    ctx.set_line_cap("round");
    ctx.set_line_join("round");
    let line = |pts: &[Pt], color: &str, width: f64| {
        if pts.len() < 2 {
            if let Some(p0) = pts.first() {
                ctx.set_fill_style_str(color);
                ctx.begin_path();
                let _ = ctx.arc(p0.0 * sc, p0.1 * sc, width * sc / 2.0, 0.0, std::f64::consts::TAU);
                ctx.fill();
            }
            return;
        }
        ctx.set_stroke_style_str(color);
        ctx.set_line_width(width * sc);
        ctx.begin_path();
        ctx.move_to(pts[0].0 * sc, pts[0].1 * sc);
        for q in &pts[1..] {
            ctx.line_to(q.0 * sc, q.1 * sc);
        }
        ctx.stroke();
    };
    let Some(c) = pd.chars.get(pd.ci).copied() else { return };
    let n = strokes_of(c).map(|s| s.len()).unwrap_or(0);
    let faint = css("--wpad-guide", "rgba(120,120,120,.22)");
    let ink = css("--text", "#222");
    let accent = css("--accent", "#2f6fdf");
    let red = css("--danger", "#d33");
    let model = pd.outline || pd.revealed || (pd.finished && pd.check);
    if model && !(pd.finished && pd.check) {
        for i in 0..n {
            line(&fine(c, i), &faint, 5.5);
        }
    }
    if pd.check {
        for i in 0..pd.k.min(n) {
            let color = if pd.shown.contains(&i) { red.as_str() } else { ink.as_str() };
            line(&fine(c, i), color, 5.0);
        }
        if let Some(h) = pd.hint.filter(|h| *h < n) {
            line(&fine(c, h), &accent, 5.0);
            let f = fine(c, h);
            if let Some(s) = f.first() {
                ctx.set_fill_style_str(&accent);
                ctx.begin_path();
                let _ = ctx.arc(s.0 * sc, s.1 * sc, 4.0 * sc, 0.0, std::f64::consts::TAU);
                ctx.fill();
            }
        }
    } else {
        for s in &pd.free {
            line(s, &ink, 4.5);
        }
        if pd.revealed {
            for i in 0..n {
                line(&fine(c, i), &accent, 2.0);
            }
        }
    }
    if let Some((ai, t)) = pd.anim {
        for i in 0..ai {
            line(&fine(c, i), &accent, 5.0);
        }
        let f = fine(c, ai);
        let upto = ((f.len() as f64) * t).ceil() as usize;
        line(&f[..upto.clamp(1, f.len().max(1)).min(f.len())], &accent, 5.0);
    }
    if !pd.ink.is_empty() {
        line(&pd.ink, &ink, 4.5);
    }
}

/// For tests: write `text` on the pad perfectly (each stroke traced from the data, nudged by `jitter`
/// box units), or with stroke `wrong` (if any) drawn backwards.
pub fn test_trace(jitter: f64, wrong: Option<usize>, times: usize) -> Value {
    let pad = PADS.with(|p| p.borrow().iter().rev().find(|x| x.borrow().root.is_connected()).cloned());
    let Some(p) = pad else { return Value::Null };
    let mut verdicts = vec![];
    let mut guard = 0;
    while !p.borrow().finished && guard < 400 {
        guard += 1;
        let Some((_, strokes)) = current(&p.borrow()) else { break };
        let k = p.borrow().k;
        if k >= strokes.len() {
            break;
        }
        let mut pts: Vec<Pt> = strokes[k].iter().enumerate().map(|(i, q)| (q.0 + jitter * ((i as f64 * 1.7).sin()), q.1 + jitter * ((i as f64 * 2.3).cos()))).collect();
        if wrong == Some(k) && (p.borrow().misses_here as usize) < times {
            pts.reverse();
        }
        p.borrow_mut().ink = pts.clone();
        let check = p.borrow().check;
        let before = (p.borrow().ci, p.borrow().k, p.borrow().misses);
        stroke_done(&p);
        let after = (p.borrow().ci, p.borrow().k, p.borrow().misses);
        verdicts.push(serde_json::json!(if after.2 > before.2 { "miss" } else { "ok" }));
        if !check {
            if p.borrow().free.len() >= strokes.len() {
                break;
            }
        }
        // Characters move on after a short pause; skip the wait in tests.
        if p.borrow().k >= strokes.len() && !p.borrow().finished {
            next_char(&p);
        }
    }
    let pd = p.borrow();
    serde_json::json!({ "finished": pd.finished, "misses": pd.misses, "helped": pd.helped, "verdicts": verdicts })
}
