// Emberfall Tactics — input translation. Converts raw mouse/touch/keyboard
// events into logical 1280x800 canvas coordinates and semantic key actions,
// then hands them to the game logic in main.js via the api object. Keeping
// this separate means main.js never touches DOM event shapes.

import { W, H, BOARD } from './render.js';
import { COLS, ROWS } from './data.js';

function toLogical(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const clientX = event.touches?.[0]?.clientX ?? event.clientX;
  const clientY = event.touches?.[0]?.clientY ?? event.clientY;
  return {
    x: ((clientX - rect.left) / rect.width) * W,
    y: ((clientY - rect.top) / rect.height) * H,
  };
}

// Board tile under a logical point, or null when outside the grid.
export function tileAtPoint(x, y) {
  const tx = Math.floor((x - BOARD.x) / BOARD.tile);
  const ty = Math.floor((y - BOARD.y) / BOARD.tile);
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return null;
  return { x: tx, y: ty };
}

export function pointInRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

const KEY_ACTIONS = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Enter: 'confirm', NumpadEnter: 'confirm',
  Escape: 'cancel',
  Tab: 'cycle',
  Space: 'endTurn',
  KeyH: 'help',
  KeyM: 'mute',
  KeyP: 'pause',
  KeyQ: 'skill',
  KeyE: 'wait',
};

export function attachInput(canvas, api) {
  canvas.addEventListener('mousemove', (event) => {
    const p = toLogical(canvas, event);
    api.onHover(p.x, p.y);
  });
  canvas.addEventListener('mousedown', (event) => {
    event.preventDefault();
    const p = toLogical(canvas, event);
    api.onClick(p.x, p.y);
  });
  canvas.addEventListener('touchstart', (event) => {
    event.preventDefault();
    const p = toLogical(canvas, event);
    api.onHover(p.x, p.y);
    api.onClick(p.x, p.y);
  }, { passive: false });
  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    api.onKey('cancel');
  });
  window.addEventListener('keydown', (event) => {
    const action = KEY_ACTIONS[event.code];
    if (!action) return;
    // Keep Space/Tab/arrows from scrolling the page mid-battle.
    event.preventDefault();
    if (!event.repeat || ['up', 'down', 'left', 'right'].includes(action)) {
      api.onKey(action);
    }
  });
}
