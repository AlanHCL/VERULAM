import { describe, expect, it } from 'vitest';
import { apply, setupMission, parseAscii, validate } from '../../src/core';
import type { Command } from '../../src/core';
import { game, line, ofType, OPEN, run, unit } from './helpers';

const END: Command = { type: 'endTurn' };
const WALL = Array.from({ length: 12 }, () => '.....#......');

describe('turn flow', () => {
  it('alternates phases and resets AP', () => {
    const { map, s } = game(WALL, [unit('rifle', 'r', 0, 0), unit('lanceman', 'e', 11, 0)]);
    let r = run(map, s, { type: 'move', unitId: 'r', path: line({ x: 0, y: 0 }, { x: 0, y: 2 }) }, END);
    expect(r.s.phase).toBe('enemy');
    expect(ofType(r.events, 'phaseChanged')[0]).toMatchObject({ phase: 'enemy', turn: 1 });
    expect(validate(map, r.s, { type: 'hunker', unitId: 'r' })).toBe('Unit cannot act');
    r = run(map, r.s, END);
    expect(r.s).toMatchObject({ phase: 'player', turn: 2 });
    expect(r.s.units.r).toMatchObject({ ap: 2, turnEnded: false });
  });

  it('downed soldiers bleed out after 3 turns', () => {
    const { map, s } = game(WALL, [
      unit('rifle', 'r', 0, 0, { hp: 0, life: 'downed', bleedOut: 3 }),
      unit('medic', 'm', 0, 5),
      unit('lanceman', 'e', 11, 0),
    ]);
    let r = run(map, s, END, END);
    expect(r.s.units.r!.bleedOut).toBe(2);
    r = run(map, r.s, END, END);
    expect(r.s.units.r!.bleedOut).toBe(1);
    r = run(map, r.s, END, END);
    expect(r.s.units.r!.life).toBe('dead');
    expect(ofType(r.events, 'bledOut')[0]!.unitId).toBe('r');
  });

  it('stabilised soldiers do not bleed out', () => {
    const { map, s } = game(WALL, [
      unit('rifle', 'r', 0, 0, { hp: 0, life: 'downed', bleedOut: null }),
      unit('medic', 'm', 0, 5),
      unit('lanceman', 'e', 11, 0),
    ]);
    const r = run(map, s, END, END, END, END, END, END, END, END);
    expect(r.s.units.r!.life).toBe('downed');
  });

  it('survives a save/load round trip mid-mission', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0, { hp: 50 }), unit('lanceman', 'e', 0, 6, { hp: 50 })], { seed: 5 });
    const cmds: Command[] = [
      { type: 'shoot', unitId: 'r', targetId: 'e' },
      END,
      { type: 'shoot', unitId: 'e', targetId: 'r' },
      END,
      { type: 'shoot', unitId: 'r', targetId: 'e' },
    ];
    const straight = run(map, s, ...cmds);
    const half = run(map, s, ...cmds.slice(0, 2));
    const loaded = JSON.parse(JSON.stringify(half.s));
    const resumed = run(map, loaded, ...cmds.slice(2));
    expect(resumed.s).toEqual(straight.s);
  });
});

describe('objectives', () => {
  it('defeat when every soldier is down; then nothing else is legal', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 0, { hp: 1 }), unit('lanceman', 'e', 0, 5, { aim: 200 })]);
    const r = run(map, s, END, { type: 'shoot', unitId: 'e', targetId: 'r' });
    expect(r.s.outcome).toBe('defeat');
    expect(r.s.phase).toBe('ended');
    expect(ofType(r.events, 'missionEnded')[0]!.outcome).toBe('defeat');
    expect(validate(map, r.s, END)).toBe('Mission is over');
  });

  it('reach evac', () => {
    const rows = OPEN.slice();
    rows[0] = '.....X......';
    const { map, s } = game(rows, [unit('rifle', 'r', 0, 0), unit('lanceman', 'e', 11, 11)], {
      objective: { kind: 'reachEvac', zone: 'evac' },
    });
    const r = run(map, s, { type: 'move', unitId: 'r', path: line({ x: 0, y: 0 }, { x: 5, y: 0 }) });
    expect(r.s.outcome).toBe('victory');
  });

  it('defend: hold for N turns', () => {
    const rows = OPEN.slice();
    rows[0] = 'O...........';
    const { map, s } = game(rows, [unit('rifle', 'r', 0, 0), unit('lanceman', 'e', 11, 11)], {
      objective: { kind: 'defend', zone: 'objective', turns: 2 },
    });
    let r = run(map, s, END, END);
    expect(r.s.phase).toBe('player');
    r = run(map, r.s, END, END);
    expect(r.s.outcome).toBe('victory');
  });

  it('defend: lost if the Hollow hold the zone unopposed at the end of their turn', () => {
    const rows = OPEN.slice();
    rows[0] = 'O...........';
    const { map, s } = game(rows, [unit('rifle', 'r', 5, 5), unit('lanceman', 'e', 1, 0)], {
      objective: { kind: 'defend', zone: 'objective', turns: 5 },
    });
    const r = run(map, s, END, { type: 'move', unitId: 'e', path: line({ x: 1, y: 0 }, { x: 0, y: 0 }) }, END);
    expect(r.s.outcome).toBe('defeat');
  });

  it('turn limit', () => {
    const { map, s } = game(WALL, [unit('rifle', 'r', 0, 0), unit('lanceman', 'e', 11, 0)], {
      objective: { kind: 'eliminateAll', turnLimit: 1 },
    });
    const r = run(map, s, END, END);
    expect(r.s.outcome).toBe('defeat');
  });
});

describe('concealment and pods', () => {
  it('a concealed squad is only noticed up close; the pod then activates and movement stops', () => {
    const { map, s } = game(
      OPEN,
      [unit('rifle', 'r', 6, 11), unit('lanceman', 'e', 6, 0, { podId: 'p1' })],
      { concealed: true },
    );
    // 5 tiles away is still unnoticed
    let r = run(map, s, { type: 'move', unitId: 'r', path: line({ x: 6, y: 11 }, { x: 6, y: 5 }) });
    expect(r.s.pods.p1!.activated).toBe(false);
    expect(r.s.squadConcealed).toBe(true);

    r = run(map, s, { type: 'move', unitId: 'r', path: line({ x: 6, y: 11 }, { x: 6, y: 3 }) });
    expect(r.s.units.r!.pos).toEqual({ x: 6, y: 4 });
    expect(r.s.pods.p1!.activated).toBe(true);
    expect(r.s.squadConcealed).toBe(false);
    expect(r.events.map((e) => e.type)).toContain('podActivated');
    expect(r.events.map((e) => e.type)).toContain('concealmentBroken');
  });

  it('once revealed, pods activate at full sight range', () => {
    const { map, s } = game(OPEN, [unit('rifle', 'r', 0, 11), unit('lanceman', 'e', 11, 0, { podId: 'p1' })], {
      concealed: false,
    });
    const r = apply(map, s, { type: 'move', unitId: 'r', path: line({ x: 0, y: 11 }, { x: 0, y: 10 }) });
    expect(r.state.pods.p1!.activated).toBe(true);
  });

  it('dormant pods hidden behind buildings stay dormant', () => {
    const { map, s } = game(WALL, [unit('rifle', 'r', 0, 11), unit('lanceman', 'e', 11, 0, { podId: 'p1' })], {
      concealed: false,
    });
    const r = apply(map, s, { type: 'move', unitId: 'r', path: line({ x: 0, y: 11 }, { x: 0, y: 10 }) });
    expect(r.state.pods.p1!.activated).toBe(false);
  });
});

describe('mission setup', () => {
  it('places the squad on spawns and pods near their markers, concealed', () => {
    const rows = OPEN.slice();
    rows[11] = 'PPPP........';
    const map = parseAscii(rows, { pods: [{ id: 'p1', at: { x: 8, y: 2 }, units: ['lanceman', 'drudge'] }] });
    const s = setupMission(map, {
      seed: 1,
      squad: [
        { id: 'a', archetype: 'rifle' },
        { id: 'b', archetype: 'scout' },
        { id: 'c', archetype: 'heavy' },
        { id: 'd', archetype: 'medic' },
      ],
      objective: { kind: 'eliminateAll' },
    });
    expect(s.squadConcealed).toBe(true);
    expect(s.units.d!.pos).toEqual({ x: 3, y: 11 });
    expect(s.pods.p1).toEqual({ id: 'p1', unitIds: ['p1-0', 'p1-1'], activated: false });
    expect(s.units['p1-0']!.pos).toEqual({ x: 8, y: 2 });
    expect(s.units['p1-1']!.pos).not.toEqual({ x: 8, y: 2 });
  });
});
