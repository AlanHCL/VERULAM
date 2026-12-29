// Public API of the rules engine. Renderer, AI, UI and XR code import from here only.
export const VERSION = '0.1.0';

export * from './types';
export { apply, validate, isLegal, RuleError, HEAL_AMOUNT, SUPPRESS_AMMO } from './actions';
export { createGame, setupMission, withEasy } from './game';
export type { GameSetup, SquadMember } from './game';
export { createUnit, unitList, activeUnits, unitAt, canAct, hasStatus, isDormant, hasMedkit, unlimitedMedkits } from './units';
export type { UnitMods } from './units';
export { parseAscii } from './ascii';
export type { AsciiOptions, AsciiEdge } from './ascii';
export { computeReach, moveTargets, pathTo, pathCost, moveAllowance, stepCost } from './pathfinding';
export { clearLine, canSeePos, canSeeTile, viewOrigins } from './los';
export { coverAgainst, coverShields, bestCover, facingDirs } from './cover';
export { hitChance, targetsFor, targetError, meleeReachable } from './combat';
export { visibleTiles, visibleEnemies, enemiesSeenBy, unitCanSee } from './visibility';
export { spottedPods, DETECTION_RANGE } from './pods';
export { evaluateOutcome, inZone } from './objectives';
export { seedRng, nextU32, randInt, rollD100 } from './rng';
export { WEAPONS, GRENADE, getWeapon, maxRange } from './data/weapons';
export { ARCHETYPES } from './data/units';
export * as grid from './grid';
