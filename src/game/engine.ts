import {
  ARENA_OBSTACLES,
  COUNTDOWN_SECONDS,
  DEFAULT_MATCH_DURATION,
  ONI_BASE_SPEED,
  PLAYER_RADIUS,
  RUNNER_BASE_SPEED,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  getSkillsForRole,
} from './constants';
import type {
  GameEvent,
  GameState,
  InputState,
  Obstacle,
  PlayerState,
  Role,
  SkillSlot,
} from './types';

let nextEntityId = 1;

function createPlayer(id: 'p1' | 'p2', role: Role): PlayerState {
  const isOni = role === 'oni';
  return {
    id,
    role,
    x: isOni ? 110 : WORLD_WIDTH - 110,
    y: isOni ? WORLD_HEIGHT / 2 : WORLD_HEIGHT / 2,
    vx: 0,
    vy: 0,
    angle: isOni ? 0 : Math.PI,
    radius: PLAYER_RADIUS,
    speedBoostTimer: 0,
    stealthTimer: 0,
    lungeTimer: 0,
    slowTimer: 0,
    revealedTimer: 0,
    cooldowns: [0, 0, 0],
    trail: [],
  };
}

export function createInitialGameState(
  p1Role: Role,
  matchDuration: number = DEFAULT_MATCH_DURATION
): GameState {
  const p2Role: Role = p1Role === 'oni' ? 'runner' : 'oni';
  return {
    phase: 'countdown',
    countdown: COUNTDOWN_SECONDS,
    timeRemaining: matchDuration,
    matchDuration,
    winner: null,
    winReason: null,
    players: {
      p1: createPlayer('p1', p1Role),
      p2: createPlayer('p2', p2Role),
    },
    projectiles: [],
    smokes: [],
    decoys: [],
    pulses: [],
    tick: 0,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function resolveCircleObstacle(
  entity: { x: number; y: number; radius: number },
  obs: Obstacle
): boolean {
  const closestX = clamp(entity.x, obs.x, obs.x + obs.w);
  const closestY = clamp(entity.y, obs.y, obs.y + obs.h);
  const dx = entity.x - closestX;
  const dy = entity.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq < entity.radius * entity.radius) {
    const dist = Math.sqrt(distSq);
    if (dist > 0.0001) {
      const overlap = entity.radius - dist;
      entity.x += (dx / dist) * overlap;
      entity.y += (dy / dist) * overlap;
    } else {
      // Center is inside obstacle; push out along shortest axis
      const leftPen = entity.x - obs.x;
      const rightPen = obs.x + obs.w - entity.x;
      const topPen = entity.y - obs.y;
      const bottomPen = obs.y + obs.h - entity.y;
      const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
      if (minPen === leftPen) entity.x = obs.x - entity.radius;
      else if (minPen === rightPen) entity.x = obs.x + obs.w + entity.radius;
      else if (minPen === topPen) entity.y = obs.y - entity.radius;
      else entity.y = obs.y + obs.h + entity.radius;
    }
    return true;
  }
  return false;
}

function resolveWorldAndObstacles(entity: { x: number; y: number; radius: number }): boolean {
  let collided = false;
  if (entity.x < entity.radius) {
    entity.x = entity.radius;
    collided = true;
  } else if (entity.x > WORLD_WIDTH - entity.radius) {
    entity.x = WORLD_WIDTH - entity.radius;
    collided = true;
  }
  if (entity.y < entity.radius) {
    entity.y = entity.radius;
    collided = true;
  } else if (entity.y > WORLD_HEIGHT - entity.radius) {
    entity.y = WORLD_HEIGHT - entity.radius;
    collided = true;
  }

  for (const obs of ARENA_OBSTACLES) {
    if (resolveCircleObstacle(entity, obs)) {
      collided = true;
    }
  }
  return collided;
}

function pointHitsObstacle(x: number, y: number, r: number): boolean {
  if (x - r < 0 || x + r > WORLD_WIDTH || y - r < 0 || y + r > WORLD_HEIGHT) {
    return true;
  }
  for (const obs of ARENA_OBSTACLES) {
    const closestX = clamp(x, obs.x, obs.x + obs.w);
    const closestY = clamp(y, obs.y, obs.y + obs.h);
    const dx = x - closestX;
    const dy = y - closestY;
    if (dx * dx + dy * dy < r * r) {
      return true;
    }
  }
  return false;
}

function activateSkill(
  state: GameState,
  player: PlayerState,
  opponent: PlayerState,
  slot: SkillSlot,
  events: GameEvent[]
): void {
  if (player.cooldowns[slot] > 0) return;
  const skills = getSkillsForRole(player.role);
  const skill = skills[slot];
  player.cooldowns[slot] = skill.cooldown;

  events.push({
    type: 'skill',
    skillId: skill.id,
    x: player.x,
    y: player.y,
  });

  switch (skill.id) {
    case 'runner_dash': {
      player.speedBoostTimer = skill.duration;
      break;
    }
    case 'runner_smoke': {
      player.stealthTimer = skill.duration;
      state.smokes.push({
        id: nextEntityId++,
        x: player.x,
        y: player.y,
        radius: 95,
        life: 3.4,
        maxLife: 3.4,
      });
      break;
    }
    case 'runner_decoy': {
      // Spawn decoy running at an angled offset from the player's current facing
      const offsetAngle = player.angle + (Math.random() > 0.5 ? 0.95 : -0.95);
      const speed = RUNNER_BASE_SPEED * 1.12;
      state.decoys.push({
        id: nextEntityId++,
        ownerId: player.id,
        x: player.x,
        y: player.y,
        vx: Math.cos(offsetAngle) * speed,
        vy: Math.sin(offsetAngle) * speed,
        angle: offsetAngle,
        radius: player.radius,
        life: skill.duration,
        maxLife: skill.duration,
      });
      break;
    }
    case 'oni_fireball': {
      const speed = 560;
      state.projectiles.push({
        id: nextEntityId++,
        ownerId: player.id,
        x: player.x + Math.cos(player.angle) * (player.radius + 10),
        y: player.y + Math.sin(player.angle) * (player.radius + 10),
        vx: Math.cos(player.angle) * speed,
        vy: Math.sin(player.angle) * speed,
        radius: 11,
        life: 1.5,
        maxLife: 1.5,
      });
      break;
    }
    case 'oni_lunge': {
      player.lungeTimer = skill.duration;
      break;
    }
    case 'oni_pulse': {
      const maxRadius = 270;
      state.pulses.push({
        id: nextEntityId++,
        x: player.x,
        y: player.y,
        radius: 20,
        maxRadius,
        life: 0.55,
        maxLife: 0.55,
      });
      // Reveal runner globally & strip stealth
      opponent.stealthTimer = 0;
      opponent.revealedTimer = 3.5;

      // If runner is within shockwave radius, slow them
      const dist = Math.hypot(opponent.x - player.x, opponent.y - player.y);
      if (dist <= maxRadius + opponent.radius) {
        opponent.slowTimer = Math.max(opponent.slowTimer, 1.8);
        events.push({ type: 'pulse_hit', x: opponent.x, y: opponent.y });
      }
      break;
    }
  }
}

function updatePlayer(
  state: GameState,
  player: PlayerState,
  opponent: PlayerState,
  input: InputState,
  dt: number,
  events: GameEvent[]
): void {
  // Decrement timers
  player.speedBoostTimer = Math.max(0, player.speedBoostTimer - dt);
  player.stealthTimer = Math.max(0, player.stealthTimer - dt);
  player.lungeTimer = Math.max(0, player.lungeTimer - dt);
  player.slowTimer = Math.max(0, player.slowTimer - dt);
  player.revealedTimer = Math.max(0, player.revealedTimer - dt);
  for (let i = 0; i < 3; i++) {
    player.cooldowns[i] = Math.max(0, player.cooldowns[i] - dt);
  }

  // Trigger skill if pressed
  if (input.skillPressed !== null) {
    activateSkill(state, player, opponent, input.skillPressed, events);
  }

  // Normalize movement vector
  let mx = input.dx;
  let my = input.dy;
  const mag = Math.hypot(mx, my);
  if (mag > 1) {
    mx /= mag;
    my /= mag;
  }

  // Compute movement speed
  let speed = player.role === 'oni' ? ONI_BASE_SPEED : RUNNER_BASE_SPEED;
  if (player.speedBoostTimer > 0) speed *= 1.65;
  if (player.slowTimer > 0) speed *= 0.52;

  if (player.lungeTimer > 0) {
    // High-speed lunge in facing direction (slightly steerable)
    if (mag > 0.15) {
      const targetAngle = Math.atan2(my, mx);
      let diff = targetAngle - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.angle += diff * Math.min(1, dt * 4);
    }
    const lungeSpeed = ONI_BASE_SPEED * 2.35;
    player.vx = Math.cos(player.angle) * lungeSpeed;
    player.vy = Math.sin(player.angle) * lungeSpeed;
  } else {
    player.vx = mx * speed;
    player.vy = my * speed;
    if (mag > 0.1) {
      player.angle = Math.atan2(my, mx);
    }
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;
  resolveWorldAndObstacles(player);

  // Trail update (when dashing or lunging)
  for (let i = player.trail.length - 1; i >= 0; i--) {
    player.trail[i].alpha -= dt * 3.5;
    if (player.trail[i].alpha <= 0) {
      player.trail.splice(i, 1);
    }
  }
  if ((player.speedBoostTimer > 0 || player.lungeTimer > 0) && state.tick % 2 === 0) {
    player.trail.push({ x: player.x, y: player.y, alpha: 0.75 });
    if (player.trail.length > 10) player.trail.shift();
  }
}

export function stepGameState(
  state: GameState,
  p1Input: InputState,
  p2Input: InputState,
  dt: number
): GameEvent[] {
  const events: GameEvent[] = [];
  if (state.phase === 'ended' || state.phase === 'lobby') {
    return events;
  }

  state.tick += 1;

  if (state.phase === 'countdown') {
    const prevCeil = Math.ceil(state.countdown);
    state.countdown -= dt;
    const nextCeil = Math.ceil(state.countdown);
    if (nextCeil !== prevCeil && nextCeil > 0) {
      events.push({ type: 'countdown', value: nextCeil });
    }
    if (state.countdown <= 0) {
      state.countdown = 0;
      state.phase = 'playing';
      events.push({ type: 'start' });
    }
    return events;
  }

  // Playing phase
  state.timeRemaining = Math.max(0, state.timeRemaining - dt);

  updatePlayer(state, state.players.p1, state.players.p2, p1Input, dt, events);
  updatePlayer(state, state.players.p2, state.players.p1, p2Input, dt, events);

  const oni = state.players.p1.role === 'oni' ? state.players.p1 : state.players.p2;
  const runner = state.players.p1.role === 'runner' ? state.players.p1 : state.players.p2;

  // Update projectiles
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const proj = state.projectiles[i];
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    proj.life -= dt;

    if (proj.life <= 0 || pointHitsObstacle(proj.x, proj.y, proj.radius)) {
      state.projectiles.splice(i, 1);
      continue;
    }

    // Check hit on runner
    const distRunner = Math.hypot(proj.x - runner.x, proj.y - runner.y);
    if (distRunner <= proj.radius + runner.radius) {
      runner.slowTimer = Math.max(runner.slowTimer, 2.2);
      runner.stealthTimer = 0;
      runner.revealedTimer = Math.max(runner.revealedTimer, 3.0);
      events.push({ type: 'hit', x: runner.x, y: runner.y });
      state.projectiles.splice(i, 1);
      continue;
    }

    // Check hit on decoy (decoy can soak fireball!)
    let hitDecoy = false;
    for (let j = state.decoys.length - 1; j >= 0; j--) {
      const dec = state.decoys[j];
      if (Math.hypot(proj.x - dec.x, proj.y - dec.y) <= proj.radius + dec.radius) {
        state.decoys.splice(j, 1);
        events.push({ type: 'hit', x: dec.x, y: dec.y });
        hitDecoy = true;
        break;
      }
    }
    if (hitDecoy) {
      state.projectiles.splice(i, 1);
    }
  }

  // Update smokes
  for (let i = state.smokes.length - 1; i >= 0; i--) {
    state.smokes[i].life -= dt;
    if (state.smokes[i].life <= 0) {
      state.smokes.splice(i, 1);
    }
  }

  // Update decoys
  for (let i = state.decoys.length - 1; i >= 0; i--) {
    const dec = state.decoys[i];
    const prevX = dec.x;
    const prevY = dec.y;
    dec.x += dec.vx * dt;
    dec.y += dec.vy * dt;
    const hitWall = resolveWorldAndObstacles(dec);
    if (hitWall) {
      // Bounce cleanly away from wall
      if (Math.abs(dec.x - prevX) < Math.abs(dec.vx * dt) * 0.5) dec.vx = -dec.vx;
      if (Math.abs(dec.y - prevY) < Math.abs(dec.vy * dt) * 0.5) dec.vy = -dec.vy;
      dec.angle = Math.atan2(dec.vy, dec.vx);
    }
    dec.life -= dt;
    if (dec.life <= 0) {
      state.decoys.splice(i, 1);
    }
  }

  // Update pulse waves
  for (let i = state.pulses.length - 1; i >= 0; i--) {
    const pulse = state.pulses[i];
    pulse.life -= dt;
    const progress = 1 - pulse.life / pulse.maxLife;
    pulse.radius = 20 + (pulse.maxRadius - 20) * progress;
    if (pulse.life <= 0) {
      state.pulses.splice(i, 1);
    }
  }

  // Check Tag collision (Oni catches Runner)
  const tagDist = Math.hypot(oni.x - runner.x, oni.y - runner.y);
  if (tagDist <= oni.radius + runner.radius - 2) {
    state.phase = 'ended';
    state.winner = 'oni';
    state.winReason = 'tagged';
    events.push({ type: 'tagged', x: runner.x, y: runner.y });
    return events;
  }

  // Check Timeout (Runner survives)
  if (state.timeRemaining <= 0) {
    state.phase = 'ended';
    state.winner = 'runner';
    state.winReason = 'survived';
    events.push({ type: 'timeout' });
    return events;
  }

  return events;
}

// Smart CPU AI for solo practice mode
export function computeCpuInput(state: GameState, cpuId: 'p1' | 'p2'): InputState {
  const me = state.players[cpuId];
  const opp = state.players[cpuId === 'p1' ? 'p2' : 'p1'];

  if (state.phase !== 'playing') {
    return { dx: 0, dy: 0, skillPressed: null };
  }

  let targetX = opp.x;
  let targetY = opp.y;
  let skillPressed: SkillSlot | null = null;

  // If CPU is Oni and runner is stealthed, sometimes chase decoy or wander
  if (me.role === 'oni' && opp.stealthTimer > 0 && opp.revealedTimer <= 0) {
    if (state.decoys.length > 0) {
      targetX = state.decoys[0].x;
      targetY = state.decoys[0].y;
    } else if (me.cooldowns[2] <= 0) {
      skillPressed = 2; // Use radar pulse to reveal!
    }
  }

  const dxToOpp = targetX - me.x;
  const dyToOpp = targetY - me.y;
  const dist = Math.hypot(dxToOpp, dyToOpp) || 1;

  let desiredX = 0;
  let desiredY = 0;

  if (me.role === 'oni') {
    desiredX = dxToOpp / dist;
    desiredY = dyToOpp / dist;

    // Use Fireball when aligned and mid-range
    if (me.cooldowns[0] <= 0 && dist > 130 && dist < 440 && opp.stealthTimer <= 0) {
      skillPressed = 0;
    } else if (me.cooldowns[1] <= 0 && dist > 90 && dist < 240) {
      skillPressed = 1; // Lunge!
    } else if (me.cooldowns[2] <= 0 && dist < 230) {
      skillPressed = 2; // Shockwave!
    }
  } else {
    // Runner: flee away from Oni, biased toward center if near walls
    desiredX = -dxToOpp / dist;
    desiredY = -dyToOpp / dist;

    const margin = 150;
    if (me.x < margin) desiredX += 0.9;
    if (me.x > WORLD_WIDTH - margin) desiredX -= 0.9;
    if (me.y < margin) desiredY += 0.9;
    if (me.y > WORLD_HEIGHT - margin) desiredY -= 0.9;

    // Slight orbital weave so runner doesn't get cornered
    const orbit = Math.sin(state.tick * 0.03) * 0.45;
    const tx = desiredX;
    desiredX = tx - desiredY * orbit;
    desiredY = desiredY + tx * orbit;

    if (dist < 220) {
      if (me.cooldowns[0] <= 0) skillPressed = 0; // Speed boost
      else if (me.cooldowns[1] <= 0 && dist < 170) skillPressed = 1; // Smoke stealth
      else if (me.cooldowns[2] <= 0 && dist < 240) skillPressed = 2; // Decoy
    }
  }

  // Simple obstacle avoidance whiskers
  const lookAhead = 46;
  const norm = Math.hypot(desiredX, desiredY) || 1;
  desiredX /= norm;
  desiredY /= norm;

  if (pointHitsObstacle(me.x + desiredX * lookAhead, me.y + desiredY * lookAhead, me.radius * 0.9)) {
    // Try rotating left or right
    const leftX = -desiredY;
    const leftY = desiredX;
    if (!pointHitsObstacle(me.x + leftX * lookAhead, me.y + leftY * lookAhead, me.radius * 0.9)) {
      desiredX = leftX;
      desiredY = leftY;
    } else {
      desiredX = desiredY;
      desiredY = -desiredX;
    }
  }

  return { dx: desiredX, dy: desiredY, skillPressed };
}
