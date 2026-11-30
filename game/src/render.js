// Every pixel the player sees: the island, its creatures and buildings, the
// day/night light, the weather, and the HUD. The renderer reads game state
// and draws it; it never changes the simulation.
import { CONFIG, RECIPES, RESOURCE_NAMES } from './config.js';
import { daylightLevel, isNight, isDusk, isDawn, timeLabel, isSand } from './world.js';
import { campfireLightSources, nearestCampfire, recipeById, canAfford, missingCost } from './crafting.js';

let darknessCanvas = null;

export function createCamera() {
  return { x: 0, y: 0 };
}

export function updateCamera(camera, player) {
  const targetX = player.x - CONFIG.viewWidth / 2;
  const targetY = player.y - CONFIG.viewHeight / 2;
  camera.x += (targetX - camera.x) * 0.12;
  camera.y += (targetY - camera.y) * 0.12;
  camera.x = Math.max(-140, Math.min(CONFIG.worldWidth - CONFIG.viewWidth + 140, camera.x));
  camera.y = Math.max(-140, Math.min(CONFIG.worldHeight - CONFIG.viewHeight + 140, camera.y));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function render(ctx, game) {
  const { world, player, camera } = game;
  ctx.clearRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  ctx.save();
  ctx.translate(-Math.round(camera.x), -Math.round(camera.y));
  drawWater(ctx, world, camera);
  drawIsland(ctx, world, camera);
  drawResources(ctx, world, camera);
  drawBuildings(ctx, game);
  drawWolves(ctx, game);
  drawPlayer(ctx, game);
  drawFloaters(ctx, world);
  drawGhostPreview(ctx, game);
  ctx.restore();
  drawLighting(ctx, game);
  drawWeather(ctx, game);
  drawHud(ctx, game);
  if (game.state === 'title') drawTitleScreen(ctx, game);
  if (game.state === 'dead') drawDeathScreen(ctx, game);
  if (game.state === 'paused') drawPausedScreen(ctx, game);
}

// ---- terrain ----

function drawWater(ctx, world, camera) {
  const vw = CONFIG.viewWidth;
  const vh = CONFIG.viewHeight;
  const x0 = camera.x - 40;
  const y0 = camera.y - 40;
  const grad = ctx.createLinearGradient(0, y0, 0, y0 + vh + 80);
  grad.addColorStop(0, '#1d6f8e');
  grad.addColorStop(1, '#155a78');
  ctx.fillStyle = grad;
  ctx.fillRect(x0, y0, vw + 80, vh + 80);
  // Slow wave rings around the island.
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  const t = world.elapsed;
  for (let i = 0; i < 5; i++) {
    const p = ((t * 0.05 + i / 5) % 1);
    ctx.beginPath();
    ctx.ellipse(world.centerX, world.centerY, CONFIG.islandRadiusX + 30 + p * 90, CONFIG.islandRadiusY + 30 + p * 70, 0, 0, Math.PI * 2);
    ctx.globalAlpha = 0.16 * (1 - p);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawIsland(ctx, world, camera) {
  // Sand rim.
  ctx.fillStyle = '#e3c98f';
  ctx.beginPath();
  ctx.ellipse(world.centerX, world.centerY, CONFIG.islandRadiusX, CONFIG.islandRadiusY, 0, 0, Math.PI * 2);
  ctx.fill();
  // Grass heart.
  const grad = ctx.createRadialGradient(world.centerX, world.centerY, 120, world.centerX, world.centerY, CONFIG.islandRadiusX * 0.92);
  grad.addColorStop(0, '#5d9b4a');
  grad.addColorStop(0.7, '#4f8a41');
  grad.addColorStop(1, '#6fa055');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(world.centerX, world.centerY, CONFIG.islandRadiusX * 0.9, CONFIG.islandRadiusY * 0.88, 0, 0, Math.PI * 2);
  ctx.fill();
  // Grass tufts and pebbles, seeded so they never wander.
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  ctx.strokeStyle = 'rgba(30,80,30,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 260; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd());
    const x = world.centerX + Math.cos(a) * d * CONFIG.islandRadiusX * 0.86;
    const y = world.centerY + Math.sin(a) * d * CONFIG.islandRadiusY * 0.84;
    if (x < camera.x - 40 || x > camera.x + CONFIG.viewWidth + 40) continue;
    if (y < camera.y - 40 || y > camera.y + CONFIG.viewHeight + 40) continue;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 3, y - 6);
    ctx.moveTo(x + 5, y);
    ctx.lineTo(x + 8, y - 5);
    ctx.stroke();
  }
  // A dirt clearing where the survivor washed up.
  ctx.fillStyle = 'rgba(190,160,110,0.5)';
  ctx.beginPath();
  ctx.ellipse(world.centerX + 40, world.centerY + 30, 90, 60, 0.3, 0, Math.PI * 2);
  ctx.fill();
}

// ---- resources ----

function drawResources(ctx, world, camera) {
  for (const tree of world.trees) {
    if (!onScreen(tree, camera)) continue;
    drawPine(ctx, tree, world.elapsed);
  }
  for (const rock of world.rocks) {
    if (!onScreen(rock, camera)) continue;
    drawRock(ctx, rock);
  }
  for (const bush of world.bushes) {
    if (!onScreen(bush, camera)) continue;
    drawBerryBush(ctx, bush);
  }
}

function onScreen(o, camera) {
  return o.x > camera.x - 90 && o.x < camera.x + CONFIG.viewWidth + 90
    && o.y > camera.y - 90 && o.y < camera.y + CONFIG.viewHeight + 90;
}

function drawPine(ctx, tree, elapsed) {
  const sway = Math.sin(elapsed * 0.9 + tree.sway) * 0.03;
  const s = tree.size;
  const damaged = tree.hits < tree.maxHits;
  ctx.save();
  ctx.translate(tree.x, tree.y);
  ctx.rotate(sway);
  ctx.fillStyle = '#6b4a2f';
  ctx.fillRect(-4 * s, -6 * s, 8 * s, 14 * s);
  const greens = damaged ? ['#3d6b33', '#35602c'] : ['#2f7a35', '#37903f', '#41a04a'];
  for (let i = 0; i < greens.length; i++) {
    ctx.fillStyle = greens[i];
    const w = (44 - i * 11) * s;
    const y = -8 * s - i * 20 * s;
    ctx.beginPath();
    ctx.moveTo(-w / 2, y);
    ctx.lineTo(0, y - 30 * s);
    ctx.lineTo(w / 2, y);
    ctx.closePath();
    ctx.fill();
  }
  if (damaged) {
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-14 * s, -10 * s);
    ctx.lineTo(14 * s, -34 * s);
    ctx.stroke();
  }
  ctx.restore();
  drawHealthPips(ctx, tree.x, tree.y - 62 * s, tree.hits, tree.maxHits);
}

function drawRock(ctx, rock) {
  ctx.save();
  ctx.translate(rock.x, rock.y);
  ctx.rotate(rock.rot);
  const s = rock.size;
  ctx.fillStyle = '#8d8d94';
  ctx.beginPath();
  ctx.moveTo(-22 * s, 8 * s);
  ctx.lineTo(-14 * s, -14 * s);
  ctx.lineTo(6 * s, -18 * s);
  ctx.lineTo(22 * s, -4 * s);
  ctx.lineTo(16 * s, 10 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a9a9b0';
  ctx.beginPath();
  ctx.moveTo(-14 * s, -14 * s);
  ctx.lineTo(6 * s, -18 * s);
  ctx.lineTo(12 * s, -6 * s);
  ctx.lineTo(-6 * s, -2 * s);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  drawHealthPips(ctx, rock.x, rock.y - 28 * rock.size, rock.hits, rock.maxHits);
}

function drawBerryBush(ctx, bush) {
  const s = bush.size;
  ctx.fillStyle = '#2c6b2f';
  for (const [ox, oy, r] of [[-12, 0, 14], [10, -4, 15], [0, -10, 13], [2, 6, 12]]) {
    ctx.beginPath();
    ctx.arc(bush.x + ox * s, bush.y + oy * s, r * s, 0, Math.PI * 2);
    ctx.fill();
  }
  // Berries left on the bush show how much food is still there.
  ctx.fillStyle = '#e8452c';
  const spots = [[-14, -6], [8, -12], [12, 4], [-2, -14], [0, 8]];
  for (let i = 0; i < bush.hits; i++) {
    const [ox, oy] = spots[i * 2] || spots[i];
    ctx.beginPath();
    ctx.arc(bush.x + ox * s, bush.y + oy * s, 4.5 * s, 0, Math.PI * 2);
    ctx.fill();
  }
  if (bush.hits <= 0 && bush.regrow > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('生长中…', bush.x, bush.y - 24);
  }
}

function drawHealthPips(ctx, x, y, hits, maxHits) {
  if (hits >= maxHits) return;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(x - 14, y, 28, 5);
  ctx.fillStyle = '#ffd34d';
  ctx.fillRect(x - 13, y + 1, 26 * (hits / maxHits), 3);
}

// ---- buildings ----

function drawBuildings(ctx, game) {
  const { world, build } = game;
  for (const b of build.buildings) {
    if (b.kind === 'campfire') drawCampfire(ctx, b, world.elapsed);
    if (b.kind === 'wall') drawWall(ctx, b);
    if (b.kind === 'trap') drawTrap(ctx, b);
  }
}

function drawCampfire(ctx, b, elapsed) {
  // Stone ring.
  ctx.fillStyle = '#7d7d84';
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(b.x + Math.cos(a) * 20, b.y + Math.sin(a) * 14, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Crossed logs.
  ctx.strokeStyle = '#5a3a22';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(b.x - 12, b.y - 6);
  ctx.lineTo(b.x + 12, b.y + 6);
  ctx.moveTo(b.x + 12, b.y - 6);
  ctx.lineTo(b.x - 12, b.y + 6);
  ctx.stroke();
  // Flame: three licking tongues, animated.
  const flick = Math.sin(elapsed * 11 + b.x) * 3;
  const flame = (w, h, color) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(b.x - w / 2, b.y);
    ctx.quadraticCurveTo(b.x - w / 2, b.y - h * 0.7, b.x + flick * 0.4, b.y - h);
    ctx.quadraticCurveTo(b.x + w / 2, b.y - h * 0.7, b.x + w / 2, b.y);
    ctx.closePath();
    ctx.fill();
  };
  flame(26, 34, '#ff7a1a');
  flame(18, 26, '#ffb52e');
  flame(10, 16, '#ffe98a');
}

function drawWall(ctx, b) {
  ctx.fillStyle = '#7a5230';
  for (let i = -1; i <= 1; i++) {
    const x = b.x + i * 15;
    ctx.beginPath();
    ctx.moveTo(x - 7, b.y + 14);
    ctx.lineTo(x - 7, b.y - 16);
    ctx.lineTo(x, b.y - 26);
    ctx.lineTo(x + 7, b.y - 16);
    ctx.lineTo(x + 7, b.y + 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#5a3a22';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

function drawTrap(ctx, b) {
  ctx.fillStyle = b.used ? '#5c5c60' : '#8a6a3f';
  ctx.beginPath();
  ctx.arc(b.x, b.y, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = b.used ? '#3a3a3e' : '#e8d28a';
  ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(b.x + Math.cos(a) * 8, b.y + Math.sin(a) * 8);
    ctx.lineTo(b.x + Math.cos(a) * 19, b.y + Math.sin(a) * 19);
    ctx.stroke();
  }
  if (!b.used) {
    ctx.fillStyle = '#ff5a3c';
    ctx.beginPath();
    ctx.arc(b.x, b.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---- wolves ----

function drawWolves(ctx, game) {
  for (const wolf of game.pack.wolves) {
    drawWolf(ctx, wolf, game.world, game.player);
  }
}

function drawWolf(ctx, wolf, world, player) {
  const moving = wolf.state === 'stalk' || wolf.state === 'lunge' || wolf.state === 'flee';
  const bob = moving ? Math.sin(world.elapsed * 10 + wolf.phase) * 2 : 0;
  // Wolves face the player; fleeing ones face away from the island centre.
  const facing = wolf.state === 'flee'
    ? (wolf.x > world.centerX ? 1 : -1)
    : (player.x >= wolf.x ? 1 : -1);
  ctx.save();
  ctx.translate(wolf.x, wolf.y + bob);
  ctx.scale(facing, 1);
  // Tail.
  ctx.strokeStyle = '#5a5a60';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-20, -2);
  ctx.quadraticCurveTo(-32, -8 + bob, -30, 4);
  ctx.stroke();
  // Body.
  ctx.fillStyle = '#6e6e75';
  ctx.beginPath();
  ctx.ellipse(0, 0, 26, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7d7d84';
  ctx.beginPath();
  ctx.ellipse(-2, -4, 18, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  // Head + snout.
  ctx.fillStyle = '#6e6e75';
  ctx.beginPath();
  ctx.arc(24, -6, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(24, -14);
  ctx.lineTo(34, -4);
  ctx.lineTo(24, -2);
  ctx.closePath();
  ctx.fill();
  // Ears.
  ctx.fillStyle = '#56565c';
  ctx.beginPath();
  ctx.moveTo(18, -14);
  ctx.lineTo(21, -24);
  ctx.lineTo(26, -14);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(27, -14);
  ctx.lineTo(30, -23);
  ctx.lineTo(34, -13);
  ctx.closePath();
  ctx.fill();
  // Eye: red at night, amber by day.
  ctx.fillStyle = isNight(world) ? '#ff3b30' : '#ffb52e';
  ctx.beginPath();
  ctx.arc(27, -8, 2.6, 0, Math.PI * 2);
  ctx.fill();
  // Legs.
  ctx.strokeStyle = '#56565c';
  ctx.lineWidth = 4;
  const step = moving ? Math.sin(world.elapsed * 12 + wolf.phase) * 5 : 0;
  for (const [lx, off] of [[-14, step], [-6, -step], [10, -step], [18, step]]) {
    ctx.beginPath();
    ctx.moveTo(lx, 8);
    ctx.lineTo(lx + off * 0.4, 18);
    ctx.stroke();
  }
  ctx.restore();
  // Health bar when hurt; a "!" when circling the fire.
  if (wolf.health < wolf.maxHealth) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(wolf.x - 20, wolf.y - 34, 40, 5);
    ctx.fillStyle = '#ff5a4d';
    ctx.fillRect(wolf.x - 19, wolf.y - 33, 38 * (wolf.health / wolf.maxHealth), 3);
  }
  if (wolf.state === 'circle') {
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', wolf.x, wolf.y - 38);
  }
  if (wolf.trappedTimer > 0) {
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('被困住了！', wolf.x, wolf.y - 40);
  }
}

// ---- player ----

function drawPlayer(ctx, game) {
  const { player, world } = game;
  const bob = player.moving ? Math.abs(Math.sin(player.walkPhase)) * 3 : 0;
  const blink = player.hurtTimer > 0 && Math.floor(world.elapsed * 16) % 2 === 0;
  ctx.save();
  ctx.translate(player.x, player.y - bob);
  if (blink) ctx.globalAlpha = 0.45;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(0, 16 + bob, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Legs.
  ctx.strokeStyle = '#3a2c1e';
  ctx.lineWidth = 6;
  const step = player.moving ? Math.sin(player.walkPhase) * 6 : 0;
  ctx.beginPath();
  ctx.moveTo(-4, 6);
  ctx.lineTo(-4 + step, 16);
  ctx.moveTo(4, 6);
  ctx.lineTo(4 - step, 16);
  ctx.stroke();
  // Body: rust-orange hooded coat.
  ctx.fillStyle = '#c65a1e';
  ctx.beginPath();
  ctx.ellipse(0, -2, 13, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#a84a16';
  ctx.fillRect(-13, -2, 26, 6);
  // Head + hood.
  ctx.fillStyle = '#e8b98a';
  ctx.beginPath();
  ctx.arc(0, -20, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c65a1e';
  ctx.beginPath();
  ctx.arc(0, -22, 11, Math.PI, 0);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-11, -22);
  ctx.lineTo(-13, -8);
  ctx.lineTo(-6, -16);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(11, -22);
  ctx.lineTo(13, -8);
  ctx.lineTo(6, -16);
  ctx.closePath();
  ctx.fill();
  // Axe: rests on the shoulder, swings on attack.
  const swing = player.swingTimer > 0 ? Math.sin((1 - player.swingTimer / CONFIG.swingCooldown) * Math.PI) * -1.9 : -0.5;
  ctx.save();
  ctx.translate(10 * player.facing, -6);
  ctx.rotate(player.facing * swing);
  ctx.strokeStyle = '#6b4a2f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -22);
  ctx.stroke();
  ctx.fillStyle = '#c9c9cf';
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(12 * player.facing, -18);
  ctx.lineTo(0, -12);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Torch glow in hand.
  if (player.torchLit) {
    ctx.fillStyle = '#ffb52e';
    ctx.beginPath();
    ctx.arc(-12 * player.facing, -10, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe98a';
    ctx.beginPath();
    ctx.arc(-12 * player.facing, -12, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Name tag + hurt flash ring.
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('阿烬', player.x, player.y - 40);
}

// ---- floaters & ghost ----

function drawFloaters(ctx, world) {
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  for (const f of world.floaters) {
    ctx.globalAlpha = Math.min(1, f.life);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
}

function drawGhostPreview(ctx, game) {
  const { build, input, player, world } = game;
  if (!build.placing) return;
  const recipe = RECIPES[build.selectedRecipe];
  if (!recipe) return;
  const x = input.mouseWorldX;
  const y = input.mouseWorldY;
  const check = game.checkPlacement(x, y);
  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.translate(x, y);
  if (recipe.id === 'campfire') {
    ctx.fillStyle = check.ok ? '#ff7a1a' : '#888';
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
  } else if (recipe.id === 'wall') {
    ctx.fillStyle = check.ok ? '#7a5230' : '#888';
    ctx.fillRect(-21, -26, 42, 40);
  } else {
    ctx.fillStyle = check.ok ? '#8a6a3f' : '#888';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = check.ok ? '#7dff8a' : '#ff5a4d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(check.ok ? '点击放置' : check.why, x, y - 40);
}

// ---- lighting ----

function drawLighting(ctx, game) {
  const { world, player, build } = game;
  const light = daylightLevel(world);
  const darkness = (1 - light) * 0.78;
  if (darkness <= 0.02 && !world.raining) return;
  if (!darknessCanvas) {
    darknessCanvas = document.createElement('canvas');
    darknessCanvas.width = CONFIG.viewWidth;
    darknessCanvas.height = CONFIG.viewHeight;
  }
  const dctx = darknessCanvas.getContext('2d');
  dctx.clearRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  dctx.fillStyle = `rgba(8, 14, 42, ${darkness})`;
  dctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  if (world.raining) {
    dctx.fillStyle = 'rgba(40, 60, 90, 0.12)';
    dctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  }
  // Punch warm holes where the fires burn.
  dctx.globalCompositeOperation = 'destination-out';
  const camera = game.camera;
  for (const lightSrc of campfireLightSources(build, player)) {
    const sx = lightSrc.x - camera.x;
    const sy = lightSrc.y - camera.y;
    const grad = dctx.createRadialGradient(sx, sy, 10, sx, sy, lightSrc.radius);
    grad.addColorStop(0, 'rgba(0,0,0,0.95)');
    grad.addColorStop(0.6, 'rgba(0,0,0,0.55)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = grad;
    dctx.beginPath();
    dctx.arc(sx, sy, lightSrc.radius, 0, Math.PI * 2);
    dctx.fill();
  }
  // A faint ring of sight around the survivor even in the dark.
  const px = player.x - camera.x;
  const py = player.y - camera.y;
  const pgrad = dctx.createRadialGradient(px, py, 8, px, py, 90);
  pgrad.addColorStop(0, 'rgba(0,0,0,0.5)');
  pgrad.addColorStop(1, 'rgba(0,0,0,0)');
  dctx.fillStyle = pgrad;
  dctx.beginPath();
  dctx.arc(px, py, 90, 0, Math.PI * 2);
  dctx.fill();
  dctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(darknessCanvas, 0, 0);
  // Warm tint over each fire so the glow feels like firelight, not a hole.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const lightSrc of campfireLightSources(build, player)) {
    const sx = lightSrc.x - camera.x;
    const sy = lightSrc.y - camera.y;
    const flicker = 0.85 + Math.sin(world.elapsed * 9 + lightSrc.x) * 0.1;
    const grad = ctx.createRadialGradient(sx, sy, 4, sx, sy, lightSrc.radius * 0.7 * flicker);
    grad.addColorStop(0, 'rgba(255,150,40,0.20)');
    grad.addColorStop(1, 'rgba(255,150,40,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, lightSrc.radius * 0.7 * flicker, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---- weather ----

function drawWeather(ctx, game) {
  const { world } = game;
  // Drifting clouds soften the daylight.
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  for (const cloud of world.clouds) {
    const sx = cloud.x - game.camera.x;
    const sy = cloud.y - game.camera.y;
    if (sx < -260 || sx > CONFIG.viewWidth + 260 || sy < -120 || sy > CONFIG.viewHeight + 120) continue;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 120 * cloud.scale, 34 * cloud.scale, 0, 0, Math.PI * 2);
    ctx.ellipse(sx + 60 * cloud.scale, sy + 10, 80 * cloud.scale, 26 * cloud.scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!world.raining) return;
  ctx.strokeStyle = 'rgba(180,200,230,0.5)';
  ctx.lineWidth = 1.5;
  const t = world.elapsed * 900;
  for (let i = 0; i < 90; i++) {
    const x = ((i * 137 + t) % (CONFIG.viewWidth + 60)) - 30;
    const y = (i * 211 + t * 1.6) % (CONFIG.viewHeight + 40);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 6, y + 16);
    ctx.stroke();
  }
}

// ---- HUD ----

function drawHud(ctx, game) {
  const { player, world, build } = game;
  drawVitalsPanel(ctx, player, world);
  drawDayDial(ctx, world);
  drawScorePanel(ctx, player, world);
  drawHotbar(ctx, player);
  drawHints(ctx, game);
  drawToasts(ctx, game);
  if (build.menuOpen) drawBuildMenu(ctx, game);
  if (build.placing) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, CONFIG.viewWidth / 2 - 150, CONFIG.viewHeight - 132, 300, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('选择位置放置 · 右键 / Esc 取消', CONFIG.viewWidth / 2, CONFIG.viewHeight - 112);
  }
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(12, 20, 28, 0.72)';
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawVitalsPanel(ctx, player, world) {
  panel(ctx, 14, 14, 268, 84);
  // Health.
  ctx.fillStyle = '#ff5a4d';
  ctx.font = 'bold 13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('♥ 生命', 26, 36);
  bar(ctx, 92, 24, 168, 14, player.health / 100, '#ff5a4d', '#3a1512');
  ctx.fillStyle = '#fff';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.ceil(player.health)}`, 268, 36);
  // Hunger.
  ctx.fillStyle = '#ffb52e';
  ctx.textAlign = 'left';
  ctx.fillText('◉ 饥饿', 26, 62);
  bar(ctx, 92, 50, 168, 14, player.hunger / 100, '#ffb52e', '#3a2a10');
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.ceil(player.hunger)}`, 268, 62);
  // Low warnings.
  if (player.hunger < 25) {
    ctx.fillStyle = '#ffb52e';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('⚠ 很饿了，吃点浆果！', 26, 88);
  } else if (player.health < 30) {
    ctx.fillStyle = '#ff5a4d';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('⚠ 生命垂危，靠近篝火！', 26, 88);
  }
}

function bar(ctx, x, y, w, h, frac, color, bg) {
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  if (frac > 0) {
    ctx.fillStyle = color;
    roundRect(ctx, x, y, Math.max(h, w * Math.min(1, frac)), h, h / 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.stroke();
}

function drawDayDial(ctx, world) {
  const cx = CONFIG.viewWidth / 2;
  panel(ctx, cx - 130, 14, 260, 78);
  const label = `第 ${world.day} 天 · ${timeLabel(world)}`;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, 36);
  // Sun/moon arc, drawn below the label so the travelling dot never covers it.
  const ax = cx;
  const ay = 92;
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(ax, ay, 30, Math.PI, 0);
  ctx.stroke();
  const t = world.timeOfDay;
  const ang = Math.PI + t * Math.PI;
  const dx = ax + Math.cos(ang) * 30;
  const dy = ay + Math.sin(ang) * 30;
  ctx.fillStyle = isNight(world) ? '#f4f1de' : '#ffd34d';
  ctx.beginPath();
  ctx.arc(dx, dy, 7, 0, Math.PI * 2);
  ctx.fill();
  if (world.raining) {
    ctx.fillStyle = '#9fc3e8';
    ctx.font = '12px sans-serif';
    ctx.fillText('☂ 下雨 · 饥饿更快', cx, 56);
  }
}

function drawScorePanel(ctx, player, world) {
  const score = world.day * 100 + player.wolvesDefeated * 50 + player.built * 25 + player.gathered * 2;
  panel(ctx, CONFIG.viewWidth - 214, 14, 200, 84);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`得分 ${score}`, CONFIG.viewWidth - 200, 36);
  ctx.fillStyle = '#fff';
  ctx.font = '13px sans-serif';
  ctx.fillText(`🐺 击退 ${player.wolvesDefeated}`, CONFIG.viewWidth - 200, 58);
  ctx.fillText(`🔨 建造 ${player.built} · 采集 ${player.gathered}`, CONFIG.viewWidth - 200, 80);
}

function drawHotbar(ctx, player) {
  const slots = [
    { kind: 'wood', icon: '🪵', label: '木材' },
    { kind: 'stone', icon: '🪨', label: '石头' },
    { kind: 'berry', icon: '🫐', label: '浆果' },
    { kind: 'torch', icon: '🔥', label: '火把' },
  ];
  const w = 64;
  const h = 72;
  const gap = 8;
  const total = slots.length * w + (slots.length - 1) * gap;
  const x0 = (CONFIG.viewWidth - total) / 2;
  const y0 = CONFIG.viewHeight - 86;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('背包', CONFIG.viewWidth / 2, y0 - 8);
  slots.forEach((slot, i) => {
    const x = x0 + i * (w + gap);
    const selected = player.selectedSlot === i;
    ctx.fillStyle = selected ? 'rgba(255, 211, 77, 0.28)' : 'rgba(12, 20, 28, 0.72)';
    roundRect(ctx, x, y0, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd34d' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = selected ? 2.5 : 1.5;
    ctx.stroke();
    ctx.font = '26px sans-serif';
    ctx.fillText(slot.icon, x + w / 2, y0 + 32);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`${slot.label} ×${player.inventory[slot.kind]}`, x + w / 2, y0 + 52);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '11px sans-serif';
    ctx.fillText(`[${i + 1}]`, x + w / 2, y0 + 12);
    if (slot.kind === 'berry' && player.inventory.berry > 0) {
      ctx.fillStyle = '#9be28a';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('点我吃', x + w / 2, y0 + 66);
    }
    if (slot.kind === 'torch' && player.torchLit) {
      ctx.fillStyle = '#ffb52e';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('已点燃', x + w / 2, y0 + 66);
    }
  });
}

function drawHints(ctx, game) {
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '12px sans-serif';
  ctx.textAlign = 'left';
  const lines = [
    'WASD 移动 · 鼠标点击采集 / 攻击',
    'B 建造 · E 吃浆果 · 数字键选物品',
  ];
  if (game.state === 'playing') {
    ctx.fillText(lines[0], 16, CONFIG.viewHeight - 40);
    ctx.fillText(lines[1], 16, CONFIG.viewHeight - 22);
  }
}

function drawToasts(ctx, game) {
  ctx.textAlign = 'center';
  let y = 102;
  for (const toast of game.toasts) {
    ctx.globalAlpha = Math.min(1, toast.life);
    ctx.fillStyle = 'rgba(12,20,28,0.8)';
    const w = ctx.measureText(toast.text).width + 28;
    roundRect(ctx, CONFIG.viewWidth / 2 - w / 2, y, w, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(toast.text, CONFIG.viewWidth / 2, y + 20);
    y += 36;
  }
  ctx.globalAlpha = 1;
}

function drawBuildMenu(ctx, game) {
  const { player } = game;
  const x = CONFIG.viewWidth - 300;
  const y = 108;
  const w = 286;
  const rowH = 62;
  const h = 40 + RECIPES.length * rowH + 12;
  panel(ctx, x, y, w, h);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('🔨 建造菜单  [B 关闭]', x + 14, y + 26);
  RECIPES.forEach((recipe, i) => {
    const ry = y + 40 + i * rowH;
    const afford = canAfford(player.inventory, recipe);
    const selected = game.build.selectedRecipe === i;
    ctx.fillStyle = selected ? 'rgba(255,211,77,0.22)' : 'rgba(255,255,255,0.05)';
    roundRect(ctx, x + 8, ry, w - 16, rowH - 8, 8);
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd34d' : 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = afford ? '#fff' : '#9a9a9a';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(`${i + 1} · ${recipe.name}`, x + 20, ry + 20);
    ctx.fillStyle = afford ? '#9be28a' : '#ff8a7a';
    ctx.font = '12px sans-serif';
    const cost = Object.entries(recipe.cost).map(([k, n]) => `${n} ${RESOURCE_NAMES[k]}`).join(' + ');
    ctx.fillText(afford ? `需要：${cost}` : `缺少：${missingCost(player.inventory, recipe).join('、')}`, x + 20, ry + 38);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '11px sans-serif';
    ctx.fillText(recipe.hint, x + 20, ry + 53);
  });
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '12px sans-serif';
  ctx.fillText('点配方，再点地面放置', x + 14, y + h - 10);
}

// ---- screens ----

function drawTitleScreen(ctx, game) {
  ctx.fillStyle = 'rgba(8, 14, 28, 0.62)';
  ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  const cx = CONFIG.viewWidth / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('EMBER ISLE', cx, 220);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('余 烬 岛', cx, 268);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '17px sans-serif';
  ctx.fillText('你在荒岛醒来，只有一把斧头。白天采集木材、石头和浆果，', cx, 320);
  ctx.fillText('夜里狼群出没——点起篝火，筑起木墙，活到下一个黎明。', cx, 346);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = '15px sans-serif';
  ctx.fillText('WASD 移动 · 点击采集 / 攻击 · B 建造 · E 吃浆果 · 1-4 选物品', cx, 396);
  ctx.fillStyle = '#ffd34d';
  roundRect(ctx, cx - 130, 430, 260, 56, 12);
  ctx.fill();
  ctx.fillStyle = '#20160a';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('▶ 点击开始求生', cx, 466);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '13px sans-serif';
  ctx.fillText('原创小游戏 · 离线可玩 · 无内购', cx, 520);
}

function drawDeathScreen(ctx, game) {
  ctx.fillStyle = 'rgba(20, 4, 4, 0.66)';
  ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  const cx = CONFIG.viewWidth / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff7a6b';
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText('你倒在了荒岛上', cx, 300);
  ctx.fillStyle = '#fff';
  ctx.font = '20px sans-serif';
  ctx.fillText(`活到了第 ${game.world.day} 天 · 得分 ${game.scoreValue} · 击退 ${game.player.wolvesDefeated} 头狼`, cx, 350);
  ctx.fillStyle = '#ffd34d';
  roundRect(ctx, cx - 130, 390, 260, 56, 12);
  ctx.fill();
  ctx.fillStyle = '#20160a';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('↻ 按 R 重新开始', cx, 426);
}

function drawPausedScreen(ctx, game) {
  ctx.fillStyle = 'rgba(8, 14, 28, 0.55)';
  ctx.fillRect(0, 0, CONFIG.viewWidth, CONFIG.viewHeight);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('已暂停', CONFIG.viewWidth / 2, CONFIG.viewHeight / 2 - 10);
  ctx.font = '16px sans-serif';
  ctx.fillText('按 P 继续', CONFIG.viewWidth / 2, CONFIG.viewHeight / 2 + 26);
}
