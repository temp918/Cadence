// Generates the Cadence app/tray icons as PNGs (no external assets needed).
// Shapes are drawn with signed-distance functions for clean anti-aliasing.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function sdRoundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r, qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
  const t = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay), 0, 1);
  return Math.hypot(pax - bax * t, pay - bay * t);
}

// Draws on a 256-unit canvas, scaled to `size` pixels.
function render(size) {
  const buf = Buffer.alloc(size * size * 4);
  const s = 256 / size;
  const top = [0x33, 0x8c, 0xed], bot = [0x1b, 0x5a, 0xb8];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = (x + 0.5) * s, py = (y + 0.5) * s;
      const aa = s; // one pixel in canvas units
      const bg = clamp(0.5 - sdRoundRect(px, py, 128, 128, 120, 120, 56) / aa, 0, 1);
      const t = py / 256;
      let r = top[0] + (bot[0] - top[0]) * t, g = top[1] + (bot[1] - top[1]) * t, b = top[2] + (bot[2] - top[2]) * t;
      // clock ring
      const ring = Math.abs(Math.hypot(px - 128, py - 128) - 72) - 11;
      // hands (12 o'clock and ~4 o'clock)
      const h1 = sdSegment(px, py, 128, 128, 128, 80) - 10;
      const h2 = sdSegment(px, py, 128, 128, 160, 146) - 10;
      const d = Math.min(ring, h1, h2);
      const fg = clamp(0.5 - d / aa, 0, 1);
      r = r + (255 - r) * fg; g = g + (255 - g) * fg; b = b + (255 - b) * fg;
      const i = (y * size + x) * 4;
      buf[i] = Math.round(r); buf[i + 1] = Math.round(g); buf[i + 2] = Math.round(b);
      buf[i + 3] = Math.round(bg * 255);
    }
  }
  return encodePNG(size, size, buf);
}

const root = path.join(__dirname, '..');
fs.mkdirSync(path.join(root, 'src', 'assets'), { recursive: true });
fs.writeFileSync(path.join(root, 'build', 'icon.png'), render(256));
fs.writeFileSync(path.join(root, 'src', 'assets', 'icon.png'), render(256));
fs.writeFileSync(path.join(root, 'src', 'assets', 'tray.png'), render(32));
console.log('icons written');
