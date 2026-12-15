//! Cadence: the native side. One window (the UI is Rust compiled to WebAssembly), a tray icon, the corner
//! alarm pop-up, saving data, pictures, file dialogs, notifications, sounds and updates.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod audio;
mod tts;
mod win;

use serde::Deserialize;
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::window::{Color, ProgressBarState, ProgressBarStatus};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

const APP_ID: &str = "com.geovian.cadence";
const ICON_PNG: &[u8] = include_bytes!("../../ui/assets/icon.png");
const TRAY_PNG: &[u8] = include_bytes!("../../ui/assets/tray.png");
const QUOTE_DEFAULT: &[u8] = include_bytes!("../../ui/assets/images/quote-default.jpg");

// ---------------------------------------------------------------- environment

/// Tests point this at a throwaway folder so they never touch real data.
fn test_data_dir() -> Option<PathBuf> {
    std::env::var_os("CADENCE_USER_DATA").filter(|v| !v.is_empty()).map(PathBuf::from)
}
fn is_test() -> bool {
    static T: OnceLock<bool> = OnceLock::new();
    *T.get_or_init(|| test_data_dir().is_some())
}
fn env_flag(name: &str) -> bool {
    std::env::var_os(name).is_some_and(|v| !v.is_empty())
}
/// Where cadence-data.json and the pictures live: %APPDATA%\Cadence (the same folder as before).
fn user_data() -> &'static PathBuf {
    static P: OnceLock<PathBuf> = OnceLock::new();
    P.get_or_init(|| {
        test_data_dir().unwrap_or_else(|| {
            let base = std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(|| win::known_folder(win::Folder::RoamingAppData));
            base.join("Cadence")
        })
    })
}
fn data_file() -> PathBuf {
    user_data().join("cadence-data.json")
}
fn images_dir() -> PathBuf {
    user_data().join("images")
}
fn now_ms() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
}

// ---------------------------------------------------------------- persistence

fn read_data() -> Option<String> {
    let f = data_file();
    let bak = user_data().join("cadence-data.json.bak");
    for p in [f, bak] {
        if let Ok(text) = std::fs::read_to_string(&p) {
            if serde_json::from_str::<serde::de::IgnoredAny>(&text).is_ok() {
                return Some(text);
            }
            eprintln!("Could not read {}", p.display());
        }
    }
    None
}

fn write_data(json: &[u8]) -> Result<(), String> {
    // Validate before touching disk so a bad payload can never clobber good data.
    serde_json::from_slice::<serde::de::IgnoredAny>(json).map_err(|e| e.to_string())?;
    let f = data_file();
    std::fs::create_dir_all(user_data()).map_err(|e| e.to_string())?;
    let tmp = user_data().join("cadence-data.json.tmp");
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    if f.exists() {
        let _ = std::fs::copy(&f, user_data().join("cadence-data.json.bak"));
    }
    std::fs::rename(&tmp, &f).map_err(|e| e.to_string())
}

/// Graphics acceleration: off by default. Cadence is flat 2D UI, so software drawing is plenty and keeps
/// the GPU process (and its memory) away. Settings > "Graphics acceleration" turns it on after a restart.
fn gpu_on() -> bool {
    if let Ok(v) = std::env::var("CADENCE_GPU") {
        return v == "1";
    }
    read_data()
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .and_then(|v| v.get("settings")?.get("gpu")?.as_bool())
        .unwrap_or(false)
}

fn browser_args() -> &'static str {
    static ARGS: OnceLock<String> = OnceLock::new();
    ARGS.get_or_init(|| {
        // Timers and alarms must keep running while the window is hidden in the tray or minimized, so the page
        // is never throttled or treated as occluded. --expose-gc lets the page tidy up in the background.
        // The network service runs inside the browser process (one process fewer, ~9 MB less).
        let mut args = String::from(
            "--enable-features=NetworkServiceInProcess2 \
             --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion,AudioServiceOutOfProcess \
             --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows \
             --js-flags=--expose-gc",
        );
        if !gpu_on() {
            // Software drawing needs no separate GPU process (~10 MB less).
            args.push_str(" --disable-gpu --disable-gpu-compositing --in-process-gpu");
        }
        // Tests can try extra browser switches (e.g. memory experiments).
        if let Ok(extra) = std::env::var("CADENCE_EXTRA_ARGS") {
            if is_test() && !extra.trim().is_empty() {
                args.push(' ');
                args.push_str(extra.trim());
            }
        }
        if let Ok(port) = std::env::var("CADENCE_CDP_PORT") {
            if is_test() && !port.is_empty() && port.chars().all(|c| c.is_ascii_digit()) {
                args.push_str(&format!(" --remote-debugging-port={port}"));
            }
        }
        args
    })
}

fn webview_data_dir() -> Option<PathBuf> {
    // Tests get their own browser profile next to their data, so they never share (or clash with) the real one.
    test_data_dir().map(|d| d.join("WebView2"))
}

// ---------------------------------------------------------------- shared state

#[derive(Default)]
struct PopupState {
    items: Value,
    count: usize,
    dark: bool,
    /// Content height reported by the pop-up page (CSS pixels).
    height: f64,
    /// Bumped whenever something happens, so the 15-second "free the pop-up" timer knows it's stale.
    generation: u64,
    /// The pop-up page has drawn its content at least once since it was created.
    painted: bool,
    /// Its window is being made (on a worker thread).
    creating: bool,
}

struct Shared {
    quitting: AtomicBool,
    close_to_tray: AtomicBool,
    tray_hint_shown: AtomicBool,
    popup: Mutex<PopupState>,
    /// Tests can declare the main window focused or not, to drive the pop-up logic deterministically.
    test_main_focused: Mutex<Option<bool>>,
    test_last_update: Mutex<Option<Value>>,
    test_notifications: Mutex<Vec<Value>>,
    background_gen: AtomicU64,
    minimized: AtomicBool,
}

fn shared(app: &AppHandle) -> tauri::State<'_, Shared> {
    app.state::<Shared>()
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}
fn popup_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("popup")
}

fn eval_main(app: &AppHandle, js: &str) {
    if let Some(w) = main_window(app) {
        let _ = w.eval(js);
    }
}

// ---------------------------------------------------------------- window

fn show_window(app: &AppHandle) {
    let Some(w) = main_window(app) else { return };
    if w.is_minimized().unwrap_or(false) {
        let _ = w.unminimize();
    }
    let _ = w.show();
    let _ = w.set_focus();
    on_foreground(app);
    sync_popup(app);
}

/// Tests run on a second monitor when there is one, so they stay out of the way on the main screen.
/// CADENCE_TEST_DISPLAY=primary keeps them on the main screen.
fn test_monitor(app: &AppHandle) -> Option<tauri::Monitor> {
    if !is_test() || std::env::var("CADENCE_TEST_DISPLAY").as_deref() == Ok("primary") {
        return None;
    }
    let primary = app.primary_monitor().ok().flatten()?;
    app.available_monitors().ok()?.into_iter().find(|m| m.position() != primary.position())
}

fn bg_color(dark: bool) -> Color {
    if dark {
        Color(0x1c, 0x1c, 0x1e, 255)
    } else {
        Color(0xf6, 0xf6, 0xf7, 255)
    }
}

fn create_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("renderer/index.html".into()))
        .title("Cadence")
        .inner_size(1320.0, 860.0)
        .min_inner_size(980.0, 640.0)
        .decorations(false)
        .shadow(true)
        .visible(false)
        .focused(!is_test())
        .background_color(bg_color(win::system_dark()))
        .additional_browser_args(browser_args())
        .disable_drag_drop_handler()
        .zoom_hotkeys_enabled(false);
    if let Some(dir) = webview_data_dir() {
        b = b.data_directory(dir);
    }
    if let Some(m) = test_monitor(app) {
        let wa = m.work_area();
        let s = m.scale_factor();
        b = b.position((wa.position.x as f64) / s + 40.0, (wa.position.y as f64) / s + 40.0);
    } else {
        b = b.center();
    }
    if let Ok(icon) = tauri::image::Image::from_bytes(ICON_PNG) {
        b = b.icon(icon)?;
    }
    let w = b.build()?;
    let app2 = app.clone();
    w.on_window_event(move |ev| match ev {
        WindowEvent::CloseRequested { api, .. } => {
            let st = shared(&app2);
            if st.quitting.load(Ordering::SeqCst) {
                return;
            }
            api.prevent_close();
            if st.close_to_tray.load(Ordering::SeqCst) && app2.tray_by_id("main").is_some() && !is_test() {
                if let Some(w) = main_window(&app2) {
                    win::hide(&w);
                }
                on_background(&app2);
                sync_popup(&app2);
                if !st.tray_hint_shown.swap(true, Ordering::SeqCst) {
                    notify(&app2, "Cadence is still running", "Timers and alarms keep working. Open Cadence from the tray icon.");
                }
            } else {
                request_quit(&app2);
            }
        }
        WindowEvent::Focused(_) => {
            sync_popup(&app2);
        }
        WindowEvent::Resized(_) => {
            let min = main_window(&app2).and_then(|w| w.is_minimized().ok()).unwrap_or(false);
            let st = shared(&app2);
            let was = st.minimized.swap(min, Ordering::SeqCst);
            if min && !was {
                on_background(&app2);
            } else if !min && was {
                on_foreground(&app2);
            }
            sync_popup(&app2);
            eval_main(&app2, "window.__cadenceWindowState&&window.__cadenceWindowState()");
        }
        _ => {}
    });
    Ok(w)
}

/// Hidden or minimized: the page keeps running for alarms, but frees what it no longer needs.
fn on_background(app: &AppHandle) {
    let st = shared(app);
    let gen = st.background_gen.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(1500));
        if shared(&app).background_gen.load(Ordering::SeqCst) != gen {
            return;
        }
        let app2 = app.clone();
        let _ = app.run_on_main_thread(move || {
            let Some(w) = main_window(&app2) else { return };
            let in_front = win::is_visible(&w) && !w.is_minimized().unwrap_or(false);
            if in_front {
                return;
            }
            let _ = w.eval("try{globalThis.gc&&globalThis.gc()}catch(e){}");
            win::memory_target_low(&w, true);
        });
    });
}
fn on_foreground(app: &AppHandle) {
    shared(app).background_gen.fetch_add(1, Ordering::SeqCst);
    if let Some(w) = main_window(app) {
        win::memory_target_low(&w, false);
    }
}

fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Cadence", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Cadence", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &sep, &quit])?;
    TrayIconBuilder::with_id("main")
        .icon(tauri::image::Image::from_bytes(TRAY_PNG)?)
        .tooltip("Cadence")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, ev| match ev.id().as_ref() {
            "open" => show_window(app),
            "quit" => request_quit(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, ev| match ev {
            TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. }
            | TrayIconEvent::DoubleClick { button: MouseButton::Left, .. } => show_window(tray.app_handle()),
            _ => {}
        })
        .build(app)?;
    Ok(())
}

/// Quit: the page saves anything still pending first (it calls `flushed`), with a safety timeout.
fn request_quit(app: &AppHandle) {
    let st = shared(app);
    if st.quitting.swap(true, Ordering::SeqCst) {
        return;
    }
    audio::stop(0);
    if main_window(app).is_none() {
        app.exit(0);
        return;
    }
    eval_main(app, "window.__cadenceFlush?window.__cadenceFlush():window.__TAURI_INTERNALS__.invoke('flushed')");
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(2000));
        app.exit(0);
    });
}

// ---------------------------------------------------------------- alarm pop-up
// A small always-on-top card in the corner of the screen (like the Windows Clock timer pop-up). It never takes
// focus, so it can't interrupt typing; clicks on it still work.

const POPUP_W: f64 = 380.0;
const POPUP_MARGIN: f64 = 14.0;

fn popup_free_ms() -> u64 {
    if is_test() {
        std::env::var("CADENCE_POPUP_FREE_MS").ok().and_then(|v| v.parse().ok()).unwrap_or(15_000)
    } else {
        15_000
    }
}

fn main_in_front(app: &AppHandle) -> bool {
    if is_test() {
        if let Some(v) = *shared(app).test_main_focused.lock().unwrap() {
            return v;
        }
    }
    main_window(app).is_some_and(|w| win::is_visible(&w) && !w.is_minimized().unwrap_or(false) && w.is_focused().unwrap_or(false))
}

fn popup_monitor(app: &AppHandle) -> Option<tauri::Monitor> {
    if let Some(m) = test_monitor(app) {
        return Some(m);
    }
    let cur = app.cursor_position().ok();
    let mons = app.available_monitors().ok()?;
    if let Some(c) = cur {
        for m in &mons {
            let (p, s) = (m.position(), m.size());
            if c.x >= p.x as f64 && c.y >= p.y as f64 && c.x < (p.x as f64 + s.width as f64) && c.y < (p.y as f64 + s.height as f64) {
                return Some(m.clone());
            }
        }
    }
    app.primary_monitor().ok().flatten().or_else(|| mons.into_iter().next())
}

fn place_popup(app: &AppHandle, p: &WebviewWindow) {
    let Some(m) = popup_monitor(app) else { return };
    let s = m.scale_factor();
    let wa = m.work_area();
    let (wx, wy, ww, wh) = (wa.position.x as f64 / s, wa.position.y as f64 / s, wa.size.width as f64 / s, wa.size.height as f64 / s);
    let height = shared(app).popup.lock().unwrap().height;
    let h = height.min(wh - POPUP_MARGIN * 2.0).round();
    let x = (wx + ww - POPUP_W - POPUP_MARGIN).round();
    let y = (wy + wh - h - POPUP_MARGIN).round();
    let pos = PhysicalPosition::new((x * s).round() as i32, (y * s).round() as i32);
    let size = PhysicalSize::new((POPUP_W * s).round() as u32, (h * s).round() as u32);
    win::set_bounds_no_activate(p, pos, size);
}

fn create_popup(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let (dark, height) = {
        let st = shared(app);
        let mut ps = st.popup.lock().unwrap();
        ps.painted = false;
        (ps.dark, ps.height)
    };
    let mut b = WebviewWindowBuilder::new(app, "popup", WebviewUrl::App("renderer/popup.html".into()))
        .title("Cadence alarm")
        .inner_size(POPUP_W, height)
        .decorations(false)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .closable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .focused(false)
        .focusable(false)
        .visible(false)
        .shadow(true)
        .background_color(if dark { Color(0x22, 0x22, 0x25, 255) } else { Color(255, 255, 255, 255) })
        .additional_browser_args(browser_args())
        .disable_drag_drop_handler()
        .zoom_hotkeys_enabled(false);
    if let Some(dir) = webview_data_dir() {
        b = b.data_directory(dir);
    }
    if let Ok(icon) = tauri::image::Image::from_bytes(ICON_PNG) {
        b = b.icon(icon)?;
    }
    let p = b.build()?;
    // Tests run it invisibly so nothing flashes on the user's screen.
    if is_test() && !env_flag("CADENCE_POPUP_VISIBLE") {
        win::make_invisible(&p);
        let _ = p.set_ignore_cursor_events(true);
    }
    Ok(p)
}

fn send_popup_state(app: &AppHandle) {
    let Some(p) = popup_window(app) else { return };
    let (items, dark) = {
        let st = shared(app);
        let ps = st.popup.lock().unwrap();
        (ps.items.clone(), ps.dark)
    };
    let payload = json!({ "items": items, "dark": dark });
    let _ = p.eval(format!("window.__popupState&&window.__popupState({payload})"));
}

fn sync_popup(app: &AppHandle) {
    let st = shared(app);
    let (count, gen) = {
        let mut ps = st.popup.lock().unwrap();
        ps.generation += 1;
        (ps.count, ps.generation)
    };
    let show = count > 0 && !main_in_front(app);
    let popup = popup_window(app);
    if !show {
        if let Some(p) = &popup {
            if win::is_visible(&p) {
                win::hide(&p);
            }
            if count == 0 {
                // Nothing ringing: close the pop-up so its page doesn't sit in memory all day.
                let app = app.clone();
                let delay = popup_free_ms();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(delay));
                    let app2 = app.clone();
                    let _ = app.run_on_main_thread(move || {
                        let st = shared(&app2);
                        let stale = st.popup.lock().unwrap().generation != gen;
                        if stale {
                            return;
                        }
                        if let Some(p) = popup_window(&app2) {
                            if !win::is_visible(&p) {
                                let _ = p.destroy();
                            }
                        }
                    });
                });
            }
        }
        return;
    }
    match popup {
        None => {
            // Shown once its content has painted (popup_size), so a fresh pop-up never flashes empty.
            // Made on a worker thread: on Windows, building a webview window from inside an event or IPC handler
            // on the main thread deadlocks (the build waits for the message loop that the handler is blocking).
            {
                let mut ps = st.popup.lock().unwrap();
                if ps.creating {
                    return;
                }
                ps.creating = true;
            }
            let app = app.clone();
            std::thread::spawn(move || {
                let r = create_popup(&app);
                shared(&app).popup.lock().unwrap().creating = false;
                if let Err(e) = r {
                    eprintln!("pop-up failed: {e}");
                }
            });
        }
        Some(p) => {
            send_popup_state(app);
            let painted = st.popup.lock().unwrap().painted;
            if painted && !win::is_visible(&p) {
                place_popup(app, &p);
                win::show_no_activate(&p);
            }
        }
    }
}

// ---------------------------------------------------------------- notifications

fn icon_file() -> Option<PathBuf> {
    let p = std::env::temp_dir().join("cadence-icon.png");
    if !p.exists() {
        std::fs::write(&p, ICON_PNG).ok()?;
    }
    Some(p)
}

fn notify(app: &AppHandle, title: &str, body: &str) {
    if is_test() {
        // Tests stay silent: notifications are recorded instead of shown.
        shared(app).test_notifications.lock().unwrap().push(json!({ "title": title, "body": body }));
        return;
    }
    let installed = installed();
    let app = app.clone();
    let (title, body) = (title.to_string(), body.to_string());
    std::thread::spawn(move || {
        use tauri_winrt_notification::{IconCrop, Toast};
        let id = if installed { APP_ID } else { Toast::POWERSHELL_APP_ID };
        let mut t = Toast::new(id).title(&title).text1(&body).sound(None);
        if let Some(icon) = icon_file() {
            t = t.icon(&icon, IconCrop::Square, "");
        }
        let app2 = app.clone();
        t = t.on_activated(move |_| {
            let app3 = app2.clone();
            let _ = app2.run_on_main_thread(move || show_window(&app3));
            Ok(())
        });
        if let Err(e) = t.show() {
            eprintln!("notification failed: {e}");
        }
    });
}

// ---------------------------------------------------------------- install info

/// Installed by the Cadence installer (as opposed to running from a build folder).
fn installed() -> bool {
    std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.join("uninstall.exe").exists())).unwrap_or(false)
}

// ---------------------------------------------------------------- commands: app & data

#[tauri::command]
fn data_load() -> Option<String> {
    read_data()
}

#[tauri::command]
fn data_save(request: tauri::ipc::Request<'_>) -> Result<bool, String> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => write_data(bytes).map(|_| true),
        tauri::ipc::InvokeBody::Json(v) => match v.as_str() {
            Some(s) => write_data(s.as_bytes()).map(|_| true),
            None => Err("expected the data as text".into()),
        },
    }
}

#[tauri::command]
fn flushed(app: AppHandle) {
    if shared(&app).quitting.load(Ordering::SeqCst) {
        app.exit(0);
    }
}

#[tauri::command]
fn app_ready(app: AppHandle) {
    let Some(w) = main_window(&app) else { return };
    if !is_test() {
        let _ = w.show();
        let _ = w.set_focus();
    } else if env_flag("CADENCE_SHOW") {
        win::show_no_activate(&w);
    }
}

#[tauri::command]
fn app_info() -> Value {
    // Tests start with empty data: the ready-made decks are only added there when a test asks.
    json!({ "version": env!("CARGO_PKG_VERSION"), "test": is_test(), "library": !is_test() || env_flag("CADENCE_TEST_LIBRARY") })
}

#[tauri::command]
fn notify_cmd(app: AppHandle, title: String, body: String) {
    notify(&app, &title, &body);
}

#[tauri::command]
fn attention(app: AppHandle, focus: bool) {
    let Some(w) = main_window(&app) else { return };
    if focus {
        if w.is_minimized().unwrap_or(false) {
            let _ = w.unminimize();
        }
        let _ = w.show();
        win::bring_to_top(&w);
        let _ = w.set_focus();
    }
    if !w.is_focused().unwrap_or(false) {
        let _ = w.request_user_attention(Some(tauri::UserAttentionType::Informational));
    }
}

#[tauri::command]
fn status(app: AppHandle, title: Option<String>, progress: Option<f64>, mode: Option<String>, tooltip: Option<String>) {
    let Some(w) = main_window(&app) else { return };
    let _ = w.set_title(title.as_deref().filter(|t| !t.is_empty()).unwrap_or("Cadence"));
    let state = match progress {
        None => ProgressBarState { status: Some(ProgressBarStatus::None), progress: None },
        Some(p) => ProgressBarState {
            status: Some(match mode.as_deref() {
                Some("error") => ProgressBarStatus::Error,
                Some("paused") => ProgressBarStatus::Paused,
                Some("indeterminate") => ProgressBarStatus::Indeterminate,
                _ => ProgressBarStatus::Normal,
            }),
            progress: Some((p.clamp(0.0, 1.0) * 100.0).round() as u64),
        },
    };
    let _ = w.set_progress_bar(state);
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_tooltip(Some(tooltip.as_deref().filter(|t| !t.is_empty()).unwrap_or("Cadence")));
    }
}

#[tauri::command]
fn settings_apply(app: AppHandle, close_to_tray: bool, theme: String, launch_at_login: bool) {
    shared(&app).close_to_tray.store(close_to_tray, Ordering::SeqCst);
    let theme = match theme.as_str() {
        "light" => Some(Theme::Light),
        "dark" => Some(Theme::Dark),
        _ => None,
    };
    if let Some(w) = main_window(&app) {
        let _ = w.set_theme(theme);
        let dark = match theme {
            Some(t) => t == Theme::Dark,
            None => win::system_dark(),
        };
        let _ = w.set_background_color(Some(bg_color(dark)));
    }
    if installed() && !is_test() {
        win::set_run_at_login(APP_ID, launch_at_login);
    }
}

#[tauri::command]
fn relaunch(app: AppHandle) {
    win::release_single_instance();
    if let Ok(exe) = std::env::current_exe() {
        let _ = std::process::Command::new(exe).args(std::env::args_os().skip(1)).spawn();
    }
    shared(&app).quitting.store(true, Ordering::SeqCst);
    app.exit(0);
}

#[tauri::command]
fn open_data_folder() {
    let _ = std::fs::create_dir_all(user_data());
    let _ = std::process::Command::new("explorer").arg(user_data()).spawn();
}

// ---------------------------------------------------------------- commands: window controls

#[tauri::command]
fn win_minimize(window: tauri::Window) {
    let _ = window.minimize();
}
#[tauri::command]
fn win_toggle_maximize(window: tauri::Window) {
    if window.is_maximized().unwrap_or(false) {
        let _ = window.unmaximize();
    } else {
        let _ = window.maximize();
    }
}
#[tauri::command]
fn win_start_drag(window: tauri::Window) {
    let _ = window.start_dragging();
}
#[tauri::command]
fn win_close(window: tauri::Window) {
    let _ = window.close();
}
#[tauri::command]
fn win_is_maximized(window: tauri::Window) -> bool {
    window.is_maximized().unwrap_or(false)
}

// ---------------------------------------------------------------- commands: files

#[derive(Deserialize)]
struct Filter {
    name: String,
    extensions: Vec<String>,
}

#[tauri::command]
async fn file_save(app: AppHandle, default_name: String, content: String, filters: Vec<Filter>) -> Result<Option<String>, String> {
    let dir = win::known_folder(win::Folder::Documents);
    let w = main_window(&app);
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let mut d = rfd::FileDialog::new().set_directory(dir).set_file_name(default_name);
        for f in &filters {
            d = d.add_filter(&f.name, &f.extensions);
        }
        if let Some(w) = &w {
            d = d.set_parent(w);
        }
        d.save_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(p) = picked else { return Ok(None) };
    std::fs::write(&p, content).map_err(|e| e.to_string())?;
    Ok(Some(p.to_string_lossy().into_owned()))
}

#[tauri::command]
async fn file_open(app: AppHandle, filters: Vec<Filter>) -> Result<Option<String>, String> {
    let w = main_window(&app);
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let mut d = rfd::FileDialog::new();
        for f in &filters {
            d = d.add_filter(&f.name, &f.extensions);
        }
        if let Some(w) = &w {
            d = d.set_parent(w);
        }
        d.pick_file()
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(p) = picked else { return Ok(None) };
    std::fs::read_to_string(&p).map(Some).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- pictures
// ids look like "im-lx2k9a7f3q.jpg"; built-in pictures (the default quote) are part of the app.

fn valid_image_id(id: &str) -> bool {
    let Some(rest) = id.strip_prefix("im-") else { return false };
    let Some((body, ext)) = rest.split_once('.') else { return false };
    (6..=32).contains(&body.len())
        && body.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        && matches!(ext, "jpg" | "png" | "gif" | "webp")
}
fn builtin_image(id: &str) -> Option<&'static [u8]> {
    (id == "quote-default.jpg").then_some(QUOTE_DEFAULT)
}
fn thumb_of(id: &str) -> String {
    match id.rsplit_once('.') {
        Some((base, _)) => format!("{base}.t.jpg"),
        None => format!("{id}.t.jpg"),
    }
}
fn to_base36(mut n: u128) -> String {
    const D: &[u8] = b"0123456789abcdefghijklmnopqrstuvwxyz";
    if n == 0 {
        return "0".into();
    }
    let mut out = Vec::new();
    while n > 0 {
        out.push(D[(n % 36) as usize]);
        n /= 36;
    }
    out.reverse();
    String::from_utf8(out).unwrap_or_default()
}
fn random_u64() -> u64 {
    use std::hash::{BuildHasher, Hasher};
    let mut h = std::collections::hash_map::RandomState::new().build_hasher();
    h.write_u128(now_ms());
    h.finish()
}
fn new_image_id(ext: &str) -> String {
    let r = format!("{:0>6}", to_base36(random_u64() as u128));
    format!("im-{}{}.{ext}", to_base36(now_ms()), &r[r.len() - 6..])
}
fn mime_of(path: &str) -> &'static str {
    match path.rsplit('.').next() {
        Some("png") => "image/png",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        _ => "image/jpeg",
    }
}

#[tauri::command]
fn images_save(request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else { return Err("expected picture bytes".into()) };
    let h = request.headers();
    let ext = h.get("x-ext").and_then(|v| v.to_str().ok()).unwrap_or("");
    if !matches!(ext, "jpg" | "png" | "gif" | "webp") {
        return Err("unsupported image type".into());
    }
    let main_len: usize = h.get("x-main-len").and_then(|v| v.to_str().ok()).and_then(|v| v.parse().ok()).unwrap_or(body.len());
    if main_len == 0 || main_len > body.len() || main_len > 40 * 1024 * 1024 {
        return Err("image too large".into());
    }
    let (main, thumb) = body.split_at(main_len);
    std::fs::create_dir_all(images_dir()).map_err(|e| e.to_string())?;
    let id = new_image_id(ext);
    std::fs::write(images_dir().join(&id), main).map_err(|e| e.to_string())?;
    if !thumb.is_empty() {
        std::fs::write(images_dir().join(thumb_of(&id)), thumb).map_err(|e| e.to_string())?;
    }
    Ok(id)
}

/// Backups carry the pictures inside the backup file.
#[tauri::command]
fn images_read(id: String) -> Option<String> {
    use base64::Engine;
    if !valid_image_id(&id) {
        return None;
    }
    std::fs::read(images_dir().join(&id)).ok().map(|b| base64::engine::general_purpose::STANDARD.encode(b))
}

#[tauri::command]
fn images_write(id: String, base64: String) -> bool {
    use base64::Engine;
    if !valid_image_id(&id) {
        return false;
    }
    let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(base64.trim()) else { return false };
    if std::fs::create_dir_all(images_dir()).is_err() || std::fs::write(images_dir().join(&id), bytes).is_err() {
        return false;
    }
    // The full picture stands in until a new thumbnail exists.
    let _ = std::fs::remove_file(images_dir().join(thumb_of(&id)));
    true
}

/// Remove pictures nothing refers to any more (run once at startup, when there is no undo history).
#[tauri::command]
fn images_gc(keep: Vec<String>) -> u32 {
    let Ok(rd) = std::fs::read_dir(images_dir()) else { return 0 };
    // "im-abc.png" and its thumbnail "im-abc.t.jpg" share the name before the first dot.
    let keep: std::collections::HashSet<String> =
        keep.iter().filter(|id| valid_image_id(id)).map(|id| id.split('.').next().unwrap_or("").to_string()).collect();
    let mut removed = 0;
    for e in rd.flatten() {
        let name = e.file_name().to_string_lossy().into_owned();
        if keep.contains(name.split('.').next().unwrap_or("")) {
            continue;
        }
        // Anything added in the last 10 minutes might belong to a change that's still being made.
        let recent = e.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).is_none_or(|age| age < Duration::from_secs(600));
        if recent {
            continue;
        }
        if std::fs::remove_file(e.path()).is_ok() {
            removed += 1;
        }
    }
    removed
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// cadence-img: pictures served to the pages (http://cadence-img.localhost/i/<id>, /t/<id> for the thumbnail).
fn serve_image(uri: &tauri::http::Uri) -> Option<(Vec<u8>, &'static str)> {
    let path = uri.path().trim_start_matches('/');
    let (kind, id) = path.split_once('/')?;
    let id = percent_decode(id);
    if let Some(b) = builtin_image(&id) {
        return Some((b.to_vec(), "image/jpeg"));
    }
    if !valid_image_id(&id) {
        return None;
    }
    if kind == "t" {
        if let Ok(b) = std::fs::read(images_dir().join(thumb_of(&id))) {
            return Some((b, "image/jpeg"));
        }
    }
    std::fs::read(images_dir().join(&id)).ok().map(|b| (b, mime_of(&id)))
}

// ---------------------------------------------------------------- updates
// An update is a newer "Cadence Setup X.Y.Z.exe" (what the dist build makes). Cadence looks for one in the update
// folder (by default Desktop\Cadence\dist), then runs it silently and quits; the installer replaces the app and
// opens it again (--force-run). Data lives in the user's AppData folder, so it isn't touched.

fn installer_version(file: &Path) -> Option<String> {
    let name = file.file_name()?.to_string_lossy().to_ascii_lowercase();
    let v = name.strip_prefix("cadence setup ")?.strip_suffix(".exe")?;
    let parts: Vec<&str> = v.split('.').collect();
    if parts.len() != 3 || parts.iter().any(|p| p.is_empty() || !p.bytes().all(|b| b.is_ascii_digit())) {
        return None;
    }
    let n: Vec<u64> = parts.iter().map(|p| p.parse::<u64>().unwrap_or(0)).collect();
    Some(format!("{}.{}.{}", n[0], n[1], n[2]))
}
fn version_parts(v: &str) -> [i64; 3] {
    let mut out = [0; 3];
    for (i, p) in v.split('.').take(3).enumerate() {
        let digits: String = p.trim().chars().take_while(|c| c.is_ascii_digit()).collect();
        out[i] = digits.parse().unwrap_or(0);
    }
    out
}
fn compare_versions(a: &str, b: &str) -> std::cmp::Ordering {
    version_parts(a).cmp(&version_parts(b))
}
fn default_update_dir() -> PathBuf {
    win::known_folder(win::Folder::Desktop).join("Cadence").join("dist")
}

#[tauri::command]
fn update_info() -> Value {
    json!({ "version": env!("CARGO_PKG_VERSION"), "defaultDir": default_update_dir(), "installed": installed() || is_test() })
}

#[tauri::command]
fn update_check(dir: Option<String>) -> Value {
    let folder = dir.filter(|d| !d.is_empty()).map(PathBuf::from).unwrap_or_else(default_update_dir);
    let Ok(rd) = std::fs::read_dir(&folder) else {
        return json!({ "dir": folder, "missing": true, "found": null, "newer": false });
    };
    let mut best: Option<(String, PathBuf)> = None;
    for e in rd.flatten() {
        let p = e.path();
        if let Some(v) = installer_version(&p) {
            if best.as_ref().is_none_or(|(bv, _)| compare_versions(&v, bv).is_gt()) {
                best = Some((v, p));
            }
        }
    }
    let newer = best.as_ref().is_some_and(|(v, _)| compare_versions(v, env!("CARGO_PKG_VERSION")).is_gt());
    json!({
        "dir": folder,
        "missing": false,
        "found": best.map(|(v, p)| json!({ "version": v, "path": p })),
        "newer": newer,
    })
}

#[tauri::command]
async fn update_pick_dir(app: AppHandle, current: Option<String>) -> Option<String> {
    let w = main_window(&app);
    let start = current.filter(|c| !c.is_empty()).map(PathBuf::from).unwrap_or_else(default_update_dir);
    tauri::async_runtime::spawn_blocking(move || {
        let mut d = rfd::FileDialog::new().set_title("Folder with Cadence installers").set_directory(start);
        if let Some(w) = &w {
            d = d.set_parent(w);
        }
        d.pick_folder()
    })
    .await
    .ok()
    .flatten()
    .map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
async fn update_pick_file(app: AppHandle) -> Option<Value> {
    let w = main_window(&app);
    let start = win::known_folder(win::Folder::Downloads);
    let p = tauri::async_runtime::spawn_blocking(move || {
        let mut d = rfd::FileDialog::new().set_title("Choose a Cadence installer").set_directory(start).add_filter("Cadence installer", &["exe"]);
        if let Some(w) = &w {
            d = d.set_parent(w);
        }
        d.pick_file()
    })
    .await
    .ok()
    .flatten()?;
    Some(json!({ "path": p, "version": installer_version(&p) }))
}

#[tauri::command]
fn update_install(app: AppHandle, file: String) -> Value {
    let p = PathBuf::from(&file);
    let is_exe = p.extension().is_some_and(|e| e.eq_ignore_ascii_case("exe"));
    if !is_exe || !p.is_file() {
        return json!({ "ok": false, "error": "The installer wasn’t found." });
    }
    let args = ["/S", "--updated", "--force-run"];
    // Tests record the install instead of running it (CADENCE_UPDATE_REAL=1 runs it for real).
    if is_test() && std::env::var("CADENCE_UPDATE_REAL").as_deref() != Ok("1") {
        *shared(&app).test_last_update.lock().unwrap() = Some(json!({ "file": file, "args": args }));
        return json!({ "ok": true, "test": true });
    }
    use std::os::windows::process::CommandExt;
    let mut cmd = std::process::Command::new(&p);
    cmd.args(args);
    // The reopened Cadence must be the normal one, never a test copy pointed at a throwaway data folder.
    for (k, _) in std::env::vars_os() {
        let up = k.to_string_lossy().to_ascii_uppercase();
        if up.starts_with("CADENCE_") || up.starts_with("WEBVIEW2_") {
            cmd.env_remove(&k);
        }
    }
    const DETACHED_PROCESS: u32 = 0x0000_0008;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    cmd.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    if let Err(e) = cmd.spawn() {
        return json!({ "ok": false, "error": e.to_string() });
    }
    // Leave quickly so the installer can replace the files; it opens Cadence again when it's done.
    shared(&app).quitting.store(true, Ordering::SeqCst);
    win::release_single_instance();
    let app2 = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(300));
        app2.exit(0);
    });
    json!({ "ok": true })
}

// ---------------------------------------------------------------- commands: sound

#[tauri::command]
fn sound_play(kind: String, volume: f32) -> bool {
    audio::play(&kind, volume)
}
#[tauri::command]
fn sound_stop(fade: Option<u64>) {
    audio::stop(fade.unwrap_or(400));
}
#[tauri::command]
fn sound_playing() -> bool {
    audio::is_playing()
}

// ---------------------------------------------------------------- commands: German speech (Study)

#[tauri::command]
fn tts_status(lang: Option<String>) -> Value {
    tts::status(lang.as_deref().unwrap_or("de"))
}
#[tauri::command]
fn tts_install(lang: Option<String>) -> bool {
    tts::install(lang.as_deref().unwrap_or("de"))
}
#[tauri::command]
fn tts_uninstall(lang: Option<String>) -> Result<(), String> {
    tts::uninstall(lang.as_deref().unwrap_or("de"))
}
/// Runs off the main thread: the first phrase waits for the engine to load the voice.
#[tauri::command(async)]
fn tts_speak(text: String, lang: Option<String>, slow: Option<bool>, volume: Option<f32>) -> Result<f64, String> {
    tts::speak(lang.as_deref().unwrap_or("de"), &text, slow.unwrap_or(false), volume.unwrap_or(1.0))
}

// ---------------------------------------------------------------- commands: links

static LAST_URL: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);
/// Open a web link (a guide's "More guides") in the default browser. Tests only record it.
#[tauri::command]
fn open_url(url: String) -> bool {
    if !(url.starts_with("https://") || url.starts_with("http://")) || url.chars().any(|c| c.is_control() || c == '"') {
        return false;
    }
    *LAST_URL.lock().unwrap_or_else(|e| e.into_inner()) = Some(url.clone());
    if is_test() {
        return true;
    }
    std::process::Command::new("rundll32.exe").args(["url.dll,FileProtocolHandler", &url]).spawn().is_ok()
}
/// Play a recording that comes with Cadence (library/…/*.ogg, from the app's own files).
#[tauri::command(async)]
fn play_clip(app: AppHandle, path: String, volume: Option<f32>) -> Result<f64, String> {
    let ok = path.starts_with("library/") && path.ends_with(".ogg") && !path.contains("..") && !path.contains('\\') && path.chars().all(|c| c.is_ascii_alphanumeric() || "/._-".contains(c));
    if !ok {
        return Err("not a recording".into());
    }
    let asset = app.asset_resolver().get(format!("renderer/{path}")).ok_or("the recording isn’t there")?;
    tts::play_clip(&path, &asset.bytes, volume.unwrap_or(1.0).clamp(0.0, 1.0))
}
#[tauri::command]
fn tts_stop() {
    tts::stop();
}

// ---------------------------------------------------------------- commands: pop-up

#[tauri::command]
fn popup_update(app: AppHandle, items: Option<Value>, dark: Option<bool>) {
    let items = match items {
        Some(Value::Array(a)) => Value::Array(a),
        _ => Value::Array(vec![]),
    };
    let dark = dark.unwrap_or(false);
    {
        let s = shared(&app);
        let mut ps = s.popup.lock().unwrap();
        ps.count = items.as_array().map_or(0, |a| a.len());
        ps.items = items;
        ps.dark = dark;
    }
    if let Some(p) = popup_window(&app) {
        let _ = p.set_background_color(Some(if dark { Color(0x22, 0x22, 0x25, 255) } else { Color(255, 255, 255, 255) }));
    }
    sync_popup(&app);
}

#[tauri::command]
fn popup_ready(app: AppHandle) {
    send_popup_state(&app);
}

#[tauri::command]
fn popup_size(app: AppHandle, h: f64) {
    let next = if h.is_finite() { h.ceil().clamp(96.0, 640.0) } else { 96.0 };
    let first_paint = {
        let s = shared(&app);
        let mut ps = s.popup.lock().unwrap();
        let first = !ps.painted;
        ps.painted = true;
        let changed = ps.height != next;
        ps.height = next;
        if !first && !changed {
            return;
        }
        first
    };
    let Some(p) = popup_window(&app) else { return };
    if win::is_visible(&p) {
        place_popup(&app, &p);
    } else if first_paint {
        let count = shared(&app).popup.lock().unwrap().count;
        if count > 0 && !main_in_front(&app) {
            place_popup(&app, &p);
            win::show_no_activate(&p);
        }
    }
}

#[tauri::command]
fn popup_action(app: AppHandle, a: Option<String>, kind: Option<String>, id: Option<String>) {
    if a.as_deref() == Some("open") {
        show_window(&app);
        return;
    }
    let payload = json!({ "a": a, "kind": kind, "id": id });
    eval_main(&app, &format!("window.__cadencePopupAction&&window.__cadencePopupAction({payload})"));
}

// ---------------------------------------------------------------- commands: test hooks

#[tauri::command]
fn test_hook(app: AppHandle, name: String, value: Option<Value>) -> Value {
    if !is_test() {
        return Value::Null;
    }
    let st = shared(&app);
    match name.as_str() {
        "setMainFocused" => {
            *st.test_main_focused.lock().unwrap() = value.and_then(|v| v.as_bool());
            Value::Null
        }
        "syncPopup" => {
            sync_popup(&app);
            Value::Null
        }
        "lastUpdate" => st.test_last_update.lock().unwrap().clone().unwrap_or(Value::Null),
        "notifications" => Value::Array(st.test_notifications.lock().unwrap().clone()),
        "popupInfo" => popup_window(&app).map(|p| win::popup_info(&p)).unwrap_or(Value::Null),
        "soundInfo" => audio::recordings_info(),
        "soundPlaying" => json!(audio::is_playing()),
        "ttsInfo" => tts::test_info(),
        "lastUrl" => json!(LAST_URL.lock().unwrap_or_else(|e| e.into_inner()).clone()),
        "hideMain" => {
            if let Some(w) = main_window(&app) {
                win::hide(&w);
            }
            on_background(&app);
            Value::Null
        }
        "showMain" => {
            if let Some(w) = main_window(&app) {
                win::show_no_activate(&w);
            }
            on_foreground(&app);
            Value::Null
        }
        // value: [width, height] of the page in CSS pixels.
        "setSize" => {
            if let (Some(w), Some(v)) = (main_window(&app), value) {
                let (cw, ch) = (v[0].as_f64().unwrap_or(1320.0), v[1].as_f64().unwrap_or(860.0));
                let _ = w.set_min_size(None::<tauri::LogicalSize<f64>>);
                let _ = w.set_size(tauri::LogicalSize::new(cw, ch));
            }
            Value::Null
        }
        _ => Value::Null,
    }
}

// ---------------------------------------------------------------- lifecycle

fn main() {
    win::set_app_user_model_id(APP_ID);
    if !is_test() && !win::acquire_single_instance(APP_ID) {
        // Another Cadence is running: it has been asked to show its window.
        return;
    }
    let app = tauri::Builder::default()
        .manage(Shared {
            quitting: AtomicBool::new(false),
            close_to_tray: AtomicBool::new(true),
            tray_hint_shown: AtomicBool::new(false),
            popup: Mutex::new(PopupState { items: Value::Array(vec![]), height: 160.0, ..Default::default() }),
            test_main_focused: Mutex::new(None),
            test_last_update: Mutex::new(None),
            test_notifications: Mutex::new(Vec::new()),
            background_gen: AtomicU64::new(0),
            minimized: AtomicBool::new(false),
        })
        .register_asynchronous_uri_scheme_protocol("cadence-img", |_ctx, request, responder| {
            let uri = request.uri().clone();
            std::thread::spawn(move || {
                let res = match serve_image(&uri) {
                    Some((bytes, mime)) => tauri::http::Response::builder().status(200).header("Content-Type", mime).body(bytes),
                    None => tauri::http::Response::builder().status(404).header("Content-Type", "text/plain").body(b"not found".to_vec()),
                };
                if let Ok(r) = res {
                    responder.respond(r);
                }
            });
        })
        .invoke_handler(tauri::generate_handler![
            data_load,
            data_save,
            flushed,
            app_ready,
            app_info,
            notify_cmd,
            attention,
            status,
            settings_apply,
            relaunch,
            open_data_folder,
            win_minimize,
            win_toggle_maximize,
            win_start_drag,
            win_close,
            win_is_maximized,
            file_save,
            file_open,
            images_save,
            images_read,
            images_write,
            images_gc,
            update_info,
            update_check,
            update_pick_dir,
            update_pick_file,
            update_install,
            sound_play,
            sound_stop,
            sound_playing,
            tts_status,
            tts_install,
            tts_uninstall,
            tts_speak,
            tts_stop,
            play_clip,
            open_url,
            popup_update,
            popup_ready,
            popup_size,
            popup_action,
            test_hook,
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            create_window(&handle)?;
            if !is_test() {
                create_tray(&handle)?;
            }
            let h2 = handle.clone();
            win::on_second_instance(move || {
                let h3 = h2.clone();
                let _ = h2.run_on_main_thread(move || show_window(&h3));
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Cadence couldn’t start");
    app.run(|app, ev| {
        if let tauri::RunEvent::Exit = ev {
            tts::shutdown();
        }
        if let tauri::RunEvent::ExitRequested { api, code, .. } = ev {
            // Closing the last window (with tray mode off) goes through the quit flow so pending data is saved.
            if code.is_none() && !shared(app).quitting.load(Ordering::SeqCst) {
                api.prevent_exit();
                request_quit(app);
            }
        }
    });
}
