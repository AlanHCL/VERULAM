// Core data types. Pure data: everything here must survive JSON.stringify/parse
// so that GameState can be autosaved to localStorage verbatim.

// ---------- Geometry ----------
export interface Vec2 {
  x: number;
  y: number;
}

/** 0 = North (-y), 1 = East (+x), 2 = South (+y), 3 = West (-x). */
export type Dir4 = 0 | 1 | 2 | 3;
export type TileIndex = number; // y * width + x

// ---------- Map ----------
// `as const` objects instead of `const enum` so the code works under isolatedModules (Vite/esbuild).
export const Cover = { None: 0, Half: 1, Full: 2 } as const;
export type CoverLevel = (typeof Cover)[keyof typeof Cover];

export const Tile = {
  /** Walkable: road, pavement, grass. */
  Open: 0,
  /** Building interior, water. Blocks LOS only if blockHeight > 0. */
  Impassable: 1,
  /** Car, stall, bin... Not walkable; gives `propCover` to the tiles next to it. Destructible. */
  Prop: 2,
} as const;
export type TileKind = (typeof Tile)[keyof typeof Tile];

/** The parts of the map that grenades can change. Copied into GameState at mission start. */
export interface Terrain {
  kind: TileKind[];
  /** Cover a Prop tile gives to each orthogonal neighbour. */
  propCover: CoverLevel[];
  /** Cover on the north edge of tile i (shared with the south edge of the tile above). */
  edgeN: CoverLevel[];
  /** Cover on the west edge of tile i (shared with the east edge of the tile to the left). */
  edgeW: CoverLevel[];
}

export type SurfaceKind = 'road' | 'paving' | 'grass' | 'water' | 'rail';

export interface PodSpawn {
  id: string;
  at: Vec2;
  units: EnemyType[];
  /** Turn on which this group marches on the squad, seen or not. */
  wakes?: number;
}

export type LandmarkKind = 'clockTower' | 'cathedralTower' | 'townHall' | 'train' | 'breach' | 'churchTower' | 'chapel' | 'memorial';

export interface BuildingInfo {
  levels: number;
  shop?: boolean;
  landmark?: LandmarkKind;
  /** Where the landmark model stands, in tiles, if not in the middle. */
  at?: [x: number, y: number];
}

export interface PropLook {
  x: number;
  y: number;
  /** Cars and stalls cover two tiles: each tile draws one half. */
  style: 'car' | 'stall' | 'bins' | 'bench' | 'planter' | 'crates' | 'barrier' | 'tree' | 'hedge' | 'ruin' | 'grave' | 'bunker';
  /** Quarter turns anticlockwise seen from above. */
  turn: number;
  /** Full cover (tall) rather than half. */
  full: boolean;
}

export interface MapGrid {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Metres per tile (1.5). Used by the renderer only. */
  tileSize: number;
  /** Floor height of each tile, in levels (0 = street). */
  elevation: number[];
  /** Height of the obstruction on a non-Open tile, in levels above its floor. */
  blockHeight: number[];
  /** Initial destructible terrain. */
  terrain: Terrain;
  spawns: { player: Vec2[]; pods: PodSpawn[] };
  /** Named tile sets: "evac", "objective", ... */
  zones: Record<string, Vec2[]>;
  /** Ground look per tile. Rendering only; no effect on the rules. */
  surface?: SurfaceKind[];
  /** Which building each tile belongs to (-1 = none), and how each one looks. Rendering only. */
  buildings?: { id: number[]; info: BuildingInfo[] };
  /** What stands on each Prop tile. Rendering only; the cover itself is in `terrain`. */
  props?: PropLook[];
}

// ---------- Units ----------
export type Faction = 'player' | 'hollow';
export type PlayerClass = 'rifle' | 'scout' | 'heavy' | 'medic';
export type EnemyType = 'drudge' | 'lanceman' | 'warden';
export type UnitArchetype = PlayerClass | EnemyType;

export type WeaponId = 'rifle' | 'shotgun' | 'lmg' | 'smg' | 'gladius' | 'pilum' | 'crossbow';
export type AbilityId = 'steady' | 'snapshot' | 'suppress' | 'revive';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  damage: [min: number, max: number];
  /** Base crit chance on a hit. */
  critBase: number;
  /** Extra damage on a crit. */
  critDamage: number;
  /** 0 for melee (no ammo). */
  clipSize: number;
  /** Aim modifier indexed by distance in tiles. Length - 1 = max range. */
  rangeMods: number[];
  melee?: boolean;
}

export type StatusEffect =
  | { kind: 'overwatch' }
  | { kind: 'hunkered' }
  | { kind: 'steady' }
  | { kind: 'snapshot' }
  | { kind: 'suppressed'; by: string }
  | { kind: 'suppressing'; target: string };

export type LifeState = 'ok' | 'downed' | 'dead';

export interface Unit {
  id: string;
  name: string;
  faction: Faction;
  archetype: UnitArchetype;
  rank: number;
  pos: Vec2;
  hp: number;
  maxHp: number;
  /** Flat damage reduction per hit (min 1 damage gets through). */
  armour: number;
  aim: number;
  defence: number;
  /** Blue range in tiles (orthogonal steps). Yellow = 2x. */
  mobility: number;
  /** Sight radius in tiles. */
  sight: number;
  weapon: WeaponId;
  ammo: number;
  grenades: number;
  medkits: number;
  abilities: AbilityId[];
  cooldowns: Partial<Record<AbilityId, number>>;
  ap: number;
  /** Set by firing / overwatch / hunker: no more actions this turn even with AP left. */
  turnEnded: boolean;
  life: LifeState;
  /** Player turns left before a downed unit dies; null if not bleeding (or stabilised). */
  bleedOut: number | null;
  statuses: StatusEffect[];
  /** Enemies put down in this mission. */
  kills?: number;
  /** Enemies only. Units without a pod are always active. */
  podId?: string;
}

export interface Pod {
  id: string;
  unitIds: string[];
  activated: boolean;
  wakes?: number;
}

// ---------- Game state ----------
export type Phase = 'player' | 'enemy' | 'ended';

export type Objective =
  | { kind: 'eliminateAll'; turnLimit?: number }
  | { kind: 'reachEvac'; zone: string; turnLimit?: number }
  | { kind: 'defend'; zone: string; turns: number };

export type RngState = [number, number, number, number];

export interface GameState {
  version: 1;
  missionId: string;
  turn: number;
  phase: Phase;
  rng: RngState;
  units: Record<string, Unit>;
  pods: Record<string, Pod>;
  squadConcealed: boolean;
  /** Easy mode: the squad has double health and the medic never runs out of medkits. */
  easy?: boolean;
  objective: Objective;
  outcome?: 'victory' | 'defeat';
  terrain: Terrain;
  /** 1 = the player has ever seen this tile (fog-of-war memory). */
  explored: number[];
}

// ---------- Commands (player or AI intent) ----------
export type Command =
  | { type: 'move'; unitId: string; path: Vec2[] }
  | { type: 'shoot'; unitId: string; targetId: string }
  | { type: 'overwatch'; unitId: string }
  | { type: 'hunker'; unitId: string }
  | { type: 'reload'; unitId: string }
  | { type: 'grenade'; unitId: string; target: Vec2 }
  | { type: 'heal'; unitId: string; targetId: string }
  | { type: 'ability'; unitId: string; ability: AbilityId; targetId?: string }
  | { type: 'endTurn' };

// ---------- Hit chance (shown before confirm) ----------
export interface HitBreakdown {
  aim: number;
  /** Negative: cover penalty (0 if flanked). */
  cover: number;
  /** Negative: target defence (+ hunker bonus). */
  defence: number;
  height: number;
  range: number;
  /** Negative when the shooter is suppressed. */
  suppression: number;
  /** Negative for reaction (overwatch / suppression) shots. */
  reaction: number;
  /** Bonuses from abilities such as Steady. */
  ability: number;
  /** Final hit chance, clamped 0–100. */
  total: number;
  /** Crit chance on a hit, clamped 0–100. */
  crit: number;
  flanked: boolean;
  coverLevel: CoverLevel;
  distance: number;
}

// ---------- Events (what the renderer/UI animate) ----------
export type ShotResult = 'miss' | 'hit' | 'crit';

export type GameEvent =
  | { type: 'moved'; unitId: string; path: Vec2[]; free?: boolean }
  | {
      type: 'shot';
      unitId: string;
      targetId: string;
      hit: HitBreakdown;
      roll: number;
      result: ShotResult;
      damage: number;
      reaction?: boolean;
    }
  | { type: 'explosion'; unitId: string; at: Vec2; radius: number; destroyedTiles: Vec2[] }
  | { type: 'damaged'; unitId: string; amount: number; hp: number }
  | { type: 'downed'; unitId: string }
  | { type: 'killed'; unitId: string }
  | { type: 'bledOut'; unitId: string }
  | { type: 'stabilised'; unitId: string }
  | { type: 'revived'; unitId: string; hp: number }
  | { type: 'healed'; unitId: string; amount: number; hp: number }
  | { type: 'reloaded'; unitId: string }
  | { type: 'statusChanged'; unitId: string; statuses: StatusEffect[] }
  | { type: 'abilityUsed'; unitId: string; ability: AbilityId; targetId?: string }
  | { type: 'podActivated'; podId: string; unitIds: string[]; marching?: boolean }
  | { type: 'concealmentBroken' }
  | { type: 'phaseChanged'; phase: Phase; turn: number }
  | { type: 'missionEnded'; outcome: 'victory' | 'defeat' };

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}
