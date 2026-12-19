// Plays sounds, remembers the on/off choice, and copes with browser autoplay rules:
// audio can only start from a tap or key press, so the context is created on the first one.
import { noiseBuffer, SOUNDS } from './sounds';
import type { SoundName } from './sounds';
import { Theme } from './theme';

const KEY = 'verulam.sound';
const VOLUME = 0.6;
const AMBIENCE = 0.035;
/** Don't stack the same sound closer together than this. */
const MIN_GAP_S = 0.03;

export class Mixer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private theme: Theme | null = null;
  private wantTheme = false;
  private last = new Map<SoundName, number>();
  private on = true;

  constructor() {
    try {
      this.on = localStorage.getItem(KEY) !== 'off';
    } catch {
      // Storage blocked: default to on.
    }
    // pointerup counts as user activation on touch screens; pointerdown does not.
    for (const type of ['pointerup', 'click', 'keydown']) {
      window.addEventListener(type, () => this.unlock(), { capture: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.ctx?.suspend();
      else if (this.on) void this.ctx?.resume();
    });
  }

  /** Music is for the main menu; it fades out when play starts. */
  setTheme(on: boolean): void {
    this.wantTheme = on;
    if (on) this.theme?.start();
    else this.theme?.stop();
  }

  get enabled(): boolean {
    return this.on;
  }

  toggle(): void {
    this.on = !this.on;
    try {
      localStorage.setItem(KEY, this.on ? 'on' : 'off');
    } catch {
      // Not remembered, still applies now.
    }
    if (this.on) this.unlock();
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.on ? VOLUME : 0, this.ctx.currentTime, 0.02);
  }

  private unlock(): void {
    if (!this.on) return;
    if (!this.ctx) {
      if (typeof AudioContext === 'undefined') return;
      this.ctx = new AudioContext();
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.002;
      limiter.connect(this.ctx.destination);
      this.master = this.ctx.createGain();
      this.master.gain.value = VOLUME;
      this.master.connect(limiter);
      this.noise = noiseBuffer(this.ctx);
      this.startAmbience(this.ctx, this.master);
      this.theme = new Theme(this.ctx, this.master, this.noise);
      if (this.wantTheme) this.theme.start();
    }
    if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume();
  }

  /** Low wind over the empty city. */
  private startAmbience(ctx: AudioContext, out: AudioNode): void {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 7);
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 340;
    const g = ctx.createGain();
    g.gain.value = AMBIENCE;
    const gust = ctx.createOscillator();
    gust.frequency.value = 0.09;
    const depth = ctx.createGain();
    depth.gain.value = 160;
    gust.connect(depth).connect(f.frequency);
    src.connect(f).connect(g).connect(out);
    src.start();
    gust.start();
  }

  /** `pan` runs from -1 (left of the screen) to 1 (right). */
  play(name: SoundName, pan = 0): void {
    const { ctx, master, noise } = this;
    if (!this.on || !ctx || !master || !noise || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (t - (this.last.get(name) ?? -1) < MIN_GAP_S) return;
    this.last.set(name, t);
    const out = ctx.createStereoPanner();
    out.pan.value = Math.max(-0.7, Math.min(0.7, pan));
    out.connect(master);
    SOUNDS[name]({ ctx, out, noise, t });
    // Sources stop themselves; release the panner once the longest recipe has finished.
    window.setTimeout(() => out.disconnect(), 3000);
  }
}
