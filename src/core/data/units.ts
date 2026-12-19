import type { AbilityId, Faction, UnitArchetype, WeaponId } from '../types';

export interface ArchetypeDef {
  faction: Faction;
  label: string;
  hp: number;
  armour: number;
  aim: number;
  defence: number;
  mobility: number;
  sight: number;
  weapon: WeaponId;
  grenades: number;
  medkits: number;
  abilities: AbilityId[];
}

const SIGHT = 18;

export const ARCHETYPES: Record<UnitArchetype, ArchetypeDef> = {
  rifle: {
    faction: 'player', label: 'Rifle', hp: 7, armour: 0, aim: 70, defence: 0,
    mobility: 7, sight: SIGHT, weapon: 'rifle', grenades: 1, medkits: 0, abilities: ['steady'],
  },
  scout: {
    faction: 'player', label: 'Scout', hp: 6, armour: 0, aim: 68, defence: 5,
    mobility: 10, sight: SIGHT, weapon: 'shotgun', grenades: 0, medkits: 0, abilities: ['snapshot'],
  },
  heavy: {
    faction: 'player', label: 'Heavy', hp: 8, armour: 1, aim: 65, defence: 0,
    mobility: 6, sight: SIGHT, weapon: 'lmg', grenades: 2, medkits: 0, abilities: ['suppress'],
  },
  medic: {
    faction: 'player', label: 'Medic', hp: 6, armour: 0, aim: 68, defence: 0,
    mobility: 7, sight: SIGHT, weapon: 'smg', grenades: 0, medkits: 3, abilities: ['revive'],
  },
  drudge: {
    faction: 'hollow', label: 'Drudge', hp: 5, armour: 0, aim: 80, defence: 0,
    mobility: 10, sight: SIGHT, weapon: 'claws', grenades: 0, medkits: 0, abilities: [],
  },
  lanceman: {
    faction: 'hollow', label: 'Lanceman', hp: 6, armour: 0, aim: 68, defence: 0,
    mobility: 7, sight: SIGHT, weapon: 'lance', grenades: 0, medkits: 0, abilities: [],
  },
  warden: {
    faction: 'hollow', label: 'Warden', hp: 12, armour: 2, aim: 62, defence: 10,
    mobility: 6, sight: SIGHT, weapon: 'tombCannon', grenades: 0, medkits: 0, abilities: ['suppress'],
  },
};

export const ABILITY_COOLDOWN: Record<AbilityId, number> = {
  steady: 0,
  snapshot: 3,
  suppress: 2, // every other turn, so two suppressors can't lock each other down forever
  revive: 0,
};
