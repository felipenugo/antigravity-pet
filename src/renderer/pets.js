// 60fps Canvas pet renderer with 3 ultra-cute animated skins:
// - astroneko: Crisp retro pixel-art space cat in a zero-gravity helmet
// - lumi:      Sleek floating Gemini star-spirit orb with orbital rings
// - ghosty:    Kawaii pastel cyber-ghost wearing mini headphones

const ACCENTS = {
  idle: '#7ce8ff',
  sleeping: '#8b95c9',
  thinking: '#b294ff',
  working: '#5ce1e6',
  approval: '#ffcb57',
  done: '#6ee7b7',
  error: '#ff7b8b',
};

const TOOL_GLYPHS = {
  terminal: '>_',
  pencil: '✎',
  search: '⌕',
  globe: '◎',
  wrench: '✦',
  sparkle: '✧',
};

function drawStar(ctx, x, y, r, color, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.15, -r * 0.15, r, 0);
  ctx.quadraticCurveTo(r * 0.15, r * 0.15, 0, r);
  ctx.quadraticCurveTo(-r * 0.15, r * 0.15, -r, 0);
  ctx.quadraticCurveTo(-r * 0.15, -r * 0.15, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHeart(ctx, x, y, size, color, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.4);
  ctx.bezierCurveTo(-size, -size * 0.3, -size * 0.5, -size * 1.1, 0, -size * 0.35);
  ctx.bezierCurveTo(size * 0.5, -size * 1.1, size, -size * 0.3, 0, size * 0.4);
  ctx.fill();
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

class PetRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = window.devicePixelRatio || 1;
    this.width = 148;
    this.height = 148;
    this.skin = 'astroneko';
    this.status = 'idle';
    this.toolIcon = 'wrench';
    this.particles = [];
    this.rafId = null;
    this.startTime = performance.now();
    this.lastFrame = this.startTime;
    this.patTimer = 0;
    this.blinkAt = this.startTime + 2600;
    this.blinkUntil = 0;

    this.resize();
    this.loop = this.loop.bind(this);
    this.rafId = requestAnimationFrame(this.loop);
  }

  resize() {
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  setState({ skin, status, toolIcon }) {
    const prevStatus = this.status;
    if (skin) this.skin = skin;
    if (status) this.status = status;
    if (toolIcon) this.toolIcon = toolIcon;

    if (prevStatus !== 'done' && this.status === 'done') {
      this.burstCelebration();
    }
    if (prevStatus !== 'approval' && this.status === 'approval') {
      this.burstSparkles('#ffcb57', 10);
    }
  }

  pat() {
    this.patTimer = 0.65;
    for (let i = 0; i < 6; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.4;
      const speed = 38 + Math.random() * 34;
      this.particles.push({
        kind: i % 2 === 0 ? 'heart' : 'star',
        x: 74 + (Math.random() - 0.5) * 28,
        y: 52 + (Math.random() - 0.5) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.9 + Math.random() * 0.4,
        size: 5 + Math.random() * 3,
        color: i % 2 === 0 ? '#ff85b3' : '#7ce8ff',
      });
    }
  }

  burstSparkles(color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.25;
      const speed = 34 + Math.random() * 44;
      this.particles.push({
        kind: 'star',
        x: 74,
        y: 74,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.35,
        size: 4 + Math.random() * 3.5,
        color,
      });
    }
  }

  burstCelebration() {
    const palette = ['#6ee7b7', '#7ce8ff', '#c4b5fd', '#ff9ed2', '#ffdf6b'];
    for (let i = 0; i < 20; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const speed = 45 + Math.random() * 75;
      this.particles.push({
        kind: i % 3 === 0 ? 'confetti' : 'star',
        x: 74,
        y: 64,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        life: 0,
        maxLife: 1.0 + Math.random() * 0.6,
        size: 4 + Math.random() * 3.5,
        color: palette[i % palette.length],
        gravity: 95,
      });
    }
  }

  isBlinking(now) {
    if (this.status === 'sleeping') return true;
    if (now > this.blinkAt) {
      this.blinkUntil = now + 130;
      this.blinkAt = now + 2600 + Math.random() * 2400;
    }
    return now < this.blinkUntil;
  }

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const t = (now - this.startTime) / 1000;
    if (this.patTimer > 0) this.patTimer = Math.max(0, this.patTimer - dt);

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    const accent = ACCENTS[this.status] || ACCENTS.idle;
    const blinking = this.isBlinking(now);

    // Zero-gravity bobbing physics tailored per state
    let bobY = Math.sin(t * 2.5) * 4.5;
    let tilt = Math.sin(t * 1.4) * 0.04;
    let squashX = 1;
    let squashY = 1;

    if (this.status === 'sleeping') {
      bobY = Math.sin(t * 1.2) * 2.5 + 5;
      tilt = -0.08 + Math.sin(t * 1.2) * 0.02;
    } else if (this.status === 'thinking') {
      bobY = Math.sin(t * 3.4) * 5.5 - 2;
      tilt = Math.sin(t * 2.2) * 0.09;
    } else if (this.status === 'working') {
      bobY = Math.sin(t * 5.6) * 3.5 - 1;
      tilt = Math.sin(t * 4.2) * 0.06;
    } else if (this.status === 'approval') {
      bobY = Math.abs(Math.sin(t * 4.5)) * -9;
      tilt = Math.sin(t * 6.5) * 0.08;
    } else if (this.status === 'done') {
      bobY = Math.abs(Math.sin(t * 6)) * -10;
    } else if (this.status === 'error') {
      bobY = Math.sin(t * 1.8) * 2 + 2;
      tilt = Math.sin(t * 22) * 0.04;
    }

    if (this.patTimer > 0) {
      const p = Math.sin(this.patTimer * 18);
      squashX = 1 + p * 0.08;
      squashY = 1 - p * 0.08;
      bobY -= Math.abs(p) * 6;
    }

    // Soft ground shadow
    const shadowScale = Math.max(0.55, 1 + bobY / 42);
    ctx.save();
    ctx.fillStyle = 'rgba(10, 12, 28, 0.34)';
    ctx.beginPath();
    ctx.ellipse(74, 126, 28 * shadowScale, 7 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Ambient halo aura
    ctx.save();
    const grad = ctx.createRadialGradient(74, 76 + bobY, 10, 74, 76 + bobY, 54);
    grad.addColorStop(0, `${accent}42`);
    grad.addColorStop(0.6, `${accent}18`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(74, 76 + bobY, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Pulsing approval shield ring
    if (this.status === 'approval') {
      const pulse = (t * 1.6) % 1;
      ctx.save();
      ctx.strokeStyle = '#ffcb57';
      ctx.globalAlpha = (1 - pulse) * 0.8;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(74, 76 + bobY, 36 + pulse * 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw selected skin
    ctx.save();
    ctx.translate(74, 76 + bobY);
    ctx.rotate(tilt);
    ctx.scale(squashX, squashY);

    if (this.skin === 'lumi') {
      this.drawLumi(ctx, t, accent, blinking);
    } else if (this.skin === 'ghosty') {
      this.drawGhosty(ctx, t, accent, blinking);
    } else {
      this.drawAstroNeko(ctx, t, accent, blinking);
    }
    ctx.restore();

    // State overlays (orbiting tool badge, thought bubbles, zZz, sweat drop)
    this.drawOverlays(ctx, t, bobY, accent);

    // Update & draw particles
    this.drawParticles(ctx, dt);

    this.rafId = requestAnimationFrame(this.loop);
  }

  drawAstroNeko(ctx, t, accent, blinking) {
    // Wagging space tail
    ctx.save();
    const wag = Math.sin(t * (this.status === 'working' || this.status === 'done' ? 7 : 3)) * 0.35;
    ctx.translate(22, 18);
    ctx.rotate(wag);
    ctx.strokeStyle = '#e5edff';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(16, -6, 14, -22);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(14, -22, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Small pixel backpack
    ctx.fillStyle = '#2d2b55';
    roundRect(ctx, -28, 4, 14, 24, 5);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(-25, 9, 4, 12);

    // Floating cat suit body
    ctx.fillStyle = '#f2f6ff';
    roundRect(ctx, -18, 12, 36, 22, 10);
    ctx.fill();

    // Collar gem
    ctx.fillStyle = '#312e81';
    ctx.fillRect(-15, 13, 30, 5);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 15.5, 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Floating paws
    const pawWave = this.status === 'approval' ? Math.sin(t * 11) * 7 : Math.sin(t * 3) * 2;
    ctx.fillStyle = '#eef2ff';
    ctx.beginPath();
    ctx.ellipse(-20, 22 - pawWave * 0.4, 6, 5, -0.3, 0, Math.PI * 2);
    ctx.ellipse(20, 20 + (this.status === 'approval' ? -10 - pawWave : pawWave * 0.4), 6, 5, 0.3, 0, Math.PI * 2);
    ctx.fill();

    // Cute space helmet outer glass ring
    ctx.save();
    ctx.fillStyle = 'rgba(180, 210, 255, 0.14)';
    ctx.strokeStyle = 'rgba(220, 232, 255, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, -10, 31, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Helmet ear bumps
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(-21, -24);
    ctx.lineTo(-27, -44);
    ctx.lineTo(-8, -33);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(21, -24);
    ctx.lineTo(27, -44);
    ctx.lineTo(8, -33);
    ctx.closePath();
    ctx.fill();

    // Inner pink ears
    ctx.fillStyle = '#ff9ec7';
    ctx.beginPath();
    ctx.moveTo(-19, -27);
    ctx.lineTo(-23, -39);
    ctx.lineTo(-12, -32);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(19, -27);
    ctx.lineTo(23, -39);
    ctx.lineTo(12, -32);
    ctx.closePath();
    ctx.fill();

    // Cat head
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(0, -10, 24, 21, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark cosmic visor
    const visorGrad = ctx.createLinearGradient(-20, -22, 20, 4);
    visorGrad.addColorStop(0, '#141738');
    visorGrad.addColorStop(1, '#261e52');
    ctx.fillStyle = visorGrad;
    roundRect(ctx, -19, -19, 38, 19, 9);
    ctx.fill();

    // Visor sheen
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRect(ctx, -14, -16, 12, 4, 2);
    ctx.fill();

    // Expressive glowing eyes
    this.drawEyes(ctx, -8.5, -10, 8.5, -10, blinking, accent, '#b894ff');

    // Rosy cheeks inside helmet
    ctx.fillStyle = 'rgba(255, 138, 190, 0.32)';
    ctx.beginPath();
    ctx.ellipse(-15, -3, 3.6, 2.2, 0, 0, Math.PI * 2);
    ctx.ellipse(15, -3, 3.6, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Little cat smile
    ctx.strokeStyle = '#fda4cf';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (this.status === 'error') {
      ctx.arc(0, -1, 3, Math.PI, 0);
    } else if (this.status === 'done' || this.patTimer > 0) {
      ctx.moveTo(-4, -3.5);
      ctx.quadraticCurveTo(-2, -1, 0, -3.2);
      ctx.quadraticCurveTo(2, -1, 4, -3.5);
    } else {
      ctx.arc(0, -4.5, 3, 0.15 * Math.PI, 0.85 * Math.PI);
    }
    ctx.stroke();

    // Helmet rim highlight
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -10, 31, -0.75 * Math.PI, -0.15 * Math.PI);
    ctx.stroke();
    ctx.restore();

    // Orbiting mini satellites
    for (let i = 0; i < 2; i++) {
      const a = t * (this.status === 'thinking' ? 3.2 : 1.5) + i * Math.PI;
      const ox = Math.cos(a) * 44;
      const oy = Math.sin(a) * 14 - 4;
      drawStar(ctx, ox, oy, i === 0 ? 5.5 : 4, i === 0 ? accent : '#ff9ed2', 0.9);
    }
  }

  drawLumi(ctx, t, accent, blinking) {
    // Double orbital rings
    ctx.save();
    ctx.rotate(-0.32 + Math.sin(t * 0.8) * 0.08);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 2, 42, 13, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.rotate(0.45 - Math.sin(t * 0.9) * 0.08);
    ctx.strokeStyle = '#c4b5fd';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 2, 38, 11, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Core gradient orb
    const orb = ctx.createRadialGradient(-9, -12, 4, 0, 0, 29);
    orb.addColorStop(0, '#ffffff');
    orb.addColorStop(0.45, '#dbeafe');
    orb.addColorStop(1, accent);
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(0, 0, 27, 0, Math.PI * 2);
    ctx.fill();

    // Dark expressive face pill
    ctx.fillStyle = '#141738';
    roundRect(ctx, -18, -9, 36, 18, 9);
    ctx.fill();

    this.drawEyes(ctx, -7.5, -1, 7.5, -1, blinking, '#7ce8ff', '#ff9ed2');

    // Crown sparkle
    drawStar(ctx, 0, -34 + Math.sin(t * 4) * 2.5, 8, accent, 0.95);
    drawStar(ctx, 28, -22, 4.5, '#ff9ed2', 0.85);
    drawStar(ctx, -28, 22, 4, '#c4b5fd', 0.85);
  }

  drawGhosty(ctx, t, accent, blinking) {
    // Cute pastel ghost silhouette
    const wave = Math.sin(t * 4.5) * 3;
    const bodyGrad = ctx.createLinearGradient(0, -34, 0, 32);
    bodyGrad.addColorStop(0, '#ffffff');
    bodyGrad.addColorStop(0.65, '#ede9fe');
    bodyGrad.addColorStop(1, '#dbeafe');

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, -8, 26, Math.PI, 0, false);
    ctx.lineTo(26, 22);
    ctx.quadraticCurveTo(18, 30 + wave, 12, 22);
    ctx.quadraticCurveTo(4, 30 - wave, 0, 22);
    ctx.quadraticCurveTo(-8, 30 + wave, -14, 22);
    ctx.quadraticCurveTo(-20, 30 - wave, -26, 22);
    ctx.closePath();
    ctx.fill();

    // Mini cyber headphones
    ctx.strokeStyle = '#312e81';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -10, 27, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.fillStyle = accent;
    roundRect(ctx, -32, -16, 9, 16, 4);
    ctx.fill();
    roundRect(ctx, 23, -16, 9, 16, 4);
    ctx.fill();

    // Eyes & blush
    this.drawEyes(ctx, -9, -6, 9, -6, blinking, '#1e1b4b', '#1e1b4b', true);
    ctx.fillStyle = 'rgba(255, 130, 185, 0.55)';
    ctx.beginPath();
    ctx.ellipse(-15, 2, 4.5, 2.6, 0, 0, Math.PI * 2);
    ctx.ellipse(15, 2, 4.5, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#4c1d95';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 1, 3.2, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();

    // Orbiting mini heart/star
    drawStar(ctx, Math.cos(t * 2) * 38, -26 + Math.sin(t * 3) * 4, 5, accent, 0.9);
  }

  drawEyes(ctx, lx, ly, rx, ry, blinking, leftColor, rightColor, darkMode = false) {
    if (this.status === 'done' || this.patTimer > 0) {
      // Happy ^ ^ eyes
      ctx.strokeStyle = darkMode ? '#312e81' : leftColor;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(lx, ly + 1.5, 4, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.strokeStyle = darkMode ? '#312e81' : rightColor;
      ctx.beginPath();
      ctx.arc(rx, ry + 1.5, 4, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      return;
    }

    if (blinking) {
      ctx.strokeStyle = darkMode ? '#312e81' : leftColor;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lx - 4, ly);
      ctx.lineTo(lx + 4, ly);
      ctx.moveTo(rx - 4, ry);
      ctx.lineTo(rx + 4, ry);
      ctx.stroke();
      return;
    }

    if (this.status === 'error') {
      // Startled > < eyes
      ctx.strokeStyle = '#ff7b8b';
      ctx.lineWidth = 2.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lx - 3.5, ly - 3);
      ctx.lineTo(lx + 3.5, ly + 3);
      ctx.moveTo(lx + 3.5, ly - 3);
      ctx.lineTo(lx - 3.5, ly + 3);
      ctx.moveTo(rx - 3.5, ry - 3);
      ctx.lineTo(rx + 3.5, ry + 3);
      ctx.moveTo(rx + 3.5, ry - 3);
      ctx.lineTo(rx - 3.5, ry + 3);
      ctx.stroke();
      return;
    }

    const r = this.status === 'approval' ? 4.8 : 4.2;
    ctx.fillStyle = leftColor;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rightColor;
    ctx.beginPath();
    ctx.arc(rx, ry, r, 0, Math.PI * 2);
    ctx.fill();

    // Eye catchlights
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(lx + 1.4, ly - 1.5, 1.4, 0, Math.PI * 2);
    ctx.arc(rx + 1.4, ry - 1.5, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  drawOverlays(ctx, t, bobY, accent) {
    if (this.status === 'sleeping') {
      ctx.save();
      ctx.font = '700 13px "Segoe UI", sans-serif';
      ctx.fillStyle = '#b9c2f5';
      for (let i = 0; i < 3; i++) {
        const p = ((t * 0.45 + i * 0.33) % 1);
        ctx.globalAlpha = Math.sin(p * Math.PI);
        ctx.fillText('z', 102 + p * 18, 52 - p * 30);
      }
      ctx.restore();
    } else if (this.status === 'thinking') {
      ctx.save();
      const base = 44 + bobY;
      ctx.fillStyle = 'rgba(240, 244, 255, 0.92)';
      ctx.beginPath();
      ctx.arc(108, base, 3.2 + Math.sin(t * 5) * 0.6, 0, Math.PI * 2);
      ctx.arc(116, base - 9, 4.8 + Math.cos(t * 5) * 0.7, 0, Math.PI * 2);
      ctx.arc(125, base - 21, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#4c1d95';
      ctx.font = '700 9px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 125, base - 20.5);
      ctx.restore();
    } else if (this.status === 'working') {
      const glyph = TOOL_GLYPHS[this.toolIcon] || TOOL_GLYPHS.wrench;
      const bx = 116 + Math.cos(t * 2.8) * 4;
      const by = 40 + bobY + Math.sin(t * 3.8) * 3;
      ctx.save();
      ctx.fillStyle = 'rgba(20, 24, 52, 0.92)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(bx, by, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.font = '700 10px "Cascadia Code", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyph, bx, by + 0.5);
      ctx.restore();
    } else if (this.status === 'approval') {
      const bx = 114;
      const by = 34 + bobY;
      ctx.save();
      ctx.fillStyle = '#ffcb57';
      ctx.beginPath();
      ctx.arc(bx, by, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e1b4b';
      ctx.font = '800 13px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('!', bx, by + 0.5);
      ctx.restore();
    } else if (this.status === 'error') {
      // Anime sweat drop
      ctx.save();
      ctx.fillStyle = '#7ce8ff';
      const sy = 44 + bobY + ((t * 16) % 10);
      ctx.beginPath();
      ctx.moveTo(106, sy - 6);
      ctx.quadraticCurveTo(111, sy + 2, 106, sy + 5);
      ctx.quadraticCurveTo(101, sy + 2, 106, sy - 6);
      ctx.fill();
      ctx.restore();
    }
  }

  drawParticles(ctx, dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      if (p.gravity) p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const alpha = 1 - p.life / p.maxLife;
      if (p.kind === 'heart') {
        drawHeart(ctx, p.x, p.y, p.size, p.color, alpha);
      } else if (p.kind === 'confetti') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 8);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        ctx.restore();
      } else {
        drawStar(ctx, p.x, p.y, p.size * (0.6 + alpha * 0.4), p.color, alpha);
      }
    }
  }
}

window.PetRenderer = PetRenderer;
