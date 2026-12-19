// Downloads an OpenStreetMap extract from the Overpass API. The request contains only
// the map area. Map data © OpenStreetMap contributors, ODbL.

export interface LatLon {
  lat: number;
  lon: number;
}

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  tags?: Record<string, string>;
  lat?: number;
  lon?: number;
  geometry?: LatLon[];
  members?: { type: string; role: string; geometry?: LatLon[] }[];
}

export interface OsmExtract {
  elements: OsmElement[];
  osm3s?: { timestamp_osm_base?: string };
}

export interface Bounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

const ENDPOINT = 'https://overpass-api.de/api/interpreter';

export function overpassQuery(b: Bounds): string {
  const box = [b.south, b.west, b.north, b.east].map((n) => n.toFixed(5)).join(',');
  const parts = ['building', 'highway', 'barrier', 'leisure', 'landuse', 'natural', 'railway'].flatMap((key) => [
    `way[${key}](${box});`,
    `relation[${key}](${box});`,
  ]);
  return `[out:json][timeout:60];(${parts.join('')}node[natural=tree](${box}););out body geom;`;
}

export const download = (b: Bounds): Promise<OsmExtract> => fetchOverpass(overpassQuery(b));

export async function fetchOverpass(query: string): Promise<OsmExtract> {
  const ask = () =>
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'User-Agent': 'map-tile-tool/1.0' },
      body: new URLSearchParams({ data: query }),
    });
  let res = await ask();
  // The public server is often briefly overloaded; wait properly between tries.
  for (const wait of [20, 45]) {
    if (res.ok || ![429, 502, 503, 504].includes(res.status)) break;
    console.log(`Overpass is busy (${res.status}), trying again in ${wait} s`);
    await new Promise((r) => setTimeout(r, wait * 1000));
    res = await ask();
  }
  if (!res.ok) throw new Error(`Overpass answered ${res.status} ${res.statusText}. Try again in a few minutes.`);
  const data = (await res.json()) as OsmExtract & { remark?: string };
  if (data.remark) throw new Error(`Overpass: ${data.remark}`);
  if (!data.elements?.length) throw new Error('Overpass returned no map data for this area');
  return data;
}
