//! JavaScript interop: time, dates (local time, exactly as JS Date computes it), number formatting with JS
//! semantics, generic property access, and calls to the native side (Tauri IPC).

use js_sys::{Array, Date, Function, Math, Number, Object, Promise, Reflect, JSON};
use serde_json::Value;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use wasm_bindgen_futures::JsFuture;

/// Date.now() (looked up on every call, like the original code).
pub fn now() -> f64 {
    Date::now()
}

pub fn random() -> f64 {
    Math::random()
}

/// `o[k]`. Works on primitives too (`"abc".toLowerCase`), which Reflect.get alone refuses.
pub fn get(o: &JsValue, k: &str) -> JsValue {
    let key = JsValue::from_str(k);
    if o.is_object() || o.is_function() {
        return Reflect::get(o, &key).unwrap_or(JsValue::UNDEFINED);
    }
    if o.is_undefined() || o.is_null() {
        return JsValue::UNDEFINED;
    }
    // Box the primitive (`Object("abc")`), as property access does in JS.
    thread_local!(static OBJECT: Function = Reflect::get(&js_sys::global(), &"Object".into()).unwrap().unchecked_into());
    let boxed = OBJECT.with(|f| f.call1(&JsValue::NULL, o)).unwrap_or(JsValue::UNDEFINED);
    Reflect::get(&boxed, &key).unwrap_or(JsValue::UNDEFINED)
}
pub fn set(o: &JsValue, k: &str, v: &JsValue) {
    let _ = Reflect::set(o, &JsValue::from_str(k), v);
}
pub fn call(o: &JsValue, method: &str, args: &[JsValue]) -> JsValue {
    let Ok(f) = get(o, method).dyn_into::<Function>() else { return JsValue::UNDEFINED };
    let arr = Array::new();
    for a in args {
        arr.push(a);
    }
    Reflect::apply(&f, o, &arr).unwrap_or(JsValue::UNDEFINED)
}
pub fn obj() -> Object {
    Object::new()
}

pub fn to_js(v: &Value) -> JsValue {
    JSON::parse(&v.to_string()).unwrap_or(JsValue::NULL)
}
pub fn from_js(v: &JsValue) -> Value {
    if v.is_undefined() {
        return Value::Null;
    }
    JSON::stringify(v).ok().and_then(|s| s.as_string()).and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(Value::Null)
}

// ---------------------------------------------------------------- numbers

/// A number as JS prints it in a template literal (`${x}`).
pub fn num(x: f64) -> String {
    if x == 0.0 {
        return "0".into();
    }
    if x.is_finite() {
        let a = x.abs();
        if a < 1e21 && x.fract() == 0.0 {
            return format!("{x:.0}");
        }
        if (1e-6..1e21).contains(&a) {
            return format!("{x}");
        }
    }
    Number::from(x).to_string_with_radix(10).map(String::from).unwrap_or_default()
}
/// Number.prototype.toFixed.
pub fn to_fixed(x: f64, digits: u8) -> String {
    Number::from(x).to_fixed(digits).map(String::from).unwrap_or_else(|_| num(x))
}
/// Number.prototype.toString(radix).
pub fn radix(x: f64, r: u8) -> String {
    Number::from(x).to_string_with_radix(r).map(String::from).unwrap_or_default()
}
/// Number(x).toLocaleString(undefined, opts)
pub fn num_locale(x: f64, opts: &Value) -> String {
    call(&Number::from(x).into(), "toLocaleString", &[JsValue::UNDEFINED, to_js(opts)]).as_string().unwrap_or_default()
}
/// parseFloat
pub fn parse_float(s: &str) -> f64 {
    js_sys::global().dyn_into::<Object>().ok();
    let f = js_sys::Reflect::get(&js_sys::global(), &"parseFloat".into()).ok().and_then(|f| f.dyn_into::<Function>().ok());
    match f {
        Some(f) => f.call1(&JsValue::NULL, &JsValue::from_str(s)).ok().and_then(|v| v.as_f64()).unwrap_or(f64::NAN),
        None => f64::NAN,
    }
}
/// parseInt(s, 10)
pub fn parse_int(s: &str) -> f64 {
    let f = js_sys::Reflect::get(&js_sys::global(), &"parseInt".into()).ok().and_then(|f| f.dyn_into::<Function>().ok());
    match f {
        Some(f) => f.call2(&JsValue::NULL, &JsValue::from_str(s), &JsValue::from_f64(10.0)).ok().and_then(|v| v.as_f64()).unwrap_or(f64::NAN),
        None => f64::NAN,
    }
}
/// Unary plus on a string (`+"12"`): NaN when it isn't a number.
pub fn plus(s: &str) -> f64 {
    {
        thread_local!(static NUMBER: js_sys::Function = get(&js_sys::global(), "Number").unchecked_into());
        NUMBER.with(|f| f.call1(&JsValue::NULL, &JsValue::from_str(s)).ok().and_then(|v| v.as_f64()).unwrap_or(f64::NAN))
    }
}

/// `Date.now().toString(36) + Math.random().toString(36).slice(2, 8)`
pub fn uid() -> String {
    let a = radix(now(), 36);
    let r = radix(random(), 36);
    let tail: String = r.chars().skip(2).take(6).collect();
    format!("{a}{tail}")
}

// ---------------------------------------------------------------- dates

/// A JS Date (local time). Cheap to clone.
#[derive(Clone, Debug)]
pub struct Dt(pub Date);

impl Dt {
    pub fn now() -> Dt {
        Dt(Date::new_0())
    }
    pub fn from_ms(ms: f64) -> Dt {
        Dt(Date::new(&JsValue::from_f64(ms)))
    }
    /// new Date(y, m, d) — month is 0-based and values overflow like JS.
    pub fn ymd(y: f64, m: f64, d: f64) -> Dt {
        Self::ymdhms(y, m, d, 0.0, 0.0, 0.0)
    }
    pub fn ymdhm(y: f64, m: f64, d: f64, h: f64, mi: f64) -> Dt {
        Self::ymdhms(y, m, d, h, mi, 0.0)
    }
    pub fn ymdhms(y: f64, m: f64, d: f64, h: f64, mi: f64, s: f64) -> Dt {
        // Exactly `new Date(y, m, d, h, mi, s)` (overflowing values roll over the same way).
        let args = Array::new();
        for v in [y, m, d, h, mi, s] {
            args.push(&JsValue::from_f64(v));
        }
        let ctor: Function = js_sys::Reflect::get(&js_sys::global(), &"Date".into()).unwrap().unchecked_into();
        Dt(Reflect::construct(&ctor, &args).unwrap().unchecked_into())
    }
    pub fn ms(&self) -> f64 {
        self.0.get_time()
    }
    pub fn y(&self) -> f64 {
        self.0.get_full_year() as f64
    }
    pub fn m(&self) -> f64 {
        self.0.get_month() as f64
    }
    pub fn d(&self) -> f64 {
        self.0.get_date() as f64
    }
    pub fn dow(&self) -> usize {
        self.0.get_day() as usize
    }
    pub fn h(&self) -> f64 {
        self.0.get_hours() as f64
    }
    pub fn mi(&self) -> f64 {
        self.0.get_minutes() as f64
    }
    pub fn s(&self) -> f64 {
        self.0.get_seconds() as f64
    }
    /// toLocaleDateString(undefined, opts)
    pub fn locale_date(&self, opts: &Value) -> String {
        call(&self.0, "toLocaleDateString", &[JsValue::UNDEFINED, to_js(opts)]).as_string().unwrap_or_default()
    }
    /// toLocaleTimeString(undefined, opts)
    pub fn locale_time(&self, opts: &Value) -> String {
        call(&self.0, "toLocaleTimeString", &[JsValue::UNDEFINED, to_js(opts)]).as_string().unwrap_or_default()
    }
    /// toDateString()
    pub fn date_string(&self) -> String {
        String::from(self.0.to_date_string())
    }
}

// ---------------------------------------------------------------- native side (Tauri IPC)

fn internals() -> JsValue {
    get(&js_sys::global(), "__TAURI_INTERNALS__")
}

/// Call a native command; resolves to its result.
pub async fn invoke(cmd: &str, args: Value) -> Result<JsValue, JsValue> {
    let p = call(&internals(), "invoke", &[JsValue::from_str(cmd), to_js(&args)]);
    match p.dyn_into::<Promise>() {
        Ok(p) => JsFuture::from(p).await,
        Err(_) => Err(JsValue::from_str("IPC unavailable")),
    }
}
/// Call a native command with a raw byte body and headers.
pub async fn invoke_raw(cmd: &str, body: &[u8], headers: &[(&str, &str)]) -> Result<JsValue, JsValue> {
    let bytes = js_sys::Uint8Array::from(body);
    let h = Object::new();
    for (k, v) in headers {
        set(&h, k, &JsValue::from_str(v));
    }
    let opts = Object::new();
    set(&opts, "headers", &h);
    let p = call(&internals(), "invoke", &[JsValue::from_str(cmd), bytes.into(), opts.into()]);
    match p.dyn_into::<Promise>() {
        Ok(p) => JsFuture::from(p).await,
        Err(_) => Err(JsValue::from_str("IPC unavailable")),
    }
}
/// Fire and forget.
pub fn send(cmd: &str, args: Value) {
    let cmd = cmd.to_string();
    wasm_bindgen_futures::spawn_local(async move {
        if let Err(e) = invoke(&cmd, args).await {
            web_sys::console::warn_2(&JsValue::from_str(&format!("{cmd} failed")), &e);
        }
    });
}

pub fn log_err(msg: &str, e: &JsValue) {
    web_sys::console::error_2(&JsValue::from_str(msg), e);
}
pub fn warn(msg: &str) {
    web_sys::console::warn_1(&JsValue::from_str(msg));
}

/// Expose a Rust function on `window` (used by the native side via eval, and by tests).
pub fn expose(name: &str, f: impl Fn(JsValue) -> JsValue + 'static) {
    let c = Closure::<dyn Fn(JsValue) -> JsValue>::new(f);
    set(&js_sys::global(), name, c.as_ref());
    c.forget();
}

/// a.localeCompare(b)
pub fn locale_compare(a: &str, b: &str) -> std::cmp::Ordering {
    // `a.localeCompare(b)` (the method can't be looked up on a primitive string with Reflect.get).
    js_sys::JsString::from(a).locale_compare(b, &Array::new(), &Object::new()).cmp(&0)
}

/// Math.round
pub fn round(x: f64) -> f64 {
    (x + 0.5).floor()
}

/// s.slice(0, n) counting UTF-16 code units, as JS does.
pub fn slice16(s: &str, n: usize) -> String {
    let u: Vec<u16> = s.encode_utf16().take(n).collect();
    String::from_utf16_lossy(&u)
}

/// Fetch one of Cadence's own files (e.g. "geo/world.json") as text.
pub async fn fetch_text(url: &str) -> Option<String> {
    let resp = JsFuture::from(crate::dom::win().fetch_with_str(url)).await.ok()?;
    let resp: web_sys::Response = resp.dyn_into().ok()?;
    if !resp.ok() {
        return None;
    }
    JsFuture::from(resp.text().ok()?).await.ok()?.as_string()
}
