//! Settings: appearance, alarms, app behavior, backups.

use crate::dom::{self, qi};
use crate::images::referenced_image_ids;
use crate::js::{self, from_js, Dt};
use crate::jv::{n, s, J, JMut};
use crate::sounds::{self, SOUNDS};
use crate::store::{self, SILENT};
use crate::ui::{confirm_dialog, toast, toast_action, toast_with};
use crate::util::{date_key, esc, fmt_hour_label, icon};
use serde_json::{json, Value};
use std::cell::RefCell;
use web_sys::Element;

thread_local! {
    static ROOT: RefCell<Option<Element>> = const { RefCell::new(None) };
    static UPD: RefCell<Upd> = RefCell::new(Upd::default());
}
#[derive(Default)]
struct Upd {
    info: Option<Value>,
    result: Option<Value>,
    checking: bool,
}

fn seg(name: &str, value: &Value, options: &[(&str, &str)]) -> String {
    let cur = crate::jv::js_str(value);
    format!(
        r#"<div class="seg" data-setting="{name}">{}</div>"#,
        options.iter().map(|(v, l)| format!(r#"<button data-v="{v}" class="{}">{}</button>"#, if cur == *v { "on" } else { "" }, esc(l))).collect::<String>()
    )
}
fn toggle(name: &str, on: bool) -> String {
    format!(r#"<label class="switch"><input type="checkbox" data-toggle="{name}" {}><span></span></label>"#, if on { "checked" } else { "" })
}
fn row(title: &str, desc: &str, control: &str) -> String {
    format!(
        r#"<div class="set-row"><div class="set-text"><div class="set-title">{title}</div>{}</div><div class="set-ctl">{control}</div></div>"#,
        if desc.is_empty() { String::new() } else { format!(r#"<div class="set-desc">{desc}</div>"#) }
    )
}

const SHORTCUTS: [(&str, &str); 11] = [
    ("Ctrl + 1 … 8", "Today, To-do, Goals, Study, Calendar, Routine, Trackers, Timers"),
    ("N", "New block"),
    ("T", "Calendar: go to today"),
    ("D / W / M / Y", "Calendar: Day / Week / Month / Year"),
    ("← / →", "Calendar: previous / next"),
    ("Ctrl + Z", "Undo last change"),
    ("1 – 4 · Enter", "Learn and Test: pick an answer · continue"),
    ("Space · ← →", "Flashcards: flip · previous / next"),
    ("P", "Chinese decks: pinyin above · characters only · pinyin only"),
    ("E", "Chinese decks: literal English under each word, on or off"),
    ("Esc", "Close dialog · dismiss alarm · leave study"),
];

const STUDY_CREDITS: [(&str, &str); 23] = [
    ("German words and sentences", "“Mein Wortschatz” by Jana-DADS (CC BY-SA 4.0), from Wiktionary, Tatoeba (CC BY 2.0 FR), FrequencyWords and the Leipzig Corpora Collection"),
    ("German voice", "Piper by Michael Hansen (MIT) with the Thorsten voice by Thorsten Müller (CC0), downloaded when first used"),
    ("Japanese word frequencies", "wordfreq by Robyn Speer and contributors (CC BY-SA 4.0)"),
    ("Japanese meanings and readings", "JMdict by the Electronic Dictionary Research and Development Group (CC BY-SA 4.0), via jmdict-simplified"),
    ("Japanese example sentences", "Tatoeba and its contributors (CC BY 2.0 FR), with their readings"),
    ("Kanji meanings and readings", "KANJIDIC2 by the Electronic Dictionary Research and Development Group (CC BY-SA 4.0), via jmdict-simplified"),
    ("Stroke order", "KanjiVG by Ulrich Apel (CC BY-SA 3.0)"),
    ("Japanese voice", "piper-plus by ayutaz (MIT; OpenJTalk dictionary © Nara Institute of Science and Technology, BSD) with the voice “Piper Plus:つくよみちゃん” (Tsukuyomi-chan corpus © Rei Yumesaki, used under its terms), downloaded when first used"),
    ("Spanish word frequencies", "wordfreq by Robyn Speer and contributors (CC BY-SA 4.0)"),
    ("Spanish meanings and verb forms", "Wiktionary and its contributors (CC BY-SA 4.0), via kaikki.org; example sentences from Tatoeba (CC BY 2.0 FR)"),
    ("Spanish voice", "Piper by Michael Hansen (MIT) with the es_MX “claude” voice (Apache 2.0, from HirCoir’s Piper-TTS-Spanish), downloaded automatically when the Spanish folder is added"),
    ("Chinese word lists (HSK 1 to 7–9)", "the HSK 3.0 lists as revised for the 2026 exams, from complete-hsk-vocabulary by Yanis Zafirópulos (MIT)"),
    ("Chinese word frequencies", "wordfreq by Robyn Speer and contributors (CC BY-SA 4.0)"),
    ("Chinese meanings and pinyin", "CC-CEDICT by MDBG and its contributors (CC BY-SA 4.0); example sentences and how often each word is read which way from Tatoeba (CC BY 2.0 FR)"),
    ("Chinese stroke order and character notes", "Make Me a Hanzi by Shaunak Kishore (strokes from the Arphic PL fonts, Arphic Public License; character notes LGPL)"),
    ("Chinese voice", "Piper by Michael Hansen (MIT) with the zh_CN “huayan” voice (from the Piper voices; the HuaYan TTS recordings’ license isn’t stated), downloaded automatically when the Chinese folder is added"),
    ("Country maps and capitals", "Natural Earth (public domain). Crimea is shown as part of Ukraine, as the UN recognises it"),
    ("US state maps", "US Census Bureau (public domain)"),
    ("China’s provinces", "Natural Earth admin-1 states and provinces (public domain). Taiwan is drawn on the map but not asked about"),
    ("Place names in Chinese", "written for Cadence in mainland standard forms; each character’s pinyin checked against CC-CEDICT (CC BY-SA 4.0) and the names against Wikidata (CC0)"),
    ("Area codes", "NANPA (in-service codes) and the UCLA Geoportal via nanp-boundaries (public domain)"),
    ("Country flags", "flag-icons by Panayiotis Lipiridis (MIT)"),
    ("State flags", "Wikimedia Commons (public domain)"),
];

/// Show whether each voice is downloaded (after one downloads or is removed).
pub fn refresh_voice() {
    let Some(root) = ROOT.with(|r| r.borrow().clone()) else { return };
    if !root.is_connected() {
        return;
    }
    wasm_bindgen_futures::spawn_local(async move {
        for l in crate::speech::LANGS.iter() {
            let (desc, ctl) = crate::speech::voice_row(l.code).await;
            if let (Some(d), Some(c)) = (qi(&root, &format!("[data-voice-desc=\"{}\"]", l.code)), qi(&root, &format!("[data-voice-ctl=\"{}\"]", l.code))) {
                dom::text(&d, &desc);
                c.set_inner_html(&ctl);
            }
        }
    });
}

pub fn render(container: &Element) {
    let sc = super::fresh_scope();
    ROOT.with(|r| *r.borrow_mut() = Some(container.clone()));
    let st = store::settings();
    let scroll_hour = st.g("scrollHour").as_f64();
    let hours: String = (0..24)
        .map(|h| format!(r#"<option value="{h}" {}>{}</option>"#, if scroll_hour == Some(h as f64) { "selected" } else { "" }, fmt_hour_label(h as f64)))
        .collect();
    let version = UPD.with(|u| u.borrow().info.as_ref().map(|i| i.s("version").to_string())).unwrap_or_default();
    container.set_inner_html(&format!(
        "\n    <div class=\"page settings-page\">\n      <header class=\"toolbar\"><div class=\"tb-left\"><h1>Settings</h1></div></header>\n      <div class=\"settings-wrap\">\n        <section class=\"card\">\n          <div class=\"card-head\"><h2>Appearance</h2></div>\n          {}\n          {}\n          {}\n        </section>\n        <section class=\"card\">\n          <div class=\"card-head\"><h2>Alarms</h2></div>\n          {}\n          {}\n          {}\n          {}\n        </section>\n        <section class=\"card\">\n          <div class=\"card-head\"><h2>Study</h2></div>\n          {}\n          {}\n          {}\n          {}\n          {}\n        </section>\n        <section class=\"card\">\n          <div class=\"card-head\"><h2>App</h2></div>\n          {}\n          {}\n          {}\n        </section>\n        <section class=\"card\">\n          <div class=\"card-head\"><h2>Data</h2></div>\n          {}\n          {}\n          {}\n        </section>\n        <section class=\"card\">\n          <div class=\"card-head\"><h2>Updates</h2></div>\n          <div data-updates>{}</div>\n        </section>\n        <section class=\"card\">\n          <div class=\"card-head\"><h2>Keyboard shortcuts</h2></div>\n          <div class=\"shortcuts\">\n            {}\n          </div>\n        </section>\n        <section class=\"card\">\n          <div class=\"card-head\"><h2>Study credits</h2></div>\n          <ul class=\"credits\">{}</ul>\n        </section>\n        <section class=\"card\">\n          <div class=\"card-head\"><h2>Sound credits</h2></div>\n          <p class=\"muted small credits-intro\">The recorded sounds come from Wikimedia Commons. They were trimmed and evened out in volume for Cadence.</p>\n          <ul class=\"credits\" data-sound-credits>{}</ul>\n        </section>\n        <p class=\"muted small center\">Cadence <span data-version>{}</span> · data saved at every change</p>\n      </div>\n    </div>",
        row("Theme", "", &seg("theme", st.g("theme"), &[("system", "System"), ("light", "Light"), ("dark", "Dark")])),
        row("Time format", "", &seg("hour12", st.g("hour12"), &[("true", "12-hour"), ("false", "24-hour")])),
        row("Calendar opens at", "The hour the Day, Week and Routine grids scroll to.", &format!(r#"<select data-select="scrollHour">{hours}</select>"#)),
        row(
            "Sound",
            "Recorded sounds play through once, then repeat gently while the alarm is up.",
            &format!(r#"<div class="inline"><select data-select="sound" aria-label="Alarm sound">{}</select><button class="btn sm" data-test>{}Play</button></div>"#, sound_options(st.s("sound")), icon("play", 14))
        ),
        row("Volume", "", &format!(r#"<input type="range" min="0" max="1" step="0.05" value="{}" data-range="volume" aria-label="Volume">"#, crate::jv::js_str(st.g("volume")))),
        row("Pop-up when a timer is done", "A small window in the corner of your screen with Dismiss and snooze buttons, even while you’re in another app.", &toggle("popup", st.g("popup") != &Value::Bool(false))),
        row("Bring Cadence to the front", "Also bring the whole Cadence window on top when something rings.", &toggle("bringToFront", st.b("bringToFront"))),
        row("Read slowly", "Speak German, Japanese and Spanish a little slower, to hear every sound.", &toggle("ttsSlow", st.b("ttsSlow"))),
        row("Play automatically", "Read each German, Japanese or Spanish card aloud as it comes up in Flashcards, Learn and Test.", &toggle("ttsAuto", st.b("ttsAuto"))),
        r#"<div class="set-row"><div class="set-text"><div class="set-title">German voice</div><div class="set-desc" data-voice-desc="de">…</div></div><div class="set-ctl" data-voice-ctl="de"></div></div>
          <div class="set-row"><div class="set-text"><div class="set-title">Japanese voice</div><div class="set-desc" data-voice-desc="ja">…</div></div><div class="set-ctl" data-voice-ctl="ja"></div></div>
          <div class="set-row"><div class="set-text"><div class="set-title">Spanish voice</div><div class="set-desc" data-voice-desc="es">…</div></div><div class="set-ctl" data-voice-ctl="es"></div></div>
          <div class="set-row"><div class="set-text"><div class="set-title">Chinese voice</div><div class="set-desc" data-voice-desc="zh">…</div></div><div class="set-ctl" data-voice-ctl="zh"></div></div>"#,
        row("Check my handwriting", "When you write Japanese, check each stroke’s shape, direction and order. Off: write freely, then compare with the model and judge it yourself.", &toggle("writeCheck", st.g("writeCheck") != &Value::Bool(false))),
        row("Shortcuts while studying Japanese", "W opens the writing pad in Flashcards.", ""),
        row("Keep running in the tray", "Closing the window keeps timers and alarms running. Quit from the tray icon.", &toggle("closeToTray", st.b("closeToTray"))),
        row("Open at sign-in", "Start Cadence when you sign in to Windows (installed app only).", &toggle("launchAtLogin", st.b("launchAtLogin"))),
        row(
            "Graphics acceleration",
            "Use the graphics card for drawing. Slightly smoother animation, but about 70 MB more memory. Off keeps Cadence light. Applies after a restart.",
            &toggle("gpu", st.b("gpu"))
        ),
        row("Backup", "Save everything (routine, blocks, trackers, timers, settings and pictures) to a file.", &format!(r#"<button class="btn" data-export>{}Export backup</button>"#, icon("download", 16))),
        row("Restore", "Replace all current data with a backup file.", &format!(r#"<button class="btn" data-import>{}Import backup</button>"#, icon("upload", 16))),
        row("Data folder", "Where Cadence saves automatically.", &format!(r#"<button class="btn" data-folder>{}Open folder</button>"#, icon("folder", 16))),
        updates_html(),
        SHORTCUTS.iter().map(|(k, d)| format!("<div><kbd>{k}</kbd><span>{d}</span></div>")).collect::<String>(),
        STUDY_CREDITS.iter().map(|(what, by)| format!("<li><b>{what}</b> · {by}</li>")).collect::<String>(),
        SOUNDS
            .iter()
            .filter_map(|x| x.credit.as_ref().map(|c| format!(
                r#"<li><b>{}</b> · <a href="{}" target="_blank" rel="noopener">{}</a> by {} · {}</li>"#,
                esc(x.label),
                esc(c.url),
                esc(c.title),
                esc(c.by),
                esc(c.license)
            )))
            .collect::<String>(),
        esc(&version)
    ));

    let page = qi(container, ".page").unwrap();
    sc.on(&page, "click", |e| {
        if let Some(b) = dom::closest(&e, "[data-setting] [data-v]") {
            let name = dom::el_closest(&b, "[data-setting]").map(|x| dom::data_s(&x, "setting")).unwrap_or_default();
            let v = dom::data_s(&b, "v");
            let v = if name == "hour12" { Value::Bool(v == "true") } else { s(v) };
            store::commit(move |d| d.gm("settings").set(&name, v));
            return;
        }
        if dom::closest(&e, "[data-test]").is_some() {
            preview_toggle();
            return;
        }
        if dom::closest(&e, "[data-export]").is_some() {
            wasm_bindgen_futures::spawn_local(export_backup());
            return;
        }
        if dom::closest(&e, "[data-import]").is_some() {
            wasm_bindgen_futures::spawn_local(import_backup());
            return;
        }
        if dom::closest(&e, "[data-folder]").is_some() {
            js::send("open_data_folder", json!({}));
        }
        if let Some(b) = dom::closest(&e, "[data-tts-get]") {
            crate::speech::open_install(&dom::data_s(&b, "tts-get"));
            return;
        }
        if let Some(b) = dom::closest(&e, "[data-tts-remove]") {
            let l = crate::speech::lang(&dom::data_s(&b, "tts-remove"));
            wasm_bindgen_futures::spawn_local(async move {
                let msg = format!("{} and the voice (about {} MB) are deleted from this computer. They download again the next time you listen to {}.", l.engine, l.mb, l.name);
                if !confirm_dialog(&format!("Remove the {} voice?", l.name), &msg, "Remove", "danger").await {
                    return;
                }
                match js::invoke("tts_uninstall", json!({ "lang": l.code })).await {
                    Ok(_) => toast(&format!("{} voice removed", l.name)),
                    Err(e) => toast(&format!("Couldn’t remove it: {}", e.as_string().unwrap_or_default())),
                }
                refresh_voice();
            });
            return;
        }
        if dom::closest(&e, "[data-upd-check]").is_some() {
            wasm_bindgen_futures::spawn_local(check_updates());
            return;
        }
        if dom::closest(&e, "[data-upd-install]").is_some() {
            let found = UPD.with(|u| u.borrow().result.as_ref().map(|r| r.g("found").clone())).unwrap_or(Value::Null);
            if found.is_object() {
                wasm_bindgen_futures::spawn_local(install_update(found.s("path").to_string(), found.s("version").to_string()));
            }
            return;
        }
        if dom::closest(&e, "[data-upd-dir]").is_some() {
            wasm_bindgen_futures::spawn_local(async {
                let cur = store::setting("updateDir");
                let cur = if crate::jv::truthy(&cur) { cur } else { UPD.with(|u| u.borrow().info.as_ref().map(|i| i.g("defaultDir").clone())).unwrap_or(Value::Null) };
                let dir = js::invoke("update_pick_dir", json!({ "current": cur })).await.map(|v| from_js(&v)).unwrap_or(Value::Null);
                if let Some(dir) = dir.as_str().filter(|d| !d.is_empty()) {
                    let dir = dir.to_string();
                    store::commit_with(SILENT, move |d| d.gm("settings").set("updateDir", s(dir)));
                    check_updates().await;
                }
            });
            return;
        }
        if dom::closest(&e, "[data-upd-file]").is_some() {
            wasm_bindgen_futures::spawn_local(async {
                let f = js::invoke("update_pick_file", json!({})).await.map(|v| from_js(&v)).unwrap_or(Value::Null);
                if f.is_object() {
                    install_update(f.s("path").to_string(), f.s("version").to_string()).await;
                }
            });
        }
    });
    wasm_bindgen_futures::spawn_local(check_updates());
    refresh_voice();
    sc.on(&page, "change", |e| {
        if let Some(sel) = dom::closest(&e, "[data-select]") {
            let name = dom::data_s(&sel, "select");
            let raw = dom::val(&sel);
            let v = if name == "scrollHour" { n(js::plus(&raw)) } else { s(&raw) };
            let n2 = name.clone();
            store::commit(move |d| d.gm("settings").set(&n2, v));
            if name == "sound" {
                sounds::stop_sound(400.0);
                if raw != "none" {
                    sounds::play(&raw, store::setting("volume").as_f64().unwrap_or(f64::NAN));
                }
            }
        }
        if let Some(tg) = dom::closest(&e, "[data-toggle]") {
            let name = dom::data_s(&tg, "toggle");
            let on = dom::checked(&tg);
            let n2 = name.clone();
            store::commit(move |d| d.gm("settings").set(&n2, Value::Bool(on)));
            if name == "gpu" {
                toast_action("Restart Cadence to apply", "Restart now", || {
                    wasm_bindgen_futures::spawn_local(async {
                        store::save_now().await;
                        js::send("relaunch", json!({}));
                    });
                });
            }
        }
        if let Some(rg) = dom::closest(&e, "[data-range]") {
            let name = dom::data_s(&rg, "range");
            let v = js::plus(&dom::val(&rg));
            store::commit_with(SILENT, move |d| d.gm("settings").set(&name, n(v)));
            let snd = store::setting("sound");
            let kind = if snd.as_str() == Some("none") { "chime".to_string() } else { crate::jv::js_str(&snd) };
            sounds::play(&kind, v);
        }
    });
}

async fn export_backup() {
    // Pictures go inside the backup, so restoring it on another computer brings them along.
    let data = store::data();
    let mut pictures = serde_json::Map::new();
    for id in referenced_image_ids(&data) {
        if let Ok(v) = js::invoke("images_read", json!({ "id": id })).await {
            if let Some(b64) = v.as_string().filter(|b| !b.is_empty()) {
                pictures.insert(id, Value::String(b64));
            }
        }
    }
    let backup = if pictures.is_empty() {
        (*data).clone()
    } else {
        let mut b = (*data).clone();
        b.set("pictures", Value::Object(pictures));
        b
    };
    let content = serde_json::to_string_pretty(&backup).unwrap_or_default();
    let p = js::invoke(
        "file_save",
        json!({ "defaultName": format!("cadence-backup-{}.json", date_key(&Dt::now())), "content": content, "filters": [{ "name": "Cadence backup", "extensions": ["json"] }] }),
    )
    .await
    .map(|v| from_js(&v))
    .unwrap_or(Value::Null);
    if crate::jv::truthy(&p) {
        toast("Backup saved");
    }
}

async fn import_backup() {
    let text = js::invoke("file_open", json!({ "filters": [{ "name": "Cadence backup", "extensions": ["json"] }] })).await.ok().and_then(|v| v.as_string());
    let Some(text) = text else { return };
    let Ok(mut parsed) = serde_json::from_str::<Value>(&text) else {
        toast("That file isn’t a valid backup");
        return;
    };
    if !(parsed.is_object() && (parsed.has("routines") || parsed.has("trackers") || parsed.has("events"))) {
        toast("That file isn’t a Cadence backup");
        return;
    }
    if !confirm_dialog("Replace all data?", "Everything currently in Cadence will be replaced by the backup. Export a backup first if you want to keep it.", "Replace", "danger").await {
        return;
    }
    let pictures = parsed.g("pictures").clone();
    parsed.del("pictures");
    if let Some(p) = pictures.as_object() {
        for (id, b64) in p {
            let _ = js::invoke("images_write", json!({ "id": id, "base64": crate::jv::js_str(b64) })).await;
        }
    }
    store::replace_data(&parsed);
    toast("Backup restored");
}

// ---------------------------------------------------------------- updates
fn version_parts(v: &str) -> Vec<f64> {
    v.split('.').map(|p| {
        let x = js::parse_int(p);
        if x.is_nan() || x == 0.0 {
            0.0
        } else {
            x
        }
    }).collect()
}
fn compare_versions(a: &str, b: &str) -> f64 {
    let (x, y) = (version_parts(a), version_parts(b));
    for i in 0..3 {
        let (p, q) = (x.get(i).copied().unwrap_or(0.0), y.get(i).copied().unwrap_or(0.0));
        if p != q {
            return p - q;
        }
    }
    0.0
}

fn updates_html() -> String {
    UPD.with(|u| {
        let u = u.borrow();
        let info = u.info.as_ref();
        let r = u.result.as_ref();
        let upd_dir = store::setting("updateDir");
        let dir = r
            .map(|r| r.s("dir").to_string())
            .filter(|d| !d.is_empty())
            .or_else(|| upd_dir.as_str().filter(|d| !d.is_empty()).map(String::from))
            .or_else(|| info.map(|i| i.s("defaultDir").to_string()).filter(|d| !d.is_empty()))
            .unwrap_or_default();
        let mut ctl = format!(r#"<button class="btn" data-upd-check {}>{}Check again</button>"#, if u.checking { "disabled" } else { "" }, icon("restart", 16));
        let mut desc: String;
        if info.is_none() || (u.checking && r.is_none()) {
            desc = "Looking for updates…".into();
        } else if r.is_some_and(|r| r.b("missing")) {
            desc = "The update folder doesn’t exist. Choose the folder your Cadence installers are saved in.".into();
        } else if r.is_some_and(|r| r.b("newer")) {
            let r = r.unwrap();
            desc = format!(
                r#"<b class="upd-ready">Version {} is ready to install.</b> Cadence closes, updates and opens again in a few seconds. Your data stays as it is."#,
                esc(&crate::jv::js_str(r.g("found").g("version")))
            );
            ctl = format!(r#"<button class="btn primary" data-upd-install {}>{}Update now</button>"#, if info.unwrap().b("installed") { "" } else { "disabled" }, icon("download", 16));
        } else if let Some(f) = r.map(|r| r.g("found")).filter(|f| f.is_object()) {
            desc = format!("You have the newest version. The newest installer in the update folder is {}.", esc(&crate::jv::js_str(f.g("version"))));
        } else {
            desc = "No Cadence installers in the update folder yet.".into();
        }
        if info.is_some_and(|i| !i.b("installed")) {
            desc += " Updates install over the installed app, so they’re off while Cadence runs from its source code.";
        }
        let ver = info.map(|i| i.s("version").to_string()).unwrap_or_default();
        row(&format!("Cadence {}", esc(&ver)), &desc, &ctl)
            + &row("Update folder", &format!(r#"<span class="upd-dir" title="{0}">{0}</span>"#, esc(&dir)), &format!(r#"<button class="btn" data-upd-dir>{}Change…</button>"#, icon("folder", 16)))
            + &row(
                "Install from a file",
                "Use a Cadence installer you downloaded or were sent.",
                &format!(r#"<button class="btn" data-upd-file {}>{}Choose installer…</button>"#, if info.is_some_and(|i| !i.b("installed")) { "disabled" } else { "" }, icon("upload", 16)),
            )
    })
}

fn draw_updates() {
    let Some(root) = ROOT.with(|r| r.borrow().clone()) else { return };
    if let Some(b) = qi(&root, "[data-updates]") {
        b.set_inner_html(&updates_html());
    }
    if let Some(v) = qi(&root, "[data-version]") {
        if let Some(ver) = UPD.with(|u| u.borrow().info.as_ref().map(|i| i.s("version").to_string())) {
            dom::text(&v, &ver);
        }
    }
}

async fn check_updates() {
    UPD.with(|u| u.borrow_mut().checking = true);
    draw_updates();
    if UPD.with(|u| u.borrow().info.is_none()) {
        match js::invoke("update_info", json!({})).await {
            Ok(v) => UPD.with(|u| u.borrow_mut().info = Some(from_js(&v))),
            Err(e) => js::log_err("update check failed", &e),
        }
    }
    let dir = store::setting("updateDir");
    let dir = if crate::jv::truthy(&dir) { dir } else { Value::Null };
    let res = js::invoke("update_check", json!({ "dir": dir })).await;
    UPD.with(|u| {
        let mut u = u.borrow_mut();
        u.result = match res {
            Ok(v) => Some(from_js(&v)),
            Err(e) => {
                js::log_err("update check failed", &e);
                None
            }
        };
        u.checking = false;
    });
    draw_updates();
}

async fn install_update(file: String, version: String) {
    let cur = UPD.with(|u| u.borrow().info.as_ref().map(|i| i.s("version").to_string())).unwrap_or_default();
    let older = !version.is_empty() && !cur.is_empty() && compare_versions(&version, &cur) <= 0.0;
    let title = if version.is_empty() { "Install this file?".to_string() } else { format!("Update to Cadence {version}?") };
    let msg = if older {
        format!("This installer is version {version}, and you already have {cur}. Install it anyway? Cadence closes and opens again in a few seconds.")
    } else {
        format!("Cadence closes, installs {}, and opens again in a few seconds. Your data stays as it is.", if version.is_empty() { "it" } else { "the update" })
    };
    if !confirm_dialog(&title, &msg, if older { "Install anyway" } else { "Update now" }, "primary").await {
        return;
    }
    store::save_now().await;
    let r = js::invoke("update_install", json!({ "file": file })).await.map(|v| from_js(&v)).unwrap_or(Value::Null);
    if !r.b("ok") {
        let e = r.s("error");
        toast(if e.is_empty() { "The update couldn’t start" } else { e });
        return;
    }
    toast_with("Updating… Cadence will open again in a few seconds", None, 10000.0);
}

fn sound_options(sel: &str) -> String {
    let opt = |v: &str, l: &str| format!(r#"<option value="{v}" {}>{}</option>"#, if sel == v { "selected" } else { "" }, esc(l));
    let group = |g: &str| SOUNDS.iter().filter(|x| x.group == g).map(|x| opt(x.id, x.label)).collect::<String>();
    format!(r#"<optgroup label="Gentle">{}</optgroup><optgroup label="Classic">{}</optgroup>{}"#, group("gentle"), group("classic"), opt("none", "Silent"))
}

/// Play the chosen sound, or stop it if it's already playing.
fn preview_toggle() {
    wasm_bindgen_futures::spawn_local(async {
        let playing = js::invoke("sound_playing", json!({})).await.ok().and_then(|v| v.as_bool()).unwrap_or(false);
        if playing {
            sounds::stop_sound(400.0);
            return;
        }
        let snd = store::setting("sound");
        let kind = if snd.as_str() == Some("none") { "bowl".to_string() } else { crate::jv::js_str(&snd) };
        sounds::play(&kind, store::setting("volume").as_f64().unwrap_or(f64::NAN));
    });
}

pub fn unmount() {
    ROOT.with(|r| *r.borrow_mut() = None);
    sounds::stop_sound(400.0);
}
