'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
  '#b0bec5', // Nut - steel gray
];

// The nut is the only piece with an interior 0 (its hole), drawn as a circle by drawNutHole.
const NUT = 8;

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // Nut (3x3 ring, hollow center)
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const THEME_STORAGE_KEY = 'tetris-theme';
const GRID_COLORS = { dark: '#22222e', light: '#d8d8e6' };

const SKIN_STORAGE_KEY = 'tetris-skin';

// Skin palettes. Every palette MUST be length 9: index 0 is null (empty cell) and 1-8 map to
// the piece types, exactly like COLORS (which stays as the Retro palette). Cell encoding is
// still the color index, so a skin only ever swaps the palette, never the indexes.
// Adding a new piece means extending PIECES, COLORS *and every palette below* at the same index.
const NEON_COLORS = [
  null,
  '#00e5ff', // I
  '#ffe83d', // O
  '#d453ff', // T
  '#3dff8a', // S
  '#ff4d6d', // Z
  '#4d7cff', // J
  '#ff9f1c', // L
  '#9fd6e8', // Nut
];

const PASTEL_COLORS = [
  null,
  '#a8dadc', // I
  '#ffe8a3', // O
  '#d9c2f0', // T
  '#bfe3c6', // S
  '#f7b7b7', // Z
  '#c3d7f7', // J
  '#ffd3a8', // L
  '#dcdfe6', // Nut
];

const PIXEL_COLORS = [
  null,
  '#2ec4b6', // I
  '#ffd60a', // O
  '#9d4edd', // T
  '#52b788', // S
  '#e63946', // Z
  '#4361ee', // J
  '#f77f00', // L
  '#8d99ae', // Nut
];

// One entry per skin:
//   colors     - the length-9 palette described above
//   grid       - grid line color per page theme, so the light theme keeps a readable grid
//   background - canvas background painted by paintBackground, or null to let CSS provide it
//   glow       - shadowBlur radius for the block/nut outline, or 0 for none
//   drawBlock  - the per-skin block renderer (function declarations below are hoisted)
const SKINS = {
  retro: {
    colors: COLORS,
    grid: GRID_COLORS,
    background: null,
    glow: 0,
    drawBlock: drawBlockRetro,
  },
  neon: {
    colors: NEON_COLORS,
    // The neon canvas is black under both page themes, so the grid color does not vary.
    grid: { dark: '#14203a', light: '#14203a' },
    background: '#05050c',
    glow: 12,
    drawBlock: drawBlockNeon,
  },
  pastel: {
    colors: PASTEL_COLORS,
    grid: { dark: '#2b2b3a', light: '#e6e6f2' },
    background: null,
    glow: 0,
    drawBlock: drawBlockPastel,
  },
  pixel: {
    colors: PIXEL_COLORS,
    grid: { dark: '#1e1e2a', light: '#cfcfe0' },
    background: null,
    glow: 0,
    drawBlock: drawBlockPixel,
  },
};

const SKIN_NAMES = Object.keys(SKINS);

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeToggle = document.getElementById('theme-toggle');
const skinSelect = document.getElementById('skin-select');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

// Theme is UI state, not game state: it lives outside init() so restarting the game doesn't reset it.
let theme = localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';

function applyTheme(t) {
  theme = t;
  document.body.classList.toggle('light-theme', theme === 'light');
  themeToggle.checked = theme === 'light';
}

function toggleTheme() {
  applyTheme(theme === 'dark' ? 'light' : 'dark');
  localStorage.setItem(THEME_STORAGE_KEY, theme);
  // The grid color depends on the theme, so repaint now: the loop is stopped while paused.
  draw();
  drawNext();
}

// Like theme, the skin is UI state and lives outside init() so restarting does not reset it.
let skin = SKIN_NAMES.includes(localStorage.getItem(SKIN_STORAGE_KEY))
  ? localStorage.getItem(SKIN_STORAGE_KEY)
  : 'retro';

function applySkin(s) {
  skin = SKIN_NAMES.includes(s) ? s : 'retro';
  for (const name of SKIN_NAMES)
    document.body.classList.toggle(`skin-${name}`, name === skin);
  skinSelect.value = skin;
}

function changeSkin() {
  applySkin(skinSelect.value);
  localStorage.setItem(SKIN_STORAGE_KEY, skin);
  // Apply without reloading, and even while paused or after game over (the loop is stopped then).
  draw();
  drawNext();
  // Give focus back to the document so the arrow keys keep driving the piece, not the select.
  skinSelect.blur();
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * (PIECES.length - 1)) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

// Retro: the original render - flat square block with a top highlight.
function drawBlockRetro(context, x, y, color, size, alpha) {
  context.globalAlpha = alpha;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
}

// Neon: dark core with a glowing stroke. shadowBlur is reset by drawBlock, never here.
function drawBlockNeon(context, x, y, color, size, alpha) {
  const px = x * size + 2, py = y * size + 2, s = size - 4;
  context.globalAlpha = alpha;
  context.fillStyle = '#0b0b16';
  context.fillRect(px, py, s, s);
  context.globalAlpha = alpha * 0.3;
  context.fillStyle = color;
  context.fillRect(px, py, s, s);
  context.globalAlpha = alpha;
  context.shadowColor = color;
  context.shadowBlur = SKINS.neon.glow;
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.strokeRect(px + 1, py + 1, s - 2, s - 2);
}

// Pastel: soft colors with rounded corners; roundRect is recent, so fall back to fillRect.
function drawBlockPastel(context, x, y, color, size, alpha) {
  const px = x * size + 2, py = y * size + 2, s = size - 4;
  const radius = Math.max(3, Math.round(size * 0.22));
  context.globalAlpha = alpha;
  context.fillStyle = color;
  if (typeof context.roundRect === 'function') {
    context.beginPath();
    context.roundRect(px, py, s, s, radius);
    context.fill();
  } else {
    context.fillRect(px, py, s, s);
  }
  context.globalAlpha = alpha * 0.45;
  context.fillStyle = '#ffffff';
  context.fillRect(px + s * 0.22, py + s * 0.16, s * 0.56, Math.max(2, s * 0.12));
}

// Pixel art: full-bleed block with a bevel and a dithered inner texture on a unit grid.
function drawBlockPixel(context, x, y, color, size, alpha) {
  const px = x * size, py = y * size;
  const u = Math.max(2, Math.floor(size / 10)); // texture pixel unit
  context.globalAlpha = alpha;
  context.fillStyle = color;
  context.fillRect(px, py, size, size);
  // bevel: light top/left, dark bottom/right
  context.fillStyle = 'rgba(255,255,255,0.32)';
  context.fillRect(px, py, size, u);
  context.fillRect(px, py, u, size);
  context.fillStyle = 'rgba(0,0,0,0.35)';
  context.fillRect(px, py + size - u, size, u);
  context.fillRect(px + size - u, py, u, size);
  // dithering
  context.fillStyle = 'rgba(0,0,0,0.18)';
  for (let i = 2; i < 8; i++)
    for (let j = 2; j < 8; j++)
      if ((i + j) % 2 === 0) context.fillRect(px + i * u, py + j * u, u, u);
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  SKINS[skin].drawBlock(context, x, y, SKINS[skin].colors[colorIndex], size, alpha ?? 1);
  // Reset the persistent context state a skin may have set. shadowBlur/shadowColor in
  // particular would otherwise leak into the grid, the ghost and the NEXT preview.
  context.globalAlpha = 1;
  context.shadowBlur = 0;
  context.shadowColor = 'transparent';
}

// Paints the skin background over a freshly cleared canvas (no-op when CSS provides it).
function paintBackground(context, width, height) {
  context.clearRect(0, 0, width, height);
  const background = SKINS[skin].background;
  if (!background) return;
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);
}

// Rotation is a no-op on the nut (it is symmetric), so the shape alone identifies it.
function isNut(shape) {
  return shape.length === 3 && shape[1][1] === 0 && shape[0][0] === NUT;
}

// drawBlock skips the nut's hole (a 0 cell), so outline it here to read as a nut.
function drawNutHole(context, x, y, size, alpha) {
  const active = SKINS[skin];
  context.globalAlpha = alpha ?? 1;
  context.strokeStyle = active.colors[NUT];
  if (active.glow) {
    context.shadowColor = active.colors[NUT];
    context.shadowBlur = active.glow;
  }
  context.lineWidth = 2;
  context.beginPath();
  context.arc(x * size + size / 2, y * size + size / 2, size * 0.3, 0, Math.PI * 2);
  context.stroke();
  context.globalAlpha = 1;
  context.shadowBlur = 0;
  context.shadowColor = 'transparent';
}

function drawGrid() {
  ctx.strokeStyle = SKINS[skin].grid[theme];
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  paintBackground(ctx, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);
  if (isNut(current.shape)) drawNutHole(ctx, current.x + 1, gy + 1, BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
  if (isNut(current.shape)) drawNutHole(ctx, current.x + 1, current.y + 1, BLOCK);
}

function drawNext() {
  const NB = 30;
  paintBackground(nextCtx, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
  if (isNut(shape)) drawNutHole(nextCtx, offX + 1, offY + 1, NB);
}

function endGame() {
  if (gameOver) return;
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  // lockPiece() above may have ended the game; stop scheduling frames so pieces
  // don't keep spawning and stacking behind the overlay.
  if (gameOver) return;
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  // Let form controls (the skin select, the theme switch) own the keyboard while focused.
  if (e.target instanceof Element && e.target.closest('select, input, button')) return;
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);
themeToggle.addEventListener('change', toggleTheme);
skinSelect.addEventListener('change', changeSkin);

applyTheme(theme);
applySkin(skin);
init();
