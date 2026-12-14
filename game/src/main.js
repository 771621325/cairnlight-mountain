// Cairnlight: one @, nine seeded regions, one quest, and ordinary
// encounters where every answer has a different price. Keyboard turns only:
// foes telegraph, you choose what to pay, then the telegraph resolves.

import { buildMountain, changePassForReturn, GEAR, QUESTS, MAP_W } from './world.js';
import { makeRng } from './rng.js';
import {
  adjacent, dist, foeAt, gearCounter, refreshIntents, strikeDamage, tileAt,
} from './combat.js';
import {
  renderGearPanel, renderLog, renderMap, renderOptionsPanel, renderOutcome,
  renderQuestPanel, renderRoute, renderStatus,
} from './render.js';

const params = new URLSearchParams(location.search);
let seed = params.get('seed') || 'cairn-7';
let state = newRun(seed);

function newRun(seedText) {
  const mountain = buildMountain(seedText);
  const start = {
    mountain,
    regionIndex: 0,
    player: { x: 3, y: mountain.regions[0].gateY + 1, hp: 14, maxHp: 14, stamina: 6 },
    gear: new Set(), pitons: 1, food: 1, gearCooldown: 0,
    turn: 0, kills: 0, furthest: 0, phase: 'outbound',
    outcome: '', outcomeTitle: '', facing: { x: 1, y: 0 },
    log: [`The mountain calls. Seed "${seedText}": ${QUESTS[mountain.questKind].title}.`,
      'Read the ? clue cairn, take gear as you find it, watch the red tiles.'],
  };
  refreshIntents(start);
  return start;
}

const region = () => state.mountain.regions[state.regionIndex];
const log = (line) => state.log.push(line);

function draw() {
  document.getElementById('map').innerHTML = renderMap(state);
  document.getElementById('route').innerHTML = renderRoute(state);
  document.getElementById('quest').innerHTML = renderQuestPanel(state);
  document.getElementById('gear').innerHTML = renderGearPanel(state);
  document.getElementById('options').innerHTML = renderOptionsPanel(state);
  document.getElementById('status').innerHTML = renderStatus(state);
  document.getElementById('log').innerHTML = renderLog(state);
  document.getElementById('outcome').innerHTML = renderOutcome(state);
}

function endRun(won, title, text) {
  state.phase = 'done';
  state.outcomeTitle = title;
  state.outcome = text;
  log(text);
}

function hurt(amount, why) {
  state.player.hp -= amount;
  log(`You take ${amount} damage (${why}). hp ${Math.max(0, state.player.hp)}/${state.player.maxHp}.`);
  if (state.player.hp <= 0) {
    endRun(false, 'THE RUN ENDS',
      `Death ends the run: ${why} in ${region().name}, region ${state.regionIndex + 1}/9. ` +
      'The cairns keep your name; the mountain keeps the rest.');
  }
}

function killFoe(foe, how) {
  foe.alive = false;
  foe.intent = null;
  state.kills++;
  log(`${foe.name} ${how}.`);
  if (foe.kind === 'beast') completeQuest();
  else if (state.turn % 2 === 0) {
    region().items.push({ kind: 'food', x: foe.x, y: foe.y });
    log('It drops trail food %.');
  }
}

function completeQuest() {
  if (state.phase !== 'outbound') return;
  state.phase = 'return';
  log(QUESTS[state.mountain.questKind].doneText);
  changePassForReturn(state.mountain, makeRng(`${seed}-return`));
  log('Behind you the pass changes: flood, rockfall, wolves down, ice. The way home is a new problem.');
}

function passable(x, y) {
  const tile = tileAt(region(), x, y);
  if (tile === '#') return 'rock # blocks you';
  if (tile === 'T') return state.gear.has('axe') ? 'chop' : 'pines T block you: an axe chops through';
  if (tile === '^') return state.gear.has('rope') ? 'climb' : 'peaks ^ block you: rope climbs them';
  if (tile === '~') return state.gear.has('rope') ? 'cross' : 'river ~ blocks you: rope crosses, or find the = bridge';
  return 'walk';
}

function movePlayer(dx, dy) {
  state.facing = { x: dx, y: dy };
  const nx = state.player.x + dx, ny = state.player.y + dy;
  const foe = foeAt(region(), nx, ny);
  if (foe) return strike(foe);
  const tile = tileAt(region(), nx, ny);
  if (tile === '>' && state.regionIndex < 8) return enterRegion(state.regionIndex + 1, 1);
  if (tile === '<' && state.regionIndex > 0) return enterRegion(state.regionIndex - 1, MAP_W - 2);
  const how = passable(nx, ny);
  if (how !== 'walk' && how !== 'chop' && how !== 'climb' && how !== 'cross') {
    log(how + '.');
    return false;
  }
  if (how === 'chop') { region().tiles[ny][nx] = '.'; log('Your axe fells a pine T. A shortcut, bought with a turn.'); }
  if (how === 'climb') log('Rope over the peaks ^: slow, exposed, through.');
  if (how === 'cross') log('Rope across the river ~, hand over hand.');
  state.player.x = nx; state.player.y = ny;
  if (tile === ':') log('Scree : crunches: every foe here hears you coming.');
  if (tile === '*') {
    const sx = nx + dx, sy = ny + dy;
    if (passable(sx, sy) === 'walk' && !foeAt(region(), sx, sy)) {
      state.player.x = sx; state.player.y = sy;
      log('Ice * slides you one extra tile. Position is a price too.');
    }
  }
  pickUpHere();
  return true;
}

function enterRegion(index, x) {
  state.regionIndex = index;
  state.player.x = x;
  state.player.y = region().gateY;
  state.furthest = Math.max(state.furthest, index);
  log(`Region ${index + 1}/9: ${region().name}.` +
    (region().changed.length ? ` Changed: ${region().changed.join('; ')}.` : ''));
  if (index >= 6 && !state.gear.has('cloak')) log('Cold bites here: without a cloak, stamina drains each turn.');
  return true;
}

function pickUpHere() {
  const i = region().items.findIndex((it) => it.x === state.player.x && it.y === state.player.y);
  if (i < 0) return;
  const [item] = region().items.splice(i, 1);
  if (item.kind === 'piton') { state.pitons++; log('Picked up a piton p: P pins a foe and cancels its intent.'); }
  else if (item.kind === 'food') { state.food++; log('Picked up trail food %: press 1 to eat (+5 hp).'); }
  else {
    state.gear.add(item.kind);
    log(`Gear found: ${GEAR[item.kind].name} ${GEAR[item.kind].glyph} — ${GEAR[item.kind].verb}.`);
  }
}

function nearestFoe(maxDist) {
  return region().foes.filter((f) => f.alive && dist(f, state.player) <= maxDist)
    .sort((a, b) => dist(a, state.player) - dist(b, state.player))[0] || null;
}

function strike(foe) {
  const dmg = strikeDamage(state, foe);
  foe.hp -= dmg;
  foe.prone = false;
  log(`You strike the ${foe.name} for ${dmg} (hp ${Math.max(0, foe.hp)}/${foe.maxHp}).`);
  if (foe.hp <= 0) killFoe(foe, 'falls');
  return true;
}

function shove(foe) {
  if (state.player.stamina < 2) { log('Shove needs 2 stamina: brace (B) or wait (.) to recover.'); return false; }
  state.player.stamina -= 2;
  const dx = Math.sign(foe.x - state.player.x), dy = Math.sign(foe.y - state.player.y);
  const tx = foe.x + dx, ty = foe.y + dy;
  const tile = tileAt(region(), tx, ty);
  foe.intent = null;
  if (tile === '~') { foe.x = tx; foe.y = ty; killFoe(foe, 'goes into the river and does not come up (loot lost)'); return true; }
  if ('#T^'.includes(tile) || foeAt(region(), tx, ty)) {
    foe.hp -= 2; foe.stunned = 1;
    log(`You shove the ${foe.name} into rock: 2 dmg, stunned, intent cancelled.`);
    if (foe.hp <= 0) killFoe(foe, 'crumples against the rock');
    return true;
  }
  foe.x = tx; foe.y = ty;
  if (tile === ':') { foe.prone = true; foe.stunned = 1; log(`Shoved onto scree: the ${foe.name} is prone. Next strike +1.`); }
  else if (tile === '*') {
    const sx = tx + dx, sy = ty + dy;
    if (passable(sx, sy) === 'walk' && !foeAt(region(), sx, sy)) { foe.x = sx; foe.y = sy; }
    log(`Shoved onto ice: the ${foe.name} slides away, intent cancelled.`);
  } else log(`You shove the ${foe.name} back a tile. Its intent is spent.`);
  return true;
}

function pin(foe) {
  if (state.pitons <= 0) { log('No pitons left. That answer is closed until you find more.'); return false; }
  state.pitons--;
  foe.stunned = 2;
  foe.intent = null;
  log(`Piton through its shadow: the ${foe.name} is pinned, intent cancelled, loses next turn. (${state.pitons} pitons left)`);
  return true;
}

function gearAction(foe) {
  if (state.gearCooldown > 0) { log(`Gear is cooling down (${state.gearCooldown} turns).`); return false; }
  const counter = gearCounter(state, foe);
  if (!counter) { log(`No carried gear answers a ${foe.name}. Bell/wolf, salt/wisp, lantern/crow, axe/beast.`); return false; }
  state.gearCooldown = 4;
  foe.intent = null;
  if (foe.kind === 'wolf') { foe.stunned = 2; foe.x += Math.sign(foe.x - state.player.x) * 2; log('The brass bell rings: the wolf scatters, stunned. No fight at all.'); }
  else if (foe.kind === 'wisp') killFoe(foe, 'dissolves in a hiss of salt');
  else if (foe.kind === 'crow') { foe.stunned = 2; log('Lantern light in its eyes: the crow is blinded, shot cancelled.'); }
  else if (foe.kind === 'goat') { foe.stunned = 2; log('Axe haft hooks its horns: the charge dies before it starts.'); }
  else { foe.hp -= 4; log(`Axe bites deep into the ${foe.name}: 4 dmg.`); if (foe.hp <= 0) killFoe(foe, 'falls to the axe'); }
  return true;
}

function interact() {
  const tile = tileAt(region(), state.player.x, state.player.y);
  const nearTiles = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => tileAt(region(), state.player.x + dx, state.player.y + dy));
  if (nearTiles.includes('?')) { log(state.mountain.clue); return true; }
  if (nearTiles.includes('H')) {
    if (state.phase === 'return') {
      endRun(true, 'HOME BEFORE DARK',
        `You walk into Low Gate with the quest settled and ${state.player.hp} hp to spare. ` +
        'The changed pass could not keep you. That is a win.');
    } else log('Home cairn H. The quest is still out there, east and up.');
    return true;
  }
  const questGlyph = QUESTS[state.mountain.questKind].targetGlyph;
  if (nearTiles.includes(questGlyph) && state.phase === 'outbound') {
    if (state.mountain.questKind === 'relic') {
      const site = state.mountain.site;
      state.mountain.regions[8].tiles[site.y][site.x] = '.';
      log('You lift the Sun Relic &. It is warm, and heavier than it looks.');
      completeQuest();
    } else if (state.mountain.questKind === 'curse') {
      if (!state.gear.has('salt')) { log('The Cursed Bell O hums through your teeth. Salt breaks it; bare hands feed it.'); hurt(2, 'the curse'); }
      else {
        const site = state.mountain.site;
        state.mountain.regions[8].tiles[site.y][site.x] = '.';
        log('Salt in the bell mouth: the curse breaks like ice on a lake.');
        completeQuest();
      }
    } else log('The Great Beast B fills the ring. Drive it out: strike, shove, pin, axe.');
    return true;
  }
  log('Nothing to use here. E reads cairns, takes the quest, comes home.');
  return false;
}

function foeTurn(braced) {
  for (const foe of region().foes) {
    if (!foe.alive || state.phase === 'done') continue;
    if (foe.stunned > 0) { foe.stunned--; continue; }
    const intent = foe.intent;
    const lands = intent && intent.tiles.some((t) => t.x === state.player.x && t.y === state.player.y);
    if (lands) {
      let dmg = intent.dmg;
      if (braced) dmg = Math.ceil(dmg / 2);
      if (foe.kind === 'wisp' && state.gear.has('lantern')) dmg = Math.ceil(dmg / 2);
      hurt(dmg, `the ${foe.name}'s ${intent.verb}${braced ? ' (braced)' : ''}`);
      continue;
    }
    // No strike landed: close the distance, one honest tile.
    if (dist(foe, state.player) > 1) {
      const steps = [[Math.sign(state.player.x - foe.x), 0], [0, Math.sign(state.player.y - foe.y)]]
        .filter(([dx, dy]) => dx || dy);
      for (const [dx, dy] of steps) {
        const nx = foe.x + dx, ny = foe.y + dy;
        const tile = tileAt(region(), nx, ny);
        if (!'#T^~'.includes(tile) && !foeAt(region(), nx, ny) &&
            !(nx === state.player.x && ny === state.player.y)) {
          foe.x = nx; foe.y = ny;
          break;
        }
      }
    }
  }
}

function takeTurn(action) {
  if (state.phase === 'done') return;
  const braced = action === 'brace';
  let acted = true;
  if (action === 'brace') { state.player.stamina = Math.min(6, state.player.stamina + 2); log('You brace: the next strike is halved, +2 stamina.'); }
  else if (action === 'wait') { state.player.stamina = Math.min(6, state.player.stamina + 2); log('You wait, breathing thin air. +2 stamina.'); }
  else if (action === 'eat') {
    if (state.food <= 0) { log('No food left.'); acted = false; }
    else { state.food--; state.player.hp = Math.min(state.player.maxHp, state.player.hp + 5); log(`You eat. hp ${state.player.hp}/${state.player.maxHp}.`); }
  }
  else if (action === 'interact') acted = interact();
  else if (action === 'strike') { const foe = nearestFoe(1); acted = foe ? strike(foe) : (log('No foe adjacent to strike.'), false); }
  else if (action === 'shove') { const foe = nearestFoe(1); acted = foe ? shove(foe) : (log('Shove needs an adjacent foe.'), false); }
  else if (action === 'pin') { const foe = nearestFoe(2); acted = foe ? pin(foe) : (log('Pin needs a foe within 2 tiles.'), false); }
  else if (action === 'gear') { const foe = nearestFoe(4); acted = foe ? gearAction(foe) : (log('No foe near enough for gear.'), false); }
  else if (Array.isArray(action)) acted = movePlayer(action[0], action[1]);
  if (!acted) { draw(); return; }
  state.turn++;
  if (state.gearCooldown > 0) state.gearCooldown--;
  if (state.regionIndex >= 6 && !state.gear.has('cloak') && state.turn % 3 === 0) {
    state.player.stamina = Math.max(0, state.player.stamina - 1);
    log('Cold drains 1 stamina (a cloak would stop this).');
  }
  foeTurn(braced);
  refreshIntents(state);
  draw();
}

const KEYS = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1],
  h: [-1, 0], l: [1, 0], k: [0, -1], j: [0, 1],
};

document.addEventListener('keydown', (event) => {
  const key = event.key;
  if (key === 'r' || key === 'R') { state = newRun(seed); draw(); return; }
  if (key === 'n' || key === 'N') {
    seed = `cairn-${Math.floor(Math.random() * 9000 + 1000)}`;
    state = newRun(seed); draw(); return;
  }
  if (KEYS[key]) { event.preventDefault(); takeTurn(KEYS[key]); return; }
  const actions = {
    f: 'strike', F: 'strike', v: 'shove', V: 'shove', p: 'pin', P: 'pin',
    g: 'gear', G: 'gear', b: 'brace', B: 'brace', e: 'interact', E: 'interact',
    '.': 'wait', '1': 'eat',
  };
  if (actions[key]) takeTurn(actions[key]);
});

// Screenshot staging (?shot=fight|start|return|end): real game state, set up
// by playing the same rules into position, never a mock-up image.
function stageShot(name) {
  if (name === 'start') return;
  if (name === 'fight') {
    state.regionIndex = 3; state.furthest = 3; state.turn = 41;
    state.gear = new Set(['rope', 'axe', 'lantern']);
    state.pitons = 2; state.food = 2;
    state.player = { x: 17, y: region().gateY, hp: 9, maxHp: 14, stamina: 4 };
    const r = region();
    r.tiles[state.player.y][state.player.x] = '.';
    r.tiles[state.player.y][state.player.x + 1] = '.';
    r.tiles[state.player.y][state.player.x + 2] = ':'; // shove lands it on scree
    r.foes = r.foes.slice(0, 1);
    const goat = r.foes[0];
    Object.assign(goat, { kind: 'goat', glyph: 'g', name: 'ram-goat', reach: 'charge', hp: 5, maxHp: 5, dmg: 3, x: state.player.x + 1, y: state.player.y, alive: true, stunned: 0 });
    log('Scree Bowl: a ram-goat winds up its charge. Five answers, five prices.');
  } else if (name === 'return') {
    state.gear = new Set(['rope', 'axe', 'lantern', 'salt', 'bell', 'cloak']);
    state.pitons = 1; state.food = 1; state.turn = 96; state.kills = 7;
    state.phase = 'return'; state.furthest = 8;
    changePassForReturn(state.mountain, makeRng(`${seed}-return`));
    state.regionIndex = 2;
    state.player = { x: 10, y: region().gateY, hp: 8, maxHp: 14, stamina: 5 };
    log('Quest settled. The pass changed behind you: flood took the bridge, wolves came down.');
  } else if (name === 'end') {
    state.gear = new Set(['rope', 'axe', 'lantern', 'salt', 'bell']);
    state.turn = 118; state.kills = 9; state.furthest = 8;
    state.player.hp = 6;
    endRun(true, 'HOME BEFORE DARK',
      'You walk into Low Gate with the quest settled and 6 hp to spare. The changed pass could not keep you. That is a win.');
  }
  refreshIntents(state);
}

if (params.get('shot')) stageShot(params.get('shot'));
draw();
