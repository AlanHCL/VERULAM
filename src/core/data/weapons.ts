import type { WeaponDef, WeaponId } from '../types';

/** Builds a range-modifier table: bands of [up to distance, modifier]. */
function rangeTable(max: number, bands: [upTo: number, mod: number][]): number[] {
  const out: number[] = [];
  for (let d = 0; d <= max; d++) {
    const band = bands.find(([upTo]) => d <= upTo);
    out.push(band ? band[1] : bands[bands.length - 1]![1]);
  }
  return out;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  // ---- Resistance ----
  rifle: {
    id: 'rifle',
    name: 'Service Carbine',
    damage: [3, 5],
    critBase: 0,
    critDamage: 2,
    clipSize: 4,
    rangeMods: rangeTable(22, [
      [3, 10],
      [12, 0],
      [18, -10],
      [22, -20],
    ]),
  },
  shotgun: {
    id: 'shotgun',
    name: 'Breacher Shotgun',
    damage: [4, 6],
    critBase: 15,
    critDamage: 3,
    clipSize: 4,
    rangeMods: rangeTable(14, [
      [2, 30],
      [4, 15],
      [7, 0],
      [10, -20],
      [14, -40],
    ]),
  },
  lmg: {
    id: 'lmg',
    name: 'Section LMG',
    damage: [4, 6],
    critBase: 0,
    critDamage: 2,
    clipSize: 3,
    rangeMods: rangeTable(22, [
      [3, -5],
      [15, 0],
      [22, -10],
    ]),
  },
  smg: {
    id: 'smg',
    name: 'Compact SMG',
    damage: [3, 4],
    critBase: 5,
    critDamage: 2,
    clipSize: 5,
    rangeMods: rangeTable(16, [
      [3, 15],
      [8, 5],
      [12, -5],
      [16, -20],
    ]),
  },
  // ---- The Hollow ----
  gladius: {
    id: 'gladius',
    name: 'Rusted Gladius',
    damage: [3, 5],
    critBase: 10,
    critDamage: 2,
    clipSize: 0,
    rangeMods: [0, 0],
    melee: true,
  },
  pilum: {
    id: 'pilum',
    name: 'Pilum',
    damage: [3, 5],
    critBase: 0,
    critDamage: 2,
    clipSize: 3,
    rangeMods: rangeTable(22, [
      [4, -10],
      [18, 0],
      [22, -10],
    ]),
  },
  crossbow: {
    id: 'crossbow',
    name: 'Siege Crossbow',
    damage: [4, 6],
    critBase: 0,
    critDamage: 2,
    clipSize: 4,
    rangeMods: rangeTable(20, [
      [3, 0],
      [15, 0],
      [20, -15],
    ]),
  },
};

export function getWeapon(id: WeaponId): WeaponDef {
  return WEAPONS[id];
}

export function maxRange(w: WeaponDef): number {
  return w.rangeMods.length - 1;
}

export const GRENADE = {
  range: 10,
  radius: 2,
  damage: [3, 4] as [number, number],
};
