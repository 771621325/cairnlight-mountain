// The mountain: nine connected regions, one quest, one true clue, and gear
// placed so each piece opens the danger after it. Generation is seeded and
// every region keeps a carved walking path from its west gate to its east
// gate, so a run is always crossable with the gear the pass itself gives.

import { makeRng, seedQuestKind } from './rng.js';

export const MAP_W = 36;
export const MAP_H = 19;

export const REGION_NAMES = [
  'Low Gate', 'Pine Shelf', 'River Teeth', 'Scree Bowl', 'Bell Hollow',
  'Ice Teeth', 'Wolf Run', 'Shrine Steps', 'Summit Cairn',
];

export const GEAR = {
  rope:    { glyph: '/', name: 'rope',    verb: 'climb ^ peaks, cross ~ rivers' },
  axe:     { glyph: '\\', name: 'iron axe', verb: 'chop T pines, bite beasts (+2)' },
  lantern: { glyph: '!', name: 'lantern', verb: 'halve wisp curse, blind crows (G)' },
  salt:    { glyph: 's', name: 'salt',    verb: 'dissolve wisps (G), break the curse' },
  bell:    { glyph: 'b', name: 'brass bell', verb: 'scatter wolves (G)' },
  cloak:   { glyph: 'c', name: 'wool cloak', verb: 'no cold drain in regions 7-9' },
  piton:   { glyph: 'p', name: 'piton',   verb: 'pin a foe: cancel its intent (P)' },
  food:    { glyph: '%', name: 'trail food', verb: 'eat to heal 5 (1)' },
};

// Gear is found in this order, one region ahead of the danger it answers.
const GEAR_PLAN = [
  null, 'rope', 'axe', 'lantern', 'salt', 'bell', 'cloak', 'piton', null,
];

export const QUESTS = {
  relic: {
    title: 'Recover the Sun Relic',
    targetGlyph: '&', targetName: 'Sun Relic',
    doneText: 'Relic in your pack. Carry it home to Low Gate.',
  },
  curse: {
    title: 'Break the Bell Curse',
    targetGlyph: 'O', targetName: 'Cursed Bell',
    doneText: 'The bell cracks and goes quiet. Walk home.',
  },
  beast: {
    title: 'Drive out the Great Beast',
    targetGlyph: 'B', targetName: 'Great Beast',
    doneText: 'The beast flees over the ridge. The pass is yours: walk home.',
  },
};

const THEMES = [
  { scatter: [['T', 26], [':', 10], ['#', 8]] },
  { scatter: [['T', 44], [':', 8], ['#', 10]] },
  { scatter: [['#', 14], ['T', 16], [':', 10]] },
  { scatter: [[':', 52], ['#', 18], ['T', 6]] },
  { scatter: [['T', 20], ['#', 16], [':', 14]] },
  { scatter: [['*', 46], ['#', 14], ['^', 8]] },
  { scatter: [['T', 30], [':', 18], ['#', 12]] },
  { scatter: [['#', 22], ['^', 12], [':', 12]] },
  { scatter: [['^', 26], ['#', 16], ['*', 14]] },
];

const FOES_BY_REGION = [
  ['wolf'], ['wolf', 'crow'], ['goat', 'crow'], ['goat', 'stoneback'],
  ['wisp', 'wolf'], ['crow', 'stoneback'], ['wolf', 'wolf', 'crow'],
  ['wisp', 'goat', 'stoneback'], ['wolf', 'crow'],
];

export const FOE_STATS = {
  wolf:      { glyph: 'w', name: 'ridge-wolf', hp: 4, dmg: 2, reach: 'lunge' },
  crow:      { glyph: 'k', name: 'shot-crow',  hp: 3, dmg: 2, reach: 'shot' },
  goat:      { glyph: 'g', name: 'ram-goat',   hp: 5, dmg: 3, reach: 'charge' },
  wisp:      { glyph: 'x', name: 'curse-wisp', hp: 3, dmg: 2, reach: 'curse' },
  stoneback: { glyph: 'S', name: 'stoneback',  hp: 9, dmg: 4, reach: 'slam' },
  beast:     { glyph: 'B', name: 'Great Beast', hp: 14, dmg: 4, reach: 'slam' },
};

function blankRegion(index) {
  const tiles = [];
  for (let y = 0; y < MAP_H; y++) {
    const row = [];
    for (let x = 0; x < MAP_W; x++) {
      const border = x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1;
      row.push(border ? '#' : '.');
    }
    tiles.push(row);
  }
  const gateY = Math.floor(MAP_H / 2);
  tiles[gateY][0] = index === 0 ? '#' : '<';
  tiles[gateY][MAP_W - 1] = index === 8 ? '#' : '>';
  return { index, name: REGION_NAMES[index], tiles, gateY, foes: [], items: [], changed: [] };
}

function carvePath(region, rng) {
  // A wandering corridor west gate -> east gate: the guaranteed way through.
  let y = region.gateY;
  const path = [];
  for (let x = 1; x < MAP_W - 1; x++) {
    region.tiles[y][x] = '.';
    path.push({ x, y });
    const drift = rng.range(-1, 1);
    const ny = Math.max(2, Math.min(MAP_H - 3, y + drift));
    if (ny !== y) { region.tiles[ny][x] = '.'; path.push({ x, y: ny }); y = ny; }
  }
  region.tiles[y][MAP_W - 2] = '.';
  region.tiles[region.gateY][MAP_W - 2] = '.';
  for (let yy = Math.min(y, region.gateY); yy <= Math.max(y, region.gateY); yy++) {
    region.tiles[yy][MAP_W - 2] = '.';
  }
  return path;
}

function scatter(region, rng) {
  for (const [glyph, count] of THEMES[region.index].scatter) {
    for (let i = 0; i < count; i++) {
      const x = rng.range(1, MAP_W - 2);
      const y = rng.range(1, MAP_H - 2);
      if (region.tiles[y][x] === '.') region.tiles[y][x] = glyph;
    }
  }
}

function river(region, rng) {
  // River Teeth (and, flooded, the way back): a ~ band, one = bridge.
  if (region.index !== 2) return;
  const x = rng.range(15, 20);
  for (let y = 1; y < MAP_H - 1; y++) region.tiles[y][x] = '~';
  // The bridge row is the old road: clear it so both banks connect.
  for (let rx = 1; rx < MAP_W - 1; rx++) region.tiles[region.gateY][rx] = '.';
  region.tiles[region.gateY][x] = '=';
  region.bridge = { x, y: region.gateY };
}

function freeSpot(region, rng, avoid) {
  for (let tries = 0; tries < 300; tries++) {
    const x = rng.range(2, MAP_W - 3);
    const y = rng.range(2, MAP_H - 3);
    if (region.tiles[y][x] !== '.') continue;
    if (avoid.some((a) => Math.abs(a.x - x) + Math.abs(a.y - y) < 4)) continue;
    return { x, y };
  }
  return { x: 3, y: region.gateY };
}

export function buildMountain(seedText) {
  const rng = makeRng(seedText);
  const questKind = seedQuestKind(seedText);
  const regions = [];
  for (let i = 0; i < 9; i++) {
    const region = blankRegion(i);
    scatter(region, rng);
    carvePath(region, rng);
    river(region, rng);
    regions.push(region);
  }
  // Home cairn and the true clue stand in Low Gate.
  regions[0].tiles[regions[0].gateY][2] = 'H';
  regions[0].tiles[regions[0].gateY - 2][4] = '?';
  // Gear, one piece per region, off the corridor so it is a small detour.
  const gearSpots = {};
  GEAR_PLAN.forEach((gear, i) => {
    if (!gear) return;
    const spot = freeSpot(regions[i], rng, [{ x: 1, y: regions[i].gateY }]);
    regions[i].items.push({ kind: gear, ...spot });
    gearSpots[gear] = i;
  });
  // Extra consumables reward looking around.
  for (const i of [1, 3, 5, 7]) {
    regions[i].items.push({ kind: 'food', ...freeSpot(regions[i], rng, []) });
    regions[i].items.push({ kind: 'piton', ...freeSpot(regions[i], rng, []) });
  }
  // Ordinary foes: the encounters the game is judged on.
  regions.forEach((region, i) => {
    for (const kind of FOES_BY_REGION[i]) {
      const spot = freeSpot(region, rng, [{ x: 1, y: region.gateY }, { x: MAP_W - 2, y: region.gateY }]);
      region.foes.push(makeFoe(kind, spot.x, spot.y));
    }
  });
  // The quest site: Summit Cairn, ringed by ^ peaks. Rope is the way in.
  const summit = regions[8];
  const site = { x: MAP_W - 6, y: summit.gateY };
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) summit.tiles[site.y + dy][site.x + dx] = '^';
    }
  }
  summit.tiles[site.y][site.x - 2] = '^'; // the rope gap: climbable, never walkable
  summit.tiles[site.y][site.x] = QUESTS[questKind].targetGlyph;
  if (questKind === 'beast') summit.foes.push(makeFoe('beast', site.x, site.y));
  const clue = makeClue(questKind, gearSpots);
  return { seed: String(seedText), questKind, regions, site, clue, gearSpots };
}

export function makeFoe(kind, x, y) {
  const stats = FOE_STATS[kind];
  return {
    kind, x, y, hp: stats.hp, maxHp: stats.hp, dmg: stats.dmg,
    glyph: stats.glyph, name: stats.name, reach: stats.reach,
    intent: null, stunned: 0, prone: false, alive: true,
  };
}

function makeClue(questKind, gearSpots) {
  // The clue never lies: it names the real gear region and the real site.
  const keyGear = questKind === 'curse' ? 'salt' : questKind === 'beast' ? 'axe' : 'rope';
  const gearRegion = REGION_NAMES[gearSpots[keyGear]];
  const target = QUESTS[questKind].targetName;
  return `True clue: the ${target} waits in Summit Cairn (9/9), ringed by ^ peaks. ` +
    `Take the ${keyGear} in ${gearRegion} (${gearSpots[keyGear] + 1}/9) first; ` +
    `rope climbs the ring. Then come home: the pass will not be the one you crossed.`;
}

export function changePassForReturn(mountain, rng) {
  // Backtracking: flood, rockfall, wolves down from the ridge, ice spreads.
  // Each change is kept only if a walking route still exists (checked by BFS),
  // so the way home is harder, never sealed.
  for (const region of mountain.regions) {
    region.changed = [];
    if (region.bridge) {
      const { x, y } = region.bridge;
      region.tiles[y][x] = '~';
      region.changed.push('flood took the bridge (= is now ~: rope crosses)');
    }
    let falls = 0;
    for (let tries = 0; tries < 40 && falls < 5; tries++) {
      const x = rng.range(4, MAP_W - 5);
      const y = rng.range(2, MAP_H - 3);
      if (region.tiles[y][x] !== '.') continue;
      region.tiles[y][x] = '#';
      if (!routeExists(region)) { region.tiles[y][x] = '.'; continue; }
      falls++;
    }
    if (falls) region.changed.push(`rockfall: ${falls} new # blocks on old paths`);
    if (region.index >= 3 && region.index <= 7) {
      const spot = freeSpot(region, rng, [{ x: 1, y: region.gateY }]);
      region.foes.push(makeFoe('wolf', spot.x, spot.y));
      region.changed.push('wolves came down: +1 ridge-wolf here');
    }
    if (region.index >= 5) {
      let ice = 0;
      for (let tries = 0; tries < 30 && ice < 10; tries++) {
        const x = rng.range(2, MAP_W - 3);
        const y = rng.range(2, MAP_H - 3);
        if (region.tiles[y][x] === '.') { region.tiles[y][x] = '*'; ice++; }
      }
      if (ice) region.changed.push('ice spread: * slides you one extra tile');
    }
  }
}

export function routeExists(region) {
  const seen = new Set([`1,${region.gateY}`]);
  const queue = [{ x: 1, y: region.gateY }];
  while (queue.length) {
    const { x, y } = queue.pop();
    if (x >= MAP_W - 2) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      const key = `${nx},${ny}`;
      if (seen.has(key) || nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      const tile = region.tiles[ny][nx];
      if ('#T^~'.includes(tile)) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return false;
}
