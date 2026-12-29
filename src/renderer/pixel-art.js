// High-craft 32x32 pixel-art sprite engine + Codex v1/v2 spritesheet adapter.
// Designed for calm, crisp desktop companionship at 3x integer scale (96x96px).

const SPRITE_SIZE = 32;

// Shared drawing helper: stamp a shape onto a 32x32 RGBA pixel grid.
function createGrid(size = SPRITE_SIZE) {
  return Array.from({ length: size }, () => Array(size).fill('.'));
}

function px(g, x, y, ch) {
  const ix = Math.round(x);
  const iy = Math.round(y);
  if (iy >= 0 && iy < g.length && ix >= 0 && ix < g[0].length) {
    g[iy][ix] = ch;
  }
}

function rect(g, x, y, w, h, ch) {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) px(g, x + dx, y + dy, ch);
  }
}

function ellipse(g, cx, cy, rx, ry, ch) {
  for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
    for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      if (dx * dx + dy * dy <= 1.0) px(g, x, y, ch);
    }
  }
}

function tri(g, x1, y1, x2, y2, x3, y3, ch) {
  const minX = Math.floor(Math.min(x1, x2, x3));
  const maxX = Math.ceil(Math.max(x1, x2, x3));
  const minY = Math.floor(Math.min(y1, y2, y3));
  const maxY = Math.ceil(Math.max(y1, y2, y3));
  const area = (ax, ay, bx, by, cx, cy) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const s = area(x1, y1, x2, y2, x3, y3);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const p1 = area(x1, y1, x2, y2, x + 0.5, y + 0.5);
      const p2 = area(x2, y2, x3, y3, x + 0.5, y + 0.5);
      const p3 = area(x3, y3, x1, y1, x + 0.5, y + 0.5);
      if (s >= 0 ? p1 >= -0.5 && p2 >= -0.5 && p3 >= -0.5 : p1 <= 0.5 && p2 <= 0.5 && p3 <= 0.5) {
        px(g, x, y, ch);
      }
    }
  }
}

// Add a crisp 1px dark outline around all filled pixels (orthogonal neighbors).
function applyOutline(g, outlineCh = 'O') {
  const h = g.length;
  const w = g[0].length;
  const copy = g.map((r) => [...r]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (copy[y][x] !== '.') continue;
      const hit =
        (y > 0 && copy[y - 1][x] !== '.') ||
        (y < h - 1 && copy[y + 1][x] !== '.') ||
        (x > 0 && copy[y][x - 1] !== '.') ||
        (x < w - 1 && copy[y][x + 1] !== '.');
      if (hit) g[y][x] = outlineCh;
    }
  }
  return g;
}

function drawGroundShadow(ctx, cx, cy, rx, ry, alpha = 0.28) {
  ctx.save();
  ctx.fillStyle = `rgba(10, 12, 24, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------- Palettes ----------
const PALETTES = {
  astro: {
    O: '#1a1b34', // crisp dark indigo outline
    W: '#f7f9ff', // bright fur/suit
    S: '#d6e0f5', // cool soft shade
    D: '#9eacd4', // deeper shadow
    P: '#f4a4c0', // inner ear pink
    p: '#f27aa8', // deep blush
    V: '#181a36', // visor dark
    v: '#292d59', // visor mid sheen
    C: '#6be7ff', // cyan glow
    A: '#a78bfa', // lavender glow
    G: '#3f4575', // backpack/collar
    g: '#2a2e55', // backpack shade
    Y: '#ffd166', // emblem star
    R: '#ff7b8b', // error eye
  },
  nova: {
    O: '#241521', // warm plum outline
    W: '#fff4e6', // cream cheek/chest
    S: '#f2dec9', // warm cream shade
    F: '#f07c5c', // coral fox fur
    f: '#cf5a3f', // deeper coral shade
    H: '#ffad85', // fur highlight
    E: '#4a2632', // ear tip dark
    N: '#3c3b7a', // starry indigo scarf
    n: '#272654', // scarf shade
    Y: '#ffd97d', // scarf star
    K: '#231624', // dark glossy eye
    C: '#7de8ff', // eye catchlight
    P: '#ff96a8', // blush
    R: '#ff6b7d', // error
  },
  bit: {
    O: '#152424', // deep teal-slate outline
    B: '#7ad8c5', // mint plumage
    b: '#52b2a2', // deeper mint shade
    H: '#b6f2e5', // soft feather highlight
    W: '#f2faf7', // cream belly / face disc
    S: '#cde6de', // belly shade
    T: '#455a6e', // slate headphones / wings
    t: '#2d3e4f', // dark slate shade
    Y: '#ffbf5e', // beak & feet
    y: '#df9136', // beak shade
    K: '#162426', // pupil
    G: '#a78bfa', // headphone accent glow
    C: '#6be7ff', // glass sheen
    P: '#ff9cb0', // blush
    R: '#ff7b8b', // error
  },
};

// ---------- Pose Builders (32x32) ----------
function buildAstro(pose) {
  const g = createGrid();
  const bodyY = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 1 : pose === 'done' ? -1 : 0;
  const headY = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 2 : pose === 'done' ? -1 : 0;
  const waveUp = pose === 'approval1';

  // Tail (calm curl right side)
  const tailShift = pose === 'work2' || pose === 'done' ? -1 : 0;
  rect(g, 22, 23 + bodyY + tailShift, 4, 2, 'W');
  rect(g, 25, 20 + bodyY + tailShift, 2, 4, 'W');
  px(g, 25, 19 + bodyY + tailShift, 'C');
  px(g, 26, 23 + bodyY + tailShift, 'S');

  // Mini backpack
  rect(g, 6, 19 + bodyY, 3, 6, 'G');
  px(g, 6, 20 + bodyY, 'C');
  px(g, 6, 22 + bodyY, 'A');

  // Rounded space suit body
  ellipse(g, 16, 23.5 + bodyY, 6.2, 4.4, 'W');
  rect(g, 10, 24 + bodyY, 12, 3, 'S');
  // Collar + chest emblem
  rect(g, 11, 20 + bodyY, 10, 2, 'G');
  px(g, 15, 20 + bodyY, 'C');
  px(g, 16, 20 + bodyY, 'Y');
  px(g, 16, 21 + bodyY, 'A');

  // Little feet
  rect(g, 11, 27 + bodyY, 4, 2, 'S');
  rect(g, 17, 27 + bodyY, 4, 2, 'S');
  rect(g, 11, 27 + bodyY, 3, 1, 'W');
  rect(g, 17, 27 + bodyY, 3, 1, 'W');

  // Paws
  rect(g, 9, 22 + bodyY, 2, 3, 'W');
  if (waveUp || pose === 'approval2') {
    rect(g, 23, waveUp ? 15 + bodyY : 17 + bodyY, 2, 4, 'W');
    px(g, 24, waveUp ? 15 + bodyY : 17 + bodyY, 'P');
  } else {
    rect(g, 21, 22 + bodyY, 2, 3, 'W');
  }

  // Ears
  tri(g, 8, 12 + headY, 7, 4 + headY, 13, 8 + headY, 'W');
  tri(g, 24, 12 + headY, 25, 4 + headY, 19, 8 + headY, 'W');
  tri(g, 9, 10 + headY, 8.5, 6 + headY, 12, 8.5 + headY, 'P');
  tri(g, 23, 10 + headY, 23.5, 6 + headY, 20, 8.5 + headY, 'P');

  // Head dome
  ellipse(g, 16, 13.5 + headY, 8.6, 6.8, 'W');
  // Soft shading under chin & sides
  rect(g, 9, 18 + headY, 14, 2, 'S');
  px(g, 8, 15 + headY, 'S');
  px(g, 23, 15 + headY, 'S');

  // Cosmic visor
  rect(g, 9, 10 + headY, 14, 7, 'V');
  rect(g, 10, 9 + headY, 12, 9, 'V');
  // Subtle visor reflection
  rect(g, 11, 10 + headY, 4, 1, 'v');
  px(g, 11, 11 + headY, 'v');

  // Eyes inside visor
  const ey = 13 + headY;
  const shift = pose === 'thinking' ? 1 : pose === 'work2' ? -1 : 0;
  if (pose === 'blink' || pose === 'sleep') {
    rect(g, 11, ey + 1, 3, 1, 'C');
    rect(g, 18, ey + 1, 3, 1, 'A');
  } else if (pose === 'done') {
    // Happy ^ ^
    px(g, 11, ey + 1, 'C'); px(g, 12, ey, 'C'); px(g, 13, ey + 1, 'C');
    px(g, 18, ey + 1, 'A'); px(g, 19, ey, 'A'); px(g, 20, ey + 1, 'A');
  } else if (pose === 'error') {
    px(g, 11, ey, 'R'); px(g, 13, ey, 'R'); px(g, 12, ey + 1, 'R');
    px(g, 11, ey + 2, 'R'); px(g, 13, ey + 2, 'R');
    px(g, 18, ey, 'R'); px(g, 20, ey, 'R'); px(g, 19, ey + 1, 'R');
    px(g, 18, ey + 2, 'R'); px(g, 20, ey + 2, 'R');
  } else {
    rect(g, 11 + shift, ey, 2, 3, 'C');
    px(g, 11 + shift, ey, 'W');
    rect(g, 19 + shift, ey, 2, 3, 'A');
    px(g, 19 + shift, ey, 'W');
  }

  // Cheeks + tiny mouth
  px(g, 10, ey + 3, 'p');
  px(g, 21, ey + 3, 'p');
  if (pose === 'error') {
    rect(g, 15, ey + 3, 2, 1, 'p');
  } else {
    px(g, 15, ey + 3, 'P');
    px(g, 16, ey + 3, 'P');
  }

  return applyOutline(g, 'O');
}

function buildNova(pose) {
  const g = createGrid();
  const bodyY = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 1 : pose === 'done' ? -1 : 0;
  const headY = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 2 : pose === 'done' ? -1 : 0;
  const waveUp = pose === 'approval1';

  // Fluffy fox tail behind right side
  const tailShift = pose === 'work2' || pose === 'done' ? -1 : 0;
  ellipse(g, 24.5, 22.5 + bodyY + tailShift, 4.2, 3.6, 'F');
  ellipse(g, 26, 20.5 + bodyY + tailShift, 2.3, 2.2, 'W');
  px(g, 23, 24 + bodyY + tailShift, 'f');

  // Body
  ellipse(g, 15.5, 23.5 + bodyY, 5.8, 4.4, 'F');
  ellipse(g, 15.5, 24.5 + bodyY, 3.4, 2.9, 'W');
  rect(g, 11, 27 + bodyY, 3, 2, 'f');
  rect(g, 17, 27 + bodyY, 3, 2, 'f');

  // Starry indigo scarf
  rect(g, 10, 19 + bodyY, 11, 3, 'N');
  rect(g, 11, 20 + bodyY, 9, 1, 'n');
  px(g, 14, 20 + bodyY, 'Y');
  rect(g, 18, 22 + bodyY, 2, 3, 'N');
  px(g, 19, 23 + bodyY, 'Y');

  // Front paw wave
  if (waveUp || pose === 'approval2') {
    rect(g, 21, waveUp ? 16 + bodyY : 18 + bodyY, 3, 4, 'W');
    px(g, 22, waveUp ? 16 + bodyY : 18 + bodyY, 'f');
  }

  // Tall fennec ears
  tri(g, 7, 13 + headY, 5, 3 + headY, 13, 8 + headY, 'F');
  tri(g, 24, 13 + headY, 26, 3 + headY, 18, 8 + headY, 'F');
  tri(g, 8, 11 + headY, 6.5, 5 + headY, 12, 9 + headY, 'W');
  tri(g, 23, 11 + headY, 24.5, 5 + headY, 19, 9 + headY, 'W');
  rect(g, 5, 3 + headY, 2, 2, 'E');
  rect(g, 24, 3 + headY, 2, 2, 'E');

  // Head
  ellipse(g, 15.5, 13.5 + headY, 8.2, 6.4, 'F');
  // Highlight tuft
  rect(g, 13, 8 + headY, 5, 1, 'H');
  // Cream cheeks & muzzle
  ellipse(g, 15.5, 16.5 + headY, 6.6, 3.2, 'W');
  rect(g, 11, 18 + headY, 9, 1, 'S');

  // Eyes
  const ey = 13 + headY;
  const shift = pose === 'thinking' ? 1 : pose === 'work2' ? -1 : 0;
  if (pose === 'blink' || pose === 'sleep') {
    rect(g, 11, ey + 1, 3, 1, 'K');
    rect(g, 18, ey + 1, 3, 1, 'K');
  } else if (pose === 'done') {
    px(g, 11, ey + 1, 'K'); px(g, 12, ey, 'K'); px(g, 13, ey + 1, 'K');
    px(g, 18, ey + 1, 'K'); px(g, 19, ey, 'K'); px(g, 20, ey + 1, 'K');
  } else if (pose === 'error') {
    px(g, 11, ey, 'R'); px(g, 13, ey, 'R'); px(g, 12, ey + 1, 'R');
    px(g, 18, ey, 'R'); px(g, 20, ey, 'R'); px(g, 19, ey + 1, 'R');
  } else {
    rect(g, 11 + shift, ey, 2, 3, 'K');
    px(g, 11 + shift, ey, 'C');
    rect(g, 18 + shift, ey, 2, 3, 'K');
    px(g, 18 + shift, ey, 'C');
  }

  // Blush + cute centered nose
  px(g, 9, ey + 3, 'P');
  px(g, 21, ey + 3, 'P');
  px(g, 15, ey + 3, 'K');
  px(g, 16, ey + 3, 'K');

  return applyOutline(g, 'O');
}

function buildBit(pose) {
  const g = createGrid();
  const bodyY = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 1 : pose === 'done' ? -1 : 0;
  const headY = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 2 : pose === 'done' ? -1 : 0;
  const waveUp = pose === 'approval1';

  // Cozy owl body
  ellipse(g, 16, 18.5 + bodyY, 8.6, 8.6, 'B');
  // Feather belly disc
  ellipse(g, 16, 22 + bodyY, 5.4, 4.4, 'W');
  rect(g, 12, 24 + bodyY, 8, 2, 'S');
  // Subtle feather ticks
  px(g, 14, 21 + bodyY, 'b');
  px(g, 18, 21 + bodyY, 'b');
  px(g, 16, 23 + bodyY, 'b');

  // Top head tufts
  tri(g, 9, 10 + headY, 8, 6 + headY, 13, 9 + headY, 'b');
  tri(g, 23, 10 + headY, 24, 6 + headY, 19, 9 + headY, 'b');
  rect(g, 13, 10 + headY, 6, 1, 'H');

  // Cozy face disc
  ellipse(g, 16, 14 + headY, 6.8, 4.5, 'W');

  // Slate mini headphones (clean silhouette above wings)
  rect(g, 7, 11 + headY, 2, 4, 'T');
  px(g, 7, 13 + headY, 'G');
  rect(g, 23, 11 + headY, 2, 4, 'T');
  px(g, 24, 13 + headY, 'G');
  rect(g, 10, 8 + headY, 12, 1, 'T');

  // Compact wings
  ellipse(g, 8.2, 21 + bodyY, 1.8, 3.2, 'T');
  if (waveUp || pose === 'approval2') {
    ellipse(g, 24, waveUp ? 17 + bodyY : 19 + bodyY, 1.9, 3.2, 'T');
  } else {
    ellipse(g, 23.8, 21 + bodyY, 1.8, 3.2, 'T');
  }

  // Round glasses frames (clean, not touching wings)
  const ey = 13 + headY;
  rect(g, 10, ey - 1, 4, 1, 't');
  rect(g, 10, ey + 3, 4, 1, 't');
  rect(g, 18, ey - 1, 4, 1, 't');
  rect(g, 18, ey + 3, 4, 1, 't');
  px(g, 15, ey + 1, 't');
  px(g, 16, ey + 1, 't');

  // Eyes inside glasses
  const shift = pose === 'thinking' ? 1 : pose === 'work2' ? -1 : 0;
  if (pose === 'blink' || pose === 'sleep') {
    rect(g, 11, ey + 1, 3, 1, 'K');
    rect(g, 18, ey + 1, 3, 1, 'K');
  } else if (pose === 'done') {
    px(g, 10, ey + 1, 'K'); px(g, 11, ey, 'K'); px(g, 12, ey + 1, 'K');
    px(g, 19, ey + 1, 'K'); px(g, 20, ey, 'K'); px(g, 21, ey + 1, 'K');
  } else if (pose === 'error') {
    px(g, 10, ey, 'R'); px(g, 12, ey, 'R'); px(g, 11, ey + 1, 'R');
    px(g, 19, ey, 'R'); px(g, 21, ey, 'R'); px(g, 20, ey + 1, 'R');
  } else {
    rect(g, 11 + shift, ey, 2, 3, 'K');
    px(g, 11 + shift, ey, 'C');
    rect(g, 19 + shift, ey, 2, 3, 'K');
    px(g, 19 + shift, ey, 'C');
  }

  // Beak + cheeks
  px(g, 15, ey + 2, 'Y');
  px(g, 16, ey + 2, 'Y');
  px(g, 15.5, ey + 3, 'y');
  px(g, 10, ey + 2, 'P');
  px(g, 21, ey + 2, 'P');

  // Little feet
  rect(g, 12, 27 + bodyY, 3, 2, 'Y');
  rect(g, 17, 27 + bodyY, 3, 2, 'Y');

  return applyOutline(g, 'O');
}

const BUILDERS = {
  astro: buildAstro,
  nova: buildNova,
  bit: buildBit,
};

const POSES = [
  'idle',
  'idleBreathe',
  'blink',
  'sleep',
  'thinking',
  'work1',
  'work2',
  'approval1',
  'approval2',
  'done',
  'error',
];

const spriteCache = new Map();

function renderMatrixToCanvas(grid, palette) {
  const c = document.createElement('canvas');
  c.width = SPRITE_SIZE;
  c.height = SPRITE_SIZE;
  const ctx = c.getContext('2d');
  for (let y = 0; y < SPRITE_SIZE; y++) {
    for (let x = 0; x < SPRITE_SIZE; x++) {
      const ch = grid[y][x];
      if (ch === '.') continue;
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

function getSpriteCanvas(petId, pose) {
  const id = BUILDERS[petId] ? petId : 'astro';
  const key = `${id}:${pose}`;
  if (!spriteCache.has(key)) {
    const grid = BUILDERS[id](pose);
    spriteCache.set(key, renderMatrixToCanvas(grid, PALETTES[id]));
  }
  return spriteCache.get(key);
}

/** Generate a crisp PNG data URL thumbnail for pickers (panel & MCP sidebar). */
function renderPetThumbnailDataUrl(petId, size = 48) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(getSpriteCanvas(petId, 'idle'), 0, 0, size, size);
  return c.toDataURL('image/png');
}

// Codex v1/v2 spritesheet row mappings (192x208px cells, 8 columns).
const CODEX_ROWS = {
  idle: { row: 0, frames: 6, fps: 1.5 },
  working: { row: 7, frames: 6, fps: 4.5 },
  thinking: { row: 6, frames: 6, fps: 2.0 },
  approval: { row: 3, frames: 4, fps: 3.5 },
  done: { row: 4, frames: 5, fps: 4.5 },
  error: { row: 5, frames: 8, fps: 3.0 },
  sleeping: { row: 0, frames: 2, fps: 0.7 },
};

class PixelPetRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 104;
    this.height = 104;
    this.dpr = window.devicePixelRatio || 1;
    this.petId = 'astro';
    this.status = 'idle';
    this.externalSheet = null; // { id, img, cellW, cellH }
    this.sheetCache = new Map();
    this.lastFrame = performance.now();
    this.startTime = this.lastFrame;
    this.nextBlinkAt = this.lastFrame + 5000 + Math.random() * 3000;
    this.blinkUntil = 0;
    this.doneUntil = 0;
    this.patUntil = 0;
    this.sparkles = [];
    this.rafId = null;
    this.timerId = null;
    this.paused = Boolean(document.hidden);

    this.resize();
    this.tick = this.tick.bind(this);
    document.addEventListener('visibilitychange', () => {
      this.paused = Boolean(document.hidden);
      if (this.paused) this.stopSchedulers();
      else this.scheduleNow();
    });
    this.scheduleNow();
  }

  stopSchedulers() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  scheduleNow() {
    if (this.paused) return;
    this.stopSchedulers();
    this.tick(performance.now());
  }

  needsSmoothLoop(now) {
    if (this.sparkles.length > 0) return true;
    if (this.status === 'approval') return true;
    if (this.status === 'done' && now < this.doneUntil) return true;
    if (now < this.patUntil) return true;
    return false;
  }

  nextLowPowerDelay(now) {
    if (this.status === 'working') return 320;
    if (this.status === 'thinking') return 850;
    if (this.status === 'sleeping') return 260;
    if (now < this.blinkUntil) return Math.max(40, this.blinkUntil - now + 10);
    const untilBlink = Math.max(120, this.nextBlinkAt - now);
    const untilBreath = 3200 - (now % 3200) + 15;
    return Math.min(untilBlink, untilBreath);
  }

  resize() {
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  setState({ petId, status, spriteUrl, cellWidth = 192, cellHeight = 208 }) {
    const prevStatus = this.status;
    if (status) this.status = status;

    if (prevStatus !== 'done' && this.status === 'done') {
      // One brief happy hop (1.8s), then settle calmly!
      this.doneUntil = performance.now() + 1800;
      this.spawnSparkles(['#6ee7b7', '#7ce8ff', '#ffd166'], 7);
    }

    if (petId && petId !== this.petId) {
      this.petId = petId;
      this.externalSheet = null;
      if (spriteUrl && !BUILDERS[petId]) {
        this.loadExternalSheet(petId, spriteUrl, cellWidth, cellHeight);
      }
    }
    this.scheduleNow();
  }

  loadExternalSheet(id, url, cellW, cellH) {
    if (this.sheetCache.has(id)) {
      this.externalSheet = this.sheetCache.get(id);
      this.scheduleNow();
      return;
    }
    const img = new Image();
    img.onload = () => {
      const entry = { id, img, cellW, cellH };
      this.sheetCache.set(id, entry);
      if (this.petId === id) {
        this.externalSheet = entry;
        this.scheduleNow();
      }
    };
    img.src = url;
  }

  pat() {
    this.patUntil = performance.now() + 650;
    this.spawnSparkles(['#ff8fb3', '#7ce8ff'], 5);
    this.scheduleNow();
  }

  spawnSparkles(colors, count) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.8;
      const spd = 22 + Math.random() * 24;
      this.sparkles.push({
        x: 52 + (Math.random() - 0.5) * 32,
        y: 34 + (Math.random() - 0.5) * 12,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.35,
        color: colors[i % colors.length],
      });
    }
  }

  resolvePose(now) {
    if (now < this.patUntil) return 'done';
    if (this.status === 'sleeping') return 'sleep';
    if (this.status === 'error') return 'error';
    if (this.status === 'approval') return Math.floor(now / 420) % 2 === 0 ? 'approval1' : 'approval2';
    if (this.status === 'done') {
      if (now < this.doneUntil) return 'done';
      if (now > this.nextBlinkAt) {
        this.blinkUntil = now + 130;
        this.nextBlinkAt = now + 5200 + Math.random() * 3200;
      }
      return now < this.blinkUntil ? 'blink' : Math.floor(now / 3200) % 2 === 0 ? 'idle' : 'idleBreathe';
    }
    if (this.status === 'working') return Math.floor(now / 320) % 2 === 0 ? 'work1' : 'work2';
    if (this.status === 'thinking') return Math.floor(now / 900) % 2 === 0 ? 'thinking' : 'idle';

    // Completely calm idle: 1px breath every ~3.2s + natural blink every 5-8s.
    if (now > this.nextBlinkAt) {
      this.blinkUntil = now + 130;
      this.nextBlinkAt = now + 5000 + Math.random() * 3500;
    }
    if (now < this.blinkUntil) return 'blink';
    return Math.floor(now / 3200) % 2 === 0 ? 'idle' : 'idleBreathe';
  }

  tick(now) {
    this.rafId = null;
    this.timerId = null;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.imageSmoothingEnabled = false;

    // Ground contact shadow
    drawGroundShadow(ctx, 52, 91, 24, 5, this.status === 'sleeping' ? 0.2 : 0.3);

    // Subtle pulsing amber ring ONLY when awaiting user approval
    if (this.status === 'approval') {
      const p = ((now - this.startTime) / 1400) % 1;
      ctx.save();
      ctx.strokeStyle = '#ffcb57';
      ctx.globalAlpha = (1 - p) * 0.72;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(52, 54, 34 + p * 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const hopY = this.status === 'done' && now < this.doneUntil ? -Math.abs(Math.sin((now - this.startTime) / 130)) * 5 : 0;

    if (this.externalSheet && this.externalSheet.img.complete) {
      const meta = CODEX_ROWS[this.status] || CODEX_ROWS.idle;
      const frame = Math.floor(((now - this.startTime) / 1000) * meta.fps) % meta.frames;
      const sx = frame * this.externalSheet.cellW;
      const sy = meta.row * this.externalSheet.cellH;
      const drawW = 88;
      const drawH = Math.round((drawW * this.externalSheet.cellH) / this.externalSheet.cellW);
      ctx.drawImage(
        this.externalSheet.img,
        sx,
        sy,
        this.externalSheet.cellW,
        this.externalSheet.cellH,
        Math.round((this.width - drawW) / 2),
        Math.round(92 - drawH + hopY),
        drawW,
        drawH,
      );
    } else {
      const pose = this.resolvePose(now);
      const sprite = getSpriteCanvas(this.petId, pose);
      ctx.drawImage(sprite, 4, Math.round(2 + hopY), 96, 96);
    }

    if (this.status === 'sleeping') {
      ctx.save();
      ctx.fillStyle = '#9aa6cf';
      ctx.font = '700 10px "Cascadia Code", Consolas, monospace';
      const p = ((now - this.startTime) / 2400) % 1;
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.9;
      ctx.fillText('z', 74 + p * 8, 30 - p * 12);
      ctx.restore();
    }

    for (let i = this.sparkles.length - 1; i >= 0; i--) {
      const sp = this.sparkles[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.sparkles.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      const alpha = 1 - sp.life / sp.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sp.color;
      ctx.fillRect(Math.round(sp.x), Math.round(sp.y), 3, 3);
      ctx.restore();
    }

    if (this.paused) return;
    if (this.needsSmoothLoop(now)) {
      this.rafId = requestAnimationFrame(this.tick);
    } else {
      this.timerId = setTimeout(() => this.tick(performance.now()), this.nextLowPowerDelay(now));
    }
  }
}

window.PixelPetRenderer = PixelPetRenderer;
window.renderPetThumbnailDataUrl = renderPetThumbnailDataUrl;
window.BUILTIN_PET_POSES = POSES;
