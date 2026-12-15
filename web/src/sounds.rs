//! Alarm sounds: gentle recordings from Wikimedia Commons (credits in Settings) plus the original
//! synthesized tones. Playback happens natively (no audio stack in the page).

use crate::js;
use crate::store;
use serde_json::json;
use std::cell::Cell;

pub struct Credit {
    pub title: &'static str,
    pub by: &'static str,
    pub license: &'static str,
    pub url: &'static str,
}
pub struct Sound {
    pub id: &'static str,
    pub label: &'static str,
    pub group: &'static str,
    pub file: bool,
    /// How often the sound repeats while an alarm keeps ringing (ms).
    pub every: f64,
    pub credit: Option<Credit>,
}

pub const SOUNDS: [Sound; 9] = [
    Sound { id: "bowl", label: "Singing bowl", group: "gentle", file: true, every: 19000.0,
        credit: Some(Credit { title: "Nepalese Full Moon singing bowl", by: "JAMBATI eu", license: "CC BY 4.0", url: "https://commons.wikimedia.org/wiki/File:Sound_recording_of_a_hand-forged_Nepalese_Full_Moon_singing_bowl_(346.3_Hz,_F4).wav" }) },
    Sound { id: "humbowl", label: "Humming bowl", group: "gentle", file: true, every: 15000.0,
        credit: Some(Credit { title: "Singing Bowl", by: "BambooBeast", license: "Public domain", url: "https://commons.wikimedia.org/wiki/File:SingingBowl1.ogg" }) },
    Sound { id: "rin", label: "Rin bell", group: "gentle", file: true, every: 17000.0,
        credit: Some(Credit { title: "Japanese rin played as struck idiophone", by: "MichaelMaggs", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Japanese_rin_played_as_struck_idiophone.ogg" }) },
    Sound { id: "windchimes", label: "Wind chimes", group: "gentle", file: true, every: 18000.0,
        credit: Some(Credit { title: "Windglockenspiel (Koshi)", by: "Membeth", license: "CC0", url: "https://commons.wikimedia.org/wiki/File:Windglockenspiel.Koshi.ogg" }) },
    Sound { id: "lightchimes", label: "Light chimes", group: "gentle", file: true, every: 8000.0,
        credit: Some(Credit { title: "Windchimes", by: "Esc861", license: "Public domain", url: "https://commons.wikimedia.org/wiki/File:Windchimes.ogg" }) },
    Sound { id: "musicbox", label: "Music box", group: "gentle", file: true, every: 10000.0,
        credit: Some(Credit { title: "Music box notes 1", by: "Luisalvaz", license: "CC BY-SA 4.0", url: "https://commons.wikimedia.org/wiki/File:Music_box_notes_1.ogg" }) },
    Sound { id: "chime", label: "Chime", group: "classic", file: false, every: 2600.0, credit: None },
    Sound { id: "bell", label: "Bell", group: "classic", file: false, every: 2600.0, credit: None },
    Sound { id: "digital", label: "Digital", group: "classic", file: false, every: 2600.0, credit: None },
];

pub fn sound_info(id: &str) -> &'static Sound {
    SOUNDS.iter().find(|s| s.id == id).unwrap_or(&SOUNDS[6])
}
pub fn repeat_every() -> f64 {
    let s = store::setting("sound");
    sound_info(s.as_str().unwrap_or("")).every
}

thread_local! {
    /// A recording was started and hasn't been stopped (the native side knows whether it's still audible).
    static RECORDING: Cell<bool> = const { Cell::new(false) };
}

pub fn stop_sound(fade: f64) {
    RECORDING.with(|r| r.set(false));
    js::send("sound_stop", json!({ "fade": fade as u64 }));
}

/// Play one round of the chosen sound. Returns the sound id actually played (None when silent).
pub fn play_sound() -> Option<&'static str> {
    let st = store::settings();
    let kind = st.get("sound").and_then(|v| v.as_str()).unwrap_or("bowl").to_string();
    let volume = st.get("volume").and_then(|v| v.as_f64()).unwrap_or(f64::NAN);
    play(&kind, volume)
}
pub fn play(kind: &str, volume: f64) -> Option<&'static str> {
    if kind == "none" || volume <= 0.0 {
        return None;
    }
    let s = sound_info(kind);
    let volume = volume.clamp(0.0, 1.0);
    let volume = if volume.is_nan() { 0.0 } else { volume };
    if s.file {
        RECORDING.with(|r| r.set(true));
    }
    js::send("sound_play", json!({ "kind": s.id, "volume": volume }));
    Some(s.id)
}
