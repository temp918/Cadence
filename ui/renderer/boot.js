// Loads the Cadence UI (Rust, compiled to WebAssembly).
import init from './pkg/cadence_web.js';
init({ module_or_path: new URL('./pkg/cadence_web_bg.wasm', import.meta.url) });
