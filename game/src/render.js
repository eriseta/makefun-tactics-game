// Emberfall Tactics — all canvas drawing. One 1280x800 surface: turn-order
// bar on top, the 12x9 board left, unit/objective panel right, combat log
// bottom-left. Terrain, unit silhouettes, particles and every screen
// (title, help, pause, level-clear, victory, defeat) are drawn in code —
// the game ships zero image assets. Palette: dusk teal ground, ember amber
// highlights, blue movement / red attack overlays.

import { COLS, ROWS, TERRAIN, LEVELS } from './data.js';
import { terrainAt, key } from './board.js';
import { statusList } from './units.js';

export const W = 1280;
export const H = 800;
export const BOARD = { x: 20, y: 74, tile: 62 };
BOARD.w = COLS * BOARD.tile;
BOARD.h = ROWS * BOARD.tile;
export const PANEL_X = 784;
export const PANEL_W = W - PANEL_X - 20;

// Clickable rectangles shared with input.js.
export const BUTTONS = {
  endTurn: { x: PANEL_X, y: 716, w: 224, h: 52, label: 'End Turn  (Space)' },
  skill: { x: PANEL_X + 236, y: 716, w: 118, h: 52, label: 'Skill' },
  wait: { x: PANEL_X + 362, y: 716, w: 114, h: 52, label: 'Wait' },
  help: { x: PANEL_X, y: 656, w: 110, h: 44, label: '? Help' },
  mute: { x: PANEL_X + 122, y: 656, w: 110, h: 44, label: 'Sound' },
  pause: { x: PANEL_X + 244, y: 656, w: 110, h: 44, label: 'Pause' },
  restart: { x: PANEL_X + 366, y: 656, w: 110, h: 44, label: 'Restart' },
};
export const TITLE_BUTTONS = {
  start: { x: 440, y: 470, w: 400, h: 62, label: 'Start Campaign' },
  help: { x: 440, y: 546, w: 400, h: 50, label: 'How to Play' },
  mute: { x: 440, y: 608, w: 400, h: 50, label: 'Sound: On' },
};
export const END_BUTTONS = {
  primary: { x: 440, y: 600, w: 400, h: 58, label: 'Continue' },
  secondary: { x: 440, y: 670, w: 400, h: 48, label: 'Title Screen' },
};

const INK = '#f3e9d2';
const DIM = '#b9c9bd';
const AMBER = '#ffb703';
const PANEL_BG = 'rgba(13, 34, 39, 0.92)';
const PANEL_EDGE = '#2e5a61';

// Deterministic per-tile hash so speckles/trees never shimmer between frames.
function hash(x, y, salt = 0) {
  let n = (x * 374761393 + y * 668265263 + salt * 1274126177) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function panel(ctx, x, y, w, h) {
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = PANEL_BG;
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 'normal', font = 'Georgia, serif') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

function wrap(ctx, str, x, y, maxW, size, color = DIM, lineH = null) {
  ctx.font = `${size}px Georgia, serif`;
  const words = str.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, cy, size, color);
      cy += lineH || size + 5;
      line = word;
    } else line = trial;
  }
  if (line) text(ctx, line, x, cy, size, color);
  return cy;
}

export function tileCenter(x, y) {
  return { x: BOARD.x + (x + 0.5) * BOARD.tile, y: BOARD.y + (y + 0.5) * BOARD.tile };
}

// ---------------------------------------------------------------- terrain
function drawTile(ctx, rows, x, y, t) {
  const ch = rows[y][x];
  const terr = TERRAIN[ch] || TERRAIN['.'];
  const px = BOARD.x + x * BOARD.tile;
  const py = BOARD.y + y * BOARD.tile;
  const s = BOARD.tile;
  // Checkerboard tint so the grid reads at a glance.
  ctx.fillStyle = terr.base;
  ctx.fillRect(px, py, s, s);
  if ((x + y) % 2 === 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.fillRect(px, py, s, s);
  }
  ctx.fillStyle = terr.speck;
  for (let i = 0; i < 5; i++) {
    const sx = px + 6 + hash(x, y, i) * (s - 12);
    const sy = py + 6 + hash(x, y, i + 9) * (s - 12);
    ctx.fillRect(sx, sy, 3, 2);
  }
  if (ch === 'F') drawPines(ctx, px, py, x, y);
  else if (ch === 'M') drawCrag(ctx, px, py, x, y);
  else if (ch === '~') drawRiver(ctx, px, py, x, y, t);
  else if (ch === 'R') drawRuins(ctx, px, py, x, y);
  else if (ch === '=') drawRoad(ctx, px, py, x, y);
  else if (ch === 'E') drawEmber(ctx, px, py, x, y, t);
  ctx.strokeStyle = 'rgba(6, 20, 23, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
}

function drawPines(ctx, px, py, x, y) {
  const spots = [[0.3, 0.62], [0.62, 0.42], [0.48, 0.78]];
  for (let i = 0; i < spots.length; i++) {
    const cx = px + spots[i][0] * BOARD.tile + (hash(x, y, i + 20) - 0.5) * 8;
    const baseY = py + spots[i][1] * BOARD.tile + 12;
    const hgt = 30 + hash(x, y, i + 30) * 10;
    ctx.fillStyle = '#4a3520';
    ctx.fillRect(cx - 2, baseY - 6, 4, 7);
    for (let tier = 0; tier < 3; tier++) {
      const wdt = 22 - tier * 5;
      const ty = baseY - 6 - tier * (hgt / 3.4);
      ctx.fillStyle = tier % 2 ? '#1e4d33' : '#256b45';
      ctx.beginPath();
      ctx.moveTo(cx - wdt / 2, ty);
      ctx.lineTo(cx + wdt / 2, ty);
      ctx.lineTo(cx, ty - hgt / 2.6);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawCrag(ctx, px, py, x, y) {
  const s = BOARD.tile;
  const peak = (cx, baseY, wdt, hgt, shade) => {
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.moveTo(cx - wdt / 2, baseY);
    ctx.lineTo(cx, baseY - hgt);
    ctx.lineTo(cx + wdt / 2, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8eef2';
    ctx.beginPath();
    ctx.moveTo(cx - wdt * 0.16, baseY - hgt * 0.68);
    ctx.lineTo(cx, baseY - hgt);
    ctx.lineTo(cx + wdt * 0.16, baseY - hgt * 0.68);
    ctx.lineTo(cx + wdt * 0.05, baseY - hgt * 0.58);
    ctx.lineTo(cx - wdt * 0.05, baseY - hgt * 0.62);
    ctx.closePath();
    ctx.fill();
  };
  peak(px + s * 0.34, py + s * 0.88, 40, 40 + hash(x, y, 3) * 8, '#4c565f');
  peak(px + s * 0.68, py + s * 0.9, 34, 30 + hash(x, y, 4) * 8, '#5d6873');
}

function drawRiver(ctx, px, py, x, y, t) {
  const s = BOARD.tile;
  ctx.strokeStyle = 'rgba(180, 230, 245, 0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const wy = py + 14 + i * 18 + Math.sin(t / 600 + x + i * 2) * 2;
    ctx.beginPath();
    for (let wx = 0; wx <= s; wx += 6) {
      const yy = wy + Math.sin((wx + t / 9 + y * 30) / 9) * 2.4;
      if (wx === 0) ctx.moveTo(px + wx, yy);
      else ctx.lineTo(px + wx, yy);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(px, py, 3, s);
  ctx.fillRect(px + s - 3, py, 3, s);
}

function drawRuins(ctx, px, py, x, y) {
  const s = BOARD.tile;
  ctx.fillStyle = '#93897a';
  const col = (cx, hgt) => {
    ctx.fillRect(cx - 5, py + s - 10 - hgt, 10, hgt);
    ctx.fillRect(cx - 7, py + s - 14 - hgt, 14, 5);
    ctx.fillRect(cx - 7, py + s - 12, 14, 4);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(cx + 1, py + s - 10 - hgt, 4, hgt);
    ctx.fillStyle = '#93897a';
  };
  col(px + 16 + hash(x, y, 5) * 6, 30);
  col(px + s - 16 - hash(x, y, 6) * 6, 20);
  ctx.save();
  ctx.translate(px + s / 2, py + s - 9);
  ctx.rotate(0.35);
  ctx.fillRect(-14, -4, 28, 8);
  ctx.restore();
}

function drawRoad(ctx, px, py, x, y) {
  const s = BOARD.tile;
  ctx.fillStyle = 'rgba(70, 54, 34, 0.5)';
  for (let i = 0; i < 4; i++) {
    const sx = px + 8 + hash(x, y, i + 40) * (s - 20);
    const sy = py + 8 + hash(x, y, i + 50) * (s - 16);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 6, 4, hash(x, y, i) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255, 220, 160, 0.12)';
  ctx.fillRect(px, py + s / 2 - 2, s, 4);
}

function drawEmber(ctx, px, py, x, y, t) {
  const s = BOARD.tile;
  const pulse = 0.55 + 0.45 * Math.sin(t / 380 + x * 1.7 + y * 2.3);
  const grad = ctx.createRadialGradient(px + s / 2, py + s / 2, 4, px + s / 2, py + s / 2, s * 0.62);
  grad.addColorStop(0, `rgba(255, 140, 40, ${0.5 * pulse})`);
  grad.addColorStop(1, 'rgba(255, 80, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, s, s);
  ctx.strokeStyle = `rgba(255, 170, 60, ${0.75 * pulse})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  let cx = px + 8 + hash(x, y, 7) * 14;
  let cy = py + 10;
  ctx.moveTo(cx, cy);
  for (let i = 0; i < 4; i++) {
    cx += 8 + hash(x, y, i + 60) * 10;
    cy += 9 + hash(x, y, i + 70) * 8;
    ctx.lineTo(Math.min(px + s - 6, cx), Math.min(py + s - 6, cy));
  }
  ctx.stroke();
}

// ------------------------------------------------------------------ units
// Class silhouettes drawn from primitives. Heroes face right, enemies left;
// `scale` lets the panel portrait reuse the same figure bigger.
export function drawUnitFigure(ctx, unit, cx, cy, scale = 1, t = 0) {
  const bob = Math.sin(t / 420 + unit.id * 1.9) * 1.6 * scale;
  const dir = unit.side === 'hero' ? 1 : -1;
  const big = unit.cls === 'brute' || unit.boss ? 1.14 : 1;
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.scale(dir * scale * big, scale * big);
  // Shadow + cloak
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 24 - bob, 17, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = unit.dark;
  ctx.beginPath();
  ctx.moveTo(-13, 23);
  ctx.quadraticCurveTo(-16, -6, -6, -14);
  ctx.lineTo(8, -14);
  ctx.quadraticCurveTo(15, 4, 13, 23);
  ctx.closePath();
  ctx.fill();
  // Torso in class color
  ctx.fillStyle = unit.color;
  rr(ctx, -9, -13, 18, 24, 6);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(-9, 3, 18, 4);
  // Head
  ctx.fillStyle = unit.side === 'hero' ? '#f2c99a' : '#b8c0b0';
  ctx.beginPath();
  ctx.arc(1, -21, 8.5, 0, Math.PI * 2);
  ctx.fill();
  // Eyes
  ctx.fillStyle = unit.side === 'hero' ? '#263238' : '#ff5964';
  ctx.fillRect(4.5, -23, 2.6, 2.6);
  drawClassGear(ctx, unit, t);
  ctx.restore();
  if (unit.flash > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.75, unit.flash);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 4 * scale, 17 * scale, 27 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawClassGear(ctx, unit, t) {
  const c = unit.color;
  const dark = unit.dark;
  switch (unit.cls) {
    case 'knight': {
      ctx.fillStyle = '#cfd8dc'; // helm
      ctx.beginPath(); ctx.arc(1, -23, 9.5, Math.PI, 0); ctx.fill();
      ctx.fillRect(-8.5, -24, 19, 4);
      ctx.fillStyle = unit.plume; // plume
      ctx.beginPath();
      ctx.moveTo(-2, -33); ctx.quadraticCurveTo(-16, -30, -15, -18);
      ctx.quadraticCurveTo(-8, -24, -3, -26); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#90a4ae'; // shield
      rr(ctx, 8, -8, 13, 20, 4); ctx.fill();
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.arc(14.5, 2, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#eceff1'; ctx.lineWidth = 3; // sword
      ctx.beginPath(); ctx.moveTo(-9, 6); ctx.lineTo(-19, -12); ctx.stroke();
      break;
    }
    case 'archer': {
      ctx.fillStyle = dark; // hood
      ctx.beginPath();
      ctx.moveTo(-9, -16); ctx.quadraticCurveTo(-8, -34, 3, -33);
      ctx.quadraticCurveTo(12, -30, 10, -17); ctx.quadraticCurveTo(1, -25, -9, -16);
      ctx.fill();
      ctx.strokeStyle = '#6d4c2f'; ctx.lineWidth = 3; // bow
      ctx.beginPath(); ctx.arc(15, -4, 17, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(15 + 17 * Math.cos(-1.25), -4 + 17 * Math.sin(-1.25));
      ctx.lineTo(15 + 17 * Math.cos(1.25), -4 + 17 * Math.sin(1.25));
      ctx.stroke();
      ctx.strokeStyle = '#d7b98a'; ctx.lineWidth = 2; // arrow
      ctx.beginPath(); ctx.moveTo(2, -4); ctx.lineTo(24, -4); ctx.stroke();
      break;
    }
    case 'mage': {
      ctx.fillStyle = dark; // pointed hat
      ctx.beginPath();
      ctx.moveTo(-11, -26); ctx.lineTo(14, -26); ctx.lineTo(2, -52);
      ctx.quadraticCurveTo(8, -40, 6, -30); ctx.closePath(); ctx.fill();
      ctx.fillStyle = unit.plume;
      ctx.fillRect(-11, -28, 25, 4);
      ctx.strokeStyle = '#5d4037'; ctx.lineWidth = 3.4; // staff
      ctx.beginPath(); ctx.moveTo(14, 20); ctx.lineTo(17, -26); ctx.stroke();
      const glow = 0.7 + 0.3 * Math.sin(t / 300 + unit.id);
      ctx.fillStyle = `rgba(255, 140, 40, ${glow})`;
      ctx.beginPath(); ctx.arc(17.5, -31, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe3b3';
      ctx.beginPath(); ctx.arc(17.5, -31, 2.6, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'cleric': {
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; // circlet + halo arc
      ctx.beginPath(); ctx.arc(1, -25, 9, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(1, -37, 10, 3.4, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#8a7a2d'; ctx.lineWidth = 3.4; // mace
      ctx.beginPath(); ctx.moveTo(11, 12); ctx.lineTo(18, -10); ctx.stroke();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath(); ctx.arc(19, -14, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3c4';
      ctx.beginPath(); ctx.arc(17, -16, 2.2, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'spitter': {
      ctx.fillStyle = '#a7e8bd'; // venom sac
      ctx.beginPath(); ctx.ellipse(-9, -16, 8, 10, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#57a773';
      ctx.beginPath(); ctx.arc(-10, -20, 3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = dark; ctx.lineWidth = 3; // claws
      ctx.beginPath(); ctx.moveTo(9, 2); ctx.lineTo(19, 8); ctx.moveTo(9, 7); ctx.lineTo(18, 15); ctx.stroke();
      break;
    }
    case 'brute':
    case 'captain':
    case 'warden': {
      ctx.fillStyle = dark; // pauldrons
      ctx.beginPath(); ctx.arc(-10, -12, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(11, -12, 7.5, 0, Math.PI * 2); ctx.fill();
      if (unit.cls === 'warden') { // horned crown
        ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4;
        ctx.beginPath();
        ctx.moveTo(-6, -28); ctx.quadraticCurveTo(-15, -36, -13, -45);
        ctx.moveTo(8, -28); ctx.quadraticCurveTo(17, -36, 15, -45);
        ctx.stroke();
        ctx.fillStyle = '#ffd166';
        ctx.fillRect(-7, -31, 16, 5);
      } else if (unit.cls === 'captain') { // crest
        ctx.fillStyle = unit.plume;
        ctx.fillRect(-3, -38, 6, 12);
      }
      ctx.strokeStyle = '#5d4037'; ctx.lineWidth = 3.6; // axe / maul haft
      ctx.beginPath(); ctx.moveTo(13, 16); ctx.lineTo(20, -16); ctx.stroke();
      ctx.fillStyle = '#b0bec5'; // axe head
      ctx.beginPath();
      ctx.moveTo(20, -22); ctx.quadraticCurveTo(33, -16, 30, -4);
      ctx.quadraticCurveTo(24, -9, 19, -8); ctx.closePath(); ctx.fill();
      break;
    }
    default: { // husk
      ctx.strokeStyle = dark; ctx.lineWidth = 3.4; // cleaver arm
      ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(17, 8); ctx.stroke();
      ctx.fillStyle = '#90a4ae';
      ctx.beginPath();
      ctx.moveTo(16, 2); ctx.lineTo(27, 6); ctx.lineTo(24, 15); ctx.lineTo(15, 11);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = dark; // ragged hood
      ctx.beginPath();
      ctx.moveTo(-9, -15); ctx.quadraticCurveTo(-6, -33, 5, -32);
      ctx.quadraticCurveTo(11, -28, 9, -16); ctx.quadraticCurveTo(0, -24, -9, -15);
      ctx.fill();
    }
  }
}

function drawUnitOnBoard(ctx, unit, state, t) {
  const cx = BOARD.x + (unit.px + 0.5 + unit.lungeX) * BOARD.tile;
  const cy = BOARD.y + (unit.py + 0.58 + unit.lungeY) * BOARD.tile;
  const spent = unit.side === 'hero' && unit.acted && state.phase === 'player';
  ctx.save();
  if (spent) ctx.globalAlpha = 0.55;
  drawUnitFigure(ctx, unit, cx, cy, 0.92, t);
  ctx.restore();
  // Side ring at the feet: amber heroes, crimson enemies, gold crown for boss.
  ctx.strokeStyle = unit.side === 'hero' ? 'rgba(255,183,3,0.9)' : 'rgba(239,71,111,0.9)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 23, 17, 5.5, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (unit.boss) text(ctx, '♛', cx, cy - 52, 17, '#ffd166', 'center', 'bold');
  if (spent) text(ctx, '✓', cx + 18, cy - 30, 15, '#a7e8bd', 'center', 'bold');
  // HP bar
  const bw = 46;
  const bx = cx - bw / 2;
  const by = cy - 44;
  ctx.fillStyle = 'rgba(5, 15, 17, 0.78)';
  rr(ctx, bx - 1.5, by - 1.5, bw + 3, 9, 3); ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#7bd88f' : frac > 0.25 ? '#ffb703' : '#ef476f';
  if (frac > 0) { rr(ctx, bx, by, bw * frac, 6, 2); ctx.fill(); }
  text(ctx, `${unit.hp}`, cx, by - 3, 10.5, '#ffffff', 'center', 'bold', 'Verdana, sans-serif');
  // Status chips
  const chips = statusList(unit);
  chips.forEach((chip, i) => {
    const chipX = cx - (chips.length * 30) / 2 + i * 30;
    ctx.fillStyle = 'rgba(5,15,17,0.8)';
    rr(ctx, chipX, cy + 28, 28, 13, 4); ctx.fill();
    text(ctx, chip.label, chipX + 14, cy + 38.5, 9.5, chip.color, 'center', 'bold', 'Verdana, sans-serif');
  });
}

// ---------------------------------------------------------------- overlays
function drawOverlays(ctx, state, t) {
  const s = BOARD.tile;
  const fill = (tiles, style) => {
    if (!tiles) return;
    ctx.fillStyle = style;
    for (const rec of tiles.values()) {
      ctx.fillRect(BOARD.x + rec.x * s + 1, BOARD.y + rec.y * s + 1, s - 2, s - 2);
    }
  };
  // Attack footprint first (under movement), then movement, then skill area.
  fill(state.attackTiles, 'rgba(239, 71, 111, 0.30)');
  fill(state.moveTiles, 'rgba(72, 149, 239, 0.42)');
  fill(state.skillTiles, 'rgba(155, 93, 229, 0.42)');
  if (state.moveTiles) {
    ctx.strokeStyle = 'rgba(160, 205, 255, 0.85)';
    ctx.lineWidth = 1.6;
    for (const rec of state.moveTiles.values()) {
      ctx.strokeRect(BOARD.x + rec.x * s + 2, BOARD.y + rec.y * s + 2, s - 4, s - 4);
    }
  }
  // Crosshair corners on enemies the selected hero can strike right now.
  if (state.targetable) {
    const pulse = 3 + Math.sin(t / 220) * 1.6;
    ctx.strokeStyle = '#ff5964';
    ctx.lineWidth = 3;
    for (const foe of state.targetable) {
      const px = BOARD.x + foe.x * s;
      const py = BOARD.y + foe.y * s;
      const c = 13;
      const o = pulse;
      ctx.beginPath();
      ctx.moveTo(px + o, py + o + c); ctx.lineTo(px + o, py + o); ctx.lineTo(px + o + c, py + o);
      ctx.moveTo(px + s - o - c, py + o); ctx.lineTo(px + s - o, py + o); ctx.lineTo(px + s - o, py + o + c);
      ctx.moveTo(px + s - o, py + s - o - c); ctx.lineTo(px + s - o, py + s - o); ctx.lineTo(px + s - o - c, py + s - o);
      ctx.moveTo(px + o + c, py + s - o); ctx.lineTo(px + o, py + s - o); ctx.lineTo(px + o, py + s - o - c);
      ctx.stroke();
    }
  }
  // Path preview dots to the hovered movement tile.
  if (state.pathPreview?.length > 1) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [x, y] of state.pathPreview.slice(1)) {
      const c = tileCenter(x, y);
      ctx.beginPath(); ctx.arc(c.x, c.y, 4.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Selected unit ring + keyboard cursor brackets.
  if (state.selected?.alive) {
    const c = tileCenter(state.selected.x, state.selected.y);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -t / 40;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + 16, 25, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (state.cursor && state.screen === 'play') {
    const px = BOARD.x + state.cursor.x * s;
    const py = BOARD.y + state.cursor.y * s;
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 3;
    const c = 15;
    ctx.beginPath();
    ctx.moveTo(px + 2, py + 2 + c); ctx.lineTo(px + 2, py + 2); ctx.lineTo(px + 2 + c, py + 2);
    ctx.moveTo(px + s - 2 - c, py + 2); ctx.lineTo(px + s - 2, py + 2); ctx.lineTo(px + s - 2, py + 2 + c);
    ctx.moveTo(px + s - 2, py + s - 2 - c); ctx.lineTo(px + s - 2, py + s - 2); ctx.lineTo(px + s - 2 - c, py + s - 2);
    ctx.moveTo(px + 2 + c, py + s - 2); ctx.lineTo(px + 2, py + s - 2); ctx.lineTo(px + 2, py + s - 2 - c);
    ctx.stroke();
  }
}

// ------------------------------------------------------------------- HUD
function drawTopBar(ctx, state) {
  panel(ctx, 20, 10, W - 40, 52);
  const phaseLabel = state.phase === 'player' ? 'PLAYER PHASE' : 'ENEMY PHASE';
  text(ctx, `ROUND ${state.round}`, 38, 44, 21, AMBER, 'left', 'bold');
  text(ctx, phaseLabel, 168, 44, 17, state.phase === 'player' ? '#a7e8bd' : '#ff8fa3', 'left', 'bold');
  // Turn-order chips: heroes (act in any order) then enemies in AI order.
  let cx = 352;
  const chip = (unit, active) => {
    ctx.save();
    if (!unit.alive) ctx.globalAlpha = 0.25;
    else if (unit.side === 'hero' && unit.acted && state.phase === 'player') ctx.globalAlpha = 0.45;
    ctx.fillStyle = unit.dark;
    ctx.beginPath(); ctx.arc(cx, 36, 17, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = active ? '#ffffff' : unit.side === 'hero' ? AMBER : '#ef476f';
    ctx.lineWidth = active ? 3.2 : 2;
    ctx.beginPath(); ctx.arc(cx, 36, 17, 0, Math.PI * 2); ctx.stroke();
    const chipLetter = unit.side === 'hero' ? unit.name[0]
      : { husk: 'H', spitter: 'S', brute: 'B', captain: 'C', warden: 'W' }[unit.cls] || '?';
    text(ctx, chipLetter, cx, 43, 16, unit.color, 'center', 'bold');
    if (unit.boss) text(ctx, '♛', cx + 13, 24, 12, '#ffd166', 'center', 'bold');
    const frac = Math.max(0, unit.hp / unit.maxHp);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(cx - 14, 55, 28, 3.4);
    ctx.fillStyle = frac > 0.4 ? '#7bd88f' : '#ef476f';
    ctx.fillRect(cx - 14, 55, 28 * frac, 3.4);
    ctx.restore();
    cx += 42;
  };
  for (const hero of state.units.filter((u) => u.side === 'hero')) {
    chip(hero, state.selected === hero);
  }
  text(ctx, 'vs', cx + 2, 43, 15, DIM, 'left', 'italic');
  cx += 34;
  for (const foe of state.turnOrder) chip(foe, state.activeEnemy === foe);
  text(ctx, LEVELS[state.levelIndex].name, W - 38, 44, 17, INK, 'right', 'bold');
}

function drawButton(ctx, rect, opts = {}) {
  const { active = false, disabled = false, primary = false, sub = null } = opts;
  rr(ctx, rect.x, rect.y, rect.w, rect.h, 9);
  ctx.fillStyle = disabled ? 'rgba(40,60,64,0.7)'
    : primary ? '#b45309'
    : active ? '#155e75'
    : 'rgba(23, 52, 58, 0.95)';
  ctx.fill();
  ctx.strokeStyle = active ? '#7dd3fc' : primary ? AMBER : PANEL_EDGE;
  ctx.lineWidth = active || primary ? 2.4 : 1.5;
  ctx.stroke();
  text(ctx, rect.label, rect.x + rect.w / 2, rect.y + (sub ? 24 : rect.h / 2 + 7),
    primary ? 20 : 16.5, disabled ? '#7d8f84' : '#ffffff', 'center', 'bold');
  if (sub) text(ctx, sub, rect.x + rect.w / 2, rect.y + 43, 12.5, '#dbe7dc', 'center');
}

function drawSidePanel(ctx, state, t) {
  const level = LEVELS[state.levelIndex];
  panel(ctx, PANEL_X, BOARD.y, PANEL_W, 62);
  text(ctx, 'OBJECTIVE', PANEL_X + 16, BOARD.y + 24, 13, AMBER, 'left', 'bold');
  wrap(ctx, level.objectiveText, PANEL_X + 16, BOARD.y + 46, PANEL_W - 32, 15.5, INK);

  panel(ctx, PANEL_X, 148, PANEL_W, 300);
  const unit = state.panelUnit;
  if (unit) {
    const fake = { ...unit, px: unit.x, py: unit.y, lungeX: 0, lungeY: 0, flash: 0 };
    ctx.fillStyle = 'rgba(255,183,3,0.08)';
    rr(ctx, PANEL_X + 14, 162, 104, 128, 10); ctx.fill();
    ctx.strokeStyle = PANEL_EDGE; ctx.stroke();
    drawUnitFigure(ctx, fake, PANEL_X + 66 + (unit.side === 'enemy' ? 12 : 0), 238, 1.55, t);
    const tx = PANEL_X + 134;
    text(ctx, unit.name, tx, 188, 25, INK, 'left', 'bold');
    text(ctx, `${unit.title}${unit.side === 'hero' ? ` · Lv ${unit.level}` : ''}${unit.boss ? ' · BOSS' : ''}`,
      tx, 212, 15.5, unit.color, 'left', 'bold');
    text(ctx, unit.weapon, tx, 234, 14.5, DIM, 'left', 'italic');
    // HP + XP bars
    const bw = PANEL_W - 150;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    rr(ctx, tx, 246, bw, 17, 5); ctx.fill();
    const frac = Math.max(0, unit.hp / unit.maxHp);
    ctx.fillStyle = frac > 0.5 ? '#57a773' : frac > 0.25 ? '#ffb703' : '#ef476f';
    if (frac > 0) { rr(ctx, tx, 246, bw * frac, 17, 5); ctx.fill(); }
    text(ctx, `HP ${unit.hp} / ${unit.maxHp}`, tx + bw / 2, 259.5, 13.5, '#ffffff', 'center', 'bold', 'Verdana, sans-serif');
    if (unit.side === 'hero') {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      rr(ctx, tx, 268, bw, 8, 4); ctx.fill();
      ctx.fillStyle = '#8ecae6';
      if (unit.xp > 0) { rr(ctx, tx, 268, (bw * unit.xp) / 100, 8, 4); ctx.fill(); }
      text(ctx, `XP ${unit.xp}/100`, tx + bw + 2, 276, 11, DIM, 'right');
    }
    const chips = statusList(unit);
    chips.forEach((chip, i) => {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      rr(ctx, tx + i * 62, 282, 56, 20, 6); ctx.fill();
      text(ctx, chip.label, tx + i * 62 + 28, 296.5, 12, chip.color, 'center', 'bold', 'Verdana, sans-serif');
    });
    // Stat grid
    const stats = [
      ['ATK', unit.atk], ['DEF', unit.def], ['SPD', unit.spd],
      ['MOV', unit.move], ['RNG', unit.range[0] === unit.range[1] ? `${unit.range[0]}` : `${unit.range[0]}-${unit.range[1]}`],
      ['TILE', { Meadow: 'Meadow', 'Old road': 'Road', 'Pine forest': 'Forest', Crag: 'Crag', River: 'River', Ruins: 'Ruins', 'Ember bed': 'Ember' }[terrainAt(state.rows, unit.x, unit.y).name]],
    ];
    stats.forEach(([label, value], i) => {
      const sx = PANEL_X + 16 + (i % 3) * 156;
      const sy = 330 + Math.floor(i / 3) * 46;
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      rr(ctx, sx, sy, 146, 38, 7); ctx.fill();
      text(ctx, label, sx + 12, sy + 25, 12.5, DIM, 'left', 'bold', 'Verdana, sans-serif');
      text(ctx, `${value}`, sx + 134, sy + 26, 19, INK, 'right', 'bold');
    });
    if (unit.skill) {
      const ready = unit.skill.readyIn <= 0;
      text(ctx, `★ ${unit.skill.name}`, PANEL_X + 16, 448 - 14, 16.5, ready ? AMBER : DIM, 'left', 'bold');
      text(ctx, ready ? 'READY' : `cooldown ${unit.skill.readyIn}`, PANEL_X + PANEL_W - 16, 434, 13,
        ready ? '#a7e8bd' : '#ff8fa3', 'right', 'bold', 'Verdana, sans-serif');
      // (skill description wraps in the forecast/hint panel below)
    } else if (unit.passive) {
      text(ctx, `Passive: inflicts ${unit.passive} on hit`, PANEL_X + 16, 434, 15, '#ff8fa3', 'left', 'italic');
    }
  } else {
    text(ctx, 'Select a hero', PANEL_X + 16, 190, 22, INK, 'left', 'bold');
    wrap(ctx, 'Blue tiles are movement (terrain costs apply), red tiles are where they can strike. Hover any unit to inspect it.',
      PANEL_X + 16, 220, PANEL_W - 32, 15.5);
  }

  // Forecast / hint panel
  panel(ctx, PANEL_X, 460, PANEL_W, 184);
  if (state.forecastInfo) {
    const { attacker, defender, fc } = state.forecastInfo;
    text(ctx, 'DAMAGE FORECAST', PANEL_X + 16, 488, 13, AMBER, 'left', 'bold');
    text(ctx, `${attacker.name} → ${defender.name}`, PANEL_X + 16, 516, 20, INK, 'left', 'bold');
    const rows = [
      ['Hit chance', `${fc.hit}%`],
      ['Damage', `${fc.dmg}${fc.dmg >= defender.hp ? '  — lethal!' : ''}`],
      ['Crit chance', `${fc.crit}% (×1.5)`],
      ['Defender cover', fc.coverName],
      ['Counter', fc.counter ? `${fc.counter.dmg} dmg · ${fc.counter.hit}% hit` : 'none (out of range)'],
    ];
    rows.forEach(([label, value], i) => {
      const ry = 540 + i * 20;
      text(ctx, label, PANEL_X + 16, ry, 15, DIM);
      text(ctx, value, PANEL_X + PANEL_W - 16, ry, 15.5, INK, 'right', 'bold');
    });
    text(ctx, 'Click the enemy again (or Enter) to strike · Esc to cancel',
      PANEL_X + PANEL_W / 2, 638, 13.5, '#a7e8bd', 'center', 'italic');
  } else {
    text(ctx, 'TACTICS', PANEL_X + 16, 488, 13, AMBER, 'left', 'bold');
    const hint = state.hint || 'Click a hero, then a blue tile to move. Enemies in red crosshairs can be attacked.';
    wrap(ctx, hint, PANEL_X + 16, 514, PANEL_W - 32, 15.5, INK, 22);
    if (unit?.skill) {
      wrap(ctx, `${unit.skill.name}: ${unit.skill.desc}`, PANEL_X + 16, 586, PANEL_W - 32, 14.5, DIM, 20);
    }
    text(ctx, 'Forest/ruins: cover · Crag: slow · River: blocks · Ember: scorches',
      PANEL_X + 16, 634, 12.5, DIM, 'left', 'italic');
  }

  // Buttons
  drawButton(ctx, BUTTONS.help);
  drawButton(ctx, { ...BUTTONS.mute, label: state.muted ? 'Sound: Off' : 'Sound: On' });
  drawButton(ctx, BUTTONS.pause, { disabled: state.phase !== 'player' });
  drawButton(ctx, BUTTONS.restart);
  const heroesLeft = state.units.filter((u) => u.side === 'hero' && u.alive && !u.acted).length;
  drawButton(ctx, BUTTONS.endTurn, {
    primary: true,
    disabled: state.phase !== 'player' || state.busy,
    sub: state.phase === 'player' ? `${heroesLeft} hero${heroesLeft === 1 ? '' : 'es'} still to act` : 'enemy phase…',
  });
  const sel = state.selected;
  drawButton(ctx, {
    ...BUTTONS.skill,
    label: sel?.skill ? `★ ${sel.skill.name.split(' ')[0]}` : '★ Skill',
  }, {
    active: state.mode === 'skill',
    disabled: !sel?.skill || sel.skill.readyIn > 0 || sel.acted || state.phase !== 'player' || state.busy,
    sub: sel?.skill ? (sel.skill.readyIn > 0 ? `ready in ${sel.skill.readyIn}` : sel.skill.name) : null,
  });
  drawButton(ctx, BUTTONS.wait, {
    disabled: !sel || sel.acted || state.phase !== 'player' || state.busy,
  });
}

function drawLog(ctx, state) {
  panel(ctx, BOARD.x, 644, BOARD.w, 124);
  text(ctx, 'COMBAT LOG', BOARD.x + 14, 668, 12.5, AMBER, 'left', 'bold');
  const lines = state.log.slice(-4);
  lines.forEach((line, i) => {
    ctx.save();
    ctx.globalAlpha = 0.55 + (0.45 * (i + 1)) / lines.length;
    text(ctx, line, BOARD.x + 14, 692 + i * 21, 15, INK);
    ctx.restore();
  });
  text(ctx, 'Arrows/WASD cursor · Enter confirm · Tab next hero · Esc cancel · Space end turn · H help · M mute',
    BOARD.x + BOARD.w - 14, 668, 12, DIM, 'right', 'italic');
}

// ------------------------------------------------------------- fx layers
function drawFx(ctx, state) {
  for (const p of state.projectiles) {
    ctx.save();
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const p of state.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  for (const f of state.floaters) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, f.life / 350);
    ctx.font = `bold ${f.size}px Verdana, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(5,15,17,0.85)';
    ctx.strokeText(f.str, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.str, f.x, f.y);
    ctx.restore();
  }
  if (state.banner && performance.now() < state.banner.until) {
    const remain = state.banner.until - performance.now();
    ctx.save();
    ctx.globalAlpha = Math.min(1, remain / 300);
    ctx.fillStyle = 'rgba(7, 20, 23, 0.72)';
    ctx.fillRect(0, 330, W, 118);
    ctx.fillStyle = AMBER;
    ctx.fillRect(0, 330, W, 2.5);
    ctx.fillRect(0, 445.5, W, 2.5);
    text(ctx, state.banner.text, W / 2, 392, 44, INK, 'center', 'bold');
    if (state.banner.sub) text(ctx, state.banner.sub, W / 2, 426, 19, DIM, 'center', 'italic');
    ctx.restore();
  }
}

// ---------------------------------------------------------------- screens
function drawBackdrop(ctx, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0d2b33');
  grad.addColorStop(0.55, '#14424a');
  grad.addColorStop(1, '#0a1f24');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Low ember sun
  const sun = ctx.createRadialGradient(640, 470, 20, 640, 470, 340);
  sun.addColorStop(0, 'rgba(255, 160, 60, 0.55)');
  sun.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffb703';
  ctx.beginPath(); ctx.arc(640, 470, 54, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255, 220, 150, 0.85)';
  ctx.beginPath(); ctx.arc(640, 470, 40, 0, Math.PI * 2); ctx.fill();
  // Ridge silhouettes
  const ridge = (baseY, amp, color, seed) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 40) {
      ctx.lineTo(x, baseY - Math.abs(Math.sin(x / 170 + seed)) * amp - hash(x, seed) * 26);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  };
  ridge(560, 130, '#123a42', 2);
  ridge(640, 110, '#0c2b31', 5);
  ridge(730, 80, '#071e23', 9);
  // Drifting embers
  for (let i = 0; i < 46; i++) {
    const ex = (hash(i, 3) * W + t / (26 + hash(i, 4) * 30)) % W;
    const ey = H - ((hash(i, 5) * H + t / (14 + hash(i, 6) * 18)) % H);
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.55 * Math.abs(Math.sin(t / 500 + i));
    ctx.fillStyle = i % 3 ? '#ffb703' : '#ff8c42';
    ctx.beginPath(); ctx.arc(ex, ey, 1.6 + hash(i, 7) * 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawTitle(ctx, state, t) {
  drawBackdrop(ctx, t);
  text(ctx, 'EMBERFALL', W / 2, 168, 96, INK, 'center', 'bold');
  text(ctx, 'T A C T I C S', W / 2, 228, 44, AMBER, 'center', 'bold');
  ctx.fillStyle = AMBER;
  ctx.fillRect(W / 2 - 210, 248, 420, 2.5);
  wrap(ctx, 'Four dusk-wardens. Three maps. One valley of ash to take back, tile by tile.',
    W / 2 - 330, 282, 660, 19, DIM, 26);
  ctx.textAlign = 'center';
  // Hero lineup on meadow tiles
  const heroes = state.titleHeroes;
  heroes.forEach((hero, i) => {
    const tx = 400 + i * 140;
    ctx.fillStyle = i % 2 ? '#3f6b4f' : '#47755a';
    rr(ctx, tx - 52, 306, 104, 104, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,183,3,0.5)';
    ctx.lineWidth = 1.6; ctx.stroke();
    drawUnitFigure(ctx, hero, tx, 370, 1.35, t + i * 260);
    text(ctx, hero.name, tx, 434, 17, INK, 'center', 'bold');
    text(ctx, hero.title, tx, 454, 13.5, hero.color, 'center', 'bold');
  });
  drawButton(ctx, TITLE_BUTTONS.start, { primary: true });
  drawButton(ctx, TITLE_BUTTONS.help);
  drawButton(ctx, { ...TITLE_BUTTONS.mute, label: state.muted ? 'Sound: Off' : 'Sound: On' });
  text(ctx, 'Mouse + keyboard · offline · no downloads · a complete tactics campaign in your browser',
    W / 2, 712, 15, DIM, 'center', 'italic');
  text(ctx, 'Click a hero → blue tiles move, red tiles strike. Space ends the turn.',
    W / 2, 740, 15, DIM, 'center');
}

function drawHelp(ctx, state) {
  ctx.fillStyle = 'rgba(5, 16, 19, 0.78)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 240, 70, 800, 660);
  text(ctx, 'How to Play', W / 2, 128, 36, INK, 'center', 'bold');
  const lines = [
    ['Goal', 'Win each map objective: rout the husks, then fell the captain and the Ash Warden. If all four heroes fall, the map is lost.'],
    ['Your phase', 'Each hero may move once and act once (attack, skill, or Wait), in any order. Blue tiles = movement, red tiles = attack range, purple = skill area. Click an enemy in crosshairs to see the damage forecast; click again to strike.'],
    ['Terrain', 'Pine forest and ruins grant cover (evade + defence) but forest is slow. Crags are very slow with strong cover. Rivers block movement. Ember beds scorch whoever starts a phase on them. Roads are fast and exposed.'],
    ['Skills & status', 'Shield Wall, Ember Volley, Ember Nova (burns) and Mend run on cooldowns. Poison and burn tick at the start of the victim’s phase; shields absorb damage before HP.'],
    ['Enemy phase', 'Husks hunt the wounded and your cleric; spitters poison from range 2; bosses shrug off counter risk. The top bar shows the acting order.'],
    ['Keys', 'Arrows/WASD move the cursor · Enter confirm · Tab next hero · Esc cancel · Space end turn · H help · P pause · M mute.'],
  ];
  let y = 168;
  for (const [head, body] of lines) {
    text(ctx, head, 290, y, 18, AMBER, 'left', 'bold');
    y = wrap(ctx, body, 290, y + 24, 700, 15.5, INK, 21) + 30;
  }
  drawButton(ctx, { x: 490, y: 656, w: 300, h: 50, label: state.screen === 'title' ? 'Back' : 'Resume' }, { primary: true });
}

function drawPause(ctx) {
  ctx.fillStyle = 'rgba(5, 16, 19, 0.72)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 440, 250, 400, 300);
  text(ctx, 'Paused', W / 2, 330, 42, INK, 'center', 'bold');
  text(ctx, 'The embers wait for no one — except you.', W / 2, 366, 16, DIM, 'center', 'italic');
  drawButton(ctx, { x: 500, y: 400, w: 280, h: 54, label: 'Resume  (P)' }, { primary: true });
  drawButton(ctx, { x: 500, y: 468, w: 280, h: 50, label: 'Title Screen' });
}

function drawEndScreen(ctx, state, t) {
  drawBackdrop(ctx, t);
  const won = state.screen === 'victory';
  const cleared = state.screen === 'levelclear';
  const title = won ? 'THE VALLEY IS YOURS' : cleared ? 'MAP CLEARED' : 'THE WARDENS FALL';
  text(ctx, title, W / 2, 132, won ? 58 : 64, won || cleared ? AMBER : '#ff8fa3', 'center', 'bold');
  const sub = won
    ? 'The Ash Warden is scattered to the wind. Emberfall can breathe again.'
    : cleared
      ? `${LEVELS[state.levelIndex].name} is won. The squad catches its breath (+10 HP) and presses on.`
      : 'Ash settles over the field. Gather the wardens and try the map again.';
  ctx.textAlign = 'center';
  wrap(ctx, sub, W / 2 - 380, 172, 760, 18, INK, 25);
  // Statistics table
  panel(ctx, 340, 216, 600, 210);
  const s = state.stats;
  const rows = [
    ['Maps cleared', `${s.mapsCleared} / ${LEVELS.length}`],
    ['Rounds fought', `${s.rounds}`],
    ['Enemies defeated', `${s.kills}`],
    ['Damage dealt', `${s.damageDealt}`],
    ['Damage taken', `${s.damageTaken}`],
    ['Heroes standing', `${state.units.filter((u) => u.side === 'hero' && u.alive).length} / 4`],
  ];
  rows.forEach(([label, value], i) => {
    const ry = 252 + i * 29;
    text(ctx, label, 380, ry, 17, DIM);
    text(ctx, value, 900, ry, 17.5, INK, 'right', 'bold');
  });
  // Surviving heroes parade
  state.units.filter((u) => u.side === 'hero').forEach((hero, i) => {
    const tx = 430 + i * 140;
    ctx.save();
    if (!hero.alive) ctx.globalAlpha = 0.3;
    drawUnitFigure(ctx, hero, tx, 512, 1.25, t + i * 300);
    ctx.restore();
    text(ctx, hero.alive ? `${hero.name} · Lv ${hero.level}` : `${hero.name} fell`, tx, 566, 15.5, INK, 'center', 'bold');
  });
  drawButton(ctx, {
    ...END_BUTTONS.primary,
    label: cleared ? `Next: ${LEVELS[state.levelIndex + 1].name.split('—')[1].trim()}` : won ? 'Play Again' : 'Retry Map',
  }, { primary: true });
  drawButton(ctx, END_BUTTONS.secondary);
}

// ------------------------------------------------------------- entry point
export function drawScene(ctx, state, t) {
  ctx.clearRect(0, 0, W, H);
  if (state.screen === 'title') {
    drawTitle(ctx, state, t);
    if (state.showHelp) drawHelp(ctx, state);
    return;
  }
  if (state.screen === 'victory' || state.screen === 'defeat' || state.screen === 'levelclear') {
    drawEndScreen(ctx, state, t);
    return;
  }
  // Play screen: backdrop, board, overlays, units, fx, HUD.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0e2a30');
  grad.addColorStop(1, '#081a1e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (state.shake > 0) {
    ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
  }
  rr(ctx, BOARD.x - 6, BOARD.y - 6, BOARD.w + 12, BOARD.h + 12, 12);
  ctx.fillStyle = '#0a2026';
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) drawTile(ctx, state.rows, x, y, t);
  }
  drawOverlays(ctx, state, t);
  const sorted = [...state.units].filter((u) => u.alive).sort((a, b) => a.py - b.py);
  for (const unit of sorted) drawUnitOnBoard(ctx, unit, state, t);
  drawFx(ctx, state);
  ctx.restore();
  drawTopBar(ctx, state);
  drawSidePanel(ctx, state, t);
  drawLog(ctx, state);
  if (state.showHelp) drawHelp(ctx, state);
  if (state.paused) drawPause(ctx);
}

export { key };
