// The Verdant Vault — every tuning number, layout box and colour in one
// place. The playfield is a fixed 1280x720 logical area; the renderer
// scales it to the window, so no rule below depends on the screen size.
// The maze view sits on the left, the map-and-HUD panel on the right.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second. */
export const STEP = 1 / 60;

export const LAYOUT = {
  headerHeight: 56,
  mazeView: { x: 24, y: 68, width: 832, height: 628 },
  panel: { x: 880, y: 68, width: 376, height: 628 },
};

/** The three gardens to choose from on the title screen. */
export const DIFFICULTIES = [
  { key: 'sprout', name: 'Sprout', cols: 15, rows: 11, seeds: 3, blurb: 'A gentle garden stroll' },
  { key: 'grove', name: 'Grove', cols: 21, rows: 15, seeds: 5, blurb: 'The classic dusk hedge maze' },
  { key: 'elderwood', name: 'Elderwood', cols: 27, rows: 19, seeds: 7, blurb: 'Deep hedges, long shadows' },
];

export function difficultyByKey(key) {
  for (const difficulty of DIFFICULTIES) if (difficulty.key === key) return difficulty;
  return DIFFICULTIES[1];
}

/** Clearing a maze grows the next one a little, up to a cap. */
export const MAX_LEVEL = 5;
const LEVEL_GROWTH = { cols: 2, rows: 1, maxCols: 33, maxRows: 23 };

export function levelSize(difficulty, level) {
  return {
    cols: Math.min(LEVEL_GROWTH.maxCols, difficulty.cols + (level - 1) * LEVEL_GROWTH.cols),
    rows: Math.min(LEVEL_GROWTH.maxRows, difficulty.rows + (level - 1) * LEVEL_GROWTH.rows),
  };
}

/** The lantern: how far its light reaches (in cells) and how fast a step is. */
export const LANTERN = { radius: 2.7, moveSeconds: 0.13 };

/** Chance a dead end is braided open into a loop while generating. */
export const BRAID_CHANCE = 0.35;

export const PALETTE = {
  backdrop: '#0d1120',
  duskTop: '#232a4d',
  duskMid: '#3a3560',
  duskLow: '#1d2b33',
  soil: '#20291f',
  pathLight: '#7d7a63',
  pathDark: '#6a6752',
  pathLine: '#55523f',
  hedgeBase: '#1e4d2a',
  hedgeDark: '#14351d',
  hedgeLeaf: '#2e7d3f',
  hedgeLeafLight: '#57b368',
  hedgeHighlight: 'rgba(150,225,160,0.28)',
  fogUnseen: 'rgba(5,7,18,0.90)',
  fogSeen: 'rgba(8,10,26,0.40)',
  lanternCore: 'rgba(255,214,140,0.55)',
  lanternGlow: 'rgba(255,180,80,0.16)',
  gateGold: '#f2c94c',
  gateGoldLight: '#ffe9a8',
  gateBeam: 'rgba(255,215,110,0.30)',
  seedCore: '#eaffff',
  seedGlow: '#6fe3ff',
  playerCloak: '#2f8f83',
  playerCloakDark: '#1f655c',
  playerSkin: '#f2c9a0',
  panel: '#141c2e',
  panelBorder: '#3d4a6b',
  panelInset: '#0e1424',
  text: '#eef1f5',
  muted: '#9aa5bd',
  accent: '#f2c94c',
  mapUnseen: '#1a2233',
  mapSeen: '#5d7a4e',
  mapWall: '#22331f',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Best clear times live under one localStorage key per difficulty. */
export const BEST_PREFIX = 'verdant-vault.best.';

/** Seconds as m:ss.t — the run's clock, readable at a glance. */
export function formatTime(seconds) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  const whole = Math.floor(rest);
  const tenth = Math.floor((rest - whole) * 10);
  return `${minutes}:${String(whole).padStart(2, '0')}.${tenth}`;
}
