// Subtle Web Audio API chimes with zero external audio assets.
class PetSound {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * @param {number} freq
   * @param {number} startOffset
   * @param {number} duration
   * @param {number} [volume]
   * @param {OscillatorType} [type]
   * @param {number | null} [slideTo]
   */
  tone(freq, startOffset, duration, volume = 0.06, type = 'sine', slideTo = null) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  play(type) {
    if (this.muted) return;
    switch (type) {
      case 'approval':
        this.tone(587.33, 0, 0.14, 0.06, 'triangle');
        this.tone(880, 0.13, 0.18, 0.06, 'triangle');
        break;
      case 'done':
        this.tone(523.25, 0, 0.12, 0.055, 'sine');
        this.tone(659.25, 0.1, 0.14, 0.055, 'sine');
        this.tone(783.99, 0.2, 0.26, 0.06, 'sine');
        break;
      case 'error':
        this.tone(330, 0, 0.15, 0.055, 'triangle', 220);
        this.tone(246.94, 0.16, 0.22, 0.05, 'triangle', 180);
        break;
      case 'pat':
        this.tone(660, 0, 0.08, 0.04, 'sine', 990);
        break;
      default:
        break;
    }
  }
}

window.petSound = new PetSound();
