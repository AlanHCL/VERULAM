// The main theme: an original slow march in D minor for war horns, lyre, low strings and
// drums. Sixteen bars, looped, synthesised a bar at a time just ahead of playback.

const BEAT = 60 / 84;
const BAR = BEAT * 4;
export const THEME_BARS = 16;
const LOOKAHEAD_S = 0.6;

type Note = [midi: number, beats: number];

/** Chord tones per bar, root first (MIDI). */
const Dm = [38, 50, 53, 57];
const F = [41, 53, 57, 60];
const Gm = [43, 50, 55, 58];
const A = [45, 49, 52, 57];
const Bb = [46, 50, 53, 58];
const C = [36, 48, 52, 55];
const CHORDS = [Dm, Dm, Bb, C, Dm, Gm, A, A, Dm, F, C, Gm, Bb, C, Dm, Dm];

/** Horn melody, one list per bar; 0 is a rest. */
const MELODY: Note[][] = [
  [[62, 1.5], [64, 0.5], [65, 1], [69, 1]],
  [[67, 1.5], [65, 0.5], [64, 1], [62, 1]],
  [[65, 1.5], [67, 0.5], [70, 2]],
  [[67, 1], [64, 1], [60, 2]],
  [[62, 1.5], [64, 0.5], [65, 1], [69, 1]],
  [[70, 1.5], [69, 0.5], [67, 2]],
  [[69, 1], [67, 0.5], [65, 0.5], [64, 2]],
  [[61, 1], [64, 1], [57, 2]],
  [[74, 2], [72, 1], [69, 1]],
  [[72, 1.5], [69, 0.5], [65, 2]],
  [[67, 1], [69, 1], [67, 1], [64, 1]],
  [[62, 1], [67, 1], [70, 2]],
  [[70, 1.5], [69, 0.5], [67, 1], [65, 1]],
  [[64, 1], [67, 1], [72, 2]],
  [[69, 1], [65, 1], [64, 1], [61, 1]],
  [[62, 3], [0, 1]],
];

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

export interface ThemeBus {
  ctx: BaseAudioContext;
  dry: AudioNode;
  hall: AudioNode;
  noise: AudioBuffer;
}

function env(b: ThemeBus, t: number, attack: number, hold: number, release: number, gain: number, wet: number): GainNode {
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.setValueAtTime(gain, t + Math.max(attack, hold));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack, hold) + release);
  g.connect(b.dry);
  const send = b.ctx.createGain();
  send.gain.value = wet;
  g.connect(send).connect(b.hall);
  return g;
}

function osc(b: ThemeBus, wave: OscillatorType, f: number, t: number, end: number, to: AudioNode, detune = 0): OscillatorNode {
  const o = b.ctx.createOscillator();
  o.type = wave;
  o.frequency.setValueAtTime(f, t);
  o.detune.value = detune;
  o.connect(to);
  o.start(t);
  o.stop(end);
  return o;
}

/** Two slightly detuned reeds through a filter that opens as the note swells, like brass. */
function horn(b: ThemeBus, midi: number, t: number, dur: number, gain: number): void {
  const out = env(b, t, 0.07, dur * 0.8, 0.28, gain, 0.5);
  const f = b.ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(hz(midi) * 1.5, t);
  f.frequency.linearRampToValueAtTime(hz(midi) * 5, t + 0.14);
  f.frequency.linearRampToValueAtTime(hz(midi) * 2.8, t + dur);
  f.connect(out);
  const end = t + dur + 0.4;
  for (const [wave, det] of [['sawtooth', -5], ['sawtooth', 6], ['square', 0]] as const) {
    osc(b, wave, hz(midi), t, end, f, det).detune.setTargetAtTime(det, t, 0.05);
  }
}

function pluck(b: ThemeBus, midi: number, t: number, gain: number): void {
  const out = env(b, t, 0.004, 0.005, 0.75, gain, 0.45);
  osc(b, 'triangle', hz(midi), t, t + 0.8, out);
  osc(b, 'sine', hz(midi) * 2.004, t, t + 0.8, out);
}

function strings(b: ThemeBus, midi: number, t: number, dur: number, gain: number): void {
  const out = env(b, t, 0.35, dur * 0.85, 0.7, gain, 0.6);
  const f = b.ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 620;
  f.connect(out);
  for (const det of [-9, 8]) osc(b, 'sawtooth', hz(midi), t, t + dur + 0.8, f, det);
}

function drum(b: ThemeBus, t: number, gain: number, high = false): void {
  const out = env(b, t, 0.003, 0.004, high ? 0.22 : 0.55, gain, 0.4);
  const o = osc(b, 'sine', high ? 190 : 92, t, t + 0.6, out);
  o.frequency.exponentialRampToValueAtTime(high ? 110 : 41, t + 0.16);
  const skin = b.ctx.createBufferSource();
  skin.buffer = b.noise;
  const f = b.ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = high ? 1900 : 700;
  const g = env(b, t, 0.002, 0.003, 0.07, gain * 0.5, 0.2);
  skin.connect(f).connect(g);
  skin.start(t, 0.1);
  skin.stop(t + 0.1);
}

/** Schedules one bar starting at `t`. `pass` counts loops: the very first opens more sparsely. */
export function scheduleBar(b: ThemeBus, bar: number, t: number, pass: number): void {
  const chord = CHORDS[bar]!;
  const full = bar >= 8;

  strings(b, chord[0]!, t, BAR, 0.16);
  strings(b, chord[0]! + 12, t, BAR, 0.07);
  for (const m of chord.slice(1)) strings(b, m, t, BAR, full ? 0.055 : 0.035);

  const arp = [chord[1]!, chord[2]!, chord[3]!, chord[2]! + 12, chord[3]!, chord[2]!, chord[1]! + 12, chord[3]!];
  arp.forEach((m, k) => pluck(b, m + 12, t + (k * BEAT) / 2, k === 0 ? 0.1 : 0.065));

  // Marching drums: two steps and a roll into the next bar.
  drum(b, t, 0.55);
  drum(b, t + BEAT * 2, 0.45);
  drum(b, t + BEAT * 1.5, 0.15, true);
  drum(b, t + BEAT * 3, 0.2, true);
  drum(b, t + BEAT * 3.5, 0.2, true);
  if (bar % 4 === 3) for (let k = 0; k < 4; k++) drum(b, t + BEAT * (3 + k / 4), 0.12 + k * 0.05, true);

  if (pass === 0 && bar < 2) return; // let the drums and lyre set the scene
  let at = t;
  for (const [midi, beats] of MELODY[bar]!) {
    const dur = beats * BEAT;
    if (midi) {
      horn(b, midi, at, dur, 0.12);
      if (full) horn(b, midi - 12, at, dur, 0.08);
    }
    at += dur;
  }
}

/** Reverb tail for a stone hall. */
export function hallImpulse(ctx: BaseAudioContext, seconds = 2.4): AudioBuffer {
  const n = Math.round(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
  }
  return buf;
}

export function themeBus(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer): ThemeBus {
  const reverb = ctx.createConvolver();
  reverb.buffer = hallImpulse(ctx);
  reverb.connect(out);
  return { ctx, dry: out, hall: reverb, noise };
}

export class Theme {
  private gain: GainNode;
  private bus: ThemeBus;
  private timer = 0;
  private bar = 0;
  private pass = 0;
  private next = 0;

  constructor(private ctx: AudioContext, out: AudioNode, noise: AudioBuffer) {
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(out);
    this.bus = themeBus(ctx, this.gain, noise);
  }

  start(): void {
    if (this.timer) return;
    this.bar = 0;
    this.pass = 0;
    this.next = this.ctx.currentTime + 0.15;
    this.gain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.gain.gain.setTargetAtTime(0.9, this.ctx.currentTime, 0.05);
    this.timer = window.setInterval(() => this.fill(), 150);
    this.fill();
  }

  /** Fades out; anything already scheduled finishes silently. */
  stop(): void {
    clearInterval(this.timer);
    this.timer = 0;
    this.gain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.35);
  }

  private fill(): void {
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (this.next < now) this.next = now + 0.05; // timers were throttled: pick up from here
    while (this.next < now + LOOKAHEAD_S) {
      scheduleBar(this.bus, this.bar, this.next, this.pass);
      this.next += BAR;
      this.bar = (this.bar + 1) % THEME_BARS;
      if (this.bar === 0) this.pass++;
    }
  }
}
