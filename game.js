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

const HIGHSCORES_STORAGE_KEY = 'tetris-highscores';
const RECORDS_STORAGE_KEY = 'tetris-records';
const MAX_HIGHSCORES = 5;
const MAX_NAME_LENGTH = 12;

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
const nameForm = document.getElementById('name-form');
const playerNameInput = document.getElementById('player-name');
const saveScoreBtn = document.getElementById('save-score-btn');
const highScoresList = document.getElementById('highscores');
const resetScoresBtn = document.getElementById('reset-scores-btn');
const bestComboEl = document.getElementById('best-combo');
const bestLinesEl = document.getElementById('best-lines');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId,
  combo, maxCombo, scoreSaved;

// Theme is UI state, not game state: it lives outside init() so restarting the game doesn't reset it.
let theme = localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';

// Records are persistent state, not game state: they live outside init() so restarting keeps them.
// bestCombo / bestLines get their stored values from loadRecords(), called during startup below.
let highScores = loadHighScores();
let bestCombo = 0;
let bestLines = 0;

function applyTheme(t) {
  theme = t;
  document.body.classList.toggle('light-theme', theme === 'light');
  themeToggle.checked = theme === 'light';
}

function toggleTheme() {
  applyTheme(theme === 'dark' ? 'light' : 'dark');
  localStorage.setItem(THEME_STORAGE_KEY, theme);
}

// localStorage may hold data written by an older version, by another tab, or plain garbage,
// so every read is wrapped in try/catch and validated field by field before it is trusted.
function isValidEntry(entry) {
  return !!entry && typeof entry === 'object'
    && typeof entry.name === 'string'
    && typeof entry.score === 'number' && Number.isFinite(entry.score);
}

function normalizeEntry(entry) {
  return {
    name: entry.name.slice(0, MAX_NAME_LENGTH) || 'Anónimo',
    score: Math.max(0, Math.floor(entry.score)),
    lines: typeof entry.lines === 'number' && Number.isFinite(entry.lines) ? Math.max(0, Math.floor(entry.lines)) : 0,
  };
}

function loadHighScores() {
  let parsed;
  try {
    parsed = JSON.parse(localStorage.getItem(HIGHSCORES_STORAGE_KEY));
  } catch (err) {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter(isValidEntry)
    .map(normalizeEntry)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_HIGHSCORES);
}

function loadRecords() {
  let parsed;
  try {
    parsed = JSON.parse(localStorage.getItem(RECORDS_STORAGE_KEY));
  } catch (err) {
    parsed = null;
  }
  const valid = !!parsed && typeof parsed === 'object' && !Array.isArray(parsed);
  const readNumber = key => {
    const value = valid ? parsed[key] : 0;
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  };
  bestCombo = readNumber('bestCombo');
  bestLines = readNumber('bestLines');
}

function persistHighScores() {
  try {
    localStorage.setItem(HIGHSCORES_STORAGE_KEY, JSON.stringify(highScores));
  } catch (err) {
    // Storage full or disabled: records simply are not persisted this run.
  }
}

function persistRecords() {
  try {
    localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify({ bestCombo, bestLines }));
  } catch (err) {
    // Storage full or disabled: records simply are not persisted this run.
  }
}

function qualifiesForHighScores(value) {
  if (value <= 0) return false;
  return highScores.length < MAX_HIGHSCORES || value > highScores[highScores.length - 1].score;
}

// Syncs the records DOM (list + best combo + best lines) with the persisted variables.
// highlightIndex marks the entry just added; pass nothing to render without a highlight.
function renderRecords(highlightIndex) {
  highScoresList.textContent = '';
  if (!highScores.length) {
    const empty = document.createElement('li');
    empty.className = 'highscore-empty';
    empty.textContent = 'Aún no hay récords';
    highScoresList.appendChild(empty);
  } else {
    highScores.forEach((entry, i) => {
      const row = document.createElement('li');
      row.className = 'highscore-row';
      if (i === highlightIndex) row.classList.add('highscore-new');
      const rank = document.createElement('span');
      rank.className = 'highscore-rank';
      rank.textContent = `${i + 1}.`;
      const name = document.createElement('span');
      name.className = 'highscore-name';
      name.textContent = entry.name;
      const value = document.createElement('span');
      value.className = 'highscore-score';
      value.textContent = entry.score.toLocaleString();
      row.append(rank, name, value);
      highScoresList.appendChild(row);
    });
  }
  bestComboEl.textContent = bestCombo;
  bestLinesEl.textContent = bestLines;
}

function showNameForm(show) {
  nameForm.classList.toggle('hidden', !show);
  saveScoreBtn.disabled = !show;
  if (show) playerNameInput.focus();
}

function saveScore() {
  // Guard against a double submit (Enter plus click, or a second click) adding the same score twice.
  if (scoreSaved || !qualifiesForHighScores(score)) return;
  scoreSaved = true;
  const name = playerNameInput.value.trim().slice(0, MAX_NAME_LENGTH) || 'Anónimo';
  const entry = { name, score, lines };
  highScores.push(entry);
  highScores.sort((a, b) => b.score - a.score);
  highScores = highScores.slice(0, MAX_HIGHSCORES);
  persistHighScores();
  showNameForm(false);
  renderRecords(highScores.indexOf(entry));
}

function resetScores() {
  if (!confirm('¿Seguro que quieres borrar todos los récords?')) return;
  highScores = [];
  bestCombo = 0;
  bestLines = 0;
  try {
    localStorage.removeItem(HIGHSCORES_STORAGE_KEY);
    localStorage.removeItem(RECORDS_STORAGE_KEY);
  } catch (err) {
    // Nothing to do: the in-memory records are already cleared.
  }
  renderRecords();
  // The emptied table may make the current run qualify again.
  if (gameOver && !scoreSaved) showNameForm(qualifiesForHighScores(score));
}

function updateBestRecords() {
  let changed = false;
  if (maxCombo > bestCombo) { bestCombo = maxCombo; changed = true; }
  if (lines > bestLines) { bestLines = lines; changed = true; }
  if (changed) persistRecords();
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
  return cleared;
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
  // Combo = consecutive line-clearing pieces: one step per piece that clears, reset by a piece that does not.
  if (clearLines()) {
    combo++;
    if (combo > maxCombo) maxCombo = combo;
  } else {
    combo = 0;
  }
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

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

// Rotation is a no-op on the nut (it is symmetric), so the shape alone identifies it.
function isNut(shape) {
  return shape.length === 3 && shape[1][1] === 0 && shape[0][0] === NUT;
}

// drawBlock skips the nut's hole (a 0 cell), so outline it here to read as a nut.
function drawNutHole(context, x, y, size, alpha) {
  context.globalAlpha = alpha ?? 1;
  context.strokeStyle = COLORS[NUT];
  context.lineWidth = 2;
  context.beginPath();
  context.arc(x * size + size / 2, y * size + size / 2, size * 0.3, 0, Math.PI * 2);
  context.stroke();
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = GRID_COLORS[theme];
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
  ctx.clearRect(0, 0, canvas.width, canvas.height);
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
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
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
  updateBestRecords();
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  playerNameInput.value = '';
  renderRecords();
  // Unhide before showNameForm: focus() is a no-op while an ancestor is display:none.
  overlay.classList.remove('hidden');
  showNameForm(qualifiesForHighScores(score));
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
    showNameForm(false);
    renderRecords();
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
  combo = 0;
  maxCombo = 0;
  scoreSaved = false;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  showNameForm(false);
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

// The keydown handler is bound to document, so it also fires while the player types their name.
// Every game key (P included) must be ignored while a text field has focus. Only text-entry
// fields count: the theme toggle is an input too and focusing it must not swallow the arrow keys.
const TEXT_INPUT_TYPES = ['text', 'search', 'email', 'url', 'password', 'number', 'tel'];

function isTypingTarget(target) {
  if (!target || !target.tagName) return false;
  const tag = target.tagName.toLowerCase();
  if (tag === 'textarea') return true;
  if (tag === 'input') return TEXT_INPUT_TYPES.includes((target.type || 'text').toLowerCase());
  return target.isContentEditable === true;
}

document.addEventListener('keydown', e => {
  if (isTypingTarget(e.target)) return;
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
nameForm.addEventListener('submit', e => {
  e.preventDefault();
  saveScore();
});
resetScoresBtn.addEventListener('click', resetScores);

applyTheme(theme);
loadRecords();
renderRecords();
init();
