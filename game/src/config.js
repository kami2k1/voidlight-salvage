// Voidlight Salvage: every number that tunes the game lives here, so the
// world, the renderer and the screenshot autopilot all agree on one set of
// rules. Nothing in this file touches the DOM or the canvas.
export const FIELD = { width: 960, height: 600 };

// Fixed simulation step: the loop and the screenshot staging both advance
// the world in 1/60 s slices, so a staged scene replays exactly.
export const STEP_SECONDS = 1 / 60;

// The salvage skiff. Dash is the risk tool: a short burst that is briefly
// invulnerable and shatters anything it touches, then needs a breather.
export const SHIP = {
  radius: 14,
  accel: 1500,
  maxSpeed: 320,
  drag: 2.4,
  dashSpeed: 720,
  dashSeconds: 0.16,
  dashCooldownSeconds: 1.1,
  invulnerableSeconds: 1.6,
};

// What a wave throws at the player. Waves never end by killing everything:
// collect the wave's quota of cores and the next, harder wave rolls in.
export function waveSpec(wave) {
  return {
    rocks: Math.min(4 + wave * 2, 16),
    mines: wave >= 2 ? Math.min(wave - 1, 5) : 0,
    drones: wave >= 3 ? Math.min(wave - 2, 4) : 0,
    coresNeeded: 6 + wave * 2,
    rockSpeed: 55 + wave * 12,
    droneSpeed: 70 + wave * 8,
  };
}

// Scoring pays for risk: a core is worth more the hotter the chain, a
// near-miss (graze) pays a little, and shattering a rock with a dash pays
// the most, because the dash is the move that can also kill you.
export const SCORING = {
  core: 10,
  graze: 5,
  shatterRock: 25,
  shatterMine: 15,
  shatterDrone: 40,
  waveBonus: 50,
  maxCombo: 5,
  comboWindowSeconds: 3,
};

export const LIVES = 3;
export const CORE_RADIUS = 10;
export const ROCK_MIN_RADIUS = 14;
export const ROCK_MAX_RADIUS = 30;
