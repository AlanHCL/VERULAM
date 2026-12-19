// Main-menu picture, drawn as SVG so it is tiny, sharp at any size and works offline.
// The scene is 2000×1000. Phones held upright see roughly the middle 460 units, so the
// essentials (cathedral tower, centurion, two legionaries) sit there; wider screens see more.

const poly = (pts: string, fill: string, extra = ''): string => `<polygon points="${pts}" fill="${fill}" ${extra}/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, extra = ''): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;

// ---------- The dead legion ----------

interface Kit {
  crest: 'front' | 'side' | 'none';
  shield?: boolean;
  spear?: boolean;
  sword?: boolean;
}

/** One legionary facing us. Feet at (0, 0), about 210 tall. */
function legionary(k: Kit): string {
  const bone = '#d3c8aa';
  const boneDark = '#8f866f';
  const bronze = '#b1873f';
  let s = '';
  if (k.crest === 'side') s += poly('-34,-10 -44,-140 44,-140 38,-10 20,-4 -14,-6', '#4a1714'); // cloak
  for (const d of [-1, 1]) {
    const x = (n: number) => n * d;
    s += poly(`${x(8)},0 ${x(22)},0 ${x(21)},-54 ${x(10)},-54`, d < 0 ? boneDark : bone);
    s += poly(`${x(6)},-8 ${x(24)},-8 ${x(22)},-42 ${x(9)},-42`, d < 0 ? '#7c5e2d' : bronze);
    s += poly(`${x(4)},2 ${x(27)},2 ${x(24)},-8 ${x(6)},-8`, '#3b2819');
  }
  s += poly('-33,-46 -22,-40 -11,-47 0,-41 12,-47 22,-40 33,-46 26,-94 -26,-94', '#8e2c25'); // ragged tunic
  s += poly('0,-41 12,-47 22,-40 33,-46 26,-94 0,-94', '#a63a2e');
  for (let i = -2; i <= 2; i++) s += rect(i * 9 - 3, -92, 6, 30 - Math.abs(i) * 3, i % 2 ? '#5d4022' : '#7a5730') + rect(i * 9 - 2, -66 - Math.abs(i) * 3, 4, 4, bronze);
  s += rect(-28, -99, 56, 9, '#4d3520') + rect(-6, -100, 12, 11, bronze);
  for (let b = 0; b < 5; b++) {
    const y = -99 - b * 11;
    const w = 27 + b * 1.6;
    s += poly(`${-w},${y} ${w},${y} ${w + 1.6},${y - 11} ${-w - 1.6},${y - 11}`, b % 2 ? '#7c8784' : '#5b6664');
    s += poly(`6,${y} ${w},${y} ${w + 1.6},${y - 11} 6,${y - 11}`, b % 2 ? '#a39c86' : '#80806f'); // light from the low sun
  }
  for (const d of [-1, 1]) {
    s += poly(`${d * 47},-124 ${d * 46},-146 ${d * 30},-158 ${d * 22},-150 ${d * 26},-126`, d < 0 ? '#55605e' : '#9a947f');
    s += poly(`${d * 47},-134 ${d * 47},-138 ${d * 25},-142 ${d * 25},-138`, '#39423f');
  }
  // Skull
  s += rect(-6, -164, 12, 12, boneDark);
  s += poly('-16,-190 16,-190 17,-174 11,-166 9,-157 -9,-157 -11,-166 -17,-174', bone);
  s += poly('-16,-190 0,-190 0,-157 -9,-157 -11,-166 -17,-174', '#b5aa8d');
  s += poly('-13,-183 -3,-181 -4,-173 -11,-173', '#14201f') + poly('13,-183 3,-181 4,-173 11,-173', '#14201f');
  s += poly('0,-174 -3,-168 3,-168', '#2a2c28');
  s += `<path d="M-7-162H7M-4-165v6M0-165v6M4-165v6" stroke="#3d3a30" stroke-width="1.300" fill="none"/>`;
  s += '<g class="eyes"><circle cx="-7.500" cy="-178" r="6" fill="url(#vGlow)"/><circle cx="7.500" cy="-178" r="6" fill="url(#vGlow)"/><circle cx="-7.500" cy="-178" r="2.300" fill="#c9ffec"/><circle cx="7.500" cy="-178" r="2.300" fill="#c9ffec"/></g>';
  if (k.crest !== 'none') {
    if (k.crest === 'side') {
      s += poly('-40,-200 -35,-226 -15,-241 15,-241 35,-226 40,-200 18,-206 -18,-206', '#8e2c25');
      s += poly('0,-241 15,-241 35,-226 40,-200 18,-206 0,-206', '#b8402f');
      s += '<path d="M-28-203l-5-20M-14-206l-4-31M14-206l4-31M28-203l5-20M0-206v-34" stroke="#5f1e1b" stroke-width="2"/>';
    } else s += poly('-4,-208 -6,-238 0,-243 6,-238 4,-208', '#b8402f');
    s += poly('-21,-186 -19,-203 -9,-213 9,-213 19,-203 21,-186', '#5f6a68') + poly('3,-186 21,-186 19,-203 9,-213 3,-213', '#a09a84');
    s += poly('-23,-186 23,-186 22,-193 -22,-193', bronze);
    s += poly('-22,-186 -14,-186 -12,-162 -19,-167', '#4c5755') + poly('22,-186 14,-186 12,-162 19,-167', '#8d8873');
  }
  const limb = (d: string) => `<path d="${d}" stroke="${bone}" stroke-width="7.500" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`;
  if (k.spear) {
    s += rect(-61, -205, 6, 209, '#5a3f26') + rect(-59.5, -262, 3, 60, '#8d9693') + poly('-58,-284 -52,-264 -58,-254 -64,-264', '#cfd4cc') + rect(-63, -211, 10, 12, '#3b2819');
    s += limb('M-40-130L-47-100L-58-114') + rect(-64, -120, 12, 11, boneDark);
  }
  if (k.sword) {
    s += limb('M-40-130L-58-112L-60-138') + rect(-69, -147, 18, 5, bronze) + poly('-64,-147 -56,-147 -57,-196 -60,-206 -63,-196', '#c3c8c1') + poly('-60,-147 -56,-147 -57,-196 -60,-206', '#8e9793');
  }
  if (k.shield) {
    const f = (pts: string, c: string) => poly(pts, c, 'stroke="#b1873f" stroke-width="2.500" stroke-linejoin="round"');
    s += f('12,-22 26,-16 26,-128 12,-122', '#641f1b') + f('26,-16 58,-16 58,-128 26,-128', '#96302a') + f('58,-16 72,-22 72,-122 58,-128', '#b8452f');
    s += '<path d="M42-118v26M42-52v26M30-72h-12M54-72h12M33-100l-5-12M51-100l5-12M33-44l-5 12M51-44l5 12" stroke="#d2a552" stroke-width="3"/>';
    s += '<circle cx="42" cy="-72" r="13" fill="#7c5e2d"/><circle cx="44" cy="-74" r="10" fill="#c79a4a"/>';
  } else if (!k.sword || k.crest === 'none') s += limb('M40-130L50-98L46-70') + limb('M46-70l-3 10');
  return s;
}

const use = (id: string, x: number, y: number, scale: number, flip = false): string =>
  `<use href="#${id}" transform="translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})"/>`;

// ---------- The city ----------

const crenels = (x: number, y: number, w: number, n: number, h: number, c: string): string => {
  const step = w / (n * 2 - 1);
  return Array.from({ length: n }, (_, i) => rect(x + i * step * 2, y - h, step, h + 1, c)).join('');
};
const arch = (x: number, y: number, w: number, h: number, c: string): string =>
  `<path d="M${x} ${y}v${-(h - w / 2)}a${w / 2} ${w / 2} 0 0 1 ${w} 0v${h - w / 2}z" fill="${c}"/>`;

/** The Cathedral: a very long low nave and a square Norman tower over the crossing. */
function cathedral(): string {
  const dark = '#22343a';
  const mid = '#2d4349';
  const lit = '#f2b765';
  let s = '';
  s += rect(690, 452, 620, 120, dark) + poly('680,454 700,424 1300,424 1320,454', '#1b2b30'); // nave and roof
  s += rect(902, 410, 196, 160, mid) + poly('892,412 1000,356 1108,412', '#1b2b30'); // transept
  s += rect(938, 262, 124, 180, mid) + rect(1022, 262, 40, 180, '#496067'); // tower
  s += crenels(934, 262, 132, 6, 12, mid) + rect(932, 260, 136, 7, '#3a525a');
  for (const x of [934, 1054]) s += rect(x, 238, 12, 204, '#375058') + poly(`${x - 2},240 ${x + 6},220 ${x + 14},240`, '#1b2b30');
  s += poly('994,256 1000,206 1006,256', '#1b2b30');
  for (const y of [318, 372]) for (const x of [958, 986, 1014]) s += arch(x, y, 17, 34, y === 318 ? '#14212a' : lit);
  for (let x = 712; x < 890; x += 30) s += arch(x, 520, 13, 40, x % 4 ? lit : '#14212a');
  for (let x = 1112; x < 1300; x += 30) s += arch(x, 520, 13, 40, x % 4 ? '#14212a' : lit);
  return s;
}

/** The medieval Clock Tower: slender, battlemented, with a little bell turret. */
function clockTower(x: number, y: number): string {
  let s = rect(x - 34, y - 236, 68, 236, '#33454a') + rect(x + 8, y - 236, 26, 236, '#55686a');
  for (const h of [62, 122, 178]) s += rect(x - 37, y - h, 74, 5, '#5d6d6b');
  s += crenels(x - 37, y - 236, 74, 4, 12, '#3c5055') + rect(x - 38, y - 238, 76, 6, '#5d6d6b');
  s += poly(`${x - 10},${y - 238} ${x - 10},${y - 262} ${x},${y - 292} ${x + 10},${y - 262} ${x + 10},${y - 238}`, '#1b2b30');
  s += `<circle cx="${x}" cy="${y - 150}" r="19" fill="#e9dfc4"/><circle cx="${x}" cy="${y - 150}" r="19" fill="none" stroke="#b1873f" stroke-width="3"/><path d="M${x} ${y - 163}V${y - 150}L${x + 8} ${y - 144}" stroke="#1b2b30" stroke-width="3" fill="none"/>`;
  return s + arch(x - 8, y - 190, 16, 30, '#14212a') + arch(x - 8, y - 72, 16, 34, '#f2b765') + arch(x - 12, y, 24, 46, '#14212a');
}

function houses(): string {
  let s = '';
  const row: [number, number, number, number][] = [
    [40, 120, 92, 0], [150, 96, 70, 1], [236, 130, 84, 2], [350, 100, 96, 0], [468, 118, 76, 1], [566, 90, 90, 2],
    [1400, 104, 92, 1], [1506, 128, 78, 0], [1600, 98, 104, 2], [1722, 122, 84, 1], [1822, 94, 90, 0], [1926, 116, 90, 2],
  ];
  for (const [x, h, w, c] of row) {
    const y = 600;
    const wall = ['#3d4a4b', '#54413b', '#474c48'][c]!;
    s += rect(x, y - h, w, h, wall) + poly(`${x - 6},${y - h} ${x + w / 2},${y - h - 48} ${x + w + 6},${y - h}`, '#1d2a2e');
    for (let i = 0; i < 3; i++) s += rect(x + 12 + i * ((w - 24) / 2.6), y - h + 18, 11, 17, (x + i) % 3 ? '#17242a' : '#f2b765');
  }
  return s;
}

/** Broken Roman wall: flint with bands of red tile. */
function ruin(x: number, flip: boolean): string {
  let s = poly('0,0 0,-150 40,-162 58,-140 96,-148 120,-108 168,-112 190,-70 236,-64 270,0', '#4b5350');
  for (const [y, w] of [[-28, 258], [-72, 188], [-116, 116]] as const) s += rect(0, y, w, 8, '#8f4634');
  s += arch(44, 0, 56, 96, '#1a2629');
  for (let i = 0; i < 26; i++) s += rect((i * 53) % 220, -14 - ((i * 37) % 88), 9, 5, i % 2 ? '#626a63' : '#3b4341');
  return `<g transform="translate(${x} 712) scale(${flip ? -1.25 : 1.25} 1.25)">${s}</g>`;
}

export function titleArt(): string {
  const far: string[] = [];
  for (let i = 0; i < 34; i++) far.push(use(i % 3 ? 'vSpear' : 'vShield', 30 + i * 59 + ((i * 17) % 13), 652 + ((i * 7) % 9), 0.42, i % 2 === 0));
  const mid: string[] = [];
  for (let i = 0; i < 20; i++) {
    const x = 60 + i * 99 + ((i * 29) % 23);
    if (Math.abs(x - 1000) > 45) mid.push(use((['vSpear', 'vSword', 'vShield'] as const)[i % 3]!, x, 722 + ((i * 11) % 14), 0.72, i % 2 === 1));
  }
  const near = [
    use('vShield', 440, 822, 1.2, true), use('vSpear', 575, 812, 1.15), use('vSword', 712, 826, 1.2),
    use('vSword', 1290, 824, 1.2, true), use('vSpear', 1428, 812, 1.15, true), use('vShield', 1566, 824, 1.2),
    use('vSpear', 300, 830, 1.25), use('vSword', 1700, 830, 1.2, true), use('vSpear', 1840, 826, 1.2, true), use('vShield', 150, 826, 1.2, true),
    use('vSpear', 862, 826, 1.28), use('vSpear', 1138, 826, 1.28, true),
  ];
  const mist = (y: number, h: number, o: number) => rect(0, y, 2000, h, 'url(#vMist)', `opacity="${o}"`);
  return `<svg viewBox="0 0 2000 1000" preserveAspectRatio="xMidYMid slice" role="img"
    aria-label="Undead Roman legionaries march on St Albans at dusk, with the Cathedral and Clock Tower behind them">
  <defs>
    <linearGradient id="vSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f1d26"/><stop offset=".34" stop-color="#24454e"/><stop offset=".66" stop-color="#a8573f"/><stop offset="1" stop-color="#eba75c"/></linearGradient>
    <linearGradient id="vMist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d88e5d" stop-opacity="0"/><stop offset=".6" stop-color="#b98a6e"/><stop offset="1" stop-color="#6d7471" stop-opacity="0"/></linearGradient>
    <linearGradient id="vGround" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#39423a"/><stop offset="1" stop-color="#10171a"/></linearGradient>
    <radialGradient id="vSun"><stop offset="0" stop-color="#ffe7b0"/><stop offset=".42" stop-color="#ffd48a"/><stop offset=".44" stop-color="#f3a55c" stop-opacity=".55"/><stop offset="1" stop-color="#f3a55c" stop-opacity="0"/></radialGradient>
    <radialGradient id="vGlow"><stop offset="0" stop-color="#7dffd2"/><stop offset="1" stop-color="#7dffd2" stop-opacity="0"/></radialGradient>
    <g id="vSpear">${legionary({ crest: 'front', spear: true })}</g>
    <g id="vShield">${legionary({ crest: 'front', spear: true, shield: true })}</g>
    <g id="vSword">${legionary({ crest: 'none', sword: true })}</g>
    <g id="vCenturion">${legionary({ crest: 'side', sword: true, shield: true })}</g>
  </defs>
  ${rect(0, 0, 2000, 640, 'url(#vSky)')}
  <circle cx="1000" cy="392" r="400" fill="url(#vSun)"/>
  <g fill="#33535a" opacity=".5"><polygon points="300,190 520,168 760,184 600,200"/><polygon points="1260,150 1500,132 1700,150 1480,164"/><polygon points="60,290 260,276 420,292 240,302"/><polygon points="1560,262 1760,248 1960,266 1760,278"/></g>
  <g stroke="#14212a" stroke-width="3.500" fill="none"><path d="M842 262q9-10 16 0q8-10 17 0M884 232q7-8 13 0q6-8 13 0M1124 250q8-9 14 0q7-9 15 0M1160 284q6-7 11 0q5-7 11 0"/></g>
  <polygon points="0,600 0,560 320,520 640,548 900,498 1140,500 1420,548 1720,516 2000,556 2000,620 0,620" fill="#2a3d3e"/>
  ${cathedral()}
  ${houses()}
  ${clockTower(1352, 606)}
  ${mist(470, 200, 0.75)}
  ${rect(0, 598, 2000, 402, 'url(#vGround)')}
  ${far.join('')}
  ${mist(560, 170, 0.7)}
  ${ruin(170, false)}${ruin(1840, true)}
  ${mid.join('')}
  ${mist(640, 170, 0.5)}
  ${near.join('')}
  ${use('vCenturion', 1000, 846, 1.62)}
  ${mist(780, 180, 0.28)}
</svg>`;
}
