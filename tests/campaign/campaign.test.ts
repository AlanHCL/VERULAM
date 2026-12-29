import { describe, expect, it } from 'vitest';
import { cityHeld, DISTRICTS, districtState } from '../../src/campaign/districts';
import { newCampaign, parseCampaign, perksOf, promote, promotion, rankOf, settle, squadFor } from '../../src/campaign/campaign';
import type { Campaign } from '../../src/campaign/campaign';
import { setupMission } from '../../src/core';
import type { GameState, Unit } from '../../src/core';
import { buildTestGrid } from '../../src/missions/testGrid';

const map = buildTestGrid();
function won(c: Campaign, change: Record<string, Partial<Unit>> = {}, outcome: 'victory' | 'defeat' = 'victory'): GameState {
  const s = setupMission(map, { seed: 1, squad: squadFor(c), objective: { kind: 'eliminateAll' } });
  for (const [id, o] of Object.entries(change)) Object.assign(s.units[id]!, o);
  return { ...s, phase: 'ended', outcome, turn: 7 };
}

describe('campaign', () => {
  it('opens districts as others are held', () => {
    let c = newCampaign();
    const open = () => DISTRICTS.filter((d) => districtState(c, d) === 'open').map((d) => d.id);
    expect(open()).toEqual(['st-peters-street']);
    const order: string[] = [];
    while (open().length) {
      order.push(open()[0]!);
      c = settle(c, open()[0]!, won(c)).campaign;
    }
    expect(order).toHaveLength(DISTRICTS.length);
    expect(cityHeld(c)).toBe(true);
  });

  it('opens every district in explorer mode, and keeps what is won out of order', () => {
    let c = newCampaign();
    expect(DISTRICTS.map((d) => districtState(c, d, true))).toEqual(Array(DISTRICTS.length).fill('open'));
    c = settle(c, 'city-station', won(c)).campaign;
    expect(DISTRICTS.filter((d) => districtState(c, d) !== 'locked').map((d) => d.id)).toEqual(['st-peters-street', 'city-station']);
  });

  it('gives experience for missions and kills, and offers a promotion', () => {
    const c = newCampaign();
    const r = settle(c, 'st-peters-street', won(c, { a1: { kills: 2 }, a2: { life: 'downed', hp: 0 } }));
    const [rifle, scout] = r.campaign.squad as [Campaign['squad'][0], Campaign['squad'][0]];
    expect([rifle.xp, rifle.kills, rankOf(rifle)]).toEqual([5, 2, 1]);
    expect(r.promoted).toEqual(['a1']);
    expect([scout.name, scout.xp]).toEqual(['Pell', 3]); // carried home
    expect(c.squad[0]!.xp).toBe(0); // untouched
  });

  it('applies a promotion once, and only one that was offered', () => {
    let c = newCampaign();
    c = settle(c, 'st-peters-street', won(c, { a1: { kills: 2 } })).campaign;
    expect(promote(c, 'a1', 'vest').squad[0]!.perks).toEqual([]);
    c = promote(promote(c, 'a1', 'pouch'), 'a1', 'pouch');
    expect(perksOf(c.squad[0]!).map((p) => p.id)).toEqual(['pouch']);
    expect(promotion(c.squad[0]!)).toBeNull();
    const u = setupMission(map, { seed: 1, squad: squadFor(c), objective: { kind: 'eliminateAll' } }).units.a1!;
    expect([u.grenades, u.aim, u.rank]).toEqual([2, 72, 1]);
  });

  it('replaces the dead with recruits', () => {
    const c = newCampaign();
    const r = settle(c, 'st-peters-street', won(c, { a3: { life: 'dead', hp: 0 } }));
    expect(r.lost).toEqual([{ name: 'Brandt', by: 'Marlowe' }]);
    expect(r.campaign.fallen).toEqual([{ name: 'Brandt', archetype: 'heavy', rank: 0, mission: 'st-peters-street' }]);
    expect(r.campaign.squad[2]).toMatchObject({ id: 'a3', name: 'Marlowe', archetype: 'heavy', xp: 0 });
  });

  it('changes nothing on a defeat or a second win', () => {
    const c = newCampaign();
    expect(settle(c, 'st-peters-street', won(c, {}, 'defeat')).campaign).toBe(c);
    const once = settle(c, 'st-peters-street', won(c)).campaign;
    expect(settle(once, 'st-peters-street', won(once)).campaign).toBe(once);
  });

  it('survives storage, and ignores damaged data', () => {
    const c = newCampaign();
    expect(parseCampaign(JSON.stringify(c))).toEqual(c);
    for (const bad of [null, '', '{', '{}', '{"version":1,"squad":[]}', JSON.stringify({ ...c, squad: [1, 2, 3, 4] })]) expect(parseCampaign(bad)).toBeNull();
  });
});
