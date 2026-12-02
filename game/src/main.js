// Voidlight Salvage: boot, the frame loop, and the screen state machine.
// The world advances in fixed 1/60 s steps; rendering follows the window
// size and scales the 960x600 field to fit. With ?shot=<scene>&seed=<n>
// in the URL the game stages one screenshot scene instead of playing, and
// draws exactly one frame: that is how the entry's screenshots are taken.
import { FIELD, STEP_SECONDS } from './config.js';
import { EVENT_OVER, createWorld, reset, step } from './world.js';
import { SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, draw } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : (Date.now() % 2147483647);
const shotName = params.get('shot');

const input = createInput(canvas);
const audio = createAudio();
const world = createWorld(seed);
world.best = loadBest();

let screen = SCREEN_TITLE;
let paused = false;
let lastTime = 0;
let accumulator = 0;

function loadBest() {
  try {
    return Number.parseInt(window.localStorage.getItem('voidlight-salvage-best') ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest() {
  try {
    window.localStorage.setItem('voidlight-salvage-best', String(world.best));
  } catch {
    // Best score is a nicety; a browser that refuses storage still plays.
  }
}

function announce(text) {
  if (status) status.textContent = text;
}

function fitCanvas() {
  const scale = Math.min(window.innerWidth / FIELD.width, window.innerHeight / FIELD.height);
  canvas.width = Math.round(FIELD.width * scale);
  canvas.height = Math.round(FIELD.height * scale);
  canvas.style.width = `${canvas.width}px`;
  canvas.style.height = `${canvas.height}px`;
}

function playSound(name, combo) {
  if (name === 'pickup') audio.pickup(combo);
  else if (name === 'graze') audio.graze();
  else if (name === 'dash') audio.dash();
  else if (name === 'shatter') audio.shatter();
  else if (name === 'hit') audio.hit();
  else if (name === 'wave') audio.wave();
  else if (name === 'over') audio.over();
}

function startGame() {
  audio.ensure();
  reset(world);
  world.best = loadBest();
  screen = SCREEN_PLAY;
  paused = false;
  announce('Voidlight Salvage: collect cores, dodge the rocks. Three hull hearts.');
}

function endGame() {
  screen = SCREEN_OVER;
  world.best = Math.max(world.best, world.score);
  saveBest();
  announce(`Game over. Final score ${world.score}, reached wave ${world.wave}. Press Enter to fly again.`);
}

// --- screenshot mode: stage one scene and draw one frame. ---
if (shotName) {
  const staged = stageShot(shotName, world);
  world.best = Math.max(world.best, staged.best);
  fitCanvas();
  ctx.setTransform(canvas.width / FIELD.width, 0, 0, canvas.height / FIELD.height, 0, 0);
  draw(ctx, world, staged.screen);
  document.title = `Voidlight Salvage — shot ${shotName}`;
} else {
  // --- the live game. ---
  fitCanvas();
  window.addEventListener('resize', fitCanvas);

  function frame(time) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(0.1, (time - lastTime) / 1000 || 0);
    lastTime = time;

    if (input.pressedMute) {
      input.pressedMute = false;
      audio.setMuted(!audio.isMuted());
    }
    if (input.pressedPause && screen === SCREEN_PLAY) {
      input.pressedPause = false;
      paused = !paused;
    } else {
      input.pressedPause = false;
    }
    if (input.pressedStart && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      input.pressedStart = false;
      input.pressedRestart = false;
      input.dashQueued = false;
      startGame();
    } else if (input.pressedRestart && screen === SCREEN_OVER) {
      input.pressedRestart = false;
      startGame();
    } else {
      input.pressedStart = false;
      input.pressedRestart = false;
    }

    if (screen === SCREEN_PLAY && !paused) {
      input.poll();
      accumulator += elapsed;
      const sounds = [];
      while (accumulator >= STEP_SECONDS) {
        accumulator -= STEP_SECONDS;
        const steer = {
          x: input.x,
          y: input.y,
          pointerActive: input.pointer.active,
          pointerX: input.pointer.x,
          pointerY: input.pointer.y,
        };
        const events = step(world, steer, input.consumeDash(), STEP_SECONDS, sounds);
        for (const name of sounds) playSound(name, world.combo);
        sounds.length = 0;
        if (events & EVENT_OVER) {
          endGame();
          break;
        }
      }
      // A dash queued between steps still fires on the next one.
    } else {
      input.consumeDash();
      // The world clock also drives the menu pulse, so keep it ticking
      // while the title or game-over screen is up.
      if (!paused) world.time += elapsed;
    }

    ctx.setTransform(canvas.width / FIELD.width, 0, 0, canvas.height / FIELD.height, 0, 0);
    draw(ctx, world, paused && screen === SCREEN_PLAY ? SCREEN_PAUSED : screen);
  }

  announce('Voidlight Salvage. Press Enter or click to launch.');
  requestAnimationFrame(frame);
}
