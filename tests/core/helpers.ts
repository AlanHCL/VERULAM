import { apply, createGame, createUnit, parseAscii } from '../../src/core';
import type {
  AsciiOptions,
  Command,
  GameEvent,
  GameState,
  MapGrid,
  Objective,
  Unit,
  UnitArchetype,
  Vec2,
} from '../../src/core';

/** 12x12 open field. */
export const OPEN = Array.from({ length: 12 }, () => '............');

export function unit(
  archetype: UnitArchetype,
  id: string,
  x: number,
  y: number,
  over: Partial<Unit> = {},
): Unit {
  return { ...createUnit(archetype, id, { x, y }), ...over };
}

export interface Setup {
  ascii?: AsciiOptions;
  objective?: Objective;
  concealed?: boolean;
  seed?: number;
}

export function game(rows: string[], units: Unit[], opts: Setup = {}): { map: MapGrid; s: GameState } {
  const map = parseAscii(rows, opts.ascii);
  const s = createGame(map, {
    seed: opts.seed ?? 1,
    units,
    objective: opts.objective ?? { kind: 'eliminateAll' },
    concealed: opts.concealed ?? false,
  });
  return { map, s };
}

/** Applies commands in order, collecting all events. */
export function run(map: MapGrid, s: GameState, ...cmds: Command[]): { s: GameState; events: GameEvent[] } {
  const events: GameEvent[] = [];
  for (const c of cmds) {
    const r = apply(map, s, c);
    s = r.state;
    events.push(...r.events);
  }
  return { s, events };
}

export function line(from: Vec2, to: Vec2): Vec2[] {
  // Straight orthogonal path (from and to must share a row or column).
  const out: Vec2[] = [{ ...from }];
  const dx = Math.sign(to.x - from.x);
  const dy = Math.sign(to.y - from.y);
  let p = { ...from };
  while (p.x !== to.x || p.y !== to.y) {
    p = { x: p.x + dx, y: p.y + dy };
    out.push(p);
  }
  return out;
}

export function ofType<T extends GameEvent['type']>(events: GameEvent[], type: T) {
  return events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
}
