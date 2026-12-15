//! Alarm sounds, played natively (no audio process in the webview).
//!
//! Recordings are the bundled Ogg files; "Chime", "Bell" and "Digital" are synthesized the same way the
//! original Web Audio graph made them (sine/square oscillators with exponential gain envelopes). The
//! audio device is opened only while something plays and released a few seconds after it ends, so an
//! idle Cadence keeps no audio stream open.

use rodio::{Decoder, DeviceSinkBuilder, MixerDeviceSink, Player};
use std::io::Cursor;
use std::sync::Mutex;
use std::time::{Duration, Instant};

const SAMPLE_RATE: u32 = 48_000;

fn recording(id: &str) -> Option<&'static [u8]> {
    Some(match id {
        "bowl" => include_bytes!("../sounds/singing-bowl.ogg"),
        "humbowl" => include_bytes!("../sounds/humming-bowl.ogg"),
        "rin" => include_bytes!("../sounds/rin-bell.ogg"),
        "windchimes" => include_bytes!("../sounds/wind-chimes.ogg"),
        "lightchimes" => include_bytes!("../sounds/light-chimes.ogg"),
        "musicbox" => include_bytes!("../sounds/music-box.ogg"),
        _ => return None,
    })
}

struct Audio {
    sink: Option<MixerDeviceSink>,
    /// The recording playing now (stopSound fades and stops it).
    current: Option<Player>,
    /// Speech (German read aloud in Study); separate from alarms.
    speech: Option<Player>,
    /// Synthesized tones keep the device busy until then.
    synth_until: Instant,
    /// When the device was last used; it closes 5 s after everything has finished.
    last_activity: Instant,
}

static AUDIO: Mutex<Option<Audio>> = Mutex::new(None);
static JANITOR_RUNNING: Mutex<bool> = Mutex::new(false);

fn with_audio<R>(f: impl FnOnce(&mut Audio) -> R) -> R {
    let mut g = AUDIO.lock().unwrap_or_else(|e| e.into_inner());
    let a = g.get_or_insert_with(|| Audio { sink: None, current: None, speech: None, synth_until: Instant::now(), last_activity: Instant::now() });
    f(a)
}

fn open_sink(a: &mut Audio) -> Option<&MixerDeviceSink> {
    if a.sink.is_none() {
        match DeviceSinkBuilder::open_default_sink() {
            Ok(mut s) => {
                s.log_on_drop(false);
                a.sink = Some(s);
            }
            Err(e) => {
                eprintln!("audio device unavailable: {e}");
                return None;
            }
        }
    }
    a.sink.as_ref()
}

/// Closes the audio device once nothing has played for 5 seconds.
fn ensure_janitor() {
    let mut running = JANITOR_RUNNING.lock().unwrap_or_else(|e| e.into_inner());
    if *running {
        return;
    }
    *running = true;
    std::thread::spawn(|| loop {
        std::thread::sleep(Duration::from_millis(500));
        let done = with_audio(|a| {
            let now = Instant::now();
            if a.current.as_ref().is_some_and(|p| !p.empty()) || a.speech.as_ref().is_some_and(|p| !p.empty()) || now < a.synth_until {
                a.last_activity = now;
                return false;
            }
            if a.current.is_some() {
                a.current = None;
            }
            if a.speech.is_some() {
                a.speech = None;
            }
            if now.duration_since(a.last_activity) >= Duration::from_secs(5) {
                a.sink = None;
                return true;
            }
            false
        });
        if done {
            *JANITOR_RUNNING.lock().unwrap_or_else(|e| e.into_inner()) = false;
            return;
        }
    });
}

/// Play one round of a sound. Returns false when nothing could play.
pub fn play(kind: &str, volume: f32) -> bool {
    let volume = volume.clamp(0.0, 1.0);
    if kind == "none" || volume <= 0.0 {
        return false;
    }
    let ok = if let Some(bytes) = recording(kind) {
        stop(0);
        with_audio(|a| {
            let Some(sink) = open_sink(a) else { return false };
            let Ok(dec) = Decoder::try_from(Cursor::new(bytes)) else { return false };
            let player = Player::connect_new(sink.mixer());
            player.set_volume(volume);
            player.append(dec);
            a.current = Some(player);
            a.last_activity = Instant::now();
            true
        })
    } else {
        let id = match kind {
            "bell" | "digital" => kind,
            _ => "chime",
        };
        let samples = synth(id, volume);
        let len = Duration::from_secs_f64(samples.len() as f64 / SAMPLE_RATE as f64);
        with_audio(|a| {
            let Some(sink) = open_sink(a) else { return false };
            let buf = rodio::buffer::SamplesBuffer::new(
                std::num::NonZero::new(1u16).unwrap(),
                std::num::NonZero::new(SAMPLE_RATE).unwrap(),
                samples,
            );
            sink.mixer().add(buf);
            let until = Instant::now() + len;
            if until > a.synth_until {
                a.synth_until = until;
            }
            a.last_activity = Instant::now();
            true
        })
    };
    if ok {
        ensure_janitor();
    }
    ok
}

/// Stop the recording that is playing, fading it out over `fade_ms`.
pub fn stop(fade_ms: u64) {
    let Some(player) = with_audio(|a| a.current.take()) else { return };
    if fade_ms == 0 {
        player.stop();
        return;
    }
    std::thread::spawn(move || {
        let start = player.volume();
        let t0 = Instant::now();
        loop {
            std::thread::sleep(Duration::from_millis(30));
            let k = (t0.elapsed().as_secs_f64() * 1000.0 / fade_ms as f64).min(1.0) as f32;
            player.set_volume((start * (1.0 - k)).max(0.0));
            if k >= 1.0 {
                break;
            }
        }
        player.stop();
    });
}

/// Read something aloud: mono samples at `rate`. Replaces whatever was being said.
pub fn play_speech(samples: Vec<f32>, rate: u32, volume: f32) -> bool {
    if samples.is_empty() || rate == 0 {
        return false;
    }
    let ok = with_audio(|a| {
        if let Some(p) = a.speech.take() {
            p.stop();
        }
        let Some(sink) = open_sink(a) else { return false };
        let player = Player::connect_new(sink.mixer());
        player.set_volume(volume.clamp(0.0, 1.0));
        player.append(rodio::buffer::SamplesBuffer::new(std::num::NonZero::new(1u16).unwrap(), std::num::NonZero::new(rate).unwrap(), samples));
        a.speech = Some(player);
        a.last_activity = Instant::now();
        true
    });
    if ok {
        ensure_janitor();
    }
    ok
}
pub fn stop_speech() {
    if let Some(p) = with_audio(|a| a.speech.take()) {
        p.stop();
    }
}
pub fn speech_playing() -> bool {
    with_audio(|a| a.speech.as_ref().is_some_and(|p| !p.empty()))
}

pub fn is_playing() -> bool {
    with_audio(|a| a.current.as_ref().is_some_and(|p| !p.empty()))
}

// ---------------------------------------------------------------- synthesized tones

#[derive(Clone, Copy)]
enum Wave {
    Sine,
    Square,
}

/// One oscillator with the Web Audio envelope: 0.0001 at `start`, exponential ramp to `gain` over
/// `attack`, exponential ramp back to 0.0001 at `start + dur`; the oscillator stops at `start + dur + 0.05`.
struct Tone {
    freq: f64,
    wave: Wave,
    start: f64,
    dur: f64,
    gain: f64,
    attack: f64,
}

fn tone_sample(t: &Tone, time: f64) -> f64 {
    if time < t.start || time >= t.start + t.dur + 0.05 {
        return 0.0;
    }
    let floor = 0.0001f64;
    let env = if time < t.start + t.attack {
        floor * (t.gain / floor).powf((time - t.start) / t.attack)
    } else if time < t.start + t.dur {
        t.gain * (floor / t.gain).powf((time - t.start - t.attack) / (t.dur - t.attack))
    } else {
        floor
    };
    let phase = (time - t.start) * t.freq;
    let osc = match t.wave {
        Wave::Sine => (phase * std::f64::consts::TAU).sin(),
        Wave::Square => {
            if phase.fract() < 0.5 {
                1.0
            } else {
                -1.0
            }
        }
    };
    osc * env
}

fn synth(kind: &str, volume: f32) -> Vec<f32> {
    // The original scheduled everything 20 ms after "now".
    let t0 = 0.02;
    let mut tones = Vec::new();
    let mut lowpass = false;
    match kind {
        "digital" => {
            lowpass = true;
            for i in 0..4 {
                tones.push(Tone { freq: 1760.0, wave: Wave::Square, start: t0 + i as f64 * 0.16, dur: 0.09, gain: 0.12, attack: 0.005 });
            }
        }
        "bell" => {
            for (mult, g) in [(1.0, 0.35), (2.76, 0.12), (5.4, 0.06)] {
                tones.push(Tone { freq: 523.25 * mult, wave: Wave::Sine, start: t0, dur: 2.2, gain: g, attack: 0.005 });
            }
        }
        _ => {
            for (i, f) in [1046.5, 1318.5, 1568.0].into_iter().enumerate() {
                tones.push(Tone { freq: f, wave: Wave::Sine, start: t0 + i as f64 * 0.16, dur: 1.1, gain: 0.26, attack: 0.005 });
                tones.push(Tone { freq: f * 2.0, wave: Wave::Sine, start: t0 + i as f64 * 0.16, dur: 0.5, gain: 0.05, attack: 0.005 });
            }
        }
    }
    let end = tones.iter().map(|t| t.start + t.dur + 0.05).fold(0.0, f64::max);
    let n = (end * SAMPLE_RATE as f64).ceil() as usize;
    let mut out = Vec::with_capacity(n);
    // Biquad low-pass at 3 kHz, Q = 1 (the Web Audio BiquadFilterNode default) for "digital".
    let (b0, b1, b2, a1, a2) = {
        let w0 = std::f64::consts::TAU * 3000.0 / SAMPLE_RATE as f64;
        let alpha = w0.sin() / (2.0 * 1.0);
        let cos = w0.cos();
        let a0 = 1.0 + alpha;
        ((1.0 - cos) / 2.0 / a0, (1.0 - cos) / a0, (1.0 - cos) / 2.0 / a0, -2.0 * cos / a0, (1.0 - alpha) / a0)
    };
    let (mut x1, mut x2, mut y1, mut y2) = (0.0, 0.0, 0.0, 0.0);
    for i in 0..n {
        let time = i as f64 / SAMPLE_RATE as f64;
        let mut s: f64 = tones.iter().map(|t| tone_sample(t, time)).sum();
        if lowpass {
            let y = b0 * s + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
            x2 = x1;
            x1 = s;
            y2 = y1;
            y1 = y;
            s = y;
        }
        out.push((s * volume as f64).clamp(-1.0, 1.0) as f32);
    }
    out
}

/// For tests: every bundled recording and its length in seconds.
pub fn recordings_info() -> serde_json::Value {
    let ids = ["bowl", "humbowl", "rin", "windchimes", "lightchimes", "musicbox"];
    serde_json::Value::Array(
        ids.iter()
            .map(|id| {
                let dur = recording(id)
                    .and_then(|b| Decoder::try_from(Cursor::new(b)).ok())
                    .map(|d| {
                        use rodio::Source;
                        match d.total_duration() {
                            Some(t) => t.as_secs_f64(),
                            None => {
                                let rate = d.sample_rate().get() as f64;
                                let ch = d.channels().get() as f64;
                                d.count() as f64 / rate / ch
                            }
                        }
                    })
                    .unwrap_or(-1.0);
                serde_json::json!({ "id": id, "dur": dur })
            })
            .collect(),
    )
}
