// Emberfall Tactics — enemy decision making. Each enemy, on its phase,
// scores every hero it could reach and attack this turn by expected damage,
// kill potential and counter-attack risk, then either strikes the best
// target from the best tile or advances toward the nearest hero through
// cover. Bosses are a little bolder: they discount counter risk.

import { bestAdvanceTile, bestAttackTile, manhattan } from './board.js';
import { forecast } from './units.js';

export function planEnemyAction(rows, units, enemy) {
  const heroes = units.filter((u) => u.alive && u.side === 'hero');
  if (!heroes.length) return { type: 'wait' };

  let best = null;
  for (const hero of heroes) {
    const tile = bestAttackTile(rows, units, enemy, hero);
    if (!tile) continue;
    // Forecast from the tile the enemy would stand on, not its current one.
    const ghost = { ...enemy, x: tile.x, y: tile.y };
    const fc = forecast(rows, ghost, hero);
    const expected = (fc.dmg * fc.hit) / 100;
    let score = expected * 10;
    if (fc.dmg >= hero.hp) score += 90; // finishing blow
    score += (1 - hero.hp / hero.maxHp) * 22; // focus the wounded
    if (hero.cls === 'cleric') score += 10; // silence the healer
    if (hero.cls === 'mage') score += 6;
    if (fc.counter) {
      const counterRisk = (fc.counter.dmg * fc.counter.hit) / 100;
      score -= counterRisk * (enemy.boss ? 3 : 6);
      if (fc.counter.dmg >= enemy.hp) score -= enemy.boss ? 25 : 55;
    }
    score -= tile.cost * 0.8;
    if (!best || score > best.score) best = { type: 'attack', target: hero, tile, score };
  }
  if (best) return best;

  // Nobody in reach: advance on the nearest hero (clerics draw a crowd).
  const sorted = [...heroes].sort((a, b) => {
    const da = manhattan(enemy.x, enemy.y, a.x, a.y) - (a.cls === 'cleric' ? 1 : 0);
    const db = manhattan(enemy.x, enemy.y, b.x, b.y) - (b.cls === 'cleric' ? 1 : 0);
    return da - db;
  });
  const tile = bestAdvanceTile(rows, units, enemy, sorted[0]);
  if (tile && (tile.x !== enemy.x || tile.y !== enemy.y)) {
    return { type: 'advance', tile, target: sorted[0] };
  }
  return { type: 'wait' };
}

// Order enemies act in: ranged first (they soften targets), then melee,
// bosses last so their guards screen them. The turn-order bar uses the
// same ordering so the player can plan around it.
export function enemyOrder(units) {
  const rank = (u) => (u.boss ? 3 : u.range[0] > 1 ? 0 : u.cls === 'brute' ? 2 : 1);
  return units
    .filter((u) => u.alive && u.side === 'enemy')
    .sort((a, b) => rank(a) - rank(b) || a.id - b.id);
}
