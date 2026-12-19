// Bakes mission maps from OpenStreetMap.
//   npm run map                        every recipe in tools/missions
//   npm run map -- st-peters-street    just one
//   npm run map -- --refresh           download again instead of using tools/cache
//   npm run map -- --show              also print the map
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildMission, stringify } from './lib/build.ts';
import type { Recipe } from './lib/build.ts';
import { download } from './lib/osm.ts';
import type { OsmExtract } from './lib/osm.ts';
import { bounds } from './lib/rasterise.ts';

const GROUND: Record<string, string> = { g: ',', w: '~', t: '=' };
const here = import.meta.dirname;
const CACHE = join(here, 'cache');
const OUT = join(here, '..', 'public', 'maps');

const args = process.argv.slice(2);
const wanted = args.filter((a) => !a.startsWith('--'));
const ids = wanted.length ? wanted : readdirSync(join(here, 'missions')).map((f) => f.replace(/\.json$/, ''));

mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });
for (const id of ids) {
  const recipe = JSON.parse(readFileSync(join(here, 'missions', `${id}.json`), 'utf8')) as Recipe;
  const cache = join(CACHE, `${id}.osm.json`);
  let osm: OsmExtract;
  if (existsSync(cache) && !args.includes('--refresh')) {
    osm = JSON.parse(readFileSync(cache, 'utf8')) as OsmExtract;
  } else {
    console.log(`${id}: downloading from OpenStreetMap...`);
    osm = await download(bounds(recipe));
    writeFileSync(cache, JSON.stringify(osm));
  }
  const file = buildMission(recipe, osm);
  writeFileSync(join(OUT, `${id}.json`), stringify(file));
  console.log(
    `${id}: ${recipe.width}×${recipe.height}, ${file.buildings.length} buildings, ${file.props.length} prop tiles, ${file.edges.length} wall edges, rev ${file.rev}`,
  );
  if (args.includes('--show')) {
    const prop = new Map(file.props.map(([x, y, style]) => [`${x},${y}`, style]));
    file.building.forEach((row, y) => {
      const cells = [...row].map((c, x) => {
        const p = prop.get(`${x},${y}`);
        return c !== '.' ? '#' : p ? (p === 'barrier' ? 'x' : p === 'bins' ? 'b' : p === 'bench' ? 'h' : p[0]!) : file.surface[y]![x] === 'r' ? ':' : (GROUND[file.surface[y]![x]!] ?? '.');
      });
      console.log(`${String(y).padStart(3)} ${cells.join('')}`);
    });
  }
}
