// Building: recipes, the build menu's state, ghost placement and what each
// structure does once it stands. The menu is canvas-drawn; this module only
// decides what can be built, where, and at what price.
import { CONFIG, RECIPES } from './config.js';
import { isLand } from './world.js';

export function createBuildState() {
  return {
    menuOpen: false,
    selectedRecipe: 0, // index into RECIPES, or -1 for none
    placing: false, // ghost follows the mouse, waiting for a click
    buildings: [], // { kind, x, y, used? }
  };
}

export function recipeById(id) {
  return RECIPES.find((r) => r.id === id);
}

export function canAfford(inventory, recipe) {
  return Object.entries(recipe.cost).every(([kind, n]) => (inventory[kind] || 0) >= n);
}

export function missingCost(inventory, recipe) {
  return Object.entries(recipe.cost)
    .filter(([kind, n]) => (inventory[kind] || 0) < n)
    .map(([kind, n]) => `${n - (inventory[kind] || 0)} ${{ wood: '木材', stone: '石头' }[kind]}`);
}

export function payCost(inventory, recipe) {
  for (const [kind, n] of Object.entries(recipe.cost)) inventory[kind] -= n;
}

// Is this a legal spot for a building? On land, clear of resources and other
// buildings, and not on top of the player.
export function placementOk(world, build, x, y, player) {
  if (!isLand(world, x, y)) return { ok: false, why: '只能建在陆地上' };
  if (Math.hypot(player.x - x, player.y - y) < 52) return { ok: false, why: '离自己太近了' };
  for (const b of build.buildings) {
    if (Math.hypot(b.x - x, b.y - y) < 56) return { ok: false, why: '这里已经有建筑了' };
  }
  for (const list of [world.trees, world.rocks, world.bushes]) {
    for (const r of list) {
      if (r.hits > 0 && Math.hypot(r.x - x, r.y - y) < 44) return { ok: false, why: '被树木挡住了' };
    }
  }
  return { ok: true };
}

export function placeBuilding(build, recipe, x, y, player) {
  payCost(player.inventory, recipe);
  const placed = { kind: recipe.id, x, y, used: false, lit: recipe.id === 'campfire' };
  build.buildings.push(placed);
  player.built += 1;
  if (recipe.id === 'torch') {
    player.inventory.torch += 1;
    player.torchLit = true;
  }
  return placed;
}

// Circles the player and the wolves must walk around.
export function wallBlockers(build) {
  return build.buildings
    .filter((b) => b.kind === 'wall')
    .map((b) => ({ x: b.x, y: b.y, r: CONFIG.wallRadius }));
}

export function nearestCampfire(build, x, y, rangePx) {
  let best = null;
  let bestD = rangePx;
  for (const b of build.buildings) {
    if (b.kind !== 'campfire') continue;
    const d = Math.hypot(b.x - x, b.y - y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

export function campfireLightSources(build, player) {
  const lights = build.buildings
    .filter((b) => b.kind === 'campfire')
    .map((b) => ({ x: b.x, y: b.y, radius: CONFIG.campfireLightRadius }));
  if (player.torchLit) {
    lights.push({ x: player.x, y: player.y, radius: CONFIG.torchLightRadius });
  }
  return lights;
}
