# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla-JavaScript Tetris rendered with the HTML5 Canvas 2D API. Three files, no dependencies, no `package.json`, no bundler, no transpiler, no test suite.

## Running

There is nothing to build, lint, or test. Either open the file directly (`open index.html`) or serve the directory statically (`python3 -m http.server 8000`, `npx serve .`). Verifying a change means reloading the page in a browser.

## Architecture

All logic lives in `game.js` as module-level functions over shared mutable globals declared in one `let` statement (`board`, `current`, `next`, `score`, `lines`, `baseLevel`, `level`, `paused`, `gameOver`, `lastTime`, `dropAccum`, `dropInterval`, `animId`). There is no class, module, or state container — `init()` resets every global and is also the restart handler.

Key invariants to preserve when changing anything:

- **Cell encoding is the color index.** A board cell holds `0` (empty) or `1`–`8`, which indexes into both `COLORS` and `PIECES`. Piece shape matrices are filled with their own type number, not `1`, so a shape doubles as its own color map. Adding a piece means appending to *both* arrays at the same index; `randomPiece` derives the range from `PIECES.length`.
- **The nut (type `8`) is the only piece with an interior `0`.** Its 3×3 ring has a hollow center, so `merge` leaves that board cell empty and nothing can ever fill it — by design, a locked nut makes its middle row unclearable. `drawBlock` skips the hole, so `draw`/`drawNext` call `drawNutHole` (guarded by `isNut`) to outline it for the active piece, the ghost, and the preview only — never for locked cells, where the gap is real.
- **Rotation has no SRS state.** `rotateCW` transposes + reverses in place; `tryRotate` brute-forces horizontal kicks `[0, -1, 1, -2, 2]` and silently drops the rotation if none fit. There is no rotation-index or per-piece kick table.
- **Canvas size is duplicated in HTML.** `COLS`, `ROWS`, `BLOCK` in `game.js` must match the hardcoded `width`/`height` on `<canvas id="board">` in `index.html` (`COLS*BLOCK` × `ROWS*BLOCK`). `drawNext` also assumes the 4×4 / 120px preview canvas.
- **One `requestAnimationFrame` loop, one accumulator.** `loop()` advances `dropAccum` by real elapsed time and drops a row when it exceeds `dropInterval`; pause and game over both `cancelAnimationFrame(animId)` and `togglePause` must reset `lastTime` before restarting, or the first frame after resume banks the whole pause duration.
- **Level derives from lines plus the level the game started at.** The pause menu exposes a persisted setting `startLevel` (1–10, `localStorage`, declared outside `init()` so restarting keeps it) whose 1–10 range lives only in `MIN_START_LEVEL`/`MAX_START_LEVEL` — `fillStartLevelOptions()` builds the `#start-level` options from them, so `index.html` hardcodes no levels. `init()` snapshots it into the game global `baseLevel` and sets `level = baseLevel`; `clearLines` recomputes `level = baseLevel + floor(lines / 10)`. Both derive `dropInterval` through the single `levelDropInterval(lvl)` helper (`max(100, 1000 - (lvl - 1) * 90)`). Nothing else should write `level`, `baseLevel` or `dropInterval` — never read `startLevel` from gameplay code, or changing the setting mid-game would retro-apply to the running game instead of the next `init()`.
- **Two separate overlays.** `#overlay` is the game-over screen (`endGame` writes its title/score); `#pause-menu` is the pause menu (`togglePause` shows it, `closePauseMenu` hides it and collapses the controls list). Game input is swallowed while `paused || gameOver`, so a focused control would keep reacting to `Space`/`Enter` instead: both the open and close paths call `blurActiveControl()` (before hiding, since `display: none` already moves focus), the `keydown` handler ignores `KeyP`/`Escape` that were already consumed inside the menu, and `Space` is `preventDefault`ed only outside it so the buttons keep their native keyboard behaviour. Always open/close through `togglePause()`/`closePauseMenu()`.
- **Rendering is full-redraw.** `draw()` clears and repaints grid, board, ghost, then current piece every frame; there is no dirty-rect or partial update to keep in sync.

`clearLines` mutates `board` with `splice`/`unshift` and re-tests the same index (`r++` after a removal), so the board array identity changes rows — do not hold references to row arrays across a clear.

## Conventions

Code, comments, and documentation are in English. User-facing strings in `index.html` and the overlay/HUD text in `game.js` are Spanish — keep new UI text in Spanish to match, but write the code around it in English. `game.js` is `'use strict'`, ES6+, 2-space indent, semicolons, and favors brace-less single-statement loops for the nested row/column scans.
