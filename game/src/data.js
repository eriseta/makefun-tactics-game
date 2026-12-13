// Emberfall Tactics — static game data: terrain, unit classes and the three
// campaign maps. Everything here is original: names, numbers and layouts were
// written for this game. The board is 12 x 9 tiles on every map.

// Terrain keyed by the character used in the map strings below.
// cost: movement points to enter (99 = impassable). def/evade: bonuses a unit
// standing on the tile gets when attacked. ember tiles scorch whoever starts
// their side's turn standing on them.
export const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, def: 0, evade: 0, base: '#4a7d5a', speck: '#5a9069' },
  '=': { name: 'Old road', cost: 1, def: 0, evade: 0, base: '#9a7f57', speck: '#ac9168' },
  F: { name: 'Pine forest', cost: 2, def: 1, evade: 20, base: '#33684c', speck: '#407a5a' },
  M: { name: 'Crag', cost: 3, def: 2, evade: 10, base: '#5d6670', speck: '#6d7782' },
  '~': { name: 'River', cost: 99, def: 0, evade: 0, base: '#1f5f74', speck: '#2a7590' },
  R: { name: 'Ruins', cost: 1, def: 2, evade: 15, base: '#7a7264', speck: '#8a8172' },
  E: { name: 'Ember bed', cost: 1, def: 0, evade: 0, base: '#6e3a26', speck: '#8a4a2c', scorch: 3 },
};

export const COLS = 12;
export const ROWS = 9;

// Unit classes. range is [min, max] in Manhattan tiles. skill.cd is the
// cooldown in rounds after use. passive names an on-hit status the class
// inflicts. Colors drive the canvas silhouettes in render.js.
export const CLASSES = {
  knight: {
    title: 'Knight', weapon: 'Emberbrand sword', hp: 34, atk: 11, def: 6, spd: 5,
    move: 5, range: [1, 1], color: '#e8b34b', dark: '#8a5a1d', plume: '#c8452c',
    skill: { name: 'Shield Wall', cd: 3, kind: 'shield', desc: 'Shield self + adjacent allies for 8.' },
  },
  archer: {
    title: 'Archer', weapon: 'Yew longbow', hp: 26, atk: 10, def: 3, spd: 9,
    move: 5, range: [2, 3], color: '#7fb069', dark: '#3d5a34', plume: '#e8b34b',
    skill: { name: 'Ember Volley', cd: 3, kind: 'volley', desc: 'Rain arrows on a tile (range 2-3): target + neighbours take 70% damage.' },
  },
  mage: {
    title: 'Mage', weapon: 'Cinder staff', hp: 24, atk: 13, def: 2, spd: 6,
    move: 4, range: [1, 2], color: '#9b5de5', dark: '#4a2a72', plume: '#f15bb5',
    skill: { name: 'Ember Nova', cd: 4, kind: 'nova', desc: 'Blast a tile (range 1-2): full damage, neighbours half, all burn.' },
  },
  cleric: {
    title: 'Cleric', weapon: 'Dawn mace', hp: 28, atk: 8, def: 4, spd: 7,
    move: 5, range: [1, 1], color: '#f1fa8c', dark: '#8a7a2d', plume: '#ffffff',
    skill: { name: 'Mend', cd: 2, kind: 'mend', desc: 'Heal an ally within 2 tiles for 14 HP.' },
  },
  husk: {
    title: 'Ash husk', weapon: 'Rusty cleaver', hp: 20, atk: 9, def: 2, spd: 4,
    move: 4, range: [1, 1], color: '#8d99ae', dark: '#454f5e', plume: '#2b2d42',
  },
  spitter: {
    title: 'Gloam spitter', weapon: 'Venom spit', hp: 17, atk: 8, def: 1, spd: 6,
    move: 4, range: [2, 2], color: '#57a773', dark: '#2d5a3d', plume: '#d8f3dc',
    passive: 'poison',
  },
  brute: {
    title: 'Cinder brute', weapon: 'Slag maul', hp: 32, atk: 12, def: 4, spd: 3,
    move: 4, range: [1, 1], color: '#c1666b', dark: '#6e3538', plume: '#3a1d1f',
  },
  captain: {
    title: 'Husk captain', weapon: 'Grave halberd', hp: 36, atk: 12, def: 5, spd: 6,
    move: 5, range: [1, 1], color: '#e07a5f', dark: '#7a3b28', plume: '#f2cc8f', boss: true,
  },
  warden: {
    title: 'The Ash Warden', weapon: 'Gatekeeper axe', hp: 48, atk: 14, def: 6, spd: 5,
    move: 5, range: [1, 2], color: '#ef476f', dark: '#6e1f38', plume: '#ffd166', boss: true,
    passive: 'burn',
  },
};

// The four heroes, in turn-order-bar order. Names and epithets are the game's
// own; stats come from CLASSES, levels and XP persist across maps.
export const HEROES = [
  { cls: 'knight', name: 'Bram', epithet: 'the Bulwark' },
  { cls: 'archer', name: 'Sella', epithet: 'the Farshot' },
  { cls: 'mage', name: 'Ivo', epithet: 'the Cinderhand' },
  { cls: 'cleric', name: 'Maren', epithet: 'the Dawnkeeper' },
];

// Three maps. objective 'rout' = defeat every enemy; 'boss' = defeat the
// marked boss (the rest may live). heroStarts/enemies are [x, y] tiles.
export const LEVELS = [
  {
    name: 'Map 1 — The River Crossing',
    objective: 'rout',
    objectiveText: 'Rout every ash husk east of the river.',
    intro: 'The bridge is the only dry crossing. Hold it, then push east.',
    rows: [
      '..FF..~~..MM',
      '.F....~~.F.M',
      '....F.~~....',
      '.R....~~.FF.',
      '..==========',
      '.FF...~~..R.',
      '....F.~~....',
      '..R...~~.F..',
      '.F....~~..FF',
    ],
    heroStarts: [[2, 3], [1, 4], [2, 5], [3, 4]],
    enemies: [
      { cls: 'husk', at: [8, 3] },
      { cls: 'husk', at: [9, 5] },
      { cls: 'spitter', at: [10, 2] },
      { cls: 'husk', at: [8, 6] },
      { cls: 'brute', at: [10, 4] },
      { cls: 'spitter', at: [9, 7] },
    ],
  },
  {
    name: 'Map 2 — Shrine of Cinders',
    objective: 'boss',
    objectiveText: 'Defeat the husk captain inside the shrine.',
    intro: 'Ruins give cover; the ember beds at the shrine heart scorch.',
    rows: [
      'FF....FF..MM',
      '.F..RRRR..F.',
      '....R..R....',
      '..F.REER.F..',
      '....REER....',
      '..F.R..R.F..',
      '....RRRR....',
      '.FF......FF.',
      'MM..F..F..MM',
    ],
    heroStarts: [[4, 7], [5, 7], [6, 7], [7, 7]],
    enemies: [
      { cls: 'captain', at: [5, 2] },
      { cls: 'husk', at: [4, 3] },
      { cls: 'husk', at: [7, 3] },
      { cls: 'spitter', at: [3, 2] },
      { cls: 'spitter', at: [8, 2] },
      { cls: 'brute', at: [5, 5] },
      { cls: 'husk', at: [6, 6] },
    ],
  },
  {
    name: "Map 3 — The Warden's Gate",
    objective: 'boss',
    objectiveText: 'Defeat the Ash Warden beyond the gate.',
    intro: 'One gate through the crags. The Warden throws burning axes.',
    rows: [
      'FF...F.MEE..',
      '.F.....MEF..',
      '....R..M..F.',
      '..F....MEE..',
      '....===R===.',
      '.FF....M..R.',
      '....F..MEE..',
      '..R....M.F..',
      '.F..F..M....',
    ],
    heroStarts: [[2, 3], [1, 4], [2, 5], [3, 4]],
    enemies: [
      { cls: 'warden', at: [9, 4] },
      { cls: 'brute', at: [8, 3] },
      { cls: 'brute', at: [8, 5] },
      { cls: 'spitter', at: [10, 2] },
      { cls: 'spitter', at: [10, 6] },
      { cls: 'husk', at: [6, 2] },
      { cls: 'husk', at: [6, 6] },
      { cls: 'husk', at: [9, 7] },
    ],
  },
];

// Status effect definitions: damage ticks at the start of the owner's side
// phase; shield is a pool that absorbs damage before HP.
export const STATUSES = {
  poison: { name: 'Poison', tick: 3, turns: 3, color: '#7bd88f', icon: 'Ps' },
  burn: { name: 'Burn', tick: 4, turns: 2, color: '#ff9f45', icon: 'Bn' },
  shield: { name: 'Shield', tick: 0, turns: 99, color: '#8ecae6', icon: 'Sh' },
};
