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
function isWorkPose(pose) {
  return pose === 'work1' || pose === 'work2' || pose === 'work3' || pose === 'work4';
}

function isThinkPose(pose) {
  return pose === 'thinking' || pose === 'thinking1' || pose === 'thinking2';
}

function isErrorPose(pose) {
  return pose === 'error' || pose === 'error1' || pose === 'error2';
}

function isHoverPose(pose) {
  return pose === 'hover1' || pose === 'hover2';
}

function isDragPose(pose) {
  return pose === 'drag1' || pose === 'drag2';
}

function buildAstro(pose) {
  const g = createGrid();
  const working = isWorkPose(pose);
  const thinking = isThinkPose(pose);
  const errored = isErrorPose(pose);
  const hovering = isHoverPose(pose);
  const dragging = isDragPose(pose);
  const bodyY =
    pose === 'drag1'
      ? -2
      : pose === 'drag2'
        ? -1
        : pose === 'idleBreathe' || pose === 'sleep' || pose === 'work2' || pose === 'work4'
          ? 1
          : pose === 'done' || pose === 'hover1'
            ? -1
            : 0;
  const headY =
    pose === 'drag1'
      ? -2
      : pose === 'drag2'
        ? -1
        : pose === 'idleBreathe'
          ? 1
          : pose === 'sleep'
            ? 2
            : pose === 'done' || pose === 'hover1'
              ? -1
              : pose === 'work2' || pose === 'work4'
                ? 1
                : pose === 'error2'
                  ? 1
                  : 0;
  const waveUp = pose === 'approval1' || hovering;

  // Tail (gentle curl; perks attentively while working/done/hovering)
  const tailShift =
    pose === 'work2' || pose === 'work4' || pose === 'done' || pose === 'hover1' || pose === 'drag1' ? -1 : 0;
  rect(g, 22, 23 + bodyY + tailShift, 4, 2, 'W');
  rect(g, 25, 20 + bodyY + tailShift, 2, 4, 'W');
  px(g, 25, 19 + bodyY + tailShift, 'C');
  px(g, 26, 23 + bodyY + tailShift, 'S');

  // Mini backpack (jetpack lights glow when dragged!)
  rect(g, 6, 19 + bodyY, 3, 6, 'G');
  px(g, 6, 20 + bodyY, working || dragging ? 'Y' : 'C');
  px(g, 6, 22 + bodyY, working || dragging ? 'C' : 'A');

  // Rounded space suit body
  ellipse(g, 16, 23.5 + bodyY, 6.2, 4.4, 'W');
  rect(g, 10, 24 + bodyY, 12, 3, 'S');
  // Collar + chest emblem
  rect(g, 11, 20 + bodyY, 10, 2, 'G');
  px(g, 15, 20 + bodyY, 'C');
  px(g, 16, 20 + bodyY, 'Y');
  px(g, 16, 21 + bodyY, 'A');

  // Little feet (kick playfully in zero-G when dragging)
  const kick = dragging ? (pose === 'drag1' ? 1 : -1) : 0;
  rect(g, 11, 27 + bodyY + (kick > 0 ? 1 : 0), 4, 2, 'S');
  rect(g, 17, 27 + bodyY + (kick < 0 ? 1 : 0), 4, 2, 'S');
  rect(g, 11, 27 + bodyY + (kick > 0 ? 1 : 0), 3, 1, 'W');
  rect(g, 17, 27 + bodyY + (kick < 0 ? 1 : 0), 3, 1, 'W');

  // Paws (outstretched in zero-G when dragging, alternating typing when working, both up when done!)
  if (pose === 'done' || dragging) {
    const py = dragging ? (pose === 'drag1' ? 17 : 19) : 16;
    rect(g, 7, py + bodyY, 2, 5, 'W');
    px(g, 7, py + bodyY, 'P');
    rect(g, 23, py + bodyY, 2, 5, 'W');
    px(g, 24, py + bodyY, 'P');
  } else if (working) {
    const leftTap = pose === 'work1' || pose === 'work3';
    rect(g, 10, (leftTap ? 23 : 21) + bodyY, 2, 3, 'W');
    rect(g, 20, (leftTap ? 21 : 23) + bodyY, 2, 3, 'W');
    px(g, 10, (leftTap ? 25 : 23) + bodyY, 'P');
    px(g, 21, (leftTap ? 23 : 25) + bodyY, 'P');
  } else if (waveUp || pose === 'approval2') {
    rect(g, 9, 22 + bodyY, 2, 3, 'W');
    rect(g, 23, waveUp ? 15 + bodyY : 17 + bodyY, 2, 4, 'W');
    px(g, 24, waveUp ? 15 + bodyY : 17 + bodyY, 'P');
  } else {
    rect(g, 9, 22 + bodyY, 2, 3, 'W');
    rect(g, 21, 22 + bodyY, 2, 3, 'W');
  }

  // Ears
  const earTilt = pose === 'thinking2' ? 1 : 0;
  tri(g, 8, 12 + headY, 7, 4 + headY + earTilt, 13, 8 + headY, 'W');
  tri(g, 24, 12 + headY, 25, 4 + headY - earTilt, 19, 8 + headY, 'W');
  tri(g, 9, 10 + headY, 8.5, 6 + headY + earTilt, 12, 8.5 + headY, 'P');
  tri(g, 23, 10 + headY, 23.5, 6 + headY - earTilt, 20, 8.5 + headY, 'P');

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
  const ey = (thinking ? 12 : 13) + headY;
  const shift = thinking ? 1 : pose === 'work1' ? -1 : pose === 'work3' ? 1 : 0;
  if (pose === 'blink' || pose === 'sleep') {
    rect(g, 11, ey + 1, 3, 1, 'C');
    rect(g, 18, ey + 1, 3, 1, 'A');
  } else if (pose === 'done' || pose === 'hover1') {
    // Happy ^ ^
    px(g, 11, ey + 1, 'C');
    px(g, 12, ey, 'C');
    px(g, 13, ey + 1, 'C');
    px(g, 18, ey + 1, 'A');
    px(g, 19, ey, 'A');
    px(g, 20, ey + 1, 'A');
  } else if (errored) {
    px(g, 11, ey, 'R');
    px(g, 13, ey, 'R');
    px(g, 12, ey + 1, 'R');
    px(g, 11, ey + 2, 'R');
    px(g, 13, ey + 2, 'R');
    px(g, 18, ey, 'R');
    px(g, 20, ey, 'R');
    px(g, 19, ey + 1, 'R');
    px(g, 18, ey + 2, 'R');
    px(g, 20, ey + 2, 'R');
  } else if (working) {
    // Focused scanning eyes while typing
    rect(g, 11 + shift, ey, 3, 2, 'C');
    px(g, 12 + shift, ey, 'W');
    rect(g, 18 + shift, ey, 3, 2, 'A');
    px(g, 19 + shift, ey, 'W');
  } else {
    rect(g, 11 + shift, ey, 2, 3, 'C');
    px(g, 11 + shift, ey, 'W');
    rect(g, 19 + shift, ey, 2, 3, 'A');
    px(g, 19 + shift, ey, 'W');
  }

  // Cheeks + tiny mouth
  px(g, 10, 16 + headY, 'p');
  px(g, 21, 16 + headY, 'p');
  if (errored) {
    rect(g, 15, 16 + headY, 2, 1, 'p');
  } else if (working) {
    px(g, 15, 16 + headY, 'C');
    px(g, 16, 16 + headY, 'C');
  } else {
    px(g, 15, 16 + headY, 'P');
    px(g, 16, 16 + headY, 'P');
  }

  return applyOutline(g, 'O');
}

function buildNova(pose) {
  const g = createGrid();
  const working = isWorkPose(pose);
  const thinking = isThinkPose(pose);
  const errored = isErrorPose(pose);
  const hovering = isHoverPose(pose);
  const dragging = isDragPose(pose);
  const bodyY =
    pose === 'drag1'
      ? -2
      : pose === 'drag2'
        ? -1
        : pose === 'idleBreathe' || pose === 'sleep' || pose === 'work2' || pose === 'work4'
          ? 1
          : pose === 'done' || pose === 'hover1'
            ? -1
            : 0;
  const headY =
    pose === 'drag1'
      ? -2
      : pose === 'drag2'
        ? -1
        : pose === 'idleBreathe'
          ? 1
          : pose === 'sleep'
            ? 2
            : pose === 'done' || pose === 'hover1'
              ? -1
              : pose === 'work2' || pose === 'work4'
                ? 1
                : pose === 'error2'
                  ? 1
                  : 0;
  const waveUp = pose === 'approval1' || hovering;

  // Fluffy fox tail behind right side (streams up/down when airborne)
  const tailShift =
    pose === 'work2' || pose === 'work4' || pose === 'done' || pose === 'hover1' || pose === 'drag1'
      ? -1
      : dragging
        ? 1
        : 0;
  ellipse(g, 24.5, 22.5 + bodyY + tailShift, 4.2, 3.6, 'F');
  ellipse(g, 26, 20.5 + bodyY + tailShift, 2.3, 2.2, 'W');
  px(g, 23, 24 + bodyY + tailShift, 'f');

  // Body
  ellipse(g, 15.5, 23.5 + bodyY, 5.8, 4.4, 'F');
  ellipse(g, 15.5, 24.5 + bodyY, 3.4, 2.9, 'W');
  const kick = dragging ? (pose === 'drag1' ? 1 : -1) : 0;
  rect(g, 11, 27 + bodyY + (kick > 0 ? 1 : 0), 3, 2, 'f');
  rect(g, 17, 27 + bodyY + (kick < 0 ? 1 : 0), 3, 2, 'f');

  // Starry indigo scarf (flutters when gliding!)
  rect(g, 10, 19 + bodyY, 11, 3, 'N');
  rect(g, 11, 20 + bodyY, 9, 1, 'n');
  px(g, 14, 20 + bodyY, 'Y');
  if (dragging) {
    rect(g, pose === 'drag1' ? 21 : 20, pose === 'drag1' ? 19 + bodyY : 22 + bodyY, 3, 2, 'N');
    px(g, pose === 'drag1' ? 23 : 22, pose === 'drag1' ? 19 + bodyY : 23 + bodyY, 'Y');
  } else {
    rect(g, 18, 22 + bodyY, 2, 3, 'N');
    px(g, 19, 23 + bodyY, 'Y');
  }

  // Paws
  if (pose === 'done' || dragging) {
    const py = dragging ? (pose === 'drag1' ? 18 : 20) : 17;
    rect(g, 7, py + bodyY, 3, 4, 'W');
    px(g, 8, py + bodyY, 'f');
    rect(g, 21, py + bodyY, 3, 4, 'W');
    px(g, 22, py + bodyY, 'f');
  } else if (working) {
    const leftTap = pose === 'work1' || pose === 'work3';
    rect(g, 10, (leftTap ? 23 : 21) + bodyY, 2, 3, 'W');
    rect(g, 19, (leftTap ? 21 : 23) + bodyY, 2, 3, 'W');
    px(g, 10, (leftTap ? 25 : 23) + bodyY, 'f');
    px(g, 20, (leftTap ? 23 : 25) + bodyY, 'f');
  } else if (waveUp || pose === 'approval2') {
    rect(g, 21, waveUp ? 16 + bodyY : 18 + bodyY, 3, 4, 'W');
    px(g, 22, waveUp ? 16 + bodyY : 18 + bodyY, 'f');
  }

  // Tall fennec ears
  const earTilt = pose === 'thinking2' ? 1 : 0;
  tri(g, 7, 13 + headY, 5, 3 + headY + earTilt, 13, 8 + headY, 'F');
  tri(g, 24, 13 + headY, 26, 3 + headY - earTilt, 18, 8 + headY, 'F');
  tri(g, 8, 11 + headY, 6.5, 5 + headY + earTilt, 12, 9 + headY, 'W');
  tri(g, 23, 11 + headY, 24.5, 5 + headY - earTilt, 19, 9 + headY, 'W');
  rect(g, 5, 3 + headY + earTilt, 2, 2, 'E');
  rect(g, 24, 3 + headY - earTilt, 2, 2, 'E');

  // Head
  ellipse(g, 15.5, 13.5 + headY, 8.2, 6.4, 'F');
  // Highlight tuft
  rect(g, 13, 8 + headY, 5, 1, 'H');
  // Cream cheeks & muzzle
  ellipse(g, 15.5, 16.5 + headY, 6.6, 3.2, 'W');
  rect(g, 11, 18 + headY, 9, 1, 'S');

  // Eyes
  const ey = (thinking ? 12 : 13) + headY;
  const shift = thinking ? 1 : pose === 'work1' ? -1 : pose === 'work3' ? 1 : 0;
  if (pose === 'blink' || pose === 'sleep') {
    rect(g, 11, ey + 1, 3, 1, 'K');
    rect(g, 18, ey + 1, 3, 1, 'K');
  } else if (pose === 'done' || pose === 'hover1') {
    px(g, 11, ey + 1, 'K');
    px(g, 12, ey, 'K');
    px(g, 13, ey + 1, 'K');
    px(g, 18, ey + 1, 'K');
    px(g, 19, ey, 'K');
    px(g, 20, ey + 1, 'K');
  } else if (errored) {
    px(g, 11, ey, 'R');
    px(g, 13, ey, 'R');
    px(g, 12, ey + 1, 'R');
    px(g, 18, ey, 'R');
    px(g, 20, ey, 'R');
    px(g, 19, ey + 1, 'R');
  } else {
    rect(g, 11 + shift, ey, 2, working ? 2 : 3, 'K');
    px(g, 11 + shift, ey, 'C');
    rect(g, 18 + shift, ey, 2, working ? 2 : 3, 'K');
    px(g, 18 + shift, ey, 'C');
  }

  // Blush + cute centered nose
  px(g, 9, 16 + headY, 'P');
  px(g, 21, 16 + headY, 'P');
  px(g, 15, 16 + headY, 'K');
  px(g, 16, 16 + headY, 'K');

  return applyOutline(g, 'O');
}

function buildBit(pose) {
  const g = createGrid();
  const working = isWorkPose(pose);
  const thinking = isThinkPose(pose);
  const errored = isErrorPose(pose);
  const hovering = isHoverPose(pose);
  const dragging = isDragPose(pose);
  const bodyY =
    pose === 'drag1'
      ? -2
      : pose === 'drag2'
        ? -1
        : pose === 'idleBreathe' || pose === 'sleep' || pose === 'work2' || pose === 'work4'
          ? 1
          : pose === 'done' || pose === 'hover1'
            ? -1
            : 0;
  const headY =
    pose === 'drag1'
      ? -2
      : pose === 'drag2'
        ? -1
        : pose === 'idleBreathe'
          ? 1
          : pose === 'sleep'
            ? 2
            : pose === 'done' || pose === 'hover1'
              ? -1
              : pose === 'work2' || pose === 'work4'
                ? 1
                : pose === 'error2'
                  ? 1
                  : 0;
  const waveUp = pose === 'approval1' || hovering;

  // Wide flapping wings drawn behind owl body when flying/dragging!
  if (dragging) {
    if (pose === 'drag1') {
      // Wings UP wide
      tri(g, 8, 19 + bodyY, 2, 10 + bodyY, 9, 13 + bodyY, 'T');
      tri(g, 24, 19 + bodyY, 30, 10 + bodyY, 23, 13 + bodyY, 'T');
      rect(g, 2, 12 + bodyY, 3, 2, 't');
      rect(g, 27, 12 + bodyY, 3, 2, 't');
      px(g, 3, 11 + bodyY, 'B');
      px(g, 28, 11 + bodyY, 'B');
    } else {
      // Wings DOWN wide
      tri(g, 8, 17 + bodyY, 2, 24 + bodyY, 9, 24 + bodyY, 'T');
      tri(g, 24, 17 + bodyY, 30, 24 + bodyY, 23, 24 + bodyY, 'T');
      rect(g, 2, 22 + bodyY, 3, 2, 't');
      rect(g, 27, 22 + bodyY, 3, 2, 't');
      px(g, 3, 23 + bodyY, 'B');
      px(g, 28, 23 + bodyY, 'B');
    }
  }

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
  const tuftTilt = pose === 'thinking2' ? 1 : 0;
  tri(g, 9, 10 + headY, 8, 6 + headY + tuftTilt, 13, 9 + headY, 'b');
  tri(g, 23, 10 + headY, 24, 6 + headY - tuftTilt, 19, 9 + headY, 'b');
  rect(g, 13, 10 + headY, 6, 1, 'H');

  // Cozy face disc
  ellipse(g, 16, 14 + headY, 6.8, 4.5, 'W');

  // Slate mini headphones (clean silhouette above wings)
  rect(g, 7, 11 + headY, 2, 4, 'T');
  px(g, 7, 13 + headY, working ? 'C' : 'G');
  rect(g, 23, 11 + headY, 2, 4, 'T');
  px(g, 24, 13 + headY, working ? 'C' : 'G');
  rect(g, 10, 8 + headY, 12, 1, 'T');

  // Compact wings (hidden in favor of wide flapping wings while dragging)
  if (dragging) {
    // Wide wings already drawn behind body
  } else if (pose === 'done') {
    ellipse(g, 7.6, 18 + bodyY, 1.9, 3.2, 'T');
    ellipse(g, 24.4, 18 + bodyY, 1.9, 3.2, 'T');
  } else if (working) {
    const leftTap = pose === 'work1' || pose === 'work3';
    ellipse(g, 9.2, (leftTap ? 23 : 20.5) + bodyY, 1.9, 2.8, 'T');
    ellipse(g, 22.8, (leftTap ? 20.5 : 23) + bodyY, 1.9, 2.8, 'T');
  } else if (waveUp || pose === 'approval2') {
    ellipse(g, 8.2, 21 + bodyY, 1.8, 3.2, 'T');
    ellipse(g, 24, waveUp ? 17 + bodyY : 19 + bodyY, 1.9, 3.2, 'T');
  } else {
    ellipse(g, 8.2, 21 + bodyY, 1.8, 3.2, 'T');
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
  const shift = thinking ? 1 : pose === 'work1' ? -1 : pose === 'work3' ? 1 : 0;
  if (pose === 'blink' || pose === 'sleep') {
    rect(g, 11, ey + 1, 3, 1, 'K');
    rect(g, 18, ey + 1, 3, 1, 'K');
  } else if (pose === 'done' || pose === 'hover1') {
    px(g, 10, ey + 1, 'K');
    px(g, 11, ey, 'K');
    px(g, 12, ey + 1, 'K');
    px(g, 19, ey + 1, 'K');
    px(g, 20, ey, 'K');
    px(g, 21, ey + 1, 'K');
  } else if (errored) {
    px(g, 10, ey, 'R');
    px(g, 12, ey, 'R');
    px(g, 11, ey + 1, 'R');
    px(g, 19, ey, 'R');
    px(g, 21, ey, 'R');
    px(g, 20, ey + 1, 'R');
  } else {
    rect(g, 11 + shift, ey, 2, working ? 2 : 3, 'K');
    px(g, 11 + shift, ey, 'C');
    rect(g, 19 + shift, ey, 2, working ? 2 : 3, 'K');
    px(g, 19 + shift, ey, 'C');
  }

  // Beak + cheeks
  px(g, 15, ey + 2, 'Y');
  px(g, 16, ey + 2, 'Y');
  px(g, 15.5, ey + 3, 'y');
  px(g, 10, ey + 2, 'P');
  px(g, 21, ey + 2, 'P');

  // Little feet (dangle slightly when airborne!)
  const footLift = pose === 'drag2' ? -1 : 0;
  rect(g, 12, 27 + bodyY + footLift, 3, 2, 'Y');
  rect(g, 17, 27 + bodyY + footLift, 3, 2, 'Y');

  return applyOutline(g, 'O');
}

const BUILDERS = {
  astro: buildAstro,
  nova: buildNova,
  bit: buildBit,
};

const spriteCache = new Map();

function renderMatrixToCanvas(grid, palette) {
  const c = document.createElement('canvas');
  c.width = SPRITE_SIZE;
  c.height = SPRITE_SIZE;
  const ctx = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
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
  const ctx = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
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
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    this.width = 104;
    this.height = 104;
    this.dpr = window.devicePixelRatio || 1;
    this.petId = 'astro';
    /** @type {import('../types.d.ts').PetStatus} */
    this.status = 'idle';
    this.hasUnread = false;
    this.hovered = false;
    this.hoverSince = 0;
    this.dragging = false;
    /** @type {{ id: string, img: HTMLImageElement, cellW: number, cellH: number } | null} */
    this.externalSheet = null;
    this.sheetCache = new Map();
    this.lastFrame = performance.now();
    this.startTime = this.lastFrame;
    this.nextBlinkAt = this.lastFrame + 5000 + Math.random() * 3000;
    this.blinkUntil = 0;
    this.doneUntil = 0;
    this.patUntil = 0;
    /** @type {Array<{ x: number, y: number, vx: number, vy: number, life: number, maxLife: number, color: string }>} */
    this.sparkles = [];
    /** @type {number | null} */
    this.rafId = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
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
    if (this.status === 'done' && now < this.doneUntil) return true;
    if (now < this.patUntil) return true;
    if (this.hovered && now - this.hoverSince < 280) return true;
    return false;
  }

  nextLowPowerDelay(now) {
    if (this.dragging) return 130;
    if (this.status === 'working') return 190;
    if (this.status === 'thinking') return 280;
    if (this.status === 'approval') return 220;
    if (this.status === 'error') return 340;
    if (this.status === 'sleeping') return 280;
    if (this.hovered) return 260;
    if (this.status === 'done' && this.hasUnread) return 900;
    if (now < this.blinkUntil) return Math.max(40, this.blinkUntil - now + 10);
    const untilBlink = Math.max(120, this.nextBlinkAt - now);
    const untilBreath = 3200 - (now % 3200) + 15;
    return Math.min(untilBlink, untilBreath);
  }

  setHovered(on) {
    const next = Boolean(on);
    if (next === this.hovered) return;
    this.hovered = next;
    if (next) this.hoverSince = performance.now();
    this.scheduleNow();
  }

  setDragging(on) {
    const next = Boolean(on);
    if (next === this.dragging) return;
    this.dragging = next;
    this.scheduleNow();
  }

  resize() {
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  /**
   * @param {{ petId?: string, status?: import('../types.d.ts').PetStatus, hasUnread?: boolean, spriteUrl?: string, cellWidth?: number, cellHeight?: number }} opts
   */
  setState({ petId, status, hasUnread = false, spriteUrl = '', cellWidth = 192, cellHeight = 208 }) {
    const prevStatus = this.status;
    if (status) this.status = status;
    this.hasUnread = Boolean(hasUnread);

    if (prevStatus !== 'done' && this.status === 'done') {
      // One brief happy hop (2.2s) + confetti, then calm unread sparkle!
      this.doneUntil = performance.now() + 2200;
      this.spawnSparkles(['#5e9cff', '#a78bfa', '#3ecf8e', '#ffd166'], 10);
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
    if (this.dragging) return Math.floor(now / 130) % 2 === 0 ? 'drag1' : 'drag2';
    if (now < this.patUntil) return 'done';
    if (this.status === 'sleeping') return 'sleep';
    if (this.status === 'error') return Math.floor(now / 340) % 2 === 0 ? 'error1' : 'error2';
    if (this.status === 'approval') return Math.floor(now / 260) % 2 === 0 ? 'approval1' : 'approval2';
    if (this.status === 'done') {
      if (now < this.doneUntil) return 'done';
      if (now > this.nextBlinkAt) {
        this.blinkUntil = now + 130;
        this.nextBlinkAt = now + 5200 + Math.random() * 3200;
      }
      return now < this.blinkUntil ? 'blink' : Math.floor(now / 3200) % 2 === 0 ? 'idle' : 'idleBreathe';
    }
    if (this.status === 'working') {
      const idx = Math.floor(now / 190) % 4;
      return `work${idx + 1}`;
    }
    if (this.status === 'thinking') {
      return Math.floor(now / 560) % 2 === 0 ? 'thinking1' : 'thinking2';
    }
    if (this.hovered) {
      return Math.floor(now / 340) % 2 === 0 ? 'hover1' : 'hover2';
    }

    // Completely calm idle: 1px breath every ~3.2s + natural blink every 5-8s.
    if (now > this.nextBlinkAt) {
      this.blinkUntil = now + 130;
      this.nextBlinkAt = now + 5000 + Math.random() * 3500;
    }
    if (now < this.blinkUntil) return 'blink';
    return Math.floor(now / 3200) % 2 === 0 ? 'idle' : 'idleBreathe';
  }

  drawPixelStar(ctx, cx, cy, r, color) {
    ctx.fillStyle = color;
    ctx.fillRect(cx, cy - r, 2, r * 2 + 2);
    ctx.fillRect(cx - r, cy, r * 2 + 2, 2);
  }

  drawWorkingProp(ctx, now) {
    const step = Math.floor(now / 190) % 4;

    // Soft cyan terminal glow illuminating the pet's front
    ctx.save();
    const grad = ctx.createRadialGradient(52, 78, 4, 52, 78, 30);
    grad.addColorStop(0, 'rgba(94, 156, 255, 0.24)');
    grad.addColorStop(1, 'rgba(94, 156, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(20, 50, 64, 48);
    ctx.restore();

    // Holographic mini-laptop / terminal bezel (pixel-aligned 2px blocks)
    const lx = 30;
    const ly = 72;
    ctx.fillStyle = '#0f1320';
    ctx.fillRect(lx, ly, 44, 22);
    ctx.fillStyle = '#2a3350';
    ctx.fillRect(lx + 2, ly + 2, 40, 16);
    ctx.fillStyle = '#162440';
    ctx.fillRect(lx + 4, ly + 4, 36, 12);
    // Top cyan screen rim
    ctx.fillStyle = '#5e9cff';
    ctx.fillRect(lx + 2, ly + 2, 40, 2);

    // Animated typing code lines
    const line1W = [10, 18, 26, 20][step];
    const line2W = [16, 12, 22, 28][step];
    const line3W = [8, 16, 12, 18][step];
    ctx.fillStyle = '#6be7ff';
    ctx.fillRect(lx + 6, ly + 6, line1W, 2);
    ctx.fillStyle = '#a78bfa';
    ctx.fillRect(lx + 6, ly + 10, line2W, 2);
    ctx.fillStyle = '#3ecf8e';
    ctx.fillRect(lx + 6, ly + 14, line3W, 2);
    // Blinking pixel cursor on active line
    if (step % 2 === 0) {
      ctx.fillStyle = '#eef1f8';
      ctx.fillRect(lx + 6 + line1W + 2, ly + 6, 2, 2);
    }

    // Laptop base / keyboard lip
    ctx.fillStyle = '#141827';
    ctx.fillRect(lx - 4, ly + 20, 52, 6);
    ctx.fillStyle = '#3d4a6e';
    ctx.fillRect(lx - 2, ly + 20, 48, 2);
    ctx.fillStyle = step % 2 === 0 ? '#6be7ff' : '#4f608d';
    ctx.fillRect(lx + 4, ly + 23, 8, 2);
    ctx.fillStyle = step % 2 === 1 ? '#a78bfa' : '#4f608d';
    ctx.fillRect(lx + 16, ly + 23, 12, 2);
    ctx.fillStyle = '#4f608d';
    ctx.fillRect(lx + 32, ly + 23, 10, 2);

    // Tiny floating pixel code sparks above the terminal
    const sy1 = 64 - step * 3;
    const sy2 = 60 - ((step + 2) % 4) * 3;
    ctx.fillStyle = '#6be7ff';
    ctx.fillRect(24, sy1, 3, 3);
    ctx.fillStyle = '#a78bfa';
    ctx.fillRect(78, sy2, 3, 3);
  }

  drawThinkingProp(ctx, now) {
    const step = Math.floor(now / 280) % 3;
    const bob = Math.floor(now / 560) % 2 === 0 ? 0 : -2;

    // Leading thought bubbles
    ctx.fillStyle = '#1a1b34';
    ctx.fillRect(62, 26 + bob, 6, 6);
    ctx.fillStyle = '#eef2ff';
    ctx.fillRect(64, 28 + bob, 2, 2);

    // Pixel cloud body
    ctx.fillStyle = '#1a1b34';
    ctx.fillRect(68, 8 + bob, 30, 14);
    ctx.fillRect(70, 6 + bob, 26, 18);
    ctx.fillStyle = '#eef2ff';
    ctx.fillRect(70, 8 + bob, 26, 14);
    ctx.fillRect(72, 10 + bob, 22, 10);

    // 3 sequential pulsing dots inside cloud
    const colors = ['#5e9cff', '#a78bfa', '#6be7ff'];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i === step ? colors[i] : '#9aa6cf';
      ctx.fillRect(74 + i * 7, i === step ? 12 + bob : 14 + bob, 4, 4);
    }

    // Pulsing 4-point Gemini star in upper-left
    const starColor = step === 1 ? '#a78bfa' : '#6be7ff';
    this.drawPixelStar(ctx, 13, 13 - bob, step === 1 ? 5 : 4, starColor);
  }

  drawApprovalProp(ctx, now) {
    const bob = Math.floor(now / 260) % 2 === 0 ? 0 : -3;

    // Pixel rounded amber speech badge
    const bx = 70;
    const by = 6 + bob;
    ctx.fillStyle = '#1a1b34';
    ctx.fillRect(bx + 2, by, 20, 22);
    ctx.fillRect(bx, by + 2, 24, 18);
    // Tail pointing toward pet
    ctx.fillRect(bx - 2, by + 16, 6, 6);

    ctx.fillStyle = '#f5b942';
    ctx.fillRect(bx + 2, by + 2, 20, 18);
    ctx.fillRect(bx + 2, by + 16, 4, 4);
    // Top highlight
    ctx.fillStyle = '#ffe08a';
    ctx.fillRect(bx + 4, by + 2, 16, 3);
    // Crisp dark "!" mark
    ctx.fillStyle = '#1b1406';
    ctx.fillRect(bx + 10, by + 5, 4, 8);
    ctx.fillRect(bx + 10, by + 15, 4, 3);
  }

  drawErrorProp(ctx, now) {
    const step = Math.floor(now / 340) % 3;

    // Animated cyan pixel sweat-drop on cheek
    const dy = 24 + step * 3;
    ctx.fillStyle = '#1a1b34';
    ctx.fillRect(72, dy, 6, 8);
    ctx.fillStyle = '#6be7ff';
    ctx.fillRect(74, dy + 2, 2, 4);
    ctx.fillStyle = '#eef7ff';
    ctx.fillRect(74, dy + 2, 2, 2);

    // Small coral-red pixel "!" in upper-right
    const pulse = step % 2 === 0;
    if (pulse) {
      ctx.fillStyle = '#1a1b34';
      ctx.fillRect(78, 6, 12, 18);
      ctx.fillStyle = '#f26d7d';
      ctx.fillRect(80, 8, 8, 14);
      ctx.fillStyle = '#fff1f2';
      ctx.fillRect(83, 10, 2, 6);
      ctx.fillRect(83, 18, 2, 2);
    }
  }

  drawSleepingProp(ctx, now) {
    const p = ((now - this.startTime) / 2200) % 1;
    const drawPixelZ = (x, y, s, alpha) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#9aa6cf';
      ctx.fillRect(x, y, s * 4, s);
      ctx.fillRect(x + s * 2, y + s, s, s);
      ctx.fillRect(x + s, y + s * 2, s, s);
      ctx.fillRect(x, y + s * 3, s * 4, s);
      ctx.restore();
    };
    const a1 = Math.sin(p * Math.PI) * 0.9;
    const p2 = (p + 0.5) % 1;
    const a2 = Math.sin(p2 * Math.PI) * 0.85;
    drawPixelZ(Math.round(70 + p * 8), Math.round(28 - p * 14), 2, a1);
    drawPixelZ(Math.round(80 + p2 * 8), Math.round(24 - p2 * 16), 3, a2);
  }

  drawDragProp(ctx, now) {
    const beat = Math.floor(now / 130) % 2;
    if (this.petId === 'astro') {
      // Cyan & gold mini-jetpack thrust below backpack
      ctx.fillStyle = '#6be7ff';
      ctx.fillRect(22, 74 + beat * 3, 6, 8);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(24, 76 + beat * 3, 2, 6);
      ctx.fillStyle = '#a78bfa';
      ctx.fillRect(20, 84 + beat * 2, 4, 4);
    } else if (this.petId === 'nova') {
      // Stardust trail below scarf & tail
      ctx.fillStyle = beat === 0 ? '#ffd97d' : '#a78bfa';
      ctx.fillRect(26, 80 + beat * 3, 3, 3);
      ctx.fillStyle = beat === 0 ? '#6be7ff' : '#ffd97d';
      ctx.fillRect(74, 76 - beat * 2, 3, 3);
    } else {
      // Crisp pixel wind puffs beneath Byte Owl's flapping wings
      ctx.save();
      ctx.fillStyle = 'rgba(190, 235, 255, 0.78)';
      ctx.fillRect(10, 74 + beat * 6, 10, 2);
      ctx.fillRect(84, 74 + beat * 6, 10, 2);
      ctx.globalAlpha = 0.55;
      ctx.fillRect(14, 80 + beat * 5, 6, 2);
      ctx.fillRect(84, 80 + beat * 5, 6, 2);
      ctx.restore();
    }
  }

  tick(now) {
    this.rafId = null;
    this.timerId = null;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000));
    this.lastFrame = now;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.imageSmoothingEnabled = false;

    // Ground contact shadow (shrinks and softens when lifted/flying!)
    if (this.dragging) {
      drawGroundShadow(ctx, 52, 93, 14, 3, 0.14);
    } else {
      drawGroundShadow(ctx, 52, 91, 24, 5, this.status === 'sleeping' ? 0.2 : 0.3);
    }

    const doneHop =
      this.status === 'done' && now < this.doneUntil ? -Math.abs(Math.sin((now - this.startTime) / 130)) * 5 : 0;
    const hoverAge = now - this.hoverSince;
    const hoverHop = this.hovered && hoverAge < 280 ? -Math.sin((hoverAge / 280) * Math.PI) * 3 : 0;
    const dragBob = this.dragging ? Math.sin(now / 110) * 2.5 : 0;
    const hopY = this.dragging ? dragBob : doneHop || hoverHop;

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

      // Expressive pixel-art action props
      if (this.dragging) this.drawDragProp(ctx, now);
      else if (this.status === 'working') this.drawWorkingProp(ctx, now);
      else if (this.status === 'thinking') this.drawThinkingProp(ctx, now);
      else if (this.status === 'approval') this.drawApprovalProp(ctx, now);
      else if (this.status === 'error') this.drawErrorProp(ctx, now);
      else if (this.status === 'sleeping') this.drawSleepingProp(ctx, now);
      else if (this.status === 'done' && this.hasUnread && now >= this.doneUntil) {
        const blink = Math.floor(now / 900) % 2 === 0;
        this.drawPixelStar(ctx, 82, 16, blink ? 5 : 3, blink ? '#ffd166' : '#3ecf8e');
      } else if (this.hovered) {
        const pulse = Math.floor(now / 340) % 2 === 0;
        this.drawPixelStar(ctx, 84, pulse ? 14 : 16, pulse ? 4 : 3, pulse ? '#ff9ac1' : '#6be7ff');
      }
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
