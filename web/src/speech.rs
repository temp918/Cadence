//! Read aloud in Study: German, Japanese, Spanish and Chinese. The speaking happens natively (Piper / piper-plus, see
//! app/src/tts.rs); this side draws the speaker buttons, offers each language's one-time voice
//! download, and can speak automatically.

use crate::dom::{self, qi};
use crate::js::{self, from_js, num};
use crate::jv::{JMut, J};
use crate::store;
use crate::ui::{open_modal, toast, Action, Modal, ModalOpts};
use crate::util::{esc, icon};
use serde_json::{json, Value};
use std::cell::RefCell;

thread_local! {
    /// A phrase waiting for its voice to finish downloading: (language, text).
    static PENDING: RefCell<Option<(String, String)>> = const { RefCell::new(None) };
    static LAST_AUTO: RefCell<String> = const { RefCell::new(String::new()) };
}

/// What each language needs to know: name, voice, download size, credit.
pub struct Lang {
    pub code: &'static str,
    pub name: &'static str,
    pub engine: &'static str,
    pub voice: &'static str,
    pub mb: u32,
    pub about: &'static str,
}
pub const LANGS: [Lang; 4] = [
    Lang {
        code: "de",
        name: "German",
        engine: "Piper",
        voice: "Thorsten",
        mb: 85,
        about: "Cadence reads German aloud with <b>Piper</b>, a free text-to-speech program that runs on your computer, and the <b>Thorsten</b> German voice. Nothing is sent over the internet while you study.",
    },
    Lang {
        code: "ja",
        name: "Japanese",
        engine: "piper-plus",
        voice: "Tsukuyomi-chan",
        mb: 75,
        about: "Cadence reads Japanese aloud with <b>piper-plus</b>, a free text-to-speech program that runs on your computer (Piper with a Japanese reading dictionary built in), and the <b>Tsukuyomi-chan</b> voice (“Piper Plus:つくよみちゃん”, free for personal use under its corpus terms). Nothing is sent over the internet while you study.",
    },
    Lang {
        code: "es",
        name: "Spanish",
        engine: "Piper",
        voice: "Claude (Mexican Spanish)",
        mb: 85,
        about: "Cadence reads Spanish aloud with <b>Piper</b>, a free text-to-speech program that runs on your computer, and the <b>es_MX “claude”</b> voice (Mexican Spanish, Apache 2.0). Nothing is sent over the internet while you study.",
    },
    Lang {
        code: "zh",
        name: "Chinese",
        engine: "Piper",
        voice: "Huayan (Mandarin)",
        mb: 85,
        about: "Cadence reads Mandarin Chinese aloud with <b>Piper</b>, a free text-to-speech program that runs on your computer, and the <b>zh_CN “huayan”</b> voice (a Mandarin voice from the Piper project; its recordings come from the HuaYan TTS dataset, whose license isn’t stated). Nothing is sent over the internet while you study.",
    },
];
pub fn lang(code: &str) -> &'static Lang {
    LANGS.iter().find(|l| l.code == code).unwrap_or(&LANGS[0])
}

/// The language a deck's term side is read in, if any.
pub fn deck_lang(set: &Value) -> Option<&'static str> {
    match set.s("lang") {
        "de" => Some("de"),
        "ja" => Some("ja"),
        "es" => Some("es"),
        "zh" => Some("zh"),
        _ => None,
    }
}

/// A small speaker button that reads `text` aloud in `code`.
pub fn btn_in(code: &str, text: &str) -> String {
    if text.trim().is_empty() {
        return String::new();
    }
    format!(
        r#"<button type="button" class="icon-btn sm speak-btn" data-speak="{}" data-speak-lang="{}" aria-label="Listen" title="Listen ({})">{}</button>"#,
        esc(text),
        code,
        lang(code).name,
        icon("speaker", 15)
    )
}
/// A speaker button that plays a recording that comes with Cadence (`path` in the library).
pub fn clip_btn(path: &str) -> String {
    format!(
        r#"<button type="button" class="icon-btn sm speak-btn" data-clip="{}" aria-label="Listen to the recording" title="Listen to the recording">{}</button>"#,
        esc(path),
        icon("speaker", 15)
    )
}
/// Play a recording that comes with Cadence (a real speaker), lighting up `btn` while it plays.
pub fn play_clip(btn: Option<web_sys::Element>, path: &str) {
    let path = format!("library/{}", path.trim_start_matches("library/"));
    wasm_bindgen_futures::spawn_local(async move {
        if let Some(b) = &btn {
            dom::add_class(b, "busy");
        }
        let vol = store::setting("volume").as_f64().filter(|v| v.is_finite()).unwrap_or(1.0).max(0.35);
        let res = js::invoke("play_clip", json!({ "path": path, "volume": vol })).await;
        if let Some(b) = &btn {
            dom::remove_class(b, "busy");
        }
        match res {
            Ok(v) => {
                if let Some(b) = btn {
                    dom::add_class(&b, "playing");
                    dom::later((v.as_f64().unwrap_or(0.0) * 1000.0).max(300.0), move || dom::remove_class(&b, "playing"));
                }
            }
            Err(e) => toast(&format!("Couldn’t play the recording. {}", e.as_string().unwrap_or_default())),
        }
    });
}
/// Whether a language's voice is downloaded (to speak on its own only when it is).
pub async fn installed(code: &str) -> bool {
    status(code).await.b("installed")
}
/// Read aloud now if the voice is there; never ask to download it.
pub fn speak_if_installed(code: &str, text: &str) {
    if text.trim().is_empty() {
        return;
    }
    let (code, text) = (code.to_string(), text.to_string());
    wasm_bindgen_futures::spawn_local(async move {
        if status(&code).await.b("installed") {
            say(None, code, text).await;
        }
    });
}
/// Read aloud slowly, whatever Settings says (Dictation's “Slowly” button).
pub fn speak_slowly(code: &str, text: &str) {
    if text.trim().is_empty() {
        return;
    }
    let (code, text) = (code.to_string(), text.to_string());
    wasm_bindgen_futures::spawn_local(async move {
        if !status(&code).await.b("installed") {
            PENDING.with(|p| *p.borrow_mut() = Some((code.clone(), text)));
            open_install(&code);
            return;
        }
        let vol = store::setting("volume").as_f64().filter(|v| v.is_finite()).unwrap_or(1.0).max(0.35);
        if let Err(e) = js::invoke("tts_speak", json!({ "text": text, "lang": code, "slow": true, "volume": vol })).await {
            toast(&format!("Couldn’t read that aloud. {}", e.as_string().unwrap_or_default()));
        }
    });
}
/// German speaker button (the older call).
pub fn btn(text: &str) -> String {
    btn_in("de", text)
}

pub fn slow() -> bool {
    store::setting("ttsSlow").as_bool().unwrap_or(false)
}
pub fn auto() -> bool {
    store::setting("ttsAuto").as_bool().unwrap_or(false)
}

pub fn init() {
    // Capture phase, so a speaker inside a flashcard doesn't also flip it.
    dom::on_forever(&dom::doc(), "click", true, |e| {
        if let Some(b) = dom::closest(&e, "[data-clip]") {
            e.prevent_default();
            e.stop_propagation();
            let path = dom::data_s(&b, "clip");
            play_clip(Some(b), &path);
            return;
        }
        if let Some(b) = dom::closest(&e, "[data-speak]") {
            e.prevent_default();
            e.stop_propagation();
            let code = dom::data(&b, "speak-lang").unwrap_or_else(|| "de".into());
            speak_from(Some(b.clone()), code, dom::data_s(&b, "speak"));
            return;
        }
        // Web links open in the browser (a guide's "More guides", credits).
        if let Some(a) = dom::closest(&e, "a[data-ext], a[target=\"_blank\"]") {
            e.prevent_default();
            let url = a.get_attribute("href").unwrap_or_default();
            js::send("open_url", json!({ "url": url }));
        }
    });
}

/// Read `text` aloud (asking to download the voice first if needed).
pub fn speak(code: &str, text: &str) {
    speak_from(None, code.to_string(), text.to_string());
}

/// Speak automatically (Settings → "Play automatically"), once per new phrase.
pub fn auto_speak(code: &str, text: &str) {
    if !auto() || text.trim().is_empty() {
        return;
    }
    let same = LAST_AUTO.with(|l| {
        let mut l = l.borrow_mut();
        let key = format!("{code}|{text}");
        let same = *l == key;
        *l = key;
        same
    });
    if same {
        return;
    }
    let (code, text) = (code.to_string(), text.to_string());
    wasm_bindgen_futures::spawn_local(async move {
        // Only when the voice is there already: never pop up a download on its own.
        if status(&code).await.b("installed") {
            say(None, code, text).await;
        }
    });
}
/// Play a card's recording automatically (Settings → "Play automatically"), once per new card.
pub fn auto_clip(path: &str) {
    if !auto() {
        return;
    }
    let same = LAST_AUTO.with(|l| {
        let mut l = l.borrow_mut();
        let key = format!("clip|{path}");
        let same = *l == key;
        *l = key;
        same
    });
    if !same {
        play_clip(None, path);
    }
}
/// Forget the last automatic phrase (a new card can say the same text again).
pub fn reset_auto() {
    LAST_AUTO.with(|l| l.borrow_mut().clear());
}

fn speak_from(btn: Option<web_sys::Element>, code: String, text: String) {
    if text.trim().is_empty() {
        return;
    }
    wasm_bindgen_futures::spawn_local(async move {
        if !status(&code).await.b("installed") {
            PENDING.with(|p| *p.borrow_mut() = Some((code.clone(), text)));
            open_install(&code);
            return;
        }
        say(btn, code, text).await;
    });
}

async fn status(code: &str) -> Value {
    js::invoke("tts_status", json!({ "lang": code })).await.map(|v| from_js(&v)).unwrap_or(Value::Null)
}

async fn say(btn: Option<web_sys::Element>, code: String, text: String) {
    if let Some(b) = &btn {
        dom::add_class(b, "busy");
    }
    let vol = store::setting("volume").as_f64().filter(|v| v.is_finite()).unwrap_or(1.0).max(0.35);
    let res = js::invoke("tts_speak", json!({ "text": text, "lang": code, "slow": slow(), "volume": vol })).await;
    if let Some(b) = &btn {
        dom::remove_class(b, "busy");
    }
    match res {
        Ok(v) => {
            if let Some(b) = btn {
                let secs = v.as_f64().unwrap_or(0.0);
                dom::add_class(&b, "playing");
                dom::later((secs * 1000.0).max(300.0), move || dom::remove_class(&b, "playing"));
            }
        }
        Err(e) => {
            let msg = e.as_string().unwrap_or_default();
            if msg == "not-installed" {
                PENDING.with(|p| *p.borrow_mut() = Some((code.clone(), text)));
                open_install(&code);
            } else {
                toast(&format!("Couldn’t read that aloud. {msg}"));
            }
        }
    }
}

fn mb(bytes: f64) -> String {
    num((bytes / 1_048_576.0).round())
}

/// The one-time download of a language's speech program and voice, with progress.
pub fn open_install(code: &str) {
    if crate::ui::top_modal().is_some_and(|m| m.el().class_list().contains("tts-modal")) {
        return;
    }
    let l = lang(code);
    let body = format!(
        r#"<div class="tts-install">
      <div class="tts-icon">{}</div>
      <p>{}</p>
      <p class="muted small">This is a one-time download of about {} MB from GitHub and Hugging Face, saved in your local app data folder. You can remove it in Settings.</p>
      <div class="tts-progress" data-progress hidden><div class="bar"><div data-bar></div></div><small data-progress-text></small></div>
      <p class="tts-error" data-error hidden></p>
    </div>"#,
        icon("speaker", 26),
        l.about,
        l.mb
    );
    let code = l.code;
    open_modal(
        ModalOpts {
            title: format!("Hear {}", l.name),
            width: 480,
            class_name: "tts-modal".into(),
            body,
            actions: vec![
                Action::new("Not now", "ghost"),
                Action::new("Download voice", "primary").click(move |m| {
                    start_install(m, code);
                    true
                }),
            ],
            ..Default::default()
        },
        |_, m| {
            let m = m.clone();
            m.on_close(|| PENDING.with(|p| *p.borrow_mut() = None));
        },
    );
}

/// A ready-made folder whose voice installs by itself (Spanish): download it in the background,
/// once. If it's removed later in Settings, it stays removed.
pub fn auto_install(code: &str) {
    if store::data().g("voiceAuto").g(code) != &Value::Null {
        return;
    }
    let code = code.to_string();
    let c2 = code.clone();
    store::commit_with(store::SILENT, move |d| {
        if !d.g("voiceAuto").is_object() {
            d.set("voiceAuto", json!({}));
        }
        d.gm("voiceAuto").set(&c2, json!(true));
    });
    wasm_bindgen_futures::spawn_local(async move {
        let st = status(&code).await;
        if st.b("installed") || st.b("installing") {
            return;
        }
        if js::invoke("tts_install", json!({ "lang": code })).await.map(|v| from_js(&v)).ok() == Some(Value::Bool(true)) {
            toast(&format!("Downloading the {} voice in the background (about {} MB). You can follow it in Settings.", lang(&code).name, lang(&code).mb));
            watch_install(code).await;
        }
    });
}
async fn watch_install(code: String) {
    loop {
        let st = status(&code).await;
        if !st.b("installing") {
            if st.b("installed") {
                toast(&format!("{} voice ready", lang(&code).name));
                crate::views::settings::refresh_voice();
            }
            return;
        }
        sleep(1500.0).await;
    }
}

fn start_install(m: &Modal, code: &'static str) {
    let el = m.el();
    if let Some(b) = qi(&el, ".modal-foot .btn.primary") {
        let _ = b.set_attribute("disabled", "");
        dom::text(&b, "Downloading…");
    }
    if let Some(e) = qi(&el, "[data-error]") {
        dom::set_hidden(&e, true);
    }
    let m = m.clone();
    wasm_bindgen_futures::spawn_local(async move {
        let _ = js::invoke("tts_install", json!({ "lang": code })).await;
        loop {
            if m.is_closed() {
                return;
            }
            let st = status(code).await;
            let el = m.el();
            if let (Some(p), Some(bar), Some(t)) = (qi(&el, "[data-progress]"), qi(&el, "[data-bar]"), qi(&el, "[data-progress-text]")) {
                dom::set_hidden(&p, false);
                let (done, total) = (st.f("done"), st.f("total").max(1.0));
                dom::style(&bar, "width", &format!("{}%", num((done / total * 100.0).min(100.0))));
                dom::text(&t, &format!("{} of {} MB", mb(done), mb(total)));
            }
            if st.b("installed") && !st.b("installing") {
                // Take the waiting phrase first: closing the dialog forgets it.
                let pending = PENDING.with(|p| p.borrow_mut().take());
                m.close_null();
                toast(&format!("{} voice ready", lang(code).name));
                if let Some((c, text)) = pending {
                    say(None, c, text).await;
                }
                crate::views::settings::refresh_voice();
                return;
            }
            if !st.b("installing") {
                if let Some(e) = qi(&el, "[data-error]") {
                    dom::set_hidden(&e, false);
                    dom::text(&e, if st.s("error").is_empty() { "The download stopped. Try again." } else { st.s("error") });
                }
                if let Some(b) = qi(&el, ".modal-foot .btn.primary") {
                    let _ = b.remove_attribute("disabled");
                    dom::text(&b, "Try again");
                }
                return;
            }
            sleep(400.0).await;
        }
    });
}

pub async fn sleep(ms: f64) {
    let (tx, rx) = futures_channel::oneshot::channel::<()>();
    dom::later(ms, move || {
        let _ = tx.send(());
    });
    let _ = rx.await;
}

/// Settings: a language's voice state as one line, and the button next to it.
pub async fn voice_row(code: &str) -> (String, String) {
    let st = status(code).await;
    let l = lang(code);
    if st.b("installed") {
        (
            format!("Downloaded (about {} MB). Remove it to free the space; it downloads again the next time you listen.", l.mb),
            format!(r#"<button class="btn" data-tts-remove="{}">{}Remove</button>"#, l.code, icon("trash", 16)),
        )
    } else if st.b("installing") {
        ("Downloading…".into(), String::new())
    } else {
        (
            format!("Not downloaded yet. It downloads (about {} MB) the first time you listen to {}.", l.mb, l.name),
            format!(r#"<button class="btn" data-tts-get="{}">{}Download</button>"#, l.code, icon("download", 16)),
        )
    }
}
