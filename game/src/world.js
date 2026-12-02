// The game world: one plain state object, a reset, and a step function.
// `step` is pure in the only sense that matters for a fair arcade game:
// given the same seed and the same inputs it always plays the same way,
// because every random choice comes from the world's own seeded generator
// and the clock only arrives as the `dt` the caller passes in.
//
// Rules, in one place: steer the skiff, collect cores to fill the wave's
// quota, dodge rocks, mines and hunter drones. A dash is invulnerable and
// shatters what it touches, but it has a cooldown, so it is a commitment.
// Cores collected quickly chain a combo multiplier; a hit breaks the chain
// and costs a hull heart. Three hearts, then the run is over.
import { FIELD, SHIP, SCORING, LIVES, CORE_RADIUS, ROCK_MIN_RADIUS, ROCK_MAX_RADIUS, waveSpec } from './config.js';
import { makeRng, range, rangeInt, angle } from './random.js';

export const EVENT_OVER = 1;
export const EVENT_WAVE = 2;
export const KIND_ROCK = 'rock';
export const KIND_MINE = 'mine';
export const KIND_DRONE = 'drone';
export const KIND_CORE = 'core';

function makeRock(rng, wave, edge) {
  const radius = range(rng, ROCK_MIN_RADIUS, ROCK_MAX_RADIUS);
  const speed = range(rng, 0.7, 1.3) * waveSpec(wave).rockSpeed;
  const a = angle(rng);
  let x;
  let y;
  if (edge === 'top') {
    x = range(rng, 0, FIELD.width);
    y = -radius - 4;
  } else if (edge === 'left') {
    x = -radius - 4;
    y = range(rng, 0, FIELD.height);
  } else if (edge === 'right') {
    x = FIELD.width + radius + 4;
    y = range(rng, 0, FIELD.height);
  } else {
    x = range(rng, 0, FIELD.width);
    y = FIELD.height + radius + 4;
  }
  // Drift mostly downward-ish with a sideways wander, so the field reads
  // as a current the player swims against, not random static.
  const vx = Math.cos(a) * speed * 0.35;
  const vy = Math.abs(Math.sin(a)) * speed * 0.7 + speed * 0.3;
  const vertices = [];
  const points = rangeInt(rng, 7, 10);
  for (let i = 0; i < points; i += 1) {
    vertices.push(range(rng, 0.72, 1.18));
  }
  return {
    kind: KIND_ROCK,
    x, y, vx, vy,
    radius,
    spin: range(rng, -1.4, 1.4),
    rotation: range(rng, 0, Math.PI * 2),
    vertices,
    grazed: false,
    active: true,
  };
}

function makeCore(rng) {
  return {
    kind: KIND_CORE,
    x: range(rng, 40, FIELD.width - 40),
    y: range(rng, 60, FIELD.height - 40),
    radius: CORE_RADIUS,
    phase: range(rng, 0, Math.PI * 2),
    pulse: range(rng, 0.8, 1.4),
    active: true,
  };
}

function makeMine(rng) {
  return {
    kind: KIND_MINE,
    x: range(rng, 50, FIELD.width - 50),
    y: range(rng, 70, FIELD.height - 50),
    vx: range(rng, -22, 22),
    vy: range(rng, -18, 18),
    radius: 13,
    phase: range(rng, 0, Math.PI * 2),
    active: true,
  };
}

function makeDrone(rng, wave) {
  const edge = ['top', 'left', 'right'][rangeInt(rng, 0, 2)];
  let x;
  let y;
  if (edge === 'top') {
    x = range(rng, 0, FIELD.width);
    y = -20;
  } else if (edge === 'left') {
    x = -20;
    y = range(rng, 0, FIELD.height);
  } else {
    x = FIELD.width + 20;
    y = range(rng, 0, FIELD.height);
  }
  return {
    kind: KIND_DRONE,
    x, y, vx: 0, vy: 0,
    radius: 15,
    speed: waveSpec(wave).droneSpeed,
    phase: range(rng, 0, Math.PI * 2),
    active: true,
  };
}

function burst(world, x, y, color, count, speed) {
  for (let i = 0; i < count; i += 1) {
    const a = world.rng() * Math.PI * 2;
    const v = range(world.rng, speed * 0.3, speed);
    world.particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: range(world.rng, 0.3, 0.7),
      maxLife: 0.7,
      size: range(world.rng, 2, 5),
      color,
    });
  }
}

function floatText(world, x, y, text, color) {
  world.texts.push({ x, y, text, color, life: 1.1, maxLife: 1.1 });
}

function addScore(world, points, x, y, label) {
  world.score += points;
  floatText(world, x, y, `${label} +${points}`, '#ffe08a');
}

/** A fresh world for `seed`. Nothing here reads the clock or the network. */
export function createWorld(seed) {
  const world = {
    seed,
    rng: makeRng(seed),
    ship: { x: FIELD.width / 2, y: FIELD.height - 90, vx: 0, vy: 0, angle: -Math.PI / 2, dashTime: 0, dashCooldown: 0, invulnerable: 0 },
    rocks: [],
    mines: [],
    drones: [],
    cores: [],
    particles: [],
    texts: [],
    score: 0,
    combo: 0,
    comboTimer: 0,
    lives: LIVES,
    wave: 1,
    coresCollected: 0,
    coresNeeded: waveSpec(1).coresNeeded,
    time: 0,
    over: false,
    shake: 0,
    banner: 0,
    bannerText: '',
    best: 0,
  };
  reset(world);
  return world;
}

/** Restart the run in place, keeping the seed so a staged scene replays. */
export function reset(world) {
  world.rng = makeRng(world.seed);
  world.ship.x = FIELD.width / 2;
  world.ship.y = FIELD.height - 90;
  world.ship.vx = 0;
  world.ship.vy = 0;
  world.ship.angle = -Math.PI / 2;
  world.ship.dashTime = 0;
  world.ship.dashCooldown = 0;
  world.ship.invulnerable = 0;
  world.rocks = [];
  world.mines = [];
  world.drones = [];
  world.cores = [];
  world.particles = [];
  world.texts = [];
  world.score = 0;
  world.combo = 0;
  world.comboTimer = 0;
  world.lives = LIVES;
  world.wave = 1;
  world.coresCollected = 0;
  world.coresNeeded = waveSpec(1).coresNeeded;
  world.time = 0;
  world.over = false;
  world.shake = 0;
  world.banner = 0;
  world.bannerText = '';
  const spec = waveSpec(1);
  for (let i = 0; i < spec.rocks; i += 1) {
    const rock = makeRock(world.rng, 1, 'top');
    rock.y = range(world.rng, -40, FIELD.height * 0.5);
    world.rocks.push(rock);
  }
  for (let i = 0; i < 4; i += 1) world.cores.push(makeCore(world.rng));
}

function spawnWave(world) {
  const spec = waveSpec(world.wave);
  world.coresNeeded = spec.coresNeeded;
  world.coresCollected = 0;
  // Top the field up to this wave's numbers rather than piling a whole
  // fresh wave on top of the last one: the pressure climbs, but the
  // field stays readable and the frame rate stays up.
  const liveRocks = world.rocks.filter((r) => r.active).length;
  for (let i = liveRocks; i < spec.rocks; i += 1) {
    world.rocks.push(makeRock(world.rng, world.wave, ['top', 'left', 'right'][rangeInt(world.rng, 0, 2)]));
  }
  const liveMines = world.mines.filter((m) => m.active).length;
  for (let i = liveMines; i < spec.mines; i += 1) world.mines.push(makeMine(world.rng));
  const liveDrones = world.drones.filter((d) => d.active).length;
  for (let i = liveDrones; i < spec.drones; i += 1) world.drones.push(makeDrone(world.rng, world.wave));
  while (world.cores.length < 4) world.cores.push(makeCore(world.rng));
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function hitShip(world, x, y, label) {
  const ship = world.ship;
  if (ship.invulnerable > 0 || ship.dashTime > 0 || world.over) return false;
  ship.invulnerable = SHIP.invulnerableSeconds;
  world.lives -= 1;
  world.combo = 0;
  world.comboTimer = 0;
  world.shake = 14;
  burst(world, x, y, '#ff5d5d', 26, 260);
  burst(world, ship.x, ship.y, '#ffb347', 14, 180);
  floatText(world, ship.x, ship.y - 30, label, '#ff8a8a');
  if (world.lives <= 0) {
    world.over = true;
    burst(world, ship.x, ship.y, '#7df9ff', 40, 320);
    return true;
  }
  return false;
}

function shatter(world, target, points, label) {
  target.active = false;
  burst(world, target.x, target.y, '#ffb347', 18, 240);
  burst(world, target.x, target.y, '#fff3c4', 8, 140);
  addScore(world, points, target.x, target.y, label);
  world.shake = Math.max(world.shake, 5);
}

/**
 * Advance the world one step. `steer` is {x, y} in -1..1 (keys, or toward
 * the pointer), `dash` spends a queued dash. Returns a bitmask of events:
 * EVENT_OVER when the run just ended, EVENT_WAVE when a wave was cleared.
 * Sounds are reported back as names on the returned events object instead;
 * see the `sounds` array the caller drains.
 */
export function step(world, steer, dash, dt, sounds) {
  if (world.over) return 0;
  const ship = world.ship;
  world.time += dt;
  let events = 0;

  if (world.banner > 0) world.banner -= dt;
  if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 30);
  if (world.comboTimer > 0) {
    world.comboTimer -= dt;
    if (world.comboTimer <= 0) world.combo = 0;
  }
  if (ship.invulnerable > 0) ship.invulnerable -= dt;
  if (ship.dashCooldown > 0) ship.dashCooldown -= dt;

  // --- steering: keys, or the pointer when the mouse is held down. ---
  let sx = steer.x;
  let sy = steer.y;
  if (steer.pointerActive) {
    const dx = steer.pointerX - ship.x;
    const dy = steer.pointerY - ship.y;
    const d = Math.hypot(dx, dy);
    if (d > 12) {
      sx = dx / d;
      sy = dy / d;
    } else {
      sx = 0;
      sy = 0;
    }
  }
  const dashing = ship.dashTime > 0;
  if (dash && ship.dashCooldown <= 0 && !dashing) {
    ship.dashTime = SHIP.dashSeconds;
    ship.dashCooldown = SHIP.dashCooldownSeconds;
    sounds.push('dash');
  }
  if (ship.dashTime > 0) {
    ship.dashTime -= dt;
    const dirX = sx !== 0 || sy !== 0 ? sx : Math.cos(ship.angle);
    const dirY = sx !== 0 || sy !== 0 ? sy : Math.sin(ship.angle);
    const len = Math.hypot(dirX, dirY) || 1;
    ship.vx = (dirX / len) * SHIP.dashSpeed;
    ship.vy = (dirY / len) * SHIP.dashSpeed;
  } else {
    ship.vx += sx * SHIP.accel * dt;
    ship.vy += sy * SHIP.accel * dt;
    const drag = Math.max(0, 1 - SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  ship.x = Math.min(FIELD.width - SHIP.radius, Math.max(SHIP.radius, ship.x));
  // Keep the skiff below the HUD strip, so it never hides the score.
  ship.y = Math.min(FIELD.height - SHIP.radius, Math.max(64, ship.y));
  if (Math.hypot(ship.vx, ship.vy) > 30) {
    ship.angle = Math.atan2(ship.vy, ship.vx);
  }
  // Engine sparkle while moving fast.
  if (Math.hypot(ship.vx, ship.vy) > 200 && world.rng() < 0.5) {
    world.particles.push({
      x: ship.x - Math.cos(ship.angle) * 16,
      y: ship.y - Math.sin(ship.angle) * 16,
      vx: -Math.cos(ship.angle) * 60 + range(world.rng, -20, 20),
      vy: -Math.sin(ship.angle) * 60 + range(world.rng, -20, 20),
      life: 0.3, maxLife: 0.3, size: 2.5, color: '#7df9ff',
    });
  }

  // --- rocks drift and wrap back in at the top when they leave. ---
  const spec = waveSpec(world.wave);
  for (const rock of world.rocks) {
    if (!rock.active) continue;
    rock.x += rock.vx * dt;
    rock.y += rock.vy * dt;
    rock.rotation += rock.spin * dt;
    if (rock.y - rock.radius > FIELD.height + 8 || rock.x < -80 || rock.x > FIELD.width + 80) {
      const fresh = makeRock(world.rng, world.wave, 'top');
      Object.assign(rock, fresh, { grazed: false, active: true });
    }
  }
  // Keep the field stocked: a shattered rock is replaced, so the pressure
  // never lets up as the waves climb.
  const liveRocks = world.rocks.filter((r) => r.active).length;
  for (let i = liveRocks; i < spec.rocks; i += 1) {
    world.rocks.push(makeRock(world.rng, world.wave, 'top'));
  }

  // --- mines drift slowly and pulse; drones hunt the ship. ---
  for (const mine of world.mines) {
    if (!mine.active) continue;
    mine.phase += dt * 3;
    mine.x += mine.vx * dt;
    mine.y += mine.vy * dt;
    if (mine.x < 20 || mine.x > FIELD.width - 20) mine.vx *= -1;
    if (mine.y < 50 || mine.y > FIELD.height - 20) mine.vy *= -1;
  }
  for (const drone of world.drones) {
    if (!drone.active) continue;
    drone.phase += dt * 4;
    const dx = ship.x - drone.x;
    const dy = ship.y - drone.y;
    const d = Math.hypot(dx, dy) || 1;
    drone.vx += (dx / d) * drone.speed * 2.2 * dt;
    drone.vy += (dy / d) * drone.speed * 2.2 * dt;
    const ds = Math.hypot(drone.vx, drone.vy);
    if (ds > drone.speed) {
      drone.vx = (drone.vx / ds) * drone.speed;
      drone.vy = (drone.vy / ds) * drone.speed;
    }
    drone.x += drone.vx * dt;
    drone.y += drone.vy * dt;
  }

  // --- cores bob; keep at least four on the field. ---
  for (const core of world.cores) {
    if (!core.active) continue;
    core.phase += dt * core.pulse;
  }
  const liveCores = world.cores.filter((c) => c.active).length;
  for (let i = liveCores; i < 4; i += 1) world.cores.push(makeCore(world.rng));

  // --- collisions. ---
  const nowDashing = ship.dashTime > 0;
  for (const core of world.cores) {
    if (!core.active) continue;
    if (distance(ship.x, ship.y, core.x, core.y) < SHIP.radius + core.radius + 4) {
      core.active = false;
      world.combo = Math.min(world.combo + 1, SCORING.maxCombo);
      world.comboTimer = SCORING.comboWindowSeconds;
      const points = SCORING.core * world.combo;
      addScore(world, points, core.x, core.y, world.combo > 1 ? `CORE x${world.combo}` : 'CORE');
      burst(world, core.x, core.y, '#ffd166', 10, 140);
      sounds.push('pickup');
      world.coresCollected += 1;
    }
  }
  for (const rock of world.rocks) {
    if (!rock.active) continue;
    const d = distance(ship.x, ship.y, rock.x, rock.y);
    if (nowDashing && d < SHIP.radius + rock.radius + 6) {
      shatter(world, rock, SCORING.shatterRock, 'SHATTER');
      sounds.push('shatter');
      continue;
    }
    if (d < SHIP.radius + rock.radius) {
      if (hitShip(world, rock.x, rock.y, 'HULL HIT')) {
        sounds.push('over');
        events |= EVENT_OVER;
      } else {
        sounds.push('hit');
      }
      rock.active = false;
    } else if (!rock.grazed && d < SHIP.radius + rock.radius + 26) {
      rock.grazed = true;
      addScore(world, SCORING.graze, ship.x, ship.y - 24, 'GRAZE');
      sounds.push('graze');
    }
  }
  for (const mine of world.mines) {
    if (!mine.active) continue;
    const d = distance(ship.x, ship.y, mine.x, mine.y);
    if (nowDashing && d < SHIP.radius + mine.radius + 6) {
      shatter(world, mine, SCORING.shatterMine, 'SHATTER');
      sounds.push('shatter');
      continue;
    }
    if (d < SHIP.radius + mine.radius) {
      if (hitShip(world, mine.x, mine.y, 'MINE HIT')) {
        sounds.push('over');
        events |= EVENT_OVER;
      } else {
        sounds.push('hit');
      }
      mine.active = false;
    }
  }
  for (const drone of world.drones) {
    if (!drone.active) continue;
    const d = distance(ship.x, ship.y, drone.x, drone.y);
    if (nowDashing && d < SHIP.radius + drone.radius + 6) {
      shatter(world, drone, SCORING.shatterDrone, 'SHATTER');
      sounds.push('shatter');
      continue;
    }
    if (d < SHIP.radius + drone.radius) {
      if (hitShip(world, drone.x, drone.y, 'DRONE HIT')) {
        sounds.push('over');
        events |= EVENT_OVER;
      } else {
        sounds.push('hit');
      }
      drone.active = false;
    }
  }

  // --- wave cleared: bonus, banner, next wave. ---
  if (!world.over && world.coresCollected >= world.coresNeeded) {
    const bonus = SCORING.waveBonus + world.wave * 25;
    world.score += bonus;
    world.wave += 1;
    world.banner = 2.2;
    world.bannerText = `WAVE ${world.wave} — BONUS +${bonus}`;
    floatText(world, FIELD.width / 2, FIELD.height / 2 - 40, `WAVE BONUS +${bonus}`, '#7df9ff');
    sounds.push('wave');
    events |= EVENT_WAVE;
    spawnWave(world);
  }

  // --- particles and floating text age out. ---
  for (const p of world.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  world.particles = world.particles.filter((p) => p.life > 0);
  for (const t of world.texts) {
    t.y -= 28 * dt;
    t.life -= dt;
  }
  world.texts = world.texts.filter((t) => t.life > 0);

  if (world.over) {
    world.best = Math.max(world.best, world.score);
  }
  return events;
}
