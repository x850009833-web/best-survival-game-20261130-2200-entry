// The survivor: movement, health and hunger, the backpack, and every verb the
// player can do — gather, eat, swing the axe. The player never draws itself
// and never touches the DOM; render.js does that.
import { CONFIG } from './config.js';
import { isLand, nearestResource, addFloater } from './world.js';
import { nearestWolfInRange, damageWolf } from './enemies.js';

export function createPlayer(world) {
  return {
    x: world.centerX + 40,
    y: world.centerY + 30,
    vx: 0,
    vy: 0,
    facing: 1, // 1 = right, -1 = left
    health: CONFIG.playerMaxHealth,
    hunger: CONFIG.playerMaxHunger,
    inventory: { wood: 0, stone: 0, berry: 0, torch: 0 },
    selectedSlot: 0, // 0 wood, 1 stone, 2 berry, 3 torch
    torchLit: false,
    swingTimer: 0,
    swingAngle: 0,
    hurtTimer: 0,
    dead: false,
    daysSurvived: 0,
    wolvesDefeated: 0,
    gathered: 0,
    built: 0,
    moving: false,
    walkPhase: 0,
  };
}

export function movePlayer(player, input, dt, blockers, world) {
  if (player.dead) return;
  let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  const len = Math.hypot(dx, dy);
  if (len > 0) {
    dx /= len;
    dy /= len;
    player.moving = true;
    player.walkPhase += dt * 11;
    if (dx !== 0) player.facing = dx > 0 ? 1 : -1;
  } else {
    player.moving = false;
  }
  const speed = CONFIG.playerSpeed * (player.hunger <= 0 ? 0.75 : 1);
  const nx = player.x + dx * speed * dt;
  const ny = player.y + dy * speed * dt;
  // Stay on the island and out of walls.
  if (isLand(world, nx, player.y) && !hitsBlocker(blockers, nx, player.y, CONFIG.playerRadius)) player.x = nx;
  if (isLand(world, player.x, ny) && !hitsBlocker(blockers, player.x, ny, CONFIG.playerRadius)) player.y = ny;
  player.x = Math.max(24, Math.min(CONFIG.worldWidth - 24, player.x));
  player.y = Math.max(24, Math.min(CONFIG.worldHeight - 24, player.y));
}

function hitsBlocker(blockers, x, y, radius) {
  for (const b of blockers) {
    if (Math.hypot(b.x - x, b.y - y) < b.r + radius) return true;
  }
  return false;
}

// Hunger ticks down; an empty stomach eats health. A campfire nearby heals.
export function updateVitals(player, world, nearCampfire, dt) {
  if (player.dead) return;
  player.hunger = Math.max(0, player.hunger - CONFIG.hungerDrainPerSecond * dt * (world.raining ? 1.15 : 1));
  if (player.hunger <= 0) {
    player.health -= CONFIG.starveDamagePerSecond * dt;
  }
  if (nearCampfire && player.health < CONFIG.playerMaxHealth) {
    player.health = Math.min(CONFIG.playerMaxHealth, player.health + CONFIG.campfireHealPerSecond * dt);
  }
  if (player.swingTimer > 0) player.swingTimer -= dt;
  if (player.hurtTimer > 0) player.hurtTimer -= dt;
  if (player.health <= 0) {
    player.health = 0;
    player.dead = true;
  }
}

export function hurtPlayer(player, amount, world) {
  if (player.dead || player.hurtTimer > 0.25) return;
  player.health = Math.max(0, player.health - amount);
  player.hurtTimer = 0.6;
  addFloater(world, player.x, player.y - 30, `-${amount}`, '#ff7a6b');
  if (player.health <= 0) player.dead = true;
}

// Swing the axe at a world point: gather a resource, or hit a wolf.
export function swingAt(player, world, enemies, wx, wy, sfx) {
  if (player.dead || player.swingTimer > 0) return 'cooldown';
  player.swingTimer = CONFIG.swingCooldown;
  player.swingAngle = Math.atan2(wy - player.y, wx - player.x);
  // Wolves first: the threat is what the click means in a fight. The wolf must
  // be near the click and within the player's reach.
  const wolf = nearestWolfInRange(enemies, wx, wy, CONFIG.attackRange + 26);
  if (wolf && Math.hypot(wolf.x - player.x, wolf.y - player.y) <= CONFIG.attackRange + 46) {
    damageWolf(wolf, 34, world);
    if (sfx) sfx('hit');
    return 'attack';
  }
  const res = nearestResource(world, wx, wy, CONFIG.gatherRange);
  if (res && Math.hypot(res.node.x - player.x, res.node.y - player.y) <= CONFIG.gatherRange + 30) {
    res.node.hits -= 1;
    const yieldKind = res.kind === 'tree' ? 'wood' : res.kind === 'rock' ? 'stone' : 'berry';
    player.inventory[yieldKind] += 1;
    player.gathered += 1;
    addFloater(world, res.node.x, res.node.y - 26, '+1 ' + ({ wood: '木材', stone: '石头', berry: '浆果' })[yieldKind], '#ffe9a8');
    if (res.kind === 'bush' && res.node.hits <= 0) res.node.regrow = 55;
    if (sfx) sfx(res.kind === 'tree' ? 'chop' : res.kind === 'rock' ? 'mine' : 'pick');
    return 'gather';
  }
  if (res || wolf) {
    addFloater(world, player.x, player.y - 30, '太远了，走近一点', '#cfd8e3');
    return 'toofar';
  }
  if (sfx) sfx('swing');
  return 'miss';
}

export function eatBerry(player, world, sfx) {
  if (player.dead) return false;
  if (player.inventory.berry <= 0) return false;
  if (player.hunger >= CONFIG.playerMaxHunger && player.health >= CONFIG.playerMaxHealth) return false;
  player.inventory.berry -= 1;
  player.hunger = Math.min(CONFIG.playerMaxHunger, player.hunger + 26);
  player.health = Math.min(CONFIG.playerMaxHealth, player.health + 4);
  addFloater(world, player.x, player.y - 30, '+26 饱食', '#9be28a');
  if (sfx) sfx('eat');
  return true;
}

export function toggleTorch(player, sfx) {
  if (player.inventory.torch <= 0) return false;
  player.torchLit = !player.torchLit;
  if (sfx) sfx('torch');
  return true;
}

export function score(player, world) {
  return world.day * 100 + player.wolvesDefeated * 50 + player.built * 25 + player.gathered * 2;
}
