// DOM heads-up display. Stateless: the session hands it a view model, it draws, and it
// reports taps back as (action, argument) pairs taken from data-act / data-arg.
import { ICONS } from './icons';
import type { IconName } from './icons';
import { cityMapHtml } from './cityMap';
import type { MapNode } from './cityMap';
import { titleArt } from './titleArt';

export interface UnitCard {
  id: string;
  name: string;
  role: string;
  /** Promotions, shown as stars. */
  rank: number;
  hp: number;
  maxHp: number;
  ap: number;
  ammo: number;
  clip: number;
  state: 'ready' | 'spent' | 'downed' | 'dead';
  note: string;
  selected: boolean;
}

export interface ActionButton {
  id: string;
  label: string;
  icon: IconName;
  enabled: boolean;
  active: boolean;
  badge?: string;
}

export interface Panel {
  title: string;
  /** Big figure, e.g. hit chance. */
  figure?: string;
  sub?: string;
  rows?: [label: string, value: string][];
  cycle?: boolean;
  confirm: string;
  canConfirm: boolean;
}

export interface HudModel {
  turn: number;
  objective: string;
  concealed: boolean;
  enemyTurn: boolean;
  busy: boolean;
  speed: number;
  cards: UnitCard[];
  actions: ActionButton[];
  panel: Panel | null;
  allDone: boolean;
}

export interface Dialog {
  /** Shown over the title picture: hides the rest of the interface. */
  front?: boolean;
  /** Title in the largest size. */
  hero?: boolean;
  title: string;
  lead: string;
  body?: string;
  /** The city map, with a marker for each district. */
  map?: MapNode[];
  buttons: { act: string; arg?: string; label: string; primary?: boolean }[];
  /** Small print under the buttons. */
  foot?: string;
}

/** A second place that shows the same thing: the panel in the headset. */
export interface HudMirror {
  render(m: HudModel): void;
  dialog(d: Dialog | null): void;
  announce(text: string): void;
}

const MINI_KEY = 'verulam.controls';

export class Hud {
  private mirror: HudMirror | null = null;
  private lastModel: HudModel | null = null;
  private lastDialog: Dialog | null = null;
  private parts: Record<'top' | 'panel' | 'cards' | 'actions' | 'side' | 'dialog', HTMLElement>;
  private html = new Map<HTMLElement, string>();
  private banner: HTMLElement;
  private bannerTimer = 0;
  private art: HTMLElement;
  private fold: HTMLButtonElement;

  constructor(private root: HTMLElement, private dispatch: (act: string, arg: string) => void) {
    root.innerHTML = `
      <header class="top"></header>
      <nav class="side"></nav>
      <div class="banner" role="status" aria-live="polite"></div>
      <div class="dock">
        <section class="panel"></section>
        <div class="row">
          <button class="icon fold"></button>
          <section class="cards"></section>
          <section class="actions"></section>
        </div>
      </div>
      <div class="art"></div>
      <div class="dialog"></div>`;
    const q = (s: string) => root.querySelector<HTMLElement>(s)!;
    this.parts = {
      top: q('.top'),
      side: q('.side'),
      panel: q('.panel'),
      cards: q('.cards'),
      actions: q('.actions'),
      dialog: q('.dialog'),
    };
    this.banner = q('.banner');
    this.art = q('.art');
    this.fold = q('.fold') as HTMLButtonElement;
    let mini = false;
    try {
      mini = localStorage.getItem(MINI_KEY) === 'mini';
    } catch {
      // Storage blocked: start with the full controls.
    }
    this.setMini(mini);
    this.fold.addEventListener('click', () => {
      const next = !root.classList.contains('mini');
      this.setMini(next);
      try {
        localStorage.setItem(MINI_KEY, next ? 'mini' : 'full');
      } catch {
        // The choice just will not be remembered.
      }
    });
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (b) this.dispatch(b.dataset.act!, b.dataset.arg ?? '');
    });
  }

  /** Starts mirroring, beginning with whatever is on show. Null stops it. */
  attach(m: HudMirror | null): void {
    this.mirror = m;
    if (this.lastModel) m?.render(this.lastModel);
    m?.dialog(this.lastDialog);
  }

  /** Shrinks the controls on small screens to one slim row: soldiers and End turn. */
  private setMini(on: boolean): void {
    this.root.classList.toggle('mini', on);
    this.fold.innerHTML = on ? ICONS.up : ICONS.down;
    this.fold.setAttribute('aria-label', on ? 'Show all controls' : 'Minimise controls');
    this.fold.setAttribute('aria-expanded', String(!on));
  }

  private put(el: HTMLElement, html: string): void {
    if (this.html.get(el) === html) return;
    this.html.set(el, html);
    el.innerHTML = html;
  }

  render(m: HudModel): void {
    this.lastModel = m;
    this.mirror?.render(m);
    this.put(
      this.parts.top,
      `<div class="status ${m.enemyTurn ? 'enemy' : ''}">
        <b>${m.enemyTurn ? 'Hollow turn' : `Turn ${m.turn}`}</b>
        <span>${m.objective}${m.concealed ? ' · <i>Concealed</i>' : ''}</span>
      </div>
      <div class="tools">
        ${
          m.enemyTurn
            ? `<button data-act="speed" aria-label="Animation speed">${m.speed}×</button><button data-act="skip">Skip</button>`
            : ''
        }
        <button data-act="menu" class="icon" aria-label="Menu">${ICONS.menu}</button>
      </div>`,
    );
    this.put(
      this.parts.side,
      `<button data-act="rotate" data-arg="-1" class="icon" aria-label="Rotate view left">${ICONS.turnLeft}</button>
       <button data-act="rotate" data-arg="1" class="icon" aria-label="Rotate view right">${ICONS.turnRight}</button>`,
    );
    this.put(
      this.parts.cards,
      m.cards
        .map((c) => {
          const pips = Array.from({ length: c.maxHp }, (_, k) => `<i class="${k < c.hp ? 'on' : ''}"></i>`).join('');
          const foot =
            c.state === 'downed' || c.state === 'dead'
              ? `<span class="note">${c.note}</span>`
              : `<span class="ap">${'●'.repeat(c.ap)}${'○'.repeat(2 - c.ap)}</span><span class="ammo">${c.ammo}/${c.clip}</span>`;
          return `<button class="card ${c.state} ${c.selected ? 'sel' : ''}" data-act="select" data-arg="${c.id}"
            aria-label="${c.name}, ${c.role}, ${c.hp} of ${c.maxHp} health, ${c.ap} actions left">
            <b>${c.name}</b><small>${c.role}${c.rank ? ` <u>${'★'.repeat(c.rank)}</u>` : ''}</small><span class="hp">${pips}</span><span class="foot">${foot}</span></button>`;
        })
        .join(''),
    );
    const disabled = m.busy || m.enemyTurn;
    this.put(
      this.parts.actions,
      m.actions
        .map(
          (a) => `<button class="act ${a.active ? 'active' : ''} ${a.enabled && !disabled ? '' : 'off'}"
            data-act="action" data-arg="${a.id}" aria-disabled="${!a.enabled || disabled}">
            ${ICONS[a.icon]}<span>${a.label}</span>${a.badge ? `<em>${a.badge}</em>` : ''}</button>`,
        )
        .join('') +
        `<button class="act end ${m.allDone && !disabled ? 'ready' : ''} ${disabled ? 'off' : ''}" data-act="endTurn"
          aria-disabled="${disabled}"><span>End</span> <span>turn</span></button>`,
    );
    const p = m.panel;
    this.parts.panel.classList.toggle('open', !!p);
    this.put(
      this.parts.panel,
      p
        ? `<div class="info">
            ${p.cycle ? `<button class="icon" data-act="cycle" data-arg="-1" aria-label="Previous target">${ICONS.left}</button>` : ''}
            <div class="head"><b>${p.title}</b>${p.sub ? `<small>${p.sub}</small>` : ''}</div>
            ${p.figure ? `<strong>${p.figure}</strong>` : ''}
            ${p.cycle ? `<button class="icon" data-act="cycle" data-arg="1" aria-label="Next target">${ICONS.right}</button>` : ''}
          </div>
          ${p.rows?.length ? `<dl>${p.rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
          <div class="go"><button data-act="cancel">Cancel</button>
          <button class="confirm" data-act="confirm" ${p.canConfirm ? '' : 'disabled'}>${p.confirm}</button></div>`
        : '',
    );
  }

  /** Short message across the middle of the screen. */
  announce(text: string): void {
    this.mirror?.announce(text);
    this.banner.textContent = text;
    this.banner.classList.add('show');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => this.banner.classList.remove('show'), 1700);
  }

  /** `focus` names the button to focus; by default the primary one. */
  dialog(d: Dialog | null, focus?: string): void {
    this.lastDialog = d;
    this.mirror?.dialog(d);
    this.parts.dialog.classList.toggle('open', !!d);
    this.root.classList.toggle('front', !!d?.front);
    if (d?.front && !this.art.firstChild) this.art.innerHTML = titleArt();
    this.put(
      this.parts.dialog,
      d
        ? `<div class="sheet ${d.hero ? 'hero' : ''} ${d.map ? 'wide' : ''}" role="dialog" aria-label="${d.title}"><h1>${d.title}</h1><p class="lead">${d.lead}</p>${d.map ? cityMapHtml(d.map) : ''}${d.body ?? ''}
          <div class="buttons">${d.buttons
            .map((b) => `<button class="${b.primary ? 'confirm' : ''}" data-act="${b.act}" data-arg="${b.arg ?? ''}">${b.label}</button>`)
            .join('')}</div>${d.foot ? `<p class="foot">${d.foot}</p>` : ''}</div>`
        : '',
    );
    if (!focus) this.parts.dialog.scrollTop = 0;
    if (d) this.parts.dialog.querySelector<HTMLElement>(focus ? `[data-act=${focus}]` : 'button.confirm')?.focus({ preventScroll: true });
  }
}
