export type Role = 'oni' | 'runner';

export type GameMode = 'online-host' | 'online-guest' | 'cpu';

export type GamePhase = 'lobby' | 'countdown' | 'playing' | 'ended';

export type SkillSlot = 0 | 1 | 2;

export type SkillId =
  | 'runner_dash'
  | 'runner_smoke'
  | 'runner_decoy'
  | 'oni_fireball'
  | 'oni_lunge'
  | 'oni_pulse';

export interface SkillDefinition {
  id: SkillId;
  role: Role;
  slot: SkillSlot;
  name: string;
  shortName: string;
  description: string;
  cooldown: number; // seconds
  duration: number; // seconds (0 if instant)
  color: string;
  icon: string;
  keyHint: string;
}

export interface Obstacle {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'wall' | 'pillar' | 'bush';
}

export interface PlayerState {
  id: 'p1' | 'p2';
  role: Role;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  // Timers (seconds remaining)
  speedBoostTimer: number; // runner dash
  stealthTimer: number; // runner smoke stealth
  lungeTimer: number; // oni lunge dash
  slowTimer: number; // hit by fireball or pulse
  revealedTimer: number; // revealed by oni pulse or fireball
  cooldowns: [number, number, number];
  trail: Array<{ x: number; y: number; alpha: number }>;
}

export interface Projectile {
  id: number;
  ownerId: 'p1' | 'p2';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
}

export interface SmokeCloud {
  id: number;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
}

export interface DecoyEntity {
  id: number;
  ownerId: 'p1' | 'p2';
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  life: number;
  maxLife: number;
}

export interface PulseWave {
  id: number;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
}

export interface GameEvent {
  type:
    | 'skill'
    | 'hit'
    | 'pulse_hit'
    | 'tagged'
    | 'countdown'
    | 'start'
    | 'timeout';
  skillId?: SkillId;
  x?: number;
  y?: number;
  value?: number;
}

export interface GameState {
  phase: GamePhase;
  countdown: number;
  timeRemaining: number;
  matchDuration: number;
  winner: Role | null;
  winReason: 'tagged' | 'survived' | null;
  players: {
    p1: PlayerState;
    p2: PlayerState;
  };
  projectiles: Projectile[];
  smokes: SmokeCloud[];
  decoys: DecoyEntity[];
  pulses: PulseWave[];
  tick: number;
}

export interface InputState {
  dx: number; // -1..1
  dy: number; // -1..1
  skillPressed: SkillSlot | null;
}

// Network message protocol between Host (p1) and Guest (p2)
export type NetMessage =
  | {
      type: 'lobby_state';
      hostRole: Role;
      matchDuration: number;
      hostName: string;
      guestReady: boolean;
    }
  | {
      type: 'guest_hello';
      guestName: string;
    }
  | {
      type: 'guest_ready';
      ready: boolean;
    }
  | {
      type: 'guest_input';
      dx: number;
      dy: number;
      skillPressed: SkillSlot | null;
      seq: number;
    }
  | {
      type: 'game_snapshot';
      state: GameState;
      events: GameEvent[];
    }
  | {
      type: 'rematch_request';
      swapRoles: boolean;
    };
