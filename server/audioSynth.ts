// Pure TypeScript DSP synthesizer ported from scripts/gen_audio.py
// Generates 16-bit mono PCM WAV buffers for all 28 SFX and 7 chapter music styles.

const SR = 44100;

// Deterministic PRNG (Mulberry32)
function createRng(seed = 7) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = createRng(7);
const randUniform = (min: number, max: number) => min + (max - min) * rng();

function zeros(n: number): Float64Array {
  return new Float64Array(Math.max(0, Math.floor(n)));
}

function noise(d: number): Float64Array {
  const n = Math.max(1, Math.floor(d * SR));
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = randUniform(-1, 1);
  return out;
}

// 2nd-order biquad filter (Butterworth Q = 1/sqrt(2))
function biquadCoeffs(kind: "lp" | "hp" | "bp", freq: number | [number, number]) {
  const nyq = SR / 2;
  if (kind === "bp" && Array.isArray(freq)) {
    const f1 = Math.max(20, Math.min(nyq - 100, freq[0]));
    const f2 = Math.max(f1 + 20, Math.min(nyq - 50, freq[1]));
    const f0 = Math.sqrt(f1 * f2);
    const bw = f2 - f1;
    const w0 = (2 * Math.PI * f0) / SR;
    const Q = Math.max(0.5, f0 / bw);
    const alpha = Math.sin(w0) / (2 * Q);
    const cosW0 = Math.cos(w0);
    const a0 = 1 + alpha;
    return {
      b0: alpha / a0,
      b1: 0,
      b2: -alpha / a0,
      a1: (-2 * cosW0) / a0,
      a2: (1 - alpha) / a0,
    };
  }
  const f = Math.max(20, Math.min(nyq - 100, typeof freq === "number" ? freq : freq[0]));
  const w0 = (2 * Math.PI * f) / SR;
  const cosW0 = Math.cos(w0);
  const alpha = Math.sin(w0) / Math.SQRT2;
  const a0 = 1 + alpha;
  if (kind === "lp") {
    return {
      b0: (1 - cosW0) / 2 / a0,
      b1: (1 - cosW0) / a0,
      b2: (1 - cosW0) / 2 / a0,
      a1: (-2 * cosW0) / a0,
      a2: (1 - alpha) / a0,
    };
  }
  return {
    b0: (1 + cosW0) / 2 / a0,
    b1: -(1 + cosW0) / a0,
    b2: (1 + cosW0) / 2 / a0,
    a1: (-2 * cosW0) / a0,
    a2: (1 - alpha) / a0,
  };
}

function filt(x: Float64Array, kind: "lp" | "hp" | "bp", freq: number | [number, number]): Float64Array {
  const { b0, b1, b2, a1, a2 } = biquadCoeffs(kind, freq);
  const y = new Float64Array(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i];
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    y[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return y;
}

function geomspace(a: number, b: number, n: number): number[] {
  const out: number[] = [];
  const start = Math.max(20, a);
  const end = Math.max(20, b);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    out.push(start * Math.pow(end / start, t));
  }
  return out;
}

function sweepFilter(x: Float64Array, fs: number[], kind: "lp" | "hp" = "lp"): Float64Array {
  const blocks = fs.length;
  const out = new Float64Array(x.length);
  const n = x.length;
  for (let i = 0; i < blocks; i++) {
    const a = Math.floor((i * n) / blocks);
    const b = Math.floor(((i + 1) * n) / blocks);
    if (b <= a) continue;
    const pre = Math.max(0, a - 512);
    const seg = x.subarray(pre, b);
    const y = filt(seg, kind, Math.min(fs[i], SR / 2 - 100));
    const offset = y.length - (b - a);
    for (let k = 0; k < b - a; k++) {
      out[a + k] = y[offset + k];
    }
  }
  return out;
}

function env(n: number, a = 0.005, d?: number, curve = 4.0): Float64Array {
  const out = new Float64Array(n);
  const na = Math.max(1, Math.floor(a * SR));
  const dur = d ?? n / SR;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let e = Math.exp((-curve * t) / Math.max(1e-4, dur));
    if (i < na) e *= i / Math.max(1, na - 1);
    out[i] = e;
  }
  return out;
}

function bellEnv(n: number, peak = 0.5): Float64Array {
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = n <= 1 ? 0 : i / (n - 1);
    const v = x < peak ? x / peak : (1 - x) / Math.max(1e-4, 1 - peak);
    out[i] = Math.pow(Math.max(0, v), 1.6);
  }
  return out;
}

function mul(a: Float64Array, b: Float64Array | number): Float64Array {
  const out = new Float64Array(a.length);
  if (typeof b === "number") {
    for (let i = 0; i < a.length; i++) out[i] = a[i] * b;
  } else {
    for (let i = 0; i < a.length; i++) out[i] = a[i] * (b[i] ?? 0);
  }
  return out;
}

function mix(...parts: Float64Array[]): Float64Array {
  let maxLen = 0;
  for (const p of parts) if (p.length > maxLen) maxLen = p.length;
  const out = new Float64Array(maxLen);
  for (const p of parts) {
    for (let i = 0; i < p.length; i++) out[i] += p[i];
  }
  return out;
}

function concat(...parts: Float64Array[]): Float64Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Float64Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function chirp(f0: number, f1: number, d: number): Float64Array {
  const n = Math.floor(d * SR);
  const out = new Float64Array(n);
  const k = Math.log(f1 / f0) / d;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const ph = (2 * Math.PI * f0 * (Math.exp(k * t) - 1)) / k;
    out[i] = Math.sin(ph);
  }
  return out;
}

function norm(x: Float64Array, peak = 0.9): Float64Array {
  let m = 0;
  for (let i = 0; i < x.length; i++) {
    const av = Math.abs(x[i]);
    if (av > m) m = av;
  }
  const scale = m > 0 ? peak / m : 1;
  const out = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i] * scale;
  return out;
}

function applyMicroFade(x: Float64Array): Float64Array {
  const f = Math.min(64, Math.floor(x.length / 4));
  if (f <= 1) return x;
  for (let i = 0; i < f; i++) {
    const g = i / (f - 1);
    x[i] *= g;
    x[x.length - 1 - i] *= g;
  }
  return x;
}

function encodeWav(samples: Float64Array): Buffer {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return buf;
}

// ---------------------------------------------------------------- SFX generators

function sfxWhoosh(d = 0.45, f0 = 250, f1 = 4000, peak = 0.55): Float64Array {
  const n = noise(d);
  const fs = [...geomspace(f0, f1, 32), ...geomspace(f1, f0 * 1.5, 32)];
  const y = sweepFilter(n, fs, "lp");
  return mul(y, bellEnv(y.length, peak));
}

function sfxThud(d = 0.3, f0 = 110, f1 = 42): Float64Array {
  const n = Math.floor(d * SR);
  const body = mul(chirp(f0, f1, d), env(n, 0.002, d, 5));
  const nc = Math.floor(0.02 * SR);
  const click = mul(filt(noise(0.02), "lp", 2500), env(nc, 0.0005, 0.02, 6));
  return mix(body, mul(click, 0.6));
}

function sfxImpact(d = 0.9): Float64Array {
  const boom = mul(chirp(140, 35, d), env(Math.floor(d * SR), 0.001, d, 4));
  const nc = Math.floor(0.25 * SR);
  const crack = mul(filt(noise(0.25), "lp", 3500), env(nc, 0.001, 0.25, 7));
  return mix(boom, mul(crack, 0.8));
}

function sfxPop(): Float64Array {
  const d = 0.09;
  return mul(chirp(500, 1400, d), env(Math.floor(d * SR), 0.002, d, 5));
}

function sfxSlam(): Float64Array {
  const nc = Math.floor(0.16 * SR);
  const whack = mul(filt(noise(0.16), "bp", [700, 3500]), env(nc, 0.001, 0.16, 6));
  return mix(sfxThud(0.35, 130, 45), mul(whack, 0.9));
}

function sfxSwish(): Float64Array {
  return sfxWhoosh(0.22, 800, 6000, 0.4);
}

function sfxPunch(): Float64Array {
  const nc = Math.floor(0.12 * SR);
  const hit = mul(filt(noise(0.12), "lp", 1800), env(nc, 0.001, 0.12, 6));
  return mix(sfxThud(0.22, 160, 60), hit);
}

function sfxBell(f = 1320, d = 1.4, partials: Array<[number, number]> = [[1, 1], [2.76, 0.4], [5.4, 0.2], [8.9, 0.08]]): Float64Array {
  const n = Math.floor(d * SR);
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let sum = 0;
    for (const [k, a] of partials) {
      sum += a * Math.sin(2 * Math.PI * f * k * t) * Math.exp(-t * (3 + k));
    }
    y[i] = sum;
  }
  return mul(y, env(n, 0.002, d, 1.0));
}

function sfxKaching(): Float64Array {
  const clk = () => mul(filt(noise(0.05), "bp", [3000, 7000]), env(Math.floor(0.05 * SR), 0.0005, 0.05, 8));
  const drawer = concat(clk(), zeros(Math.floor(0.07 * SR)), clk());
  const bells = mix(sfxBell(1568, 1.2), mul(sfxBell(2093, 1.2), 0.7));
  const b = concat(zeros(Math.floor(0.12 * SR)), bells);
  return mix(drawer, b);
}

function sfxStamp(): Float64Array {
  const nc = Math.floor(0.1 * SR);
  const slap = mul(filt(noise(0.1), "bp", [400, 2500]), env(nc, 0.0005, 0.1, 7));
  return mix(sfxThud(0.3, 100, 40), mul(slap, 1.2));
}

function sfxShatter(d = 1.0): Float64Array {
  const n = Math.floor(d * SR);
  const out = new Float64Array(n);
  for (let k = 0; k < 45; k++) {
    const st = Math.floor(Math.pow(randUniform(0, 0.45), 1.7) * SR);
    const f = randUniform(2500, 9000);
    const dd = randUniform(0.04, 0.25);
    const amp = randUniform(0.2, 1);
    const tn = Math.floor(dd * SR);
    for (let i = 0; i < tn && st + i < n; i++) {
      const t = i / SR;
      out[st + i] += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 30) * amp;
    }
  }
  const hiss = mul(filt(noise(d), "hp", 3000), env(n, 0.001, d, 6));
  return mix(out, mul(hiss, 0.5), mul(sfxImpact(0.4), 0.6));
}

function sfxExplosion(d = 1.8): Float64Array {
  const n = Math.floor(d * SR);
  const rumble = mul(filt(noise(d), "lp", 600), env(n, 0.003, d, 3.2));
  return mix(mul(rumble, 1.4), sfxImpact(1.0));
}

function sfxMissile(d = 0.6): Float64Array {
  const n = noise(d);
  const y = sweepFilter(n, geomspace(800, 3500, 64), "lp");
  const whine = mul(chirp(900, 1500, d), 0.15);
  const out = new Float64Array(y.length);
  for (let i = 0; i < y.length; i++) {
    const e = Math.pow(0.1 + (0.9 * i) / Math.max(1, y.length - 1), 2);
    out[i] = (y[i] + (whine[i] ?? 0)) * e;
  }
  return out;
}

function sfxTick(): Float64Array {
  const d = 0.03;
  return mul(filt(noise(d), "bp", [2000, 6000]), env(Math.floor(d * SR), 0.0003, d, 9));
}

function sfxRiser(d = 1.5): Float64Array {
  const n = Math.floor(d * SR);
  const saw = new Float64Array(n);
  const fs = geomspace(120, 600, n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    saw[i] = 2 * ((t * fs[i]) % 1) - 1;
  }
  const fSaw = mul(filt(saw, "lp", 2500), 0.4);
  const ns = sweepFilter(noise(d), geomspace(300, 6000, 64), "lp");
  const out = mix(fSaw, ns);
  for (let i = 0; i < out.length; i++) {
    const e = Math.pow(i / Math.max(1, out.length - 1), 2.2);
    out[i] *= e;
  }
  return out;
}

function sfxFreeze(d = 1.1): Float64Array {
  const n = Math.floor(d * SR);
  const y = new Float64Array(n);
  const freqs = [2637, 3136, 3951, 4699];
  const phases = freqs.map(() => randUniform(0, 6));
  const ev = env(n, 0.05, d, 2.5);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let s = 0;
    for (let k = 0; k < freqs.length; k++) {
      s += Math.sin(2 * Math.PI * freqs[k] * t + phases[k]);
    }
    const trem = 0.6 + 0.4 * Math.sin(2 * Math.PI * 14 * t);
    y[i] = s * trem * ev[i] * 0.3;
  }
  const crackle = new Float64Array(n);
  for (let c = 0; c < 60; c++) {
    const idx = Math.floor(randUniform(0, n - 200));
    const burst = filt(noise(200 / SR), "hp", 4000);
    for (let j = 0; j < 200 && idx + j < n; j++) {
      crackle[idx + j] += burst[j] * Math.exp(-j / 30);
    }
  }
  return mix(y, mul(crackle, 0.4));
}

function sfxPage(d = 0.7): Float64Array {
  const n = noise(d);
  const crinkle = new Float64Array(n.length);
  for (let i = 0; i < n.length; i++) {
    crinkle[i] = rng() > 0.985 ? randUniform(-1, 1) : 0;
  }
  const y = sweepFilter(n, geomspace(500, 5000, 64), "lp");
  const cFilt = mul(filt(crinkle, "hp", 2000), 2);
  return mul(mix(y, cFilt), bellEnv(n.length, 0.6));
}

function sfxBoing(d = 0.6): Float64Array {
  const n = Math.floor(d * SR);
  const ev = env(n, 0.002, d, 3);
  const out = new Float64Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 220 + 180 * Math.sin(2 * Math.PI * 9 * t) * Math.exp(-t * 4) + 200 * t;
    phase += (2 * Math.PI * f) / SR;
    out[i] = Math.sin(phase) * ev[i];
  }
  return out;
}

function sfxClink(): Float64Array {
  return sfxBell(2900, 0.35, [[1, 1], [2.4, 0.5], [4.1, 0.3]]);
}

function sfxScribble(d = 1.8): Float64Array {
  const n = filt(noise(d), "bp", [1500, 6000]);
  const be = bellEnv(n.length, 0.1);
  for (let i = 0; i < n.length; i++) {
    const t = i / SR;
    const am = Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * 7 * t + 3 * Math.sin(2 * Math.PI * 1.3 * t)), 2);
    n[i] *= am * Math.pow(be[i], 0.3);
  }
  return n;
}

function sfxHorn(d = 1.2): Float64Array {
  const n = Math.floor(d * SR);
  const saw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let s = 0;
    for (let k = 1; k < 12; k++) {
      s += Math.sin(2 * Math.PI * 98 * k * t) / k;
    }
    saw[i] = s;
  }
  const y = filt(saw, "lp", 900);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const e = Math.min(1, t / 0.08) * Math.min(1, (d - t) / 0.3);
    y[i] *= e;
  }
  return y;
}

function sfxBuzz(d = 0.9): Float64Array {
  const n = Math.floor(d * SR);
  const saw = new Float64Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = 190 + 25 * Math.sin(2 * Math.PI * 3 * t);
    acc += f / SR;
    saw[i] = 2 * (acc % 1) - 1;
  }
  const y = filt(saw, "lp", 2000);
  const be = bellEnv(n, 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    y[i] *= be[i] * (0.7 + 0.3 * Math.sin(2 * Math.PI * 40 * t));
  }
  return y;
}

function sfxSwirl(d = 2.4): Float64Array {
  const n = noise(d);
  const fs = Array.from({ length: 64 }, (_, i) => {
    const k = i / 63;
    const freq = 1 + 5 * k;
    const t = d * k;
    return 600 + 1800 * (0.5 + 0.5 * Math.sin(2 * Math.PI * freq * t));
  });
  const y = sweepFilter(n, fs, "lp");
  const be = bellEnv(y.length, 0.5);
  for (let i = 0; i < y.length; i++) {
    const t = i / SR;
    y[i] *= be[i] * (0.6 + 0.4 * Math.sin(2 * Math.PI * 5 * t * (1 + t)));
  }
  return y;
}

function sfxCrash(): Float64Array {
  const nc = Math.floor(1.3 * SR);
  const rustle = mul(filt(noise(1.3), "bp", [1500, 7000]), env(nc, 0.01, 1.3, 3));
  for (let i = 0; i < rustle.length; i++) {
    rustle[i] *= (rng() > 0.6 ? 1.0 : 0.0) + 0.3;
  }
  return mix(sfxImpact(1.0), mul(rustle, 0.5));
}

function sfxChains(d = 1.6): Float64Array {
  const n = Math.floor(d * SR);
  const out = new Float64Array(n);
  for (let k = 0; k < 18; k++) {
    const st = Math.floor(((k / 18) * (d - 0.3)) * SR);
    const c = mul(sfxClink(), randUniform(0.4, 0.9));
    for (let i = 0; i < c.length && st + i < n; i++) {
      out[st + i] += c[i];
    }
  }
  return out;
}

function sfxGold(): Float64Array {
  return mix(
    sfxBell(1760, 1.4),
    concat(zeros(Math.floor(0.08 * SR)), mul(sfxBell(2637, 1.2), 0.7)),
    concat(zeros(Math.floor(0.16 * SR)), mul(sfxBell(3520, 1.0), 0.5)),
  );
}

function sfxStinger(): Float64Array {
  const d = 1.6;
  const n = Math.floor(d * SR);
  const chord = new Float64Array(n);
  const freqs = [110, 164.8, 220, 261.6, 329.6];
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let s = 0;
    for (const f of freqs) {
      s += Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t);
    }
    chord[i] = s;
  }
  const cEnv = mul(chord, mul(env(n, 0.004, d, 3), 0.35));
  const hiss = mul(filt(noise(1.2), "hp", 5000), mul(env(Math.floor(1.2 * SR), 0.002, 1.2, 4), 0.3));
  return mix(cEnv, mul(sfxImpact(1.2), 0.8), hiss);
}

const SFX_BUILDERS: Record<string, () => Float64Array> = {
  whoosh: () => sfxWhoosh(),
  whoosh_long: () => sfxWhoosh(0.9, 200, 3500, 0.6),
  thud: () => sfxThud(),
  impact: () => sfxImpact(),
  pop: () => sfxPop(),
  slam: () => sfxSlam(),
  swish: () => sfxSwish(),
  punch: () => sfxPunch(),
  ding: () => sfxBell(),
  kaching: () => sfxKaching(),
  stamp: () => sfxStamp(),
  shatter: () => sfxShatter(),
  explosion: () => sfxExplosion(),
  missile: () => sfxMissile(),
  tick: () => sfxTick(),
  riser: () => sfxRiser(),
  freeze: () => sfxFreeze(),
  page: () => sfxPage(),
  boing: () => sfxBoing(),
  clink: () => sfxClink(),
  scribble: () => sfxScribble(),
  horn: () => sfxHorn(),
  buzz: () => sfxBuzz(),
  swirl: () => sfxSwirl(),
  crash: () => sfxCrash(),
  chains: () => sfxChains(),
  gold: () => sfxGold(),
  stinger: () => sfxStinger(),
};

export const SFX_NAMES = Object.keys(SFX_BUILDERS);

const sfxCache = new Map<string, Buffer>();

export function getSfxWav(name: string): Buffer | null {
  const builder = SFX_BUILDERS[name];
  if (!builder) return null;
  const cached = sfxCache.get(name);
  if (cached) return cached;
  const raw = norm(builder(), 0.9);
  applyMicroFade(raw);
  const wav = encodeWav(raw);
  sfxCache.set(name, wav);
  return wav;
}

// ---------------------------------------------------------------- Music synthesizer

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

function drumKick(): Float64Array {
  const d = 0.28;
  return mul(chirp(150, 48, d), env(Math.floor(d * SR), 0.001, d, 5));
}

function drumClap(): Float64Array {
  const d = 0.18;
  const n = Math.floor(d * SR);
  const ns = mul(filt(noise(d), "bp", [900, 4000]), env(n, 0.001, d, 7));
  const ev = env(n, 0.001, d, 12);
  for (let i = 0; i < n; i++) {
    ns[i] += Math.sin((2 * Math.PI * 190 * i) / SR) * ev[i] * 0.4;
  }
  return ns;
}

function drumHat(d = 0.05): Float64Array {
  return mul(filt(noise(d), "hp", 7000), env(Math.floor(d * SR), 0.0005, d, 8));
}

function instMarimba(f: number, d = 0.5): Float64Array {
  const n = Math.floor(d * SR);
  const ev = env(n, 0.002, d, 6);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    out[i] = (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * f * 4 * t) * Math.exp(-t * 18)) * ev[i];
  }
  return out;
}

function instPluck(f: number, d = 0.35): Float64Array {
  const n = Math.floor(d * SR);
  const p = Math.max(2, Math.floor(SR / f));
  const buf = new Float64Array(p);
  for (let i = 0; i < p; i++) buf[i] = randUniform(-1, 1);
  const out = new Float64Array(n);
  const ev = env(n, 0.001, d, 2);
  for (let i = 0; i < n; i++) {
    const idx = i % p;
    out[i] = buf[idx] * ev[i];
    buf[idx] = 0.5 * (buf[idx] + buf[(i + 1) % p]) * 0.996;
  }
  return out;
}

function instBass(f: number, d = 0.24): Float64Array {
  const n = Math.floor(d * SR);
  const saw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    saw[i] = 2 * ((f * t) % 1) - 1;
  }
  return mul(filt(saw, "lp", 1280), env(n, 0.003, d, 3));
}

function instPad(freqs: number[], d: number): Float64Array {
  const n = Math.floor(d * SR);
  const y = new Float64Array(n);
  const dets = [-0.004, 0.0, 0.004];
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let s = 0;
    for (const f of freqs) {
      for (const det of dets) {
        s += Math.sin(2 * Math.PI * f * (1 + det) * t);
      }
    }
    const e = Math.min(1, t / 0.4) * Math.min(1, (d - t) / 0.4);
    y[i] = (s * e) / (freqs.length * 3);
  }
  return filt(y, "lp", 1200);
}

const MAJ = [0, 4, 7];
const MIN = [0, 3, 7];

type StyleSpec = {
  bpm: number;
  chords: Array<[number, number[]]>;
  layers: Set<string>;
};

export const MUSIC_STYLES: Record<string, StyleSpec> = {
  intro: { bpm: 112, chords: [[60, MAJ], [55, MAJ], [57, MIN], [53, MAJ]], layers: new Set(["marimba", "hat"]) },
  play: { bpm: 112, chords: [[60, MAJ], [55, MAJ], [57, MIN], [53, MAJ]], layers: new Set(["marimba", "hat", "kick", "clap", "bass", "pluck"]) },
  tense: { bpm: 118, chords: [[57, MIN], [53, MAJ], [50, MIN], [52, MAJ]], layers: new Set(["pluck16", "hat16", "kick", "clap", "bass8", "pad"]) },
  mystery: { bpm: 116, chords: [[50, MIN], [58, MAJ], [55, MIN], [57, MAJ]], layers: new Set(["marimba16", "hat", "kick4", "bass8", "pad"]) },
  hope: { bpm: 112, chords: [[55, MAJ], [50, MAJ], [52, MIN], [48, MAJ]], layers: new Set(["marimba", "hat", "kick", "clap", "bass", "pad", "pluck"]) },
  finale: { bpm: 96, chords: [[60, MAJ], [53, MAJ], [57, MIN], [55, MAJ]], layers: new Set(["marimba", "pad"]) },
};

export const MUSIC_STYLE_NAMES = [...Object.keys(MUSIC_STYLES), "card"];

function place(buf: Float64Array, x: Float64Array, atSec: number, g = 1.0) {
  const i = Math.floor(atSec * SR);
  if (i >= buf.length || i < 0) return;
  const m = Math.min(x.length, buf.length - i);
  for (let k = 0; k < m; k++) {
    buf[i + k] += x[k] * g;
  }
}

function renderSection(style: string, dur: number): Float64Array {
  const spec = MUSIC_STYLES[style] ?? MUSIC_STYLES.play;
  const { bpm, chords, layers } = spec;
  const beat = 60 / bpm;
  const bar = beat * 4;
  const out = new Float64Array(Math.floor(dur * SR) + SR);
  const nbars = Math.ceil(dur / bar);

  const kKick = drumKick();
  const kClap = drumClap();
  const kHat = drumHat();

  for (let b = 0; b < nbars; b++) {
    const [root, q] = chords[b % chords.length];
    const notes = q.map((iv) => root + iv);
    const t0 = b * bar;
    if (layers.has("pad")) {
      place(out, instPad(notes.map((n) => midi(n - 12)), bar), t0, 0.5);
    }
    const arp = [notes[0], notes[1], notes[2], notes[0] + 12];
    for (let s = 0; s < 16; s++) {
      const ts = t0 + (s * beat) / 4;
      if (ts > dur) break;
      if ((layers.has("kick") && (s === 0 || s === 8 || s === 10)) || (layers.has("kick4") && s % 4 === 0)) {
        place(out, kKick, ts, 0.9);
      }
      if (layers.has("clap") && (s === 4 || s === 12)) {
        place(out, kClap, ts, 0.45);
      }
      if ((layers.has("hat") && s % 2 === 0) || layers.has("hat16")) {
        place(out, kHat, ts, s % 4 ? 0.12 : 0.18);
      }
      if (layers.has("bass") && (s === 0 || s === 3 || s === 6 || s === 8 || s === 11 || s === 14)) {
        place(out, instBass(midi(root - 24)), ts, 0.5);
      }
      if (layers.has("bass8") && s % 2 === 0) {
        const iv = s === 6 || s === 14 ? 7 : 0;
        place(out, instBass(midi(root - 24 + iv), 0.18), ts, 0.5);
      }
      if (layers.has("marimba") && s % 2 === 0) {
        const k = [0, 2, 1, 3, 2, 1, 3, 0][(Math.floor(s / 2) + b) % 8];
        place(out, instMarimba(midi(arp[k] + 12)), ts, 0.28);
      }
      if (layers.has("marimba16")) {
        const k = [0, 1, 2, 3, 2, 1][(s + b) % 6];
        place(out, instMarimba(midi(arp[k] + 12), 0.25), ts, 0.18);
      }
      if (layers.has("pluck") && (s === 2 || s === 7 || s === 10 || s === 15)) {
        place(out, instPluck(midi(arp[(s + b) % 4] + 12)), ts, 0.22);
      }
      if (layers.has("pluck16") && s % 2 === 1) {
        place(out, instPluck(midi(arp[Math.floor(s / 2) % 4]), 0.2), ts, 0.2);
      }
    }
  }
  return out.subarray(0, Math.floor(dur * SR));
}

const musicCache = new Map<string, Buffer>();

export function parseMusicPlan(planStr: string): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  for (const part of planStr.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [st, sec] = trimmed.split(":");
    const style = (st || "play").trim();
    const dur = Math.max(0.5, Math.min(180, parseFloat(sec) || 5));
    if (style !== "card" && !MUSIC_STYLES[style]) {
      throw new Error(`Unknown style "${style}". Use one of: ${MUSIC_STYLE_NAMES.join(", ")}`);
    }
    out.push([style, dur]);
  }
  return out.length > 0 ? out : [["intro", 6], ["play", 10]];
}

export function getMusicWav(planStr: string): Buffer {
  const cached = musicCache.get(planStr);
  if (cached) return cached;

  const plan = parseMusicPlan(planStr);
  const total = Math.min(240, plan.reduce((acc, [, d]) => acc + d, 0));
  const totalSamples = Math.max(SR, Math.floor(total * SR));
  const out = new Float64Array(totalSamples + 2 * SR);
  const stingerSample = sfxStinger();

  let at = 0;
  for (const [style, d] of plan) {
    if (at >= total) break;
    if (style === "card") {
      place(out, stingerSample, at, 0.7);
    } else {
      const seg = renderSection(style, d + 0.3);
      const fade = Math.min(Math.floor(0.3 * SR), Math.floor(seg.length / 2));
      for (let i = 0; i < fade; i++) {
        const g = i / Math.max(1, fade - 1);
        seg[i] *= g;
        seg[seg.length - 1 - i] *= g;
      }
      place(out, seg, at, 1.0);
    }
    at += d;
  }

  const trimmed = out.subarray(0, totalSamples);
  const endFade = Math.min(Math.floor(2.5 * SR), Math.floor(trimmed.length / 2));
  for (let i = 0; i < endFade; i++) {
    trimmed[trimmed.length - 1 - i] *= i / Math.max(1, endFade - 1);
  }
  const normalized = norm(trimmed, 0.85);
  const wav = encodeWav(normalized);
  if (musicCache.size > 16) {
    const firstKey = musicCache.keys().next().value;
    if (firstKey) musicCache.delete(firstKey);
  }
  musicCache.set(planStr, wav);
  return wav;
}
