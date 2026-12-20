// Original line icons, drawn on a 24×24 grid.
const svg = (body: string): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS = {
  shoot: svg('<circle cx="12" cy="12" r="6.5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>'),
  overwatch: svg('<path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  hunker: svg('<path d="M12 3l7.5 2.8v5.4c0 4.8-3.2 7.8-7.5 9.8-4.3-2-7.5-5-7.5-9.8V5.800z"/><path d="M8.500 10.500L12 14l3.500-3.500"/>'),
  reload: svg('<path d="M19.500 12a7.500 7.500 0 1 1-2.400-5.500"/><path d="M19.800 3v4.300h-4.300"/>'),
  grenade: svg('<circle cx="11" cy="14.500" r="6"/><path d="M9 8.500V5.500h4v3M13 6h3.500l2.500 3.500"/>'),
  heal: svg('<rect x="3.500" y="6" width="17" height="13" rx="2"/><path d="M9 6V4h6v2M12 9.500v6M9 12.500h6"/>'),
  steady: svg('<path d="M3 9h13l5 2v2H11l-2 5H6l1-5H3z"/><path d="M14 4v2"/>'),
  snapshot: svg('<path d="M13 2L5 13.500h6L10 22l9-12h-6z"/>'),
  suppress: svg('<path d="M3 6h9M3 12h13M3 18h9"/><path d="M17 8l4 4-4 4"/>'),
  revive: svg('<path d="M12 20V6M6 11l6-6 6 6"/><path d="M5 21h14"/>'),
  menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  left: svg('<path d="M15 5l-7 7 7 7"/>'),
  right: svg('<path d="M9 5l7 7-7 7"/>'),
  up: svg('<path d="M5 15l7-7 7 7"/>'),
  down: svg('<path d="M5 9l7 7 7-7"/>'),
  turnLeft: svg('<path d="M4 9h10a5.500 5.500 0 0 1 0 11h-3"/><path d="M8 4.500L3.500 9 8 13.500"/>'),
  turnRight: svg('<path d="M20 9H10a5.500 5.500 0 0 0 0 11h3"/><path d="M16 4.500L20.500 9 16 13.500"/>'),
} as const;

export type IconName = keyof typeof ICONS;
