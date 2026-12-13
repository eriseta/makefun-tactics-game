// Emberfall Tactics — unit construction and combat math: hit/damage/counter
// forecasts, shield absorption, status effects and hero levelling. The
// forecast shown to the player and the numbers the enemy AI plans with come
// from the same function, so what you see is what the AI sees.

import { CLASSES, STATUSES } from './data.js';
import { terrainAt, inRange } from './board.js';

let nextId = 1;

// Build a live unit from a class key. `carry` restores a hero's level/XP and
// boosted stats between maps.
export function makeUnit(cls, side, x, y, name, carry = null) {
  const base = CLASSES[cls];
  const level = carry?.level ?? 1;
  const bonus = level - 1;
  const maxHp = base.hp + bonus * 3;
  return {
    id: nextId++,
    cls,
    side, // 'hero' | 'enemy'
    name: name || base.title,
    title: base.title,
    weapon: base.weapon,
    x, y,
    px: x, py: y, // pixel-space position in tile units, for animation
    maxHp,
    hp: carry ? Math.min(maxHp, carry.hp + 10) : maxHp,
    atk: base.atk + bonus,
    def: base.def + Math.floor(bonus / 2),
    spd: base.spd,
    move: base.move,
    range: base.range,
    color: base.color,
    dark: base.dark,
    plume: base.plume,
    boss: Boolean(base.boss),
    passive: base.passive || null,
    skill: base.skill ? { ...base.skill, readyIn: 0 } : null,
    statuses: {}, // key -> { turns, pool }
    level,
    xp: carry?.xp ?? 0,
    acted: false,
    moved: false,
    alive: true,
    flash: 0, // hit-flash timer for the renderer
    lungeX: 0, lungeY: 0, // attack lunge offset in tile units
  };
}

// Combat forecast for attacker striking defender from the attacker's current
// tile. Hit chance folds in speed difference and the defender's terrain
// cover; damage is attack minus defence and terrain, minimum 1. The counter
// block describes the defender's reply if it survives and the attacker is
// inside the defender's weapon range.
export function forecast(rows, attacker, defender) {
  const cover = terrainAt(rows, defender.x, defender.y);
  const hit = clamp(88 + (attacker.spd - defender.spd) * 2 - cover.evade, 35, 100);
  const dmg = Math.max(1, attacker.atk - defender.def - cover.def);
  const crit = 10;
  let counter = null;
  if (inRange(defender.x, defender.y, attacker.x, attacker.y, defender.range)) {
    const aCover = terrainAt(rows, attacker.x, attacker.y);
    counter = {
      hit: clamp(88 + (defender.spd - attacker.spd) * 2 - aCover.evade, 35, 100),
      dmg: Math.max(1, defender.atk - attacker.def - aCover.def),
    };
  }
  return { hit, dmg, crit, counter, coverName: cover.name };
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Apply raw damage: a shield pool absorbs first. Returns what actually
// reached HP plus whether the unit died.
export function applyDamage(unit, amount) {
  let remaining = amount;
  const shield = unit.statuses.shield;
  let absorbed = 0;
  if (shield && shield.pool > 0) {
    absorbed = Math.min(shield.pool, remaining);
    shield.pool -= absorbed;
    remaining -= absorbed;
    if (shield.pool <= 0) delete unit.statuses.shield;
  }
  unit.hp = Math.max(0, unit.hp - remaining);
  if (unit.hp <= 0) unit.alive = false;
  unit.flash = 1;
  return { dealt: remaining, absorbed, died: !unit.alive };
}

export function heal(unit, amount) {
  const before = unit.hp;
  unit.hp = Math.min(unit.maxHp, unit.hp + amount);
  return unit.hp - before;
}

export function addStatus(unit, kind, pool = 0) {
  const def = STATUSES[kind];
  if (!def) return;
  if (kind === 'shield') {
    const cur = unit.statuses.shield?.pool ?? 0;
    unit.statuses.shield = { turns: def.turns, pool: Math.max(cur, pool) };
  } else {
    unit.statuses[kind] = { turns: def.turns, pool: 0 };
  }
}

// Tick poison/burn and ember-bed scorch at the start of a side's phase.
// Returns events [{unit, kind, amount, died}] for floating text and the log.
export function tickStatuses(rows, units, side) {
  const events = [];
  for (const unit of units) {
    if (!unit.alive || unit.side !== side) continue;
    for (const kind of ['poison', 'burn']) {
      const st = unit.statuses[kind];
      if (!st) continue;
      const amount = STATUSES[kind].tick;
      const res = applyDamage(unit, amount);
      events.push({ unit, kind, amount: res.dealt, died: res.died });
      st.turns -= 1;
      if (st.turns <= 0) delete unit.statuses[kind];
      if (!unit.alive) break;
    }
    if (!unit.alive) continue;
    const ground = terrainAt(rows, unit.x, unit.y);
    if (ground.scorch) {
      const res = applyDamage(unit, ground.scorch);
      events.push({ unit, kind: 'scorch', amount: res.dealt, died: res.died });
    }
  }
  return events;
}

// Heroes gain XP for landing hits and finishing blows; levelling raises
// max HP, attack and (every other level) defence, and heals a little.
export function gainXp(unit, amount) {
  if (unit.side !== 'hero' || !unit.alive) return false;
  unit.xp += amount;
  if (unit.xp < 100) return false;
  unit.xp -= 100;
  unit.level += 1;
  unit.maxHp += 3;
  unit.hp = Math.min(unit.maxHp, unit.hp + 6);
  unit.atk += 1;
  if (unit.level % 2 === 0) unit.def += 1;
  return true;
}

export function statusList(unit) {
  return Object.entries(unit.statuses).map(([kind, st]) => ({
    kind,
    label: kind === 'shield' ? `Sh ${st.pool}` : `${STATUSES[kind].icon} ${st.turns}`,
    color: STATUSES[kind].color,
  }));
}
