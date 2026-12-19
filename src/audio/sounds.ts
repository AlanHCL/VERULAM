// Every sound is synthesised from noise and oscillators: nothing to download, works offline,
// and nothing borrowed. Each recipe schedules its voices on `out` starting at time `t`.

export interface Synth {
  ctx: BaseAudioContext;
  out: AudioNode;
  noise: AudioBuffer;
  t: number;
}

interface Env {
  /** Start offset in seconds. */
  at?: number;
  dur: number;
  gain: number;
  attack?: number;
}

function envelope(s: Synth, e: Env): { node: GainNode; start: number; stop: number } {
  const start = s.t + (e.at ?? 0);
  const attack = e.attack ?? 0.002;
  const node = s.ctx.createGain();
  node.gain.setValueAtTime(0.0001, start);
  node.gain.exponentialRampToValueAtTime(e.gain, start + attack);
  node.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(attack + 0.005, e.dur));
  node.connect(s.out);
  return { node, start, stop: start + e.dur + 0.02 };
}

function hiss(s: Synth, o: Env & { type: BiquadFilterType; from: number; to?: number; q?: number }): void {
  const { node, start, stop } = envelope(s, o);
  const src = s.ctx.createBufferSource();
  src.buffer = s.noise;
  src.loop = true;
  const f = s.ctx.createBiquadFilter();
  f.type = o.type;
  f.Q.value = o.q ?? 0.8;
  f.frequency.setValueAtTime(o.from, start);
  f.frequency.exponentialRampToValueAtTime(o.to ?? o.from, start + o.dur);
  src.connect(f).connect(node);
  src.start(start, Math.random() * (s.noise.duration - 0.1));
  src.stop(stop);
}

function tone(s: Synth, o: Env & { wave: OscillatorType; from: number; to?: number }): void {
  const { node, start, stop } = envelope(s, o);
  const osc = s.ctx.createOscillator();
  osc.type = o.wave;
  osc.frequency.setValueAtTime(o.from, start);
  osc.frequency.exponentialRampToValueAtTime(o.to ?? o.from, start + o.dur);
  osc.connect(node);
  osc.start(start);
  osc.stop(stop);
}

function gunshot(s: Synth, weight: number, dur: number): void {
  hiss(s, { type: 'highpass', from: 1800, dur: 0.05, gain: 0.3 });
  hiss(s, { type: 'lowpass', from: 5200 / weight, to: 260, dur, gain: 0.7 });
  tone(s, { wave: 'triangle', from: 190 / weight, to: 42, dur: dur * 0.7, gain: 0.6 });
  hiss(s, { at: 0.07, type: 'bandpass', from: 700, to: 320, dur: dur * 2.2, gain: 0.09 }); // echo off the buildings
}

/** Roman war horn: a brassy swell that slides up into the note. */
function horn(s: Synth, at: number, f: number, dur: number, gain: number): void {
  tone(s, { at, wave: 'sawtooth', from: f * 0.94, to: f, attack: 0.07, dur, gain });
  tone(s, { at, wave: 'sawtooth', from: f * 0.95, to: f * 1.006, attack: 0.09, dur, gain: gain * 0.7 });
  tone(s, { at, wave: 'triangle', from: f * 1.9, to: f * 2, attack: 0.07, dur: dur * 0.8, gain: gain * 0.6 });
}

export const SOUNDS = {
  // ---- Interface ----
  select: (s) => tone(s, { wave: 'triangle', from: 520, to: 560, dur: 0.06, gain: 0.16 }),
  preview: (s) => tone(s, { wave: 'triangle', from: 380, to: 400, dur: 0.05, gain: 0.14 }),
  confirm: (s) => {
    tone(s, { wave: 'triangle', from: 440, dur: 0.07, gain: 0.18 });
    tone(s, { at: 0.06, wave: 'triangle', from: 660, dur: 0.1, gain: 0.18 });
  },
  deny: (s) => {
    tone(s, { wave: 'square', from: 150, to: 120, dur: 0.1, gain: 0.13 });
    tone(s, { at: 0.1, wave: 'square', from: 120, to: 100, dur: 0.12, gain: 0.13 });
  },

  // ---- Movement ----
  step: (s) => {
    hiss(s, { type: 'lowpass', from: 900 + Math.random() * 400, to: 220, dur: 0.07, gain: 0.6 });
  },
  hollowStep: (s) => {
    hiss(s, { type: 'bandpass', from: 1500 + Math.random() * 700, to: 900, q: 3, dur: 0.05, gain: 0.2 });
    tone(s, { wave: 'sine', from: 95, to: 55, dur: 0.09, gain: 0.25 });
    tone(s, { at: 0.02, wave: 'sine', from: 2600 + Math.random() * 900, dur: 0.06, gain: 0.03 }); // loose armour
  },

  // ---- Weapons ----
  rifle: (s) => gunshot(s, 1, 0.2),
  shotgun: (s) => gunshot(s, 1.7, 0.34),
  lmg: (s) => gunshot(s, 1.25, 0.15),
  smg: (s) => gunshot(s, 0.8, 0.1),
  pilum: (s) => {
    hiss(s, { type: 'bandpass', from: 500, to: 1900, q: 2.5, attack: 0.07, dur: 0.3, gain: 2 }); // heave and whoosh
    tone(s, { wave: 'sine', from: 150, to: 90, dur: 0.12, gain: 0.2 });
  },
  crossbow: (s) => {
    tone(s, { wave: 'sawtooth', from: 210, to: 120, dur: 0.22, gain: 0.35 }); // string
    tone(s, { wave: 'triangle', from: 96, to: 60, dur: 0.2, gain: 0.8 }); // stock
    hiss(s, { type: 'bandpass', from: 1700, q: 3, dur: 0.04, gain: 1.4 });
    hiss(s, { at: 0.03, type: 'bandpass', from: 3600, to: 1400, q: 4, dur: 0.2, gain: 0.6 });
  },
  gladius: (s) => {
    hiss(s, { type: 'bandpass', from: 1600, to: 4600, q: 3, attack: 0.03, dur: 0.13, gain: 1 });
    for (const [f, g] of [[2350, 0.16], [3710, 0.1], [5230, 0.06]] as const) {
      tone(s, { at: 0.08, wave: 'sine', from: f, to: f * 0.99, dur: 0.35, gain: g }); // blade ring
    }
  },
  explosion: (s) => {
    hiss(s, { type: 'lowpass', from: 3600, to: 70, dur: 1.1, gain: 0.8 });
    tone(s, { wave: 'sine', from: 110, to: 26, dur: 0.8, gain: 0.8 });
    for (let k = 0; k < 6; k++) {
      hiss(s, { at: 0.25 + Math.random() * 0.6, type: 'bandpass', from: 1200 + Math.random() * 2200, q: 5, dur: 0.05, gain: 0.16 }); // debris
    }
  },

  // ---- Results ----
  hit: (s) => {
    hiss(s, { type: 'bandpass', from: 1300, to: 350, dur: 0.1, gain: 0.5 });
    tone(s, { wave: 'sine', from: 170, to: 65, dur: 0.13, gain: 0.5 });
  },
  crit: (s) => {
    hiss(s, { type: 'bandpass', from: 2400, to: 300, dur: 0.16, gain: 0.65 });
    tone(s, { wave: 'sine', from: 210, to: 45, dur: 0.24, gain: 0.7 });
    tone(s, { wave: 'triangle', from: 1180, to: 1120, dur: 0.35, gain: 0.12 });
  },
  miss: (s) => hiss(s, { type: 'bandpass', from: 3800, to: 900, q: 7, dur: 0.2, gain: 1.4 }),
  downed: (s) => {
    tone(s, { wave: 'triangle', from: 330, to: 310, dur: 0.22, gain: 0.25 });
    tone(s, { at: 0.2, wave: 'triangle', from: 233, to: 208, dur: 0.5, gain: 0.28 });
    tone(s, { wave: 'sine', from: 80, to: 40, dur: 0.25, gain: 0.5 });
  },
  hollowDeath: (s) => {
    hiss(s, { type: 'bandpass', from: 1700, to: 240, q: 5, attack: 0.03, dur: 0.6, gain: 1.1 });
    tone(s, { wave: 'sawtooth', from: 190, to: 45, attack: 0.02, dur: 0.6, gain: 0.12 });
  },

  // ---- Support ----
  reload: (s) => {
    for (const [at, f] of [[0, 2100], [0.13, 1500], [0.24, 2700]] as const) {
      hiss(s, { at, type: 'bandpass', from: f, q: 5, dur: 0.035, gain: 1.8 });
    }
  },
  heal: (s) => {
    [523, 659, 784].forEach((f, k) => tone(s, { at: k * 0.08, wave: 'sine', from: f, dur: 0.3, attack: 0.01, gain: 0.15 }));
  },
  ready: (s) => {
    hiss(s, { type: 'bandpass', from: 1900, q: 5, dur: 0.035, gain: 1.2 });
    tone(s, { at: 0.05, wave: 'triangle', from: 294, dur: 0.16, gain: 0.16 });
  },

  // ---- Moments ----
  alert: (s) => {
    horn(s, 0, 147, 0.3, 0.16);
    horn(s, 0.26, 220, 0.8, 0.2);
  },
  playerTurn: (s) => {
    tone(s, { wave: 'triangle', from: 294, dur: 0.22, gain: 0.18 });
    tone(s, { at: 0.12, wave: 'triangle', from: 440, dur: 0.4, gain: 0.2 });
  },
  hollowTurn: (s) => {
    horn(s, 0, 98, 0.9, 0.2);
    tone(s, { wave: 'sine', from: 60, to: 42, dur: 0.35, gain: 0.5 }); // drum
    tone(s, { at: 0.35, wave: 'sine', from: 60, to: 42, dur: 0.35, gain: 0.5 });
  },
  victory: (s) => {
    [294, 370, 440, 587].forEach((f, k) => tone(s, { at: k * 0.16, wave: 'triangle', from: f, attack: 0.015, dur: 0.9, gain: 0.2 }));
  },
  defeat: (s) => {
    [294, 277, 220, 147].forEach((f, k) => tone(s, { at: k * 0.28, wave: 'triangle', from: f, to: f * 0.97, attack: 0.02, dur: 0.9, gain: 0.22 }));
  },
} satisfies Record<string, (s: Synth) => void>;

export type SoundName = keyof typeof SOUNDS;

export function noiseBuffer(ctx: BaseAudioContext, seconds = 2): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}
