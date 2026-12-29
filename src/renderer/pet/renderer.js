(() => {
  // Pixel-art animation engine, action props, and Codex v1/v2 spritesheet adapter.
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
      /** @type {import('../../types.d.ts').PetStatus} */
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
     * @param {{ petId?: string, status?: import('../../types.d.ts').PetStatus, hasUnread?: boolean, spriteUrl?: string, cellWidth?: number, cellHeight?: number }} opts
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
        if (spriteUrl && !window.PetSprites.hasBuiltin(petId)) {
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
        window.PetSprites.drawGroundShadow(ctx, 52, 93, 14, 3, 0.14);
      } else {
        window.PetSprites.drawGroundShadow(ctx, 52, 91, 24, 5, this.status === 'sleeping' ? 0.2 : 0.3);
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
        const sprite = window.PetSprites.getSpriteCanvas(this.petId, pose);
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
})();
