//! Working with the app data as JSON values, with JavaScript's semantics (truthiness, `??`, missing keys).

use serde_json::{Map, Value};

pub static NULL: Value = Value::Null;

/// A JS number as a JSON value: whole numbers are stored as integers (so they save as `5`, not `5.0`).
pub fn n(x: f64) -> Value {
    if x.is_finite() && x.fract() == 0.0 && x.abs() < 9.007_199_254_740_992e15 {
        if x == 0.0 {
            return Value::from(0i64);
        }
        Value::from(x as i64)
    } else if x.is_finite() {
        serde_json::Number::from_f64(x).map(Value::Number).unwrap_or(Value::Null)
    } else {
        // JSON.stringify writes NaN and Infinity as null.
        Value::Null
    }
}
pub fn s(x: impl Into<String>) -> Value {
    Value::String(x.into())
}

/// JS truthiness.
pub fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(x) => x.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        Value::String(s) => !s.is_empty(),
        _ => true,
    }
}

pub trait J {
    /// `o[k]`, or null when missing.
    fn g(&self, k: &str) -> &Value;
    fn has(&self, k: &str) -> bool;
    /// String value, or "" when it isn't a string.
    fn s(&self, k: &str) -> &str;
    fn os(&self, k: &str) -> Option<&str>;
    /// Number value (NaN when missing or not a number).
    fn f(&self, k: &str) -> f64;
    fn of(&self, k: &str) -> Option<f64>;
    /// `!!o[k]`
    fn b(&self, k: &str) -> bool;
    fn arr(&self, k: &str) -> &[Value];
    fn idx(&self, i: usize) -> &Value;
    fn as_list(&self) -> &[Value];
}

impl J for Value {
    fn g(&self, k: &str) -> &Value {
        self.get(k).unwrap_or(&NULL)
    }
    fn has(&self, k: &str) -> bool {
        self.as_object().is_some_and(|o| o.contains_key(k))
    }
    fn s(&self, k: &str) -> &str {
        self.get(k).and_then(|v| v.as_str()).unwrap_or("")
    }
    fn os(&self, k: &str) -> Option<&str> {
        self.get(k).and_then(|v| v.as_str())
    }
    fn f(&self, k: &str) -> f64 {
        self.get(k).and_then(|v| v.as_f64()).unwrap_or(f64::NAN)
    }
    fn of(&self, k: &str) -> Option<f64> {
        self.get(k).and_then(|v| v.as_f64())
    }
    fn b(&self, k: &str) -> bool {
        self.get(k).is_some_and(truthy)
    }
    fn arr(&self, k: &str) -> &[Value] {
        self.get(k).and_then(|v| v.as_array()).map(|a| a.as_slice()).unwrap_or(&[])
    }
    fn idx(&self, i: usize) -> &Value {
        self.as_array().and_then(|a| a.get(i)).unwrap_or(&NULL)
    }
    fn as_list(&self) -> &[Value] {
        self.as_array().map(|a| a.as_slice()).unwrap_or(&[])
    }
}

pub trait JMut {
    fn set(&mut self, k: &str, v: Value);
    fn del(&mut self, k: &str);
    fn gm(&mut self, k: &str) -> &mut Value;
    fn arr_mut(&mut self, k: &str) -> &mut Vec<Value>;
    fn obj_mut(&mut self, k: &str) -> &mut Map<String, Value>;
    fn find_mut(&mut self, k: &str, id: &str) -> Option<&mut Value>;
}

impl JMut for Value {
    fn set(&mut self, k: &str, v: Value) {
        if !self.is_object() {
            *self = Value::Object(Map::new());
        }
        if let Some(o) = self.as_object_mut() {
            o.insert(k.to_string(), v);
        }
    }
    fn del(&mut self, k: &str) {
        if let Some(o) = self.as_object_mut() {
            o.shift_remove(k);
        }
    }
    /// The value at k, created as null when missing.
    fn gm(&mut self, k: &str) -> &mut Value {
        if !self.is_object() {
            *self = Value::Object(Map::new());
        }
        self.as_object_mut().unwrap().entry(k.to_string()).or_insert(Value::Null)
    }
    /// The array at k (made an empty array when missing or not an array).
    fn arr_mut(&mut self, k: &str) -> &mut Vec<Value> {
        let v = self.gm(k);
        if !v.is_array() {
            *v = Value::Array(vec![]);
        }
        v.as_array_mut().unwrap()
    }
    /// The object at k (made an empty object when missing or not an object).
    fn obj_mut(&mut self, k: &str) -> &mut Map<String, Value> {
        let v = self.gm(k);
        if !v.is_object() {
            *v = Value::Object(Map::new());
        }
        v.as_object_mut().unwrap()
    }
    /// `o[k].find((x) => x.id === id)`
    fn find_mut(&mut self, k: &str, id: &str) -> Option<&mut Value> {
        self.get_mut(k)?.as_array_mut()?.iter_mut().find(|x| x.s("id") == id)
    }
}

/// `list.find((x) => x.id === id)`
pub fn find<'a>(list: &'a [Value], id: &str) -> Option<&'a Value> {
    list.iter().find(|x| x.s("id") == id)
}

/// A JS value as a string the way `String(v)` / template literals would print it.
pub fn js_str(v: &Value) -> String {
    match v {
        Value::Null => "null".into(),
        Value::Bool(b) => b.to_string(),
        Value::Number(x) => crate::js::num(x.as_f64().unwrap_or(0.0)),
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().map(|x| if x.is_null() { String::new() } else { js_str(x) }).collect::<Vec<_>>().join(","),
        Value::Object(_) => "[object Object]".into(),
    }
}

/// `JSON.stringify(v)` (same output as JS for the data Cadence keeps).
pub fn stringify(v: &Value) -> String {
    serde_json::to_string(v).unwrap_or_default()
}

/// Build an object from pairs, in order.
#[macro_export]
macro_rules! obj {
    ($($k:expr => $v:expr),* $(,)?) => {{
        #[allow(unused_mut)]
        let mut m = serde_json::Map::new();
        $( m.insert(String::from($k), serde_json::Value::from($v)); )*
        serde_json::Value::Object(m)
    }};
}
