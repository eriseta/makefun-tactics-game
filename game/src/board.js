// Emberfall Tactics — board geometry: terrain lookup, Dijkstra movement
// ranges that respect terrain costs and unit blocking, path reconstruction,
// and attack-range tile sets. Pure functions over the level rows and the
// unit list; no rendering or game state lives here.

import { COLS, ROWS, TERRAIN } from './data.js';

export const key = (x, y) => `${x},${y}`;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

export function terrainAt(rows, x, y) {
  if (!inBounds(x, y)) return TERRAIN.M;
  return TERRAIN[rows[y][x]] || TERRAIN['.'];
}

export function unitAt(units, x, y) {
  return units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Every tile a unit can end its move on, with the cheapest cost and the path
// taken. Enemies block passage entirely; allies can be passed through but
// not stopped on. Water (cost 99) is never enterable.
export function reachableTiles(rows, units, unit) {
  const best = new Map();
  const start = key(unit.x, unit.y);
  best.set(start, { x: unit.x, y: unit.y, cost: 0, path: [[unit.x, unit.y]] });
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    const curRec = best.get(key(cur.x, cur.y));
    if (!curRec || cur.cost > curRec.cost) continue;
    for (const [dx, dy] of DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const step = terrainAt(rows, nx, ny).cost;
      if (step >= 99) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > unit.move) continue;
      const k = key(nx, ny);
      const prev = best.get(k);
      if (!prev || cost < prev.cost) {
        best.set(k, { x: nx, y: ny, cost, path: [...curRec.path, [nx, ny]] });
        frontier.push({ x: nx, y: ny, cost });
      }
    }
  }
  // Drop tiles occupied by allies (pass-through only) and keep the start.
  for (const [k, rec] of [...best]) {
    const occupant = unitAt(units, rec.x, rec.y);
    if (occupant && occupant !== unit) best.delete(k);
  }
  return best;
}

// Tiles attackable from any of the given positions with a [min, max] range.
// Used for the red overlay: union over the unit's current tile plus every
// tile it could move to, so the player sees the full threat footprint.
export function attackTilesFrom(positions, range) {
  const [lo, hi] = range;
  const out = new Map();
  for (const pos of positions) {
    for (let dy = -hi; dy <= hi; dy++) {
      for (let dx = -hi; dx <= hi; dx++) {
        const d = Math.abs(dx) + Math.abs(dy);
        if (d < lo || d > hi) continue;
        const x = pos.x + dx;
        const y = pos.y + dy;
        if (inBounds(x, y)) out.set(key(x, y), { x, y });
      }
    }
  }
  return out;
}

// Is target within [min, max] Manhattan range of a position?
export function inRange(fromX, fromY, toX, toY, range) {
  const d = manhattan(fromX, fromY, toX, toY);
  return d >= range[0] && d <= range[1];
}

// Best tile to stand on to attack a target: among reachable tiles (plus the
// current one) that put the target in range, prefer cheap moves, then good
// cover, then distance from other foes. Returns null when unreachable.
// Used by the enemy AI and by click-to-attack shortcuts for heroes.
export function bestAttackTile(rows, units, unit, target) {
  const reach = reachableTiles(rows, units, unit);
  let bestTile = null;
  let bestScore = -Infinity;
  for (const rec of reach.values()) {
    if (!inRange(rec.x, rec.y, target.x, target.y, unit.range)) continue;
    const t = terrainAt(rows, rec.x, rec.y);
    const score = t.def * 3 + t.evade / 10 - rec.cost * 0.6;
    if (score > bestScore) {
      bestScore = score;
      bestTile = rec;
    }
  }
  return bestTile;
}

// The reachable tile that gets a unit closest to a target (for advancing
// when no attack is possible), preferring cover on ties.
export function bestAdvanceTile(rows, units, unit, target) {
  const reach = reachableTiles(rows, units, unit);
  let bestTile = null;
  let bestScore = -Infinity;
  for (const rec of reach.values()) {
    const t = terrainAt(rows, rec.x, rec.y);
    const dist = manhattan(rec.x, rec.y, target.x, target.y);
    const score = -dist * 10 + t.def * 2 + t.evade / 10 - rec.cost * 0.2;
    if (score > bestScore) {
      bestScore = score;
      bestTile = rec;
    }
  }
  return bestTile;
}
