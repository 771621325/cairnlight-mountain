// Ordinary encounters are the game: every foe telegraphs its next strike
// (red tiles), and the same position can be answered five ways, each with a
// different price. pricedOptions() computes those prices from the live
// board, so the panel the player reads is the rules, not flavour text.

import { MAP_W, MAP_H } from './world.js';

export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const adjacent = (a, b) => dist(a, b) === 1;

export function tileAt(region, x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return '#';
  return region.tiles[y][x];
}

export function foeAt(region, x, y) {
  return region.foes.find((f) => f.alive && f.x === x && f.y === y) || null;
}

function lineClear(region, a, b) {
  const dx = Math.sign(b.x - a.x);
  const dy = Math.sign(b.y - a.y);
  let x = a.x + dx, y = a.y + dy;
  while (x !== b.x || y !== b.y) {
    if ('#T^'.includes(tileAt(region, x, y))) return false;
    x += dx; y += dy;
  }
  return true;
}

// What this foe will do after your next action, and the tiles it threatens.
export function computeIntent(foe, player, region) {
  if (!foe.alive || foe.stunned > 0) return null;
  const d = dist(foe, player);
  const sameRow = foe.y === player.y;
  const sameCol = foe.x === player.x;
  const hit = (tiles, verb) => ({ tiles, dmg: foe.dmg, verb });
  switch (foe.reach) {
    case 'lunge': // wolf: bites adjacent, lunges two tiles in a line
      if (d === 1) return hit([{ x: player.x, y: player.y }], 'bite');
      if (d === 2 && (sameRow || sameCol) && lineClear(region, foe, player)) {
        return hit([{ x: player.x, y: player.y }], 'lunge');
      }
      return null;
    case 'shot': // crow: a straight shot, the whole line is threatened
      if ((sameRow || sameCol) && d <= 5 && d > 1 && lineClear(region, foe, player)) {
        const tiles = [];
        const dx = Math.sign(player.x - foe.x), dy = Math.sign(player.y - foe.y);
        for (let i = 1; i <= d; i++) tiles.push({ x: foe.x + dx * i, y: foe.y + dy * i });
        return hit(tiles, 'shot');
      }
      if (d === 1) return hit([{ x: player.x, y: player.y }], 'peck');
      return null;
    case 'charge': // goat: charges along its row through your tile
      if (sameRow && d <= 4 && d > 1 && lineClear(region, foe, player)) {
        const tiles = [];
        const dx = Math.sign(player.x - foe.x);
        for (let i = 1; i <= d + 1; i++) tiles.push({ x: foe.x + dx * i, y: foe.y });
        return hit(tiles, 'charge');
      }
      if (d === 1) return hit([{ x: player.x, y: player.y }], 'butt');
      return null;
    case 'curse': // wisp: drains anyone within two tiles
      if (d <= 2) return hit([{ x: player.x, y: player.y }], 'curse-drain');
      return null;
    case 'slam': // stoneback / beast: slow, adjacent, heavy
      if (d === 1) return hit([{ x: player.x, y: player.y }], 'slam');
      return null;
    default:
      return null;
  }
}

export function refreshIntents(state) {
  const region = state.mountain.regions[state.regionIndex];
  for (const foe of region.foes) foe.intent = computeIntent(foe, state.player, region);
}

export function threatenedTiles(state) {
  const region = state.mountain.regions[state.regionIndex];
  const set = new Map();
  for (const foe of region.foes) {
    if (!foe.intent) continue;
    for (const t of foe.intent.tiles) set.set(`${t.x},${t.y}`, foe);
  }
  return set;
}

export function strikeDamage(state, foe) {
  let dmg = 2;
  if (state.gear.has('axe') && ['wolf', 'goat', 'stoneback', 'beast'].includes(foe.kind)) dmg += 2;
  if (foe.prone) dmg += 1;
  return dmg;
}

export function gearCounter(state, foe) {
  // The right gear ends a fight with no fight; the wrong gear does nothing.
  if (foe.kind === 'wolf' && state.gear.has('bell')) return 'bell scatters it';
  if (foe.kind === 'wisp' && state.gear.has('salt')) return 'salt dissolves it';
  if (foe.kind === 'crow' && state.gear.has('lantern')) return 'lantern blinds it';
  if (foe.kind === 'goat' && state.gear.has('axe')) return 'axe hooks its horns: charge cancelled';
  if ((foe.kind === 'stoneback' || foe.kind === 'beast') && state.gear.has('axe')) return 'axe bites deep (+2)';
  return null;
}

function shoveOutcome(state, foe) {
  const region = state.mountain.regions[state.regionIndex];
  const dx = Math.sign(foe.x - state.player.x);
  const dy = Math.sign(foe.y - state.player.y);
  const tx = foe.x + dx, ty = foe.y + dy;
  const tile = tileAt(region, tx, ty);
  if (tile === '~') return 'into the river: it dies, its loot is lost';
  if ('#T^'.includes(tile) || foeAt(region, tx, ty)) return 'into rock: 2 dmg + stunned, intent cancelled';
  if (tile === ':') return 'onto scree: prone, intent cancelled, your next strike +1';
  if (tile === '*') return 'onto ice: it slides away, intent cancelled';
  return 'back one tile: intent cancelled if it leaves reach';
}

// The heart of the game, priced live: one threatening foe, five answers,
// five different costs. The player picks which price to pay.
export function pricedOptions(state) {
  const region = state.mountain.regions[state.regionIndex];
  const threats = region.foes.filter((f) => f.alive && f.intent);
  const near = region.foes.filter((f) => f.alive && dist(f, state.player) <= 2);
  const foe = threats.sort((a, b) => dist(a, state.player) - dist(b, state.player))[0]
    || near.sort((a, b) => dist(a, state.player) - dist(b, state.player))[0];
  if (!foe) return null;
  const p = state.player;
  const intentDmg = foe.intent ? foe.intent.dmg : 0;
  const options = [];
  if (adjacent(p, foe)) {
    const dmg = strikeDamage(state, foe);
    const kills = dmg >= foe.hp;
    options.push({
      key: 'F', label: `Strike ${foe.name}`,
      price: kills
        ? `deals ${dmg}, kills it: no ${foe.intent?.verb || 'strike'} lands`
        : `deals ${dmg} (hp ${foe.hp}->${foe.hp - dmg}), then its ${foe.intent?.verb || 'strike'} lands for ${intentDmg}`,
    });
    options.push({
      key: 'V', label: `Shove ${foe.name}`,
      price: `costs 2 stamina (have ${p.stamina}): ${shoveOutcome(state, foe)}`,
    });
  }
  if (dist(p, foe) <= 2) {
    options.push({
      key: 'P', label: `Pin ${foe.name}`,
      price: state.pitons > 0
        ? `spends 1 of ${state.pitons} pitons: intent cancelled, it loses next turn`
        : 'no pitons left: this answer is closed',
    });
  }
  const counter = gearCounter(state, foe);
  options.push({
    key: 'G', label: counter ? `Gear: ${counter}` : 'Gear counter',
    price: counter
      ? (state.gearCooldown > 0 ? `gear cooling down (${state.gearCooldown} turns)` : 'no damage taken, 4-turn cooldown')
      : `no carried gear answers a ${foe.name} (bell/wolf, salt/wisp, lantern/crow, axe/beast)`,
  });
  options.push({
    key: 'B', label: 'Brace',
    price: foe.intent
      ? `its ${foe.intent.verb} is halved: ${intentDmg} -> ${Math.ceil(intentDmg / 2)} dmg, +2 stamina, you stay put`
      : 'no intent to halve: +2 stamina, you stay put',
  });
  const threat = threatenedTiles(state);
  let safe = 0, danger = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = p.x + dx, ny = p.y + dy;
    const tile = tileAt(region, nx, ny);
    if ('#T^'.includes(tile) || foeAt(region, nx, ny)) continue;
    if (threat.has(`${nx},${ny}`)) danger++; else safe++;
  }
  options.push({
    key: 'Move', label: 'Step off the red',
    price: foe.intent
      ? `${safe} safe step(s), ${danger} still threatened; leaving costs your position, not hp`
      : 'no red tiles: reposition freely before it winds up',
  });
  return { foe, options };
}
