(() => {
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

  window.PetSprites = {
    hasBuiltin: (petId) => Boolean(BUILDERS[petId]),
    getSpriteCanvas,
    drawGroundShadow,
  };
  window.renderPetThumbnailDataUrl = renderPetThumbnailDataUrl;
})();
