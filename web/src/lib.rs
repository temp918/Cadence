//! Cadence's window: the whole interface, compiled to WebAssembly.

pub mod alarms;
pub mod app;
pub mod charts;
pub mod colorpicker;
pub mod dom;
pub mod editor;
pub mod flashcards;
pub mod goals;
pub mod images;
pub mod js;
pub mod jv;
pub mod quotes;
pub mod schedule;
pub mod sortable;
pub mod sounds;
pub mod speech;
pub mod library;
pub mod ja;
pub mod zh;
pub mod stopwatch;
pub mod store;
pub mod testing;
pub mod timegrid;
pub mod todo;
pub mod ui;
pub mod util;
pub mod views;

use wasm_bindgen::prelude::*;

#[wasm_bindgen(start)]
pub fn start() {
    std::panic::set_hook(Box::new(|info| {
        let msg = info.to_string();
        web_sys::console::error_1(&JsValue::from_str(&msg));
    }));
    wasm_bindgen_futures::spawn_local(app::boot());
}
