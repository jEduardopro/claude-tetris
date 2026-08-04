# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla-JavaScript Tetris rendered with the HTML5 Canvas 2D API. Three files, no dependencies, no `package.json`, no bundler, no transpiler, no test suite.

## Running

There is nothing to build, lint, or test. Either open the file directly (`open index.html`) or serve the directory statically (`python3 -m http.server 8000`, `npx serve .`). Verifying a change means reloading the page in a browser.

## Architecture

All logic lives in `game.js` as module-level functions over shared mutable globals declared in one `let` statement (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `lastTime`, `dropAccum`, `dropInterval`, `animId`). There is no class, module, or state container — `init()` resets every global and is also the restart handler. `theme` and `skin` are UI state, not game state: they are declared outside that statement, persisted in `localStorage` (`tetris-theme`, `tetris-skin`), and applied by `applyTheme()` / `applySkin()` so restarting never resets them.

Key invariants to preserve when changing anything:

- **Cell encoding is the color index.** A board cell holds `0` (empty) or `1`–`8`, which indexes into both `COLORS` and `PIECES`. Piece shape matrices are filled with their own type number, not `1`, so a shape doubles as its own color map. Adding a piece means appending to *both* arrays at the same index; `randomPiece` derives the range from `PIECES.length`. Skins swap the **palette**, never the index — so a new piece must also be appended to every skin palette (`NEON_COLORS`, `PASTEL_COLORS`, `PIXEL_COLORS`), all of which must stay length 9 (`null` + 8 pieces).
- **The nut (type `8`) is the only piece with an interior `0`.** Its 3×3 ring has a hollow center, so `merge` leaves that board cell empty and nothing can ever fill it — by design, a locked nut makes its middle row unclearable. `drawBlock` skips the hole, so `draw`/`drawNext` call `drawNutHole` (guarded by `isNut`) to outline it for the active piece, the ghost, and the preview only — never for locked cells, where the gap is real.
- **Rotation has no SRS state.** `rotateCW` transposes + reverses in place; `tryRotate` brute-forces horizontal kicks `[0, -1, 1, -2, 2]` and silently drops the rotation if none fit. There is no rotation-index or per-piece kick table.
- **Canvas size is duplicated in HTML.** `COLS`, `ROWS`, `BLOCK` in `game.js` must match the hardcoded `width`/`height` on `<canvas id="board">` in `index.html` (`COLS*BLOCK` × `ROWS*BLOCK`). `drawNext` also assumes the 4×4 / 120px preview canvas.
- **One `requestAnimationFrame` loop, one accumulator.** `loop()` advances `dropAccum` by real elapsed time and drops a row when it exceeds `dropInterval`; pause and game over both `cancelAnimationFrame(animId)` and `togglePause` must reset `lastTime` before restarting, or the first frame after resume banks the whole pause duration.
- **Level derives from lines only.** `clearLines` recomputes `level = floor(lines / 10) + 1` and `dropInterval = max(100, 1000 - (level - 1) * 90)`. Nothing else should write those.
- **Rendering is full-redraw, through the skin layer.** `draw()` calls `paintBackground` (clear + optional skin background) and repaints grid, board, ghost, then current piece every frame; there is no dirty-rect or partial update to keep in sync. Per-frame skin work must stay cheap.
- **`drawBlock` is a dispatcher, not a renderer.** It resolves the color from the active skin's palette, delegates to `SKINS[skin].drawBlock`, and then resets the persistent canvas state (`globalAlpha`, `shadowBlur`, `shadowColor`). Only the dispatcher resets — per-skin renderers set what they need and never clean up. Neon sets `shadowBlur`, which is sticky context state: without that reset it bleeds into the grid, the ghost and the NEXT preview. `drawNutHole` and `drawGrid` read the active skin's palette/grid color, not the global `COLORS`/`GRID_COLORS`.
- **`SKINS` shape.** `SKINS` maps a skin key (`retro`, `neon`, `pastel`, `pixel`) to `{ colors, grid: { dark, light }, background, glow, drawBlock }`. `colors` is a length-9 palette; `grid` is per page theme so the light theme keeps a readable grid; `background` is a canvas fill or `null` to let CSS (`--board-bg`) provide it; `glow` is the `shadowBlur` radius (0 = none). `COLORS`/`GRID_COLORS` are reused as-is by Retro, which must stay pixel-identical to the pre-skin render. Skin and page theme are orthogonal: the skin owns the canvas, the `theme` variable owns the page chrome. A `body.skin-<name>` class carries the CSS side (canvas border/background only).

`clearLines` mutates `board` with `splice`/`unshift` and re-tests the same index (`r++` after a removal), so the board array identity changes rows — do not hold references to row arrays across a clear.

## Conventions

Code, comments, and documentation are in English. User-facing strings in `index.html` and the overlay/HUD text in `game.js` are Spanish — keep new UI text in Spanish to match, but write the code around it in English. `game.js` is `'use strict'`, ES6+, 2-space indent, semicolons, and favors brace-less single-statement loops for the nested row/column scans.
