//! Small Windows-specific pieces: single instance, known folders, run-at-login, theme, and the non-activating
//! always-on-top pop-up window.

use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{PhysicalPosition, PhysicalSize, WebviewWindow};
use windows::core::{HSTRING, PCWSTR};
use windows::Win32::Foundation::{CloseHandle, GetLastError, ERROR_ALREADY_EXISTS, HANDLE, HWND, RECT, WAIT_OBJECT_0};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
use windows::Win32::System::Registry::{
    RegCloseKey, RegDeleteValueW, RegGetValueW, RegOpenKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_SET_VALUE, REG_SZ, RRF_RT_REG_DWORD,
};
use windows::Win32::System::Threading::{CreateEventW, CreateMutexW, OpenEventW, ReleaseMutex, SetEvent, WaitForSingleObject, EVENT_MODIFY_STATE, INFINITE};
use windows::Win32::UI::Shell::{SHGetKnownFolderPath, SetCurrentProcessExplicitAppUserModelID, FOLDERID_Desktop, FOLDERID_Documents, FOLDERID_Downloads, FOLDERID_RoamingAppData, KF_FLAG_DEFAULT};
use windows::Win32::UI::WindowsAndMessaging::{
    GetWindowLongPtrW, GetWindowRect, IsWindowVisible, SetLayeredWindowAttributes, SetWindowLongPtrW, SetWindowPos, ShowWindow, GWL_EXSTYLE, HWND_TOP,
    HWND_TOPMOST, LWA_ALPHA, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_HIDE, SW_SHOWNOACTIVATE, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOPMOST,
};

pub enum Folder {
    Desktop,
    Documents,
    Downloads,
    RoamingAppData,
}

pub fn known_folder(f: Folder) -> PathBuf {
    let id = match f {
        Folder::Desktop => &FOLDERID_Desktop,
        Folder::Documents => &FOLDERID_Documents,
        Folder::Downloads => &FOLDERID_Downloads,
        Folder::RoamingAppData => &FOLDERID_RoamingAppData,
    };
    unsafe {
        match SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None) {
            Ok(p) => {
                let s = p.to_string().unwrap_or_default();
                windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as *const _));
                PathBuf::from(s)
            }
            Err(_) => std::env::var_os("USERPROFILE").map(PathBuf::from).unwrap_or_default(),
        }
    }
}

pub fn set_app_user_model_id(id: &str) {
    unsafe {
        let _ = SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(id));
    }
}

/// Windows apps theme (Settings > Personalization > Colors > app mode).
pub fn system_dark() -> bool {
    let mut v: u32 = 1;
    let mut size = std::mem::size_of::<u32>() as u32;
    let ok = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            &HSTRING::from(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"),
            &HSTRING::from("AppsUseLightTheme"),
            RRF_RT_REG_DWORD,
            None,
            Some(&mut v as *mut u32 as *mut _),
            Some(&mut size),
        )
    };
    ok.is_ok() && v == 0
}

// ---------------------------------------------------------------- single instance

struct Handles {
    mutex: HANDLE,
}
unsafe impl Send for Handles {}
static INSTANCE: Mutex<Option<Handles>> = Mutex::new(None);
static SHOW_EVENT: Mutex<Option<isize>> = Mutex::new(None);

fn names(app_id: &str) -> (HSTRING, HSTRING) {
    (HSTRING::from(format!("Local\\{app_id}.instance")), HSTRING::from(format!("Local\\{app_id}.show")))
}

/// True when this is the only Cadence. Otherwise the running one is asked to show its window.
pub fn acquire_single_instance(app_id: &str) -> bool {
    let (mutex_name, event_name) = names(app_id);
    unsafe {
        let Ok(m) = CreateMutexW(None, true, &mutex_name) else { return true };
        if GetLastError() == ERROR_ALREADY_EXISTS {
            // A relaunching Cadence may still be shutting down: wait briefly for it before giving up.
            let r = WaitForSingleObject(m, 3000);
            if r != WAIT_OBJECT_0 && r.0 != 0x80 {
                if let Ok(ev) = OpenEventW(EVENT_MODIFY_STATE, false, &event_name) {
                    let _ = SetEvent(ev);
                    let _ = CloseHandle(ev);
                }
                let _ = CloseHandle(m);
                return false;
            }
        }
        *INSTANCE.lock().unwrap() = Some(Handles { mutex: m });
        if let Ok(ev) = CreateEventW(None, false, false, &event_name) {
            *SHOW_EVENT.lock().unwrap() = Some(ev.0 as isize);
        }
    }
    true
}

/// Lets a relaunched (or updated) Cadence start while this one is still closing.
pub fn release_single_instance() {
    if let Some(h) = INSTANCE.lock().unwrap().take() {
        unsafe {
            let _ = ReleaseMutex(h.mutex);
            let _ = CloseHandle(h.mutex);
        }
    }
}

/// Runs `f` whenever a second Cadence is started (it shows this one's window).
pub fn on_second_instance(f: impl Fn() + Send + 'static) {
    let Some(ev) = *SHOW_EVENT.lock().unwrap() else { return };
    std::thread::spawn(move || loop {
        let r = unsafe { WaitForSingleObject(HANDLE(ev as *mut _), INFINITE) };
        if r != WAIT_OBJECT_0 {
            return;
        }
        f();
    });
}

// ---------------------------------------------------------------- run at login

pub fn set_run_at_login(name: &str, on: bool) {
    unsafe {
        let mut key = HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, &HSTRING::from(r"Software\Microsoft\Windows\CurrentVersion\Run"), None, KEY_SET_VALUE, &mut key).is_err() {
            return;
        }
        let value = HSTRING::from(name);
        if on {
            if let Ok(exe) = std::env::current_exe() {
                let cmd = format!("\"{}\"", exe.display());
                let wide: Vec<u16> = cmd.encode_utf16().chain(std::iter::once(0)).collect();
                let bytes = std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
                let _ = RegSetValueExW(key, &value, None, REG_SZ, Some(bytes));
            }
        } else {
            let _ = RegDeleteValueW(key, &value);
        }
        let _ = RegCloseKey(key);
    }
}

// ---------------------------------------------------------------- windows

fn hwnd(w: &WebviewWindow) -> Option<HWND> {
    w.hwnd().ok().map(|h| HWND(h.0))
}

/// Show without taking focus from whatever the user is doing.
/// Really on screen (asks Windows: windows shown with `show_no_activate` bypass Tauri's own visibility flag).
pub fn is_visible(w: &WebviewWindow) -> bool {
    match hwnd(w) {
        Some(h) => unsafe { IsWindowVisible(h).as_bool() },
        None => w.is_visible().unwrap_or(false),
    }
}

/// Hide, keeping Tauri's visibility flag in step (so a later `show()` isn't skipped) and covering windows that were
/// shown with `show_no_activate`, which Tauri doesn't know are visible.
pub fn hide(w: &WebviewWindow) {
    let _ = w.hide();
    if let Some(h) = hwnd(w) {
        unsafe {
            let _ = ShowWindow(h, SW_HIDE);
        }
    }
}

pub fn show_no_activate(w: &WebviewWindow) {
    let Some(h) = hwnd(w) else { return };
    unsafe {
        let _ = ShowWindow(h, SW_SHOWNOACTIVATE);
        let top = if w.is_always_on_top().unwrap_or(false) { HWND_TOPMOST } else { HWND_TOP };
        let _ = SetWindowPos(h, Some(top), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
    }
}

pub fn set_bounds_no_activate(w: &WebviewWindow, pos: PhysicalPosition<i32>, size: PhysicalSize<u32>) {
    let Some(h) = hwnd(w) else { return };
    unsafe {
        let _ = SetWindowPos(h, Some(HWND_TOPMOST), pos.x, pos.y, size.width as i32, size.height as i32, SWP_NOACTIVATE);
    }
}

pub fn bring_to_top(w: &WebviewWindow) {
    let Some(h) = hwnd(w) else { return };
    unsafe {
        let _ = SetWindowPos(h, Some(HWND_TOP), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
    }
}

/// Fully transparent and click-through (tests: the pop-up works but never shows on screen).
pub fn make_invisible(w: &WebviewWindow) {
    let Some(h) = hwnd(w) else { return };
    unsafe {
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
        SetWindowLongPtrW(h, GWL_EXSTYLE, ex | WS_EX_LAYERED.0 as isize);
        let _ = SetLayeredWindowAttributes(h, windows::Win32::Foundation::COLORREF(0), 0, LWA_ALPHA);
    }
}

/// For tests: where the pop-up is and how it behaves.
pub fn popup_info(w: &WebviewWindow) -> Value {
    let Some(h) = hwnd(w) else { return Value::Null };
    unsafe {
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE) as u32;
        let mut r = RECT::default();
        let _ = GetWindowRect(h, &mut r);
        let mon = MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST);
        let mut mi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        let _ = GetMonitorInfoW(mon, &mut mi);
        let wa = mi.rcWork;
        json!({
            "visible": IsWindowVisible(h).as_bool(),
            "focusable": ex & WS_EX_NOACTIVATE.0 == 0,
            "onTop": ex & WS_EX_TOPMOST.0 != 0,
            "b": { "x": r.left, "y": r.top, "width": r.right - r.left, "height": r.bottom - r.top },
            "wa": { "x": wa.left, "y": wa.top, "width": wa.right - wa.left, "height": wa.bottom - wa.top },
        })
    }
}

/// While the window is hidden or minimized, ask WebView2 to keep its memory use low (it drops caches; scripts,
/// timers and alarms keep running). Back to normal when the window is shown.
pub fn memory_target_low(w: &WebviewWindow, low: bool) {
    let _ = w.with_webview(move |pw| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows::core::Interface;
        let Ok(core) = pw.controller().CoreWebView2() else { return };
        if let Ok(c19) = core.cast::<ICoreWebView2_19>() {
            let _ = c19.SetMemoryUsageTargetLevel(if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL });
        }
    });
}

#[allow(dead_code)]
fn _unused(_: PCWSTR) {}

/// Make a child process end when Cadence ends, even if Cadence crashes (a kill-on-close job object).
pub fn tie_to_this_process(child: &std::process::Child) {
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::System::JobObjects::{AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE};
    static JOB: std::sync::OnceLock<usize> = std::sync::OnceLock::new();
    let job = *JOB.get_or_init(|| unsafe {
        let Ok(job) = CreateJobObjectW(None, PCWSTR::null()) else { return 0 };
        let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let _ = SetInformationJobObject(job, JobObjectExtendedLimitInformation, &info as *const _ as *const _, std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32);
        // The handle stays open for Cadence's lifetime; Windows closes it (ending the job) on exit.
        job.0 as usize
    });
    if job != 0 {
        unsafe {
            let _ = AssignProcessToJobObject(HANDLE(job as *mut _), HANDLE(child.as_raw_handle()));
        }
    }
}
