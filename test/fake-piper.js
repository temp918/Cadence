// A stand-in for Piper in tests: reads Piper's JSON lines ({"text","output_file"}) on stdin,
// writes a short quiet tone as a 16-bit mono WAV to output_file, and prints the path, as Piper does.
// Every line it gets is appended to the log named by FAKE_PIPER_LOG (if set), so tests can check what was sent.
const fs = require('fs');
const readline = require('readline');

const args = process.argv.slice(2);
// Piper's speed: 1 unless --length_scale is given (higher is slower).
const scale = args.includes('--length_scale') ? Number(args[args.indexOf('--length_scale') + 1]) : 1;
const slow = scale > 1;
const log = process.env.FAKE_PIPER_LOG;
const model = args.includes('--model') ? require('path').basename(args[args.indexOf('--model') + 1] || '') : '';

function wav(seconds, rate = 22050) {
  const n = Math.round(seconds * rate);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 2, 4);
  b.write('WAVE', 8);
  b.write('fmt ', 12);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22); // mono
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 440) * 300), 44 + i * 2);
  return b;
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let req;
  try { req = JSON.parse(line); } catch { return; }
  // Like Piper 2023 with a one-speaker voice: a speaker_id feeds the model an input it doesn't have,
  // and the program stops. (The multi-language Japanese voice takes one.)
  if (req.speaker_id !== undefined && !/6lang/.test(model)) {
    process.stderr.write('[error] Invalid Feed Input Name:sid\n');
    process.exit(3);
  }
  if (log) fs.appendFileSync(log, `${JSON.stringify({ text: req.text, slow, scale, language: req.language, model })}\n`);
  // Longer text, longer clip (like real speech), slow speech a bit longer still.
  const secs = Math.min(4, 0.3 + req.text.length * 0.03) * (slow ? 1.35 : 1);
  fs.writeFileSync(req.output_file, wav(secs));
  process.stdout.write(`${req.output_file}\n`);
});
