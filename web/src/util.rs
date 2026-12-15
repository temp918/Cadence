//! Shared helpers: dates, formatting, icons, colors.

use crate::js::{self, num, Dt};
use serde_json::{json, Value};
use std::cell::Cell;

thread_local! {
    pub static HOUR12: Cell<bool> = const { Cell::new(true) };
}
pub fn hour12() -> bool {
    HOUR12.with(|h| h.get())
}

pub const DAY_NAMES: [&str; 7] = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
pub const DAY_SHORT: [&str; 7] = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
pub const DAY_LETTER: [&str; 7] = ["S", "M", "T", "W", "T", "F", "S"];
pub const MONTHS: [&str; 12] = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
pub const MONTHS_SHORT: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

pub const MIN: f64 = 60.0 * 1000.0;
pub const HOUR: f64 = 60.0 * MIN;
pub const DAY: f64 = 24.0 * HOUR;

pub fn pad(n: f64) -> String {
    let s = num(n);
    if s.chars().count() < 2 {
        format!("0{s}")
    } else {
        s
    }
}
pub fn clamp(v: f64, a: f64, b: f64) -> f64 {
    a.max(b.min(v))
}
/// JS `%` (sign follows the dividend).
pub fn rem(a: f64, b: f64) -> f64 {
    a % b
}

pub fn date_key(d: &Dt) -> String {
    format!("{}-{}-{}", num(d.y()), pad(d.m() + 1.0), pad(d.d()))
}
pub fn parse_key(k: &str) -> Dt {
    let mut p = k.split('-').map(js::plus);
    let y = p.next().unwrap_or(f64::NAN);
    let m = p.next().unwrap_or(f64::NAN);
    let d = p.next().unwrap_or(f64::NAN);
    Dt::ymd(y, m - 1.0, d)
}
pub fn start_of_day(d: &Dt) -> Dt {
    Dt::ymd(d.y(), d.m(), d.d())
}
pub fn add_days(d: &Dt, n: f64) -> Dt {
    Dt::ymd(d.y(), d.m(), d.d() + n)
}
pub fn add_months(d: &Dt, n: f64) -> Dt {
    let r = Dt::ymd(d.y(), d.m() + n, 1.0);
    let last = Dt::ymd(r.y(), r.m() + 1.0, 0.0).d();
    Dt::ymd(r.y(), r.m(), d.d().min(last))
}
/// Weeks run Sunday → Saturday.
pub fn start_of_week(d: &Dt) -> Dt {
    add_days(&start_of_day(d), -(d.dow() as f64))
}
pub fn same_day(a: &Dt, b: &Dt) -> bool {
    a.y() == b.y() && a.m() == b.m() && a.d() == b.d()
}
/// A Date on `date`'s calendar day at `min` minutes past midnight (DST-safe).
pub fn at_minutes(date: &Dt, min: f64) -> Dt {
    Dt::ymdhm(date.y(), date.m(), date.d(), (min / 60.0).floor(), min % 60.0)
}
pub fn minutes_of(d: &Dt) -> f64 {
    d.h() * 60.0 + d.mi()
}
/// "HH:MM" -> minutes
pub fn hhmm_to_min(s: &str) -> Option<f64> {
    if s.is_empty() {
        return None;
    }
    let mut p = s.split(':').map(js::plus);
    let h = p.next().unwrap_or(f64::NAN);
    let m = p.next().unwrap_or(f64::NAN);
    if h.is_nan() || m.is_nan() {
        return None;
    }
    Some(h * 60.0 + m)
}
pub fn min_to_hhmm(min: f64) -> String {
    let min = ((min % 1440.0) + 1440.0) % 1440.0;
    format!("{}:{}", pad((min / 60.0).floor()), pad(min % 60.0))
}

/// Minutes past midnight, or a Date, as a clock time.
pub enum TimeArg<'a> {
    Min(f64),
    Date(&'a Dt),
}
impl From<f64> for TimeArg<'_> {
    fn from(v: f64) -> Self {
        TimeArg::Min(v)
    }
}
impl<'a> From<&'a Dt> for TimeArg<'a> {
    fn from(v: &'a Dt) -> Self {
        TimeArg::Date(v)
    }
}
pub fn fmt_time_opt<'a>(v: impl Into<TimeArg<'a>>, short: bool) -> String {
    let min = match v.into() {
        TimeArg::Date(d) => minutes_of(d),
        TimeArg::Min(v) => ((v % 1440.0) + 1440.0) % 1440.0,
    };
    let h = (min / 60.0).floor();
    let m = min % 60.0;
    if !hour12() {
        return format!("{}:{}", pad(h), pad(m));
    }
    let h12 = if h % 12.0 == 0.0 { 12.0 } else { h % 12.0 };
    let ap = if h < 12.0 { "AM" } else { "PM" };
    if short && m == 0.0 {
        return format!("{} {ap}", num(h12));
    }
    format!("{}:{} {ap}", num(h12), pad(m))
}
pub fn fmt_time<'a>(v: impl Into<TimeArg<'a>>) -> String {
    fmt_time_opt(v, false)
}
pub fn fmt_ms_time(ms: f64) -> String {
    fmt_time(&Dt::from_ms(ms))
}
pub fn fmt_hour_label(h: f64) -> String {
    if !hour12() {
        return format!("{}:00", pad(h));
    }
    let h12 = if h % 12.0 == 0.0 { 12.0 } else { h % 12.0 };
    format!("{} {}", num(h12), if h < 12.0 { "AM" } else { "PM" })
}
pub fn fmt_range(start: &Dt, end: &Dt) -> String {
    format!("{} – {}", fmt_time(start), fmt_time(end))
}
pub fn fmt_date(d: &Dt) -> String {
    d.locale_date(&json!({ "weekday": "short", "month": "short", "day": "numeric" }))
}
pub fn fmt_date_opts(d: &Dt, opts: Value) -> String {
    d.locale_date(&opts)
}
pub fn fmt_date_time(ms: f64) -> String {
    let d = Dt::from_ms(ms);
    format!("{}, {}", fmt_date(&d), fmt_time(&d))
}
/// Human duration: "45s", "12m 05s", "1h 05m", "2d 3h".
pub fn fmt_duration_opt(ms: f64, seconds: bool) -> String {
    let ms = 0f64.max((ms / 1000.0).round() * 1000.0);
    let s = (ms / 1000.0).floor();
    let d = (s / 86400.0).floor();
    let h = ((s % 86400.0) / 3600.0).floor();
    let m = ((s % 3600.0) / 60.0).floor();
    let sec = s % 60.0;
    if d != 0.0 {
        return format!("{}d {}h", num(d), num(h));
    }
    if h != 0.0 {
        return format!("{}h {}m", num(h), pad(m));
    }
    if m != 0.0 {
        return if seconds { format!("{}m {}s", num(m), pad(sec)) } else { format!("{}m", num(m)) };
    }
    if seconds {
        format!("{}s", num(sec))
    } else {
        "0m".into()
    }
}
pub fn fmt_duration(ms: f64) -> String {
    fmt_duration_opt(ms, true)
}
/// Countdown clock "1:02:03" / "4:05". Rounds up so a timer never shows 0:00 early.
pub fn fmt_clock(ms: f64) -> String {
    let s = 0f64.max((ms / 1000.0).ceil());
    clock(s)
}
fn clock(s: f64) -> String {
    let h = (s / 3600.0).floor();
    let m = ((s % 3600.0) / 60.0).floor();
    let sec = s % 60.0;
    if h != 0.0 {
        format!("{}:{}:{}", num(h), pad(m), pad(sec))
    } else {
        format!("{}:{}", num(m), pad(sec))
    }
}
/// Stopwatch clock (rounds down).
pub fn fmt_elapsed(ms: f64) -> String {
    let s = 0f64.max((ms / 1000.0).floor());
    clock(s)
}
/// Friendly length for a duration in seconds: "5 min", "1 hr 30 min", "45 sec".
pub fn fmt_length(sec: f64) -> String {
    let h = (sec / 3600.0).floor();
    let m = ((sec % 3600.0) / 60.0).floor();
    let s = sec % 60.0;
    let mut parts = vec![];
    if h != 0.0 {
        parts.push(format!("{} hr", num(h)));
    }
    if m != 0.0 {
        parts.push(format!("{} min", num(m)));
    }
    if s != 0.0 {
        parts.push(format!("{} sec", num(s)));
    }
    if parts.is_empty() {
        "0 sec".into()
    } else {
        parts.join(" ")
    }
}
pub fn fmt_ago(ms: f64, now: f64) -> String {
    let diff = now - ms;
    if diff < 45.0 * 1000.0 {
        return "just now".into();
    }
    if diff < HOUR {
        return format!("{} min ago", num((diff / MIN).round()));
    }
    if diff < DAY {
        let h = (diff / HOUR).floor();
        let m = ((diff % HOUR) / MIN).round();
        return if m != 0.0 { format!("{}h {}m ago", num(h), num(m)) } else { format!("{}h ago", num(h)) };
    }
    let days = (diff / DAY).round();
    if days == 1.0 {
        "yesterday".into()
    } else {
        format!("{} days ago", num(days))
    }
}
pub fn fmt_in(ms: f64) -> String {
    if ms <= 0.0 {
        return "now".into();
    }
    format!("in {}", fmt_duration_opt(ms, ms < HOUR))
}

pub fn esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}
/// esc(String(v ?? ''))
pub fn esc_v(v: &Value) -> String {
    if v.is_null() {
        String::new()
    } else {
        esc(&crate::jv::js_str(v))
    }
}

/// Parse a datetime-local input value as local time.
pub fn parse_local_date_time(v: &str) -> Option<f64> {
    if v.is_empty() {
        return None;
    }
    let (d, t) = v.split_once('T').map(|(a, b)| (a, b)).unwrap_or((v, ""));
    let mut dp = d.split('-').map(js::plus);
    let (y, mo, da) = (dp.next().unwrap_or(f64::NAN), dp.next().unwrap_or(f64::NAN), dp.next().unwrap_or(f64::NAN));
    let t = if t.is_empty() { "00:00" } else { t };
    let mut tp = t.split(':').map(js::plus);
    let (h, mi) = (tp.next().unwrap_or(f64::NAN), tp.next().unwrap_or(f64::NAN));
    let s = tp.next().filter(|x| *x != 0.0 && !x.is_nan()).unwrap_or(0.0);
    Some(Dt::ymdhms(y, mo - 1.0, da, h, mi, s).ms())
}
pub fn to_local_date_time_value(ms: f64) -> String {
    let d = Dt::from_ms(ms);
    format!("{}T{}:{}:{}", date_key(&d), pad(d.h()), pad(d.mi()), pad(d.s()))
}

// ---------------------------------------------------------------- colors

pub const COLOR_NAMES: [&str; 8] = ["Blue", "Orange", "Aqua", "Yellow", "Pink", "Green", "Violet", "Red"];

pub fn is_hex_str(c: &str) -> bool {
    c.len() == 7 && c.starts_with('#') && c[1..].bytes().all(|b| b.is_ascii_hexdigit())
}
pub fn is_hex(c: &Value) -> bool {
    c.as_str().is_some_and(is_hex_str)
}
/// `c | 0` for a JSON value.
pub fn to_int32(v: &Value) -> i64 {
    let f = match v {
        Value::Number(n) => n.as_f64().unwrap_or(0.0),
        Value::String(s) => js::plus(s),
        Value::Bool(b) => {
            if *b {
                1.0
            } else {
                0.0
            }
        }
        _ => 0.0,
    };
    if !f.is_finite() {
        return 0;
    }
    (f.trunc() as i64 as i32) as i64
}
/// CSS color for a palette index 0–7 (theme-aware) or a custom "#rrggbb".
pub fn color_var(c: &Value) -> String {
    if let Some(s) = c.as_str().filter(|s| is_hex_str(s)) {
        return s.to_string();
    }
    format!("var(--c{})", to_int32(c).clamp(0, 7))
}
/// Text/icon color that stays readable on top of color c.
pub fn ink_on(c: &Value) -> &'static str {
    let Some(s) = c.as_str().filter(|s| is_hex_str(s)) else { return "#fff" };
    let ch = |i: usize| {
        let v = u8::from_str_radix(&s[i..i + 2], 16).unwrap_or(0) as f64 / 255.0;
        if v <= 0.03928 {
            v / 12.92
        } else {
            ((v + 0.055) / 1.055).powf(2.4)
        }
    };
    if 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5) > 0.2 {
        "#1d1d1f"
    } else {
        "#fff"
    }
}

// ---------------------------------------------------------------- icons

pub fn icon_path(name: &str) -> &'static str {
    match name {
        "today" => r#"<path d="M4 6.5h16M7 3v3M17 3v3"/><rect x="4" y="4.5" width="16" height="16" rx="3"/><circle cx="12" cy="14" r="2.2"/>"#,
        "calendar" => r#"<rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8 3v3M16 3v3M7.5 13h2M11 13h2M14.5 13h2M7.5 16.5h2M11 16.5h2"/>"#,
        "routine" => r#"<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7"/><path d="M20 4v4.7h-4.7"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.3"/><path d="M4 20v-4.7h4.7"/>"#,
        "trackers" => r#"<path d="M4 19.5h16"/><rect x="5.5" y="11" width="3" height="6" rx="1"/><rect x="10.5" y="6" width="3" height="11" rx="1"/><rect x="15.5" y="13.5" width="3" height="3.5" rx="1"/>"#,
        "timers" => r#"<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5M12 2.5V6"/>"#,
        "settings" => r#"<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>"#,
        "plus" => r#"<path d="M12 5v14M5 12h14"/>"#,
        "todo" => r#"<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>"#,
        "cards" => r#"<rect x="3.5" y="7" width="14" height="13" rx="2.5"/><path d="M7.5 4h10a3 3 0 0 1 3 3v9"/>"#,
        "goal" => r#"<path d="M6 21V4"/><path d="M6 4.5h11.5l-2.5 4 2.5 4H6"/>"#,
        "grip" => r#"<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>"#,
        "up" => r#"<path d="M12 19V5M6 11l6-6 6 6"/>"#,
        "down" => r#"<path d="M12 5v14M6 13l6 6 6-6"/>"#,
        "left" => r#"<path d="M15 5l-7 7 7 7"/>"#,
        "right" => r#"<path d="M9 5l7 7-7 7"/>"#,
        "close" => r#"<path d="M6 6l12 12M18 6L6 18"/>"#,
        "more" => r#"<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>"#,
        "bell" => r#"<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>"#,
        "play" => r#"<path d="M8 5.5v13l10.5-6.5z"/>"#,
        "pause" => r#"<path d="M8 5.5v13M16 5.5v13"/>"#,
        "stop" => r#"<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>"#,
        "edit" => r#"<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>"#,
        "trash" => r#"<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>"#,
        "back" => r#"<path d="M19 12H5M11 6l-6 6 6 6"/>"#,
        "check" => r#"<path d="M5 12.5l4.5 4.5L19 7.5"/>"#,
        "tap" => r#"<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>"#,
        "stopwatch" => r#"<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V10M9.5 2.5h5M18.5 6.5l1.5-1.5"/>"#,
        "download" => r#"<path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14"/>"#,
        "upload" => r#"<path d="M12 15.5V4.5M7 9l5-5 5 5M5 19.5h14"/>"#,
        "folder" => r#"<path d="M3.5 7.5a2 2 0 0 1 2-2H10l2 2h6.5a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>"#,
        "image" => r#"<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 15.5l-4.5-4.5-9 8.5"/>"#,
        "quote" => r#"<path d="M10 7.5H6.5a1.5 1.5 0 0 0-1.5 1.5v3a1.5 1.5 0 0 0 1.5 1.5H9v1a3 3 0 0 1-3 3"/><path d="M19 7.5h-3.5a1.5 1.5 0 0 0-1.5 1.5v3a1.5 1.5 0 0 0 1.5 1.5H18v1a3 3 0 0 1-3 3"/>"#,
        "restart" => r#"<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9"/>"#,
        "shuffle" => r#"<path d="M4 7h3c2 0 3.2 1 4.2 2.8l1.6 4.4C13.8 16 15 17 17 17h3"/><path d="M4 17h3c1.3 0 2.2-.4 3-1.2M14 8.2c.8-.8 1.7-1.2 3-1.2h3"/><path d="M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5"/>"#,
        "note" => r#"<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/><path d="M9 12h7M9 16h5"/>"#,
        "learn" => r#"<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z"/>"#,
        "test" => r#"<path d="M9 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2"/><rect x="9" y="2.5" width="6" height="3.5" rx="1"/><path d="M9 13.5l2 2 4-4.5"/>"#,
        "eye" => r#"<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>"#,
        "undo" => r#"<path d="M9 7.5L4.5 12 9 16.5"/><path d="M4.5 12h10a5 5 0 0 1 0 10h-2"/>"#,
        "info" => r#"<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.2"/>"#,
        "pen" => r#"<path d="M15.5 4.5l4 4L9 19H5v-4z"/><path d="M13.5 6.5l4 4"/>"#,
        "book" => r#"<path d="M4.5 5.5c2.8-1.4 5.3-1.4 7.5 0v14c-2.2-1.4-4.7-1.4-7.5 0z"/><path d="M19.5 5.5c-2.8-1.4-5.3-1.4-7.5 0v14c2.2-1.4 4.7-1.4 7.5 0z"/>"#,
        "kana" => r#"<path d="M5 8h8M9 5c-.3 5.5-1.6 9.8-4 13M8.5 12c2.6-.6 4.6.4 4.6 2.6 0 2.4-2.4 3.4-5 3.4"/><path d="M16 9.5l3.5 0M17.75 6v8.5"/>"#,
        "speaker" => r#"<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>"#,
        "globe" => r#"<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5S9.6 5.8 12 3.5z"/>"#,
        "pin" => r#"<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>"#,
        "flag" => r#"<path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11"/>"#,
        "phone" => r#"<path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>"#,
        "map" => r#"<path d="M9 4.5 3.5 6.5v13L9 17.5l6 2 5.5-2v-13L15 6.5z"/><path d="M9 4.5v13M15 6.5v13"/>"#,
        "shapes" => r#"<path d="M12 3.5l7.5 4.5v8L12 20.5 4.5 16V8z"/>"#,
        "flame" => r#"<path d="M12 21.5c-4 0-7-2.8-7-6.6 0-3.2 2.2-5.4 3.9-7.4.5 1.9 1.6 3 2.8 3.5C11.5 7.5 12.7 4.6 15 2.5c.2 3 1.4 4.8 2.6 6.4 1.3 1.8 2.4 3.4 2.4 6 0 3.8-3.2 6.6-8 6.6z"/><path d="M12 21.5c-1.9 0-3.2-1.3-3.2-3.1 0-1.6 1.1-2.7 2.2-3.8.2 1 .8 1.6 1.5 1.8.2-1.3.8-2.5 1.8-3.4.3 1.4 1.9 2.6 1.9 4.9 0 2.1-1.8 3.6-4.2 3.6z"/>"#,
        "target" => r#"<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>"#,
        "scale" => r#"<path d="M12 4v16M7 20h10M5 7.5h14M5 7.5l-2.5 6a3 3 0 0 0 5 0zM19 7.5l-2.5 6a3 3 0 0 0 5 0z"/>"#,
        "zoomin" => r#"<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M8 11h6M11 8v6"/>"#,
        "zoomout" => r#"<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M8 11h6"/>"#,
        "expand" => r#"<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>"#,
        "timer" => r#"<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 1.5M9.5 3h5"/>"#,
        "archive" => r#"<rect x="3.5" y="4.5" width="17" height="4.5" rx="1.5"/><path d="M5 9v9a2.5 2.5 0 0 0 2.5 2.5h9A2.5 2.5 0 0 0 19 18V9M10 13h4"/>"#,
        _ => "",
    }
}
pub fn icon(name: &str, size: u32) -> String {
    format!(
        r#"<svg class="ic" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{}</svg>"#,
        icon_path(name)
    )
}
pub fn ic(name: &str) -> String {
    icon(name, 18)
}
