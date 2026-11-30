// The night's threat: grey wolves that stalk the survivor, circle the firelight
// they fear, and bite when they get close. A wolf never knows about the DOM or
// the canvas; it only chases, lunges and takes damage.
import { CONFIG } from './config.js';
import { isNight, addFloater } from './world.js';

export function createWolfPack() {
  return { wolves: [], spawnTimer: 0, spawnedTonight: 0 };
}

export function spawnWolf(pack, world, player) {
  // Wolves slip in from the island's edge, on the far side from the player.
  const angle = Math.atan2(player.y - world.centerY, player.x - world.centerX) + Math.PI + (Math.random() - 0.5) * 1.6;
  const x = world.centerX + Math.cos(angle) * (CONFIG.islandRadiusX - 90);
  const y = world.centerY + Math.sin(angle) * (CONFIG.islandRadiusY - 90);
  const wolf = {
    x, y,
    health: CONFIG.wolfHealth,
    maxHealth: CONFIG.wolfHealth,
    biteTimer: 0,
    trappedTimer: 0,
    state: 'stalk', // stalk | circle | lunge | flee
    stateTimer: 1 + Math.random() * 2,
    phase: Math.random() * Math.PI * 2,
    howlTimer: 2 + Math.random() * 3,
  };
  pack.wolves.push(wolf);
  return wolf;
}

export function updateWolves(pack, world, player, buildings, dt, onBite) {
  const night = isNight(world);
  if (night) {
    const want = Math.min(CONFIG.wolvesPerNightBase + Math.floor(world.day / 2), 6);
    pack.spawnTimer -= dt;
    if (pack.spawnedTonight < want && pack.spawnTimer <= 0 && pack.wolves.length < want) {
      spawnWolf(pack, world, player);
      pack.spawnedTonight += 1;
      pack.spawnTimer = 4 + Math.random() * 4;
    }
  } else if (pack.spawnedTonight > 0) {
    pack.spawnedTonight = 0;
  }

  for (let i = pack.wolves.length - 1; i >= 0; i--) {
    const wolf = pack.wolves[i];
    if (wolf.health <= 0) {
      pack.wolves.splice(i, 1);
      continue;
    }
    if (wolf.trappedTimer > 0) {
      wolf.trappedTimer -= dt;
      continue;
    }
    if (wolf.biteTimer > 0) wolf.biteTimer -= dt;
    if (wolf.howlTimer > 0) wolf.howlTimer -= dt;
    wolf.stateTimer -= dt;

    const dx = player.x - wolf.x;
    const dy = player.y - wolf.y;
    const dist = Math.hypot(dx, dy) || 1;
    const repel = repelRadiusAt(buildings, wolf.x, wolf.y, player);

    if (!night && wolf.state !== 'flee') {
      wolf.state = 'flee';
      wolf.stateTimer = 6;
    }

    if (wolf.state === 'flee') {
      // Dawn breaks the hunt: wolves melt back into the treeline.
      const away = Math.atan2(wolf.y - world.centerY, wolf.x - world.centerX);
      wolf.x += Math.cos(away) * CONFIG.wolfSpeed * 1.15 * dt;
      wolf.y += Math.sin(away) * CONFIG.wolfSpeed * 1.15 * dt;
      if (Math.hypot(wolf.x - world.centerX, wolf.y - world.centerY) > CONFIG.islandRadiusX) {
        pack.wolves.splice(i, 1);
      }
      continue;
    }

    if (repel > 0 && dist < repel + 26) {
      // Firelight holds them: they pace the edge of the glow, waiting.
      wolf.state = 'circle';
      const tangent = Math.atan2(dy, dx) + Math.PI / 2;
      const orbit = Math.sin(wolf.phase + world.elapsed * 0.7) > 0 ? 1 : -1;
      wolf.x += Math.cos(tangent) * orbit * CONFIG.wolfSpeed * 0.55 * dt;
      wolf.y += Math.sin(tangent) * orbit * CONFIG.wolfSpeed * 0.55 * dt;
      // A bold wolf sometimes darts in through the light.
      if (wolf.stateTimer <= 0 && Math.random() < 0.3) {
        wolf.state = 'lunge';
        wolf.stateTimer = 0.9;
      }
      continue;
    }

    if (wolf.state === 'lunge' || dist < 240) {
      wolf.state = 'lunge';
      wolf.x += (dx / dist) * CONFIG.wolfSpeed * 1.25 * dt;
      wolf.y += (dy / dist) * CONFIG.wolfSpeed * 1.25 * dt;
      if (wolf.stateTimer <= 0) {
        wolf.state = 'stalk';
        wolf.stateTimer = 1 + Math.random() * 2;
      }
    } else {
      wolf.state = 'stalk';
      wolf.x += (dx / dist) * CONFIG.wolfSpeed * 0.8 * dt;
      wolf.y += (dy / dist) * CONFIG.wolfSpeed * 0.8 * dt;
    }

    // Blocked by a wooden wall: slide around it instead of passing through.
    for (const b of buildings) {
      if (b.kind !== 'wall') continue;
      const bd = Math.hypot(b.x - wolf.x, b.y - wolf.y);
      if (bd < CONFIG.wallRadius + 12 && bd > 0.01) {
        const push = (CONFIG.wallRadius + 12 - bd);
        wolf.x -= ((b.x - wolf.x) / bd) * push;
        wolf.y -= ((b.y - wolf.y) / bd) * push;
      }
    }
    // A snare trap snaps shut under a careless paw.
    for (const b of buildings) {
      if (b.kind !== 'trap' || b.used) continue;
      if (Math.hypot(b.x - wolf.x, b.y - wolf.y) < CONFIG.trapRadius) {
        b.used = true;
        wolf.trappedTimer = 3;
        damageWolf(wolf, CONFIG.trapDamage, world);
      }
    }

    if (dist < CONFIG.wolfAttackRange && wolf.biteTimer <= 0 && !player.dead) {
      wolf.biteTimer = CONFIG.wolfBiteCooldown;
      if (onBite) onBite(CONFIG.wolfBiteDamage);
    }
  }
}

// The strongest firelight keeping a wolf at bay at this spot: campfires,
// then a lit torch in the player's hand.
export function repelRadiusAt(buildings, x, y, player) {
  let best = 0;
  for (const b of buildings) {
    if (b.kind !== 'campfire') continue;
    if (Math.hypot(b.x - x, b.y - y) < CONFIG.campfireRepelRadius) {
      best = Math.max(best, CONFIG.campfireRepelRadius);
    }
  }
  if (player.torchLit && Math.hypot(player.x - x, player.y - y) < CONFIG.torchRepelRadius) {
    best = Math.max(best, CONFIG.torchRepelRadius);
  }
  return best;
}

export function nearestWolfInRange(pack, x, y, rangePx) {
  let best = null;
  let bestD = rangePx;
  for (const wolf of pack.wolves) {
    const d = Math.hypot(wolf.x - x, wolf.y - y);
    if (d < bestD) {
      bestD = d;
      best = wolf;
    }
  }
  return best;
}

export function damageWolf(wolf, amount, world) {
  wolf.health -= amount;
  addFloater(world, wolf.x, wolf.y - 24, `-${amount}`, '#ffb199');
}

export function wolvesRemaining(pack) {
  return pack.wolves.length;
}
