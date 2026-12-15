//! Speech for Study, free and offline, in two languages:
//!   German    Piper (MIT, github.com/rhasspy/piper) with the Thorsten voice (CC0 recordings), ~85 MB
//!   Japanese  piper-plus (MIT, github.com/ayutaz/piper-plus; Piper with OpenJTalk's Japanese reading
//!             dictionary built in) with the Tsukuyomi-chan voice (free under its own terms; credit
//!             "Piper Plus:つくよみちゃん"), ~75 MB
//!
//! Nothing is bundled with Cadence. The first time you ask to hear a language, Cadence downloads its
//! engine and voice into %LOCALAPPDATA%\Cadence\tts (Japanese in tts\ja) with Windows' own curl.exe,
//! checks every file against its SHA-256, and unpacks the engine with Windows' own tar.exe. While you
//! study, one engine process per language stays open so each phrase comes back quickly; it is closed
//! after two quiet minutes and when Cadence exits (a job object makes sure it can't outlive Cadence).

use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{channel, Receiver};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
/// Slow speech stretches every sound by this much (the engines' --length_scale).
const SLOW_SCALE: f32 = 1.35;
const IDLE_CLOSE: Duration = Duration::from_secs(120);

struct Download {
    url: &'static str,
    file: &'static str,
    size: u64,
    sha256: &'static str,
}
/// One language's engine and voice.
pub struct Voice {
    pub lang: &'static str,
    /// Its folder inside tts (German predates languages and lives at the top).
    sub: &'static str,
    downloads: &'static [Download],
    /// The zip (downloads[0]) unpacks to this folder, holding the program at `exe`.
    unpacked: &'static str,
    exe: &'static str,
    model: &'static str,
    config: Option<&'static str>,
    args: &'static [&'static str],
    /// Environment variables, with {dir} standing for the unpacked engine's folder.
    env: &'static [(&'static str, &'static str)],
    /// The voice speaks several languages: each phrase names its language.
    multilingual: bool,
    /// The voice's normal pace as Piper's length_scale (1 = as trained; higher is slower). Tsukuyomi-chan
    /// speaks too fast for a learner at 1, so Japanese is slowed down; "Read slowly" slows it further.
    pace: f32,
}
const GERMAN_FILES: [Download; 3] = [
    Download {
        url: "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip",
        file: "piper_windows_amd64.zip",
        size: 22_477_236,
        sha256: "f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea",
    },
    Download {
        url: "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx",
        file: "de_DE-thorsten-medium.onnx",
        size: 63_201_294,
        sha256: "7e64762d8e5118bb578f2eea6207e1a35a8e0c30595010b666f983fc87bb7819",
    },
    Download {
        url: "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx.json",
        file: "de_DE-thorsten-medium.onnx.json",
        size: 4_819,
        sha256: "974adee790533adb273a1ac88f49027d2a1b8f0f2cf4905954a4791e79264e85",
    },
];
const JAPANESE_FILES: [Download; 3] = [
    Download {
        url: "https://github.com/ayutaz/piper-plus/releases/download/v2.1.0/piper-plus-cpp-windows-x64.zip",
        file: "piper-plus-cpp-windows-x64.zip",
        size: 34_917_696,
        sha256: "37e2bf2d80877f583b98dfa4064a49f39af2cb2f937a457f160f80c14dfb3e67",
    },
    Download {
        url: "https://huggingface.co/ayousanz/piper-plus-tsukuyomi-chan/resolve/main/tsukuyomi-chan-6lang-fp16.onnx",
        file: "tsukuyomi-chan-6lang-fp16.onnx",
        size: 39_652_717,
        sha256: "5289e9b6eaf21080803b7fe1c4dc85b5491d4c216121207a41df18dd5f68e5d7",
    },
    Download {
        url: "https://huggingface.co/ayousanz/piper-plus-tsukuyomi-chan/resolve/main/config.json",
        file: "config.json",
        size: 6_901,
        sha256: "516058f405ec914140f34832a9d8bb5d8272ba62af9bc7ffb29349715a539780",
    },
];
const SPANISH_FILES: [Download; 3] = [
    Download {
        url: "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip",
        file: "piper_windows_amd64.zip",
        size: 22_477_236,
        sha256: "f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea",
    },
    Download {
        url: "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es/es_MX/claude/high/es_MX-claude-high.onnx",
        file: "es_MX-claude-high.onnx",
        size: 63_122_309,
        sha256: "3ef40a71ea63852cd8ab7e6fa7d2ecdcfa67a0b47c9c48e3f10e02ee02083ea0",
    },
    Download {
        url: "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es/es_MX/claude/high/es_MX-claude-high.onnx.json",
        file: "es_MX-claude-high.onnx.json",
        size: 4_963,
        sha256: "1afc81f703c0e4cb3b4d7c0dca096b8b54a98806807f0170cf5eb5557723c12d",
    },
];
// Mandarin: Piper with the zh_CN "huayan" voice (espeak-ng's cmn phonemes, which the Piper zip has).
const CHINESE_FILES: [Download; 3] = [
    Download {
        url: "https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip",
        file: "piper_windows_amd64.zip",
        size: 22_477_236,
        sha256: "f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea",
    },
    Download {
        url: "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/zh/zh_CN/huayan/medium/zh_CN-huayan-medium.onnx",
        file: "zh_CN-huayan-medium.onnx",
        size: 63_201_294,
        sha256: "9929917bf8cabb26fd528ea44d3a6699c11e87317a14765312420be230be0f3d",
    },
    Download {
        url: "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/zh/zh_CN/huayan/medium/zh_CN-huayan-medium.onnx.json",
        file: "zh_CN-huayan-medium.onnx.json",
        size: 4_822,
        sha256: "d521dc45504a8ccc99e325822b35946dd701840bfb07e3dbb31a40929ed6a82b",
    },
];
pub const VOICES: [Voice; 4] = [
    Voice {
        lang: "de",
        sub: "",
        downloads: &GERMAN_FILES,
        unpacked: "piper",
        exe: "piper.exe",
        model: "de_DE-thorsten-medium.onnx",
        config: None,
        args: &[],
        env: &[],
        multilingual: false,
        pace: 1.0,
    },
    Voice {
        lang: "ja",
        sub: "ja",
        downloads: &JAPANESE_FILES,
        unpacked: "piper-plus",
        exe: "bin/piper-plus.exe",
        model: "tsukuyomi-chan-6lang-fp16.onnx",
        config: Some("config.json"),
        args: &["--language", "ja", "--quiet"],
        env: &[
            ("OPENJTALK_DICTIONARY_PATH", "{dir}/share/open_jtalk/dic"),
            ("PIPER_PLUS_DICTIONARIES_PATH", "{dir}/share/piper-plus/dicts"),
            ("PIPER_PLUS_AUTO_DOWNLOAD_DICT", "0"),
            ("PIPER_PLUS_OFFLINE_MODE", "1"),
            ("PIPER_PLUS_DISABLE_MODEL_NOTICE", "1"),
        ],
        multilingual: true,
        pace: 1.5,
    },
    Voice {
        lang: "es",
        sub: "es",
        downloads: &SPANISH_FILES,
        unpacked: "piper",
        exe: "piper.exe",
        model: "es_MX-claude-high.onnx",
        config: None,
        args: &[],
        env: &[],
        multilingual: false,
        pace: 1.0,
    },
    Voice {
        lang: "zh",
        sub: "zh",
        downloads: &CHINESE_FILES,
        unpacked: "piper",
        exe: "piper.exe",
        model: "zh_CN-huayan-medium.onnx",
        config: None,
        args: &[],
        env: &[],
        multilingual: false,
        // A little slower than the voice's own pace, for a learner.
        pace: 1.1,
    },
];
pub fn voice(lang: &str) -> &'static Voice {
    VOICES.iter().find(|v| v.lang == lang).unwrap_or(&VOICES[0])
}

fn is_test() -> bool {
    std::env::var_os("CADENCE_USER_DATA").is_some_and(|v| !v.is_empty())
}
/// Test-only overrides: where the files live, where they download from, and a stand-in engine.
fn test_env(name: &str) -> Option<String> {
    if !is_test() {
        return None;
    }
    std::env::var(name).ok().filter(|v| !v.is_empty())
}

pub fn dir() -> PathBuf {
    if let Some(d) = test_env("CADENCE_TTS_DIR") {
        return PathBuf::from(d);
    }
    let base = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    base.join("Cadence").join("tts")
}
/// A language's own folder.
fn vdir(v: &Voice) -> PathBuf {
    if v.sub.is_empty() {
        dir()
    } else {
        dir().join(v.sub)
    }
}
fn engine_dir(v: &Voice) -> PathBuf {
    vdir(v).join(v.unpacked)
}
fn exe_path(v: &Voice) -> PathBuf {
    engine_dir(v).join(v.exe)
}
fn model_path(v: &Voice) -> PathBuf {
    vdir(v).join(v.model)
}
/// A stand-in engine for tests, as a JSON list: program and arguments.
fn test_engine() -> Option<Vec<String>> {
    test_env("CADENCE_TTS_ENGINE").and_then(|v| serde_json::from_str::<Vec<String>>(&v).ok()).filter(|v| !v.is_empty())
}

pub fn installed(v: &Voice) -> bool {
    if test_engine().is_some() && test_env("CADENCE_TTS_BASE_URL").is_none() {
        return true;
    }
    exe_path(v).is_file() && model_path(v).is_file() && vdir(v).join(v.downloads[2].file).is_file()
}

// ---------------------------------------------------------------- installing

#[derive(Default, Clone)]
struct Install {
    lang: &'static str,
    running: bool,
    error: Option<String>,
    /// Bytes on disk so far, across all files.
    done: u64,
}
static INSTALL: Mutex<Vec<Install>> = Mutex::new(Vec::new());

fn with_install<R>(lang: &'static str, f: impl FnOnce(&mut Install) -> R) -> R {
    let mut all = INSTALL.lock().unwrap_or_else(|e| e.into_inner());
    if !all.iter().any(|i| i.lang == lang) {
        all.push(Install { lang, ..Default::default() });
    }
    f(all.iter_mut().find(|i| i.lang == lang).unwrap())
}

fn total_bytes(v: &Voice) -> u64 {
    v.downloads.iter().map(|d| d.size).sum()
}

pub fn status(lang: &str) -> Value {
    let v = voice(lang);
    let i = with_install(v.lang, |i| i.clone());
    let total = total_bytes(v);
    json!({
        "lang": v.lang,
        "installed": installed(v),
        "installing": i.running,
        "error": i.error,
        "done": i.done.min(total),
        "total": total,
        "speaking": crate::audio::speech_playing(),
    })
}

fn sha256_of(path: &Path) -> std::io::Result<String> {
    let mut f = std::fs::File::open(path)?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}
fn system_tool(name: &str) -> PathBuf {
    let root = std::env::var_os("SystemRoot").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    root.join("System32").join(name)
}
fn url_for(v: &Voice, d: &Download) -> String {
    match test_env("CADENCE_TTS_BASE_URL") {
        Some(base) if v.sub.is_empty() => format!("{}/{}", base.trim_end_matches('/'), d.file),
        Some(base) => format!("{}/{}/{}", base.trim_end_matches('/'), v.sub, d.file),
        None => d.url.to_string(),
    }
}

/// Start downloading a language's engine and voice in the background (does nothing if it's running or done).
pub fn install(lang: &str) -> bool {
    let v = voice(lang);
    // Tests never download the real files: they serve their own (CADENCE_TTS_BASE_URL) or use none.
    if is_test() && test_env("CADENCE_TTS_BASE_URL").is_none() {
        return false;
    }
    let start = with_install(v.lang, |i| {
        if i.running || installed(v) {
            return false;
        }
        *i = Install { lang: v.lang, running: true, error: None, done: 0 };
        true
    });
    if !start {
        return false;
    }
    std::thread::spawn(move || {
        let res = run_install(v);
        with_install(v.lang, |i| {
            i.running = false;
            i.error = res.err();
        });
    });
    true
}

fn run_install(v: &'static Voice) -> Result<(), String> {
    let d = vdir(v);
    std::fs::create_dir_all(&d).map_err(|e| format!("Couldn’t make the folder {}: {e}", d.display()))?;
    let mut before = 0u64;
    for dl in v.downloads {
        let target = d.join(dl.file);
        let have = target.is_file() && sha256_of(&target).map(|h| h == dl.sha256).unwrap_or(false);
        if !have {
            let part = d.join(format!("{}.part", dl.file));
            let _ = std::fs::remove_file(&part);
            let mut child = Command::new(system_tool("curl.exe"))
                .args(["--location", "--fail", "--silent", "--show-error", "--retry", "2", "--connect-timeout", "20", "--output"])
                .arg(&part)
                .arg(url_for(v, dl))
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::piped())
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("Couldn’t start the download: {e}"))?;
            let mut stderr = child.stderr.take();
            let err_reader = std::thread::spawn(move || {
                let mut s = String::new();
                if let Some(e) = stderr.as_mut() {
                    let _ = e.read_to_string(&mut s);
                }
                s
            });
            let status = loop {
                if let Some(st) = child.try_wait().map_err(|e| e.to_string())? {
                    break st;
                }
                let now = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
                with_install(v.lang, |i| i.done = before + now.min(dl.size));
                std::thread::sleep(Duration::from_millis(200));
            };
            let err = err_reader.join().unwrap_or_default();
            if !status.success() {
                let _ = std::fs::remove_file(&part);
                let why = err.trim().lines().last().unwrap_or("").trim().to_string();
                return Err(if why.is_empty() { "The download didn’t finish. Check your internet connection and try again.".into() } else { format!("The download didn’t finish ({why}).") });
            }
            let got = sha256_of(&part).map_err(|e| e.to_string())?;
            if got != dl.sha256 {
                let _ = std::fs::remove_file(&part);
                return Err(format!("{} didn’t download correctly (its checksum doesn’t match). Try again.", dl.file));
            }
            let _ = std::fs::remove_file(&target);
            std::fs::rename(&part, &target).map_err(|e| e.to_string())?;
        }
        before += dl.size;
        with_install(v.lang, |i| i.done = before);
    }
    // Unpack the engine (the zip holds one folder: "piper" or "piper-plus").
    let zip = d.join(v.downloads[0].file);
    let _ = std::fs::remove_dir_all(engine_dir(v));
    let out = Command::new(system_tool("tar.exe"))
        .arg("-xf")
        .arg(&zip)
        .arg("-C")
        .arg(&d)
        .stdin(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Couldn’t unpack the speech program: {e}"))?;
    if !out.status.success() || !exe_path(v).is_file() {
        return Err(format!("Couldn’t unpack the speech program. {}", String::from_utf8_lossy(&out.stderr).trim()));
    }
    let _ = std::fs::remove_file(&zip);
    Ok(())
}

/// Remove a language's downloaded files (Settings).
pub fn uninstall(lang: &str) -> Result<(), String> {
    let v = voice(lang);
    shutdown_lang(v.lang);
    let rm = |p: PathBuf| -> Result<(), String> {
        if p.is_dir() {
            std::fs::remove_dir_all(&p).map_err(|e| e.to_string())?;
        } else if p.is_file() {
            std::fs::remove_file(&p).map_err(|e| e.to_string())?;
        }
        Ok(())
    };
    if v.sub.is_empty() {
        // German sits at the top of the folder, next to other languages' folders: remove only its files.
        rm(engine_dir(v))?;
        for dl in v.downloads {
            rm(vdir(v).join(dl.file))?;
            rm(vdir(v).join(format!("{}.part", dl.file)))?;
        }
        rm(vdir(v).join(format!("last-{}.wav", v.lang)))?;
        rm(vdir(v).join(format!("last-{}.log", v.lang)))?;
    } else {
        rm(vdir(v))?;
    }
    Ok(())
}

// ---------------------------------------------------------------- speaking

struct Engine {
    lang: &'static str,
    child: Child,
    stdin: ChildStdin,
    lines: Receiver<String>,
    slow: bool,
    last_used: Instant,
}
static ENGINES: Mutex<Vec<Engine>> = Mutex::new(Vec::new());
/// Recent phrases, so hearing a card again is instant.
type Clip = (Arc<Vec<f32>>, u32);
static CACHE: Mutex<VecDeque<(String, Clip)>> = Mutex::new(VecDeque::new());
static SEQ: Mutex<u64> = Mutex::new(0);
static LAST: Mutex<Option<Value>> = Mutex::new(None);
/// The last recording played (Study's real speakers), for tests.
static LAST_CLIP: Mutex<Option<Value>> = Mutex::new(None);

/// Play a recording that comes with Cadence (an Ogg Vorbis file from the library), in place of
/// whatever was being said. Returns how long it lasts, in seconds.
pub fn play_clip(path: &str, bytes: &[u8], volume: f32) -> Result<f64, String> {
    use rodio::Source;
    let dec = rodio::Decoder::try_from(std::io::Cursor::new(bytes.to_vec())).map_err(|e| format!("can’t read the recording ({e})"))?;
    let channels = dec.channels().get() as usize;
    let rate = dec.sample_rate().get();
    let all: Vec<f32> = dec.collect();
    // One channel: the average of all of them.
    let mono: Vec<f32> = if channels <= 1 { all } else { all.chunks(channels).map(|c| c.iter().sum::<f32>() / c.len() as f32).collect() };
    if mono.is_empty() {
        return Err("the recording is empty".into());
    }
    let samples = padded(&mono, rate);
    let secs = samples.len() as f64 / rate as f64;
    *LAST_CLIP.lock().unwrap_or_else(|e| e.into_inner()) = Some(json!({ "path": path, "secs": secs, "rate": rate }));
    if !is_test() {
        crate::audio::play_speech(samples, rate, volume);
    }
    Ok(secs)
}
/// The engine's recent messages (stderr), per language, kept next to the last clip for diagnosis.
static ENGINE_LOG: Mutex<Vec<(&'static str, VecDeque<String>)>> = Mutex::new(Vec::new());
fn log_line(lang: &'static str, line: String) {
    let mut g = ENGINE_LOG.lock().unwrap_or_else(|e| e.into_inner());
    let i = match g.iter().position(|(l, _)| *l == lang) {
        Some(i) => i,
        None => {
            g.push((lang, VecDeque::new()));
            g.len() - 1
        }
    };
    let q = &mut g[i].1;
    q.push_back(line);
    while q.len() > 60 {
        q.pop_front();
    }
}
fn engine_log(lang: &str) -> String {
    let g = ENGINE_LOG.lock().unwrap_or_else(|e| e.into_inner());
    g.iter().find(|(l, _)| *l == lang).map(|(_, q)| q.iter().cloned().collect::<Vec<_>>().join("\n")).unwrap_or_default()
}

fn spawn_engine(v: &'static Voice, slow: bool) -> Result<Engine, String> {
    let (prog, mut args, cwd) = match test_engine() {
        Some(mut cmd) => {
            let p = cmd.remove(0);
            (PathBuf::from(p), cmd, std::env::temp_dir())
        }
        None => (exe_path(v), vec![], exe_path(v).parent().map(Path::to_path_buf).unwrap_or_else(|| engine_dir(v))),
    };
    args.push("--model".into());
    args.push(model_path(v).to_string_lossy().into_owned());
    if let Some(c) = v.config {
        args.push("--config".into());
        args.push(vdir(v).join(c).to_string_lossy().into_owned());
    }
    args.push("--json-input".into());
    args.extend(v.args.iter().map(|a| a.to_string()));
    let scale = v.pace * if slow { SLOW_SCALE } else { 1.0 };
    if (scale - 1.0).abs() > 0.001 {
        args.push("--length_scale".into());
        args.push(format!("{scale:.2}"));
    }
    let mut cmd = Command::new(&prog);
    let edir = engine_dir(v).to_string_lossy().replace('\\', "/");
    for (k, val) in v.env {
        cmd.env(k, val.replace("{dir}", &edir));
    }
    let mut child = cmd
        .args(&args)
        .current_dir(cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("Couldn’t start Piper: {e}"))?;
    crate::win::tie_to_this_process(&child);
    let stdin = child.stdin.take().ok_or("Piper has no input")?;
    let stdout = child.stdout.take().ok_or("Piper has no output")?;
    let (tx, rx) = channel();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
            if tx.send(line).is_err() {
                break;
            }
        }
    });
    // Piper logs to stderr; keep reading it so it never blocks, and keep the last lines.
    if let Some(err) = child.stderr.take() {
        let lang = v.lang;
        log_line(lang, format!("--- started: {} {}", prog.display(), args.join(" ")));
        std::thread::spawn(move || {
            let mut r = BufReader::new(err);
            let mut buf = Vec::new();
            loop {
                buf.clear();
                match r.read_until(b'\n', &mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(_) => log_line(lang, String::from_utf8_lossy(&buf).trim_end().to_string()),
                }
            }
        });
    }
    ensure_idle_closer();
    Ok(Engine { lang: v.lang, child, stdin, lines: rx, slow, last_used: Instant::now() })
}

fn ensure_idle_closer() {
    static STARTED: OnceLock<()> = OnceLock::new();
    STARTED.get_or_init(|| {
        std::thread::spawn(|| loop {
            std::thread::sleep(Duration::from_secs(10));
            let mut g = ENGINES.lock().unwrap_or_else(|e| e.into_inner());
            g.retain_mut(|e| {
                if e.last_used.elapsed() >= IDLE_CLOSE {
                    let _ = e.child.kill();
                    let _ = e.child.wait();
                    false
                } else {
                    true
                }
            });
        });
    });
}

/// Close every engine (on exit).
pub fn shutdown() {
    for mut e in ENGINES.lock().unwrap_or_else(|e| e.into_inner()).drain(..) {
        let _ = e.child.kill();
        let _ = e.child.wait();
    }
}
/// Close one language's engine (before removing it).
fn shutdown_lang(lang: &str) {
    ENGINES.lock().unwrap_or_else(|e| e.into_inner()).retain_mut(|e| {
        if e.lang == lang {
            let _ = e.child.kill();
            let _ = e.child.wait();
            false
        } else {
            true
        }
    });
}

/// A WAV file's samples as f32 (Piper writes 16-bit mono PCM). Returns (samples, sample rate).
pub fn parse_wav(bytes: &[u8]) -> Option<(Vec<f32>, u32, usize)> {
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WAVE" {
        return None;
    }
    let (mut pos, mut fmt, mut data) = (12usize, None, None);
    while pos + 8 <= bytes.len() {
        let id = &bytes[pos..pos + 4];
        let len = u32::from_le_bytes(bytes[pos + 4..pos + 8].try_into().ok()?) as usize;
        let body = pos + 8;
        if id == b"fmt " && body + 16 <= bytes.len() {
            let format = u16::from_le_bytes([bytes[body], bytes[body + 1]]);
            let channels = u16::from_le_bytes([bytes[body + 2], bytes[body + 3]]);
            let rate = u32::from_le_bytes(bytes[body + 4..body + 8].try_into().ok()?);
            let bits = u16::from_le_bytes([bytes[body + 14], bytes[body + 15]]);
            fmt = Some((format, channels.max(1) as usize, rate, bits));
        } else if id == b"data" {
            if body + len > bytes.len() {
                return None; // still being written
            }
            data = Some(&bytes[body..body + len]);
        }
        pos = body + len + (len & 1);
    }
    let (format, channels, rate, bits) = fmt?;
    let data = data?;
    if format != 1 || bits != 16 || rate == 0 {
        return None;
    }
    // Mix down to mono.
    let frames = data.len() / 2 / channels;
    let mut out = Vec::with_capacity(frames);
    for f in 0..frames {
        let mut s = 0f32;
        for c in 0..channels {
            let i = (f * channels + c) * 2;
            s += i16::from_le_bytes([data[i], data[i + 1]]) as f32 / 32768.0;
        }
        out.push(s / channels as f32);
    }
    Some((out, rate, channels))
}

fn synthesize(v: &'static Voice, text: &str, slow: bool) -> Result<Clip, String> {
    let key = format!("{}|{}|{text}", v.lang, if slow { "slow" } else { "normal" });
    if let Some((_, clip)) = CACHE.lock().unwrap_or_else(|e| e.into_inner()).iter().find(|(k, _)| *k == key) {
        return Ok(clip.clone());
    }
    if !installed(v) {
        return Err("not-installed".into());
    }
    let n = {
        let mut s = SEQ.lock().unwrap_or_else(|e| e.into_inner());
        *s += 1;
        *s
    };
    let out_dir = std::env::temp_dir().join("cadence-tts");
    let _ = std::fs::create_dir_all(&out_dir);
    let out = out_dir.join(format!("say-{}-{n}.wav", std::process::id()));
    let _ = std::fs::remove_file(&out);
    let mut g = ENGINES.lock().unwrap_or_else(|e| e.into_inner());
    // A different speed needs its own engine; one that died gets replaced.
    let pos = g.iter_mut().position(|e| e.lang == v.lang);
    let alive = pos.is_some_and(|p| g[p].slow == slow && matches!(g[p].child.try_wait(), Ok(None)));
    if !alive {
        if let Some(p) = pos {
            let mut old = g.remove(p);
            let _ = old.child.kill();
            let _ = old.child.wait();
        }
        g.push(spawn_engine(v, slow)?);
    }
    let p = g.iter().position(|e| e.lang == v.lang).unwrap();
    let eng = &mut g[p];
    eng.last_used = Instant::now();
    while eng.lines.try_recv().is_ok() {}
    // The engine reads one line at a time, so line breaks inside the text become spaces.
    let flat: String = text.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    // No speaker_id: every voice here has one speaker, and Piper (2023) given one feeds the model a
    // speaker input it doesn't have, which stops the program (the Spanish voice did exactly that).
    let mut req = json!({ "text": flat, "output_file": out.to_string_lossy() });
    // A voice that speaks several languages (the Japanese one) is told which one every time:
    // left to guess, it can read a kanji-only word such as 日 as Chinese.
    if v.multilingual {
        req["language"] = json!(v.lang);
    }
    let line = req.to_string();
    if writeln!(eng.stdin, "{line}").and_then(|_| eng.stdin.flush()).is_err() {
        let _ = eng.child.kill();
        let status = eng.child.wait().map(|s| s.to_string()).unwrap_or_default();
        g.remove(p);
        drop(g);
        return Err(stopped(v, text, &status));
    }
    // The engine prints the file's path when it's written; check the file too, in case a line is missed.
    let deadline = Instant::now() + Duration::from_secs(45);
    let clip = loop {
        let printed = eng.lines.recv_timeout(Duration::from_millis(40)).is_ok();
        if let Ok(bytes) = std::fs::read(&out) {
            if let Some((samples, rate, _)) = parse_wav(&bytes) {
                if printed || !samples.is_empty() {
                    break (Arc::new(samples), rate);
                }
            }
        }
        if matches!(eng.child.try_wait(), Ok(Some(_))) {
            // It may have finished the file just before stopping.
            let done = std::fs::read(&out).ok().and_then(|b| parse_wav(&b));
            let status = eng.child.try_wait().ok().flatten().map(|s| s.to_string()).unwrap_or_default();
            g.remove(p);
            match done {
                Some((samples, rate, _)) if !samples.is_empty() => break (Arc::new(samples), rate),
                _ => {
                    drop(g);
                    return Err(stopped(v, text, &status));
                }
            }
        }
        if Instant::now() > deadline {
            return Err("The speech program took too long to answer.".into());
        }
    };
    if let Some(e) = g.iter_mut().find(|e| e.lang == v.lang) {
        e.last_used = Instant::now();
    }
    drop(g);
    // Keep the last clip and the engine's messages per language (overwritten each time), so a
    // voice that sounds wrong can be looked into.
    // (Only for the real engine: the tests' stand-in engine leaves the voice folder alone.)
    let keep = vdir(v).join(format!("last-{}.wav", v.lang));
    if test_engine().is_none() && vdir(v).is_dir() {
        let _ = std::fs::remove_file(&keep);
        if std::fs::rename(&out, &keep).is_err() {
            let _ = std::fs::remove_file(&out);
        }
        let _ = std::fs::write(vdir(v).join(format!("last-{}.log", v.lang)), format!("text: {text}\nrate: {} · samples: {}\n{}\n", clip.1, clip.0.len(), engine_log(v.lang)));
    } else {
        let _ = std::fs::remove_file(&out);
    }
    let mut c = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    c.push_front((key, clip.clone()));
    c.truncate(48);
    Ok(clip)
}

/// The engine quit before it spoke: keep what it said in the voice folder (last-<lang>.log) and
/// give the user its last error line, so the cause can be found.
fn stopped(v: &'static Voice, text: &str, status: &str) -> String {
    // Its stderr reader may still be catching the last lines.
    std::thread::sleep(Duration::from_millis(150));
    let log = engine_log(v.lang);
    if test_engine().is_none() && vdir(v).is_dir() {
        let _ = std::fs::write(vdir(v).join(format!("last-{}.log", v.lang)), format!("text: {text}\nFAILED: the program stopped ({status})\n{log}\n"));
    }
    let why = log.lines().rev().map(str::trim).find(|l| !l.is_empty() && !l.starts_with("--- started")).map(|l| l.chars().take(160).collect::<String>());
    match why {
        Some(w) => format!("The speech program stopped unexpectedly ({w}). Try again."),
        None => "The speech program stopped unexpectedly. Try again.".into(),
    }
}

/// Say `text` in a language ("de", "ja", "es" or "zh"). Returns how long it lasts, in seconds.
pub fn speak(lang: &str, text: &str, slow: bool, volume: f32) -> Result<f64, String> {
    let text = text.trim();
    if text.is_empty() {
        return Ok(0.0);
    }
    let v = voice(lang);
    // Japanese and Chinese: a lone character or word reads more naturally as a sentence (あ → あ。).
    let said: String = if (v.lang == "ja" || v.lang == "zh") && !text.ends_with(['。', '！', '？', '、', '!', '?', '.', '…']) { format!("{text}。") } else { text.to_string() };
    let (samples, rate) = synthesize(v, &said, slow)?;
    let samples = padded(&samples, rate);
    let secs = samples.len() as f64 / rate as f64;
    *LAST.lock().unwrap_or_else(|e| e.into_inner()) = Some(json!({ "lang": v.lang, "text": text, "slow": slow, "secs": secs, "rate": rate }));
    if !is_test() {
        crate::audio::play_speech(samples, rate, volume);
    }
    Ok(secs)
}

/// A clip ready to play: a short silence first (many speakers and headsets, Bluetooth above all,
/// swallow the first moments of sound while they wake up), soft edges so it starts and ends without a
/// click, and a little silence after.
pub fn padded(samples: &[f32], rate: u32) -> Vec<f32> {
    let lead = (rate as f64 * 0.25) as usize;
    let tail = (rate as f64 * 0.15) as usize;
    let fade = ((rate as f64 * 0.008) as usize).min(samples.len() / 2).max(1);
    let mut out = vec![0.0f32; lead];
    let n = samples.len();
    out.extend(samples.iter().enumerate().map(|(i, &x)| {
        let g = if i < fade { i as f32 / fade as f32 } else if i + fade > n { (n - i) as f32 / fade as f32 } else { 1.0 };
        x * g
    }));
    out.extend(std::iter::repeat_n(0.0, tail));
    out
}

pub fn stop() {
    crate::audio::stop_speech();
}

/// For tests: what was said last, and whether Piper is running.
pub fn test_info() -> Value {
    let clip = LAST_CLIP.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let running: Vec<&str> = ENGINES.lock().unwrap_or_else(|e| e.into_inner()).iter_mut().filter_map(|e| matches!(e.child.try_wait(), Ok(None)).then_some(e.lang)).collect();
    json!({ "last": LAST.lock().unwrap_or_else(|e| e.into_inner()).clone(), "clip": clip, "running": running, "dir": dir().to_string_lossy(), "cached": CACHE.lock().unwrap_or_else(|e| e.into_inner()).len() })
}
