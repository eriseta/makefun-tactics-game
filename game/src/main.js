// Emberfall Tactics — game logic and state machine. Owns the single state
// object the renderer reads, the player/enemy phase flow, movement and
// attack animation, skills, status ticks, campaign progression across the
// three maps, and the deterministic ?shot= setups used for screenshots
// (real game states, posed mid-battle — never mock art).

import { LEVELS, HEROES, COLS, ROWS } from './data.js';
import { reachableTiles, attackTilesFrom, bestAttackTile, inRange, unitAt, key, manhattan } from './board.js';
import { makeUnit, forecast, applyDamage, heal, addStatus, tickStatuses, gainXp } from './units.js';
import { planEnemyAction, enemyOrder } from './ai.js';
import { drawScene, tileCenter, BUTTONS, TITLE_BUTTONS, END_BUTTONS } from './render.js';
import { attachInput, tileAtPoint, pointInRect } from './input.js';
import { sfx, toggleMute, isMuted, startDrone, stopDrone } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
document.getElementById('fallback')?.remove();

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

const state = {
  screen: 'title', // title | play | levelclear | victory | defeat
  showHelp: false,
  paused: false,
  muted: false,
  levelIndex: 0,
  rows: LEVELS[0].rows,
  units: [],
  titleHeroes: HEROES.map((h) => makeUnit(h.cls, 'hero', 0, 0, h.name)),
  round: 1,
  phase: 'player',
  mode: 'select', // select | moved | skill | forecast
  selected: null,
  panelUnit: null,
  moveTiles: null,
  attackTiles: null,
  skillTiles: null,
  targetable: [],
  pathPreview: null,
  cursor: { x: 2, y: 4 },
  forecastInfo: null,
  forecastLocked: false,
  hint: '',
  log: [],
  particles: [],
  floaters: [],
  projectiles: [],
  banner: null,
  shake: 0,
  busy: false,
  activeEnemy: null,
  turnOrder: [],
  stats: freshStats(),
  carry: null, // hero progression carried into the current map
  levelStartCarry: null,
};
window.__emberfall = state;
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message)));

function freshStats() {
  return { mapsCleared: 0, rounds: 0, kills: 0, damageDealt: 0, damageTaken: 0 };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, SHOT ? Math.min(ms, 30) : ms));
const heroes = () => state.units.filter((u) => u.side === 'hero');
const enemies = () => state.units.filter((u) => u.side === 'enemy');
const aliveHeroes = () => heroes().filter((u) => u.alive);
const aliveEnemies = () => enemies().filter((u) => u.alive);

function logLine(str) {
  state.log.push(str);
  if (state.log.length > 40) state.log.shift();
}

function showBanner(text, sub = '', ms = 1600) {
  state.banner = { text, sub, until: performance.now() + ms };
}

function floater(x, y, str, color = '#ffffff', size = 21) {
  const c = tileCenter(x, y);
  state.floaters.push({ x: c.x, y: c.y - 34, str, color, size, life: 1150 });
}

function burst(x, y, color, count = 16, speed = 130) {
  const c = tileCenter(x, y);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    state.particles.push({
      x: c.x, y: c.y - 8,
      vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 55,
      size: 2 + Math.random() * 3.4, color,
      life: 480 + Math.random() * 420, maxLife: 900,
    });
  }
}

// ------------------------------------------------------------ level setup
function snapshotCarry() {
  const carry = {};
  for (const hero of heroes()) {
    carry[hero.cls] = { level: hero.level, xp: hero.xp, hp: Math.max(1, hero.hp) };
  }
  return carry;
}

function loadLevel(index, carry) {
  const level = LEVELS[index];
  state.levelIndex = index;
  state.rows = level.rows;
  state.carry = carry;
  state.levelStartCarry = carry;
  state.units = [
    ...HEROES.map((h, i) => makeUnit(h.cls, 'hero', level.heroStarts[i][0], level.heroStarts[i][1], h.name, carry?.[h.cls])),
    ...level.enemies.map((e) => makeUnit(e.cls, 'enemy', e.at[0], e.at[1])),
  ];
  state.round = 1;
  state.phase = 'player';
  state.mode = 'select';
  state.busy = false;
  state.activeEnemy = null;
  state.forecastInfo = null;
  state.log = [];
  state.particles = [];
  state.floaters = [];
  state.projectiles = [];
  state.turnOrder = enemyOrder(state.units);
  state.screen = 'play';
  state.paused = false;
  state.showHelp = false;
  logLine(`${level.name} — ${level.objectiveText}`);
  logLine(level.intro);
  showBanner(level.name, level.objectiveText, 1900);
  selectHero(aliveHeroes()[0]);
  state.hint = 'Click a hero, then a blue tile to move. Red tiles show where they can strike; enemies in crosshairs are in reach.';
}

function newCampaign() {
  state.stats = freshStats();
  stopDrone();
  loadLevel(0, null);
}

// ------------------------------------------------------------- selection
function refreshOverlays() {
  const unit = state.selected;
  state.moveTiles = null;
  state.attackTiles = null;
  state.skillTiles = null;
  state.targetable = [];
  state.pathPreview = null;
  if (!unit || !unit.alive || unit.acted || state.phase !== 'player') return;
  if (state.mode === 'skill' && unit.skill) {
    state.skillTiles = skillTargetTiles(unit);
    return;
  }
  const reach = unit.moved ? new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, path: [[unit.x, unit.y]] }]])
    : reachableTiles(state.rows, state.units, unit);
  if (!unit.moved) state.moveTiles = reach;
  state.attackTiles = attackTilesFrom([...reach.values()], unit.range);
  state.targetable = aliveEnemies().filter((foe) =>
    inRange(unit.x, unit.y, foe.x, foe.y, unit.range) ||
    (!unit.moved && bestAttackTile(state.rows, state.units, unit, foe)));
}

function selectHero(unit) {
  if (!unit) return;
  state.selected = unit;
  state.panelUnit = unit;
  state.mode = unit.moved ? 'moved' : 'select';
  state.forecastInfo = null;
  state.forecastLocked = false;
  state.cursor = { x: unit.x, y: unit.y };
  refreshOverlays();
  const foes = state.targetable.length;
  state.hint = unit.acted
    ? `${unit.name} has acted this round.`
    : `${unit.name} the ${unit.title}: blue = move (${unit.move}), red = ${unit.weapon} range ${unit.range.join('-')}.` +
      (foes ? ` ${foes} ${foes === 1 ? 'enemy' : 'enemies'} in reach — click one for a forecast.` : ' No enemy in reach yet.');
}

function clearSelection() {
  state.selected = null;
  state.mode = 'select';
  state.forecastInfo = null;
  state.forecastLocked = false;
  refreshOverlays();
}

// -------------------------------------------------------------- movement
async function animateMove(unit, path) {
  if (!path || path.length < 2) return;
  sfx.move();
  for (let i = 1; i < path.length; i++) {
    const [fx, fy] = path[i - 1];
    const [tx, ty] = path[i];
    const steps = 7;
    for (let s = 1; s <= steps; s++) {
      unit.px = fx + ((tx - fx) * s) / steps;
      unit.py = fy + ((ty - fy) * s) / steps;
      await sleep(16);
    }
  }
  unit.x = path[path.length - 1][0];
  unit.y = path[path.length - 1][1];
  unit.px = unit.x;
  unit.py = unit.y;
  unit.moved = true;
}

async function moveSelectedTo(rec) {
  const unit = state.selected;
  state.busy = true;
  state.moveTiles = null;
  state.attackTiles = null;
  state.targetable = [];
  await animateMove(unit, rec.path);
  state.busy = false;
  state.mode = 'moved';
  refreshOverlays();
  state.cursor = { x: unit.x, y: unit.y };
  state.hint = state.targetable.length
    ? `${unit.name} moved. Click a crosshaired enemy to attack, ★ for ${unit.skill?.name ?? 'skill'}, or Wait.`
    : `${unit.name} moved — no enemy in range. Use a skill or Wait (E).`;
  logLine(`${unit.name} advances to (${unit.x + 1}, ${unit.y + 1}).`);
}

// ---------------------------------------------------------------- combat
function dealDamage(source, target, amount, label) {
  const res = applyDamage(target, amount);
  if (source?.side === 'hero') state.stats.damageDealt += res.dealt;
  if (target.side === 'hero') state.stats.damageTaken += res.dealt;
  if (res.absorbed > 0) floater(target.x, target.y, `shield -${res.absorbed}`, '#8ecae6', 16);
  floater(target.x, target.y, `-${res.dealt}`, target.side === 'hero' ? '#ff8fa3' : '#ffd166', 24);
  burst(target.x, target.y, label === 'fire' ? '#ff8c42' : '#ef476f', 14);
  if (res.died) onDeath(source, target);
  return res;
}

function onDeath(source, target) {
  burst(target.x, target.y, target.color, 30, 180);
  burst(target.x, target.y, '#ffb703', 16, 120);
  sfx.death();
  state.shake = Math.max(state.shake, 5);
  if (target.side === 'enemy') {
    state.stats.kills += 1;
    logLine(`${target.title} is scattered to ash!`);
    if (source?.side === 'hero') awardXp(source, 30);
  } else {
    logLine(`${target.name} the ${target.title} has fallen!`);
  }
  state.turnOrder = enemyOrder(state.units);
}

function awardXp(unit, amount) {
  if (gainXp(unit, amount)) {
    floater(unit.x, unit.y, `LEVEL ${unit.level}!`, '#8ecae6', 22);
    burst(unit.x, unit.y, '#8ecae6', 22, 110);
    sfx.levelup();
    logLine(`${unit.name} reaches level ${unit.level} (+HP, +ATK).`);
  }
}

async function projectile(from, to, color) {
  const a = tileCenter(from.x, from.y);
  const b = tileCenter(to.x, to.y);
  const p = { x: a.x, y: a.y - 18, vx: 0, vy: 0, color };
  state.projectiles.push(p);
  const steps = 11;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    p.x = a.x + (b.x - a.x) * t;
    p.y = a.y - 18 + (b.y - 18 - (a.y - 18)) * t - Math.sin(t * Math.PI) * 26;
    p.vx = (b.x - a.x) / steps * 4;
    p.vy = (b.y - a.y) / steps * 4;
    await sleep(16);
  }
  state.projectiles = state.projectiles.filter((q) => q !== p);
}

async function strike(attacker, defender, isCounter = false) {
  const fc = forecast(state.rows, attacker, defender);
  const ranged = manhattan(attacker.x, attacker.y, defender.x, defender.y) > 1;
  if (ranged) {
    if (attacker.cls === 'archer') sfx.bow();
    else sfx.fire();
    await projectile(attacker, defender, attacker.cls === 'mage' || attacker.cls === 'warden' ? '#ff8c42' : '#ffe3b3');
  } else {
    sfx.sword();
    const dx = Math.sign(defender.x - attacker.x) * 0.34;
    const dy = Math.sign(defender.y - attacker.y) * 0.34;
    attacker.lungeX = dx;
    attacker.lungeY = dy;
    await sleep(130);
    attacker.lungeX = 0;
    attacker.lungeY = 0;
  }
  const roll = Math.random() * 100;
  if (roll > fc.hit) {
    floater(defender.x, defender.y, 'MISS', '#dbe7dc', 19);
    sfx.miss();
    logLine(`${attacker.name} ${isCounter ? 'counters' : 'attacks'} ${defender.name} — miss (${fc.hit}% hit).`);
    return;
  }
  const crit = Math.random() * 100 < fc.crit;
  const dmg = crit ? Math.round(fc.dmg * 1.5) : fc.dmg;
  sfx.hit();
  if (crit) {
    floater(defender.x, defender.y, 'CRIT!', '#ffb703', 22);
    state.shake = Math.max(state.shake, 6);
  }
  logLine(`${attacker.name} ${isCounter ? 'counters' : 'hits'} ${defender.name} for ${dmg}${crit ? ' (crit)' : ''}.`);
  dealDamage(attacker, defender, dmg, attacker.cls === 'mage' ? 'fire' : 'steel');
  if (attacker.side === 'hero') awardXp(attacker, 10);
  // On-hit status passives.
  if (defender.alive) {
    const passive = attacker.passive || (attacker.cls === 'mage' ? 'burn' : null);
    const chance = attacker.cls === 'mage' ? 0.4 : 0.75;
    if (passive && Math.random() < chance) {
      addStatus(defender, passive);
      floater(defender.x, defender.y, passive.toUpperCase(), passive === 'poison' ? '#7bd88f' : '#ff9f45', 16);
      logLine(`${defender.name} is ${passive === 'poison' ? 'poisoned' : 'burning'}!`);
    }
  }
  await sleep(240);
}

async function doAttack(attacker, defender) {
  state.busy = true;
  state.forecastInfo = null;
  state.forecastLocked = false;
  await strike(attacker, defender);
  if (defender.alive && attacker.alive &&
      inRange(defender.x, defender.y, attacker.x, attacker.y, defender.range) &&
      !checkEnd()) {
    await sleep(180);
    await strike(defender, attacker, true);
  }
  state.busy = false;
  if (attacker.side === 'hero') finishHeroAction(attacker);
  else checkEnd();
}

function finishHeroAction(unit) {
  unit.acted = true;
  if (checkEnd()) return;
  const next = aliveHeroes().find((h) => !h.acted);
  if (next) {
    selectHero(next);
  } else {
    clearSelection();
    state.hint = 'Every hero has acted. Ending the turn…';
    setTimeout(() => {
      if (state.screen === 'play' && state.phase === 'player' && !state.busy) endPlayerTurn();
    }, SHOT ? 60 : 750);
  }
}

// ---------------------------------------------------------------- skills
function skillTargetTiles(unit) {
  const kind = unit.skill.kind;
  if (kind === 'mend') {
    const tiles = new Map();
    for (const ally of aliveHeroes()) {
      if (manhattan(unit.x, unit.y, ally.x, ally.y) <= 2) {
        tiles.set(key(ally.x, ally.y), { x: ally.x, y: ally.y });
      }
    }
    return tiles;
  }
  if (kind === 'volley') return attackTilesFrom([unit], [2, 3]);
  if (kind === 'nova') return attackTilesFrom([unit], [1, 2]);
  return new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y }]]);
}

function startSkill() {
  const unit = state.selected;
  if (!unit?.skill || unit.skill.readyIn > 0 || unit.acted || state.busy) return;
  if (unit.skill.kind === 'shield') {
    castShield(unit);
    return;
  }
  state.mode = 'skill';
  state.forecastInfo = null;
  refreshOverlays();
  state.hint = `${unit.skill.name}: ${unit.skill.desc} Click a purple tile (Esc cancels).`;
  sfx.select();
}

async function castShield(unit) {
  state.busy = true;
  unit.skill.readyIn = unit.skill.cd;
  const allies = aliveHeroes().filter((a) => manhattan(unit.x, unit.y, a.x, a.y) <= 1);
  for (const ally of allies) {
    addStatus(ally, 'shield', 8);
    floater(ally.x, ally.y, 'SHIELD 8', '#8ecae6', 17);
    burst(ally.x, ally.y, '#8ecae6', 12, 80);
  }
  sfx.shield();
  logLine(`${unit.name} raises Shield Wall over ${allies.length} ${allies.length === 1 ? 'hero' : 'heroes'}.`);
  await sleep(380);
  state.busy = false;
  finishHeroAction(unit);
}

async function castSkillAt(unit, tx, ty) {
  const kind = unit.skill.kind;
  state.busy = true;
  state.skillTiles = null;
  unit.skill.readyIn = unit.skill.cd;
  if (kind === 'mend') {
    const ally = unitAt(state.units, tx, ty);
    if (ally?.side === 'hero') {
      const healed = heal(ally, 14);
      floater(ally.x, ally.y, `+${healed} HP`, '#a7e8bd', 22);
      burst(ally.x, ally.y, '#a7e8bd', 18, 90);
      sfx.heal();
      logLine(`${unit.name} mends ${ally.name} for ${healed} HP.`);
      awardXp(unit, 12);
    }
  } else if (kind === 'volley' || kind === 'nova') {
    const isNova = kind === 'nova';
    if (isNova) sfx.fire(); else sfx.bow();
    await projectile(unit, { x: tx, y: ty }, isNova ? '#ff8c42' : '#ffe3b3');
    burst(tx, ty, isNova ? '#ff8c42' : '#ffb703', 30, 170);
    state.shake = Math.max(state.shake, 6);
    const victims = aliveEnemies().filter((foe) => manhattan(tx, ty, foe.x, foe.y) <= 1);
    for (const foe of victims) {
      const center = foe.x === tx && foe.y === ty;
      const raw = Math.max(1, unit.atk - foe.def);
      const dmg = isNova ? (center ? raw : Math.ceil(raw / 2)) : Math.max(1, Math.round(raw * 0.7));
      if (Math.random() * 100 <= 92) {
        logLine(`${unit.skill.name} ${center ? 'slams' : 'clips'} ${foe.title} for ${dmg}.`);
        dealDamage(unit, foe, dmg, 'fire');
        if (isNova && foe.alive) addStatus(foe, 'burn');
      } else {
        floater(foe.x, foe.y, 'MISS', '#dbe7dc', 17);
      }
    }
    if (!victims.length) logLine(`${unit.skill.name} scorches empty ground.`);
    awardXp(unit, 12);
  }
  await sleep(320);
  state.busy = false;
  finishHeroAction(unit);
}

// ------------------------------------------------------------ phase flow
function applyStatusTicks(side) {
  const events = tickStatuses(state.rows, state.units, side);
  for (const ev of events) {
    const label = ev.kind === 'scorch' ? 'ember scorch' : ev.kind;
    floater(ev.unit.x, ev.unit.y, `-${ev.amount} ${label}`, ev.kind === 'poison' ? '#7bd88f' : '#ff9f45', 16);
    logLine(`${ev.unit.name} takes ${ev.amount} ${label} damage.`);
    if (ev.died) onDeath(null, ev.unit);
  }
  return events.length > 0;
}

async function endPlayerTurn() {
  if (state.phase !== 'player' || state.busy || state.screen !== 'play') return;
  clearSelection();
  state.phase = 'enemy';
  state.busy = true;
  showBanner('ENEMY PHASE', 'The ash husks move…', 1100);
  sfx.enemyTurn();
  logLine(`— Round ${state.round}: enemy phase —`);
  await sleep(650);
  if (applyStatusTicks('enemy')) await sleep(500);
  if (checkEnd()) { state.busy = false; return; }
  state.turnOrder = enemyOrder(state.units);
  for (const enemy of [...state.turnOrder]) {
    if (!enemy.alive || state.screen !== 'play') continue;
    state.activeEnemy = enemy;
    state.panelUnit = enemy;
    const plan = planEnemyAction(state.rows, state.units, enemy);
    if (plan.tile && (plan.tile.x !== enemy.x || plan.tile.y !== enemy.y)) {
      await animateMove(enemy, plan.tile.path);
      await sleep(120);
    }
    if (plan.type === 'attack' && plan.target.alive && enemy.alive) {
      await strike(enemy, plan.target);
      const hero = plan.target;
      if (hero.alive && enemy.alive && inRange(hero.x, hero.y, enemy.x, enemy.y, hero.range)) {
        await sleep(160);
        await strike(hero, enemy, true);
      }
    }
    if (checkEnd()) { state.busy = false; state.activeEnemy = null; return; }
    await sleep(200);
  }
  state.activeEnemy = null;
  startPlayerPhase();
}

function startPlayerPhase() {
  state.round += 1;
  state.stats.rounds += 1;
  state.phase = 'player';
  state.busy = false;
  for (const hero of heroes()) {
    hero.acted = false;
    hero.moved = false;
    if (hero.skill && hero.skill.readyIn > 0) hero.skill.readyIn -= 1;
  }
  for (const foe of enemies()) foe.moved = false;
  showBanner(`ROUND ${state.round}`, 'Your move, wardens.', 1100);
  sfx.turn();
  logLine(`— Round ${state.round}: player phase —`);
  if (applyStatusTicks('hero')) {
    if (checkEnd()) return;
  }
  state.turnOrder = enemyOrder(state.units);
  const first = aliveHeroes()[0];
  if (first) selectHero(first);
}

// Returns true when the map has ended (and moves to the end screen).
function checkEnd() {
  if (state.screen !== 'play') return true;
  const level = LEVELS[state.levelIndex];
  const bossDown = enemies().some((u) => u.boss && !u.alive);
  const won = level.objective === 'rout' ? aliveEnemies().length === 0 : bossDown;
  if (won) {
    state.stats.mapsCleared = Math.max(state.stats.mapsCleared, state.levelIndex + 1);
    state.carry = snapshotCarry();
    clearSelection();
    sfx.victory();
    state.screen = state.levelIndex >= LEVELS.length - 1 ? 'victory' : 'levelclear';
    logLine(state.screen === 'victory' ? 'The Ash Warden falls — campaign won!' : `${level.name} cleared!`);
    return true;
  }
  if (aliveHeroes().length === 0) {
    clearSelection();
    sfx.defeat();
    state.screen = 'defeat';
    logLine('All four wardens have fallen.');
    return true;
  }
  return false;
}

// ----------------------------------------------------------------- input
async function engageEnemy(foe) {
  const unit = state.selected;
  if (!unit || unit.acted) return;
  if (state.mode === 'forecast' && state.forecastInfo?.defender === foe) {
    const attacker = unit;
    state.mode = 'select';
    await doAttack(attacker, foe);
    return;
  }
  if (!inRange(unit.x, unit.y, foe.x, foe.y, unit.range)) {
    const tile = bestAttackTile(state.rows, state.units, unit, foe);
    if (!tile) {
      sfx.error();
      state.hint = `${foe.title} is out of ${unit.name}'s reach this turn.`;
      return;
    }
    state.busy = true;
    await animateMove(unit, tile.path);
    state.busy = false;
    state.mode = 'moved';
    refreshOverlays();
  }
  state.mode = 'forecast';
  state.forecastLocked = true;
  state.forecastInfo = { attacker: unit, defender: foe, fc: forecast(state.rows, unit, foe) };
  state.panelUnit = foe;
  state.cursor = { x: foe.x, y: foe.y };
  sfx.select();
}

function cancelMode() {
  if (state.showHelp) { state.showHelp = false; return; }
  if (state.paused) { state.paused = false; return; }
  if (state.mode === 'forecast' || state.mode === 'skill') {
    state.forecastInfo = null;
    state.forecastLocked = false;
    if (state.selected) selectHero(state.selected);
    return;
  }
  clearSelection();
  state.hint = 'Click a hero to command them. Tab cycles heroes, Space ends the turn.';
}

function onClick(x, y) {
  startDroneOnce();
  if (state.showHelp) {
    if (pointInRect(x, y, { x: 490, y: 656, w: 300, h: 50 })) state.showHelp = false;
    return;
  }
  if (state.screen === 'title') {
    if (pointInRect(x, y, TITLE_BUTTONS.start)) { sfx.click(); newCampaign(); }
    else if (pointInRect(x, y, TITLE_BUTTONS.help)) state.showHelp = true;
    else if (pointInRect(x, y, TITLE_BUTTONS.mute)) toggleSound();
    return;
  }
  if (state.screen === 'levelclear' || state.screen === 'victory' || state.screen === 'defeat') {
    if (pointInRect(x, y, END_BUTTONS.primary)) {
      sfx.click();
      if (state.screen === 'levelclear') loadLevel(state.levelIndex + 1, state.carry);
      else if (state.screen === 'victory') newCampaign();
      else loadLevel(state.levelIndex, state.levelStartCarry);
    } else if (pointInRect(x, y, END_BUTTONS.secondary)) {
      state.screen = 'title';
    }
    return;
  }
  if (state.paused) {
    if (pointInRect(x, y, { x: 500, y: 400, w: 280, h: 54 })) state.paused = false;
    else if (pointInRect(x, y, { x: 500, y: 468, w: 280, h: 50 })) { state.paused = false; state.screen = 'title'; }
    return;
  }
  // Play-screen buttons first.
  if (pointInRect(x, y, BUTTONS.help)) { state.showHelp = true; return; }
  if (pointInRect(x, y, BUTTONS.mute)) { toggleSound(); return; }
  if (pointInRect(x, y, BUTTONS.pause)) { if (state.phase === 'player' && !state.busy) state.paused = true; return; }
  if (pointInRect(x, y, BUTTONS.restart)) { if (!state.busy) loadLevel(state.levelIndex, state.levelStartCarry); return; }
  if (state.phase !== 'player' || state.busy) return;
  if (pointInRect(x, y, BUTTONS.endTurn)) { endPlayerTurn(); return; }
  if (pointInRect(x, y, BUTTONS.skill)) { startSkill(); return; }
  if (pointInRect(x, y, BUTTONS.wait)) {
    if (state.selected && !state.selected.acted) {
      logLine(`${state.selected.name} holds position.`);
      finishHeroAction(state.selected);
    }
    return;
  }
  const tile = tileAtPoint(x, y);
  if (tile) clickTile(tile.x, tile.y);
}

function clickTile(tx, ty) {
  if (state.phase !== 'player' || state.busy || state.screen !== 'play') return;
  state.cursor = { x: tx, y: ty };
  const clicked = unitAt(state.units, tx, ty);
  if (state.mode === 'skill' && state.selected) {
    if (state.skillTiles?.has(key(tx, ty))) {
      castSkillAt(state.selected, tx, ty);
    } else {
      sfx.error();
      state.hint = 'That tile is outside the skill area — purple tiles only, Esc cancels.';
    }
    return;
  }
  if (clicked?.side === 'enemy') {
    state.panelUnit = clicked;
    if (state.selected && state.targetable.includes(clicked)) {
      engageEnemy(clicked);
    } else if (state.selected) {
      sfx.error();
      state.hint = `${clicked.title} (HP ${clicked.hp}) is beyond ${state.selected.name}'s reach this turn.`;
    } else {
      state.hint = `${clicked.title} — HP ${clicked.hp}/${clicked.maxHp}, ATK ${clicked.atk}, DEF ${clicked.def}. Select a hero to engage.`;
    }
    return;
  }
  if (clicked?.side === 'hero') {
    if (!clicked.acted) {
      sfx.select();
      selectHero(clicked);
    } else {
      state.panelUnit = clicked;
      state.hint = `${clicked.name} has already acted this round.`;
    }
    return;
  }
  if (state.mode === 'forecast') {
    cancelMode();
    return;
  }
  const rec = state.moveTiles?.get(key(tx, ty));
  if (rec && state.selected && !state.selected.moved) {
    moveSelectedTo(rec);
  }
}

function onHover(x, y) {
  if (state.screen !== 'play' || state.paused || state.showHelp) return;
  const tile = tileAtPoint(x, y);
  if (!tile) return;
  state.cursor = tile;
  const hovered = unitAt(state.units, tile.x, tile.y);
  if (hovered) state.panelUnit = hovered;
  else if (state.selected) state.panelUnit = state.selected;
  const rec = state.moveTiles?.get(key(tile.x, tile.y));
  state.pathPreview = rec?.path ?? null;
  // Live forecast preview while hovering a strikeable enemy (not locked).
  if (!state.forecastLocked && state.selected && hovered?.side === 'enemy' &&
      inRange(state.selected.x, state.selected.y, hovered.x, hovered.y, state.selected.range) &&
      state.mode !== 'skill') {
    state.forecastInfo = {
      attacker: state.selected, defender: hovered,
      fc: forecast(state.rows, state.selected, hovered),
    };
  } else if (!state.forecastLocked && state.mode !== 'forecast') {
    state.forecastInfo = null;
  }
}

function toggleSound() {
  state.muted = toggleMute();
  if (!state.muted && state.screen === 'title') startDrone();
}

let droneStarted = false;
function startDroneOnce() {
  if (droneStarted) return;
  droneStarted = true;
  if (state.screen === 'title') startDrone();
}

function onKey(action) {
  startDroneOnce();
  if (action === 'mute') { toggleSound(); return; }
  if (action === 'help') { state.showHelp = !state.showHelp; return; }
  if (state.showHelp) {
    if (action === 'cancel' || action === 'confirm') state.showHelp = false;
    return;
  }
  if (state.screen === 'title') {
    if (action === 'confirm' || action === 'endTurn') newCampaign();
    return;
  }
  if (state.screen !== 'play') {
    if (action === 'confirm') {
      if (state.screen === 'levelclear') loadLevel(state.levelIndex + 1, state.carry);
      else if (state.screen === 'victory') newCampaign();
      else loadLevel(state.levelIndex, state.levelStartCarry);
    }
    if (action === 'cancel') state.screen = 'title';
    return;
  }
  if (action === 'pause') {
    if (state.phase === 'player' && !state.busy) state.paused = !state.paused;
    return;
  }
  if (state.paused) {
    if (action === 'cancel' || action === 'confirm') state.paused = false;
    return;
  }
  const moveCursor = (dx, dy) => {
    state.cursor = {
      x: Math.max(0, Math.min(COLS - 1, state.cursor.x + dx)),
      y: Math.max(0, Math.min(ROWS - 1, state.cursor.y + dy)),
    };
    const hovered = unitAt(state.units, state.cursor.x, state.cursor.y);
    if (hovered) state.panelUnit = hovered;
    const rec = state.moveTiles?.get(key(state.cursor.x, state.cursor.y));
    state.pathPreview = rec?.path ?? null;
  };
  switch (action) {
    case 'up': moveCursor(0, -1); break;
    case 'down': moveCursor(0, 1); break;
    case 'left': moveCursor(-1, 0); break;
    case 'right': moveCursor(1, 0); break;
    case 'confirm':
      if (state.mode === 'forecast' && state.forecastInfo) engageEnemy(state.forecastInfo.defender);
      else clickTile(state.cursor.x, state.cursor.y);
      break;
    case 'cancel': cancelMode(); break;
    case 'cycle': {
      const ready = aliveHeroes().filter((h) => !h.acted);
      if (ready.length) {
        const idx = ready.indexOf(state.selected);
        selectHero(ready[(idx + 1) % ready.length]);
        sfx.select();
      }
      break;
    }
    case 'endTurn': endPlayerTurn(); break;
    case 'skill': startSkill(); break;
    case 'wait':
      if (state.selected && !state.selected.acted && !state.busy && state.phase === 'player') {
        logLine(`${state.selected.name} holds position.`);
        finishHeroAction(state.selected);
      }
      break;
  }
}

attachInput(canvas, { onClick, onHover, onKey });

// ------------------------------------------------------------- frame loop
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastFrame);
  lastFrame = now;
  for (const p of state.particles) {
    p.x += (p.vx * dt) / 1000;
    p.y += (p.vy * dt) / 1000;
    p.vy += (260 * dt) / 1000;
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) {
    f.y -= (34 * dt) / 1000;
    f.life -= dt;
  }
  state.floaters = state.floaters.filter((f) => f.life > 0);
  for (const unit of state.units) {
    if (unit.flash > 0) unit.flash = Math.max(0, unit.flash - dt / 260);
  }
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt / 28);
  drawScene(ctx, state, now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ------------------------------------------------- screenshot pose setups
// ?shot=cover|title|forecast|victory poses a real game state for the entry
// screenshots: units mid-battle with overlays up, a locked damage forecast,
// the title screen, and the campaign-victory statistics screen.
function place(unit, x, y, hp = null) {
  unit.x = x; unit.y = y; unit.px = x; unit.py = y;
  if (hp !== null) unit.hp = hp;
}

function setupShot(kind) {
  if (kind === 'title') {
    state.screen = 'title';
    return;
  }
  if (kind === 'cover') {
    loadLevel(0, null);
    state.banner = null;
    state.round = 2;
    const [knight, archer, mage, cleric] = heroes();
    const foes = enemies();
    place(knight, 6, 4, 29);
    place(archer, 5, 4, 26);
    place(mage, 4, 3, 21);
    place(cleric, 4, 5, 28);
    place(foes[0], 8, 3, 14); // husk
    place(foes[1], 8, 5, 20); // husk
    place(foes[2], 10, 2, 17); // spitter
    place(foes[3], 9, 6, 9); // husk, wounded
    place(foes[4], 9, 4, 24); // brute on the road
    place(foes[5], 10, 7, 17); // spitter
    addStatus(knight, 'shield', 8);
    addStatus(foes[0], 'burn');
    addStatus(foes[4], 'poison');
    knight.acted = false;
    state.log = [
      'Map 1 — The River Crossing — rout every ash husk.',
      'Bram raises Shield Wall over 2 heroes.',
      'Ivo hits Ash husk for 9 — it is burning!',
      'Sella the Archer to act: 4 enemies in reach.',
    ];
    state.stats = { mapsCleared: 0, rounds: 1, kills: 0, damageDealt: 21, damageTaken: 5 };
    selectHero(archer);
    state.cursor = { x: 9, y: 4 };
    state.panelUnit = archer;
    return;
  }
  if (kind === 'forecast') {
    loadLevel(1, {
      knight: { level: 2, xp: 40, hp: 30 },
      archer: { level: 2, xp: 65, hp: 24 },
      mage: { level: 3, xp: 20, hp: 27 },
      cleric: { level: 2, xp: 55, hp: 28 },
    });
    state.banner = null;
    state.round = 3;
    const [knight, archer, mage, cleric] = heroes();
    const foes = enemies();
    place(knight, 5, 6, 27);
    place(archer, 3, 6, 22);
    place(mage, 5, 5, 24);
    place(cleric, 7, 6, 28);
    place(foes[0], 5, 3, 29); // captain on the ember bed
    place(foes[1], 4, 3, 12);
    place(foes[2], 7, 3, 20);
    place(foes[3], 3, 2, 17);
    place(foes[4], 8, 2, 11);
    place(foes[5], 6, 4, 32); // brute — wait, (6,4) is ember; fine, it scorches
    place(foes[6], 6, 7, 20);
    addStatus(knight, 'shield', 5);
    addStatus(mage, 'poison');
    mage.moved = true;
    state.log = [
      'Map 2 — Shrine of Cinders — defeat the husk captain.',
      'Gloam spitter poisons Ivo!',
      'Bram counters Cinder brute for 6.',
      'Ivo lines up Ember Nova on the captain…',
    ];
    state.stats = { mapsCleared: 1, rounds: 6, kills: 6, damageDealt: 88, damageTaken: 31 };
    selectHero(mage);
    state.mode = 'forecast';
    state.forecastLocked = true;
    state.forecastInfo = { attacker: mage, defender: foes[0], fc: forecast(state.rows, mage, foes[0]) };
    state.panelUnit = foes[0];
    state.cursor = { x: 5, y: 3 };
    return;
  }
  if (kind === 'victory') {
    loadLevel(2, {
      knight: { level: 4, xp: 30, hp: 33 },
      archer: { level: 4, xp: 70, hp: 29 },
      mage: { level: 5, xp: 10, hp: 30 },
      cleric: { level: 3, xp: 85, hp: 31 },
    });
    state.banner = null;
    const [knight, archer, mage, cleric] = heroes();
    place(knight, 8, 4, 22);
    place(archer, 7, 3, 18);
    place(mage, 7, 5, 14);
    place(cleric, 8, 6, 26);
    state.stats = { mapsCleared: 3, rounds: 14, kills: 21, damageDealt: 342, damageTaken: 118 };
    state.screen = 'victory';
    return;
  }
  state.screen = 'title';
}

if (SHOT) setupShot(SHOT);
else state.screen = 'title';
state.muted = isMuted();
