// Loads the alarm pop-up (Rust, compiled to WebAssembly).
import init from './pkg/cadence_popup.js';
init({ module_or_path: new URL('./pkg/cadence_popup_bg.wasm', import.meta.url) });
