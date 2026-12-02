// The screenshot scenes behind ?shot=play|swarm|end (anything else is the
// title scene). Each one plays the real rules forward from a fresh world
// for a fixed number of steps, steered by a simple autopilot, so the frame
// is what a short game really looks like — and the same seed always gives
// the same frame. The autopilot chases the nearest core, steers away from
// the nearest rock, and dashes when a rock is dead ahead and close: the
// play scene's pilot looks well ahead and survives; the end scene's looks
// only a moment ahead, so it is caught out once the field speeds up, as a
// hurried player is.
import { FIELD, STEP_SECONDS } from './config.js';
import { EVENT_OVER, KIND_ROCK, reset, step } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const TITLE_SECONDS = 4;
const PLAY_SECONDS = 24;
const SWARM_SECONDS = 46;
const END_LIMIT_SECONDS = 600;
const HORIZON_PLAY = 0.8;
const HORIZON_END = 0.22;
const SAMPLE = 1 / 30;
const MARGIN = 12;

/** Seconds until steering `direction` runs the ship into a rock; Infinity when it never does. */
function timeToHit(state, direction, horizon) {
  const ship = state.ship;
  for (let t = SAMPLE; t <= horizon; t += SAMPLE) {
    const x = Math.min(FIELD.width - 14, Math.max(14, ship.x + direction[0] * 320 * t));
    const y = Math.min(FIELD.height - 14, Math.max(14, ship.y + direction[1] * 320 * t));
    for (const rock of state.rocks) {
      if (!rock.active || rock.kind !== KIND_ROCK) continue;
      const ry = rock.y + rock.vy * t;
      const rx = rock.x + rock.vx * t;
      if (Math.hypot(rx - x, ry - y) < rock.radius + 14 + MARGIN) return t;
    }
  }
  return Infinity;
}

/** Steer toward the nearest core, unless a rock is in the way. */
function autopilot(state, horizon) {
  const ship = state.ship;
  let core = null;
  let bestDistance = Infinity;
  for (const item of state.cores) {
    if (!item.active) continue;
    const d = Math.hypot(item.x - ship.x, item.y - ship.y);
    if (d < bestDistance) {
      bestDistance = d;
      core = item;
    }
  }
  const targetX = core === null ? FIELD.width / 2 : core.x;
  const targetY = core === null ? FIELD.height / 2 : core.y;
  const dx = targetX - ship.x;
  const dy = targetY - ship.y;
  const d = Math.hypot(dx, dy) || 1;
  const wanted = [dx / d, dy / d];
  // The safest of the wanted direction and the four cardinals.
  const options = [wanted, [1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]];
  let best = wanted;
  let bestTime = timeToHit(state, wanted, horizon);
  for (const option of options) {
    const time = timeToHit(state, option, horizon);
    if (time > bestTime) {
      bestTime = time;
      best = option;
    }
  }
  // Dash when a rock is right ahead and the dash is ready.
  let dash = false;
  if (ship.dashCooldown <= 0) {
    for (const rock of state.rocks) {
      if (!rock.active) continue;
      const rx = rock.x - ship.x;
      const ry = rock.y - ship.y;
      const ahead = rx * Math.cos(ship.angle) + ry * Math.sin(ship.angle);
      const side = Math.abs(-rx * Math.sin(ship.angle) + ry * Math.cos(ship.angle));
      if (ahead > 0 && ahead < 70 && side < 30) {
        dash = true;
        break;
      }
    }
  }
  return { steer: { x: best[0], y: best[1], pointerActive: false, pointerX: 0, pointerY: 0 }, dash };
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * `sounds` is a scratch array the staging steps drain into and ignore.
 */
export function stageShot(name, world) {
  const sounds = [];
  reset(world);
  if (name !== 'play' && name !== 'swarm' && name !== 'end') {
    for (let i = 0; i < TITLE_SECONDS / STEP_SECONDS; i += 1) {
      step(world, { x: 0, y: 0, pointerActive: false, pointerX: 0, pointerY: 0 }, false, STEP_SECONDS, sounds);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const seconds = name === 'swarm' ? SWARM_SECONDS : name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  const horizon = name === 'end' ? HORIZON_END : HORIZON_PLAY;
  for (let i = 0; i < seconds / STEP_SECONDS; i += 1) {
    const pilot = autopilot(world, horizon);
    const steer = { x: pilot.steer.x, y: pilot.steer.y, pointerActive: false, pointerX: 0, pointerY: 0 };
    if (step(world, steer, pilot.dash, STEP_SECONDS, sounds) & EVENT_OVER) break;
    if (name === 'swarm' && world.wave >= 3) {
      // Linger a few seconds into wave 3, where the drones hunt.
      for (let j = 0; j < 4 / STEP_SECONDS; j += 1) {
        const p2 = autopilot(world, horizon);
        step(world, { x: p2.steer.x, y: p2.steer.y, pointerActive: false, pointerX: 0, pointerY: 0 }, p2.dash, STEP_SECONDS, sounds);
      }
      break;
    }
  }
  const over = world.over;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.score };
}
