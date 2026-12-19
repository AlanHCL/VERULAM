// Plays core GameEvents as animation. Keeps `shown`, a copy of the state as the player
// currently sees it, which catches up with the real state event by event.
import { canSeePos, getWeapon, visibleEnemies, visibleTiles } from '../core';
import type { GameEvent, GameState, MapGrid, Unit, Vec2 } from '../core';
import { groundY } from '../render/terrain';
import type { Stage } from '../render/stage';

const STEP_MS = 125;

function buzz(pattern: number | number[]): void {
  navigator.vibrate?.(pattern);
}

export class Director {
  shown: GameState;
  private visible = new Set<string>();
  /** Extra tile to keep in view past buildings (the move preview). */
  private cursor: Vec2 | null = null;

  constructor(
    private stage: Stage,
    private map: MapGrid,
    state: GameState,
    private announce: (text: string) => void,
    private onShown: () => void,
  ) {
    this.shown = structuredClone(state);
    this.refreshVision();
  }

  isVisible(id: string): boolean {
    return this.visible.has(id);
  }

  setCursor(p: Vec2 | null): void {
    this.cursor = p;
    this.refreshCutaway();
  }

  refreshCutaway(): void {
    const pts: Vec2[] = [];
    for (const u of Object.values(this.shown.units)) if (u.life !== 'dead' && this.visible.has(u.id)) pts.push(u.pos);
    if (this.cursor) pts.push(this.cursor);
    this.stage.terrain.setFocus(pts, this.stage.rig.toCamera, this.stage.rig.slope);
  }

  private refreshVision(): void {
    const s = this.shown;
    const squadUp = Object.values(s.units).some((u) => u.faction === 'player' && u.life === 'ok');
    if (squadUp) {
      const vis = visibleTiles(this.map, s, 'player');
      vis.forEach((v, i) => {
        if (v) s.explored[i] = 1;
      });
      this.stage.terrain.fog.set(vis, s.explored);
      this.visible = new Set(visibleEnemies(this.map, s, 'player').map((u) => u.id));
    }
    for (const u of Object.values(s.units)) {
      if (u.faction === 'player') this.visible.add(u.id);
      const v = this.stage.units.get(u.id);
      if (v) v.group.visible = this.visible.has(u.id);
    }
    this.refreshCutaway();
  }

  private squadSees(p: Vec2): boolean {
    return Object.values(this.shown.units).some(
      (u) => u.faction === 'player' && u.life === 'ok' && canSeePos(this.map, this.shown.terrain, u.pos, p, u.sight),
    );
  }

  async play(events: GameEvent[], after: GameState): Promise<void> {
    for (const e of events) await this.one(e, after);
    this.shown = structuredClone(after);
    for (const u of Object.values(after.units)) {
      if (u.life === 'dead') this.removeView(u.id);
      else this.stage.placeUnit(u.id, u.pos);
    }
    this.refreshVision();
    this.onShown();
  }

  private removeView(id: string): void {
    const v = this.stage.units.get(id);
    if (!v) return;
    this.stage.board.remove(v.group);
    v.dispose();
    this.stage.units.delete(id);
  }

  private async one(e: GameEvent, after: GameState): Promise<void> {
    const { stage, shown } = this;
    const { clock } = stage;
    const unit = 'unitId' in e ? shown.units[e.unitId] : undefined;
    const view = unit ? stage.units.get(unit.id) : undefined;

    switch (e.type) {
      case 'moved':
        if (unit) await this.walk(unit, e.path, e.free === true);
        return;

      case 'shot': {
        const target = shown.units[e.targetId]!;
        const tv = stage.units.get(target.id);
        if (!unit || !view || !tv) return;
        const w = getWeapon(unit.weapon);
        const dx = target.pos.x - unit.pos.x;
        const dz = target.pos.y - unit.pos.y;
        view.face(dx, dz);
        stage.rig.nudge((unit.pos.x + target.pos.x) / 2 + 0.5, (unit.pos.y + target.pos.y) / 2 + 0.5);
        if (e.reaction) void stage.popup(unit.id, 'REACTION', '#ffd46b');
        await clock.wait(e.reaction ? 380 : 260);
        if (w.melee) {
          await clock.tween(130, (k) => view.lunge(k * 0.5));
          void clock.tween(200, (k) => view.lunge((1 - k) * 0.5));
        } else {
          unit.ammo = Math.max(0, unit.ammo - 1);
          const color = unit.faction === 'player' ? 0xffe9a8 : 0x8ff5d4;
          void clock.tween(180, (k) => view.lunge(-0.09 * Math.sin(k * Math.PI)));
          for (let k = 0; k < (unit.weapon === 'lmg' || unit.weapon === 'smg' ? 3 : 1); k++) {
            const shot = stage.tracer(unit.id, target.id, e.result === 'miss', color);
            if (k === 0 && unit.weapon !== 'lmg' && unit.weapon !== 'smg') await shot;
            else await clock.wait(70);
          }
        }
        if (e.result === 'miss') {
          void stage.popup(target.id, 'MISS', '#cfd4d6');
          await clock.wait(380);
        } else {
          buzz(e.result === 'crit' ? [40, 40, 90] : 45);
          if (e.result === 'crit') void stage.popup(target.id, 'CRITICAL', '#ffd46b');
        }
        this.onShown();
        return;
      }

      case 'explosion':
        if (!unit) return;
        unit.grenades = Math.max(0, unit.grenades - 1);
        view?.face(e.at.x - unit.pos.x, e.at.y - unit.pos.y);
        stage.rig.nudge(e.at.x + 0.5, e.at.y + 0.5);
        await stage.lob(unit.id, e.at);
        buzz([80, 30, 60]);
        shown.terrain = structuredClone(after.terrain);
        stage.terrain.setTerrain(shown.terrain);
        await stage.explosion(e.at, e.radius);
        return;

      case 'damaged':
        if (!unit || !view) return;
        unit.hp = e.hp;
        void stage.popup(unit.id, `-${e.amount}`, '#ff8f75');
        this.onShown();
        await clock.tween(260, (k) => view.flash((1 - k) * 0.9));
        return;

      case 'downed':
        if (!unit || !view) return;
        unit.life = 'downed';
        unit.bleedOut = 3;
        buzz([120, 60, 120]);
        this.announce(`${unit.name} is down. 3 turns to stabilise.`);
        this.onShown();
        await clock.tween(420, (k) => (view.fallen = k * k));
        this.refreshVision();
        return;

      case 'killed':
      case 'bledOut':
        if (!unit || !view) return;
        if (unit.faction === 'player') this.announce(`${unit.name} has been lost.`);
        unit.life = 'dead';
        if (view.group.visible) {
          const from = view.fallen;
          await clock.tween(340, (k) => (view.fallen = from + (1 - from) * k * k));
          await clock.tween(300, (k) => view.fade(1 - k));
        }
        this.removeView(unit.id);
        this.refreshVision();
        this.onShown();
        return;

      case 'stabilised':
        if (!unit) return;
        unit.bleedOut = null;
        void stage.popup(unit.id, 'STABLE', '#a6e3b0');
        this.onShown();
        await clock.wait(300);
        return;

      case 'revived':
        if (!unit || !view) return;
        unit.life = 'ok';
        unit.hp = e.hp;
        await clock.tween(420, (k) => (view.fallen = 1 - k));
        void stage.popup(unit.id, 'BACK UP', '#a6e3b0');
        this.onShown();
        return;

      case 'healed':
        if (!unit) return;
        unit.hp = e.hp;
        void stage.popup(unit.id, `+${e.amount}`, '#a6e3b0');
        this.onShown();
        await clock.wait(300);
        return;

      case 'reloaded':
        if (!unit) return;
        unit.ammo = getWeapon(unit.weapon).clipSize;
        void stage.popup(unit.id, 'RELOAD', '#ece6d8');
        await clock.wait(view?.group.visible ? 260 : 0);
        return;

      case 'statusChanged': {
        if (!unit) return;
        const before = unit.statuses.length;
        unit.statuses = e.statuses;
        this.onShown();
        // Let the player notice an enemy taking up overwatch or hunkering.
        if (unit.faction === 'hollow' && e.statuses.length > before && view?.group.visible) {
          stage.rig.nudge(unit.pos.x + 0.5, unit.pos.y + 0.5);
          await clock.wait(420);
        }
        return;
      }

      case 'abilityUsed': {
        const target = e.targetId ? shown.units[e.targetId] : undefined;
        if (e.ability !== 'suppress' || !unit || !view || !target || !stage.units.has(target.id)) return;
        view.face(target.pos.x - unit.pos.x, target.pos.y - unit.pos.y);
        stage.rig.nudge(target.pos.x + 0.5, target.pos.y + 0.5);
        const color = unit.faction === 'player' ? 0xffe9a8 : 0x8ff5d4;
        for (let k = 0; k < 6; k++) {
          void stage.tracer(unit.id, target.id, true, color);
          await clock.wait(80);
        }
        return;
      }

      case 'podActivated': {
        const seen = e.unitIds.filter((id) => this.visible.has(id));
        for (const id of e.unitIds) void stage.popup(id, '!', '#ff8f75');
        if (seen.length) {
          const p = shown.units[seen[0]!]!.pos;
          stage.rig.focus(p.x + 0.5, p.y + 0.5);
          this.announce('The Hollow have seen you');
          await clock.wait(650);
        }
        return;
      }

      case 'concealmentBroken':
        shown.squadConcealed = false;
        this.onShown();
        return;

      case 'phaseChanged':
        shown.phase = e.phase;
        shown.turn = e.turn;
        this.onShown();
        this.announce(e.phase === 'enemy' ? 'Hollow turn' : `Turn ${e.turn}`);
        await clock.wait(500);
        return;

      case 'missionEnded':
        await clock.wait(500);
        return;
    }
  }

  private async walk(u: Unit, path: Vec2[], scramble: boolean): Promise<void> {
    const { stage, map } = this;
    const view = stage.units.get(u.id);
    if (!view) return;
    const mine = u.faction === 'player';
    let followed = false;
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1]!;
      const b = path[k]!;
      const seen = mine || this.squadSees(a) || this.squadSees(b);
      u.pos = { ...b };
      if (!seen || stage.clock.skip) {
        stage.placeUnit(u.id, b);
        if (!mine) {
          view.group.visible = seen;
          if (seen) this.visible.add(u.id);
          else this.visible.delete(u.id);
        }
        continue;
      }
      view.group.visible = true;
      this.visible.add(u.id);
      if (!followed) {
        const end = mine ? path[path.length - 1]! : b;
        stage.rig.nudge(end.x + 0.5, end.y + 0.5);
        followed = true;
      } else if (!mine && k % 3 === 0) {
        stage.rig.nudge(b.x + 0.5, b.y + 0.5);
      }
      view.face(b.x - a.x, b.y - a.y);
      view.walking = true;
      const y0 = groundY(map, a.x, a.y);
      const y1 = groundY(map, b.x, b.y);
      const vault = this.hop(a, b) ? 0.45 : 0;
      const diag = a.x !== b.x && a.y !== b.y;
      await stage.clock.tween((diag ? STEP_MS * 1.4 : STEP_MS) * (scramble ? 0.8 : 1) * (vault ? 1.6 : 1), (t) => {
        view.group.position.set(
          a.x + (b.x - a.x) * t + 0.5,
          y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * vault,
          a.y + (b.y - a.y) * t + 0.5,
        );
      });
      if (mine) this.refreshVision();
      else this.refreshCutaway();
    }
    view.walking = false;
    this.refreshVision();
  }

  /** Does the step vault a low wall or climb? */
  private hop(a: Vec2, b: Vec2): boolean {
    const w = this.map.width;
    const t = this.shown.terrain;
    if (groundY(this.map, a.x, a.y) !== groundY(this.map, b.x, b.y)) return true;
    if (a.x === b.x) return t.edgeN[Math.max(a.y, b.y) * w + a.x]! > 0;
    if (a.y === b.y) return t.edgeW[a.y * w + Math.max(a.x, b.x)]! > 0;
    return false;
  }
}
