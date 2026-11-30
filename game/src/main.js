// Ember Isle: the bootstrap and the game loop. This file owns the game state
// object and the tick; the simulation lives in world/player/enemies/crafting,
// the pixels in render, the noise in audio, the staging in shots.
import { CONFIG, RECIPES } from './config.js';
import { createWorld, updateWorld, isNight, spawnEmber } from './world.js';
import { createPlayer, movePlayer, updateVitals, hurtPlayer, swingAt, eatBerry, toggleTorch, score } from './player.js';
import { createWolfPack, updateWolves, repelRadiusAt } from './enemies.js';
import { createBuildState, recipeById, canAfford, placementOk, placeBuilding, wallBlockers, nearestCampfire, campfireLightSources } from './crafting.js';
import { createInput, attachInput, updateMouseWorld, consumeClick, consumeKeys } from './input.js';
import { createSoundBank, unlockAudio, playSound, updateFireCrackle } from './audio.js';
import { createCamera, updateCamera, render } from './render.js';
import { applyShot, runSelfTest } from './shots.js';
import { hashSeed } from './rng.js';

const params = new URLSearchParams(location.search);
const seedText = params.get('seed') || String(Date.now() % 100000);
const seed = hashSeed(seedText);

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

export function createGame() {
  const world = createWorld(seed);
  const player = createPlayer(world);
  const game = {
    world,
    player,
    pack: createWolfPack(),
    build: createBuildState(),
    input: createInput(),
    sound: createSoundBank(),
    camera: createCamera(),
    state: 'title', // title | playing | paused | dead
    toasts: [],
    scoreValue: 0,
    wasNight: false,
    time: 0,
  };
  game.addToast = (text) => {
    game.toasts.push({ text, life: 3.2 });
    if (game.toasts.length > 3) game.toasts.shift();
  };
  // Closures below read game.world / game.player live, so restart() can swap
  // them in place without leaving stale references behind.
  game.checkPlacement = (x, y) => placementOk(game.world, game.build, x, y, game.player);
  game.tryPlaceBuilding = (recipeIndex, x, y) => {
    const recipe = RECIPES[recipeIndex];
    const player = game.player;
    const world = game.world;
    if (!recipe) return false;
    if (!canAfford(player.inventory, recipe)) {
      game.addToast('材料不够：' + Object.entries(recipe.cost).map(([k, n]) => `${n}${{ wood: '木材', stone: '石头' }[k]}`).join('、'));
      return false;
    }
    const check = placementOk(world, game.build, x, y, player);
    if (!check.ok) {
      game.addToast(check.why);
      return false;
    }
    placeBuilding(game.build, recipe, x, y, player);
    playSound(game.sound, 'build');
    game.addToast(`${recipe.name}建好了`);
    return true;
  };
  game.restart = () => {
    // Swap the simulation's parts in place: the loop, the input listeners and
    // the closures all keep pointing at this same game object.
    game.world = createWorld(seed);
    game.player = createPlayer(game.world);
    game.pack = createWolfPack();
    game.build = createBuildState();
    game.toasts = [];
    game.scoreValue = 0;
    game.wasNight = false;
    game.time = 0;
    game.state = 'playing';
    game.addToast('新的一天，活下去');
  };
  game.tick = (dt, silent) => tick(game, dt, silent);
  return game;
}

function tick(game, dt, silent) {
  const { world, player, pack, build, input } = game;
  game.time += dt;
  if (game.state !== 'playing') return;

  // Keyboard shortcuts, consumed once per tick.
  for (const code of consumeKeys(input)) {
    if (code === 'KeyB') {
      build.menuOpen = !build.menuOpen;
      build.placing = false;
      playSound(game.sound, 'click');
    } else if (code === 'KeyE') {
      if (!eatBerry(player, world, (n) => playSound(game.sound, n))) game.addToast('没有浆果可吃');
    } else if (code === 'KeyP') {
      game.state = 'paused';
    } else if (code === 'Escape') {
      build.placing = false;
      build.menuOpen = false;
    } else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4') {
      const slot = Number(code.slice(-1)) - 1;
      if (build.menuOpen) {
        build.selectedRecipe = slot;
        build.placing = canAfford(player.inventory, RECIPES[slot]);
      } else {
        player.selectedSlot = slot;
        if (slot === 2) eatBerry(player, world, (n) => playSound(game.sound, n));
        if (slot === 3) toggleTorch(player, (n) => playSound(game.sound, n));
      }
    } else if (code === 'KeyR' && player.dead) {
      game.restart();
      return;
    }
  }

  updateMouseWorld(input, game.camera);
  updateWorld(world, dt, (day) => {
    game.addToast(`第 ${day} 天开始了`);
    playSound(game.sound, 'dawn');
  });

  const campfire = nearestCampfire(build, player.x, player.y, 150);
  movePlayer(player, input, dt, wallBlockers(build), world);
  updateVitals(player, world, !!campfire, dt);
  updateWolves(pack, world, player, build.buildings, dt, (dmg) => {
    hurtPlayer(player, dmg, world);
    playSound(game.sound, 'hurt');
  });

  // Night arrives: warn, howl, and remind the player where safety is.
  const night = isNight(world);
  if (night && !game.wasNight) {
    game.addToast('夜晚来临，狼群出没！靠近篝火驱赶它们');
    playSound(game.sound, 'night');
    setTimeout(() => playSound(game.sound, 'howl'), 700);
  }
  game.wasNight = night;

  // Campfire embers and crackle while a fire is on screen.
  const onScreenFire = campfireLightSources(build, player).some(
    (l) => Math.abs(l.x - player.x) < 700 && Math.abs(l.y - player.y) < 500,
  );
  if (campfire && Math.random() < dt * 10) {
    spawnEmber(world, campfire.x, campfire.y - 10);
  }
  if (!silent) updateFireCrackle(game.sound, onScreenFire, dt);

  // Mouse clicks: menu, hotbar, placing, then the world.
  const click = consumeClick(input);
  if (click) handleClick(game, click);

  for (let i = game.toasts.length - 1; i >= 0; i--) {
    game.toasts[i].life -= dt;
    if (game.toasts[i].life <= 0) game.toasts.splice(i, 1);
  }

  game.scoreValue = score(player, world);
  if (player.dead && game.state === 'playing') {
    game.state = 'dead';
    playSound(game.sound, 'death');
  }
  updateCamera(game.camera, player);
}

function handleClick(game, click) {
  const { player, build, input } = game;
  const sx = input.mouseX;
  const sy = input.mouseY;

  // Build menu rows, right side.
  if (build.menuOpen) {
    const mx = CONFIG.viewWidth - 300;
    const my = 108;
    if (sx >= mx && sx <= mx + 286 && sy >= my + 40 && sy <= my + 40 + RECIPES.length * 62) {
      const row = Math.floor((sy - (my + 40)) / 62);
      build.selectedRecipe = row;
      const recipe = RECIPES[row];
      if (canAfford(player.inventory, recipe)) {
        build.placing = true;
        playSound(game.sound, 'click');
      } else {
        game.addToast('材料不够，先去采集');
      }
      return;
    }
  }
  // Ghost placement.
  if (build.placing) {
    if (game.tryPlaceBuilding(build.selectedRecipe, click.x, click.y)) {
      build.placing = false;
      build.menuOpen = false;
    }
    return;
  }
  // Hotbar slots, bottom centre.
  const w = 64;
  const h = 72;
  const gap = 8;
  const total = 4 * w + 3 * gap;
  const x0 = (CONFIG.viewWidth - total) / 2;
  const y0 = CONFIG.viewHeight - 86;
  if (sy >= y0 && sy <= y0 + h && sx >= x0 && sx <= x0 + total) {
    const slot = Math.floor((sx - x0) / (w + gap));
    player.selectedSlot = slot;
    if (slot === 2) {
      if (!eatBerry(player, game.world, (n) => playSound(game.sound, n))) game.addToast('没有浆果可吃');
    } else if (slot === 3) {
      if (!toggleTorch(player, (n) => playSound(game.sound, n))) game.addToast('先造一个火把（建造菜单）');
    }
    return;
  }
  // The world: gather or fight.
  swingAt(player, game.world, game.pack, click.x, click.y, (n) => playSound(game.sound, n));
}

const game = createGame();
attachInput(game.input, canvas, {
  onPress: () => {
    unlockAudio(game.sound);
    if (game.state === 'title') {
      game.state = 'playing';
      game.addToast('白天采集木材、石头和浆果，夜里狼群会来');
      playSound(game.sound, 'click');
    } else if (game.state === 'dead') {
      game.restart();
    } else if (game.state === 'paused') {
      game.state = 'playing';
    }
  },
});
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  game.build.placing = false;
});

window.__game = game;

// Deterministic staging for screenshots, and the scripted self-test.
if (params.get('shot')) {
  applyShot(game, params.get('shot'));
} else if (params.get('selftest') === '1') {
  const results = runSelfTest(game);
  const passed = results.filter((r) => r.pass).length;
  const report = { passed, total: results.length, results };
  document.title = `SELFTEST ${passed}/${results.length}`;
  const el = document.getElementById('selftest');
  if (el) el.textContent = JSON.stringify(report, null, 2);
  window.__selftest = report;
}

let last = performance.now();
function frame(now) {
  // Clamp both ways: a first frame stamped before the script ran can make
  // (now - last) slightly negative, and time must never run backwards.
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000 || 0.016));
  last = now;
  tick(game, dt, false);
  render(ctx, game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
