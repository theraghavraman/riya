// Synthesizes the game sounds from scratch (no samples), so they are entirely
// our own work and released as CC0. Run `npm run sounds` to regenerate.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RATE = 22050;
const outDir = join("public", "sounds");
mkdirSync(outDir, { recursive: true });

// Deterministic noise so every build produces identical files.
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const buffer = (seconds) => new Float32Array(Math.ceil(seconds * RATE));

// A wooden "tock": low body thump plus a short filtered click.
function tock(buf, at, { pitch = 170, body = 0.02, click = 0.005, bright = 0.35, gain = 1, seed = 1 } = {}) {
  const rand = rng(seed);
  const start = Math.floor(at * RATE);
  let lp = 0;
  for (let i = 0; start + i < buf.length; i++) {
    const t = i / RATE;
    if (t > 0.12) break;
    const thump = Math.sin(2 * Math.PI * pitch * t * (1 - t * 2)) * Math.exp(-t / body);
    lp += bright * ((rand() * 2 - 1) - lp); // one-pole low-pass on white noise
    const tick = lp * Math.exp(-t / click);
    buf[start + i] += gain * (0.8 * thump + 1.6 * tick);
  }
}

// A soft bell made of a few inharmonic partials.
function bell(buf, at, freq, { decay = 0.25, gain = 0.5 } = {}) {
  const partials = [[1, 1], [2.01, 0.45], [2.98, 0.22], [4.1, 0.1]];
  const start = Math.floor(at * RATE);
  for (let i = 0; start + i < buf.length; i++) {
    const t = i / RATE;
    const attack = Math.min(1, t / 0.004);
    let s = 0;
    for (const [m, a] of partials) s += a * Math.sin(2 * Math.PI * freq * m * t) * Math.exp(-t / (decay / m));
    buf[start + i] += gain * attack * s;
  }
}

function finish(buf, peak = 0.8) {
  let max = 0;
  for (const v of buf) max = Math.max(max, Math.abs(v));
  const k = max > 0 ? peak / max : 1;
  const fade = Math.floor(0.008 * RATE);
  for (let i = 0; i < buf.length; i++) {
    const tail = buf.length - i < fade ? (buf.length - i) / fade : 1;
    buf[i] *= k * tail;
  }
  return buf;
}

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const sounds = {
  move: () => { const b = buffer(0.14); tock(b, 0, { seed: 11 }); return finish(b, 0.7); },
  capture: () => {
    const b = buffer(0.2);
    tock(b, 0, { pitch: 150, body: 0.03, click: 0.007, bright: 0.55, seed: 21 });
    tock(b, 0.028, { pitch: 210, body: 0.015, click: 0.004, bright: 0.6, gain: 0.7, seed: 22 });
    return finish(b, 0.85);
  },
  castle: () => { const b = buffer(0.26); tock(b, 0, { seed: 31 }); tock(b, 0.11, { pitch: 190, seed: 32 }); return finish(b, 0.7); },
  check: () => { const b = buffer(0.45); tock(b, 0, { seed: 41, gain: 0.8 }); bell(b, 0.015, 1175, { decay: 0.22 }); return finish(b, 0.75); },
  promote: () => { const b = buffer(0.5); tock(b, 0, { seed: 51 }); bell(b, 0.03, 1047, { decay: 0.18, gain: 0.4 }); bell(b, 0.12, 1568, { decay: 0.25, gain: 0.4 }); return finish(b, 0.7); },
  start: () => { const b = buffer(0.7); bell(b, 0, 784, { decay: 0.3 }); bell(b, 0.12, 1175, { decay: 0.35 }); return finish(b, 0.55); },
  end: () => { const b = buffer(0.9); bell(b, 0, 1319, { decay: 0.3 }); bell(b, 0.14, 1047, { decay: 0.3 }); bell(b, 0.28, 784, { decay: 0.45 }); return finish(b, 0.55); },
  lowtime: () => { const b = buffer(0.08); bell(b, 0, 1760, { decay: 0.02, gain: 1 }); return finish(b, 0.5); },
  // Puzzle feedback: a bright rising pair for a correct solution, a soft low double knock for a wrong move.
  correct: () => { const b = buffer(0.5); bell(b, 0, 1047, { decay: 0.12, gain: 0.45 }); bell(b, 0.09, 1568, { decay: 0.22, gain: 0.45 }); return finish(b, 0.6); },
  wrong: () => { const b = buffer(0.3); tock(b, 0, { pitch: 95, seed: 61, bright: 0.1 }); tock(b, 0.1, { pitch: 80, seed: 62, bright: 0.1 }); return finish(b, 0.6); },
};

for (const [name, make] of Object.entries(sounds)) {
  writeFileSync(join(outDir, `${name}.wav`), wav(make()));
}
console.log(`[sounds] wrote ${Object.keys(sounds).length} files to public/sounds/`);
