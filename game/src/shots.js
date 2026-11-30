// Screenshot staging and the built-in self-test. A `?shot=` parameter puts the
// game into a deterministic, photogenic state using only the game's own code —
// the same simulation, the same rendering, just staged like a photo shoot.
// `?selftest=1` instead plays a scripted round and reports what happened.
import { CONFIG } from './config.js';
import { isNight } from './world.js';
import { spawnWolf } from './enemies.js';
import { placeBuilding, recipeById } from './crafting.js';
import { movePlayer, swingAt, eatBerry } from './player.js';

function giveSupplies(game, wood, stone, berry) {
  game.player.inventory.wood = wood;
  game.player.inventory.stone = stone;
  game.player.inventory.berry = berry;
}

function buildNearPlayer(game, kind, dx, dy) {
  const recipe = recipeById(kind);
  const x = game.player.x + dx;
  const y = game.player.y + dy;
  game.build.buildings.push({ kind, x, y, used: false, lit: kind === 'campfire' });
  game.player.inventory.wood -= recipe.cost.wood || 0;
  game.player.inventory.stone -= recipe.cost.stone || 0;
  game.player.built += 1;
  return { kind, x, y };
}

function clearWolves(game) {
  game.pack.wolves.length = 0;
  game.pack.spawnedTonight = 0;
}

function placeWolfNear(game, dx, dy, state) {
  const wolf = spawnWolf(game.pack, game.world, game.player);
  wolf.x = game.player.x + dx;
  wolf.y = game.player.y + dy;
  wolf.state = state || 'stalk';
  wolf.stateTimer = 8;
  return wolf;
}

// Stage one of the four screenshots. Every branch sets time, supplies,
// buildings and wolves explicitly, so the same URL always renders the same
// scene (up to the flame flicker).
export function applyShot(game, name) {
  const { world, player } = game;
  player.x = world.centerX + 40;
  player.y = world.centerY + 30;
  game.state = 'playing';
  game.toasts.length = 0;

  if (name === 'day') {
    // Cover: bright morning, gathering by a campfire, full HUD, a wolf stalking in.
    world.timeOfDay = 0.24;
    world.day = 1;
    world.raining = false;
    giveSupplies(game, 20, 14, 8);
    buildNearPlayer(game, 'campfire', 120, -40);
    buildNearPlayer(game, 'wall', 190, 60);
    buildNearPlayer(game, 'trap', 60, 110);
    player.health = 92;
    player.hunger = 78;
    clearWolves(game);
    placeWolfNear(game, 330, -150, 'stalk');
    game.addToast('白天采集木材、石头和浆果，夜里狼群会来');
  } else if (name === 'night') {
    // Night siege: three wolves circling the firelight, torch lit.
    world.timeOfDay = 0.8;
    world.day = 1;
    world.raining = false;
    giveSupplies(game, 6, 4, 3);
    player.inventory.torch = 1;
    player.torchLit = true;
    buildNearPlayer(game, 'campfire', 90, -30);
    player.health = 84;
    player.hunger = 62;
    clearWolves(game);
    placeWolfNear(game, 210, -120, 'circle');
    placeWolfNear(game, -190, -160, 'circle');
    placeWolfNear(game, 260, 130, 'lunge');
    game.addToast('夜晚来临，狼群出没！靠近篝火驱赶它们');
  } else if (name === 'build') {
    // The build menu open over a little camp: fire, walls and a trap standing.
    world.timeOfDay = 0.36;
    world.day = 2;
    world.raining = false;
    giveSupplies(game, 18, 12, 4);
    buildNearPlayer(game, 'campfire', 110, -50);
    buildNearPlayer(game, 'wall', 190, 40);
    buildNearPlayer(game, 'wall', 40, 120);
    buildNearPlayer(game, 'trap', 170, 120);
    player.health = 100;
    player.hunger = 88;
    clearWolves(game);
    game.build.menuOpen = true;
    game.build.selectedRecipe = 0;
    game.addToast('按 B 打开建造菜单，点配方再点地面放置');
  } else if (name === 'dawn') {
    // Dawn after the first night: a wolf flees, the fire burns low, day 2 begins.
    world.timeOfDay = 0.985;
    world.day = 2;
    world.raining = false;
    giveSupplies(game, 9, 5, 2);
    buildNearPlayer(game, 'campfire', 100, -40);
    player.health = 71;
    player.hunger = 54;
    player.wolvesDefeated = 2;
    clearWolves(game);
    const wolf = placeWolfNear(game, 260, -90, 'flee');
    wolf.health = 26;
    game.addToast('黎明了！你活过了第一个夜晚');
  }
  // Sync the night detector with the staged time BEFORE the settle ticks, so
  // the transition toast does not fire twice for a staged night.
  game.wasNight = isNight(world);
  // Let the staged world settle a couple of frames so flames and wolves read.
  for (let i = 0; i < 3; i++) game.tick(1 / 60, true);
}

// Drive the game with scripted inputs and check the loop actually works:
// move, gather each resource, eat, build, survive a night, fight a wolf.
// Returns a list of { name, pass, detail } the page exposes for the test runner.
export function runSelfTest(game) {
  const results = [];
  const check = (name, pass, detail) => results.push({ name, pass: !!pass, detail: detail || '' });
  const { world, player } = game;
  game.state = 'playing';

  // 1. Movement: hold D for a second and the survivor must travel east.
  const x0 = player.x;
  game.input.right = true;
  for (let i = 0; i < 60; i++) game.tick(1 / 60, true);
  game.input.right = false;
  check('move', player.x > x0 + 100, `x ${x0.toFixed(0)} -> ${player.x.toFixed(0)}`);

  // 2. Gathering: teleport beside a tree, a rock and a bush, swing at each.
  const near = (list) => {
    const node = list.find((n) => n.hits > 0);
    player.x = node.x + 40;
    player.y = node.y + 40;
    return node;
  };
  const tree = near(world.trees);
  const woodBefore = player.inventory.wood;
  swingAt(player, world, game.pack, tree.x, tree.y, null);
  for (let i = 0; i < 30; i++) game.tick(1 / 60, true);
  check('gather-wood', player.inventory.wood > woodBefore, `wood ${woodBefore} -> ${player.inventory.wood}`);

  const rock = near(world.rocks);
  const stoneBefore = player.inventory.stone;
  swingAt(player, world, game.pack, rock.x, rock.y, null);
  for (let i = 0; i < 30; i++) game.tick(1 / 60, true);
  check('gather-stone', player.inventory.stone > stoneBefore, `stone ${stoneBefore} -> ${player.inventory.stone}`);

  const bush = near(world.bushes);
  const berryBefore = player.inventory.berry;
  swingAt(player, world, game.pack, bush.x, bush.y, null);
  for (let i = 0; i < 30; i++) game.tick(1 / 60, true);
  check('gather-berry', player.inventory.berry > berryBefore, `berry ${berryBefore} -> ${player.inventory.berry}`);

  // 3. Eating restores hunger.
  player.hunger = 40;
  const ate = eatBerry(player, world, null);
  check('eat-berry', ate && player.hunger > 40, `hunger 40 -> ${player.hunger.toFixed(0)}`);

  // 4. Building: afford a campfire and place it.
  player.inventory.wood = 10;
  player.inventory.stone = 10;
  const builtBefore = game.build.buildings.length;
  const placed = game.tryPlaceBuilding(0, player.x + 90, player.y - 60);
  check('build-campfire', placed && game.build.buildings.length === builtBefore + 1, `buildings ${builtBefore} -> ${game.build.buildings.length}`);

  // 5. Night falls and wolves arrive.
  world.timeOfDay = 0.7;
  world.day = 1;
  game.pack.spawnTimer = 0;
  for (let i = 0; i < 60 * 8; i++) game.tick(1 / 60, true);
  check('night-wolves', game.pack.wolves.length > 0, `${game.pack.wolves.length} wolves on screen`);

  // 6. Fighting: swing at a wolf and its health must drop.
  if (game.pack.wolves.length > 0) {
    const wolf = game.pack.wolves[0];
    const hpBefore = wolf.health;
    player.x = wolf.x + 40;
    player.y = wolf.y;
    player.swingTimer = 0;
    swingAt(player, world, game.pack, wolf.x, wolf.y, null);
    check('fight-wolf', wolf.health < hpBefore, `wolf hp ${hpBefore} -> ${wolf.health}`);
  } else {
    check('fight-wolf', false, 'no wolf to fight');
  }

  // 7. The day/night clock advances.
  const t0 = world.timeOfDay;
  for (let i = 0; i < 60; i++) game.tick(1 / 60, true);
  check('clock-advances', world.timeOfDay !== t0, `t ${t0.toFixed(3)} -> ${world.timeOfDay.toFixed(3)}`);

  // 8. Death and restart work.
  player.health = 1;
  player.hunger = 0;
  for (let i = 0; i < 60 * 3; i++) game.tick(1 / 60, true);
  check('death', player.dead, `health ${player.health.toFixed(1)}`);
  game.restart();
  check('restart', !game.player.dead && game.player.health === 100 && game.world.day === 1, `day ${game.world.day}, health ${game.player.health}`);

  return results;
}
