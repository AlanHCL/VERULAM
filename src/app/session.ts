// Runs a mission: turns taps into previews and confirmed commands, feeds them to the
// core, plays the result, autosaves, and drives the enemy turn.
import { chooseCommand } from '../ai/ai';
import {
  ARCHETYPES,
  apply,
  canAct,
  computeReach,
  coverShields,
  getWeapon,
  GRENADE,
  grid,
  hasMedkit,
  hitChance,
  inZone,
  moveTargets,
  pathTo,
  targetsFor,
  unlimitedMedkits,
  validate,
  withEasy,
} from '../core';
import type { AbilityId, Command, GameState, HitBreakdown, MapGrid, Unit, Vec2 } from '../core';
import { Mixer } from '../audio/mixer';
import { attachGestures } from '../input/gestures';
import { ATTRIBUTION, loadMission, MISSIONS, newGame } from '../missions/missions';
import type { Mission } from '../missions/missions';
import type { Stage } from '../render/stage';
import { Hud } from '../ui/hud';
import type { ActionButton, Dialog, HudModel, Panel } from '../ui/hud';
import type { IconName } from '../ui/icons';
import type { TableKind, TableMode } from '../xr/table';
import { Director } from './director';
import { campaignScreen, debriefScreen, endingScreen, newCampaignScreen, promotionScreen, squadScreen } from './campaignScreens';
import { promote, settle, newCampaign, squadFor } from '../campaign/campaign';
import type { Debrief } from '../campaign/campaign';
import { isDistrict } from '../campaign/districts';
import { canInstall, install, watchInstall } from './install';
import { loadOptions, saveOptions } from './options';
import { dropGame, loadCampaign, loadGame, savedMapId, saveCampaign, saveGame } from './save';

/** What the player is lining up. Nothing here has happened yet: it takes a confirm to commit. */
type Mode =
  | { k: 'idle' }
  | { k: 'move'; path: Vec2[]; dash: boolean; note: string }
  | { k: 'target'; action: 'shoot' | 'suppress' | 'heal' | 'revive'; targets: string[]; i: number }
  | { k: 'grenade'; at: Vec2 | null }
  | { k: 'simple'; id: string; cmd: Command; title: string; sub: string; confirm: string };

const IDLE: Mode = { k: 'idle' };
/** A second tap sooner than this is treated as touch bounce, not as a confirmation. */
const CONFIRM_GAP_MS = 250;

const ABILITY: Record<AbilityId, { label: string; icon: IconName; sub: string }> = {
  steady: { label: 'Steady', icon: 'steady', sub: '+15 aim, +10 crit on the next shot. Costs 1 action.' },
  snapshot: { label: 'Snapshot', icon: 'snapshot', sub: 'Free. The next shot does not end the turn.' },
  suppress: { label: 'Suppress', icon: 'suppress', sub: 'Uses 2 ammo. Target gets -30 aim and is shot if it moves.' },
  revive: { label: 'Revive', icon: 'revive', sub: 'Gets a downed soldier back on their feet. Uses a medkit.' },
};

const HOW_TO = `<ul>
  <li>Tap a soldier, then a tile to preview a move. Tap it again, or Confirm, to go.</li>
  <li>Blue range costs one action, yellow costs both. Shooting ends the soldier’s turn.</li>
  <li>Shields show cover at the destination: half-filled is half cover, solid is full.</li>
  <li>Drag to pan, pinch or scroll to zoom, twist or press Q/E to rotate.</li>
  <li>On a small screen, the arrow above the buttons shrinks the controls. Twist two fingers to turn the view. Tap an enemy to shoot.</li>
</ul>`;

const CREDITS = `<ul>
  <li>Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, available under the Open Database Licence (ODbL). The mission maps made from it are under the same licence.</li>
  <li>Streets and buildings are real but simplified. The story and everyone in it are made up.</li>
  <li>Art, sound and music made for this game. 3D drawing by three.js (MIT licence).</li>
</ul>`;

const TAGLINE = 'The dead legion of Roman Verulamium has risen. Hold the line at St Albans.';

const OPTIONS_HELP = `<ul>
  <li><b>Easy mode</b>: everyone has double health, the Hollow too, and the medic never runs out of medkits. The practice skirmish is always easy.</li>
  <li><b>Explorer mode</b>: go to any district on the city map without taking the ones before it.</li>
</ul>`;

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export class Session {
  /** Null until the first mission has been loaded. */
  private mission: Mission | null = null;
  private state!: GameState;
  private director!: Director;
  private hud: Hud;
  private selected: string | null = null;
  private mode: Mode = IDLE;
  private modeAt = 0;
  private busy = false;
  private abort = false;
  private running: Promise<void> = Promise.resolve();
  private inDialog = true;
  private currentDialog: (() => Dialog) | null = null;
  private optionsBack: (() => Dialog) | null = null;
  private mixer = new Mixer();
  /** How this device can show table mode, if at all. */
  private tableKind: TableKind | null = null;
  private table: TableMode | null = null;
  private campaign = loadCampaign();
  private options = loadOptions();
  /** What the mission just won did for the squad. */
  private debrief: Debrief | null = null;
  /** Has anything happened in this mission yet? */
  private started = false;

  constructor(private stage: Stage, hudRoot: HTMLElement) {
    this.hud = new Hud(hudRoot, (act, arg) => this.onAct(act, arg));
    void this.boot();
    void this.findHeadset();
    watchInstall(() => {
      if (this.currentDialog) this.hud.dialog(this.currentDialog());
    });
    attachGestures(stage.canvas, {
      tap: (x, y) => this.onTap(x, y),
      pan: (...a) => stage.rig.pan(...a),
      zoom: (f) => stage.rig.zoom(f),
      rotate: (n) => this.rotate(n),
      hover: (x, y) => stage.overlay?.setHover(this.interactive ? stage.pickTile(x, y) : null),
      hoverEnd: () => stage.overlay?.setHover(null),
      cancel: () => this.setMode(IDLE),
    });
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  private get interactive(): boolean {
    return !!this.mission && !this.busy && !this.inDialog && this.state.phase === 'player';
  }

  private get unit(): Unit | null {
    return this.selected ? (this.state.units[this.selected] ?? null) : null;
  }

  private get squad(): Unit[] {
    return Object.values(this.state.units).filter((u) => u.faction === 'player');
  }

  private get map(): MapGrid {
    return this.mission!.map;
  }

  private get going(): boolean {
    return !!this.mission && this.started && this.state.phase !== 'ended';
  }

  // ---------- Headset ----------

  private async findHeadset(): Promise<void> {
    if (!navigator.xr) return;
    // Loaded ahead of the tap: going in has to start the moment the button is pressed.
    const { tableSupport } = await import('../xr/table');
    this.tableKind = await tableSupport();
    if (this.tableKind && this.currentDialog) this.hud.dialog(this.currentDialog());
  }

  private tableButton(): Dialog['buttons'] {
    return this.tableKind ? [{ act: 'table', label: 'Enter Table Mode' }] : [];
  }

  private async enterTable(): Promise<void> {
    if (!this.tableKind || this.table) return;
    const { TableMode } = await import('../xr/table');
    const table = new TableMode(
      this.stage,
      this.hud,
      {
        act: (act, arg) => this.onAct(act, arg),
        tap: (unit, tile) => this.pick(unit, tile),
        hover: (tile) => this.stage.overlay?.setHover(this.interactive ? tile : null),
        viewpoint: () => {
          const u = this.unit;
          return this.mission && u && u.life === 'ok' ? { id: u.id, pos: u.pos, busy: this.busy } : null;
        },
        recut: () => this.director?.refreshCutaway(),
      },
      this.tableKind,
    );
    this.table = table;
    try {
      await table.enter(() => (this.table = null));
    } catch (err) {
      console.warn('Table mode could not start', err);
      this.table = null;
      this.hud.announce('Table mode could not start. Check the headset’s permissions.');
    }
  }

  // ---------- Lifecycle ----------

  /** Picks up the saved mission, if there is one, then shows the title. */
  private async boot(): Promise<void> {
    const id = savedMapId();
    if (id) {
      this.openDialog(() => ({ front: true, hero: true, title: 'VERULAM', lead: 'Loading your mission…', buttons: [], foot: ATTRIBUTION }));
      try {
        const mission = await loadMission(id);
        const saved = loadGame(mission.map.id);
        if (saved) {
          this.load(mission, saved);
          this.started = true;
        }
      } catch (err) {
        console.warn('Could not resume the saved mission', err);
      }
    }
    if (this.mixer.enabled) this.titleScreen();
    else this.mainMenu();
  }

  private easyIn(mission: Mission): boolean {
    return this.options.easy || mission.easy === true;
  }

  private load(mission: Mission, saved: GameState): void {
    const s = withEasy(saved, this.easyIn(mission));
    this.mission = mission;
    this.state = s;
    this.stage.load(this.map, s);
    if (s.objective.kind !== 'eliminateAll') this.stage.overlay.setZone(this.map.zones[s.objective.zone] ?? []);
    this.director = new Director(this.stage, this.map, s, (t) => this.hud.announce(t), () => this.draw(), this.mixer);
    this.mode = IDLE;
    this.selected = null;
    const squad = this.squad.filter((u) => u.life === 'ok');
    const mid = squad.reduce((a, u) => ({ x: a.x + u.pos.x / squad.length, y: a.y + u.pos.y / squad.length }), { x: 0, y: 0 });
    this.selectNext();
    // Open on the squad, looking a little way into the map rather than off its edge.
    const inward = (v: number, size: number) => v + 0.5 + (size / 2 - v) * 0.28;
    this.stage.rig.focus(inward(mid.x, this.map.width), inward(mid.y, this.map.height), true);
  }

  /**
   * First thing on screen. Browsers stay silent until they are tapped, so this asks for
   * that tap, and the menu then opens with its music.
   */
  private titleScreen(): void {
    this.openDialog(() => ({
      front: true,
      hero: true,
      title: 'VERULAM',
      lead: TAGLINE,
      buttons: [{ act: 'mainMenu', label: 'Tap to begin', primary: true }],
      foot: ATTRIBUTION,
    }));
  }

  private mainMenu(): void {
    this.mixer.setTheme(true);
    this.openDialog(() => ({
      front: true,
      hero: true,
      title: 'VERULAM',
      lead: TAGLINE,
      buttons: [
        ...(this.going ? [{ act: 'resume', label: 'Continue mission', primary: true }] : []),
        { act: 'campaign', label: 'Campaign', primary: !this.going },
        { act: 'brief', arg: 'test-cordon', label: 'Practice skirmish' },
        ...this.tableButton(),
        ...(canInstall() ? [{ act: 'install', label: 'Install app' }] : []),
        { act: 'howTo', label: 'How to play' },
        { act: 'options', label: 'Options' },
        { act: 'credits', label: 'Credits' },
      ],
    }));
  }

  private campaignMap(): void {
    this.mixer.setTheme(true);
    this.openDialog(() => campaignScreen(this.campaign, this.going ? this.mission!.name : null, this.options.explorer));
  }

  /** Loading screen, which turns into the briefing once the map has arrived. */
  private async briefing(id: string): Promise<void> {
    const name = MISSIONS.find((m) => m.id === id)?.name ?? id;
    const back = { act: isDistrict(id) ? 'campaign' : 'mainMenu', label: 'Back' };
    const loading = (): Dialog => ({ front: true, title: name, lead: 'Loading the map…', buttons: [back], foot: ATTRIBUTION });
    this.openDialog(loading);
    let next: () => Dialog;
    try {
      const m = await loadMission(id);
      next = () => ({
        front: true,
        title: m.name,
        lead: 'St Albans, 2031',
        body: `<p class="brief">${m.brief}</p><p class="orders">${orders(m)}</p>${this.going ? '<p class="orders">This replaces the mission in progress.</p>' : ''}`,
        buttons: [{ act: 'deploy', arg: id, label: 'Deploy', primary: true }, back],
        foot: ATTRIBUTION,
      });
    } catch {
      next = () => ({
        front: true,
        title: name,
        lead: 'The map could not be loaded. Check your connection, then try again.',
        buttons: [{ act: 'brief', arg: id, label: 'Try again', primary: true }, back],
      });
    }
    if (this.currentDialog === loading) this.openDialog(next); // unless they have gone back
  }

  private openDialog(make: () => Dialog): void {
    this.inDialog = true;
    this.currentDialog = make;
    this.stage.clock.paused = true;
    const dialog = make();
    this.stage.covered = dialog.front === true;
    this.hud.dialog(dialog);
  }

  /** Reached from the main menu and the pause menu; Back returns to whichever it was. */
  private optionsScreen(): void {
    const from = this.currentDialog!;
    this.optionsBack = from;
    const onOff = (act: string, name: string, on: boolean) => ({ act, label: `${name}: ${on ? 'on' : 'off'}` });
    this.openDialog(() => ({
      front: from().front === true,
      title: 'Options',
      lead: 'Your choices are remembered.',
      body: OPTIONS_HELP,
      buttons: [
        onOff('sound', 'Sound', this.mixer.enabled),
        onOff('easy', 'Easy mode', this.options.easy),
        onOff('explorer', 'Explorer mode', this.options.explorer),
        { act: 'optionsBack', label: 'Back' },
      ],
    }));
  }

  /** Redraws the Options page after a choice, leaving the focus on the button pressed. */
  private chosen(act: string): void {
    this.mixer.play('confirm');
    if (this.currentDialog) this.hud.dialog(this.currentDialog(), act);
  }

  /** Easy mode takes effect at once, including on a mission already under way. */
  private toggleEasy(): void {
    this.options.easy = !this.options.easy;
    saveOptions(this.options);
    if (this.mission && this.state.phase !== 'ended') {
      this.state = withEasy(this.state, this.easyIn(this.mission));
      this.director.shown = structuredClone(this.state);
      saveGame(this.state);
      this.draw();
    }
    this.chosen('easy');
  }

  /** Explains why something can't be done. */
  private deny(text: string): void {
    this.mixer.play('deny');
    this.hud.announce(text);
  }

  private resume(): void {
    this.inDialog = false;
    this.currentDialog = null;
    this.stage.clock.paused = false;
    this.stage.covered = false;
    this.mixer.setTheme(false);
    this.hud.dialog(null);
    this.draw();
    // The browser may have been closed during the Hollow's turn.
    if (this.state.phase === 'enemy' && !this.busy) this.running = this.enemyTurn();
  }

  /** Starts a mission from the beginning: by default the current one. */
  private async restart(mission = this.mission!): Promise<void> {
    this.abort = true;
    this.stage.clock.skip = true;
    await this.running;
    this.abort = false;
    this.stage.clock.skip = false;
    this.debrief = null;
    this.load(mission, newGame(mission, freshSeed(), isDistrict(mission.id) ? squadFor(this.campaign) : undefined));
    this.started = false;
    saveGame(this.state);
    this.resume();
  }

  // ---------- Commands ----------

  private async step(cmd: Command): Promise<void> {
    const { state, events } = apply(this.map, this.state, cmd);
    this.state = state;
    this.started = true;
    if (state.phase === 'ended' && isDistrict(this.mission!.id)) {
      this.debrief = settle(this.campaign, this.mission!.id, state);
      this.campaign = this.debrief.campaign;
      saveCampaign(this.campaign);
    }
    saveGame(state); // before animating, so closing the tab mid-animation loses nothing
    await this.director.play(events, state);
  }

  private commit(cmd: Command): void {
    if (!this.interactive) return;
    const err = validate(this.map, this.state, cmd);
    if (err) {
      this.deny(err);
      return;
    }
    this.busy = true;
    this.mixer.play('confirm');
    this.setMode(IDLE);
    this.running = (async () => {
      await this.step(cmd);
      this.busy = false;
      if (this.abort) return;
      if (this.state.phase === 'ended') this.finish();
      else if (this.state.phase === 'enemy') await this.enemyTurn();
      else {
        const u = this.unit;
        if (u && canAct(this.state, u)) this.setMode(IDLE);
        else this.selectNext();
      }
    })();
  }

  private async enemyTurn(): Promise<void> {
    this.busy = true;
    this.setMode(IDLE);
    while (this.state.phase === 'enemy' && !this.abort) {
      const cmd = chooseCommand(this.map, this.state);
      const acting = cmd.type !== 'endTurn' && this.director.isVisible(cmd.unitId);
      if (acting) {
        const p = this.state.units[cmd.unitId]!.pos;
        this.stage.rig.nudge(p.x + 0.5, p.y + 0.5);
        await this.stage.clock.wait(220);
      }
      await this.step(cmd);
    }
    this.stage.clock.skip = false;
    this.busy = false;
    if (this.abort) return;
    if (this.state.phase === 'ended') this.finish();
    else {
      this.selected = null;
      this.selectNext();
    }
  }

  private finish(): void {
    const won = this.state.outcome === 'victory';
    const standing = this.squad.filter((u) => u.life === 'ok').length;
    const lost = this.squad.filter((u) => u.life === 'dead').length;
    this.inDialog = true;
    this.draw();
    if (won && this.debrief) {
      const { debrief, state, mission } = this;
      this.openDialog(() => debriefScreen(debrief, state, mission!.win));
      return;
    }
    const campaign = isDistrict(this.mission!.id);
    this.openDialog(() => ({
      title: won ? 'Ground held' : 'Ground lost',
      lead: won
        ? `${this.mission!.win} It took ${this.state.turn} turns. ${standing} of ${this.squad.length} still standing${lost ? `, ${lost} lost` : ''}.`
        : `${standing ? '' : 'Nobody is left standing. '}${this.mission!.lose}${campaign ? ' The squad you set out with can try again.' : ''}`,
      buttons: [
        { act: 'restart', label: won ? 'Play again' : 'Try again', primary: true },
        campaign ? { act: 'campaign', label: 'City map' } : { act: 'mainMenu', label: 'Main menu' },
      ],
    }));
  }

  // ---------- Selection and previews ----------

  private select(id: string, centre = false): void {
    const u = this.state.units[id];
    if (!u || u.faction !== 'player' || u.life !== 'ok') return;
    if (id !== this.selected) this.mixer.play('select');
    this.selected = id;
    if (centre) this.stage.rig.focus(u.pos.x + 0.5, u.pos.y + 0.5);
    else this.stage.rig.nudge(u.pos.x + 0.5, u.pos.y + 0.5);
    this.setMode(IDLE);
  }

  /** Next soldier who can still act, after the current one. */
  private selectNext(): void {
    const squad = this.squad;
    const from = squad.findIndex((u) => u.id === this.selected);
    for (let k = 1; k <= squad.length; k++) {
      const u = squad[(from + k + squad.length) % squad.length]!;
      if (canAct(this.state, u)) {
        this.select(u.id);
        return;
      }
    }
    if (!this.unit || this.unit.life !== 'ok') this.selected = squad.find((u) => u.life === 'ok')?.id ?? null;
    this.setMode(IDLE);
  }

  private setMode(m: Mode): void {
    this.mode = m;
    this.modeAt = performance.now();
    if (m.k !== 'idle') this.mixer.play('preview');
    const { overlay, rig } = this.stage;
    const u = this.unit;

    const ready = u && this.state.phase === 'player' && !this.busy && canAct(this.state, u);
    if (ready && (m.k === 'idle' || m.k === 'move')) {
      const { blue, yellow } = moveTargets(this.map, this.state, u);
      overlay.setRange(blue, yellow, u.pos);
    } else overlay.setRange([], [], null);

    const end = m.k === 'move' ? m.path[m.path.length - 1]! : null;
    overlay.setPreview(m.k === 'move' ? m.path : null, m.k === 'move' && m.dash, end && coverShields(this.map, this.state.terrain, end));
    overlay.setBlast(m.k === 'grenade' ? m.at : null, GRENADE.radius);
    this.director.setCursor(end ?? (m.k === 'grenade' ? m.at : null));
    if (m.k === 'target') {
      const t = this.state.units[m.targets[m.i]!]!;
      rig.nudge(t.pos.x + 0.5, t.pos.y + 0.5);
    }
    this.draw();
  }

  private pending(): Command | null {
    const u = this.unit;
    const m = this.mode;
    if (!u) return null;
    switch (m.k) {
      case 'idle':
        return null;
      case 'move':
        return { type: 'move', unitId: u.id, path: m.path };
      case 'grenade':
        return m.at && { type: 'grenade', unitId: u.id, target: m.at };
      case 'simple':
        return m.cmd;
      case 'target': {
        const targetId = m.targets[m.i]!;
        if (m.action === 'shoot' || m.action === 'heal') return { type: m.action, unitId: u.id, targetId };
        return { type: 'ability', unitId: u.id, ability: m.action, targetId };
      }
    }
  }

  private confirm(viaTap = false): void {
    if (viaTap && performance.now() - this.modeAt < CONFIRM_GAP_MS) return;
    const cmd = this.pending();
    if (cmd) this.commit(cmd);
  }

  private previewMove(p: Vec2): void {
    const u = this.unit;
    if (!u || !canAct(this.state, u)) {
      this.setMode(IDLE);
      return;
    }
    const reach = computeReach(this.map, this.state, u);
    const path = pathTo(this.map, reach, p);
    if (!path || path.length < 2 || validate(this.map, this.state, { type: 'move', unitId: u.id, path })) {
      if (!grid.samePos(p, u.pos)) this.deny(path ? 'That tile is taken' : 'Out of reach');
      this.setMode(IDLE);
      return;
    }
    const dash = reach.nodes.get(grid.toIndex(this.map, p.x, p.y))!.cost > reach.blue;
    // What could this soldier shoot at from there? Only count enemies already in view.
    const ghost = { ...u, pos: p };
    const s = { ...this.state, units: { ...this.state.units, [u.id]: ghost } };
    const shots = targetsFor(this.map, s, ghost).filter((t) => this.director.isVisible(t.target.id));
    const best = Math.max(0, ...shots.map((t) => t.hit.total));
    const note = dash
      ? 'Uses both actions'
      : shots.length
        ? `${shots.length} target${shots.length > 1 ? 's' : ''} from there, best ${best}%`
        : 'No targets from there';
    this.setMode({ k: 'move', path, dash, note });
  }

  private targetsOf(u: Unit, action: 'shoot' | 'suppress' | 'heal' | 'revive'): string[] {
    const all = Object.values(this.state.units);
    if (action === 'shoot') {
      return targetsFor(this.map, this.state, u)
        .filter((t) => this.director.isVisible(t.target.id))
        .sort((a, b) => b.hit.total - a.hit.total)
        .map((t) => t.target.id);
    }
    return all
      .filter((t) => {
        const cmd: Command =
          action === 'heal'
            ? { type: 'heal', unitId: u.id, targetId: t.id }
            : { type: 'ability', unitId: u.id, ability: action, targetId: t.id };
        return this.director.isVisible(t.id) && validate(this.map, this.state, cmd) === null;
      })
      .map((t) => t.id);
  }

  private startTargeting(action: 'shoot' | 'suppress' | 'heal' | 'revive', want?: string): void {
    const u = this.unit;
    if (!u) return;
    const targets = this.targetsOf(u, action);
    const i = want ? targets.indexOf(want) : 0;
    if (!targets.length || i < 0) this.deny(this.whyNot(u, action, want));
    else this.setMode({ k: 'target', action, targets, i });
  }

  private whyNot(u: Unit, action: string, want?: string): string {
    if (!canAct(this.state, u)) return `${u.name} has no actions left`;
    if (action === 'shoot') {
      if (u.ammo <= 0) return 'Out of ammo: reload first';
      return (want && validate(this.map, this.state, { type: 'shoot', unitId: u.id, targetId: want })) || 'No targets in sight';
    }
    if (action === 'suppress') {
      if (u.cooldowns.suppress) return 'Suppress is ready next turn';
      return u.ammo < 2 ? 'Needs 2 ammo: reload first' : 'No targets in sight';
    }
    if (!hasMedkit(this.state, u)) return 'No medkits left';
    return action === 'heal' ? 'Stand next to a wounded soldier' : 'Stand next to a downed soldier';
  }

  private chooseAction(id: string): void {
    const u = this.unit;
    if (!u || !this.interactive) return;
    // Pressing the same button again counts as the second tap.
    const m = this.mode;
    if ((m.k === 'target' && m.action === id) || (m.k === 'simple' && m.id === id) || (m.k === 'grenade' && id === 'grenade' && m.at)) {
      this.confirm(true);
      return;
    }
    switch (id) {
      case 'shoot':
      case 'suppress':
      case 'heal':
      case 'revive':
        this.startTargeting(id);
        return;
      case 'grenade':
        if (!canAct(this.state, u)) this.deny(`${u.name} has no actions left`);
        else if (u.grenades <= 0) this.deny('No grenades left');
        else this.setMode({ k: 'grenade', at: null });
        return;
    }
    const simple: Record<string, [Command, string, string, string]> = {
      overwatch: [{ type: 'overwatch', unitId: u.id }, 'Overwatch', 'Shoots at the first enemy to move in view. Ends the turn.', 'Set overwatch'],
      hunker: [{ type: 'hunker', unitId: u.id }, 'Hunker down', 'Doubles cover and adds 15 defence. Ends the turn.', 'Hunker down'],
      reload: [{ type: 'reload', unitId: u.id }, 'Reload', `Refills to ${getWeapon(u.weapon).clipSize}. Costs 1 action.`, 'Reload'],
      steady: [{ type: 'ability', unitId: u.id, ability: 'steady' }, 'Steady', ABILITY.steady.sub, 'Steady aim'],
      snapshot: [{ type: 'ability', unitId: u.id, ability: 'snapshot' }, 'Snapshot', ABILITY.snapshot.sub, 'Ready snapshot'],
    };
    const [cmd, title, sub, confirm] = simple[id]!;
    const err = validate(this.map, this.state, cmd);
    if (err) this.deny(canAct(this.state, u) ? err : `${u.name} has no actions left`);
    else this.setMode({ k: 'simple', id, cmd, title, sub, confirm });
  }

  // ---------- Input ----------

  private onTap(x: number, y: number): void {
    if (this.interactive) this.pick(this.stage.pickUnit(x, y), this.stage.pickTile(x, y));
  }

  /** The player has tapped this unit and/or tile, by touch, mouse or headset. */
  private pick(id: string | null, tile: Vec2 | null): void {
    if (!this.interactive) return;
    const m = this.mode;
    const hit = id ? this.state.units[id]! : null;

    if (m.k === 'grenade') {
      const at = hit?.pos ?? tile;
      if (!at) return;
      if (m.at && grid.samePos(m.at, at)) {
        this.confirm(true);
        return;
      }
      const err = validate(this.map, this.state, { type: 'grenade', unitId: this.selected!, target: at });
      if (err) this.deny(err);
      else this.setMode({ k: 'grenade', at });
      return;
    }
    // Tapping the previewed tile confirms, even if somebody's head overlaps it on screen.
    if (m.k === 'move' && tile && grid.samePos(m.path[m.path.length - 1]!, tile)) {
      this.confirm(true);
      return;
    }
    if (m.k === 'target' && hit) {
      const i = m.targets.indexOf(hit.id);
      if (i === m.i) {
        this.confirm(true);
        return;
      }
      if (i >= 0) {
        this.setMode({ ...m, i });
        return;
      }
    }
    if (hit?.faction === 'hollow') this.startTargeting('shoot', hit.id);
    else if (hit?.life === 'ok') this.select(hit.id);
    else if (hit) this.startTargeting('heal', hit.id);
    else if (m.k === 'target' || m.k === 'simple') this.setMode(IDLE);
    else if (tile) this.previewMove(tile);
    else this.setMode(IDLE);
  }

  private rotate(n: number): void {
    this.stage.rig.rotate(n);
    this.director.refreshCutaway();
  }

  private cycle(n: number): void {
    const m = this.mode;
    if (m.k === 'target') this.setMode({ ...m, i: (m.i + n + m.targets.length) % m.targets.length });
  }

  private onAct(act: string, arg: string): void {
    const { clock } = this.stage;
    switch (act) {
      case 'resume':
        this.resume();
        return;
      case 'restart':
        void this.restart();
        return;
      case 'menu':
        this.openDialog(() => ({
          title: 'Paused',
          lead: 'Your mission is saved after every action.',
          body: HOW_TO,
          buttons: [
            { act: 'resume', label: 'Back to the mission', primary: true },
            ...this.tableButton(),
            { act: 'restart', label: 'Restart mission' },
            { act: 'options', label: 'Options' },
            { act: 'mainMenu', label: 'Main menu' },
          ],
        }));
        return;
      case 'mainMenu':
        this.mainMenu();
        return;
      case 'table':
        void this.enterTable();
        return;
      case 'campaign':
        this.campaignMap();
        return;
      case 'squad':
        this.openDialog(() => squadScreen(this.campaign));
        return;
      case 'promote': {
        const [id, pick] = arg.split(':');
        const make = () => promotionScreen(this.campaign, id!, pick) ?? squadScreen(this.campaign);
        this.openDialog(make);
        return;
      }
      case 'takePerk': {
        const [id, perk] = arg.split(':');
        this.campaign = promote(this.campaign, id!, perk!);
        saveCampaign(this.campaign);
        this.mixer.play('confirm');
        this.openDialog(() => squadScreen(this.campaign));
        return;
      }
      case 'ending':
        this.mixer.setTheme(true);
        this.openDialog(() => endingScreen(this.campaign));
        return;
      case 'newCampaign':
        this.openDialog(newCampaignScreen);
        return;
      case 'wipeCampaign':
        this.campaign = newCampaign();
        saveCampaign(this.campaign);
        if (this.mission && isDistrict(this.mission.id)) {
          this.started = false; // the mission in progress belonged to the old campaign
          dropGame();
        }
        this.campaignMap();
        return;
      case 'install':
        void install().then((asked) => {
          if (asked) this.mainMenu();
          else {
            this.openDialog(() => ({
              front: true,
              title: 'Install app',
              lead: 'Open this page in Safari, tap Share, then “Add to Home Screen”. After that the game also works without a connection.',
              buttons: [{ act: 'mainMenu', label: 'Back', primary: true }],
            }));
          }
        });
        return;
      case 'brief':
        void this.briefing(arg);
        return;
      case 'deploy':
        void loadMission(arg).then((m) => this.restart(m));
        return;
      case 'credits':
        this.openDialog(() => ({
          front: true,
          title: 'Credits',
          lead: 'VERULAM: Hold the Line at St Albans',
          body: CREDITS,
          buttons: [{ act: 'mainMenu', label: 'Back', primary: true }],
        }));
        return;
      case 'howTo':
        this.openDialog(() => ({
          front: true,
          title: 'How to play',
          lead: 'Your mission is saved after every action.',
          body: HOW_TO,
          buttons: [{ act: 'mainMenu', label: 'Back', primary: true }],
        }));
        return;
      case 'options':
        this.optionsScreen();
        return;
      case 'optionsBack':
        if (this.optionsBack) this.openDialog(this.optionsBack);
        return;
      case 'sound':
        this.mixer.toggle();
        this.chosen('sound');
        return;
      case 'easy':
        this.toggleEasy();
        return;
      case 'explorer':
        this.options.explorer = !this.options.explorer;
        saveOptions(this.options);
        this.chosen('explorer');
        return;
      case 'speed':
        clock.speed = clock.speed >= 4 ? 1 : clock.speed * 2;
        this.draw();
        return;
      case 'skip':
        if (this.state.phase === 'enemy') clock.skip = true;
        return;
      case 'rotate':
        this.rotate(Number(arg));
        return;
    }
    if (!this.interactive) return;
    switch (act) {
      case 'select':
        this.select(arg, true);
        return;
      case 'action':
        this.chooseAction(arg);
        return;
      case 'cycle':
        this.cycle(Number(arg));
        return;
      case 'confirm':
        this.confirm();
        return;
      case 'cancel':
        this.setMode(IDLE);
        return;
      case 'endTurn': {
        if (this.mode.k === 'simple' && this.mode.id === 'endTurn') {
          this.confirm(true);
          return;
        }
        const left = this.squad.filter((u) => canAct(this.state, u)).length;
        if (left === 0) this.commit({ type: 'endTurn' });
        else {
          this.setMode({
            k: 'simple',
            id: 'endTurn',
            cmd: { type: 'endTurn' },
            title: 'End turn?',
            sub: `${left} soldier${left > 1 ? 's' : ''} can still act.`,
            confirm: 'End turn',
          });
        }
      }
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || this.inDialog) return;
    const key = e.key.toLowerCase();
    if (key === 'm') {
      this.mixer.toggle();
      this.hud.announce(this.mixer.enabled ? 'Sound on' : 'Sound off');
      return;
    }
    if (key === 'q' || key === 'e') this.rotate(key === 'q' ? -1 : 1);
    else if (key === 'escape' && this.interactive) this.setMode(IDLE);
    else if (key === 'enter' && this.interactive && this.mode.k !== 'idle') this.confirm();
    else if (key === 'tab' && this.interactive) this.mode.k === 'target' ? this.cycle(e.shiftKey ? -1 : 1) : this.selectNext();
    else if (/^[1-4]$/.test(key)) this.onAct('select', this.squad[Number(key) - 1]?.id ?? '');
    else return;
    e.preventDefault();
  }

  // ---------- Drawing ----------

  private draw(): void {
    if (!this.director) return; // the Director reports in while it is being constructed
    const s = this.busy ? this.director.shown : this.state;
    const m = this.mode;
    const u = this.unit;

    for (const [id, view] of this.stage.units) {
      const su = s.units[id]!;
      const aiming = m.k === 'target' && (m.action === 'shoot' || m.action === 'suppress') && m.targets.includes(id);
      view.setLabel(su, aiming && u ? hitChance(this.map, this.state, u, su).total : null, m.k === 'target' && m.targets[m.i] === id);
      view.selected = id === this.selected && s.phase === 'player';
    }

    const model: HudModel = {
      turn: s.turn,
      objective: this.objective(s),
      concealed: s.squadConcealed,
      enemyTurn: s.phase === 'enemy',
      busy: this.busy,
      speed: this.stage.clock.speed,
      cards: Object.values(s.units)
        .filter((c) => c.faction === 'player')
        .map((c) => ({
          id: c.id,
          name: c.name,
          role: ARCHETYPES[c.archetype].label,
          rank: c.rank,
          hp: c.hp,
          maxHp: c.maxHp,
          ap: c.ap,
          ammo: c.ammo,
          clip: getWeapon(c.weapon).clipSize,
          state: c.life === 'ok' ? (c.ap > 0 && !c.turnEnded ? 'ready' : 'spent') : c.life,
          note: c.life === 'dead' ? 'Lost' : c.bleedOut === null ? 'Stable' : `Down: ${c.bleedOut}`,
          selected: c.id === this.selected,
        })),
      actions: u ? this.actions(u) : [],
      panel: this.busy ? null : this.panel(),
      allDone: !this.squad.some((c) => canAct(this.state, c)),
    };
    this.hud.render(model);
  }

  private objective(s: GameState): string {
    const o = s.objective;
    const left = (n: number) => `${n} turn${n === 1 ? '' : 's'} left`;
    const units = Object.values(s.units).filter((u) => u.life === 'ok');
    if (o.kind === 'eliminateAll') {
      // Count only what the squad knows about: kills, not how many are left out there.
      const down = Object.values(s.units).filter((x) => x.faction === 'hollow' && x.life === 'dead').length;
      return `Clear the Hollow · ${down} down`;
    }
    const inside = (u: Unit) => inZone(this.map.zones[o.zone], u.pos);
    const goal = this.mission!.goal ?? this.mission!.name;
    if (o.kind === 'defend') {
      const held = units.some((u) => u.faction === 'player' && inside(u));
      return `${held ? goal : 'Nobody is holding it. Get back there'} · ${left(Math.max(0, o.turns - s.turn + 1))}`;
    }
    const squad = units.filter((u) => u.faction === 'player');
    return `${goal} · ${squad.filter(inside).length} of ${squad.length} there${o.turnLimit ? ` · ${left(Math.max(0, o.turnLimit - s.turn + 1))}` : ''}`;
  }

  private actions(u: Unit): ActionButton[] {
    const ok = (cmd: Command) => validate(this.map, this.state, cmd) === null;
    const m = this.mode;
    const active = m.k === 'target' ? m.action : m.k === 'simple' ? m.id : m.k === 'grenade' ? 'grenade' : '';
    const has = (a: 'shoot' | 'suppress' | 'heal' | 'revive') => !this.busy && canAct(this.state, u) && this.targetsOf(u, a).length > 0;
    const out: ActionButton[] = [
      { id: 'shoot', label: 'Shoot', icon: 'shoot', enabled: has('shoot'), active: false },
      { id: 'overwatch', label: 'Watch', icon: 'overwatch', enabled: ok({ type: 'overwatch', unitId: u.id }), active: false },
      { id: 'hunker', label: 'Hunker', icon: 'hunker', enabled: ok({ type: 'hunker', unitId: u.id }), active: false },
      { id: 'reload', label: 'Reload', icon: 'reload', enabled: ok({ type: 'reload', unitId: u.id }), active: false },
    ];
    if (ARCHETYPES[u.archetype].grenades > 0) {
      out.push({ id: 'grenade', label: 'Grenade', icon: 'grenade', enabled: canAct(this.state, u) && u.grenades > 0, active: false, badge: `${u.grenades}` });
    }
    if (ARCHETYPES[u.archetype].medkits > 0) {
      out.push({ id: 'heal', label: 'Heal', icon: 'heal', enabled: has('heal'), active: false, badge: unlimitedMedkits(this.state, u) ? '∞' : `${u.medkits}` });
    }
    for (const a of u.abilities) {
      const enabled = a === 'suppress' || a === 'revive' ? has(a) : ok({ type: 'ability', unitId: u.id, ability: a });
      const cd = u.cooldowns[a];
      out.push({ id: a, label: ABILITY[a].label, icon: ABILITY[a].icon, enabled, active: false, ...(cd ? { badge: `${cd}` } : {}) });
    }
    return out.map((b) => ({ ...b, active: b.id === active }));
  }

  private panel(): Panel | null {
    const m = this.mode;
    const u = this.unit;
    if (!u) return null;
    switch (m.k) {
      case 'idle':
        return null;
      case 'move':
        return { title: m.dash ? 'Dash' : 'Move', sub: m.note, confirm: m.dash ? 'Dash here' : 'Move here', canConfirm: true };
      case 'simple':
        return { title: m.title, sub: m.sub, confirm: m.confirm, canConfirm: true };
      case 'grenade':
        return {
          title: 'Grenade',
          sub: m.at ? '3–4 damage to everyone in the blast. Destroys cover.' : 'Tap a tile in view, up to 10 tiles away.',
          confirm: 'Throw',
          canConfirm: !!m.at,
        };
      case 'target': {
        const t = this.state.units[m.targets[m.i]!]!;
        const cycle = m.targets.length > 1;
        if (m.action === 'heal' || m.action === 'revive') {
          const sub = m.action === 'revive' ? ABILITY.revive.sub : t.life === 'downed' ? 'Stops the bleeding. Uses a medkit.' : 'Restores up to 4 health. Uses a medkit.';
          return { title: t.name, sub, cycle, confirm: m.action === 'revive' ? 'Revive' : t.life === 'downed' ? 'Stabilise' : 'Heal', canConfirm: true };
        }
        const h = hitChance(this.map, this.state, u, t);
        const title = ARCHETYPES[t.archetype].label;
        if (m.action === 'suppress') return { title: `Suppress ${title}`, sub: ABILITY.suppress.sub, cycle, confirm: 'Suppress', canConfirm: true };
        const [lo, hi] = getWeapon(u.weapon).damage;
        const dmg = (n: number) => Math.max(1, n - t.armour);
        return {
          title,
          sub: `${dmg(lo)}–${dmg(hi)} damage · ${h.crit}% crit · ${t.hp}/${t.maxHp} HP`,
          figure: `${h.total}%`,
          rows: breakdown(h),
          cycle,
          confirm: 'Fire',
          canConfirm: true,
        };
      }
    }
  }
}

/** What has to be done to win, spelled out for the briefing. */
function orders(m: Mission): string {
  const o = m.objective;
  switch (o.kind) {
    case 'eliminateAll':
      return `Orders: clear every last one of the Hollow${o.turnLimit ? ` within ${o.turnLimit} turns` : ''}.`;
    case 'defend':
      return `Orders: hold the marked ground for ${o.turns} turns. If the Hollow stand on it at the end of their turn and none of your squad do, it is lost.`;
    case 'reachEvac':
      return `Orders: get everyone who can still walk to the marked ground${o.turnLimit ? ` within ${o.turnLimit} turns` : ''}. You do not have to fight them all.`;
  }
}

function breakdown(h: HitBreakdown): [string, string][] {
  const rows: [string, string][] = [['Aim', `${h.aim}`]];
  rows.push(h.flanked ? ['Flanked', 'no cover'] : [h.coverLevel === 2 ? 'Full cover' : 'Half cover', signed(h.cover)]);
  const rest: [string, number][] = [
    ['Range', h.range],
    ['High ground', h.height],
    ['Defence', h.defence],
    ['Pinned', h.suppression],
    ['Steady', h.ability],
  ];
  for (const [k, v] of rest) if (v !== 0) rows.push([k, signed(v)]);
  return rows;
}

function freshSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! | 0;
}
