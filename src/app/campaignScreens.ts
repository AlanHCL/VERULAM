// Dialogs for the campaign: city map, squad, promotions, debrief and the ending.
import { perksOf, promotion, rankOf, RANK_XP, RANKS } from '../campaign/campaign';
import type { Campaign, Debrief, Soldier } from '../campaign/campaign';
import { cityHeld, DISTRICTS } from '../campaign/districts';
import { ARCHETYPES } from '../core';
import type { GameState } from '../core';
import { ATTRIBUTION } from '../missions/missions';
import type { Dialog } from '../ui/hud';
import { mapNodes } from '../ui/cityMap';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const role = (s: Pick<Soldier, 'archetype'>) => ARCHETYPES[s.archetype].label;
const waiting = (c: Campaign) => c.squad.filter((s) => promotion(s));

export function campaignScreen(c: Campaign, going: string | null, explorer = false): Dialog {
  const held = DISTRICTS.filter((d) => c.held[d.id] !== undefined).length;
  const done = cityHeld(c);
  const n = waiting(c).length;
  const lead = done
    ? 'The whole city is yours.'
    : explorer
      ? `Explorer mode: go to any district. ${held} of ${DISTRICTS.length} held.`
      : held === 0
      ? 'The Hollow hold the city. Start with the market.'
      : `${held} of ${DISTRICTS.length} districts held. Choose where to go next.`;
  return {
    front: true,
    title: 'St Albans, 2031',
    lead,
    map: mapNodes(c, explorer),
    buttons: [
      ...(going ? [{ act: 'resume', label: `Continue: ${going}`, primary: true }] : []),
      ...(done ? [{ act: 'ending', label: 'How it ended', primary: true }] : []),
      { act: 'squad', label: n ? `Squad (${plural(n, 'promotion')})` : 'Squad', primary: n > 0 && !going },
      ...(held || c.fallen.length ? [{ act: 'newCampaign', label: 'New campaign' }] : []),
      { act: 'mainMenu', label: 'Back' },
    ],
    foot: ATTRIBUTION,
  };
}

export function squadScreen(c: Campaign): Dialog {
  const rows = c.squad.map((s) => {
    const r = rankOf(s);
    const next = RANK_XP[r + 1];
    const perks = perksOf(s).map((p) => `${p.label} (${p.text})`).join(', ');
    return `<li><b>${s.name}</b>, ${role(s)}, ${RANKS[r]}. ${plural(s.kills, 'kill')} in ${plural(s.missions, 'mission')}.${
      next === undefined ? '' : ` ${next - s.xp} experience to ${RANKS[r + 1]}.`
    }${perks ? `<br>${perks}` : ''}</li>`;
  });
  const fallen = c.fallen.slice(-6).map((f) => `${f.name} (${role(f)})`).join(', ');
  return {
    front: true,
    title: 'The squad',
    lead: waiting(c).length ? 'There are promotions to choose.' : 'Soldiers earn 3 experience for each mission won, and 1 for each kill.',
    body: `<ul class="roster">${rows.join('')}</ul>${fallen ? `<p>Remembered: ${fallen}.</p>` : ''}`,
    buttons: [
      ...waiting(c).map((s) => ({ act: 'promote', arg: s.id, label: `Promote ${s.name}`, primary: true })),
      { act: 'campaign', label: 'City map', primary: !waiting(c).length },
    ],
  };
}

/** Two choices first; `pick` is the one waiting to be confirmed. */
export function promotionScreen(c: Campaign, id: string, pick?: string): Dialog | null {
  const s = c.squad.find((x) => x.id === id);
  const choice = s && promotion(s);
  if (!choice) return null;
  const chosen = choice.find((p) => p.id === pick);
  const title = `${s.name}, ${RANKS[s.perks.length + 1]}`;
  if (chosen) {
    return {
      front: true,
      title,
      lead: `${chosen.label}: ${chosen.text}. This cannot be changed later.`,
      buttons: [
        { act: 'takePerk', arg: `${id}:${chosen.id}`, label: `Take ${chosen.label}`, primary: true },
        { act: 'promote', arg: id, label: 'Choose again' },
      ],
    };
  }
  return {
    front: true,
    title,
    lead: `${role(s)}. Every promotion also adds 2 aim. Choose one:`,
    buttons: [...choice.map((p) => ({ act: 'promote', arg: `${id}:${p.id}`, label: `${p.label}: ${p.text}`, primary: true })), { act: 'squad', label: 'Decide later' }],
  };
}

export function debriefScreen(d: Debrief, s: GameState, win: string): Dialog {
  const rows = d.campaign.squad.map((m) => {
    const gone = d.lost.find((l) => l.by === m.name);
    if (gone) return `<li><b>${gone.name}</b> was lost. ${m.name} joins as ${role(m)}.</li>`;
    const u = s.units[m.id];
    const up = d.promoted.includes(m.id) ? ` Promoted to ${RANKS[rankOf(m)]}.` : '';
    return `<li><b>${m.name}</b>: ${plural(u?.kills ?? 0, 'kill')}${u?.life === 'downed' ? ', carried home wounded' : ''}.${up}</li>`;
  });
  const all = cityHeld(d.campaign);
  return {
    title: 'Ground held',
    lead: `${win} It took ${plural(s.turn, 'turn')}.`,
    body: `<ul class="roster">${rows.join('')}</ul>`,
    buttons: [
      ...(all ? [{ act: 'ending', label: 'The city is yours', primary: true }] : []),
      ...(d.promoted.length ? [{ act: 'squad', label: 'Choose promotions', primary: !all }] : []),
      { act: 'campaign', label: 'City map', primary: !all && !d.promoted.length },
    ],
  };
}

export function endingScreen(c: Campaign): Dialog {
  const turns = Object.values(c.held).reduce((a, b) => a + b, 0);
  const fallen = c.fallen.map((f) => f.name).join(', ');
  return {
    front: true,
    title: 'The line held',
    lead: 'The relief train took four hundred people out of the city, and brought the first help in.',
    body: `<p class="brief">On the lawns by the Cathedral the old helmets lie empty in the grass. Nobody has touched them. The bell in the Clock Tower rings at noon now, so that people know the city is still theirs.<br><br>${c.squad.map((s) => s.name).join(', ')} held St Albans in ${plural(turns, 'turn')}.${fallen ? ` They remember ${fallen}.` : ' Everyone who set out came home.'}</p>`,
    buttons: [
      { act: 'campaign', label: 'City map', primary: true },
      { act: 'newCampaign', label: 'New campaign' },
    ],
  };
}

export const newCampaignScreen = (): Dialog => ({
  front: true,
  title: 'Start again?',
  lead: 'This gives up every district you hold, and your squad. It cannot be undone.',
  buttons: [
    { act: 'wipeCampaign', label: 'Start a new campaign' },
    { act: 'campaign', label: 'Keep this one', primary: true },
  ],
});
