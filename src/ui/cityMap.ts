// The campaign's city map: real streets, with a marker for each district. The same data is
// drawn as SVG on the page and on a canvas in the headset.
import { DISTRICTS, districtState } from '../campaign/districts';
import type { DistrictState } from '../campaign/districts';
import type { Campaign } from '../campaign/campaign';
import city from '../campaign/city.json';

export const CITY_W = city.width;
export const CITY_H = city.height;

/** Layers from the bottom up: path, fill or stroke colour, line width. */
export const CITY_LAYERS: { d: string; fill?: string; stroke?: string; width?: number }[] = [
  { d: city.paths.parks, fill: '#2c3a2d' },
  { d: city.paths.water, fill: '#2f5566' },
  { d: city.paths.river, stroke: '#2f5566', width: 4 },
  { d: city.paths.lanes, stroke: '#39444a', width: 3 },
  { d: city.paths.roads, stroke: '#5a666b', width: 6 },
  { d: city.paths.rail, stroke: '#8a7a68', width: 3 },
];

export interface MapNode {
  id: string;
  name: string;
  state: DistrictState;
  /** True position on the map, 0 to 1. */
  x: number;
  y: number;
  /** Offset of the button from it, in button widths. */
  nudge: [number, number];
}

export function mapNodes(c: Campaign, explorer = false): MapNode[] {
  const { box } = city;
  return DISTRICTS.map((d) => ({
    id: d.id,
    name: d.name,
    state: districtState(c, d, explorer),
    x: (d.lon - box.west) / (box.east - box.west),
    y: (box.north - d.lat) / (box.north - box.south),
    nudge: d.nudge,
  }));
}

export const STATE_LABEL: Record<DistrictState, string> = { held: 'Held', open: 'Retake', locked: 'Out of reach' };

export function cityMapHtml(nodes: MapNode[]): string {
  const layers = CITY_LAYERS.map((l) =>
    l.fill ? `<path d="${l.d}" fill="${l.fill}"/>` : `<path d="${l.d}" fill="none" stroke="${l.stroke}" stroke-width="${l.width}" stroke-linejoin="round" stroke-linecap="round"/>`,
  ).join('');
  const pins = nodes
    .map((n) => {
      const at = `left:calc(${(n.x * 100).toFixed(2)}% + ${n.nudge[0] * 52}px);top:calc(${(n.y * 100).toFixed(2)}% + ${n.nudge[1] * 52}px)`;
      const inner = `<i></i><b>${n.name}</b><small>${STATE_LABEL[n.state]}</small>`;
      return n.state === 'open'
        ? `<button class="pin open" style="${at}" data-act="brief" data-arg="${n.id}">${inner}</button>`
        : `<div class="pin ${n.state}" style="${at}">${inner}</div>`;
    })
    .join('');
  return `<div class="city"><svg viewBox="0 0 ${CITY_W} ${CITY_H}" aria-hidden="true">${layers}</svg>${pins}</div>`;
}
