import type { SkillId } from './types';

class SoundManager {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playCountdown(isStart: boolean): void {
    if (isStart) {
      this.playTone(523.25, 1046.5, 0.25, 'triangle', 0.18);
      this.playTone(783.99, 1567.98, 0.28, 'sine', 0.14, 0.06);
    } else {
      this.playTone(440, 440, 0.12, 'triangle', 0.14);
    }
  }

  public playSkill(skillId: SkillId): void {
    switch (skillId) {
      case 'runner_dash':
        this.playTone(320, 960, 0.22, 'sawtooth', 0.11);
        this.playTone(640, 1280, 0.18, 'sine', 0.1, 0.05);
        break;
      case 'runner_smoke':
        this.playTone(260, 90, 0.3, 'triangle', 0.14);
        break;
      case 'runner_decoy':
        this.playTone(500, 750, 0.12, 'sine', 0.12);
        this.playTone(750, 520, 0.14, 'sine', 0.1, 0.08);
        break;
      case 'oni_fireball':
        this.playTone(680, 180, 0.2, 'sawtooth', 0.13);
        break;
      case 'oni_lunge':
        this.playTone(180, 560, 0.18, 'sawtooth', 0.15);
        break;
      case 'oni_pulse':
        this.playTone(220, 880, 0.25, 'sine', 0.14);
        this.playTone(440, 160, 0.35, 'triangle', 0.12, 0.06);
        break;
    }
  }

  public playHit(): void {
    this.playTone(240, 70, 0.22, 'square', 0.16);
    this.playTone(150, 50, 0.26, 'sawtooth', 0.12, 0.04);
  }

  public playWin(): void {
    this.playTone(523.25, 523.25, 0.15, 'triangle', 0.16, 0);
    this.playTone(659.25, 659.25, 0.15, 'triangle', 0.16, 0.12);
    this.playTone(783.99, 783.99, 0.18, 'triangle', 0.16, 0.24);
    this.playTone(1046.5, 1046.5, 0.38, 'triangle', 0.18, 0.38);
  }

  public playLose(): void {
    this.playTone(392, 349.23, 0.18, 'sawtooth', 0.12, 0);
    this.playTone(329.63, 261.63, 0.22, 'sawtooth', 0.12, 0.18);
    this.playTone(246.94, 174.61, 0.35, 'sawtooth', 0.13, 0.38);
  }
}

export const sound = new SoundManager();
