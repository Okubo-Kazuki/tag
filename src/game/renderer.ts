import { ARENA_OBSTACLES, WORLD_HEIGHT, WORLD_WIDTH } from './constants';
import type { GameState, PlayerState } from './types';

export class GameRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private camX = WORLD_WIDTH / 2;
  private camY = WORLD_HEIGHT / 2;
  private width = 800;
  private height = 600;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.resize();
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(320, rect.width);
    this.height = Math.max(320, rect.height);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  public render(state: GameState, localPlayerId: 'p1' | 'p2'): void {
    const ctx = this.ctx;
    const me = state.players[localPlayerId];
    const opp = state.players[localPlayerId === 'p1' ? 'p2' : 'p1'];

    // Smooth camera follow
    const zoom = this.width < 600 ? 0.78 : 1.0;
    const viewW = this.width / zoom;
    const viewH = this.height / zoom;

    const targetCamX =
      viewW >= WORLD_WIDTH
        ? WORLD_WIDTH / 2
        : Math.max(viewW / 2, Math.min(WORLD_WIDTH - viewW / 2, me.x));
    const targetCamY =
      viewH >= WORLD_HEIGHT
        ? WORLD_HEIGHT / 2
        : Math.max(viewH / 2, Math.min(WORLD_HEIGHT - viewH / 2, me.y));

    this.camX += (targetCamX - this.camX) * 0.16;
    this.camY += (targetCamY - this.camY) * 0.16;

    // Clear background
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-this.camX, -this.camY);

    this.drawArenaFloor(ctx);
    this.drawObstacles(ctx);
    this.drawPulses(ctx, state);
    this.drawDecoys(ctx, state);

    // Draw opponent & self
    this.drawPlayer(ctx, opp, false, me.role === 'oni');
    this.drawPlayer(ctx, me, true, false);

    this.drawProjectiles(ctx, state);
    this.drawSmokes(ctx, state);

    ctx.restore();

    // Screen-space overlays
    this.drawOffscreenIndicator(ctx, me, opp, zoom);
    this.drawMinimap(ctx, state, localPlayerId);
  }

  private drawArenaFloor(ctx: CanvasRenderingContext2D): void {
    // Base arena fill
    ctx.fillStyle = '#0d1424';
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Subtle neon grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    const step = 68;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_WIDTH; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_HEIGHT);
    }
    for (let y = 0; y <= WORLD_HEIGHT; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_WIDTH, y);
    }
    ctx.stroke();

    // Center arena ring
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.14)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(WORLD_WIDTH / 2, WORLD_HEIGHT / 2, 160, 0, Math.PI * 2);
    ctx.stroke();

    // Outer neon border
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5;
    ctx.strokeRect(2.5, 2.5, WORLD_WIDTH - 5, WORLD_HEIGHT - 5);
  }

  private drawObstacles(ctx: CanvasRenderingContext2D): void {
    for (const obs of ARENA_OBSTACLES) {
      ctx.save();
      // Drop shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      this.roundRect(ctx, obs.x + 5, obs.y + 7, obs.w, obs.h, 10);
      ctx.fill();

      if (obs.kind === 'bush') {
        ctx.fillStyle = '#134e4a';
        this.roundRect(ctx, obs.x, obs.y, obs.w, obs.h, 16);
        ctx.fill();
        ctx.strokeStyle = '#2dd4bf';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else if (obs.kind === 'pillar') {
        const grad = ctx.createLinearGradient(obs.x, obs.y, obs.x + obs.w, obs.y + obs.h);
        grad.addColorStop(0, '#334155');
        grad.addColorStop(1, '#1e293b');
        ctx.fillStyle = grad;
        this.roundRect(ctx, obs.x, obs.y, obs.w, obs.h, 12);
        ctx.fill();
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        ctx.fillStyle = '#1e293b';
        this.roundRect(ctx, obs.x, obs.y, obs.w, obs.h, 8);
        ctx.fill();
        ctx.strokeStyle = '#3b82f6';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    player: PlayerState,
    isSelf: boolean,
    viewedByOni: boolean
  ): void {
    const isStealthed = player.stealthTimer > 0 && player.revealedTimer <= 0;
    let alpha = 1;
    if (isStealthed) {
      // Nearly invisible to Oni, translucent to self
      alpha = viewedByOni ? 0.1 : 0.42;
    }

    const baseColor = player.role === 'oni' ? '#ff3b5c' : '#00e5ff';
    const glowColor = player.role === 'oni' ? 'rgba(255, 59, 92, 0.45)' : 'rgba(0, 229, 255, 0.45)';

    // Draw speed/lunge trail
    for (const t of player.trail) {
      ctx.save();
      ctx.globalAlpha = t.alpha * alpha * 0.55;
      ctx.fillStyle = player.role === 'oni' ? '#ff9e00' : '#00e5ff';
      ctx.beginPath();
      ctx.arc(t.x, t.y, player.radius * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = alpha;

    // Revealed lock-on ring (when hit by fireball or radar pulse)
    if (player.revealedTimer > 0) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Slow effect ring
    if (player.slowTimer > 0) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Outer glow
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 18;

    // Main body
    ctx.fillStyle = baseColor;
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;

    // Inner rim
    ctx.strokeStyle = isSelf ? '#ffffff' : 'rgba(255,255,255,0.6)';
    ctx.lineWidth = isSelf ? 3 : 2;
    ctx.stroke();

    // Direction indicator (facing pointer)
    const dirX = player.x + Math.cos(player.angle) * (player.radius + 7);
    const dirY = player.y + Math.sin(player.angle) * (player.radius + 7);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(dirX, dirY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Role icon / horns on character
    if (player.role === 'oni') {
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      // Oni horns
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(4, -10);
      ctx.lineTo(15, -18);
      ctx.lineTo(10, -4);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(4, 10);
      ctx.lineTo(15, 18);
      ctx.lineTo(10, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else {
      // Runner inner visor chevron
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      ctx.strokeStyle = '#082f49';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-4, -7);
      ctx.lineTo(6, 0);
      ctx.lineTo(-4, 7);
      ctx.stroke();
      ctx.restore();
    }

    // Label above head
    if (!isStealthed || isSelf) {
      ctx.font = '800 12px "M PLUS Rounded 1c", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isSelf ? '#ffffff' : 'rgba(255,255,255,0.85)';
      const label = isSelf
        ? player.role === 'oni'
          ? 'YOU (鬼)'
          : 'YOU (逃げ)'
        : player.role === 'oni'
          ? '鬼'
          : '逃げ';
      ctx.fillText(label, player.x, player.y - player.radius - 10);
    }

    ctx.restore();
  }

  private drawDecoys(ctx: CanvasRenderingContext2D, state: GameState): void {
    for (const dec of state.decoys) {
      ctx.save();
      const fade = Math.min(1, dec.life / 0.6);
      ctx.globalAlpha = 0.9 * fade;

      ctx.shadowColor = 'rgba(0, 229, 255, 0.4)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath();
      ctx.arc(dec.x, dec.y, dec.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();

      const dirX = dec.x + Math.cos(dec.angle) * (dec.radius + 7);
      const dirY = dec.y + Math.sin(dec.angle) * (dec.radius + 7);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(dirX, dirY, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '800 12px "M PLUS Rounded 1c", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText('逃げ', dec.x, dec.y - dec.radius - 10);
      ctx.restore();
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, state: GameState): void {
    for (const proj of state.projectiles) {
      ctx.save();
      ctx.shadowColor = '#ff4d6d';
      ctx.shadowBlur = 16;

      // Flame tail
      const tailX = proj.x - proj.vx * 0.04;
      const tailY = proj.y - proj.vy * 0.04;
      const grad = ctx.createLinearGradient(proj.x, proj.y, tailX, tailY);
      grad.addColorStop(0, '#fef08a');
      grad.addColorStop(0.5, '#ff4d6d');
      grad.addColorStop(1, 'rgba(255, 77, 109, 0)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = proj.radius * 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(proj.x, proj.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();

      // Core orb
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, proj.radius * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawSmokes(ctx: CanvasRenderingContext2D, state: GameState): void {
    for (const smoke of state.smokes) {
      const ratio = Math.min(1, smoke.life / 1.0);
      ctx.save();
      const grad = ctx.createRadialGradient(
        smoke.x,
        smoke.y,
        smoke.radius * 0.15,
        smoke.x,
        smoke.y,
        smoke.radius
      );
      grad.addColorStop(0, `rgba(168, 85, 247, ${0.72 * ratio})`);
      grad.addColorStop(0.6, `rgba(88, 28, 135, ${0.48 * ratio})`);
      grad.addColorStop(1, 'rgba(88, 28, 135, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(smoke.x, smoke.y, smoke.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawPulses(ctx: CanvasRenderingContext2D, state: GameState): void {
    for (const pulse of state.pulses) {
      const alpha = pulse.life / pulse.maxLife;
      ctx.save();
      ctx.strokeStyle = `rgba(244, 63, 94, ${alpha * 0.9})`;
      ctx.lineWidth = 6 * alpha + 2;
      ctx.beginPath();
      ctx.arc(pulse.x, pulse.y, pulse.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(244, 63, 94, ${alpha * 0.14})`;
      ctx.fill();
      ctx.restore();
    }
  }

  private drawOffscreenIndicator(
    ctx: CanvasRenderingContext2D,
    me: PlayerState,
    opp: PlayerState,
    zoom: number
  ): void {
    // Hide indicator if opponent is runner in stealth (and not revealed)
    if (me.role === 'oni' && opp.stealthTimer > 0 && opp.revealedTimer <= 0) {
      return;
    }

    const screenX = (opp.x - this.camX) * zoom + this.width / 2;
    const screenY = (opp.y - this.camY) * zoom + this.height / 2;
    const margin = 36;

    if (
      screenX >= margin &&
      screenX <= this.width - margin &&
      screenY >= margin &&
      screenY <= this.height - margin
    ) {
      return;
    }

    const angle = Math.atan2(screenY - this.height / 2, screenX - this.width / 2);
    const padX = this.width / 2 - 34;
    const padY = this.height / 2 - 74;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const t = Math.min(
      Math.abs(padX / (cos || 0.0001)),
      Math.abs(padY / (sin || 0.0001))
    );
    const ix = this.width / 2 + cos * t;
    const iy = this.height / 2 + sin * t;

    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(angle);
    ctx.fillStyle = opp.role === 'oni' ? '#ff3b5c' : '#00e5ff';
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-9, -9);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-9, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawMinimap(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    localPlayerId: 'p1' | 'p2'
  ): void {
    const mapW = this.width < 520 ? 116 : 156;
    const mapH = Math.round((mapW * WORLD_HEIGHT) / WORLD_WIDTH);
    const x0 = this.width - mapW - 14;
    const y0 = 66;
    const sx = mapW / WORLD_WIDTH;
    const sy = mapH / WORLD_HEIGHT;

    ctx.save();
    ctx.fillStyle = 'rgba(7, 11, 20, 0.78)';
    this.roundRect(ctx, x0, y0, mapW, mapH, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Obstacles
    ctx.fillStyle = 'rgba(100, 116, 139, 0.55)';
    for (const obs of ARENA_OBSTACLES) {
      ctx.fillRect(x0 + obs.x * sx, y0 + obs.y * sy, obs.w * sx, obs.h * sy);
    }

    const me = state.players[localPlayerId];
    const opp = state.players[localPlayerId === 'p1' ? 'p2' : 'p1'];

    // Decoys on minimap
    for (const dec of state.decoys) {
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath();
      ctx.arc(x0 + dec.x * sx, y0 + dec.y * sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Opponent dot (hidden if stealthed and not revealed)
    const oppHidden = me.role === 'oni' && opp.stealthTimer > 0 && opp.revealedTimer <= 0;
    if (!oppHidden) {
      ctx.fillStyle = opp.role === 'oni' ? '#ff3b5c' : '#00e5ff';
      ctx.beginPath();
      ctx.arc(x0 + opp.x * sx, y0 + opp.y * sy, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Self dot
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x0 + me.x * sx, y0 + me.y * sy, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
