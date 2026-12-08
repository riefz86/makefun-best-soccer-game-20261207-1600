// Keyboard and mouse, read once a frame. The world never touches the DOM
// directly: it reads a direction vector, one-shot actions, and the pointer's
// position in canvas pixels, which main.js converts to world coordinates.
export const ACTION_PASS = 1;
export const ACTION_SHOOT = 2;
export const ACTION_CONFIRM = 4;
export const ACTION_PAUSE = 8;
export const ACTION_RESTART = 16;

const KEY_DIRECTION = {
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
};

const KEY_ACTION = {
  KeyX: ACTION_PASS,
  Space: ACTION_PASS,
  KeyC: ACTION_SHOOT,
  KeyZ: ACTION_SHOOT,
  Enter: ACTION_CONFIRM,
  KeyP: ACTION_PAUSE,
  Escape: ACTION_PAUSE,
  KeyR: ACTION_RESTART,
};

export function createInput(canvas) {
  const held = new Set();
  let queued = 0;
  let sprinting = false;
  const pointer = { x: 0, y: 0, inside: false, clicked: false, clickX: 0, clickY: 0 };

  function onKeyDown(event) {
    if (event.repeat) return;
    if (KEY_DIRECTION[event.code] || KEY_ACTION[event.code]) event.preventDefault();
    held.add(event.code);
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') sprinting = true;
    const action = KEY_ACTION[event.code];
    if (action !== undefined) queued |= action;
    // Space both passes and kicks off from a menu, as the title screen promises.
    if (event.code === 'Space') queued |= ACTION_CONFIRM;
  }

  function onKeyUp(event) {
    held.delete(event.code);
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') sprinting = false;
  }

  function onPointerMove(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = event.clientX - rect.left;
    pointer.y = event.clientY - rect.top;
    pointer.inside = true;
  }

  function onPointerDown(event) {
    onPointerMove(event);
    pointer.clicked = true;
    pointer.clickX = pointer.x;
    pointer.clickY = pointer.y;
    queued |= ACTION_PASS | ACTION_CONFIRM; // a click is a pass toward the pointer, and starts the game from a menu
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);

  return {
    /** Normalised movement direction for this frame. */
    direction() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        const d = KEY_DIRECTION[code];
        if (d) {
          x += d[0];
          y += d[1];
        }
      }
      if (x === 0 && y === 0) return { x: 0, y: 0 };
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    },
    isSprinting() {
      return sprinting;
    },
    /** One-shot actions pressed since the last call; clears them. */
    takeActions() {
      const actions = queued;
      queued = 0;
      return actions;
    },
    /** The pointer's last click, consumed once; null when there was none. */
    takeClick() {
      if (!pointer.clicked) return null;
      pointer.clicked = false;
      return { x: pointer.clickX, y: pointer.clickY };
    },
    pointer() {
      return pointer;
    },
  };
}
