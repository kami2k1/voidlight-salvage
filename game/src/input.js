// Keyboard and mouse, read as one input state. The ship steers with
// WASD or the arrow keys; holding the mouse button steers toward the
// pointer instead, and Space (or a mouse click while already moving) dashes.
// P pauses, M mutes, Enter starts or restarts. Keys the page itself would
// scroll on (arrows, Space) are swallowed while the game has focus.
const MOVE_KEYS = {
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
};

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    // Normalised -1..1 steering from the keys, recomputed each frame.
    x: 0,
    y: 0,
    // Pointer steering: set while the mouse button is held down.
    pointer: { active: false, x: 0, y: 0 },
    dashQueued: false,
    // Edge-triggered presses the main loop consumes once.
    pressedStart: false,
    pressedRestart: false,
    pressedPause: false,
    pressedMute: false,
  };

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 960,
      y: ((event.clientY - rect.top) / rect.height) * 600,
    };
  }

  function onKeyDown(event) {
    if (event.code in MOVE_KEYS || event.code === 'Space') event.preventDefault();
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      state.dashQueued = true;
    }
    if (event.code === 'Enter') {
      state.pressedStart = true;
      state.pressedRestart = true;
    }
    if (event.code === 'KeyP') state.pressedPause = true;
    if (event.code === 'KeyM') state.pressedMute = true;
    if (event.code === 'KeyR') state.pressedRestart = true;
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onPointerDown(event) {
    const at = pointerPosition(event);
    state.pointer.active = true;
    state.pointer.x = at.x;
    state.pointer.y = at.y;
    // A click while playing dashes toward the pointer; a click on a menu
    // screen starts the game instead (the loop tells the difference).
    state.dashQueued = true;
    state.pressedStart = true;
  }

  function onPointerMove(event) {
    if (!state.pointer.active) return;
    const at = pointerPosition(event);
    state.pointer.x = at.x;
    state.pointer.y = at.y;
  }

  function onPointerUp() {
    state.pointer.active = false;
  }

  function onBlur() {
    keys.clear();
    state.pointer.active = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  /** Recompute the key steering for this frame; call once per step. */
  state.poll = function poll() {
    let x = 0;
    let y = 0;
    for (const code of keys) {
      const move = MOVE_KEYS[code];
      if (move) {
        x += move[0];
        y += move[1];
      }
    }
    const length = Math.hypot(x, y);
    state.x = length > 0 ? x / length : 0;
    state.y = length > 0 ? y / length : 0;
  };

  /** Take the queued dash, if any; a dash is spent the moment it is read. */
  state.consumeDash = function consumeDash() {
    const queued = state.dashQueued;
    state.dashQueued = false;
    return queued;
  };

  return state;
}
