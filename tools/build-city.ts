// Bakes the campaign's city map from OpenStreetMap into src/campaign/city.json.
//   npm run city              use tools/cache if it is there
//   npm run city -- --refresh download again
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ATTRIBUTION } from './lib/build.ts';
import { fetchOverpass } from './lib/osm.ts';
import type { LatLon, OsmElement, OsmExtract } from './lib/osm.ts';

const here = import.meta.dirname;
const CACHE = join(here, 'cache', 'city.osm.json');
const BOX = { south: 51.7443, north: 51.7587, west: -0.357, east: -0.3232 };
const WIDTH = 1000;

const perLat = 111_260;
const perLon = 111_320 * Math.cos((((BOX.south + BOX.north) / 2) * Math.PI) / 180);
const scale = WIDTH / ((BOX.east - BOX.west) * perLon);
const HEIGHT = Math.round((BOX.north - BOX.south) * perLat * scale);

type Pt = [number, number];
const project = (p: LatLon): Pt => [(p.lon - BOX.west) * perLon * scale, (BOX.north - p.lat) * perLat * scale];

/** Drops points that barely change the line (Douglas-Peucker). */
function simplify(p: Pt[], tolerance: number): Pt[] {
  if (p.length < 3) return p;
  const [a, b] = [p[0]!, p[p.length - 1]!];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy);
  let [far, at] = [0, 0];
  p.forEach((q, i) => {
    const d = len ? Math.abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / len : Math.hypot(q[0] - a[0], q[1] - a[1]);
    if (d > far) [far, at] = [d, i];
  });
  if (far <= tolerance) return [a, b];
  return [...simplify(p.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(p.slice(at), tolerance)];
}

async function load(): Promise<OsmExtract> {
  if (existsSync(CACHE) && !process.argv.includes('--refresh')) return JSON.parse(readFileSync(CACHE, 'utf8')) as OsmExtract;
  const box = `${BOX.south},${BOX.west},${BOX.north},${BOX.east}`;
  const want = [
    `way[highway~"^(trunk|primary|secondary|tertiary|residential|unclassified|pedestrian)$"](${box});`,
    `way[railway=rail][!service](${box});`,
    ...['way', 'relation'].flatMap((k) => [`${k}[natural=water](${box});`, `${k}[leisure=park][name](${box});`]),
    `way[waterway=river](${box});`,
  ];
  const osm = await fetchOverpass(`[out:json][timeout:60];(${want.join('')});out body geom;`);
  mkdirSync(join(here, 'cache'), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(osm));
  return osm;
}

const layers: Record<'parks' | 'water' | 'river' | 'lanes' | 'roads' | 'rail', string[]> = { parks: [], water: [], river: [], lanes: [], roads: [], rail: [] };
const osm = await load();
const near = ([x, y]: Pt) => x > -60 && y > -60 && x < WIDTH + 60 && y < HEIGHT + 60;
const path = (g: LatLon[], tolerance: number, close = false): string => {
  const pts = g.map(project);
  if (!pts.some(near)) return '';
  const s = simplify(pts, tolerance).map((p) => p.map(Math.round).join(' '));
  return s.length < (close ? 4 : 2) ? '' : `M${s.join('L')}${close ? 'Z' : ''}`;
};
const rings = (e: OsmElement): LatLon[][] => (e.geometry ? [e.geometry] : (e.members ?? []).flatMap((m) => (m.geometry ? [m.geometry] : [])));
for (const e of osm.elements) {
  const t = e.tags ?? {};
  if (t.natural === 'water') for (const r of rings(e)) layers.water.push(path(r, 1.5, true));
  else if (t.leisure === 'park') for (const r of rings(e)) layers.parks.push(path(r, 2.5, true));
  else if (!e.geometry || t.tunnel) continue;
  else if (t.waterway) layers.river.push(path(e.geometry, 2));
  else if (t.railway) layers.rail.push(path(e.geometry, 2));
  else if (t.highway) layers[/residential|unclassified|pedestrian/.test(t.highway) ? 'lanes' : 'roads'].push(path(e.geometry, 2));
}
const out = {
  attribution: ATTRIBUTION,
  box: BOX,
  width: WIDTH,
  height: HEIGHT,
  paths: Object.fromEntries(Object.entries(layers).map(([k, v]) => [k, v.filter(Boolean).join('')])),
};
const file = join(here, '..', 'src', 'campaign', 'city.json');
writeFileSync(file, `${JSON.stringify(out, null, 1)}\n`);
console.log(`city: ${WIDTH}×${HEIGHT}, ${Math.round(JSON.stringify(out).length / 1024)} KB`);
