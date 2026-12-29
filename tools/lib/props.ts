// Procedural cover: parked cars, market stalls, bins, benches, planters, crates and cordon
// barriers. Seeded, so the same recipe always gives the same map.
import type { PropLook } from '../../src/core/types.ts';
import type { Raster } from './rasterise.ts';

export interface PropCounts {
  stalls: number;
  cars: number;
  /** Bins, benches, planters and crate stacks. */
  street: number;
  /** Short runs of low wall across open ground. */
  walls: number;
  /** For parks and lawns. */
  trees?: number;
  hedges?: number;
  /** Chunks of old Roman wall. */
  ruins?: number;
  /** Headstones, in rows. */
  graves?: number;
  /** Keep the headstones inside the mapped cemetery. */
  graveyardOnly?: boolean;
  /** Sand bunkers on a golf course. */
  bunkers?: number;
}

type Style = PropLook['style'];

/** How far any open tile may be from the nearest cover. */
const MAX_GAP = 3;

function mulberry(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function placeProps(
  r: Raster,
  counts: PropCounts,
  seed: number,
  keepClear: [number, number][],
): { props: PropLook[]; walls: Raster['edges'] } {
  const { width: W, height: H } = r;
  const rnd = mulberry(seed);
  const out: PropLook[] = [];
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : y * W + x);
  const solid = (x: number, y: number) => (r.building[at(x, y)] ?? -1) !== -1;
  const isRoad = (x: number, y: number) => r.surface[at(x, y)] === 'road';
  const blocked = r.building.map((b, i) => b !== -1 || r.surface[i] === 'water');
  const prop = new Array<boolean>(W * H).fill(false);
  const clear = new Set<number>();
  for (const [cx, cy] of keepClear) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) clear.add(at(cx + dx, cy + dy));
  }
  const free = (x: number, y: number) => {
    const i = at(x, y);
    return i >= 0 && !blocked[i] && !prop[i] && !clear.has(i);
  };
  /** Nothing matching `test` within `gap` tiles. */
  const none = (x: number, y: number, gap: number, test: (x: number, y: number) => boolean) => {
    for (let dy = -gap; dy <= gap; dy++) for (let dx = -gap; dx <= gap; dx++) if (test(x + dx, y + dy)) return false;
    return true;
  };
  const roomy = (x: number, y: number, gap: number) => none(x, y, gap, (a, b) => !!prop[at(a, b)]);

  /** Is the open ground still in one piece? */
  const connected = (): boolean => {
    const open = blocked.map((b, i) => !b && !prop[i]);
    const seen = new Set([open.indexOf(true)]);
    for (const i of seen) {
      const x = i % W;
      for (const j of [i - W, i + W, x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1]) if (open[j]) seen.add(j);
    }
    return seen.size === open.filter(Boolean).length;
  };
  const place = (...items: PropLook[]): boolean => {
    for (const p of items) prop[at(p.x, p.y)] = true;
    if (!connected()) {
      for (const p of items) prop[at(p.x, p.y)] = false;
      return false;
    }
    out.push(...items);
    return true;
  };
  /** A two-tile object, as halves turned to face away from each other. */
  const pair = (x: number, y: number, vertical: boolean, style: Style, full: boolean) =>
    place(
      { x, y, style, turn: vertical ? 3 : 0, full },
      { x: vertical ? x : x + 1, y: vertical ? y + 1 : y, style, turn: vertical ? 1 : 2, full },
    );

  const spots: [number, number][] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!blocked[at(x, y)]) spots.push([x, y]);
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [spots[i], spots[j]] = [spots[j]!, spots[i]!];
  }

  for (const i of r.trees) {
    const [x, y] = [i % W, Math.floor(i / W)];
    if (free(x, y)) place({ x, y, style: 'tree', turn: 0, full: true });
  }

  const isGrass = (x: number, y: number) => r.surface[at(x, y)] === 'grass';
  let trees = counts.trees ?? 0;
  for (const [x, y] of spots) {
    if (trees <= 0) break;
    if (isGrass(x, y) && free(x, y) && roomy(x, y, 2) && place({ x, y, style: 'tree', turn: 0, full: true })) trees--;
  }
  // Hedges and ruined walls run for two to four tiles.
  const rows = (style: 'hedge' | 'ruin', want: number) => {
    for (const [x, y] of spots) {
      if (want <= 0) return;
      const down = rnd() < 0.4;
      const n = 2 + Math.floor(rnd() * 3);
      const cells = Array.from({ length: n }, (_, k): [number, number] => (down ? [x, y + k] : [x + k, y]));
      if (!cells.every(([a, b]) => isGrass(a, b) && free(a, b) && roomy(a, b, 2))) continue;
      if (place(...cells.map(([a, b], k): PropLook => ({ x: a, y: b, style, turn: down ? 1 : 0, full: style === 'ruin' && k % 2 === 0 })))) want--;
    }
  };
  if (counts.ruins) rows('ruin', counts.ruins);
  if (counts.hedges) rows('hedge', counts.hedges);

  const burial = (x: number, y: number) => !counts.graveyardOnly || !!r.graveyard[at(x, y)];
  let graves = counts.graves ?? 0;
  for (const [x, y] of spots) {
    if (graves <= 0) break;
    if (x % 2 === 0 && y % 3 === 0 && isGrass(x, y) && burial(x, y) && free(x, y) && place({ x, y, style: 'grave', turn: 0, full: false })) graves--;
  }
  let bunkers = counts.bunkers ?? 0;
  for (const [x, y] of spots) {
    if (bunkers <= 0) break;
    if (isGrass(x, y) && isGrass(x + 1, y) && free(x, y) && free(x + 1, y) && roomy(x, y, 3)) {
      if (place({ x, y, style: 'bunker', turn: 0, full: false }, { x: x + 1, y, style: 'bunker', turn: 2, full: false })) bunkers--;
    }
  }

  const byRail = (x: number, y: number) => !none(x, y, 3, (a, b) => r.surface[at(a, b)] === 'rail');

  // Most cars are parked at the kerb, in line with it; the rest were left in the road.
  const park = (want: number, kerb: boolean) => {
    for (const [x, y] of spots) {
      if (want <= 0) return;
      for (const vertical of rnd() < 0.5 ? [true, false] : [false, true]) {
        const [x2, y2] = vertical ? [x, y + 1] : [x + 1, y];
        if (!isRoad(x, y) || !isRoad(x2, y2) || !free(x, y) || !free(x2, y2)) continue;
        const side = (dx: number, dy: number) => !isRoad(x + dx, y + dy) && !isRoad(x2 + dx, y2 + dy);
        const atKerb = vertical ? side(-1, 0) || side(1, 0) : side(0, -1) || side(0, 1);
        if (byRail(x, y) || atKerb !== kerb || !roomy(x, y, 3) || !roomy(x2, y2, 3)) continue;
        if (pair(x, y, vertical, 'car', false)) want--;
        break;
      }
    }
  };
  park(Math.ceil(counts.cars * 0.65), true);
  park(Math.floor(counts.cars * 0.35), false);

  // Market stalls stand in rows along the street, with a gangway round each one.
  let stalls = counts.stalls;
  for (const gap of [2, 1]) {
    for (const [x, y] of spots) {
      if (stalls <= 0) break;
      if (x % 4 !== 2 || !r.market[at(x, y)] || !r.market[at(x, y + 1)] || !free(x, y) || !free(x, y + 1)) continue;
      if (!roomy(x, y, gap) || !roomy(x, y + 1, gap) || solid(x - 1, y) || solid(x + 1, y)) continue;
      if (pair(x, y, true, 'stall', true)) stalls--;
    }
  }

  const single = (x: number, y: number): boolean => {
    const wall = [[0, -1], [-1, 0], [0, 1], [1, 0]].findIndex(([dx, dy]) => solid(x + dx!, y + dy!));
    const pick = rnd();
    if (isRoad(x, y)) return place({ x, y, style: 'barrier', turn: 0, full: false });
    if (r.surface[at(x, y)] === 'rail') return place({ x, y, style: pick < 0.5 ? 'crates' : 'barrier', turn: 0, full: pick < 0.5 });
    if (isGrass(x, y) && counts.graves && burial(x, y) && pick >= 0.3) return place({ x, y, style: 'grave', turn: 0, full: false });
    if (isGrass(x, y) && counts.hedges) return place({ x, y, style: pick < 0.35 ? 'tree' : 'hedge', turn: pick < 0.7 ? 0 : 1, full: pick < 0.35 });
    if (wall >= 0) {
      const bins = pick < 0.6;
      return place({ x, y, style: bins ? 'bins' : 'crates', turn: wall, full: !bins });
    }
    const style: Style = pick < 0.38 || r.surface[at(x, y)] === 'grass' ? 'planter' : pick < 0.72 ? 'bench' : pick < 0.82 ? 'bins' : 'crates';
    return place({ x, y, style, turn: Math.floor(rnd() * 2), full: style === 'crates' });
  };
  // Low walls can be climbed, so they never cut the map in two.
  const walls: Raster['edges'] = [];
  let runs = counts.walls;
  for (const [x, y] of spots) {
    if (runs <= 0) break;
    const along = rnd() < 0.65; // mostly across the street
    const cells = [0, 1, 2].map((k): [number, number] => (along ? [x + k, y] : [x, y + k]));
    const fits = cells.every(([a, b]) => free(a, b) && free(along ? a : a - 1, along ? b - 1 : b) && !isRoad(a, b) && roomy(a, b, 1));
    if (!fits || walls.some(([a, b]) => Math.abs(a - x) < 6 && Math.abs(b - y) < 6)) continue;
    for (const [a, b] of cells) walls.push([a, b, along ? 'N' : 'W']);
    runs--;
  }
  const byWall = (x: number, y: number) => walls.some(([a, b, d]) => b === y && a === x || (d === 'N' ? a === x && b === y + 1 : a === x + 1 && b === y));

  let street = counts.street;
  for (const [x, y] of spots) {
    if (street <= 0) break;
    if (!isRoad(x, y) && free(x, y) && roomy(x, y, 2) && !byWall(x, y) && single(x, y)) street--;
  }

  // Finally, put something in any stretch of open ground that has nothing to hide behind.
  for (const [x, y] of spots) if (free(x, y) && !byWall(x, y) && roomy(x, y, MAX_GAP) && none(x, y, MAX_GAP, solid)) single(x, y);

  return { props: out.sort((a, b) => a.y - b.y || a.x - b.x), walls };
}
