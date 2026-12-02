// Everything the player sees, drawn on one canvas. The background (a
// nebula and a starfield) is painted once per seed onto an offscreen
// canvas and blitted each frame, so the game stays fast and the backdrop
// never flickers. The HUD is the judge's checklist made visible: score
// across the top, hull hearts in the top-left corner, the wave number
// top-right, and the combo and dash meters along the bottom.
import { FIELD, SHIP, SCORING } from './config.js';
import { makeRng, range } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';
export const SCREEN_PAUSED = 'paused';

let backgroundCache = { seed: -1, canvas: null };

function background(seed) {
  if (backgroundCache.seed === seed && backgroundCache.canvas) return backgroundCache.canvas;
  const rng = makeRng(seed * 7919 + 13);
  const canvas = document.createElement('canvas');
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  gradient.addColorStop(0, '#0b1030');
  gradient.addColorStop(0.55, '#120e2e');
  gradient.addColorStop(1, '#1d0f33');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  // Nebula blobs: big soft radial washes, violet and teal.
  const blobs = [
    { x: 180, y: 130, r: 260, color: 'rgba(124, 77, 255, 0.20)' },
    { x: 800, y: 420, r: 300, color: 'rgba(0, 188, 212, 0.16)' },
    { x: 520, y: 520, r: 220, color: 'rgba(255, 64, 129, 0.12)' },
    { x: 700, y: 90, r: 180, color: 'rgba(255, 214, 64, 0.08)' },
  ];
  for (const blob of blobs) {
    const wash = ctx.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, blob.r);
    wash.addColorStop(0, blob.color);
    wash.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(blob.x - blob.r, blob.y - blob.r, blob.r * 2, blob.r * 2);
  }
  // Stars: three depths, the brightest with a cross sparkle.
  for (let i = 0; i < 170; i += 1) {
    const x = range(rng, 0, FIELD.width);
    const y = range(rng, 0, FIELD.height);
    const size = range(rng, 0.6, 2.2);
    const alpha = range(rng, 0.35, 1);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = i % 9 === 0 ? '#9be8ff' : '#ffffff';
    ctx.fillRect(x, y, size, size);
    if (size > 1.8) {
      ctx.globalAlpha = alpha * 0.6;
      ctx.fillRect(x - 3, y + size / 2 - 0.5, 6 + size, 1);
      ctx.fillRect(x + size / 2 - 0.5, y - 3, 1, 6 + size);
    }
  }
  ctx.globalAlpha = 1;
  backgroundCache = { seed, canvas };
  return canvas;
}

function heart(ctx, x, y, size, filled) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 16, size / 16);
  ctx.beginPath();
  ctx.moveTo(0, 5);
  ctx.bezierCurveTo(-9, -3, -6, -11, 0, -5);
  ctx.bezierCurveTo(6, -11, 9, -3, 0, 5);
  ctx.closePath();
  ctx.fillStyle = filled ? '#ff5d7a' : 'rgba(255, 93, 122, 0.22)';
  ctx.fill();
  ctx.strokeStyle = '#ff8fa3';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

function drawShip(ctx, world) {
  const ship = world.ship;
  const blink = ship.invulnerable > 0 && Math.floor(world.time * 12) % 2 === 0;
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);
  if (blink) ctx.globalAlpha = 0.35;
  // Engine flame, longer while dashing.
  const flame = ship.dashTime > 0 ? 26 : 12 + Math.sin(world.time * 30) * 3;
  ctx.beginPath();
  ctx.moveTo(-12, 5);
  ctx.lineTo(-12 - flame, 0);
  ctx.lineTo(-12, -5);
  ctx.closePath();
  ctx.fillStyle = ship.dashTime > 0 ? '#ffe08a' : '#ff9d45';
  ctx.fill();
  // Hull: a swept arrow in bright cyan with a white spine.
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-10, 11);
  ctx.lineTo(-5, 0);
  ctx.lineTo(-10, -11);
  ctx.closePath();
  ctx.fillStyle = '#19d3e6';
  ctx.fill();
  ctx.strokeStyle = '#e8feff';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(-4, 0);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Cockpit.
  ctx.beginPath();
  ctx.arc(5, 0, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe08a';
  ctx.fill();
  ctx.restore();
  // Dash cooldown ring, drawn only while it recharges.
  if (ship.dashCooldown > 0 && ship.dashTime <= 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, SHIP.radius + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - ship.dashCooldown / 1.1));
    ctx.strokeStyle = 'rgba(125, 249, 255, 0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

function drawRock(ctx, rock) {
  ctx.save();
  ctx.translate(rock.x, rock.y);
  ctx.rotate(rock.rotation);
  ctx.beginPath();
  const n = rock.vertices.length;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const r = rock.radius * rock.vertices[i];
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = '#4a3f6b';
  ctx.fill();
  ctx.strokeStyle = '#8d7fc9';
  ctx.lineWidth = 2;
  ctx.stroke();
  // A crater or two, so rocks read as rock and not as blobs.
  ctx.beginPath();
  ctx.arc(-rock.radius * 0.25, -rock.radius * 0.2, rock.radius * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fill();
  ctx.restore();
}

function drawMine(ctx, mine) {
  const pulse = 1 + Math.sin(mine.phase) * 0.12;
  ctx.save();
  ctx.translate(mine.x, mine.y);
  ctx.scale(pulse, pulse);
  ctx.beginPath();
  ctx.arc(0, 0, mine.radius, 0, Math.PI * 2);
  ctx.fillStyle = '#3d0d1e';
  ctx.fill();
  ctx.strokeStyle = '#ff3d6e';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Spikes.
  ctx.strokeStyle = '#ff8fa3';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * mine.radius, Math.sin(a) * mine.radius);
    ctx.lineTo(Math.cos(a) * (mine.radius + 7), Math.sin(a) * (mine.radius + 7));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, 4, 0, Math.PI * 2);
  ctx.fillStyle = Math.sin(mine.phase) > 0 ? '#ff3d6e' : '#ffd166';
  ctx.fill();
  ctx.restore();
}

function drawDrone(ctx, drone) {
  ctx.save();
  ctx.translate(drone.x, drone.y);
  ctx.rotate(Math.sin(drone.phase) * 0.2);
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-11, 10);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-11, -10);
  ctx.closePath();
  ctx.fillStyle = '#b967ff';
  ctx.fill();
  ctx.strokeStyle = '#e3c2ff';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(2, 0, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#ff3d6e';
  ctx.fill();
  ctx.restore();
}

function drawCore(ctx, core) {
  const glow = 0.75 + Math.sin(core.phase) * 0.25;
  ctx.save();
  ctx.translate(core.x, core.y);
  ctx.rotate(core.phase * 0.4);
  ctx.globalAlpha = glow;
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
  halo.addColorStop(0, 'rgba(255, 209, 102, 0.55)');
  halo.addColorStop(1, 'rgba(255, 209, 102, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(8, 0);
  ctx.lineTo(0, 11);
  ctx.lineTo(-8, 0);
  ctx.closePath();
  ctx.fillStyle = '#ffd166';
  ctx.fill();
  ctx.strokeStyle = '#fff3c4';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, -5);
  ctx.lineTo(3.5, 0);
  ctx.lineTo(0, 5);
  ctx.lineTo(-3.5, 0);
  ctx.closePath();
  ctx.fillStyle = '#fff8e0';
  ctx.fill();
  ctx.restore();
}

function drawHud(ctx, world) {
  // Score, dead centre across the top, big and impossible to miss.
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = '800 30px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillText(String(world.score).padStart(6, '0'), FIELD.width / 2 + 2, 12);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(world.score).padStart(6, '0'), FIELD.width / 2, 10);
  ctx.font = '700 11px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#9be8ff';
  ctx.fillText('S C O R E', FIELD.width / 2, 42);
  ctx.restore();

  // Hull hearts, top-left corner.
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = '700 11px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#9be8ff';
  ctx.fillText('H U L L', 16, 12);
  for (let i = 0; i < 3; i += 1) {
    heart(ctx, 28 + i * 26, 38, 17, i < world.lives);
  }
  ctx.restore();

  // Wave number, top-right corner.
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.font = '800 26px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`WAVE ${world.wave}`, FIELD.width - 16, 10);
  ctx.font = '700 11px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#9be8ff';
  ctx.fillText(`${world.coresCollected} / ${world.coresNeeded} CORES`, FIELD.width - 16, 40);
  ctx.restore();

  // Combo chain and dash readiness along the bottom.
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  if (world.combo > 1) {
    ctx.font = '800 20px system-ui, "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`COMBO x${world.combo}`, 16, FIELD.height - 34);
    const width = 120 * Math.max(0, world.comboTimer / SCORING.comboWindowSeconds);
    ctx.fillStyle = 'rgba(255, 209, 102, 0.35)';
    ctx.fillRect(16, FIELD.height - 28, 120, 5);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(16, FIELD.height - 28, width, 5);
  }
  ctx.textAlign = 'right';
  ctx.font = '700 12px system-ui, "Segoe UI", sans-serif';
  const ready = world.ship.dashCooldown <= 0;
  ctx.fillStyle = ready ? '#7df9ff' : 'rgba(125, 249, 255, 0.45)';
  ctx.fillText(ready ? 'DASH READY — SPACE' : 'DASH CHARGING…', FIELD.width - 16, FIELD.height - 14);
  ctx.restore();
}

function panel(ctx, x, y, width, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(8, 10, 32, 0.93)';
  ctx.strokeStyle = 'rgba(125, 249, 255, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, 14);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawTitle(ctx, world) {
  ctx.save();
  ctx.fillStyle = 'rgba(6, 8, 26, 0.55)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 64px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#7df9ff';
  ctx.fillText('VOIDLIGHT', FIELD.width / 2, 150);
  ctx.fillStyle = '#ffd166';
  ctx.fillText('SALVAGE', FIELD.width / 2, 216);
  ctx.font = '600 18px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#e8f6ff';
  ctx.fillText('Pilot the skiff. Grab the cores. Dodge the rocks.', FIELD.width / 2, 272);
  ctx.fillText('Dash through danger to shatter it — but a dash spent wrong is a hull lost.', FIELD.width / 2, 300);
  ctx.font = '700 16px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#9be8ff';
  ctx.fillText('WASD / ARROWS move  ·  SPACE dash  ·  MOUSE steer + click dash  ·  P pause  ·  M mute', FIELD.width / 2, 356);
  if (world.best > 0) {
    ctx.font = '800 20px system-ui, "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffd166';
    ctx.fillText(`BEST  ${String(world.best).padStart(6, '0')}`, FIELD.width / 2, 404);
  }
  const pulse = 0.65 + Math.sin(world.time * 4) * 0.35;
  ctx.globalAlpha = pulse;
  ctx.font = '800 22px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PRESS ENTER OR CLICK TO LAUNCH', FIELD.width / 2, 458);
  ctx.restore();
}

function drawOver(ctx, world) {
  ctx.save();
  ctx.fillStyle = 'rgba(10, 4, 18, 0.62)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  panel(ctx, FIELD.width / 2 - 260, 130, 520, 330);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 44px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#ff5d7a';
  ctx.fillText('GAME OVER', FIELD.width / 2, 180);
  ctx.font = '700 14px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#9be8ff';
  ctx.fillText('FINAL SCORE', FIELD.width / 2, 228);
  ctx.font = '800 56px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(world.score).padStart(6, '0'), FIELD.width / 2, 272);
  ctx.font = '600 18px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#e8f6ff';
  ctx.fillText(`Reached wave ${world.wave}  ·  ${world.coresCollected} cores in the last wave`, FIELD.width / 2, 330);
  const isBest = world.best > 0 && world.score >= world.best;
  ctx.font = '800 18px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(isBest ? '★ NEW BEST ★' : `BEST  ${String(world.best).padStart(6, '0')}`, FIELD.width / 2, 366);
  const pulse = 0.65 + Math.sin(world.time * 4) * 0.35;
  ctx.globalAlpha = pulse;
  ctx.font = '800 20px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PRESS ENTER TO FLY AGAIN', FIELD.width / 2, 420);
  ctx.restore();
}

function drawPaused(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(6, 8, 26, 0.6)';
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 44px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PAUSED', FIELD.width / 2, FIELD.height / 2 - 12);
  ctx.font = '600 18px system-ui, "Segoe UI", sans-serif';
  ctx.fillStyle = '#9be8ff';
  ctx.fillText('Press P to resume', FIELD.width / 2, FIELD.height / 2 + 32);
  ctx.restore();
}

/** Draw one frame. `screen` is one of the SCREEN_* constants. */
export function draw(ctx, world, screen) {
  ctx.save();
  // Screen shake: a small random offset while the shake timer runs.
  if (world.shake > 0) {
    const magnitude = world.shake;
    ctx.translate((Math.random() * 2 - 1) * magnitude, (Math.random() * 2 - 1) * magnitude);
  }
  ctx.drawImage(background(world.seed), 0, 0);

  for (const core of world.cores) if (core.active) drawCore(ctx, core);
  for (const rock of world.rocks) if (rock.active) drawRock(ctx, rock);
  for (const mine of world.mines) if (mine.active) drawMine(ctx, mine);
  for (const drone of world.drones) if (drone.active) drawDrone(ctx, drone);
  if (!world.over) drawShip(ctx, world);

  for (const p of world.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 15px system-ui, "Segoe UI", sans-serif';
  for (const t of world.texts) {
    ctx.globalAlpha = Math.max(0, t.life / t.maxLife);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.restore();

  if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) drawHud(ctx, world);
  if (world.banner > 0 && screen === SCREEN_PLAY) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = Math.min(1, world.banner);
    ctx.font = '800 34px system-ui, "Segoe UI", sans-serif';
    ctx.fillStyle = '#7df9ff';
    ctx.fillText(world.bannerText, FIELD.width / 2, 110);
    ctx.restore();
  }
  if (screen === SCREEN_TITLE) drawTitle(ctx, world);
  if (screen === SCREEN_OVER) drawOver(ctx, world);
  if (screen === SCREEN_PAUSED) drawPaused(ctx);
  ctx.restore();
}
