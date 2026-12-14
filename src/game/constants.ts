import type { Obstacle, Role, SkillDefinition } from './types';

export const WORLD_WIDTH = 1360;
export const WORLD_HEIGHT = 900;

export const PLAYER_RADIUS = 20;
export const RUNNER_BASE_SPEED = 245;
export const ONI_BASE_SPEED = 262;

export const DEFAULT_MATCH_DURATION = 60; // seconds
export const COUNTDOWN_SECONDS = 3;

export const RUNNER_SKILLS: [SkillDefinition, SkillDefinition, SkillDefinition] = [
  {
    id: 'runner_dash',
    role: 'runner',
    slot: 0,
    name: 'スピードブースト',
    shortName: '加速',
    description: '3秒間、移動速度が大幅にアップ！',
    cooldown: 8,
    duration: 3.0,
    color: '#00e5ff',
    icon: '⚡',
    keyHint: '1',
  },
  {
    id: 'runner_smoke',
    role: 'runner',
    slot: 1,
    name: 'スモークステルス',
    shortName: '煙幕',
    description: '煙幕を張り2.8秒間、鬼からほぼ見えなくなる',
    cooldown: 12,
    duration: 2.8,
    color: '#a855f7',
    icon: '💨',
    keyHint: '2',
  },
  {
    id: 'runner_decoy',
    role: 'runner',
    slot: 2,
    name: 'デコイ分身',
    shortName: '分身',
    description: '別方向へ走る偽物の分身を4秒間出現させる',
    cooldown: 11,
    duration: 4.0,
    color: '#22c55e',
    icon: '🌀',
    keyHint: '3',
  },
];

export const ONI_SKILLS: [SkillDefinition, SkillDefinition, SkillDefinition] = [
  {
    id: 'oni_fireball',
    role: 'oni',
    slot: 0,
    name: '鬼火ショット',
    shortName: '鬼火',
    description: '飛び道具を発射！命中すると2.2秒間スロウ＆可視化',
    cooldown: 4.5,
    duration: 0,
    color: '#ff4d6d',
    icon: '🔥',
    keyHint: '1',
  },
  {
    id: 'oni_lunge',
    role: 'oni',
    slot: 1,
    name: 'シャドウダッシュ',
    shortName: '突進',
    description: '向いている方向へ超高速で突進する！',
    cooldown: 7.5,
    duration: 0.55,
    color: '#ff9e00',
    icon: '⚔️',
    keyHint: '2',
  },
  {
    id: 'oni_pulse',
    role: 'oni',
    slot: 2,
    name: '索敵ショック波',
    shortName: '索敵',
    description: '周囲をスロウにし、ステルスを看破して居場所を探知',
    cooldown: 11,
    duration: 3.0,
    color: '#f43f5e',
    icon: '📡',
    keyHint: '3',
  },
];

export function getSkillsForRole(role: Role): [SkillDefinition, SkillDefinition, SkillDefinition] {
  return role === 'oni' ? ONI_SKILLS : RUNNER_SKILLS;
}

// Balanced symmetrical arena with sightline blockers, looping lanes, and corner juke spots
export const ARENA_OBSTACLES: Obstacle[] = [
  // Center cross-like split pillars (with gaps to weave through)
  { x: 640, y: 380, w: 80, h: 140, kind: 'pillar' },
  { x: 520, y: 425, w: 90, h: 50, kind: 'wall' },
  { x: 750, y: 425, w: 90, h: 50, kind: 'wall' },

  // Top-left quadrant
  { x: 180, y: 150, w: 170, h: 42, kind: 'wall' },
  { x: 180, y: 192, w: 42, h: 110, kind: 'wall' },
  { x: 430, y: 180, w: 68, h: 68, kind: 'bush' },

  // Top-right quadrant
  { x: 1010, y: 150, w: 170, h: 42, kind: 'wall' },
  { x: 1138, y: 192, w: 42, h: 110, kind: 'wall' },
  { x: 862, y: 180, w: 68, h: 68, kind: 'bush' },

  // Bottom-left quadrant
  { x: 180, y: 708, w: 170, h: 42, kind: 'wall' },
  { x: 180, y: 598, w: 42, h: 110, kind: 'wall' },
  { x: 430, y: 652, w: 68, h: 68, kind: 'bush' },

  // Bottom-right quadrant
  { x: 1010, y: 708, w: 170, h: 42, kind: 'wall' },
  { x: 1138, y: 598, w: 42, h: 110, kind: 'wall' },
  { x: 862, y: 652, w: 68, h: 68, kind: 'bush' },

  // Side mid barriers
  { x: 260, y: 405, w: 50, h: 90, kind: 'pillar' },
  { x: 1050, y: 405, w: 50, h: 90, kind: 'pillar' },

  // Top / Bottom mid blockers
  { x: 625, y: 130, w: 110, h: 40, kind: 'wall' },
  { x: 625, y: 730, w: 110, h: 40, kind: 'wall' },
];
