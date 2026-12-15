//! Quotes: words (or a picture of them) to keep seeing. Each day one is picked at random for Today
//! ("Your quote"), and it can come up once a day at a set time. Managed from the quote card on Today.

use crate::js::{self, Dt};
use crate::jv::{s, J, JMut};
use crate::store::{self, SILENT};
use crate::util::date_key;
use serde_json::Value;

pub fn quotes() -> Vec<Value> {
    store::data().arr("quotes").to_vec()
}
pub fn find_quote(id: &str) -> Option<Value> {
    crate::jv::find(store::data().arr("quotes"), id).cloned()
}

/// A short name for a quote: its first words, or who said it.
pub fn quote_label(q: &Value) -> String {
    let t = q.s("text").split_whitespace().collect::<Vec<_>>().join(" ");
    // JS \s also matches a few characters split_whitespace treats the same way (all Unicode spaces).
    if !t.is_empty() {
        let chars: Vec<char> = t.chars().collect();
        let len16 = t.encode_utf16().count();
        if len16 > 60 {
            // slice(0, 57) counts UTF-16 units.
            let mut out = String::new();
            let mut units = 0;
            for c in &chars {
                let w = c.len_utf16();
                if units + w > 57 {
                    break;
                }
                units += w;
                out.push(*c);
            }
            return format!("{}…", out.trim_end());
        }
        return t;
    }
    if !q.s("by").is_empty() {
        format!("Quote by {}", q.s("by"))
    } else {
        "Quote".into()
    }
}

/// A random quote, other than the one with id `not` when there is a choice.
fn random_quote(list: &[Value], not: Option<&str>) -> Value {
    let pool: Vec<&Value> = if list.len() > 1 { list.iter().filter(|q| Some(q.s("id")) != not).collect() } else { list.iter().collect() };
    let i = (js::random() * pool.len() as f64).floor() as usize;
    pool.get(i).map(|q| (*q).clone()).unwrap_or(Value::Null)
}

/// Today's quote: picked at random the first time it's needed each day, then kept (in the data, so Today
/// and the daily reminder show the same one, also after a restart). None when there are no quotes.
pub fn quote_of_the_day(now: &Dt) -> Option<Value> {
    let d = store::data();
    let list = d.arr("quotes");
    if list.is_empty() {
        return None;
    }
    let k = date_key(now);
    let pick = d.g("quotePick");
    let kept = if pick.is_object() { crate::jv::find(list, pick.s("id")) } else { None };
    if let Some(q) = kept {
        if pick.s("date") == k {
            return Some(q.clone());
        }
    }
    // A new day doesn't repeat yesterday's quote.
    let q = random_quote(list, if pick.is_object() { pick.os("id") } else { None });
    let id = q.s("id").to_string();
    store::commit_with(SILENT, move |d| {
        d.set("quotePick", crate::obj! { "date" => k, "id" => id });
    });
    Some(q)
}

/// Swap today's quote for another one at random.
pub fn shuffle_quote(now: &Dt) {
    let d = store::data();
    let list = d.arr("quotes");
    if list.len() < 2 {
        return;
    }
    let pick = d.g("quotePick");
    let q = random_quote(list, if pick.is_object() { pick.os("id") } else { None });
    let (k, id) = (date_key(now), q.s("id").to_string());
    store::commit(move |d| {
        d.set("quotePick", crate::obj! { "date" => k, "id" => s(id) });
    });
}
