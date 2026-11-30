// Ember Isle tuning: every number that shapes how the island plays lives here,
// so balancing never means hunting through the simulation code.
export const CONFIG = {
  // World
  worldWidth: 2600,
  worldHeight: 1900,
  islandRadiusX: 1180,
  islandRadiusY: 820,

  // View
  viewWidth: 1280,
  viewHeight: 800,

  // Player
  playerRadius: 16,
  playerSpeed: 205,
  playerMaxHealth: 100,
  playerMaxHunger: 100,
  hungerDrainPerSecond: 0.42,
  starveDamagePerSecond: 2.2,
  campfireHealPerSecond: 2.5,
  gatherRange: 118,
  attackRange: 96,
  swingCooldown: 0.34,

  // Day / night: one full cycle in seconds; phases are fractions of the cycle.
  dayLengthSeconds: 150,
  nightStart: 0.62,
  nightEnd: 0.96,
  duskStart: 0.55,

  // Resources
  treeHits: 3,
  rockHits: 3,
  bushHits: 2,
  bushRegrowSeconds: 55,
  treeCount: 46,
  rockCount: 26,
  bushCount: 22,

  // Wolves
  wolfHealth: 60,
  wolfSpeed: 132,
  wolfBiteDamage: 12,
  wolfBiteCooldown: 1.25,
  wolfAttackRange: 34,
  wolvesPerNightBase: 2,

  // Buildings
  campfireLightRadius: 210,
  campfireRepelRadius: 185,
  torchLightRadius: 130,
  torchRepelRadius: 95,
  wallRadius: 26,
  trapRadius: 24,
  trapDamage: 45,

  // Eating
  berryHunger: 26,
  berryHeal: 4,
};

// Crafting recipes: what a building costs and what it does, in one table so the
// build menu, the ghost preview and the dossier all read the same truth.
export const RECIPES = [
  {
    id: 'campfire',
    name: '篝火',
    nameEn: 'Campfire',
    cost: { wood: 5, stone: 3 },
    hint: '夜里驱赶狼群，靠近回血',
    hotkey: '1',
  },
  {
    id: 'wall',
    name: '木墙',
    nameEn: 'Wooden Wall',
    cost: { wood: 4 },
    hint: '挡住狼群的去路',
    hotkey: '2',
  },
  {
    id: 'trap',
    name: '捕兽夹',
    nameEn: 'Snare Trap',
    cost: { wood: 3, stone: 2 },
    hint: '狼踩上会受伤并被困住',
    hotkey: '3',
  },
  {
    id: 'torch',
    name: '火把',
    nameEn: 'Torch',
    cost: { wood: 2, stone: 1 },
    hint: '随身光源，小范围驱狼',
    hotkey: '4',
  },
];

export const RESOURCE_NAMES = { wood: '木材', stone: '石头', berry: '浆果', torch: '火把' };
