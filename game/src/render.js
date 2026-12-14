// Rendering: the map is pure ASCII glyphs in a monospace grid, coloured so
// it reads at a glance. Red background = a telegraphed strike lands there
// after your next action. Panels name seed, region, quest, clue and gear.

import { GEAR, QUESTS, REGION_NAMES } from './world.js';
import { pricedOptions, threatenedTiles } from './combat.js';

const TILE_CLASS = {
  '#': 'rock', T: 'pine', '~': 'river', '=': 'bridge', ':': 'scree',
  '*': 'ice', '^': 'peak', '.': 'floor', H: 'home', '?': 'clue',
  '<': 'gate', '>': 'gate', '&': 'quest', O: 'quest', B: 'quest',
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function renderMap(state) {
  const region = state.mountain.regions[state.regionIndex];
  const threat = threatenedTiles(state);
  const itemAt = new Map(region.items.map((i) => [`${i.x},${i.y}`, i]));
  const foeAtMap = new Map(region.foes.filter((f) => f.alive).map((f) => [`${f.x},${f.y}`, f]));
  const rows = [];
  for (let y = 0; y < region.tiles.length; y++) {
    let row = '';
    for (let x = 0; x < region.tiles[y].length; x++) {
      const key = `${x},${y}`;
      let glyph = region.tiles[y][x];
      let cls = TILE_CLASS[glyph] || 'floor';
      const item = itemAt.get(key);
      if (item) { glyph = GEAR[item.kind].glyph; cls = 'item'; }
      const foe = foeAtMap.get(key);
      if (foe) { glyph = foe.glyph; cls = foe.intent ? 'foe-hot' : 'foe'; }
      if (state.player.x === x && state.player.y === y) { glyph = '@'; cls = 'player'; }
      if (threat.has(key) && cls !== 'player') cls += ' threat';
      if (threat.has(key) && cls === 'player') cls = 'player-threat';
      row += `<span class="${cls}">${esc(glyph)}</span>`;
    }
    rows.push(row);
  }
  return rows.join('\n');
}

export function renderRoute(state) {
  return REGION_NAMES.map((name, i) => {
    const mark = i === state.regionIndex ? '[@]' : `[${i + 1}]`;
    return `<span class="${i === state.regionIndex ? 'route-here' : 'route'}">${mark} ${name}</span>`;
  }).join(' <span class="route-arrow">-&gt;</span> ');
}

export function renderQuestPanel(state) {
  const quest = QUESTS[state.mountain.questKind];
  const phase = state.phase === 'return'
    ? 'RETURN: the pass has changed. Reach H in Low Gate.'
    : state.phase === 'done' ? state.outcome : `OUTBOUND: ${quest.title} at Summit Cairn (9/9).`;
  return [
    `<div class="panel-title">QUEST &mdash; seed "${esc(state.mountain.seed)}"</div>`,
    `<div>Region <b>${state.regionIndex + 1}/9 ${REGION_NAMES[state.regionIndex]}</b> &middot; turn ${state.turn}</div>`,
    `<div class="phase">${esc(phase)}</div>`,
    `<div class="clue">${esc(state.mountain.clue)}</div>`,
  ].join('');
}

export function renderGearPanel(state) {
  const carried = [...state.gear].map((g) =>
    `<div><span class="item">${esc(GEAR[g].glyph)}</span> ${GEAR[g].name} &mdash; ${GEAR[g].verb}</div>`);
  const missing = Object.keys(GEAR).filter((g) =>
    !state.gear.has(g) && !['piton', 'food'].includes(g));
  return [
    '<div class="panel-title">GEAR YOU CARRY (decisions, not stats)</div>',
    ...(carried.length ? carried : ['<div>none yet: gear in the pass gates the danger</div>']),
    `<div>p pitons x${state.pitons} (P pins a foe) &middot; % food x${state.food} (1 eats, +5 hp)</div>`,
    missing.length ? `<div class="dim">still in the pass: ${missing.join(', ')}</div>` : '<div class="dim">full kit carried</div>',
  ].join('');
}

export function renderOptionsPanel(state) {
  const priced = pricedOptions(state);
  if (!priced) {
    return '<div class="panel-title">ENCOUNTER</div><div>No foe in reach. ' +
      'When one winds up, its strike shows in <span class="threat-key">red</span> ' +
      'and every answer here gets a price.</div>';
  }
  const { foe, options } = priced;
  const intent = foe.intent
    ? `<span class="intent">${foe.glyph} ${foe.name} will ${foe.intent.verb} for ${foe.intent.dmg} after your next action</span>`
    : `${foe.glyph} ${foe.name} (hp ${foe.hp}/${foe.maxHp}) has no strike wound up`;
  const lines = options.map((o) =>
    `<div class="option"><span class="key">[${o.key}]</span> <b>${esc(o.label)}</b><br><span class="price">${esc(o.price)}</span></div>`);
  return [`<div class="panel-title">ORDINARY ENCOUNTER &mdash; pick your price</div>`,
    `<div>${intent} &middot; foe hp ${foe.hp}/${foe.maxHp}</div>`, ...lines].join('');
}

export function renderStatus(state) {
  const p = state.player;
  const hearts = '#'.repeat(Math.max(0, p.hp)) + '-'.repeat(Math.max(0, p.maxHp - p.hp));
  const changed = state.mountain.regions[state.regionIndex].changed;
  return [
    `<span class="player">@</span> hp ${p.hp}/${p.maxHp} [${hearts}] &middot; stamina ${p.stamina}/6` +
    ` &middot; kills ${state.kills} &middot; gear found ${state.gear.size}/6`,
    changed.length ? `<div class="changed">CHANGED PASS here: ${esc(changed.join('; '))}</div>` : '',
  ].join('');
}

export function renderLog(state) {
  return state.log.slice(-5).map((line) => `<div>${esc(line)}</div>`).join('');
}

export function renderOutcome(state) {
  if (state.phase !== 'done') return '';
  return `<div class="outcome"><div class="outcome-title">${esc(state.outcomeTitle)}</div>` +
    `<div>${esc(state.outcome)}</div>` +
    `<div>seed "${esc(state.mountain.seed)}" &middot; quest ${QUESTS[state.mountain.questKind].title} ` +
    `&middot; reached region ${state.furthest + 1}/9 &middot; ${state.turn} turns &middot; ${state.kills} kills ` +
    `&middot; gear ${[...state.gear].join(', ') || 'none'}</div>` +
    '<div>Press R to retry this seed, N for a new mountain.</div></div>';
}
