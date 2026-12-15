//! Geography in Study: Sporcle-style map quizzes (name them all, find on the map, one at a time),
//! Pin it, Hot and cold (a Globle-like game), Neighbors, Higher or lower, and US area codes, on the
//! world, the US states and China's provinces. Each can be played in Chinese (中文): names shown in
//! characters (with pinyin if you like) and answered in characters or pinyin.
//! The maps are made by build/geo.js into ui/renderer/geo/ and loaded the first time they're needed.

use crate::dom::{self, qa, qi, Scope};
use crate::flashcards::shuffle;
use crate::js::{self, num};
use crate::jv::{JMut, J};
use crate::store::{self, SILENT};
use crate::ui::toast;
use crate::util::{esc, icon};
use serde::Deserialize;
use serde_json::{json, Value};
use std::cell::{Cell, RefCell};
use std::collections::{HashMap, HashSet};
use std::rc::Rc;
use wasm_bindgen::JsCast;
use web_sys::{Element, Event};

// ================================================================ data
#[derive(Deserialize, Default)]
#[serde(default)]
pub struct Place {
    pub id: String,
    pub n: String,
    pub a: Vec<String>,
    pub cap: Vec<String>,
    pub ca: Vec<String>,
    pub r: Vec<String>,
    pub flag: String,
    pub d: String,
    pub bb: [f64; 4],
    pub lp: [f64; 2],
    pub tiny: bool,
    pub cp: Vec<[f64; 2]>,
    pub cll: Vec<[f64; 2]>,
    pub kpp: f64,
    pub area: f64,
    pub pop: f64,
    #[serde(rename = "popYear")]
    pub pop_year: f64,
    pub nb: Vec<String>,
    pub o: String,
    pub ocp: Vec<[f64; 2]>,
    /// Its names in Chinese (from zh.json), filled in when the map loads.
    #[serde(skip)]
    pub zh: ZhName,
}
/// A place's Chinese names, each [characters, pinyin]: its name, other names, capitals, other capitals.
#[derive(Deserialize, Default, Clone)]
#[serde(default)]
pub struct ZhName {
    pub n: [String; 2],
    pub a: Vec<[String; 2]>,
    pub c: Vec<[String; 2]>,
    pub ca: Vec<[String; 2]>,
}
#[derive(Deserialize, Default, Clone, Copy)]
struct Proj {
    k: f64,
    tx: f64,
    ty: f64,
}
#[derive(Deserialize)]
pub struct MapData {
    w: f64,
    h: f64,
    #[serde(default)]
    proj: Option<Proj>,
    #[serde(default)]
    land: String,
    #[serde(alias = "countries", alias = "states")]
    places: Vec<Place>,
    #[serde(skip)]
    us: bool,
    /// China's provinces (china.json).
    #[serde(skip)]
    cn: bool,
    #[serde(skip)]
    by_id: HashMap<String, usize>,
}
impl MapData {
    /// A map of one country (US states, China's provinces), drawn flat: distances by km per pixel.
    fn flat(&self) -> bool {
        self.us || self.cn
    }
    fn idx(&self, id: &str) -> Option<usize> {
        self.by_id.get(id).copied()
    }
}
#[derive(Deserialize)]
struct GlobleData {
    ids: Vec<String>,
    km: Vec<f64>,
    #[serde(skip)]
    by_id: HashMap<String, usize>,
}
impl GlobleData {
    fn km(&self, a: &str, b: &str) -> f64 {
        let n = self.ids.len();
        match (self.by_id.get(a), self.by_id.get(b)) {
            (Some(&i), Some(&j)) => self.km.get(i * n + j).copied().unwrap_or(f64::NAN),
            _ => f64::NAN,
        }
    }
}
#[derive(Deserialize, Default)]
#[serde(default)]
struct AcArea {
    d: String,
    bb: [f64; 4],
    city: String,
    near: bool,
    st: String,
}
#[derive(Deserialize, Default)]
#[serde(default)]
struct AcCode {
    c: String,
    st: String,
    b: Vec<usize>,
    since: String,
    tz: String,
}
#[derive(Deserialize)]
struct AreaCodes {
    #[serde(default)]
    date: String,
    areas: Vec<AcArea>,
    codes: Vec<AcCode>,
    states: HashMap<String, String>,
    /// For each area, the codes that cover it.
    #[serde(skip)]
    by_area: Vec<Vec<usize>>,
}

#[derive(Default)]
struct Data {
    world: Option<Rc<MapData>>,
    us: Option<Rc<MapData>>,
    cn: Option<Rc<MapData>>,
    zh: Option<Rc<HashMap<String, ZhName>>>,
    globle: Option<Rc<GlobleData>>,
    ac: Option<Rc<AreaCodes>>,
}

thread_local! {
    static DATA: RefCell<Data> = RefCell::new(Data::default());
    static G: RefCell<St> = RefCell::new(St::default());
    static VIEW: Cell<(Vb, Vb)> = const { Cell::new((Vb::ZERO, Vb::ZERO)) };
    static DRAG: RefCell<Option<Drag>> = const { RefCell::new(None) };
    static SUPPRESS: Cell<bool> = const { Cell::new(false) };
    static TICK: RefCell<Option<dom::Interval>> = const { RefCell::new(None) };
    static LATER: RefCell<Option<dom::Timeout>> = const { RefCell::new(None) };
    static KEYS: Cell<bool> = const { Cell::new(false) };
}

async fn load<T: for<'de> Deserialize<'de>>(file: &str) -> Option<T> {
    let text = js::fetch_text(&format!("geo/{file}")).await?;
    match serde_json::from_str(&text) {
        Ok(v) => Some(v),
        Err(e) => {
            js::log_err(&format!("geo: couldn't read {file}"), &wasm_bindgen::JsValue::from_str(&e.to_string()));
            None
        }
    }
}
/// `kind`: "w" (the world), "us" or "cn"; the places get their Chinese names from zh.json.
async fn load_map(file: &str, kind: &str) -> Option<Rc<MapData>> {
    let mut m: MapData = load(file).await?;
    m.us = kind == "us";
    m.cn = kind == "cn";
    m.by_id = m.places.iter().enumerate().map(|(i, p)| (p.id.clone(), i)).collect();
    if let Some(zh) = DATA.with(|d| d.borrow().zh.clone()) {
        for p in &mut m.places {
            if let Some(z) = zh.get(&format!("{kind}:{}", p.id)) {
                p.zh = z.clone();
            }
        }
    }
    Some(Rc::new(m))
}
/// Load what a game needs; false if a file couldn't be read.
async fn need(world: bool, us: bool, cn: bool, globle: bool, ac: bool) -> bool {
    if (world || us || cn) && DATA.with(|d| d.borrow().zh.is_none()) {
        let Some(z) = load::<HashMap<String, ZhName>>("zh.json").await else { return false };
        DATA.with(|d| d.borrow_mut().zh = Some(Rc::new(z)));
    }
    if world && DATA.with(|d| d.borrow().world.is_none()) {
        let Some(m) = load_map("world.json", "w").await else { return false };
        DATA.with(|d| d.borrow_mut().world = Some(m));
    }
    if us && DATA.with(|d| d.borrow().us.is_none()) {
        let Some(m) = load_map("us.json", "us").await else { return false };
        DATA.with(|d| d.borrow_mut().us = Some(m));
    }
    if cn && DATA.with(|d| d.borrow().cn.is_none()) {
        let Some(m) = load_map("china.json", "cn").await else { return false };
        DATA.with(|d| d.borrow_mut().cn = Some(m));
    }
    if globle && DATA.with(|d| d.borrow().globle.is_none()) {
        let Some(mut g) = load::<GlobleData>("globle.json").await else { return false };
        g.by_id = g.ids.iter().enumerate().map(|(i, x)| (x.clone(), i)).collect();
        DATA.with(|d| d.borrow_mut().globle = Some(Rc::new(g)));
    }
    if ac && DATA.with(|d| d.borrow().ac.is_none()) {
        let Some(mut a) = load::<AreaCodes>("areacodes.json").await else { return false };
        let mut by_area = vec![vec![]; a.areas.len()];
        for (ci, c) in a.codes.iter().enumerate() {
            for &b in &c.b {
                if let Some(v) = by_area.get_mut(b) {
                    v.push(ci);
                }
            }
        }
        a.by_area = by_area;
        DATA.with(|d| d.borrow_mut().ac = Some(Rc::new(a)));
    }
    true
}
fn world() -> Rc<MapData> {
    DATA.with(|d| d.borrow().world.clone()).expect("world map loaded")
}
fn usmap() -> Rc<MapData> {
    DATA.with(|d| d.borrow().us.clone()).expect("US map loaded")
}
fn cnmap() -> Rc<MapData> {
    DATA.with(|d| d.borrow().cn.clone()).expect("China map loaded")
}
fn globle_data() -> Rc<GlobleData> {
    DATA.with(|d| d.borrow().globle.clone()).expect("distances loaded")
}
fn acdata() -> Rc<AreaCodes> {
    DATA.with(|d| d.borrow().ac.clone()).expect("area codes loaded")
}

// ================================================================ text helpers
/// Lowercase, no accents or punctuation, "Saint" = "St.", no leading "the": how typed answers are compared.
pub fn norm(s: &str) -> String {
    let nfd: String = js_sys::JsString::from(s).normalize("NFD").into();
    let mut out = String::with_capacity(nfd.len());
    for ch in nfd.chars() {
        if ('\u{300}'..='\u{36f}').contains(&ch) {
            continue;
        }
        for c in ch.to_lowercase() {
            match c {
                'a'..='z' | '0'..='9' => out.push(c),
                'ß' => out.push_str("ss"),
                'æ' => out.push_str("ae"),
                'œ' => out.push_str("oe"),
                'ø' => out.push('o'),
                'ł' => out.push('l'),
                'đ' | 'ð' => out.push('d'),
                'ı' => out.push('i'),
                '&' => out.push_str(" and "),
                '\'' | '’' | '‘' | '.' | 'ʻ' | '`' => {}
                _ => out.push(' '),
            }
        }
    }
    let words: Vec<&str> = out.split_whitespace().collect();
    let mut w: Vec<&str> = words.iter().map(|x| if *x == "saint" { "st" } else if *x == "sainte" { "ste" } else if *x == "mount" { "mt" } else { x }).collect();
    if w.len() > 1 && w[0] == "the" {
        w.remove(0);
    }
    w.join(" ")
}
fn lev(a: &str, b: &str) -> usize {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let mut prev: Vec<usize> = (0..=b.len()).collect();
    for i in 1..=a.len() {
        let mut cur = vec![i; b.len() + 1];
        for j in 1..=b.len() {
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + if a[i - 1] == b[j - 1] { 0 } else { 1 });
        }
        prev = cur;
    }
    prev[b.len()]
}
/// A typed answer is right if it matches one of `answers` (a typo or two allowed in longer words).
fn typed_ok(given: &str, answers: &[&String]) -> bool {
    let g = norm(given);
    if g.is_empty() {
        return false;
    }
    answers.iter().any(|a| {
        let a = norm(a);
        let slack = if a.chars().count() >= 9 { 2 } else if a.chars().count() >= 5 { 1 } else { 0 };
        a == g || lev(&a, &g) <= slack
    })
}

// ---------------------------------------------------------------- Chinese mode
/// Show pinyin with the Chinese names (a setting on the Geography page, on unless turned off).
fn py_on() -> bool {
    geo_data().g("py") != &Value::Bool(false)
}
/// The Chinese mode is on (a setting on the Geography page).
fn zh_on() -> bool {
    geo_data().b("zh")
}
fn has_zh(p: &Place) -> bool {
    !p.zh.n[0].is_empty()
}
/// A place's name as text: in characters in the Chinese mode.
fn pname(p: &Place, zh: bool) -> String {
    if zh && has_zh(p) {
        p.zh.n[0].clone()
    } else {
        p.n.clone()
    }
}
/// A place's capitals as text: in characters in the Chinese mode.
fn pcaps(p: &Place, zh: bool) -> Vec<String> {
    if zh && !p.zh.c.is_empty() {
        p.zh.c.iter().map(|x| x[0].clone()).collect()
    } else {
        p.cap.clone()
    }
}
/// A Chinese name as HTML: the characters in bold, their pinyin (`py`) and the English (`en`) after.
fn zh_html(z: &[String; 2], en: &str, py: bool) -> String {
    format!(
        r#"<b lang="zh-CN">{}</b>{}{}"#,
        esc(&z[0]),
        if py && !z[1].is_empty() { format!(r#" <span class="geo-py">{}</span>"#, esc(&z[1])) } else { String::new() },
        if en.is_empty() { String::new() } else { format!(r#" <span class="geo-en">· {}</span>"#, esc(en)) }
    )
}
/// A place's name as HTML (bold). In the Chinese mode: the characters, with pinyin if `py`, and the
/// English if `en`.
fn name_html(p: &Place, zh: bool, py: bool, en: bool) -> String {
    if zh && has_zh(p) {
        zh_html(&p.zh.n, if en { &p.n } else { "" }, py)
    } else {
        format!("<b>{}</b>", esc(&p.n))
    }
}
/// A place's capitals as HTML (bold), the same way.
fn caps_html(p: &Place, zh: bool, py: bool, en: bool) -> String {
    if zh && !p.zh.c.is_empty() {
        p.zh.c.iter().enumerate().map(|(i, z)| zh_html(z, if en { p.cap.get(i).map(|x| x.as_str()).unwrap_or("") } else { "" }, py)).collect::<Vec<_>>().join(" / ")
    } else {
        format!("<b>{}</b>", esc(&p.cap.join(" / ")))
    }
}
/// A Chinese answer the way it's compared: its characters, and its pinyin's letters and tones.
#[derive(Clone)]
struct ZForm {
    han: String,
    letters: String,
    tones: String,
}
fn han_key(s: &str) -> String {
    s.chars().filter(|c| !c.is_whitespace() && !matches!(c, '(' | ')' | '（' | '）' | '·' | '・')).collect()
}
/// Pinyin letters ("ü" and "v" both as "u", since typing ü is awkward) and tone numbers.
fn py_key(s: &str) -> (String, String) {
    let (l, t) = crate::zh::letters_tones(s);
    (l.replace('v', "u"), t)
}
fn zform(z: &[String; 2]) -> ZForm {
    let (letters, tones) = py_key(&z[1]);
    ZForm { han: han_key(&z[0]), letters, tones }
}
/// The Chinese answers for a place: its names, or its capitals.
fn zforms(p: &Place, cat: Cat) -> Vec<ZForm> {
    match cat {
        Cat::Caps => p.zh.c.iter().chain(p.zh.ca.iter()).map(zform).collect(),
        _ => std::iter::once(&p.zh.n).chain(p.zh.a.iter()).filter(|z| !z[0].is_empty()).map(zform).collect(),
    }
}
/// What was typed in the Chinese mode: characters, or pinyin (letters and any tones).
enum ZTyped {
    Han(String),
    Py(String, String),
    Empty,
}
fn ztyped(text: &str) -> ZTyped {
    let t = text.trim();
    if t.is_empty() {
        return ZTyped::Empty;
    }
    if crate::zh::has_han(t) {
        return ZTyped::Han(han_key(t));
    }
    let (l, tn) = py_key(t);
    if l.is_empty() {
        ZTyped::Empty
    } else {
        ZTyped::Py(l, tn)
    }
}
/// Characters must match; pinyin must have the right letters, and the right tones if it has any.
fn zmatch(t: &ZTyped, f: &ZForm) -> bool {
    match t {
        ZTyped::Han(h) => *h == f.han,
        ZTyped::Py(l, tn) => *l == f.letters && (tn.is_empty() || *tn == f.tones),
        ZTyped::Empty => false,
    }
}
/// Pinyin typed without tones.
fn toneless(t: &ZTyped) -> bool {
    matches!(t, ZTyped::Py(_, tn) if tn.is_empty())
}
/// A typed answer in the Chinese mode: right if it matches, or (long pinyin without tones) is one
/// letter off, unless it's exactly another place's name.
fn zh_typed_ok(given: &str, p: &Place, cat: Cat, others: &[&Place]) -> bool {
    let t = ztyped(given);
    if zforms(p, cat).iter().any(|f| zmatch(&t, f)) {
        return true;
    }
    let ZTyped::Py(l, tn) = &t else { return false };
    if !tn.is_empty() || others.iter().any(|o| zforms(o, cat).iter().any(|f| zmatch(&t, f))) {
        return false;
    }
    zforms(p, cat).iter().any(|f| f.letters.chars().count() >= 8 && lev(&f.letters, l) <= 1)
}

fn fmt_int(x: f64) -> String {
    let d = format!("{}", x.round().abs() as u64);
    let mut out = String::new();
    for (i, c) in d.chars().enumerate() {
        if i > 0 && (d.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    if x < 0.0 {
        format!("-{out}")
    } else {
        out
    }
}
fn fmt_pop(x: f64) -> String {
    if x >= 1e9 {
        format!("{} billion", num((x / 1e8).round() / 10.0))
    } else if x >= 1e6 {
        format!("{} million", num((x / 1e5).round() / 10.0))
    } else {
        fmt_int(x)
    }
}
fn fmt_secs(s: f64) -> String {
    let s = s.max(0.0).ceil() as u64;
    format!("{}:{:02}", s / 60, s % 60)
}
fn rand_idx(n: usize) -> usize {
    ((js::random() * n as f64) as usize).min(n.saturating_sub(1))
}
fn haversine(a: [f64; 2], b: [f64; 2]) -> f64 {
    let (la1, lo1, la2, lo2) = (a[0].to_radians(), a[1].to_radians(), b[0].to_radians(), b[1].to_radians());
    let h = ((la2 - la1) / 2.0).sin().powi(2) + la1.cos() * la2.cos() * ((lo2 - lo1) / 2.0).sin().powi(2);
    2.0 * 6371.0 * h.sqrt().min(1.0).asin()
}
/// Natural Earth 1, backwards: a point on the world map to [lat, lon].
fn ne1_inverse(p: Proj, px: f64, py: f64) -> [f64; 2] {
    let (x, y) = ((px - p.tx) / p.k, (p.ty - py) / p.k);
    let mut phi = y;
    for _ in 0..30 {
        let p2 = phi * phi;
        let p4 = p2 * p2;
        let f = phi * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4))) - y;
        let df = 1.007226 + p2 * (3.0 * 0.015085 + p4 * (-7.0 * 0.044475 + 9.0 * 0.028874 * p2 - 11.0 * 0.005916 * p4));
        let step = f / df;
        phi -= step;
        if step.abs() < 1e-10 {
            break;
        }
    }
    let phi = phi.clamp(-std::f64::consts::FRAC_PI_2, std::f64::consts::FRAC_PI_2);
    let p2 = phi * phi;
    let p4 = p2 * p2;
    let lam = x / (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
    [phi.to_degrees(), lam.to_degrees().clamp(-180.0, 180.0)]
}

// ================================================================ regions
const REGIONS: [(&str, &str); 9] = [("world", "World"), ("af", "Africa"), ("as", "Asia"), ("eu", "Europe"), ("na", "North America"), ("sa", "South America"), ("oc", "Oceania"), ("us", "US states"), ("cn", "China")];
fn region_name(r: &str) -> &'static str {
    REGIONS.iter().find(|x| x.0 == r).map(|x| x.1).unwrap_or("World")
}
fn region_view(r: &str) -> Vb {
    if r == "cn" {
        let (w, h) = DATA.with(|d| d.borrow().cn.as_ref().map(|m| (m.w, m.h))).unwrap_or((1000.0, 847.0));
        return Vb { x: 0.0, y: 0.0, w, h };
    }
    let [x, y, w, h] = match r {
        "af" => [830.0, 270.0, 520.0, 460.0],
        "as" => [1080.0, 40.0, 770.0, 560.0],
        "eu" => [860.0, 45.0, 430.0, 265.0],
        "na" => [190.0, 50.0, 560.0, 430.0],
        "sa" => [480.0, 430.0, 330.0, 350.0],
        "oc" => [1560.0, 420.0, 620.0, 430.0],
        "us" => [0.0, 0.0, 1000.0, 620.0],
        _ => [0.0, 0.0, 2000.0, 891.0],
    };
    Vb { x, y, w, h }
}
fn in_region(p: &Place, r: &str) -> bool {
    r == "world" || r == "us" || r == "cn" || p.r.iter().any(|x| x == r)
}
fn region_items(map: &MapData, r: &str) -> Vec<usize> {
    (0..map.places.len()).filter(|&i| in_region(&map.places[i], r)).collect()
}
/// The places a quiz asks about: for capitals, the ones that have one (China's municipalities, Hong
/// Kong and Macau don't).
fn items_for(map: &MapData, r: &str, cat: Cat) -> Vec<usize> {
    region_items(map, r).into_iter().filter(|&i| cat != Cat::Caps || !map.places[i].cap.is_empty()).collect()
}
fn map_for(region: &str) -> Rc<MapData> {
    match region {
        "us" => usmap(),
        "cn" => cnmap(),
        _ => world(),
    }
}
/// "country", "state" or "province".
fn noun(map: &MapData) -> &'static str {
    if map.us {
        "state"
    } else if map.cn {
        "province"
    } else {
        "country"
    }
}
/// The games on the world map for a region of one country (Neighbors) use the whole world.
fn world_region(region: &str) -> &str {
    if region == "us" || region == "cn" {
        "world"
    } else {
        region
    }
}
/// Best scores in the Chinese mode are kept apart.
fn zk(zh: bool) -> &'static str {
    if zh {
        ":zh"
    } else {
        ""
    }
}
/// In Oceania the map runs past the 180° line: islands just east of it are drawn again on the right.
fn wraps(region: &str, p: &Place) -> bool {
    region == "oc" && p.bb[0] < 300.0
}

#[derive(Clone, Copy, PartialEq)]
enum Cat {
    Names,
    Caps,
    Flags,
}
impl Cat {
    fn key(self) -> &'static str {
        match self {
            Cat::Names => "names",
            Cat::Caps => "capitals",
            Cat::Flags => "flags",
        }
    }
    fn from(s: &str) -> Cat {
        match s {
            "capitals" => Cat::Caps,
            "flags" => Cat::Flags,
            _ => Cat::Names,
        }
    }
    fn label(self, region: &str) -> &'static str {
        match (self, region) {
            (Cat::Names, "us") => "States",
            (Cat::Names, "cn") => "Provinces",
            (Cat::Names, _) => "Countries",
            (Cat::Caps, _) => "Capitals",
            (Cat::Flags, _) => "Flags",
        }
    }
}
fn answers_of(p: &Place, cat: Cat) -> Vec<&String> {
    match cat {
        Cat::Caps => p.cap.iter().chain(p.ca.iter()).collect(),
        _ => std::iter::once(&p.n).chain(p.a.iter()).collect(),
    }
}
fn answer_text(p: &Place, cat: Cat, zh: bool) -> String {
    match cat {
        Cat::Caps => pcaps(p, zh).join(" / "),
        _ => pname(p, zh),
    }
}
/// The answer as HTML: in the Chinese mode with its pinyin and the English.
fn answer_html(p: &Place, cat: Cat, zh: bool) -> String {
    match cat {
        Cat::Caps => caps_html(p, zh, true, true),
        _ => name_html(p, zh, true, true),
    }
}
/// After a capital, the place it's the capital of.
fn of_text(p: &Place, cat: Cat, zh: bool) -> String {
    match cat {
        Cat::Names => String::new(),
        _ if zh && has_zh(p) => format!(" · {}", zh_html(&p.zh.n, &p.n, false)),
        _ => format!(" · {}", esc(&p.n)),
    }
}

// ================================================================ state
#[derive(Clone, Copy, PartialEq, Default)]
struct Vb {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}
impl Vb {
    const ZERO: Vb = Vb { x: 0.0, y: 0.0, w: 0.0, h: 0.0 };
}
struct Drag {
    sx: f64,
    sy: f64,
    vb: Vb,
    moved: bool,
    pid: i32,
}

struct St {
    region: String,
    choice: bool,
    timed: bool,
    game: Option<Game>,
    gen: u32,
    loading: bool,
    last: (String, String),
}
impl Default for St {
    fn default() -> Self {
        St { region: "world".into(), choice: false, timed: true, game: None, gen: 0, loading: false, last: (String::new(), String::new()) }
    }
}
fn with<R>(f: impl FnOnce(&mut St) -> R) -> R {
    G.with(|g| f(&mut g.borrow_mut()))
}

enum Game {
    All(AllG),
    Find(FindG),
    One(OneG),
    Pin(PinG),
    Globle(GlobleG),
    Nb(NbG),
    HiLo(HiLoG),
    Ac(AcG),
    Study(StudyG),
}

/// Study the map: click any place to see its answer. No timer, no score.
struct StudyG {
    map: Rc<MapData>,
    region: String,
    cat: Cat,
    zh: bool,
    /// The places a quiz in this category would ask about.
    items: Vec<usize>,
    /// The place clicked last.
    sel: Option<usize>,
    /// The places looked at so far, in order.
    seen: Vec<usize>,
    /// Every answer shown on the map.
    all: bool,
}

struct AllG {
    map: Rc<MapData>,
    region: String,
    cat: Cat,
    zh: bool,
    items: Vec<usize>,
    found: Vec<Option<String>>,
    answers: Vec<(String, usize)>,
    /// The Chinese mode's answers.
    zans: Vec<(ZForm, usize)>,
    limit: f64,
    used: f64,
    since: f64,
    done: bool,
}
impl AllG {
    fn elapsed(&self) -> f64 {
        self.used + if self.since > 0.0 { (js::now() - self.since) / 1000.0 } else { 0.0 }
    }
    fn count(&self) -> usize {
        self.found.iter().filter(|f| f.is_some()).count()
    }
}
struct FindG {
    map: Rc<MapData>,
    region: String,
    cat: Cat,
    zh: bool,
    queue: Vec<usize>,
    idx: usize,
    wrong: u8,
    results: Vec<(usize, u8)>,
    last_wrong: Option<usize>,
    reveal: bool,
    done: bool,
}
struct OneG {
    map: Rc<MapData>,
    region: String,
    cat: Cat,
    zh: bool,
    choice: bool,
    queue: Vec<usize>,
    idx: usize,
    options: Vec<String>,
    /// Each option's pinyin (the Chinese mode).
    opt_py: Vec<String>,
    answered: Option<(bool, String)>,
    results: Vec<(usize, bool, String)>,
    done: bool,
}
struct Shot {
    item: usize,
    at: [f64; 2],
    real: [f64; 2],
    km: f64,
    pts: f64,
}
struct PinG {
    map: Rc<MapData>,
    region: String,
    zh: bool,
    queue: Vec<usize>,
    idx: usize,
    cur: Option<Shot>,
    shots: Vec<Shot>,
    done: bool,
}
struct GlobleG {
    zh: bool,
    target: usize,
    guesses: Vec<(usize, f64)>,
    won: bool,
    gave_up: bool,
}
struct NbG {
    zh: bool,
    region: String,
    target: usize,
    nb: Vec<usize>,
    found: Vec<bool>,
    done: bool,
    gave_up: bool,
    rounds: u32,
    perfect: u32,
    streak: u32,
}
struct HiLoG {
    map: Rc<MapData>,
    region: String,
    zh: bool,
    pop: bool,
    pool: Vec<usize>,
    a: usize,
    b: usize,
    picked: Option<bool>,
    streak: u32,
    over: bool,
}
#[derive(Clone, Copy, PartialEq)]
enum AcMode {
    Explore,
    Find,
    Name,
    State,
}
struct AcG {
    mode: AcMode,
    st: String,
    queue: Vec<usize>,
    idx: usize,
    wrong: u8,
    results: Vec<(usize, u8)>,
    last: Option<usize>,
    reveal: bool,
    answered: Option<(bool, String)>,
    found: Vec<usize>,
    sel: Vec<usize>,
    sel_label: String,
    /// Study the map: the areas looked at so far (they stay shaded and labelled), and Show all.
    seen: Vec<usize>,
    all: bool,
    done: bool,
    gave_up: bool,
}

// ================================================================ scores
fn geo_data() -> Value {
    store::data().g("geo").clone()
}
fn best(key: &str) -> Option<(f64, f64)> {
    let b = geo_data().g("best").g(key).clone();
    b.is_object().then(|| (b.f("s"), b.f("t")))
}
/// Keep a score if it beats the saved one (by share of the total, or by count when there's no total).
fn save_best(key: &str, s: f64, t: f64) -> bool {
    let better = match best(key) {
        None => s > 0.0 || t > 0.0,
        Some((bs, bt)) => {
            if t > 0.0 && bt > 0.0 {
                s / t > bs / bt
            } else {
                s > bs
            }
        }
    };
    if better {
        let key = key.to_string();
        store::commit_with(SILENT, move |d| {
            if !d.g("geo").is_object() {
                d.set("geo", json!({}));
            }
            let g = d.gm("geo");
            if !g.g("best").is_object() {
                g.set("best", json!({}));
            }
            g.gm("best").set(&key, json!({ "s": s, "t": t, "at": js::now() }));
        });
    }
    better
}
fn best_text(key: &str) -> String {
    match best(key) {
        Some((s, t)) if t > 0.0 => format!("{}/{}", num(s), num(t)),
        Some((s, _)) => num(s),
        None => "—".into(),
    }
}

/// A line under the Geography tile in Study.
pub fn tile_line() -> String {
    let g = geo_data().g("globle").clone();
    if g.f("wins") > 0.0 {
        format!("Hot and cold: {} found · {} quizzes and games · in English or Chinese", num(g.f("wins")), 10)
    } else {
        "10 quizzes and games · 198 countries · 50 states · 33 Chinese provinces · in English or Chinese".into()
    }
}

// ================================================================ entry points
pub fn open_hub() {
    stop_timer();
    with(|s| s.game = None);
    super::cards::show_geo();
}
fn to_hub() {
    pause_timer();
    stop_timer();
    with(|s| {
        s.game = None;
        s.gen += 1;
    });
    super::cards::show_geo();
}
pub fn unmount() {
    pause_timer();
    stop_timer();
    LATER.with(|l| l.borrow_mut().take());
}
fn page() -> Option<Element> {
    dom::q(".geo-page")
}
fn ensure_keys() {
    if KEYS.with(|k| k.replace(true)) {
        return;
    }
    dom::on_forever(&dom::doc(), "keydown", false, |e| {
        if page().is_none() || e.default_prevented() || dom::q(".modal-backdrop, #alarm-root.open").is_some() {
            return;
        }
        let Some(k) = dom::kbd(&e) else { return };
        if k.ctrl_key() || k.alt_key() || k.meta_key() || composing(&e) {
            return;
        }
        let key = k.key();
        let in_input = dom::target(&e).is_some_and(|t| t.matches("input, textarea, select").unwrap_or(false));
        if key == "Escape" {
            e.prevent_default();
            if with(|s| s.game.is_some()) {
                to_hub();
            } else {
                super::cards::back_to_list();
            }
            return;
        }
        if in_input {
            return;
        }
        let kind = with(|s| match &s.game {
            Some(Game::One(g)) if g.choice && g.answered.is_none() && !g.done => 1,
            Some(Game::HiLo(g)) if g.picked.is_none() && !g.over => 2,
            _ => 0,
        });
        match (kind, key.as_str()) {
            (1, "1" | "2" | "3" | "4") => {
                e.prevent_default();
                one_choice(key.parse::<usize>().unwrap_or(1) - 1);
            }
            (2, "ArrowUp" | "h" | "H") => {
                e.prevent_default();
                hilo_pick(true);
            }
            (2, "ArrowDown" | "l" | "L") => {
                e.prevent_default();
                hilo_pick(false);
            }
            (_, "Enter") => {
                if let Some(b) = page().and_then(|p| qi(&p, "[data-next]")) {
                    e.prevent_default();
                    dom::click(&b);
                }
            }
            (_, "+" | "=") => zoom_by(0.7, None),
            (_, "-" | "_") => zoom_by(1.0 / 0.7, None),
            _ => {}
        }
    });
}

/// Start a game from the hub (`kind:arg`), loading its maps first.
fn start(kind: String, arg: String) {
    let region = with(|s| {
        s.last = (kind.clone(), arg.clone());
        s.region.clone()
    });
    let (w, u, c, gl, ac) = match kind.as_str() {
        "globle" => (true, false, false, true, false),
        "ac" => (false, true, false, false, true),
        "nb" => (true, false, false, false, false),
        _ => (region != "us" && region != "cn", region == "us", region == "cn", false, false),
    };
    let ready = DATA.with(|d| {
        let d = d.borrow();
        (!(w || u || c) || d.zh.is_some()) && (!w || d.world.is_some()) && (!u || d.us.is_some()) && (!c || d.cn.is_some()) && (!gl || d.globle.is_some()) && (!ac || d.ac.is_some())
    });
    if ready {
        begin(&kind, &arg);
        return;
    }
    with(|s| s.loading = true);
    super::cards::show_geo();
    wasm_bindgen_futures::spawn_local(async move {
        let ok = need(w, u, c, gl, ac).await;
        with(|s| s.loading = false);
        if ok {
            begin(&kind, &arg);
        } else {
            toast("Couldn’t load the maps");
            super::cards::show_geo();
        }
    });
}
fn begin(kind: &str, arg: &str) {
    stop_timer();
    LATER.with(|l| l.borrow_mut().take());
    let (region, choice, timed) = with(|s| (s.region.clone(), s.choice, s.timed));
    let game = match kind {
        "all" => new_all(&region, Cat::from(arg), timed),
        "find" => new_find(&region, Cat::from(arg)),
        "one" => new_one(&region, Cat::from(arg), choice),
        "pin" => new_pin(&region),
        "globle" => new_globle(),
        "nb" => new_nb(&region),
        "hilo" => new_hilo(&region, arg == "pop"),
        "ac" => new_ac(arg),
        "study" => new_study(&region, Cat::from(arg)),
        _ => return,
    };
    let view = match &game {
        Game::Globle(_) | Game::Nb(_) => region_view("world"),
        Game::Ac(_) => region_view("us"),
        _ => region_view(&region),
    };
    VIEW.with(|v| v.set((view, view)));
    with(|s| {
        s.game = Some(game);
        s.gen += 1;
    });
    // Neighbors and area codes zoom to what they ask about.
    after_change_view();
    super::cards::show_geo();
}
fn restart() {
    let (k, a) = with(|s| s.last.clone());
    if !k.is_empty() {
        start(k, a);
    }
}

// ================================================================ page
pub fn render(sc: &Scope, container: &Element) {
    ensure_keys();
    let (gen, has_game, loading) = with(|s| (s.gen, s.game.is_some(), s.loading));
    if loading {
        container.set_inner_html(&format!(r#"<div class="page geo-page geo-loading"><div class="geo-spinner"></div><p class="muted">Loading the map…</p></div>"#));
        return;
    }
    if !has_game {
        render_hub(sc, container);
        return;
    }
    let tag = gen.to_string();
    let keep = qi(container, ".geo-page").is_some_and(|p| dom::data_s(&p, "gen") == tag);
    if !keep {
        let html = G.with(|g| game_html(&g.borrow()));
        container.set_inner_html(&html);
    }
    let Some(page) = qi(container, ".geo-page") else { return };
    bind(sc, &page);
    refresh();
    apply_view();
    resume_timer();
    if !keep {
        if let Some(i) = qi(&page, "[data-live], [data-guess-input]") {
            dom::raf(move || dom::focus(&i));
        }
    }
}

// ---------------------------------------------------------------- hub
fn tile(ic: &str, title: &str, desc: &str, buttons: &str, foot: &str) -> String {
    format!(
        r#"<div class="card geo-tile"><div class="geo-tile-head"><span class="geo-tile-icon">{}</span><div><h3>{}</h3><p class="muted small">{}</p></div></div><div class="geo-tile-btns">{}</div>{}</div>"#,
        icon(ic, 20),
        title,
        desc,
        buttons,
        if foot.is_empty() { String::new() } else { format!(r#"<div class="geo-tile-foot">{foot}</div>"#) }
    )
}
fn start_btn(kind: &str, arg: &str, label: &str, primary: bool) -> String {
    format!(r#"<button class="btn sm{}" data-start="{kind}:{arg}">{}</button>"#, if primary { " primary" } else { "" }, esc(label))
}

fn render_hub(sc: &Scope, container: &Element) {
    let (region, choice, timed) = with(|s| (s.region.clone(), s.choice, s.timed));
    let us = region == "us";
    let cn = region == "cn";
    let flat = us || cn;
    let zh = zh_on();
    let z = zk(zh);
    // China's provinces have no flags (only Hong Kong and Macau do).
    let cats: Vec<Cat> = if cn { vec![Cat::Names, Cat::Caps] } else { vec![Cat::Names, Cat::Caps, Cat::Flags] };
    let cat_btns = |kind: &str| cats.iter().enumerate().map(|(i, c)| start_btn(kind, c.key(), c.label(&region), i == 0)).collect::<String>();
    let bests = |kind: &str| cats.iter().map(|c| format!("{} {}", c.label(&region), best_text(&format!("{kind}:{}:{region}{z}", c.key())))).collect::<Vec<_>>().join(" · ");
    let place = if us { "state" } else if cn { "province" } else { "country" };
    let g = geo_data().g("globle").clone();
    let globle_foot = if g.f("wins") > 0.0 {
        format!("Found {} · best {} {} · average {}", num(g.f("wins")), num(g.f("best")), if g.f("best") == 1.0 { "guess" } else { "guesses" }, num((g.f("guesses") / g.f("wins") * 10.0).round() / 10.0))
    } else {
        "Unlimited: a new country every game".into()
    };
    let quizzes = [
        tile(
            "book",
            "Study the map",
            &format!(
                "Click any {place} to see its {}. No timer, no score: learn them, then quiz yourself.",
                if cn {
                    "name and capital"
                } else {
                    "name, capital and flag"
                }
            ),
            &cat_btns("study"),
            "Show all puts every answer on the map at once.",
        ),
        tile(
            "map",
            "Name them all",
            &format!("Type every {place} you can before the time runs out. They fill in on the map as you go."),
            &format!(r#"{}<label class="geo-check"><input type="checkbox" data-timed {}> Timer</label>"#, cat_btns("all"), if timed { "checked" } else { "" }),
            &format!("Best: {}", bests("all")),
        ),
        tile("target", "Find it on the map", if cn { "A name or capital comes up: click where it is. Three tries each." } else { "A name, capital or flag comes up: click where it is. Three tries each." }, &cat_btns("find"), &format!("Best: {}", bests("find"))),
        tile(
            "shapes",
            "One at a time",
            &if cn { "See a province’s outline and name it, or name its capital.".to_string() } else { format!("See a {place}’s outline and name it, name its capital, or name a flag.") },
            &format!(
                r#"{}<div class="seg sm" data-choice-seg><button data-choice="0" class="{}">Type</button><button data-choice="1" class="{}">Multiple choice</button></div>"#,
                cat_btns("one"),
                if choice { "" } else { "on" },
                if choice { "on" } else { "" }
            ),
            &format!("Best: {}", bests("one")),
        ),
        tile("pin", "Pin the capital", "Click where the capital is. The closer you are, the more points (10 rounds).", &start_btn("pin", "", "Start", true), &format!("Best: {}", best_text(&format!("pin::{region}{z}")))),
        tile(
            "phone",
            "US area codes",
            "Every area code in service, on the map. Study the map, find a code, name the code for a place, or do one state at a time.",
            &[start_btn("ac", "study", "Study the map", false), start_btn("ac", "find", "Find the code", true), start_btn("ac", "name", "Name the code", false), start_btn("ac", "state", "State by state", false)].concat(),
            &format!("Best: find {} · name {}", best_text("ac:find:us"), best_text("ac:name:us")),
        ),
    ]
    .concat();
    let games = [
        tile("globe", "Hot and cold", "Guess the mystery country. Each guess shows how far away it is, warmer colours are closer.", &start_btn("globle", "", "Play", true), &globle_foot),
        tile(
            "flag",
            "Neighbors",
            "Name every country that shares a land border with the one shown.",
            &start_btn("nb", "", "Play", true),
            &format!("Best streak: {}{}", best_text(&format!("nb::{}{z}", world_region(&region))), if flat { " · uses the world map" } else { "" }),
        ),
        tile(
            "scale",
            "Higher or lower",
            "Is the next one bigger or smaller? Keep the streak going.",
            &format!("{}{}", if flat { String::new() } else { start_btn("hilo", "pop", "Population", true) }, start_btn("hilo", "area", "Area", flat)),
            &format!("Best streak: {}", if flat { best_text(&format!("hilo:area:{region}{z}")) } else { format!("population {} · area {}", best_text(&format!("hilo:pop:{region}{z}")), best_text(&format!("hilo:area:{region}{z}"))) }),
        ),
    ]
    .concat();
    container.set_inner_html(&format!(
        r#"<div class="page fc-page geo-page geo-hub" data-gen="hub">
      <header class="toolbar"><div class="tb-left"><button class="icon-btn" data-geo-back aria-label="Back to Study" title="Back to Study (Esc)">{}</button><div><h1>Geography</h1><p class="sub">Countries recognised by the UN (members, observers Palestine and the Vatican), plus Kosovo, Taiwan and Western Sahara · all 50 US states · China’s provinces, regions and municipalities, Hong Kong and Macau.</p></div></div></header>
      <div class="geo-bar"><div class="geo-regions" role="tablist">{}</div><div class="geo-lang"><div class="seg sm" data-lang-seg><button data-lang="en" class="{}" title="Names in English">English</button><button data-lang="zh" class="{}" lang="zh-CN" title="Names in Chinese: answer in characters or pinyin">中文</button></div>{}</div></div>
      {}
      <h2 class="fc-section">Quizzes · {}</h2>
      <div class="geo-tiles">{quizzes}</div>
      <h2 class="fc-section">Games</h2>
      <div class="geo-tiles">{games}</div>
      <p class="muted small geo-credit">Maps: Natural Earth and the US Census Bureau (public domain). Area codes: NANPA, mapped with UCLA’s area code boundaries. Flags: flag-icons (MIT) and Wikimedia Commons. Details in Settings → Study credits.</p>
    </div>"#,
        icon("back", 18),
        REGIONS.iter().map(|(k, l)| format!(r#"<button class="geo-chip{}" data-region="{k}" role="tab" aria-selected="{}">{l}</button>"#, if *k == region { " on" } else { "" }, *k == region)).collect::<String>(),
        if zh { "" } else { "on" },
        if zh { "on" } else { "" },
        if zh { format!(r#"<label class="geo-check"><input type="checkbox" data-py {}> Pinyin</label>"#, if py_on() { "checked" } else { "" }) } else { String::new() },
        if zh {
            r#"<p class="geo-zh-note muted small"><span lang="zh-CN">中文</span>: names show in Chinese characters. Answer in characters or in pinyin, like 法国 or faguo; tones are only needed for names that sound the same (山西 shan1xi1, 陕西 shan3xi1). Scores are kept apart from English. US area codes stay in English.</p>"#
        } else {
            ""
        },
        region_name(&region)
    ));
    if let Some(p) = qi(container, ".geo-page") {
        bind(sc, &p);
    }
}

// ---------------------------------------------------------------- game page
fn game_html(s: &St) -> String {
    let Some(g) = &s.game else { return String::new() };
    let (title, sub) = game_title(g);
    let (cls, main) = match g {
        Game::All(a) if a.cat == Cat::Flags => ("geo-all", format!(r#"{}<div class="geo-flags" data-flags>{}</div>"#, live_input(a), flag_grid(a))),
        Game::All(a) => ("geo-all", format!("{}{}", live_input(a), map_wrap(&map_svg(&a.map, &a.region, a.cat == Cat::Caps)))),
        Game::Find(f) => ("geo-find", map_wrap(&map_svg(&f.map, &f.region, false))),
        Game::Study(st) => ("geo-study", map_wrap(&map_svg(&st.map, &st.region, st.cat == Cat::Caps))),
        Game::One(_) => ("geo-one-page", String::new()),
        Game::Pin(p) => ("geo-pin", map_wrap(&map_svg(&p.map, &p.region, false))),
        Game::Globle(gl) => (
            "geo-globle",
            format!(
                r#"<form class="geo-ask" data-guess-form><input type="text" data-guess-input list="geo-names" placeholder="{}" autocomplete="off" spellcheck="false" aria-label="Guess a country"><button class="btn primary" type="submit">Guess</button><datalist id="geo-names">{}</datalist></form>{}"#,
                if gl.zh { "Guess a country in Chinese or pinyin…" } else { "Guess a country…" },
                world()
                    .places
                    .iter()
                    .map(|p| if gl.zh && has_zh(p) { format!(r#"<option value="{}" label="{}">"#, esc(&p.zh.n[0]), esc(&p.zh.n[1])) } else { format!(r#"<option value="{}">"#, esc(&p.n)) })
                    .collect::<String>(),
                map_wrap(&map_svg(&world(), "world", false))
            ),
        ),
        Game::Nb(n) => (
            "geo-nb",
            format!(
                r#"<div class="geo-ask"><input type="text" data-live placeholder="{}" autocomplete="off" spellcheck="false" aria-label="Type a neighbor"></div>{}"#,
                if n.zh { "Type a neighbor in Chinese or pinyin…" } else { "Type a neighbor…" },
                map_wrap(&map_svg(&world(), "world", false))
            ),
        ),
        Game::HiLo(_) => ("geo-hilo-page", String::new()),
        Game::Ac(a) => (
            "geo-ac",
            format!(
                "{}{}",
                match a.mode {
                    AcMode::State => r#"<div class="geo-ask"><input type="text" inputmode="numeric" maxlength="3" data-live placeholder="Type an area code…" autocomplete="off" aria-label="Type an area code"></div>"#.to_string(),
                    AcMode::Explore => r#"<div class="geo-ask"><input type="text" inputmode="numeric" maxlength="3" data-live placeholder="Look up a code, e.g. 312" autocomplete="off" aria-label="Look up an area code"></div>"#.to_string(),
                    _ => String::new(),
                },
                map_wrap(&ac_svg())
            ),
        ),
    };
    format!(
        r#"<div class="page geo-page geo-game {cls}" data-gen="{}">
      <header class="geo-top"><button class="icon-btn" data-geo-hub aria-label="Back to Geography" title="Back to Geography (Esc)">{}</button><div class="geo-title"><b>{}</b><span>{}</span></div><div class="geo-stats" data-stats></div></header>
      <div class="geo-panel" data-panel></div>
      {main}
    </div>"#,
        s.gen,
        icon("back", 18),
        esc(&title),
        esc(&sub)
    )
}
fn game_zh(g: &Game) -> bool {
    match g {
        Game::All(a) => a.zh,
        Game::Find(f) => f.zh,
        Game::One(o) => o.zh,
        Game::Pin(p) => p.zh,
        Game::Globle(gl) => gl.zh,
        Game::Nb(n) => n.zh,
        Game::HiLo(h) => h.zh,
        Game::Ac(_) => false,
        Game::Study(st) => st.zh,
    }
}
fn game_title(g: &Game) -> (String, String) {
    let (t, sub) = game_title_en(g);
    if game_zh(g) {
        (t, format!("{sub} · 中文"))
    } else {
        (t, sub)
    }
}
fn game_title_en(g: &Game) -> (String, String) {
    match g {
        Game::All(a) => (format!("Name them all · {}", a.cat.label(&a.region)), region_name(&a.region).into()),
        Game::Find(f) => (format!("Find it on the map · {}", f.cat.label(&f.region)), region_name(&f.region).into()),
        Game::Study(st) => (format!("Study the map · {}", st.cat.label(&st.region)), region_name(&st.region).into()),
        Game::One(o) => (format!("One at a time · {}", o.cat.label(&o.region)), format!("{} · {}", region_name(&o.region), if o.choice { "multiple choice" } else { "type the answer" })),
        Game::Pin(p) => ("Pin the capital".into(), region_name(&p.region).into()),
        Game::Globle(_) => ("Hot and cold".into(), "Find the mystery country".into()),
        Game::Nb(n) => ("Neighbors".into(), region_name(&n.region).into()),
        Game::HiLo(h) => (format!("Higher or lower · {}", if h.pop { "Population" } else { "Area" }), region_name(&h.region).into()),
        Game::Ac(a) => (
            "US area codes".into(),
            match a.mode {
                AcMode::Explore => "Study the map".into(),
                AcMode::Find => "Find the code".into(),
                AcMode::Name => "Name the code".into(),
                AcMode::State => {
                    if a.st.is_empty() {
                        "State by state".into()
                    } else {
                        acdata().states.get(&a.st).cloned().unwrap_or_default()
                    }
                }
            },
        ),
    }
}
fn live_input(a: &AllG) -> String {
    format!(
        r#"<div class="geo-ask"><input type="text" data-live placeholder="Type {}{}…" autocomplete="off" spellcheck="false" aria-label="Type an answer" {}></div>"#,
        match a.cat {
            Cat::Caps => "a capital",
            _ if a.map.us => "a state",
            _ if a.map.cn => "a province",
            _ => "a country",
        },
        if a.zh { " in Chinese or pinyin" } else { "" },
        if a.done { "disabled" } else { "" }
    )
}
fn flag_grid(a: &AllG) -> String {
    a.items
        .iter()
        .enumerate()
        .map(|(k, &i)| format!(r#"<figure data-fk="{k}"><img src="geo/{}" alt="" loading="lazy" draggable="false"><figcaption></figcaption></figure>"#, esc(&a.map.places[i].flag)))
        .collect()
}

// ---------------------------------------------------------------- maps
fn map_wrap(svg: &str) -> String {
    format!(
        r#"<div class="geo-mapwrap" data-mapwrap>{svg}<div class="geo-zoom"><button class="icon-btn sm" data-zoom="in" title="Zoom in (+)" aria-label="Zoom in">{}</button><button class="icon-btn sm" data-zoom="out" title="Zoom out (−)" aria-label="Zoom out">{}</button><button class="icon-btn sm" data-zoom="reset" title="Show it all" aria-label="Show it all">{}</button></div><div class="geo-hint muted small">Scroll to zoom · drag to move</div></div>"#,
        icon("zoomin", 16),
        icon("zoomout", 16),
        icon("expand", 16)
    )
}
fn map_svg(map: &MapData, region: &str, caps: bool) -> String {
    let mut paths = String::with_capacity(1 << 20);
    let mut extra = String::new();
    let mut dots = String::new();
    let mut capdots = String::new();
    for p in &map.places {
        let inr = in_region(p, region);
        paths.push_str(&format!(r#"<path class="gm-c{}" data-id="{}" d="{}"/>"#, if inr { "" } else { " out" }, p.id, p.d));
        if !inr {
            continue;
        }
        let w = wraps(region, p);
        if w {
            extra.push_str(&format!(r#"<path class="gm-c" data-id="{}" d="{}"/>"#, p.id, p.d));
        }
        if p.tiny {
            dots.push_str(&format!(r#"<circle class="gm-dot" data-id="{}" cx="{}" cy="{}"/>"#, p.id, p.lp[0] + if w && p.lp[0] < 300.0 { 2000.0 } else { 0.0 }, p.lp[1]));
        }
        if caps {
            for c in &p.cp {
                capdots.push_str(&format!(r#"<circle class="gm-cap" data-cap="{}" cx="{}" cy="{}"/>"#, p.id, c[0] + if w && c[0] < 300.0 { 2000.0 } else { 0.0 }, c[1]));
            }
        }
    }
    let v = region_view(region);
    format!(
        r#"<svg class="geo-map" data-map viewBox="{} {} {} {}" preserveAspectRatio="xMidYMid meet"><rect class="gm-sea" x="-3000" y="-2000" width="{}" height="{}"/><path class="gm-land" d="{}"/><g class="gm-cs">{paths}</g>{}<g class="gm-dots">{dots}</g><g class="gm-caps">{capdots}</g><g class="gm-labels" data-labels></g><g class="gm-marks" data-marks></g></svg>"#,
        v.x,
        v.y,
        v.w,
        v.h,
        map.w + 6000.0,
        map.h + 4000.0,
        map.land,
        if extra.is_empty() { String::new() } else { format!(r#"<g class="gm-cs" transform="translate(2000 0)">{extra}</g>"#) }
    )
}
fn ac_svg() -> String {
    let ac = acdata();
    let us = usmap();
    let areas: String = ac.areas.iter().enumerate().map(|(i, a)| format!(r#"<path class="gm-a" data-a="{i}" d="{}"/>"#, a.d)).collect();
    let borders: String = us.places.iter().map(|p| format!(r#"<path class="gm-border" d="{}"/>"#, p.d)).collect();
    format!(
        r#"<svg class="geo-map ac-map" data-map viewBox="0 0 1000 620" preserveAspectRatio="xMidYMid meet"><rect class="gm-sea" x="-2000" y="-2000" width="5000" height="5000"/><g class="gm-as">{areas}</g><g class="gm-borders">{borders}</g><g class="gm-labels" data-labels></g><g class="gm-marks" data-marks></g></svg>"#
    )
}
fn svg_el() -> Option<Element> {
    page().and_then(|p| qi(&p, "[data-map]"))
}
/// The map's on-screen scale (px per map unit) and where the drawing starts inside the element.
fn screen(svg: &Element, v: Vb) -> (f64, f64, f64, web_sys::DomRect) {
    let r = dom::rect(svg);
    let s = (r.width() / v.w).min(r.height() / v.h).max(1e-6);
    let ox = (r.width() - v.w * s) / 2.0;
    let oy = (r.height() - v.h * s) / 2.0;
    (s, ox, oy, r)
}
fn to_map(svg: &Element, cx: f64, cy: f64) -> [f64; 2] {
    let v = VIEW.with(|x| x.get().0);
    let (s, ox, oy, r) = screen(svg, v);
    [v.x + (cx - r.left() - ox) / s, v.y + (cy - r.top() - oy) / s]
}
fn apply_view() {
    let Some(svg) = svg_el() else { return };
    let (v, base) = VIEW.with(|x| x.get());
    if v.w <= 0.0 {
        return;
    }
    let _ = svg.set_attribute("viewBox", &format!("{} {} {} {}", v.x, v.y, v.w, v.h));
    let (s, ..) = screen(&svg, v);
    dom::style(&svg, "--z", &format!("{s}"));
    dom::toggle(&svg, "zoomed", v.w < base.w * 0.55);
}
fn set_view(v: Vb) {
    VIEW.with(|x| {
        let (_, base) = x.get();
        x.set((v, base));
    });
    apply_view();
}
fn zoom_by(f: f64, at: Option<[f64; 2]>) {
    let (v, base) = VIEW.with(|x| x.get());
    if v.w <= 0.0 || svg_el().is_none() {
        return;
    }
    let nw = (v.w * f).clamp(base.w / 40.0, base.w * 1.6);
    let k = nw / v.w;
    let [ax, ay] = at.unwrap_or([v.x + v.w / 2.0, v.y + v.h / 2.0]);
    set_view(Vb { x: ax - (ax - v.x) * k, y: ay - (ay - v.y) * k, w: nw, h: v.h * k });
}
fn reset_view() {
    let (_, base) = VIEW.with(|x| x.get());
    set_view(base);
}
/// Zoom to a box (with some room around it), never closer than `min_w` wide.
fn focus_box(b: [f64; 4], min_w: f64) {
    let (_, base) = VIEW.with(|x| x.get());
    let aspect = base.h / base.w;
    let (cx, cy) = ((b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0);
    let mut w = ((b[2] - b[0]) * 1.5).max(min_w);
    let h = ((b[3] - b[1]) * 1.5).max(w * aspect);
    w = w.max(h / aspect);
    set_view(Vb { x: cx - w / 2.0, y: cy - w * aspect / 2.0, w, h: w * aspect });
}

/// Paint the map's places from the game state.
fn paint_places(classes: &HashMap<String, String>, fills: &HashMap<String, String>) {
    let Some(svg) = svg_el() else { return };
    for el in qa(&svg, "[data-id]") {
        let id = dom::data_s(&el, "id");
        let base = if dom::tag(&el) == "circle" { "gm-dot" } else { "gm-c" };
        let cls = match classes.get(&id) {
            Some(c) if c.is_empty() => base.to_string(),
            Some(c) => format!("{base} {c}"),
            None => format!("{base} out"),
        };
        if el.get_attribute("class").as_deref() != Some(cls.as_str()) {
            let _ = el.set_attribute("class", &cls);
        }
        match fills.get(&id) {
            Some(f) => dom::style(&el, "fill", f),
            None => {
                if el.has_attribute("style") {
                    let _ = el.remove_attribute("style");
                }
            }
        }
    }
}
fn set_svg_group(sel: &str, html: &str) {
    if let Some(g) = svg_el().and_then(|s| qi(&s, sel)) {
        g.set_inner_html(html);
    }
}
fn label(x: f64, y: f64, text: &str, cls: &str) -> String {
    format!(r#"<text class="gm-label {cls}" x="{x}" y="{y}">{}</text>"#, esc(text))
}
/// Where a place's label goes on this map (Oceania's wrapped islands on the right).
fn lp_of(region: &str, p: &Place) -> [f64; 2] {
    if wraps(region, p) && p.lp[0] < 300.0 {
        [p.lp[0] + 2000.0, p.lp[1]]
    } else {
        p.lp
    }
}
fn cp_of(region: &str, p: &Place, c: [f64; 2]) -> [f64; 2] {
    if wraps(region, p) && c[0] < 300.0 {
        [c[0] + 2000.0, c[1]]
    } else {
        c
    }
}

// ---------------------------------------------------------------- events
/// Typing through an input method (Chinese characters from pinyin) that hasn't put its text in yet.
fn composing(e: &Event) -> bool {
    js::get(e.as_ref(), "isComposing").as_bool() == Some(true)
}
fn bind(sc: &Scope, page: &Element) {
    sc.on(page, "click", on_click);
    sc.on(page, "input", |e| {
        if composing(&e) {
            return;
        }
        if let Some(i) = dom::closest(&e, "[data-live]") {
            live_input_changed(&i, false);
        }
    });
    // The input method put its characters in: check them now.
    sc.on(page, "compositionend", |e| {
        if let Some(i) = dom::closest(&e, "[data-live]") {
            live_input_changed(&i, false);
        }
    });
    sc.on(page, "keydown", |e| {
        if dom::key(&e) != "Enter" || composing(&e) {
            return;
        }
        if let Some(i) = dom::closest(&e, "[data-live]") {
            e.prevent_default();
            // Enter in an empty box moves on when the round is over.
            if dom::val(&i).trim().is_empty() {
                if let Some(b) = self::page().and_then(|p| qi(&p, "[data-next]")) {
                    dom::click(&b);
                }
                return;
            }
            live_input_changed(&i, true);
        }
    });
    sc.on(page, "submit", |e| {
        e.prevent_default();
        if let Some(f) = dom::closest(&e, "[data-guess-form]") {
            if let Some(i) = qi(&f, "[data-guess-input]") {
                let v = dom::val(&i);
                if globle_guess(&v) {
                    dom::set_val(&i, "");
                }
                dom::focus(&i);
            }
            return;
        }
        if let Some(f) = dom::closest(&e, "[data-answer-form]") {
            let v = qi(&f, "[data-answer-input]").map(|i| dom::val(&i)).unwrap_or_default();
            if with(|s| matches!(s.game, Some(Game::Ac(_)))) {
                ac_name_answer(v);
            } else {
                one_answer(v);
            }
        }
    });
    sc.on(page, "change", |e| {
        if let Some(c) = dom::closest(&e, "[data-timed]") {
            let on = dom::checked(&c);
            with(|s| s.timed = on);
        }
        if let Some(c) = dom::closest(&e, "[data-py]") {
            set_geo_flag("py", dom::checked(&c));
        }
    });
    if let Some(svg) = qi(page, "[data-map]") {
        sc.on(&svg, "wheel", |e| {
            let Some(w) = e.dyn_ref::<web_sys::WheelEvent>() else { return };
            e.prevent_default();
            let Some(svg) = svg_el() else { return };
            let at = to_map(&svg, w.client_x() as f64, w.client_y() as f64);
            let dy = match w.delta_mode() {
                1 => w.delta_y() * 30.0,
                2 => w.delta_y() * 300.0,
                _ => w.delta_y(),
            };
            zoom_by((dy * if w.ctrl_key() { 0.01 } else { 0.0018 }).exp(), Some(at));
        });
        sc.on(&svg, "pointerdown", |e| {
            let Some(p) = e.dyn_ref::<web_sys::PointerEvent>() else { return };
            if p.button() != 0 {
                return;
            }
            let vb = VIEW.with(|x| x.get().0);
            DRAG.with(|d| *d.borrow_mut() = Some(Drag { sx: p.client_x() as f64, sy: p.client_y() as f64, vb, moved: false, pid: p.pointer_id() }));
        });
        sc.on(&svg, "pointermove", |e| {
            let Some(p) = e.dyn_ref::<web_sys::PointerEvent>() else { return };
            let Some(svg) = svg_el() else { return };
            let upd = DRAG.with(|d| {
                let mut d = d.borrow_mut();
                let dr = d.as_mut()?;
                let (dx, dy) = (p.client_x() as f64 - dr.sx, p.client_y() as f64 - dr.sy);
                if !dr.moved && dx.hypot(dy) < 5.0 {
                    return None;
                }
                let first = !dr.moved;
                dr.moved = true;
                Some((dr.vb, dx, dy, first, dr.pid))
            });
            let Some((vb, dx, dy, first, pid)) = upd else { return };
            if first {
                let _ = svg.set_pointer_capture(pid);
                dom::add_class(&svg, "dragging");
            }
            let (s, ..) = screen(&svg, vb);
            set_view(Vb { x: vb.x - dx / s, y: vb.y - dy / s, ..vb });
        });
        let end = |_: Event| {
            let moved = DRAG.with(|d| d.borrow_mut().take().is_some_and(|d| d.moved));
            if moved {
                SUPPRESS.with(|s| s.set(true));
                dom::later(0.0, || SUPPRESS.with(|s| s.set(false)));
                if let Some(svg) = svg_el() {
                    dom::remove_class(&svg, "dragging");
                }
            }
        };
        sc.on(&svg, "pointerup", end);
        sc.on(&svg, "pointercancel", end);
    }
    sc.on(&dom::win(), "resize", |_| apply_view());
}

fn on_click(e: Event) {
    if dom::closest(&e, "[data-geo-back]").is_some() {
        super::cards::back_to_list();
        return;
    }
    if dom::closest(&e, "[data-geo-hub]").is_some() {
        to_hub();
        return;
    }
    if let Some(b) = dom::closest(&e, "[data-region]") {
        let r = dom::data_s(&b, "region");
        with(|s| s.region = r);
        super::cards::show_geo();
        return;
    }
    if let Some(b) = dom::closest(&e, "[data-lang]") {
        set_geo_flag("zh", dom::data_s(&b, "lang") == "zh");
        super::cards::show_geo();
        return;
    }
    if let Some(b) = dom::closest(&e, "[data-choice]") {
        let on = dom::data_s(&b, "choice") == "1";
        with(|s| s.choice = on);
        super::cards::show_geo();
        return;
    }
    if let Some(b) = dom::closest(&e, "[data-start]") {
        let v = dom::data_s(&b, "start");
        let (k, a) = v.split_once(':').unwrap_or((&v, ""));
        start(k.to_string(), a.to_string());
        return;
    }
    if let Some(b) = dom::closest(&e, "[data-zoom]") {
        match dom::data_s(&b, "zoom").as_str() {
            "in" => zoom_by(0.6, None),
            "out" => zoom_by(1.0 / 0.6, None),
            _ => reset_view(),
        }
        return;
    }
    if dom::closest(&e, "[data-again]").is_some() {
        restart();
        return;
    }
    if dom::closest(&e, "[data-giveup]").is_some() {
        give_up();
        return;
    }
    if dom::closest(&e, "[data-next]").is_some() {
        next();
        return;
    }
    if dom::closest(&e, "[data-skip]").is_some() {
        skip();
        return;
    }
    if let Some(b) = dom::closest(&e, "[data-opt]") {
        one_choice(js::plus(&dom::data_s(&b, "opt")) as usize);
        return;
    }
    if dom::closest(&e, "[data-override]").is_some() {
        one_override();
        return;
    }
    if let Some(b) = dom::closest(&e, "[data-hilo]") {
        hilo_pick(dom::data_s(&b, "hilo") == "up");
        return;
    }
    if let Some(b) = dom::closest(&e, "[data-pick-state]") {
        ac_pick_state(dom::data_s(&b, "pick-state"));
        return;
    }
    if dom::closest(&e, "[data-study-all]").is_some() {
        with(|s| {
            match &mut s.game {
                Some(Game::Study(st)) => st.all = !st.all,
                Some(Game::Ac(a)) if a.mode == AcMode::Explore => a.all = !a.all,
                _ => {}
            }
        });
        refresh();
        return;
    }
    if dom::closest(&e, "[data-study-clear]").is_some() {
        with(|s| {
            match &mut s.game {
                Some(Game::Study(st)) => {
                    st.seen.clear();
                    st.sel = None;
                    st.all = false;
                }
                Some(Game::Ac(a)) if a.mode == AcMode::Explore => {
                    a.seen.clear();
                    a.sel.clear();
                    a.sel_label.clear();
                    a.all = false;
                }
                _ => {}
            }
        });
        refresh();
        return;
    }
    if dom::closest(&e, "[data-map]").is_none() || SUPPRESS.with(|s| s.get()) {
        return;
    }
    // A click on the map.
    if with(|s| matches!(s.game, Some(Game::Pin(_)))) {
        if let (Some(svg), Some(m)) = (svg_el(), dom::mouse(&e)) {
            pin_click(to_map(&svg, m.client_x() as f64, m.client_y() as f64));
        }
        return;
    }
    if let Some(a) = dom::closest(&e, "[data-a]") {
        ac_click(js::plus(&dom::data_s(&a, "a")) as usize);
        return;
    }
    if let Some(p) = dom::closest(&e, "[data-id]") {
        let id = dom::data_s(&p, "id");
        if with(|s| matches!(s.game, Some(Game::Study(_)))) {
            study_click(&id);
        } else {
            find_click(&id);
        }
    }
}

/// Keep a Geography setting (the Chinese mode, pinyin) in the data.
fn set_geo_flag(key: &str, on: bool) {
    let key = key.to_string();
    store::commit_with(SILENT, move |d| {
        if !d.g("geo").is_object() {
            d.set("geo", json!({}));
        }
        d.gm("geo").set(&key, Value::Bool(on));
    });
}

/// Redraw the stats and panel, and paint the map, from the game state.
fn refresh() {
    let parts = G.with(|g| {
        let g = g.borrow();
        let game = g.game.as_ref()?;
        Some((stats_html(game), panel_html(game)))
    });
    let Some((stats, panel)) = parts else { return };
    let Some(p) = page() else { return };
    if let Some(s) = qi(&p, "[data-stats]") {
        s.set_inner_html(&stats);
    }
    if let Some(pn) = qi(&p, "[data-panel]") {
        if pn.inner_html() != panel {
            pn.set_inner_html(&panel);
            if let Some(af) = qi(&pn, "[autofocus]") {
                dom::raf(move || dom::focus(&af));
            }
        }
    }
    paint();
}
fn paint() {
    let flags = G.with(|g| match &g.borrow().game {
        Some(Game::All(a)) if a.cat == Cat::Flags => {
            paint_flags(a);
            true
        }
        _ => false,
    });
    if flags {
        return;
    }
    let p = G.with(|g| {
        let g = g.borrow();
        let game = g.game.as_ref()?;
        Some(paint_spec(game))
    });
    let Some(p) = p else { return };
    if let Some(ac) = p.areas {
        if let Some(svg) = svg_el() {
            for el in qa(&svg, "[data-a]") {
                let i = js::plus(&dom::data_s(&el, "a")) as usize;
                let c = ac.get(&i).map(|c| format!("gm-a {c}")).unwrap_or_else(|| "gm-a".into());
                if el.get_attribute("class").as_deref() != Some(c.as_str()) {
                    let _ = el.set_attribute("class", &c);
                }
            }
        }
    } else if p.places {
        paint_places(&p.classes, &p.fills);
    }
    set_svg_group("[data-labels]", &p.labels);
    set_svg_group("[data-marks]", &p.marks);
    if let Some(svg) = svg_el() {
        for c in qa(&svg, "[data-cap]") {
            let id = dom::data_s(&c, "cap");
            dom::toggle(&c, "on", p.caps.contains(&id));
            dom::toggle(&c, "miss", p.caps_miss.contains(&id));
        }
    }
}
#[derive(Default)]
struct PaintSpec {
    places: bool,
    classes: HashMap<String, String>,
    fills: HashMap<String, String>,
    labels: String,
    marks: String,
    caps: HashSet<String>,
    caps_miss: HashSet<String>,
    areas: Option<HashMap<usize, &'static str>>,
}
fn region_classes(map: &MapData, region: &str) -> HashMap<String, String> {
    map.places.iter().filter(|p| in_region(p, region)).map(|p| (p.id.clone(), String::new())).collect()
}
fn paint_spec(g: &Game) -> PaintSpec {
    let mut s = PaintSpec { places: true, ..Default::default() };
    match g {
        Game::All(a) => {
            s.classes = region_classes(&a.map, &a.region);
            for (k, &i) in a.items.iter().enumerate() {
                let p = &a.map.places[i];
                match (&a.found[k], a.done) {
                    (Some(text), _) => {
                        s.classes.insert(p.id.clone(), "found".into());
                        if a.cat == Cat::Caps {
                            s.caps.insert(p.id.clone());
                            let c = cp_of(&a.region, p, p.cp.first().copied().unwrap_or(p.lp));
                            s.labels.push_str(&label(c[0], c[1], text, "cap"));
                        } else {
                            let c = lp_of(&a.region, p);
                            s.labels.push_str(&label(c[0], c[1], &pname(p, a.zh), ""));
                        }
                    }
                    (None, true) => {
                        s.classes.insert(p.id.clone(), "miss".into());
                        if a.cat == Cat::Caps {
                            s.caps_miss.insert(p.id.clone());
                            let c = cp_of(&a.region, p, p.cp.first().copied().unwrap_or(p.lp));
                            s.labels.push_str(&label(c[0], c[1], pcaps(p, a.zh).first().map(|x| x.as_str()).unwrap_or(""), "cap miss"));
                        } else {
                            let c = lp_of(&a.region, p);
                            s.labels.push_str(&label(c[0], c[1], &pname(p, a.zh), "miss"));
                        }
                    }
                    _ => {}
                }
            }
        }
        Game::Find(f) => {
            s.classes = region_classes(&f.map, &f.region);
            for &(i, w) in &f.results {
                s.classes.insert(f.map.places[i].id.clone(), ["r0", "r1", "r2", "miss"][w.min(3) as usize].into());
            }
            if let Some(w) = f.last_wrong {
                let p = &f.map.places[w];
                s.classes.insert(p.id.clone(), "flash".into());
                let c = lp_of(&f.region, p);
                s.labels.push_str(&label(c[0], c[1], &pname(p, f.zh), "wrong"));
            }
            if f.reveal {
                if let Some(&t) = f.queue.get(f.idx) {
                    let p = &f.map.places[t];
                    s.classes.insert(p.id.clone(), "reveal".into());
                    let c = lp_of(&f.region, p);
                    s.labels.push_str(&label(c[0], c[1], &pname(p, f.zh), "miss"));
                }
            }
            if f.done {
                for &(i, w) in &f.results {
                    if w >= 3 {
                        let p = &f.map.places[i];
                        let c = lp_of(&f.region, p);
                        s.labels.push_str(&label(c[0], c[1], &pname(p, f.zh), "miss"));
                    }
                }
            }
        }
        Game::Pin(p) => {
            s.classes = region_classes(&p.map, &p.region);
            if let Some(sh) = p.cur.as_ref() {
                let pl = &p.map.places[sh.item];
                s.classes.insert(pl.id.clone(), "target".into());
                s.marks = pin_marks(sh, pl, true, p.zh);
            }
            if p.done {
                for sh in &p.shots {
                    s.marks.push_str(&pin_marks(sh, &p.map.places[sh.item], false, p.zh));
                }
            }
        }
        Game::Globle(gl) => {
            let w = world();
            s.classes = region_classes(&w, "world");
            let last = gl.guesses.last().map(|x| x.0);
            for &(i, km) in &gl.guesses {
                let p = &w.places[i];
                s.classes.insert(p.id.clone(), if Some(i) == last { "guessed last".into() } else { "guessed".into() });
                s.fills.insert(p.id.clone(), heat(km));
            }
            if gl.won || gl.gave_up {
                let p = &w.places[gl.target];
                s.classes.insert(p.id.clone(), if gl.won { "found".into() } else { "target".into() });
                s.fills.remove(&p.id);
                s.labels.push_str(&label(p.lp[0], p.lp[1], &pname(p, gl.zh), "big"));
            }
            if let Some(l) = last {
                let p = &w.places[l];
                if l != gl.target {
                    s.labels.push_str(&label(p.lp[0], p.lp[1], &pname(p, gl.zh), ""));
                }
            }
        }
        Game::Nb(n) => {
            let w = world();
            s.classes = region_classes(&w, "world");
            let t = &w.places[n.target];
            s.classes.insert(t.id.clone(), "target".into());
            s.labels.push_str(&label(t.lp[0], t.lp[1], &pname(t, n.zh), "big"));
            for (k, &i) in n.nb.iter().enumerate() {
                let p = &w.places[i];
                if n.found[k] {
                    s.classes.insert(p.id.clone(), "found".into());
                    s.labels.push_str(&label(p.lp[0], p.lp[1], &pname(p, n.zh), ""));
                } else if n.done {
                    s.classes.insert(p.id.clone(), "miss".into());
                    s.labels.push_str(&label(p.lp[0], p.lp[1], &pname(p, n.zh), "miss"));
                }
            }
        }
        Game::Ac(a) => {
            s.places = false;
            s.areas = Some(ac_area_classes(a));
            s.labels = ac_labels(a);
        }
        Game::Study(st) => {
            s.classes = region_classes(&st.map, &st.region);
            for &i in &st.seen {
                s.classes.insert(st.map.places[i].id.clone(), "seen".into());
            }
            let shown: &[usize] = if st.all { &st.items } else { &st.seen };
            for &i in shown {
                if Some(i) != st.sel {
                    s.labels.push_str(&study_label(st, i, "", &mut s.caps));
                }
            }
            // The one clicked last: highlighted, its label bigger and on top.
            if let Some(i) = st.sel {
                s.classes.insert(st.map.places[i].id.clone(), "target".into());
                s.labels.push_str(&study_label(st, i, "big", &mut s.caps));
            }
        }
        Game::One(_) | Game::HiLo(_) => s.places = false,
    }
    s
}
fn paint_flags(a: &AllG) {
    let Some(p) = page() else { return };
    for f in qa(&p, "[data-fk]") {
        let k = js::plus(&dom::data_s(&f, "fk")) as usize;
        let Some(&i) = a.items.get(k) else { continue };
        let name = pname(&a.map.places[i], a.zh);
        let (cls, text) = match (&a.found[k], a.done) {
            (Some(_), _) => ("found", name.as_str()),
            (None, true) => ("miss", name.as_str()),
            _ => ("", ""),
        };
        let _ = f.set_attribute("class", cls);
        if let Some(c) = qi(&f, "figcaption") {
            if c.text_content().unwrap_or_default() != text {
                dom::text(&c, text);
            }
        }
    }
}
fn heat(km: f64) -> String {
    if km <= 0.0 {
        return "hsl(0 80% 30%)".into();
    }
    let t = (km / 13000.0).clamp(0.0, 1.0).powf(0.6);
    format!("hsl({} 88% {}%)", num((t * 50.0).round()), num((36.0 + t * 52.0).round()))
}

fn stats_html(g: &Game) -> String {
    match g {
        Game::All(a) => format!(
            r#"<span class="geo-stat"><b data-count>{}</b> / {}</span>{}{}"#,
            a.count(),
            a.items.len(),
            if a.limit > 0.0 { format!(r#"<span class="geo-stat timer">{}<b data-timer>{}</b></span>"#, icon("timer", 15), fmt_secs(a.limit - a.elapsed())) } else { format!(r#"<span class="geo-stat timer">{}<b data-timer>{}</b></span>"#, icon("timer", 15), fmt_secs(a.elapsed())) },
            if a.done { String::new() } else { r#"<button class="btn sm" data-giveup>Give up</button>"#.into() }
        ),
        Game::Find(f) => {
            let right = f.results.iter().filter(|r| r.1 < 3).count();
            format!(
                r#"<span class="geo-stat">{} / {}</span><span class="geo-stat">Score <b>{}%</b></span>{}"#,
                (f.idx + 1).min(f.queue.len()),
                f.queue.len(),
                if f.results.is_empty() { 100 } else { right * 100 / f.results.len() },
                if f.done { String::new() } else { r#"<button class="btn sm" data-skip>Skip</button>"#.into() }
            )
        }
        Game::One(o) => {
            let right = o.results.iter().filter(|r| r.1).count();
            format!(r#"<span class="geo-stat">{} / {}</span><span class="geo-stat">Right <b>{right}</b></span>"#, (o.idx + 1).min(o.queue.len()), o.queue.len())
        }
        Game::Pin(p) => format!(r#"<span class="geo-stat">Round {} / {}</span><span class="geo-stat">Points <b>{}</b></span>"#, (p.idx + 1).min(p.queue.len()), p.queue.len(), num(p.shots.iter().map(|s| s.pts).sum::<f64>())),
        Game::Globle(gl) => format!(
            r#"<span class="geo-stat">Guesses <b>{}</b></span>{}"#,
            gl.guesses.len(),
            if gl.won || gl.gave_up { r#"<button class="btn sm primary" data-again data-next>New country</button>"#.to_string() } else { r#"<button class="btn sm" data-giveup>Give up</button>"#.to_string() }
        ),
        Game::Nb(n) => format!(
            r#"<span class="geo-stat"><b>{}</b> / {} found</span><span class="geo-stat">Streak <b>{}</b></span>{}"#,
            n.found.iter().filter(|x| **x).count(),
            n.nb.len(),
            n.streak,
            if n.done { r#"<button class="btn sm primary" data-next>Next country</button>"#.to_string() } else { r#"<button class="btn sm" data-giveup>Give up</button>"#.to_string() }
        ),
        Game::HiLo(h) => format!(r#"<span class="geo-stat">Streak <b>{}</b></span>"#, h.streak),
        Game::Ac(a) => ac_stats(a),
        Game::Study(st) => study_stats(st),
    }
}
fn panel_html(g: &Game) -> String {
    match g {
        Game::All(a) => all_panel(a),
        Game::Find(f) => find_panel(f),
        Game::One(o) => one_panel(o),
        Game::Pin(p) => pin_panel(p),
        Game::Globle(gl) => globle_panel(gl),
        Game::Nb(n) => nb_panel(n),
        Game::HiLo(h) => hilo_panel(h),
        Game::Ac(a) => ac_panel(a),
        Game::Study(st) => study_panel(st),
    }
}
fn done_buttons() -> String {
    r#"<div class="geo-actions"><button class="btn" data-geo-hub>Back to Geography</button><button class="btn primary" data-again autofocus>Play again</button></div>"#.into()
}
/// After a map quiz: the usual buttons, and one to study that map.
fn done_buttons_study(cat: Cat) -> String {
    format!(
        r#"<div class="geo-actions"><button class="btn" data-geo-hub>Back to Geography</button><button class="btn" data-start="study:{}">{}Study the map</button><button class="btn primary" data-again autofocus>Play again</button></div>"#,
        cat.key(),
        icon("book", 15)
    )
}
/// After an area code quiz: the usual buttons, and one to study the area code map.
fn done_buttons_ac() -> String {
    format!(
        r#"<div class="geo-actions"><button class="btn" data-geo-hub>Back to Geography</button><button class="btn" data-start="ac:study">{}Study the map</button><button class="btn primary" data-again autofocus>Play again</button></div>"#,
        icon("book", 15)
    )
}
fn missed_list(title: &str, items: &[String]) -> String {
    if items.is_empty() {
        return String::new();
    }
    format!(r#"<div class="geo-missed"><h3>{title} <span class="qcount">{}</span></h3><ul>{}</ul></div>"#, items.len(), items.iter().map(|x| format!("<li>{x}</li>")).collect::<String>())
}

/// Text typed into a "type them in" box (Name them all, Neighbors, area codes).
fn live_input_changed(input: &Element, enter: bool) {
    let text = dom::val(input);
    let accepted = with(|s| match &mut s.game {
        Some(Game::All(a)) => all_try(a, &text, enter),
        Some(Game::Nb(n)) => nb_try(n, &text),
        Some(Game::Ac(a)) => ac_live(a, &text),
        _ => Try::No,
    });
    match accepted {
        Try::Yes => {
            dom::set_val(input, "");
            dom::add_class(input, "ok");
            let i = input.clone();
            dom::later(350.0, move || dom::remove_class(&i, "ok"));
            after_answer();
        }
        Try::Wait => {
            // "Niger" could still become "Nigeria": take it if nothing more is typed.
            let i = input.clone();
            let t = LATER.with(|l| {
                l.borrow_mut().take();
                dom::timeout(900.0, move || {
                    if dom::val(&i) == text {
                        live_input_changed(&i, true);
                    }
                })
            });
            LATER.with(|l| *l.borrow_mut() = Some(t));
        }
        Try::Bad => {
            dom::add_class(input, "bad");
            let i = input.clone();
            dom::later(400.0, move || {
                dom::remove_class(&i, "bad");
                dom::set_val(&i, "");
            });
        }
        Try::Show => refresh(),
        Try::Hint(msg) => toast(&msg),
        Try::No => {}
    }
}
enum Try {
    Yes,
    Wait,
    Bad,
    Show,
    /// Not taken: say why (names that sound the same need their tones).
    Hint(String),
    No,
}
/// After a right answer: redraw, and finish the game if that was the last one.
fn after_answer() {
    let finished = with(|s| match &mut s.game {
        Some(Game::All(a)) if !a.done && a.count() == a.items.len() => Some(finish_all(a)),
        _ => None,
    });
    if let Some(Some((key, sc, t))) = finished {
        let new_best = save_best(&key, sc, t);
        refresh();
        if new_best {
            toast("New best score!");
        }
        disable_live();
        return;
    }
    refresh();
}
fn disable_live() {
    if let Some(i) = page().and_then(|p| qi(&p, "[data-live]")) {
        let _ = i.set_attribute("disabled", "");
        let _ = i.set_attribute("placeholder", "Finished");
    }
}

// ================================================================ Name them all
fn new_all(region: &str, cat: Cat, timed: bool) -> Game {
    let map = map_for(region);
    let zh = zh_on();
    let items = items_for(&map, region, cat);
    let mut answers = vec![];
    let mut zans = vec![];
    let acat = if cat == Cat::Flags { Cat::Names } else { cat };
    for (k, &i) in items.iter().enumerate() {
        for a in answers_of(&map.places[i], acat) {
            let na = norm(a);
            if !na.is_empty() {
                answers.push((na, k));
            }
        }
        for f in zforms(&map.places[i], acat) {
            zans.push((f, k));
        }
    }
    let n = items.len() as f64;
    // About Sporcle's pace: 15 minutes for the world, a bit more per place for a continent or the states.
    let per = if map.flat() { 9.0 } else if region == "world" { 4.6 } else { 6.0 };
    let limit = if timed { ((n * per / 60.0).ceil() * 60.0).max(120.0) } else { 0.0 };
    Game::All(AllG { found: vec![None; items.len()], map, region: region.into(), cat, zh, items, answers, zans, limit, used: 0.0, since: js::now(), done: false })
}
/// A name typed in the Chinese mode (characters or pinyin).
fn all_try_zh(a: &mut AllG, text: &str, enter: bool) -> Try {
    let t = ztyped(text);
    if matches!(t, ZTyped::Empty) {
        return Try::No;
    }
    let matched: Vec<(usize, String)> = a.zans.iter().filter(|(f, k)| a.found[*k].is_none() && zmatch(&t, f)).map(|(f, k)| (*k, f.han.clone())).collect();
    if matched.is_empty() {
        return Try::No;
    }
    let mut hits: Vec<usize> = matched.iter().map(|x| x.0).collect();
    hits.sort_unstable();
    hits.dedup();
    // Pinyin without tones for names that sound the same (山西 Shānxī, 陕西 Shǎnxī): the tones decide.
    let mut hans: Vec<&str> = matched.iter().map(|x| x.1.as_str()).collect();
    hans.sort_unstable();
    hans.dedup();
    if hans.len() > 1 && toneless(&t) {
        if !enter {
            return Try::No;
        }
        let which: Vec<String> = hits
            .iter()
            .map(|&k| {
                let p = &a.map.places[a.items[k]];
                let z = if a.cat == Cat::Caps { p.zh.c.first().cloned().unwrap_or_default() } else { p.zh.n.clone() };
                format!("{} {}", z[0], z[1])
            })
            .collect();
        return Try::Hint(format!("Add the tones (like shan1xi1): {}?", which.join(" or ")));
    }
    // A longer name could still be coming (刚果 → 刚果民主共和国): wait for more typing.
    let longer = a.zans.iter().any(|(f, k)| {
        a.found[*k].is_none()
            && !hits.contains(k)
            && match &t {
                ZTyped::Han(h) => f.han.chars().count() > h.chars().count() && f.han.starts_with(h.as_str()),
                // With tones typed, only a longer name with those tones (shan1xi1 isn't 陕西省 Shǎnxī Shěng).
                ZTyped::Py(l, tn) => f.letters.len() > l.len() && f.letters.starts_with(l.as_str()) && (tn.is_empty() || f.tones.starts_with(tn.as_str())),
                ZTyped::Empty => false,
            }
    });
    if longer && !enter {
        return Try::Wait;
    }
    for k in hits {
        let p = &a.map.places[a.items[k]];
        let shown = match a.cat {
            Cat::Caps => matched.iter().find(|x| x.0 == k).map(|x| p.zh.c.iter().chain(p.zh.ca.iter()).find(|z| han_key(&z[0]) == x.1).map(|z| z[0].clone()).unwrap_or_else(|| x.1.clone())).unwrap_or_default(),
            _ => pname(p, true),
        };
        a.found[k] = Some(shown);
    }
    Try::Yes
}
fn all_try(a: &mut AllG, text: &str, enter: bool) -> Try {
    if a.done {
        return Try::No;
    }
    if a.zh {
        return all_try_zh(a, text, enter);
    }
    let t = norm(text);
    if t.is_empty() {
        return Try::No;
    }
    let hits: Vec<usize> = a.answers.iter().filter(|(x, k)| *x == t && a.found[*k].is_none()).map(|x| x.1).collect();
    if hits.is_empty() {
        return Try::No;
    }
    // "Niger" could become "Nigeria", "Bosnia" could become "Bosnia and Herzegovina": wait for more typing.
    let longer = a.answers.iter().any(|(x, k)| a.found[*k].is_none() && x.len() > t.len() && x.starts_with(&t));
    if longer && !enter {
        return Try::Wait;
    }
    for k in hits {
        let p = &a.map.places[a.items[k]];
        let shown = match a.cat {
            Cat::Caps => p.cap.iter().chain(p.ca.iter()).find(|c| norm(c) == t).cloned().unwrap_or_else(|| p.cap.first().cloned().unwrap_or_default()),
            _ => p.n.clone(),
        };
        a.found[k] = Some(shown);
    }
    Try::Yes
}
/// Stop the game; returns the best-score key and score.
fn finish_all(a: &mut AllG) -> Option<(String, f64, f64)> {
    if a.done {
        return None;
    }
    a.used = a.elapsed();
    a.since = 0.0;
    a.done = true;
    Some((format!("all:{}:{}{}", a.cat.key(), a.region, zk(a.zh)), a.count() as f64, a.items.len() as f64))
}
fn all_panel(a: &AllG) -> String {
    if !a.done {
        return format!(
            r#"<p class="geo-help muted small">{}</p>"#,
            match (a.cat, a.zh) {
                (Cat::Flags, false) => "Type the name of each flag’s country. Spelling counts, accents don’t.",
                (Cat::Caps, false) => "Type capitals. They appear on the map as you name them. Accents don’t matter.",
                (_, false) => "Type names. They fill in on the map as you go. Accents and “the” don’t matter.",
                (Cat::Flags, true) => "Type each flag’s country in Chinese: characters or pinyin (tones aren’t needed).",
                (Cat::Caps, true) => "Type capitals in Chinese: characters or pinyin. Tones are only needed for names that sound the same.",
                (_, true) => "Type names in Chinese: characters or pinyin, like 法国 or faguo. Tones are only needed for names that sound the same.",
            }
        );
    }
    let n = a.count();
    let missed: Vec<String> = a
        .items
        .iter()
        .enumerate()
        .filter(|(k, _)| a.found[*k].is_none())
        .map(|(_, &i)| {
            let p = &a.map.places[i];
            match a.cat {
                Cat::Caps => format!("{}{}", caps_html(p, a.zh, true, true), of_text(p, Cat::Caps, a.zh)),
                _ => name_html(p, a.zh, true, true),
            }
        })
        .collect();
    format!(
        r#"<div class="geo-result card"><h2>{}</h2><p class="muted">You named <b>{n}</b> of {} in {}.</p>{}{}</div>"#,
        if n == a.items.len() { "All of them!" } else if n * 10 >= a.items.len() * 8 { "Great job!" } else { "Time’s up" },
        a.items.len(),
        fmt_secs(a.used),
        done_buttons_study(a.cat),
        missed_list("Missed", &missed)
    )
}
fn give_up() {
    let r = with(|s| match &mut s.game {
        Some(Game::All(a)) => finish_all(a),
        Some(Game::Globle(g)) if !g.won => {
            g.gave_up = true;
            None
        }
        Some(Game::Nb(n)) if !n.done => {
            n.done = true;
            n.gave_up = true;
            n.rounds += 1;
            n.streak = 0;
            None
        }
        Some(Game::Ac(a)) if !a.done => {
            a.done = true;
            a.gave_up = true;
            None
        }
        _ => None,
    });
    if let Some((k, s, t)) = r {
        save_best(&k, s, t);
        disable_live();
    }
    refresh();
    globle_focus();
}
fn stop_timer() {
    TICK.with(|t| t.borrow_mut().take());
}
fn pause_timer() {
    with(|s| {
        if let Some(Game::All(a)) = &mut s.game {
            if a.since > 0.0 {
                a.used = a.elapsed();
                a.since = 0.0;
            }
        }
    });
}
fn resume_timer() {
    let run = with(|s| match &mut s.game {
        Some(Game::All(a)) if !a.done => {
            if a.since == 0.0 {
                a.since = js::now();
            }
            true
        }
        _ => false,
    });
    if !run || TICK.with(|t| t.borrow().is_some()) {
        return;
    }
    let iv = dom::interval(250.0, || {
        let st = with(|s| match &s.game {
            Some(Game::All(a)) if !a.done => Some((a.limit, a.elapsed())),
            _ => None,
        });
        let Some((limit, el)) = st else {
            stop_timer();
            return;
        };
        if let Some(t) = page().and_then(|p| qi(&p, "[data-timer]")) {
            dom::text(&t, &fmt_secs(if limit > 0.0 { limit - el } else { el }));
            if let Some(par) = t.parent_element() {
                dom::toggle(&par, "low", limit > 0.0 && limit - el < 30.0);
            }
        }
        if limit > 0.0 && el >= limit {
            let r = with(|s| match &mut s.game {
                Some(Game::All(a)) => finish_all(a),
                _ => None,
            });
            stop_timer();
            if let Some((k, s, t)) = r {
                if save_best(&k, s, t) {
                    toast("New best score!");
                }
            }
            disable_live();
            refresh();
        }
    });
    TICK.with(|t| *t.borrow_mut() = Some(iv));
}

// ================================================================ Study the map
fn new_study(region: &str, cat: Cat) -> Game {
    let map = map_for(region);
    let items = items_for(&map, region, cat);
    Game::Study(StudyG { map, region: region.into(), cat, zh: zh_on(), items, sel: None, seen: vec![], all: false })
}
fn study_click(id: &str) {
    let changed = with(|s| {
        let Some(Game::Study(st)) = &mut s.game else { return false };
        let Some(i) = st.map.idx(id) else { return false };
        if !in_region(&st.map.places[i], &st.region) {
            return false;
        }
        st.sel = Some(i);
        if st.items.contains(&i) && !st.seen.contains(&i) {
            st.seen.push(i);
        }
        true
    });
    if changed {
        refresh();
    }
}
/// A place's answer on the map: its capital at the capital's dot, otherwise its name.
fn study_label(st: &StudyG, i: usize, cls: &str, caps: &mut HashSet<String>) -> String {
    let p = &st.map.places[i];
    if st.cat == Cat::Caps && !p.cap.is_empty() {
        caps.insert(p.id.clone());
        let c = cp_of(&st.region, p, p.cp.first().copied().unwrap_or(p.lp));
        label(c[0], c[1], pcaps(p, st.zh).first().map(|x| x.as_str()).unwrap_or(""), &format!("cap {cls}"))
    } else {
        let c = lp_of(&st.region, p);
        label(c[0], c[1], &pname(p, st.zh), cls)
    }
}
fn study_stats(st: &StudyG) -> String {
    format!(
        r#"<span class="geo-stat">Seen <b>{}</b> / {}</span><button class="btn sm{}" data-study-all aria-pressed="{}">{}</button>{}<button class="btn sm primary" data-start="find:{}" title="Find it on the map, same region">Quiz me</button>"#,
        st.seen.len(),
        st.items.len(),
        if st.all { " on" } else { "" },
        st.all,
        if st.all { "Hide all" } else { "Show all" },
        if st.seen.is_empty() && !st.all { String::new() } else { r#"<button class="btn sm ghost" data-study-clear>Clear</button>"#.to_string() },
        st.cat.key()
    )
}
fn study_panel(st: &StudyG) -> String {
    let Some(i) = st.sel else {
        let what = match st.cat {
            Cat::Caps => "capital",
            Cat::Flags => "flag and name",
            Cat::Names => "name",
        };
        return format!(r#"<p class="geo-help muted">Click any {} on the map to see its {what}. Scroll to zoom in on the small ones.</p>"#, noun(&st.map));
    };
    let p = &st.map.places[i];
    let name = name_html(p, st.zh, true, true);
    let caps = (!p.cap.is_empty()).then(|| caps_html(p, st.zh, true, true));
    let flag = if p.flag.is_empty() { String::new() } else { format!(r#"<img class="{}" src="geo/{}" alt="Flag of {}">"#, if st.cat == Cat::Flags { "geo-flag-ask" } else { "geo-study-flag" }, esc(&p.flag), esc(&p.n)) };
    let main = match (st.cat, caps) {
        (Cat::Caps, Some(c)) => format!(r#"<span class="geo-study-main">{c}</span><span class="muted">capital of {name}</span>"#),
        (Cat::Caps, None) => format!(r#"<span class="geo-study-main">{name}</span><span class="muted">has no separate capital</span>"#),
        (_, Some(c)) => format!(r#"<span class="geo-study-main">{name}</span><span class="muted">capital {c}</span>"#),
        (_, None) => format!(r#"<span class="geo-study-main">{name}</span>"#),
    };
    let mut facts = vec![];
    if p.pop > 0.0 {
        facts.push(format!("{} people", fmt_pop(p.pop)));
    }
    if p.area > 0.0 {
        facts.push(format!("{} km²", fmt_int(p.area)));
    }
    format!(
        r#"<div class="geo-prompt geo-study-card" data-study-sel="{}">{flag}{main}{}</div>"#,
        esc(&p.id),
        if facts.is_empty() { String::new() } else { format!(r#"<span class="muted small">{}</span>"#, facts.join(" · ")) }
    )
}

// ================================================================ Find it on the map
fn new_find(region: &str, cat: Cat) -> Game {
    let map = map_for(region);
    let mut queue = items_for(&map, region, cat);
    shuffle(&mut queue);
    Game::Find(FindG { map, region: region.into(), cat, zh: zh_on(), queue, idx: 0, wrong: 0, results: vec![], last_wrong: None, reveal: false, done: false })
}
fn find_click(id: &str) {
    let r = with(|s| {
        let Some(Game::Find(f)) = &mut s.game else { return 0 };
        if f.done || f.reveal {
            return 0;
        }
        let Some(i) = f.map.idx(id) else { return 0 };
        if !in_region(&f.map.places[i], &f.region) {
            return 0;
        }
        let t = f.queue[f.idx];
        if i == t {
            f.results.push((t, f.wrong));
            f.last_wrong = None;
            return 1;
        }
        f.wrong += 1;
        f.last_wrong = Some(i);
        if f.wrong >= 3 {
            f.results.push((t, 3));
            f.reveal = true;
            return 2;
        }
        3
    });
    match r {
        1 => find_next(),
        2 => {
            refresh();
            schedule(1800.0, find_next);
        }
        3 => refresh(),
        _ => {}
    }
}
fn schedule(ms: f64, f: fn()) {
    let gen = with(|s| s.gen);
    let t = dom::timeout(ms, move || {
        if with(|s| s.gen) == gen {
            f();
        }
    });
    LATER.with(|l| *l.borrow_mut() = Some(t));
}
fn find_next() {
    LATER.with(|l| l.borrow_mut().take());
    let save = with(|s| {
        let Some(Game::Find(f)) = &mut s.game else { return None };
        f.idx += 1;
        f.wrong = 0;
        f.reveal = false;
        f.last_wrong = None;
        if f.idx >= f.queue.len() {
            f.done = true;
            return Some((format!("find:{}:{}{}", f.cat.key(), f.region, zk(f.zh)), f.results.iter().filter(|r| r.1 < 3).count() as f64, f.queue.len() as f64));
        }
        None
    });
    if let Some((k, s, t)) = save {
        if save_best(&k, s, t) {
            toast("New best score!");
        }
    }
    refresh();
}
fn find_panel(f: &FindG) -> String {
    if f.done {
        let right = f.results.iter().filter(|r| r.1 < 3).count();
        let first = f.results.iter().filter(|r| r.1 == 0).count();
        let missed: Vec<String> = f.results.iter().filter(|r| r.1 >= 3).map(|r| name_html(&f.map.places[r.0], f.zh, true, true)).collect();
        return format!(
            r#"<div class="geo-result card"><h2>{}</h2><p class="muted">{right} of {} found, {first} on the first try.</p>{}{}</div>"#,
            if right == f.queue.len() { "Perfect!" } else { "Finished" },
            f.queue.len(),
            done_buttons_study(f.cat),
            missed_list("Missed", &missed)
        );
    }
    let p = &f.map.places[f.queue[f.idx]];
    let ask = match f.cat {
        Cat::Names => format!("Click {}", name_html(p, f.zh, py_on(), false)),
        Cat::Caps => format!("Click the {} whose capital is {}", noun(&f.map), caps_html(p, f.zh, py_on(), false)),
        Cat::Flags => format!(r#"<img class="geo-flag-ask" src="geo/{}" alt="A flag"><span>Click the {} with this flag</span>"#, esc(&p.flag), noun(&f.map)),
    };
    let fb = if f.reveal {
        format!(r#"<span class="geo-fb wrong">It’s {}, shown in red.</span>"#, name_html(p, f.zh, true, true))
    } else if let Some(w) = f.last_wrong {
        format!(
            r#"<span class="geo-fb wrong">That’s {}. {} {} left.</span>"#,
            if f.zh { name_html(&f.map.places[w], true, true, true) } else { esc(&f.map.places[w].n) },
            3 - f.wrong,
            if 3 - f.wrong == 1 { "try" } else { "tries" }
        )
    } else if let Some(&(_, w)) = f.results.last() {
        if w < 3 {
            format!(r#"<span class="geo-fb right">{}Right</span>"#, icon("check", 15))
        } else {
            String::new()
        }
    } else {
        String::new()
    };
    format!(r#"<div class="geo-prompt">{ask}</div>{fb}"#)
}

// ================================================================ One at a time
fn new_one(region: &str, cat: Cat, choice: bool) -> Game {
    let map = map_for(region);
    let mut queue = items_for(&map, region, cat);
    shuffle(&mut queue);
    let mut g = OneG { map, region: region.into(), cat, zh: zh_on(), choice, queue, idx: 0, options: vec![], opt_py: vec![], answered: None, results: vec![], done: false };
    one_options(&mut g);
    Game::One(g)
}
fn one_options(g: &mut OneG) {
    g.options.clear();
    g.opt_py.clear();
    if !g.choice || g.idx >= g.queue.len() {
        return;
    }
    let t = g.queue[g.idx];
    let tp = &g.map.places[t];
    let zh = g.zh;
    let text = |i: usize| match g.cat {
        Cat::Caps => pcaps(&g.map.places[i], zh).first().cloned().unwrap_or_default(),
        _ => pname(&g.map.places[i], zh),
    };
    // Each option's pinyin, by its characters.
    let mut pys: HashMap<String, String> = HashMap::new();
    if zh {
        for p in &g.map.places {
            for z in std::iter::once(&p.zh.n).chain(p.zh.c.iter()) {
                pys.entry(z[0].clone()).or_insert_with(|| z[1].clone());
            }
        }
    }
    // Neighbours first (harder), then others from the same region.
    let mut near: Vec<usize> = tp.nb.iter().filter_map(|id| g.map.idx(id)).filter(|&i| in_region(&g.map.places[i], &g.region)).collect();
    shuffle(&mut near);
    let mut pool: Vec<usize> = region_items(&g.map, &g.region).into_iter().filter(|&i| i != t).collect();
    shuffle(&mut pool);
    let mut opts = vec![text(t)];
    for i in near.into_iter().take(2).chain(pool) {
        let x = text(i);
        if !x.is_empty() && !opts.contains(&x) {
            opts.push(x);
        }
        if opts.len() == 4 {
            break;
        }
    }
    shuffle(&mut opts);
    g.opt_py = opts.iter().map(|o| pys.get(o).cloned().unwrap_or_default()).collect();
    g.options = opts;
}
fn one_answer(given: String) {
    let auto = with(|s| {
        let Some(Game::One(g)) = &mut s.game else { return false };
        if g.answered.is_some() || g.done {
            return false;
        }
        let t = g.queue[g.idx];
        let p = &g.map.places[t];
        let cat = if g.cat == Cat::Flags { Cat::Names } else { g.cat };
        // A typo is forgiven, but not when what was typed is another place's name.
        let others: Vec<&Place> = region_items(&g.map, &g.region).into_iter().filter(|&i| i != t).map(|i| &g.map.places[i]).collect();
        let ok = if g.choice {
            if g.zh {
                answer_text(p, cat, true).split(" / ").any(|a| a == given)
            } else {
                answers_of(p, cat).iter().any(|a| **a == given)
            }
        } else if g.zh {
            zh_typed_ok(&given, p, cat, &others)
        } else {
            let gv = norm(&given);
            let exact = answers_of(p, cat).iter().any(|a| norm(a) == gv);
            exact || (typed_ok(&given, &answers_of(p, cat)) && !others.iter().any(|o| answers_of(o, cat).iter().any(|a| norm(a) == gv)))
        };
        g.answered = Some((ok, given.clone()));
        g.results.push((g.queue[g.idx], ok, given));
        ok
    });
    refresh();
    if auto {
        schedule(1000.0, next);
    }
}
fn one_choice(i: usize) {
    let opt = with(|s| match &s.game {
        Some(Game::One(g)) if g.answered.is_none() => g.options.get(i).cloned(),
        _ => None,
    });
    if let Some(o) = opt {
        one_answer(o);
    }
}
fn one_override() {
    with(|s| {
        if let Some(Game::One(g)) = &mut s.game {
            if let Some(a) = &mut g.answered {
                a.0 = true;
            }
            if let Some(r) = g.results.last_mut() {
                r.1 = true;
            }
        }
    });
    next();
}
fn one_next(g: &mut OneG) -> Option<(String, f64, f64)> {
    if g.answered.is_none() {
        return None;
    }
    g.answered = None;
    g.idx += 1;
    if g.idx >= g.queue.len() {
        g.done = true;
        return Some((format!("one:{}:{}{}", g.cat.key(), g.region, zk(g.zh)), g.results.iter().filter(|r| r.1).count() as f64, g.queue.len() as f64));
    }
    one_options(g);
    None
}
fn outline_svg(p: &Place, dot: bool) -> String {
    format!(
        r#"<svg class="geo-outline" viewBox="0 0 200 200" aria-hidden="true"><path d="{}"/>{}</svg>"#,
        p.o,
        if dot { p.ocp.iter().map(|c| format!(r#"<circle cx="{}" cy="{}" r="4.5"/>"#, c[0], c[1])).collect::<String>() } else { String::new() }
    )
}
fn one_panel(g: &OneG) -> String {
    if g.done {
        let right = g.results.iter().filter(|r| r.1).count();
        let missed: Vec<String> = g
            .results
            .iter()
            .filter(|r| !r.1)
            .map(|r| {
                let p = &g.map.places[r.0];
                format!("{}{}", answer_html(p, g.cat, g.zh), of_text(p, g.cat, g.zh))
            })
            .collect();
        return format!(
            r#"<div class="geo-result card"><h2>{}</h2><p class="muted">{right} of {} right.</p>{}{}</div>"#,
            if right == g.queue.len() { "Perfect!" } else { "Finished" },
            g.queue.len(),
            done_buttons_study(g.cat),
            missed_list("Missed", &missed)
        );
    }
    let p = &g.map.places[g.queue[g.idx]];
    let answered = g.answered.is_some();
    let n = noun(&g.map);
    let (figure, q) = match g.cat {
        Cat::Names => (outline_svg(p, false), format!("Which {n} is this?")),
        Cat::Caps => (outline_svg(p, answered), format!("What is the capital of {}?", name_html(p, g.zh, py_on(), false))),
        Cat::Flags => (
            format!(r#"<img class="geo-flag-big" src="geo/{}" alt="A flag">{}"#, esc(&p.flag), if answered { outline_svg(p, false) } else { String::new() }),
            format!("Which {n} has this flag?"),
        ),
    };
    let answer = answer_html(p, g.cat, g.zh);
    let input = if g.choice {
        format!(
            r#"<div class="geo-opts">{}</div>"#,
            g.options
                .iter()
                .enumerate()
                .map(|(i, o)| {
                    let cls = match &g.answered {
                        Some(_) if answer_text(p, g.cat, g.zh).split(" / ").any(|x| x == o) => "right",
                        Some((_, gv)) if gv == o => "wrong",
                        Some(_) => "dim",
                        None => "",
                    };
                    let py = g.opt_py.get(i).filter(|x| g.zh && !x.is_empty() && (answered || py_on())).map(|x| format!(r#" <small class="geo-py">{}</small>"#, esc(x))).unwrap_or_default();
                    format!(
                        r#"<button class="test-opt {cls}" data-opt="{i}" {}><kbd>{}</kbd><span class="to-text"{}>{}{py}</span></button>"#,
                        if answered { "disabled" } else { "" },
                        i + 1,
                        if g.zh { r#" lang="zh-CN""# } else { "" },
                        esc(o)
                    )
                })
                .collect::<String>()
        )
    } else if answered {
        String::new()
    } else {
        format!(
            r#"<form class="geo-answer" data-answer-form><input type="text" data-answer-input autocomplete="off" spellcheck="false" placeholder="{}" aria-label="Your answer" autofocus><button class="btn primary" type="submit">Check</button><button class="btn ghost" type="button" data-skip>I don’t know</button></form>"#,
            match (g.cat, g.zh) {
                (Cat::Caps, false) => "Type the capital…".to_string(),
                (_, false) => format!("Type the {n}…"),
                (Cat::Caps, true) => "Type the capital in Chinese or pinyin…".to_string(),
                (_, true) => format!("Type the {n} in Chinese or pinyin…"),
            }
        )
    };
    let fb = match &g.answered {
        None => String::new(),
        Some((true, _)) => format!(r#"<div class="learn-fb right">{}<span>Right! {answer}{}</span></div>"#, icon("check", 16), of_text(p, g.cat, g.zh)),
        Some((false, given)) => format!(
            r#"<div class="learn-fb wrong">{}<span>{}It’s {answer}{}</span></div><div class="geo-actions">{}<button class="btn primary" data-next autofocus>Continue <kbd class="kbd-inline">Enter</kbd></button></div>"#,
            icon("close", 16),
            if given.trim().is_empty() || g.choice { String::new() } else { format!("You said “{}”. ", esc(given)) },
            of_text(p, g.cat, g.zh),
            if g.choice || given.trim().is_empty() { String::new() } else { r#"<button class="btn" data-override>I was right</button>"#.to_string() }
        ),
    };
    format!(r#"<div class="geo-one card"><div class="geo-figure">{figure}</div><div class="geo-q">{q}</div>{input}{fb}</div>"#)
}

// ================================================================ Pin it
fn new_pin(region: &str) -> Game {
    let map = map_for(region);
    let mut queue: Vec<usize> = region_items(&map, region).into_iter().filter(|&i| !map.places[i].cp.is_empty()).collect();
    shuffle(&mut queue);
    queue.truncate(10);
    Game::Pin(PinG { map, region: region.into(), zh: zh_on(), queue, idx: 0, cur: None, shots: vec![], done: false })
}
fn pin_click(at: [f64; 2]) {
    with(|s| {
        let Some(Game::Pin(p)) = &mut s.game else { return };
        if p.done || p.cur.is_some() {
            return;
        }
        let item = p.queue[p.idx];
        let pl = &p.map.places[item];
        let (km, real) = if p.map.flat() {
            pl.cp.iter().map(|c| (c[0] - at[0]).hypot(c[1] - at[1]) * pl.kpp.max(0.1)).zip(pl.cp.iter()).min_by(|a, b| a.0.total_cmp(&b.0)).map(|(k, c)| (k, *c)).unwrap_or((0.0, at))
        } else {
            let proj = p.map.proj.unwrap_or_default();
            let mx = if at[0] > p.map.w { at[0] - 2000.0 } else { at[0] };
            let ll = ne1_inverse(proj, mx, at[1]);
            pl.cll
                .iter()
                .zip(pl.cp.iter())
                .map(|(c, xy)| (haversine(ll, *c), cp_of(&p.region, pl, *xy)))
                .min_by(|a, b| a.0.total_cmp(&b.0))
                .unwrap_or((0.0, at))
        };
        let scale = if p.map.flat() { 250.0 } else { 550.0 };
        let pts = (100.0 * (-km / scale).exp()).round();
        p.cur = Some(Shot { item, at, real, km, pts });
    });
    refresh();
}
fn pin_marks(sh: &Shot, p: &Place, cur: bool, zh: bool) -> String {
    format!(
        r#"<line class="gm-pin-line" x1="{}" y1="{}" x2="{}" y2="{}"/><circle class="gm-pin-you" cx="{}" cy="{}"/><circle class="gm-pin-real" cx="{}" cy="{}"/>{}"#,
        sh.at[0],
        sh.at[1],
        sh.real[0],
        sh.real[1],
        sh.at[0],
        sh.at[1],
        sh.real[0],
        sh.real[1],
        if cur { label(sh.real[0], sh.real[1], pcaps(p, zh).first().map(|x| x.as_str()).unwrap_or(""), "cap") } else { String::new() }
    )
}
fn pin_panel(p: &PinG) -> String {
    if p.done {
        let total: f64 = p.shots.iter().map(|s| s.pts).sum();
        let rows: Vec<String> = p.shots.iter().map(|s| format!("{} · {} km · {} points", cap1_html(&p.map.places[s.item], p.zh, true, true), fmt_int(s.km), num(s.pts))).collect();
        return format!(
            r#"<div class="geo-result card"><h2>{} points</h2><p class="muted">Out of {}. Average miss {} km.</p>{}{}</div>"#,
            num(total),
            p.queue.len() * 100,
            fmt_int(p.shots.iter().map(|s| s.km).sum::<f64>() / p.shots.len().max(1) as f64),
            done_buttons(),
            missed_list("Your pins", &rows)
        );
    }
    let pl = &p.map.places[p.queue[p.idx]];
    match &p.cur {
        None => format!(r#"<div class="geo-prompt">Click where {} is <span class="muted">· capital of {}</span></div>"#, cap1_html(pl, p.zh, py_on(), false), esc(&pname(pl, p.zh))),
        Some(sh) => format!(
            r#"<div class="geo-prompt">{} <span class="muted">· capital of {}</span></div><span class="geo-fb {}">{} km away · +{} points</span><button class="btn primary sm" data-next autofocus>{} <kbd class="kbd-inline">Enter</kbd></button>"#,
            cap1_html(pl, p.zh, true, true),
            if p.zh { name_html(pl, true, false, true) } else { esc(&pl.n) },
            if sh.pts >= 50.0 { "right" } else { "wrong" },
            fmt_int(sh.km),
            num(sh.pts),
            if p.idx + 1 >= p.queue.len() { "See results" } else { "Next" }
        ),
    }
}
fn pin_next(p: &mut PinG) -> Option<(String, f64, f64)> {
    let sh = p.cur.take()?;
    p.shots.push(sh);
    p.idx += 1;
    if p.idx >= p.queue.len() {
        p.done = true;
        return Some((format!("pin::{}{}", p.region, zk(p.zh)), p.shots.iter().map(|s| s.pts).sum(), (p.queue.len() * 100) as f64));
    }
    None
}

/// A place's first capital as HTML (bold), in Chinese with pinyin (`py`) and English (`en`) in the Chinese mode.
fn cap1_html(p: &Place, zh: bool, py: bool, en: bool) -> String {
    match p.zh.c.first() {
        Some(z) if zh => zh_html(z, if en { p.cap.first().map(|x| x.as_str()).unwrap_or("") } else { "" }, py),
        _ => format!("<b>{}</b>", esc(p.cap.first().map(|x| x.as_str()).unwrap_or(""))),
    }
}

// ================================================================ Hot and cold (Globle-like)
fn new_globle() -> Game {
    let w = world();
    Game::Globle(GlobleG { zh: zh_on(), target: rand_idx(w.places.len()), guesses: vec![], won: false, gave_up: false })
}
/// A country name typed by someone: exact (or alias), else a single close match.
fn find_place(map: &MapData, text: &str) -> Option<usize> {
    let t = norm(text);
    if t.is_empty() {
        return None;
    }
    let all: Vec<(usize, String)> = map.places.iter().enumerate().flat_map(|(i, p)| answers_of(p, Cat::Names).into_iter().map(move |a| (i, norm(a)))).collect();
    if let Some((i, _)) = all.iter().find(|(_, a)| *a == t) {
        return Some(*i);
    }
    let pre: HashSet<usize> = all.iter().filter(|(_, a)| t.len() >= 3 && a.starts_with(&t)).map(|x| x.0).collect();
    if pre.len() == 1 {
        return pre.into_iter().next();
    }
    let mut best: Option<(usize, usize)> = None;
    let mut tie = false;
    for (i, a) in &all {
        let d = lev(a, &t);
        match best {
            Some((_, bd)) if d > bd => {}
            Some((bi, bd)) if d == bd => tie |= bi != *i,
            _ => {
                best = Some((*i, d));
                tie = false;
            }
        }
    }
    match best {
        Some((i, d)) if !tie && d <= 2 && t.len() >= 4 => Some(i),
        _ => None,
    }
}
/// A country typed in the Chinese mode: its characters, or its pinyin (with tones when two sound the
/// same). Err says why none was taken.
fn find_place_zh(map: &MapData, text: &str) -> Result<usize, String> {
    let t = ztyped(text);
    let mut hits: Vec<usize> = (0..map.places.len()).filter(|&i| zforms(&map.places[i], Cat::Names).iter().any(|f| zmatch(&t, f))).collect();
    hits.dedup();
    match hits.len() {
        0 => Err("No country by that name".into()),
        1 => Ok(hits[0]),
        _ => Err(format!("Add the tones: {}?", hits.iter().map(|&i| format!("{} {}", map.places[i].zh.n[0], map.places[i].zh.n[1])).collect::<Vec<_>>().join(" or "))),
    }
}
/// Returns true when the guess was taken (the box can be cleared).
fn globle_guess(text: &str) -> bool {
    if text.trim().is_empty() {
        return false;
    }
    let w = world();
    let zh = with(|s| matches!(&s.game, Some(Game::Globle(g)) if g.zh));
    let found = if zh { find_place_zh(&w, text) } else { find_place(&w, text).ok_or_else(|| "No country by that name".to_string()) };
    let i = match found {
        Ok(i) => i,
        Err(msg) => {
            toast(&msg);
            return false;
        }
    };
    let gd = globle_data();
    let r = with(|s| {
        let Some(Game::Globle(g)) = &mut s.game else { return 0 };
        if g.won || g.gave_up {
            return 0;
        }
        if g.guesses.iter().any(|x| x.0 == i) {
            return 2;
        }
        let km = if i == g.target { 0.0 } else { gd.km(&w.places[i].id, &w.places[g.target].id) };
        g.guesses.push((i, km));
        if i == g.target {
            g.won = true;
            return 3;
        }
        1
    });
    match r {
        0 => return false,
        2 => {
            toast(&format!("You guessed {} already", pname(&w.places[i], zh)));
            return true;
        }
        3 => {
            let n = with(|s| match &s.game {
                Some(Game::Globle(g)) => g.guesses.len() as f64,
                _ => 0.0,
            });
            store::commit_with(SILENT, move |d| {
                if !d.g("geo").is_object() {
                    d.set("geo", json!({}));
                }
                let g = d.gm("geo");
                let old = g.g("globle").clone();
                let best = if old.f("best") > 0.0 { old.f("best").min(n) } else { n };
                g.set("globle", json!({ "wins": old.f("wins").max(0.0) + 1.0, "guesses": old.f("guesses").max(0.0) + n, "best": best }));
            });
        }
        _ => {}
    }
    refresh();
    if r == 3 {
        globle_focus();
    }
    true
}
/// Show where the mystery country is once it's found (or given up).
fn globle_focus() {
    let t = with(|s| match &s.game {
        Some(Game::Globle(g)) => Some(g.target),
        _ => None,
    });
    if let Some(t) = t {
        let p = world().places[t].lp;
        focus_box([p[0] - 60.0, p[1] - 40.0, p[0] + 60.0, p[1] + 40.0], 520.0);
    }
}
fn globle_panel(g: &GlobleG) -> String {
    let w = world();
    let mut sorted: Vec<&(usize, f64)> = g.guesses.iter().collect();
    sorted.sort_by(|a, b| a.1.total_cmp(&b.1));
    let list: String = sorted
        .iter()
        .take(60)
        .map(|(i, km)| {
            format!(
                r#"<li{}><span class="sw" style="background:{}"></span><span>{}</span><small>{}</small></li>"#,
                if Some(*i) == g.guesses.last().map(|x| x.0) { r#" class="last""# } else { "" },
                if *i == g.target { "var(--c5)".to_string() } else { heat(*km) },
                if g.zh { name_html(&w.places[*i], true, true, false) } else { esc(&w.places[*i].n) },
                if *i == g.target { "Found it".to_string() } else if *km <= 0.0 { "Borders it".to_string() } else { format!("{} km", fmt_int(*km)) }
            )
        })
        .collect();
    let t = &w.places[g.target];
    let head = if g.won {
        format!(r#"<div class="geo-banner right">{}<span>It was {}! Found in {} {}.</span></div>"#, icon("check", 16), name_html(t, g.zh, true, true), g.guesses.len(), if g.guesses.len() == 1 { "guess" } else { "guesses" })
    } else if g.gave_up {
        format!(r#"<div class="geo-banner wrong"><span>It was {}.</span></div>"#, name_html(t, g.zh, true, true))
    } else if g.guesses.is_empty() {
        format!(
            r#"<p class="geo-help muted small">Guess any country{}. Each guess is coloured by how close it is to the mystery country (by nearest border): the hotter, the closer.</p>"#,
            if g.zh { " in Chinese: characters or pinyin" } else { "" }
        )
    } else {
        let (i, km) = *g.guesses.last().unwrap();
        format!(r#"<p class="geo-last">{} is {}.</p>"#, name_html(&w.places[i], g.zh, true, true), if km <= 0.0 { "right next to it".to_string() } else { format!("{} km away", fmt_int(km)) })
    };
    format!(r#"{head}{}"#, if list.is_empty() { String::new() } else { format!(r#"<ol class="geo-guesses">{list}</ol>"#) })
}

// ================================================================ Neighbors
fn nb_pool(region: &str) -> Vec<usize> {
    let w = world();
    let r = world_region(region);
    (0..w.places.len()).filter(|&i| in_region(&w.places[i], r) && w.places[i].nb.iter().any(|x| w.idx(x).is_some())).collect()
}
fn new_nb(region: &str) -> Game {
    let pool = nb_pool(region);
    let target = pool[rand_idx(pool.len())];
    let w = world();
    let nb: Vec<usize> = w.places[target].nb.iter().filter_map(|x| w.idx(x)).collect();
    Game::Nb(NbG { zh: zh_on(), region: world_region(region).into(), target, found: vec![false; nb.len()], nb, done: false, gave_up: false, rounds: 0, perfect: 0, streak: 0 })
}
fn nb_try(n: &mut NbG, text: &str) -> Try {
    if n.done {
        return Try::No;
    }
    let t = norm(text);
    let zt = ztyped(text);
    if t.is_empty() && matches!(zt, ZTyped::Empty) {
        return Try::No;
    }
    let w = world();
    for (k, &i) in n.nb.iter().enumerate() {
        let hit = if n.zh { zforms(&w.places[i], Cat::Names).iter().any(|f| zmatch(&zt, f)) } else { !t.is_empty() && answers_of(&w.places[i], Cat::Names).iter().any(|a| norm(a) == t) };
        if !n.found[k] && hit {
            n.found[k] = true;
            if n.found.iter().all(|x| *x) {
                n.done = true;
                n.rounds += 1;
                n.perfect += 1;
                n.streak += 1;
                let (key, s) = (format!("nb::{}{}", n.region, zk(n.zh)), n.streak as f64);
                dom::later(0.0, move || {
                    if save_best(&key, s, 0.0) && s > 1.0 {
                        toast("New best streak!");
                    }
                });
            }
            return Try::Yes;
        }
    }
    Try::No
}
fn nb_panel(n: &NbG) -> String {
    let w = world();
    let t = &w.places[n.target];
    if n.done {
        let missed: Vec<String> = n.nb.iter().enumerate().filter(|(k, _)| !n.found[*k]).map(|(_, &i)| name_html(&w.places[i], n.zh, true, true)).collect();
        return format!(
            r#"<div class="geo-banner {}">{}</div>{}"#,
            if n.gave_up { "wrong" } else { "right" },
            if n.gave_up {
                format!("<span>{} has {} {}.</span>", if n.zh { name_html(t, true, true, true) } else { esc(&t.n) }, n.nb.len(), if n.nb.len() == 1 { "neighbor" } else { "neighbors" })
            } else {
                format!("{}<span>All {} of {}’s neighbors!</span>", icon("check", 16), n.nb.len(), name_html(t, n.zh, true, true))
            },
            if missed.is_empty() { String::new() } else { format!(r#"<p class="muted small">Missed: {}</p>"#, missed.join(", ")) }
        );
    }
    format!(
        r#"<div class="geo-prompt"><span>Name the {} {} that {} {}</span></div>"#,
        if n.nb.len() == 1 { "one".to_string() } else { n.nb.len().to_string() },
        if n.nb.len() == 1 { "country" } else { "countries" },
        if n.nb.len() == 1 { "borders" } else { "border" },
        name_html(t, n.zh, py_on(), false)
    )
}
fn nb_next(n: &mut NbG) {
    let pool = nb_pool(&n.region);
    let mut t = pool[rand_idx(pool.len())];
    if t == n.target && pool.len() > 1 {
        t = pool[(pool.iter().position(|x| *x == t).unwrap_or(0) + 1) % pool.len()];
    }
    let w = world();
    n.target = t;
    n.nb = w.places[t].nb.iter().filter_map(|x| w.idx(x)).collect();
    n.found = vec![false; n.nb.len()];
    n.done = false;
    n.gave_up = false;
}

// ================================================================ Higher or lower
fn hilo_val(h: &HiLoG, i: usize) -> f64 {
    let p = &h.map.places[i];
    if h.pop {
        p.pop
    } else {
        p.area
    }
}
fn new_hilo(region: &str, pop: bool) -> Game {
    let map = map_for(region);
    let pop = pop && !map.flat();
    let pool: Vec<usize> = region_items(&map, region).into_iter().filter(|&i| if pop { map.places[i].pop > 0.0 } else { map.places[i].area > 0.0 }).collect();
    let mut h = HiLoG { map, region: region.into(), zh: zh_on(), pop, a: pool[rand_idx(pool.len())], b: 0, pool, picked: None, streak: 0, over: false };
    h.b = hilo_other(&h, h.a);
    Game::HiLo(h)
}
fn hilo_other(h: &HiLoG, a: usize) -> usize {
    let va = hilo_val(h, a);
    for _ in 0..50 {
        let b = h.pool[rand_idx(h.pool.len())];
        let vb = hilo_val(h, b);
        if b != a && (vb - va).abs() > va.max(vb) * 0.02 {
            return b;
        }
    }
    h.pool.iter().copied().find(|&b| b != a).unwrap_or(a)
}
fn hilo_pick(up: bool) {
    let r = with(|s| {
        let Some(Game::HiLo(h)) = &mut s.game else { return None };
        if h.picked.is_some() || h.over {
            return None;
        }
        let ok = (hilo_val(h, h.b) > hilo_val(h, h.a)) == up;
        h.picked = Some(ok);
        if ok {
            h.streak += 1;
        } else {
            h.over = true;
        }
        Some((ok, format!("hilo:{}:{}{}", if h.pop { "pop" } else { "area" }, h.region, zk(h.zh)), h.streak))
    });
    let Some((ok, key, streak)) = r else { return };
    if !ok && streak > 0 && save_best(&key, streak as f64, 0.0) {
        toast("New best streak!");
    }
    refresh();
    if ok {
        schedule(1300.0, next);
    }
}
fn hilo_card(h: &HiLoG, i: usize, show: bool) -> String {
    let p = &h.map.places[i];
    let v = hilo_val(h, i);
    format!(
        r#"<div class="geo-hl card">{}<h3>{}</h3>{}</div>"#,
        if p.flag.is_empty() { String::new() } else { format!(r#"<img src="geo/{}" alt="">"#, esc(&p.flag)) },
        if h.zh && has_zh(p) {
            format!(r#"<span lang="zh-CN">{}</span><small class="geo-hl-sub">{}{}</small>"#, esc(&p.zh.n[0]), if py_on() || show { format!("{} · ", esc(&p.zh.n[1])) } else { String::new() }, esc(&p.n))
        } else {
            esc(&p.n)
        },
        if show {
            if h.pop {
                format!(r#"<div class="geo-hl-val"><b>{}</b><small>people{}</small></div>"#, fmt_pop(v), if p.pop_year > 0.0 { format!(" ({} estimate)", num(p.pop_year)) } else { String::new() })
            } else {
                format!(r#"<div class="geo-hl-val"><b>{}</b><small>km²</small></div>"#, fmt_int(v))
            }
        } else {
            String::new()
        }
    )
}
fn hilo_panel(h: &HiLoG) -> String {
    let right = match h.picked {
        None => format!(
            r#"{}<div class="geo-hl-ask"><button class="btn primary" data-hilo="up">{}Higher <kbd class="kbd-inline">↑</kbd></button><button class="btn primary" data-hilo="down">{}Lower <kbd class="kbd-inline">↓</kbd></button><small class="muted">{} than {}?</small></div>"#,
            hilo_card(h, h.b, false),
            icon("up", 16),
            icon("down", 16),
            if h.pop { "More or fewer people" } else { "Bigger or smaller" },
            esc(&pname(&h.map.places[h.a], h.zh))
        ),
        Some(ok) => format!(r#"{}<div class="geo-banner {}"><span>{}</span></div>"#, hilo_card(h, h.b, true), if ok { "right" } else { "wrong" }, if ok { "Right!" } else { "Not quite" }),
    };
    format!(
        r#"<div class="geo-hilo"><div class="geo-hl-pair">{}<div class="geo-vs">vs</div>{right}</div>{}</div>"#,
        hilo_card(h, h.a, true),
        if h.over { format!(r#"<div class="geo-result"><p>Streak: <b>{}</b></p>{}</div>"#, h.streak, done_buttons()) } else { String::new() }
    )
}

// ================================================================ US area codes
fn new_ac(mode: &str) -> Game {
    let ac = acdata();
    // "study" (anything else) is the map to study, AcMode::Explore.
    let mode = match mode {
        "find" => AcMode::Find,
        "name" => AcMode::Name,
        "state" => AcMode::State,
        _ => AcMode::Explore,
    };
    let queue = match mode {
        AcMode::Find => {
            let mut q: Vec<usize> = (0..ac.codes.len()).collect();
            shuffle(&mut q);
            q.truncate(20);
            q
        }
        AcMode::Name => {
            let mut q: Vec<usize> = (0..ac.areas.len()).filter(|&i| !ac.by_area[i].is_empty()).collect();
            shuffle(&mut q);
            q.truncate(15);
            q
        }
        _ => vec![],
    };
    Game::Ac(AcG { mode, st: String::new(), queue, idx: 0, wrong: 0, results: vec![], last: None, reveal: false, answered: None, found: vec![], sel: vec![], sel_label: String::new(), seen: vec![], all: false, done: false, gave_up: false })
}
/// NANPA's time zone letters, in words.
fn tz_name(tz: &str) -> &'static str {
    match tz {
        "E" => "Eastern time",
        "C" => "Central time",
        "M" => "Mountain time",
        "P" => "Pacific time",
        "EC" => "Eastern and Central time",
        "CM" => "Central and Mountain time",
        "MP" => "Mountain and Pacific time",
        "AK" => "Alaska time",
        "(UTC-10)" => "Hawaii time",
        t if t.starts_with("PT") => "Pacific time (Mountain in West Wendover)",
        _ => "",
    }
}
fn area_name(ac: &AreaCodes, i: usize) -> String {
    let a = &ac.areas[i];
    format!("{}{}, {}", if a.near { "near " } else { "" }, a.city, a.st)
}
fn codes_of_area(ac: &AreaCodes, i: usize) -> Vec<&str> {
    let mut v: Vec<&str> = ac.by_area[i].iter().map(|&c| ac.codes[c].c.as_str()).collect();
    v.sort();
    v
}
fn state_codes(ac: &AreaCodes, st: &str) -> Vec<usize> {
    let mut v: Vec<usize> = (0..ac.codes.len()).filter(|&c| ac.codes[c].st == st).collect();
    v.sort_by(|a, b| ac.codes[*a].c.cmp(&ac.codes[*b].c));
    v
}
fn union_bb(ac: &AreaCodes, areas: &[usize]) -> [f64; 4] {
    let mut b = [f64::MAX, f64::MAX, f64::MIN, f64::MIN];
    for &i in areas {
        let x = ac.areas[i].bb;
        b = [b[0].min(x[0]), b[1].min(x[1]), b[2].max(x[2]), b[3].max(x[3])];
    }
    b
}
fn ac_area_classes(a: &AcG) -> HashMap<usize, &'static str> {
    let ac = acdata();
    let mut m = HashMap::new();
    match a.mode {
        AcMode::Explore => {
            for &i in &a.seen {
                m.insert(i, "seen");
            }
            for &i in &a.sel {
                m.insert(i, "hl");
            }
        }
        AcMode::Find => {
            if let Some(l) = a.last {
                m.insert(l, "flash");
            }
            if a.reveal {
                if let Some(&c) = a.queue.get(a.idx) {
                    for &b in &ac.codes[c].b {
                        m.insert(b, "reveal");
                    }
                }
            }
        }
        AcMode::Name => {
            if let Some(&i) = a.queue.get(a.idx) {
                m.insert(i, if a.answered.as_ref().is_some_and(|x| !x.0) { "reveal" } else { "hl" });
            }
        }
        AcMode::State => {
            if a.st.is_empty() {
                return m;
            }
            for (i, ar) in ac.areas.iter().enumerate() {
                let codes = &ac.by_area[i];
                if ar.st != a.st && !codes.iter().any(|c| ac.codes[*c].st == a.st) {
                    m.insert(i, "out");
                    continue;
                }
                let n = codes.iter().filter(|c| a.found.contains(c)).count();
                m.insert(i, if n == codes.len() && n > 0 { "found" } else if n > 0 { "part" } else if a.done { "miss" } else { "" });
            }
        }
    }
    m
}
fn ac_labels(a: &AcG) -> String {
    let ac = acdata();
    let lab = |i: usize, cls: &str| {
        let b = ac.areas[i].bb;
        label((b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0, &codes_of_area(&ac, i).join(" · "), cls)
    };
    match a.mode {
        AcMode::Explore => {
            // Everything looked at stays labelled (every area with Show all); the one just picked on top.
            let shown: Vec<usize> = if a.all { (0..ac.areas.len()).filter(|&i| !ac.by_area[i].is_empty()).collect() } else { a.seen.clone() };
            let mut s: String = shown.iter().filter(|i| !a.sel.contains(i)).map(|&i| lab(i, "code soft")).collect();
            s.extend(a.sel.iter().map(|&i| lab(i, "code")));
            s
        }
        AcMode::Find => {
            let mut s = String::new();
            if let Some(l) = a.last {
                s.push_str(&lab(l, "code wrong"));
            }
            if a.reveal {
                if let Some(&c) = a.queue.get(a.idx) {
                    for &b in &ac.codes[c].b {
                        s.push_str(&label((ac.areas[b].bb[0] + ac.areas[b].bb[2]) / 2.0, (ac.areas[b].bb[1] + ac.areas[b].bb[3]) / 2.0, &ac.codes[c].c, "code miss"));
                    }
                }
            }
            s
        }
        AcMode::Name => match (&a.answered, a.queue.get(a.idx)) {
            (Some(_), Some(&i)) => lab(i, "code"),
            _ => String::new(),
        },
        AcMode::State => {
            if a.st.is_empty() {
                return String::new();
            }
            let mut s = String::new();
            for (i, ar) in ac.areas.iter().enumerate() {
                if ar.st != a.st {
                    continue;
                }
                let codes: Vec<&str> = ac.by_area[i].iter().filter(|c| a.found.contains(c) || a.done).map(|&c| ac.codes[c].c.as_str()).collect();
                if !codes.is_empty() {
                    let b = ar.bb;
                    s.push_str(&label((b[0] + b[2]) / 2.0, (b[1] + b[3]) / 2.0, &codes.join(" · "), "code"));
                }
            }
            s
        }
    }
}
fn ac_stats(a: &AcG) -> String {
    match a.mode {
        AcMode::Explore => {
            let total = (0..acdata().areas.len()).filter(|&i| !acdata().by_area[i].is_empty()).count();
            format!(
                r#"<span class="geo-stat">Seen <b>{}</b> / {total} areas</span><button class="btn sm{}" data-study-all aria-pressed="{}">{}</button>{}<button class="btn sm primary" data-start="ac:find" title="Find the code on the map">Quiz me</button>"#,
                a.seen.len(),
                if a.all { " on" } else { "" },
                a.all,
                if a.all { "Hide all" } else { "Show all" },
                if a.seen.is_empty() && !a.all { String::new() } else { r#"<button class="btn sm ghost" data-study-clear>Clear</button>"#.to_string() }
            )
        }
        AcMode::Find => {
            let right = a.results.iter().filter(|r| r.1 < 3).count();
            format!(
                r#"<span class="geo-stat">{} / {}</span><span class="geo-stat">Right <b>{right}</b></span>{}"#,
                (a.idx + 1).min(a.queue.len()),
                a.queue.len(),
                if a.done { String::new() } else { r#"<button class="btn sm" data-skip>Skip</button>"#.into() }
            )
        }
        AcMode::Name => format!(r#"<span class="geo-stat">{} / {}</span><span class="geo-stat">Right <b>{}</b></span>"#, (a.idx + 1).min(a.queue.len()), a.queue.len(), a.results.iter().filter(|r| r.1 == 0).count()),
        AcMode::State => {
            if a.st.is_empty() {
                return String::new();
            }
            let total = state_codes(&acdata(), &a.st).len();
            format!(
                r#"<span class="geo-stat"><b>{}</b> / {total}</span>{}"#,
                a.found.len(),
                if a.done { r#"<button class="btn sm primary" data-again>Another state</button>"#.to_string() } else { r#"<button class="btn sm" data-giveup>Give up</button>"#.to_string() }
            )
        }
    }
}
fn ac_panel(a: &AcG) -> String {
    let ac = acdata();
    match a.mode {
        AcMode::Explore => {
            if a.sel.is_empty() {
                return format!(
                    r#"<p class="geo-help muted small">Click any area to see its area codes, or type a code above. Areas you’ve looked at stay shaded and labelled; Show all labels the whole map. {} codes in service (NANPA, {}).</p>"#,
                    ac.codes.len(),
                    esc(&ac.date)
                );
            }
            if !a.sel_label.is_empty() {
                return format!(r#"<div class="geo-prompt">{}</div>"#, a.sel_label);
            }
            let i = a.sel[0];
            let codes: Vec<String> = ac.by_area[i]
                .iter()
                .map(|&c| {
                    let x = &ac.codes[c];
                    format!("<b>{}</b>{}", x.c, if x.since.is_empty() { String::new() } else { format!(" <small class=\"muted\">since {}</small>", esc(&x.since)) })
                })
                .collect();
            let states: Vec<String> = {
                let mut v: Vec<String> = ac.by_area[i].iter().filter_map(|&c| ac.states.get(&ac.codes[c].st).cloned()).collect();
                v.dedup();
                v
            };
            let tz: Vec<&str> = {
                let mut v: Vec<&str> = ac.by_area[i].iter().map(|&c| tz_name(&ac.codes[c].tz)).filter(|t| !t.is_empty()).collect();
                v.dedup();
                v
            };
            if codes.is_empty() {
                return format!(r#"<div class="geo-prompt">Around <b>{}</b>: no area code here</div>"#, esc(&area_name(&ac, i)));
            }
            format!(
                r#"<div class="geo-prompt"><span>Around <b>{}</b>: {}</span><span class="muted small">{}{}</span></div>"#,
                esc(&area_name(&ac, i)),
                codes.join(" · "),
                esc(&states.join(", ")),
                if tz.is_empty() { String::new() } else { format!(" · {}", esc(&tz.join(", "))) }
            )
        }
        AcMode::Find => {
            if a.done {
                let right = a.results.iter().filter(|r| r.1 < 3).count();
                let missed: Vec<String> = a.results.iter().filter(|r| r.1 >= 3).map(|r| format!("<b>{}</b> · {}", ac.codes[r.0].c, esc(&ac.codes[r.0].b.iter().map(|&b| area_name(&ac, b)).collect::<Vec<_>>().join("; ")))).collect();
                return format!(r#"<div class="geo-result card"><h2>{right} of {}</h2>{}{}</div>"#, a.queue.len(), done_buttons_ac(), missed_list("Missed", &missed));
            }
            let c = &ac.codes[a.queue[a.idx]];
            let fb = if a.reveal {
                format!(r#"<span class="geo-fb wrong">{} is around {}.</span>"#, c.c, esc(&c.b.iter().map(|&b| area_name(&ac, b)).collect::<Vec<_>>().join("; ")))
            } else if let Some(l) = a.last {
                format!(r#"<span class="geo-fb wrong">That’s {} ({}). {} left.</span>"#, esc(&area_name(&ac, l)), codes_of_area(&ac, l).join(", "), if a.wrong == 2 { "1 try" } else { "2 tries" })
            } else {
                String::new()
            };
            format!(r#"<div class="geo-prompt">Click where area code <b>{}</b> is <span class="muted">· {}</span></div>{fb}"#, c.c, esc(ac.states.get(&c.st).map(|s| s.as_str()).unwrap_or("")))
        }
        AcMode::Name => {
            if a.done {
                let right = a.results.iter().filter(|r| r.1 == 0).count();
                return format!(r#"<div class="geo-result card"><h2>{right} of {}</h2>{}</div>"#, a.queue.len(), done_buttons_ac());
            }
            let i = a.queue[a.idx];
            let ask = format!(r#"<div class="geo-prompt">What’s an area code here? <span class="muted">· around <b>{}</b></span></div>"#, esc(&area_name(&ac, i)));
            match &a.answered {
                None => format!(
                    r#"{ask}<form class="geo-answer" data-answer-form><input type="text" inputmode="numeric" maxlength="3" data-answer-input autocomplete="off" placeholder="3 digits" aria-label="Area code" autofocus><button class="btn primary" type="submit">Check</button><button class="btn ghost" type="button" data-skip>I don’t know</button></form>"#
                ),
                Some((ok, _)) => format!(
                    r#"{ask}<span class="geo-fb {}">{} {}</span><button class="btn primary sm" data-next autofocus>{} <kbd class="kbd-inline">Enter</kbd></button>"#,
                    if *ok { "right" } else { "wrong" },
                    if *ok { "Right!" } else { "Here it’s" },
                    codes_of_area(&ac, i).join(", "),
                    if a.idx + 1 >= a.queue.len() { "See results" } else { "Next" }
                ),
            }
        }
        AcMode::State => {
            if a.st.is_empty() {
                let mut sts: Vec<(&String, &String)> = ac.states.iter().collect();
                sts.sort_by(|x, y| x.1.cmp(y.1));
                return format!(
                    r#"<div class="geo-states"><p class="muted small">Pick a state, then type all of its area codes.</p><div>{}</div></div>"#,
                    sts.iter().map(|(k, v)| format!(r#"<button class="geo-chip" data-pick-state="{}">{} <small>{}</small></button>"#, esc(k), esc(v), state_codes(&ac, k).len())).collect::<String>()
                );
            }
            let codes = state_codes(&ac, &a.st);
            let chips: String = codes
                .iter()
                .map(|&c| {
                    let got = a.found.contains(&c);
                    let x = &ac.codes[c];
                    if got || a.done {
                        format!(r#"<span class="geo-chip {}"><b>{}</b> {}</span>"#, if got { "on" } else { "miss" }, x.c, esc(&x.b.first().map(|&b| ac.areas[b].city.clone()).unwrap_or_default()))
                    } else {
                        r#"<span class="geo-chip empty">···</span>"#.to_string()
                    }
                })
                .collect();
            format!(r#"<div class="geo-codes">{chips}</div>{}"#, if a.done && !a.gave_up { r#"<div class="geo-banner right"><span>All of them!</span></div>"#.to_string() } else { String::new() })
        }
    }
}
fn ac_live(a: &mut AcG, text: &str) -> Try {
    let ac = acdata();
    let t: String = text.chars().filter(|c| c.is_ascii_digit()).collect();
    match a.mode {
        AcMode::Explore => {
            if t.len() < 3 {
                return Try::No;
            }
            match ac.codes.iter().find(|c| c.c == t) {
                Some(c) => {
                    a.sel = c.b.clone();
                    for &b in &c.b {
                        if !a.seen.contains(&b) {
                            a.seen.push(b);
                        }
                    }
                    a.sel_label = format!(
                        "Area code <b>{}</b> · {} · around {}{}",
                        c.c,
                        esc(ac.states.get(&c.st).map(|s| s.as_str()).unwrap_or("")),
                        esc(&c.b.iter().map(|&b| area_name(&ac, b)).collect::<Vec<_>>().join("; ")),
                        if c.since.is_empty() { String::new() } else { format!(" · since {}", esc(&c.since)) }
                    );
                    let bb = union_bb(&ac, &c.b);
                    dom::later(0.0, move || focus_box(bb, 140.0));
                    Try::Show
                }
                None => Try::Bad,
            }
        }
        AcMode::State => {
            if a.done || t.len() < 3 {
                return Try::No;
            }
            match ac.codes.iter().position(|c| c.c == t && c.st == a.st) {
                Some(ci) if !a.found.contains(&ci) => {
                    a.found.push(ci);
                    if a.found.len() == state_codes(&ac, &a.st).len() {
                        a.done = true;
                    }
                    Try::Yes
                }
                Some(_) => Try::Bad,
                None => Try::Bad,
            }
        }
        _ => Try::No,
    }
}
fn ac_click(i: usize) {
    let r = with(|s| {
        let Some(Game::Ac(a)) = &mut s.game else { return 0 };
        let ac = acdata();
        match a.mode {
            AcMode::Explore => {
                a.sel = vec![i];
                a.sel_label.clear();
                if !ac.by_area[i].is_empty() && !a.seen.contains(&i) {
                    a.seen.push(i);
                }
                4
            }
            AcMode::Find if !a.done && !a.reveal => {
                let c = &ac.codes[a.queue[a.idx]];
                if c.b.contains(&i) {
                    a.results.push((a.queue[a.idx], a.wrong));
                    1
                } else {
                    a.wrong += 1;
                    a.last = Some(i);
                    if a.wrong >= 3 {
                        a.results.push((a.queue[a.idx], 3));
                        a.reveal = true;
                        2
                    } else {
                        3
                    }
                }
            }
            _ => 0,
        }
    });
    match r {
        1 => {
            toast_right();
            next();
        }
        2 => {
            refresh();
            schedule(2200.0, next);
        }
        3 | 4 => refresh(),
        _ => {}
    }
}
fn toast_right() {
    if let Some(p) = page().and_then(|p| qi(&p, "[data-panel]")) {
        dom::add_class(&p, "flash-right");
        dom::later(500.0, move || dom::remove_class(&p, "flash-right"));
    }
}
fn ac_name_answer(given: String) {
    let ok = with(|s| {
        let Some(Game::Ac(a)) = &mut s.game else { return None };
        if a.mode != AcMode::Name || a.answered.is_some() || a.done {
            return None;
        }
        let ac = acdata();
        let i = a.queue[a.idx];
        let t: String = given.chars().filter(|c| c.is_ascii_digit()).collect();
        let ok = codes_of_area(&ac, i).contains(&t.as_str());
        a.answered = Some((ok, t));
        a.results.push((i, if ok { 0 } else { 3 }));
        Some(ok)
    });
    let Some(ok) = ok else { return };
    refresh();
    if ok {
        schedule(1100.0, next);
    }
}
fn ac_pick_state(st: String) {
    with(|s| {
        if let Some(Game::Ac(a)) = &mut s.game {
            a.st = st.clone();
            a.found.clear();
            a.done = false;
            a.gave_up = false;
        }
    });
    let ac = acdata();
    let areas: Vec<usize> = (0..ac.areas.len()).filter(|&i| ac.areas[i].st == st).collect();
    if !areas.is_empty() {
        focus_box(union_bb(&ac, &areas), 60.0);
    }
    if let Some(t) = page().and_then(|p| qi(&p, ".geo-title span")) {
        dom::text(&t, ac.states.get(&st).map(|s| s.as_str()).unwrap_or(""));
    }
    refresh();
    if let Some(i) = page().and_then(|p| qi(&p, "[data-live]")) {
        dom::focus(&i);
    }
}
fn ac_next(a: &mut AcG) -> Option<(String, f64, f64)> {
    match a.mode {
        AcMode::Find => {
            a.idx += 1;
            a.wrong = 0;
            a.last = None;
            a.reveal = false;
            if a.idx >= a.queue.len() {
                a.done = true;
                return Some(("ac:find:us".into(), a.results.iter().filter(|r| r.1 < 3).count() as f64, a.queue.len() as f64));
            }
        }
        AcMode::Name => {
            a.answered = None;
            a.idx += 1;
            if a.idx >= a.queue.len() {
                a.done = true;
                return Some(("ac:name:us".into(), a.results.iter().filter(|r| r.1 == 0).count() as f64, a.queue.len() as f64));
            }
        }
        _ => {}
    }
    None
}

// ================================================================ shared next / skip
fn next() {
    LATER.with(|l| l.borrow_mut().take());
    let r = with(|s| match &mut s.game {
        Some(Game::One(g)) => one_next(g),
        Some(Game::Pin(p)) => pin_next(p),
        Some(Game::Find(_)) => None,
        Some(Game::Nb(n)) if n.done => {
            nb_next(n);
            None
        }
        Some(Game::HiLo(h)) if h.picked == Some(true) => {
            h.a = h.b;
            h.b = hilo_other(h, h.a);
            h.picked = None;
            None
        }
        Some(Game::Ac(a)) => ac_next(a),
        Some(Game::Globle(g)) if g.won || g.gave_up => {
            let w = world();
            g.zh = zh_on();
            g.target = rand_idx(w.places.len());
            g.guesses.clear();
            g.won = false;
            g.gave_up = false;
            None
        }
        _ => None,
    });
    if with(|s| matches!(s.game, Some(Game::Find(_)))) {
        find_next();
        return;
    }
    if let Some((k, s, t)) = r {
        if save_best(&k, s, t) {
            toast("New best score!");
        }
    }
    after_change_view();
    refresh();
    if let Some(i) = page().and_then(|p| qi(&p, "[data-live], [data-guess-input]")) {
        if !dom::has_class(&i, "disabled") {
            dom::focus(&i);
        }
    }
}
/// Games that look at one place at a time move the map there.
fn after_change_view() {
    let what = with(|s| match &s.game {
        Some(Game::Nb(_)) => Some(1),
        Some(Game::Ac(a)) if a.mode == AcMode::Name && !a.done => Some(2),
        _ => None,
    });
    match what {
        Some(1) => {
            G.with(|g| {
                if let Some(Game::Nb(n)) = &g.borrow().game {
                    nb_view_later(n);
                }
            });
        }
        Some(2) => {
            let area = with(|s| match &s.game {
                Some(Game::Ac(a)) => a.queue.get(a.idx).copied(),
                _ => None,
            });
            if let Some(i) = area {
                let ac = acdata();
                let b = ac.areas[i].bb;
                let bb = [b[0] - 40.0, b[1] - 30.0, b[2] + 40.0, b[3] + 30.0];
                dom::later(0.0, move || focus_box(bb, 160.0));
            }
        }
        _ => {}
    }
}
fn nb_view_later(n: &NbG) {
    let w = world();
    let mut b = [f64::MAX, f64::MAX, f64::MIN, f64::MIN];
    for &i in std::iter::once(&n.target).chain(n.nb.iter()) {
        let p = w.places[i].lp;
        b = [b[0].min(p[0]), b[1].min(p[1]), b[2].max(p[0]), b[3].max(p[1])];
    }
    dom::later(0.0, move || focus_box(b, 180.0));
}
fn skip() {
    let r = with(|s| match &mut s.game {
        Some(Game::Find(f)) if !f.done && !f.reveal => {
            f.results.push((f.queue[f.idx], 3));
            f.reveal = true;
            1
        }
        Some(Game::One(g)) if g.answered.is_none() && !g.done => 2,
        Some(Game::Ac(a)) if a.mode == AcMode::Find && !a.done && !a.reveal => {
            a.results.push((a.queue[a.idx], 3));
            a.reveal = true;
            1
        }
        Some(Game::Ac(a)) if a.mode == AcMode::Name && a.answered.is_none() => 3,
        _ => 0,
    });
    match r {
        1 => {
            refresh();
            schedule(1500.0, next);
        }
        2 => one_answer(String::new()),
        3 => ac_name_answer(String::new()),
        _ => {}
    }
}

/// Test hook: the game state in brief.
pub fn test_json() -> Value {
    with(|s| {
        let g = match &s.game {
            None => json!(null),
            Some(Game::All(a)) => json!({ "kind": "all", "cat": a.cat.key(), "region": a.region, "zh": a.zh, "total": a.items.len(), "found": a.count(), "done": a.done, "limit": a.limit,
                "names": a.items.iter().map(|&i| a.map.places[i].n.clone()).collect::<Vec<_>>(),
                "capitals": a.items.iter().map(|&i| a.map.places[i].cap.first().cloned().unwrap_or_default()).collect::<Vec<_>>(),
                "zhNames": a.items.iter().map(|&i| a.map.places[i].zh.n.clone()).collect::<Vec<_>>(),
                "zhCapitals": a.items.iter().map(|&i| a.map.places[i].zh.c.first().cloned().unwrap_or_default()).collect::<Vec<_>>(),
                "foundText": a.found }),
            Some(Game::Find(f)) => json!({ "kind": "find", "zh": f.zh, "target": f.queue.get(f.idx).map(|&i| f.map.places[i].id.clone()), "idx": f.idx, "total": f.queue.len(), "results": f.results.iter().map(|r| r.1).collect::<Vec<_>>(), "done": f.done }),
            Some(Game::One(o)) => json!({ "kind": "one", "zh": o.zh, "answer": o.queue.get(o.idx).map(|&i| answer_text(&o.map.places[i], o.cat, o.zh)), "zhAnswer": o.queue.get(o.idx).map(|&i| if o.cat == Cat::Caps { o.map.places[i].zh.c.first().cloned().unwrap_or_default() } else { o.map.places[i].zh.n.clone() }), "english": o.queue.get(o.idx).map(|&i| answer_text(&o.map.places[i], o.cat, false)), "options": o.options, "optPy": o.opt_py, "idx": o.idx, "total": o.queue.len(), "right": o.results.iter().filter(|r| r.1).count(), "answered": o.answered.as_ref().map(|a| a.0), "done": o.done }),
            Some(Game::Pin(p)) => json!({ "kind": "pin", "zh": p.zh, "idx": p.idx, "target": p.queue.get(p.idx).map(|&i| json!({ "cp": p.map.places[i].cp, "cll": p.map.places[i].cll, "cap": p.map.places[i].cap })), "cur": p.cur.as_ref().map(|c| json!({ "km": c.km, "pts": c.pts })), "done": p.done }),
            Some(Game::Globle(g)) => json!({ "kind": "globle", "zh": g.zh, "target": world().places[g.target].n, "zhTarget": world().places[g.target].zh.n, "guesses": g.guesses.iter().map(|x| json!([world().places[x.0].n, x.1])).collect::<Vec<_>>(), "won": g.won }),
            Some(Game::Nb(n)) => json!({ "kind": "nb", "zh": n.zh, "target": world().places[n.target].n, "neighbors": n.nb.iter().map(|&i| world().places[i].n.clone()).collect::<Vec<_>>(), "zhNeighbors": n.nb.iter().map(|&i| world().places[i].zh.n.clone()).collect::<Vec<_>>(), "found": n.found, "done": n.done, "streak": n.streak }),
            Some(Game::Study(st)) => json!({ "kind": "study", "cat": st.cat.key(), "region": st.region, "zh": st.zh, "total": st.items.len(), "seen": st.seen.len(), "all": st.all,
                "sel": st.sel.map(|i| st.map.places[i].id.clone()), "ids": st.items.iter().map(|&i| st.map.places[i].id.clone()).collect::<Vec<_>>() }),
            Some(Game::HiLo(h)) => json!({ "kind": "hilo", "a": hilo_val(h, h.a), "b": hilo_val(h, h.b), "streak": h.streak, "over": h.over }),
            Some(Game::Ac(a)) => {
                let ac = acdata();
                json!({ "kind": "ac", "mode": match a.mode { AcMode::Explore => "explore", AcMode::Find => "find", AcMode::Name => "name", AcMode::State => "state" },
                    "code": a.queue.get(a.idx).filter(|_| a.mode == AcMode::Find).map(|&c| json!({ "c": ac.codes[c].c, "b": ac.codes[c].b })),
                    "area": a.queue.get(a.idx).filter(|_| a.mode == AcMode::Name).map(|&i| json!({ "i": i, "codes": codes_of_area(&ac, i) })),
                    "st": a.st, "stateCodes": if a.st.is_empty() { vec![] } else { state_codes(&ac, &a.st).iter().map(|&c| ac.codes[c].c.clone()).collect::<Vec<_>>() },
                    "found": a.found.len(), "results": a.results.iter().map(|r| r.1).collect::<Vec<_>>(), "sel": a.sel, "seen": a.seen.len(), "all": a.all, "done": a.done })
            }
        };
        json!({ "region": s.region, "gen": s.gen, "loading": s.loading, "game": g, "view": VIEW.with(|v| { let (c, b) = v.get(); json!([c.x, c.y, c.w, c.h, b.w]) }) })
    })
}
/// Test hook: start a game directly (kind, arg, region).
pub fn test_start(kind: &str, arg: &str, region: &str) {
    with(|s| s.region = region.to_string());
    start(kind.to_string(), arg.to_string());
}
/// Test hook: the Natural Earth projection backwards.
pub fn test_inverse(x: f64, y: f64) -> Value {
    let w = DATA.with(|d| d.borrow().world.clone());
    match w.and_then(|w| w.proj) {
        Some(p) => json!(ne1_inverse(p, x, y)),
        None => Value::Null,
    }
}
/// Test hook: how typed answers are compared.
pub fn test_norm(s: &str) -> String {
    norm(s)
}
