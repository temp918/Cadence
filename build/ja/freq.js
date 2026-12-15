// Japanese word frequencies from wordfreq's data (CC BY-SA 4.0, github.com/rspeer/wordfreq), read
// straight from its large_ja.msgpack.gz: a msgpack list whose first item is a header and whose item i
// lists the words at -i centibels (frequency 10^(-i/100)).
const fs = require('fs');
const zlib = require('zlib');

function readMsgpack(buf) {
  let p = 0;
  const str = (n) => { const s = buf.toString('utf8', p, p + n); p += n; return s; };
  const read = () => {
    const b = buf[p++];
    if (b <= 0x7f) return b;
    if (b >= 0x80 && b <= 0x8f) return map(b & 0x0f);
    if (b >= 0x90 && b <= 0x9f) return arr(b & 0x0f);
    if (b >= 0xa0 && b <= 0xbf) return str(b & 0x1f);
    if (b >= 0xe0) return b - 0x100;
    switch (b) {
      case 0xc0: return null;
      case 0xc2: return false;
      case 0xc3: return true;
      case 0xcc: return buf[p++];
      case 0xcd: { const v = buf.readUInt16BE(p); p += 2; return v; }
      case 0xce: { const v = buf.readUInt32BE(p); p += 4; return v; }
      case 0xd0: { const v = buf.readInt8(p); p += 1; return v; }
      case 0xd1: { const v = buf.readInt16BE(p); p += 2; return v; }
      case 0xd2: { const v = buf.readInt32BE(p); p += 4; return v; }
      case 0xd9: { const n = buf[p++]; return str(n); }
      case 0xda: { const n = buf.readUInt16BE(p); p += 2; return str(n); }
      case 0xdb: { const n = buf.readUInt32BE(p); p += 4; return str(n); }
      case 0xdc: { const n = buf.readUInt16BE(p); p += 2; return arr(n); }
      case 0xdd: { const n = buf.readUInt32BE(p); p += 4; return arr(n); }
      case 0xde: { const n = buf.readUInt16BE(p); p += 2; return map(n); }
      case 0xdf: { const n = buf.readUInt32BE(p); p += 4; return map(n); }
      case 0xcb: { const v = buf.readDoubleBE(p); p += 8; return v; }
      default: throw new Error(`msgpack type 0x${b.toString(16)} at ${p - 1}`);
    }
  };
  const arr = (n) => { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = read(); return a; };
  const map = (n) => { const o = {}; for (let i = 0; i < n; i++) { const k = read(); o[k] = read(); } return o; };
  return read();
}

/** [{ word, freq }] most frequent first. */
function loadFreq(file) {
  const data = readMsgpack(zlib.gunzipSync(fs.readFileSync(file)));
  const [header, ...buckets] = data;
  if (!header || header.format !== 'cB') throw new Error('unexpected wordfreq header ' + JSON.stringify(header));
  const out = [];
  buckets.forEach((words, i) => { for (const w of words) out.push({ word: w, freq: Math.pow(10, -i / 100) }); });
  return out;
}

module.exports = { loadFreq };
