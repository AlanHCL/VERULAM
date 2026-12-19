// Animation time: tweens run on the render loop, so speed-up and skip affect everything at once.
interface Tween {
  t: number;
  dur: number;
  fn: (k: number) => void;
  done: () => void;
}

export class Clock {
  speed = 1;
  /** Freezes animation while a menu is open. Skipping still works. */
  paused = false;
  private skipping = false;
  private tweens = new Set<Tween>();

  get skip(): boolean {
    return this.skipping;
  }
  set skip(v: boolean) {
    this.skipping = v;
    if (v) this.update(Infinity);
  }

  /** Calls fn with 0→1 over `ms`. Resolves when finished (immediately when skipping). */
  tween(ms: number, fn: (k: number) => void): Promise<void> {
    if (this.skipping || ms <= 0) {
      fn(1);
      return Promise.resolve();
    }
    fn(0);
    return new Promise((done) => this.tweens.add({ t: 0, dur: ms / 1000, fn, done }));
  }

  wait(ms: number): Promise<void> {
    return this.tween(ms, () => {});
  }

  update(dt: number): void {
    if (this.paused && dt !== Infinity) return;
    for (const tw of [...this.tweens]) {
      tw.t += dt * this.speed;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(k);
      if (k >= 1) {
        this.tweens.delete(tw);
        tw.done();
      }
    }
  }
}
