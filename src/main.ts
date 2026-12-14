import QRCode from 'qrcode';
import {
  DEFAULT_MATCH_DURATION,
  ONI_SKILLS,
  RUNNER_SKILLS,
  getSkillsForRole,
} from './game/constants';
import { computeCpuInput, createInitialGameState, stepGameState } from './game/engine';
import { GameRenderer } from './game/renderer';
import { sound } from './game/sound';
import type { GameEvent, GameMode, GameState, InputState, NetMessage, Role, SkillSlot } from './game/types';
import { type ConnectionStatus, PeerManager } from './net/peerManager';
import { InputController } from './ui/controls';
import './style.css';

type Screen = 'home' | 'game';

class OnitagApp {
  private root: HTMLElement;
  private screen: Screen = 'home';
  private skillTab: Role = 'runner';

  // Online Lobby state
  private peer: PeerManager;
  private netStatus: ConnectionStatus = 'idle';
  private netDetail = '';
  private lobbyActive = false;
  private hostRole: Role = 'oni';
  private matchDuration = DEFAULT_MATCH_DURATION;
  private guestReady = false;
  private qrDataUrl = '';
  private joinCodeInput = '';

  // Active Game state
  private mode: GameMode = 'cpu';
  private localPlayerId: 'p1' | 'p2' = 'p1';
  private gameState: GameState | null = null;
  private renderer: GameRenderer | null = null;
  private controls = new InputController();
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private lastNetSendTime = 0;
  private inputSeq = 0;
  private remoteInput: InputState = { dx: 0, dy: 0, skillPressed: null };
  private resultShown = false;

  // Cached HUD elements
  private hudTimerEl: HTMLElement | null = null;
  private hudBuffBarEl: HTMLElement | null = null;
  private countdownOverlayEl: HTMLElement | null = null;
  private resultOverlayEl: HTMLElement | null = null;
  private skillBtnEls: HTMLElement[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
    this.peer = new PeerManager({
      onStatusChange: (status, detail) => this.handleNetStatus(status, detail),
      onMessage: (msg) => this.handleNetMessage(msg),
      onDisconnect: () => this.handleDisconnect(),
    });

    window.addEventListener('resize', () => {
      this.renderer?.resize();
    });

    this.renderHome();
    this.checkUrlRoomParam();
  }

  private checkUrlRoomParam(): void {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room && /^\d{4}$/.test(room)) {
      this.joinCodeInput = room;
      this.lobbyActive = true;
      this.renderHome();
      this.peer.joinRoom(room);
    }
  }

  private getInviteUrl(): string {
    const url = new URL(window.location.href);
    url.searchParams.set('room', this.peer.roomCode);
    return url.toString();
  }

  private showToast(text: string): void {
    const existing = document.querySelector('.toast');
    existing?.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 2600);
  }

  // ===== Network Handlers =====
  private async handleNetStatus(status: ConnectionStatus, detail?: string): Promise<void> {
    this.netStatus = status;
    this.netDetail = detail || '';

    if (status === 'waiting' && this.peer.isHost && this.peer.roomCode) {
      try {
        this.qrDataUrl = await QRCode.toDataURL(this.getInviteUrl(), {
          width: 200,
          margin: 1,
        });
      } catch {
        this.qrDataUrl = '';
      }
    }

    if (status === 'connected') {
      if (this.peer.isHost) {
        this.syncLobbyToGuest();
      } else {
        this.peer.send({ type: 'guest_hello', guestName: 'Player 2' });
      }
    }

    if (this.screen === 'home') {
      this.renderHome();
    }
  }

  private syncLobbyToGuest(): void {
    if (!this.peer.isHost || !this.peer.isConnected()) return;
    this.peer.send({
      type: 'lobby_state',
      hostRole: this.hostRole,
      matchDuration: this.matchDuration,
      hostName: 'Player 1',
      guestReady: this.guestReady,
    });
  }

  private handleNetMessage(msg: NetMessage): void {
    switch (msg.type) {
      case 'guest_hello':
        this.syncLobbyToGuest();
        break;
      case 'lobby_state':
        this.hostRole = msg.hostRole;
        this.matchDuration = msg.matchDuration;
        this.guestReady = msg.guestReady;
        if (this.screen === 'home') this.renderHome();
        break;
      case 'guest_ready':
        this.guestReady = msg.ready;
        if (this.screen === 'home') this.renderHome();
        break;
      case 'guest_input':
        this.remoteInput.dx = msg.dx;
        this.remoteInput.dy = msg.dy;
        if (msg.skillPressed !== null) {
          this.remoteInput.skillPressed = msg.skillPressed;
        }
        break;
      case 'game_snapshot':
        if (this.screen !== 'game') {
          this.startGameScreen('online-guest', msg.state);
        } else {
          this.gameState = msg.state;
        }
        this.handleGameEvents(msg.events);
        break;
      case 'rematch_request':
        if (this.peer.isHost) {
          if (msg.swapRoles) {
            this.hostRole = this.hostRole === 'oni' ? 'runner' : 'oni';
          }
          this.startHostMatch();
        }
        break;
    }
  }

  private handleDisconnect(): void {
    this.showToast('相手との接続が切れました');
    if (this.screen === 'game') {
      this.leaveGameToHome(true);
    } else {
      this.netStatus = 'error';
      this.netDetail = '相手が切断しました';
      this.guestReady = false;
      this.renderHome();
    }
  }

  // ===== Home / Lobby UI =====
  private renderHome(): void {
    this.screen = 'home';
    const skills = this.skillTab === 'oni' ? ONI_SKILLS : RUNNER_SKILLS;
    const myOnlineRole: Role = this.peer.isHost
      ? this.hostRole
      : this.hostRole === 'oni'
        ? 'runner'
        : 'oni';

    this.root.innerHTML = `
      <div class="screen-home">
        <div class="home-container">
          <header class="hero">
            <span class="hero-badge">2P ONLINE TAG BATTLE</span>
            <h1 class="hero-title">ONI TAG ARENA</h1>
            <p class="hero-sub">スマホで即マッチング！固有スキルを駆使する二人対戦鬼ごっこ</p>
          </header>

          <section class="card">
            <h2 class="card-title">📱 オンライン二人対戦（スマホ対応）</h2>
            ${
              !this.lobbyActive
                ? `
              <div class="grid-2">
                <button class="btn btn-primary" id="btn-create-room">
                  🏠 ルームを作る（招待）
                </button>
                <div class="join-row">
                  <input
                    id="input-room-code"
                    class="code-input"
                    type="tel"
                    inputmode="numeric"
                    maxlength="4"
                    placeholder="4桁番号"
                    value="${this.joinCodeInput}"
                  />
                  <button class="btn btn-cyan" id="btn-join-room">参加</button>
                </div>
              </div>
            `
                : `
              <div class="room-panel">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                  <span class="status-pill ${this.netStatus === 'connected' ? 'connected' : this.netStatus === 'error' ? 'error' : ''}">
                    ${this.netStatus === 'connected' ? '●' : '○'} ${this.netDetail || '接続準備中...'}
                  </span>
                  <button class="btn btn-ghost btn-sm" id="btn-cancel-room">ロビーを閉じる</button>
                </div>

                ${
                  this.peer.isHost && this.peer.roomCode
                    ? `
                  <div class="room-code-box">
                    <div>
                      <div style="font-size:12px; color:var(--muted);">ルーム番号（相手に共有）</div>
                      <div class="room-code-value">${this.peer.roomCode}</div>
                    </div>
                    <div class="qr-wrap">
                      ${this.qrDataUrl ? `<img class="qr-img" src="${this.qrDataUrl}" alt="招待QRコード" />` : ''}
                      <div style="display:flex; flex-direction:column; gap:8px;">
                        <button class="btn btn-cyan btn-sm" id="btn-copy-link">🔗 招待URLをコピー</button>
                        <button class="btn btn-ghost btn-sm" id="btn-share-link">📤 スマホで共有</button>
                      </div>
                    </div>
                  </div>
                `
                    : ''
                }

                <div>
                  <div style="font-size:12px; color:var(--muted); margin-bottom:6px;">
                    ${this.peer.isHost ? 'あなたの役割を選択（相手は自動で反対になります）' : 'あなたの役割（ホストが変更可能）'}
                  </div>
                  <div class="role-toggle">
                    <button
                      class="role-chip ${myOnlineRole === 'oni' ? 'active-oni' : ''}"
                      id="btn-role-oni"
                      ${this.peer.isHost ? '' : 'disabled'}
                    >
                      👹 鬼（追う側）
                    </button>
                    <button
                      class="role-chip ${myOnlineRole === 'runner' ? 'active-runner' : ''}"
                      id="btn-role-runner"
                      ${this.peer.isHost ? '' : 'disabled'}
                    >
                      🏃 逃げ（逃げる側）
                    </button>
                  </div>
                </div>

                ${
                  this.peer.isHost
                    ? `
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:8px;">
                      <span style="font-size:13px; color:var(--muted);">制限時間:</span>
                      <button class="btn btn-ghost btn-sm" id="btn-dur-60" style="${this.matchDuration === 60 ? 'border-color:var(--runner); color:#fff;' : ''}">60秒</button>
                      <button class="btn btn-ghost btn-sm" id="btn-dur-90" style="${this.matchDuration === 90 ? 'border-color:var(--runner); color:#fff;' : ''}">90秒</button>
                    </div>
                    <button
                      class="btn btn-primary"
                      id="btn-start-online"
                      ${this.netStatus === 'connected' ? '' : 'disabled'}
                    >
                      🎮 対戦スタート！
                    </button>
                  </div>
                `
                    : `
                  <div style="text-align:center; font-size:13px; color:var(--muted); padding:6px 0;">
                    ${this.netStatus === 'connected' ? '✅ マッチング完了！ホストがゲームを開始するのをお待ちください…' : 'ルームへ接続しています...'}
                  </div>
                `
                }
              </div>
            `
            }
          </section>

          <section class="card">
            <h2 class="card-title">🤖 ひとりで練習（CPU対戦）</h2>
            <div class="grid-2">
              <button class="btn btn-cyan" id="btn-cpu-runner">🏃 「逃げ」でプレイ</button>
              <button class="btn btn-primary" id="btn-cpu-oni">👹 「鬼」でプレイ</button>
            </div>
          </section>

          <section class="card">
            <h2 class="card-title">✨ 固有スキル一覧</h2>
            <div class="skill-tabs">
              <button class="role-chip ${this.skillTab === 'runner' ? 'active-runner' : ''}" id="tab-runner">
                🏃 逃げのスキル (3種)
              </button>
              <button class="role-chip ${this.skillTab === 'oni' ? 'active-oni' : ''}" id="tab-oni">
                👹 鬼のスキル (3種)
              </button>
            </div>
            <div class="skill-list">
              ${skills
                .map(
                  (s) => `
                <div class="skill-card" style="border-top: 3px solid ${s.color};">
                  <div class="skill-card-head">
                    <span>${s.icon} ${s.name}</span>
                    <span class="skill-cd-tag">CT ${s.cooldown}秒</span>
                  </div>
                  <p class="skill-card-desc">${s.description}</p>
                </div>
              `
                )
                .join('')}
            </div>
          </section>
        </div>
      </div>
    `;

    this.bindHomeEvents();
  }

  private bindHomeEvents(): void {
    document.getElementById('btn-create-room')?.addEventListener('click', () => {
      sound.unlock();
      this.lobbyActive = true;
      this.qrDataUrl = '';
      this.peer.createRoom();
      this.renderHome();
    });

    const codeInput = document.getElementById('input-room-code') as HTMLInputElement | null;
    codeInput?.addEventListener('input', () => {
      this.joinCodeInput = codeInput.value.replace(/\D/g, '').slice(0, 4);
      codeInput.value = this.joinCodeInput;
    });

    document.getElementById('btn-join-room')?.addEventListener('click', () => {
      sound.unlock();
      if (this.joinCodeInput.length !== 4) {
        this.showToast('4桁のルーム番号を入力してください');
        return;
      }
      this.lobbyActive = true;
      this.peer.joinRoom(this.joinCodeInput);
      this.renderHome();
    });

    document.getElementById('btn-cancel-room')?.addEventListener('click', () => {
      this.peer.cleanup();
      this.lobbyActive = false;
      this.netStatus = 'idle';
      this.netDetail = '';
      this.qrDataUrl = '';
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
      this.renderHome();
    });

    document.getElementById('btn-copy-link')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(this.getInviteUrl());
        this.showToast('招待URLをコピーしました！');
      } catch {
        this.showToast(`ルーム番号: ${this.peer.roomCode}`);
      }
    });

    document.getElementById('btn-share-link')?.addEventListener('click', async () => {
      const url = this.getInviteUrl();
      if (navigator.share) {
        try {
          await navigator.share({
            title: 'ONI TAG ARENA - 鬼ごっこ対戦',
            text: `ルーム番号【${this.peer.roomCode}】で鬼ごっこ対戦しよう！`,
            url,
          });
          return;
        } catch {
          // user cancelled
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        this.showToast('招待URLをコピーしました！');
      } catch {
        this.showToast(`ルーム番号: ${this.peer.roomCode}`);
      }
    });

    document.getElementById('btn-role-oni')?.addEventListener('click', () => {
      if (!this.peer.isHost) return;
      this.hostRole = 'oni';
      this.syncLobbyToGuest();
      this.renderHome();
    });

    document.getElementById('btn-role-runner')?.addEventListener('click', () => {
      if (!this.peer.isHost) return;
      this.hostRole = 'runner';
      this.syncLobbyToGuest();
      this.renderHome();
    });

    document.getElementById('btn-dur-60')?.addEventListener('click', () => {
      this.matchDuration = 60;
      this.syncLobbyToGuest();
      this.renderHome();
    });

    document.getElementById('btn-dur-90')?.addEventListener('click', () => {
      this.matchDuration = 90;
      this.syncLobbyToGuest();
      this.renderHome();
    });

    document.getElementById('btn-start-online')?.addEventListener('click', () => {
      sound.unlock();
      this.startHostMatch();
    });

    document.getElementById('btn-cpu-runner')?.addEventListener('click', () => {
      sound.unlock();
      this.startCpuMatch('runner');
    });

    document.getElementById('btn-cpu-oni')?.addEventListener('click', () => {
      sound.unlock();
      this.startCpuMatch('oni');
    });

    document.getElementById('tab-runner')?.addEventListener('click', () => {
      this.skillTab = 'runner';
      this.renderHome();
    });

    document.getElementById('tab-oni')?.addEventListener('click', () => {
      this.skillTab = 'oni';
      this.renderHome();
    });
  }

  // ===== Game Startup =====
  private startCpuMatch(myRole: Role): void {
    const initial = createInitialGameState(myRole, this.matchDuration);
    this.startGameScreen('cpu', initial);
  }

  private startHostMatch(): void {
    const initial = createInitialGameState(this.hostRole, this.matchDuration);
    this.startGameScreen('online-host', initial);
    this.peer.send({ type: 'game_snapshot', state: initial, events: [] });
  }

  private startGameScreen(mode: GameMode, initialState: GameState): void {
    this.stopGameLoop();
    this.screen = 'game';
    this.mode = mode;
    this.localPlayerId = mode === 'online-guest' ? 'p2' : 'p1';
    this.gameState = initialState;
    this.remoteInput = { dx: 0, dy: 0, skillPressed: null };
    this.resultShown = false;

    const myRole = initialState.players[this.localPlayerId].role;
    const skills = getSkillsForRole(myRole);

    this.root.innerHTML = `
      <div class="screen-game">
        <canvas id="game-canvas" class="game-canvas"></canvas>

        <div class="hud-top">
          <div class="hud-pill ${myRole === 'oni' ? 'hud-role-oni' : 'hud-role-runner'}">
            ${myRole === 'oni' ? '👹 鬼 (追う)' : '🏃 逃げ (逃げる)'}
          </div>
          <div class="hud-pill hud-timer" id="hud-timer">${Math.ceil(initialState.timeRemaining)}</div>
          <div class="hud-actions">
            <button class="icon-btn" id="btn-sound" title="サウンド切替">${sound.enabled ? '🔊' : '🔇'}</button>
            <button class="icon-btn" id="btn-exit" title="終了">✕</button>
          </div>
        </div>

        <div class="buff-bar" id="hud-buffs"></div>

        <div class="joy-zone" id="joy-zone">
          <div class="joy-base" id="joy-base">
            <div class="joy-knob" id="joy-knob"></div>
          </div>
          <div class="joy-hint">ドラッグで移動 / PC: WASD・矢印</div>
        </div>

        <div class="skill-dock">
          ${skills
            .map(
              (s, idx) => `
            <button
              class="skill-btn ready"
              id="skill-btn-${idx}"
              style="--skill-color:${s.color};"
              aria-label="${s.name}"
            >
              <span class="skill-key">${s.keyHint}</span>
              <span class="skill-icon">${s.icon}</span>
              <span class="skill-label">${s.shortName}</span>
              <div class="skill-cd-fill" style="transform: scaleY(0);"></div>
              <div class="skill-cd-text" style="display:none;"></div>
            </button>
          `
            )
            .join('')}
        </div>

        <div class="center-overlay" id="countdown-overlay"></div>
        <div class="center-overlay blocking" id="result-overlay" style="display:none;"></div>
      </div>
    `;

    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.renderer = new GameRenderer(canvas);

    const joyZone = document.getElementById('joy-zone')!;
    const joyBase = document.getElementById('joy-base')!;
    const joyKnob = document.getElementById('joy-knob')!;
    this.controls.attach(joyZone, joyBase, joyKnob);

    this.hudTimerEl = document.getElementById('hud-timer');
    this.hudBuffBarEl = document.getElementById('hud-buffs');
    this.countdownOverlayEl = document.getElementById('countdown-overlay');
    this.resultOverlayEl = document.getElementById('result-overlay');
    this.skillBtnEls = [0, 1, 2].map((i) => document.getElementById(`skill-btn-${i}`)!);

    // Bind skill buttons (touchstart + click for instant mobile response)
    this.skillBtnEls.forEach((btn, idx) => {
      const trigger = (e: Event) => {
        e.preventDefault();
        sound.unlock();
        this.controls.triggerSkill(idx as SkillSlot);
      };
      btn.addEventListener('touchstart', trigger, { passive: false });
      btn.addEventListener('mousedown', trigger);
    });

    document.getElementById('btn-sound')?.addEventListener('click', (e) => {
      sound.enabled = !sound.enabled;
      (e.currentTarget as HTMLElement).textContent = sound.enabled ? '🔊' : '🔇';
    });

    document.getElementById('btn-exit')?.addEventListener('click', () => {
      this.leaveGameToHome(false);
    });

    this.lastFrameTime = performance.now();
    this.lastNetSendTime = 0;
    this.loop(this.lastFrameTime);
  }

  private leaveGameToHome(disconnectPeer: boolean): void {
    this.stopGameLoop();
    if (disconnectPeer || this.mode === 'cpu') {
      if (disconnectPeer) {
        this.peer.cleanup();
        this.lobbyActive = false;
        this.netStatus = 'idle';
      }
    }
    this.renderHome();
  }

  private stopGameLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.controls.detach();
    this.renderer = null;
  }

  // ===== Main Loop =====
  private loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.gameState && this.renderer) {
      const localInput = this.controls.poll();

      if (this.mode === 'cpu') {
        const cpuInput = computeCpuInput(this.gameState, 'p2');
        const events = stepGameState(this.gameState, localInput, cpuInput, dt);
        this.handleGameEvents(events);
      } else if (this.mode === 'online-host') {
        const guestInput: InputState = {
          dx: this.remoteInput.dx,
          dy: this.remoteInput.dy,
          skillPressed: this.remoteInput.skillPressed,
        };
        this.remoteInput.skillPressed = null;

        const events = stepGameState(this.gameState, localInput, guestInput, dt);
        this.handleGameEvents(events);

        // Broadcast snapshot at ~30Hz (or immediately when events occur)
        if (events.length > 0 || now - this.lastNetSendTime >= 33) {
          this.lastNetSendTime = now;
          this.peer.send({
            type: 'game_snapshot',
            state: this.gameState,
            events,
          });
        }
      } else if (this.mode === 'online-guest') {
        // Send input to host at ~30Hz or immediately on skill press
        if (localInput.skillPressed !== null || now - this.lastNetSendTime >= 33) {
          this.lastNetSendTime = now;
          this.peer.send({
            type: 'guest_input',
            dx: localInput.dx,
            dy: localInput.dy,
            skillPressed: localInput.skillPressed,
            seq: ++this.inputSeq,
          });
        }
      }

      this.renderer.render(this.gameState, this.localPlayerId);
      this.updateHud(this.gameState);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private handleGameEvents(events: GameEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'countdown') {
        sound.playCountdown(false);
      } else if (ev.type === 'start') {
        sound.playCountdown(true);
      } else if (ev.type === 'skill' && ev.skillId) {
        sound.playSkill(ev.skillId);
      } else if (ev.type === 'hit' || ev.type === 'pulse_hit') {
        sound.playHit();
      } else if (ev.type === 'tagged' || ev.type === 'timeout') {
        if (this.gameState) {
          const myRole = this.gameState.players[this.localPlayerId].role;
          if (this.gameState.winner === myRole) sound.playWin();
          else sound.playLose();
        }
      }
    }
  }

  private updateHud(state: GameState): void {
    const me = state.players[this.localPlayerId];
    const skills = getSkillsForRole(me.role);

    // Timer
    if (this.hudTimerEl) {
      const secs = Math.ceil(state.timeRemaining);
      this.hudTimerEl.textContent = `${secs}s`;
      this.hudTimerEl.classList.toggle('urgent', state.phase === 'playing' && secs <= 10);
    }

    // Skill buttons cooldown
    this.skillBtnEls.forEach((btn, i) => {
      const cd = me.cooldowns[i];
      const maxCd = skills[i].cooldown;
      const fill = btn.querySelector('.skill-cd-fill') as HTMLElement;
      const text = btn.querySelector('.skill-cd-text') as HTMLElement;
      if (cd > 0.05) {
        btn.classList.remove('ready');
        btn.classList.add('cooling');
        fill.style.transform = `scaleY(${Math.min(1, cd / maxCd)})`;
        text.style.display = 'flex';
        text.textContent = cd >= 1 ? String(Math.ceil(cd)) : cd.toFixed(1);
      } else {
        btn.classList.add('ready');
        btn.classList.remove('cooling');
        fill.style.transform = 'scaleY(0)';
        text.style.display = 'none';
      }
    });

    // Active status buffs
    if (this.hudBuffBarEl) {
      const buffs: string[] = [];
      if (me.speedBoostTimer > 0) buffs.push(`⚡ 加速中 ${me.speedBoostTimer.toFixed(1)}s`);
      if (me.stealthTimer > 0) buffs.push(`💨 ステルス中 ${me.stealthTimer.toFixed(1)}s`);
      if (me.lungeTimer > 0) buffs.push(`⚔️ 突進中!`);
      if (me.slowTimer > 0) buffs.push(`🔥 スロウ ${me.slowTimer.toFixed(1)}s`);
      if (me.revealedTimer > 0) buffs.push(`📡 索敵されている ${me.revealedTimer.toFixed(1)}s`);
      this.hudBuffBarEl.innerHTML = buffs.map((b) => `<div class="buff-badge">${b}</div>`).join('');
    }

    // Countdown overlay
    if (this.countdownOverlayEl) {
      if (state.phase === 'countdown') {
        const n = Math.ceil(state.countdown);
        this.countdownOverlayEl.innerHTML = `<div class="countdown-num">${n > 0 ? n : 'GO!'}</div>`;
      } else {
        this.countdownOverlayEl.innerHTML = '';
      }
    }

    // Result overlay
    if (state.phase === 'ended' && !this.resultShown && this.resultOverlayEl) {
      this.resultShown = true;
      const didWin = state.winner === me.role;
      const reasonText =
        state.winReason === 'tagged'
          ? '鬼が逃げにタッチした！'
          : '逃げが制限時間いっぱい逃げ切った！';

      this.resultOverlayEl.style.display = 'flex';
      this.resultOverlayEl.innerHTML = `
        <div class="result-card">
          <h2 class="result-title ${didWin ? 'win' : 'lose'}">
            ${didWin ? '🏆 YOU WIN!' : '💀 YOU LOSE...'}
          </h2>
          <p class="result-sub">${reasonText}</p>
          <div class="result-actions">
            <button class="btn btn-primary" id="btn-rematch-swap">🔄 役割を交代して再戦</button>
            <button class="btn btn-cyan" id="btn-rematch-same">⚔️ 同じ役割でもう一度</button>
            <button class="btn btn-ghost" id="btn-back-home">🏠 ロビーへ戻る</button>
          </div>
        </div>
      `;

      document.getElementById('btn-rematch-swap')?.addEventListener('click', () => {
        this.requestRematch(true);
      });
      document.getElementById('btn-rematch-same')?.addEventListener('click', () => {
        this.requestRematch(false);
      });
      document.getElementById('btn-back-home')?.addEventListener('click', () => {
        this.leaveGameToHome(false);
      });
    }
  }

  private requestRematch(swapRoles: boolean): void {
    if (this.mode === 'cpu' && this.gameState) {
      const currentRole = this.gameState.players.p1.role;
      const nextRole: Role = swapRoles ? (currentRole === 'oni' ? 'runner' : 'oni') : currentRole;
      this.startCpuMatch(nextRole);
    } else if (this.mode === 'online-host') {
      if (swapRoles) {
        this.hostRole = this.hostRole === 'oni' ? 'runner' : 'oni';
      }
      this.startHostMatch();
    } else if (this.mode === 'online-guest') {
      this.peer.send({ type: 'rematch_request', swapRoles });
      this.showToast('再戦リクエストを送信しました！');
    }
  }
}

const appRoot = document.getElementById('app');
if (appRoot) {
  new OnitagApp(appRoot);
}
