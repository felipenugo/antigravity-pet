// 48x48 High-Craft Pixel Art Concepts inspired by Google / Gemini / Antigravity brand DNA.
// Plain browser script (no build step, works over both file:// and http://).

(() => {
  const SIZE = 48;

  const CONCEPTS = [
    {
      id: 'gravita',
      name: 'Gravita',
      tagline: 'Antigravity Arch-Spirit',
      description:
        'Pearl-white cloak echoing Antigravity’s arched A chevron, midnight obsidian visor with Gemini blue-to-violet eyes, a glowing ✦ forehead crest, and 4 subtle Google prism gems on the collar.',
      palette: {
        O: '#11152b', // deep cosmic ink outline
        W: '#f7f9ff', // porcelain pearl highlight
        C: '#dde6f8', // cool pearl mid
        S: '#a9b8dc', // pearl shadow
        D: '#6d7ea8', // deep fold shadow
        V: '#0f1224', // obsidian visor
        v: '#1f264a', // visor inner glow
        B: '#4285f4', // Google / Gemini blue
        b: '#7ab0ff', // bright sapphire highlight
        P: '#8b5cf6', // Gemini violet
        p: '#c4a7ff', // starlight lavender
        R: '#ea4335', // Google red pip
        Y: '#fbbc05', // Google yellow pip
        G: '#34a853', // Google green pip
        K: '#ff8fb8', // soft blush
        M: '#6ef2d6', // done happy glint
      },
      swatches: [
        { name: 'Porcelain', hex: '#f7f9ff' },
        { name: 'Obsidian', hex: '#0f1224' },
        { name: 'Gemini Blue', hex: '#4285f4' },
        { name: 'Gemini Violet', hex: '#8b5cf6' },
        { name: 'Prism Red', hex: '#ea4335' },
        { name: 'Prism Yellow', hex: '#fbbc05' },
        { name: 'Prism Green', hex: '#34a853' },
      ],
    },
    {
      id: 'geminyx',
      name: 'Geminyx',
      tagline: 'Gemini Star Familiar',
      description:
        'Sculptural 4-pointed cosmic star creature with plush cobalt-to-lavender shaded tips, a serene obsidian face, floating pastel starlight aura, and a folded prism scarf.',
      palette: {
        O: '#12132e', // cosmic ink
        W: '#f6f8ff', // pure starlight core
        B: '#4285f4', // Gemini sapphire
        b: '#6ca6ff', // sky glow
        I: '#6366f1', // indigo bridge
        P: '#8b5cf6', // Gemini violet
        p: '#c084fc', // soft amethyst
        L: '#e9d5ff', // pastel lilac tip
        V: '#161736', // serene face
        v: '#292c5c', // face sheen
        N: '#232854', // scarf body
        R: '#ea4335', // Google red
        Y: '#fbbc05', // Google yellow
        G: '#34a853', // Google green
        K: '#ff94bd', // blush
        C: '#7de8ff', // eye catchlight
      },
      swatches: [
        { name: 'Starlight', hex: '#f6f8ff' },
        { name: 'Sapphire', hex: '#4285f4' },
        { name: 'Indigo', hex: '#6366f1' },
        { name: 'Violet', hex: '#8b5cf6' },
        { name: 'Amethyst', hex: '#c084fc' },
        { name: 'Prism Gold', hex: '#fbbc05' },
      ],
    },
    {
      id: 'aero',
      name: 'Aero-A',
      tagline: 'Porcelain Antigravity Droid',
      description:
        'Direct artistic sibling to Codex’s blue cloud-bot: compact pearl-white & Google-Blue chibi droid with sleek A-wing ear fins, glossy curved visor, ✦ chest core, and 4-color micro thruster pips.',
      palette: {
        O: '#101628', // midnight slate outline
        W: '#f8faff', // glossy porcelain shell
        C: '#dce5f7', // pearl shade
        S: '#9fb1d6', // armor shadow
        B: '#4285f4', // Google blue accent
        b: '#7ab3ff', // anodized blue highlight
        U: '#2555b0', // deep cobalt trim
        P: '#8b5cf6', // Gemini violet accent
        p: '#c4b5fd', // lavender glint
        V: '#0e1326', // curved glass visor
        v: '#202b52', // visor specular
        R: '#ea4335', // Google red pip
        Y: '#fbbc05', // Google yellow pip
        G: '#34a853', // Google green pip
        K: '#ff8fb8', // cheek blush
        T: '#6be7ff', // cyan glint
      },
      swatches: [
        { name: 'Pearl Shell', hex: '#f8faff' },
        { name: 'Google Blue', hex: '#4285f4' },
        { name: 'Cobalt Trim', hex: '#2555b0' },
        { name: 'Gemini Violet', hex: '#8b5cf6' },
        { name: 'Glass Visor', hex: '#0e1326' },
        { name: 'Cyan Glint', hex: '#6be7ff' },
      ],
    },
  ];

  const POSES = [
    { id: 'idle', label: 'Idle' },
    { id: 'idleBreathe', label: 'Breathe' },
    { id: 'blink', label: 'Blink' },
    { id: 'sleep', label: 'Sleep' },
    { id: 'thinking', label: 'Think' },
    { id: 'work1', label: 'Work 1' },
    { id: 'work2', label: 'Work 2' },
    { id: 'approval1', label: 'Wave 1' },
    { id: 'approval2', label: 'Wave 2' },
    { id: 'done', label: 'Done' },
    { id: 'error', label: 'Error' },
  ];

  // ---------- Pixel Drawing Primitives ----------
  function grid(n = SIZE) {
    return Array.from({ length: n }, () => Array(n).fill('.'));
  }
  function px(g, x, y, ch) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (iy >= 0 && iy < g.length && ix >= 0 && ix < g[0].length) g[iy][ix] = ch;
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
        if (s >= 0 ? p1 >= -0.4 && p2 >= -0.4 && p3 >= -0.4 : p1 <= 0.4 && p2 <= 0.4 && p3 <= 0.4) {
          px(g, x, y, ch);
        }
      }
    }
  }
  function star4(g, cx, cy, r, coreCh, tipCh) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const ax = Math.abs(x + 0.5 - cx);
        const ay = Math.abs(y + 0.5 - cy);
        const d = ax ** 0.62 + ay ** 0.62;
        const maxD = r ** 0.62;
        if (d <= maxD) {
          px(g, x, y, d < maxD * 0.55 ? coreCh : tipCh);
        }
      }
    }
  }
  function diamond(g, cx, cy, r, ch) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if (Math.abs(x + 0.5 - cx) + Math.abs(y + 0.5 - cy) <= r) px(g, x, y, ch);
      }
    }
  }
  function outline(g, ch = 'O') {
    const h = g.length;
    const w = g[0].length;
    const copy = g.map((r) => [...r]);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (copy[y][x] !== '.') continue;
        const n =
          (y > 0 && copy[y - 1][x] !== '.') ||
          (y < h - 1 && copy[y + 1][x] !== '.') ||
          (x > 0 && copy[y][x - 1] !== '.') ||
          (x < w - 1 && copy[y][x + 1] !== '.');
        if (n) g[y][x] = ch;
      }
    }
    return g;
  }

  // Expressive pixel eyes shared inside dark visors
  function drawVisorEyes(g, ey, pose, leftCh, rightCh, hiCh, errCh) {
    const shift = pose === 'thinking' ? 1 : pose === 'work2' ? -1 : 0;
    const lx = 17 + shift;
    const rx = 28 + shift;
    if (pose === 'blink' || pose === 'sleep') {
      rect(g, lx, ey + 2, 4, 1, leftCh);
      rect(g, rx, ey + 2, 4, 1, rightCh);
      px(g, lx + 1, ey + 3, leftCh);
      px(g, lx + 2, ey + 3, leftCh);
      px(g, rx + 1, ey + 3, rightCh);
      px(g, rx + 2, ey + 3, rightCh);
    } else if (pose === 'done') {
      // Joyful ^ ^ arcs
      px(g, lx, ey + 2, leftCh);
      px(g, lx + 1, ey + 1, leftCh);
      px(g, lx + 2, ey + 1, leftCh);
      px(g, lx + 3, ey + 2, leftCh);
      px(g, rx, ey + 2, rightCh);
      px(g, rx + 1, ey + 1, rightCh);
      px(g, rx + 2, ey + 1, rightCh);
      px(g, rx + 3, ey + 2, rightCh);
      px(g, lx + 1, ey, hiCh);
      px(g, rx + 1, ey, hiCh);
    } else if (pose === 'error') {
      // Crisp X X eyes
      px(g, lx, ey, errCh);
      px(g, lx + 3, ey, errCh);
      px(g, lx + 1, ey + 1, errCh);
      px(g, lx + 2, ey + 1, errCh);
      px(g, lx, ey + 2, errCh);
      px(g, lx + 3, ey + 2, errCh);
      px(g, rx, ey, errCh);
      px(g, rx + 3, ey, errCh);
      px(g, rx + 1, ey + 1, errCh);
      px(g, rx + 2, ey + 1, errCh);
      px(g, rx, ey + 2, errCh);
      px(g, rx + 3, ey + 2, errCh);
    } else {
      const tall = pose === 'approval1' || pose === 'approval2' ? 5 : 4;
      rect(g, lx, ey, 3, tall, leftCh);
      px(g, lx, ey, hiCh);
      px(g, lx + 2, ey + tall - 1, hiCh);
      rect(g, rx, ey, 3, tall, rightCh);
      px(g, rx, ey, hiCh);
      px(g, rx + 2, ey + tall - 1, hiCh);
    }
  }

  // ---------- 1. GRAVITA (Antigravity Arch-Spirit) ----------
  function buildGravita(pose) {
    const g = grid();
    const by = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 2 : pose === 'done' ? -2 : 0;
    const hy = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 3 : pose === 'done' ? -2 : 0;
    const wave = pose === 'approval1' ? -5 : pose === 'approval2' ? -2 : 0;

    // Flowing zero-G cape silhouette (Antigravity A-arch flare)
    tri(g, 24, 18 + by, 8, 41 + by, 40, 41 + by, 'C');
    tri(g, 24, 21 + by, 10, 40 + by, 38, 40 + by, 'W');
    // Hem scallops + underside indigo-blue lining
    rect(g, 11, 39 + by, 26, 2, 'S');
    rect(g, 14, 41 + by, 5, 1, 'D');
    rect(g, 22, 41 + by, 4, 1, 'D');
    rect(g, 29, 41 + by, 5, 1, 'D');
    // Gemini gradient trim along cape bottom
    rect(g, 13, 38 + by, 7, 1, 'B');
    rect(g, 20, 38 + by, 8, 1, 'P');
    rect(g, 28, 38 + by, 7, 1, 'B');

    // Subtle floating feet tips
    rect(g, 17, 42 + by, 4, 2, 'D');
    rect(g, 27, 42 + by, 4, 2, 'D');

    // Waving/working floating hand mittens
    if (pose === 'approval1' || pose === 'approval2') {
      ellipse(g, 37, 26 + by + wave, 3.2, 3.4, 'W');
      px(g, 38, 25 + by + wave, 'b');
    } else if (pose === 'work1' || pose === 'work2') {
      const shift = pose === 'work1' ? -1 : 1;
      ellipse(g, 13, 31 + by + shift, 2.8, 2.6, 'W');
      ellipse(g, 35, 31 + by - shift, 2.8, 2.6, 'W');
      // Tiny glowing holo-dot between hands
      diamond(g, 24, 33 + by, 1.8, pose === 'work1' ? 'B' : 'P');
      px(g, 24, 33 + by, 'W');
    }

    // Antigravity arched "A" hood crest
    tri(g, 24, 4 + hy, 10, 22 + hy, 38, 22 + hy, 'W');
    ellipse(g, 24, 19 + hy, 13.5, 10.5, 'W');
    // Inner hood shadow framing visor
    ellipse(g, 24, 19.5 + hy, 11.2, 8.8, 'C');
    // Left & right pearl highlight ridges along the A-arch
    rect(g, 22, 6 + hy, 4, 2, 'W');
    px(g, 19, 8 + hy, 'W');
    px(g, 17, 10 + hy, 'W');
    px(g, 28, 8 + hy, 'S');
    px(g, 30, 10 + hy, 'S');

    // Glowing Gemini 4-point crest star on forehead of hood
    diamond(g, 24, 10 + hy, 2, 'B');
    px(g, 24, 8 + hy, 'b');
    px(g, 24, 12 + hy, 'P');
    px(g, 22, 10 + hy, 'P');
    px(g, 26, 10 + hy, 'b');
    px(g, 24, 10 + hy, 'W');

    // Glossy midnight obsidian visor
    ellipse(g, 24, 20.5 + hy, 9.6, 6.8, 'V');
    rect(g, 16, 17 + hy, 16, 7, 'V');
    // Top-left visor specular crescent
    rect(g, 17, 16 + hy, 5, 1, 'v');
    px(g, 16, 17 + hy, 'v');

    // Expressive eyes (Google blue left, Gemini violet right)
    drawVisorEyes(g, 18.5 + hy, pose, 'B', 'P', 'W', 'R');
    // Subtle rosy cheeks inside visor
    px(g, 16, 23 + hy, 'K');
    px(g, 32, 23 + hy, 'K');
    // Calm mouth
    if (pose === 'done') {
      rect(g, 22, 24 + hy, 4, 1, 'M');
    } else if (pose === 'error') {
      rect(g, 22, 24 + hy, 4, 1, 'R');
    } else {
      px(g, 23, 24 + hy, 'p');
      px(g, 25, 24 + hy, 'p');
    }

    // Refined collar band with 4 tiny Google prism energy pips (subtle!)
    rect(g, 15, 28 + by, 18, 3, 'D');
    rect(g, 16, 29 + by, 16, 1, 'V');
    px(g, 19, 29 + by, 'B');
    px(g, 22, 29 + by, 'R');
    px(g, 25, 29 + by, 'Y');
    px(g, 28, 29 + by, 'G');

    // Floating mini sparkle near crest when thinking/done
    if (pose === 'thinking' || pose === 'done') {
      diamond(g, 39, 10 + hy, 2, pose === 'done' ? 'Y' : 'p');
      px(g, 39, 10 + hy, 'W');
    }

    return outline(g, 'O');
  }

  // ---------- 2. GEMINYX (Gemini Star Familiar) ----------
  function buildGeminyx(pose) {
    const g = grid();
    const by = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 2 : pose === 'done' ? -2 : 0;
    const hy = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 2 : pose === 'done' ? -2 : 0;
    const wave = pose === 'approval1' ? -4 : pose === 'approval2' ? -1 : 0;

    // Plush, rounded 4-pointed Gemini star body + full torso silhouette
    ellipse(g, 24, 22 + by, 12.2, 11.4, 'W');
    // Top spire
    tri(g, 18, 15 + by, 24, 3 + by, 30, 15 + by, 'W');
    // Left & right star-wing points
    tri(g, 16, 15 + by, 6, 21 + by, 16, 27 + by, 'W');
    tri(g, 32, 15 + by, 42, 21 + by, 32, 27 + by, 'W');
    // Grounded plush lower body
    ellipse(g, 24, 32 + by, 9.5, 8.2, 'W');

    // Luminous starlight blue-to-lavender gradient shading across body
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        if (g[y][x] === '.') continue;
        const right = x >= 24;
        const dist = Math.hypot((x - 24) * 0.9, (y - (21 + by)) * 1.0);
        if (y < 9 + by) g[y][x] = right ? 'L' : 'b';
        else if (x < 11) g[y][x] = 'b';
        else if (x > 36) g[y][x] = 'p';
        else if (y > 35 + by) g[y][x] = right ? 'P' : 'I';
        else if (dist > 11.5) g[y][x] = right ? 'p' : 'b';
        else if (dist > 8.5) g[y][x] = right ? 'L' : 'W';
        else g[y][x] = 'W';
      }
    }

    // Little rounded legs connected seamlessly to lower star body
    ellipse(g, 19.5, 40 + by, 3.3, 2.8, 'I');
    ellipse(g, 28.5, 40 + by, 3.3, 2.8, 'P');
    rect(g, 18, 39 + by, 3, 2, 'b');
    rect(g, 27, 39 + by, 3, 2, 'p');

    // Top spire highlight
    rect(g, 23, 5 + hy, 2, 4, 'W');
    px(g, 24, 4 + hy, 'L');

    // Bright cobalt/violet folded prism scarf (high contrast on dark & light!)
    rect(g, 14, 28 + by, 20, 4, 'B');
    rect(g, 14, 29 + by, 20, 2, 'I');
    rect(g, 24, 28 + by, 10, 4, 'P');
    // Scarf tail curving softly on the right
    rect(g, 29, 31 + by, 4, 6, 'P');
    rect(g, 30, 32 + by, 2, 4, 'p');
    // Tiny Google prism gems across front of scarf
    px(g, 18, 30 + by, 'C');
    px(g, 21, 30 + by, 'R');
    px(g, 24, 30 + by, 'Y');
    px(g, 27, 30 + by, 'G');

    // Waving starlight paw
    if (pose === 'approval1' || pose === 'approval2') {
      ellipse(g, 39, 17 + by + wave, 3, 3, 'L');
      px(g, 39, 17 + by + wave, 'W');
    }

    // Serene cosmic face pad
    ellipse(g, 24, 20.5 + hy, 8.8, 6.8, 'V');
    rect(g, 17, 16 + hy, 14, 2, 'v');

    // Expressive Gemini eyes
    drawVisorEyes(g, 18.5 + hy, pose, 'b', 'p', 'W', 'R');
    // Soft blush
    px(g, 16, 23.5 + hy, 'K');
    px(g, 32, 23.5 + hy, 'K');
    // Serene smile
    if (pose === 'done') {
      px(g, 22, 23.5 + hy, 'C');
      px(g, 23, 24.5 + hy, 'C');
      px(g, 24, 24.5 + hy, 'C');
      px(g, 25, 23.5 + hy, 'C');
    } else if (pose === 'error') {
      rect(g, 22, 24.5 + hy, 4, 1, 'R');
    } else {
      px(g, 23, 24.5 + hy, 'L');
      px(g, 24, 24.5 + hy, 'L');
    }

    // Tiny orbital companion star when working or thinking
    if (pose === 'thinking' || pose === 'work1' || pose === 'work2') {
      const ox = pose === 'work2' ? 9 : 39;
      const oy = pose === 'thinking' ? 9 : 13;
      diamond(g, ox, oy, 2, 'Y');
      px(g, ox, oy, 'W');
    }

    return outline(g, 'O');
  }

  // ---------- 3. AERO-A (Porcelain Antigravity Droid — Codex Sibling) ----------
  function buildAero(pose) {
    const g = grid();
    const by = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 2 : pose === 'done' ? -2 : 0;
    const hy = pose === 'idleBreathe' ? 1 : pose === 'sleep' ? 2 : pose === 'done' ? -2 : 0;
    const wave = pose === 'approval1' ? -5 : pose === 'approval2' ? -2 : 0;

    // Grounded zero-G boots / thrusters
    rect(g, 16, 39 + by, 5, 4, 'U');
    rect(g, 27, 39 + by, 5, 4, 'U');
    rect(g, 16, 39 + by, 5, 2, 'B');
    rect(g, 27, 39 + by, 5, 2, 'B');
    // Subtle cyan thruster pips under boots during done/work
    if (pose === 'done' || pose === 'work1' || pose === 'work2') {
      px(g, 18, 44 + by, 'T');
      px(g, 29, 44 + by, 'T');
    }

    // Chibi porcelain torso
    ellipse(g, 24, 32.5 + by, 9.4, 7.6, 'W');
    rect(g, 16, 34 + by, 16, 5, 'C');
    rect(g, 18, 38 + by, 12, 2, 'S');

    // Google Blue belt & 4-color micro status pips
    rect(g, 15, 34 + by, 18, 2, 'U');
    px(g, 19, 35 + by, 'B');
    px(g, 22, 35 + by, 'R');
    px(g, 25, 35 + by, 'Y');
    px(g, 28, 35 + by, 'G');

    // Chest Gemini ✦ energy core
    diamond(g, 24, 30.5 + by, 2.5, 'B');
    px(g, 24, 29 + by, 'b');
    px(g, 24, 32 + by, 'P');
    px(g, 24, 30.5 + by, 'W');

    // Floating side arms
    ellipse(g, 11.5, 31 + by + (pose === 'work1' ? -1 : 0), 3.1, 4.2, 'C');
    rect(g, 10, 29 + by, 3, 2, 'W');
    if (pose === 'approval1' || pose === 'approval2') {
      ellipse(g, 37, 25 + by + wave, 3.2, 4.2, 'W');
      px(g, 37, 22 + by + wave, 'b');
    } else {
      ellipse(g, 36.5, 31 + by + (pose === 'work2' ? -1 : 0), 3.1, 4.2, 'C');
      rect(g, 35, 29 + by, 3, 2, 'W');
    }

    // Sleek A-wing ear fins (Antigravity signature)
    tri(g, 12, 16 + hy, 6, 7 + hy, 16, 10 + hy, 'B');
    tri(g, 36, 16 + hy, 42, 7 + hy, 32, 10 + hy, 'B');
    px(g, 8, 9 + hy, 'b');
    px(g, 40, 9 + hy, 'p');

    // Antenna crest with tiny glowing star tip
    rect(g, 23, 5 + hy, 2, 4, 'S');
    diamond(g, 24, 4 + hy, 1.7, pose === 'approval1' ? 'Y' : 'P');
    px(g, 24, 4 + hy, 'W');

    // Porcelain helmet head
    ellipse(g, 24, 17.5 + hy, 12.2, 9.2, 'W');
    rect(g, 13, 21 + hy, 22, 4, 'C');
    // Glossy crown highlight
    rect(g, 18, 10 + hy, 10, 1, 'W');

    // Curved glass visor
    ellipse(g, 24, 18 + hy, 10.2, 6.4, 'V');
    rect(g, 15, 15 + hy, 18, 6, 'V');
    rect(g, 16, 13 + hy, 7, 1, 'v');
    px(g, 15, 14 + hy, 'v');

    // Expressive Gemini-toned LED eyes
    drawVisorEyes(g, 16 + hy, pose, 'T', 'p', 'W', 'R');
    px(g, 15, 21 + hy, 'K');
    px(g, 33, 21 + hy, 'K');

    // Minimalist LED mouth
    if (pose === 'done') {
      rect(g, 22, 22 + hy, 4, 1, 'T');
    } else if (pose === 'error') {
      rect(g, 22, 22 + hy, 4, 1, 'R');
    } else {
      px(g, 23, 22 + hy, 'b');
      px(g, 24, 22 + hy, 'b');
    }

    // Blue headphone side nodes
    rect(g, 10, 16 + hy, 2, 5, 'U');
    px(g, 10, 18 + hy, 'T');
    rect(g, 36, 16 + hy, 2, 5, 'U');
    px(g, 37, 18 + hy, 'p');

    return outline(g, 'O');
  }

  const BUILDERS = {
    gravita: buildGravita,
    geminyx: buildGeminyx,
    aero: buildAero,
  };

  const cache = new Map();

  function renderMatrixToCanvas(gridData, palette) {
    const c = document.createElement('canvas');
    c.width = SIZE;
    c.height = SIZE;
    const ctx = c.getContext('2d');
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const ch = gridData[y][x];
        if (ch === '.') continue;
        const color = palette[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    return c;
  }

  function getSprite(conceptId, poseId) {
    const id = BUILDERS[conceptId] ? conceptId : 'gravita';
    const key = `${id}:${poseId}`;
    if (!cache.has(key)) {
      const meta = CONCEPTS.find((c) => c.id === id);
      cache.set(key, renderMatrixToCanvas(BUILDERS[id](poseId), meta.palette));
    }
    return cache.get(key);
  }

  function exportSpriteSheetDataUrl(conceptId) {
    const cell = SIZE;
    const sheet = document.createElement('canvas');
    sheet.width = cell * POSES.length;
    sheet.height = cell;
    const ctx = sheet.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    POSES.forEach((p, idx) => {
      ctx.drawImage(getSprite(conceptId, p.id), idx * cell, 0, cell, cell);
    });
    return sheet.toDataURL('image/png');
  }

  class ConceptAnimator {
    constructor(canvas, conceptId, displaySize = 96) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.conceptId = conceptId;
      this.displaySize = displaySize;
      this.status = 'idle';
      this.motion = 'calm'; // calm | lively
      this.dpr = window.devicePixelRatio || 1;
      this.startTime = performance.now();
      this.lastFrame = this.startTime;
      this.nextBlinkAt = this.startTime + 4600 + Math.random() * 2800;
      this.blinkUntil = 0;
      this.doneUntil = 0;
      this.patUntil = 0;
      this.particles = [];
      this.resize(displaySize);
      this.tick = this.tick.bind(this);
      this.raf = requestAnimationFrame(this.tick);
    }

    resize(size) {
      this.displaySize = size;
      this.dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.round(size * this.dpr);
      this.canvas.height = Math.round(size * this.dpr);
      this.canvas.style.width = `${size}px`;
      this.canvas.style.height = `${size}px`;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.ctx.imageSmoothingEnabled = false;
    }

    setConcept(id) {
      this.conceptId = id;
    }

    setStatus(status) {
      const prev = this.status;
      this.status = status;
      if (status === 'done' && prev !== 'done') {
        this.doneUntil = performance.now() + 1700;
        this.spawnPrism(['#4285f4', '#ea4335', '#fbbc05', '#34a853', '#c084fc'], 10);
      }
    }

    setMotion(mode) {
      this.motion = mode === 'lively' ? 'lively' : 'calm';
    }

    pat() {
      this.patUntil = performance.now() + 650;
      this.spawnPrism(['#ff8fb8', '#4285f4', '#c084fc', '#fbbc05'], 8);
    }

    spawnPrism(colors, count) {
      const s = this.displaySize;
      for (let i = 0; i < count; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
        const spd = s * (0.28 + Math.random() * 0.35);
        this.particles.push({
          x: s * 0.5 + (Math.random() - 0.5) * s * 0.28,
          y: s * 0.28 + (Math.random() - 0.5) * s * 0.12,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.4,
          color: colors[i % colors.length],
        });
      }
    }

    pickPose(now) {
      if (now < this.patUntil) return 'done';
      if (this.status === 'sleeping') return 'sleep';
      if (this.status === 'error') return 'error';
      if (this.status === 'approval') return Math.floor(now / 420) % 2 === 0 ? 'approval1' : 'approval2';
      if (this.status === 'working')
        return Math.floor(now / (this.motion === 'lively' ? 240 : 380)) % 2 === 0 ? 'work1' : 'work2';
      if (this.status === 'thinking') return Math.floor(now / 850) % 2 === 0 ? 'thinking' : 'idle';
      if (this.status === 'done') {
        if (now < this.doneUntil) return 'done';
        return Math.floor(now / 3200) % 2 === 0 ? 'idle' : 'idleBreathe';
      }

      // Idle: calm breathing + rare blink
      if (now > this.nextBlinkAt) {
        this.blinkUntil = now + 135;
        this.nextBlinkAt = now + (this.motion === 'lively' ? 2800 : 5000) + Math.random() * 3000;
      }
      if (now < this.blinkUntil) return 'blink';
      return Math.floor(now / (this.motion === 'lively' ? 1400 : 3200)) % 2 === 0 ? 'idle' : 'idleBreathe';
    }

    tick(now) {
      const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      const s = this.displaySize;
      const ctx = this.ctx;
      ctx.clearRect(0, 0, s, s);
      ctx.imageSmoothingEnabled = false;

      // Ground contact shadow
      ctx.save();
      ctx.fillStyle = 'rgba(8, 10, 22, 0.28)';
      ctx.beginPath();
      ctx.ellipse(s * 0.5, s * 0.9, s * 0.25, s * 0.055, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Subtle approval halo ring
      if (this.status === 'approval') {
        const p = ((now - this.startTime) / 1400) % 1;
        ctx.save();
        ctx.strokeStyle = '#fbbc05';
        ctx.globalAlpha = (1 - p) * 0.72;
        ctx.lineWidth = Math.max(1.5, s * 0.02);
        ctx.beginPath();
        ctx.arc(s * 0.5, s * 0.52, s * (0.34 + p * 0.12), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const livelyBob =
        this.motion === 'lively' && this.status !== 'sleeping' ? Math.sin((now - this.startTime) / 420) * s * 0.025 : 0;
      const doneHop =
        this.status === 'done' && now < this.doneUntil
          ? -Math.abs(Math.sin((now - this.startTime) / 130)) * s * 0.055
          : 0;

      const pose = this.pickPose(now);
      const sprite = getSprite(this.conceptId, pose);
      ctx.drawImage(sprite, 0, Math.round(livelyBob + doneHop), s, s);

      if (this.status === 'sleeping') {
        ctx.save();
        const p = ((now - this.startTime) / 2400) % 1;
        ctx.globalAlpha = Math.sin(p * Math.PI) * 0.92;
        ctx.fillStyle = '#a9b8dc';
        ctx.font = `700 ${Math.max(10, Math.round(s * 0.12))}px ui-monospace, Consolas, monospace`;
        ctx.fillText('z', s * (0.72 + p * 0.1), s * (0.3 - p * 0.14));
        ctx.restore();
      }

      // Crisp pixel prism sparkles
      const ps = Math.max(2, Math.round(s * 0.032));
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const sp = this.particles[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        ctx.save();
        ctx.globalAlpha = 1 - sp.life / sp.maxLife;
        ctx.fillStyle = sp.color;
        ctx.fillRect(Math.round(sp.x), Math.round(sp.y), ps, ps);
        ctx.restore();
      }

      this.raf = requestAnimationFrame(this.tick);
    }

    destroy() {
      if (this.raf) cancelAnimationFrame(this.raf);
    }
  }

  window.DESIGN_STUDIO = {
    SIZE,
    CONCEPTS,
    POSES,
    getSprite,
    exportSpriteSheetDataUrl,
    ConceptAnimator,
  };
})();
