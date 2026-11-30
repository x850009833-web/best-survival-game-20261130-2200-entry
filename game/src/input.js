// Keyboard and mouse: one place that turns DOM events into the game's own
// input state, so the simulation never reads `event` directly. Mouse clicks
// are reported in world coordinates, already un-projected through the camera.
export function createInput() {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    mouseX: 0,
    mouseY: 0, // screen pixels inside the canvas
    mouseWorldX: 0,
    mouseWorldY: 0,
    clicked: false, // consumed by the game loop once per click
    clickWorldX: 0,
    clickWorldY: 0,
    keysPressed: [], // key codes pressed since last frame, consumed each tick
  };
}

const KEYMAP = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
};

export function attachInput(input, canvas, callbacks) {
  window.addEventListener('keydown', (e) => {
    const dir = KEYMAP[e.code];
    if (dir) {
      input[dir] = true;
      e.preventDefault();
    }
    if (!e.repeat) input.keysPressed.push(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    const dir = KEYMAP[e.code];
    if (dir) input[dir] = false;
  });
  const toCanvas = (e) => {
    const rect = canvas.getBoundingClientRect();
    // The canvas draws at 1280x800 internally; scale CSS pixels into that space.
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  };
  canvas.addEventListener('mousemove', (e) => {
    const p = toCanvas(e);
    input.mouseX = p.x;
    input.mouseY = p.y;
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = toCanvas(e);
    input.mouseX = p.x;
    input.mouseY = p.y;
    input.clicked = true;
    input.clickWorldX = input.mouseWorldX;
    input.clickWorldY = input.mouseWorldY;
    if (callbacks && callbacks.onPress) callbacks.onPress();
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('blur', () => {
    input.up = input.down = input.left = input.right = false;
  });
}

// After the camera moves, translate the stored screen mouse into world space.
export function updateMouseWorld(input, camera) {
  input.mouseWorldX = camera.x + input.mouseX;
  input.mouseWorldY = camera.y + input.mouseY;
}

export function consumeClick(input) {
  if (!input.clicked) return null;
  input.clicked = false;
  return { x: input.clickWorldX, y: input.clickWorldY };
}

export function consumeKeys(input) {
  const keys = input.keysPressed;
  input.keysPressed = [];
  return keys;
}
