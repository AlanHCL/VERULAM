// Phase changes: AP reset, status expiry, cooldowns, bleed-out.
import { checkObjectives } from './objectives';
import { wakePods } from './pods';
import { unitList } from './units';
import type { AbilityId, Faction, GameEvent, GameState, MapGrid } from './types';

export const BLEED_OUT_TURNS = 3;

export function endPhase(map: MapGrid, s: GameState, events: GameEvent[]): void {
  if (s.phase === 'player') {
    s.phase = 'enemy';
    events.push({ type: 'phaseChanged', phase: s.phase, turn: s.turn });
    startFactionTurn(s, 'hollow', events);
    wakePods(s, events);
  } else if (s.phase === 'enemy') {
    if (checkObjectives(map, s, events, 'enemyEnd')) return;
    s.turn += 1;
    s.phase = 'player';
    events.push({ type: 'phaseChanged', phase: s.phase, turn: s.turn });
    startFactionTurn(s, 'player', events);
  } else {
    return;
  }
  checkObjectives(map, s, events, 'phaseStart');
}

function startFactionTurn(s: GameState, faction: Faction, events: GameEvent[]): void {
  for (const u of unitList(s)) {
    if (u.faction !== faction) continue;

    if (u.life === 'downed' && u.bleedOut !== null) {
      u.bleedOut -= 1;
      if (u.bleedOut <= 0) {
        u.life = 'dead';
        u.bleedOut = null;
        events.push({ type: 'bledOut', unitId: u.id });
      }
    }
    if (u.life !== 'ok') continue;

    u.ap = 2;
    u.turnEnded = false;

    // Overwatch, hunker, steady, snapshot and suppression last until the unit's next turn.
    let changed = false;
    for (const st of u.statuses) {
      if (st.kind === 'suppressing') {
        const victim = s.units[st.target];
        if (victim) {
          victim.statuses = victim.statuses.filter((x) => !(x.kind === 'suppressed' && x.by === u.id));
          events.push({ type: 'statusChanged', unitId: victim.id, statuses: victim.statuses.slice() });
        }
      }
    }
    const kept = u.statuses.filter((st) => st.kind === 'suppressed');
    if (kept.length !== u.statuses.length) changed = true;
    u.statuses = kept;
    if (changed) events.push({ type: 'statusChanged', unitId: u.id, statuses: kept.slice() });

    for (const k of Object.keys(u.cooldowns) as AbilityId[]) {
      const v = (u.cooldowns[k] ?? 0) - 1;
      if (v > 0) u.cooldowns[k] = v;
      else delete u.cooldowns[k];
    }
  }
}
