# Emberfall Tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/eriseta/makefun-tactics-game/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/eriseta/makefun-tactics-game/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

A complete, original turn-based tactics game that runs offline in desktop
Chrome from plain static files — no build step, no libraries, no network
requests, no external assets. Every tile, unit silhouette, particle and sound
is drawn or synthesized in code (canvas + WebAudio).

The dusk-wardens of Emberfall — a knight, an archer, a mage and a cleric —
cross three hand-built maps against the ash husks that infest the valley:
a river crossing, a ruined shrine, and the warden's gate. Each map ends in
victory or defeat, heroes gain levels between maps, and the campaign closes
with a statistics screen.

## How to play

Serve the `game/` folder with any static file server and open `index.html`,
or run `node main.ts` to produce the make.fun dossier (see below).

- **Mouse:** click a hero to see blue movement tiles (terrain costs apply:
  forest and ruins give cover, mountains are slow, water blocks) and red
  attack tiles. Click a tile to move, click an enemy in range to see a
  damage forecast (hit %, damage, counter-attack), click again to strike.
- **Skills:** every class has a cooldown skill — Shield Wall (knight),
  Ember Volley (archer), Ember Nova (mage, sets enemies burning) and
  Mend (cleric, heals an ally). Enemies answer with poison and brute force.
- **Keyboard:** arrows/WASD move the cursor, Enter confirms, Tab cycles
  heroes, Esc cancels, Space ends the turn, H shows help, M mutes, P pauses.
- **Turn order bar** across the top shows who acts next; the enemy phase is
  fully animated, with floating damage, status ticks (poison / burn /
  shield) and a combat log.

## Layout

- `main.ts` — Node 22 entry point: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`.
- `game/index.html`, `game/styles.css` — the page shell.
- `game/src/` — ES modules: `data.js` (classes, terrain, maps), `board.js`
  (grid, BFS movement, ranges), `units.js` (combat math, statuses),
  `ai.js` (enemy decisions), `audio.js` (procedural WebAudio),
  `render.js` (all canvas drawing), `input.js` (mouse + keyboard),
  `main.js` (state machine, turn flow, animation).
- `screenshots/` — four real renders of the game at 1280×800.

Local dossier check: `mkdir -p /tmp/out && MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts`

## License

MIT — see `LICENSE`.
