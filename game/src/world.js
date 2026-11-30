// The island itself: terrain, scattered resources, the day/night clock and the
// weather. Nothing here knows about the player; it only answers questions
// about the world ("is this spot land?", "what grows here?").
import { CONFIG } from './config.js';
import { createRng, range } from './rng.js';

export function createWorld(seed) {
  const rng = createRng(seed);
  const cx = CONFIG.worldWidth / 2;
  const cy = CONFIG.worldHeight / 2;

  const world = {
    seed,
    timeOfDay: 0.22, // 0 = dawn, 0.55 = dusk, 0.62..0.96 = night
    day: 1,
    elapsed: 0,
    raining: false,
    rainTimer: 40,
    clouds: [],
    trees: [],
    rocks: [],
    bushes: [],
    floaters: [],
    embers: [],
    centerX: cx,
    centerY: cy,
  };

  for (let i = 0; i < 9; i++) {
    world.clouds.push({
      x: rng() * CONFIG.worldWidth,
      y: rng() * CONFIG.worldHeight,
      scale: range(rng, 0.7, 1.6),
      speed: range(rng, 4, 11),
    });
  }

  const scatter = (count, minEdge) => {
    const spots = [];
    let guard = 0;
    while (spots.length < count && guard++ < count * 40) {
      const angle = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng());
      const x = cx + Math.cos(angle) * dist * (CONFIG.islandRadiusX - minEdge);
      const y = cy + Math.sin(angle) * dist * (CONFIG.islandRadiusY - minEdge);
      if (!isLand(world, x, y)) continue;
      if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < 74)) continue;
      spots.push({ x, y });
    }
    return spots;
  };

  for (const s of scatter(CONFIG.treeCount, 90)) {
    world.trees.push({ ...s, hits: CONFIG.treeHits, maxHits: CONFIG.treeHits, sway: rng() * Math.PI * 2, size: range(rng, 0.85, 1.25) });
  }
  for (const s of scatter(CONFIG.rockCount, 70)) {
    world.rocks.push({ ...s, hits: CONFIG.rockHits, maxHits: CONFIG.rockHits, size: range(rng, 0.8, 1.3), rot: rng() * Math.PI });
  }
  for (const s of scatter(CONFIG.bushCount, 80)) {
    world.bushes.push({ ...s, hits: CONFIG.bushHits, maxHits: CONFIG.bushHits, regrow: 0, size: range(rng, 0.85, 1.2) });
  }
  return world;
}

// Elliptical island: land inside the ellipse, sand near the rim, water outside.
export function isLand(world, x, y) {
  const dx = (x - world.centerX) / CONFIG.islandRadiusX;
  const dy = (y - world.centerY) / CONFIG.islandRadiusY;
  return dx * dx + dy * dy < 1;
}

export function isSand(world, x, y) {
  const dx = (x - world.centerX) / CONFIG.islandRadiusX;
  const dy = (y - world.centerY) / CONFIG.islandRadiusY;
  const d = dx * dx + dy * dy;
  return d >= 0.82 && d < 1;
}

export function isNight(world) {
  return world.timeOfDay >= CONFIG.nightStart && world.timeOfDay < CONFIG.nightEnd;
}

export function isDusk(world) {
  return world.timeOfDay >= CONFIG.duskStart && world.timeOfDay < CONFIG.nightStart;
}

export function isDawn(world) {
  return world.timeOfDay >= CONFIG.nightEnd || world.timeOfDay < 0.06;
}

// 0 = pitch dark, 1 = full daylight. Drives the night overlay and the lights.
export function daylightLevel(world) {
  const t = world.timeOfDay;
  if (t < 0.06) return 0.25 + (t / 0.06) * 0.75; // dawn brightens
  if (t < CONFIG.duskStart) return 1;
  if (t < CONFIG.nightStart) return 1 - ((t - CONFIG.duskStart) / (CONFIG.nightStart - CONFIG.duskStart)) * 0.75;
  if (t < CONFIG.nightEnd) return 0.25;
  return 0.25 + ((t - CONFIG.nightEnd) / 0.04) * 0.75; // last stretch of night lifts
}

export function timeLabel(world) {
  if (isDawn(world)) return '黎明';
  if (isNight(world)) return '深夜';
  if (isDusk(world)) return '黄昏';
  return '白天';
}

export function updateWorld(world, dt, onNewDay) {
  world.elapsed += dt;
  // A new day starts only when the clock actually crosses midnight: a tiny
  // step backwards (a first animation frame stamped before the script ran)
  // must never look like one.
  const next = world.timeOfDay + dt / CONFIG.dayLengthSeconds;
  if (next >= 1) {
    world.day += 1;
    if (onNewDay) onNewDay(world.day);
  }
  world.timeOfDay = ((next % 1) + 1) % 1;
  // Weather: rain comes and goes in slow spells.
  world.rainTimer -= dt;
  if (world.rainTimer <= 0) {
    world.raining = !world.raining;
    world.rainTimer = world.raining ? range(Math.random, 25, 45) : range(Math.random, 50, 110);
  }
  for (const cloud of world.clouds) {
    cloud.x += cloud.speed * dt;
    if (cloud.x > CONFIG.worldWidth + 220) cloud.x = -220;
  }
  for (const bush of world.bushes) {
    if (bush.hits <= 0 && bush.regrow > 0) {
      bush.regrow -= dt;
      if (bush.regrow <= 0) bush.hits = bush.maxHits;
    }
  }
  // Floating "+1 木材" texts rise and fade.
  for (let i = world.floaters.length - 1; i >= 0; i--) {
    const f = world.floaters[i];
    f.y -= 34 * dt;
    f.life -= dt;
    if (f.life <= 0) world.floaters.splice(i, 1);
  }
  // Campfire embers drift up.
  for (let i = world.embers.length - 1; i >= 0; i--) {
    const e = world.embers[i];
    e.y -= range(Math.random, 18, 40) * dt;
    e.x += Math.sin(e.life * 6 + e.seed) * 12 * dt;
    e.life -= dt;
    if (e.life <= 0) world.embers.splice(i, 1);
  }
}

export function addFloater(world, x, y, text, color) {
  world.floaters.push({ x, y, text, color: color || '#ffe9a8', life: 1.1 });
}

export function spawnEmber(world, x, y) {
  if (world.embers.length > 60) return;
  world.embers.push({ x: x + (Math.random() - 0.5) * 14, y, life: 0.9 + Math.random() * 0.7, seed: Math.random() * 10 });
}

// Nearest resource of any kind within range of a point, for click-to-gather.
export function nearestResource(world, x, y, rangePx) {
  let best = null;
  let bestD = rangePx;
  const consider = (list, kind) => {
    for (const r of list) {
      if (r.hits <= 0) continue;
      const d = Math.hypot(r.x - x, r.y - y);
      if (d < bestD) {
        bestD = d;
        best = { kind, node: r, dist: d };
      }
    }
  };
  consider(world.trees, 'tree');
  consider(world.rocks, 'rock');
  consider(world.bushes, 'bush');
  return best;
}
