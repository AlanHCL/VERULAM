// Reaction fire: overwatch and suppression shots triggered by movement.
import { resolveShot, targetError } from './combat';
import { getWeapon } from './data/weapons';
import { activeUnits, hasStatus, isDormant, otherFaction } from './units';
import type { GameEvent, GameState, MapGrid, Unit } from './types';

/**
 * Called after `mover` steps onto a new tile. Every opposing unit on overwatch (or
 * suppressing the mover) that can now see it fires once, in unit-id order, until the
 * mover goes down. Dormant patrols don't trigger reactions: they aren't in combat yet.
 */
export function triggerReactions(map: MapGrid, s: GameState, mover: Unit, events: GameEvent[]): void {
  if (isDormant(s, mover)) return;
  for (const r of activeUnits(s, otherFaction(mover.faction))) {
    if (mover.life !== 'ok') return;
    const overwatch = hasStatus(r, 'overwatch');
    const suppressing = r.statuses.some((st) => st.kind === 'suppressing' && st.target === mover.id);
    if (!overwatch && !suppressing) continue;
    const w = getWeapon(r.weapon);
    if (w.melee || r.ammo <= 0) continue;
    if (targetError(map, s, r, mover) !== null) continue;

    if (overwatch) {
      r.statuses = r.statuses.filter((st) => st.kind !== 'overwatch');
    } else {
      r.statuses = r.statuses.filter((st) => !(st.kind === 'suppressing' && st.target === mover.id));
      mover.statuses = mover.statuses.filter((st) => !(st.kind === 'suppressed' && st.by === r.id));
      events.push({ type: 'statusChanged', unitId: mover.id, statuses: mover.statuses.slice() });
    }
    events.push({ type: 'statusChanged', unitId: r.id, statuses: r.statuses.slice() });
    r.ammo -= 1;
    resolveShot(map, s, r, mover, events, { reaction: true });
  }
}
