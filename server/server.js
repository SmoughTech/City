/* City — authoritative game server (built on Sunder's).
   Run standalone:  node server/server.js   (env: PORT, SAVE, CITY_ADMIN_CODE, SERVER_NAME)
   Or start() it from the desktop launcher to host a local game. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { PerformanceObserver, monitorEventLoopDelay } = require('perf_hooks');
const { WebSocketServer } = require('ws');
const S = require('../shared/shared.js');
const { WEAPONS, ITEMS, CARRY, RECIPES, DIRS, MIRROR, HALF, TREE_TYPES, BUILDS, STATIONS, FUEL, PLANTS, STA, INV_SIZE, MANA, ROLL, BANDAGE, BAG_LIFE, CLIMB, SPECIES, HORSE } = S;
const TOWN = S.genTown();
const FORTS = S.genForts(), FORT = Object.fromEntries(FORTS.map(f => [f.id, f]));

const VERSION = (() => { try { return require('../package.json').version; } catch (e) { return 'unknown'; } })();   // the game's version (the same number the launcher shows)
const TICK = 1 / 30, SNAP_EVERY = 2, VIEW = 70, MAX_PLAYERS = 64;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const angWrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const r2 = v => Math.round(v * 100) / 100;
const ST = { active: 0, kd: 1, down: 2, dead: 3 };
const CST = { idle: 0, windup: 1, strike: 2, recover: 3, block: 4, stagger: 5 };
const SEG_PIECE = { head: 'head', uArmL: 'armL', fArmL: 'foreL', uArmR: 'armR', fArmR: 'foreR', thighL: 'legL', shinL: 'shinL', thighR: 'legR', shinR: 'shinR' };
const PIECE_SUB = { armL: ['foreL'], armR: ['foreR'], legL: ['shinL'], legR: ['shinR'] };
const PIECE_PARENT = { foreL: 'armL', foreR: 'armR', shinL: 'legL', shinR: 'legR' };
const SEG_REGION = { head: 'head', torso: 'torso', uArm: 'arms', fArm: 'arms', thigh: 'legs', shin: 'legs' };
const PART_MUL = { head: 1.8, torso: 1, uArm: 0.6, fArm: 0.55, thigh: 0.7, shin: 0.6 };
const SEG_WEIGHTS = {
  slash: [['torso', 40], ['uArm', 14], ['fArm', 12], ['head', 16], ['thigh', 10], ['shin', 8]],
  up: [['head', 45], ['torso', 30], ['uArm', 15], ['fArm', 10]],
  down: [['torso', 60], ['head', 14], ['thigh', 16], ['uArm', 10]],
  kick: [['torso', 50], ['thigh', 50]]
};
const SKINS = [0xf1c9a5, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0x6b4226, 0xd9a07a];
const HAIRS = [0x2b1d14, 0x4a3020, 0x8a6a3a, 0xd9c27a, 0x111111, 0x8b3a1a, 0x9a9a9a];
const NPC_NAMES = ['Aldric', 'Brenna', 'Cedric', 'Daria', 'Edwin', 'Freya', 'Gareth', 'Hilda', 'Ivo', 'Jorah', 'Kara', 'Leof', 'Mira', 'Osric', 'Petra', 'Rolf', 'Sela', 'Tobin', 'Ulla', 'Wynn'];
const TUNICS = Object.keys(ITEMS).filter(k => k.startsWith('tunic_'));
const PRESETS = {
  warden: () => ({ hp: 100, team: 'warden', race: 'human', equip: { main: null, off: null, chest: null, legs: null, feet: null, head: null, back: null }, skill: 0.5, windup: 0.62, aggr: 1 }),
  civ: () => ({ hp: 60, equip: {}, team: 'civ' }),
  guard: () => ({ hp: 120, team: 'law', equip: { main: 'arbalest', off: null, chest: 'chainmail', head: 'helm_kettle', legs: 'trousers_dark', feet: 'boots', back: 'cape_blue' }, skill: 0.6, windup: 0.6 }),
  bandit: () => ({ hp: 90, team: 'bandit', equip: { main: pick(['club', 'axe', 'dagger', 'stone_axe', 'wood_spear']), chest: 'jerkin', legs: 'pants_leather', head: Math.random() < 0.5 ? 'hood' : null }, skill: 0.4, windup: 0.68, aggr: 1.4 }),
  archer: () => ({ hp: 80, team: 'bandit', equip: { main: pick(['shortbow', 'shortbow', 'longbow', 'crossbow']), chest: 'jerkin', head: 'cap_leather', legs: 'trousers_dark', feet: 'boots', quiver: 'quiver' }, skill: 0.6 }),
  mage: () => ({ hp: 70, team: 'bandit', equip: { main: pick(['wand_fire', 'wand_frost', 'wand_storm', 'wand_force']), chest: 'robe', head: 'hat_wizard', feet: 'sandals' }, skill: 0.55 }),
  townsfolk: job => ({ hp: 60, team: 'civ', equip: job === 'smith' ? { chest: 'jerkin', legs: 'pants_leather', feet: 'boots' } : job === 'trader' ? { chest: Math.random() < 0.5 ? 'doublet' : pick(TUNICS), legs: pick(['trousers', 'trousers_dark']), feet: 'boots', head: Math.random() < 0.3 ? 'straw_hat' : null } : { chest: pick(TUNICS), legs: pick(['trousers', 'trousers_dark', 'fiber_pants', 'kilt']), feet: pick(['boots', 'sandals', 'fiber_wraps']), head: Math.random() < 0.25 ? pick(['straw_hat', 'hood']) : null } }),
  zombie: () => ({ hp: 70, team: 'undead', equip: { chest: Math.random() < 0.6 ? pick(TUNICS) : null, legs: pick(['trousers', 'trousers_dark', 'fiber_pants']), feet: Math.random() < 0.3 ? 'fiber_wraps' : null }, skill: 0.1, windup: 0.85, aggr: 1.3 }),
  ghost: () => ({ hp: 85, team: 'undead', equip: {}, skill: 0.25, windup: 0.7, aggr: 1.2 }),
  spectre: () => ({ hp: 110, team: 'undead', equip: {}, skill: 0.35, windup: 0.75, aggr: 0.9 }),
  wraith: () => ({ hp: 170, team: 'undead', equip: { main: 'greatsword' }, skill: 0.55, windup: 0.6, aggr: 1.4 }),
  abomination: () => ({ hp: 420, team: 'undead', equip: { legs: 'trousers_dark' }, skill: 0.1, windup: 0.95, aggr: 1.1 }),
  merc: () => ({ hp: 200, team: 'merc', equip: pick([{ main: 'greatsword', chest: 'plate', head: 'helm_iron', legs: 'greaves', feet: 'sabatons', hands: 'gauntlets', back: 'cape_red' }, { main: 'longbow', chest: 'chainmail', head: 'helm_kettle', legs: 'trousers_dark', feet: 'boots', quiver: 'quiver' }, { main: 'spear', chest: 'chainmail', head: 'helm_iron', legs: 'greaves', feet: 'boots', back: 'cape_red' }, { main: 'axe', off: null, chest: 'plate', head: 'helm_kettle', legs: 'greaves', feet: 'sabatons' }]), skill: 0.85, windup: 0.5, aggr: 1.2 }),
  // the wilds' own folk, by biome (see BIOME_FOES)
  goblin_cutter: () => ({ hp: 42, team: 'bandit', race: 'goblin', name: 'Goblin Cutter', equip: { main: pick(['stone_knife', 'club', 'dagger']), chest: pick(['jerkin', null]), legs: 'fiber_pants' }, skill: 0.25, windup: 0.72, aggr: 1.6 }),
  poacher: () => ({ hp: 55, team: 'bandit', name: 'Poacher', equip: { main: 'shortbow', chest: 'jerkin', head: 'hood', legs: 'trousers_dark', quiver: 'quiver' }, skill: 0.35 }),
  brigand: () => ({ hp: 85, team: 'bandit', name: 'Brigand', equip: { main: pick(['dagger', 'sword', 'axe']), chest: 'jerkin', head: 'hood', legs: 'pants_leather', feet: 'boots', back: 'cape_red' }, skill: 0.5, windup: 0.62, aggr: 1.4 }),
  mire_spear: () => ({ hp: 90, team: 'bandit', race: 'frogfolk', name: 'Mire Spearman', equip: { main: pick(['wood_spear', 'spear']), legs: 'fiber_pants' }, skill: 0.5, windup: 0.6, aggr: 1.3 }),
  bog_shaman: () => ({ hp: 70, team: 'bandit', race: 'frogfolk', name: 'Bog Shaman', equip: { main: pick(['wand_frost', 'wand_storm']), chest: 'robe' }, skill: 0.5 }),
  lizard_skirmisher: () => ({ hp: 95, team: 'bandit', race: 'reptilian', name: 'Lizardfolk Skirmisher', equip: { main: pick(['shortbow', 'crossbow', 'spear']), chest: 'jerkin', quiver: 'quiver' }, skill: 0.55 }),
  trog_brute: () => ({ hp: 170, team: 'bandit', race: 'troglodyte', name: 'Troglodyte Brute', equip: { main: pick(['club', 'warhammer', 'mace']), legs: 'pants_leather' }, skill: 0.4, windup: 0.75, aggr: 1.2 }),
  rime_raider: () => ({ hp: 140, team: 'bandit', race: 'dwarf', name: 'Rime Raider', equip: { main: pick(['axe', 'iron_axe', 'warhammer']), chest: 'chainmail', head: 'helm_kettle', legs: 'greaves', feet: 'boots', back: 'cape_wolf' }, skill: 0.65, windup: 0.58 }),
  orc_marauder: () => ({ hp: 150, team: 'bandit', race: 'orc', name: 'Orc Marauder', equip: { main: pick(['axe', 'spear', 'execaxe', 'mace']), chest: pick(['jerkin', 'chainmail']), legs: 'pants_leather', feet: 'boots' }, skill: 0.55, windup: 0.6, aggr: 1.5 }),
  ash_cultist: () => ({ hp: 120, team: 'bandit', race: 'undead', name: 'Ash Cultist', equip: { main: 'wand_fire', chest: 'robe', head: 'hood', feet: 'sandals' }, skill: 0.65 }),
  ash_knight: () => ({ hp: 230, team: 'bandit', race: 'undead', name: 'Cinder Knight', equip: { main: pick(['greatsword', 'execaxe', 'warhammer']), chest: 'plate', head: 'helm_iron', legs: 'greaves', feet: 'sabatons', hands: 'gauntlets', back: 'cape_red' }, skill: 0.8, windup: 0.55 }),
  // the pirates of the fortress isle
  pirate: () => ({ hp: 110, team: 'bandit', name: pick(['Pirate Cutthroat', 'Pirate Deckhand', 'Pirate Buccaneer']), equip: { main: pick(['cutlass', 'cutlass', 'dagger', 'axe']), chest: pick(['tunic_red', 'tunic_grey', 'tunic_blue', 'jerkin']), head: pick(['bandana', 'bandana', null]), legs: pick(['trousers', 'trousers_dark']), feet: Math.random() < 0.5 ? 'boots' : null }, skill: 0.55, windup: 0.58, aggr: 1.5 }),
  pirate_gunner: () => ({ hp: 90, team: 'bandit', name: 'Pirate Gunner', equip: { main: pick(['flintlock_pistol', 'flintlock_rifle']), chest: pick(['tunic_red', 'jerkin']), head: 'bandana', legs: 'trousers_dark', feet: 'boots' }, skill: 0.55 }),
  pirate_captain: () => ({ hp: 460, team: 'bandit', name: 'Pirate Captain', equip: { main: 'cutlass', chest: 'pirate_coat', head: 'tricorne', legs: 'trousers_dark', feet: 'boots', back: 'cape_red' }, skill: 0.8, windup: 0.5, aggr: 1.4 }),
  knight: () => ({ hp: 160, team: 'bandit', equip: { main: 'greatsword', chest: 'plate', head: 'helm_iron', legs: 'greaves', feet: 'sabatons', hands: 'gauntlets', back: 'cape_red' }, skill: 0.75, windup: 0.58 })
};

function start(opts = {}) {
  const port = opts.port != null ? opts.port : 7777;
  const savePath = opts.save || null;
  const ADMIN_CODE = String(opts.adminCode || process.env.CITY_ADMIN_CODE || '7771');
  const serverName = opts.name || process.env.SERVER_NAME || 'City server';
  const log = opts.log || ((...a) => console.log('[city]', ...a));

  const freshFort = () => ({ owner: '', level: 1, coffer: 0, posts: [], cap: null, taxAt: 0, addons: {} });
  const freshForts = () => Object.fromEntries(FORTS.map(f => [f.id, freshFort()]));
  const W = { guilds: {}, forts: freshForts(), graves: {}, seed: 0, time: 8, dayLen: 1200, trees: new Map(), rocks: new Map(), items: new Map(), chars: new Map(), plants: new Map(), structs: new Map(), nextId: 1, events: [], fear: [], clock: 0, profiles: {}, beds: {} };
  const clients = new Set();
  const grid = new Map(); const GC = 4;
  const gkey = (x, z) => (Math.floor(x / GC) + 1000) * 4096 + (Math.floor(z / GC) + 1000);
  function gridAdd(o) {
    if (o.ob === 'box') { for (let gx = Math.floor(o.x0 / GC); gx <= Math.floor(o.x1 / GC); gx++) for (let gz = Math.floor(o.z0 / GC); gz <= Math.floor(o.z1 / GC); gz++) { const k = (gx + 1000) * 4096 + (gz + 1000); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(o); } return; }
    const k = gkey(o.x, o.z); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(o);
  }
  function gridRemove(o) { for (let gx = Math.floor(o.x0 / GC); gx <= Math.floor(o.x1 / GC); gx++) for (let gz = Math.floor(o.z0 / GC); gz <= Math.floor(o.z1 / GC); gz++) { const a = grid.get((gx + 1000) * 4096 + (gz + 1000)); if (a) { const i = a.indexOf(o); if (i >= 0) a.splice(i, 1); } } }
  function gridRemovePt(o) { const a = grid.get(gkey(o.x, o.z)); if (a) { const i = a.indexOf(o); if (i >= 0) a.splice(i, 1); } }
  /* tree seeds, saplings and stumps */
  const SEED_OF = { oak: 'acorn', pine: 'pine_cone', birch: 'birch_seed' }, GROW = 1200, STUMP_HP = 6, GROWING = new Set();
  const grownSize = type => type === 'pine' ? [6 + Math.random() * 4, 0.2 + Math.random() * 0.1] : type === 'oak' ? [5 + Math.random() * 3, 0.24 + Math.random() * 0.1] : [5 + Math.random() * 3.5, 0.15 + Math.random() * 0.1];
  let CITYB = [], CARS = null, ECON = null, TALK = null;   // the city's walls, railings and street furniture (Sunder boxes)
  function addTownColliders() { for (const T of [TOWN].concat(FORTS)) for (const b of T.boxes) gridAdd(Object.assign({ ob: 'box' }, b)); CITYB = S.cityBoxes().map(b => Object.assign({ ob: 'box' }, b)); for (const b of CITYB) gridAdd(b); }
  // the city's cars (traffic, parked, driven): built once the city exists
  function setupCars() {
    if (!S.CITY_MODE || CARS) return;
    CARS = require('./cars.js').Cars({ S, C: S.city(), W, ev, rand: Math.random, charsNear, hurt, spawnCitizen: (x, z) => makeCitizen(x, z),
      msg: (c, t) => c.msg && c.msg(t, 'info', 'car'), boxOff: i => { if (CITYB[i]) { CITYB[i].off = true; NAV.dirty = true; } } });
    TALK = require('./talk.js').Talk({ C: S.city(), W, ev, rand: Math.random, log, ai: opts.ai, send: (c, o) => { if (c.client && c.client.ws) send(c.client, o); } });
    ECON = require('./economy.js').Economy({ C: S.city(), W, ev, rand: Math.random, charsNear, send: (c, o) => { if (c.client && c.client.ws) send(c.client, o); } });
  }
  function boxPush(o, px, pz, R) { const cx = clamp(px, o.x0, o.x1), cz = clamp(pz, o.z0, o.z1); const dx = px - cx, dz = pz - cz, d2 = dx * dx + dz * dz; if (d2 >= R * R) return null; if (d2 > 1e-8) { const d = Math.sqrt(d2); return [cx + dx / d * R, cz + dz / d * R]; } const l = px - o.x0, r = o.x1 - px, f = pz - o.z0, b = o.z1 - pz, m = Math.min(l, r, f, b); return m === l ? [o.x0 - R, pz] : m === r ? [o.x1 + R, pz] : m === f ? [px, o.z0 - R] : [px, o.z1 + R]; }
  function near(x, z, r, fn) { const x0 = Math.floor((x - r) / GC), x1 = Math.floor((x + r) / GC), z0 = Math.floor((z - r) / GC), z1 = Math.floor((z + r) / GC); for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const a = grid.get((gx + 1000) * 4096 + (gz + 1000)); if (a) for (const o of a) fn(o); } }
  const ev = e => { W.events.push(e); };
  const newId = () => W.nextId++;

  /* ---------------- world setup / persistence ---------------- */
  function freshWorld(seed) {
    W.seaV = 0; W.faeV = 0; W.westV = 0; W.massV = 0; TRE = null; LIFE = null;
    W.seed = seed; S.setTerrain(S.genTerrain(seed)); syncIsleFort(); terrainNav = null; const g = S.genWorld(seed); W.trees.clear(); W.rocks.clear(); W.items.clear(); grid.clear();
    W.nextId = Math.max(W.nextId, g.nextId);
    for (const t of g.trees) addTree(Object.assign(t, { st: 'stand' }));
    for (const r of g.rocks) addRock(r); W.rockGoal = W.rocks.size;
    for (const it of g.items) spawnItem(it.type, it.x, 0.3, it.z, 0, 0, 0, null, true, true);
    loadPlants(g.plants);
    setupTown();
  }
  function setupTown() {
    if (S.CITY_MODE) { W.seaV = 1; W.westV = 1; W.massV = 2; }
    if (!W.seaV) {   // the southern sea and its islands: trees, rocks, plants and driftwood, added once (to older worlds too)
      const g = S.genSea(W.seed); for (const t of g.trees) { delete t.isle; addTree(Object.assign(t, { id: newId(), st: 'stand' })); } for (const r of g.rocks) { delete r.isle; addRock(Object.assign(r, { id: newId() })); }
      for (const it of g.items) spawnItem(it.type, it.x, 0.3, it.z, 0, 0, 0, null, true, true); for (const p of g.plants) { const q = { id: newId(), type: p.type, x: p.x, z: p.z, ripe: true, regrowAt: 0 }; W.plants.set(q.id, q); } CHI = null;
      W.rockGoal = (W.rockGoal || 0) + g.rocks.length; W.seaV = 1; log(`the southern sea: ${g.trees.length} trees, ${g.rocks.length} rocks and ${g.plants.length} plants on the islands`); }
    if (!W.westV) {   // the western lands and the western sea's islands: trees, rocks, plants, loose branches and stones, added once (to older worlds too)
      const g = S.genWest(W.seed); for (const t of g.trees) addTree(Object.assign(t, { id: newId(), st: 'stand' })); for (const r of g.rocks) addRock(Object.assign(r, { id: newId() }));
      for (const it of g.items) spawnItem(it.type, it.x, 0.3, it.z, 0, 0, 0, null, true, true); for (const p of g.plants) { const q = { id: newId(), type: p.type, x: p.x, z: p.z, ripe: true, regrowAt: 0 }; W.plants.set(q.id, q); } CHI = null;
      W.rockGoal = (W.rockGoal || 0) + g.rocks.length; W.westV = 1; log(`the western lands: ${g.trees.length} trees, ${g.rocks.length} rocks and ${g.plants.length} plants`); }
    if ((W.massV || 0) < 2) {   // the two great landmasses in the south-west and south-east corners: their trees, rocks and plants (grown afresh once more now that they have regions, rivers and lakes of their own)
      if (W.massV) { const on = o => o.z > HALF - 6 && S.onMass(o.x, o.z); for (const t of [...W.trees.values()]) if (on(t)) W.trees.delete(t.id); for (const r of [...W.rocks.values()]) if (on(r)) W.rocks.delete(r.id); for (const p of [...W.plants.values()]) if (on(p)) W.plants.delete(p.id); }
      const g = S.genMass(W.seed); for (const t of g.trees) addTree(Object.assign(t, { id: newId(), st: 'stand' })); for (const r of g.rocks) addRock(Object.assign(r, { id: newId() }));
      for (const it of g.items) spawnItem(it.type, it.x, 0.3, it.z, 0, 0, 0, null, true, true); for (const p of g.plants) { const q = { id: newId(), type: p.type, x: p.x, z: p.z, ripe: true, regrowAt: 0 }; W.plants.set(q.id, q); } CHI = null;
      W.rockGoal = (W.rockGoal || 0) + g.rocks.length; W.massV = 2; log(`the southern landmasses: ${g.trees.length} trees, ${g.rocks.length} rocks and ${g.plants.length} plants`); }
    addTownColliders(); setupCars(); if (!S.CITY_MODE) { setupPirateFort(); setupFae(); setupCrab(); } W.pois = S.genPOIs(W.seed).map(p => Object.assign(p, { state: 'empty', bossId: 0, mobs: [], respawnAt: 0 }));
    for (const p of W.pois) { for (const t of [...W.trees.values()]) if (Math.hypot(t.x - p.x, t.z - p.z) < 9) W.trees.delete(t.id); for (const r of [...W.rocks.values()]) if (Math.hypot(r.x - p.x, r.z - p.z) < 6) W.rocks.delete(r.id); }
    // clear anything left inside the walls by older worlds
    const walled = (x, z, pad) => S.settlementAt(x, z, pad) !== null;
    for (const t of [...W.trees.values()]) if (walled(t.x, t.z, 4)) W.trees.delete(t.id);
    for (const r of [...W.rocks.values()]) if (walled(r.x, r.z, 4)) W.rocks.delete(r.id);
    for (const p of [...W.plants.values()]) if (walled(p.x, p.z, 2)) W.plants.delete(p.id);
    for (const st of [...W.structs.values()]) if (!st.town && walled(st.x, st.z, 1)) W.structs.delete(st.id);
    for (const st of [...W.structs.values()]) if (st.town) W.structs.delete(st.id);
    for (const w of S.genWaystones(W.seed)) { if ([...W.structs.values()].some(st => st.wkey === w.key || (!st.town && Math.hypot(st.x - w.x, st.z - w.z) < 4 + (st.r || 1)))) continue; for (const t of [...W.trees.values()]) if (Math.hypot(t.x - w.x, t.z - w.z) < 4.5) W.trees.delete(t.id); for (const r of [...W.rocks.values()]) if (Math.hypot(r.x - w.x, r.z - w.z) < 3.5) W.rocks.delete(r.id); const st = addStruct({ type: 'waystone', x: w.x, z: w.z, y: Math.min(S.terrainH(w.x, w.z), S.terrainH(w.x + 1, w.z), S.terrainH(w.x - 1, w.z), S.terrainH(w.x, w.z + 1), S.terrainH(w.x, w.z - 1)) - 0.04, rot: (w.x * 0.37 + w.z * 0.11) % 6.28, built: true, owner: 'Town', town: true, eternal: true, have: {} }); st.wkey = w.key; st.wname = w.name; }
    for (const q of S.genIsleLife(W.seed)) if (q.kind === 'pirates' || q.kind === 'castaways') { for (const t of [...W.trees.values()]) if (Math.hypot(t.x - q.x, t.z - q.z) < 3.5) W.trees.delete(t.id); for (const r of [...W.rocks.values()]) if (Math.hypot(r.x - q.x, r.z - q.z) < 2.5) W.rocks.delete(r.id); if ([...W.structs.values()].some(st => !st.town && Math.hypot(st.x - q.x, st.z - q.z) < 3)) continue; const st = addStruct({ type: 'campfire', x: q.x, z: q.z, y: S.terrainH(q.x, q.z), built: true, owner: 'Town', town: true, eternal: true, have: Object.assign({}, BUILDS.campfire.needs) }); st.fuel = 9999; }   // the island camps' fires
    for (const ps of [].concat(...[TOWN].concat(FORTS).map(T => T.publicStructs))) {
      let st = null;
      if (!st) st = addStruct({ type: ps.type, x: ps.x, z: ps.z, built: true, owner: 'Town', town: true, eternal: !!ps.eternal, have: Object.assign({}, BUILDS[ps.type].needs) });
      if (ps.eternal) st.fuel = 9999;
    }
    for (const F of FORTS) for (const gp of F.guardPosts) { const sv = (W.forts[F.id].posts || []).find(q => q.i === gp.i); const st = addStruct({ type: 'guard_post', x: gp.x, z: gp.z, y: 0, rot: Math.atan2(gp.x - F.cx, gp.z - F.cz), built: sv ? sv.built !== false : true, owner: F.name, town: true, fort: F.id, post: gp.i, have: sv && sv.built === false ? (sv.have || {}) : Object.assign({}, BUILDS.guard_post.needs) }); if (sv && sv.hp != null && st.built) st.hp = sv.hp; if (!st.built) st.ruinAt = W.clock; }
    // one watchtower per hex that has no town or fort in it: ruined until someone rebuilds it
    W.hexes = S.genHexes(W.seed); HEXES.clear(); for (const h of W.hexes) HEXES.set(h.key, h);
    const have = new Map(); for (const st of W.structs.values()) if (st.type === 'claim_tower') { if (!HEXES.has(st.hex) || have.has(st.hex)) { W.structs.delete(st.id); continue; } have.set(st.hex, st); }
    for (const h of W.hexes) { if (h.camp && have.has(h.key)) { const st = have.get(h.key); if (st.built && st.owner) { try { towerRuin(st, 'camp'); } catch (e) {} } W.structs.delete(st.id); have.delete(h.key); }   // a camp's hex has no tower
      if (!h.tower) continue; let st = have.get(h.key); if (!st) st = addStruct({ type: 'claim_tower', x: h.tower.x, z: h.tower.z, rot: (h.q * 7 + h.r * 13) % 6, built: false, owner: '', hex: h.key, have: {} }); h.towerId = st.id;
      for (const t of [...W.trees.values()]) if (Math.abs(t.x - st.x) < 4 && Math.hypot(t.x - st.x, t.z - st.z) < 3.2) W.trees.delete(t.id); for (const r of [...W.rocks.values()]) if (Math.abs(r.x - st.x) < 5 && Math.hypot(r.x - st.x, r.z - st.z) < 3.5) W.rocks.delete(r.id); }
    W.roles = [];
    let hi = 0; const homes = TOWN.houses.filter(h => h.kind === 'house');
    W.roles.push({ role: 'civ', home: homes[0], job: 'trader', id: 0, respawnAt: 0 });   // the town keeps its guards and one jeweller; the other cities have only their mercenaries
    // the starter town keeps its own watch: a guard inside each gate and two walking the plaza and the ring; they come back whatever happens
    for (let g = 0; g < 4; g++) W.roles.push({ role: 'guard', post: TOWN.posts[g * 2 + (g % 2)], id: 0, respawnAt: 0 });
    W.roles.push({ role: 'guard', route: TOWN.patrols[0], id: 0, respawnAt: 0 }, { role: 'guard', route: TOWN.patrols[1], id: 0, respawnAt: 0 });
    W.roles.push({ role: 'marshal', route: TOWN.patrols[1].slice().reverse(), id: 0, respawnAt: 0 });   // and over them all, the Marshal
    for (const F of FORTS) guardRoles(F.id);
  }
  function loadPlants(list, keepIds) { CHI = null; W.plants.clear(); for (const p of list) { const q = { id: keepIds ? p.id : newId(), type: p.type, x: p.x, z: p.z, ripe: p.ripe !== false, regrowAt: p.regrowLeft ? W.clock + p.regrowLeft : 0 }; W.plants.set(q.id, q); } }
  function addStruct(o) {
    const B = BUILDS[o.type]; if (!B) return null; if (o.y === undefined) o.y = o.town ? 0 : (S.siteBase(o.type, o.x, o.z, o.rot || 0) ?? S.terrainH(o.x, o.z));
    const st = Object.assign({ id: newId(), rot: 0, built: false, have: {}, fuel: 0, slots: [], owner: '' }, o);
    st.ob = 'struct'; st.r = B.r; W.structs.set(st.id, st); if (st.ship) return st; gridAdd(st); if (st.built) addPieceBoxes(st); return st;
  }
  function addPieceBoxes(st) { st.boxes = S.pieceBoxes(st.type, st.x, st.z, st.rot, st.y || 0, st.fd || 0, st).map(b => Object.assign({ ob: 'box', sid: st.id }, b)); for (const b of st.boxes) gridAdd(b); }
  function boxLive(o) { if (o.off) return false; if (!o.sid) return true; const st = W.structs.get(o.sid); return !!(st && st.built && st.boxes && st.boxes.includes(o) && !(o.door && st.open)); }
  const isPiece = st => !!(BUILDS[st.type] && (BUILDS[st.type].piece || st.type === 'bed'));
  function structOut(st) { return { xp: st.type === 'death_totem' ? st.xp || 0 : undefined, tn: st.town ? 1 : undefined, xi: st.xi && st.xi.length ? st.xi : undefined, way: st.way || undefined, wkey: st.wkey || undefined, wname: st.wname || undefined, bank: st.bank > 0 ? Math.round(st.bank) : undefined, user: st.user || undefined, lv: st.lv || undefined, ly: st.ly != null ? st.ly : undefined, ship: st.ship ? st.shipId || -1 : undefined, lvl: st.ship ? st.lvl : undefined, lx: st.ship ? st.lx : undefined, lz: st.ship ? st.lz : undefined, lrot: st.ship ? st.lrot : undefined, bend: st.bend || undefined, haul: st.puller || undefined, frame: st.frame || undefined, steps: st.steps || undefined, ins: st.ins || undefined, gname: st.type === 'guildstone' && st.guild && W.guilds[st.guild] ? W.guilds[st.guild].name : undefined, og: st.owner && BUILDS[st.type] && BUILDS[st.type].store ? guildName(st.owner) : undefined, log: st.log || undefined, orders: st.orders && st.orders.length ? st.orders.map(o => [o.rid, r2(Math.min(1, o.prog / o.need)), o.owner, o.wood || '']) : undefined, done: st.done && st.done.length ? st.done.map(d => [d.owner, d.id, d.n]) : undefined, burn: st.burnUntil > W.clock ? 1 : undefined, hp: st.hp != null ? Math.max(0, Math.round(st.hp)) : undefined, mhp: st.hp != null ? structMaxHp(st) : undefined, bh: st.type === 'bed' ? bedHolder(st) : undefined, id: st.id, type: st.type, x: r2(st.x), y: r2(st.y || 0), z: r2(st.z), rot: r2(st.rot), built: st.built ? 1 : 0, have: st.have, fuel: Math.round(st.fuel), slots: st.slots.map(sl => ({ id: sl.id, n: sl.n || 1, t: r2(sl.t), out: sl.out || null })), owner: st.owner, open: st.open ? 1 : 0, slot: st.slot, fd: st.fd || 0, pot: st.pot ? 1 : 0, crop: st.crop || null, g: r2(st.g || 0), wet: st.wetT > 0 ? 1 : 0, inv: st.inv || undefined, perm: st.perm || undefined, pop: st.settlers ? st.settlers.length : undefined, off: st.off ? 1 : undefined, shut: st.shut ? 1 : undefined, sw: st.type === 'settle_sign' ? st.sw || '' : undefined, hw: st.hw || undefined, hd: st.hd || undefined, style: st.style || undefined, rmat: st.rmat || undefined, tw: st.type === 'claim_tower' ? towerOut(st) : undefined, pen: S.PENS[st.type] && st.built ? penOut(st) : undefined }; }
  function plantOut(p) { return [p.id, p.type, p.x, p.z, p.ripe ? 1 : 0]; }
  function addTree(t) {
    const n = TREE_TYPES[t.type].branches;
    t.ob = 'tree'; t.hp = t.hp != null ? t.hp : S.treeHp(t); t.fallDir = t.fallDir || 0; t.ang = t.ang || 0; t.vel = 0;
    t.br = t.br != null ? t.br : (1 << n) - 1; t.logs = t.logs != null ? t.logs : S.logCount(t); t.logHits = t.logHits || 0; t.crushed = new Set();
    if (t.st === 'fall') { t.st = 'down'; t.ang = Math.PI / 2; }
    W.trees.set(t.id, t); gridAdd(t); if (CHI) CHI.put(t, 't');
  }
  function addRock(r) { r.y = S.terrainH(r.x, r.z); r.ore = S.oreRock(r); r.ob = 'rock'; r.hp = r.hp != null ? r.hp : Math.round(r.s * 6) + 2; W.rocks.set(r.id, r); gridAdd(r); if (CHI) CHI.put(r, 'r'); }
  function treeOut(t) { return { id: t.id, x: t.x, z: t.z, type: t.type, h: t.h, r: t.r, st: t.st, fd: r2(t.fallDir), ang: r2(t.ang), br: t.br, logs: t.logs }; }
  function rockOut(r) { return { id: r.id, x: r.x, z: r.z, s: r.s, rot: r.rot, hp: r.hp, ore: r.ore || '' }; }
  function itemOut(i) { const o = { wood: i.wood, id: i.id, type: i.type, x: r2(i.x), y: r2(i.y), z: r2(i.z), ry: r2(i.ry), rest: i.rest ? 1 : 0 }; if (i.st) o.st = i.st; if (i.ex) { o.ex = 1; if (i.ex.inv) o.full = i.ex.inv.length; if (i.ex.en) { o.enn = S.enchName(i.type, i.ex.en); o.ent = i.ex.en.t; } } if (i.type === 'bag') { o.owner = i.ownerName || ''; o.dl = r2(Math.max(0, (i.life || BAG_LIFE) - (W.clock - (i.born || 0)))); o.dt = i.life || BAG_LIFE; o.inv = i.inv || []; if (i.owner && !i.ownerFlagged) o.crime = 1; if (i.chest) { o.chest = 1; o.label = i.label; } if (i.purse) o.purse = 1; if (i.label) o.label = i.label; if (i.barrel) o.barrel = 1; if (i.remains) o.remains = 1; if (i.wreck) o.wreck = i.wreck; } return o; }
  let saving = false;
  /* how each of the big lists is written to the save */
  const SV = {
    trees: t => ({ id: t.id, x: t.x, z: t.z, type: t.type, h: t.h, r: t.r, st: t.st, hp: t.hp, fallDir: t.fallDir, br: t.br, logs: t.logs, logHits: t.logHits, stumpHp: t.stumpHp, grow: t.grow ? { left: Math.max(0, t.grow.t0 + t.grow.dur - W.clock), dur: t.grow.dur, hMax: t.grow.hMax, rMax: t.grow.rMax, h0: t.grow.h0, r0: t.grow.r0 } : undefined }),
    rocks: r => ({ id: r.id, x: r.x, z: r.z, s: r.s, rot: r.rot, hp: r.hp }),
    items: i => ({ wood: i.wood, id: i.id, type: i.type, x: i.x, y: i.y, z: i.z, ry: i.ry, inv: i.inv, owner: i.owner, ownerName: i.ownerName, ownerFlagged: i.ownerFlagged, ttl: i.exp ? Math.max(1, i.exp - W.clock) : undefined, left: i.type === 'bag' ? Math.max(1, (i.life || BAG_LIFE) - (W.clock - (i.born || 0))) : undefined, wreck: i.wreck, ex: i.ex, tre: i.tre, label: i.wreck || i.tre ? i.label : undefined }),
    plants: p => ({ id: p.id, type: p.type, x: p.x, z: p.z, ripe: p.ripe, regrowLeft: p.ripe ? 0 : Math.max(1, p.regrowAt - W.clock) })
  };
  /* The minute-by-minute save no longer stops the world: the big lists (trees, rocks, plants, loose items) are written out a few thousand at a time
     over the next second or so of ticks, then everything that must be exactly right (people, buildings, bags, cities) in one go, and the file is written in the background. */
  let saveJob = null;
  function saveBegin() { if (!savePath || saving || saveJob) return; saveJob = { secs: [['trees', [...W.trees.values()].filter(t => t.x <= S.DUN.x)], ['rocks', [...W.rocks.values()].filter(r => r.x <= S.DUN.x)], ['plants', [...W.plants.values()]], ['items', [...W.items.values()].filter(i => i.type !== 'bag')]], si: 0, i: 0, buf: [], parts: [] }; }
  let saveSeq = 0;
  function saveStep() {
    const J = saveJob; if (!J) return; const t0 = now_();
    while (J.si < J.secs.length && now_() - t0 < 3) { const [k, arr] = J.secs[J.si], sl = arr.slice(J.i, J.i + 1200); J.i += 1200; if (sl.length) { const q = JSON.stringify(sl.map(SV[k])); if (q.length > 2) J.buf.push(q.slice(1, -1)); } if (J.i >= arr.length) { J.parts.push([k, J.buf]); J.buf = []; J.si++; J.i = 0; } }
    if (J.si < J.secs.length) return; saveJob = null;
    try { const rest = saveData(true), bags = JSON.stringify(rest.items); delete rest.items; if (bags.length > 2) J.parts.find(q => q[0] === 'items')[1].push(bags.slice(1, -1));
      fs.mkdirSync(path.dirname(savePath), { recursive: true }); saving = true; const ws = fs.createWriteStream(savePath + '.tmp'), seq0 = saveSeq; let failed = false;
      ws.on('error', err => { failed = true; saving = false; log('save failed:', err.message); });
      ws.write(JSON.stringify(rest).slice(0, -1)); for (const [k, b] of J.parts) { ws.write(`,"${k}":[`); b.forEach((q, n) => ws.write(n ? ',' + q : q)); ws.write(']'); }
      ws.end('}', () => { if (failed) return; if (seq0 !== saveSeq) { saving = false; fs.unlink(savePath + '.tmp', () => { }); return; }   // a full save was written while this one was still going out (a shutdown): the newer file stands
        fs.rename(savePath + '.tmp', savePath, e2 => { saving = false; if (e2) log('save failed:', e2.message); }); });
    } catch (e) { saving = false; log('save failed:', e.message); }
  }
  function saveData(light) {
      return {
        v: 1, tv: 2, wallets: W.wallets || {}, hw: W.hw || undefined, seaV: W.seaV || 0, faeV: W.faeV || 0, westV: W.westV || 0, massV: W.massV || 0, nightN: W.nightN || 0, seasonOff: W.seasonOff || 0, seed: W.seed, time: W.time, dayLen: W.dayLen, nextId: W.nextId, rockGoal: W.rockGoal || 0, progress: W.progress || {}, bans: W.bans || undefined, accounts: W.accounts || {},
        trees: light ? undefined : [...W.trees.values()].map(SV.trees),
        rocks: light ? undefined : [...W.rocks.values()].map(SV.rocks),
        items: [...W.items.values()].filter(i => !light || i.type === 'bag').map(SV.items),
        plants: light ? undefined : [...W.plants.values()].map(SV.plants),
        structs: [...W.structs.values()].filter(st => !st.moba).map(st => ({ mineAt: st.mineAt > Date.now() ? st.mineAt : undefined, xp: st.xp || undefined, xi: st.xi && st.xi.length ? st.xi : undefined, way: st.way || undefined, bank: st.bank || undefined, lv: st.lv || undefined, ly: st.ly != null ? st.ly : undefined, user: st.user || undefined, ship: st.ship || undefined, lvl: st.ship ? st.lvl : undefined, lx: st.ship ? st.lx : undefined, lz: st.ship ? st.lz : undefined, lrot: st.ship ? st.lrot : undefined, bend: st.bend || undefined, frame: st.frame || undefined, steps: st.steps || undefined, ins: st.ins || undefined, guild: st.guild || undefined, id: st.id, type: st.type, x: st.x, z: st.z, rot: st.rot, built: st.built, have: st.have, fuel: st.fuel, slots: st.slots, owner: st.owner, assigned: st.assigned, orders: st.orders && st.orders.length ? st.orders : undefined, done: st.done && st.done.length ? st.done : undefined, log: st.log || undefined, town: !!st.town, eternal: !!st.eternal, slot: st.slot, open: !!st.open, y: st.y, fd: st.fd || undefined, pot: st.pot || undefined, crop: st.crop || undefined, g: st.g || undefined, wetT: st.wetT || undefined, settlers: st.settlers ? st.settlers.map(r => ({ name: r.name, job: r.job, bed: r.bed, app: r.app })) : undefined, inv: st.inv || undefined, perm: st.perm || undefined, arriveAt: st.arriveAt ? st.arriveAt - W.clock : undefined, hex: st.hex || undefined, builder: st.builder || undefined, stash: st.stash || undefined, pen: st.pen || undefined, off: st.off || undefined, shut: st.shut || undefined, bed: st.bed || undefined, hw: st.hw || undefined, hd: st.hd || undefined, style: st.style || undefined, rmat: st.rmat || undefined, ledger: st.ledger && st.ledger.length ? st.ledger : undefined, upLeft: st.upAt ? Math.max(1, st.upAt - W.clock) : undefined, hp: st.hp != null ? Math.round(st.hp) : undefined })),
        guilds: W.guilds, profiles: W.profiles, beds: W.beds, forts: Object.fromEntries(FORTS.map(F => { const T = W.forts[F.id]; return [F.id, { addons: T.addons || {}, owner: T.owner, level: T.level, coffer: T.coffer, posts: [...W.structs.values()].filter(s => s.type === 'guard_post' && s.fort === F.id).map(s => ({ i: s.post, built: s.built, have: s.have, hp: s.hp })) }]; })),
        pets: [...W.chars.values()].filter(c => c.sp && c.owner && c.alive).map(c => ({ sp: c.sp, x: c.x, z: c.z, owner: c.owner, hp: c.hp, follow: c.ai ? c.ai.follow : true, pet: c.pet || undefined, name: c.petName || null, key: c.key || undefined, fv: c.fv || undefined, yaw: SPECIES[c.sp] && SPECIES[c.sp].boat ? r2(c.yaw) : undefined, sex: c.sex || undefined, ag: c.ag != null && c.ag < 1 ? c.ag : undefined }))
      };
  }
  function save(bg) {
    if (!savePath || (bg && saving)) return;
    saveSeq++;
    try {
      const data = saveData(false); saveJob = null;
      fs.mkdirSync(path.dirname(savePath), { recursive: true });
      const json = JSON.stringify(data);
      // the periodic save writes in the background so the disk never stalls a tick; shutdown and /save write at once
      if (bg) { saving = true; fs.writeFile(savePath + '.tmp', json, err => { if (!err) fs.rename(savePath + '.tmp', savePath, e2 => { saving = false; if (e2) log('save failed:', e2.message); }); else { saving = false; log('save failed:', err.message); } }); }
      else { fs.writeFileSync(savePath + '.tmp', json); fs.renameSync(savePath + '.tmp', savePath); }
    } catch (e) { log('save failed:', e.message); }
  }
  function load() {
    if (!savePath || !fs.existsSync(savePath)) return false;
    try {
      const d = JSON.parse(fs.readFileSync(savePath, 'utf8'));
      if (!d.tv) { log('save is from before terrain (v0.8); starting a fresh world'); return false; }
      if (d.tv < 2) {
        // the world grew to 1000 m: keep every character, their gear and progress, and start them in the new starter town
        log('save is from the small map; generating the big world and keeping characters');
        W.nightN = d.nightN || 0; W.seasonOff = d.seasonOff || 0; W.time = d.time; W.dayLen = d.dayLen || 1200; W.nextId = Math.max(W.nextId, d.nextId || 1); W.progress = d.progress || {}; W.accounts = d.accounts || {}; W.bans = d.bans && d.bans.accts ? d.bans : { accts: {}, ips: {} };
        W.profiles = d.profiles || {}; W.guilds = d.guilds || {}; GOF = null; for (const n in W.profiles) { delete W.profiles[n].x; delete W.profiles[n].z; } W.beds = {};
        freshWorld((Math.random() * 1e9) | 0); return true;
      }
      S.setTerrain(S.genTerrain(d.seed)); syncIsleFort(); terrainNav = null;
      W.hw = d.hw || null; if (W.hw) { const H = W.hw; H.ids = []; H.raid = null; H.backAt = 0; H.raidAt = 600; H.foes = {}; if (H.dead) H.again = 60; for (const k in H.mem || {}) H.mem[k].id = 0; }
      W.wallets = d.wallets || {}; W.seed = d.seed; W.seaV = d.seaV || 0; W.faeV = d.faeV || 0; W.westV = d.westV || 0; W.massV = d.massV || 0; W.nightN = d.nightN || 0; W.seasonOff = d.seasonOff || 0; W.time = d.time; W.dayLen = d.dayLen || 1200; W.nextId = d.nextId; W.rockGoal = d.rockGoal || 0; W.profiles = d.profiles || {}; W.progress = d.progress || {}; W.accounts = d.accounts || {}; W.bans = d.bans && d.bans.accts ? d.bans : { accts: {}, ips: {} }; W.guilds = d.guilds || {}; GOF = null;
      for (const t of d.trees) { if (t.grow) { t.grow.t0 = W.clock - (t.grow.dur - t.grow.left); delete t.grow.left; } addTree(t); if (t.grow) GROWING.add(t); } for (const r of d.rocks) addRock(r);
      for (const i of d.items) { const it = spawnItem(i.type, i.x, i.y, i.z, 0, 0, 0, i.id, true, true); it.ry = i.ry || 0; if (i.wood) it.wood = i.wood; if (i.ttl) it.exp = W.clock + i.ttl; if (i.wreck) { it.wreck = i.wreck; it.label = i.label; it.y = i.y; } if (i.tre) { it.tre = i.tre; it.chest = true; it.label = i.label; } if (i.ex) it.ex = i.ex; if (i.inv) { it.inv = i.inv; it.owner = i.owner; it.ownerName = i.ownerName; it.ownerFlagged = i.ownerFlagged; } if (i.type === 'bag') { it.life = BAG_LIFE; it.born = W.clock - (BAG_LIFE - Math.min(BAG_LIFE, i.left || BAG_LIFE)); if (it.tre) it.life = 1e9; } }
      if (d.plants) loadPlants(d.plants, true); else loadPlants(S.genWorld(W.seed).plants);
      if (d.structs) for (const st of d.structs) { if (st.arriveAt) st.arriveAt += W.clock; if (st.upLeft) { st.upAt = W.clock + st.upLeft; delete st.upLeft; } if (st.settlers) for (const r of st.settlers) r.id = 0; addStruct(st); }
      // windows built before shutters faced outward: turn any whose shutters sit on the floor side
      for (const st of W.structs.values()) { if (!BUILDS[st.type] || BUILDS[st.type].shape !== 'window' || !st.slot) continue; const k = st.slot.indexOf('|'), F = k < 0 ? S.FRAME0 : (st.frame || S.FRAME0), loc = k < 0 ? st.slot : st.slot.slice(k + 1), p = loc.split(':'); if (p[0] !== 'e') continue;
        const sn = p[3] === 'h' ? { o: 'h', ci: +p[1], j: +p[2], frame: F } : { o: 'v', i: +p[1], cj: +p[2], frame: F }, ef = S.edgeFloors(sn, [...W.structs.values()]), base = (p[3] === 'h' ? 0 : Math.PI / 2) + F.a, flipped = Math.abs(Math.sin(((st.rot || 0) - base) / 2)) > 0.5;
        const want = ef[1] && !ef[0]; if (want !== flipped) st.rot = +(base + (want ? Math.PI : 0)).toFixed(4); }
      W.forts = freshForts(); for (const id in d.forts || {}) if (W.forts[id]) Object.assign(W.forts[id], d.forts[id]); clearIsleFort(); W.beds = d.beds || {}; W.graves = {}; { const best = {}; for (const it of W.items.values()) if (it.type === 'bag' && it.owner && !it.chest && (!best[it.owner] || (it.born || 0) > (best[it.owner].born || 0))) best[it.owner] = it; for (const n in best) W.graves[n] = best[n].id; }
      setupTown();
      for (const pt of d.pets || []) { if (SPECIES[pt.sp] && SPECIES[pt.sp].boat) { const b = spawnBoat(pt.sp, pt.x, pt.z, pt.yaw || 0, pt.owner, pt.key); if (b) { b.hp = Math.min(b.maxHp, pt.hp || b.maxHp); b.fv = pt.fv || 0; } continue; } const a = spawnAnimal(pt.sp, pt.x, pt.z, pt.owner, { sex: pt.sex, ag: pt.ag, name: pt.name }); if (a) { a.hp = Math.min(a.maxHp, pt.hp || a.maxHp); a.ai.follow = pt.follow !== false; if (pt.pet) a.pet = { stance: pt.pet.stance || 'def', armor: pt.pet.armor || null, bags: pt.pet.bags || null, inv: pt.pet.inv || {} }; } }
      log(`loaded world from ${savePath}: ${W.trees.size} trees, ${W.rocks.size} rocks, ${W.items.size} items`); return true;
    } catch (e) { log('load failed, generating a new world:', e.message); return false; }
  }

  /* ---------------- items ---------------- */
  const ITEM_Y = { branch: 0.06, log: 0.16, stone: 0.07, bag: 0.16 };
  const ITEM_LIFE = 120;
  function spawnItem(type, x, y, z, vx, vy, vz, id, rest, natural, wood) {
    const it = { id: id || newId(), type, x, y, z, vx, vy, vz, ry: Math.random() * 6.28, rest: !!rest }; if (wood) it.wood = wood;
    it.y += S.terrainH(x, z); if (rest) it.y = S.terrainH(x, z) + (ITEM_Y[type] != null ? ITEM_Y[type] : 0.07);
    if (type === 'bag') { it.born = W.clock; it.life = BAG_LIFE; } else if (!natural && type !== 'log') it.exp = W.clock + ITEM_LIFE;
    W.items.set(it.id, it); if (!rest || W.clock > 0) ev({ k: 'item', i: itemOut(it) }); return it;
  }
  function lootBag(x, z, inv, label) { if (!inv.length) return null; const b = spawnItem('bag', x, 0.6, z, rand(-0.5, 0.5), 1.5, rand(-0.5, 0.5)); b.inv = inv; b.label = label; b.owner = ''; b.ownerName = ''; W.events = W.events.filter(e => !(e.k === 'item' && e.i.id === b.id)); ev({ k: 'item', i: itemOut(b) }); return b; }
  function removeItem(it) { W.items.delete(it.id); ev({ k: 'igone', id: it.id }); if (it.type === 'bag' && it.ownerName && W.graves[it.ownerName] === it.id) { delete W.graves[it.ownerName]; const o = settlerOnline(it.ownerName); if (o) o.youDirty = true; } }
  /* where your belongings lie after you died: the newest bag of yours that is still there */
  function graveOut(c) { const id = W.graves[c.name], b = id && W.items.get(id); if (!b) return null; return { x: r2(b.x), z: r2(b.z), dl: Math.round(Math.max(0, (b.life || BAG_LIFE) - (W.clock - (b.born || W.clock)))), dun: b.x > S.DUN.x ? 1 : 0 }; }
  function stepItems(dt) {
    const sweep = tickN % 30 === 13;
    for (const it of W.items.values()) {
      if (it.rest) { if (sweep && it.exp && W.clock > it.exp) removeItem(it); continue; }
      if (it.exp && W.clock > it.exp) { removeItem(it); continue; }
      it.vy -= 16 * dt; it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
      if (it.x <= S.DUN.x) { it.x = S.clampWX(it.x, 0.5); it.z = S.clampWZ(it.z, 0.5); }
      const gy = Math.max(S.terrainH(it.x, it.z) + (ITEM_Y[it.type] != null ? ITEM_Y[it.type] : 0.07), ITEMS[it.type] && ITEMS[it.type].float ? S.WL - 0.02 : -1e9);
      if (it.y <= gy) { it.y = gy; it.vy *= -0.3; it.vx *= 0.65; it.vz *= 0.65; if (Math.abs(it.vy) < 0.8 && Math.hypot(it.vx, it.vz) < 0.5) { it.rest = true; it.vx = it.vy = it.vz = 0; ev({ k: 'item', i: itemOut(it) }); } }
    }
  }

  /* ---------------- characters ---------------- */
  class Char {
    constructor(o) {
      this.id = newId(); this.kind = o.kind; this.name = o.name; this.team = o.team || 'player';
      this.x = o.x; this.z = o.z; this.vx = 0; this.vz = 0; this.dx = 0; this.dz = 0; this.yaw = o.yaw || 0; this.faceYaw = this.yaw;
      this.maxHp = o.hp || 100; this.hp = this.maxHp; this.state = 'active'; this.stateT = 0; this.missing = new Set(); this.bleed = 0; this.burnT = 0;
      this.eqx = {}; this.inv = new Array(INV_SIZE).fill(null); this.equip = { head: null, chest: null, legs: null, feet: null, hands: null, back: null, main: null, off: null, chest2: null, legs2: null, ring2: null, neck: null, quiver: null };
      Object.assign(this.equip, o.equip || {});
      this.carry = null; this.app = o.app || { skin: pick(SKINS), hair: pick(HAIRS), hairStyle: Math.floor(Math.random() * 3), beard: Math.random() < 0.3 };
      this.flagT = 0; this.c = { st: 'idle', t: 0, dur: 0, dir: 'right', bdir: 'left', bt: 0, resolved: false, held: false, charge: 0, power: 1 };
      this.drawing = false; this.drawT = 0; this.loaded = true; this.reloadT = 0; this.cd = 0; this.frozenT = 0; this.burnT = 0; this.aimX = 0; this.aimY = 1.1; this.aimZ = 0; this.wantCast = false; this.kickT = -1; this.kicked = false;
      this.inp = { mx: 0, mz: 0, run: false, yaw: 0, blk: false, bdir: 'left', seq: 0 }; this.client = null; this.ai = null; this.admin = false;
      this.cower = false; this.panic = false; this.deadT = 0; this.youDirty = true; this.lastMsg = {};
      this.sta = STA.max; this.staDelay = 0; this.y = 0; this.vy = 0; this.gy = 0; this.crouch = false;
      this.rad = 0.3; this.sp = null; this.owner = null; this.mount = 0; this.rider = 0; this.sleep = null;
      this.mana = MANA.max; this.manaDelay = 0; this.armed = o.kind !== 'player'; this.roll = null; this.climb = null; this.band = null;
    }
    get alive() { return this.state !== 'dead'; }
    /* the weapon in the hand that is swinging: with a second weapon in the off hand, blows alternate (c.hand says whose turn it is) */
    get offW() { return this.hasHand('L') ? S.dualOff(this.equip) : null; }
    get w() { if (this.c && this.c.hand === 'L') { const o = this.offW; if (o) return WEAPONS[o]; } const m = this.equip.main; return (m && WEAPONS[m] && this.hasHand('R')) ? WEAPONS[m] : WEAPONS.fists; }
    get wid() { if (this.c && this.c.hand === 'L') { const o = this.offW; if (o) return o; } const m = this.equip.main; return (m && WEAPONS[m] && this.hasHand('R')) ? m : null; }
    hasHand(s) { return !this.missing.has('fore' + s) && !this.missing.has('arm' + s); }
    hasShield() { return !!(this.equip.off && /^shield/.test(this.equip.off) && this.hasHand('L') && !(this.wid && this.w.twoH)); }
    spend(n) { this.sta = Math.max(0, this.sta - n); this.staDelay = STA.delay; }
    armor() { const a = { head: 0, torso: 0, arms: 0, legs: 0 }; for (const s in this.equip) { const id = this.equip[s]; const d = id && ITEMS[id]; if (d && d.armor) { const kk = S.armorK(this.race, s); for (const k in d.armor) a[k] += d.armor[k] * kk; } } for (const k in a) a[k] = Math.min(0.85, a[k]); return a; }
    lookOut() { return { sd: this.side || undefined, k: 'look', id: this.id, x: Math.round(this.x * 100) / 100, z: Math.round(this.z * 100) / 100, name: this.name, kind: this.kind, cz: this.citizen ? 1 : undefined, team: this.team, app: this.app, equip: this.equip, missing: [...this.missing], st: this.state, sp: this.sp || undefined, pg: this.sp && this.pet && (this.pet.armor || this.pet.bags) ? [this.pet.armor || '', this.pet.bags || ''] : undefined, sex: this.sex || undefined, ag: this.ag != null && this.ag < 1 ? Math.round(this.ag * 20) / 20 : undefined, owner: this.owner || undefined, job: this.settle ? this.settle.rec.job : undefined, comp: this.companion || undefined, recruit: this.ai instanceof TownCivAI ? 1 : undefined, jeweler: this.ai instanceof TownCivAI && this.ai.role.job === 'trader' ? 1 : undefined, vendor: this.vendor || undefined, home: this.settle ? this.settle.owner : undefined, boss: this.dunBoss ? 1 : undefined, guild: this.kind === 'player' ? guildName(this.name) : undefined }; }
    msg(text, cls, key) { if (!this.client) return; if (key) { const t = W.clock; if (this.lastMsg[key] && t - this.lastMsg[key] < 2) return; this.lastMsg[key] = t; } send(this.client, { t: 'msg', text, cls: cls || 'info' }); }
  }
  function lookChanged(c) { ev(c.lookOut()); c.youDirty = true; }
  function addChar(c) { W.chars.set(c.id, c); ev(c.lookOut()); return c; }
  function removeChar(c) { W.chars.delete(c.id); ev({ k: 'gone', id: c.id }); }

  function spawnPoint(cx = 0, cz = 0, r0 = 0, r1 = 8) {
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * 6.28, d = rand(r0, r1); const dz0 = cx > S.DUN.x, x = dz0 ? cx + Math.cos(a) * d : S.clampWX(cx + Math.cos(a) * d, 2), z = dz0 ? cz + Math.sin(a) * d : S.clampWZ(cz + Math.sin(a) * d, 2); if (dz0 && !dunFree(x, z)) continue;
      let ok = true; near(x, z, 2, o => { if (o.ob === 'box' && !o.high && boxPush(o, x, z, 0.5)) ok = false; if (o.ob === 'rock' && W.rocks.has(o.id) && Math.hypot(o.x - x, o.z - z) < o.s + 0.8) ok = false; if (o.ob === 'tree' && o.st !== 'down' && Math.hypot(o.x - x, o.z - z) < 0.9) ok = false; });
      if (ok) return { x, z };
    }
    return { x: cx, z: cz };
  }
  function standCands(x, z) {
    const out = [];
    near(x, z, 2.5, o => {
      if (o.ob === 'box') { if (boxLive(o)) out.push(o); }
      else if (o.ob === 'rock') { if (W.rocks.has(o.id)) out.push({ x: o.x, z: o.z, r: o.s * 0.85, top: (o.y || 0) + o.s * 0.95, standR: o.s * 0.6 }); }
      else if (o.ob === 'struct') { if (W.structs.has(o.id) && o.built && (o.type === 'crafting_table' || o.type === 'bed')) out.push({ x: o.x, z: o.z, r: o.r, top: (o.y || 0) + BUILDS[o.type].h, standR: o.r * 0.8 }); }
    });
    return out;
  }
  function freeAt(x, z) {
    if (x > S.DUN.x) return dunFree(x, z) ? S.DUN.y : null;
    if (!S.inWorld(x, z, 1) || S.waterDepth(x, z) > 0.3 || S.slopeAt(x, z) > S.MAX_SLOPE) return null; let ok = true;
    near(x, z, 2, o => {
      if (o.ob === 'tree' && W.trees.has(o.id) && Math.hypot(o.x - x, o.z - z) < o.r + 0.3) ok = false;
      if (o.ob === 'box' && !o.high && boxLive(o) && S.climbMode(o) !== 'top' && x > o.x0 - 0.3 && x < o.x1 + 0.3 && z > o.z0 - 0.3 && z < o.z1 + 0.3) ok = false;
    });
    return ok ? S.supportAt(x, z, S.terrainH(x, z) + 2.4, standCands(x, z)) : null;
  }
  function tryClimb(c, fx, fz, wet) {   // wet: a swimmer hauling out onto something low at the waterline (a dock's landing steps or its deck)
    if (c.carry || (c.swim && !wet) || c.sta < 8 || (!c.hasHand('L') && !c.hasHand('R'))) return null;
    const l = Math.hypot(fx, fz); if (l < 0.1) { fx = Math.sin(c.yaw); fz = Math.cos(c.yaw); } else { fx /= l; fz /= l; }
    const L = S.findLedge(c.x, c.z, wet ? Math.min(c.y, S.WL - 0.3) : c.y, fx, fz, standCands(c.x, c.z), freeAt); if (!L) return null; if (wet) { if (L.mode !== 'top' || L.top > S.WL + 0.8) return null; c.swim = false; }
    c.climb = Object.assign(L, { t: 0 }); c.spend(10); c.c.st = 'idle'; c.drawing = false; c.band = null; c.vy = 0; c.yaw = c.faceYaw = Math.atan2(L.dx, L.dz);
    ev({ k: 'climb', id: c.id, cl: L }); return L;
  }
  /* standing on a tower's deck near the top of its ladder: F climbs back down */
  function ladderTop(c) {
    for (const st of W.structs.values()) { if (!st.built || !S.TOWERS[st.type] || Math.abs(st.x - c.x) > 3 || Math.abs(st.z - c.z) > 3) continue; const L = S.towerLadder(st.type, st.x, st.z, st.rot), top = (st.y || 0) + L.deck;
      if (Math.abs(c.y - top) > 0.4) continue; const d = Math.hypot(c.x - (L.ex - L.nx * 0.45), c.z - (L.ez - L.nz * 0.45)); if (d < 1.1) return { st, L, top, d }; }
    return null;
  }
  function climbDown(c, ld) {
    if (c.climb || c.carry) return; const { L, top } = ld, fx = L.ex + L.nx * 0.95, fz = L.ez + L.nz * 0.95, y1 = S.supportAt(fx, fz, S.terrainH(fx, fz) + 0.5, standCands(fx, fz));
    const cl = { mode: 'down', x0: +c.x.toFixed(2), z0: +c.z.toFixed(2), y0: +top.toFixed(2), ex: +L.ex.toFixed(2), ez: +L.ez.toFixed(2), dx: L.nx, dz: L.nz, top: +top.toFixed(2), x1: +fx.toFixed(2), z1: +fz.toFixed(2), y1: +y1.toFixed(2), dur: +(0.8 + 0.2 * (top - y1)).toFixed(2) };
    c.climb = Object.assign(cl, { t: 0 }); c.c.st = 'idle'; c.drawing = false; c.band = null; c.vy = 0; c.yaw = c.faceYaw = Math.atan2(-L.nx, -L.nz); ev({ k: 'climb', id: c.id, cl });
  }
  // how far a blink may go along a line before a wall stops it (0 = no wall in the way)
  function wallAlong(c, tx, tz, d) { let wall = 0; for (let k = 0.2; k <= d + 0.01 && !wall; k += 0.2) { const x = c.x + tx * k, z = c.z + tz * k; near(x, z, 2.5, o => { if (!wall && o.ob === 'box' && S.blocksAt(o, c.y) && boxLive(o) && boxPush(o, x, z, 0.12)) wall = k; }); } return wall; }
  function startRoll(c, d) {
    if (!Array.isArray(d) || c.state !== 'active' || c.roll || c.climb || c.swim || S.waterDepth(c.x, c.z) > 0.5 || c.frozenT > 0 || c.y > c.gy + 0.05 || c.sta < STA.roll) return;
    if ((c.carry && c.carry.type === 'log') || c.c.st === 'strike' || c.missing.has('legL') || c.missing.has('legR') || c.missing.has('shinL') || c.missing.has('shinR')) return;
    let dx = +d[0], dz = +d[1]; const l = Math.hypot(dx, dz); if (!(l > 0.1)) { dx = Math.sin(c.yaw); dz = Math.cos(c.yaw); } else { dx /= l; dz /= l; }
    c.roll = { t: 0, dx, dz }; c.spend(STA.roll * (1 - Math.min(0.7, (c.mods && c.mods.sprint) || 0))); c.c.st = 'idle'; c.c.held = false; c.drawing = false; c.band = null; c.yaw = c.faceYaw = Math.atan2(dx, dz);
  }
  function setArmed(c, on) {
    if (c.armed === on || c.state !== 'active') return; c.armed = on;
    if (!on) { if (c.c.st === 'block' || c.c.st === 'windup') { c.c.st = 'idle'; c.c.t = 0; } c.drawing = false; c.wantCast = false; }
  }
  /* pull an arrow or bolt out of yourself: it hurts a little, and the shaft comes back if it did not snap */
  function pullArrow(c) {
    if (!c.alive || !c.arrows || !c.arrows.length) return c.msg('There is nothing stuck in you.', 'info', 'pull');
    if ((c.pullAt || 0) > W.clock) return; if (c.state !== 'active' && c.state !== 'down') return;
    c.pullAt = W.clock + 0.6; const a = c.arrows.pop(); c.hp = Math.max(1, c.hp - 3); c.bleed = Math.max(c.bleed || 0, 0.4);
    const A = a.ammo && S.AMMO[a.ammo]; let back = false; if (A && A.keep > 0 && Math.random() < Math.max(0.5, A.keep)) back = invAdd(c, a.ammo, 1) === 0;
    ev({ k: 'pull', t: c.id, pid: a.pid }); c.youDirty = true;
    c.msg(`You pull out ${a.ammo && /bolt/.test(a.ammo) ? 'a bolt' : 'an arrow'}${back ? ' and keep it' : A ? '. It snapped' : ''}.${c.arrows.length ? ` ${c.arrows.length} still in you.` : ''}`, back ? 'good' : 'info', 'pull');
  }
  /* merge partial stacks and order the bag: weapons and tools, gear, ammo, food and medicine, keys, then materials */
  const SORT_K = { blunt: 0, cut: 0, pierce: 0, tool: 1, wear: 2, ammo: 3, food: 4, med: 4, key: 5, res: 7 };
  function sortInv(c) {
    const plain = s => s && Object.keys(s).every(k => k === 'id' || k === 'n'), byId = new Map(), rest = [];
    for (const s of c.inv) { if (!s) continue; if (plain(s)) byId.set(s.id, (byId.get(s.id) || 0) + s.n); else rest.push(s); }
    const out = [...rest]; for (const [id, n0] of byId) { const max = (ITEMS[id] && ITEMS[id].stack) || 1; for (let n = n0; n > 0; n -= max) out.push({ id, n: Math.min(max, n) }); }
    const key = s => { const d = ITEMS[s.id] || {}; return [SORT_K[d.kind] != null ? SORT_K[d.kind] : 6, d.name || s.id]; };
    out.sort((a, b) => { const A = key(a), B = key(b); return A[0] - B[0] || (A[1] < B[1] ? -1 : A[1] > B[1] ? 1 : (b.n || 0) - (a.n || 0)); });
    if (out.length > c.inv.length) return c.msg('Your bags are too full to sort.', 'info');
    c.inv = out.concat(Array(c.inv.length - out.length).fill(null)); c.youDirty = true; c.msg('Inventory sorted.', 'info', 'sort');
  }
  /* put what you carry into nearby containers that already hold some of it, or that are made for it (sticks into the stick barrel), never what is on your hotbar */
  function quickStack(c, keep) {
    const keepS = new Set(keep); let moved = 0, boxes = 0;
    for (const st of W.structs.values()) {
      const B = BUILDS[st.type]; if (!st.built || !B || !B.store || !st.inv || Math.hypot(st.x - c.x, st.z - c.z) > 6 || Math.abs((st.y || 0) - c.y) > 3 || !storeAccess(c, st)) continue;
      let here = 0;
      for (const id of new Set([...Object.keys(st.inv), ...(B.store.only || [])])) { if (id === 'log' || (!(st.inv[id] > 0) && !B.store.only) || keepS.has(id) || (B.store.only && !B.store.only.includes(id))) continue; const have = invCount(c, id); if (!have) continue; const room = S.storeRoom(B, st.inv, id); if (room <= 0) break; const n = Math.min(room, have); invTake(c, id, n); st.inv[id] = (st.inv[id] || 0) + n; here += n; }
      if (here) { moved += here; boxes++; ev({ k: 'struct', s: structOut(st) }); }
    }
    if (!moved) return c.msg('Nothing to stack: no chest nearby already holds what you carry.', 'info', 'qstack');
    c.youDirty = true; c.msg(`Stacked ${moved} item${moved > 1 ? 's' : ''} into ${boxes} container${boxes > 1 ? 's' : ''}.`, 'good', 'qstack');
  }
  function startBandage(c) {
    if (c.state !== 'active' || c.band || c.roll || c.climb) return;
    if (invCount(c, 'bandage') < 1) return c.msg('You have no bandages.', 'info', 'band');
    if (c.hp >= c.maxHp && !c.bleed) return c.msg('You are not hurt.', 'info', 'band');
    if (c.c.st !== 'idle' && c.c.st !== 'block') return;
    c.c.st = 'idle'; c.drawing = false; c.band = { t: 0 }; ev({ k: 'bandage', id: c.id });
  }
  function healSpell(c) {
    let best = null, bd = 1.8;
    for (const t of W.chars.values()) { if (t === c || !t.alive) continue; if (Math.hypot(t.x - c.x, t.z - c.z) > 12) continue; const d = Math.hypot(t.x - c.aimX, t.z - c.aimZ); if (d < bd) { bd = d; best = t; } }
    const t = best || c; t.hp = Math.min(t.maxHp, t.hp + 30 * (1 + ((c.mods && c.mods.magic) || 0)) * healMul(t)); t.bleed = 0; t.youDirty = true;
    ev({ k: 'heal', id: t.id, from: c.id }); if (t !== c) t.msg(`${c.name} healed you.`, 'good', 'healed');
  }
  function moveBoat(c, dt) {
    const B = S.BOATS[c.sp]; if (c.rideVel) { c.vx = c.rideVel[0]; c.vz = c.rideVel[1]; c.rideVel = null; } else { const k = Math.pow(0.35, dt); c.vx *= k; c.vz *= k; }
    const ox = c.x, oz = c.z; c.x += c.vx * dt; c.z += c.vz * dt;
    if (!S.boatFits(B, c.x, c.z, c.yaw)) { if (S.boatFits(B, c.x, oz, c.yaw)) { c.z = oz; c.vz = 0; } else if (S.boatFits(B, ox, c.z, c.yaw)) { c.x = ox; c.vx = 0; } else { c.x = ox; c.z = oz; c.vx = c.vz = 0; } if (c.ride) c.ride.spd *= -0.25; }
    near(c.x, c.z, 3, o => { if (o.ob === 'box') { if (!S.blocksAt(o, S.WL - 0.3) || !boxLive(o)) return; const q = boxPush(o, c.x, c.z, c.rad); if (q) { c.x = q[0]; c.z = q[1]; if (c.ride) c.ride.spd *= 0.5; } } });
    c.x = S.clampWX(c.x, 3); c.z = S.clampWZ(c.z, 3);
  }
  function moveChar(c, dt) {
    if (c.swallowedBy) return; if (c.deck) return deckMove(c, dt); if (c.climb || c.mount || c.sleep) return; if (isBoat(c)) return moveBoat(c, dt); if (isSea(c)) return moveSea(c, dt);
    const wm = c.y > S.WL + 0.05 ? 1 : S.waterSpeed(c.x, c.z); let dx = c.dx * wm, dz = c.dz * wm;   // wading slows you only when your feet are in the water: not on a dock or a bridge over it
    if (c.state !== 'active') { dx = 0; dz = 0; }
    const acc = (c.kind === 'player' ? 22 : 15) * dt; const ex = dx - c.vx, ez = dz - c.vz; const el = Math.hypot(ex, ez);
    if (c.rideVel) { c.vx = c.rideVel[0] * wm; c.vz = c.rideVel[1] * wm; c.rideVel = null; }
    else if (c.roll) { const sp = S.rollSpeed(clamp(c.roll.t / ROLL.dur, 0, 1)); c.vx = c.roll.dx * sp; c.vz = c.roll.dz * sp; }
    else if (c.dash) { c.vx = c.dash.dx * c.dash.sp; c.vz = c.dash.dz * c.dash.sp; }
    else if (c.state === 'kd' || c.state === 'down') { c.vx *= Math.pow(0.02, dt); c.vz *= Math.pow(0.02, dt); }
    else if (el > acc) { c.vx += ex / el * acc; c.vz += ez / el * acc; } else { c.vx = dx; c.vz = dz; }
    const ox = c.x, oz = c.z; c.x += c.vx * dt; c.z += c.vz * dt;
    if (S.steepAt(ox, oz, c.x, c.z, c.y)) {
      if (!S.steepAt(ox, oz, c.x, oz, c.y)) { c.z = oz; c.vz = 0; } else if (!S.steepAt(ox, oz, ox, c.z, c.y)) { c.x = ox; c.vx = 0; } else { c.x = ox; c.z = oz; c.vx = c.vz = 0; }
    }
    if (c.state === 'active' && !c.roll && !c.rider) { const tr = (c.c.st === 'strike' ? 4 : 11) * (c.sp ? 0.5 : 1) * dt; c.yaw += clamp(angWrap(c.faceYaw - c.yaw), -tr, tr); }
    // a fast move (a roll, a dash, a gallop) is walked in short steps against walls, so a thin wall cannot be skipped over between two ticks
    { const mx = c.x - ox, mz = c.z - oz, ml = Math.hypot(mx, mz); if (ml > 0.12 && ml < 3) { const L = []; near((ox + c.x) / 2, (oz + c.z) / 2, 2.5 + ml, o => { if (o.ob === 'box' && S.blocksAt(o, c.y) && boxLive(o)) L.push(o); });
      if (L.length) { const n = Math.ceil(ml / 0.1); let px = ox, pz = oz; for (let k = 0; k < n; k++) { px += mx / n; pz += mz / n; for (const o of L) { const q = boxPush(o, px, pz, c.rad); if (q) { px = q[0]; pz = q[1]; } } } c.x = px; c.z = pz; } } }
    // static obstacles
    near(c.x, c.z, 2.5, o => {
      let R;
      if (o.ob === 'tree') { if (!W.trees.has(o.id)) return; R = o.r + 0.3; }
      else if (o.ob === 'struct') { if (!W.structs.has(o.id) || !o.built || isPiece(o) || (o.puller && o.puller === c.id)) return; if (BUILDS[o.type] && (o.y || 0) + BUILDS[o.type].h <= c.y + CLIMB.step) return; R = o.r + c.rad - 0.05; }
      else if (o.ob === 'box') { if (!S.blocksAt(o, c.y) || !boxLive(o)) return; const q = boxPush(o, c.x, c.z, c.rad); if (q) { c.x = q[0]; c.z = q[1]; } return; }
      else { if (!W.rocks.has(o.id) || (o.y || 0) + o.s * 0.95 <= c.y + CLIMB.step) return; R = o.s * 0.85 + c.rad - 0.02; }
      const ox = c.x - o.x, oz = c.z - o.z; const d = Math.hypot(ox, oz);
      if (d < R && d > 1e-4) { c.x = o.x + ox / d * R; c.z = o.z + oz / d * R; }
    });
    if (c.x <= S.DUN.x) { c.x = S.clampWX(c.x, 0.5); c.z = S.clampWZ(c.z, 0.5); }
  }
  function speedFor(c) {
    const I = c.inp, il = Math.hypot(I.mx, I.mz); const back = il > 0.1 && (I.mx * Math.sin(c.faceYaw) + I.mz * Math.cos(c.faceYaw)) / il < -0.3;
    const sprint = I.run && !c.crouch && c.sta > 1 && !back;
    let sp = sprint ? 5.8 : c.crouch ? 1.6 : back ? 2.5 : 3.0;
    if (c.band) sp = Math.min(sp, 1.3);
    if (c.c.st === 'block') sp = 1.7; if (c.c.st === 'strike') sp *= 0.6;
    if (c.carry) sp *= c.carry.type === 'log' ? (c.carry.n > 1 ? 0.45 : 0.55) : (c.carry.n > 6 ? 0.82 : 0.92);
    if (c.wagon) sp *= WG.footMul;
    if (c.missing.size) sp *= 0.85; if (!c.loaded && c.w.ranged === 'xbow') sp *= 0.5; if (c.slowUntil > W.clock) sp *= 1 - (c.slowK || 0.4); if (c.hunger) sp *= 1 + c.hunger.speed; if (c.mods && c.mods.speed) sp *= 1 + c.mods.speed; return sp;
  }

  /* ---------------- combat ---------------- */
  function startAttack(c, dir) {
    if (c.swallowedBy) return false;
    if (c.state === 'active' && lines.has(c.id) && c.w.rod) return fishPress(c);
    if (c.state !== 'active' || c.carry || c.climb || c.roll || (c.swim && c.w.ranged)) return false; const cc = c.c;
    if (c.client && !c.armed) { setArmed(c, true); return false; }
    if (!(cc.st === 'idle' || cc.st === 'block')) return false;
    { const dual = !!c.offW; cc.hand = dual && c.lastHand === 'R' && W.clock - (c.lastAtkT || -9) < 2.5 ? 'L' : 'R'; if (dual && !c.hasHand('R')) cc.hand = 'L'; }   // two weapons: the hands take turns; after a pause the main hand leads again
    if (!c.wid && !c.hasHand('R')) return false; if (c.grab || c.heldBy) return false; unhide(c);
    if (c.sta < 4) { c.msg('Too exhausted to swing.', 'info', 'tired'); return false; }
    const w = c.w; if (w.ranged) return rangedPress(c); if (w.rod) dir = 'up';
    c.lastHand = cc.hand; c.lastAtkT = W.clock; c.spend(STA.attack(w)); cc.st = 'windup'; cc.dir = DIRS.includes(dir) ? dir : 'right'; cc.t = 0; cc.held = true; cc.charge = 0; cc.power = 1;
    cc.dur = (c.kind === 'player' ? 0.3 : (c.ai && c.ai.windup) || 0.55) / w.speed / (1 + ((ringOf(c) || NO_RING).atk || 0) + ((c.mods && c.mods.atk) || 0)); cc.resolved = false; return true;
  }
  function feint(c) {
    const cc = c.c; if (c.state !== 'active' || cc.st !== 'windup') return false;
    cc.st = 'recover'; cc.t = 0; cc.dur = 0.16; cc.charge = 0; cc.held = false; c.spend(5); ev({ k: 'feint', id: c.id }); return true;
  }
  function setBlock(c, on, dir) {
    const cc = c.c; if (c.state !== 'active') return;
    if (on && !c.carry && c.armed && !c.band && !c.roll && !c.climb) { if (cc.st === 'idle') { cc.st = 'block'; cc.bt = 0; cc.t = 0; } if (cc.st === 'block') cc.bdir = DIRS.includes(dir) ? dir : cc.bdir; }
    else if (cc.st === 'block') { cc.st = 'idle'; cc.t = 0; }
  }
  function updateCombat(c, dt) {
    const cc = c.c; cc.t += dt; const w = c.w;
    if (cc.st === 'windup' && cc.t >= cc.dur) {
      if (c.ai && c.ai.holdT > 0) { c.ai.holdT -= dt; cc.held = c.ai.holdT > 0; } else if (c.ai) cc.held = false;
      if (cc.held && cc.charge < 1.6 && c.sta > 0) { cc.charge += dt; cc.t = cc.dur; c.sta = Math.max(0, c.sta - 8 * dt); c.staDelay = 0.5; }
      else { const ch = Math.min(1, cc.charge / 0.8); cc.power = (c.kind === 'player' ? 0.55 + 1.05 * ch : 1 + 0.6 * ch) * (cc.hand === 'L' && c.offW ? S.DUAL.offDmg : 1); cc.st = 'strike'; cc.t = 0; cc.dur = (c.wid ? 0.17 : 0.12) / w.speed; cc.resolved = false; if (cc.charge > 0.3) ev({ k: 'heavy', id: c.id }); }
    }
    else if (cc.st === 'strike') { if (!cc.resolved && cc.t >= cc.dur * 0.5) { cc.resolved = true; resolveStrike(c); } if (cc.st === 'strike' && cc.t >= cc.dur) { cc.st = 'recover'; cc.t = 0; cc.dur = 0.3 / w.speed * (c.offW ? S.DUAL.recover : 1); c.lastAtkT = W.clock; } }
    else if ((cc.st === 'recover' || cc.st === 'stagger') && cc.t >= cc.dur) { cc.st = 'idle'; cc.t = 0; }
    else if (cc.st === 'block') cc.bt += dt;
    if (c.kickT >= 0) { c.kickT += dt; if (!c.kicked && c.kickT >= 0.2) { c.kicked = true; resolveKick(c); } if (c.kickT > 0.42) c.kickT = -1; }
  }
  function blocksAgainst(t, a) {
    const cc = t.c; if (cc.st !== 'block' || t.state !== 'active') return false;
    const dx = a.x - t.x, dz = a.z - t.z, l = Math.hypot(dx, dz) || 1; const dot = (dx * Math.sin(t.yaw) + dz * Math.cos(t.yaw)) / l;
    if (t.hasShield()) return dot > -0.1;
    if (!t.wid && a.wid) return false;
    return dot > 0.3 && cc.bdir === MIRROR[a.c.dir];
  }
  function resolveStrike(a) {
    const w = a.w, cc = a.c; const reach = w.reach + 0.8; const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    if (w.rod && a.kind === 'player') return castLine(a);
    const slash = (cc.dir === 'left' || cc.dir === 'right') && a.wid && !w.spear;
    const cosLim = Math.cos((slash ? 75 : 38) * Math.PI / 180); if (fishes.size) fishStrike(a, reach, fx, fz, cosLim); if (critters.size) critStrike(a, reach, fx, fz, cosLim);
    const cands = [];
    for (const t of W.chars.values()) {
      if (t === a || t.id === a.mount || t.id === a.rider) continue; const dx = t.x - a.x, dz = t.z - a.z; const d = Math.hypot(dx, dz) - (t.rad - 0.3); if (d > reach || d < 0.01) continue;
      if ((dx * fx + dz * fz) / d < cosLim) continue; if (d > 0.9 && !losClear(a.x, a.z, t.x, t.z)) continue; cands.push({ t, d });
    }
    cands.sort((p, q) => p.d - q.d);
    let hits = 0; const maxHits = slash ? 2 : 1;
    for (const { t } of cands) {
      if (t.alive && blocksAgainst(t, a)) {
        const parry = t.c.bt < 0.22; cc.st = 'stagger'; cc.t = 0; cc.dur = parry ? 0.85 : 0.45;
        if (!parry) { t.spend(STA.blocked(w.dmg * cc.power) * (t.hasShield() ? 0.7 : 1) * (1 - Math.min(0.7, (t.mods && t.mods.block) || 0))); if (t.sta <= 0) { t.c.st = 'stagger'; t.c.t = 0; t.c.dur = 0.8; t.msg('Your guard broke — out of stamina!', 'bad'); } }
        ev({ k: 'block', a: a.id, t: t.id, p: parry ? 1 : 0 });
        if (parry) { a.msg('Parried!', 'info'); t.msg('Parry!', 'good'); }
        return;
      }
      const eff = hurt(t, a, { src: 'melee', dmg: w.dmg * cc.power * (a.dmgMul || 1) * (a.swim && !fxFlag(a, 'tide') ? S.SWIM.dmg : 1) * (a.hunger ? 1 + a.hunger.dmg : 1), kind: w.kind, dism: w.dism * cc.power, knock: w.knock * cc.power, dx: fx, dz: fz, attackDir: cc.dir });
      if (a.night === 'wraith' && eff > 0 && a.alive) a.hp = Math.min(a.maxHp, a.hp + eff * 0.5);
      if (a.mods && a.mods.leech && eff > 0 && a.alive) { a.hp = Math.min(a.maxHp, a.hp + eff * a.mods.leech * healMul(a)); a.youDirty = true; }
      if (++hits >= maxHits) break;
    }
    if (!hits) worldHit(a);
  }
  function resolveKick(a) {
    const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    for (const t of W.chars.values()) {
      if (t === a) continue; const dx = t.x - a.x, dz = t.z - a.z, d = Math.hypot(dx, dz); if (d > 1.15 || d < 0.01 || (dx * fx + dz * fz) / d < 0.6) continue;
      if (t.alive && t.hasShield() && t.c.st === 'block' && blocksAgainst(t, a)) { t.c.st = 'stagger'; t.c.t = 0; t.c.dur = 0.9; ev({ k: 'block', a: a.id, t: t.id, p: 0, kick: 1 }); a.msg('Guard broken!', 'good'); continue; }
      hurt(t, a, { src: 'melee', dmg: 6, kind: 'blunt', dism: 0, knock: 7, dx: fx, dz: fz, attackDir: 'kick', forceDown: true });
    }
  }
  function pickSeg(attackDir) {
    const tbl = SEG_WEIGHTS[attackDir === 'up' ? 'up' : attackDir === 'down' ? 'down' : attackDir === 'kick' ? 'kick' : 'slash'];
    let tot = 0; for (const [, w] of tbl) tot += w; let r = Math.random() * tot;
    for (const [s, w] of tbl) { r -= w; if (r <= 0) return (s === 'torso' || s === 'head') ? s : s + (Math.random() < 0.5 ? 'L' : 'R'); }
    return 'torso';
  }
  /* rings (two) and a necklace: their rolled stats add up */
  const RING_SLOTS = ['ring', 'ring2', 'neck'], NO_RING = Object.freeze({});
  function ringOf(c) { if (!c || !c.equip) return null; let out = null; for (const sl of RING_SLOTS) { const id = c.equip[sl], d = id && ITEMS[id]; if (!d || !d.ring) continue; out = out || {}; for (const k in d.ring.stats) out[k] = (out[k] || 0) + d.ring.stats[k]; } return out; }
  const jewel = (kind, tier) => `${kind}_${clamp(tier, 0, 4)}_${randi(1, 2e9)}`;
  function applyRingHp(c) { const r = ringOf(c), hp = r && r.hp ? r.hp : 0; if ((c.ringHp || 0) === hp) return; c.maxHp += hp - (c.ringHp || 0); c.hp = Math.min(c.maxHp, c.hp + Math.max(0, hp - (c.ringHp || 0))); c.ringHp = hp; c.youDirty = true; }
  function innocent(t, a) { if (!a || a === t || a.side || t.side) return false; if (a.kind === 'player' && sameSide(a.name, t.kind === 'player' ? t.name : t.owner)) return false;   // nothing you do to your own party or guild makes you a criminal
    if (a.kind === 'player' && t.kind === 'player' && duelOn(a.name, t.name)) { duelTouch(a.name, t.name); return false; } if (t.sp) return !!(t.owner && a.kind === 'player' && a.name !== t.owner); if (t.team === 'bandit' || t.team === 'undead' || t.flagT > 0) return false; if (a.team === 'law' || a.team === 'bandit' || a.team === 'undead') return false; return true; }
  function flag(c, why) { if (c.team === 'law' || c.team === 'bandit' || c.team === 'undead') return; const was = c.flagT > 0; c.flagT = 180 * (1 - Math.min(0.6, (c.mods && c.mods.flag) || 0)); c.youDirty = true; if (!was) { c.msg(S.CITY_MODE ? `Wanted (${why}). People will remember you for a while.` : `You are flagged as a criminal (${why}). Guards will attack you.`, 'bad'); ev({ k: 'flag', id: c.id, on: 1 }); } }
  const ownKind = (a, t) => !!a && a !== t && !a.client && !t.client && !a.companion && !t.companion && (a.team === 'undead' || a.team === 'bandit') && a.team === t.team;
  function hurt(t, a, o) {
    if (t.laneShop || (a && a !== t && a.side && a.side === t.side)) return 0;
    if (a && a !== t && a.team === 'warden' && t.team === 'warden') return 0;
    if (ownKind(a, t)) return 0;   // the dead never harm the dead, nor bandits their own band
    if (t.marshal && o && o.dmg > 0) o = Object.assign({}, o, { dmg: o.dmg * 0.4, dism: 0 });   // the Marshal's plate turns most of a blow, and nothing takes a limb off him   // Hearthwardens never harm each other, whatever a swing or a falling tree does   // the lane: nobody can harm their own side, or a quartermaster
    if (a && t.side && a.side && a.kind === 'player') (t.assist = t.assist || {})[a.name] = W.clock;
    if (t.sp && t.pet && t.pet.armor && S.PET_GEAR[t.pet.armor] && o && o.dmg > 0) o = Object.assign({}, o, { dmg: o.dmg * (1 - S.PET_GEAR[t.pet.armor].res) });   // barding
    if (t.side && o.dism) o = Object.assign({}, o, { dism: 0 });   // no lost limbs or heads in the lane: fights there are settled by health alone
    if (a && a !== t && a.kind !== 'player' && (a.team === 'law' || a.team === 'merc') && !a.companion && (t.team === 'law' || t.team === 'merc' || !(a.ai && (a.ai.target === t || hostileTo(a.ai, t))))) return 0;   // a guard's or mercenary's stray blow or arrow does nothing to other guards, or to anyone they are not actually fighting
    if (a && a.kind === 'player' && a.x > S.DUN.x && o.dmg > 0) { const dg = dunAt(a.x); if (dg && dg.twist === 'glass') o = Object.assign({}, o, { dmg: o.dmg * 2 }); }
    if (a && a.mods && o.dmg) { const m = a.mods, src = o.src; let k = 1 + (m.dmg || 0); const far = Math.hypot(t.x - a.x, t.z - a.z) > 15;
      if (src === 'melee') { k += m.melee || 0; if (m.rage && a.hp < a.maxHp * 0.4) k += m.rage; } else if (src === 'ranged') k += (m.ranged || 0) + (far ? m.far || 0 : 0); else if (src === 'gun') k += (m.gun || 0) + (far ? m.far || 0 : 0); else if (src === 'magic') k += (m.magic || 0) + ((o.spell && m[o.spell]) || 0);
      if (m.exec && t.hp < t.maxHp * 0.3) k += m.exec; if (m.beast && (t.sp || t.zombie)) k += m.beast;
      o = Object.assign({}, o, { dmg: o.dmg * Math.max(0.1, k), knock: (o.knock || 0) * (src === 'melee' ? 1 + (m.knock || 0) : 1) }); }
    if (t.phaseUntil > W.clock && o.dmg > 0 && o.src !== 'magic') { ev({ k: 'dodge', id: t.id }); return 0; }
    if (t.sp && SPECIES[t.sp] && SPECIES[t.sp].shellFront && o.dmg > 0 && (o.dx || o.dz)) { const l = Math.hypot(o.dx, o.dz) || 1; if (-(o.dx * Math.sin(t.yaw) + o.dz * Math.cos(t.yaw)) / l > 0.35) { o = Object.assign({}, o, { dmg: o.dmg * SPECIES[t.sp].shellFront, knock: 0 }); ev({ k: 'block', a: a ? a.id : 0, t: t.id, p: 0 }); if (a && a.kind === 'player' && Math.random() < 0.3) a.msg('It glances off the shell! Get round behind it.', 'info', 'shell'); } }
    if (t.ghostly && o.dmg > 0 && o.src !== 'magic' && !(a && fxFlag(a, 'ward'))) o = Object.assign({}, o, { dmg: o.dmg * 0.5 });
    if (a && a.ghostly && o.dmg > 0 && fxFlag(t, 'ward')) o = Object.assign({}, o, { dmg: o.dmg * 0.5 });
    if (t.mods && t.mods.evade && o.dmg > 0 && t.state === 'active' && Math.random() < t.mods.evade) { ev({ k: 'dodge', id: t.id }); return 0; }
    if (a && a.weakUntil > W.clock && o.dmg) o = Object.assign({}, o, { dmg: o.dmg * (1 - (a.weakK || 0.22)) });
    if (t.mods && o.dmg > 0) { const m = t.mods; let d = o.dmg * (1 - (m.res || 0)); if (m.shield && t.client && t.mana > 0) { const ab = Math.min(t.mana, d * m.shield); t.mana -= ab; d -= ab; } o = Object.assign({}, o, { dmg: d }); }
    { const ra = ringOf(a), rt = ringOf(t); if ((ra && ra.dmg) || (rt && rt.def)) o = Object.assign({}, o, { dmg: o.dmg * (1 + (ra && ra.dmg || 0)) * (1 - (rt && rt.def || 0)) }); }
    if (a && t !== a) companionsAssist(t, a);
    if (t.roll && t.roll.t > ROLL.i0 && t.roll.t < ROLL.i1) { ev({ k: 'dodge', id: t.id }); return 0; }
    if (t.band) { t.band = null; t.msg('Bandaging interrupted.', 'info', 'band'); }
    if (t.sleep) wake(t);
    if (t.sp) return hurtAnimal(t, a, o);
    if (t.alive && t.frozenT > 0) { o = Object.assign({}, o, { dmg: o.dmg * 1.5 }); thaw(t); }
    let seg = o.seg || pickSeg(o.attackDir); if (t.race === 'centaur' && /^(thigh|shin|foot)/.test(seg)) seg = 'torso'; const base = seg.replace(/[LR]$/, '');
    const armor = t.armor()[SEG_REGION[base]] || 0;
    let kind = o.kind, dism = o.dism, dmg = o.dmg;
    if (o.attackDir === 'down' && kind === 'cut') { kind = 'pierce'; dism *= 0.15; }
    if (o.attackDir === 'up') dmg *= 1.2;
    const pen = kind === 'blunt' ? 0.45 : kind === 'pierce' ? 0.7 : 1;
    const eff = dmg * PART_MUL[base] * (1 - armor * pen) * rand(0.85, 1.15);
    const metal = armor >= 0.35 && kind !== 'blunt';
    ev({ k: 'hit', t: t.id, a: a ? a.id : 0, seg, dx: r2(o.dx), dz: r2(o.dz), e: Math.round(eff), m: metal ? 1 : 0 });
    W.fear.push({ x: t.x, z: t.z, r: 16, t: W.clock });
    if (t.alive && a && innocent(t, a)) flag(a, 'attacked an innocent');
    if (t.alive) { t.hp -= eff; t.youDirty = true; t.lastHit = a; t.lastHitT = W.clock; if (t.hp < 1 && t.mods && t.mods.undying) t.hp = 1; }
    const piece = SEG_PIECE[seg];
    if (piece && !t.missing.has(piece) && !(PIECE_PARENT[piece] && t.missing.has(PIECE_PARENT[piece]))) {
      const minEff = base === 'head' ? 18 : 10;
      if ((kind === 'cut' || kind === 'pierce' || (kind === 'blunt' && dism > 0.1)) && eff > minEff) {
        let ch = dism * eff / 32 * (metal ? 0.45 : 1); if (t.alive && t.hp <= 0) ch *= 1.9; if (!t.alive) ch *= 1.6; if (base === 'head') ch *= 0.6;
        const headSafe = base === 'head' && t.kind === 'player' && t.alive && t.hp > 0 && t.hp + eff > t.maxHp * 0.2;   // no beheading a player who was above a fifth of their health: the blow has to finish them the ordinary way
        if (Math.random() < ch && !headSafe && !(t.mods && t.mods.undying) && !(isBoss(t) && t.hp > 0)) sever(t, piece, o.dx, o.dz, a);   // a boss can't lose a limb or its head until it is dead
      }
    }
    if (!t.alive) return eff;
    if (t.hp <= 0) { die(t, a, o.dx, o.dz, 3 + o.knock * 0.5); return eff; }
    if (t.state === 'active') {
      if (t.c.st === 'windup' || (t.c.st === 'strike' && eff > 20)) { t.c.st = 'stagger'; t.c.t = 0; t.c.dur = 0.35; }
      if (!isBoat(t)) { t.vx += o.dx * (o.knock * 0.35 + eff * 0.05); t.vz += o.dz * (o.knock * 0.35 + eff * 0.05); }
      if (o.forceDown || o.knock * eff > 230 || (kind === 'blunt' && eff > 28 && Math.random() < 0.5)) knockDown(t, o.dx, o.dz, o.knock * 0.6 + 2);
    }
    if (t.ai) t.ai.onHit(a);
    return eff;
  }
  // how hard you can land unhurt: big jumpers (frogfolk) land as softly as they jump
  const fallSafe = c => 10.5 * (1 + ((c.mods && c.mods.jump) || 0));
  function fallHurt(c, v) {
    const dmg = (v - fallSafe(c)) * 7; c.msg(dmg > 25 ? 'That was a long fall.' : 'Ouch, hard landing.', 'info', 'fall');
    hurt(c, null, { dmg, kind: 'blunt', dism: 0, knock: 0, dx: 0, dz: 0, seg: Math.random() < 0.5 ? 'shinL' : 'shinR' }); if (dmg > 24 && c.alive) knockDown(c, 0, 0, 1);
  }
  function hurtAnimal(t, a, o) {
    const eff = o.dmg * rand(0.85, 1.15) * (o.seg === 'head' ? 1.4 : 1);
    ev({ k: 'hit', t: t.id, a: a ? a.id : 0, seg: 'torso', dx: r2(o.dx), dz: r2(o.dz), e: Math.round(eff), m: 0 });
    if (!t.alive) return eff;
    if (a && innocent(t, a)) flag(a, `attacked ${t.owner}'s animal`);
    t.hp -= eff; t.lastHit = a;
    if (t.hp <= 0) { die(t, a, o.dx, o.dz, 3); return eff; }
    if (t.rider && eff > 18 && Math.random() < 0.4) { const r = W.chars.get(t.rider); if (r) { dismount(r, true); knockDown(r, o.dx, o.dz, 3); } }
    if (!isBoat(t)) { t.vx += o.dx * (o.knock * 0.25 + eff * 0.04); t.vz += o.dz * (o.knock * 0.25 + eff * 0.04); }
    if (t.ai) t.ai.onHit(a); return eff;
  }
  const isBoss = t => !!(t.dunBoss || (t.sp && SPECIES[t.sp] && SPECIES[t.sp].boss) || (t.poi && t.ai instanceof BossAI));
  function sever(t, piece, dx, dz, a) {
    if (t.missing.has(piece)) return; t.missing.add(piece); for (const s of PIECE_SUB[piece] || []) t.missing.add(s);
    ev({ k: 'sever', t: t.id, p: piece, dx: r2(dx), dz: r2(dz) }); t.youDirty = true;
    if (piece === 'armR' || piece === 'foreR') dropSlot(t, 'main', true);
    if (piece === 'armL' || piece === 'foreL') dropSlot(t, 'off', true);
    if (!t.alive) return;
    if (piece === 'head') { die(t, a, dx, dz, 2); return; }
    if (piece.startsWith('leg') || piece.startsWith('shin')) { if (t.state !== 'dead') { t.state = 'down'; t.stateT = 0; t.c.st = 'idle'; dropCarry(t); ev({ k: 'down', t: t.id, dx: r2(dx), dz: r2(dz), f: 3, perm: 1 }); } t.bleed = Math.max(t.bleed, t.hp / rand(3.5, 6)); }
    else { t.bleed += 2.5; if (t.ai && t.ai.onMaimed) t.ai.onMaimed(); }
    if (t.kind === 'player') t.msg(`You lost your ${piece.replace(/L$/, ' (left)').replace(/R$/, ' (right)')}!`, 'bad');
  }
  function knockDown(t, dx, dz, f) {
    if (t.car) return;
    if (t.state !== 'active' || t.sp) return; if (t.mods && t.mods.kdres && Math.random() < t.mods.kdres) { t.msg('You keep your feet!', 'good', 'kdres'); return; } if (t.mount) dismount(t, true); if (t.sleep) wake(t); t.state = 'kd'; t.stateT = rand(1.4, 2.4); t.c.st = 'idle'; t.kickT = -1; t.cower = false;
    t.vx = dx * f * 0.5; t.vz = dz * f * 0.5; dropCarry(t);
    ev({ k: 'down', t: t.id, dx: r2(dx), dz: r2(dz), f: r2(f) });
  }
  function die(t, killer, dx, dz, f) {
    if (t.car && CARS) { const v = CARS.all.get(t.car); if (v) CARS.exitTo(t, v, true); else t.car = 0; }
    if (t.sp && t.pet && t.alive) petDrop(t);
    if (t.sp && t.wild && killer && killer.kind === 'player') huntLog.push({ x: t.x, z: t.z, t: W.clock });
    if (t.alive && fxFlag(t, 'undeath')) { t.fx = t.fx.filter(q => q.flag !== 'undeath'); recalc(t); t.hp = Math.max(1, t.maxHp / 3); t.bleed = 0; if (t.state === 'down' && !['legL', 'legR', 'shinL', 'shinR'].some(q => t.missing.has(q))) t.state = 'active'; t.youDirty = true; ev({ k: 'heal', id: t.id }); ev({ k: 'drink', id: t.id, col: 0x7a2a9a, big: 1 }); t.msg('Death refuses you! The Draught of Undeath is spent.', 'good'); return; }
    if (!t.alive) return; t.state = 'dead'; t.hp = 0; t.c.st = 'idle'; t.deadT = 0; t.bleed = 0; t.youDirty = true;
    // the body flies about as far as the client's ragdoll does, so the corpse, its loot and its name tag end up where you see it land
    { const L = Math.hypot(dx || 0, dz || 0); if (L > 0.01 && !t.sp && !t.mount && (t.x > S.DUN.x || NAV.blocked)) { const ux = dx / L, uz = dz / L, D = Math.min(4.5, 0.45 * (f || 2) * Math.min(1, L)); let k = 0; for (let q = 0.25; q <= D + 1e-6; q += 0.25) { const nx = t.x + ux * q, nz = t.z + uz * q; if (blockedAt(nx, nz) || (nx <= S.DUN.x && S.waterDepth(nx, nz) > 0.6)) break; k = q; } if (k > 0) { t.x += ux * k; t.z += uz * k; t.y = t.gy = S.supportAt(t.x, t.z, t.y + 0.4, standCands(t.x, t.z)); t.vx = t.vz = 0; } } }
    if (t.mount) dismount(t, true); if (t.rider) { const r = W.chars.get(t.rider); if (r) dismount(r, true); } t.sleep = null;
    ev({ k: 'die', t: t.id, dx: r2(dx || 0), dz: r2(dz || 0), f: r2(f || 2) }); if (t.grab) endGrab(t);
    killXp(t, killer); dropEssence(t, killer); if (t.dunBoss) dunBossDied(t); if (t.kind === 'player' && !t.moba && t.prog) { const lost = Math.floor(t.prog.xp || 0); if (lost > 0) { t.prog.xp = 0; sendProg(t); } deathTotem(t, lost); }
    if (t.companion) companionDied(t);
    if ((t.sp && SPECIES[t.sp].boss) || (t.poi && t.ai instanceof BossAI)) { broadcastMsg(`${t.name} has been slain${killer && killer.name ? ' by ' + killer.name : ''}!`, 'good'); if (t.ai && t.ai.onDeath) t.ai.onDeath(killer); if (!t.sp) { W.fear.push({ x: t.x, z: t.z, r: 20, t: W.clock }); for (const s in t.equip) t.equip[s] = null; t.inv.fill(null); } return; }
    if (t.sp && SPECIES[t.sp].fae) faeDrops(t);
    if (t.sp) { if (SPECIES[t.sp].sea) seaDied(t, killer); if (t.owner) broadcastMsg(`${t.owner}'s ${SPECIES[t.sp].name.toLowerCase()} was killed${killer ? ' by ' + killer.name : ''}`, 'info'); return; }
    W.fear.push({ x: t.x, z: t.z, r: 20, t: W.clock });
    if (t.side) { mobaCredit(t, killer); if (t.camp === 'big' && killer && (killer.side === 'A' || killer.side === 'B')) mobaBoon(killer.side); }
    if (t.kind === 'player' && t.client && t.client.match) return mobaDied(t, killer);
    if (t.side) { t.inv.fill(null); return; }   // the lane's own fighters leave nothing behind
    dropCarry(t);
    // NPCs leave a few useful things, not their gear; players and companions drop everything they carried
    if (t.kind !== 'player' && !t.companion) { for (const s in t.equip) t.equip[s] = null; t.inv.fill(null); if (killer !== 'sun') lootBag(t.x, t.z, S.rollDrops(S.DROPS[t.night || (t.kind === 'civ' ? 'townsfolk' : t.kind)] || S.DROPS.bandit).filter(q => !(t.dun && /^essence_/.test(q.id))).concat((() => { if (t.kind === 'civ') return []; const st = S.enchDrop(t.boss || t.dunBoss ? 5 : t.tier || S.tierAt(t.x, t.z)); return st ? [{ id: st, n: 1 }] : []; })()), t.zombie ? `${t.name} remains` : `${t.name}'s loot`); if (t.zombie) { ev({ k: 'zdust', x: r2(t.x), z: r2(t.z) }); return; } const kn = killer ? killer.name : null; broadcastMsg(kn ? `${t.name} was killed by ${kn}` : `${t.name} died`, 'info'); return; }
    const worn = []; for (const s in t.equip) if (t.equip[s]) { const q = Object.assign(takeEq(t, s), { was: s }); if (isPack(q.id)) worn.unshift(q); else worn.push(q); } const inv = worn.concat(t.inv.filter(Boolean)); t.eqx = {};
    t.inv.fill(null);
    if (inv.length) { const b = spawnItem('bag', t.x, 0.8, t.z, 0, 1, 0); b.inv = inv; if (t.kind === 'player') W.graves[t.name] = b.id; b.owner = t.kind === 'player' ? t.name : null; b.ownerName = t.name; b.ownerFlagged = t.flagT > 0 || t.team === 'bandit'; ev({ k: 'item', i: itemOut(b) }); }
    const kn = killer ? killer.name : null;
    broadcastMsg(kn ? `${t.name} was killed by ${kn}` : `${t.name} died`, t.kind === 'player' ? 'bad' : 'info');
    if (t.kind === 'player' && t.client) { delete W.profiles[t.name]; send(t.client, { t: 'dead', by: kn || '' }); }
  }


  /* ---------------- ranged weapons & magic ---------------- */
  const projs = [];
  function ballistic(o, t, v, g) {
    const dx = t.x - o.x, dz = t.z - o.z, dy = t.y - o.y; const d = Math.hypot(dx, dz) || 0.01;
    if (g <= 0) { const l = Math.hypot(dx, dy, dz) || 1; return { x: dx / l, y: dy / l, z: dz / l }; }
    const v2 = v * v; const disc = v2 * v2 - g * (g * d * d + 2 * dy * v2); const th = disc < 0 ? Math.PI / 4 : Math.atan((v2 - Math.sqrt(disc)) / (g * d));
    return { x: dx / d * Math.cos(th), y: Math.sin(th), z: dz / d * Math.cos(th) };
  }
  function bestAmmo(c, kind) { if (!c.client && !c.hw) return { id: null, A: { dmg: 1, spread: 0.02 } }; const sel = c.ammoSel && c.ammoSel[kind]; if (sel && invCount(c, sel)) return { id: sel, A: S.AMMO[sel] }; let best = null; for (const s of c.inv) { const A = s && S.AMMO[s.id]; if (A && A.for === kind && (!best || A.rank > best.A.rank)) best = { id: s.id, A }; } return best; }
  /* B cycles through the kinds of ammunition you carry for the weapon in your hands (fire arrows are only used when picked) */
  function cycleAmmo(c) { const w = WEAPONS[c.equip.main]; const kind = w && w.ranged; if (!kind) return c.msg('Hold a bow, crossbow or flintlock to pick your ammunition.', 'info', 'ammo'); const ids = [...new Set(c.inv.filter(s => s && S.AMMO[s.id] && S.AMMO[s.id].for === kind).map(s => s.id))].sort((a, b) => S.AMMO[b].rank - S.AMMO[a].rank); if (!ids.length) return c.msg('You have nothing to shoot.', 'info', 'ammo'); const cur = bestAmmo(c, kind).id; const nx = ids[(ids.indexOf(cur) + 1) % ids.length]; c.ammoSel = c.ammoSel || {}; c.ammoSel[kind] = nx; c.youDirty = true; c.msg(`Shooting ${ITEMS[nx].name}s (${invCount(c, nx)}).`, 'info', 'ammo'); }
  function rangedPress(c) {
    const w = c.w; if (c.carry || c.frozenT > 0 || c.state !== 'active' || c.swim) return false;
    if (w.ranged === 'bow') { if (!c.hasHand('L')) return false; if ((c.nockT || 0) > 0) return false; if (!bestAmmo(c, 'bow')) { c.msg('You have no arrows. Craft some: 4 branches and 2 stones make 10 crude arrows.', 'info', 'ammo'); return false; } if (!c.drawing) { c.drawing = true; c.drawT = 0; } return true; }
    if (w.ranged === 'xbow') { if (!c.loaded || !c.hasHand('L')) return false; const am = bestAmmo(c, 'xbow'); if (!am) { c.msg('You have no bolts. Craft some: 4 branches and 2 stones make 10 crude bolts.', 'info', 'ammo'); return false; } if (am.id && !saveAmmo(c)) { invTake(c, am.id, 1); c.youDirty = true; } c._fireAmmo = am.A.fire; fireProj(c, 'bolt', w.vel, w.dmg * am.A.dmg, am.A.spread).ammo = am.id; c.loaded = false; c.reloadT = c.reloadTot = w.reload / (1 + ((c.mods && c.mods.reload) || 0)); c.youDirty = true; ev({ k: 'shoot', id: c.id, x: 1 }); return true; }
    if (w.ranged === 'gun') { if (!c.loaded) return false; const am = bestAmmo(c, 'gun'); if (!am) { c.msg('You have no shot. Chip stone shot by hand (2 stones make 8) or forge iron shot at an anvil.', 'info', 'ammo'); return false; }
      if (am.id && !invCount(c, 'powder_satchel')) { c.msg('You have no gunpowder. Make satchels at a crafting table: 2 charcoal, 1 flint and 2 fiber make 6.', 'info', 'ammo'); return false; }   // a shot burns one satchel of powder and one piece of shot
      if (am.id && !saveAmmo(c)) { invTake(c, am.id, 1); invTake(c, 'powder_satchel', 1); c.youDirty = true; } fireProj(c, 'ball', w.vel, w.dmg * (am.A.dmg || 1), w.spread + (am.A.spread || 0)); c.loaded = false; c.reloadT = c.reloadTot = w.reload / (1 + ((c.mods && c.mods.reload) || 0)); c.youDirty = true; ev({ k: 'shoot', id: c.id, gun: 1 }); W.fear.push({ x: c.x, z: c.z, r: 30, t: W.clock }); return true; }
    if (w.ranged === 'wand') { c.wantCast = true; tryCast(c); return true; }
    return false;
  }
  const saveAmmo = c => !!(c.mods && c.mods.save && Math.random() < c.mods.save);
  function rangedRelease(c) {
    const w = c.w; c.drawing = false; if (w.ranged !== 'bow') return;
    const f = Math.min(1, c.drawT / (w.draw / (1 + ((ringOf(c) || NO_RING).draw || 0) + ((c.mods && c.mods.draw) || 0)))); c.drawT = 0; if (f < S.BOW.minDraw || c.state !== 'active') return;
    if (c.client && c.sta < (w.sta || 4)) return c.msg('You are too winded to loose an arrow.', 'info', 'bowsta');
    const am = bestAmmo(c, 'bow'); if (!am) return; if (am.id && !saveAmmo(c)) { invTake(c, am.id, 1); c.youDirty = true; }
    c.nockT = c.nockTot = (w.nock || 1) / (1 + ((c.mods && c.mods.draw) || 0)); c.youDirty = true; const pw = 0.35 + 0.65 * f; const QM = c.mods || {}, shot = off => { c._fireAmmo = am.A.fire || (QM.qfire && Math.random() < QM.qfire ? 1 : 0); const ax = c.aimX, az = c.aimZ, ai = c.aimId; if (off) { const d = Math.max(4, Math.hypot(ax - c.x, az - c.z)), b = Math.atan2(ax - c.x, az - c.z) + off; c.aimX = c.x + Math.sin(b) * d; c.aimZ = c.z + Math.cos(b) * d; c.aimId = 0; } const p = fireProj(c, 'arrow', w.vel * pw, w.dmg * am.A.dmg * Math.pow(f, S.BOW.curve), am.A.spread * (1 + (1 - f) * 1.5)); p.ammo = am.id; if (QM.qfrost && Math.random() < QM.qfrost) p.frost = 1; c.aimX = ax; c.aimZ = az; c.aimId = ai; };
    shot(0); if (QM.qvolley && Math.random() < QM.qvolley) shot(Math.random() < 0.5 ? 0.09 : -0.09);   // a runed quiver: flame, frost, and the second arrow of a volley
    c.spend(w.sta || 4); ev({ k: 'shoot', id: c.id });
  }
  function tryCast(c) {
    const w = c.w; if (!w.ranged || w.ranged !== 'wand' || c.cd > 0 || c.state !== 'active' || c.frozenT > 0 || c.sta < 3 || c.climb || c.roll || (c.client && !c.armed)) return;
    const cost = (w.mana || 0) * (1 - ((c.mods && c.mods.cost) || 0)); if (c.client && c.mana < cost) { c.wantCast = false; c.msg('Not enough mana.', 'info', 'mana'); return; }
    unhide(c); c.cd = c.cdTot = w.cd * (1 - ((c.mods && c.mods.cdr) || 0)); c.youDirty = true; if (c.client) { c.mana -= cost; c.manaDelay = MANA.delay; } c.spend(3); ev({ k: 'cast', id: c.id, sp: w.spell });
    if (w.spell === 'heal') healSpell(c); else if (w.spell === 'fire') fireProj(c, 'fire', 20, 26); else if (w.spell === 'frost') fireProj(c, 'ice', 28, 14); else if (w.spell === 'storm') lightning(c); else forcePush(c);
  }
  function stepRanged(c, dt) {
    const w = c.w;
    if (c.drawing) { if (w.ranged !== 'bow' || c.state !== 'active' || c.carry) c.drawing = false; else { c.drawT += dt; if (c.client && c.drawT > w.draw / (1 + ((ringOf(c) || NO_RING).draw || 0) + ((c.mods && c.mods.draw) || 0)) + S.BOW.sweet) { c.spend(S.BOW.holdDrain * (1 - Math.min(0.8, (c.mods && c.mods.hold) || 0)) * dt); c.staDelay = Math.max(c.staDelay || 0, 0.4); if (c.sta <= 0.5) { c.msg('Your arm gives out!', 'info', 'arm'); rangedRelease(c); } } } }
    if (!c.loaded) { c.reloadT -= dt; if (c.reloadT <= 0) { c.loaded = true; ev({ k: 'reloaded', id: c.id }); } }
    if (c.cd > 0) c.cd -= dt; if (c.nockT > 0) c.nockT -= dt;
    if (c.wantCast) { if (w.ranged === 'wand') tryCast(c); else c.wantCast = false; }
  }
  function fireProj(c, type, speed, dmg, spread) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); const o = { x: c.x + fx * 0.45, y: (type === 'arrow' || type === 'bolt' ? 1.35 : 1.3) * (c.race ? S.raceH(c.race, c.wolf) : 1) + c.y + (c.mount ? HORSE.saddle - 0.35 : 0), z: c.z + fz * 0.45 };
    let tx = c.aimX, tz = c.aimZ, ty = c.aimY; if ((tx - c.x) * fx + (tz - c.z) * fz < 0.5) { tx = c.x + fx * 10; tz = c.z + fz * 10; }
    const at = c.aimId && W.chars.get(c.aimId); // the player had this character under the cursor: aim at it, at the height they pointed to
    if (at && at.alive && at !== c && Math.hypot(at.x - c.x, at.z - c.z) < 90 && (type === 'arrow' || type === 'bolt' || type === 'ball')) { const H = at.sp ? SPECIES[at.sp].h || 1 : 1.8 * (at.race ? S.raceH(at.race, at.wolf) : 1); tx = at.x; tz = at.z; ty = clamp(c.aimY, at.y + 0.15, at.y + H * 0.97); }
    else if (type === 'arrow' || type === 'bolt' || type === 'ball') { // aim assist: snap to the body of whatever is under the cursor, animals especially
      let best = null, bd = 1e9; for (const t of W.chars.values()) { if (t === c || !t.alive || t.id === c.mount) continue; const d = Math.hypot(t.x - tx, t.z - tz), lim = t.sp ? 1.6 + (SPECIES[t.sp].r || 0) : 0.9; if (d < lim && d < bd) { bd = d; best = t; } }
      if (best) { tx = best.x; tz = best.z; ty = best.y + (best.sp ? Math.max(0.25, SPECIES[best.sp].h * 0.55) : 1.25); } }
    const g = (type === 'arrow' || type === 'bolt' || (type === 'boulder' && c.kind === 'player')) ? 9.8 : type === 'ball' ? 2.5 : 0; const dir = ballistic(o, { x: tx, y: ty, z: tz }, speed, g);
    if (spread) { const a = (Math.random() * 2 - 1) * spread, e = (Math.random() * 2 - 1) * spread * 0.6, ca = Math.cos(a), sa = Math.sin(a); const nx = dir.x * ca + dir.z * sa, nz = -dir.x * sa + dir.z * ca; dir.x = nx; dir.z = nz; dir.y += e; const l = Math.hypot(dir.x, dir.y, dir.z); dir.x /= l; dir.y /= l; dir.z /= l; }
    const p = { id: newId(), type, owner: c, x: o.x, y: o.y, z: o.z, vx: dir.x * speed, vy: dir.y * speed, vz: dir.z * speed, g, dmg, life: 4, ox: o.x, oz: o.z };
    if (c._fireAmmo) { p.fire = 1; c._fireAmmo = 0; }
    projs.push(p); ev({ k: 'proj', id: p.id, type, o: c.id, x: r2(p.x), y: r2(p.y), z: r2(p.z), vx: r2(p.vx), vy: r2(p.vy), vz: r2(p.vz), g, fire: p.fire ? 1 : undefined }); return p;
  }
  function segBox(p0, p1, b) {
    let t0 = 0, t1 = 1;
    for (const [p, d, lo, hi] of [[p0.x, p1.x - p0.x, b.x0, b.x1], [p0.z, p1.z - p0.z, b.z0, b.z1]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return null; }
      else { let a = (lo - p) / d, c = (hi - p) / d; if (a > c) { const q = a; a = c; c = q; } t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return null; }
    }
    const y = p0.y + (p1.y - p0.y) * t0; return b.y0 !== undefined ? (y >= b.y0 - 0.05 && y < b.y0 + b.h ? t0 : null) : (y < b.h ? t0 : null);
  }
  function segCircle(p0, p1, cx, cz, r, h) {
    const dx = p1.x - p0.x, dz = p1.z - p0.z, L2 = dx * dx + dz * dz; const fx = p0.x - cx, fz = p0.z - cz;
    if (fx * fx + fz * fz < r * r) return p0.y < h ? 0 : null; if (L2 < 1e-12) return null;
    const b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - r * r, disc = b * b - 4 * L2 * c; if (disc < 0) return null;
    const t = (-b - Math.sqrt(disc)) / (2 * L2); if (t < 0 || t > 1) return null; return p0.y + (p1.y - p0.y) * t < h ? t : null;
  }
  function axisHit(p0, p1, cx, cz) {
    const dx = p1.x - p0.x, dz = p1.z - p0.z, L2 = dx * dx + dz * dz; let t = L2 > 1e-9 ? ((cx - p0.x) * dx + (cz - p0.z) * dz) / L2 : 0; t = clamp(t, 0, 1);
    const x = p0.x + dx * t, z = p0.z + dz * t, y = p0.y + (p1.y - p0.y) * t; return { d: Math.hypot(x - cx, z - cz), x, y, z };
  }
  /* ---------------- fish ----------------
     Schools swim up out of sight near anyone standing by deep enough water and drift off again when nobody is near. They mill about together,
     keep out of the shallows, scatter from swimmers, boats and splashes, and can be shot or struck. A fishing line draws one fish at a time to its float. */
  const FISH = S.FISH, FG = S.FISHING, FISH_K = Object.keys(FISH), fishes = new Map(), lines = new Map(), schools = new Map(); let schoolN = 0;
  const fdepth = (x, z) => S.inWorld(x, z, 2) ? S.waterDepth(x, z) : 0;
  const fishLen = f => FISH[f.sp].len * f.sz;
  function fishKind(x, z) {
    const sea = z > S.HALF - 8, deep = S.danger(x, z) > 0.35 || z > S.HALF + 380; let tot = 0; const C = [];
    for (const k of FISH_K) { const F = FISH[k]; if (!!F.sea !== sea || (F.deep && !deep)) continue; C.push([k, F.w]); tot += F.w; }
    let r = Math.random() * tot; for (const [k, w] of C) if ((r -= w) <= 0) return k; return C[0][0];
  }
  function spawnSchool(x, z, sp, n) {
    const F = FISH[sp], sc = ++schoolN, h0 = Math.random() * 6.283; schools.set(sc, { h: h0, t: rand(2, 5) }); let k = 0;
    for (let i = 0; i < n; i++) { const fx = x + rand(-0.9, 0.9), fz = z + rand(-0.9, 0.9); if (fdepth(fx, fz) < 0.4) continue;
      const f = { id: newId(), sp, x: fx, z: fz, y: S.WL - rand(0.2, 0.4), h: h0 + rand(-0.4, 0.4), v: F.spd * 0.4, sc, hp: F.hp, st: 0, life: rand(70, 130), sz: rand(0.8, 1.25), flee: 0, fh: 0, lure: 0, sta: F.stam, ph: Math.random() * 6.28 }; f.hp *= f.sz; fishes.set(f.id, f); k++; }
    return k;
  }
  function waterSpots(x, z, r0, r1) { const L = []; for (let r = r0; r <= r1; r += (r1 - r0) / 3) for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283 + r * 0.7, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (fdepth(px, pz) >= 0.55) L.push([px, pz]); } return L; }
  function fishNear(x, z, r) { let n = 0; for (const f of fishes.values()) if (Math.abs(f.x - x) < r && Math.abs(f.z - z) < r) n++; return n; }
  function scareFish(x, z, r, k = 1) { for (const f of fishes.values()) { if (f.st !== 0) continue; const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, dz); if (d < r) { f.flee = Math.max(f.flee, (1.2 + Math.random()) * k); f.fh = Math.atan2(dx, dz) + rand(-0.4, 0.4); if (f.lure) { const ln = lines.get(f.lure); if (ln && ln.fish === f.id && ln.st !== 'hook') { ln.fish = 0; ln.st = 'wait'; ln.next = ln.t + rand(3, 6); } f.lure = 0; } } } }
  function fishRow(f) { return [f.id, FISH_K.indexOf(f.sp), r2(f.x), r2(f.z), r2(f.h), f.st, r2(f.y), r2(f.sz)]; }
  function killFish(f, by) {
    fishes.delete(f.id); ev({ k: 'fgone', id: f.id, dead: 1 }); if (f.lure) { const ln = lines.get(f.lure); if (ln && ln.fish === f.id) endLine(ln, 'gone'); }
    const it = spawnItem('fish_' + f.sp, f.x, 0, f.z, 0, 0, 0, null, false); it.y = Math.max(it.y, S.WL); it.vy = 0.5; it.len = r2(fishLen(f));
  }
  function hitFish(f, by, dmg, x, z) {
    f.hp -= dmg; ev({ k: 'splash', x: r2(f.x), z: r2(f.z) }); scareFish(x ?? f.x, z ?? f.z, 6, 1.4);
    if (f.hp <= 0) killFish(f, by); else if (f.st === 0) { f.flee = 2.5; f.fh = Math.atan2(f.x - (x ?? f.x), f.z - (z ?? f.z)); }
  }
  function fishStrike(a, reach, fx, fz, cosLim) {
    for (const f of [...fishes.values()]) { if (Math.abs(f.x - a.x) > reach + 1 || Math.abs(f.z - a.z) > reach + 1) continue; const dx = f.x - a.x, dz = f.z - a.z, d = Math.hypot(dx, dz);
      if (d > reach + 0.35 || (d > 0.3 && (dx * fx + dz * fz) / d < cosLim) || a.y - f.y > 1.6) continue; hitFish(f, a, a.w.dmg * (a.c.power || 1), a.x, a.z); }
  }
  function fishShot(p) { let hit = false; for (const f of [...fishes.values()]) { let ax = p.x, az = p.z; if (f.st !== 2 && p.vy < -0.5) { const t = clamp((f.y - p.y) / p.vy, 0, 0.06); ax += p.vx * t * 0.6; az += p.vz * t * 0.6; }   // the arrow carries on a little way under the water
      if (Math.hypot(f.x - ax, f.z - az) < 0.35 + FISH[f.sp].len * f.sz * 0.4 && (f.st !== 2 || Math.abs(f.y - p.y) < 0.5)) { hitFish(f, p.owner, p.dmg || 10, p.x - p.vx * 0.05, p.z - p.vz * 0.05); hit = true; break; } } if (!hit && p.y < S.WL + 0.3) scareFish(p.x, p.z, 4); return hit; }
  function fishGround(f) { return S.supportAt(f.x, f.z, f.y + 0.4, standCands(f.x, f.z)); }
  function waterDir(f, deep) { for (const need of deep ? [deep, 0.2] : [0.2]) for (let r = 0.6; r <= 8; r += 0.6) { const o = Math.random() * 6.28; for (let k = 0; k < 12; k++) { const a = o + k / 12 * 6.283; if (fdepth(f.x + Math.sin(a) * r, f.z + Math.cos(a) * r) >= need) return a; } } return Math.random() * 6.283; }   // which way the water is (water deep enough to swim in, if it can find some)
  function flopStep(f, F, dt) {
    f.life -= dt; if (f.life <= 0) { fishes.delete(f.id); ev({ k: 'fgone', id: f.id, dead: 1 }); const it = spawnItem('fish_' + f.sp, f.x, 0, f.z, 0, 0, 0, null, true); it.y = Math.max(it.y, f.y + 0.04); it.len = r2(fishLen(f)); ev({ k: 'item', i: itemOut(it) }); return; }
    f.flop -= dt; if (f.flop > 0) return; f.flop = rand(0.45, 1.05) * (1 + (45 - f.life) / 60);
    const wet = fdepth(f.x, f.z) > 0.02; if (f.wh === undefined || Math.random() < 0.3 || wet) f.wh = waterDir(f, 0.5);   // once it reaches the shallows it keeps wriggling out towards water deep enough to swim in
    const h = f.wh + rand(-0.8, 0.8) * (wet ? 0.3 : 1), hop = rand(0.1, 0.38) * (F.len < 0.5 ? 1 : 0.75) * (wet ? 1.6 : 1); f.x += Math.sin(h) * hop; f.z += Math.cos(h) * hop; f.h = Math.random() * 6.283;
    const gy = fishGround(f); ev({ k: 'fflop', id: f.id, x: r2(f.x), z: r2(f.z) });
    if (gy < S.WL && fdepth(f.x, f.z) >= 0.45) { f.st = 0; f.y = S.WL - 0.25; f.flee = 2.5; f.fh = waterDir(f, 0.8); f.life = 40; ev({ k: 'splash', x: r2(f.x), z: r2(f.z) }); } else { f.y = Math.max(gy, Math.min(S.WL - 0.04, gy + 0.2)); if (wet) { f.life = Math.max(f.life, 6); if (Math.random() < 0.5) ev({ k: 'splash', x: r2(f.x), z: r2(f.z) }); } }
  }
  function stepFish(dt) {
    const pl = []; for (const c of W.chars.values()) if (c.kind === 'player' && c.alive && c.x <= S.DUN.x) pl.push(c);
    if (tickN % 15 === 7) {   // schools swim up out of sight around anyone by the water
      for (const c of pl) { if (fishes.size > 420) break; const n = fishNear(c.x, c.z, 22); if (n >= FG.cap || Math.random() > 0.4) continue;
        const L = waterSpots(c.x, c.z, 6, FG.near); if (!L.length) continue; const p = pick(L), sp = fishKind(p[0], p[1]), F = FISH[sp];
        spawnSchool(p[0], p[1], sp, Math.min(FG.cap - n, F.school[0] + Math.floor(Math.random() * (F.school[1] - F.school[0] + 1)))); }
      for (const ln of lines.values()) if (ln.st === 'wait' && ln.t > 3 && fishNear(ln.x, ln.z, 10) === 0 && Math.random() < 0.3) { const L = waterSpots(ln.x, ln.z, 4, 9); if (L.length) { const p = pick(L), sp = fishKind(p[0], p[1]), F = FISH[sp]; spawnSchool(p[0], p[1], sp, F.school[0]); } }
    }
    // a school turns together now and then; work out where each school is
    const ctr = new Map(); for (const f of fishes.values()) if (f.st === 0) { const q = ctr.get(f.sc) || { x: 0, z: 0, n: 0 }; q.x += f.x; q.z += f.z; q.n++; ctr.set(f.sc, q); }
    for (const [sc, S0] of schools) { if (!ctr.has(sc)) { schools.delete(sc); continue; } S0.t -= dt; if (S0.t <= 0) { S0.t = rand(2, 5); S0.h += rand(-1.3, 1.3); } }
    for (const f of [...fishes.values()]) {
      const F = FISH[f.sp];
      if (f.st === 2) { flopStep(f, F, dt); continue; }
      if (f.st === 1) continue;   // on a line: the line moves it
      f.life -= dt; if ((tickN + f.id) % 30 === 0) f.far = !pl.some(c => Math.abs(c.x - f.x) < 38 && Math.abs(c.z - f.z) < 38);
      if ((f.life <= 0 && !f.lure) || f.far) { fishes.delete(f.id); continue; }
      // swimmers, waders and boats close by send it darting off
      if ((tickN + f.id) % 3 === 0) for (const c of charsNear(f.x, f.z, 5)) { if (!c.alive) continue; const boat = isBoat(c); if (!boat && !c.swim && !(fdepth(c.x, c.z) > 0.3 && c.y < S.WL + 0.2)) continue;
        if (boat && Math.hypot(c.vx || 0, c.vz || 0) < 0.4 && Math.hypot(f.x - c.x, f.z - c.z) > 2.2) continue; const dx = f.x - c.x, dz = f.z - c.z; if (Math.hypot(dx, dz) < (boat ? 4 : 4.5)) scareFish(c.x, c.z, boat ? 4 : 4.5); }
      const sc = schools.get(f.sc), q = ctr.get(f.sc); let want = f.h, spd = F.spd * 0.45, turn = 2.2;
      if (f.flee > 0) { f.flee -= dt; want = f.fh; spd = F.burst; turn = 7; }
      else if (f.lure) { const ln = lines.get(f.lure); if (!ln || ln.fish !== f.id) f.lure = 0; else { const dx = ln.x - f.x, dz = ln.z - f.z, d = Math.hypot(dx, dz); want = Math.atan2(dx, dz); spd = ln.st === 'bite' ? 0.6 : d > 1.2 ? F.spd * 0.55 : d * 0.4; turn = 4; if (d < 0.25) spd = 0; } }
      else {
        f.ph += dt * rand(0.3, 0.9); want = (sc ? sc.h : f.h) + Math.sin(f.ph) * 0.7;
        if (q && q.n > 1) { const cx = q.x / q.n, cz = q.z / q.n, d = Math.hypot(cx - f.x, cz - f.z); if (d > 0.7) { const a = Math.atan2(cx - f.x, cz - f.z); want += clamp(angWrap(a - want), -1.2, 1.2) * Math.min(1, (d - 0.7) / 1.5); spd *= 1 + Math.min(0.8, d * 0.25); } }
      }
      // keep to water deep enough to swim in
      if ((tickN + f.id) % 4 === 0 || f.flee > 0) { const ah = 0.7 + spd * 0.3; if (fdepth(f.x + Math.sin(want) * ah, f.z + Math.cos(want) * ah) < 0.35) { let best = null; for (const o of [0.7, -0.7, 1.5, -1.5, 2.3, -2.3, Math.PI]) { const a = want + o; if (fdepth(f.x + Math.sin(a) * ah, f.z + Math.cos(a) * ah) >= 0.4) { best = a; break; } } if (best !== null) { want = best; if (sc && !f.flee) sc.h = best; if (f.flee > 0) f.fh = best; } else spd *= 0.2; } }
      f.h += clamp(angWrap(want - f.h), -turn * dt, turn * dt); f.v += (spd - f.v) * Math.min(1, dt * (f.flee > 0 ? 6 : 1.5));
      const nx = f.x + Math.sin(f.h) * f.v * dt, nz = f.z + Math.cos(f.h) * f.v * dt; if (fdepth(nx, nz) >= 0.28) { f.x = nx; f.z = nz; } else { f.h += Math.PI * 0.5 * (Math.random() < 0.5 ? 1 : -1); f.v *= 0.3; }
      const dd = fdepth(f.x, f.z); f.y += (S.WL - Math.min(dd - 0.08, f.flee > 0 ? 0.5 : 0.22 + 0.15 * Math.sin(f.ph * 0.5)) - f.y) * Math.min(1, dt * 2);
    }
  }
  /* fishing: hold to wind up a longer cast; the float drifts until a fish noses up to it, nibbles, then takes it. Click to set the hook,
     hold to reel, let go while it runs or the line snaps. Bring it to your feet or up onto dry land and grab it before it flops back in. */
  function castLine(c) {
    const cc = c.c, ch = clamp(((cc.power || 0.55) - 0.55) / 1.05, 0, 1), far = FG.castMin + (FG.castMax - FG.castMin) * ch, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    let d = far; if (c.aimX !== undefined) { const ad = Math.hypot(c.aimX - c.x, c.aimZ - c.z); if (ad > FG.castMin && ad < far) d = ad; }
    const tx = c.x + fx * d, tz = c.z + fz * d; const ln = { c: c.id, x: tx, z: tz, st: 'fly', t: 0, dur: 0.35 + d * 0.035, fish: 0, len: d, ten: 0, reel: false, run: false, ph: 0, next: rand(1.5, 4) };
    lines.set(c.id, ln); ev({ k: 'fcast', id: c.id, x: r2(tx), z: r2(tz), d: r2(ln.dur) });
  }
  function endLine(ln, why) {
    lines.delete(ln.c); const c = W.chars.get(ln.c), f = ln.fish && fishes.get(ln.fish);
    if (f && why !== 'land') { f.lure = 0; if (f.st === 1) { f.st = 0; f.flee = 3; f.fh = c ? Math.atan2(f.x - c.x, f.z - c.z) : f.h; f.life = Math.max(f.life, 20); } }
    ev({ k: 'fline', id: ln.c, why });
    if (c && why === 'snap') c.msg('Snap! The line broke and the fish got away. Let go while it runs.', 'bad', 'fish');
    else if (c && why === 'far') c.msg('The fish ran out all your line and broke free.', 'bad', 'fish');
    else if (c && why === 'dry') c.msg('The float landed on dry ground. Cast into the water.', 'info', 'fish');
  }
  function fishPress(c) {
    const ln = lines.get(c.id); if (!ln) return false;
    if (ln.st === 'bite') { const f = fishes.get(ln.fish); if (!f) { endLine(ln, 'gone'); return true; } ln.st = 'hook'; f.st = 1; f.lure = c.id; f.sta = FISH[f.sp].stam * f.sz; ln.len = Math.hypot(f.x - c.x, f.z - c.z); ln.ten = 0.15; ln.run = true; ln.ph = rand(0.8, 1.5); ln.rh = Math.atan2(f.x - c.x, f.z - c.z) + rand(-0.8, 0.8); ln.reel = true; ev({ k: 'fhook', id: c.id }); ev({ k: 'splash', x: r2(f.x), z: r2(f.z) }); return true; }
    if (ln.st === 'hook') { ln.reel = true; return true; }
    endLine(ln, 'in'); return true;   // reel the float back in
  }
  function fishRelease(c) { const ln = lines.get(c.id); if (ln) ln.reel = false; }
  function landFish(c, ln, f) {
    const F = FISH[f.sp], len = fishLen(f), wet = c.swim || c.deck || (c.mount && isBoat(W.chars.get(c.mount))) || (fdepth(c.x, c.z) > 0.35 && c.y < S.WL + 0.15); endLine(ln, 'land'); f.lure = 0;
    if (wet) { if (invAdd(c, 'fish_' + f.sp, 1) > 0) { f.st = 0; f.flee = 3; f.fh = Math.atan2(f.x - c.x, f.z - c.z); return c.msg('Your bag is full: the fish slipped away.', 'info', 'fish'); } fishes.delete(f.id); ev({ k: 'fgone', id: f.id, grab: c.id }); return c.msg(`You caught a ${F.name.toLowerCase()}, ${len.toFixed(2)} m long.`, 'good', 'fish'); }
    if (fdepth(f.x, f.z) > 0.05) { const dx = c.x - f.x, dz = c.z - f.z, d = Math.hypot(dx, dz) || 1; let px = c.x + dx / d * 0.6, pz = c.z + dz / d * 0.6; if (fdepth(px, pz) > 0.02) { px = c.x; pz = c.z; } f.x = px; f.z = pz; f.y = c.y; f.y = fishGround(f); }
    else f.y = fishGround(f);
    f.st = 2; f.flop = 0.35; f.life = 45; f.wh = undefined; ev({ k: 'fland', id: f.id }); c.msg(`You land a ${F.name.toLowerCase()}, ${len.toFixed(2)} m long. It is off the hook at your feet: grab it (E) before it flops back into the water!`, 'good', 'fish');
  }
  function grabFish(c, f) {
    if (f.st !== 2 || !fishes.has(f.id)) return; const F = FISH[f.sp];
    if (invAdd(c, 'fish_' + f.sp, 1) > 0) return c.msg('Your bag is full.', 'info', 'bag');
    fishes.delete(f.id); ev({ k: 'fgone', id: f.id, grab: c.id }); c.msg(`You grab the ${F.name.toLowerCase()} (${fishLen(f).toFixed(2)} m).`, 'good', 'fish');
  }
  function stepLines(dt) {
    for (const ln of [...lines.values()]) {
      const c = W.chars.get(ln.c);
      if (!c || !c.alive || c.state !== 'active' || !c.w.rod || c.x > S.DUN.x || c.carry || c.sleep) { endLine(ln, 'drop'); continue; }
      ln.t += dt;
      if (ln.st === 'fly') { if (ln.t >= ln.dur) { if (fdepth(ln.x, ln.z) < 0.3) { endLine(ln, 'dry'); continue; } ln.st = 'wait'; ln.t = 0; ev({ k: 'splash', x: r2(ln.x), z: r2(ln.z) }); scareFish(ln.x, ln.z, 1.2, 0.6); } continue; }
      if (ln.st === 'wait' || ln.st === 'bite') {
        const dx = ln.x - c.x, dz = ln.z - c.z, d = Math.hypot(dx, dz);
        if (d > FG.lineMax) { ln.x = c.x + dx / d * FG.lineMax; ln.z = c.z + dz / d * FG.lineMax; if (fdepth(ln.x, ln.z) < 0.2) { endLine(ln, 'in'); continue; } }
        if (ln.st === 'wait') {
          const f = ln.fish && fishes.get(ln.fish);
          if (!ln.fish) { if (ln.t > ln.next) { ln.next = ln.t + rand(1.5, 4); const C = [...fishes.values()].filter(q => q.st === 0 && !q.lure && q.flee <= 0 && Math.hypot(q.x - ln.x, q.z - ln.z) < 9); if (C.length && Math.random() < 0.6) { const q = pick(C); q.lure = c.id; ln.fish = q.id; ln.nib = Math.floor(rand(1, 4)); ln.nt = rand(0.6, 1.5); } } }
          else if (!f || f.st !== 0 || f.flee > 0 || f.lure !== c.id) { if (f && f.lure === c.id) f.lure = 0; ln.fish = 0; ln.next = ln.t + rand(2, 5); }
          else if (Math.hypot(f.x - ln.x, f.z - ln.z) < 0.4) { ln.nt -= dt; if (ln.nt <= 0) { if (ln.nib > 0) { ln.nib--; ln.nt = rand(0.7, 1.6); ev({ k: 'fnib', id: c.id }); } else { ln.st = 'bite'; ln.bt = FG.biteWin; ev({ k: 'fbite', id: c.id }); } } }
        } else {
          ln.bt -= dt; const f = fishes.get(ln.fish); if (f) { f.x += (ln.x - f.x) * Math.min(1, dt * 4); f.z += (ln.z - f.z) * Math.min(1, dt * 4); }
          if (ln.bt <= 0 || !f) { if (f) { f.lure = 0; f.flee = 1.5; f.fh = Math.random() * 6.283; } ln.fish = 0; ln.st = 'wait'; ln.next = ln.t + rand(3, 6); ev({ k: 'fmiss', id: c.id }); c.msg('Too slow: it stole the bait. Click as soon as the float goes under.', 'info', 'fish'); }
        }
        continue;
      }
      // hooked
      const f = fishes.get(ln.fish); if (!f) { endLine(ln, 'gone'); continue; } const F = FISH[f.sp], tired = clamp(f.sta / (F.stam * f.sz), 0, 1);
      const ashore = fdepth(f.x, f.z) < 0.12;   // hauled out of the water: it cannot run or fight, it just comes, dragged over the ground
      ln.ph -= dt; if (ashore) { ln.run = false; ln.ten = Math.max(0, ln.ten - 1.2 * dt); } else if (ln.ph <= 0) { ln.run = !ln.run && Math.random() < 0.3 + 0.7 * tired; ln.ph = ln.run ? rand(0.7, 1.9) * (0.4 + 0.6 * tired) : rand(0.9, 2.2) * (1.4 - 0.4 * tired); if (ln.run) { ln.rh = Math.atan2(f.x - c.x, f.z - c.z) + rand(-1.1, 1.1); ev({ k: 'splash', x: r2(f.x), z: r2(f.z) }); } }
      const pull = F.pull * (0.6 + 0.4 * f.sz);
      if (ln.run) {
        f.sta = Math.max(0, f.sta - dt); const sp = F.burst * 0.42 * (0.45 + 0.55 * tired), nx = f.x + Math.sin(ln.rh) * sp * dt, nz = f.z + Math.cos(ln.rh) * sp * dt;
        if (fdepth(nx, nz) >= 0.3) { f.x = nx; f.z = nz; } else ln.rh += 1.2; f.h = ln.rh;
        if (ln.reel) { ln.ten += pull * 0.75 * dt; ln.len -= 0.2 * dt; } else { ln.ten = Math.max(0, ln.ten - 0.9 * dt); ln.len = Math.max(ln.len, Math.hypot(f.x - c.x, f.z - c.z)); }
      } else {
        f.sta = Math.min(F.stam * f.sz, f.sta + dt * 0.25); const a = (ln.ph * 7) % 6.283; f.h = Math.atan2(f.x - c.x, f.z - c.z) + Math.sin(a) * 0.8;
        if (ln.reel) { ln.len -= FG.reel * (0.75 + 0.25 * (1 - tired)) * dt; ln.ten += (0.22 + 0.25 * tired * pull - ln.ten) * Math.min(1, dt * 2); c.sta = Math.max(0, c.sta - 1.2 * dt); } else { ln.ten = Math.max(0, ln.ten - 0.6 * dt); ln.len = Math.max(ln.len, Math.hypot(f.x - c.x, f.z - c.z) - 0.05); }
      }
      if (ln.ten >= 1 && !ashore) { endLine(ln, 'snap'); continue; } if (ln.len > FG.lineMax) { endLine(ln, 'far'); continue; }
      const fdx = f.x - c.x, fdz = f.z - c.z, fd = Math.hypot(fdx, fdz); if (fd > ln.len) { const k = ln.len / fd; f.x = c.x + fdx * k; f.z = c.z + fdz * k; }   // the line drags it, over the shallows and up the bank
      if (ashore) { f.y = S.terrainH(f.x, f.z) + 0.6; f.y = Math.max(S.WL - 0.06, fishGround(f)); f.h = Math.atan2(c.x - f.x, c.z - f.z); } else f.y = S.WL - 0.06; ln.x = f.x; ln.z = f.z;
      if (Math.hypot(f.x - c.x, f.z - c.z) < 1.15) landFish(c, ln, f);   // it comes off the hook only when it reaches you
    }
  }
  function fishSnap(vx, vz) {
    const fr = [], lr = []; for (const f of fishes.values()) if (Math.abs(f.x - vx) < 45 && Math.abs(f.z - vz) < 45) fr.push(fishRow(f));
    for (const ln of lines.values()) { const c = W.chars.get(ln.c); if (!c || Math.abs(c.x - vx) > VIEW || Math.abs(c.z - vz) > VIEW) continue; lr.push([ln.c, r2(ln.x), r2(ln.z), ln.st === 'fly' ? 0 : ln.st === 'wait' ? 1 : ln.st === 'bite' ? 2 : 3, ln.st === 'hook' ? ln.fish : 0, r2(ln.ten), ln.run ? 1 : 0, ln.reel ? 1 : 0, r2(ln.len)]); }
    return [fr, lr];
  }
  /* ---------------- the open sea ----------------
     Out on the water, things drift up beyond the edge of sight: driftwood, barrels of salvage, sharks, whales and, far to the south, the Leviathan.
     They are not always there, and they go again once nobody is near. */
  const isSea = c => !!(c && c.sp && SPECIES[c.sp] && SPECIES[c.sp].sea);
  const seaDepth = (x, z) => S.inWorld(x, z, 4) ? S.waterDepth(x, z) : 0;
  const seaT = z => clamp((z - S.HALF) / S.SEA, 0, 1);
  let levNext = 0;
  function seaFloat(type, x, z) { const it = spawnItem(type, x, 0, z, 0, 0, 0, null, true); it.y = S.WL - 0.04; W.events = W.events.filter(e => !(e.k === 'item' && e.i.id === it.id)); ev({ k: 'item', i: itemOut(it) }); return it; }
  function seaBag(x, z, inv, label, kind) {
    const b = spawnItem('bag', x, 0, z, 0, 0, 0, null, true); b.y = S.WL - 0.08; b.inv = inv; b.label = label; b.owner = ''; b.ownerName = ''; b.life = 900; b[kind] = 1;
    W.events = W.events.filter(e => !(e.k === 'item' && e.i.id === b.id)); ev({ k: 'item', i: itemOut(b) }); return b;
  }
  function spawnSea(sp, x, z) {
    const SP = SPECIES[sp]; const c = new Char({ kind: 'animal', name: SP.name, team: 'beast', x, z, hp: SP.hp, yaw: rand(-3, 3) });
    c.sp = sp; c.rad = SP.r; c.owner = null; c.armed = false; c.y = c.gy = S.WL - SP.swimD - 1; c.ai = new SeaAI(c); addChar(c); return c;
  }
  function seaDied(t, killer) {
    const D = S.SEA_REMAINS[t.sp]; if (!D) return; const inv = S.rollDrops(D); if (inv.length) seaBag(t.x, t.z, inv, `${SPECIES[t.sp].name.replace(/^The /, '')} remains`, 'remains');
    if (t.sp === 'leviathan') levNext = W.clock + 1800;
  }
  function stepSea(dt) {
    if (tickN % 60 === 11) {
      const pl = []; for (const c of W.chars.values()) if (c.kind === 'player' && c.alive && c.z > S.HALF + 30 && ((c.mount && isBoat(W.chars.get(c.mount))) || c.swim || c.deck)) pl.push(c);
      for (const c of pl) {
        let n = 0, sharks = 0; for (const it of W.items.values()) if (Math.abs(it.x - c.x) < 70 && Math.abs(it.z - c.z) < 70 && it.y < S.WL + 0.1 && it.z > S.HALF) n += it.type === 'bag' ? 1 : 0.4;
        for (const o of charsNear(c.x, c.z, 80)) if (isSea(o) && o.alive) { n++; if (o.sp === 'shark') sharks++; }
        if (n >= 8 || Math.random() > 0.5) continue;
        const t = seaT(c.z), W0 = [['drift', 4], ['barrel', 2 + 2 * t], ['shark', t > 0.18 && sharks < 3 ? 1 + 2 * t : 0], ['whale', t > 0.35 ? 0.6 : 0], ['leviathan', t > 0.72 && W.clock > levNext && ![...W.chars.values()].some(o => o.sp === 'leviathan') ? 0.25 : 0]];
        let r = Math.random() * W0.reduce((a, q) => a + q[1], 0), kind = 'drift'; for (const [k, w] of W0) if ((r -= w) <= 0) { kind = k; break; }
        const need = kind === 'drift' || kind === 'barrel' ? 1 : SPECIES[kind].minD + 0.5, head = c.mount ? W.chars.get(c.mount).yaw : c.yaw;
        for (let k = 0; k < 8; k++) { const a = head + rand(-1.2, 1.2) + (k > 4 ? Math.PI : 0), d = rand(42, 60), x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d;
          if (z < S.HALF + 20 || seaDepth(x, z) < need) continue;
          if (kind === 'drift') { const m = 1 + Math.floor(Math.random() * 3); for (let i = 0; i < m; i++) seaFloat(Math.random() < 0.8 ? 'driftwood' : 'plank', x + rand(-1.5, 1.5), z + rand(-1.5, 1.5)); }
          else if (kind === 'barrel') seaBag(x, z, S.rollDrops(S.SEA_BARREL(seaT(z))), 'Floating barrel', 'barrel');
          else { spawnSea(kind, x, z); if (kind === 'leviathan') { levNext = W.clock + 900; for (const o of pl) if (Math.hypot(o.x - x, o.z - z) < 120) o.msg('The sea goes very still. Something vast is moving beneath you.', 'bad', 'lev'); } }
          break; }
      }
    }
    if (tickN % 90 === 45) {   // nobody near any more: it drifts off or sinks out of sight
      const pl = [...W.chars.values()].filter(c => c.kind === 'player' && c.alive); const far = (x, z, r) => !pl.some(c => Math.abs(c.x - x) < r && Math.abs(c.z - z) < r);
      for (const it of [...W.items.values()]) if (it.z > S.HALF + 15 && it.y < S.WL + 0.1 && seaDepth(it.x, it.z) > 0.6 && far(it.x, it.z, 100)) removeItem(it);
      for (const c of [...W.chars.values()]) if (isSea(c) && far(c.x, c.z, 120)) removeChar(c);
    }
  }
  function moveSea(c, dt) {
    const SP = SPECIES[c.sp], ai = c.ai;
    if (!c.alive || c.state !== 'active') { const k = Math.pow(0.3, dt); c.vx *= k; c.vz *= k; c.x += c.vx * dt; c.z += c.vz * dt; c.y = Math.max(S.WL - seaDepth(c.x, c.z), c.y - dt * 0.25); c.gy = c.y; return; }
    c.yaw += clamp(angWrap((ai.want ?? c.yaw) - c.yaw), -SP.turn * dt, SP.turn * dt); c.faceYaw = c.yaw;
    const v = Math.hypot(c.vx, c.vz), nv = v + ((ai.spd || 0) - v) * Math.min(1, dt * SP.acc); c.vx = Math.sin(c.yaw) * nv; c.vz = Math.cos(c.yaw) * nv;
    const nx = c.x + c.vx * dt, nz = c.z + c.vz * dt; if (nz > S.HALF + 12 && seaDepth(nx, nz) >= SP.minD) { c.x = nx; c.z = nz; ai.blocked = 0; } else { c.vx *= 0.3; c.vz *= 0.3; ai.blocked = (ai.blocked || 0) + dt; }
    const floor = S.WL - seaDepth(c.x, c.z) + 0.5; c.y += (Math.max(floor, ai.yd ?? S.WL - SP.swimD) - c.y) * Math.min(1, dt * 1.3); c.gy = c.y;
  }
  class SeaAI {
    constructor(c) { this.c = c; this.mode = 'cruise'; this.t = rand(2, 6); this.cd = rand(4, 9); this.tgt = 0; this.angryT = 0; this.want = c.yaw; this.spd = 0; this.yd = S.WL - SPECIES[c.sp].swimD; this.surf = rand(10, 16); this.up = true; this.orbit = Math.random() < 0.5 ? 1 : -1; }
    get SP() { return SPECIES[this.c.sp]; }
    onHit(a) { if (!a || !a.alive) return; this.tgt = a.id; this.angryT = 45; if (this.c.sp === 'whale' && this.c.hp < this.c.maxHp * 0.35) { this.mode = 'flee'; this.t = 25; this.fx = a.x; this.fz = a.z; return; } if (this.mode === 'cruise') { this.mode = 'circle'; this.cd = Math.min(this.cd, 1.5); } }
    prey() {   // someone out on the water: swimming, or in a boat
      const c = this.c, SP = this.SP; let best = null, bd = SP.aggro;
      for (const t of charsNear(c.x, c.z, SP.aggro)) { if (t.kind !== 'player' || !t.alive || t.state === 'dead' || unseenBy(c, t)) continue; const inBoat = (t.mount && isBoat(W.chars.get(t.mount))) || t.deck; if (!inBoat && !(t.swim && t.y < S.WL + 0.1 && seaDepth(t.x, t.z) > SP.minD * 0.6)) continue;
        const d = Math.hypot(t.x - c.x, t.z - c.z); if (d < bd) { bd = d; best = t; } }
      return best;
    }
    steer(want) {   // look ahead and turn away from water too shallow to swim in
      const c = this.c, SP = this.SP, ah = Math.max(3, SP.len * 0.6);
      const ok = a => { const x = c.x + Math.sin(a) * ah, z = c.z + Math.cos(a) * ah; return z > S.HALF + 14 && seaDepth(x, z) >= SP.minD; };
      if (ok(want)) return want; for (const o of [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6, Math.PI]) if (ok(want + o)) return want + o; return want + Math.PI;
    }
    strike(t) {
      const c = this.c, SP = this.SP, inBoat = (t.mount && isBoat(W.chars.get(t.mount))) || t.deck, b = inBoat ? W.chars.get(t.deck ? t.deck.id : t.mount) : null, dx = Math.sin(c.yaw), dz = Math.cos(c.yaw);
      c.kickT = 0; ev({ k: 'splash', x: r2(c.x + dx * SP.len * 0.4), z: r2(c.z + dz * SP.len * 0.4), big: 1 });
      if (b) { hurt(b, c, { dmg: rand(SP.boatDmg[0], SP.boatDmg[1]), kind: 'blunt', dism: 0, knock: 0, dx, dz, seg: 'torso' }); ev({ k: 'thud', x: r2(b.x), z: r2(b.z), big: 1 });
        for (const p of W.chars.values()) { if (p.kind !== 'player' || !((p.mount === b.id) || (p.deck && p.deck.id === b.id))) continue; if (true) p.msg(c.sp === 'shark' ? 'A shark slams into the hull!' : c.sp === 'whale' ? 'The whale rams your boat!' : 'The Leviathan crashes into your boat!', 'bad', 'seahit'); }
        if (c.sp === 'leviathan' && Math.random() < 0.6) hurt(t, c, { dmg: rand(SP.dmg[0], SP.dmg[1]) * 0.6, kind: 'cut', dism: 0.2, knock: 4, dx, dz, seg: 'torso' }); }
      else hurt(t, c, { dmg: rand(SP.dmg[0], SP.dmg[1]), kind: 'cut', dism: c.sp === 'whale' ? 0 : 0.35, knock: 3, dx, dz, seg: pick(['thighL', 'thighR', 'shinL', 'shinR', 'torso', 'fArmL', 'fArmR']) });
    }
    update(dt) {
      const c = this.c, SP = this.SP; if (c.state !== 'active') { this.spd = 0; return; }
      this.t -= dt; this.cd -= dt; this.angryT -= dt; this.scan = (this.scan || 0) - dt; if (c.kickT >= 0) { c.kickT += dt; if (c.kickT > 0.5) c.kickT = -1; }
      const hunter = SP.aggro > 0 || this.angryT > 0; let T = this.tgt && W.chars.get(this.tgt);
      if (T && (!T.alive || Math.hypot(T.x - c.x, T.z - c.z) > Math.max(SP.aggro, 40) * 1.5)) { T = null; this.tgt = 0; if (this.mode !== 'flee') this.mode = 'cruise'; }
      if (hunter && !T && this.scan <= 0 && SP.aggro > 0) { this.scan = 0.7; const p = this.prey(); if (p) { this.tgt = p.id; T = p; this.mode = 'circle'; this.cd = rand(3, 7); } }
      let want = this.want, spd = SP.cruise, yd = S.WL - SP.swimD;
      if (this.mode === 'flee') { want = Math.atan2(c.x - this.fx, c.z - this.fz); spd = SP.burst * 0.7; if (this.t <= 0) this.mode = 'cruise'; }
      else if (T && this.mode !== 'cruise') {
        const ax = T.deck ? W.chars.get(T.deck.id) || T : T.mount ? W.chars.get(T.mount) || T : T, dx = ax.x - c.x, dz = ax.z - c.z, d = Math.hypot(dx, dz), reach = SP.r + (ax.rad || 0.4) + (c.sp === 'shark' ? 1.0 : SP.len * 0.25);
        if (this.mode === 'circle') {   // round and round, just out of reach, then in
          const R = c.sp === 'leviathan' ? 16 : c.sp === 'whale' ? 18 : 7.5, a = Math.atan2(dx, dz); want = a + this.orbit * (Math.PI / 2 - clamp((d - R) / R, -0.9, 0.9)); spd = SP.cruise * 1.2;
          if (c.sp === 'leviathan') yd = S.WL - SP.swimD; if (c.sp === 'whale') { spd = SP.cruise; if (this.angryT <= 0) { this.mode = 'cruise'; this.tgt = 0; } }
          if (this.cd <= 0 && (c.sp !== 'whale' || this.angryT > 0) && !(c.sp === 'shark' && S.BOATS[ax.sp] && S.BOATS[ax.sp].deck)) { this.mode = 'charge'; this.t = 9; }
        } else if (this.mode === 'charge') {
          want = Math.atan2(dx, dz); spd = SP.burst; if (c.sp === 'leviathan') yd = S.WL - (d < 14 ? 0.5 : 2);
          if (d < reach) { this.strike(T); this.mode = 'away'; this.t = rand(2, 3.5); this.cd = c.sp === 'shark' ? rand(5, 10) : c.sp === 'whale' ? rand(9, 14) : rand(6, 9); this.orbit = Math.random() < 0.5 ? 1 : -1; }
          else if (this.t <= 0) { this.mode = 'circle'; this.cd = rand(2, 4); }
        } else if (this.mode === 'away') { want = Math.atan2(-dx, -dz) + this.orbit * 0.6; spd = SP.burst * 0.6; if (this.t <= 0) this.mode = 'circle'; }
      } else {
        this.mode = 'cruise'; if (this.t <= 0) { this.t = rand(3, 8); this.want = c.yaw + rand(-1, 1); } want = this.want;
        if (c.sp === 'whale') { this.surf -= dt; if (this.surf <= 0) { this.up = !this.up; this.surf = this.up ? rand(10, 16) : rand(18, 30); } yd = this.up ? S.WL - SP.swimD : S.WL - Math.min(6, seaDepth(c.x, c.z) - 2.5); if (this.up && (tickN + c.id) % 100 === 0 && Math.abs(c.y - yd) < 0.3) ev({ k: 'spout', x: r2(c.x + Math.sin(c.yaw) * SP.len * 0.25), z: r2(c.z + Math.cos(c.yaw) * SP.len * 0.25) }); }
        if (c.sp === 'shark') yd = S.WL - SP.swimD - 0.1;
      }
      this.want = this.steer(want); this.spd = spd; this.yd = yd; if (this.blocked > 1.5) { this.want += Math.PI * 0.6; this.blocked = 0; }
    }
  }
  /* ---------------- the galleon's decks ----------------
     People aboard walk in the ship's own frame (c.deck = {id, lx, lz, lvl}); each tick their world position is laid back onto the moving ship.
     The lower deck's bunks and chests are real beds and chests that ride along with it (st.ship = the ship's key). */
  const GAL = S.GALLEON, isGalleon = b => !!(b && b.sp && S.BOATS[b.sp] && S.BOATS[b.sp].deck);
  function shipByKey(k) { if (!k) return null; for (const c of W.chars.values()) if (c.key === k && isBoat(c)) return c; return null; }
  const toLocal = (b, x, z) => { const s = Math.sin(b.yaw), co = Math.cos(b.yaw), dx = x - b.x, dz = z - b.z; return [dx * co - dz * s, dx * s + dz * co]; };
  const toWorld = (b, lx, lz) => { const s = Math.sin(b.yaw), co = Math.cos(b.yaw); return [b.x + lx * co + lz * s, b.z - lx * s + lz * co]; };
  /* what a boat is launched with: a galleon's bunks and chests below, a sailboat's sea chest on its foredeck */
  function shipFurniture(b) {
    const old = b.fv | 0; b.fv = 3; let mine = [...W.structs.values()].filter(st => st.ship === b.key);
    if (old < 3 && b.sp === 'sailboat' && mine.length) {   // a sailboat from before it became a ship: its old sea chest goes below with everything in it, a bunk is added, and the bigger hull shifts clear of the shallows
      const G = S.SHIPS.sailboat, mkb = (type, q) => { const st = { id: newId(), type, ship: b.key, lvl: 1, lx: q[0], lz: q[1], lrot: q[2], ly: G.deck[1], x: b.x, z: b.z, rot: 0, y: S.WL, built: true, have: {}, fuel: 0, slots: [], owner: b.owner || '', ob: 'struct', r: BUILDS[type].r }; W.structs.set(st.id, st); placeFurn(st, b); ev({ k: 'struct', s: structOut(st) }); };
      const ch = mine.find(st => st.type === 'chest' && !st.user); if (ch) { const q = G.chests[0]; ch.lvl = 1; ch.lx = q[0]; ch.lz = q[1]; ch.lrot = q[2]; ch.ly = G.deck[1]; ch.shipId = 0; } else mkb('chest', G.chests[0]); if (!mine.some(st => st.type === 'bed' && !st.user)) mkb('bed', G.beds[0]);
      if (!hullClear(b, b.x, b.z)) { let done = false; for (let d = 1; d <= 24 && !done; d += 1) for (let k = 0; k < 12 && !done; k++) { const a = k / 12 * 6.283, x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d; if (hullClear(b, x, z)) { b.x = x; b.z = z; done = true; } } }
      for (const c of W.chars.values()) { if (c.mount === b.id && c.seat) { c.mount = 0; c.seat = 0; } if (c.deck && c.deck.id === b.id) { const sp = S.boatDeckSpot('sailboat', 0, c.deck.lx, c.deck.lz, null) || [0, 2.5]; c.deck.lvl = 0; c.deck.lx = sp[0]; c.deck.lz = sp[1]; c.deck.wx = undefined; } }
      return; }
    if (mine.length) {   // a galleon from before it grew: its bunks and chests move to their new places with everything in them, and the hull shifts clear of the shore or dock if it no longer fits
      if (old < 2 && b.sp === 'galleon') { let bi = 0, ci = 0; for (const st of mine) { if (st.user) { if (Math.abs(st.lx) < 1.3 && st.lz > 0.6 && st.lz < 5.7) { st.lx = (st.lx < 0 ? -1 : 1) * 1.7; st.shipId = 0; } continue; } const q = st.type === 'bed' ? S.GALLEON.beds[bi++] : st.type === 'chest' ? S.GALLEON.chests[ci++] : null; if (q) { st.lvl = 1; st.lx = q[0]; st.lz = q[1]; st.lrot = q[2]; st.shipId = 0; } }
        if (!hullClear(b, b.x, b.z)) { let done = false; for (let d = 1; d <= 16 && !done; d += 1) for (let k = 0; k < 12 && !done; k++) { const a = k / 12 * 6.283, x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d; if (hullClear(b, x, z)) { b.x = x; b.z = z; done = true; } } }
        for (const c of W.chars.values()) if (c.deck && c.deck.id === b.id) { const sp = S.boatDeckSpot('galleon', c.deck.lvl, c.deck.lx, c.deck.lz, null); if (sp) { c.deck.lx = sp[0]; c.deck.lz = sp[1]; c.deck.wx = undefined; } } }
      return; }
    const mk = (type, [lx, lz, lr], lvl, ly) => { const st = { id: newId(), type, ship: b.key, lvl, lx, lz, lrot: lr, x: b.x, z: b.z, rot: 0, y: S.WL, built: true, have: {}, fuel: 0, slots: [], owner: b.owner || '', ob: 'struct', r: BUILDS[type].r }; if (ly != null) st.ly = ly; W.structs.set(st.id, st); placeFurn(st, b); ev({ k: 'struct', s: structOut(st) }); };
    if (isGalleon(b)) { const G = S.SHIPS[b.sp], ly = G.real ? G.deck[1] : undefined; for (const q of G.beds) mk('bed', q, 1, ly); for (const q of G.chests) mk('chest', q, 1, ly); }
    else if (S.BOATS[b.sp].chest) mk('chest', S.BOATS[b.sp].chest, 0, 0.5);
  }
  /* can a galleon's hull sit here: deep water under it and no dock in it */
  function hullClear(b, x, z) { const B = S.BOATS[b.sp]; if (!S.boatFits(B, x, z, b.yaw)) return false; const s = Math.sin(b.yaw), co = Math.cos(b.yaw);
    for (const st of W.structs.values()) { if (st.type !== 'dock' || Math.abs(st.x - x) > 40 || Math.abs(st.z - z) > 40) continue; for (const bx of st.boxes || []) { const cx = (bx.x0 + bx.x1) / 2, cz = (bx.z0 + bx.z1) / 2, dx = cx - x, dz = cz - z, lx = dx * co - dz * s, lz = dx * s + dz * co; if (Math.abs(lz) < B.len / 2 && Math.abs(lx) < S.boatHalf(b.sp, lz) + 0.15) return false; } }
    return true; }
  function placeFurn(st, b) { const [x, z] = toWorld(b, st.lx, st.lz); st.x = x; st.z = z; st.rot = b.yaw + st.lrot; st.y = S.WL + (st.ly != null ? st.ly : S.boatDeckY(b.sp, st.lvl)); if (st.shipId !== b.id) { st.shipId = b.id; ev({ k: 'struct', s: structOut(st) }); } }
  /* things built aboard get in the way of people walking the deck: [x, z, radius, level] */
  function shipExtras(b) { b.furn = []; for (const st of W.structs.values()) if (st.ship === b.key && st.user) b.furn.push([st.lx, st.lz, Math.max(0.3, st.r * 0.8), st.lvl]); return b.furn; }
  function deckBoard(c, b, lvl, lx, lz) {
    if (c.mount) dismount(c); c.deck = { id: b.id, lvl, lx, lz }; c.swim = false; c.vy = 0; c.vx = c.vz = 0; c.climb = null; c.roll = null; placeOnDeck(c, b);
  }
  function leaveDeck(c, x, z, hop, quiet) { const y0 = c.y; c.deck = null; if (x !== undefined) { c.x = x; c.z = z; } const g = Math.max(S.terrainH(c.x, c.z), S.WL - 1.2), sup = Math.max(g, S.supportAt(c.x, c.z, (hop ? y0 : c.y) + 0.3, standCands(c.x, c.z))); if (hop && y0 > sup) { c.y = y0; c.vy = hop; c.gy = sup; c.onGround = false; } else { c.y = sup; c.vy = 0; } c.vx = c.vz = 0; if (!quiet) ev({ k: 'tp', id: c.id }); }
  function placeOnDeck(c, b) { const D = c.deck, [x, z] = toWorld(b, D.lx, D.lz); c.x = x; c.z = z; c.y = c.gy = S.WL + S.boatDeckY(b.sp, D.lvl, D.lx, D.lz); c.onGround = true; c.swim = false; D.wx = x; D.wz = z; }
  function deckMove(c, dt) {
    const D = c.deck, b = W.chars.get(D.id); if (!b || !b.alive) return;
    let dx = c.dx, dz = c.dz; if (c.state !== 'active' || c.sleep) { dx = 0; dz = 0; }
    const acc = 22 * dt, ex = dx - c.vx, ez = dz - c.vz, el = Math.hypot(ex, ez); if (el > acc) { c.vx += ex / el * acc; c.vz += ez / el * acc; } else { c.vx = dx; c.vz = dz; }
    const s = Math.sin(b.yaw), co = Math.cos(b.yaw), lvx = c.vx * co - c.vz * s, lvz = c.vx * s + c.vz * co; let nx = D.lx + lvx * dt, nz = D.lz + lvz * dt; const r = 0.3, F = (x, z) => S.boatDeckFree(b.sp, D.lvl, x, z, r, b.furn);
    if (!F(nx, nz)) { if (F(nx, D.lz)) nz = D.lz; else if (F(D.lx, nz)) nx = D.lx; else { nx = D.lx; nz = D.lz; if (!F(nx, nz)) { const sp = S.boatDeckSpot(b.sp, D.lvl, nx, nz, b.furn); if (sp) { nx = sp[0]; nz = sp[1]; } } } }   // (stuck inside something: step out of it)
    if (!isGalleon(b) && D.lvl === 0 && (Math.abs(lvx) + Math.abs(lvz)) > 0.5) {   // a small boat has no rail: keep walking at the side and you step out, into the water or onto whatever is there
      const tx = D.lx + lvx * dt * 4, tz = D.lz + lvz * dt * 4, B = S.BOATS[b.sp]; if ((Math.abs(tx) > S.boatHalf(b.sp, clamp(tz, -B.len / 2 + 0.05, B.len / 2 - 0.05)) - 0.12 || Math.abs(tz) > B.len / 2 - 0.15) && !F(tx, tz) && nx === D.lx && nz === D.lz) { c.edgeT = (c.edgeT || 0) + dt; if (c.edgeT > 0.22) { c.edgeT = 0; const l = Math.hypot(lvx, lvz), ox = D.lx + lvx / l * 0.75, oz = D.lz + lvz / l * 0.75, [wx, wz] = toWorld(b, ox, oz); if (freeAt(wx, wz) !== null || S.waterDepth(wx, wz) > 0.3) { const vx = c.vx, vz = c.vz; leaveDeck(c, wx, wz, 0.01, true); c.vx = vx; c.vz = vz; c.noBoardT = W.clock + 0.8; return; } } } else c.edgeT = 0; }
    D.lx = nx; D.lz = nz; S.deckStairs(b.sp, D);
  }
  function stepDecks() {
    for (const b of W.chars.values()) if (isBoat(b)) { b._dx = b._px === undefined ? 0 : b.x - b._px; b._dz = b._pz === undefined ? 0 : b.z - b._pz; b._px = b.x; b._pz = b.z; }
    for (const c of W.chars.values()) if (c.shipAir) { const b = W.chars.get(c.shipAir); if (!b || c.deck || c.swim || c.y <= c.gy + 0.02 || !c.alive) { c.shipAir = 0; continue; } if (Math.abs(b._dx) + Math.abs(b._dz) < 2) { c.x += b._dx; c.z += b._dz; } }
    const ships = new Map(); for (const c of W.chars.values()) if (isBoat(c) && c.key) { ships.set(c.key, c); if ((c.fv | 0) < 3 && c.alive) shipFurniture(c); if (!c.furn) shipExtras(c); }
    for (const st of W.structs.values()) if (st.ship) { const b = ships.get(st.ship); if (b && b.alive) placeFurn(st, b); }
    for (const c of W.chars.values()) { if (!c.deck) continue; const b = W.chars.get(c.deck.id);
      if (!b || !b.alive) { const D = c.deck; c.deck = null; c.y = S.WL - 1.2; if (c.sleep) wake(c); ev({ k: 'tp', id: c.id }); continue; }
      if (!c.alive) { c.deck = null; continue; }
      if (c.deck.wx !== undefined && Math.hypot(c.x - c.deck.wx, c.z - c.deck.wz) > 2.5) { c.deck = null; continue; }   // something else moved them (a blink, a teleport): off the ship
      placeOnDeck(c, b); }
    // dropping or jumping onto a boat (from a dock, a stage, another boat) lands you aboard
    for (const b of ships.values()) { if (!b.alive || b.state !== 'active') continue; const R = S.BOATS[b.sp].len / 2 + 0.5, top = S.WL + S.boatDeckY(b.sp, 0);
      for (const c of charsNear(b.x, b.z, R)) { if (c.kind !== 'player' || !c.alive || c.state !== 'active' || c.deck || c.mount || c.climb || c.swim || c.carry || (c.noBoardT || 0) > W.clock) continue;
        if (b.owner && !sameSide(b.owner, c.name)) continue; let [lx, lz] = toLocal(b, c.x, c.z);
        if (isGalleon(b) && c.y > c.gy + 0.2 && c.y > top - 1.3 && c.y < top - 0.3 && c.vy < 2) { if (c.noRail === b.id && c.noRailT > W.clock) continue;   // in the air beside or over a galleon: you catch the rail and swing aboard
          if (Math.abs(lz) > S.SHIPS[b.sp].L + 0.6 || Math.abs(lx) > S.hullHalfOf(b.sp, clamp(lz, -S.SHIPS[b.sp].L + 0.5, S.SHIPS[b.sp].L - 1.5)) + 0.9) continue; const sp = S.boatDeckSpot(b.sp, 0, lx, lz, b.furn); if (!sp || Math.hypot(sp[0] - lx, sp[1] - lz) > 2.4) continue; lx = sp[0]; lz = sp[1]; }
        else { if (c.vy > 0.5 || c.y > top + 0.16 || c.y < top - 0.3) continue; if (!S.boatDeckFree(b.sp, 0, lx, lz, 0.25, b.furn)) continue; }
        { const vx = c.vx, vz = c.vz; deckBoard(c, b, 0, lx, lz); c.vx = vx; c.vz = vz; c.shipAir = 0; } ev({ k: 'tp', id: c.id }); ev({ k: 'thud', x: r2(c.x), z: r2(c.z) }); } }
  }
  /* what you can do aboard: take the helm, go below or up, climb out or over the side */
  const helmOf = b => isGalleon(b) ? S.SHIPS[b.sp].helm : [S.BOATS[b.sp].seats[0][0], S.BOATS[b.sp].seats[0][1] + 0.35];
  function deckTargets(c, L) {
    const D = c.deck, b = W.chars.get(D.id); if (!b) return; const big = isGalleon(b);
    if (D.lvl === 0) {
      const H = helmOf(b), dh = Math.hypot(D.lx - H[0], D.lz - H[1]); if (dh < (big ? 1.3 : 0.8)) L.push({ k: 'helm', o: b, d: dh - 0.3 });
      const edge = S.boatHalf(b.sp, D.lz) - (big ? 0.35 : 0.1) - Math.abs(D.lx); if (edge < 0.7) L.push({ k: 'rail', o: b, d: edge + (big ? 0.3 : 0.9) });
    }
  }
  /* a spot just outside the hull where someone leaving the boat can stand (a dock, the bank), or null if it is all water there */
  function sideLanding(b, sd, lz, reach) { for (const k of reach) { const [x, z] = toWorld(b, sd * (S.boatHalf(b.sp, lz) + k), lz); const g = S.supportAt(x, z, S.WL + 2.6, standCands(x, z)); if (g > S.WL + 0.05 && freeAt(x, z) !== null) return [x, z, g]; } return null; }
  function deckUse(c, T) {
    const D = c.deck, b = T.o, big = isGalleon(b);
    if (T.k === 'helm') { if (b.owner && !sameSide(b.owner, c.name)) return c.msg(`Only ${b.owner}'s crew can take the ${big ? 'wheel' : 'helm'}.`, 'info', 'boat'); if (b.rider && W.chars.get(b.rider) && W.chars.get(b.rider).mount === b.id) return c.msg(`Someone is already at the ${big ? 'wheel' : 'helm'}.`, 'info', 'boat');
      c.deck = null; c.mount = b.id; c.seat = 0; b.seats = b.seats || []; b.seats[0] = c.id; b.rider = c.id; b.ride = { yaw: b.yaw, spd: 0 }; b.sail = 0; c.vx = c.vz = 0; c.c.st = 'idle'; c.crouch = false;
      ev({ k: 'mount', id: c.id, h: b.id, yaw: r2(b.yaw), seat: 0 });
      return c.msg(S.BOATS[b.sp].sails ? `At the ${big ? 'wheel' : 'helm'}. Left click lets the sails down (half, then full), right click hauls them up. Steer with the mouse. F lets go.` : 'At the oars. W rows (Shift pulls hard), S backs water. Steer with the mouse. F lets go.', 'info', 'boat'); }
    if (T.k === 'hatch') { if (D.lvl === 0) { D.lvl = 1; D.lx = S.SHIPS[b.sp].ladder[0]; D.lz = S.SHIPS[b.sp].ladder[1] + 0.3; } else { D.lvl = 0; D.lx = S.SHIPS[b.sp].hatch[0] + 0.9; D.lz = S.SHIPS[b.sp].hatch[1]; } placeOnDeck(c, b); ev({ k: 'tp', id: c.id }); return; }
    if (T.k === 'rail') {   // out of the boat: onto a dock or the bank if one is right there; a galleon's ladder if you are at it; else into the sea
      const sd = Math.sign(D.lx) || 1, land = sideLanding(b, sd, D.lz, big ? [0.9, 1.4, 2.0] : [0.5, 0.9, 1.4]);
      if (big && Math.abs(D.lz - S.SHIPS[b.sp].sideZ) < 1.3) return ladderDown(c, b, sd);
      if (land) { leaveDeck(c, land[0], land[1]); return c.msg(big ? 'You climb down off the ship.' : 'You step out of the boat.', 'info', 'boat'); }
      const [x, z] = toWorld(b, sd * (S.boatHalf(b.sp, D.lz) + 0.9), D.lz); leaveDeck(c, x, z); ev({ k: 'splash', x: r2(x), z: r2(z), big: 1 }); return; }
  }
  /* Space aboard is a real jump from where you stand: straight up you come down on the deck again, moving you clear the side (or the gap to the next boat).
     While you are in the air the ship still carries you along. */
  function deckJump(c, fx, fz) {
    const D = c.deck, b = D && W.chars.get(D.id); if (!b || D.lvl !== 0 || c.state !== 'active' || c.sleep || c.sta < 6) return;
    c.spend(STA.jump); c.band = null; offDeckInAir(c, b, STA.jumpVel * (1 + ((c.mods && c.mods.jump) || 0)));
  }
  function offDeckInAir(c, b, vy) { const vx = c.vx, vz = c.vz; leaveDeck(c, undefined, undefined, 0.01, true); c.vy = vy; c.vx = vx; c.vz = vz; c.onGround = false; c.shipAir = b.id; c.noBoardT = W.clock + 0.25; c.noRail = b.id; c.noRailT = W.clock + 1.6; }
  /* boarding from outside: how far you are from the hull, and the deck spot nearest you */
  function hullDist(b, x, z) { const [lx, lz] = toLocal(b, x, z); if (lz > S.SHIPS[b.sp].L || lz < -S.SHIPS[b.sp].L) return Math.hypot(Math.max(0, Math.abs(lz) - S.SHIPS[b.sp].L), Math.max(0, Math.abs(lx) - (lz > 0 ? 0 : S.hullHalfOf(b.sp, -S.SHIPS[b.sp].L)))); return Math.max(0, Math.abs(lx) - S.hullHalfOf(b.sp, lz)); }
  /* the galleon's boarding ladders hang amidships, one each side: [distance to the nearer foot, which side] */
  function ladderNear(b, x, z) { const [lx, lz] = toLocal(b, x, z), sd = Math.sign(lx) || 1; return [Math.hypot(Math.abs(lx) - (S.hullHalfOf(b.sp, S.SHIPS[b.sp].sideZ) + 0.45), lz - S.SHIPS[b.sp].sideZ), sd]; }
  /* a climb in the ship's own place: up a galleon's ladder or over a small boat's side; when it ends you are aboard */
  function climbAboard(c, b, lx, lz, ex, ez) {
    const [wx, wz] = toWorld(b, lx, lz), [gx, gz] = toWorld(b, ex, ez), top = S.WL + S.boatDeckY(b.sp, 0), dl = Math.hypot(wx - gx, wz - gz) || 1, y0 = Math.min(c.y, top);
    const cl = { mode: 'top', ex: +gx.toFixed(2), ez: +gz.toFixed(2), dx: +((wx - gx) / dl).toFixed(3), dz: +((wz - gz) / dl).toFixed(3), top: +top.toFixed(2), x0: +c.x.toFixed(2), z0: +c.z.toFixed(2), y0: +y0.toFixed(2), x1: +wx.toFixed(2), z1: +wz.toFixed(2), y1: +top.toFixed(2), dur: +(0.55 + 0.25 * (top - y0)).toFixed(2), ship: b.id, lx: +lx.toFixed(2), lz: +lz.toFixed(2) };
    c.climb = Object.assign({}, cl, { t: 0 }); c.swim = false; c.c.st = 'idle'; c.drawing = false; c.band = null; c.roll = null; c.vy = 0; c.vx = c.vz = 0; c.yaw = c.faceYaw = Math.atan2(cl.dx, cl.dz); ev({ k: 'climb', id: c.id, cl });
  }
  function ladderDown(c, b, sd) {
    const hh = S.hullHalfOf(b.sp, S.SHIPS[b.sp].sideZ), [ex, ez] = toWorld(b, sd * hh, S.SHIPS[b.sp].sideZ), land = sideLanding(b, sd, S.SHIPS[b.sp].sideZ, [0.8, 1.2, 1.7]), [fx, fz] = land ? land : toWorld(b, sd * (hh + 0.95), S.SHIPS[b.sp].sideZ), y1 = land ? land[2] : S.WL - 1.0, top = S.WL + S.SHIPS[b.sp].deck[0];
    const [nx, nz] = toWorld(b, sd * (hh + 1), S.SHIPS[b.sp].sideZ), dl = Math.hypot(nx - ex, nz - ez) || 1; leaveDeck(c); c.y = top;
    const cl = { mode: 'down', x0: +c.x.toFixed(2), z0: +c.z.toFixed(2), y0: +top.toFixed(2), ex: +ex.toFixed(2), ez: +ez.toFixed(2), dx: +((nx - ex) / dl).toFixed(3), dz: +((nz - ez) / dl).toFixed(3), top: +top.toFixed(2), x1: +fx.toFixed(2), z1: +fz.toFixed(2), y1: +y1.toFixed(2), dur: +(0.8 + 0.2 * (top - y1)).toFixed(2) };
    c.climb = Object.assign({}, cl, { t: 0 }); c.c.st = 'idle'; c.drawing = false; c.band = null; c.vy = 0; c.yaw = c.faceYaw = Math.atan2(-cl.dx, -cl.dz); ev({ k: 'climb', id: c.id, cl });
  }
  function galleonBoard(c, b) {
    if (b.owner && !sameSide(b.owner, c.name)) return c.msg(`That is ${b.owner}'s galleon.`, 'info', 'boat'); if (c.carry) return c.msg('Put down what you are carrying first.', 'info'); if (c.climb) return;
    const [d, sd] = ladderNear(b, c.x, c.z); if (d > 2.0) return c.msg('Climb aboard by one of the ladders hanging amidships (Space at its foot), or jump across from a dock.', 'info', 'boat');
    const hh = S.hullHalfOf(b.sp, S.SHIPS[b.sp].sideZ), spot = S.boatDeckSpot(b.sp, 0, sd * (hh - 0.8), S.SHIPS[b.sp].sideZ, b.furn) || [sd * 1.5, S.SHIPS[b.sp].sideZ]; climbAboard(c, b, spot[0], spot[1], sd * hh, S.SHIPS[b.sp].sideZ);
  }
  /* a sunk boat: its chests spill their goods into the sea; bunks and anything built aboard are gone */
  /* A broken ship goes to the bottom and lies there as a wreck. Everything that was in its chests (and a little of its timber) stays in the wreck,
     to be had by anyone who dives down to it. It rots away after an hour. */
  function shipWreck(b) {
    const tot = {}; if (b.key) for (const st of [...W.structs.values()]) { if (st.ship !== b.key) continue; for (const [id, n] of Object.entries(st.inv || {})) if (n > 0) { const k = id.startsWith('log_') ? 'log' : id; tot[k] = (tot[k] || 0) + n; }
      W.structs.delete(st.id); ev({ k: 'sgone', id: st.id }); for (const [n, id] of Object.entries(W.beds)) if (id === st.id) delete W.beds[n]; }
    tot.plank = (tot.plank || 0) + (b.sp === 'galleon' ? randi(8, 14) : b.sp === 'sailboat' ? randi(3, 6) : randi(1, 3));
    const inv = Object.entries(tot).map(([id, n]) => ({ id, n })), w = seaBag(b.x, b.z, inv, `Wreck of ${b.owner ? b.owner + '\'s ' : 'a '}${b.name.toLowerCase()}`, 'wreck');
    w.wreck = b.sp; w.ry = b.yaw; w.y = Math.min(S.WL - 0.1, S.terrainH(b.x, b.z) + 0.05); w.life = 3600; W.events = W.events.filter(e => !(e.k === 'item' && e.i.id === w.id)); ev({ k: 'item', i: itemOut(w) }); return w;
  }
  const deckSave = c => { if (!c.deck) return undefined; const b = W.chars.get(c.deck.id); return b && b.key ? { key: b.key, lvl: c.deck.lvl, lx: r2(c.deck.lx), lz: r2(c.deck.lz) } : undefined; };
  /* ---------------- the pirate fortress ----------------
     Its gun towers fire on anyone coming by sea while the pirates hold it; clear the waves and the captain and the guns fall silent until they return */
  let PFORT = null; const towerCd = [0, 0, 0, 0];
  /* the island city: generated once the islands are known, and appended to the forts (never reordering the others) */
  function syncIsleFort() { const i = FORTS.findIndex(F => F.id === 'isle'); if (i >= 0) FORTS.splice(i, 1); delete FORT.isle; const F = S.genForts().find(F => F.id === 'isle'); if (!F) return; FORTS.push(F); FORT.isle = F; if (W.forts && !W.forts.isle) W.forts.isle = freshFort(); }
  function clearIsleFort() { const F = FORT.isle; if (!F) return; const inF = (x, z, pad) => Math.hypot(x - F.cx, z - F.cz) < F.half + pad; for (const t of [...W.trees.values()]) if (inF(t.x, t.z, 5)) W.trees.delete(t.id); for (const r of [...W.rocks.values()]) if (inF(r.x, r.z, 4)) W.rocks.delete(r.id); for (const p of [...W.plants.values()]) if (inF(p.x, p.z, 2)) W.plants.delete(p.id); }
  function setupPirateFort() { clearIsleFort();
    PFORT = S.pirateFort(W.seed); if (!PFORT) return; const F = PFORT;
    for (const b of F.boxes) gridAdd(Object.assign({ ob: 'box' }, b));
    const inFort = (x, z, pad) => (Math.abs(x - F.x) < F.H + 2 + pad && Math.abs(z - F.z) < F.H + 2 + pad) || (Math.abs(x - F.x) < 2.5 + pad && z < F.gate[1] + 1 && z > F.pier[2] - 1) || (Math.abs(x - F.ship.x) < 3 + pad && Math.abs(z - F.ship.z) < 8.5 + pad);
    for (const t of [...W.trees.values()]) if (inFort(t.x, t.z, 1)) W.trees.delete(t.id); for (const r of [...W.rocks.values()]) if (inFort(r.x, r.z, 0.5)) W.rocks.delete(r.id); for (const p of [...W.plants.values()]) if (inFort(p.x, p.z, 0)) W.plants.delete(p.id);
  }
  function pirateGuns(dt) {
    const F = PFORT; if (!F) return; const poi = (W.pois || []).find(p => p.type === 'pirate'); if (!poi || poi.state === 'open' || poi.state === 'cool') return;
    for (let i = 0; i < F.towers.length; i++) { towerCd[i] -= dt; if (towerCd[i] > 0) continue; towerCd[i] = rand(3.2, 4.6);
      const [tx, tz, ty] = F.towers[i]; let best = null, bd = 62;
      for (const c of charsNear(tx, tz, 62)) { if (!c.alive || c.state === 'dead') continue; const boat = isBoat(c) && (c.rider || [...W.chars.values()].some(p => p.deck && p.deck.id === c.id)); const swim = c.kind === 'player' && c.swim;
        if (!boat && !swim) continue; if (Math.abs(c.x - F.x) < F.H + 3 && Math.abs(c.z - F.z) < F.H + 3) continue; const d = Math.hypot(c.x - tx, c.z - tz); if (d < bd) { bd = d; best = c; } }
      if (!best) continue; const sp = 34, tof = bd / sp * 1.1, ax = best.x + (best.vx || 0) * tof + rand(-1.2, 1.2), az = best.z + (best.vz || 0) * tof + rand(-1.2, 1.2);
      const o = { x: tx, y: ty + 0.7, z: tz }, dir = ballistic(o, { x: ax, y: S.WL + 0.6, z: az }, sp, 9.8);
      const p = { id: newId(), type: 'cannon', owner: null, x: o.x, y: o.y, z: o.z, vx: dir.x * sp, vy: dir.y * sp, vz: dir.z * sp, g: 9.8, dmg: 45, life: 5 }; projs.push(p);
      ev({ k: 'proj', id: p.id, type: 'cannon', o: 0, x: r2(p.x), y: r2(p.y), z: r2(p.z), vx: r2(p.vx), vy: r2(p.vy), vz: r2(p.vz), g: 9.8 }); ev({ k: 'cannon', x: r2(tx), y: r2(ty + 0.7), z: r2(tz) });
      for (const pl of playersNear(best.x, best.z, 20)) pl.msg('Cannon fire from the pirate fortress!', 'bad', 'cannon');
    }
  }
  /* ---------------- the Fae Isle ----------------
     Giant glowing mushrooms and crystal spires; sporelings that puff drowsy spores, giant toads that swallow you whole for a moment,
     wisps that drink your mana; in the grove a ring of standing stones and the Elder Treant that guards it */
  let FAEI = null; const isFae = c => !!(c && c.sp && SPECIES[c.sp] && SPECIES[c.sp].fae);
  function setupFae() {
    FAEI = S.faeIsle(W.seed); if (!FAEI) return; const F = FAEI;
    for (const b of F.boxes) gridAdd(Object.assign({ ob: 'box' }, b));
    for (const t of [...W.trees.values()]) if (Math.hypot(t.x - F.x, t.z - F.z) < F.r * 1.3) W.trees.delete(t.id);
    for (const r of [...W.rocks.values()]) if (F.boxes.some(b => r.x > b.x0 - 1 && r.x < b.x1 + 1 && r.z > b.z0 - 1 && r.z < b.z1 + 1) || Math.hypot(r.x - F.grove[0], r.z - F.grove[1]) < 9) W.rocks.delete(r.id);
    if (!W.faeV) { for (const p of F.plants) { const q = { id: newId(), type: p.type, x: p.x, z: p.z, ripe: true, regrowAt: 0 }; W.plants.set(q.id, q); } W.faeV = 1; }
  }
  function faeDrops(t) {
    const L = t.sp === 'crab' ? [['crab_meat', randi(1, 2)], ['chitin', Math.random() < 0.5 ? 1 : 0]] : t.sp === 'shellback' ? [['crab_meat', 2], ['chitin', randi(2, 4)]] : t.sp === 'sporeling' ? [['glowcap', randi(1, 3)]] : t.sp === 'giant_toad' ? [['game_meat', randi(2, 3)], ['fae_crystal', randi(0, 1)]] : t.sp === 'wisp' ? [['fae_crystal', randi(1, 2)]] : [];
    for (const [id, n] of L) for (let i = 0; i < n; i++) spawnItem(id, t.x + rand(-0.6, 0.6), 0.6, t.z + rand(-0.6, 0.6), rand(-1, 1), 2, rand(-1, 1));
    if (t.holding) faeSpit(t);
  }
  function faeSwallow(toad, t) {
    if (t.swallowedBy || t.mount || t.deck || !t.alive || t.kind !== 'player') return false; const SW = SPECIES[toad.sp].swallow;
    t.swallowedBy = toad.id; t.swallowT = SW.t; t.hideUntil = W.clock + SW.t + 0.2; t.vx = t.vz = 0; t.c.st = 'idle'; t.drawing = false; toad.holding = t.id; toad.heldHp = toad.hp;
    ev({ k: 'gulp', id: toad.id, t: t.id }); t.msg('The giant toad swallowed you! Hold on, it will spit you out.', 'bad', 'toad'); return true;
  }
  function faeSpit(toad) {
    const t = W.chars.get(toad.holding); toad.holding = 0; if (!t || t.swallowedBy !== toad.id) return; t.swallowedBy = 0; t.hideUntil = 0;
    const fx = Math.sin(toad.yaw), fz = Math.cos(toad.yaw); t.x = toad.x + fx * (toad.rad + 0.8); t.z = toad.z + fz * (toad.rad + 0.8); t.y = Math.max(t.y, S.terrainH(t.x, t.z));
    ev({ k: 'tp', id: t.id }); ev({ k: 'splash', x: r2(t.x), z: r2(t.z) }); if (t.alive) knockDown(t, fx, fz, 4);
  }
  function stepSwallowed(dt) {
    for (const c of W.chars.values()) { if (!c.swallowedBy) continue; const toad = W.chars.get(c.swallowedBy);
      if (!toad || !toad.alive || toad.holding !== c.id) { c.swallowedBy = 0; c.hideUntil = 0; continue; }
      c.x = toad.x; c.z = toad.z; c.vx = c.vz = 0; c.swallowT -= dt; c.digest = (c.digest || 0) + dt; if (c.digest >= 0.5) { c.digest = 0; hurt(c, toad, { dmg: SPECIES[toad.sp].swallow.dps * 0.5, kind: 'blunt', dism: 0, knock: 0, seg: 'torso' }); }
      if (c.swallowT <= 0 || !c.alive || toad.hp < (toad.heldHp || 0) - 60) faeSpit(toad); }
  }
  class FaeAI {
    constructor(c) { this.c = c; this.t = rand(1, 4); this.cd = rand(0.5, 1.5); this.scd = rand(2, 6); this.target = null; this.scanT = 0; this.home = { x: c.x, z: c.z }; this.tx = c.x; this.tz = c.z; this.hop = 0; }
    get SP() { return SPECIES[this.c.sp]; }
    onHit(a) { if (a && a.alive && !a.sp) this.target = a; }
    bite(t) {
      const c = this.c, SP = this.SP, dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz) || 0.01; c.kickT = 0;
      if (t.roll && t.roll.t > ROLL.i0 && t.roll.t < ROLL.i1) { ev({ k: 'dodge', id: t.id }); return; }
      if (SP.swallow && !c.holding && Math.random() < 0.45 && faeSwallow(c, t)) return;
      hurt(t, c, { dmg: rand(SP.dmg[0], SP.dmg[1]), kind: c.sp === 'giant_toad' ? 'blunt' : 'cut', dism: 0.05, knock: c.sp === 'giant_toad' ? 6 : 3, dx: dx / d, dz: dz / d, seg: pick(['torso', 'thighL', 'thighR', 'shinL', 'shinR']) });
    }
    update(dt) {
      const c = this.c, SP = this.SP; if (c.state !== 'active') { c.dx = c.dz = 0; return; }
      this.t -= dt; this.cd -= dt; this.scd -= dt; this.scanT -= dt; if (c.kickT >= 0) { c.kickT += dt; if (c.kickT > 0.45) c.kickT = -1; }
      if (c.holding) { c.dx = c.dz = 0; return; }   // a full toad sits still
      let T = this.target; if (T && (!T.alive || T.state === 'dead' || T.swallowedBy || Math.hypot(T.x - c.x, T.z - c.z) > SP.aggroR * 2.2 || Math.hypot(c.x - this.home.x, c.z - this.home.z) > 45)) T = this.target = null;
      if (!T && this.scanT <= 0) { this.scanT = 0.5; let bd = SP.aggroR; for (const o of charsNear(c.x, c.z, SP.aggroR)) { if (o.kind !== 'player' || !o.alive || o.state === 'dead' || o.swallowedBy || o.mount || o.deck || hidden(o)) continue; const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < bd) { bd = d; T = this.target = o; } } }
      if (c.sp === 'wisp') {   // drift round its prey just out of reach and drink its mana
        if (!T) { if (this.t <= 0) { this.t = rand(2, 5); const a = rand(0, 6.28); this.tx = this.home.x + Math.cos(a) * 6; this.tz = this.home.z + Math.sin(a) * 6; } const dx = this.tx - c.x, dz = this.tz - c.z, d = Math.hypot(dx, dz); if (d > 0.5) { c.dx = dx / d * SP.walk; c.dz = dz / d * SP.walk; } else c.dx = c.dz = 0; return; }
        const dx = T.x - c.x, dz = T.z - c.z, d = Math.hypot(dx, dz) || 0.01, want = 4.2, rad = (d - want) / Math.max(1, d), tang = Math.sin(W.clock * 0.7 + c.id) > 0 ? 1 : -1;
        c.dx = (dx / d * clamp(rad * 4, -1, 1) - dz / d * tang * 0.7) * SP.run * 0.8; c.dz = (dz / d * clamp(rad * 4, -1, 1) + dx / d * tang * 0.7) * SP.run * 0.8; c.faceYaw = Math.atan2(dx, dz);
        if (d < SP.drain.r) { T.mana = Math.max(0, (T.mana || 0) - SP.drain.mana * dt); T.manaDelay = 1; this.dr = (this.dr || 0) + dt; if (this.dr > 0.5) { this.dr = 0; hurt(T, c, { dmg: SP.drain.hp * 0.5, kind: 'blunt', dism: 0, knock: 0, seg: 'torso', src: 'magic', spell: 'drain' }); ev({ k: 'zap', pts: [[r2(c.x), r2(c.y + 0.3), r2(c.z)], [r2(T.x), r2(T.y + 1.2), r2(T.z)]] }); } }
        return;
      }
      if (!T) { if (this.t <= 0) { this.t = rand(3, 7); const a = rand(0, 6.28), r = rand(2, 8); this.tx = this.home.x + Math.cos(a) * r; this.tz = this.home.z + Math.sin(a) * r; } const d = Math.hypot(this.tx - c.x, this.tz - c.z); if (d > 0.8 && this.t > 1) pathSteer(c, this, this.tx, this.tz, SP.walk); else c.dx = c.dz = 0; return; }
      const dx = T.x - c.x, dz = T.z - c.z, d = Math.hypot(dx, dz), reach = SP.reach + c.rad + 0.25;
      if (SP.spores && this.scd <= 0 && d < SP.spores.r) {   // a puff of drowsy spores
        this.scd = SP.spores.cd; ev({ k: 'spores', x: r2(c.x), z: r2(c.z), r: SP.spores.r }); for (const o of charsNear(c.x, c.z, SP.spores.r)) { if (o.kind !== 'player' || !o.alive || Math.hypot(o.x - c.x, o.z - c.z) > SP.spores.r) continue; o.slowUntil = W.clock + SP.spores.t; o.slowK = SP.spores.slow; o.sta = Math.max(0, o.sta - 25); o.youDirty = true; o.msg('Drowsy spores! You can barely keep your eyes open.', 'bad', 'spores'); }
      }
      if (d > reach) { const sp = c.sp === 'giant_toad' ? (Math.sin(W.clock * 4 + c.id) > 0 ? SP.run * 1.3 : 0.4) : SP.run; pathSteer(c, this, T.x, T.z, sp); if (SP.isle === 'crab' && d > 2.5) { const w = Math.sin(W.clock * 3 + c.id) * 0.8; c.dx += -dz / d * w * sp; c.dz += dx / d * w * sp; } c.faceYaw = Math.atan2(dx, dz); }
      else { c.dx = c.dz = 0; c.faceYaw = Math.atan2(dx, dz); if (this.cd <= 0) { this.cd = rand(1.2, 1.9); this.bite(T); } }
    }
  }
  /* the island's creatures come out while someone is there, and go when nobody is */
  function stepIsleWild(F, center, want, tag, lowOnly) {
    if (!F) return; const pl = playersNear(F.x, F.z, F.r + 120); const wild = [...W.chars.values()].filter(c => isFae(c) && c.wildIsle === tag && c.alive);
    if (!pl.length) { for (const c of wild) removeChar(c); return; }
    for (const sp in want) { let n = wild.filter(c => c.sp === sp).length;
      for (let k = 0; k < 20 && n < want[sp]; k++) { const a = rand(0, 6.28), d = Math.sqrt(Math.random()) * F.r * 0.92, x = F.x + Math.cos(a) * d, z = F.z + Math.sin(a) * d, gh = S.terrainH(x, z);
        if (gh < S.WL + 0.3 || (lowOnly && gh > S.WL + 2.2) || Math.hypot(x - center[0], z - center[1]) < 16 || pl.some(p => Math.hypot(p.x - x, p.z - z) < 22) || freeAt(x, z) === null) continue; const m = spawnAnimal(sp, x, z); if (m) { scaleMob(m); m.wildIsle = tag; n++; } } }
  }
  function stepFaeWild() { if (FAEI) stepIsleWild(FAEI, FAEI.grove, { sporeling: 5, giant_toad: 2, wisp: 3 }, 'fae'); if (CRABI) stepIsleWild(CRABI, CRABI.cave, { crab: 8, shellback: 3 }, 'crab', true); }
  let CRABI = null;
  function setupCrab() {
    CRABI = S.crabIsle(W.seed); if (!CRABI) return; const F = CRABI; for (const b of F.boxes) gridAdd(Object.assign({ ob: 'box' }, b));
    for (const t of [...W.trees.values()]) if (Math.hypot(t.x - F.x, t.z - F.z) < F.r * 1.3) W.trees.delete(t.id);
    for (const r of [...W.rocks.values()]) if (Math.hypot(r.x - F.cave[0], r.z - F.cave[1]) < 10 || F.pools.some(q => Math.hypot(q[0] - r.x, q[1] - r.z) < q[2] + 1)) W.rocks.delete(r.id);
  }
  function stepProjectiles(dt) {
    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i]; const p0 = { x: p.x, y: p.y, z: p.z };
      p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.life -= dt; const p1 = { x: p.x, y: p.y, z: p.z };
      const R = p.type === 'cannon' ? 0.5 : p.type === 'ball' ? 0.32 : p.type === 'fire' ? 0.42 : p.type === 'ice' ? 0.36 : p.type === 'boulder' ? 0.7 : p.type === 'spark' ? 0.45 : 0.3; let hit = null, hd = 1e9;
      for (const c of W.chars.values()) {
        if (c === p.owner || !c.alive || c.state === 'kd' || c.state === 'down' || (p.owner && (c.id === p.owner.mount || c.id === p.owner.rider))) continue; if (Math.abs(c.x - p.x) > 4 || Math.abs(c.z - p.z) > 4) continue;
        const cy = c.y + (c.mount ? HORSE.saddle - 0.35 : 0), top = c.sp ? SPECIES[c.sp].h + 0.15 : 1.75;
        const q = axisHit(p0, p1, c.x, c.z); if (q.d < R + c.rad - 0.3 + (c.sp ? 0.18 : 0) && q.y > 0.1 + cy && q.y < top + cy) { const dd = (q.x - p0.x) ** 2 + (q.z - p0.z) ** 2; if (dd < hd) { hd = dd; hit = { c, q }; } }
      }
      // swept test against the world, so fast arrows can't skip through thin walls between ticks
      const sdx = p1.x - p0.x, sdz = p1.z - p0.z, L = Math.hypot(sdx, sdz); const pg = S.terrainH(p.x, p.z); let tw = (p.y <= Math.max(pg + 0.02, S.WL) || p.life <= 0 || (p.x <= S.DUN.x && !S.inWorld(p.x, p.z))) ? 1 : 2; if (p.y <= S.WL && pg < S.WL) p.wet = true;
      near((p0.x + p1.x) / 2, (p0.z + p1.z) / 2, L / 2 + 1.6, o => {
        let t = null;
        if (o.ob === 'box') { if (boxLive(o) && !(o.kind === 'rail' && p.ox !== undefined && Math.hypot(clamp(p.ox, o.x0, o.x1) - p.ox, clamp(p.oz, o.z0, o.z1) - p.oz) < 2.6)) { t = segBox(p0, p1, o); if (t !== null && t < tw) p.hitSid = o.sid || 0; } }
        else if (o.ob === 'tree') { if (W.trees.has(o.id)) t = segCircle(p0, p1, o.x, o.z, o.r, o.st === 'stand' || o.st === 'fall' ? 8 : 0.4); }
        else if (o.ob === 'rock') { if (W.rocks.has(o.id)) t = segCircle(p0, p1, o.x, o.z, o.s * 0.85, o.s * 0.9); }
        else if (o.ob === 'struct') { if (W.structs.has(o.id) && o.built && !isPiece(o)) t = segCircle(p0, p1, o.x, o.z, o.r, BUILDS[o.type].h); }
        if (t !== null && t < tw) { tw = t; p.hitSt = o.ob === 'struct' ? o.id : 0; }
      });
      if (hit && (tw > 1 || Math.sqrt(hd) / (L || 1) < tw)) { projs.splice(i, 1); projHitChar(p, hit.c, hit.q); continue; }
      if (tw <= 1) { const back = L > 1e-6 ? 0.04 / L : 0; const tt = Math.max(0, tw - back); p.x = p0.x + sdx * tt; p.z = p0.z + sdz * tt; p.y = p0.y + (p1.y - p0.y) * tt; projs.splice(i, 1); { const bs = p.hitSt && W.structs.get(p.hitSt); if (bs && bs.barrel) mobaBarrel(bs, p.owner); } if (p.hitSid) { const st = W.structs.get(p.hitSid); const k = st && st.moba ? 1 : p.type === 'ball' ? 0.8 : p.fire ? 0.75 : 0.25;   /* in the lane arrows, bolts and spells do a tower their full harm */ if (st && st.type === 'guard_post' && p.owner) damagePost(st, p.owner, p.dmg * k); else if (st && st.type === 'claim_tower' && p.owner) damageTower(st, p.owner, p.dmg * k); else if (st && p.owner && (p.type === 'ball' || S.isDoorPiece(st.type))) damageStruct(st, p.owner, p.dmg * k); if (FIRE_BURNS && st && W.structs.has(st.id) && p.fire) ignite(st, p.owner); } projHitWorld(p); }
    }
  }
  function segFromHeight(c, q) {
    const y = (q.y - c.y) / (c.race ? S.raceH(c.race, c.wolf) : 1); const lx = q.x - c.x, lz = q.z - c.z; const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); const side = lx * fz - lz * fx; const sd = side > 0 ? 'L' : 'R';
    if (y > 1.38) return 'head'; if (y > 0.85) return Math.abs(side) > 0.16 ? (y > 1.1 ? 'uArm' : 'fArm') + sd : 'torso'; if (y > 0.45) return 'thigh' + sd; return 'shin' + sd;
  }
  function projHitChar(p, c, q) {
    const sp = Math.hypot(p.vx, p.vy, p.vz) || 1; const dx = p.vx / sp, dz = p.vz / sp;
    if (p.type === 'arrow' || p.type === 'bolt' || p.type === 'ball') {
      if (c.state === 'active' && c.hasShield() && p.type !== 'ball') { const dot = -(dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)); if (dot > 0.3 && (c.c.st === 'block' || Math.random() < 0.45)) { ev({ k: 'phit', id: p.id, t: c.id, shield: 1 }); return; } }
      const seg = segFromHeight(c, q); ev({ k: 'phit', id: p.id, t: c.id, seg, x: r2(q.x), y: r2(q.y), z: r2(q.z) });
      if (p.fire && c.alive) c.burnT = Math.max(c.burnT || 0, 3.5); if (p.frost && c.alive) { c.slowUntil = W.clock + 3; c.slowK = 0.35; }
      hurt(c, p.owner, { src: p.type === 'ball' ? 'gun' : 'ranged', dmg: p.dmg, kind: 'pierce', dism: p.type === 'ball' ? 0.6 : p.type === 'bolt' ? 0.35 : 0.2, knock: p.type === 'ball' ? 7 : p.type === 'bolt' ? 5 : 3, dx, dz, seg });
      if (p.type !== 'ball' && c.kind === 'player' && c.alive) { (c.arrows = c.arrows || []).push({ pid: p.id, ammo: p.ammo || null, seg }); if (c.arrows.length > 12) c.arrows.shift(); c.youDirty = true; c.msg(`${p.type === 'bolt' ? 'A bolt' : 'An arrow'} is stuck in you. Press P to pull it out.`, 'bad', 'arrowin'); }
      else if (p.ammo && S.AMMO[p.ammo].keep && Math.random() < S.AMMO[p.ammo].keep * 0.6) spawnItem(p.ammo, c.x + rand(-0.4, 0.4), 0.3, c.z + rand(-0.4, 0.4), rand(-0.5, 0.5), 1, rand(-0.5, 0.5));
    } else if (p.type === 'fire') { ev({ k: 'phit', id: p.id, gone: 1 }); explosion(q.x, q.y, q.z, 1.8, 26, p.owner, true); }
    else if (p.type === 'cannon') { ev({ k: 'phit', id: p.id, gone: 1 }); ev({ k: 'thud', x: r2(q.x), z: r2(q.z), big: 1 }); ev({ k: 'splash', x: r2(q.x), z: r2(q.z), big: 1 }); hurt(c, null, { dmg: isBoat(c) ? 45 : p.dmg, kind: 'blunt', dism: 0.3, knock: isBoat(c) ? 0 : 8, dx, dz, seg: 'torso' }); if (c.alive && !c.sp && !c.deck && !c.mount) knockDown(c, dx, dz, 5); }
    else if (p.type === 'boulder') { ev({ k: 'phit', id: p.id, gone: 1 }); ev({ k: 'thud', x: r2(q.x), z: r2(q.z), big: 1 }); if (c.roll && c.roll.t > ROLL.i0 && c.roll.t < ROLL.i1) return; hurt(c, p.owner, { dmg: p.dmg, kind: 'blunt', dism: 0, knock: 9, dx, dz, seg: 'torso' }); if (c.alive) knockDown(c, dx, dz, 6); }
    else if (p.type === 'spark') { ev({ k: 'phit', id: p.id, gone: 1 }); ev({ k: 'zap', pts: [[r2(q.x), r2(q.y + 0.6), r2(q.z)], [r2(q.x), r2(q.y), r2(q.z)]] }); hurt(c, p.owner, { dmg: p.dmg, kind: 'blunt', dism: 0, knock: 2, dx, dz, seg: 'torso' }); }
    else {
      ev({ k: 'phit', id: p.id, gone: 1, ice: 1, x: r2(q.x), y: r2(q.y), z: r2(q.z) });
      const wasF = c.frozenT > 0; hurt(c, p.owner, { src: p.owner && p.owner.kind === 'player' ? 'magic' : null, spell: 'frost', dmg: 12, kind: 'pierce', dism: 0, knock: 0, dx, dz, seg: 'torso' }); if (c.alive && !wasF && !ownKind(p.owner, c)) freeze(c, 0.6 * (1 + ((p.owner && p.owner.mods && p.owner.mods.frost) || 0)));
    }
  }
  function projHitWorld(p) {
    if (p.type === 'cannon' && !(p.wet || (p.y <= S.WL + 0.05 && S.terrainH(p.x, p.z) < S.WL))) { ev({ k: 'phit', id: p.id, gone: 1 }); ev({ k: 'thud', x: r2(p.x), z: r2(p.z), big: 1 }); ev({ k: 'mine', x: r2(p.x), z: r2(p.z) }); return; }
    if (fishes.size && (p.type === 'arrow' || p.type === 'bolt' || p.type === 'ball') && fishShot(p)) { ev({ k: 'phit', id: p.id, gone: 1 }); return; }
    if (critters.size && (p.type === 'arrow' || p.type === 'bolt' || p.type === 'ball') && critShot(p)) { ev({ k: 'phit', id: p.id, gone: 1 }); return; }
    if (p.wet || (p.y <= S.WL + 0.05 && S.terrainH(p.x, p.z) < S.WL)) { ev({ k: 'phit', id: p.id, gone: 1 }); ev({ k: 'splash', x: r2(p.x), z: r2(p.z) }); if (p.type === 'fire') explosion(p.x, S.WL + 0.3, p.z, 1.4, 12, p.owner, true); return; }
    if (p.type === 'ball') { ev({ k: 'phit', id: p.id, gone: 1 }); ev({ k: 'mine', x: r2(p.x), z: r2(p.z) }); return; }
    if (p.type === 'arrow' || p.type === 'bolt') {
      if (p.life <= 0) return ev({ k: 'phit', id: p.id, gone: 1 });
      const A = p.ammo && S.AMMO[p.ammo];
      if (A && Math.random() < A.keep + (1 - A.keep) * ((p.owner && p.owner.mods && p.owner.mods.keep) || 0)) { // it survived: leave it where it landed so it can be picked up (E)
        const gy = S.terrainH(p.x, p.z), sp = Math.hypot(p.vx, p.vz) || 1; ev({ k: 'phit', id: p.id, gone: 1 });
        if (p.y - gy < 0.5) { const it = spawnItem(p.ammo, p.x, 0, p.z, 0, 0, 0, null, true); it.st = [r2(p.vx / sp), r2(p.vz / sp)]; it.y = gy + 0.02; W.events = W.events.filter(e => !(e.k === 'item' && e.i.id === it.id)); ev({ k: 'item', i: itemOut(it) }); }
        else spawnItem(p.ammo, p.x - p.vx / sp * 0.3, p.y - gy, p.z - p.vz / sp * 0.3, 0, -0.5, 0);
        return;
      }
      ev({ k: 'phit', id: p.id, x: r2(p.x), y: r2(Math.max(-0.05, p.y)), z: r2(p.z), stick: 1 });
    }
    else if (p.type === 'fire') { ev({ k: 'phit', id: p.id, gone: 1 }); explosion(p.x, Math.max(0.3, p.y), p.z, 1.8, 26, p.owner, true); }
    else if (p.type === 'boulder' || p.type === 'spark') { ev({ k: 'phit', id: p.id, gone: 1 }); if (p.type === 'boulder') ev({ k: 'thud', x: r2(p.x), z: r2(p.z), big: 1 }); }
    else ev({ k: 'phit', id: p.id, gone: 1, ice: 1, x: r2(p.x), y: r2(Math.max(0.1, p.y)), z: r2(p.z) });
  }
  function freeze(c, t) {
    if (!c.alive || c.state !== 'active') return; const was = c.frozenT > 0;
    c.frozenT = Math.max(c.frozenT, t); c.burnT = 0; c.c.st = 'idle'; c.drawing = false; c.wantCast = false;
    if (!was) { ev({ k: 'freeze', t: c.id, on: 1 }); c.msg('Frozen! The next hit breaks the ice and lands harder.', 'bad', 'frz'); }
  }
  function thaw(c) { if (c.frozenT > 0) { c.frozenT = 0; ev({ k: 'freeze', t: c.id, on: 0 }); } }
  function shatter(c, a, dx, dz) {
    if (!c.alive) return; c.frozenT = 0; ev({ k: 'shatter', t: c.id, dx: r2(dx || 0), dz: r2(dz || 0) });
    for (const pc of ['head', 'armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR']) c.missing.add(pc);
    die(c, a, dx, dz, 2);
  }
  function explosion(x, y, z, R, dmg, owner, small) {
    ev({ k: 'boom', x: r2(x), y: r2(y), z: r2(z), r: R }); W.fear.push({ x, z, r: 28, t: W.clock });
    for (const c of [...W.chars.values()]) {
      const d = Math.hypot(c.x - x, (0.9 - y) * 0.5, c.z - z); if (d > R) continue; const fall = 1 - d / R;
      let dx = c.x - x, dz = c.z - z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (c.alive) {
        const om = (owner && owner.mods) || {}, e = dmg * fall * (1 - c.armor().torso * 0.3) * (c.frozenT > 0 ? 1.5 : 1) * (1 + (om.dmg || 0) + (om.magic || 0) + (om.fire || 0)) * (1 - ((c.mods && c.mods.res) || 0)); thaw(c); c.hp -= e; c.youDirty = true; if (owner) c.lastHit = owner; c.burnT = Math.max(c.burnT, 2 + fall * 3);
        if (owner && innocent(c, owner)) flag(owner, 'attacked an innocent');
        ev({ k: 'hit', t: c.id, a: owner ? owner.id : 0, seg: 'torso', dx: r2(dx), dz: r2(dz), e: Math.round(e), m: 0 });
        if (fall > 0.55) ev({ k: 'char', t: c.id });
        if (c.hp <= 0) die(c, owner, dx, dz, small ? 3 + fall * 4 : 4 + fall * 12); else { if (!small || fall > 0.85) knockDown(c, dx, dz, small ? 2 + fall * 3 : 4 + fall * 12); if (c.ai) c.ai.onHit(owner); }
      } else if (fall > 0.6) ev({ k: 'char', t: c.id });
      if (!c.alive && fall > (small ? 0.8 : 0.35)) { const n = Math.random() < fall ? 1 + Math.floor(Math.random() * 3) : 0; for (let i = 0; i < n; i++) { const pc = pick(['armL', 'armR', 'legL', 'legR', 'head', 'foreL', 'foreR', 'shinL', 'shinR']); if (!c.missing.has(pc) && !(PIECE_PARENT[pc] && c.missing.has(PIECE_PARENT[pc]))) sever(c, pc, dx, dz, owner); } }
    }
    for (const it of W.items.values()) { const d = Math.hypot(it.x - x, it.z - z); if (d < R) { const l = d || 1; it.rest = false; it.vx += (it.x - x) / l * 6 * (1 - d / R); it.vz += (it.z - z) / l * 6 * (1 - d / R); it.vy += 5 * (1 - d / R); } }
  }
  function lightning(c) {
    const pts = [[r2(c.x + Math.sin(c.yaw) * 0.5), r2(1.3 + c.y), r2(c.z + Math.cos(c.yaw) * 0.5)]];
    let best = null, bd = 2.4; for (const t of W.chars.values()) { if (t === c || !t.alive) continue; const d = Math.hypot(t.x - c.aimX, t.z - c.aimZ); if (d < bd) { bd = d; best = t; } }
    if (!best) { pts.push([r2(c.aimX), r2(S.terrainH(c.aimX, c.aimZ) + 0.05), r2(c.aimZ)]); ev({ k: 'zap', pts }); return; }
    const hit = new Set(); let cur = best, n = 0;
    while (cur && n < 5) {
      hit.add(cur); pts.push([r2(cur.x), r2(1.15 + cur.y), r2(cur.z)]);
      { hurt(cur, c, { src: 'magic', spell: 'storm', dmg: 10 * Math.pow(0.8, n) * (1 + cur.armor().torso * 0.4), kind: 'blunt', dism: 0, knock: 0, dx: 0, dz: 0, seg: 'torso' }); if (!cur.alive) ev({ k: 'char', t: cur.id }); }
      let nb = null, nd = 6; for (const t of W.chars.values()) { if (hit.has(t) || t === c || !t.alive) continue; const d = Math.hypot(t.x - cur.x, t.z - cur.z); if (d < nd) { nd = d; nb = t; } } cur = nb; n++;
    }
    ev({ k: 'zap', pts });
  }
  function forcePush(c) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); ev({ k: 'force', id: c.id, x: r2(c.x), z: r2(c.z), yaw: r2(c.yaw) });
    for (const t of [...W.chars.values()]) {
      if (t === c) continue; let dx = t.x - c.x, dz = t.z - c.z; const d = Math.hypot(dx, dz); if (d > 7 || d < 0.01) continue; dx /= d; dz /= d; if (dx * fx + dz * fz < Math.cos(0.6)) continue;
      const fall = 1 - d / 7, f = (8 + 12 * fall) * (1 + ((c.mods && c.mods.force) || 0));
      if (t.alive && !ownKind(c, t)) { hurt(t, c, { src: 'magic', spell: 'force', dmg: 6 * fall, kind: 'blunt', dism: 0, knock: 0, dx, dz, seg: 'torso' }); if (t.alive) { if (t.state === 'active') knockDown(t, dx, dz, f); else ev({ k: 'push', t: t.id, dx: r2(dx), dz: r2(dz), f: r2(f) }); } }
      else ev({ k: 'push', t: t.id, dx: r2(dx), dz: r2(dz), f: r2(f) });
    }
    for (const it of W.items.values()) { let dx = it.x - c.x, dz = it.z - c.z; const d = Math.hypot(dx, dz); if (d < 7 && d > 0.01 && (dx * fx + dz * fz) / d > 0.7) { it.rest = false; it.vx += dx / d * 9 * (1 - d / 7); it.vz += dz / d * 9 * (1 - d / 7); it.vy += 4; } }
  }

  /* ---------------- world interaction ---------------- */
  const _p = { x: 0, y: 0, z: 0 };
  function worldHit(a) {
    const w = a.w, fx = Math.sin(a.yaw), fz = Math.cos(a.yaw); const cx = a.x + fx * (w.reach * 0.6 + 0.5), cz = a.z + fz * (w.reach * 0.6 + 0.5);
    for (const st of W.structs.values()) { if ((st.type !== 'guard_post' && st.type !== 'claim_tower') || !st.built || Math.abs(st.x - cx) > 2.6 || Math.abs(st.z - cz) > 2.6) continue; const hw = st.type === 'claim_tower' ? 1.25 : 1.1, qx = clamp(cx, st.x - hw, st.x + hw), qz = clamp(cz, st.z - hw, st.z + hw); if (Math.hypot(cx - qx, cz - qz) < 0.9) { (st.type === 'claim_tower' ? damageTower : damagePost)(st, a, w.dmg * (a.c.power || 1) * (w.kind === 'blunt' ? 1 : 0.6)); return; } }
    // someone else's wall, fence, door or gate: blunt weapons and axes do it most harm
    { let hitSt = null, hd = 0.9; near(cx, cz, 2.2, o => { if (o.ob !== 'box' || !o.sid) return; const st = W.structs.get(o.sid); if (!st || !st.built || !structMaxHp(st) || st.type === 'guard_post' || st.type === 'claim_tower') return; const d = Math.hypot(cx - clamp(cx, o.x0, o.x1), cz - clamp(cz, o.z0, o.z1)); if (d < hd) { hd = d; hitSt = st; } });
      if (hitSt && damageStruct(hitSt, a, w.dmg * (a.c.power || 1) * (w.kind === 'blunt' || (w.chop || 0) >= 1 ? 1 : 0.4))) return; }
    if (a.side) { if (a.kind === 'player') { let bq = null, bd = 1.4; near(cx, cz, 2.5, o => { if (o.ob === 'struct' && o.barrel && W.structs.has(o.id)) { const d = Math.hypot(o.x - cx, o.z - cz); if (d < bd) { bd = d; bq = o; } } }); if (bq) mobaBarrel(bq, a); } return; }   // the lane's trees and boulders are scenery: they cannot be cut or broken; its barrels can
    const chop = w.chop || 0, mine = w.mine || 0;
    // standing trees
    let best = null, bd = 1e9;
    near(a.x, a.z, 3, o => {
      if (o.ob !== 'tree' || o.st !== 'stand' || !W.trees.has(o.id)) return; const dx = o.x - a.x, dz = o.z - a.z, d = Math.hypot(dx, dz);
      if (d > w.reach + o.r + 0.6 || (dx * fx + dz * fz) / (d || 1) < 0.3) return; if (d < bd) { bd = d; best = o; }
    });
    if (best) {
      if (chop <= 0) { a.msg('You need an axe to chop trees.', 'info', 'axe'); ev({ k: 'thud', x: r2(best.x), z: r2(best.z) }); return; }
      if (best.grow) { removeTree(best); spawnItem(SEED_OF[best.type], best.x, 0.4, best.z, rand(-0.5, 0.5), 1.5, rand(-0.5, 0.5)); ev({ k: 'chop', tr: best.id, x: r2(best.x), z: r2(best.z) }); return a.msg('You uprooted the sapling.', 'info', 'tree'); }
      best.hp -= chop; ev({ k: 'chop', tr: best.id, x: r2(best.x - fx * best.r), z: r2(best.z - fz * best.r) });
      if (best.hp <= 0) { gainXp(a, XPL.act.tree, 'tree'); best.st = 'fall'; FALLING.add(best); best.fallDir = Math.atan2(best.x - a.x, best.z - a.z) + rand(-0.25, 0.25); best.ang = 0.04; best.vel = 0.15; ev({ k: 'tree', tr: treeOut(best) }); nearbyMsg(best.x, best.z, 25, 'Timber!', 'info'); }
      return;
    }
    // fallen trees: branches first, then logs
    let bt = null, bk = -1, bdist = 1.15;
    near(cx, cz, 10, o => {
      if (o.ob !== 'tree' || o.st !== 'down' || !W.trees.has(o.id)) return; const n = TREE_TYPES[o.type].branches;
      for (let k = 0; k < n; k++) { if (!(o.br & (1 << k))) continue; S.branchPos(o, k, _p); const d = Math.hypot(_p.x - cx, _p.z - cz); if (d < bdist) { bdist = d; bt = o; bk = k; } }
    });
    if (bt) {
      if (chop <= 0) { a.msg('You need an axe to cut branches off.', 'info', 'axe'); return; }
      bt.br &= ~(1 << bk); S.branchPos(bt, bk, _p);
      const n = Math.random() < 0.4 ? 2 : 1; for (let i = 0; i < n; i++) spawnItem('branch', _p.x, 0.6, _p.z, rand(-1, 1), rand(1.5, 3), rand(-1, 1));
      ev({ k: 'chop', tr: bt.id, x: r2(_p.x), z: r2(_p.z) }); ev({ k: 'tree', tr: treeOut(bt) }); return;
    }
    let lt = null, ld = 1.0;
    near(cx, cz, 10, o => {
      if (o.ob !== 'tree' || o.st !== 'down' || !W.trees.has(o.id)) return; const L = S.trunkLen(o, o.logs); const ux = Math.sin(o.fallDir), uz = Math.cos(o.fallDir);
      const rx = cx - o.x, rz = cz - o.z; const along = clamp(rx * ux + rz * uz, 0.4, 0.4 + L); const px = o.x + ux * along, pz = o.z + uz * along; const d = Math.hypot(cx - px, cz - pz);
      if (d < ld) { ld = d; lt = o; }
    });
    if (lt) {
      if (chop <= 0) { a.msg('You need an axe to cut logs.', 'info', 'axe'); return; }
      if (lt.br) { a.msg('Chop the branches off first.', 'info', 'br'); return; }
      lt.logHits += chop; const ux = Math.sin(lt.fallDir), uz = Math.cos(lt.fallDir); const L = S.trunkLen(lt, lt.logs);
      ev({ k: 'chop', tr: lt.id, x: r2(lt.x + ux * (0.4 + L - S.LOG_LEN)), z: r2(lt.z + uz * (0.4 + L - S.LOG_LEN)) });
      if (lt.logHits >= 2) {
        lt.logHits = 0; const mid = 0.4 + L - S.LOG_LEN / 2; lt.logs--;
        const it = spawnItem('log', lt.x + ux * mid, 0.4, lt.z + uz * mid, rand(-0.3, 0.3), 1, rand(-0.3, 0.3), undefined, false, false, lt.type); it.ry = lt.fallDir;
        if (lt.logs <= 0) lt.st = 'stump'; ev({ k: 'tree', tr: treeOut(lt) });
      }
      return;
    }
    // stumps: a lot of axe work clears one, so the ground can be built on or replanted
    let sp = null, sd2 = 1e9;
    near(a.x, a.z, 3, o => { if (o.ob !== 'tree' || o.st !== 'stump' || !W.trees.has(o.id)) return; const dx = o.x - a.x, dz = o.z - a.z, d = Math.hypot(dx, dz); if (d > w.reach + o.r + 0.7 || (dx * fx + dz * fz) / (d || 1) < 0.3) return; if (d < sd2) { sd2 = d; sp = o; } });
    if (sp) {
      if (chop <= 0) { a.msg('You need an axe to clear a stump.', 'info', 'axe'); ev({ k: 'thud', x: r2(sp.x), z: r2(sp.z) }); return; }
      sp.stumpHp = (sp.stumpHp != null ? sp.stumpHp : STUMP_HP) - chop; ev({ k: 'chop', tr: sp.id, x: r2(sp.x - fx * sp.r), z: r2(sp.z - fz * sp.r) });
      if (sp.stumpHp <= 0) { removeTree(sp); { const it = spawnItem('log', sp.x, 0.4, sp.z, rand(-0.3, 0.3), 1, rand(-0.3, 0.3), undefined, false, false, S.WOODS[sp.type] ? sp.type : 'oak'); if (it) it.ry = rand(0, 6.28); } spawnItem('branch', sp.x, 0.5, sp.z, rand(-1, 1), 2, rand(-1, 1)); if (Math.random() < 0.35) spawnItem(SEED_OF[sp.type], sp.x, 0.5, sp.z, rand(-1, 1), 2, rand(-1, 1)); gainXp(a, Math.round(XPL.act.tree * 0.5), 'tree'); a.msg('The stump is cleared.', 'good', 'tree'); }
      else if (sp.stumpHp <= STUMP_HP / 2 && sp.stumpHp + chop > STUMP_HP / 2) a.msg('The stump is loosening.', 'info', 'tree');
      return;
    }
    // boulders
    let rk = null, rd = 1e9;
    near(a.x, a.z, 4, o => {
      if (o.ob !== 'rock' || !W.rocks.has(o.id)) return; const dx = o.x - a.x, dz = o.z - a.z, d = Math.hypot(dx, dz);
      if (d > w.reach + o.s * 0.85 + 0.55 || (dx * fx + dz * fz) / (d || 1) < 0.3) return; if (d < rd) { rd = d; rk = o; }
    });
    if (rk) {
      if (mine <= 0) { a.msg('You need a pickaxe to break rocks.', 'info', 'pick'); ev({ k: 'thud', x: r2(rk.x), z: r2(rk.z), rock: 1 }); return; }
      rk.hp -= mine; const hx = rk.x - fx * rk.s * 0.7, hz = rk.z - fz * rk.s * 0.7;
      // ore needs a pick at least as hard as it is; a softer pick only chips stone off it
      const O = rk.ore && S.ORES[rk.ore], can = O && mine >= O.hard; if (O && !can) a.msg(`This is ${O.name.toLowerCase()}: your pick is too soft for it. You need a ${Object.values(S.METALS).find(M => M.mine >= O.hard).name.toLowerCase()} pickaxe or better.`, 'info', 'soft');
      const drop = can && Math.random() < (mine >= O.hard + 0.5 ? 0.85 : 0.55) ? O.item : 'stone';
      spawnItem(drop, hx, 0.6, hz, -fx * 1.5 + rand(-1, 1), rand(1.5, 3), -fz * 1.5 + rand(-1, 1));
      ev({ k: 'mine', x: r2(hx), z: r2(hz), ore: O ? 1 : 0 });
      if (drop !== 'stone') gainXp(a, XPL.act.ore * (O.hard >= 3 ? 2 : 1), 'ore'); if (rk.hp <= 0) { gainXp(a, XPL.act.rock, 'rock'); W.rocks.delete(rk.id); navDirty(rk.x, rk.z, rk.s + 1); for (let i = 0; i < 2; i++) spawnItem(can && i === 0 ? O.item : 'stone', rk.x, 0.6, rk.z, rand(-2, 2), rand(2, 3), rand(-2, 2)); ev({ k: 'rock', id: rk.id, gone: 1 }); }
    }
  }
  /* only trees in the middle of falling need stepping; they are found once a second, not every tick */
  const FALLING = new Set();
  function stepTrees(dt) {
    if (tickN % 30 === 0) for (const t of W.trees.values()) if (t.st === 'fall') FALLING.add(t);
    for (const t of FALLING) {
      if (t.st !== 'fall' || !W.trees.has(t.id)) { FALLING.delete(t); continue; }
      const st = { ang: t.ang, vel: t.vel }; const done = S.fallStep(st, dt, t.h); t.ang = st.ang; t.vel = st.vel;
      if (t.ang > 0.7) { // crush anyone under the trunk
        const ux = Math.sin(t.fallDir), uz = Math.cos(t.fallDir); const reachH = t.h * Math.sin(t.ang);
        for (const c of charsNear(t.x, t.z, t.h + 1)) {
          if (!c.alive || t.crushed.has(c.id) || c.team === 'warden') continue; const rx = c.x - t.x, rz = c.z - t.z; const along = rx * ux + rz * uz; const perp = Math.abs(rx * uz - rz * ux);
          if (along < 0.6 || along > reachH || perp > 0.6) continue; const hgt = along / Math.tan(Math.max(0.01, t.ang)); if (hgt > 1.7) continue;
          t.crushed.add(c.id); hurt(c, null, { dmg: 75, kind: 'blunt', dism: 0.4, knock: 10, dx: ux, dz: uz, attackDir: 'up', seg: Math.random() < 0.4 ? 'head' : 'torso', forceDown: true });
          if (c.alive) c.msg('A falling tree hit you!', 'bad');
        }
      }
      if (done) { t.st = 'down'; t.ang = Math.PI / 2; { const sd = SEED_OF[t.type], ux = Math.sin(t.fallDir), uz = Math.cos(t.fallDir), ns = 1 + (Math.random() < 0.5 ? 1 : 0); if (sd) for (let i = 0; i < ns; i++) { const k = t.h * rand(0.55, 0.9); spawnItem(sd, t.x + ux * k + rand(-0.8, 0.8), 0.5, t.z + uz * k + rand(-0.8, 0.8), rand(-1, 1), rand(1, 2), rand(-1, 1)); } } { const nb = TREE_TYPES[t.type].branches; for (let k = 0; k < nb; k++) { if (!(t.br & (1 << k))) continue; S.branchPos(t, k, _p); const n = Math.random() < 0.4 ? 2 : 1; for (let i = 0; i < n; i++) spawnItem('branch', _p.x, 0.8, _p.z, rand(-1.5, 1.5), rand(1.5, 3.5), rand(-1.5, 1.5)); } t.br = 0; } ev({ k: 'tree', tr: treeOut(t) }); ev({ k: 'thud', x: r2(t.x + Math.sin(t.fallDir) * t.h * 0.6), z: r2(t.z + Math.cos(t.fallDir) * t.h * 0.6), big: 1 }); }
    }
  }

  /* ---------------- inventory, carrying, crafting ---------------- */
  /* logs are carried, never kept in bags: any that got into an inventory (old debug spawns) are set down on the ground as real logs */
  function stepBagLogs() { for (const c of W.chars.values()) { if (!c.client || !c.alive || !c.inv) continue; let moved = 0; for (let i = 0; i < c.inv.length; i++) { const s = c.inv[i]; if (!s || !(s.id === 'log' || /^log_/.test(s.id))) continue; const wd = s.id === 'log' ? 'oak' : s.id.slice(4); for (let k = 0; k < Math.min(s.n, 12); k++) { const p = frontPos(c, 0.9 + k * 0.15); spawnItem('log', p.x + rand(-0.3, 0.3), 0.4, p.z + rand(-0.3, 0.3), 0, 0, 0, undefined, true, false, S.WOODS[wd] ? wd : 'oak'); } moved += s.n; c.inv[i] = null; }
    if (moved) { c.youDirty = true; c.msg(`Logs can't go in your bags, so ${moved > 1 ? 'they were' : 'it was'} set down on the ground. Pick logs up with E to carry them.`, 'info'); } } }
  /* a quiver's places (past the first INV_SIZE while one is worn) take arrows and bolts only */
  const QN = S.QUIVER_SLOTS, quivAt = c => c.equip && c.equip.quiver ? c.inv.length - QN : Infinity;   // where the quiver's places start: they are always the last ones
  const slotOk = (c, i, id) => i < quivAt(c) || S.quiverOk(id);
  function quiverFix(c) { const q0 = quivAt(c); for (let i = q0; i < c.inv.length; i++) { const q = c.inv[i]; if (!q || S.quiverOk(q.id)) continue; const f = c.inv.findIndex((v, k) => !v && k < q0); c.inv[i] = null; if (f >= 0) c.inv[f] = q; else { const p = frontPos(c); dropObj(q, p.x, 1, p.z, 0, 1, 0); c.msg('The quiver only holds arrows and bolts. Your bags are full, so that fell at your feet.', 'info', 'quiver'); } } }
  /* a quiver comes off with its arrows inside it and its rune on it, and brings them back when it goes on */
  function quiverOff(c) { const q0 = c.inv.length - QN, inside = c.inv.slice(q0).filter(Boolean); c.inv.length = q0; const it = Object.assign({ id: c.equip.quiver, n: 1 }, (c.eqx && c.eqx.quiver) || {}, inside.length ? { inv: inside } : {}); c.equip.quiver = null; if (c.eqx) delete c.eqx.quiver; c.youDirty = true; return it; }
  function quiverOn(c, s) { setEq(c, 'quiver', s); const q0 = c.inv.length; for (let k = 0; k < QN; k++) c.inv.push(null); const over = []; (s.inv || []).forEach((q, k) => { if (k < QN && S.quiverOk(q.id)) c.inv[q0 + k] = q; else over.push(q); }); c.youDirty = true; return over; }
  function invAdd(c, id, n = 1) {
    const d = ITEMS[id]; if (!d) return n; const max = d.stack || 1;
    for (const s of c.inv) if (s && s.id === id && s.n < max && n > 0) { const k = Math.min(n, max - s.n); s.n += k; n -= k; }
    for (let i = 0; i < c.inv.length && n > 0; i++) if (!c.inv[i] && slotOk(c, i, id)) { const k = Math.min(n, max); c.inv[i] = { id, n: k }; n -= k; }
    c.youDirty = true; return n;
  }
  function invCount(c, id) { const L = S.CATS[id]; let n = 0; for (const s of c.inv) if (s && !held(s) && (s.id === id || (L && L.includes(s.id)))) n += s.n; return n; }
  /* Things that are more than their kind: a pack with things in it (s.inv), later an enchanted blade. They never stack, and they are never counted or used up as plain materials. */
  const held = s => !!(s && ((s.inv && s.inv.length) || s.en));
  const extraOf = s => { let o = null; for (const k in s) if (k !== 'id' && k !== 'n' && s[k] != null && !(k === 'inv' && !s[k].length)) (o || (o = {}))[k] = s[k]; return o; };
  const isPack = id => !!S.PACKS[id];
  /* put a whole item (with whatever it carries) into someone's inventory: plain things stack as always; the rest take a free place, a full pack never inside another pack. Returns how many did not fit. */
  function invPut(c, s) {
    if (!held(s)) return invAdd(c, s.id, s.n);
    const lim = s.inv && s.inv.length ? Math.min(INV_SIZE, c.inv.length) : c.inv.length; for (let i = 0; i < lim; i++) if (!c.inv[i] && slotOk(c, i, s.id)) { c.inv[i] = Object.assign({}, s); c.youDirty = true; return 0; }
    return s.n;
  }
  /* what is worn or held, as a whole item (with its enchantment): take it out of its slot, or put one in */
  function takeEq(c, slot) { const id = c.equip[slot]; if (!id) return null; const x = c.eqx && c.eqx[slot]; c.equip[slot] = null; if (c.eqx) delete c.eqx[slot]; return Object.assign({ id, n: 1 }, x || {}); }
  function setEq(c, slot, s) { c.equip[slot] = s.id; if (!c.eqx) c.eqx = {}; if (s.en) c.eqx[slot] = { en: s.en }; else delete c.eqx[slot]; }
  /* an item set down in the world keeps what it carries */
  function dropObj(s, x, y, z, vx, vy, vz) { const it = spawnItem(s.id, x, y, z, vx, vy, vz); const ex = extraOf(s); if (it && ex) { it.ex = ex; it.exp = W.clock + 1800; W.events = W.events.filter(e => !(e.k === 'item' && e.i.id === it.id)); ev({ k: 'item', i: itemOut(it) }); } return it; }
  /* take the worn pack off: what was in its places goes with it. A full pack found inside it is handed back separately (packs do not nest). */
  function packOff(c) {
    const id = c.equip.back; if (!isPack(id)) return null; const P = Math.max(0, Math.min(S.PACKS[id], c.inv.length - INV_SIZE - (c.equip.quiver ? QN : 0))); const inside = [], loose = []; for (let i = INV_SIZE; i < INV_SIZE + P; i++) { const q = c.inv[i]; if (!q) continue; (q.inv && q.inv.length ? loose : inside).push(q); }
    c.inv.splice(INV_SIZE, P); while (c.inv.length < INV_SIZE) c.inv.push(null); c.equip.back = null; c.youDirty = true;   // the pack's places sit between your own and the quiver's
    const en = c.eqx && c.eqx.back && c.eqx.back.en; if (c.eqx) delete c.eqx.back; if (en) recalc(c);   // a runed quiver keeps its rune when it comes off
    return { item: Object.assign({ id, n: 1, inv: inside }, en ? { en } : {}), loose };
  }
  function packOn(c, s) {
    c.equip.back = s.id; if (s.en) { if (!c.eqx) c.eqx = {}; c.eqx.back = { en: s.en }; recalc(c); } const P = S.PACKS[s.id] || 0; c.inv.splice(INV_SIZE, 0, ...new Array(P).fill(null)); const n = INV_SIZE + P; const over = [];
    for (const q of s.inv || []) { let k = -1; for (let i = INV_SIZE; i < n; i++) if (!c.inv[i]) { k = i; break; } if (k < 0) over.push(q); else c.inv[k] = q; }
    c.youDirty = true; return over;
  }
  /* find a home for things that came loose: a free place, else the ground at your feet */
  function settle(c, list) { for (const q of list) { if (!q) continue; const left = invPut(c, q); if (left) { const p = frontPos(c); dropObj(Object.assign({}, q, { n: left }), p.x, 1, p.z, 0, 1, 0); } } }
  function invTake(c, id, n) { const L = S.CATS[id]; for (let i = c.inv.length - 1; i >= 0 && n > 0; i--) { const s = c.inv[i]; if (s && !held(s) && (s.id === id || (L && L.includes(s.id)))) { const k = Math.min(n, s.n); s.n -= k; n -= k; if (!s.n) c.inv[i] = null; } } c.youDirty = true; }
  function frontPos(c, d = 0.7) { return { x: c.x + Math.sin(c.yaw) * d, z: c.z + Math.cos(c.yaw) * d }; }
  function dropCarry(c) {
    if (!c.carry) return; const p = frontPos(c, 0.5);
    if (c.carry.type === 'log') for (let i = 0, ws = logWoods(c); i < c.carry.n; i++) { const it = spawnItem('log', p.x + (i ? rand(-0.3, 0.3) : 0), 1.0 + i * 0.35, p.z + (i ? rand(-0.3, 0.3) : 0), Math.sin(c.yaw), 0.5, Math.cos(c.yaw), undefined, false, false, ws[i]); it.ry = c.yaw + Math.PI / 2; }
    else for (let i = 0; i < c.carry.n; i++) spawnItem('branch', p.x + rand(-0.3, 0.3), 1.0 + i * 0.05, p.z + rand(-0.3, 0.3), rand(-1, 1), rand(0, 1), rand(-1, 1));
    c.carry = null; c.youDirty = true;
  }
  function dropSlot(c, slot, fling) {
    const s0 = takeEq(c, slot); if (!s0) return; const p = frontPos(c, 0.4);
    if (fling && c.kind === 'player' && c.alive) { const i = c.inv.indexOf(null); if (i >= 0) { c.inv[i] = s0; c.youDirty = true; recalc(c); lookChanged(c); c.msg(`Your ${(ITEMS[s0.id] || {}).name || 'weapon'} falls from your hand; you catch it into your bags.`, 'info'); return; } }   // a player who loses a hand keeps the weapon if there is room for it
    const it = dropObj(s0, p.x, 1.1, p.z, rand(-1.5, 1.5), fling ? 2.5 : 1, rand(-1.5, 1.5)); it.single = true; recalc(c);
    lookChanged(c);
  }
  const hasHoe = c => c.equip.main === 'hoe' || invCount(c, 'hoe') > 0;
  const hasKnife = c => S.isKnife(c.equip.main) || c.inv.some(s => s && S.isKnife(s.id));
  function doorOf(st) { const L = st.boxes && st.boxes.filter(b => b.door); if (!L || !L.length) return null; if (L.length === 1) return L[0]; return { x0: Math.min(...L.map(b => b.x0)), x1: Math.max(...L.map(b => b.x1)), z0: Math.min(...L.map(b => b.z0)), z1: Math.max(...L.map(b => b.z1)) }; }
  /* a shove: standing or swimming beside a boat of your own side that nobody is steering, the kick key pushes it a step away from you (off the sand, clear of
     the dock), whether or not it needs repairs. E is kept for patching the hull. */
  function shoveBoat(c) {
    if (c.deck || c.mount || (c.shoveT || 0) > W.clock) return false;
    for (const b of charsNear(c.x, c.z, 16)) { if (!isBoat(b) || !b.alive || b.rider || (b.owner && !sameSide(b.owner, c.name))) continue; const dist = isGalleon(b) ? hullDist(b, c.x, c.z) : Math.hypot(b.x - c.x, b.z - c.z) - b.rad; if (dist > 1.3) continue;
      let dx = b.x - c.x, dz = b.z - c.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const step = 1.2, nx = b.x + dx * step, nz = b.z + dz * step; c.shoveT = W.clock + 0.7;
      if (hullClear(b, nx, nz) || S.waterDepth(nx, nz) > S.waterDepth(b.x, b.z) + 0.02) { b.x = nx; b.z = nz; b.vx = b.vz = 0; if (b.ride) b.ride.spd = 0; c.spend(6); ev({ k: 'thud', x: r2(b.x), z: r2(b.z) }); c.msg('You shove the boat.', 'info', 'shove'); } else c.msg('It will not budge that way. Push from the other side.', 'info', 'shove'); return true; }
    return false;
  }
  function useTargets(c) {
    const L = [];
    for (const it of W.items.values()) { const d = Math.hypot(it.x - c.x, it.z - c.z); if (d < 1.9 && it.y - c.y < 1.3) L.push({ k: 'item', o: it, d }); }
    const pl = nearestPlant(c, 1.6); if (pl) L.push({ k: 'plant', o: pl, d: Math.hypot(pl.x - c.x, pl.z - c.z) });
    for (const p of portals.values()) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < 1.8) L.push({ k: 'portal', o: p, d: d - 0.3 }); }
    { const sh = nearStruct(c, 2.4, s2 => s2.built && s2.type === 'mine_shaft'); if (sh) L.push({ k: 'shaft', o: sh, d: Math.max(0, Math.hypot(sh.x - c.x, sh.z - c.z) - sh.r) }); }
    for (const f of fishes.values()) if (f.st === 2) { const d = Math.hypot(f.x - c.x, f.z - c.z); if (d < 1.5 && Math.abs(f.y - c.y) < 1.2) L.push({ k: 'fish', o: f, d: d - 0.4 }); }
    const site = nearStruct(c, 1.8, s => !s.built); if (site) L.push({ k: 'site', o: site, d: Math.max(0, Math.hypot(site.x - c.x, site.z - c.z) - site.r) + 0.2 });
    for (const st of W.structs.values()) {
      if (st.ship && !(c.deck && c.deck.lvl === st.lvl && (W.chars.get(c.deck.id) || {}).key === st.ship)) continue;
      if (st.built && st.type === 'dock' && (st.lv || 1) < 3 && st.owner && sameSide(st.owner, c.name) && c.y > S.DOCK.top - 0.3) { const L0 = S.DOCK.lens[(st.lv || 1) - 1], ex = st.x + Math.sin(st.rot) * (L0 - S.DOCK.len / 2 - 0.8), ez = st.z + Math.cos(st.rot) * (L0 - S.DOCK.len / 2 - 0.8), d = Math.hypot(ex - c.x, ez - c.z); if (d < 1.6) L.push({ k: 'dockup', o: st, d: d + 0.4 }); }
      if (!st.built) continue; { const rr = 3 + (st.r > 2 ? st.r : 0); if (Math.abs(st.x - c.x) > rr || Math.abs(st.z - c.z) > rr) continue; }
      const dr = doorOf(st); if (dr) { const d = Math.hypot(c.x - clamp(c.x, dr.x0, dr.x1), c.z - clamp(c.z, dr.z0, dr.z1)); if (d < 1.5) L.push({ k: 'door', o: st, d: d - 0.1 }); }
      if (st.type === 'wagon' && c.carry && c.carry.type === 'log' && Math.hypot(st.x - c.x, st.z - c.z) - st.r < 1.5) { L.push({ k: 'pallet', o: st, d: -1 }); L.push({ k: 'wlog', o: st, d: -1 }); }   // walk up to a wagon with logs in your arms and E loads them
      if (st.type === 'log_pallet' && c.carry && c.carry.type === 'log' && Math.hypot(st.x - c.x, st.z - c.z) - st.r < 1.3) L.push({ k: 'pallet', o: st, d: Math.hypot(st.x - c.x, st.z - c.z) - st.r });
      if (Math.hypot(st.x - c.x, st.z - c.z) - st.r < 1.4) { const dd = Math.hypot(st.x - c.x, st.z - c.z) - st.r; if ((st.done || []).some(q => q.owner === c.name)) L.push({ k: 'collect', o: st, d: dd - 0.2 }); else if (st.type === 'sawhorse' && !(st.orders && st.orders.length) && c.carry && c.carry.type === 'log') L.push({ k: 'saw_load', o: st, d: dd - 0.15 }); else if (st.orders && st.orders.length) L.push({ k: 'work', o: st, d: dd - 0.1 }); }
      if ((st.type === 'town_banner' || st.type === 'guildstone') && Math.hypot(st.x - c.x, st.z - c.z) - st.r < 1.3) L.push({ k: st.type, o: st, d: Math.hypot(st.x - c.x, st.z - c.z) - st.r + 0.1 });
      if ((st.type === 'waystone' || (st.type === 'guildstone' && st.built && !st.ship)) && Math.hypot(st.x - c.x, st.z - c.z) - st.r < 1.5) L.push({ k: 'way', o: st, d: Math.hypot(st.x - c.x, st.z - c.z) - st.r - 1.2 });
      if (st.type === 'farm_plot') { const d = Math.hypot(c.x - clamp(c.x, st.x - 0.6, st.x + 0.6), c.z - clamp(c.z, st.z - 0.6, st.z + 0.6)) + Math.hypot(st.x - c.x, st.z - c.z) * 0.05; if (d < 0.9) L.push({ k: 'plot', o: st, d: d + 0.3 }); }
      if (st.type === 'settle_sign' && Math.hypot(st.x - c.x, st.z - c.z) < 1.3) L.push({ k: 'sign', o: st, d: Math.hypot(st.x - c.x, st.z - c.z) - 0.1 });
      if (BUILDS[st.type].shape === 'window' && Math.hypot(st.x - c.x, st.z - c.z) < 1.3) L.push({ k: 'window', o: st, d: Math.hypot(st.x - c.x, st.z - c.z) + 0.1 });
      if (S.LIGHTS[st.type] && Math.hypot(st.x - c.x, st.z - c.z) - st.r < 1.2) L.push({ k: 'light', o: st, d: Math.hypot(st.x - c.x, st.z - c.z) - st.r + 0.05 });
      if (st.type === 'bed') { let d = 1e9; for (const b of (st.ship ? S.pieceBoxes('bed', st.x, st.z, st.rot, st.y) : st.boxes.slice(0, 1))) d = Math.min(d, Math.hypot(c.x - clamp(c.x, b.x0, b.x1), c.z - clamp(c.z, b.z0, b.z1))); if (d < 1.1) L.push({ k: 'bed', o: st, d }); }
    }
    for (const a of W.chars.values()) { if (!a.alive || a.state !== 'active' || a === c) continue; const d = Math.hypot(a.x - c.x, a.z - c.z) - 0.3; if (d >= 1.4) continue; if (a.companion === c.name) L.push({ k: 'companion', o: a, d: d + 0.2 }); else if (a.ai instanceof TownCivAI && a.ai.role.job === 'trader' && !a.ai.inside) L.push({ k: 'jeweler', o: a, d: d + 0.2 }); else if (a.vendor && !(a.ai && a.ai.inside)) L.push({ k: 'vendor', o: a, d: d + 0.2 }); }
    { const ld = ladderTop(c); if (ld) L.push({ k: 'ladder', o: ld, d: ld.d }); }
    if (!c.wagon) { const w = wagonAt(c.x, c.z, 1.1); if (w) { const p = w.puller && W.chars.get(w.puller); if (!p || p.sp) { const [tx, tz] = tongueOf(w); L.push({ k: 'wagon', o: w, d: Math.hypot(tx - c.x, tz - c.z) - 0.3 }); } } }
    for (const a of W.chars.values()) { if (!a.settle || !a.alive || a.state !== 'active' || a.sleep) continue; const d = Math.hypot(a.x - c.x, a.z - c.z) - 0.3; if (d < 1.4) L.push({ k: 'settler', o: a, d: d + 0.2 }); }
    for (const a of W.chars.values()) { if (!a.sp || !a.alive || a.state !== 'active') continue; if (isBoat(a) && (c.deck || c.mount || c.climb)) continue; if (isGalleon(a)) { if (Math.abs(a.x - c.x) < 16 && Math.abs(a.z - c.z) < 16 && c.y < S.WL + 1.2) { const d = ladderNear(a, c.x, c.z)[0]; if (d < 2.0) L.push({ k: 'animal', o: a, d: d * 0.5 + 0.15 }); } continue; } const d = isBoat(a) ? (() => { const [lx, lz] = toLocal(a, c.x, c.z), hz = S.BOATS[a.sp].len / 2; return Math.hypot(Math.max(0, Math.abs(lx) - S.boatHalf(a.sp, clamp(lz, -hz, hz))), Math.max(0, Math.abs(lz) - hz)); })() : Math.hypot(a.x - c.x, a.z - c.z) - a.rad; if (d < (isBoat(a) ? 1.3 : 1.7)) L.push({ k: 'animal', o: a, d: d + 0.15 }); }
    if (c.deck) deckTargets(c, L);
    if (critters.size && !c.mount) { let bq = null, bd = 2.3; for (const q of critters.values()) if (q.k === 'firefly') { const d = Math.hypot(q.x - c.x, q.z - c.z); if (d < bd && Math.abs(q.y - c.y - 1) < 1.8) { bd = d; bq = q; } } if (bq) L.push({ k: 'firefly', o: bq, d: bd * 0.5 }); }
    if (!c.swim && !c.mount && !c.deck && S.sandAt(c.x, c.z)) L.push({ k: 'sand', o: null, d: 1.8 });
    if (!c.swim && !c.mount && invCount(c, 'bucket') > 0 && (S.waterDepth(c.x, c.z) > 0.05 || S.waterDepth(c.x + Math.sin(c.yaw) * 0.8, c.z + Math.cos(c.yaw) * 0.8) > 0.1)) L.push({ k: 'fill', o: null, d: 1.7 });
    if (!c.swim && !c.mount && (S.clayAt(c.x, c.z) || S.clayAt(c.x + Math.sin(c.yaw) * 0.7, c.z + Math.cos(c.yaw) * 0.7))) L.push({ k: 'clay', o: null, d: 1.75 });
    L.sort((p, q) => p.d - q.d); return L;
  }
  const GATHER_K = new Set(['item', 'plant', 'clay', 'fill', 'plot', 'firefly', 'sand', 'way', 'wlog']);
  function useAction(c, cls) {
    if (c.swallowedBy) return;
    if (cls === 'use' && CARS && CARS.use(c)) return;
    if (cls === 'gather' && !c.mount && c.state === 'active' && (!c.deck || !useTargets(c).some(T => T.k === 'item' || T.k === 'fish'))) {   // patch a damaged boat of yours with a plank
      for (const b of charsNear(c.x, c.z, 12)) { if (!isBoat(b) || !b.alive || b.hp >= b.maxHp || (isGalleon(b) ? hullDist(b, c.x, c.z) > 1.8 && !(c.deck && c.deck.id === b.id) : Math.hypot(b.x - c.x, b.z - c.z) > b.rad + 1.8) || (b.owner && !sameSide(b.owner, c.name))) continue;
        if (invCount(c, 'plank') < 1) { c.msg('You need a plank to patch the hull.', 'info', 'boat'); return; } invTake(c, 'plank', 1); c.youDirty = true; b.hp = Math.min(b.maxHp, b.hp + 45); ev({ k: 'thud', x: r2(b.x), z: r2(b.z) }); c.msg(`Hull patched: ${Math.round(b.hp / b.maxHp * 100)}%.`, 'good', 'boat'); return; } }
    if (c.mount) {
      if (cls === 'gather') return; const h = W.chars.get(c.mount);
      if (h && !h.wagon) { const w = wagonAt(h.x - Math.sin(h.yaw) * WG.horseBack, h.z - Math.cos(h.yaw) * WG.horseBack, 1.6); if (w && !w.puller) { hitch(w, h); return c.msg('Wagon hitched. Ride on to haul it. On foot, F at its tongue unhitches it.', 'good'); } }
      dismount(c); return;
    }
    if (cls !== 'gather' && c.wagon) { const w = W.structs.get(c.wagon); if (w) unhitch(w); else c.wagon = 0; c.youDirty = true; return c.msg('You let go of the wagon.', 'info'); }
    if (c.sleep) { wake(c); return; }
    if (c.state !== 'active') return;
    if (cls !== 'gather' && douse(c)) return;
    const L = useTargets(c).filter(T => T.k === 'fish' || (cls === 'gather' ? GATHER_K.has(T.k) : !GATHER_K.has(T.k))); const T = L[0]; if (!T) return;
    if (T.k === 'fish') return grabFish(c, T.o);
    if (T.k === 'plant') return harvest(c, T.o);
    if (T.k === 'site') return deposit(c, T.o);
    if (T.k === 'door') { const st = T.o; if (st.owner && !st.town && !sameSide(st.owner, c.name)) return c.msg(`${st.owner}'s ${BUILDS[st.type].pal || BUILDS[st.type].shape === 'gate' ? 'gate' : 'door'} is barred. Only they, their party and their guild can open it; anyone else has to break it down.`, 'info', 'lock'); st.open = !st.open; ev({ k: 'struct', s: structOut(st) }); ev({ k: 'door', id: st.id, open: st.open ? 1 : 0 }); return; }
    if (T.k === 'bed') return sleepIn(c, T.o);
    if (T.k === 'sign') return signUse(c, T.o);
    if (T.k === 'window') { const st = T.o; if (st.owner && !st.town && !sameSide(st.owner, c.name)) return c.msg(`${st.owner}'s shutters are latched. Only they, their party and their guild can work them.`, 'info', 'door'); st.shut = !st.shut; ev({ k: 'struct', s: structOut(st) }); return; }
    if (T.k === 'light') { const st = T.o; if (st.owner && !sameSide(st.owner, c.name) && !st.town) return c.msg(`That is ${st.owner}'s.`, 'info', 'light'); st.off = !st.off; ev({ k: 'struct', s: structOut(st) }); return; }
    if (T.k === 'ladder') return climbDown(c, T.o);
    if (T.k === 'dockup') return dockUpgrade(c, T.o);
    if (T.k === 'wagon') { const w = T.o; if (w.puller) { unhitch(w); return c.msg('Wagon unhitched.', 'info'); } if (c.carry) return c.msg('Put down what you are carrying first.', 'info'); hitch(w, c); return c.msg('You take the wagon by its tongue. Press F to let go.', 'info'); }
    if (T.k === 'animal') return animalUse(c, T.o);
    if (T.k === 'helm' || T.k === 'hatch' || T.k === 'rail') return deckUse(c, T);
    if (T.k === 'clay') return digClay(c);
    if (T.k === 'sand') return digSand(c);
    if (T.k === 'firefly') return critCatch(c, T.o);
    if (T.k === 'fill') { const i = c.inv.findIndex(s => s && s.id === 'bucket'); if (i < 0) return; c.inv[i] = { id: 'bucket_water', n: 1 }; c.youDirty = true; ev({ k: 'splash', x: r2(c.x + Math.sin(c.yaw) * 0.7), z: r2(c.z + Math.cos(c.yaw) * 0.7) }); return c.msg('Filled the bucket.', 'good'); }
    if (T.k === 'plot') return plotUse(c, T.o);
    if (T.k === 'town_banner') return bannerInfo(c, T.o);
    if (T.k === 'guildstone') return guildPanel(c, T.o);
    if (T.k === 'way') return wayUse(c, T.o);
    if (T.k === 'portal') return usePortal(c, T.o);
    if (T.k === 'shaft') return mineEnter(c, T.o);
    if (T.k === 'pallet' || T.k === 'wlog') { const n0 = c.carry ? c.carry.n : 0; storeOp(c, { id: T.o.id, op: 'put', item: 'log' }); const n1 = c.carry ? c.carry.n : 0; if (T.o.type === 'wagon' && n0 > n1) c.msg(`You load ${n0 - n1} log${n0 - n1 === 1 ? '' : 's'} into the wagon.`, 'info', 'wload'); return; }
    if (T.k === 'collect') return takeDone(c, T.o);
    if (T.k === 'work') return startWork(c, T.o);
    if (T.k === 'saw_load') { if (!mayUse(c, T.o)) return c.msg('That is not yours to use.', 'info'); const r = RECIPES.find(x => x.id === 'plank'); T.o.log = logTop(c); placeOrder(c, r, S.workOf(r)); return startWork(c, T.o); }
    if (T.k === 'settler') return settlerUse(c, T.o);
    if (T.k === 'jeweler') return shopOpen(c, T.o);
    if (T.k === 'vendor' && T.o.vendor === 'alchemist') { c.shopId = T.o.id; return send(c.client, alchOut(c, T.o)); }
    if (T.k === 'vendor') { c.shopId = T.o.id; return send(c.client, vendorOut(c, T.o)); }
    if (T.k === 'companion') { const ai = T.o.ai; ai.stay = !ai.stay; return c.msg(ai.stay ? `${T.o.name} will wait here.` : `${T.o.name} follows you.`, 'info'); }
    const it = T.o;
    if (it.type.startsWith('carcass_')) {
      const sp = it.type.slice(8), SP = SPECIES[sp];
      if (SP && hasKnife(c)) { const L2 = []; for (const [id, n] of SP.butcher) { const r = invAdd(c, id, n); if (r) { const p = frontPos(c); for (let i = 0; i < r; i++) spawnItem(id, p.x, 0.6, p.z, rand(-1, 1), 2, rand(-1, 1)); } L2.push(`${n} ${ITEMS[id].name}`); } removeItem(it); ev({ k: 'butcher', id: c.id, x: r2(it.x), z: r2(it.z) }); c.msg('Butchered: ' + L2.join(', ') + '.', 'good'); return; }
      if (ITEMS[it.type].heavy) return c.msg(`You need a knife (stone knife or dagger) to butcher the ${SP.name.toLowerCase()}.`, 'info', 'knife');
    }
    if (it.type === 'log') { if (grabLog(c, it.wood)) removeItem(it); return; }
    return takeItem(c, it, 'all');
  }
  const LOG_MAX = 2;
  /* carried logs can be of different woods: woods lists them bottom to top, and wood is always the top one (the next to come off) */
  function logWoods(c) { const k = c.carry; if (!k.woods) k.woods = Array(k.n).fill(k.wood || 'oak'); while (k.woods.length > k.n) k.woods.pop(); while (k.woods.length < k.n) k.woods.push(k.wood || 'oak'); if (k.woods.length) k.wood = k.woods[k.woods.length - 1]; return k.woods; }
  function logAdd(c, wood) { const ws = c.carry && c.carry.type === 'log' ? logWoods(c).slice() : []; ws.push(wood || 'oak'); c.carry = { type: 'log', n: ws.length, wood: ws[ws.length - 1], woods: ws }; }
  const logTop = c => c.carry && c.carry.type === 'log' ? (logWoods(c), c.carry.wood || 'oak') : 'oak';
  function grabLog(c, wood) { wood = wood || 'oak'; if (c.carry && !(c.carry.type === 'log' && c.carry.n < LOG_MAX)) { c.msg(c.carry.type === 'log' ? `You can carry ${LOG_MAX} logs at most.` : 'Drop what you are carrying first (G).', 'info', 'full'); return false; } logAdd(c, wood); c.c.st = 'idle'; c.youDirty = true; return true; }
  function takeItem(c, it, idx) {
    if (it.wreck && c.y - it.y > 1.5) return c.msg('The wreck lies on the sea bed below you. Dive down to it (hold Ctrl; Space swims up).', 'info', 'wreck');
    if (it.type === 'branch') { if (invAdd(c, 'branch', 1)) return c.msg('Inventory full.', 'info', 'full'); removeItem(it); c.youDirty = true; return; }
    if (it.type === 'log') { if (grabLog(c, it.wood)) removeItem(it); return; }
    if (it.type === 'bag' && idx !== 'all') {
      const s = it.inv[idx]; if (!s) return; if (it.owner && it.owner !== c.name && !it.ownerFlagged && !sameSide(it.owner, c.name)) flag(c, 'looted someone else\'s bag'); delete s.was;
      const r = invPut(c, s); if (r === s.n) return c.msg('Inventory full.', 'info', 'full'); if (r) s.n = r; else it.inv.splice(idx, 1);
      c.youDirty = true; if (!it.inv.length) removeItem(it); else ev({ k: 'item', i: itemOut(it) }); return;
    }
    if (it.type === 'bag') {
      if (it.owner && it.owner !== c.name && !it.ownerFlagged && !sameSide(it.owner, c.name)) flag(c, 'looted someone else\'s bag');
      const left = [], own = it.owner === c.name; let put = 0;
      // your own bag: the pack goes on first (so there is room for the rest), then everything you were wearing and holding goes back where it was; the rest into your bags
      const L = it.inv.slice().sort((a, b) => (isPack(b.id) ? 1 : 0) - (isPack(a.id) ? 1 : 0));
      for (const s0 of L) { const s = Object.assign({}, s0), was = s.was, d = ITEMS[s.id]; delete s.was;
        if (own && d && d.slot && s.n === 1) {
          if (isPack(s.id)) { if (!c.equip.back || !isPack(c.equip.back)) { const cape = c.equip.back ? takeEq(c, 'back') : null; settle(c, packOn(c, s)); fitInv(c); if (cape) settle(c, [cape]); put++; continue; } }
          else { const slot = was && c.equip[was] === null && (was === d.slot || was.replace(/2$/, '') === d.slot) ? was : c.equip[d.slot] === null ? d.slot : null; if (slot && !(slot === 'off' && c.equip.main && WEAPONS[c.equip.main] && WEAPONS[c.equip.main].twoH)) { setEq(c, slot, s); put++; continue; } } }
        const r = invPut(c, s); if (r) left.push(Object.assign({}, s0, { n: r })); }
      if (put) { c.c.st = 'idle'; recalc(c); lookChanged(c); c.youDirty = true; }
      it.inv = left; c.msg(left.length ? 'Your inventory is full; some items stayed in the bag.' : `Looted ${it.ownerName || 'a'}'s bag.`, left.length ? 'info' : 'good');
      if (!left.length) removeItem(it); else ev({ k: 'item', i: itemOut(it) }); return;
    }
    if (ITEMS[it.type]) {
      if (it.ex) { if (isPack(it.type) && !c.equip.back) { removeItem(it); settle(c, packOn(c, Object.assign({ id: it.type, n: 1 }, it.ex))); lookChanged(c); return c.msg(`You shoulder the ${ITEMS[it.type].name.toLowerCase()} and everything in it.`, 'good'); }
        if (invPut(c, Object.assign({ id: it.type, n: 1 }, it.ex)) > 0) return c.msg(it.ex.inv ? 'No free place in your main inventory for a full pack.' : 'Inventory full.', 'info', 'full'); removeItem(it); return c.msg('Picked up ' + ITEMS[it.type].name + (it.ex.inv ? ' and everything in it' : ''), 'good'); }
      if (invAdd(c, it.type, 1) > 0) return c.msg('Inventory full.', 'info', 'full');
      removeItem(it);
      if (!c.equip.main && ITEMS[it.type].slot === 'main') { const i = c.inv.findIndex(s => s && s.id === it.type); if (i >= 0) equipFrom(c, i); }
      else if (it.type !== 'stone') c.msg('Picked up ' + ITEMS[it.type].name, 'good');
    }
  }
  /* who a bed belongs to now: a player who sleeps there, or a settler */
  function bedHolder(st) { for (const [n, id] of Object.entries(W.beds)) if (id === st.id) return n; for (const b of banners()) for (const r of b.settlers || []) if (r.bed === st.id) return r.name; return st.assigned || ''; }
  /* the builder of a bed can hand it to themselves, a player nearby or in their party, one of their settlers, or nobody */
  function bedOp(c, m) {
    const st = W.structs.get(m.id); if (!c || !st || st.type !== 'bed' || !st.built) return; if (st.owner && st.owner !== c.name) return c.msg('Only the person who built this bed can reassign it.', 'info');
    if (Math.hypot(st.x - c.x, st.z - c.z) > 4) return c.msg('Stand next to the bed.', 'info');
    const mine = banners().filter(b => b.owner === c.name && inSettle(b, st.x, st.z));
    if (m.op === 'list') {
      const opts = [{ k: 'p', n: c.name, lbl: 'Me' }], seen = new Set([c.name]); const pt = partyOf(c.name);
      for (const o of W.chars.values()) if (o.kind === 'player' && o.client && !seen.has(o.name) && (Math.hypot(o.x - c.x, o.z - c.z) < 30 || (pt && pt.members.has(o.name)))) { seen.add(o.name); opts.push({ k: 'p', n: o.name, lbl: o.name }); }
      for (const b of mine) for (const r of b.settlers || []) opts.push({ k: 's', n: r.name, lbl: `${r.name} (settler, ${r.job})` });
      opts.push({ k: 'x', n: '', lbl: 'Nobody (free for a new settler)' });
      return send(c.client, { t: 'bedopts', id: st.id, cur: bedHolder(st), opts });
    }
    if (m.op !== 'set') return; const was = bedHolder(st);
    const unclaimPlayers = keep => { for (const [n, id] of Object.entries(W.beds)) if (id === st.id && n !== keep) { delete W.beds[n]; const o = settlerOnline(n); if (o) o.msg(`${c.name} gave your bed to someone else. You will wake up elsewhere after dying.`, 'bad'); } };
    const moveSettlers = keepName => { for (const b of banners()) for (const r of b.settlers || []) if (r.bed === st.id && r.name !== keepName) { const cl = claimedBeds(); cl.delete(st.id); const nb = [...W.structs.values()].find(s => s.type === 'bed' && s.built && s.id !== st.id && inSettle(b, s.x, s.z) && !cl.has(s.id)); if (nb) { r.bed = nb.id; c.msg(`${r.name} moved to another bed.`, 'info'); } else { r.bed = 0; c.msg(`${r.name} has no bed now and will leave.`, 'bad'); } } };
    if (m.k === 'p') { const n = String(m.n || ''); if (n !== c.name && ![...W.chars.values()].some(o => o.kind === 'player' && o.name === n)) return; unclaimPlayers(n); moveSettlers(null); st.assigned = n === c.name ? null : n; W.beds[n] = st.id; const o = settlerOnline(n); if (o && o !== c) o.msg(`${c.name} gave you a bed. You will wake up there after dying.`, 'good'); c.msg(n === c.name ? 'The bed is yours again.' : `The bed now belongs to ${n}.`, 'good'); }
    else if (m.k === 's') { const b = mine.find(q => (q.settlers || []).some(r => r.name === m.n)); if (!b) return; const r = b.settlers.find(q => q.name === m.n); unclaimPlayers(null); moveSettlers(r.name); st.assigned = null; r.bed = st.id; c.msg(`${r.name} now sleeps in this bed.`, 'good'); }
    else if (m.k === 'x') { unclaimPlayers(null); moveSettlers(null); st.assigned = null; c.msg(was ? `${was} no longer has this bed.` : 'The bed is free.', 'info'); }
    else return;
    ev({ k: 'struct', s: structOut(st) });
  }
  function sleepIn(c, st) {
    if (c.carry) return c.msg('Put down what you are carrying first.', 'info');
    for (const o of W.chars.values()) if (o.sleep && o.sleep.bed === st.id) return c.msg('Someone is already sleeping there.', 'info');
    c.sleep = { bed: st.id }; if (st.ship) { const sh = shipByKey(st.ship); if (sh) { c.deck = { id: sh.id, lvl: st.lvl, lx: st.lx, lz: st.lz }; placeOnDeck(c, sh); } } else { c.x = st.x; c.z = st.z; c.y = c.gy = (st.y || 0) + 0.5; } c.vx = c.vz = 0; c.yaw = c.faceYaw = st.rot; c.c.st = 'idle'; c.armed = false; c.band = null;
    if (st.assigned ? st.assigned === c.name : (!st.owner || st.owner === c.name)) { W.beds[c.name] = st.id; ev({ k: 'struct', s: structOut(st) }); c.msg('You lie down. This bed is now where you wake up after dying. Press F or move to get up.', 'good', 'bed'); }
    else c.msg(`You lie down in ${bedHolder(st) || st.owner}'s bed. Press F or move to get up.`, 'info', 'bed');
    ev({ k: 'sleep', id: c.id, on: 1 });
  }
  function wake(c) {
    if (!c.sleep) return; const st = W.structs.get(c.sleep.bed); c.sleep = null;
    const sh = st && st.ship && shipByKey(st.ship);
    if (sh && c.deck) { const sp = S.boatDeckSpot(sh.sp, st.lvl || 0, st.lx, st.lz, sh.furn || shipExtras(sh)); if (sp) { c.deck.lx = sp[0]; c.deck.lz = sp[1]; c.deck.wx = undefined; placeOnDeck(c, sh); } }   // aboard: the nearest clear boards to the bunk
    else if (st) { c.x = st.x; c.z = st.z; c.y = c.gy = (st.y || 0) + BUILDS.bed.h; c.vy = 0; c.onGround = true; }   // you get up standing on the bed, so you are never put through a wall
    else c.y = S.terrainH(c.x, c.z);
    ev({ k: 'sleep', id: c.id, on: 0 }); ev({ k: 'tp', id: c.id });
  }
  /* ---------- boats: characters that float, steered from the first seat like a horse; other seats carry passengers ---------- */
  function spawnBoat(type, x, z, yaw, owner, key) {
    const B = S.BOATS[type]; if (!B) return null; const c = new Char({ kind: 'boat', name: B.name, team: 'boat', x, z, hp: B.hp, yaw });
    c.sp = type; c.rad = B.r; c.owner = owner || null; c.armed = false; c.y = c.gy = S.WL; c.faceYaw = yaw; c.seats = []; c.sail = 0; c.key = key || ('ship' + newId() + Math.random().toString(36).slice(2, 7)); addChar(c); return c;
  }
  function launchBoat(st, c) { W.structs.delete(st.id); gridRemovePt(st); ev({ k: 'sgone', id: st.id }); const b = spawnBoat(st.type, st.x, st.z, st.rot || 0, st.owner || (c && c.name)); if (b) shipFurniture(b); ev({ k: 'splash', x: r2(st.x), z: r2(st.z), big: 1 }); if (c) { gainXp(c, XPL.act.build * 2, 'build'); c.msg(`Your ${BUILDS[st.type].name.toLowerCase()} is in the water! ${st.type === 'galleon' ? 'Climb one of the ladders amidships (F), or jump across from a ship dock.' : 'Press F beside it to climb in, or drop into it from a dock.'}`, 'good'); } return b; }
  const isBoat = c => !!(c && c.sp && SPECIES[c.sp] && SPECIES[c.sp].boat);
  /* a small boat: climb in over the side nearest you */
  function boardBoat(c, b) {
    const B = S.BOATS[b.sp]; if (b.owner && !sameSide(b.owner, c.name)) return c.msg(`That is ${b.owner}'s ${B.name.toLowerCase()}.`, 'info', 'boat');
    if (c.carry || c.state !== 'active' || b.state !== 'active' || c.climb) return c.msg(c.carry ? 'Put down what you are carrying first.' : 'You can\'t get aboard right now.', 'info');
    const [lx, lz] = toLocal(b, c.x, c.z), spot = S.boatDeckSpot(b.sp, 0, lx * 0.4, lz, b.furn); if (!spot) return c.msg(`There is no room in the ${B.name.toLowerCase()}.`, 'info', 'boat');
    const sd = Math.sign(lx) || 1; climbAboard(c, b, spot[0], spot[1], sd * S.boatHalf(b.sp, spot[1]), spot[1]);
    c.msg(`You climb into the ${B.name.toLowerCase()}. F at the ${b.sp === 'rowboat' ? 'oars' : 'helm'} (the stern) takes it; Space hops out.`, 'info', 'boat');
  }
  function seatPos(b, i) { const B = S.BOATS[b.sp], o = B.seats[i] || [0, 0], s = Math.sin(b.yaw), c = Math.cos(b.yaw); return [b.x + o[0] * c + o[1] * s, b.z - o[0] * s + o[1] * c]; }
  function animalUse(c, a) {
    const SP = SPECIES[a.sp], nm = SP.name.toLowerCase();
    if (SP.boat) return isGalleon(a) ? galleonBoard(c, a) : boardBoat(c, a);
    if (a.owner) {
      if (a.owner !== c.name) return c.msg(`That is ${a.owner}'s ${nm}.`, 'info', 'pet');
      if (SP.mount && grown(a)) return mountHorse(c, a);
      if (c.client) send(c.client, petOut(a, 1)); return;
    }
    if (!SP.tame) return c.msg(`You can't tame a ${nm}.`, 'info', 'tame');
    const food = SP.tame.food.find(f => invCount(c, f) > 0);
    if (!food) return c.msg(`${SP.name}s can be tamed with ${SP.tame.food.map(f => ITEMS[f].name.toLowerCase()).join(' or ')}. Approach crouched so it doesn't run.`, 'info', 'tame');
    invTake(c, food, 1); c.youDirty = true; a.ai.calmT = 20; a.ai.calmBy = c.name; if (a.ai.target) { a.ai.target = null; a.ai.mode = 'idle'; a.ai.t = 2; a.ai.gaveUp = W.clock; }
    a.tame = a.tame || {}; const n = a.tame[c.name] = (a.tame[c.name] || 0) + 1; ev({ k: 'feed', id: a.id, by: c.id });
    if (n >= SP.tame.n) {
      a.owner = c.name; a.team = 'pet'; a.ai.mode = 'idle'; a.ai.follow = true; a.ai.target = null; a.ai.gaveUp = W.clock; petOf(a); for (const o of W.chars.values()) if (o.ai && o.ai.target === a && o.sp === a.sp) o.ai.target = null; lookChanged(a);
      gainXp(c, XPL.act.tame, 'tame'); c.msg(`You tamed the ${nm}!${SP.mount ? ' Press F next to it to ride, and open the pet menu for orders, armour and bags.' : ' Press F next to it for orders, armour and bags.'}`, 'good'); ev({ k: 'tamed', id: a.id, by: c.id });
    } else c.msg(`The ${nm} eats the ${ITEMS[food].name.toLowerCase()} (${n}/${SP.tame.n}).`, 'info', 'tame');
  }
  function mountHorse(c, h) {
    if (!grown(h)) return c.msg('It is too young to ride.', 'info');
    if (c.race === 'centaur') return c.msg('Centaurs don\'t ride.', 'info');
    if (h.ai) { h.ai.target = null; h.ai.mode = 'idle'; }
    if (h.rider || c.carry || c.state !== 'active' || h.state !== 'active') return c.msg(c.carry ? 'Put down what you are carrying first.' : 'You can\'t get on right now.', 'info');
    c.mount = h.id; h.rider = c.id; h.ride = { yaw: h.yaw, spd: 0 }; c.x = h.x; c.z = h.z; c.vx = c.vz = 0; c.c.st = 'idle'; c.crouch = false; c.band = null; c.roll = null; c.climb = null;
    ev({ k: 'mount', id: c.id, h: h.id, yaw: r2(h.yaw) }); c.msg('Riding. WASD to steer, Shift to gallop, F to get off.', 'info', 'ride');
  }
  /* ---------------- wagons: pulled by hand at the tongue, or hitched behind a horse ---------------- */
  const HAUL = new Map(), WG = S.WAGON;
  const tongueOf = st => [st.x + Math.sin(st.rot || 0) * WG.tongue, st.z + Math.cos(st.rot || 0) * WG.tongue];
  function wagonAt(x, z, rad) { let best = null, bd = rad; for (const st of W.structs.values()) { if (st.type !== 'wagon' || !st.built) continue; const [tx, tz] = tongueOf(st), d = Math.hypot(tx - x, tz - z); if (d < bd) { bd = d; best = st; } } return best; }
  function hitch(st, a) { if (st.puller) unhitch(st); st.puller = a.id; a.wagon = st.id; a.youDirty = true; HAUL.set(st.id, a.id); const r = a.rider && W.chars.get(a.rider); if (r) r.youDirty = true; ev({ k: 'struct', s: structOut(st) }); }
  function unhitch(st) {
    const a = W.chars.get(st.puller); if (a && a.wagon === st.id) { a.wagon = 0; a.youDirty = true; const r = a.rider && W.chars.get(a.rider); if (r) r.youDirty = true; }
    st.puller = 0; HAUL.delete(st.id); ev({ k: 'wmove', id: st.id, x: +st.x.toFixed(3), z: +st.z.toFixed(3), y: +(st.y || 0).toFixed(3), rot: +(st.rot || 0).toFixed(3) }); ev({ k: 'struct', s: structOut(st) });
  }
  function stepWagons() {
    for (const [id, aid] of HAUL) {
      const st = W.structs.get(id), a = W.chars.get(aid);
      if (!st || !st.built) { HAUL.delete(id); if (a && a.wagon === id) { a.wagon = 0; a.youDirty = true; } continue; }
      if (!a || !a.alive || a.state !== 'active' || a.wagon !== id || a.climb || a.sleep || (!a.sp && (a.mount || a.swim))) { unhitch(st); continue; }
      let hx = a.x, hz = a.z; if (a.sp) { hx -= Math.sin(a.yaw) * WG.horseBack; hz -= Math.cos(a.yaw) * WG.horseBack; }
      const dx = st.x - hx, dz = st.z - hz, d = Math.hypot(dx, dz) || 1e-3;
      if (d > WG.tongue + 3) { unhitch(st); continue; }
      const nx = hx + dx / d * WG.tongue, nz = hz + dz / d * WG.tongue, rot = Math.atan2(hx - nx, hz - nz);
      let da = rot - (st.rot || 0); while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
      if (Math.hypot(nx - st.x, nz - st.z) > 0.004 || Math.abs(da) > 0.002) { gridRemovePt(st); st.x = nx; st.z = nz; st.rot = rot; st.y = S.terrainH(nx, nz); gridAdd(st); st.wDirty = true; }
      if (st.wDirty && W.clock - (st.wAt || 0) >= 0.1) { st.wDirty = false; st.wAt = W.clock; ev({ k: 'wmove', id, x: +nx.toFixed(3), z: +nz.toFixed(3), y: +st.y.toFixed(3), rot: +rot.toFixed(3) }); }
    }
  }
  function dismount(c, thrown) {
    const h = W.chars.get(c.mount); c.mount = 0; if (h && isBoat(h)) { if (h.rider === c.id) { h.rider = 0; h.ride = null; } if (h.seats && h.seats[c.seat] === c.id) h.seats[c.seat] = 0; c.seat = 0;
      h.sail = 0;
      if (h.alive && c.alive) { const H = helmOf(h), sp = isGalleon(h) ? [H[0] + 0.6, H[1] + 0.3] : S.boatDeckSpot(h.sp, 0, H[0], H[1], h.furn); if (sp) { ev({ k: 'mount', id: c.id, h: 0 }); deckBoard(c, h, 0, sp[0], sp[1]); return; } }
      let spot = null; for (let r = 1.2; r <= 4 && !spot; r += 0.5) for (let k = 0; k < 16 && !spot; k++) { const a = k / 16 * Math.PI * 2, x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r; if (freeAt(x, z) !== null) spot = { x, z }; }
      if (!spot) { spot = { x: h.x - Math.cos(h.yaw) * (h.rad + 0.7), z: h.z + Math.sin(h.yaw) * (h.rad + 0.7) }; } c.x = spot.x; c.z = spot.z; c.y = Math.max(S.terrainH(c.x, c.z), S.WL - 1.2); c.vy = 0; c.vx = c.vz = 0; ev({ k: 'mount', id: c.id, h: 0, thrown: thrown ? 1 : 0 }); return; }
    if (h) { h.rider = 0; h.ride = null; h.dx = h.dz = 0; }
    if (h) { const rx = -Math.cos(h.yaw), rz = Math.sin(h.yaw); for (const [ox, oz] of [[rx, rz], [-rx, -rz], [-Math.sin(h.yaw), -Math.cos(h.yaw)]]) { const x = h.x + ox * 0.95, z = h.z + oz * 0.95; if (freeAt(x, z) !== null) { c.x = x; c.z = z; break; } } }
    c.y = Math.max(S.terrainH(c.x, c.z), S.WL - 1.2); c.vy = 0; ev({ k: 'mount', id: c.id, h: 0, thrown: thrown ? 1 : 0 });
  }
  function nearestPlant(c, r) { let best = null, bd = r; for (const p of W.plants.values()) { if (!p.ripe) continue; const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bd) { bd = d; best = p; } } return best; }
  const seedOf = c => { for (let i = 0; i < c.inv.length; i++) { const s = c.inv[i]; if (s && ITEMS[s.id] && ITEMS[s.id].seed) return i; } return -1; };
  function plotUse(c, st) {
    const CR = st.crop && S.CROPS[st.crop];
    if (CR && st.g >= 1) {
      if (st.owner === HW && c.kind === 'player') hwProvoke(c);   // reaping their field is stealing too
      const n = CR.n[0] + Math.floor(Math.random() * (CR.n[1] - CR.n[0] + 1)), ns = Math.random() < 0.75 ? 1 + (Math.random() < 0.4 ? 1 : 0) : 0; const got = [];
      for (const [id, k] of [[CR.give, n], [CR.seed, ns]]) { if (!k) continue; const left = invAdd(c, id, k); for (let i = 0; i < left; i++) spawnItem(id, st.x, 0.5, st.z, rand(-1, 1), 2, rand(-1, 1)); got.push(`${k} ${ITEMS[id].name}`); }
      st.crop = null; st.g = 0; ev({ k: 'struct', s: structOut(st) }); ev({ k: 'harvest', id: c.id, type: 'crop', x: r2(st.x), z: r2(st.z) }); c.youDirty = true; return c.msg(`Harvested ${got.join(' and ')}.`, 'good');
    }
    const wb = c.inv.findIndex(s => s && s.id === 'bucket_water');
    if (wb >= 0 && !(st.wetT > 0)) {
      let n = 0; for (const p of W.structs.values()) if (p.type === 'farm_plot' && p.built && Math.hypot(p.x - c.x, p.z - c.z) < S.FARM.waterR) { p.wetT = S.FARM.wetDays * W.dayLen; n++; ev({ k: 'struct', s: structOut(p) }); }
      c.inv[wb] = { id: 'bucket', n: 1 }; c.youDirty = true; ev({ k: 'splash', x: r2(st.x), z: r2(st.z) }); return c.msg(`Watered ${n} plot${n > 1 ? 's' : ''}. Wet soil grows crops about three times faster.`, 'good');
    }
    if (!CR) {
      const si = seedOf(c); if (si < 0) return c.msg('You have no seeds. Wild carrots, wild onions and fiber grass sometimes drop them.', 'info', 'seed');
      const s = c.inv[si]; st.crop = ITEMS[s.id].seed; st.g = 0; s.n--; if (!s.n) c.inv[si] = null; c.youDirty = true;
      ev({ k: 'struct', s: structOut(st) }); ev({ k: 'harvest', id: c.id, type: 'plant', x: r2(st.x), z: r2(st.z) }); return c.msg(`Planted ${S.CROPS[st.crop].name.toLowerCase()}.${st.wetT > 0 ? '' : ' Water it with a bucket to make it grow faster.'}`, 'good');
    }
    return c.msg(`${CR.name}: ${Math.floor(st.g * 100)}% grown${st.wetT > 0 ? ', soil is wet' : ' — the soil is dry; water it to speed it up'}.`, 'info', 'grow');
  }
  function stepFarms(dt) {
    for (const st of W.structs.values()) {
      if (st.type !== 'farm_plot' || !st.built) continue; const wet0 = st.wetT > 0; if (st.wetT > 0) st.wetT -= dt;
      let changed = wet0 !== st.wetT > 0; const CR = st.crop && S.CROPS[st.crop];
      if (CR && st.g < 1) { const q0 = Math.floor(st.g * 4); st.g = Math.min(1, st.g + dt / (CR.days * W.dayLen) * (st.wetT > 0 ? 1 : S.FARM.dry)); if (Math.floor(st.g * 4) !== q0) changed = true; }
      if (changed) ev({ k: 'struct', s: structOut(st) });
    }
    for (const a of W.chars.values()) {
      if (!a.sp || !a.alive) continue;
      if (a.ag != null && a.ag < 1) { const BR = S.BREED[a.sp], q0 = Math.floor(a.ag * 20); a.ag = Math.min(1, a.ag + dt / (BR.grow * W.dayLen));
        if (Math.floor(a.ag * 20) !== q0) { const was = a.name; sizeAnimal(a); lookChanged(a); if (a.ag >= 1 && a.owner) { const o = settlerOnline(a.owner); if (o) o.msg(`Your ${was.toLowerCase()} has grown into a ${a.name.toLowerCase()}.`, 'good'); } } }
      if (a.sp !== 'chicken' || !a.owner || a.sex === 'm' || !grown(a)) continue; if (a.eggT == null) a.eggT = W.dayLen * rand(0.25, 0.5); a.eggT -= dt;
      if (a.eggT <= 0) { a.eggT = W.dayLen * rand(0.35, 0.6); spawnItem('egg', a.x, 0.3, a.z, rand(-0.5, 0.5), 1, rand(-0.5, 0.5)); ev({ k: 'acry', id: a.id }); }
    }
  }
  /* ---------- animal pens: animals kept as records, fed from the feed box, laying and breeding ---------- */
  const PEN_FOOD_MAX = 120, PEN_EGG_MAX = 36;
  const penKey = st => S.PENS[st.type].sp;
  function penInit(st) { return st.pen || (st.pen = { an: [], food: {}, eggs: 0, nest: [], log: [] }); }
  function penNote(st, text) { const pn = penInit(st); pn.log.push([Date.now(), text]); if (pn.log.length > 10) pn.log.splice(0, pn.log.length - 10); }
  function penOut(st) {
    const pn = penInit(st);
    return { an: pn.an.map(q => [q.s, Math.round(q.ag * 100) / 100, q.p > 0 ? Math.round(q.p) : 0, q.nm || '']), food: pn.food, eggs: pn.eggs || 0, nest: pn.nest.map(t => Math.round(t)), hungry: pn.hungry ? 1 : 0, log: pn.log.slice(-6), at: Math.round(W.clock) };
  }
  const plural = (n, w) => `${n} ${n === 1 ? w : w.endsWith('y') ? w.slice(0, -1) + 'ies' : w === 'Wolf' ? 'Wolves' : w + 's'}`.toLowerCase();
  function penYoung(sp) { const BR = S.BREED[sp]; return { s: Math.random() < BR.mP ? 'm' : 'f', ag: 0 }; }
  function stepPens(dt) {
    for (const st of W.structs.values()) {
      const P = S.PENS[st.type]; if (!P || !st.built || !st.pen) continue;
      st.penT = (st.penT || 0) + dt; if (st.penT < 1) continue; const t = st.penT; st.penT = 0;
      const pn = st.pen, BR = S.BREED[P.sp], day = W.dayLen; if (!pn.an.length && !pn.nest.length) continue; let changed = false; const born = [];
      // the animals eat from the feed box: grown ones a full share, young ones half
      const need = pn.an.reduce((a, q) => a + (q.ag >= 1 ? 1 : 0.5), 0) * BR.eat; pn.debt = (pn.debt || 0) + need * t / day;
      while (pn.debt >= 1) { const k = BR.food.find(f => (pn.food[f] || 0) > 0); if (!k) break; pn.food[k]--; if (!pn.food[k]) delete pn.food[k]; pn.debt -= 1; changed = true; }
      const hungry = pn.debt >= 1; if (hungry) pn.debt = Math.min(pn.debt, 2);
      if (hungry !== !!pn.hungry) { pn.hungry = hungry; changed = true; if (hungry) { penNote(st, 'The feed box is empty: the animals are hungry, so nothing lays, grows or breeds.'); const o = settlerOnline(st.owner); if (o) o.msg(`Your ${BUILDS[st.type].name.toLowerCase()} is out of feed.`, 'bad', 'penfood'); } }
      // fertile eggs keep warm under the hens and hatch
      for (let i = pn.nest.length - 1; i >= 0; i--) { pn.nest[i] -= t; if (pn.nest[i] <= 0) { pn.nest.splice(i, 1); changed = true; if (pn.an.length + born.length < P.cap) { born.push(penYoung(P.sp)); penNote(st, `A ${BR.y.toLowerCase()} hatched.`); } } }
      if (!hungry) {
        const males = pn.an.some(q => q.s === 'm' && q.ag >= 1);
        for (const q of pn.an) {
          if (q.ag < 1) { const q0 = Math.floor(q.ag * 10); q.ag = Math.min(1, q.ag + t / (BR.grow * day)); if (Math.floor(q.ag * 10) !== q0) changed = true; if (q.ag >= 1) penNote(st, `A ${BR.y.toLowerCase()} has grown into a ${(q.s === 'm' ? BR.m : BR.f).toLowerCase()}.`); continue; }
          if (q.s !== 'f') continue;
          if (BR.lay) {   // hens lay whether or not there is a rooster; only a rooster's eggs can hatch
            if (q.t == null) q.t = BR.lay * day * rand(0.5, 1); q.t -= t;
            if (q.t <= 0) { q.t = BR.lay * day * rand(0.8, 1.2); changed = true;
              if (males && pn.an.length + born.length + pn.nest.length < P.cap) pn.nest.push(BR.hatch * day * rand(0.9, 1.1)); else pn.eggs = Math.min(PEN_EGG_MAX, (pn.eggs || 0) + 1); }
          } else if (q.p > 0) {   // carrying young
            q.p -= t; if (q.p <= 0) { q.p = 0; q.t = null; changed = true; const n = BR.litter[0] + Math.floor(Math.random() * (BR.litter[1] - BR.litter[0] + 1)); let k = 0; for (; k < n && pn.an.length + born.length < P.cap; k++) born.push(penYoung(P.sp));
              penNote(st, k ? `A ${BR.f.toLowerCase()} gave birth to ${k === 1 ? 'a ' + BR.y.toLowerCase() : plural(k, BR.y)}.` : `A ${BR.f.toLowerCase()} lost her young: the pen was too crowded.`); const o = settlerOnline(st.owner); if (o && k) o.msg(`New ${k === 1 ? BR.y.toLowerCase() : plural(k, BR.y)} in your ${BUILDS[st.type].name.toLowerCase()}!`, 'good', 'penborn'); }
          } else if (males && pn.an.length + born.length < P.cap) {
            if (q.t == null) q.t = BR.mate * day * rand(0.7, 1.3); q.t -= t; if (q.t <= 0) { q.t = null; q.p = BR.gest * day * rand(0.9, 1.1); changed = true; penNote(st, `A ${BR.f.toLowerCase()} is expecting.`); }
          }
        }
      }
      if (born.length) { pn.an.push(...born); changed = true; }
      if (changed) ev({ k: 'struct', s: structOut(st) });
    }
  }
  // let the animals out of a pen that is taken down or broken: they come out tame and stay put
  function penSpill(st) {
    const pn = st.pen; if (!pn) return; const sp = penKey(st);
    for (const q of pn.an) { const p = spawnPoint(st.x, st.z, 0.5, 3.5); const a = spawnAnimal(sp, p.x, p.z, st.owner || null, { sex: q.s, ag: q.ag, name: q.nm }); if (a && a.ai) a.ai.follow = false; }
    const loot = Object.entries(pn.food).filter(([, n]) => n > 0).map(([id, n]) => ({ id, n })); if (pn.eggs) loot.push({ id: 'egg', n: pn.eggs }); if (loot.length) lootBag(st.x + 1.5, st.z, loot, BUILDS[st.type].name + ' feed box');
    st.pen = null;
  }
  function penOp(c, m) {
    const st = W.structs.get(+m.id), P = st && S.PENS[st.type]; if (!P || !st.built || !c.alive) return;
    if (Math.hypot(st.x - c.x, st.z - c.z) > Math.max(P.hx, P.hz) + 3.5) return c.msg('Get closer to the pen.', 'info', 'pen');
    if (!sameSide(st.owner, c.name)) return c.msg(`That is ${st.owner}'s ${BUILDS[st.type].name.toLowerCase()}.`, 'info', 'pen');
    const pn = penInit(st), BR = S.BREED[P.sp], nm = BUILDS[st.type].name.toLowerCase();
    if (m.op === 'in') {   // every animal of yours of the right kind nearby walks in
      const room = P.cap - pn.an.length - pn.nest.length; if (room <= 0) return c.msg(`The ${nm} is full (${P.cap}).`, 'info', 'pen');
      const list = [...W.chars.values()].filter(a => a.sp === P.sp && a.alive && a.owner === c.name && !a.rider && Math.hypot(a.x - st.x, a.z - st.z) < 14 && (m.aid == null || a.id === +m.aid)).slice(0, room);
      if (!list.length) return c.msg(`Bring your tamed ${SPECIES[P.sp].name.toLowerCase()}s close to the ${nm} first (they follow you when you press F on them).`, 'info', 'pen');
      const cnt = {}; for (const a of list) { pn.an.push({ s: a.sex || 'f', ag: a.ag ?? 1, nm: a.petName || undefined }); cnt[a.name] = (cnt[a.name] || 0) + 1; ev({ k: 'zdust', x: r2(a.x), z: r2(a.z) }); removeChar(a); }
      const txt = Object.entries(cnt).map(([w, n]) => n === 1 ? `a ${w.toLowerCase()}` : plural(n, w)).join(' and '); penNote(st, `${c.name} put in ${txt}.`); c.msg(`You put ${txt} in the ${nm}.`, 'good');
    } else if (m.op === 'out') {
      const q = pn.an[m.i | 0]; if (!q) return; pn.an.splice(m.i | 0, 1); q.t = null;
      const P2 = S.penYardPt(st.type, st.x, st.z, st.rot, 0.5, 1), r = S.towerRot(st.rot), gx = P2.x + Math.sin(r) * 1.4, gz = P2.z + Math.cos(r) * 1.4, p = spawnPoint(gx, gz, 0, 1.5) || { x: gx, z: gz };
      const a = spawnAnimal(P.sp, p.x, p.z, c.name, { sex: q.s, ag: q.ag, name: q.nm }); if (a) { a.ai.follow = true; if (q.p > 0) penNote(st, `${c.name} let out a ${a.name.toLowerCase()} that was expecting; she lost her young.`); else penNote(st, `${c.name} let out a ${a.name.toLowerCase()}.`); c.msg(`Your ${a.name.toLowerCase()} follows you.`, 'good'); }
    } else if (m.op === 'put' || m.op === 'get') {
      const k = m.item; if (!BR.food.includes(k)) return c.msg(`The ${SPECIES[P.sp].name.toLowerCase()}s won't eat that.`, 'info', 'pen'); const want = Math.max(1, Math.min(9999, m.n | 0 || 1));
      if (m.op === 'put') { const tot = Object.values(pn.food).reduce((a, n) => a + n, 0), n = Math.min(want, PEN_FOOD_MAX - tot, invCount(c, k)); if (n <= 0) return tot >= PEN_FOOD_MAX ? c.msg(`The feed box is full (${PEN_FOOD_MAX}).`, 'info', 'pen') : undefined; invTake(c, k, n); pn.food[k] = (pn.food[k] || 0) + n; if (pn.hungry && pn.debt >= 1) { pn.debt = Math.max(0, pn.debt - 1); pn.food[k]--; if (!pn.food[k]) delete pn.food[k]; pn.hungry = false; } }
      else { let n = Math.min(want, pn.food[k] || 0); if (n <= 0) return; n -= invAdd(c, k, n); if (n <= 0) return c.msg('Your bags are full.', 'info'); pn.food[k] -= n; if (!pn.food[k]) delete pn.food[k]; }
    } else if (m.op === 'eggs') {
      const n0 = pn.eggs || 0; if (!n0) return; const n = n0 - invAdd(c, 'egg', n0); if (n <= 0) return c.msg('Your bags are full.', 'info'); pn.eggs = n0 - n; c.msg(`+${n} Egg${n === 1 ? '' : 's'} (${invCount(c, 'egg')})`, 'good');
    } else if (m.op === 'name') {
      const q = pn.an[m.i | 0]; if (!q) return; q.nm = String(m.name || '').replace(/[^\p{L}\p{N} '\-]/gu, '').slice(0, 16) || undefined;
    } else return;
    c.youDirty = true; ev({ k: 'struct', s: structOut(st) });
  }
  function digClay(c) {
    if ((c.digT || 0) > W.clock) return; c.digT = W.clock + 0.8;
    const n = Math.random() < 0.4 ? 2 : 1; const left = invAdd(c, 'clay', n); if (left === n) return c.msg('Inventory full.', 'info', 'full');
    const x = c.x + Math.sin(c.yaw) * 0.6, z = c.z + Math.cos(c.yaw) * 0.6; ev({ k: 'dig', id: c.id, x: r2(x), z: r2(z) });
    c.msg(`+${n - left} Clay (${invCount(c, 'clay')})`, 'good'); c.youDirty = true;
  }
  function harvest(c, best) {
    const P = PLANTS[best.type]; const n = P.n[0] + Math.floor(Math.random() * (P.n[1] - P.n[0] + 1));
    const left = invAdd(c, P.give, n); if (left === n) { c.msg('Inventory full.', 'info', 'full'); return true; } gainXp(c, XPL.act.harvest, 'harvest');
    if (P.seed && Math.random() < P.seed[1] && invAdd(c, P.seed[0], 1) === 0) c.msg(`Found ${ITEMS[P.seed[0]].name.toLowerCase()}!`, 'good');
    best.ripe = false; best.regrowAt = W.clock + P.regrow * rand(0.8, 1.2);
    ev({ k: 'plant', p: plantOut(best) }); ev({ k: 'harvest', id: c.id, type: best.type, x: r2(best.x), z: r2(best.z) });
    c.msg(`+${n - left} ${ITEMS[P.give].name} (${invCount(c, P.give)})`, 'good');
    return true;
  }
  function nearStruct(c, r, fn) { let best = null, bd = r; for (const st of W.structs.values()) { if (fn && !fn(st)) continue; const d = Math.hypot(st.x - c.x, st.z - c.z) - st.r; if (d < bd) { bd = d; best = st; } } return best; }
  function deposit(c, st) {
    const B = BUILDS[st.type]; let gave = false;
    const who = c.team === 'warden' ? HW : c.name; if (st.type === 'claim_tower') { if (st.builder && st.builder !== who && !sameSide(st.builder, who) && W.clock - (st.lastDep || 0) < 1800) { c.msg(`${st.builder} is rebuilding this watchtower.`, 'info', 'site'); return true; } }
    if (st.type === 'guard_post' && !fortSide(st.fort, c.name)) { const T = W.forts[st.fort] || {}; c.msg(T.owner ? `Only ${T.owner} and their party can rebuild these guard posts.` : 'The mercenaries rebuild their own guard posts. Capture the fort first.', 'info', 'site'); return true; }
    for (const k in B.needs) {
      const need = B.needs[k] - (st.have[k] || 0); if (need <= 0) continue;
      if (k === 'log') {
        if (c.carry && c.carry.type === k) { const n = Math.min(need, c.carry.n); c.carry.n -= n; if (c.carry.n <= 0) c.carry = null; st.have[k] = (st.have[k] || 0) + n; gave = true; }
      } else { const n = Math.min(need, invCount(c, k)); if (n > 0) { invTake(c, k, n); st.have[k] = (st.have[k] || 0) + n; gave = true; } }
    }
    if (!gave) { const miss = Object.keys(B.needs).filter(k => (st.have[k] || 0) < B.needs[k]).map(k => `${B.needs[k] - (st.have[k] || 0)} ${k}`).join(', '); c.msg(`${B.name} still needs ${miss}.`, 'info', 'site'); return true; }
    c.youDirty = true; if (st.type === 'claim_tower') { if (!st.builder || (st.builder !== who && !sameSide(st.builder, who))) st.builder = who; st.lastDep = W.clock; }
    if (Object.keys(B.needs).every(k => (st.have[k] || 0) >= B.needs[k])) { if (st.type === 'claim_tower') towerClaimed(st, c); st.built = true; gainXp(c, XPL.act.build, 'build'); navDirty(st.x, st.z, 4); if (B.prefab) { expandPrefab(st, c); return true; } if (B.boat) { launchBoat(st, c); return true; } if (isPiece(st)) addPieceBoxes(st); c.msg(`${B.name} built!`, 'good'); ev({ k: 'built', id: st.id }); if (st.type === 'guard_post') { st.hp = null; broadcastMsg(`${c.name} rebuilt one of ${FORT[st.fort].name}'s guard posts.`, 'info'); setTimeout(() => fortSync(st.fort), 0); } }
    ev({ k: 'struct', s: structOut(st) }); return true;
  }
  function placeBuild(c, m) {
    const B = BUILDS[m.type]; if (!B || B.hidden || !c.alive || c.state !== 'active') return; if (c.moba) return c.msg('Nothing can be built in the lane.', 'info', 'build');
    let x = +m.x, z = +m.z, rot = +m.rot || 0, slot; if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    if (c.deck) return shipBuild(c, m, B);
    if (B.boat) {   // a boat is built where it floats
      if (Math.hypot(x - c.x, z - c.z) > 9) return c.msg('Too far away to place that.', 'info'); if (!S.boatFits(S.BOATS[m.type], x, z, rot)) return c.msg(`The water there is too shallow for a ${B.name.toLowerCase()}.`, 'info');
      if (S.settlementAt(x, z, 2)) return c.msg('You can\'t build inside these walls.', 'info'); if ([...W.structs.values()].filter(st => !st.built && st.owner === c.name).length >= 12) return c.msg('Finish some of your construction sites first (max 12).', 'info');
      const st = addStruct({ type: m.type, x, z, rot, y: S.WL, owner: c.name, built: false }); ev({ k: 'struct', s: structOut(st) }); c.msg(`${B.name} site placed. Bring the materials and press F next to it (from the shore or a dock).`, 'good'); return;
    }
    if (B.piece === 'dock') {   // the land end on the bank, the far end over water
      if (Math.hypot(x - c.x, z - c.z) > 9) return c.msg('Too far away to place that.', 'info'); const fx = Math.sin(rot), fz = Math.cos(rot), L = S.DOCK.len / 2;
      if (S.terrainH(x - fx * (L - 0.6), z - fz * (L - 0.6)) < S.WL + 0.05) return c.msg('The land end of a dock must rest on the bank.', 'info'); if (S.waterDepth(x + fx * (L - 0.6), z + fz * (L - 0.6)) < 0.5) return c.msg('The far end of a dock must reach water at least waist deep.', 'info');
      if (S.settlementAt(x, z, 2)) return c.msg('You can\'t build inside these walls.', 'info'); { const why = claimBlocks(c, m.type, x, z); if (why) return c.msg(why, 'info', 'claim'); }
      const st = addStruct({ type: 'dock', x, z, rot, y: S.DOCK.base, owner: c.name, built: !!B.instant }); ev({ k: 'struct', s: structOut(st) }); c.msg('Dock site placed. Bring the materials and press F next to it.', 'good'); return;
    }
    if (B.piece || m.type === 'bed') {
      let frame = null, ext = {};
      if (B.piece === 'plot') { const sn = S.snapPiece(m.type, x, z); x = sn.x; z = sn.z; rot = sn.rot; slot = sn.slot; }
      else if (B.piece === 'tower' || B.piece === 'pen') {   // a lookout or a pen stands anywhere on your land, its ladder facing one of four ways
        rot = S.towerRot(rot); if (Math.hypot(x - c.x, z - c.z) > 6) return c.msg('Too far away to place that.', 'info'); if (S.settlementAt(x, z, 2)) return c.msg('You can\'t build inside these walls. Find a spot outside.', 'info');
        { const why = claimBlocks(c, m.type, x, z); if (why) return c.msg(why, 'info', 'claim'); }
      }
      else if (B.piece === 'prefab') {   // a whole house: square to the building next to it, else any angle
        const F0 = S.frameNear(x, z, W.structs.values()); if (F0 && F0.id !== undefined && (F0.id || F0.a)) rot = F0.a + Math.round((rot - F0.a) / (Math.PI / 2)) * (Math.PI / 2); if (!Number.isFinite(rot)) rot = 0;
        if (Math.hypot(x - c.x, z - c.z) > 9) return c.msg('Too far away to place that.', 'info');
        for (const st of W.structs.values()) { const PB = BUILDS[st.type]; if (!PB || !PB.piece || PB.piece === 'plot' || st.type === 'house_roof') continue; for (const b of st.boxes || S.pieceBoxes(st.type, st.x, st.z, st.rot, st.y || 0, 0, st)) for (const f of S.pieceBoxes(m.type, x, z, rot, 0, 0)) if (b.x1 > f.x0 + 0.2 && b.x0 < f.x1 - 0.2 && b.z1 > f.z0 + 0.2 && b.z0 < f.z1 - 0.2) return c.msg('Another building is in the way.', 'info'); }
      }
      else if (B.piece === 'pal') {
        // palisades sit anywhere at any angle; the client joins them end to end. Each log stands on the ground under it
        if (!Number.isFinite(rot)) return; ext.ins = B.pal.ring ? 1 : (m.ins < 0 ? -1 : 1); if (B.pal.arc) ext.bend = m.bend < 0 ? -1 : 1;
        for (const st of W.structs.values()) if (st.type === m.type && Math.hypot(st.x - x, st.z - z) < 0.3 && Math.abs(Math.sin(((st.rot || 0) - rot) / 2)) < 0.03 && (st.bend || 1) === (ext.bend || 1)) return c.msg('Something is already built there.', 'info');
        const logs = S.pieceBoxes(m.type, x, z, rot, 0, 0, ext); let near0 = 1e9; for (const b of logs) near0 = Math.min(near0, Math.hypot((b.x0 + b.x1) / 2 - c.x, (b.z0 + b.z1) / 2 - c.z)); if (near0 > 6.5) return c.msg('Too far away to place that.', 'info');
        for (let i = 0; i < logs.length; i += 4) { const b = logs[i], lx = (b.x0 + b.x1) / 2, lz = (b.z0 + b.z1) / 2; if (S.settlementAt(lx, lz, 1)) return c.msg('You can\'t build inside these walls. Find a spot outside.', 'info'); const why = claimBlocks(c, m.type, lx, lz); if (why) return c.msg(why, 'info', 'claim'); }
      }
      else if (B.piece) {
        // the building next to it sets the grid; a building's first floor may sit at any angle (its own new grid)
        let F = S.frameNear(x, z, W.structs.values()); if (!F) F = B.piece === 'cell' && m.free ? S.newFrame('F' + newId(), x, z, rot) : S.FRAME0;
        const sn = S.snapPiece(m.type, x, z, m.lock === 'x' || m.lock === 'z' ? m.lock : '', F); x = sn.x; z = sn.z; rot = sn.rot; slot = sn.slot; frame = F.id ? F : null;
        if (B.shape === 'window') { const ef = S.edgeFloors(sn, [...W.structs.values()]); if (ef[1] && !ef[0]) rot = +(rot + Math.PI).toFixed(4); }   // shutters go on the side away from the floor (outside)
        if (B.shape === 'steps') { const pl = S.stepsPlan(sn, W.structs.values()); if (!pl.ok) return c.msg(pl.why, 'info'); x = pl.x; z = pl.z; rot = pl.rot; slot = pl.slot; ext.steps = pl.steps; }
        if (B.shape === 'bigpal' || B.shape === 'bgate') ext.ins = (c.x - x) * Math.sin(rot) + (c.z - z) * Math.cos(rot) >= 0 ? 1 : -1;   // the side you build it from is the inside
        for (const st of W.structs.values()) if (st.slot === slot) return c.msg('Something is already built there.', 'info');
        if (B.piece === 'roof') { const pre = F.id ? F.id + '|' : '', ed = S.cellEdges(sn.i, sn.j).map(e => pre + e); let n = 0; for (const st of W.structs.values()) if (st.built && ed.includes(st.slot) && BUILDS[st.type].h >= 2.5) n++; if (n < 2) return c.msg('A roof needs at least two finished walls around its square.', 'info'); }
      } else { const F = S.frameNear(x, z, W.structs.values()) || S.FRAME0; rot = F.a + Math.round((rot - F.a) / (Math.PI / 2)) * (Math.PI / 2); }
      if (B.piece !== 'pal' && B.piece !== 'prefab' && Math.hypot(x - c.x, z - c.z) > 6) return c.msg('Too far away to place that.', 'info');
      if (!S.inWorld(x, z, 2)) return c.msg('Too close to the edge of the world.', 'info');
      if (B.piece !== 'pal' && S.settlementAt(x, z, 2)) return c.msg('You can\'t build inside these walls. Find a spot outside.', 'info');
      if (B.piece !== 'pal') { const why = claimBlocks(c, m.type, x, z); if (why) return c.msg(why, 'info', 'claim'); }
      let blocked = false;
      if (B.tool === 'hoe' && !hasHoe(c)) return c.msg('You need a hoe to till soil. Craft one from your inventory (I).', 'info', 'hoe');
      for (const b of S.footprint(m.type, x, z, rot, ext)) near((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 3, o => {
        const dist = (px, pz) => Math.hypot(px - clamp(px, b.x0, b.x1), pz - clamp(pz, b.z0, b.z1));
        if (o.ob === 'tree' && W.trees.has(o.id) && dist(o.x, o.z) < o.r + 0.05) blocked = true;
        if (o.ob === 'rock' && W.rocks.has(o.id) && dist(o.x, o.z) < o.s * 0.85) blocked = true;
        if (o.ob === 'struct' && W.structs.has(o.id) && !isPiece(o) && !BUILDS[o.type].flat && !(B && B.flat) && dist(o.x, o.z) < o.r) blocked = true;
        if (m.type === 'bed' && o.ob === 'struct' && o.type === 'bed' && W.structs.has(o.id) && Math.hypot(o.x - x, o.z - z) < 1) blocked = true;
      });
      if (blocked) return c.msg('Something is in the way.', 'info');
      if ([...W.structs.values()].filter(st => !st.built && st.owner === c.name).length >= 12) return c.msg('Finish some of your construction sites first (max 12).', 'info');
      const lv = B.piece === 'pal' ? { y: +S.terrainH(x, z).toFixed(2), fd: 0 } : B.piece === 'prefab' ? S.prefabLevel(m.type, x, z, rot) : B.piece === 'tower' || B.piece === 'pen' ? (() => { const y = S.siteBase(m.type, x, z, rot); return { y: y === null ? null : y, fd: 0, why: 'steep' }; })() : B.shape === 'steps' ? { y: ext.steps.top, fd: 0 } : S.pieceLevel(m.type, x, z, rot, W.structs.values()); if (lv.y === null) return c.msg(S.LEVEL_WHY[lv.why] || 'You can\'t build there.', 'info');
      const st = addStruct(Object.assign({ type: m.type, x, y: lv.y, fd: lv.fd || 0, z, rot, owner: c.name, slot, built: !!B.instant }, frame ? { frame } : {}, ext)); if (st && m.type === 'mine_shaft') { invTake(c, 'mine_blueprint', 1); c.youDirty = true; }
      if (B.instant) { ev({ k: 'struct', s: structOut(st) }); ev({ k: 'dig', id: c.id, x: r2(x), z: r2(z), till: 1 }); return; }
      ev({ k: 'struct', s: structOut(st) }); c.msg(`${B.name} site placed. Bring the materials and press F next to it.`, 'good'); return;
    }
    if (Math.hypot(x - c.x, z - c.z) > 5.5) return c.msg('Too far away to place that.', 'info');
    if (!S.inWorld(x, z, 1.5)) return c.msg('Too close to the edge of the world.', 'info');
    if (S.settlementAt(x, z, 1.5)) return c.msg('You can\'t build inside these walls. Find a spot outside.', 'info');
    { const why = claimBlocks(c, m.type, x, z); if (why) return c.msg(why, 'info', 'claim'); }
    let blocked = false, tableY = null;
    near(x, z, 3, o => {
      if (o.ob === 'tree' && W.trees.has(o.id) && Math.hypot(o.x - x, o.z - z) < o.r + B.r + 0.2) blocked = true;
      if (o.ob === 'rock' && W.rocks.has(o.id) && Math.hypot(o.x - x, o.z - z) < o.s * 0.85 + B.r + 0.1) blocked = true;
      if (o.ob === 'struct' && W.structs.has(o.id)) { if (isPiece(o)) { for (const b of o.boxes || []) if (b.kind !== 'floor' && b.kind !== 'roof' && !b.high && Math.hypot(x - clamp(x, b.x0, b.x1), z - clamp(z, b.z0, b.z1)) < B.r + 0.05) blocked = true; } else if (B.item && o.built && (o.type === 'table' || o.type === 'crafting_table') && Math.hypot(o.x - x, o.z - z) < o.r - 0.05) tableY = (o.y || 0) + BUILDS[o.type].h; else if (B.item && BUILDS[o.type].item) { if (Math.hypot(o.x - x, o.z - z) < 0.22) blocked = true; } else if (Math.hypot(o.x - x, o.z - z) < o.r + B.r + 0.1) blocked = true; }   // floors and roofs don't block furniture; walls do
    });
    if (blocked) return c.msg('Something is in the way.', 'info');
    const onFloor = S.floorTopAt(x, z, W.structs.values()); if (onFloor === null && S.siteBase(m.type, x, z, rot) === null) return c.msg('The ground there is too steep or too wet to build on.', 'info');
    if (B.item) { if (invCount(c, B.item) < 1) return c.msg(`You have no ${B.name.toLowerCase()} to set down.`, 'info'); invTake(c, B.item, 1); c.youDirty = true; const st = addStruct(Object.assign({ type: m.type, x, z, rot: +m.rot || 0, owner: c.name, built: true, have: { [B.item]: 1 } }, tableY !== null ? { y: tableY } : onFloor !== null ? { y: onFloor } : {})); ev({ k: 'struct', s: structOut(st) }); return; }
    if ([...W.structs.values()].filter(st => !st.built && st.owner === c.name).length >= 5) return c.msg('Finish some of your construction sites first (max 5).', 'info');
    if (m.type === 'guildstone') {
      if ([...W.structs.values()].some(st => st.type === 'guildstone' && st.owner === c.name)) return c.msg('You already have a guildstone. Each player can raise one.', 'info');
    }
    if (m.type === 'town_banner') {
      if ([...W.structs.values()].some(st => st.type === 'town_banner' && st.owner === c.name)) return c.msg('You already have a settlement banner. Each player can found one settlement.', 'info');
      for (const st of W.structs.values()) if (st.type === 'town_banner' && Math.hypot(st.x - x, st.z - z) < S.SETTLE.gap) return c.msg(`Too close to ${st.owner}'s settlement. Settlements must be ${S.SETTLE.gap} m apart.`, 'info');
      if (Math.hypot(x - S.TC.x, z - S.TC.z) < S.TOWN_HALF + 40) return c.msg(`Too close to ${S.TOWN_NAME}. Found your settlement further out.`, 'info');
      { const F = FORTS.find(F => Math.hypot(x - F.cx, z - F.cz) < F.half + 40); if (F) return c.msg(`Too close to ${F.name}. Found your settlement further out.`, 'info'); }
    }
    const st = addStruct(Object.assign({ type: m.type, x, z, rot: +m.rot || 0, owner: c.name }, onFloor !== null ? { y: onFloor } : {})); if (st && m.type === 'mine_shaft') { invTake(c, 'mine_blueprint', 1); c.youDirty = true; }
    ev({ k: 'struct', s: structOut(st) }); c.msg(`${B.name} site placed. Bring the materials and press F next to it.`, 'good');
  }
  /* lengthen a dock from its far end: a long dock reaches deeper water, a ship dock has a wide head and a stage level with a galleon's deck */
  function dockUpgrade(c, st) {
    const lv = st.lv || 1, need = S.DOCK.up[lv]; if (!need) return; const nm = S.DOCK.names[lv];
    for (const [k, n] of Object.entries(need)) if (invCount(c, k) < n) return c.msg(`Making this a ${nm.toLowerCase()} takes ${Object.entries(need).map(([k, n]) => n + ' ' + (ITEMS[k] ? ITEMS[k].name.toLowerCase() : k) + (n > 1 ? 's' : '')).join(' and ')} in your pack.`, 'info', 'dock');
    for (const [k, n] of Object.entries(need)) invTake(c, k, n); c.youDirty = true;
    for (const b of st.boxes || []) gridRemove(b); st.lv = lv + 1; addPieceBoxes(st); navDirty(st.x, st.z, 14);
    ev({ k: 'struct', s: structOut(st) }); ev({ k: 'thud', x: r2(st.x), z: r2(st.z), big: 1 }); gainXp(c, XPL.act.build, 'build');
    c.msg(lv === 1 ? 'The dock is longer now and reaches deeper water. Press F at its end again to make it a ship dock.' : 'A ship dock: a wide head, and stairs up to a stage level with a galleon\'s deck. Moor alongside the stage and step across.', 'good', 'dock');
  }
  /* building aboard a galleon: both decks are its builder's ground. Things with a footprint of their own (chests, beds, benches, lights, a guildstone) ride with the ship. */
  function shipBuild(c, m, B) {
    const b = W.chars.get(c.deck.id), D = c.deck; if (!b || !isGalleon(b)) return c.msg('There is no room to build in a boat this small.', 'info', 'build');
    if (!b.owner || !sameSide(b.owner, c.name)) return c.msg(`This is ${b.owner || 'someone'}'s ship. Only its builder's crew can build aboard.`, 'info', 'claim');
    if (B.piece || B.boat || B.prefab || B.shape || B.tool || m.type === 'town_banner' || m.type === 'claim_tower' || S.PENS[m.type]) return c.msg('That needs solid ground. Aboard you can build furniture, storage, lights, work stations and a guildstone.', 'info', 'build');
    const [lx, lz] = toLocal(b, +m.x, +m.z); if (Math.hypot(lx - D.lx, lz - D.lz) > 4.5) return c.msg('Too far away to place that.', 'info');
    if (!S.boatDeckFree(b.sp, D.lvl, lx, lz, B.r + 0.15, shipExtras(b))) return c.msg('Something is in the way, or it is too close to the rail.', 'info');
    const keep = D.lvl === 0 ? [S.SHIPS[b.sp].helm, S.SHIPS[b.sp].wheel, [S.hullHalfOf(b.sp, S.SHIPS[b.sp].sideZ) - 0.8, S.SHIPS[b.sp].sideZ], [-(S.hullHalfOf(b.sp, S.SHIPS[b.sp].sideZ) - 0.8), S.SHIPS[b.sp].sideZ]] : [];
    for (const k of keep) if (Math.hypot(lx - k[0], lz - k[1]) < B.r + 0.75) return c.msg('Keep the wheel, the hatch and the ladders clear.', 'info');
    for (const o of W.chars.values()) if (o !== c && o.deck && o.deck.id === b.id && o.deck.lvl === D.lvl && Math.hypot(o.deck.lx - lx, o.deck.lz - lz) < B.r + 0.3) return c.msg('Someone is standing there.', 'info');
    if ([...W.structs.values()].filter(st => st.ship === b.key && st.user).length >= 30) return c.msg('The ship is full: take something down first (max 30 things built aboard).', 'info');
    if ([...W.structs.values()].filter(st => !st.built && st.owner === c.name).length >= 5) return c.msg('Finish some of your construction sites first (max 5).', 'info');
    if (m.type === 'guildstone' && [...W.structs.values()].some(st => st.type === 'guildstone' && st.owner === c.name)) return c.msg('You already have a guildstone. Each player can raise one.', 'info');
    const st = { id: newId(), type: m.type, ship: b.key, user: 1, lvl: D.lvl, lx: +lx.toFixed(2), lz: +lz.toFixed(2), lrot: (+m.rot || 0) - b.yaw, x: b.x, z: b.z, rot: 0, y: S.WL, built: !!B.instant, have: {}, fuel: 0, slots: [], owner: c.name, ob: 'struct', r: B.r };
    W.structs.set(st.id, st); placeFurn(st, b); shipExtras(b); ev({ k: 'struct', s: structOut(st) }); c.msg(`${B.name} site placed aboard. Bring the materials and press F next to it.`, 'good');
  }
  function unbuild(c, st) {
    if (!st || !c.alive || st.town) return; if (Math.hypot(st.x - c.x, st.z - c.z) > 6.5) return c.msg('Get closer to take that down.', 'info');
    if (st.owner && st.owner !== c.name) return c.msg(`That belongs to ${st.owner}. Only they can take it down.`, 'info', 'unb');
    const B = BUILDS[st.type]; const back = {};
    if (!st.built || B.item) Object.assign(back, st.have || {}); else for (const [k, n] of Object.entries(B.needs)) { const r = Math.floor(n / 2); if (r) back[k] = r; }
    if (st.slots) for (const sl of st.slots) back[sl.out || sl.id] = (back[sl.out || sl.id] || 0) + (sl.n || 1);
    if (st.inv) for (const [k, n] of Object.entries(st.inv)) back[k] = (back[k] || 0) + n;
    if (st.xi) { for (const q of st.xi) dropObj(q, st.x + rand(-0.4, 0.4), 1, st.z + rand(-0.4, 0.4), 0, 1, 0); st.xi = []; }
    if (st.pot) back.cauldron = 1;
    if (st.pen) penSpill(st); W.structs.delete(st.id); if (st.ship) { const sh = shipByKey(st.ship); if (sh) shipExtras(sh); } navDirty(st.x, st.z, 4); for (const [n, id] of Object.entries(W.beds)) if (id === st.id) delete W.beds[n];
    for (const o of W.chars.values()) if (o.sleep && o.sleep.bed === st.id) wake(o);
    ev({ k: 'sgone', id: st.id }); ev({ k: 'thud', x: r2(st.x), z: r2(st.z), big: B.h > 2 ? 1 : 0 });
    const got = [];
    for (const [k, n] of Object.entries(back)) {
      if (k === 'log') { for (let i = 0; i < Math.min(n, 8); i++) spawnItem(k, st.x + rand(-0.6, 0.6), 0.5, st.z + rand(-0.6, 0.6), rand(-1, 1), 1.5, rand(-1, 1)); got.push(`${n} ${k}${n > 1 ? (k === 'branch' ? 'es' : 's') : ''}`); continue; }
      if (!ITEMS[k]) continue; const left = invAdd(c, k, n); for (let i = 0; i < Math.min(left, 8); i++) spawnItem(k, c.x, 0.5, c.z, rand(-1, 1), 1.5, rand(-1, 1)); got.push(`${n} ${ITEMS[k].name.toLowerCase()}`);
    }
    c.youDirty = true; c.msg(`Took down the ${B.name.toLowerCase()}${got.length ? ' and got back ' + got.join(', ') : ''}.`, 'good');
  }
  function fireOp(c, m) {
    const st = W.structs.get(m.id); const F = st && S.FIRES[st.type]; if (!F || !st.built || !c.alive) return;
    if (Math.hypot(st.x - c.x, st.z - c.z) > 3) return c.msg(`Get closer to the ${F.name.toLowerCase()}.`, 'info');
    if (m.op === 'pot' && st.type === 'campfire') { if (st.pot) return; const i = c.inv.findIndex(q => q && q.id === 'cauldron'); if (i < 0) return c.msg('You need a cauldron. Forge one at an anvil (2 iron bars).', 'info'); c.inv[i] = null; st.pot = true; c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); return c.msg('You hang the cauldron over the fire.', 'good'); }
    if (m.op === 'unpot' && st.type === 'campfire') { if (!st.pot || st.slots.some(q => q.id.startsWith('pot:'))) return c.msg('Empty the cauldron first.', 'info'); if (invAdd(c, 'cauldron', 1)) return c.msg('Inventory full.', 'info'); st.pot = false; c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); return; }
    if (m.op === 'stew' && st.type === 'campfire') {
      const P = S.POT[m.r]; if (!P || !st.pot) return; if (st.slots.length >= F.slots) return c.msg('The fire is full.', 'info');
      for (const [k, n] of Object.entries(P.needs)) if (invCount(c, k) < n) return c.msg(`${P.name} needs ${Object.entries(P.needs).map(([k2, n2]) => n2 + ' ' + ITEMS[k2].name.toLowerCase()).join(', ')}.`, 'info');
      for (const [k, n] of Object.entries(P.needs)) { invTake(c, k, n); if (k === 'bucket_water') invAdd(c, 'bucket', n); }
      st.slots.push({ id: 'pot:' + m.r, n: P.n, t: 0, out: null }); c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); return;
    }
    if (m.op === 'fuel' && F.needFire) return c.msg('A smoke rack burns no fuel. Keep a lit campfire within 2.5 m of it.', 'info');
    if (m.op === 'light') { if (st.fuel > 0 || !(st.bank > 0)) return; st.fuel = st.bank; st.bank = 0; ev({ k: 'struct', s: structOut(st) }); return c.msg(`You light the ${F.name.toLowerCase()} again.`, 'info'); }
    if (m.op === 'out') { if (st.fuel <= 0) return; if (!st.eternal) st.bank = Math.min(900, (st.bank || 0) + st.fuel); st.fuel = 0; ev({ k: 'struct', s: structOut(st) }); ev({ k: 'splash', x: r2(st.x), z: r2(st.z) }); return c.msg(`You put out the ${F.name.toLowerCase()}. The unburnt fuel is kept: light it again when you like.`, 'info'); }
    if (m.op === 'fuel') {
      if (st.fuel > 600) return c.msg('The fire is roaring already.', 'info', 'fuel'); if (st.bank > 0) { st.fuel += st.bank; st.bank = 0; }
      if (c.carry && c.carry.type === 'log') { st.fuel += FUEL.log; if (--c.carry.n <= 0) c.carry = null; c.youDirty = true; }
      else { const n = Math.min(invCount(c, 'branch'), 5); if (!n) return c.msg('Bring branches (in your bags) or carry a log to fuel it.', 'info', 'fuel'); invTake(c, 'branch', n); st.fuel += FUEL.branch * n; c.youDirty = true; }
    } else if (m.op === 'cook') {
      const s = c.inv[m.idx]; const mk = s && S.fireMake(st.type, s.id); if (!mk) return c.msg(`That can't go in the ${F.name.toLowerCase()}.`, 'info');
      if (st.slots.length >= F.slots) return c.msg(`The ${F.name.toLowerCase()} is full.`, 'info');
      const n = Math.min(s.n, F.batch || 1); st.slots.push({ id: s.id, n, t: 0, out: null }); s.n -= n; if (!s.n) c.inv[m.idx] = null; c.youDirty = true;
    } else if (m.op === 'take') {
      const sl = st.slots[m.slot]; if (!sl) return; if (!sl.out && sl.id.startsWith('pot:')) return c.msg('That is still cooking. Give it a moment.', 'info'); const give = sl.out || sl.id, n = sl.n || 1;
      const left = invAdd(c, give, n); if (left >= n) return c.msg('Inventory full.', 'info');
      if (left > 0) sl.n = left; else st.slots.splice(m.slot, 1); c.youDirty = true;
    } else return;
    ev({ k: 'struct', s: structOut(st) });
  }
  function stationNear(c, station) {
    const want = STATIONS[station].build;
    return !!nearStruct(c, 2.6, st => st.built && st.type === want && (want !== 'campfire' || st.fuel > 0));
  }
  function stepStructs(dt) {
    for (const st of W.structs.values()) {
      if (!S.FIRES[st.type] || !st.built) continue;
      if (st.eternal) st.fuel = 9999; const F = S.FIRES[st.type]; let changed = false;
      if (F.needFire) { let lit = false; for (const o of W.structs.values()) if (o.type === 'campfire' && o.built && o.fuel > 0 && Math.hypot(o.x - st.x, o.z - st.z) < F.needFire) { lit = true; break; } const f0 = st.fuel > 0; st.fuel = lit ? 1 : 0; if (f0 !== lit) changed = true; if (!lit) { if (changed) ev({ k: 'struct', s: structOut(st) }); continue; } }
      else { if (st.fuel <= 0) continue; st.fuel -= dt; changed = st.fuel <= 0; }
      for (const sl of st.slots) {
        const mk = S.fireMake(st.type, sl.id); if (!mk) continue; sl.t += dt;
        if (!sl.out && sl.t >= mk.t) { sl.out = mk.out; changed = true; }
        else if (mk.burn && sl.out && sl.out !== 'charcoal' && sl.t >= mk.t + S.BURN_AFTER) { sl.out = 'charcoal'; changed = true; }
      }
      if (changed) { st.fuel = Math.max(0, st.fuel); ev({ k: 'struct', s: structOut(st) }); }
    }
  }
  /* boulders slowly reappear so stone and ore never run out */
  function stepRocks() {
    if (!W.rockGoal || W.rockGoal < W.rocks.size) W.rockGoal = Math.max(W.rocks.size, 300); if (W.rocks.size >= W.rockGoal || W.clock < (W.rockAt || 0)) return; W.rockAt = W.clock + 8;
    for (let k = 0; k < 30; k++) {
      const x = rand(S.XMIN + 8, S.HALF - 8), z = rand(-S.HALF + 8, S.HALF - 8), sl = S.slopeAt(x, z);
      if (S.settlementAt(x, z, 5) || S.waterDepth(x, z) > -0.2 || (sl < 0.3 && Math.random() < 0.6) || sl > 1.6) continue;
      let busy = false; near(x, z, 3, o => { if (Math.hypot(o.x - x, o.z - z) < 2.5) busy = true; }); if (busy) continue;
      for (const c of W.chars.values()) if (Math.hypot(c.x - x, c.z - z) < 12) busy = true; if (busy) continue;
      const r = { id: newId(), x: +x.toFixed(2), z: +z.toFixed(2), s: +rand(0.55, 1.5).toFixed(2), rot: +rand(0, 6.28).toFixed(2) }; addRock(r); navDirty(r.x, r.z, 2.5); ev({ k: 'rock', r: rockOut(r) }); return;
    }
  }
  function removeTree(t) { W.trees.delete(t.id); gridRemovePt(t); GROWING.delete(t); FALLING.delete(t); t.dead = true; navDirty(t.x, t.z, 2); ev({ k: 'tgone', id: t.id }); }
  /* planting a seed from the hotbar: a sapling in front of you that grows into a full tree */
  function plantTree(c, idx) {
    const s = c.inv[idx], d = s && ITEMS[s.id]; if (!d || !d.tree) return;
    if (c.state !== 'active' || c.swim || c.mount || c.climb || c.x > S.DUN.x) return c.msg("You can't plant that right now.", 'info', 'plant');
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), x = c.x + fx * 1.2, z = c.z + fz * 1.2;
    if (!S.inWorld(x, z, 4) || S.waterDepth(x, z) > -0.1 || S.slopeAt(x, z) > 0.8 || S.settlementAt(x, z, 3)) return c.msg('Plant it in open ground, away from water and outside town and fort walls.', 'info', 'plant');
    let why = ''; near(x, z, 3, o => { if (why) return; const dd = Math.hypot(o.x - x, o.z - z); if (o.ob === 'tree' && W.trees.has(o.id) && dd < 2.6) why = 'Too close to another tree.'; else if (o.ob === 'rock' && W.rocks.has(o.id) && dd < o.s + 0.8) why = 'A rock is in the way.'; });
    if (!why) for (const st of W.structs.values()) if (Math.abs(st.x - x) < 4 && Math.abs(st.z - z) < 4 && Math.hypot(st.x - x, st.z - z) < (st.r || 1) + 0.8) { why = 'Something is built there.'; break; }
    if (why) return c.msg(why, 'info', 'plant');
    s.n--; if (!s.n) c.inv[idx] = null; c.youDirty = true;
    const [hMax, rMax] = grownSize(d.tree), t = { id: newId(), x: +x.toFixed(2), z: +z.toFixed(2), type: d.tree, h: 0.7, r: 0.05, st: 'stand', br: 0, logs: 0, grow: { t0: W.clock, dur: GROW * rand(0.9, 1.1), hMax, rMax, h0: 0.7, r0: 0.05 } };
    addTree(t); GROWING.add(t); t.hp = 1; navDirty(t.x, t.z, 1.5); ev({ k: 'tadd', tr: treeOut(t) }); ev({ k: 'thud', x: r2(x), z: r2(z) });
    c.msg(`You planted the ${d.name.toLowerCase()}. It grows into a full ${d.tree} in about ${Math.round(GROW / 60)} minutes.`, 'good', 'plant');
  }
  /* saplings grow a little at a time; once full grown they are ordinary trees (branches, logs, seeds) */
  function stepGrowth() {
    for (const t of GROWING) {
      if (!W.trees.has(t.id) || !t.grow) { GROWING.delete(t); continue; } const G = t.grow, k = Math.min(1, (W.clock - G.t0) / G.dur), e = k * k * (3 - 2 * k);
      const h = G.h0 + (G.hMax - G.h0) * e, r = G.r0 + (G.rMax - G.r0) * e;
      if (k >= 1) { t.h = +G.hMax.toFixed(2); t.r = +G.rMax.toFixed(3); delete t.grow; GROWING.delete(t); t.hp = S.treeHp(t); t.br = (1 << TREE_TYPES[t.type].branches) - 1; t.logs = S.logCount(t); navDirty(t.x, t.z, 2); ev({ k: 'tree', tr: treeOut(t) }); continue; }
      if (h - t.h > 0.25) { t.h = +h.toFixed(2); t.r = +r.toFixed(3); ev({ k: 'tree', tr: treeOut(t) }); }
    }
  }
  function stepPlants() { stepGrowth(); for (const p of W.plants.values()) if (!p.ripe && W.clock >= p.regrowAt) { p.ripe = true; ev({ k: 'plant', p: plantOut(p) }); } }
  /* limbs grow back: all of them (the potion), or one at a time, upper pieces first (frogmen) */
  function regrow(c, all) {
    if (!c.missing.size) return; let back = [];
    if (all) { back = [...c.missing]; c.missing.clear(); }
    else { const p = [...c.missing].find(q => !(PIECE_PARENT[q] && c.missing.has(PIECE_PARENT[q]))) || [...c.missing][0]; c.missing.delete(p); back = [p]; }
    const legs = ['legL', 'legR', 'shinL', 'shinR'].some(q => c.missing.has(q));
    if (!legs && c.state === 'down' && c.alive) { c.state = 'active'; c.stateT = 0; ev({ k: 'up', t: c.id }); }
    if (!c.missing.size) c.bleed = 0;
    lookChanged(c); ev({ k: 'heal', id: c.id });
    const nm = q => q.replace(/^fore/, 'forearm').replace(/^shin/, 'shin').replace(/L$/, ' (left)').replace(/R$/, ' (right)');
    if (c.kind === 'player') c.msg(all ? 'Your lost limbs grow back!' : `Your ${nm(back[0])} grows back.`, 'good');
  }
  function eat(c, idx) {
    const s = c.inv[idx]; if (!s || !c.alive) return; const d = ITEMS[s.id]; if (!d || d.kind !== 'food') return;
    if (d.potion) { const Pn = S.POTIONS[s.id]; if (!Pn) return; s.n--; if (!s.n) c.inv[idx] = null; addFx(c, s.id, Pn.t, Pn.mods); const f = c.fx.find(q => q.id === s.id); f.flag = Pn.flag; f.show = Pn.name.replace(/^(Potion of (the )?|Draught of |Elixir of )/, ''); c.youDirty = true; ev({ k: 'eat', id: c.id }); ev({ k: 'drink', id: c.id, col: Pn.col }); return c.msg(`You drink the ${Pn.name}: ${Pn.desc || S.describeMods(Pn.mods)} (${Math.round(Pn.t / 60)} min).`, 'good'); }
    if (d.regrow) { if (!c.missing.size) return c.msg('You have nothing to regrow.', 'info', 'eat'); s.n--; if (!s.n) c.inv[idx] = null; regrow(c, true); c.hp = Math.min(c.maxHp, c.hp + d.food * healMul(c)); c.youDirty = true; ev({ k: 'eat', id: c.id }); return; }
    // a full stomach takes no more food, however hurt you are: food can't be spammed as healing (potions still work)
    if (c.fed != null ? c.fed > 92 : (c.hp >= c.maxHp && !d.buff)) return c.msg('You are full.', 'info', 'eat');
    if (d.buff) setBuff(c, s.id, d.buff);
    c.hp = Math.min(c.maxHp, c.hp + d.food * healMul(c)); if (c.fed != null) { c.fed = Math.min(100, c.fed + d.food * S.HUNGER.perFood); hungerStage(c); } s.n--; if (!s.n) c.inv[idx] = null; c.youDirty = true; ev({ k: 'eat', id: c.id }); c.msg(`Ate ${d.name} (+${d.food} health${d.buff ? '; ' + S.describeBuff(d.buff) : ''})`, 'good');
  }
  /* hunger: you get hungrier over time, and each stage of hunger weakens you more */
  function hungerStage(c) { const H = S.HUNGER, st = H.stages.findIndex(s => c.fed >= s.at); const i = st < 0 ? H.stages.length - 1 : st; if (i !== c.hungerI) { const was = c.hungerI; c.hungerI = i; c.hunger = H.stages[i]; c.youDirty = true; if (was != null && i > was && H.stages[i].msg) c.msg(H.stages[i].msg, 'bad', 'hunger'); } }
  function stepHunger(c, dt) {
    if (c.fed == null || !c.alive || c.sleep) return; if (S.RACES[c.race] && S.RACES[c.race].nohunger) { if (c.fed < 100) { c.fed = 100; hungerStage(c); } return; } const H = S.HUNGER; const moving = Math.hypot(c.vx, c.vz) > 3.4;
    c.fed = Math.max(0, c.fed - H.drain * (moving ? 1.6 : 1) * (1 - Math.min(0.8, (c.mods && c.mods.hunger) || 0)) * dt); hungerStage(c); if ((c.hungT = (c.hungT || 0) + dt) > 10) { c.hungT = 0; c.youDirty = true; }
    const h = c.hunger; if (h && h.hurt && c.state === 'active' && c.hp > c.maxHp * h.floor) { c.hp = Math.max(c.maxHp * h.floor, c.hp - h.hurt * dt); if ((c.hungHurtT = (c.hungHurtT || 0) + dt) > 2) { c.hungHurtT = 0; c.youDirty = true; } }
  }
  /* one food buff at a time: eating something with a buff replaces the old one */
  function setBuff(c, id, b) {
    if (c.buff && c.buff.max) { c.maxHp -= c.buff.max; c.hp = Math.min(c.hp, c.maxHp); }
    c.buff = { id, hp: b.hp || 0, sta: b.sta || 0, max: b.max || 0, until: W.clock + b.t, t: b.t }; if (b.max) { c.maxHp += b.max; c.hp += b.max; } c.youDirty = true;
  }
  function stepBuff(c, dt) {
    const b = c.buff; if (!b) return;
    if (W.clock >= b.until || !c.alive) { if (b.max) { c.maxHp -= b.max; c.hp = Math.min(c.hp, c.maxHp); } c.buff = null; c.youDirty = true; c.msg(`The ${ITEMS[b.id] ? ITEMS[b.id].name.toLowerCase() : 'meal'} has worn off.`, 'info'); return; }
    if (b.hp && c.hp < c.maxHp && c.state === 'active') { c.hp = Math.min(c.maxHp, c.hp + b.hp * healMul(c) * dt); c.hudT = (c.hudT || 0) + dt; if (c.hudT > 1) { c.hudT = 0; c.youDirty = true; } }
  }
  function dropAction(c, all) {
    if (!c.carry || c.state !== 'active') return; const p = frontPos(c, 0.6);
    if (c.carry.type === 'log') { const n = all ? c.carry.n : 1, ws = logWoods(c); for (let i = 0; i < n; i++) { const it = spawnItem('log', p.x, 1.0 + i * 0.35, p.z, Math.sin(c.yaw) * 1.2, 0.5, Math.cos(c.yaw) * 1.2, undefined, false, false, ws[ws.length - 1 - i]); it.ry = c.yaw + Math.PI / 2; } c.carry.n -= n; if (c.carry.n <= 0) c.carry = null; }
    else { const n = all ? c.carry.n : 1; for (let i = 0; i < n; i++) spawnItem('branch', p.x + rand(-0.2, 0.2), 1.0 + i * 0.04, p.z + rand(-0.2, 0.2), Math.sin(c.yaw) * 1 + rand(-0.4, 0.4), 0.5, Math.cos(c.yaw) * 1 + rand(-0.4, 0.4)); c.carry.n -= n; if (c.carry.n <= 0) c.carry = null; }
    c.youDirty = true;
  }
  /* your inventory is as long as your pack allows: it grows when you put one on, and comes back in when the extra places are empty */
  function fitInv(c) { const n = S.invSizeOf(c.equip); while (c.inv.length < n) c.inv.push(null); if (c.inv.length > n) { for (let i = c.inv.length - 1; i >= n; i--) { const q = c.inv[i]; if (q) { const f = c.inv.findIndex((v, k) => !v && k < n); if (f < 0) return false; c.inv[f] = q; c.inv[i] = null; } } c.inv.length = n; } return true; }
  function equipFrom(c, idx, want) {
    const s = c.inv[idx]; if (!s) return; const d = ITEMS[s.id]; if (!d || !d.slot) return;
    if (d.slot === 'back') {   // capes and packs share the back: a pack that comes off keeps what was in its places, and one that goes on brings its own
      c.inv[idx] = s.n > 1 ? Object.assign({}, s, { n: s.n - 1 }) : null; const one = Object.assign({}, s, { n: 1 }); let prev = null, loose = [];
      if (isPack(c.equip.back)) { const o = packOff(c); prev = o.item; loose = o.loose; } else if (c.equip.back) prev = takeEq(c, 'back');
      if (isPack(one.id)) loose = loose.concat(packOn(c, one)); else setEq(c, 'back', one);
      if (prev) { if (idx < Math.min(INV_SIZE, c.inv.length) && !c.inv[idx]) c.inv[idx] = prev; else loose.push(prev); }
      settle(c, loose); c.c.st = 'idle'; lookChanged(c); recalc(c); return;
    }
    if (d.slot === 'quiver') { c.inv[idx] = null; const prev = c.equip.quiver ? quiverOff(c) : null; const over = quiverOn(c, s); if (prev) { if (!c.inv[idx]) c.inv[idx] = prev; else over.push(prev); } settle(c, over); c.c.st = 'idle'; lookChanged(c); recalc(c); return; }
    let slot = d.slot; if (want === 'off' && S.offhandable(s.id)) { if (c.equip.main && WEAPONS[c.equip.main] && (WEAPONS[c.equip.main].twoH || WEAPONS[c.equip.main].ranged)) return c.msg('Your main hand weapon needs both hands.', 'info', 'offh'); slot = 'off'; } else if (S.DOUBLE_SLOTS[want] === d.slot && S.slotOpen(c.race, want)) slot = want; else if (!want && c.equip[d.slot]) { const two = Object.keys(S.DOUBLE_SLOTS).find(k => S.DOUBLE_SLOTS[k] === d.slot && S.slotOpen(c.race, k)); if (two && !c.equip[two]) slot = two; }
    const prev = takeEq(c, slot); setEq(c, slot, s); s.n--; if (!s.n) c.inv[idx] = null;
    if (prev) { if (!c.inv[idx]) c.inv[idx] = prev; else settle(c, [prev]); }
    if (d.slot === 'main' && WEAPONS[s.id] && WEAPONS[s.id].twoH && c.equip.off) settle(c, [takeEq(c, 'off')]);
    if (slot === 'off' && d.slot === 'off' && c.equip.main && WEAPONS[c.equip.main] && WEAPONS[c.equip.main].twoH) settle(c, [takeEq(c, 'main')]);
    c.c.st = 'idle'; lookChanged(c); recalc(c);
  }
  /* a whetstone onto a weapon, a rune onto armour: at an anvil, one bonus by chance (a second go replaces it) */
  function enhance(c, from, to, slot) {
    const st = c.inv[from]; if (!st || !S.enchKind(st.id)) return; const tgtId = slot ? c.equip[slot] : c.inv[to] && c.inv[to].id; if (!tgtId || !S.enchFits(st.id, tgtId)) return c.msg(S.enchKind(st.id) === 'whetstone' ? 'A whetstone goes on a weapon.' : 'An enchantment rune goes on a piece of armour or a cape.', 'info', 'ench');
    if (!stationNear(c, 'anvil')) return c.msg('You need an anvil for that. Stand at one and drag it onto the item again.', 'info', 'ench');
    const en = S.enchRoll(st.id, null, tgtId); st.n--; if (!st.n) c.inv[from] = null;
    if (slot) { if (!c.eqx) c.eqx = {}; c.eqx[slot] = { en }; }
    else { const t = c.inv[to]; if (t.n > 1) { t.n--; const one = { id: t.id, n: 1, en }; if (invPut(c, one)) { const p = frontPos(c); dropObj(one, p.x, 1, p.z, 0, 1, 0); } } else t.en = en; }
    c.youDirty = true; recalc(c); ev({ k: 'ench', id: c.id, x: r2(c.x), z: r2(c.z), t: en.t }); c.msg(`${S.enchName(tgtId, en)}: ${en.desc}.`, 'good', 'ench');
  }
  function invOp(c, m) {
    if (!c.alive) return;
    if (m.op === 'sort') return sortInv(c);
    if (m.op === 'qstack') return quickStack(c, Array.isArray(m.keep) ? m.keep.slice(0, 16).map(String) : []);
    if (m.op === 'enhance' && Number.isInteger(m.from)) return enhance(c, m.from, Number.isInteger(m.to) ? m.to : null, typeof m.slot === 'string' ? m.slot : null);
    if (m.op === 'move' && Number.isInteger(m.from) && Number.isInteger(m.to) && c.inv[m.from] && c.inv[m.to] && S.enchFits(c.inv[m.from].id, c.inv[m.to].id)) return enhance(c, m.from, m.to, null);   // a whetstone or rune dragged onto something it fits
    if (m.op === 'equip' && Number.isInteger(m.idx) && c.inv[m.idx] && S.enchKind(c.inv[m.idx].id) && typeof m.slot === 'string' && c.equip[m.slot] && S.enchFits(c.inv[m.idx].id, c.equip[m.slot])) return enhance(c, m.idx, null, m.slot);
    if (m.op === 'eat' && Number.isInteger(m.idx)) eat(c, m.idx);
    if (m.op === 'plant' && Number.isInteger(m.idx)) plantTree(c, m.idx);
    else if (m.op === 'usekey' && Number.isInteger(m.idx)) useKey(c, m.idx);
    else if (m.op === 'bandage') startBandage(c);
    else if (m.op === 'pull') pullArrow(c);
    else if (m.op === 'ammo') cycleAmmo(c);
    else if (m.op === 'equip' && Number.isInteger(m.idx)) { equipFrom(c, m.idx, typeof m.slot === 'string' ? m.slot : null); applyRingHp(c); }
    else if (m.op === 'unequip' && Object.prototype.hasOwnProperty.call(c.equip, m.slot) && c.equip[m.slot]) { setTimeout(() => applyRingHp(c), 0);
      const id = c.equip[m.slot]; let ok = false;
      if (m.slot === 'back' && isPack(id)) {   // the pack comes off with everything in it, into a free place among your first places
        let k = Number.isInteger(m.idx) && m.idx >= 0 && m.idx < INV_SIZE && !c.inv[m.idx] ? m.idx : c.inv.findIndex((v, i) => !v && i < INV_SIZE); if (k < 0) return c.msg('Free a place in your main inventory to hold the pack, or drop it.', 'info', 'pack');
        const o = packOff(c); c.inv[k] = o.item; settle(c, o.loose); c.c.st = 'idle'; lookChanged(c); return; }
      if (m.slot === 'quiver') { const q0 = c.inv.length - QN, lim = Math.min(INV_SIZE, q0); const k = Number.isInteger(m.idx) && m.idx >= 0 && m.idx < lim && !c.inv[m.idx] ? m.idx : c.inv.findIndex((v, i) => !v && i < lim); if (k < 0) return c.msg('Free a place in your main inventory to hold the quiver, or drop it.', 'info', 'pack'); c.inv[k] = quiverOff(c); c.c.st = 'idle'; lookChanged(c); recalc(c); return; }
      const whole = Object.assign({ id, n: 1 }, (c.eqx && c.eqx[m.slot]) || {});
      if (Number.isInteger(m.idx) && m.idx >= 0 && m.idx < c.inv.length && !c.inv[m.idx]) { c.inv[m.idx] = whole; ok = true; } else ok = invPut(c, whole) === 0;
      if (ok) { c.equip[m.slot] = null; if (c.eqx) delete c.eqx[m.slot]; c.c.st = 'idle'; lookChanged(c); recalc(c); } else c.msg('Inventory full.', 'info');
    } else if (m.op === 'move' && Number.isInteger(m.from) && Number.isInteger(m.to) && m.from >= 0 && m.to >= 0 && m.from < c.inv.length && m.to < c.inv.length) {
      const a = c.inv[m.from], b = c.inv[m.to];
      if ((a && !slotOk(c, m.to, a.id)) || (b && !slotOk(c, m.from, b.id))) return c.msg('The quiver only holds arrows and bolts.', 'info', 'quiver');
      if (a && b && a.id === b.id && ITEMS[a.id].stack > 1) { const k = Math.min(a.n, ITEMS[a.id].stack - b.n); b.n += k; a.n -= k; if (!a.n) c.inv[m.from] = null; }
      else { c.inv[m.from] = b; c.inv[m.to] = a; }
      c.youDirty = true;
    } else if (m.op === 'drop') {
      const p = frontPos(c);
      if (m.slot === 'back' && isPack(c.equip.back)) { const o = packOff(c); dropObj(o.item, p.x, 1.1, p.z, Math.sin(c.yaw) * 1.5, 1.5, Math.cos(c.yaw) * 1.5); settle(c, o.loose); lookChanged(c); }
      else if (m.slot === 'quiver' && c.equip.quiver) { dropObj(quiverOff(c), p.x, 1.1, p.z, Math.sin(c.yaw) * 1.5, 1.5, Math.cos(c.yaw) * 1.5); lookChanged(c); recalc(c); }
      else if (m.slot && c.equip[m.slot]) { dropObj(takeEq(c, m.slot), p.x, 1.1, p.z, Math.sin(c.yaw) * 1.5, 1.5, Math.cos(c.yaw) * 1.5); lookChanged(c); recalc(c); }
      else if (Number.isInteger(m.idx) && held(c.inv[m.idx])) { const s = c.inv[m.idx]; c.inv[m.idx] = null; dropObj(s, p.x, 1.1, p.z, Math.sin(c.yaw) * 1.5, 1.5, Math.cos(c.yaw) * 1.5); c.youDirty = true; }
      else if (Number.isInteger(m.idx) && c.inv[m.idx]) { const s = c.inv[m.idx]; const n = m.all ? s.n : 1; for (let i = 0; i < n; i++) spawnItem(s.id, p.x + rand(-0.2, 0.2), 1.1, p.z + rand(-0.2, 0.2), Math.sin(c.yaw) * 1.5 + rand(-0.4, 0.4), 1.5, Math.cos(c.yaw) * 1.5 + rand(-0.4, 0.4)); s.n -= n; if (s.n <= 0) c.inv[m.idx] = null; c.youDirty = true; }
    }
  }
  /* craft n at once (1 to 50): stops quietly at the first one that can't be made */
  function craft(c, rid, n) {
    n = Math.max(1, Math.min(50, (n | 0) || 1)); if (n === 1) return craft1(c, rid); const r = RECIPES.find(x => x.id === rid); if (!r) return;
    const own = Object.prototype.hasOwnProperty.call(c, 'msg'), m0 = c.msg; let k = 0;
    for (; k < n; k++) { if (k) c.msg = () => {}; let ok; try { ok = craft1(c, rid, true); } finally { if (own) c.msg = m0; else delete c.msg; } if (!ok) break; }
    if (k) c.msg(`Crafted ${r.name}${k > 1 ? ` (${k} times)` : ''}`, 'good');
  }
  /* ---------------- labor: work orders at stations ---------------- */
  const stationOf = (c, station) => nearStruct(c, 2.6, st => st.built && st.type === STATIONS[station].build && (STATIONS[station].build !== 'campfire' || st.fuel > 0));
  const mayUse = (c, st) => !st.owner || st.owner === 'Town' || st.owner === c.name || (partyOf(st.owner) && partyOf(st.owner).members.has(c.name)) || guildmates(st.owner, c.name) || (st.perm || 'all') === 'all';
  function placeOrder(c, r, work) {
    const st = stationOf(c, r.station); if (!st) return; if (!mayUse(c, st)) return c.msg('That is not yours to use.', 'info');
    st.orders = st.orders || []; if (st.orders.length >= 6) return c.msg(`The ${BUILDS[st.type].name.toLowerCase()} already has six jobs waiting.`, 'info');
    const wood = r.id === 'plank' ? logTop(c) : null; if (st.type === 'sawhorse' && wood) st.log = wood;
    for (const k in r.needs) { if (k === 'log') { c.carry.n -= r.needs[k]; if (c.carry.n <= 0) c.carry = null; } else invTake(c, k, r.needs[k]); }
    const o = { id: newId(), rid: r.id, owner: c.name, need: work, prog: 0, wood }; st.orders.push(o); c.youDirty = true; ev({ k: 'struct', s: structOut(st) });
    c.msg(`${r.name}: the job is waiting at the ${BUILDS[st.type].name.toLowerCase()} (about ${Math.round(work)} s of work). Stand at it and press F to work, or let a crafter settler do it.`, 'good', 'order'); return true;
  }
  const orderName = o => o.rid === 'plank' ? `${S.WOODS[o.wood || 'oak'].name} planks` : (RECIPES.find(x => x.id === o.rid) || {}).name || o.rid;
  /* someone (a player or a settler) puts dt seconds of effort into a station's first job */
  function workOn(st, w, dt, rate) {
    const o = st.orders && st.orders[0]; if (!o) return false; o.prog += dt * rate; w.working = st.id; w.workSeen = W.clock; w.workKind = st.type === 'sawhorse' ? 2 : 1;
    if ((w.workEv || 0) <= W.clock) { w.workEv = W.clock + (st.type === 'sawhorse' ? 0.5 : 0.75); ev({ k: 'work', id: w.id, st: st.id, kind: w.workKind, x: r2(st.x), z: r2(st.z) }); }
    if (Math.random() < dt * 2) ev({ k: 'struct', s: structOut(st) });
    if (o.prog >= o.need) finishOrder(st, o, w); return true;
  }
  function finishOrder(st, o, w) {
    st.orders.shift(); const r = RECIPES.find(x => x.id === o.rid); const id = o.rid === 'plank' ? 'plank_' + (o.wood || 'oak') : o.rid, n = r ? (r.out || 1) : 1;
    const own = settlerOnline(o.owner); let given = false;
    if (own && own.alive && Math.hypot(own.x - st.x, own.z - st.z) < 6) given = invAdd(own, id, n) === 0;
    if (!given) { st.done = st.done || []; st.done.push({ owner: o.owner, id, n }); }
    if (own) { own.youDirty = true; if (given) gainXp(own, XPL.act.craft + 3, 'craft'); own.msg(given ? `${orderName(o)} done!` : `${orderName(o)} is done and waiting at the ${BUILDS[st.type].name.toLowerCase()}.`, 'good', 'order'); }
    if (w && w.kind === 'player' && w !== own) { gainXp(w, XPL.act.craft, 'craft'); w.msg(`You finished ${orderName(o)} for ${o.owner}.`, 'info', 'order'); }
    if (st.type === 'sawhorse') st.log = null; ev({ k: 'craftdone', x: r2(st.x), z: r2(st.z) }); ev({ k: 'struct', s: structOut(st) });
  }
  function takeDone(c, st) { const mine = (st.done || []).filter(d => d.owner === c.name); if (!mine.length) return false; let full = false; for (const d of mine) { const left = invAdd(c, d.id, d.n); if (left) { d.n = left; full = true; } else d.n = 0; } st.done = st.done.filter(d => d.n > 0); c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); c.msg(full ? 'Your bags are full; some is still waiting.' : 'You collect your finished work.', full ? 'info' : 'good', 'order'); return true; }
  /* players: F at a station with work starts working; moving, fighting or walking off stops it */
  function startWork(c, st) { if (!mayUse(c, st)) return c.msg('That is not yours to use.', 'info'); if (!st.orders || !st.orders.length) return; c.workAt = st.id; c.msg(`You start working: ${orderName(st.orders[0])}. Move to stop.`, 'info', 'work'); }
  function stepWork(c, dt) {
    const st = W.structs.get(c.workAt); const moving = Math.hypot(c.dx || 0, c.dz || 0) > 0.05;
    if (!st || !st.built || !st.orders || !st.orders.length || !c.alive || c.state !== 'active' || moving || c.c.st !== 'idle' || Math.hypot(st.x - c.x, st.z - c.z) - st.r > 1.6) { if (moving && st && st.orders && st.orders.length) c.msg('You stop working.', 'info', 'work'); c.workAt = 0; c.working = 0; return; }
    c.faceYaw = Math.atan2(st.x - c.x, st.z - c.z); if (c.sta > 2) c.spend(1.2 * dt); workOn(st, c, dt, (1 + ((c.mods && c.mods.craft) || 0)) * (c.sta > 2 ? 1 : 0.5));
  }
  function craft1(c, rid, quiet) {
    const r = RECIPES.find(x => x.id === rid); if (!r || !c.alive) return;
    if (r.station && !stationNear(c, r.station)) return c.msg(`You need to be next to ${/^[AEIOU]/i.test(STATIONS[r.station].name) ? 'an' : 'a'} ${STATIONS[r.station].name} to craft that.`, 'info');
    if (r.tool === 'knife' && !hasKnife(c)) return c.msg('You need a knife (stone knife or dagger) for that.', 'info');
    for (const k in r.needs) {
      const have = k === 'log' ? (c.carry && c.carry.type === k ? c.carry.n : 0) : invCount(c, k);
      if (have < r.needs[k]) return c.msg(`Need ${r.needs[k]} ${k}${r.needs[k] > 1 ? (k === 'branch' ? 'es' : 's') : ''} (have ${have}).`, 'info');
    }
    const work = S.workOf(r); if (work > 0) return placeOrder(c, r, work);
    const outs = r.outs || [[rid === 'plank' ? 'plank_' + logTop(c) : rid, r.out || 1]]; const sim = { inv: c.inv.map(s => s && { ...s }), equip: c.equip, youDirty: false };
    if (outs.some(([id, n]) => invAdd(sim, id, n) > 0) && (r.outs || r.out || c.equip.main)) return c.msg('Inventory full.', 'info');
    for (const k in r.needs) { if (k === 'log') { c.carry.n -= r.needs[k]; if (c.carry.n <= 0) c.carry = null; } else invTake(c, k, r.needs[k]); }
    gainXp(c, XPL.act.craft + Object.values(r.needs).reduce((q, v) => q + v, 0) * 0.5, 'craft');
    if (r.outs || r.out) { for (const [id, n] of outs) invAdd(c, id, n); if (!quiet) c.msg(`Crafted ${r.name}`, 'good'); ev({ k: 'craft', id: c.id }); c.youDirty = true; return true; }
    const sl = ITEMS[rid] && ITEMS[rid].slot; const mainTwoH = c.equip.main && WEAPONS[c.equip.main] && WEAPONS[c.equip.main].twoH;
    if (sl && !c.equip[sl] && !(sl === 'off' && mainTwoH)) { c.equip[sl] = rid; lookChanged(c); } else if (invAdd(c, rid, 1) > 0) { const p = frontPos(c); spawnItem(rid, p.x, 1, p.z, 0, 1, 0); }
    if (!quiet) c.msg(`Crafted ${r.name}`, 'good'); ev({ k: 'craft', id: c.id }); c.youDirty = true; return true;
  }

  /* ---------------- wildlife ---------------- */
  /* characters bucketed into 16 m cells once per tick, so AI and pushing only look at their neighbours */
  const CG = new Map(), CGS = 16; let cgTick = -1;
  const cgKey = (i, j) => i * 100003 + j;
  // cell lists are kept and emptied in place, so the 30-a-second rebuild makes no garbage
  function cgBuild() { for (const L of CG.values()) { for (let i = 0; i < L.n; i++) L.a[i] = null; L.n = 0; } if (CG.size > 6000) CG.clear(); for (const c of W.chars.values()) { const k = cgKey(Math.floor(c.x / CGS), Math.floor(c.z / CGS)); let L = CG.get(k); if (!L) CG.set(k, L = { a: [], n: 0 }); L.a[L.n++] = c; } cgTick = tickN; }
  function charsNear(x, z, r) {
    if (cgTick !== tickN) cgBuild(); const out = [], i0 = Math.floor((x - r) / CGS), i1 = Math.floor((x + r) / CGS), j0 = Math.floor((z - r) / CGS), j1 = Math.floor((z + r) / CGS);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const L = CG.get(cgKey(i, j)); if (L) for (let n = 0; n < L.n; n++) out.push(L.a[n]); }
    return out;
  }
  function spawnAnimal(sp, x, z, owner, o) {
    const SP = SPECIES[sp]; if (!SP) return null;
    const c = new Char({ kind: 'animal', name: SP.name, team: owner ? 'pet' : 'beast', x, z, hp: SP.hp, yaw: rand(-3, 3) });
    c.sp = sp; c.rad = SP.r; c.owner = owner || null; c.armed = false; c.ai = SP.fae ? new FaeAI(c) : new AnimalAI(c); if (SP.fly) { c.ghostly = true; c.y = c.gy = S.terrainH(x, z) + SP.fly; }
    const BR = S.BREED[sp]; if (BR) { c.sex = (o && o.sex) || (Math.random() < BR.mP ? 'm' : 'f'); c.ag = o && o.ag != null ? Math.min(1, Math.max(0, o.ag)) : 1; if (o && o.name) c.petName = o.name; sizeAnimal(c, true); }
    addChar(c); if (!owner && SP.predator) scaleMob(c); return c;
  }
  /* young animals are smaller and frailer; the name says what they are: Hen, Rooster, Chick */
  function sizeAnimal(c, fresh) {
    const SP = SPECIES[c.sp], k = S.youngScale(c.ag), mh = Math.max(4, Math.round(SP.hp * (0.3 + 0.7 * Math.min(1, c.ag ?? 1)))), f = fresh ? 1 : c.hp / (c.maxHp || mh);
    c.rad = SP.r * Math.max(0.5, k); c.maxHp = mh; c.hp = Math.max(1, Math.round(mh * Math.min(1, f))); c.name = c.petName || S.animalTitle(c.sp, c.sex, c.ag);
  }
  const grown = c => c.ag == null || c.ag >= 1;
  /* a dry spot on one of the plain islands (old sea or western sea), away from the island city and the three strange isles */
  function isleSpot(what) {
    const T = S.terrain(), L = what === 'mass' ? [] : ((T && T.isles) || []).filter(I => I.kind === 'land' || I.kind === 'isle').concat((T && T.wisles) || []); if (what !== 'isle') for (const M of (T && T.masses) || []) for (const l of M.lobes) L.push(l, l); if (!L.length) return null;
    for (let k = 0; k < 30; k++) { const I = pick(L), a = rand(0, 6.28), d = Math.sqrt(Math.random()) * I.r * 0.95, x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d; if (S.terrainH(x, z) > S.WL + 0.6 && !S.settlementAt(x, z, 40) && freeAt(x, z) !== null) return { x, z, I }; }
    return null;
  }
  const regionOf = c => c.z > HALF + 30 ? (S.onMass(c.x, c.z) ? 'mass' : 'isle') : c.x < -HALF ? 'west' : 'main';
  const ISLE_WILD = { rabbit: 30, chicken: 16, deer: 18, boar: 14, fox: 8, goat: 12 };   // what lives on the islands; the southern landmasses have the mainland's wildlife by region, at about two thirds of its numbers   // what lives on the islands
  function wildSpot(minD, farFromPlayers, SP, region) {
    for (let k = 0; k < (SP && SP.biomes ? 120 : 40); k++) {
      let x, z; if (region === 'isle' || region === 'mass') { const q = isleSpot(region); if (!q) continue; x = q.x; z = q.z; } else { x = region === 'west' ? rand(S.XMIN + 5, -HALF - 5) : rand(-HALF + 5, HALF - 5); z = rand(-HALF + 5, HALF - 5); }
      if (Math.hypot(x - S.TC.x, z - S.TC.z) < minD || S.settlementAt(x, z, 10)) continue;
      if (region !== 'isle' && SP && SP.biomes && !SP.biomes.includes(S.BIOMES[S.biomeAt(x, z)].id)) continue; if (SP && SP.minTier && S.tierAt(x, z) < SP.minTier) continue;
      if (farFromPlayers && [...W.chars.values()].some(c => c.kind === 'player' && Math.hypot(c.x - x, c.z - z) < 28)) continue;
      if (freeAt(x, z) === null) continue; let near2 = false; for (const st of W.structs.values()) if (Math.hypot(st.x - x, st.z - z) < 12) { near2 = true; break; } if (near2) continue;
      return { x, z };
    }
    return null;
  }
  /* Wild animals live around the players, not all over the world at once. Every couple of seconds, for each player, there is a chance that
     something that belongs in that country turns up 45 to 70 m away, out of everyone's sight and away from any building, as long as there
     are not already plenty about. An animal nobody has been near for half a minute slips away again (unless someone has hurt it lately,
     or it carries someone's arrow, or it has been tamed). Kills thin a place out for ten minutes. */
  const WILD = { near: 85, cap: 12, capNight: 9, gone: 95, goneT: 30 }; let huntLog = [];
  function wildPick(x, z) {
    const isle = z > HALF + 30 && !S.onMass(x, z), b = S.BIOMES[S.biomeAt(x, z)].id, dg = S.danger(x, z), night = isNight(), W0 = {}; let tot = 0;
    for (const sp in SPECIES) { const SP = SPECIES[sp]; let w = isle ? (ISLE_WILD[sp] || 0) : (SP.wild && (!SP.biomes || SP.biomes.includes(b)) ? SP.wild : 0); if (!w) continue;
      if (SP.predator) w *= (0.35 + dg) * (night ? 1.5 : 1); if (sp === 'lion' && Math.hypot(x - S.TC.x, z - S.TC.z) < 200) continue; W0[sp] = w; tot += w; }
    if (!tot) return null; let r = Math.random() * tot; for (const sp in W0) { r -= W0[sp]; if (r <= 0) return sp; } return null;
  }
  function stepWildlife() {
    huntLog = huntLog.filter(h => W.clock - h.t < 600);
    const pl = []; for (const c of W.chars.values()) if (c.kind === 'player' && c.alive && c.x <= S.DUN.x) pl.push(c);
    // those nobody is near slip away
    for (const c of [...W.chars.values()]) { if (!c.wild || !c.sp) continue; if (c.owner) { c.wild = false; continue; } if (!c.alive) continue;
      let nearP = false; for (const p of pl) if (Math.abs(p.x - c.x) < WILD.gone && Math.abs(p.z - c.z) < WILD.gone) { nearP = true; break; }
      if (nearP) { c.farT = 0; continue; } c.farT = (c.farT || 0) + 2;
      if (c.farT < WILD.goneT || c.rider || c.heldBy || (c.arrows && c.arrows.length) || (c.ai && W.clock - (c.ai.scaredAt || -1e9) < 120) || (c.ai && c.ai.mode === 'hunt')) continue;
      removeChar(c); }
    for (const p of pl) {
      if (Math.random() > 0.55) continue; let n = 0; for (const c of charsNear(p.x, p.z, WILD.near)) if (c.sp && c.alive && !c.owner && !SPECIES[c.sp].boat && !SPECIES[c.sp].boss && Math.hypot(c.x - p.x, c.z - p.z) < WILD.near) n++;
      if (n >= (isNight() ? WILD.capNight : WILD.cap)) continue;
      const a = rand(0, 6.283), d = rand(45, 70), x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
      if (!S.inWorld(x, z, 8) || freeAt(x, z) === null || S.terrainH(x, z) < S.WL + 0.3 || S.settlementAt(x, z, 14)) continue;
      if (pl.some(q => Math.hypot(q.x - x, q.z - z) < 42)) continue; let built = false; for (const st of W.structs.values()) if (Math.abs(st.x - x) < 12 && Math.abs(st.z - z) < 12) { built = true; break; } if (built) continue;
      let kills = 0; for (const h of huntLog) if (Math.hypot(h.x - x, h.z - z) < 100) kills++; if (Math.random() > 1 / (1 + 0.5 * kills)) continue;
      const sp = wildPick(x, z); if (!sp) continue; const SP = SPECIES[sp], m = 1 + Math.floor(Math.random() * Math.min(SP.herd || 1, 3));
      for (let i = 0; i < m; i++) { const q = { x: x + rand(-2.5, 2.5), z: z + rand(-2.5, 2.5) }; if (freeAt(q.x, q.z) === null) continue; const c = spawnAnimal(sp, q.x, q.z, null, i > 0 && S.BREED[sp] && Math.random() < 0.3 ? { ag: rand(0.15, 0.6) } : null); if (c) { c.wild = true; c.farT = 0; } }
    }
  }
  const HORSE_CALM = 40;
  class AnimalAI {
    constructor(c) { this.c = c; this.mode = 'idle'; this.t = rand(1, 5); this.tx = c.x; this.tz = c.z; this.calmT = 0; this.cd = 0; this.target = null; this.follow = true; this.scanT = rand(0, 0.3); this.home = { x: c.x, z: c.z }; this.biteT = 0; this.scaredAt = -1e9; this.fearSeen = 0; }
    get SP() { return SPECIES[this.c.sp]; }
    onHit(a) { this.scaredAt = W.clock; if (!a || !a.alive || a === this.c) return; if (this.c.owner && a.name === this.c.owner) { this.flee(a, 2); return; } if (this.SP.predator && grown(this.c)) { if (this.c.hp > this.c.maxHp * 0.3) { this.target = a; this.mode = 'hunt'; this.t = 25; return; } } this.flee(a, rand(5, 8)); }
    flee(a, t) { if (this.c.rider) return; this.fleeRot = 0; this.mode = 'flee'; this.fx = a.x; this.fz = a.z; this.t = t; this.pathT = undefined; this.path = null; }
    /* wild horses settle down when nothing violent has happened near them for a while, and then let people walk up */
    calm() { return this.SP.ride && !this.c.owner && W.clock - this.scaredAt > HORSE_CALM; }
    threat() {
      const c = this.c, SP = this.SP; let best = null, bd = 1e9;
      if (SP.ride && !c.owner) { for (const f of W.fear) if (f.t > this.fearSeen && Math.hypot(f.x - c.x, f.z - c.z) < f.r + 6) this.scaredAt = W.clock; this.fearSeen = W.clock;
        for (const t of charsNear(c.x, c.z, 16)) if (t !== c && t.alive && !t.sp && (t.c.st === 'windup' || t.c.st === 'strike' || t.drawing || t.kickT >= 0) && Math.hypot(t.x - c.x, t.z - c.z) < 16) this.scaredAt = W.clock; }
      const calm = this.calm();
      for (const t of charsNear(c.x, c.z, Math.max(16, SP.flee * 1.2 || 0))) {
        if (t === c || !t.alive || t.state === 'dead' || t.id === c.rider) continue; let R;
        if (calm && !t.sp && Math.hypot(t.vx, t.vz) < 4) continue;
        if (t.sp) { const TS = SPECIES[t.sp]; if (TS.predator && !t.owner && !SP.predator && !c.owner) R = SP.flee * 1.1; else continue; }
        else { if (c.owner && t.name === c.owner) continue; if (this.calmT > 0 && t.name === this.calmBy) continue; R = SP.flee; const v = Math.hypot(t.vx, t.vz); if (t.crouch && v < 2.2) R *= 0.28; else if (v < 0.4) R *= 0.6; if (t.mount) R *= 0.6; if (c.owner) R *= 0.3; }
        const d = Math.hypot(t.x - c.x, t.z - c.z); if (d < R && d < bd) { bd = d; best = t; }
      }
      return best;
    }
    wander(dt, sp) {
      const c = this.c;
      if (this.mode === 'idle') { c.dx = c.dz = 0; if (this.t <= 0) {
        let cx = this.home.x, cz = this.home.z, n = 1; if (this.SP.herd > 1) for (const o of charsNear(c.x, c.z, 15)) if (o !== c && o.sp === c.sp && !o.owner && Math.hypot(o.x - c.x, o.z - c.z) < 15) { cx += o.x; cz += o.z; n++; }
        cx /= n; cz /= n; if (n > 1) { cx = (cx + c.x) / 2; cz = (cz + c.z) / 2; } const a = rand(0, 6.28), r = rand(2, 7);
        this.tx = S.clampWX(cx + Math.cos(a) * r, 4); this.tz = S.clampWZ(cz + Math.sin(a) * r, 4); if (S.settlementAt(this.tx, this.tz, 3) && !c.owner) { this.tx = c.x; this.tz = c.z; }
        this.mode = 'walk'; this.t = 14; this.pathT = undefined; this.path = null; } }
      else if (this.mode === 'walk') { const d = Math.hypot(this.tx - c.x, this.tz - c.z); if (d < 0.6 || this.t <= 0) { this.mode = 'idle'; this.t = rand(2, 8); c.dx = c.dz = 0; } else pathSteer(c, this, this.tx, this.tz, sp); }
    }
    update(dt) {
      const c = this.c; this.think(dt); if (c.rider || c.state !== 'active') return;
      if (Math.hypot(c.dx, c.dz) > 0.2) c.faceYaw = Math.atan2(c.dx, c.dz);
      this.stT = (this.stT || 0) + dt;
      if (this.stT > 1) { this.stT = 0; const lp = this.lp || { x: c.x, z: c.z }; const moved = Math.hypot(c.x - lp.x, c.z - lp.z); this.lp = { x: c.x, z: c.z };
        if (moved < 0.35 && Math.hypot(c.dx, c.dz) > 0.5) { this.path = null; this.pathT = undefined; if (this.mode === 'walk') { this.mode = 'idle'; this.t = rand(1, 3); c.dx = c.dz = 0; } else if (this.mode === 'flee') this.fleeRot = (this.fleeRot || 0) + (Math.random() < 0.5 ? 1.4 : -1.4); } }
    }
    think(dt) {
      const c = this.c, SP = this.SP; if (c.state !== 'active' || c.rider) { if (!c.rider) { c.dx = c.dz = 0; } return; }
      this.t -= dt; this.cd -= dt; this.calmT -= dt; this.scanT -= dt;
      if (c.kickT >= 0) { c.kickT += dt; if (c.kickT > 0.45) c.kickT = -1; }
      if (this.biteT > 0) { this.biteT -= dt; if (this.biteT <= 0) this.bite(); }
      if (this.mode === 'flee') {
        if (this.scanT <= 0) { this.scanT = 0.4; const th = this.threat(); if (th) { this.fx = th.x; this.fz = th.z; this.t = Math.max(this.t, 2.5); } }
        const ang = Math.atan2(c.x - this.fx, c.z - this.fz) + (this.fleeRot || 0); const tx = S.clampWX(c.x + Math.sin(ang) * 7, 4), tz = S.clampWZ(c.z + Math.cos(ang) * 7, 4);
        if (Math.hypot(tx - (this.pgx || 0), tz - (this.pgz || 0)) > 3) this.pathT = undefined; pathSteer(c, this, tx, tz, SP.run);
        if (this.t <= 0) { this.mode = 'idle'; this.t = rand(1, 3); this.home = { x: c.x, z: c.z }; } return;
      }
      if (SP.predator && !c.owner && c.hp < c.maxHp * 0.3 && this.target) { this.flee(this.target, 15); this.target = null; return; }
      if (c.owner) return this.stepPet(dt);
      if (SP.predator && grown(c)) return this.stepPredator(dt);
      if (this.scanT <= 0) { this.scanT = 0.3; const th = SP.flee ? this.threat() : null; if (th) { this.flee(th, rand(4, 7)); if (Math.random() < 0.5) ev({ k: 'acry', id: c.id }); return; } }
      this.wander(dt, SP.walk);
    }
    stepPet(dt) {
      const c = this.c, SP = this.SP; let o = this.ownerRef; if (!o || !o.alive || o.name !== c.owner || !W.chars.has(o.id)) { o = this.ownerRef = [...W.chars.values()].find(t => t.kind === 'player' && t.name === c.owner && t.alive) || null; if (!o) this.ownerRef = null; }
      const stance = (c.pet && c.pet.stance) || 'def';
      if (SP.predator && grown(c) && stance === 'pas' && !(this.order && W.clock < this.order)) { if (this.mode === 'hunt') this.mode = 'idle'; this.target = null; }
      else if (SP.predator && o && grown(c)) {
        if (this.mode === 'hunt' && this.target && this.target.alive && !unseenBy(c, this.target) && Math.hypot(this.target.x - c.x, this.target.z - c.z) < (this.order && W.clock < this.order ? 34 : 20) && this.t > 0) return this.attack(this.target);
        this.order = 0;
        const foe = o.lastHit; if (foe && foe !== c && foe.alive && W.clock - (o.lastHitT || 0) < 8 && Math.hypot(foe.x - c.x, foe.z - c.z) < 16) { this.target = foe; this.mode = 'hunt'; this.t = 20; return; }
        if (stance === 'agg' && (this.aggT = (this.aggT || 0) - dt) <= 0) { this.aggT = 0.6; let best = null, bd = 11; for (const t of charsNear(c.x, c.z, 11)) { if (!t.alive || t === c || t === o || unseenBy(c, t) || !(t.team === 'bandit' || t.team === 'undead' || (t.sp && SPECIES[t.sp].predator && !t.owner && !SPECIES[t.sp].boss && !SPECIES[t.sp].boat))) continue; const d = Math.hypot(t.x - c.x, t.z - c.z); if (d < bd) { bd = d; best = t; } } if (best) { this.target = best; this.mode = 'hunt'; this.t = 20; return; } }   // aggressive: goes for bandits, the dead and wild predators that come near
        this.mode = 'idle'; this.target = null;
      }
      if (!o || !this.follow) { if (this.mode !== 'idle' && this.mode !== 'walk') this.mode = 'idle'; this.home = { x: c.x, z: c.z }; if (this.t > 6) this.t = 6; return this.wander(dt, SP.walk * 0.7); }
      const d = Math.hypot(o.x - c.x, o.z - c.z);
      if (d > 3 + c.rad) pathSteer(c, this, o.x, o.z, d > 7 ? SP.run * (c.sp === 'horse' ? 0.6 : 0.8) : Math.max(SP.walk * 1.7, 2.4)); else { c.dx = c.dz = 0; }
    }
    stepPredator(dt) {
      const c = this.c, night = isNight();
      if (this.mode === 'hunt' && this.target && this.h0 && !c.owner && Math.hypot(c.x - this.h0[0], c.z - this.h0[1]) > 35) { this.target = null; this.mode = 'idle'; this.t = 3; this.gaveUp = W.clock; this.tx = this.h0[0]; this.tz = this.h0[1]; }   // chased too far from where it started: it gives up and turns back
      if (this.scanT <= 0) { this.scanT = 0.5;
        if (!this.target || !this.target.alive || this.t <= 0 || unseenBy(c, this.target) || Math.hypot(this.target.x - c.x, this.target.z - c.z) > 24) { this.target = null; let bd = 1e9; if (W.clock - (this.gaveUp || -99) < 8) return;
          for (const t of charsNear(c.x, c.z, 30)) { if (t === c || !t.alive || t.state === 'dead' || unseenBy(c, t) || (t.sp && (SPECIES[t.sp].predator || SPECIES[t.sp].boss || SPECIES[t.sp].boat)) || (t.sp === 'horse' && !t.rider && Math.random() < 0.5)) continue; if (this.calmT > 0 && t.name === this.calmBy) continue; if (S.settlementAt(t.x, t.z, 4)) continue;
            const AR = this.SP.aggroR || 6.5; let R = t.sp ? (this.SP.aggroR && this.SP.aggroR < 4 ? 0 : 12) : (night ? AR * 2 : AR); if (!t.sp && t.crouch) R *= 0.5; const d = Math.hypot(t.x - c.x, t.z - c.z); if (d < R && d < bd) { bd = d; this.target = t; } }
          if (this.target) { this.mode = 'hunt'; this.t = 25; this.h0 = [c.x, c.z]; ev({ k: 'acry', id: c.id }); W.fear.push({ x: c.x, z: c.z, r: 14, t: W.clock }); } else if (this.mode === 'hunt') { this.mode = 'idle'; this.t = 2; } } }
      if (this.mode === 'hunt' && this.target) return this.attack(this.target);
      this.wander(dt, this.SP.walk);
    }
    attack(t) {
      const c = this.c, SP = this.SP; const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz) || 0.01, reach = 0.85 + c.rad + t.rad;
      if (d > reach) pathSteer(c, this, t.x, t.z, d > 4 ? SP.run : SP.run * 0.55); else { c.dx = c.dz = 0; c.faceYaw = Math.atan2(dx, dz); if (this.cd <= 0) { this.cd = 1.6; c.kickT = 0; this.biteT = 0.22; this.biteTarget = t; } }
    }
    bite() {
      const c = this.c, b = this.biteTarget, SP = this.SP; if (!b || !b.alive || c.state !== 'active') return; const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz) || 0.01; if (d > 1.4 + c.rad + b.rad) return;
      if (b.c && b.c.st === 'block' && b.state === 'active' && (-(dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)) / d) > 0.3) { ev({ k: 'block', a: c.id, t: b.id, p: 0 }); b.spend(14); this.cd = 1.9; return; }
      hurt(b, c, { dmg: rand(SP.dmg[0], SP.dmg[1]) * (c.dmgMul || 1), kind: 'cut', dism: 0, knock: 3, dx: dx / d, dz: dz / d, seg: pick(['torso', 'torso', 'thighL', 'thighR', 'fArmL', 'fArmR', 'shinL', 'shinR']) }); if (SP.burn && b.alive) b.burnT = Math.max(b.burnT || 0, SP.burn);
    }
  }

  /* ---------------- AI ---------------- */
  function hostileTo(ai, t) {
    if (!t.alive || t === ai.c || unseenBy(ai.c, t)) return false;
    if (ai.c.side || t.side) return !!ai.c.side && !!t.side && ai.c.side !== t.side && t.side !== 'N' && !(ai.c.mob && (Math.abs(t.z) > 10.3 || Math.abs(ai.c.z) > 10.6));
    if (t.sp && ai.bit && ai.bit.id === t.id && W.clock < ai.bit.until) return true;   // an animal that attacked them or their camp
    if (ai.c.team === 'law' && (t.race === 'vampire' || t.wolf) && S.inTown(t.x, t.z, 8)) return true;
    if (ai.c.team === 'undead') return t.team !== 'undead' && t.race !== 'undead' && !t.sp && t.state !== 'dead' && !(t.ai instanceof TownCivAI && t.ai.inside) && !(ai.c.zombie && (t.deck || (t.mount && isBoat(W.chars.get(t.mount)))));
    if (ai.c.team === 'law') return t.team === 'bandit' || t.team === 'undead' || t.flagT > 0 || (t.sp && SPECIES[t.sp].predator && !t.owner && Math.hypot(t.x - ai.c.x, t.z - ai.c.z) < 14);
    if (ai.c.team === 'bandit') return t.team !== 'bandit' && !t.sp;
    if (ai.c.team === 'warden') {
      // the Hearthwardens: neutral to people until provoked (they remember who struck them or their walls); their war parties are hostile to everyone
      if (t.team === 'warden' || t.state === 'dead') return false; if (t.team === 'bandit' || t.team === 'undead') return true;
      if (t.sp) return !t.owner && SPECIES[t.sp].predator && Math.hypot(t.x - ai.c.x, t.z - ai.c.z) < 12;
      const nm = t.kind === 'player' ? t.name : t.companion || t.ownerName || ''; if (!nm) return false;
      return !!ai.c.hwRaid || hwFoe(nm);
    }
    if (ai.c.team === 'merc') {
      // a fort's mercenaries: anyone not on the lord's side who comes near the walls (and anyone who hurt them), plus raiders and the dead
      if (t.team === 'merc' || t.state === 'dead') return false; if (ai.grudge && ai.grudge[t.id] > W.clock) return true;
      const F = FORT[ai.c.fort]; if (!F) return false; const near = Math.hypot(t.x - F.cx, t.z - F.cz) < F.half + 14;
      if (t.team === 'bandit' || t.team === 'undead') return near;
      if (t.sp) return near && !!t.owner && !fortSide(F.id, t.owner) && t.ai && t.ai.target && t.ai.target.team === 'merc';
      const nm = t.kind === 'player' ? t.name : t.companion || t.ownerName || '';
      return near && (t.kind === 'player' || !!t.companion) && !fortSide(F.id, nm);
    }
    return false;
  }
  class CivAI {
    constructor(c) { this.c = c; this.mode = 'idle'; this.t = rand(1, 3); this.tx = c.x; this.tz = c.z; this.sx = 0; this.sz = 0; this.lastFear = W.clock; this.stuck = 0; }
    fear(x, z) { this.sx = x; this.sz = z; if (this.mode === 'cower') { this.t = Math.max(this.t, 2); return; } if (this.mode !== 'flee' && Math.random() < 0.6) ev({ k: 'scream', id: this.c.id }); this.mode = 'flee'; this.t = rand(6, 10); if (Math.random() < 0.15) this.cowerNow(); }
    pickTarget() { return spawnPoint(this.c.x, this.c.z, 2, 8); }
    cowerNow() { this.mode = 'cower'; this.t = rand(3, 6); ev({ k: 'scream', id: this.c.id }); }
    onHit(a) { this.fear(a ? a.x : this.c.x, a ? a.z : this.c.z); if (Math.random() < 0.3) this.cowerNow(); }
    onMaimed() { this.mode = 'flee'; this.t = 8; }
    update(dt) {
      const c = this.c; if (c.state !== 'active') return;
      for (const f of W.fear) if (f.t > this.lastFear && Math.hypot(f.x - c.x, f.z - c.z) < f.r) this.fear(f.x, f.z);
      this.lastFear = W.clock; c.panic = false; c.cower = false;
      if (this.mode === 'idle') { c.dx = c.dz = 0; this.t -= dt; if (this.t < 0) { this.mode = 'wander'; this.t = 25; const p = this.pickTarget(); this.tx = p.x; this.tz = p.z; this.pathT = undefined; this.path = null; } }
      else if (this.mode === 'wander') { const dx = this.tx - c.x, dz = this.tz - c.z, d = Math.hypot(dx, dz); this.t -= dt; if (d < 0.5 || this.t < 0) { this.mode = 'idle'; this.t = rand(1, 5); c.dx = c.dz = 0; } else pathSteer(c, this, this.tx, this.tz, 1.3); }
      else if (this.mode === 'flee') {
        let dx = c.x - this.sx, dz = c.z - this.sz; const d = Math.hypot(dx, dz) || 1; steer(c, dx / d, dz / d, 4.6); c.panic = true; this.t -= dt;
        if (Math.hypot(c.vx, c.vz) < 1.2) this.stuck += dt; else this.stuck = 0; if (this.stuck > 0.8) { this.stuck = 0; this.cowerNow(); }
        if (Math.random() < dt * 0.5) ev({ k: 'scream', id: c.id }); if (this.t < 0) this.mode = 'idle';
      } else if (this.mode === 'cower') { c.dx = c.dz = 0; c.cower = true; this.t -= dt; c.faceYaw = Math.atan2(c.x - this.sx, c.z - this.sz); if (this.t < 0) { this.mode = 'flee'; this.t = rand(3, 5); } }
      if (this.mode !== 'cower' && Math.hypot(c.dx, c.dz) > 0.3) c.faceYaw = Math.atan2(c.dx, c.dz);
    }
  }

  const isNight = () => W.time >= 20.5 || W.time < 5.5;
  class TownCivAI extends CivAI {
    constructor(c, role) { super(c); this.role = role; this.inside = false; }
    /* at night townsfolk lie down in their own bed (two to a house) */
    toBed() { const c = this.c, h = this.role.home; if (!h.beds) return; const mates = W.roles.filter(r => r.home === h && r.role === 'civ'), b = h.beds[Math.max(0, mates.indexOf(this.role)) % h.beds.length]; c.x = b.x; c.z = b.z; c.vx = c.vz = 0; c.yaw = c.faceYaw = b.yaw; c.townBed = true; ev({ k: 'tp', id: c.id }); }
    pickTarget() {
      const h = this.role.home; if (isNight()) return { x: h.doorPt[0], z: h.doorPt[1] };
      if (this.role.job === 'smith' && Math.random() < 0.7) { const an = TOWN.publicStructs.find(p => p.type === 'anvil'); return { x: an.x + 0.9 + rand(-0.3, 0.3), z: an.z + rand(-0.6, 0.6) }; }
      if ((this.role.job === 'trader' || this.role.job === 'vendor') && Math.random() < 0.7) { const SL = TOWN.props.filter(p => p.kind === 'stall'), st = SL[this.role.job === 'vendor' ? SL.length - 1 : this.c.id % Math.max(1, SL.length - 1)]; return { x: st.x, z: st.z + (st.rot ? -1.1 : 1.1) }; }
      if (Math.random() < 0.15) return { x: h.doorPt[0], z: h.doorPt[1] };
      const p = pick(TOWN.pois); return { x: p[0] + rand(-0.6, 0.6), z: p[1] + rand(-0.6, 0.6) };
    }
    update(dt) {
      const c = this.c; const h = this.role.home; const calm = this.mode === 'idle' || this.mode === 'wander';
      if (this.inside) {
        if (!isNight() || !calm) { this.inside = false; c.townBed = false; c.x = h.doorPt[0]; c.z = h.doorPt[1]; ev({ k: 'tp', id: c.id }); this.mode = 'idle'; this.t = rand(0, 3); }
        else { c.dx = c.dz = 0; if (!c.townBed) this.toBed(); for (const f of W.fear) if (f.t > this.lastFear && Math.hypot(f.x - c.x, f.z - c.z) < f.r) this.fear(f.x, f.z); this.lastFear = W.clock; return; }
      }
      if (this.role.job === 'smith' && calm && !isNight()) { const an = [...W.structs.values()].find(s => s.town && s.type === 'anvil' && s.orders && s.orders.length); if (an) { const d = Math.hypot(an.x - c.x, an.z - c.z) - an.r; if (d > 1.0) pathSteer(c, this, an.x + 0.9, an.z, 1.3); else { c.dx = c.dz = 0; c.faceYaw = Math.atan2(an.x - c.x, an.z - c.z); workOn(an, c, dt, 0.8); } if (Math.hypot(c.dx, c.dz) > 0.3) c.faceYaw = Math.atan2(c.dx, c.dz); return; } }
      super.update(dt);
      const inHouse = TOWN.houses.find(q => Math.abs(c.x - q.cx) < q.w / 2 && Math.abs(c.z - q.cz) < q.d / 2);
      if (calm && isNight() && inHouse === h) { this.inside = true; c.dx = c.dz = 0; return; }
      if (calm && inHouse && inHouse !== h && Math.hypot(this.tx - inHouse.cx, this.tz - inHouse.cz) > 3) { c.x = inHouse.doorPt[0]; c.z = inHouse.doorPt[1]; ev({ k: 'tp', id: c.id }); }
      if (this.mode === 'wander') {
        this.progT = (this.progT || 0) + dt;
        if (this.lastD == null) this.lastD = [c.x, c.z];
        if (this.progT > 3) {
          if (Math.hypot(c.x - this.lastD[0], c.z - this.lastD[1]) < 0.6) {
            this.stuckN = (this.stuckN || 0) + 1;
            if (inHouse && inHouse !== h) { c.x = inHouse.doorPt[0]; c.z = inHouse.doorPt[1]; ev({ k: 'tp', id: c.id }); this.stuckN = 0; }
            else if (this.stuckN >= 2) { const p = spawnPoint(this.tx, this.tz, 0, 1); c.x = p.x; c.z = p.z; ev({ k: 'tp', id: c.id }); this.stuckN = 0; }
            else { const ang = Math.atan2(this.tx - c.x, this.tz - c.z) + (Math.random() < 0.5 ? 1.2 : -1.2); c.dx = Math.sin(ang) * 1.3; c.dz = Math.cos(ang) * 1.3; }
          } else this.stuckN = 0;
          this.progT = 0; this.lastD = [c.x, c.z];
        }
      } else { this.progT = 0; this.lastD = null; }
      if (calm && isNight() && Math.hypot(c.x - h.doorPt[0], c.z - h.doorPt[1]) < 1.1) { this.inside = true; c.x = h.inPt[0]; c.z = h.inPt[1]; c.dx = c.dz = 0; ev({ k: 'tp', id: c.id }); }
      else if (calm && isNight() && this.mode === 'idle' && this.t > 1.5) this.t = 0.5;
      if (this.mode === 'idle' && this.t > 0 && Math.random() < dt * 0.05) c.faceYaw += rand(-1.5, 1.5);
    }
  }
  class FighterAI {
    constructor(c, o) { this.c = c; this.skill = o.skill || 0.5; this.windup = o.windup || 0.6; this.aggr = o.aggr || 1; this.target = null; this.holdT = 0; this.feinted = false; this.shootT = rand(0.6, 1.5); this.post = o.post || null; this.route = o.route || null; this.wp = 0; this.range = o.range || null; this.re = 0; this.atkCd = rand(0.6, 1.5); this.strafe = 1; this.strafeT = 1; this.reacting = false; this.reactT = 0; this.decided = false; this.blocking = false; this.linger = 0; this.homeX = c.x; this.homeZ = c.z; this.wx = c.x; this.wz = c.z; this.wT = 0; this.fleeing = false; }
    onHit(a) { if (this.c.sleep && this.c.team === 'warden') wake(this.c); if (a && this.c.team === 'warden') hwProvoke(a); if (a && a.sp && a.alive && !SPECIES[a.sp].boat) { this.bit = { id: a.id, until: W.clock + 40 }; for (const m of charsNear(this.c.x, this.c.z, 16)) if (m !== this.c && m.alive && m.team === this.c.team && m.ai instanceof FighterAI && !m.ai.target) { m.ai.bit = this.bit; m.ai.target = a; } } if (a && a.alive && a !== this.c && (this.c.team === 'law' ? true : a.team !== this.c.team)) { this.target = a; if (this.c.team === 'merc') { this.grudge = this.grudge || {}; this.grudge[a.id] = W.clock + 30; } } }
    onMaimed() { if (!this.c.hasHand('R')) this.fleeing = true; }
    update(dt) {
      const c = this.c; if (c.state !== 'active') return; c.panic = false; if (c.night) nightTricks(c, this, TICK);
      if (c.sleep && c.team === 'warden') { if (isNight() && !c.hwGone) return; wake(c); }
      if (this.leash && this.post) { const hd = Math.hypot(c.x - this.post[0], c.z - this.post[1]); if (hd > this.leash) this.returning = true; if (this.returning) { if (hd < 3) { this.returning = false; c.hp = c.maxHp; } else { this.target = null; setBlock(c, false); pathSteer(c, this, this.post[0], this.post[1], 3.4); c.faceYaw = Math.atan2(c.dx, c.dz); return; } } }
      if (this.fleeing) { const t = this.target; let dx = rand(-1, 1), dz = rand(-1, 1); if (t) { dx = c.x - t.x; dz = c.z - t.z; } const d = Math.hypot(dx, dz) || 1; steer(c, dx / d, dz / d, 4.2); c.faceYaw = Math.atan2(c.dx, c.dz); c.panic = true; setBlock(c, false); return; }
      this.re -= dt;
      if (this.re <= 0 || !this.target || !this.target.alive || !W.chars.has(this.target.id) || (c.team === 'law' && !(this.target.flagT > 0 || this.target.team === 'bandit'))) {
        this.re = 0.6; let best = null, bd = this.range || (c.team === 'law' ? 20 : 15);
        for (const t of charsNear(c.x, c.z, bd)) { if (!hostileTo(this, t)) continue; const d = Math.hypot(t.x - c.x, t.z - c.z); if (d < bd) { bd = d; best = t; } }
        if (this.target && this.target.alive && W.chars.has(this.target.id) && hostileTo(this, this.target) && Math.hypot(this.target.x - c.x, this.target.z - c.z) < 30) best = best || this.target;
        this.target = best; if (best && c.carry && c.team === 'warden') hwDropLogs(c);
      }
      if (c.hw && this.target && c.c.st === 'idle' && !c.drawing) { const far = Math.hypot(this.target.x - c.x, this.target.z - c.z) > 3.2, shoot = far && invCount(c, 'arrow_crude') > 0 && (c.equip.main === 'shortbow' || invCount(c, 'shortbow') > 0), want = shoot ? 'shortbow' : hwHas(c, 'copper_spear') ? 'copper_spear' : hwToolOf(c); if (c.equip.main !== want && (c.equip.main === 'shortbow' ? far && !shoot || !far : true)) hwWield(c, want);
      }
      const t = this.target;
      if (!t && (this.post || this.route)) {
        setBlock(c, false); if (c.drawing) c.drawing = false;
        let gx, gz; if (this.route) { const w = this.route[this.wp]; gx = w[0]; gz = w[1]; if (Math.hypot(gx - c.x, gz - c.z) < 0.8) { this.wp = (this.wp + 1) % this.route.length; } }
        else { gx = this.post[0]; gz = this.post[1]; }
        const dx = gx - c.x, dz = gz - c.z, d = Math.hypot(dx, dz);
        if (c.team === 'warden' && !c.hwRaid && hwWork(c, this, dt)) return;
        if (c.mob && mobaMarch(c, this, dt)) return;
        if (d > 0.5) { pathSteer(c, this, gx, gz, this.route ? 1.4 : c.hwRaid ? 3.0 : 2.2); c.faceYaw = Math.atan2(c.dx, c.dz); } else { c.dx = c.dz = 0; if (this.post) c.faceYaw = this.post[2]; }
        return;
      }
      if (!t) {
        setBlock(c, false); this.wT -= dt;
        if (this.wT <= 0) { this.wT = rand(3, 7); const p = spawnPoint(this.homeX, this.homeZ, 1, c.team === 'law' ? 14 : 8); this.wx = p.x; this.wz = p.z; }
        const dx = this.wx - c.x, dz = this.wz - c.z, d = Math.hypot(dx, dz); if (d > 0.6) { pathSteer(c, this, this.wx, this.wz, 1.3); c.faceYaw = Math.atan2(c.dx, c.dz); } else c.dx = c.dz = 0; return;
      }
      const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz) || 0.01, tx = dx / d, tz = dz / d;
      this.seeT = (this.seeT || 0) - dt; if (this.seeT <= 0) { this.seeT = 0.25; this.sees = losClear(c.x, c.z, t.x, t.z); }
      if (!this.sees) { setBlock(c, false); if (c.drawing) c.drawing = false; pathSteer(c, this, t.x, t.z, d > 5 ? 4.2 : 2.8); c.faceYaw = Math.atan2(c.dx, c.dz); return; }
      c.faceYaw = Math.atan2(dx, dz);
      if (c.w.ranged) return this.ranged(dt, t, d, tx, tz);
      const reach = c.w.reach + 0.5, tc = t.c;
      const threat = t.state === 'active' && (tc.st === 'windup' || tc.st === 'strike') && d < t.w.reach + 1.3;
      if (threat) { if (!this.reacting) { this.reacting = true; this.decided = false; this.reactT = rand(0.08, 0.3) / (0.5 + this.skill); } } else this.reacting = false;
      if (this.reacting && !this.decided) { this.reactT -= dt; if (this.reactT <= 0) { this.decided = true; if (Math.random() < this.skill * (c.hasShield() ? 1.15 : 0.9) && (c.c.st === 'idle' || c.c.st === 'block')) { setBlock(c, true, Math.random() < this.skill + 0.2 ? MIRROR[tc.dir] : pick(DIRS)); this.blocking = true; } } }
      if (this.blocking) { if (!threat) { this.linger -= dt; if (this.linger <= 0) { setBlock(c, false); this.blocking = false; } } else this.linger = 0.25; }
      if (c.c.st === 'windup' || c.c.st === 'strike') { c.dx = tx * (c.c.st === 'strike' ? 1.8 : 0.5); c.dz = tz * (c.c.st === 'strike' ? 1.8 : 0.5); }
      else if (d > reach + 0.25) pathSteer(c, this, t.x, t.z, d > 5 ? 4.2 : 2.7);
      else {
        this.strafeT -= dt; if (this.strafeT < 0) { this.strafe *= -1; this.strafeT = rand(0.8, 2.5); }
        c.dx = -tz * this.strafe * 0.9; c.dz = tx * this.strafe * 0.9; if (d < reach - 0.35) { c.dx -= tx * 1.6; c.dz -= tz * 1.6; }
        if (!this.blocking) { this.atkCd -= dt * this.aggr; if (this.atkCd <= 0 && c.c.st === 'idle') { if (startAttack(c, pick(DIRS))) { this.holdT = Math.random() < 0.25 ? rand(0.3, 0.9) : 0; this.feinted = false; } this.atkCd = rand(0.7, 1.9); } }
      }
      // feint when the target is already blocking the incoming direction
      if (c.c.st === 'windup' && !this.feinted && t.c.st === 'block' && t.c.bdir === MIRROR[c.c.dir] && Math.random() < this.skill * 0.5 * dt * 10) {
        this.feinted = true; if (feint(c)) { this.atkCd = rand(0.15, 0.3); }
      }
    }
    ranged(dt, t, d, tx, tz) {
      const c = this.c, w = c.w; this.shootT -= dt;
      if (this.hold) { c.dx = c.dz = 0; } else
      if (d < 4.5) steer(c, -tx, -tz, 2.6); else if (d > 15) pathSteer(c, this, t.x, t.z, 3.4);
      else { this.strafeT -= dt; if (this.strafeT < 0) { this.strafe *= -1; this.strafeT = rand(1, 3); } c.dx = -tz * this.strafe * 0.7; c.dz = tx * this.strafe * 0.7; }
      if (c.drawing) { c.dx *= 0.4; c.dz *= 0.4; }
      const err = (1 - this.skill) * 1.6, lead = d / 40;
      c.aimX = t.x + t.vx * lead + rand(-err, err); c.aimZ = t.z + t.vz * lead + rand(-err, err); c.aimY = 1.1 + t.y;
      if (d > 22) { c.drawing = false; return; }
      if (w.ranged === 'bow') { if (!c.drawing && this.shootT <= 0) rangedPress(c); if (c.drawing && c.drawT >= w.draw) { rangedRelease(c); this.shootT = rand(0.7, 1.8); } }
      else if (w.ranged === 'xbow') { if (c.loaded && this.shootT <= 0) { rangedPress(c); this.shootT = rand(0.5, 1.2); } }
      else if (w.ranged === 'gun') { if (c.loaded && this.shootT <= 0) { rangedPress(c); this.shootT = rand(1.0, 2.2); } }
      else if (this.shootT <= 0) { c.wantCast = true; tryCast(c); c.wantCast = false; this.shootT = rand(1.6, 3.0); }
    }
  }

  /* ---------------- navigation grid, line of sight, A* ---------------- */
  const NAV = { cell: 0.5, x0: S.CITY_MODE ? S.CITYLIB.BOUNDS.x0 - 2 : S.XMIN, n: Math.ceil(((S.CITY_MODE ? S.CITYLIB.BOUNDS.x1 + 2 : HALF) - (S.CITY_MODE ? S.CITYLIB.BOUNDS.x0 - 2 : S.XMIN)) / 0.5), nz: Math.ceil(HALF * 2 / 0.5), blocked: null, dirty: true, lastBuild: -9, budget: 0 };   // the land north of the coast, from the far west edge to the east edge; n is the width in cells (and the row stride), nz the depth
  const NN = NAV.n * NAV.nz; const navG = new Float32Array(NN), navF = new Float32Array(NN), navFrom = new Int32Array(NN), navGen = new Uint32Array(NN), navClosed = new Uint8Array(NN); let navStamp = 0;
  const navIdx = (x, z) => { const i = Math.floor((x - NAV.x0) / NAV.cell), j = Math.floor((z + HALF) / NAV.cell); return (i < 0 || j < 0 || i >= NAV.n || j >= NAV.nz) ? -1 : j * NAV.n + i; };
  const navX = i => (i % NAV.n + 0.5) * NAV.cell + NAV.x0, navZ = i => (Math.floor(i / NAV.n) + 0.5) * NAV.cell - HALF;
  function navMarkCircle(x, z, r) { const B = NAV.blocked, c = NAV.cell, i0 = Math.floor((x - r - NAV.x0) / c), i1 = Math.floor((x + r - NAV.x0) / c), j0 = Math.floor((z - r + HALF) / c), j1 = Math.floor((z + r + HALF) / c); for (let j = Math.max(0, j0); j <= Math.min(NAV.nz - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(NAV.n - 1, i1); i++) { const cx = (i + 0.5) * c + NAV.x0, cz = (j + 0.5) * c - HALF; if ((cx - x) ** 2 + (cz - z) ** 2 <= r * r) B[j * NAV.n + i] = 1; } }
  function navMarkBox(b, pad) { const B = NAV.blocked, c = NAV.cell; for (let j = Math.max(0, Math.floor((b.z0 - pad + HALF) / c)); j <= Math.min(NAV.nz - 1, Math.floor((b.z1 + pad + HALF) / c)); j++) for (let i = Math.max(0, Math.floor((b.x0 - pad - NAV.x0) / c)); i <= Math.min(NAV.n - 1, Math.floor((b.x1 + pad - NAV.x0) / c)); i++) { const cx = (i + 0.5) * c + NAV.x0, cz = (j + 0.5) * c - HALF; if (cx >= b.x0 - pad && cx <= b.x1 + pad && cz >= b.z0 - pad && cz <= b.z1 + pad) B[j * NAV.n + i] = 1; } }
  let terrainNav = null;
  function navTerrain() {
    const T = new Uint8Array(NN), n = NAV.n, nz = NAV.nz, c = NAV.cell, X0 = NAV.x0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5) * c + X0, z = (j + 0.5) * c - HALF; if (S.waterDepth(x, z) > 0.95 || S.slopeAt(x, z) > S.MAX_SLOPE * 0.85) T[j * n + i] = 1; }
    // grow cliffs by a cell so paths keep a body's width away from their edges
    const G = new Uint8Array(T); for (let j = 1; j < nz - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; if (T[k] || S.waterDepth((i + 0.5) * c + X0, (j + 0.5) * c - HALF) > 0.95) continue; if (T[k - 1] || T[k + 1] || T[k - n] || T[k + n]) { const x = (i + 0.5) * c + X0, z = (j + 0.5) * c - HALF; if (S.slopeAt(x, z) > 0.45) G[k] = 1; } }
    return G;
  }
  function navBuild() {
    if (!terrainNav) terrainNav = navTerrain();
    NAV.blocked = new Uint8Array(terrainNav);
    for (const b of TOWN.boxes) if (!b.high) navMarkBox(b, 0.3);
    for (const b of CITYB) if (b.kind !== 'deck') navMarkBox(b, 0.3);
    for (const t of W.trees.values()) navMarkCircle(t.x, t.z, t.r + 0.32);
    for (const r of W.rocks.values()) navMarkCircle(r.x, r.z, r.s * 0.85 + 0.32);
    for (const st of W.structs.values()) if (st.built) { if (st.boxes) { for (const b of st.boxes) if (!b.door && !b.high && b.kind !== 'floor' && b.kind !== 'bed') navMarkBox(b, 0.3); } else navMarkCircle(st.x, st.z, st.r + 0.3); }
    for (let i = 0; i < NAV.n; i++) NAV.blocked[i] = NAV.blocked[(NAV.nz - 1) * NAV.n + i] = 1; for (let j = 0; j < NAV.nz; j++) NAV.blocked[j * NAV.n] = NAV.blocked[j * NAV.n + NAV.n - 1] = 1;
    NAV.dirty = false; NAV.lastBuild = W.clock;
  }
  /* small changes (a boulder broken, a wall built) only redo the nav grid around them, a few at a time */
  NAV.regions = [];
  function navDirty(x, z, r) { if (NAV.regions.length > 40) { NAV.dirty = true; return; } NAV.regions.push([x - r - 1, z - r - 1, x + r + 1, z + r + 1]); }
  function navRegion(x0, z0, x1, z1) {
    const c = NAV.cell, n = NAV.n, B = NAV.blocked, T = terrainNav; const i0 = Math.max(1, Math.floor((x0 - NAV.x0) / c)), i1 = Math.min(n - 2, Math.floor((x1 - NAV.x0) / c)), j0 = Math.max(1, Math.floor((z0 + HALF) / c)), j1 = Math.min(NAV.nz - 2, Math.floor((z1 + HALF) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) B[j * n + i] = T[j * n + i];
    const seen = new Set();
    near((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2 + 4, o => { if (seen.has(o)) return; seen.add(o);
      if (o.ob === 'tree') { if (W.trees.has(o.id)) navMarkCircle(o.x, o.z, o.r + 0.32); }
      else if (o.ob === 'rock') { if (W.rocks.has(o.id)) navMarkCircle(o.x, o.z, o.s * 0.85 + 0.32); }
      else if (o.ob === 'struct') { if (W.structs.has(o.id) && o.built && !o.boxes) navMarkCircle(o.x, o.z, o.r + 0.3); }
      else if (o.ob === 'box') { if (o.high) return; if (o.sid) { const st = W.structs.get(o.sid); if (!st || !st.built || !st.boxes || !st.boxes.includes(o) || o.door || o.kind === 'floor' || (o.kind === 'bed' && st.owner !== HW)) return; } navMarkBox(o, o.kind === 'bed' ? 0.05 : 0.3); } });   // the Hearthwardens walk round their beds: their camp is too crowded to blunder through them
  }
  function navMaybeRebuild() {
    if (NAV.dirty && W.clock - NAV.lastBuild > 2) { navBuild(); NAV.regions.length = 0; return; }
    if (NAV.blocked && NAV.regions.length) for (let k = 0; k < 3 && NAV.regions.length; k++) navRegion(...NAV.regions.shift());
  }
  function blockedAt(x, z) { if (x > S.DUN.x) return !dunFree(x, z); const i = navIdx(x, z); return i < 0 || NAV.blocked[i] === 1; }
  /* is there a wall, a closed door or a building between two points? (a blink may pass trees, rocks and streams, but not these) */
  function wallCross(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz), n = Math.ceil(d / 0.1), boxes = [], x0 = Math.min(ax, bx) - 0.5, x1 = Math.max(ax, bx) + 0.5, z0 = Math.min(az, bz) - 0.5, z1 = Math.max(az, bz) + 0.5, hit = b => b.x1 > x0 && b.x0 < x1 && b.z1 > z0 && b.z0 < z1;
    if (ax > S.DUN.x) { for (let k = 1; k < n; k++) if (!dunFree(ax + dx * k / n, az + dz * k / n)) return true; return false; }
    for (const b of TOWN.boxes) if (!b.high && hit(b)) boxes.push(b);
    for (const st of W.structs.values()) { if (!st.built || !st.boxes || Math.abs(st.x - ax) > d + 14 || Math.abs(st.z - az) > d + 14) continue; for (const b of st.boxes) if (!b.high && b.kind !== 'floor' && b.kind !== 'bed' && !(b.door && st.open) && hit(b)) boxes.push(b); }
    if (!boxes.length) return false;
    for (let k = 1; k < n; k++) { const x = ax + dx * k / n, z = az + dz * k / n; for (const b of boxes) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true; }
    return false;
  }
  function losClear(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz); if (d < 0.5) return true;
    const n = Math.ceil(d / 0.25); for (let k = 1; k < n; k++) { const t = k / n; if (t * d < 0.35 || (1 - t) * d < 0.35) continue; if (blockedAt(ax + dx * t, az + dz * t)) return false; }
    return true;
  }
  function nearestFree(idx) { const n = NAV.n, ci = idx % n, cj = Math.floor(idx / n); for (let r = 1; r < 8; r++) for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) { if (i < 0 || j < 0 || i >= n || j >= NAV.nz) continue; const k = j * n + i; if (!NAV.blocked[k]) return k; } return -1; }
  const heap = { a: [], push(i) { const a = this.a; a.push(i); let k = a.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (navF[a[p]] <= navF[a[k]]) break; [a[p], a[k]] = [a[k], a[p]]; k = p; } }, pop() { const a = this.a; const top = a[0], last = a.pop(); if (a.length) { a[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < a.length && navF[a[l]] < navF[a[m]]) m = l; if (r < a.length && navF[a[r]] < navF[a[m]]) m = r; if (m === k) break; [a[m], a[k]] = [a[k], a[m]]; k = m; } } return top; } };
  function findPath(ax, az, bx, bz) {
    if (ax > S.DUN.x || bx > S.DUN.x) return dunPath(ax, az, bx, bz);
    if (!NAV.blocked) navBuild();
    let s = navIdx(ax, az), g = navIdx(bx, bz); if (s < 0 || g < 0) return null;
    if (NAV.blocked[s]) s = nearestFree(s); if (NAV.blocked[g]) g = nearestFree(g); if (s < 0 || g < 0) return null;
    const n = NAV.n, B = NAV.blocked, gx = g % n, gz = Math.floor(g / n); navStamp++; heap.a.length = 0;
    const h = i => { const dx = Math.abs(i % n - gx), dz = Math.abs(Math.floor(i / n) - gz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    navGen[s] = navStamp; navClosed[s] = 0; navG[s] = 0; navF[s] = h(s); navFrom[s] = -1; heap.push(s); let exp = 0;
    while (heap.a.length && exp < 5000) {
      const cur = heap.pop(); if (navClosed[cur]) continue; navClosed[cur] = 1; exp++;
      if (cur === g) { const pts = []; let k = g; while (k !== -1) { pts.push([navX(k), navZ(k)]); k = navFrom[k]; } pts.reverse(); pts[pts.length - 1] = [bx, bz]; return pts; }
      const ci = cur % n, cj = Math.floor(cur / n);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= n || nj >= NAV.nz) continue; const k = nj * n + ni; if (B[k]) continue;
        if (di && dj && (B[cj * n + ni] || B[nj * n + ci])) continue;
        const ng = navG[cur] + (di && dj ? 1.414 : 1); if (navGen[k] === navStamp && ng >= navG[k]) continue;
        if (navGen[k] !== navStamp) navClosed[k] = 0; navGen[k] = navStamp; navG[k] = ng; navF[k] = ng + h(k); navFrom[k] = cur; heap.push(k);
      }
    }
    return null;
  }
  function pathSteer(c, ai, tx, tz, speed) {
    if (losClear(c.x, c.z, tx, tz)) { ai.path = null; const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz) || 1; steer(c, dx / d, dz / d, speed); return; }
    const stale = ai.pathT === undefined || W.clock - ai.pathT > 1.2 || (ai.path && Math.hypot(ai.pgx - tx, ai.pgz - tz) > 2 && W.clock - ai.pathT > 0.3);
    if (stale && NAV.budget > 0) { NAV.budget--; ai.path = findPath(c.x, c.z, tx, tz); ai.pathT = W.clock; ai.pgx = tx; ai.pgz = tz; ai.pi = 0; }
    if (!ai.path || !ai.path.length) { const dx = tx - c.x, dz = tz - c.z, d = Math.hypot(dx, dz) || 1; steer(c, dx / d, dz / d, speed); return; }
    let look = 0; while (ai.pi < ai.path.length - 1 && look++ < 8 && losClear(c.x, c.z, ai.path[ai.pi + 1][0], ai.path[ai.pi + 1][1])) ai.pi++;
    const w = ai.path[ai.pi]; let dx = w[0] - c.x, dz = w[1] - c.z; const d = Math.hypot(dx, dz);
    if (d < 0.35 && ai.pi < ai.path.length - 1) ai.pi++;
    steer(c, dx / (d || 1), dz / (d || 1), speed);
  }
  function steer(c, dx, dz, speed) {
    let ax = dx, az = dz;
    near(c.x, c.z, 2, o => {
      let R, ox, oz;
      if (o.ob === 'box') { if (!boxLive(o) || o.high) return; const qx = clamp(c.x, o.x0, o.x1), qz = clamp(c.z, o.z0, o.z1); ox = c.x - qx; oz = c.z - qz; R = c.rad; }
      else { if (o.ob === 'tree') { if (o.st === 'down' || !W.trees.has(o.id)) return; R = o.r + c.rad; } else if (o.ob === 'struct') { if (!W.structs.has(o.id) || isPiece(o)) return; R = o.r + c.rad; } else { if (!W.rocks.has(o.id)) return; R = o.s * 0.85 + 0.3; } ox = c.x - o.x; oz = c.z - o.z; }
      const d = Math.hypot(ox, oz) - R; if (d > 1.2) return; const l = Math.hypot(ox, oz) || 1; const nx = ox / l, nz = oz / l; const w = (1.2 - d) / 1.2;
      if (dx * nx + dz * nz < 0.2) { let px = -nz, pz = nx; if (px * dx + pz * dz < 0) { px = -px; pz = -pz; } ax += px * w * 2; az += pz * w * 2; } ax += nx * w; az += nz * w;
    });
    for (const o of charsNear(c.x, c.z, 1)) { if (o === c || o.state !== 'active') continue; const ox = c.x - o.x, oz = c.z - o.z, d2 = ox * ox + oz * oz; if (d2 < 0.81 && d2 > 1e-4) { const d = Math.sqrt(d2); ax += ox / d * (0.9 - d) * 1.4; az += oz / d * (0.9 - d) * 1.4; } }
    const m = HALF - 3; if (c.x > S.DUN.x) { /* dungeon walls hold them in */ } else if (c.x > m) ax -= c.x - m; if (c.x < S.XMIN + 3) ax += S.XMIN + 3 - c.x; if (c.z > S.ZMAX - 3) az -= c.z - (S.ZMAX - 3); if (c.z < -m) az += -m - c.z;
    const l = Math.hypot(ax, az) || 1; speed *= (c.spd || 1) * (c.slowUntil > W.clock ? 1 - (c.slowK || 0.4) : 1); c.dx = ax / l * speed; c.dz = az / l * speed;
  }
  /* the dead that walk at night: each kind has its own body, speed, hitting power and tricks */
  const NIGHT = {
    zombie: { tier: 1, spd: 0.68, dmg: 2.3, skins: [0x8a9a78, 0x7d8c6e, 0x9a9a84], hair: 0x4a4a42, w: 60 },
    ghost: { tier: 2, spd: 0.85, dmg: 2.0, ghost: 1, skins: [0xc8dcff], hair: 0xc8dcff, w: 9 },
    spectre: { tier: 3, spd: 0.8, dmg: 2.2, ghost: 1, skins: [0x34384c], hair: 0x202230, w: 3.5 },
    wraith: { tier: 4, spd: 1.0, dmg: 1.25, skins: [0x2a2630], hair: 0x141218, w: 1.2 },
    abomination: { tier: 5, spd: 0.6, dmg: 4.2, rad: 0.55, skins: [0xb08a84, 0x9a7a72], hair: 0x3a2a28, w: 0.35 }
  };
  /* special moves, on a timer, while a night creature has someone to chase */
  function nightTricks(c, ai, dt) {
    if (c.slam) { const q = c.slam; if (W.clock >= q.at) { c.slam = null; if (c.alive && c.state === 'active' && W.clock < q.at + 1) { ev({ k: 'abil', id: c.id, a: 'slam', x: r2(q.x), z: r2(q.z), r: q.r }); ev({ k: 'thud', x: r2(q.x), z: r2(q.z), big: 1 });
        for (const o of [...W.chars.values()]) { if (!o.alive || o === c || o.team === 'undead' || o.race === 'undead') continue; const dx = o.x - q.x, dz = o.z - q.z, dd = Math.hypot(dx, dz); if (dd > q.r || dd < 0.01) continue; hurt(o, c, { dmg: 22 * (c.dunK || 1), kind: 'blunt', dism: 0, knock: 6, dx: dx / dd, dz: dz / dd, seg: 'torso' }); if (o.alive) knockDown(o, dx / dd, dz / dd, 7); } } } else { c.dx = c.dz = 0; } return; }
    const t = ai.target; c.abT -= dt; if (!t || !t.alive || c.abT > 0 || c.state !== 'active' || c.c.st !== 'idle') return; const d = Math.hypot(t.x - c.x, t.z - c.z);
    if (c.night === 'ghost' && d < 6) { c.abT = rand(8, 11); ev({ k: 'abil', id: c.id, a: 'wail', x: r2(c.x), z: r2(c.z) }); for (const o of W.chars.values()) if (o.alive && o.team !== 'undead' && Math.hypot(o.x - c.x, o.z - c.z) < 6) debuff(o, c, 3, 0.2, 0.3); }
    else if (c.night === 'spectre') { if (d < 3.5) { c.abT = rand(1.5, 3); const a = Math.atan2(c.x - t.x, c.z - t.z) + rand(-0.6, 0.6); for (let k = 6; k > 2; k--) { const x = c.x + Math.sin(a) * k, z = c.z + Math.cos(a) * k; if (freeAt(x, z) !== null) { ev({ k: 'abil', id: c.id, a: 'blinkout', x: r2(c.x), z: r2(c.z) }); c.x = x; c.z = z; ev({ k: 'tp', id: c.id }); break; } } }
      else if (d < 15 && losClear(c.x, c.z, t.x, t.z)) { c.abT = rand(2.2, 3.4); c.aimX = t.x; c.aimZ = t.z; c.aimY = t.y + 1.2; c.yaw = c.faceYaw = Math.atan2(t.x - c.x, t.z - c.z); fireProj(c, 'ice', 24, 12); ev({ k: 'cast', id: c.id, sp: 'frost' }); } }
    else if (c.night === 'wraith' && d < 9 && d > 2.5) { c.abT = rand(9, 13); ev({ k: 'abil', id: c.id, a: 'vanish' }); const a = t.yaw + Math.PI; const x = t.x + Math.sin(a) * 1.3, z = t.z + Math.cos(a) * 1.3; if (freeAt(x, z) !== null) { c.x = x; c.z = z; ev({ k: 'tp', id: c.id }); } c.hideUntil = W.clock + 1.2; }
    else if (c.night === 'abomination' && d < 3.4) { c.abT = rand(6, 8); c.slam = { at: W.clock + 1.3, x: c.x, z: c.z, r: 3.6 }; ev({ k: 'ring', x: r2(c.x), z: r2(c.z), r: 3.6, t: 1.3, zap: 0 }); c.dx = c.dz = 0; }   // a red ring on the ground shows where the slam will land; get out of it in time and it misses
  }
  function spawnNpc(kind, x, z, role) {
    const pr = kind === 'townsfolk' ? PRESETS.townsfolk(role.job) : PRESETS[kind]();
    const name = kind === 'civ' || kind === 'townsfolk' ? pick(NPC_NAMES) : kind === 'warden' ? 'Warden' : kind === 'guard' ? 'Guard ' + pick(NPC_NAMES) : kind === 'merc' ? 'Mercenary ' + pick(NPC_NAMES) : kind === 'knight' ? 'Black Knight' : kind === 'archer' ? 'Bandit Archer' : kind === 'mage' ? 'Rogue Mage' : kind === 'zombie' ? 'Zombie' : kind === 'ghost' ? 'Ghost' : kind === 'spectre' ? 'Spectre' : kind === 'wraith' ? 'Wraith' : kind === 'abomination' ? 'Abomination' : 'Bandit';
    const c = new Char({ kind: kind === 'townsfolk' ? 'civ' : kind, name: pr.name || name, team: pr.team, x, z, hp: pr.hp, equip: pr.equip, yaw: role && role.post ? role.post[2] : rand(-3, 3) });
    if (pr.race && S.RACES[pr.race]) { const R = S.RACES[pr.race]; c.race = pr.race; c.app = { race: pr.race, skin: pick(R.skins || SKINS), hair: pick(HAIRS), hairStyle: randi(0, 2), beard: pr.race === 'dwarf' || Math.random() < 0.2 }; }
    c.armed = pr.team !== 'civ'; if (NIGHT[kind]) { const N = NIGHT[kind]; c.zombie = true; c.night = kind; c.spd = N.spd; c.dmgMul = N.dmg; c.ghostly = !!N.ghost; c.rad = N.rad || c.rad; c.app = { race: kind, skin: pick(N.skins), hair: N.hair, hairStyle: kind === 'zombie' ? randi(0, 2) : 2, beard: false }; c.abT = rand(2, 5); }
    if (kind === 'townsfolk') { c.ai = new TownCivAI(c, role); if (role.job === 'vendor') { c.vendor = 'town'; c.name = 'Merchant ' + c.name; } }
    else if (kind === 'civ') c.ai = new CivAI(c);
    else c.ai = new FighterAI(c, Object.assign({}, pr, role ? { post: role.post, route: role.route, range: role.post ? 16 : 22 } : {}));
    return addChar(c);
  }
  /* ---------------- parties, duels and trades ---------------- */
  const DUEL_T = 300, PARTY_MAX = 6;
  const reqs = new Map(), duels = new Map(), parties = new Map(), trades = new Map();
  const pkey = (a, b) => [a, b].sort().join('|');
  const playerNamed = n => { for (const c of W.chars.values()) if (c.kind === 'player' && c.client && c.name === n) return c; return null; };
  const sendTo = (name, o) => { const c = playerNamed(name); if (c && c.client) send(c.client, o); };
  function duelOn(a, b) { const d = duels.get(pkey(a, b)); return !!d && d.until > W.clock; }
  function duelTouch(a, b) { const d = duels.get(pkey(a, b)); if (d) { d.until = W.clock + DUEL_T; for (const n of [a, b]) sendTo(n, { t: 'duel', with: n === a ? b : a, left: DUEL_T }); } }
  function partyOf(name) { for (const p of parties.values()) if (p.members.has(name)) return p; return null; }
  function partyLeave(name, quiet) {
    const p = partyOf(name); if (!p) return; p.members.delete(name); sendTo(name, { t: 'party', members: [] });
    for (const n of p.members) { if (!quiet) sendTo(n, { t: 'msg', text: `${name} left the party.`, cls: 'info' }); }
    if (p.members.size <= 1) { for (const n of p.members) sendTo(n, { t: 'party', members: [] }); parties.delete(p.id); }
  }
  function socialLeft(name) { partyLeave(name); for (const [k, d] of duels) if (k.split('|').includes(name)) duels.delete(k); const t = trades.get(name); if (t) tradeClose(t, `${name} left.`); for (const [k, r] of reqs) if (r.from === name || r.to === name) reqs.delete(k); }
  const KIND_NAME = { party: 'party', duel: 'duel', trade: 'trade', ride: 'ride' };
  function socialOp(c, m) {
    const kind = KIND_NAME[m.kind];
    if (m.op === 'leave') return partyLeave(c.name);
    if (m.op === 'recruit') { const n = W.chars.get(m.to); if (!n || Math.hypot(n.x - c.x, n.z - c.z) > 6) return; return recruit(c, n); }
    if (m.op === 'dismiss') { const n = W.chars.get(m.to); if (!n || n.companion !== c.name) return; removeChar(n); return c.msg(`${n.name} heads back to town.`, 'info'); }
    if (!kind) return;
    if (m.op === 'invite') {
      const t = W.chars.get(m.to); if (!t || t.kind !== 'player' || !t.client || t === c || !t.alive) return; if (Math.hypot(t.x - c.x, t.z - c.z) > 8) return c.msg('Get closer first.', 'info');
      if (kind === 'party') { const p = partyOf(c.name); if (p && p.members.has(t.name)) return c.msg(`${t.name} is already in your party.`, 'info'); if (p && p.members.size >= PARTY_MAX) return c.msg('Your party is full (6).', 'info'); if (partyOf(t.name)) return c.msg(`${t.name} is already in a party.`, 'info'); }
      if (kind === 'duel' && duelOn(c.name, t.name)) return c.msg(`You are already dueling ${t.name}.`, 'info');
      if (kind === 'trade' && (trades.has(c.name) || trades.has(t.name))) return c.msg('One of you is already trading.', 'info');
      if (kind === 'ride') { if (c.race !== 'centaur') return; if (c.rider) return c.msg('Someone is already riding you.', 'info'); if (t.race === 'centaur' || t.mount) return c.msg(`${t.name} can't ride you.`, 'info'); }
      reqs.set(`${c.name}>${t.name}:${kind}`, { kind, from: c.name, to: t.name, until: W.clock + 30 });
      send(t.client, { t: 'req', kind, from: c.name }); return c.msg(`Asked ${t.name} to ${kind === 'party' ? 'join your party' : kind === 'duel' ? 'duel' : kind === 'ride' ? 'climb on your back' : 'trade'}.`, 'info');
    }
    const key = `${m.from}>${c.name}:${kind}`, r = reqs.get(key); if (!r || r.until < W.clock) return c.msg('That request has expired.', 'info'); reqs.delete(key);
    const a = playerNamed(r.from); if (!a) return c.msg(`${r.from} is gone.`, 'info');
    if (m.op === 'decline') return a.msg(`${c.name} declined your ${kind} request.`, 'info');
    if (m.op !== 'accept') return;
    if (kind === 'ride') {
      if (a.race !== 'centaur' || a.rider || c.mount || !a.alive || a.state !== 'active' || c.state !== 'active' || c.carry || Math.hypot(a.x - c.x, a.z - c.z) > 8) return c.msg("You can't climb on right now.", 'info');
      c.mount = a.id; a.rider = c.id; c.x = a.x; c.z = a.z; c.vx = c.vz = 0; c.c.st = 'idle'; c.crouch = false; c.band = null; c.roll = null; c.climb = null;
      ev({ k: 'mount', id: c.id, h: a.id, yaw: r2(a.yaw), cen: 1 }); c.msg(`You climb onto ${a.name}'s back. They steer; F gets you off.`, 'good'); a.msg(`${c.name} is riding on your back.`, 'good'); return;
    }
    if (kind === 'party') {
      let p = partyOf(a.name); if (partyOf(c.name)) partyLeave(c.name, true); if (!p) { p = { id: newId(), members: new Set([a.name]) }; parties.set(p.id, p); } if (p.members.size >= PARTY_MAX) return c.msg('That party is full.', 'info');
      p.members.add(c.name); for (const n of p.members) sendTo(n, { t: 'msg', text: n === c.name ? `You joined ${a.name}'s party.` : `${c.name} joined the party.`, cls: 'good' }); partySync(); return;
    }
    if (kind === 'duel') { duels.set(pkey(a.name, c.name), { until: W.clock + DUEL_T }); for (const [x, y] of [[a, c], [c, a]]) { send(x.client, { t: 'duel', with: y.name, left: DUEL_T }); x.msg(`Duel with ${y.name}! You can fight without being flagged. It ends 5 minutes after the last hit.`, 'good'); } return; }
    if (kind === 'trade') { if (Math.hypot(a.x - c.x, a.z - c.z) > 8) return c.msg('Get closer to trade.', 'info'); const t = { a: a.name, b: c.name, off: { [a.name]: [], [c.name]: [] }, ok: { [a.name]: false, [c.name]: false } }; trades.set(a.name, t); trades.set(c.name, t); tradeSync(t); }
  }
  function tradeSync(t) {
    for (const n of [t.a, t.b]) { const o = n === t.a ? t.b : t.a, me = playerNamed(n), him = playerNamed(o); if (!me || !him) continue;
      send(me.client, { t: 'trade', with: o, mine: t.off[n].map(i => ({ idx: i, id: me.inv[i] && me.inv[i].id, n: me.inv[i] && me.inv[i].n })).filter(q => q.id), theirs: t.off[o].map(i => him.inv[i] && { id: him.inv[i].id, n: him.inv[i].n }).filter(Boolean), okMine: t.ok[n], okTheirs: t.ok[o] }); }
  }
  function tradeClose(t, why) { for (const n of [t.a, t.b]) { trades.delete(n); sendTo(n, { t: 'trade', closed: 1, why }); } }
  function tradeOp(c, m) {
    const t = trades.get(c.name); if (!t) return; const o = c.name === t.a ? t.b : t.a, other = playerNamed(o);
    if (m.op === 'cancel' || !other) return tradeClose(t, `${c.name} cancelled the trade.`);
    if (m.op === 'offer') { const i = m.idx | 0; if (!c.inv[i]) return; const L = t.off[c.name], k = L.indexOf(i); if (k >= 0) L.splice(k, 1); else L.push(i); t.ok[t.a] = t.ok[t.b] = false; return tradeSync(t); }
    if (m.op === 'accept') {
      t.ok[c.name] = true; if (!(t.ok[t.a] && t.ok[t.b])) return tradeSync(t);
      const A = playerNamed(t.a), B = playerNamed(t.b); if (!A || !B || Math.hypot(A.x - B.x, A.z - B.z) > 10) return tradeClose(t, 'You are too far apart.');
      const save = [A.inv.map(q => q && Object.assign({}, q)), B.inv.map(q => q && Object.assign({}, q))];
      const take = (P, L) => { const out = []; for (const i of L) { if (P.inv[i]) { out.push(P.inv[i]); P.inv[i] = null; } } return out; };
      const ga = take(A, t.off[t.a]), gb = take(B, t.off[t.b]); let fail = false;
      for (const q of ga) if (invPut(B, q)) fail = true; for (const q of gb) if (invPut(A, q)) fail = true;
      if (fail) { A.inv = save[0]; B.inv = save[1]; A.youDirty = B.youDirty = true; t.ok[t.a] = t.ok[t.b] = false; tradeSync(t); A.msg('Not enough room in someone\'s bags. Nothing was traded.', 'bad'); B.msg('Not enough room in someone\'s bags. Nothing was traded.', 'bad'); return; }
      A.youDirty = B.youDirty = true; tradeClose(t, 'Trade complete.'); A.msg(`Traded with ${B.name}.`, 'good'); B.msg(`Traded with ${A.name}.`, 'good');
    }
  }
  function partySync() {
    for (const p of parties.values()) { const L = []; for (const n of p.members) { const c = playerNamed(n); L.push(c ? { name: n, id: c.id, x: r2(c.x), z: r2(c.z), hp: Math.round(c.hp / c.maxHp * 100), dead: !c.alive } : { name: n, off: 1 }); } for (const n of p.members) sendTo(n, { t: 'party', members: L }); }
    for (const t of new Set(trades.values())) { const A = playerNamed(t.a), B = playerNamed(t.b); if (!A || !B || !A.alive || !B.alive || Math.hypot(A.x - B.x, A.z - B.z) > 10) tradeClose(t, 'The trade was cancelled (too far apart).'); }
    for (const [k, d] of duels) if (d.until <= W.clock) { duels.delete(k); for (const n of k.split('|')) sendTo(n, { t: 'duel', with: k.split('|').find(x => x !== n), left: 0 }); }
  }

  /* ---------------- coins, rings, companions, bandit groups ---------------- */
  const coinValue = c => invCount(c, 'gold_coin') + invCount(c, 'silver_coin') / 10;
  function payGold(c, gold) {
    if (coinValue(c) < gold) return false; let g = Math.min(gold, invCount(c, 'gold_coin')); invTake(c, 'gold_coin', g); let rest = gold - g;
    if (rest > 0) { const sv = Math.ceil(rest * 10); invTake(c, 'silver_coin', sv); } c.youDirty = true; return true;
  }
  const TROPHIES = ['knight_sigil', 'minotaur_horn', 'giant_tooth', 'eye_lens', 'centaur_hoof'];
  /* the jewelers' trade window: a few pieces for sale (new stock each day), trophies traded for a made-to-order piece, your jewelry bought back */
  const JEWEL_PRICE = [40, 90, 180, 360, 700];
  /* ring and necklace quality: every step up is much rarer; legendary is a fraction of a percent outside the hardest places.
     boost 0..1 shifts odds up a little for better sources (deeper dungeons, rarer trophies) */
  function jewelRoll(boost) { const b = clamp(boost || 0, 0, 1), w = [60 - 28 * b, 27 + 3 * b, 10 + 13 * b, 2.7 + 9.3 * b, 0.3 + 1.7 * b]; let r = Math.random() * w.reduce((a, q) => a + q, 0), t = 0; for (; t < 4 && r >= w[t]; t++) r -= w[t]; return t; }
  const jewelTier = id => { const m = /^(ring|neck)_(\d)_/.exec(id); return m ? +m[2] : -1; };
  function shopStock(npc) {
    const day = W.nightN || 0; if (npc.stock && npc.stockDay === day) return npc.stock;
    npc.stockDay = day; npc.stock = []; for (let i = 0; i < 4; i++) npc.stock.push(jewel(Math.random() < 0.4 ? 'neck' : 'ring', jewelRoll(0))); return npc.stock;
  }
  function shopOut(c, npc) {
    const stock = shopStock(npc).map(id => ({ id, price: JEWEL_PRICE[jewelTier(id)] })), trophies = TROPHIES.filter(t => invCount(c, t) > 0).map(t => ({ id: t, n: invCount(c, t) }));
    const sell = c.inv.map((s, i) => s && jewelTier(s.id) >= 0 ? { idx: i, id: s.id, price: Math.round(JEWEL_PRICE[jewelTier(s.id)] * 0.35) } : null).filter(Boolean);
    return { t: 'shop', id: npc.id, name: npc.name, stock, trophies, sell, gold: Math.floor(coinValue(c)) };
  }
  /* merchants and peddlers: basic goods for silver, and coin changed both ways (10 silver = 1 gold) */
  function vendorOut(c, npc) { if (npc.vendor === 'lane') return laneShopOut(c, npc); return { t: 'shop', kind: 'vendor', peddler: npc.vendor === 'peddler' ? 1 : 0, id: npc.id, name: npc.name, goods: npc.vendor === 'peddler' ? S.VENDOR_GOODS.concat(S.PEDDLER_GOODS) : S.VENDOR_GOODS, buys: npc.vendor === 'peddler' ? S.PEDDLER_BUYS.map(q => Object.assign({ have: invCount(c, q.id) }, q)) : undefined, silver: invCount(c, 'silver_coin'), gold: invCount(c, 'gold_coin') }; }
  function paySilver(c, s) {
    const sv = invCount(c, 'silver_coin'), gd = invCount(c, 'gold_coin'); if (sv + gd * 10 < s) return false;
    if (sv >= s) invTake(c, 'silver_coin', s); else { const need = s - sv, g = Math.ceil(need / 10); invTake(c, 'silver_coin', sv); invTake(c, 'gold_coin', g); const ch = g * 10 - need; if (ch) giveOrDrop(c, 'silver_coin', ch); }
    c.youDirty = true; return true;
  }
  function giveOrDrop(c, id, n) { const left = invAdd(c, id, n); if (left > 0) { const p = frontPos(c); for (let k = 0; k < (ITEMS[id] && ITEMS[id].stack > 1 ? 1 : left); k++) { const it = spawnItem(id, p.x, 1, p.z, rand(-0.5, 0.5), 1, rand(-0.5, 0.5)); if (it && ITEMS[id] && ITEMS[id].stack > 1) it.n = left; } c.msg('Your bags are full: the rest is on the ground.', 'info'); } }
  function vendorOp(c, npc, m) {
    if (m.op === 'vsell' && npc.vendor === 'peddler') { const B = S.PEDDLER_BUYS.find(q => q.id === m.item); if (!B) return; const lots = Math.min(Math.floor(invCount(c, B.id) / B.n), m.all ? 999 : 1); if (lots < 1) return c.msg(`He takes ${ITEMS[B.id].name.toLowerCase()} ${B.n} at a time.`, 'info', 'shop'); invTake(c, B.id, lots * B.n); giveOrDrop(c, 'silver_coin', lots * B.s); return c.msg(`${npc.name} takes ${lots * B.n} ${ITEMS[B.id].name.toLowerCase()} for ${lots * B.s} silver.`, 'good', 'shop'); }
    if (m.op === 'vbuy') { const G = (npc.vendor === 'peddler' ? S.VENDOR_GOODS.concat(S.PEDDLER_GOODS) : S.VENDOR_GOODS)[m.i | 0]; if (!G) return; const k = Math.max(1, Math.min(10, m.n | 0 || 1)), cost = G.s * k; if (!paySilver(c, cost)) return c.msg(`That costs ${cost} silver; you have ${invCount(c, 'silver_coin') + invCount(c, 'gold_coin') * 10} silver's worth.`, 'info', 'shop');
      giveOrDrop(c, G.id, G.n * k); return c.msg(`You buy ${ITEMS[G.id].name}${G.n * k > 1 ? ' ×' + G.n * k : ''} for ${cost} silver.`, 'good', 'shop'); }
    if (m.op === 'xchg') {
      if (m.dir === 'g2s') { const g = Math.min(invCount(c, 'gold_coin'), m.all ? 99 : 1); if (!g) return c.msg('You have no gold to change.', 'info', 'shop'); invTake(c, 'gold_coin', g); giveOrDrop(c, 'silver_coin', g * 10); return c.msg(`${npc.name} changes ${g} gold into ${g * 10} silver.`, 'good', 'shop'); }
      const g = Math.min(Math.floor(invCount(c, 'silver_coin') / 10), m.all ? 9999 : 1); if (!g) return c.msg('You need 10 silver for each gold coin.', 'info', 'shop'); invTake(c, 'silver_coin', g * 10); giveOrDrop(c, 'gold_coin', g); return c.msg(`${npc.name} changes ${g * 10} silver into ${g} gold.`, 'good', 'shop'); }
  }
  /* a traveling peddler now and then walks out to a player's camp, trades a while, and moves on */
  class PeddlerAI extends CivAI {
    constructor(c, camp, out, more) { super(c); this.camp = camp; this.out = out; this.stops = more || []; this.phase = 'go'; this.until = 0; this.end = W.clock + S.PEDDLE.life + this.stops.length * 480; }
    update(dt) {
      const c = this.c; if (c.state !== 'active') return;
      if (W.clock > this.end && this.phase !== 'leave') this.phase = 'leave';
      for (const f of W.fear) if (f.t > this.lastFear && Math.hypot(f.x - c.x, f.z - c.z) < f.r) this.fear(f.x, f.z);
      if (this.mode === 'flee' || this.mode === 'cower') return super.update(dt); this.lastFear = W.clock; c.panic = false; c.cower = false;
      if (this.phase === 'go') { if (Math.hypot(this.camp.x - c.x, this.camp.z - c.z) < 1.9 || W.clock > (this.goBy || (this.goBy = W.clock + 420))) { this.goBy = 0; this.phase = 'trade'; this.until = W.clock + (this.camp.hw ? 50 : this.stops.length ? 150 : S.PEDDLE.stay); c.dx = c.dz = 0; if (this.camp.hw) { if (Math.hypot(this.camp.x - c.x, this.camp.z - c.z) < 12) hwTrade(c); } else { const o = settlerOnline(this.camp.owner); if (o) o.msg(`${c.name} has set out his wares at your camp. Press F next to him to trade: he sells ore and takes wheat, hides and other goods. He moves on in a few minutes.`, 'good', 'shop'); } } else pathSteer(c, this, this.camp.x, this.camp.z, 2.3); }
      else if (this.phase === 'trade') { c.dx = c.dz = 0; let nb = null, bd = 8; for (const p of charsNear(c.x, c.z, 8)) if (p.client && p.alive) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bd) { bd = d; nb = p; } } if (nb) c.faceYaw = Math.atan2(nb.x - c.x, nb.z - c.z); if (W.clock > this.until) { if (this.stops.length && W.clock < this.end) { this.camp = this.stops.shift(); this.phase = 'go'; this.goBy = 0; } else this.phase = 'leave'; } }
      else { if (Math.hypot(this.out.x - c.x, this.out.z - c.z) < 2 || W.clock > this.end + 120) { removeChar(c); return; } pathSteer(c, this, this.out.x, this.out.z, 1.5); }
      if (Math.hypot(c.dx, c.dz) > 0.3) c.faceYaw = Math.atan2(c.dx, c.dz);
    }
  }
  const CAMP_TYPES = new Set(['campfire', 'town_banner', 'claim_tower', 'bed', 'chest', 'guildstone']);
  function stepPeddler() {
    const cur = W.peddler && W.chars.get(W.peddler); if (cur && cur.alive) return; W.peddler = 0;
    if (!W.peddlerAt) W.peddlerAt = W.clock + S.PEDDLE.first; if (W.clock < W.peddlerAt) return; W.peddlerAt = W.clock + 60;
    const cands = [];
    for (const p of W.chars.values()) { if (!p.client || !p.alive || p.state !== 'active' || p.x > S.DUN.x || Math.hypot(p.x - S.TC.x, p.z - S.TC.z) < S.TOWN_HALF + 40 || S.settlementAt(p.x, p.z, 10)) continue;
      let camp = null, bd = S.PEDDLE.near; for (const st of W.structs.values()) { if (!st.built || !CAMP_TYPES.has(st.type) || !st.owner || !sameSide(st.owner, p.name)) continue; const d = Math.hypot(st.x - p.x, st.z - p.z); if (d < bd) { bd = d; camp = st; } } if (camp) cands.push({ p, camp }); }
    // every other active tile is on his round too: the towers of people who are online, and the Hearthwardens' village
    const stops = cands.map(q => ({ x: q.camp.x, z: q.camp.z, r: q.camp.r, owner: q.p.name }));
    for (const st of W.structs.values()) { if (st.type !== 'claim_tower' || !st.built || !st.owner || st.owner === HW || st.moba || !settlerOnline(st.owner) || stops.some(q => Math.hypot(q.x - st.x, q.z - st.z) < 45)) continue; stops.push({ x: st.x, z: st.z, r: st.r, owner: st.owner }); }
    { const H = W.hw, sp = H && !H.dead && H.claimed && hwBuilt(H.sp); if (sp && [...clients].some(cl => cl.charId)) stops.push({ x: sp.x, z: sp.z, r: sp.r, owner: HW, hw: true }); }
    if (!stops.length) return; if (!cands.length) { const q = stops.find(o => !o.hw) || stops[0]; cands.push({ p: settlerOnline(q.owner) || { name: q.owner, msg() {} }, camp: q }); }
    const { p, camp } = pick(cands);
    let from = null; for (let k = 0; k < 30 && !from; k++) { const a = rand(0, 6.28), r = rand(36, 46), x = camp.x + Math.cos(a) * r, z = camp.z + Math.sin(a) * r; if (S.inWorld(x, z, 4) && S.waterDepth(x, z) < -0.2 && freeAt(x, z) !== null) from = { x, z, a }; } if (!from) return;
    const stand = { x: camp.x + Math.cos(from.a) * (camp.r + 1.6), z: camp.z + Math.sin(from.a) * (camp.r + 1.6), owner: p.name };
    const c = spawnNpc('townsfolk', from.x, from.z, { job: 'trader', home: null }); c.name = 'Peddler ' + c.name.split(' ').pop(); c.vendor = 'peddler'; const more = []; { let cur = stand; const left = stops.filter(q => Math.hypot(q.x - camp.x, q.z - camp.z) > 20); while (left.length && more.length < 5) { left.sort((a, b) => Math.hypot(a.x - cur.x, a.z - cur.z) - Math.hypot(b.x - cur.x, b.z - cur.z)); const q = left.shift(), a = Math.atan2(cur.z - q.z, cur.x - q.x); cur = { x: q.x + Math.cos(a) * ((q.r || 1) + 1.6), z: q.z + Math.sin(a) * ((q.r || 1) + 1.6), owner: q.owner, hw: q.hw }; more.push(cur); } }
    c.ai = new PeddlerAI(c, stand, { x: from.x, z: from.z }, more); if (camp.hw) stand.hw = true;
    W.peddler = c.id; W.peddlerAt = W.clock + rand(S.PEDDLE.gap[0], S.PEDDLE.gap[1]) + S.PEDDLE.stay; lookChanged(c);
    p.msg(`A traveling peddler is on his way to your camp with bread, bandages, supplies and ore. He takes wheat, hides and other goods in trade.`, 'info', 'shop');
  }
  function shopOpen(c, npc) { c.shopId = npc.id; send(c.client, shopOut(c, npc)); }
  function shopOp(c, m) {
    const npc = W.chars.get(m.id); if (!npc || !npc.alive || c.shopId !== npc.id || Math.hypot(npc.x - c.x, npc.z - c.z) > 4) return send(c.client, { t: 'shop', close: 1 });
    if (npc.vendor === 'alchemist') return alchOp(c, npc, m);
    if (npc.vendor === 'lane') { laneShopOp(c, npc, m); return send(c.client, vendorOut(c, npc)); }
    if (npc.vendor) { vendorOp(c, npc, m); c.youDirty = true; return send(c.client, vendorOut(c, npc)); }
    if (m.op === 'buy') { const st = shopStock(npc), i = st.indexOf(m.item); if (i < 0) return; const pr = JEWEL_PRICE[jewelTier(m.item)]; if (!payGold(c, pr)) return c.msg(`That costs ${pr} gold; you have ${Math.floor(coinValue(c))}.`, 'info', 'shop'); if (invAdd(c, m.item, 1)) { const p = frontPos(c); spawnItem(m.item, p.x, 1, p.z, 0, 1, 0); } st.splice(i, 1); c.msg(`You buy the ${ITEMS[m.item].name} for ${pr} gold.`, 'good', 'shop'); }
    else if (m.op === 'sell') { const s = c.inv[m.idx]; if (!s || jewelTier(s.id) < 0) return; const pr = Math.round(JEWEL_PRICE[jewelTier(s.id)] * 0.35); c.inv[m.idx] = null; invAdd(c, 'gold_coin', pr); c.msg(`${npc.name} buys your ${ITEMS[s.id].name} for ${pr} gold.`, 'good', 'shop'); }
    else if (m.op === 'trophy') { if (!TROPHIES.includes(m.item) || !invCount(c, m.item)) return; jeweler(c, npc, m.item); }
    else return;
    c.youDirty = true; send(c.client, shopOut(c, npc));
  }
  function jeweler(c, npc, want) {
    const tr = want || TROPHIES.find(t => invCount(c, t) > 0); if (!tr) return c.msg(`${npc.name}: "Bring me a trophy from one of the boss camps and I'll make you a ring worth having."`, 'info', 'jew');
    invTake(c, tr, 1); const tier = jewelRoll(tr === 'knight_sigil' ? 0.1 : 0.45);
    const id = jewel(Math.random() < 0.4 ? 'neck' : 'ring', tier); const d = ITEMS[id]; if (invAdd(c, id, 1)) { const p = frontPos(c); spawnItem(id, p.x, 1, p.z, 0, 1, 0); }
    c.youDirty = true; c.msg(`${npc.name} trades your ${ITEMS[tr].name.toLowerCase()} for a ${d.name}: ${S.describeRing(d.ring)}.`, 'good'); if (tier >= 3) broadcastMsg(`${c.name} got a ${d.name}!`, 'good');
  }
  const COMPANION_MAX = 2, RECRUIT_GOLD = 100;
  const companionsOf = name => [...W.chars.values()].filter(m => m.companion === name && m.alive);
  function companionsAssist(t, a) {
    // when you are hit, your companions go after the attacker; when you hit something, they help
    if (t.kind === 'player') for (const m of companionsOf(t.name)) if (a !== m && a.companion !== t.name) m.ai.target = a;
    if (a.kind === 'player' && t.companion !== a.name) for (const m of companionsOf(a.name)) if (t !== m) m.ai.target = t;
    if (t.companion && a.companion !== t.companion && a.name !== t.companion) t.ai.target = a;
  }
  class CompanionAI {
    constructor(c, owner) { this.c = c; this.owner = owner; this.target = null; this.stay = false; this.scanT = 0; this.fighter = new FighterAI(c, { skill: 0.55, windup: 0.6, aggr: 1.1 }); }
    onHit(a) { if (a && a.alive && a !== this.c && a.name !== this.owner && a.companion !== this.owner) this.target = a; }
    onMaimed() { this.fighter.onMaimed(); }
    update(dt) {
      const c = this.c, o = playerNamed(this.owner); if (!o) { c.dx = c.dz = 0; return; }
      const t = this.target; if (t && (!t.alive || !W.chars.has(t.id) || Math.hypot(t.x - o.x, t.z - o.z) > 22)) this.target = null;
      this.scanT -= dt; if (!this.target && this.scanT <= 0) { this.scanT = 0.6; let best = null, bd = 9; for (const e of W.chars.values()) { if (!e.alive || e === c) continue; const hostile = (e.team === 'bandit' && !e.companion) || (e.sp === 'lion' && !e.owner && e.ai && e.ai.target && (e.ai.target === o || e.ai.target === c)); if (!hostile) continue; const d = Math.hypot(e.x - c.x, e.z - c.z); if (d < bd) { bd = d; best = e; } } this.target = best; }
      if (this.target && unseenBy(c, this.target)) this.target = null;
      if (this.target) { const f = this.fighter; f.target = this.target; f.re = 1; f.update(dt); return; }
      setBlock(c, false); const d = Math.hypot(o.x - c.x, o.z - c.z);
      const catchUp = () => { const p = spawnPoint(o.x, o.z, 1.5, 3); ev({ k: 'zdust', x: r2(c.x), z: r2(c.z) }); c.x = p.x; c.z = p.z; c.y = c.gy = S.terrainH(p.x, p.z); c.vx = c.vz = 0; ev({ k: 'tp', id: c.id }); this.stuckT = 0; this.path = null; this.pathT = undefined; };
      if (d > 40 || (o.x > S.DUN.x) !== (c.x > S.DUN.x)) return catchUp();
      if (!this.stay && d > 3) {
        // stuck on a cliff, a wall or a rock: try to go round, then slip back to the owner's side
        this.chkT = (this.chkT || 0) + dt; if (this.chkT >= 0.8) { this.chkT = 0; if (this.chkD != null && this.chkD - d < 0.35) this.stuckT = (this.stuckT || 0) + 0.8; else this.stuckT = 0; this.chkD = d; }
        if (this.sideT > 0) { this.sideT -= dt; steer(c, this.sdx, this.sdz, 2.6); c.faceYaw = Math.atan2(c.dx, c.dz); return; }
        if (this.stuckT > 1.2 && !this.sided) { this.sided = true; const a = Math.atan2(o.x - c.x, o.z - c.z) + (Math.random() < 0.5 ? 1.6 : -1.6); this.sdx = Math.sin(a); this.sdz = Math.cos(a); this.sideT = 0.9; this.path = null; this.pathT = undefined; return; }
        if (this.stuckT > 3.5 || (this.stuckT > 2 && !this.path && !losClear(c.x, c.z, o.x, o.z))) { this.sided = false; return catchUp(); }
        if (this.stuckT < 0.2) this.sided = false;
        pathSteer(c, this, o.x, o.z, d > 8 ? 4.3 : 2.2); c.faceYaw = Math.atan2(c.dx, c.dz);
      } else { c.dx = c.dz = 0; this.stuckT = 0; }
    }
  }
  function spawnCompanion(owner, cm) {
    const p = spawnPoint(owner.x, owner.z, 1.5, 3); const c = new Char({ kind: 'civ', name: cm.name, team: 'civ', x: p.x, z: p.z, hp: 110, app: cm.app, equip: { main: 'spear', chest: 'jerkin', head: 'cap_leather', legs: 'pants_leather', feet: 'boots' } });
    c.companion = owner.name; c.armed = true; c.ai = new CompanionAI(c, owner.name); { const k = (owner.mods && owner.mods.comp) || 0; if (k) { c.maxHp = c.hp = Math.round(c.maxHp * (1 + k)); c.dmgMul = 1 + k; } } addChar(c); return c;
  }
  function recruit(c, npc) {
    if (!npc || !npc.alive || !(npc.ai instanceof TownCivAI)) return c.msg('Only townsfolk can be recruited.', 'info');
    if (companionsOf(c.name).length >= COMPANION_MAX) return c.msg(`You can lead at most ${COMPANION_MAX} companions.`, 'info');
    const price = Math.round(RECRUIT_GOLD * (1 - Math.min(0.5, (c.mods && c.mods.price) || 0))); if (!payGold(c, price)) return c.msg(`Recruiting costs ${price} gold (10 silver count as 1 gold). You have ${Math.floor(coinValue(c))}.`, 'info');
    const role = (W.roles || []).find(r => r.id === npc.id); if (role) { role.id = 0; role.respawnAt = W.clock + 120; }
    const cm = { name: npc.name, app: npc.app }; removeChar(npc); spawnCompanion(c, cm); c.msg(`${cm.name} joins you as a companion. F on them: stay or follow.`, 'good');
  }
  function companionDied(t) { const own = playerNamed(t.companion); if (own) own.msg(`${t.name}, your companion, has died.`, 'bad'); }
  function saveCompanions(name) { const L = companionsOf(name); if (W.profiles[name]) W.profiles[name].companions = L.map(m => ({ name: m.name, app: m.app })); for (const m of L) removeChar(m); }
  // bandit groups roam the wilds and come back elsewhere after they are wiped out
  const BANDS = 44; const bands = [];   // 16 on the mainland, 16 in the western lands, 8 roaming the southern landmasses and islands (every island also has residents of its own: stepIsleLife)
  /* night zombies: they claw out of the ground near people in the dark, never in firelight or by town, and burn away at dawn */
  // night spawns: fewer and further out than before; a lit fire is a safe camp (nothing rises within fireR of it, and nobody standing near one gets hunted)
  const Z = { perPlayer: 3, max: 36, near: [22, 32], lightR: 14, fireR: 32, fireSafe: 26, townR: 55, chance: 0.2 };
  function fireNear(x, z, r) { for (const st of W.structs.values()) if (st.built && st.fuel > 0 && S.FIRES[st.type] && !S.FIRES[st.type].needFire && Math.abs(st.x - x) < r && Math.hypot(st.x - x, st.z - z) < r) return true; return false; }
  function lightNear(x, z, r) {
    for (const st of W.structs.values()) if (st.built && st.fuel > 0 && S.FIRES[st.type] && !S.FIRES[st.type].needFire && Math.hypot(st.x - x, st.z - z) < r) return true;
    for (const c of W.chars.values()) if (c.alive && c.equip.off === 'torch' && Math.hypot(c.x - x, c.z - z) < r - 4) return true;
    return false;
  }
  /* ---------------- blood moon: every few nights the dead march on settlements ---------------- */
  const BM = { every: 5, waves: 3, gap: 75 };
  /* how hard a raid is: Basic is the ordinary blood moon. k scales the numbers, tier the share of worse things than zombies, hp their toughness.
     The debug command "raid <level>" sets it for the next night (and makes sure that night is a blood moon). */
  const RAID_LV = [{ n: 'Basic', k: 1, waves: 3, tier: 1, hp: 1 }, { n: 'Hard', k: 1.5, waves: 4, tier: 1.8, hp: 1.25 }, { n: 'Brutal', k: 2.2, waves: 5, tier: 2.8, hp: 1.6 }, { n: 'Nightmare', k: 3, waves: 6, tier: 4, hp: 2 }, { n: 'Insane', k: 4, waves: 7, tier: 6, hp: 2.6 }];
  const raidLv = () => RAID_LV[(W.blood && W.blood.lv) || 0] || RAID_LV[0];
  const structMaxHp = st => { if (st.type === 'guard_post') return fortLv(st.fort).php; if (st.type === 'claim_tower') return S.TOWER_HP; return S.structHp(st.type); };
  function startBlood() {
    W.blood = { raids: [], lv: W.raidNext || 0 }; W.raidNext = 0; W.forceBlood = false; if (W.blood.lv) broadcastMsg(`This raid is ${RAID_LV[W.blood.lv].n.toLowerCase()}: ${RAID_LV[W.blood.lv].waves} waves.`, 'bad');
    broadcastMsg('The moon rises red. Tonight the dead march on the settlements: light fires, close your gates and stand together.', 'bad'); ev({ k: 'blood', on: 1 });
    for (const c of W.chars.values()) if (c.kind === 'player') c.youDirty = true;
    for (const F of FORTS) { const T = W.forts[F.id]; if (!T.owner) continue; const P = partyOf(T.owner); if (settlerOnline(T.owner) || (P && [...P.members].some(n => settlerOnline(n)))) { W.blood.raids.push({ b: { id: 'fort:' + F.id, fort: F.id, x: F.cx, z: F.cz, owner: T.owner, town: true }, wave: 0, next: W.clock + 30, mobs: [], done: false, killed: 0 }); broadcastMsg(`The dead will march on ${T.owner}'s ${F.name} tonight.`, 'bad'); } }
    for (const b of banners()) { const P = partyOf(b.owner); if (!settlerOnline(b.owner) && !(P && [...P.members].some(n => settlerOnline(n)))) continue; W.blood.raids.push({ b, wave: 0, next: W.clock + 25, mobs: [], done: false, killed: 0 }); const o = settlerOnline(b.owner); if (o) o.msg(`Your settlement will be attacked tonight. ${raidLv().waves} waves are coming.`, 'bad'); }
  }
  function endBlood() {
    if (!W.blood) return; W.blood = null; ev({ k: 'blood', on: 0 }); broadcastMsg('The blood moon sets.', 'info');
    for (const c of W.chars.values()) if (c.kind === 'player') c.youDirty = true;
    for (const st of W.structs.values()) if (st.hp != null) { st.hp = null; ev({ k: 'struct', s: structOut(st) }); }
  }
  const defendersOf = b => [...W.chars.values()].filter(p => p.kind === 'player' && p.alive && Math.hypot(p.x - b.x, p.z - b.z) < (b.town ? S.FORT_R : S.SETTLE.r) + 25);
  function spawnRaidWave(R) {
    const LV = raidLv(), b = R.b, def = defendersOf(b).length, n = Math.round((b.town ? Math.min(22, 6 + 2 * def + R.wave * 3) : Math.min(16, 4 + 2 * def + R.wave * 2)) * LV.k), groups = (b.town ? 3 : 2) + (R.wave > 0 ? 1 : 0) + (LV.k > 2 ? 1 : 0);
    const pool = Object.keys(NIGHT).map(k => [k, NIGHT[k].w * (NIGHT[k].tier <= 1 ? 1 : (0.5 + R.wave * 1.2) * LV.tier)]), tot = pool.reduce((a, q) => a + q[1], 0);
    let made = 0;
    for (let g = 0; g < groups; g++) { const a0 = rand(0, 6.28);
      for (let i = 0; i < Math.ceil(n / groups) && made < n; i++) { let spot = null;
        for (let k = 0; k < 14 && !spot; k++) { const a = a0 + rand(-0.35, 0.35), d = (b.town ? S.FORT_R + 8 : S.SETTLE.r + 6) + rand(0, 8), x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d; if (!S.inWorld(x, z, 6) || (!b.town && Math.hypot(x, z) < Z.townR) || freeAt(x, z) === null || S.waterDepth(x, z) > 0.2) continue; spot = { x, z }; }
        if (!spot) continue; let rr = Math.random() * tot, kind = 'zombie'; for (const [k, w] of pool) { rr -= w; if (rr <= 0) { kind = k; break; } }
        const m = spawnNpc(kind, spot.x, spot.z, null); if (LV.hp !== 1) { m.maxHp = m.hp = Math.round(m.maxHp * LV.hp); m.dmgMul = (m.dmgMul || 1) * (1 + (LV.hp - 1) * 0.5); } m.raid = R; m.ai.post = [b.x, b.z, 0]; m.ai.range = 30; m.ai.leash = 300; m.rpos = { x: m.x, z: m.z, t: W.clock }; R.mobs.push(m.id); made++; ev({ k: 'zdust', x: r2(spot.x), z: r2(spot.z), rise: 1 }); } }
    if (!made) { R.next = W.clock + 5; return; } R.wave++; R.next = W.clock + BM.gap;
    for (const p of defendersOf(b)) p.msg(R.wave < LV.waves ? `Blood moon: wave ${R.wave} of ${LV.waves} is at the gates (${made}).` : `Blood moon: the last wave is here (${made}).`, 'bad', 'raid');
  }
  /* raiders that are stuck at a wall, fence or closed door break it down */
  function raidBash(m) {
    const R = m.raid, b = R.b; const p = m.rpos; if (W.clock - p.t < 1.4) return; const moved = Math.hypot(m.x - p.x, m.z - p.z); m.rpos = { x: m.x, z: m.z, t: W.clock };
    const t = m.ai.target; const goal = t && t.alive ? t : b; if (moved > 0.5 || Math.hypot(goal.x - m.x, goal.z - m.z) < 2.2) { m.bashing = null; return; }
    let best = null, bd = 2.4; for (const st of W.structs.values()) { if (!st.built || !structMaxHp(st) || Math.abs(st.x - m.x) > 5 || Math.abs(st.z - m.z) > 5) continue; const dr = S.isDoorPiece(st.type) ? 1.8 : 0; for (const o of st.boxes || []) { const qx = clamp(m.x, o.x0, o.x1), qz = clamp(m.z, o.z0, o.z1), d = Math.hypot(m.x - qx, m.z - qz) - dr; if (d < bd) { bd = d; best = st; } } }   // they go for a door or gate if one is close: walls are much tougher
    m.bashing = best; if (best) m.rpos.t = W.clock - 1.0;
  }
  function stepRaidBash(dt) {
    if (!W.blood) return;
    for (const R of W.blood.raids) for (const id of R.mobs) raidBashStep(W.chars.get(id));
  }
  function raidBashStep(m) {
    { if (!m || !m.alive || m.dorm || m.state !== 'active') return; raidBash(m); const st = m.bashing; if (!st || !W.structs.has(st.id)) { m.bashing = null; return; }
      if (st.owner === HW && m.team === 'warden') { m.bashing = null; return; }
      if ((m.bashAt || 0) > W.clock) return; m.bashAt = W.clock + rand(1.1, 1.5); m.faceYaw = m.yaw = Math.atan2(st.x - m.x, st.z - m.z); m.dx = m.dz = 0;
      if (st.type === 'guard_post') { damagePost(st, m, 10 * (m.dmgMul || 1) * (m.night === 'abomination' ? 3 : 1)); return; }
      const mx = structMaxHp(st); st.hp = (st.hp == null ? mx : st.hp) - 30 * (m.dmgMul || 1) * (m.night === 'abomination' ? 3 : 1); st.hitAt = W.clock; ev({ k: 'bash', id: st.id, a: m.id, x: r2(st.x), z: r2(st.z) });
      if (st.hp <= 0) breakStruct(st); else if (Math.random() < 0.35) ev({ k: 'struct', s: structOut(st) }); }
  }
  /* fire: wooden walls, fences, doors, gates and guard posts burn when a fire arrow sticks in them; a bucket of water puts it out */
  const FIRE_BURNS = false;   // buildings do not catch fire for now: a fire arrow or bolt just hits harder
  const burnable = st => { const B = BUILDS[st.type]; return st.built && structMaxHp(st) > 0 && B.mat !== 'brick'; };
  function ignite(st, by) {
    if (!burnable(st)) return; if (by && by.kind === 'player' && st.type !== 'guard_post' && st.type !== 'claim_tower' && st.owner && !st.town && !sameSide(st.owner, by.name)) flag(by, 'arson');
    const was = st.burnUntil > W.clock; st.burnUntil = Math.max(st.burnUntil || 0, W.clock) + (was ? 8 : 22); st.burnBy = by ? by.id : 0; if (st.hp == null) st.hp = structMaxHp(st);
    if (!was) { ev({ k: 'struct', s: structOut(st) }); const o = st.owner && settlerOnline(st.owner); if (o && o !== by) o.msg(`Your ${BUILDS[st.type].name.toLowerCase()} is on fire! Douse it with a bucket of water (F).`, 'bad', 'fire'); }
  }
  function stepBurning() {
    for (const st of [...W.structs.values()]) {
      if (st.burnUntil > W.clock) { if (!st.built) { st.burnUntil = 0; continue; } const by = W.chars.get(st.burnBy); if (st.type === 'guard_post') damagePost(st, by && by.kind === 'player' ? by : null, 14); else if (st.type === 'claim_tower') damageTower(st, by && by.kind === 'player' ? by : null, 14); else { st.hp -= 20; st.hitAt = W.clock; if (st.hp <= 0) breakStruct(st, by && by.kind === 'player' ? by : null, 'fire'); else if (Math.random() < 0.25) ev({ k: 'struct', s: structOut(st) }); } }
      else if (st.burnUntil) { st.burnUntil = 0; ev({ k: 'struct', s: structOut(st) }); }
      else if (st.hp != null && !W.blood && !st.moba && st.built && W.clock - (st.hitAt || 0) > 45) { st.hp += 2; if (st.hp >= structMaxHp(st)) st.hp = null; if (Math.random() < 0.05 || st.hp == null) ev({ k: 'struct', s: structOut(st) }); }
    }
  }
  function douse(c) { const st = [...W.structs.values()].find(s => s.burnUntil > W.clock && Math.hypot(s.x - c.x, s.z - c.z) < 3); if (!st) return false; const i = c.inv.findIndex(s => s && s.id === 'bucket_water'); if (i < 0) { c.msg('It is burning! You need a bucket of water to put it out.', 'bad', 'fire'); return true; } c.inv[i] = { id: 'bucket', n: 1 }; st.burnUntil = 0; c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); ev({ k: 'splash', x: r2(st.x), z: r2(st.z) }); c.msg('You put the fire out.', 'good', 'fire'); return true; }
  /* a blow or a shot against a wall, fence, door or gate that is not yours. Returns true if it landed. */
  function damageStruct(st, a, dmg) {
    const mx = structMaxHp(st); if (!mx || !st.built || st.town || !(dmg > 0)) return false; const B = BUILDS[st.type], what = B.pal ? (B.pal.gate ? 'gate' : 'palisade') : B.shape === 'doorway' ? 'door' : B.shape === 'gate' ? 'gate' : B.shape === 'fence' ? 'fence' : 'wall';
    if (a && a.kind === 'player') { if (!st.owner || sameSide(st.owner, a.name)) return false; if (st.owner === HW) hwProvoke(a); else flag(a, `breaking down ${st.owner}'s ${what}`); }
    st.hp = (st.hp == null ? mx : st.hp) - dmg; st.hitAt = W.clock; ev({ k: 'bash', id: st.id, a: a ? a.id : 0, x: r2(st.x), z: r2(st.z), hp: Math.max(0, Math.round(st.hp)), mx });
    if (st.owner && W.clock - (st.warnAt || 0) > 45) { st.warnAt = W.clock; const o = settlerOnline(st.owner); if (o && o !== a) o.msg(`Your ${what} is under attack${a && a.name ? ' by ' + a.name : ''}!`, 'bad', 'stratk'); }
    if (st.hp <= 0) breakStruct(st, a); else ev({ k: 'struct', s: structOut(st) }); return true;
  }
  function breakStruct(st, by, how) {
    const B = BUILDS[st.type]; if (st.pen) penSpill(st); W.structs.delete(st.id); if (st.ship) { const sh = shipByKey(st.ship); if (sh) shipExtras(sh); } navDirty(st.x, st.z, 4); ev({ k: 'sgone', id: st.id }); ev({ k: 'thud', x: r2(st.x), z: r2(st.z), big: 1 });
    for (const [k, n] of Object.entries(B.needs)) { const r = Math.floor(n / 3); for (let i = 0; i < Math.min(r, 4); i++) spawnItem(k, st.x + rand(-0.8, 0.8), 0.5, st.z + rand(-0.8, 0.8), rand(-1, 1), 1.5, rand(-1, 1)); }
    const o = st.owner && settlerOnline(st.owner); if (o && o !== by) o.msg(how === 'fire' ? `Your ${B.name.toLowerCase()} has burned down${by && by.name ? ' (' + by.name + ' set the fire)' : ''}!` : by && by.name ? `${by.name} broke down your ${B.name.toLowerCase()}!` : `The dead broke through your ${B.name.toLowerCase()}!`, 'bad', 'broke'); if (by && by.kind === 'player' && by.msg) by.msg(`${st.owner ? st.owner + "'s " : 'The '}${B.name.toLowerCase()} ${how === 'fire' ? 'burns down' : 'comes down'}.`, 'good', 'broke');
  }
  function stepBlood() {
    const night = isNight(); if (W.wasNightBM === undefined) W.wasNightBM = night;
    if (night && !W.wasNightBM) { W.wasNightBM = true; W.nightN = (W.nightN || 0) + 1; if (W.forceBlood || W.nightN % BM.every === 0) startBlood(); }
    else if (!night && W.wasNightBM) { W.wasNightBM = false; endBlood(); }
    if (!W.blood) return;
    for (const R of W.blood.raids) { if (R.done) continue; R.mobs = R.mobs.filter(id => { const m = W.chars.get(id); return m && m.alive; });
      if (!R.b.town && !W.structs.has(R.b.id)) { R.done = true; continue; } if (R.b.town && W.forts[R.b.fort].owner !== R.b.owner) { R.done = true; continue; }
      const near = defendersOf(R.b).length;
      // nobody there to defend it: after 30 s the dead wander off, and the next wave waits for someone to come back
      if (near) R.awaySince = 0; else if (!R.awaySince) R.awaySince = W.clock; else if (W.clock - R.awaySince > 30 && R.mobs.length) { for (const id of R.mobs) { const m = W.chars.get(id); if (m) { ev({ k: 'zdust', x: r2(m.x), z: r2(m.z) }); removeChar(m); } } R.mobs = []; R.next = Math.max(R.next, W.clock + 20); }
      if (R.wave < raidLv().waves) { if (!R.mobs.length && R.wave > 0 && R.next - W.clock > 15) R.next = W.clock + 15; if (W.clock >= R.next) { if (near) spawnRaidWave(R); else R.next = W.clock + 10; } continue; }
      if (!R.mobs.length) { R.done = true; const b = R.b; const loot = [{ id: 'gold_coin', n: randi(20, 40) + 10 * near }]; const pots = ['potion_night', 'potion_tide', 'potion_swift', 'potion_iron']; loot.push({ id: pick(pots), n: 1 }); if (Math.random() < 0.3) loot.push({ id: pick(['essence_c1', 'essence_i1', 'essence_c2', 'essence_i2']), n: 1 });
        lootBag(b.x + 1.5, b.z + (b.town ? -5 : 1.5), loot, 'Blood moon spoils'); if (b.town) { W.forts[b.fort].coffer += 50 * W.forts[b.fort].level; fortSync(b.fort); } broadcastMsg(b.town ? `${b.owner}'s ${FORT[b.fort].name} held against the blood moon!` : `${b.owner}'s settlement held against the blood moon!`, 'good'); for (const p of defendersOf(b)) { gainXp(p, 150, 'raid'); p.msg('You held the settlement! The spoils are by the banner.', 'good'); } }
    }
  }
  function stepZombies() {
    const zs = [...W.chars.values()].filter(c => c.zombie && c.alive && !c.dun);
    if (!isNight()) { for (const z of zs) { if (z.dun) continue; if (![...W.chars.values()].some(p => p.kind === 'player' && p.alive && Math.hypot(p.x - z.x, p.z - z.z) < 35)) { removeChar(z); continue; } z.hp -= 25; z.youDirty = true; ev({ k: 'zdust', x: r2(z.x), z: r2(z.z), burn: 1 }); if (z.hp <= 0) die(z, 'sun', 0, 0, 1); } return; }
    if (!W.blood) return;   // the dead now rise only under a blood moon
    const bm = W.blood ? raidLv().k : 0; if (zs.filter(z => !z.raid).length >= Z.max * Math.max(1, Math.min(2, bm))) return;
    for (const p of W.chars.values()) {
      if (p.kind !== 'player' || !p.alive || p.state === 'dead' || p.x > S.DUN.x || Math.hypot(p.x - S.TC.x, p.z - S.TC.z) < Z.townR || S.settlementAt(p.x, p.z, 10) || Math.random() > Z.chance * (1 + bm) || fireNear(p.x, p.z, Z.fireSafe)) continue;
      if (zs.filter(z => !z.raid && Math.hypot(z.x - p.x, z.z - p.z) < 40).length >= Z.perPlayer + Math.round(3 * bm)) continue;
      let spot = null; for (let k = 0; k < 12 && !spot; k++) { const a = rand(0, 6.28), d = rand(Z.near[0], Z.near[1]); const x = S.clampWX(p.x + Math.cos(a) * d, 6), z = S.clampWZ(p.z + Math.sin(a) * d, 6);
        if (Math.hypot(x - S.TC.x, z - S.TC.z) < Z.townR || S.settlementAt(x, z, 8) || freeAt(x, z) === null || S.waterDepth(x, z) > 0.2 || lightNear(x, z, Z.lightR) || fireNear(x, z, Z.fireR)) continue; let ok = true;
        for (const st of W.structs.values()) if (st.type === 'town_banner' && Math.hypot(st.x - x, st.z - z) < S.SETTLE.r + 6) ok = false; for (const q of W.pois || []) if (Math.hypot(q.x - x, q.z - z) < 20) ok = false; if (ok) spot = { x, z }; }
      if (!spot) continue;
      const far = S.danger(spot.x, spot.z) * 1.4, pool = Object.keys(NIGHT).map(k => [k, NIGHT[k].w * (NIGHT[k].tier <= 1 ? 1 : Math.min(2, 0.3 + far * 1.2))]), tot = pool.reduce((a, q) => a + q[1], 0); let rr = Math.random() * tot, kind = 'zombie'; for (const [k, w] of pool) { rr -= w; if (rr <= 0) { kind = k; break; } }
      const m = scaleMob(spawnNpc(kind, spot.x, spot.z, null)); m.ai.range = 18; m.ai.target = p; ev({ k: 'zdust', x: r2(spot.x), z: r2(spot.z), rise: 1 }); zs.push(m); if (zs.length >= Z.max) return;
    }
  }
  /* the wilds get meaner the further you go from the starter town: tier 1 is softer than before, tier 5 far tougher */
  const TIER_K = { 1: 0.75, 2: 1, 3: 1.3, 4: 1.65, 5: 2.1 };
  function scaleMob(m) { if (!m || m.x > S.DUN.x) return m; const t = S.tierAt(m.x, m.z), k = TIER_K[t] || 1; m.tier = t; m.maxHp = m.hp = Math.round(m.maxHp * k); m.dmgMul = (m.dmgMul || 1) * (0.6 + 0.4 * k); return m; }
  function stepBands() {
    for (let i = 0; i < BANDS; i++) {
      const b = bands[i] || (bands[i] = { ids: [], respawnAt: W.clock + (i % 16) * 30 }); const alive = b.ids.filter(id => { const m = W.chars.get(id); return m && m.alive; });
      if (alive.length) continue; if (b.ids.length) { b.ids = []; b.respawnAt = W.clock + 300; } if (W.clock < b.respawnAt) continue;
      let spot = null; for (let k = 0; k < 40 && !spot; k++) { let x, z; if (i >= 32) { const q = isleSpot(i < 42 ? 'mass' : 'isle'); if (!q) continue; x = q.x; z = q.z; } else { x = i >= 16 ? rand(S.XMIN + 15, -HALF - 5) : rand(-HALF + 15, HALF - 15); z = rand(-HALF + 15, HALF - 15); } if (S.danger(x, z) < 0.1 || S.settlementAt(x, z, 30) || freeAt(x, z) === null) continue; let ok = true; for (const c of W.chars.values()) if (c.kind === 'player' && Math.hypot(c.x - x, c.z - z) < 45) ok = false; for (const p of W.pois || []) if (Math.hypot(p.x - x, p.z - z) < 30) ok = false; for (const st of W.structs.values()) if (st.type === 'town_banner' && Math.hypot(st.x - x, st.z - z) < 40) ok = false; if (ok) spot = { x, z }; }
      if (!spot) { b.respawnAt = W.clock + 20; continue; }
      const route = []; for (let k = 0; k < 4; k++) { const p = spawnPoint(spot.x + rand(-22, 22), spot.z + rand(-22, 22), 0, 3); route.push([p.x, p.z]); }
      const F = foesAt(spot.x, spot.z), nb = 3 + Math.min(3, S.tierAt(spot.x, spot.z) - 1 + randi(0, 1)); for (let q = 0; q < nb; q++) { const kind = pick(F); const p = spawnPoint(spot.x, spot.z, 1, 4); const m = scaleMob(spawnNpc(kind, p.x, p.z, { post: [spot.x, spot.z, 0], route })); m.ai.range = 15; m.ai.leash = 45; b.ids.push(m.id); }
    }
  }

  /* ---------------- island residents: every island has its own (pirates or castaways around a fire, a nest of crabs, a herd); they come back a quarter of an hour after the last one falls ---------------- */
  let LIFE = null;
  function stepIsleLife() {
    if (!LIFE) LIFE = S.genIsleLife(W.seed).map(q => ({ q, ids: [], at: 0, first: true }));
    for (const L of LIFE) {
      const q = L.q; let pd = 1e9; for (const c of W.chars.values()) if (c.kind === 'player' && c.alive) pd = Math.min(pd, Math.hypot(c.x - q.x, c.z - q.z));
      if (L.ids.length) { if (!L.ids.some(id => { const m = W.chars.get(id); return m && m.alive; })) { L.ids = []; L.at = W.clock + 900; L.farT = 0; continue; }
        if (pd > 170) { L.farT = (L.farT || 0) + 2; if (L.farT > 60) { for (const id of L.ids) { const m = W.chars.get(id); if (m && m.alive) removeChar(m); } L.ids = []; L.farT = 0; } } else L.farT = 0; continue; }   // nobody about for a minute: they are put away until someone comes back
      if (W.clock < L.at || pd > 120 || pd < 45) continue;
      const t = q.tier, at = () => spawnPoint(q.x, q.z, 1.5, 5);
      if (q.kind === 'pirates' || q.kind === 'castaways') { const n = 2 + Math.min(3, t - 2 + randi(0, 1)), route = []; for (let k = 0; k < 3; k++) { const p = spawnPoint(q.x + rand(-12, 12), q.z + rand(-12, 12), 0, 3); route.push([p.x, p.z]); }
        for (let i = 0; i < n; i++) { const p = at(), kind = q.kind === 'pirates' ? (i % 3 === 2 ? 'pirate_gunner' : 'pirate') : pick(['poacher', 'bandit', 'brigand', 'archer']); const m = scaleMob(spawnNpc(kind, p.x, p.z, { post: [q.x, q.z, 0], route: i === 0 ? route : undefined })); if (!m) continue; m.ai.range = 14; m.ai.leash = 40; L.ids.push(m.id); } }
      else if (q.kind === 'crabs') { const n = 3 + Math.min(2, t - 2); for (let i = 0; i < n; i++) { const p = at(), m = spawnAnimal(i === 0 && t >= 4 ? 'shellback' : 'crab', p.x, p.z); if (m) L.ids.push(m.id); } }
      else { const n = 4 + randi(0, 2); for (let i = 0; i < n; i++) { const p = at(), m = spawnAnimal(q.herd, p.x, p.z); if (m) L.ids.push(m.id); } }
    }
  }
  /* ---------------- treasure: old chests on the islands and in the western lands; an emptied one is found again somewhere else on its spot half an hour later ---------------- */
  let TRE = null;
  function treasureLoot(t) {
    const metal = [['copper_ore', 'iron_ore'], ['iron_ore', 'tin_ore'], ['iron_ore', 'titanium_ore'], ['steel_bar', 'titanium_bar', 'mythril_ore'], ['mythril_bar', 'darksteel_bar', 'star_ore']][Math.min(5, t) - 1], mt = pick(metal);
    const loot = [{ id: 'gold_coin', n: randi(12, 28) * t }, { id: 'silver_coin', n: randi(10, 30) * t }, { id: mt, n: /_bar$/.test(mt) ? 1 : randi(2, 4) + t }];
    if (Math.random() < 0.6) loot.push({ id: 'essence_i' + Math.min(5, t), n: randi(1, 2) }); if (Math.random() < 0.35) loot.push({ id: 'essence_c' + Math.min(5, t), n: 1 });
    if (Math.random() < 0.4) loot.push({ id: 'powder_satchel', n: randi(3, 8) }, { id: 'iron_ball', n: randi(4, 10) }); if (Math.random() < 0.12) loot.push({ id: pick(['cutlass', 'flintlock_pistol']), n: 1 });
    if (Math.random() < 0.4) loot.push({ id: (Math.random() < 0.5 ? 'whetstone_' : 'rune_') + Math.max(1, Math.min(5, t - randi(0, 2))), n: 1 });
    return loot.filter(q => ITEMS[q.id]);
  }
  function stepTreasure() {
    if (!TRE) { TRE = S.genTreasure(W.seed).map(q => ({ q, id: 0, at: 0 })); for (const it of W.items.values()) if (it.tre != null && TRE[it.tre - 1]) TRE[it.tre - 1].id = it.id; }
    for (const t of TRE) {
      if (t.id) { if (W.items.has(t.id)) continue; t.id = 0; t.at = W.clock + 1800; continue; }
      if (W.clock < t.at) continue; let seen = false; for (const c of W.chars.values()) if (c.kind === 'player' && Math.hypot(c.x - t.q.x, c.z - t.q.z) < 45) { seen = true; break; } if (seen && t.at) continue;
      const ch = spawnItem('bag', t.q.x, 0.3, t.q.z, 0, 0, 0, null, true); ch.inv = treasureLoot(t.q.tier); ch.chest = true; ch.tre = t.q.k + 1; ch.label = t.q.isle ? 'Castaway\'s Chest' : 'Forgotten Chest'; ch.life = 1e9; ch.ownerName = ''; ch.owner = ''; ch.ry = rand(0, 6.28);
      W.events = W.events.filter(e => !(e.k === 'item' && e.i.id === ch.id)); ev({ k: 'item', i: itemOut(ch) }); t.id = ch.id;
    }
  }

  /* ---------------- boss camps ---------------- */
  const BOSS_RESPAWN = 900, CHEST_LIFE = 600;
  const poiOut = p => ({ id: p.id, type: p.type, x: p.x, z: p.z, state: p.state, name: S.CAMPS[p.type].name, tier: p.tier || 1, wave: p.wave || 0, waves: campWaves(p), left: p.state === 'cool' || p.state === 'open' ? Math.max(0, Math.round(p.respawnAt - W.clock)) : 0, cd: campCool(p) });
  const rings = [];   // telegraphed area attacks waiting to land
  function addRing(owner, x, z, r, t, dmg, zap, fire, opt) { rings.push({ owner, x, z, r, at: W.clock + t, dmg, zap, fire, opt }); ev({ k: 'ring', x: r2(x), z: r2(z), r, t, zap: zap ? 1 : 0, fire: fire ? 1 : undefined }); }
  function stepRings() {
    for (let i = rings.length - 1; i >= 0; i--) {
      const g = rings[i]; if (W.clock < g.at) continue; rings.splice(i, 1);
      if (g.zap) ev({ k: 'zap', pts: [[r2(g.x), r2(S.terrainH(g.x, g.z) + 9), r2(g.z)], [r2(g.x + rand(-0.5, 0.5)), r2(S.terrainH(g.x, g.z) + 4), r2(g.z + rand(-0.5, 0.5))], [r2(g.x), r2(S.terrainH(g.x, g.z)), r2(g.z)]] }); else ev({ k: 'thud', x: r2(g.x), z: r2(g.z), big: 1 });
      for (const c of W.chars.values()) { if (!c.alive || c === g.owner || (g.owner && g.owner.kind === 'player' ? !foe(g.owner, c) : c.team === 'bandit') || (c.sp && SPECIES[c.sp].boss)) continue; const dx = c.x - g.x, dz = c.z - g.z, d = Math.hypot(dx, dz); if (d > g.r + (c.rad || 0.3) * 0.5) continue;
        if (c.roll && c.roll.t > ROLL.i0 && c.roll.t < ROLL.i1) { ev({ k: 'dodge', id: c.id }); continue; } hurt(c, g.owner, { src: g.opt && g.opt.src, dmg: g.dmg, kind: 'blunt', dism: 0, knock: g.fire ? 1 : 6, dx: dx / (d || 1), dz: dz / (d || 1), seg: 'torso' }); if (g.fire && c.alive) c.burnT = Math.max(c.burnT || 0, 2.5); if (c.alive && !g.zap && !c.sp && (!g.opt || g.opt.kd)) knockDown(c, dx / (d || 1), dz / (d || 1), 4); if (g.opt && c.alive && (g.opt.slow || g.opt.weak)) debuff(c, g.owner, g.opt.sdur || 4, g.opt.weak || 0, g.opt.slow || 0); }
    }
  }
  function bossProj(c, type, tx, ty, tz, speed, dmg) {
    const o = { x: c.x + Math.sin(c.yaw) * (c.rad + 0.3), y: c.y + (type === 'boulder' ? 3.4 : type === 'spark' ? 2.4 : 1.6), z: c.z + Math.cos(c.yaw) * (c.rad + 0.3) };
    const g = type === 'spark' ? 0 : 9.8; const dir = ballistic(o, { x: tx, y: ty, z: tz }, speed, g);
    const p = { id: newId(), type, owner: c, x: o.x, y: o.y, z: o.z, vx: dir.x * speed, vy: dir.y * speed, vz: dir.z * speed, g, dmg, life: 4 };
    projs.push(p); ev({ k: 'proj', id: p.id, type, o: c.id, x: r2(p.x), y: r2(p.y), z: r2(p.z), vx: r2(p.vx), vy: r2(p.vy), vz: r2(p.vz), g });
  }
  class BossAI {
    constructor(c, poi, bossKey) { this.L = 30; this.c = c; this.poi = poi; this.key = bossKey; this.moves = (S.BOSS_MOVES[bossKey] || []).map(m => Object.assign({ cdT: rand(1.5, m.cd * 0.6) }, m)); this.target = null; this.scanT = 0; this.cast = null; this.cd = 0; this.home = { x: poi.x, z: poi.z };
      if (!c.sp) this.fighter = new FighterAI(c, { skill: 0.75, windup: 0.58, aggr: 1.2, post: [poi.x + 2, poi.z, 0], range: 16 }); }
    onHit(a) { if (a && a.alive && a !== this.c && !a.sp) this.target = a; if (this.fighter) this.fighter.onHit(a); }
    onMaimed() {}
    onDeath(killer) { poiBossDied(this.poi, killer); }
    pickTarget() { let best = null, bd = this.L > 30 ? 60 : 20; for (const t of W.chars.values()) { if (!t.alive || t.sp || t.team === 'bandit' || t === this.c || (t.kind !== 'player' && !t.settle)) continue; const d = Math.hypot(t.x - this.c.x, t.z - this.c.z); if (d < bd && Math.hypot(t.x - this.home.x, t.z - this.home.z) < this.L + 2) { bd = d; best = t; } } return best; }
    update(dt) {
      const c = this.c; if (c.state !== 'active' || !c.alive) return; const SP = SPECIES[c.sp] || {};
      if (c.wsplit && c.wsplit.length && c.hp < c.maxHp * c.wsplit[0]) { c.wsplit.shift(); ev({ k: 'thud', x: r2(c.x), z: r2(c.z), big: 1 }); ev({ k: 'abil', id: c.id, a: 'split' }); for (let i = 0; i < 2; i++) { const a = rand(0, 6.28), x = c.x + Math.cos(a) * 2.5, z = c.z + Math.sin(a) * 2.5; if (freeAt(x, z) === null) continue; const s0 = spawnNpc('abomination', x, z, null); s0.name = 'Bloated Spawn'; s0.maxHp = s0.hp = Math.round(s0.maxHp * 0.45); s0.dun = c.dun; s0.ai.range = 60; s0.ai.leash = 200; s0.ai.target = this.target; lookChanged(s0); } }
      if (c.kickT >= 0) { c.kickT += dt; if (c.kickT > 0.45) c.kickT = -1; }
      if (this.biteT > 0) { this.biteT -= dt; if (this.biteT <= 0) this.swing(); }
      this.scanT -= dt; if (this.scanT <= 0) { this.scanT = 0.5; const t = this.target; if (!t || !t.alive || !W.chars.has(t.id) || Math.hypot(t.x - this.home.x, t.z - this.home.z) > this.L + 4) this.target = this.pickTarget(); }
      const hd = Math.hypot(c.x - this.home.x, c.z - this.home.z), t = this.target;
      // leash: too far from home, or nobody to fight -> go home and recover
      if (!t || hd > this.L) { this.cast = null; c.casting = 0; if (hd > this.L) this.target = null; if (hd > 2.5) { pathSteer(c, this, this.home.x, this.home.z, c.sp ? SP.run * 0.7 : 3.2); c.faceYaw = Math.atan2(c.dx, c.dz); } else { c.dx = c.dz = 0; c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.05 * dt); } return; }
      const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz) || 0.01;
      // a move in progress
      if (this.cast) {
        const m = this.cast; m.t -= dt; c.casting = 1;
        if (m.k === 'charge' && m.run) { c.dx = m.dx * m.speed; c.dz = m.dz * m.speed; c.faceYaw = Math.atan2(m.dx, m.dz);
          for (const o of W.chars.values()) { if (!o.alive || o === c || o.sp || o.team === 'bandit' || m.hit.has(o.id)) continue; if (Math.hypot(o.x - c.x, o.z - c.z) < c.rad + 0.7) { m.hit.add(o.id); if (o.roll && o.roll.t > ROLL.i0 && o.roll.t < ROLL.i1) { ev({ k: 'dodge', id: o.id }); continue; } hurt(o, c, { dmg: m.dmg, kind: 'blunt', dism: 0, knock: 10, dx: m.dx, dz: m.dz, seg: 'torso' }); if (o.alive) knockDown(o, m.dx, m.dz, 8); } }
          if (m.t <= 0) { this.cast = null; c.casting = 0; c.dx = c.dz = 0; } return; }
        c.dx = c.dz = 0; c.faceYaw = Math.atan2(dx, dz);
        if (m.k === 'drain' && m.t <= 0.15 && !m.fired) { m.fired = true; let got = 0; ev({ k: 'abil', id: c.id, a: 'drain', x: r2(c.x), z: r2(c.z), r: m.r }); for (const o of W.chars.values()) { if (!o.alive || o === c || o.team === c.team || o.sp || Math.hypot(o.x - c.x, o.z - c.z) > m.r) continue; got += hurt(o, c, { src: 'magic', dmg: m.dmg, kind: 'blunt', dism: 0, knock: 0, dx: 0, dz: 0 }) || 0; } if (got) { c.hp = Math.min(c.maxHp, c.hp + got * 0.8); ev({ k: 'heal', id: c.id }); } }
        if (m.t <= 0) { if (m.k === 'charge') { m.run = true; m.t = m.dur; m.hit = new Set(); } else { this.cast = null; c.casting = 0; } }
        return;
      }
      for (const m of this.moves) m.cdT -= dt;
      const ready = this.moves.filter(m => m.cdT <= 0 && (m.k !== 'charge' || (d > 4 && d < 16)) && (m.k !== 'slam' || d < m.r + 1.5) && (m.k !== 'volley' || d > 3.5));
      if (ready.length && Math.random() < dt * 3) { const m = pick(ready); m.cdT = m.cd * rand(0.85, 1.15); return this.start(m, t, dx / d, dz / d, d); }
      // ordinary fighting
      if (this.fighter) { this.fighter.target = t; this.fighter.re = 1; this.fighter.update(dt); return; }
      if (SP.fly) { const want = 9; const k = d > want + 2 ? 1 : d < want - 2 ? -1 : 0; if (k) pathSteer(c, this, c.x + dx / d * k * 3, c.z + dz / d * k * 3, SP.walk * 1.4); else { const sx = -dz / d, sz = dx / d; steer(c, sx, sz, 1.2); } c.faceYaw = Math.atan2(dx, dz); return; }
      const reach = SP.reach + (t.rad || 0.3);
      if (d > reach) { pathSteer(c, this, t.x, t.z, d > 6 ? SP.run : SP.walk * 1.6); c.faceYaw = Math.atan2(c.dx, c.dz); }
      else { c.dx = c.dz = 0; c.faceYaw = Math.atan2(dx, dz); this.cd -= dt; if (this.cd <= 0) { this.cd = rand(1.4, 2.0); c.kickT = 0; this.biteT = 0.42; this.biteTarget = t; } }
      this.cd -= dt;
    }
    swing() {
      const c = this.c, b = this.biteTarget, SP = SPECIES[c.sp]; if (!b || !b.alive || c.state !== 'active') return; const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz) || 0.01; if (d > SP.reach + 0.8 + b.rad) return;
      if (b.roll && b.roll.t > ROLL.i0 && b.roll.t < ROLL.i1) { ev({ k: 'dodge', id: b.id }); return; }
      if (b.c && b.c.st === 'block' && b.state === 'active' && (-(dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw)) / d) > 0.3) { ev({ k: 'block', a: c.id, t: b.id, p: 0 }); b.spend(30); if (b.sta <= 0 && !b.sp) knockDown(b, dx / d, dz / d, 5); return; }
      hurt(b, c, { dmg: rand(SP.dmg[0], SP.dmg[1]), kind: c.sp === 'giant' ? 'blunt' : 'cut', dism: 0.15, knock: 8, dx: dx / d, dz: dz / d, seg: pick(['torso', 'torso', 'torso', 'thighL', 'thighR', 'uArmL', 'uArmR']) });
      if (b.alive && c.sp === 'giant' && !b.sp) knockDown(b, dx / d, dz / d, 7);
    }
    start(m, t, ux, uz, d) {
      const c = this.c; c.dx = c.dz = 0; c.faceYaw = Math.atan2(ux, uz); c.casting = 1; ev({ k: 'bcast', id: c.id, s: m.k });
      if (m.k === 'slam') { addRing(c, c.x, c.z, m.r, m.t, m.dmg); this.cast = { k: 'slam', t: m.t }; return; }
      if (m.k === 'rings') { const L = W.chars.values(); let n = 0; for (const o of L) { if (n >= m.n || !o.alive || o.sp || o.team === 'bandit' || Math.hypot(o.x - c.x, o.z - c.z) > 22) continue; addRing(c, o.x + rand(-0.6, 0.6), o.z + rand(-0.6, 0.6), m.r, m.t, m.dmg, m.zap); n++; }
        for (; n < m.n; n++) addRing(c, t.x + rand(-4, 4), t.z + rand(-4, 4), m.r, m.t + rand(0, 0.5), m.dmg, m.zap); this.cast = { k: 'rings', t: Math.min(1, m.t) }; return; }
      if (m.k === 'volley') { this.cast = { k: 'volley', t: 0.55 + m.n * 0.12 }; for (let i = 0; i < m.n; i++) setTimeout(() => { if (!c.alive || !t.alive) return; const a = Math.atan2(t.x - c.x, t.z - c.z) + (i - (m.n - 1) / 2) * m.spread, dd = Math.hypot(t.x - c.x, t.z - c.z); c.yaw = Math.atan2(t.x - c.x, t.z - c.z); bossProj(c, m.proj, c.x + Math.sin(a) * dd, t.y + 1.0, c.z + Math.cos(a) * dd, m.speed, m.dmg); }, 450 + i * 120); return; }
      if (m.k === 'blink') { const bx = t.x - Math.sin(t.yaw || 0) * 2.2, bz = t.z - Math.cos(t.yaw || 0) * 2.2; if (freeAt(bx, bz) !== null) { ev({ k: 'abil', id: c.id, a: 'blinkout', x: r2(c.x), z: r2(c.z) }); c.x = bx; c.z = bz; c.vx = c.vz = 0; c.y = c.gy = S.terrainH(bx, bz); ev({ k: 'tp', id: c.id }); ev({ k: 'abil', id: c.id, a: 'blink' }); c.faceYaw = c.yaw = Math.atan2(t.x - c.x, t.z - c.z); } this.cast = { k: 'blink', t: m.t }; return; }
      if (m.k === 'phase') { c.phaseUntil = W.clock + m.dur; ev({ k: 'abil', id: c.id, a: 'phase', t: m.dur }); this.cast = { k: 'phase', t: m.t }; return; }
      if (m.k === 'wail') { ev({ k: 'abil', id: c.id, a: 'wail', x: r2(c.x), z: r2(c.z) }); for (const o of W.chars.values()) if (o.alive && o !== c && o.team !== c.team && Math.hypot(o.x - c.x, o.z - c.z) < m.r) debuff(o, c, 4, 0.25, 0.35); this.cast = { k: 'wail', t: m.t }; return; }
      if (m.k === 'drain') { this.cast = { k: 'drain', t: m.t, r: m.r, dmg: m.dmg, fired: false }; ev({ k: 'abil', id: c.id, a: 'drainup', x: r2(c.x), z: r2(c.z), r: m.r }); return; }
      if (m.k === 'summon') { this.cast = { k: 'summon', t: m.t }; ev({ k: 'abil', id: c.id, a: 'wail', x: r2(c.x), z: r2(c.z) }); for (let i = 0; i < m.n; i++) { const a = rand(0, 6.28), x = c.x + Math.cos(a) * 3, z = c.z + Math.sin(a) * 3; if (freeAt(x, z) === null) continue; if (SPECIES[m.kind]) { const a2 = spawnAnimal(m.kind, x, z); scaleMob(a2); a2.ai.target = t; if (this.poi) { a2.poi = this.poi.id; this.poi.mobs.push(a2.id); } ev({ k: 'zdust', x: r2(x), z: r2(z), rise: 1 }); continue; } const z0 = spawnNpc(m.kind, x, z, null); z0.dun = c.dun; z0.ai.range = 60; z0.ai.leash = 200; z0.ai.target = t; ev({ k: 'zdust', x: r2(x), z: r2(z), rise: 1 }); } return; }
      if (m.k === 'charge') { const L = Math.min(18, d + 4); this.cast = { k: 'charge', t: m.t, dx: ux, dz: uz, speed: m.speed, dur: m.dur, dmg: m.dmg }; ev({ k: 'tele', x: r2(c.x), z: r2(c.z), dx: r2(ux), dz: r2(uz), len: r2(Math.min(L, m.speed * m.dur)), w: r2(c.rad * 2 + 0.6), t: m.t }); }
    }
  }
  /* camps fight in waves: walk up and they come at you, wave after wave by the camp's tier, then the boss with its guard;
     kill the boss and the chest opens, then the camp lies quiet for a while (a timer ring shows how long) */
  const CAMP_WAVES = { 1: 2, 2: 3, 3: 3, 4: 4, 5: 4 };
  /* who roams each biome: wandering bands and camp waves draw from these */
  const BIOME_FOES = {
    meadow: ['goblin_cutter', 'goblin_cutter', 'poacher'], plains: ['goblin_cutter', 'poacher', 'bandit', 'archer'], forest: ['brigand', 'bandit', 'archer', 'poacher'],
    swamp: ['mire_spear', 'mire_spear', 'bog_shaman', 'lizard_skirmisher'], taiga: ['rime_raider', 'trog_brute', 'brigand'], snow: ['rime_raider', 'rime_raider', 'trog_brute'],
    badlands: ['orc_marauder', 'orc_marauder', 'lizard_skirmisher'], ash: ['ash_cultist', 'ash_knight', 'ash_cultist'],
    isle: ['pirate', 'pirate', 'pirate_gunner', 'poacher', 'lizard_skirmisher']   // castaways and marooned pirates
  };
  const foesAt = (x, z) => BIOME_FOES[S.BIOMES[S.biomeAt(x, z)].id] || BIOME_FOES.plains;
  const TIER_POOL = { 1: ['bandit', 'bandit', 'archer'], 2: ['bandit', 'archer', 'mage'], 3: ['bandit', 'archer', 'mage', 'knight'], 4: ['archer', 'mage', 'knight', 'knight'], 5: ['knight', 'knight', 'mage', 'archer'] };
  const campWaves = p => CAMP_WAVES[p.tier || 1] || 3, campCool = p => 480 + 120 * (p.tier || 1);
  const playersNear = (x, z, r) => [...W.chars.values()].filter(c => c.kind === 'player' && c.alive && c.state !== 'dead' && Math.hypot(c.x - x, c.z - z) < r);
  function campSpawn(poi, kind, a) { const x = poi.x + Math.cos(a) * rand(9, 13), z = poi.z + Math.sin(a) * rand(9, 13); const p = freeAt(x, z) !== null ? { x, z } : spawnPoint(poi.x, poi.z, 5, 12);
    if (SPECIES[kind]) { const m = scaleMob(spawnAnimal(kind, p.x, p.z)); m.ai.home = { x: poi.x, z: poi.z }; m.ai.leash = 45; m.poi = poi.id; poi.mobs.push(m.id); ev({ k: 'zdust', x: r2(p.x), z: r2(p.z), rise: 1 }); return m; }
    const m = scaleMob(spawnNpc(kind, p.x, p.z, { post: [poi.x, poi.z, a + Math.PI], route: null })); m.ai.leash = 45; m.ai.range = 32; m.poi = poi.id; poi.mobs.push(m.id); ev({ k: 'zdust', x: r2(p.x), z: r2(p.z), rise: 1 }); return m; }
  function spawnWave(poi) {
    poi.wave++; const C = S.CAMPS[poi.type], t = poi.tier || 1, n = Math.min(10, 2 + t + poi.wave), pool = C.only ? C.mobs : TIER_POOL[t].concat(C.mobs, foesAt(poi.x, poi.z), foesAt(poi.x, poi.z)); const a0 = rand(0, 6.28);
    for (let i = 0; i < n; i++) campSpawn(poi, pick(pool), a0 + i / n * Math.PI * 2);
    for (const p of playersNear(poi.x, poi.z, 50)) p.msg(`${C.name}: wave ${poi.wave} of ${campWaves(poi)} (${n})`, 'bad', 'wave');
    ev({ k: 'poi', p: poiOut(poi) });
  }
  function spawnBossAt(poi) {
    const C = S.CAMPS[poi.type], key = C.boss; let b;
    if (key === 'black_knight') { b = spawnNpc('knight', poi.x + 2, poi.z, null); b.name = 'The Black Knight'; b.maxHp = b.hp = 320; lookChanged(b); b.ai = new BossAI(b, poi, key); }
    else if (key === 'pirate_captain') { b = spawnNpc('pirate_captain', poi.x, poi.z + 4, null); b.name = 'Captain ' + pick(['Blackwater', 'Redbeard', 'Saltgrave', 'Hookjaw', 'Merrow', 'Gallows']); b.maxHp = b.hp = 460; lookChanged(b); b.ai = new BossAI(b, poi, key); }
    else { const SP = SPECIES[key]; b = new Char({ kind: 'animal', name: SP.name, team: 'bandit', x: poi.x + 2, z: poi.z, hp: SP.hp, yaw: rand(-3, 3) }); b.sp = key; b.rad = SP.r; b.armed = false; b.y = S.terrainH(b.x, b.z); b.ai = new BossAI(b, poi, key); addChar(b); }
    scaleMob(b); b.poi = poi.id; poi.bossId = b.id; ev({ k: 'zdust', x: r2(b.x), z: r2(b.z), rise: 1 });
    const a0 = rand(0, 6.28); for (let i = 0; i < 2; i++) campSpawn(poi, pick(C.only ? C.mobs : TIER_POOL[poi.tier || 1]), a0 + i * Math.PI);
    poi.state = 'boss'; for (const p of playersNear(poi.x, poi.z, 50)) p.msg(`${b.name} comes out to fight!`, 'bad', 'wave'); ev({ k: 'poi', p: poiOut(poi) });
  }
  function poiBossDied(poi, killer) {
    poi.state = 'open'; poi.respawnAt = W.clock + campCool(poi); ev({ k: 'poi', p: poiOut(poi) });
    const C = S.CAMPS[poi.type], drop = C.drop || SPECIES[C.boss].drop; const loot = []; const t = poi.tier || 1;
    const boss = W.chars.get(poi.bossId); if (boss) lootBag(boss.x, boss.z, [{ id: drop, n: 1 }].concat(S.rollDrops(S.BOSS_BAG)), `${boss.name}'s loot`);
    const pool = S.KITS.weapons.concat(S.KITS.armor); if (Math.random() < 0.4 + 0.1 * t) loot.push({ id: pick(pool), n: 1 });
    // the chest's metal gets better with the camp's tier
    // low camps give ore to smelt; only the deep camps hand over a couple of finished bars of rare metal
    const metal = [['copper_ore', 'iron_ore'], ['iron_ore', 'tin_ore'], ['iron_ore', 'titanium_ore'], ['steel_bar', 'titanium_bar', 'mythril_ore'], ['mythril_bar', 'darksteel_bar', 'star_ore']][Math.min(5, t) - 1], mt = pick(metal);
    loot.push({ id: mt, n: /_bar$/.test(mt) ? randi(1, 2) : randi(3, 5) + t }); loot.push({ id: 'gold_coin', n: randi(20, 40) * t }); if (poi.type !== 'knight' && poi.type !== 'pirate' && poi.type !== 'fae' && poi.type !== 'crab') loot.push({ id: pick(['game_meat', 'venison', 'fiber']), n: randi(3, 5) });
    if (poi.type === 'crab') { loot.push({ id: 'chitin', n: randi(12, 20) }, { id: 'crab_meat', n: randi(4, 8) }, { id: 'gold_coin', n: randi(40, 80) }, { id: 'essence_c4', n: 1 }); if (Math.random() < 0.35) loot.push({ id: pick(['chitin_helm', 'chitin_cuirass', 'chitin_greaves']), n: 1 }); }
    if (poi.type === 'fae') { loot.push({ id: 'fae_crystal', n: randi(8, 14) }, { id: 'moonbloom', n: randi(3, 6) }, { id: 'glowcap', n: randi(4, 8) }, { id: 'essence_i4', n: 1 }, { id: 'essence_c4', n: 1 }); if (Math.random() < 0.4) loot.push({ id: 'potion_moonbloom', n: 1 }); }
    if (poi.type === 'pirate') { loot.push({ id: 'gold_coin', n: randi(60, 140) }, { id: 'silver_coin', n: randi(40, 90) }); if (Math.random() < 0.5) loot.push({ id: 'flintlock_pistol', n: 1 }); loot.push({ id: 'powder_satchel', n: randi(6, 14) }); if (Math.random() < 0.5) loot.push({ id: 'cutlass', n: 1 }); if (Math.random() < 0.35) loot.push({ id: 'pirate_coat', n: 1 }); loot.push({ id: 'iron_ball', n: randi(6, 12) }); }
    loot.push({ id: (Math.random() < 0.5 ? 'whetstone_' : 'rune_') + Math.max(1, Math.min(5, t - randi(0, 1))), n: 1 }); if (Math.random() < 0.5) loot.push({ id: (Math.random() < 0.5 ? 'whetstone_' : 'rune_') + Math.max(1, Math.min(5, t - randi(0, 2))), n: 1 });   // a boss always leaves a whetstone or a rune
    const ch = spawnItem('bag', poi.chest ? poi.chest[0] : poi.x, 0.3, poi.chest ? poi.chest[1] : poi.z, 0, 0, 0, null, true); ch.inv = loot; ch.chest = true; ch.label = C.name; ch.life = CHEST_LIFE; ch.ownerName = ''; ch.owner = ''; ch.ry = 0; W.events = W.events.filter(e => !(e.k === 'item' && e.i.id === ch.id)); ev({ k: 'item', i: itemOut(ch) });
    nearbyMsg(poi.x, poi.z, 40, `The chest at the ${C.name.toLowerCase()} is unlocked! The camp will be quiet for ${Math.round(campCool(poi) / 60)} minutes.`, 'good');
  }
  function campClear(poi) { for (const id of poi.mobs) { const m = W.chars.get(id); if (m) removeChar(m); } const b = poi.bossId && W.chars.get(poi.bossId); if (b) removeChar(b); poi.mobs = []; poi.bossId = 0; poi.wave = 0; }
  function stepPOIs() {
    for (const poi of W.pois || []) {
      if (!poi.tier) poi.tier = S.tierAt(poi.x, poi.z); if (!poi.mobs) poi.mobs = [];
      if (poi.state === 'empty' || poi.state === 'locked') poi.state = 'idle';
      const alive = poi.mobs.map(id => W.chars.get(id)).filter(m => m && m.alive); poi.mobs = alive.map(m => m.id);
      const near = playersNear(poi.x, poi.z, 30).length, around = playersNear(poi.x, poi.z, 70).length;
      if (poi.state === 'open' || poi.state === 'cool') {
        if (poi.state === 'open' && W.clock >= poi.respawnAt - campCool(poi) + CHEST_LIFE) { poi.state = 'cool'; ev({ k: 'poi', p: poiOut(poi) }); }
        if (W.clock >= poi.respawnAt) { campClear(poi); poi.state = 'idle'; ev({ k: 'poi', p: poiOut(poi) }); }
        continue;
      }
      if (poi.state === 'idle') { if (near) { campClear(poi); poi.state = 'fight'; poi.nextAt = W.clock + 2; poi.awayT = 0; ev({ k: 'poi', p: poiOut(poi) }); } continue; }
      // a fight in progress: everyone left for five minutes and the camp resets
      if (!around) { poi.awayT = (poi.awayT || 0) + 2; if (poi.awayT > 300) { campClear(poi); poi.state = 'idle'; ev({ k: 'poi', p: poiOut(poi) }); } continue; } poi.awayT = 0;
      if (poi.state === 'fight' && !alive.length) {
        if (!poi.nextAt) poi.nextAt = W.clock + 5;
        if (W.clock >= poi.nextAt) { poi.nextAt = 0; if (poi.wave < campWaves(poi)) spawnWave(poi); else spawnBossAt(poi); }
      }
      for (const m of alive) if (m.ai && m.ai.post && !m.ai.target && Math.hypot(m.x - m.ai.post[0], m.z - m.ai.post[1]) < 3) m.hp = Math.min(m.maxHp, m.hp + 2);
    }
  }

  /* ---------------- settlements ---------------- */
  const SETTLE = S.SETTLE;
  const banners = () => { const L = []; for (const s of W.structs.values()) if (s.type === 'town_banner' && s.built) L.push(s); return L; };
  function claimedBeds() { const set = new Set(Object.values(W.beds)); for (const s of W.structs.values()) if (s.type === 'bed' && s.assigned) set.add(s.id); for (const b of banners()) for (const r of b.settlers || []) set.add(r.bed); return set; }
  /* a bedroom for a settler: a room of their own (one bed), walled in on every side with a door, at least 2x2 floor squares,
     with at least one piece of furniture */
  function wallSlots() { const m = new Map(); for (const st of W.structs.values()) { if (!st.built || !st.slot || !BUILDS[st.type] || BUILDS[st.type].h < 2.5 || BUILDS[st.type].piece !== 'edge') continue; const k = st.slot.indexOf('|'), fid = k < 0 ? '' : st.slot.slice(0, k), loc = k < 0 ? st.slot : st.slot.slice(k + 1); if (!m.has(fid)) { m.set(fid, new Set()); m.get(fid).doors = new Set(); } m.get(fid).add(loc); if (/doorway|bgate/.test(BUILDS[st.type].shape || '')) m.get(fid).doors.add(loc); } return m; }
  function bedroomOf(bed, walls) {
    const G = S.GRID, F = S.frameNear(bed.x, bed.z, W.structs.values()) || S.FRAME0, cell = (x, z) => { const [lx, lz] = S.toLocal(F, x, z); return Math.floor(lx / G) + ':' + Math.floor(lz / G); }, [bi, bj] = cell(bed.x, bed.z).split(':').map(Number);
    const WS = (walls || wallSlots()).get(F.id || '') || new Set(), room = S.roomCells(bi, bj, WS, 40); if (!room) return { ok: false, why: 'open' };
    let door = false; for (const k of room) { const [a, b] = k.split(':').map(Number); for (const e of S.cellEdges(a, b)) if (WS.doors && WS.doors.has(e)) door = true; }
    if (room.size < 4) return { ok: false, why: 'small' }; let beds = 0, furn = 0;
    { const pre = F.id ? F.id + '|' : '', have = new Set(); for (const st of W.structs.values()) if (st.built && st.slot && st.slot.startsWith(pre) && Math.abs(st.x - bed.x) < 40 && Math.abs(st.z - bed.z) < 40) { have.add(st.slot.slice(pre.length)); if (st.type === 'house_roof') for (let u = 0; u < (st.hw || 0); u++) for (let v = 0; v < (st.hd || 0); v++) have.add('r:' + u + ':' + v); }
      for (const k of room) if (!have.has('f:' + k)) return { ok: false, why: 'nofloor' }; for (const k of room) if (!have.has('r:' + k)) return { ok: false, why: 'noroof' }; }
    for (const st of W.structs.values()) { if (!st.built || Math.abs(st.x - bed.x) > 30 || Math.abs(st.z - bed.z) > 30 || !room.has(cell(st.x, st.z))) continue; if (st.type === 'bed') beds++; else if (BUILDS[st.type] && BUILDS[st.type].furn) furn++; }
    if (beds > 1) return { ok: false, why: 'shared' }; if (!door) return { ok: false, why: 'nodoor' };
    return furn > 0 ? { ok: true } : { ok: false, why: 'bare' };
  }
  function inSettle(b, x, z, pad) { return Math.hypot(x - b.x, z - b.z) < SETTLE.r + (pad || 0); }
  function stockpileOf(b) { let best = null, bd = SETTLE.r; for (const s of W.structs.values()) if (s.type === 'stockpile' && s.built) { const d = Math.hypot(s.x - b.x, s.z - b.z); if (d < bd) { bd = d; best = s; } } return best; }
  const stockCount = sp => Object.values(sp.inv || {}).reduce((a, n) => a + n, 0);
  function stockAdd(b, id, n, x, z) {
    const sp = stockpileOf(b);
    if (sp && stockCount(sp) + n <= SETTLE.stock) { sp.inv = sp.inv || {}; sp.inv[id] = (sp.inv[id] || 0) + n; ev({ k: 'struct', s: structOut(sp) }); return; }
    for (let i = 0; i < Math.min(n, 6); i++) spawnItem(id, x, 0.5, z, rand(-1, 1), 1.5, rand(-1, 1));
  }
  const settleTitle = n => n >= 7 ? 'town' : n >= 3 ? 'village' : 'hamlet';
  const JOB_GEAR = {
    farmer: () => ({ main: 'hoe', chest: pick(TUNICS), legs: pick(['trousers', 'trousers_dark']), feet: 'boots', head: Math.random() < 0.6 ? 'straw_hat' : null }),
    gatherer: () => ({ chest: pick(TUNICS), legs: pick(['trousers', 'fiber_pants']), feet: Math.random() < 0.5 ? 'sandals' : 'fiber_wraps', back: Math.random() < 0.4 ? 'cloak_dark' : null }),
    crafter: () => ({ main: null, chest: 'jerkin', legs: pick(['trousers', 'pants_leather']), feet: 'boots', head: Math.random() < 0.5 ? 'cap_leather' : null }),
    guard: () => ({ main: pick(['spear', 'sword', 'axe']), off: Math.random() < 0.5 ? 'shield_round' : null, chest: 'jerkin', head: 'cap_leather', legs: 'pants_leather', feet: 'boots', back: 'cape_red' })
  };
  function autoJob(b) {
    const n = { farmer: 0, gatherer: 0, guard: 0 }; for (const r of b.settlers) n[r.job]++;
    let plots = 0; for (const s of W.structs.values()) if (s.type === 'farm_plot' && s.built && inSettle(b, s.x, s.z)) plots++;
    if (b.settlers.length >= 2 && n.guard < Math.floor((b.settlers.length + 1) / 3)) return 'guard';
    if (plots >= 2 && n.farmer < Math.ceil(plots / 8)) return 'farmer';
    return n.gatherer <= n.farmer ? 'gatherer' : plots ? 'farmer' : 'gatherer';
  }
  function guardRoute(b) {
    const R = []; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + (b.id % 7), rr = 9 + (i % 2) * 5; let x = b.x + Math.cos(a) * rr, z = b.z + Math.sin(a) * rr; if (freeAt(x, z) === null) { const p = spawnPoint(x, z, 0, 3); x = p.x; z = p.z; } R.push([x, z]); } return R;
  }
  function spawnSettler(b, rec, x, z) {
    const guard = rec.job === 'guard', eq = JOB_GEAR[rec.job]();
    const c = new Char({ kind: guard ? 'guard' : 'civ', name: rec.name, team: guard ? 'law' : 'civ', x, z, hp: guard ? 110 : 60, equip: eq, app: rec.app, yaw: rand(-3, 3) });
    rec.app = c.app; c.settle = { bid: b.id, owner: b.owner, rec }; c.armed = guard; c.y = S.terrainH(x, z);
    c.ai = guard ? new FighterAI(c, { skill: 0.5, windup: 0.62, aggr: 1, route: guardRoute(b), range: 18 }) : new SettlerAI(c, b, rec);
    addChar(c); rec.id = c.id; return c;
  }
  function settlerOnline(name) { for (const c of W.chars.values()) if (c.kind === 'player' && c.name === name && c.client) return c; return null; }
  function stepSettlements() {
    let total = 0; const BL = banners(); for (const b of BL) total += (b.settlers || []).length;
    for (const b of BL) {
      b.settlers = b.settlers || []; let dirty = false; const own = settlerOnline(b.owner);
      for (const rec of [...b.settlers]) {
        const bed = W.structs.get(rec.bed); const ch = rec.id && W.chars.get(rec.id);
        if (!bed || !bed.built) { if (ch) removeChar(ch); b.settlers.splice(b.settlers.indexOf(rec), 1); dirty = true; if (own) own.msg(`${rec.name} lost their bed and left your settlement.`, 'bad'); continue; }
        if (rec.id && (!ch || !ch.alive)) { b.settlers.splice(b.settlers.indexOf(rec), 1); dirty = true; if (own) own.msg(`${rec.name} of your settlement has died.`, 'bad'); continue; }
        if (!rec.id) spawnSettler(b, rec, bed.x + rand(-1, 1), bed.z + rand(-1, 1));
      }
      if (b.arriveAt == null) b.arriveAt = W.clock + SETTLE.arrive * W.dayLen * 0.5;
      if (W.clock >= b.arriveAt && b.settlers.length < SETTLE.maxPer && total < SETTLE.maxAll) {
        const cl = claimedBeds(), walls = wallSlots(); const bed = [...W.structs.values()].filter(s => s.type === 'bed' && s.built && inSettle(b, s.x, s.z) && !cl.has(s.id) && (() => { const sg = signOf(s); return !sg || sg.open; })() && bedroomOf(s, walls).ok).sort((p, q) => (signOf(q) ? 1 : 0) - (signOf(p) ? 1 : 0))[0];
        if (bed) {
          const used = new Set(b.settlers.map(r => r.name)); const rec = { name: pick(NPC_NAMES.filter(n => !used.has(n)).concat(['Wynn', 'Rowan'])), job: autoJob(b), bed: bed.id, id: 0 };
          b.settlers.push(rec); total++; dirty = true; let p = null; for (let k = 0; k < 20 && !p; k++) { const a = rand(0, 6.28), rr = rand(26, 36); const x = b.x + Math.cos(a) * rr, z = b.z + Math.sin(a) * rr; if (S.inWorld(x, z, 4) && freeAt(x, z) !== null) p = { x, z }; }
          if (!p) p = { x: b.x + 2, z: b.z + 2 }; const c = spawnSettler(b, rec, p.x, p.z); if (c.ai.arrive) c.ai.arrive();
          if (own) own.msg(`A settler named ${rec.name} has arrived at your ${settleTitle(b.settlers.length)} to work as a ${rec.job}.`, 'good');
          b.arriveAt = W.clock + SETTLE.arrive * W.dayLen * rand(0.8, 1.3);
        } else b.arriveAt = W.clock + 15;
      }
      if (dirty) ev({ k: 'struct', s: structOut(b) });
    }
    for (const c of [...W.chars.values()]) if (c.settle && !W.structs.has(c.settle.bid)) removeChar(c);
  }
  /* ---------- ready-made houses ---------- */
  // the finished kit becomes real pieces on a frame of its own: floors, walls, windows, the door, one roof, the furniture and a sign by the door
  function expandPrefab(kit, c) {
    const B = BUILDS[kit.type], L = S.prefabPlan(B.prefab), P = L.P, rot = kit.rot || 0, y = kit.y || 0, owner = kit.owner, G = S.GRID;
    W.structs.delete(kit.id); ev({ k: 'sgone', id: kit.id }); const F = S.prefabFrame(kit.type, kit.x, kit.z, rot, 'F' + newId()), pre = F.id + '|', made = [];
    const mkP = (type, lx, lz, prot, slot, extra) => { const [wx, wz] = S.toWorld(F, lx, lz); const st = addStruct(Object.assign({ type, x: +wx.toFixed(3), z: +wz.toFixed(3), y, rot: +(prot + F.a).toFixed(4), owner, built: true, frame: F, slot: slot ? pre + slot : undefined }, extra || {})); made.push(st); return st; };
    for (let u = 0; u < P.w; u++) for (let v = 0; v < P.d; v++) { const [wx, wz] = S.toWorld(F, (u + 0.5) * G, (v + 0.5) * G); let lo = 1e9; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) lo = Math.min(lo, S.terrainH(wx + a * G * 0.45 * Math.cos(F.a) + b * G * 0.45 * Math.sin(F.a), wz - a * G * 0.45 * Math.sin(F.a) + b * G * 0.45 * Math.cos(F.a)));
      mkP(L.floor, (u + 0.5) * G, (v + 0.5) * G, 0, 'f:' + u + ':' + v, { fd: +Math.max(0, y - lo).toFixed(2) }); }
    for (const e of L.edges) { const fl = e.flip ? Math.PI : 0; if (e.o === 'h') mkP(e.type, (e.u + 0.5) * G, e.v * G, fl, 'e:' + e.u + ':' + e.v + ':h'); else mkP(e.type, e.u * G, (e.v + 0.5) * G, Math.PI / 2 + fl, 'e:' + e.u + ':' + e.v + ':v'); }
    { const de = L.edges.find(e => e.kind === 'doorway'), [px, pz] = S.toWorld(F, (de.u + 0.5) * G, de.v * G + 0.2), sn = S.snapPiece('log_steps', px, pz, 'x', F), pl = S.stepsPlan(sn, W.structs.values());   // steps down from the door
      if (pl.ok) made.push(addStruct({ type: 'log_steps', x: pl.x, z: pl.z, rot: pl.rot, slot: pl.slot, steps: pl.steps, y: pl.steps.top, owner, built: true, frame: F })); }
    const ctr = [P.w * G / 2, P.d * G / 2]; mkP('house_roof', ctr[0], ctr[1], 0, 'R', { hw: P.w, hd: P.d, style: P.roof, rmat: L.roofMat });
    let bed = null; for (const [t, fx, fz, fr] of P.furn) { const st = mkP(t, ctr[0] + fx, ctr[1] + fz, fr, null, { y: +(y + 0.22).toFixed(2) }); if (t === 'bed') { bed = st; addPieceBoxes(st); } }
    const sg = mkP('settle_sign', ctr[0] + L.sign.lx, ctr[1] + L.sign.lz, L.sign.rot, null, { y: undefined }); sg.y = S.terrainH(sg.x, sg.z); if (bed) sg.bed = bed.id; sg.open = false;
    for (const st of made) { if (isPiece(st) && !st.boxes && st.type !== 'bed') addPieceBoxes(st); ev({ k: 'struct', s: structOut(st) }); }
    navDirty(kit.x, kit.z, Math.max(P.w, P.d) * G); if (c) { gainXp(c, XPL.act.build * 4, 'build'); c.msg(`${B.name} built! The sign by the door opens it for settlement (F).`, 'good'); }
  }
  // what an open sign's house still needs before a settler will come
  function signStatus(sg) {
    const bed = sg.bed && W.structs.get(sg.bed); if (!bed || !bed.built) return { ok: false, why: 'no bed in this house' };
    const occ = banners().flatMap(b => (b.settlers || []).filter(r => r.bed === bed.id)); if (occ.length) return { ok: true, occ: occ[0].name };
    const b = banners().find(b => b.owner && sameSide(b.owner, sg.owner) && inSettle(b, sg.x, sg.z)); if (!b) return { ok: false, why: 'needs your Settlement Banner within 30 m' };
    if ((b.settlers || []).length >= SETTLE.maxPer) return { ok: false, why: 'your settlement is full' };
    const R = bedroomOf(bed); if (!R.ok) return { ok: false, why: { open: 'the room is not closed in', small: 'the room is under 2×2', bare: 'needs furniture', shared: 'more than one bed in the room', nodoor: 'needs a door', nofloor: 'needs a floor', noroof: 'needs a roof' }[R.why] || R.why };
    if (claimedBeds().has(bed.id)) return { ok: false, why: 'the bed is taken' }; return { ok: true };
  }
  function signUse(c, sg) {
    if (sg.owner && !sameSide(sg.owner, c.name)) return c.msg(`That is ${sg.owner}'s house.`, 'info', 'sign');
    sg.open = !sg.open; const S2 = signStatus(sg); sg.sw = S2.occ ? 'home of ' + S2.occ : S2.ok ? '' : S2.why;
    if (sg.open) { if (S2.occ) c.msg(`${S2.occ} already lives here.`, 'info'); else if (S2.ok) { c.msg('Open for settlement: a settler is on the way.', 'good'); for (const b of banners()) if (inSettle(b, sg.x, sg.z)) b.arriveAt = Math.min(b.arriveAt ?? 1e12, W.clock + 25); } else c.msg(`Open for settlement, but ${S2.why}.`, 'info'); }
    else c.msg('Closed: no settler will move in here.', 'info');
    ev({ k: 'struct', s: structOut(sg) });
  }
  const signOf = bed => { for (const s of W.structs.values()) if (s.type === 'settle_sign' && s.bed === bed.id) return s; return null; };
  function stepSigns() { for (const sg of W.structs.values()) { if (sg.type !== 'settle_sign' || !sg.built) continue; if (!sg.bed) { let best = null, bd = 6; for (const b of W.structs.values()) if (b.type === 'bed' && b.built) { const d = Math.hypot(b.x - sg.x, b.z - sg.z); if (d < bd) { bd = d; best = b; } } if (best && !signOf(best)) sg.bed = best.id; }
    const S2 = signStatus(sg), w = S2.occ ? 'home of ' + S2.occ : S2.ok ? '' : S2.why; if (w !== sg.sw) { sg.sw = w; ev({ k: 'struct', s: structOut(sg) }); } } }
  function bannerInfo(c, b) {
    const n = (b.settlers || []).length, cl = claimedBeds(), walls = wallSlots(); let free = 0, beds = 0, why = ''; for (const s of W.structs.values()) if (s.type === 'bed' && s.built && inSettle(b, s.x, s.z)) { beds++; if (!cl.has(s.id)) { const R = bedroomOf(s, walls); if (R.ok) free++; else why = why || R.why; } }
    const WHY = { open: "a free bed's room isn't enclosed: it needs walls, windows or doors on every side", small: "a free bed's room is smaller than 2×2 floor squares", bare: "a free bed's room needs a piece of furniture (chair, table, nightstand, rug...)", shared: "each settler needs a bedroom of their own: one bed to a room", nodoor: "a free bed's room needs a door", nofloor: "a free bed's room needs a floor on every square (a 2×2 foundation or bigger)", noroof: "a free bed's room needs a roof over every square" };
    const jobs = {}; for (const r of b.settlers || []) jobs[r.job] = (jobs[r.job] || 0) + 1;
    c.msg(`${b.owner}'s ${settleTitle(n)}: ${n} settler${n === 1 ? '' : 's'}${n ? ' (' + Object.entries(jobs).map(([j, k]) => k + ' ' + j + (k > 1 ? 's' : '')).join(', ') + ')' : ''}. ${free ? `${free} free bedroom${free > 1 ? 's' : ''} — a settler should arrive soon.` : why ? `No settler will come yet: ${WHY[why]}.` : beds ? 'Build more bedrooms within 30 m to attract settlers.' : 'Build a bedroom within 30 m to attract settlers: a walled room of their own with a door, at least 2×2 floor squares, with a bed and a piece of furniture.'}${stockpileOf(b) ? '' : ' A stockpile lets settlers store what they gather.'}`, 'info');
  }
  /* storage: barrels, pallets, boxes, chests and stockpiles hold counts of items */
  const storeCount = st => Object.values(st.inv || {}).reduce((a, n) => a + n, 0);
  function storeAccess(c, st) {
    const B = BUILDS[st.type]; if (!st.owner || st.owner === c.name) return true;
    const p = st.perm || (B.store.perm ? 'me' : 'all'); if (p === 'all') return true; if (p === 'party') { const P = partyOf(st.owner); return !!(P && P.members.has(c.name)); } if (p === 'guild') return guildmates(st.owner, c.name); return false;
  }
  function storeOp(c, m) {
    const st = W.structs.get(m.id); if (!st || !st.built || !c.alive) return; const B = BUILDS[st.type]; if (!B.store) return; if (st.ship && !(c.deck && c.deck.lvl === st.lvl && Math.hypot(c.deck.lx - st.lx, c.deck.lz - st.lz) < 2.2)) return c.msg('Get closer.', 'info'); if (Math.hypot(st.x - c.x, st.z - c.z) > st.r + 2.2) return c.msg('Get closer.', 'info');
    if (m.op === 'perm') { if (st.owner !== c.name) return; if (m.perm === 'guild' && !guildOf(c.name)) return c.msg('You are not in a guild. Join or found one at a guildstone.', 'info'); st.perm = ['me', 'party', 'guild', 'all'].includes(m.perm) ? m.perm : 'me'; ev({ k: 'struct', s: structOut(st) }); return c.msg(st.perm === 'me' ? `Only you can use this ${B.name.toLowerCase()} now.` : st.perm === 'party' ? `Your party can use this ${B.name.toLowerCase()} now.` : st.perm === 'guild' ? `Your guild can use this ${B.name.toLowerCase()} now, even while you're away.` : `Anyone can use this ${B.name.toLowerCase()} now${B.store.perm ? '' : ' (taking from it is still theft for people outside your party)'}.`, 'info'); }
    if (!storeAccess(c, st)) return c.msg(`${st.owner}'s chest is locked.`, 'bad', 'lock');
    st.inv = st.inv || {}; const allow = id => !B.store.only || B.store.only.includes(id);
    const theft = () => { const P = st.owner && partyOf(st.owner); if (st.owner && st.owner !== c.name && !B.store.perm && (st.perm || 'all') === 'all' && !(P && P.members.has(c.name)) && !guildmates(st.owner, c.name) && c.flagT <= 0) flag(c, `took from ${st.owner}'s ${B.name.toLowerCase()}`); };
    if (m.op === 'putx' && Number.isInteger(m.idx)) {   // a whole item (enchanted, or a pack with things in it) goes in as it is
      const q = c.inv[m.idx]; if (!q || !held(q)) return; if (B.store.only) return c.msg(`The ${B.name.toLowerCase()} doesn't hold that.`, 'info'); st.xi = st.xi || []; if (st.xi.length >= 12) return c.msg(`The ${B.name.toLowerCase()} holds 12 enchanted things or full packs at most.`, 'info');
      st.xi.push(q); c.inv[m.idx] = null; c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); return; }
    if (m.op === 'takex' && Number.isInteger(m.i)) { const q = st.xi && st.xi[m.i]; if (!q) return; if (invPut(c, q)) return c.msg(q.inv && q.inv.length ? 'No free place in your main inventory for a full pack.' : 'Your bags are full.', 'info', 'full'); st.xi.splice(m.i, 1); theft(); c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); return; }
    if (m.op === 'put' || m.op === 'putall') {
      const ids = m.op === 'putall' ? [...new Set(c.inv.filter(Boolean).map(q => q.id).concat(c.carry && c.carry.type === 'log' ? ['log'] : []))].filter(allow) : [m.item]; let moved = 0;
      for (const id of ids) {
        if (!allow(id)) continue; const room = S.storeRoom(B, st.inv, id); if (room <= 0) { c.msg(`The ${B.name.toLowerCase()} ${B.store.stacks ? 'has no room for that' : 'is full'}.`, 'info'); continue; }
        if (id === 'log') { if (!(c.carry && c.carry.type === 'log')) { if (m.op !== 'putall') c.msg('Carry a log to put it here.', 'info'); continue; } const k = Math.min(room, m.n === 1 ? 1 : c.carry.n); { const ws = logWoods(c); for (let i = 0; i < k; i++) { const key = 'log_' + ws[ws.length - 1 - i]; st.inv[key] = (st.inv[key] || 0) + 1; } } c.carry.n -= k; if (c.carry.n <= 0) c.carry = null; moved += k; continue; }
        const n = Math.min(room, m.op === 'putall' || m.n === -1 ? invCount(c, id) : Math.min(invCount(c, id), m.n > 0 ? m.n : (ITEMS[id] ? ITEMS[id].stack || 1 : 1))); if (n <= 0) continue; invTake(c, id, n); st.inv[id] = (st.inv[id] || 0) + n; moved += n;
      }
      if (moved) { c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); } return;
    }
    if (m.op === 'take' || m.op === 'takeall') {
      if (st.owner === HW) hwProvoke(c);   // stealing from the Hearthwardens
      const ids = m.op === 'takeall' ? Object.keys(st.inv) : [m.item]; let got = 0;
      for (const id of ids) {
        const have = st.inv[id] || 0; if (!have) continue;
        if (id === 'log' || id.startsWith('log_')) { const wd = id === 'log' ? 'oak' : id.slice(4); let k = 0; while (st.inv[id] > 0 && (k < 1 || (m.n !== 1 && c.carry && c.carry.n < LOG_MAX)) && (!c.carry || (c.carry.type === 'log' && c.carry.n < LOG_MAX))) { logAdd(c, wd); st.inv[id]--; k++; } if (!k) { c.msg(`Your arms are full (${LOG_MAX} logs at most).`, 'info'); continue; } c.c.st = 'idle'; got += k; if (!st.inv[id]) delete st.inv[id]; continue; }
        const want = m.op === 'takeall' || m.n === -1 ? have : Math.min(have, m.n > 0 ? m.n : (ITEMS[id] ? ITEMS[id].stack || 1 : 1)); const left = invAdd(c, id, want); const n = want - left; if (!n) { c.msg('Your bags are full.', 'info', 'full'); break; }
        st.inv[id] = have - n; if (!st.inv[id]) delete st.inv[id]; got += n;
      }
      if (got) { theft(); c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); }
    }
  }
  function stockTake(c, sp) {
    const inv = sp.inv || {}; if (!Object.keys(inv).length) return c.msg('The stockpile is empty.', 'info');
    if (sp.owner && sp.owner !== c.name && !sameSide(sp.owner, c.name) && c.flagT <= 0) flag(c, `took from ${sp.owner}'s stockpile`);
    const got = []; for (const [id, n] of Object.entries(inv)) { const left = invAdd(c, id, n); if (left < n) got.push(`${n - left} ${ITEMS[id] ? ITEMS[id].name : id}`); if (left) inv[id] = left; else delete inv[id]; }
    c.youDirty = true; ev({ k: 'struct', s: structOut(sp) }); c.msg(got.length ? `Took ${got.join(', ')}.` : 'Your bags are full.', got.length ? 'good' : 'info');
  }
  function settlerUse(c, a) {
    const rec = a.settle.rec, b = W.structs.get(a.settle.bid); if (!b) return;
    if (b.owner !== c.name) return c.msg(`${a.name}, a ${rec.job} from ${b.owner}'s settlement.`, 'info', 'settler');
    const J = SETTLE.jobs; rec.job = J[(J.indexOf(rec.job) + 1) % J.length];
    const x = a.x, z = a.z; removeChar(a); spawnSettler(b, rec, x, z); c.msg(`${a.name} will work as a ${rec.job} now.`, 'good');
  }
  function npcSleep(c, st) { c.sleep = { bed: st.id }; c.x = st.x; c.z = st.z; c.y = c.gy = (st.y || 0) + 0.5; c.vx = c.vz = 0; c.dx = c.dz = 0; c.yaw = c.faceYaw = st.rot; c.c.st = 'idle'; ev({ k: 'sleep', id: c.id, on: 1 }); }
  class SettlerAI extends CivAI {
    constructor(c, b, rec) { super(c); this.bid = b.id; this.rec = rec; this.task = null; this.load = {}; this.workT = 0; this.findT = 0; this.goingHome = 0; }
    arrive() { this.goingHome = 1; }
    banner() { return W.structs.get(this.bid); }
    pickTarget() { const b = this.banner(); return b ? spawnPoint(b.x, b.z, 2, 10) : super.pickTarget(); }
    go(x, z, speed) { const c = this.c; pathSteer(c, this, x, z, speed || 1.5); if (Math.hypot(c.dx, c.dz) > 0.3) c.faceYaw = Math.atan2(c.dx, c.dz); this.trackStuck(x, z); }
    trackStuck(x, z) { const c = this.c; this.pT = (this.pT || 0) + 1 / 30; if (this.pT > 4) { if (this.pp && Math.hypot(c.x - this.pp[0], c.z - this.pp[1]) < 0.5) { this.task = null; this.findT = 3; const p = spawnPoint(x, z, 0, 1.5); if (p && Math.random() < 0.5) { c.x = p.x; c.z = p.z; ev({ k: 'tp', id: c.id }); } } this.pp = [c.x, c.z]; this.pT = 0; } }
    findTask(b) {
      const c = this.c, job = this.rec.job; const taken = new Set(); for (const o of W.chars.values()) if (o !== c && o.ai && o.ai.task) taken.add(o.ai.task.id);
      if (job === 'farmer') {
        let best = null, bd = 1e9; const sp = stockpileOf(b), seeds = sp && sp.inv ? Object.keys(sp.inv).filter(k => ITEMS[k] && ITEMS[k].seed) : [];
        for (const s of W.structs.values()) { if (s.type !== 'farm_plot' || !s.built || !inSettle(b, s.x, s.z, 6)) continue; if (taken.has(s.id)) continue;
          const CR = s.crop && S.CROPS[s.crop]; let pr = 0; if (CR && s.g >= 1) pr = 3; else if (CR && !(s.wetT > 0)) pr = 2; else if (!CR && (seeds.length || this.load.seed)) pr = 1; if (!pr) continue;
          const d = Math.hypot(s.x - c.x, s.z - c.z) - pr * 15; if (d < bd) { bd = d; best = s; } }
        return best ? { kind: 'plot', id: best.id, x: best.x, z: best.z } : null;
      }
      if (job === 'crafter') {
        let best = null, bd = 1e9; for (const s of W.structs.values()) { if (!s.built || !s.orders || !s.orders.length || !inSettle(b, s.x, s.z, 8) || taken.has(s.id)) continue; const d = Math.hypot(s.x - c.x, s.z - c.z); if (d < bd) { bd = d; best = s; } }
        return best ? { kind: 'work', id: best.id, x: best.x, z: best.z } : null;
      }
      if (job === 'gatherer') {
        let best = null, bd = 1e9; for (const p of W.plants.values()) { if (!p.ripe || !inSettle(b, p.x, p.z, 15)) continue; if (taken.has(p.id)) continue; const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bd) { bd = d; best = p; } }
        return best ? { kind: 'plant', id: best.id, x: best.x, z: best.z } : null;
      }
      return null;
    }
    doTask(b) {
      const t = this.task; this.task = null; const c = this.c;
      if (t.kind === 'plot') {
        const s = W.structs.get(t.id); if (!s || !s.built) return; const CR = s.crop && S.CROPS[s.crop];
        if (CR && s.g >= 1) { const n = CR.n[0] + Math.floor(Math.random() * (CR.n[1] - CR.n[0] + 1)); this.load[CR.give] = (this.load[CR.give] || 0) + n; if (Math.random() < 0.6) this.load[CR.seed] = (this.load[CR.seed] || 0) + 1; s.g = 0; ev({ k: 'harvest', id: c.id, type: 'crop', x: r2(s.x), z: r2(s.z) }); }
        else if (CR && !(s.wetT > 0)) { for (const p of W.structs.values()) if (p.type === 'farm_plot' && p.built && Math.hypot(p.x - s.x, p.z - s.z) < S.FARM.waterR) { p.wetT = S.FARM.wetDays * W.dayLen; ev({ k: 'struct', s: structOut(p) }); } ev({ k: 'splash', x: r2(s.x), z: r2(s.z) }); }
        else if (!CR) { const sp = stockpileOf(b); let seed = Object.keys(this.load).find(k => ITEMS[k] && ITEMS[k].seed); if (!seed && sp && sp.inv) { seed = Object.keys(sp.inv).find(k => ITEMS[k] && ITEMS[k].seed); if (seed) { sp.inv[seed]--; if (!sp.inv[seed]) delete sp.inv[seed]; ev({ k: 'struct', s: structOut(sp) }); } } else if (seed) { this.load[seed]--; if (!this.load[seed]) delete this.load[seed]; }
          if (seed) { s.crop = ITEMS[seed].seed; s.g = 0; ev({ k: 'harvest', id: c.id, type: 'plant', x: r2(s.x), z: r2(s.z) }); } }
        ev({ k: 'struct', s: structOut(s) });
      } else if (t.kind === 'plant') {
        const p = W.plants.get(t.id); if (!p || !p.ripe) return; const P = PLANTS[p.type]; const n = P.n[0] + Math.floor(Math.random() * (P.n[1] - P.n[0] + 1));
        this.load[P.give] = (this.load[P.give] || 0) + n; if (P.seed && Math.random() < P.seed[1]) this.load[P.seed[0]] = (this.load[P.seed[0]] || 0) + 1;
        p.ripe = false; p.regrowAt = W.clock + P.regrow * rand(0.8, 1.2); ev({ k: 'plant', p: plantOut(p) }); ev({ k: 'harvest', id: c.id, type: p.type, x: r2(p.x), z: r2(p.z) });
      }
    }
    update(dt) {
      const c = this.c; if (c.state !== 'active') return; const b = this.banner();
      for (const f of W.fear) if (f.t > this.lastFear && Math.hypot(f.x - c.x, f.z - c.z) < f.r) { if (c.sleep) wake(c); this.fear(f.x, f.z); } this.lastFear = W.clock;
      if (c.sleep) { if (!isNight()) wake(c); else return; }
      if (!b || this.mode === 'flee' || this.mode === 'cower') { this.task = null; return super.update(dt); }
      c.panic = false; c.cower = false;
      if (this.goingHome) { if (Math.hypot(b.x - c.x, b.z - c.z) < 6) this.goingHome = 0; else return this.go(b.x, b.z, 1.6); }
      if (isNight()) { const bed = W.structs.get(this.rec.bed); if (bed) { const bb = bed.boxes && bed.boxes[0], d = bb ? Math.hypot(c.x - clamp(c.x, bb.x0, bb.x1), c.z - clamp(c.z, bb.z0, bb.z1)) : Math.hypot(bed.x - c.x, bed.z - c.z); if (d < 0.9 && !Object.keys(this.load).length && ![...W.chars.values()].some(o => o.sleep && o.sleep.bed === bed.id)) { npcSleep(c, bed); return; } if (!Object.keys(this.load).length) return this.go(bed.x, bed.z, 1.5); } }
      const loadN = Object.values(this.load).reduce((a, n) => a + n, 0);
      if (loadN >= 6 || (loadN && !this.task && this.findT > 0) || (loadN && isNight())) {
        const sp = stockpileOf(b) || b; if (Math.hypot(sp.x - c.x, sp.z - c.z) < sp.r + 1.1) { for (const [id, n] of Object.entries(this.load)) stockAdd(b, id, n, c.x, c.z); this.load = {}; c.dx = c.dz = 0; return; }
        return this.go(sp.x, sp.z, 1.5);
      }
      this.findT -= dt; if (!this.task && this.findT <= 0) { this.task = this.findTask(b); this.findT = this.task ? 0 : 4; this.workT = 0; }
      if (this.task) {
        const t = this.task; const d = Math.hypot(t.x - c.x, t.z - c.z);
        if (t.kind === 'work') { const st = W.structs.get(t.id); if (!st || !st.built || !st.orders || !st.orders.length) { this.task = null; this.findT = 2; return; } if (d - st.r > 1.0) return this.go(t.x, t.z, 1.6); c.dx = c.dz = 0; c.faceYaw = Math.atan2(t.x - c.x, t.z - c.z); workOn(st, c, dt, 0.7); return; }
        if (d > 0.9) { this.workT = 0; return this.go(t.x, t.z, 1.6); }
        c.dx = c.dz = 0; c.faceYaw = Math.atan2(t.x - c.x, t.z - c.z); this.workT += dt; if (this.workT > 1.6) this.doTask(b); return;
      }
      if (loadN) { const sp = stockpileOf(b) || b; if (Math.hypot(sp.x - c.x, sp.z - c.z) < sp.r + 1.1) { for (const [id, n] of Object.entries(this.load)) stockAdd(b, id, n, c.x, c.z); this.load = {}; return; } return this.go(sp.x, sp.z, 1.5); }
      super.update(dt);
    }
  }
  /* ---------------- guilds: a lasting party, kept at a guildstone ----------------
     Members stay members while offline. A guild's chests can be shared with it, guildmates count as allies
     (doors, building on each other's land, no theft), and the guild's name shows under each member's name.
     Everything is managed at the guild's stone: founding, applying, accepting, ranks, leaving. */
  const GUILD_MAX = 30;
  let GOF = null;
  function guildIndex() { if (!GOF) { GOF = new Map(); for (const g of Object.values(W.guilds)) for (const n of g.members) GOF.set(n, g); } return GOF; }
  function guildOf(name) { return name ? guildIndex().get(name) || null : null; }
  function guildName(name) { const g = guildOf(name); return g ? g.name : undefined; }
  function guildmates(a, b) { if (!a || !b) return false; const g = guildOf(a); return !!g && g === guildOf(b); }
  function guildRole(g, name) { return !g ? 'none' : g.leader === name ? 'leader' : g.officers.includes(name) ? 'officer' : g.members.includes(name) ? 'member' : g.apps.includes(name) ? 'applicant' : 'none'; }
  /* land you hold: a standing watchtower of yours in this hex, or a fort you lead */
  function ownsLand(c, x, z) { const h = HEXES.get(S.hexKeyAt(x, z)); if (!h) return false; if (h.main) return h.main !== 'town' && W.forts[h.main] && W.forts[h.main].owner === c.name; const t = towerOf(h.key); return !!(t && t.built && t.owner === c.name); }
  function guildChanged(names, why) { GOF = null; const ns = new Set(names); for (const st of W.structs.values()) if (st.owner && ns.has(st.owner) && BUILDS[st.type] && BUILDS[st.type].store) ev({ k: 'struct', s: structOut(st) });   // chests show their owner's guild
    for (const n of ns) { const o = settlerOnline(n); if (o) { lookChanged(o); if (why) o.msg(why, 'info', 'guild'); } } }
  function tellOfficers(g, text) { for (const n of [g.leader, ...g.officers]) { const o = settlerOnline(n); if (o) o.msg(text, 'info', 'guildapp'); } }
  /* ---------------- waystones ---------------- */
  const wayKey = st => st.type === 'waystone' ? st.wkey : 'g' + st.id, wayName = st => st.type === 'waystone' ? st.wname : `${st.guild && W.guilds[st.guild] ? W.guilds[st.guild].name : st.owner + "'s"} Guild Waystone`;
  const wayKnows = (c, st) => st.type === 'waystone' ? (progOf(c.name).ways || []).includes(st.wkey) : !!st.way && st.built && !st.ship && sameSide(st.owner, c.name);
  function waysOf(c) { const L = []; for (const st of W.structs.values()) if ((st.type === 'waystone' || st.type === 'guildstone') && wayKnows(c, st)) L.push(st); return L; }
  const wayFuel = c => c.inv.reduce((a, q) => a + (q && /^essence_i\d$/.test(q.id) ? q.n : 0), 0);
  function wayUse(c, st) {
    if (st.type === 'waystone' && !wayKnows(c, st)) { const p = progOf(c.name); (p.ways = p.ways || []).push(st.wkey); c.youDirty = true; ev({ k: 'way', x: r2(st.x), z: r2(st.z) }); gainXp(c, XPL.act.build * 3, 'build'); return c.msg(`The runes wake under your hand. ${st.wname} is yours to travel to now.`, 'good', 'way'); }
    if (st.type === 'guildstone' && !st.way) {
      if (st.ship) return c.msg('A guildstone aboard a ship cannot be raised into a waystone: it needs solid ground.', 'info', 'way');
      if (st.owner !== c.name) return c.msg(`Only ${st.owner} can raise this guildstone into a Guild Waystone.`, 'info', 'way');
      const need = S.WAY.up; for (const [k, n] of Object.entries(need)) if (invCount(c, k) < n) return c.msg(`Raising a Guild Waystone takes ${Object.entries(need).map(([k, n]) => n + ' ' + ITEMS[k].name.toLowerCase()).join(', ')} in your pack.`, 'info', 'way');
      for (const [k, n] of Object.entries(need)) invTake(c, k, n); st.way = 1; c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); ev({ k: 'way', x: r2(st.x), z: r2(st.z) }); ev({ k: 'thud', x: r2(st.x), z: r2(st.z), big: 1 });
      return c.msg('The stone splits and a ring of runes rises from it: your Guild Waystone. Press E at it to travel.', 'good', 'way'); }
    if (!wayKnows(c, st)) return c.msg('This waystone answers only to the guild that raised it.', 'info', 'way');
    const here = wayKey(st), list = waysOf(c).filter(o => o !== st).map(o => ({ k: wayKey(o), name: wayName(o), x: r2(o.x), z: r2(o.z), cost: S.wayCost(st.x, st.z, o.x, o.z), wild: o.type === 'waystone' ? 1 : 0 })).sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
    send(c.client, { t: 'ways', at: st.id, here: wayName(st), list, fuel: wayFuel(c) });
  }
  function wayGo(c, m) {
    const st = W.structs.get(m.at), to = [...W.structs.values()].find(o => (o.type === 'waystone' || o.type === 'guildstone') && wayKey(o) === m.to); if (!c.alive || c.state !== 'active' || !st || !to || st === to) return;
    if (Math.hypot(st.x - c.x, st.z - c.z) > st.r + 3.5) return c.msg('Stand at the waystone to travel.', 'info', 'way'); if (!wayKnows(c, st) || !wayKnows(c, to)) return; if ((c.wayT || 0) > W.clock) return c.msg('The runes are still cooling. Wait a moment.', 'info', 'way');
    const cost = S.wayCost(st.x, st.z, to.x, to.z); if (wayFuel(c) < cost) return c.msg(`The crossing to ${wayName(to)} burns ${cost} incorporeal essence. You have ${wayFuel(c)}.`, 'info', 'way');
    let left = cost; for (let t = 1; t <= 5 && left > 0; t++) { const have = invCount(c, 'essence_i' + t), k = Math.min(have, left); if (k) { invTake(c, 'essence_i' + t, k); left -= k; } }
    if (c.mount) dismount(c, true); if (c.deck) leaveDeck(c); let px = to.x, pz = to.z + to.r + 1.3; for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283, x = to.x + Math.sin(a) * (to.r + 1.3), z = to.z + Math.cos(a) * (to.r + 1.3); if (freeAt(x, z) !== null && S.terrainH(x, z) > S.WL + 0.2) { px = x; pz = z; break; } }
    ev({ k: 'way', x: r2(c.x), z: r2(c.z), go: 1 }); c.x = px; c.z = pz; c.y = c.gy = S.supportAt(px, pz, S.terrainH(px, pz) + 1.5, standCands(px, pz)); c.vx = c.vz = c.vy = 0; c.swim = false; c.wayT = W.clock + S.WAY.cd; c.youDirty = true; ev({ k: 'tp', id: c.id }); ev({ k: 'way', x: r2(px), z: r2(pz), go: 1 });
    c.msg(`You step through to ${wayName(to)} (${cost} essence spent).`, 'good', 'way');
  }
  function guildPanel(c, st) {
    const g = st.guild ? W.guilds[st.guild] : null, mine = guildOf(c.name);
    send(c.client, { t: 'guild', stone: st.id, owner: st.owner, me: guildRole(g, c.name), myGuild: mine ? mine.name : '', myLead: !!(mine && mine.leader === c.name && !(mine.stone && W.structs.get(mine.stone))),
      guild: g ? { name: g.name, leader: g.leader, officers: g.officers, members: g.members.map(n => [n, settlerOnline(n) ? 1 : 0]), apps: g.apps, made: g.made, max: GUILD_MAX } : null });
  }
  const cleanGuildName = s => String(s || '').replace(/[^A-Za-z0-9 '\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
  function guildOp(c, m) {
    if (!c.alive) return; const st = W.structs.get(m.stone); if (!st || st.type !== 'guildstone' || !st.built) return; if (Math.hypot(st.x - c.x, st.z - c.z) > st.r + 3) return c.msg('Go to the guildstone to do that.', 'info', 'guild');
    let g = st.guild ? W.guilds[st.guild] : null; const role = guildRole(g, c.name), who = String(m.name || '');
    const done = (names, text) => { guildChanged(names, text); guildPanel(c, st); };
    switch (m.op) {
      case 'found': {
        if (g || st.owner !== c.name) return c.msg('Only the owner of an unbound guildstone can found a guild here.', 'info', 'guild'); if (guildOf(c.name)) return c.msg('Leave your guild before founding another.', 'info', 'guild');
        const name = cleanGuildName(m.gname); if (name.length < 3) return c.msg('A guild name needs at least 3 letters (up to 20).', 'info', 'guild');
        if (Object.values(W.guilds).some(q => q.name.toLowerCase() === name.toLowerCase())) return c.msg(`There is already a guild called ${name}.`, 'info', 'guild');
        for (const q of Object.values(W.guilds)) q.apps = q.apps.filter(n => n !== c.name);
        const id = 'g' + newId(); g = W.guilds[id] = { id, name, leader: c.name, officers: [], members: [c.name], apps: [], stone: st.id, made: Date.now() }; st.guild = id;
        broadcastMsg(`${c.name} founded the guild ${name}.`, 'info'); ev({ k: 'struct', s: structOut(st) }); return done([c.name]);
      }
      case 'bind': {   // a leader whose old stone is gone raises a new one
        const mine = guildOf(c.name); if (g || st.owner !== c.name || !mine || mine.leader !== c.name) return; if (mine.stone && W.structs.get(mine.stone)) return c.msg('Your guild already has a guildstone.', 'info', 'guild');
        mine.stone = st.id; st.guild = mine.id; ev({ k: 'struct', s: structOut(st) }); return done(mine.members, `${mine.name} has a new guildstone.`);
      }
      case 'apply': {
        if (!g) return; if (guildOf(c.name)) return c.msg('You are already in a guild.', 'info', 'guild'); if (g.apps.includes(c.name)) return guildPanel(c, st);
        if (g.apps.length >= 20) return c.msg('This guild has too many applications waiting. Try again later.', 'info', 'guild');
        g.apps.push(c.name); tellOfficers(g, `${c.name} applied to join ${g.name}. Answer at your guildstone.`); c.msg(`You applied to ${g.name}. An officer will answer at the guildstone.`, 'good', 'guild'); return guildPanel(c, st);
      }
      case 'cancel': if (g) { g.apps = g.apps.filter(n => n !== c.name); } return guildPanel(c, st);
      case 'accept': case 'deny': {
        if (role !== 'leader' && role !== 'officer') return; if (!g.apps.includes(who)) return guildPanel(c, st); g.apps = g.apps.filter(n => n !== who);
        if (m.op === 'deny') { const o = settlerOnline(who); if (o) o.msg(`${g.name} turned down your application.`, 'bad', 'guild'); return guildPanel(c, st); }
        if (guildOf(who)) { c.msg(`${who} has joined another guild since.`, 'info', 'guild'); return guildPanel(c, st); } if (g.members.length >= GUILD_MAX) return c.msg(`The guild is full (${GUILD_MAX}).`, 'info', 'guild');
        g.members.push(who); for (const q of Object.values(W.guilds)) q.apps = q.apps.filter(n => n !== who); tellOfficers(g, `${who} joined ${g.name}.`); return done([who], `You are now a member of ${g.name}.`);
      }
      case 'kick': {
        if (!g || who === c.name || !g.members.includes(who)) return; const tr = guildRole(g, who);
        if (!(role === 'leader' || (role === 'officer' && tr === 'member'))) return c.msg('Only the leader can remove officers.', 'info', 'guild');
        g.members = g.members.filter(n => n !== who); g.officers = g.officers.filter(n => n !== who); return done([who], `You were removed from ${g.name}.`);
      }
      case 'promote': case 'demote': {
        if (role !== 'leader' || !g.members.includes(who) || who === c.name) return;
        if (m.op === 'promote') { if (!g.officers.includes(who)) g.officers.push(who); } else g.officers = g.officers.filter(n => n !== who);
        return done([who], m.op === 'promote' ? `You are now an officer of ${g.name}.` : `You are no longer an officer of ${g.name}.`);
      }
      case 'lead': {
        if (role !== 'leader' || !g.members.includes(who) || who === c.name) return; g.leader = who; g.officers = g.officers.filter(n => n !== who); if (!g.officers.includes(c.name)) g.officers.push(c.name);
        return done(g.members, `${who} now leads ${g.name}.`);
      }
      case 'leave': {
        if (!g || !g.members.includes(c.name)) return; g.members = g.members.filter(n => n !== c.name); g.officers = g.officers.filter(n => n !== c.name);
        if (!g.members.length) { const stn = W.structs.get(g.stone); if (stn) { stn.guild = null; ev({ k: 'struct', s: structOut(stn) }); } delete W.guilds[g.id]; broadcastMsg(`The guild ${g.name} is no more.`, 'info'); return done([c.name], `You left ${g.name}.`); }
        if (g.leader === c.name) g.leader = g.officers[0] || g.members[0]; return done([c.name, g.leader], `${c.name} left ${g.name}.`);
      }
      case 'disband': {
        if (role !== 'leader') return; const names = g.members.slice(); delete W.guilds[g.id]; st.guild = null; ev({ k: 'struct', s: structOut(st) }); broadcastMsg(`${c.name} disbanded the guild ${g.name}.`, 'info'); return done(names, `${g.name} was disbanded.`);
      }
    }
  }
  /* ---------------- territory: hex claims through watchtowers ---------------- */
  const HEXES = new Map();
  const sideNames = n => { const L = new Set(), P = partyOf(n), g = guildOf(n); if (P) for (const m of P.members) L.add(m); if (g && W.guilds[g]) for (const m of W.guilds[g].members) L.add(m); L.delete(n); return [...L]; };
  const sameSide = (a, b) => { if (!a || !b) return false; if (a === b) return true; const P = partyOf(a); return !!(P && P.members.has(b)) || guildmates(a, b); };
  const towerOf = key => { const h = HEXES.get(key); const st = h && h.towerId && W.structs.get(h.towerId); return st || null; };
  /* who may build at x,z: the lord of a fort in its hex, the holder of a standing watchtower (and their party), nobody on the starter town's grounds */
  function claimBlocks(c, type, x, z) {
    if (type === 'mine_shaft') { const k = S.hexKeyAt(x, z); for (const o of W.structs.values()) if (o.type === 'mine_shaft' && S.hexKeyAt(o.x, o.z) === k) return 'There is already a mine shaft on this tile. Only one can stand on each.'; if (invCount(c, 'mine_blueprint') < 1) return 'You need a mine blueprint in your bags to lay out a shaft. Travelling peddlers sell them.'; }
    if (S.BUILD_ANYWHERE[type] || x > S.DUN.x) return null; const h = HEXES.get(S.hexKeyAt(x, z)); if (!h) return null;
    if (h.main === 'town') return `${S.TOWN_NAME}'s grounds belong to no one. Build out in the wilds.`;
    if (h.main) { const F = FORT[h.main]; return fortSide(h.main, c.name) ? null : `This is ${F.name}'s land. Capture the fort to build here.`; }
    if (h.camp) return `This land belongs to the ${S.CAMPS[h.camp] ? S.CAMPS[h.camp].name : 'camp'}. No one can build here.`;
    const st = towerOf(h.key); if (!st) return null;
    if (!st.built) return 'This land is unclaimed. Rebuild its ruined watchtower (logs, stone, branches and fiber) to claim it, then you can build here.';
    return sameSide(st.owner, c.name) ? null : `This land is claimed by ${st.owner}. Bring down their watchtower to take it.`;
  }
  function hexStructTypes(st) { const L = []; for (const o of W.structs.values()) if (o !== st && o.built && o.hex !== st.hex && (o.owner === st.owner || sameSide(st.owner, o.owner)) && S.hexKeyAt(o.x, o.z) === st.hex) L.push(o.type); return L; }
  function towerOut(st) { const up = st.built ? S.upkeepFor(hexStructTypes(st)) : null; return { hex: st.hex, builder: st.builder || '', stash: st.stash || {}, ledger: st.ledger || [], up, due: st.built && st.upAt ? Math.max(0, Math.round(st.upAt - W.clock)) : 0, day: S.UPKEEP_SEC }; }

  /* ---------------- the Hearthwardens ----------------
     A guild of the world's own. Three of them arrive in an unclaimed hex a few tiles out from the starter town, raise its watchtower and settle: a fire
     and beds at first, then a palisade and workshops, more hands and better gear as time passes. They are neutral: they watch you come and go, and fight
     only those who strike them or their walls (and they remember it). Grown to full strength, they send war parties out to hunt people and break doors,
     and only ever against players who are online. Bring their tower down and they scatter, to found a new camp elsewhere later. */
  const HW = 'Hearthwardens';
  const HW_NAMES = ['Aldric', 'Brenna', 'Corwin', 'Dagny', 'Edda', 'Faramund', 'Gisela', 'Hroth', 'Isolde', 'Joss', 'Kettil', 'Liesel', 'Maren', 'Osric'];
  const hwRng = n => { let a = ((W.seed | 0) ^ 0x48573 ^ (n * 2654435761)) >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const hwFoe = nm => !!(W.hw && W.hw.kos && W.hw.kos[nm]);   // whoever has hurt one of them, broken their walls or stolen from them: killed on sight from then on, by this band and every band after it
  function hwProvoke(a) {
    if (!W.hw || !a) return; const nm = a.kind === 'player' ? a.name : a.companion || a.ownerName || ''; if (!nm) return;
    if (hwFoe(nm)) return; (W.hw.kos = W.hw.kos || {})[nm] = 1; const o = settlerOnline(nm); if (o) o.msg('The Hearthwardens will never forget that. From now on they will kill you on sight.', 'bad', 'hwfoe');
  }
  /* now and then one of them turns to look at a player who has come near */
  function hwGlance(c, ai, dt) {
    ai.glT = (ai.glT || rand(2, 6)) - dt;
    if (ai.glance) { const p = W.chars.get(ai.glance); if (!p || !p.alive || ai.glT < -2.6 || Math.hypot(p.x - c.x, p.z - c.z) > 13) { ai.glance = 0; ai.glT = rand(4, 9); return false; } c.dx = c.dz = 0; c.faceYaw = Math.atan2(p.x - c.x, p.z - c.z); return true; }
    if (ai.glT > 0) return false; let best = null, bd = 10; for (const p of charsNear(c.x, c.z, 10)) { if (p.kind !== 'player' || !p.alive || hidden(p)) continue; const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bd) { bd = d; best = p; } }
    if (!best) { ai.glT = rand(1.5, 3); return false; } ai.glance = best.id; ai.glT = 0; return true;
  }
  /* a tile a few tiles out from the starter town: a ruined watchtower nobody is rebuilding, with no one's buildings near it */
  function hwPickHex() {
    const th = S.hexOf(S.TC.x, S.TC.z), cand = [];
    for (const h of W.hexes) { if (!h.tower || h.main || h.sea || h.camp) continue; const dq = h.q - th[0], dr = h.r - th[1], d = (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2; if (d < 3 || d > 5) continue;
      const st = W.structs.get(h.towerId); if (!st || st.built || st.builder || st.owner) continue; if (S.waterDepth(st.x, st.z) > 0 || S.slopeAt(st.x, st.z) > 0.5 || navIdx(st.x, st.z + 30) < 0 || navIdx(st.x, st.z - 30) < 0) continue;   // on ground their kind can find their way about
      let busy = false; for (const o of W.structs.values()) if (o !== st && o.owner && Math.abs(o.x - st.x) < 45 && Math.abs(o.z - st.z) < 45) { busy = true; break; } if (busy) continue;
      let rough = 0, wet = 0; for (const rr of [5, 9, 14, 20, 27]) for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6 + rr, px = st.x + Math.cos(a) * rr, pz = st.z + Math.sin(a) * rr; if (S.slopeAt(px, pz) > 0.6) rough++; if (S.waterDepth(px, pz) > 0) wet++; } if (rough > 5 || wet > 3) continue;   // level ground they can carry loads across
      let ways = 0; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; if (findPath(st.x + Math.cos(a) * 26, st.z + Math.sin(a) * 26, st.x + Math.cos(a) * 3, st.z + Math.sin(a) * 3)) ways++; } if (ways < 3) continue;
      cand.push(h); }
    if (!cand.length) return null; cand.sort((a, b) => a.key < b.key ? -1 : 1); return cand[Math.floor(hwRng((W.hw && W.hw.n) || 0)() * cand.length)];
  }
  /* ---- the Hearthwardens live by their own hands. They come with nothing: every tool, wall and shirt they have is gathered and
     made the way a player makes it. Branches and stones are picked up off the ground, trees are felled with a swung axe and cut
     into logs, logs are carried two at a time, planks are sawn at their own sawhorse, and a building stands only once everything
     it costs has been carried to it. What they have gathered lies in their stockpile. ---- */
  const HW_R = 90, HW_MAX = 8, HW_BAD = new Map();
  /* their village, laid out from the gateway (local +x points at it): the tower in the middle with the fire, sawhorse, stockpile and table by it,
     a field behind the tower, eight cabins in a circle around that, and a palisade ring of 2.4 m walls outside them all with one wall left out for the gateway */
  const HW_RING_N = 40, HW_RING_R = 1.2 / Math.sin(Math.PI / HW_RING_N), HW_HOUSE_R = 10.5, HW_TSEED = ['acorn', 'pine_cone', 'birch_seed'], HW_CSEED = ['wheat_seed', 'carrot_seed', 'onion_seed'];
  const HW_PLAN = [['claim_tower'], ['campfire', 2.6, 2.6], ['crafting_table', 4.8, -2.2], ['sawhorse', 1.0, 5.0], ['stockpile', 1.0, -5.0], ['cabin', 3], ['cabin', 4], ['cabin', 2], ['field'], ['cabin', 5], ['cabin', 1]]
    .concat(Array.from({ length: HW_RING_N - 1 }, (_, k) => ['palisade_wall', 'ring', k + 1])).concat([['cabin', 6], ['cabin', 0], ['cabin', 7]]);
  const HW_BASE = HW_PLAN.length;   // the village proper; what follows is their working life after it
  HW_PLAN.push(['palisade_gate', 'ring', 0], ['brick_kiln', -2.6, 5.3], ['furnace', -2.6, -5.3], ['anvil', 5.7, 0.7]);
  /* what they have learned to win from the ground and to make of it */
  const HW_ORE = { copper_ore: 'copper', iron_ore: 'iron', tin_ore: 'tin' }, HW_DERIVE = { brick: ['clay', 'kiln', 7.5], copper_bar: ['copper_ore', 'furnace', 7.5], iron_bar: ['iron_ore', 'furnace', 9] };
  const HW_METAL = [['head', 'copper_helm_kettle'], ['chest', 'copper_chainmail']];
  const hwAt = (lx, lz) => { const H = W.hw, c = Math.cos(H.gateA || 0), sn = Math.sin(H.gateA || 0); return [H.x + lx * c - lz * sn, H.z + lx * sn + lz * c]; };
  let HW_SEEDN = {};
  const HW_CAP = { log: 2, plank: 4, copper_bar: 4, iron_bar: 4, brick: 12, clay: 10, copper_ore: 6, iron_ore: 6 }, HW_WEAR = [['feet', 'fiber_wraps'], ['legs', 'fiber_pants'], ['chest', 'fiber_shirt']], HW_KEEP = { branch: 16, fiber: 16, stone: 30, log: 10, plank: 6, copper_ore: 6 };
  const hwHas = (c, id) => c.equip.main === id || invCount(c, id) > 0;
  const hwToolOf = c => c.hw % 3 === 0 ? (hwHas(c, 'copper_pick') ? 'copper_pick' : 'stone_pick') : (hwHas(c, 'copper_axe') ? 'copper_axe' : 'stone_axe');
  const hwStation = k => hwBuilt(k === 'table' ? W.hw.table : k === 'anvil' ? W.hw.anvil : W.hw.fire);
  const hwMembers = () => (W.hw.ids || []).map(id => W.chars.get(id)).filter(c => c && c.alive && c.ai);
  const hwHeld = (c, k) => k === 'log' ? (c.carry && c.carry.type === 'log' ? c.carry.n : 0) : invCount(c, k);
  const hwBad = id => { const t = HW_BAD.get(id); if (!t) return false; if (t < W.clock) { HW_BAD.delete(id); return false; } return true; };
  const hwBuilt = id => { const st = id && W.structs.get(id); return st && st.built ? st : null; };
  /* their goods: in the stockpile once they have one, and before that kept inside the tower */
  function hwStore() { const sp = hwBuilt(W.hw.sp); return sp && sp.owner === HW ? sp : null; }
  function hwInv() { const sp = hwStore(); if (sp) return sp.inv = sp.inv || {}; return W.hw.stock = W.hw.stock || {}; }
  function hwCount(k) { const inv = hwInv(), L = S.CATS[k]; let n = 0; for (const id in inv) if (id === k || (L && L.includes(id))) n += inv[id]; return n; }
  function hwStockAdd(id, n) { if (!(n > 0)) return; const inv = hwInv(); inv[id] = (inv[id] || 0) + n; const sp = hwStore(); if (sp) ev({ k: 'struct', s: structOut(sp) }); }
  function hwStockTake(k, n) { const inv = hwInv(), L = S.CATS[k], got = []; for (const id of Object.keys(inv)) { if (n <= 0) break; if (id !== k && !(L && L.includes(id))) continue; const q = Math.min(n, inv[id]); inv[id] -= q; if (!inv[id]) delete inv[id]; n -= q; got.push([id, q]); } const sp = hwStore(); if (sp && got.length) ev({ k: 'struct', s: structOut(sp) }); return got; }
  const hwStoreAt = () => hwStore() || W.structs.get(W.hw.tower);
  function hwSite() { const st = W.hw.site && W.structs.get(W.hw.site); return st && !st.built ? st : null; }
  function hwDropLogs(c) { if (!c.carry || c.carry.type !== 'log') return; for (let i = 0; i < c.carry.n; i++) spawnItem('log', c.x + rand(-0.4, 0.4), 0.8, c.z + rand(-0.4, 0.4), rand(-0.5, 0.5), 1, rand(-0.5, 0.5), undefined, false, false, c.carry.wood || 'oak'); c.carry = null; lookChanged(c); }
  function hwWield(c, id) { const i = c.inv.findIndex(s => s && s.id === id); if (i < 0) return false; const old = c.equip.main; c.equip.main = id; c.inv[i] = old ? { id: old, n: 1 } : null; recalc(c); lookChanged(c); return true; }
  function hwQuit(c, ai, wait) { ai.job = null; ai.jobT = wait || 0; }
  /* can this one get hold of that material at all? */
  function hwCan(c, k) {
    if (k === 'branch' || k === 'fiber' || k === 'stone') return true; const chop = (c.w && c.w.chop) > 0; if (HW_TSEED.includes(k)) return hwCount(k) > 0 || HW_SEEDN[k] > 0;
    if (k === 'log') return chop || hwCount('log') > 0; if (k === 'plank') return hwCount('plank') > 0 || (!!hwBuilt(W.hw.saw) && (chop || hwCount('log') > 0));
    if (k === 'clay') return true; if (HW_ORE[k]) return hwCount(k) > 0 || ((c.w && c.w.mine) > 0 && hwOreKnown(k));
    if (HW_DERIVE[k]) { const [src, sk] = HW_DERIVE[k]; return hwCount(k) > 0 || (!!hwBuilt(W.hw[sk]) && hwCan(c, src)); }
    return hwCount(k) > 0;
  }
  /* a spot for the next building, by the tower */
  /* trees (standing, felled or stumps) and boulders on ground they mean to build on: these are cleared away first */
  function hwObst(pts, r) { const ids = new Map(); for (const [px, pz] of pts) near(px, pz, r + 2, o => { if (o.ob === 'tree' && W.trees.has(o.id) && Math.hypot(o.x - px, o.z - pz) < r + o.r) ids.set(o.id, 'tree'); else if (o.ob === 'rock' && W.rocks.has(o.id) && Math.hypot(o.x - px, o.z - pz) < r + o.s * 0.85) ids.set(o.id, 'rock'); }); return [...ids].map(([id, k]) => ({ id, k })); }
  /* mark out the next building. Returns the site, 'skip' if it cannot stand there at all, 'wait' while the ground is being cleared, or null. */
  function hwPlace(q) {
    const H = W.hw, type = q[0], B = BUILDS[type]; let x, z, rot = 0, pts, clr, extra = {};
    if (q[1] === 'ring') { const a = (H.gateA || 0) + q[2] * 2 * Math.PI / HW_RING_N, tx = -Math.sin(a), tz = Math.cos(a); x = H.x + Math.cos(a) * HW_RING_R; z = H.z + Math.sin(a) * HW_RING_R; rot = Math.atan2(-Math.cos(a), -Math.sin(a)); pts = [-0.9, 0, 0.9].map(t => [x + tx * t, z + tz * t]); clr = 0.45; if (type === 'palisade_gate') extra = { have: { iron_bar: 1 } }; }
    else if (type === 'cabin') { const a = (H.gateA || 0) + (q[1] + 0.5) * Math.PI / 4; x = H.x + Math.cos(a) * HW_HOUSE_R; z = H.z + Math.sin(a) * HW_HOUSE_R; rot = Math.PI / 2 - (a + Math.PI); pts = [[x, z]]; clr = 3.9; extra = { have: { iron_bar: 1 } }; }   // the kit's one iron bar is for its lamp, which they go without (see hwHoused)
    else { const p = hwAt(q[1], q[2]); x = p[0]; z = p[1]; rot = q[3] || 0; pts = [[x, z]]; clr = B.r + 0.3; }
    for (const [px, pz] of pts) if (S.waterDepth(px, pz) > 0 || S.slopeAt(px, pz) > S.MAX_SLOPE) return 'skip';
    const ob = hwObst(pts, clr); if (ob.length) { if (!H.clearT || ob.length < H.clearN) H.clearT = W.clock; H.clearN = ob.length; if (W.clock - H.clearT > 900) { H.clear = []; H.clearT = 0; return 'skip'; } H.clear = ob; return 'wait'; }   // given up only after a quarter of an hour without headway
    H.clear = []; H.clearT = 0;
    const st = addStruct(Object.assign({ type, x: r2(x), z: r2(z), rot: +rot.toFixed(4), owner: HW, built: false }, extra)); if (!st) { H.nullN = (H.nullN || 0) + 1; if (H.nullN > 30) { H.nullN = 0; return 'skip'; } return null; } H.nullN = 0; if (type === 'cabin') H.kit = { x: st.x, z: st.z }; ev({ k: 'struct', s: structOut(st) }); return st;
  }
  /* a cabin kit has become a cabin: its pieces are theirs, its door stands open for them, its bed is somebody's, and the lamp they had no iron for is not there */
  function hwHoused() {
    const H = W.hw, K = H.kit; if (!K) return false; const have = new Set(H.built), made = [];
    for (const st of W.structs.values()) if (st.owner === HW && st.frame && st.built && !have.has(st.id) && Math.abs(st.x - K.x) < 5.5 && Math.abs(st.z - K.z) < 5.5) made.push(st);
    const bed = made.find(st => st.type === 'bed'); if (!bed) return false;
    for (const st of made) { if (st.type === 'lamp_stand') { W.structs.delete(st.id); ev({ k: 'sgone', id: st.id }); continue; } if (S.isDoorPiece(st.type)) { st.open = true; ev({ k: 'struct', s: structOut(st) }); } H.built.push(st.id); }
    (H.beds = H.beds || []).push(bed.id); H.kit = null; navDirty(K.x, K.z, 6); return true;
  }
  /* the cells of a round field, snapped to the world's farm grid; ones with a tree, boulder or building in the way are left out */
  function hwFieldCells(fx, fz, rad) {
    const out = [], seen = new Set((W.hw.plots || []).map(id => (W.structs.get(id) || {}).slot)); for (const t of W.hw.till || []) seen.add(t.slot);
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const sn = S.snapPiece('farm_plot', fx + i * 1.2, fz + j * 1.2); if (seen.has(sn.slot) || Math.hypot(sn.x - fx, sn.z - fz) > rad) continue; seen.add(sn.slot);
      if (S.waterDepth(sn.x, sn.z) > 0 || S.slopeAt(sn.x, sn.z) > 0.6 || hwObst([[sn.x, sn.z]], 0.7).length) continue; let clash = false; near(sn.x, sn.z, 4, o => { if (o.ob === 'struct' && W.structs.has(o.id) && Math.hypot(o.x - sn.x, o.z - sn.z) < o.r + 0.9) clash = true; }); if (clash) continue;
      out.push({ x: sn.x, z: sn.z, rot: sn.rot, slot: sn.slot }); }
    return out.sort((a, b) => Math.hypot(a.x - fx, a.z - fz) - Math.hypot(b.x - fx, b.z - fz));
  }
  const hwPlots = () => (W.hw.plots || []).map(id => W.structs.get(id)).filter(st => st && st.built && st.type === 'farm_plot');
  /* the nearest thing in the world that yields k and that nobody else of theirs is already going for */
  function hwFind(c, k, need) {
    const H = W.hw, taken = new Set(); for (const o of hwMembers()) if (o !== c && o.ai.job && o.ai.job.tg) taken.add(o.ai.job.tg.id);
    const ok = o => !taken.has(o.id) && !hwBad(o.id) && Math.abs(o.x - H.x) < HW_R && Math.abs(o.z - H.z) < HW_R && !S.inTown(o.x, o.z, 10) && S.waterDepth(o.x, o.z) <= 0;
    const nearest = (it, fn) => { let best = null, bd = 1e9; for (const o of it) { if (!fn(o) || !ok(o)) continue; const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < bd) { bd = d; best = o; } } return best; };
    const mk = (kind, o) => o ? { kind, id: o.id, o, k, t0: W.clock } : null; const chop = (c.w && c.w.chop) > 0, mine = (c.w && c.w.mine) > 0;
    if (k === 'fiber') return mk('plant', nearest(W.plants.values(), p => p.type === 'fiber' && p.ripe));
    if (HW_TSEED.includes(k)) return mk('item', nearest(W.items.values(), i => i.type === k));
    if (HW_ORE[k]) { const far = o => !taken.has(o.id) && !hwBad(o.id) && Math.abs(o.x - H.x) < HW_R * 3 && Math.abs(o.z - H.z) < HW_R * 3 && !S.inTown(o.x, o.z, 10) && S.waterDepth(o.x, o.z) <= 0, nf = (it, fn) => { let best = null, bd = 1e9; for (const o of it) { if (!fn(o) || !far(o)) continue; const d = Math.hypot(o.x - c.x, o.z - c.z); if (d < bd) { bd = d; best = o; } } return best; };
      const it = nf(W.items.values(), i => i.type === k && !i.wreck); if (it) return mk('item', it); return mine ? mk('rock', nf(W.rocks.values(), r => r.ore === HW_ORE[k])) : null; }
    if (k !== 'branch' && k !== 'stone' && k !== 'log') return null;
    if (k === 'log' && chop && !c.carry && need > 1) {   // at a felled trunk with empty hands: cut as many logs as are wanted before picking any up, since nobody can swing an axe with a log on their shoulder
      let loose = 0; for (const i of W.items.values()) if (i.type === 'log' && Math.abs(i.x - c.x) < 8 && Math.abs(i.z - c.z) < 8) loose++;
      if (loose < need) { const o = nearest(W.trees.values(), t => t.st === 'down' && t.logs > 0 && Math.abs(t.x - c.x) < 9 && Math.abs(t.z - c.z) < 9); if (o) return mk('buck', o); } }
    if (k === 'branch' || k === 'stone' || k === 'log') { const o = nearest(W.items.values(), i => i.type === k && !i.wreck); if (o) return mk('item', o); }
    if (k === 'stone') return mine ? mk('rock', nearest(W.rocks.values(), () => true)) : null;
    if (!chop) return null;
    if (k === 'log') { const o = nearest(W.trees.values(), t => t.st === 'down' && t.logs > 0); if (o) return mk('buck', o); }
    return mk('tree', nearest(W.trees.values(), t => t.st === 'stand' && !t.grow));
  }
  /* walk there; true once arrived. A walker who makes no headway gives the errand up and will not try that thing again for a while. */
  function hwGo(c, ai, j, x, z, nearD, dt) {
    if (S.waterDepth(c.x, c.z) > 0.75) { if (j.tg) HW_BAD.set(j.tg.id, W.clock + 3600); j.tg = null; j.sk = null; j.stuck = 3; const H = W.hw; if (H) H.oreK = {}; return false; }   // out of their depth: whatever lies across this water is not worth drowning for
    const d = Math.hypot(x - c.x, z - c.z); if (d <= nearD) { c.dx = c.dz = 0; j.sk = null; ai.jam = 0; return true; }
    pathSteer(c, ai, x, z, c.carry ? 1.9 : 2.5); if (Math.hypot(c.dx, c.dz) > 0.2) c.faceYaw = Math.atan2(c.dx, c.dz);
    const s = j.sk || (j.sk = { x: c.x, z: c.z, t: W.clock, n: 0 });
    if (W.clock - s.t > 6) { if (Math.hypot(c.x - s.x, c.z - s.z) < 0.8) { if (++s.n >= 2) { if (j.tg) HW_BAD.set(j.tg.id, W.clock + 600); j.tg = null; j.sk = null; j.stuck = (j.stuck || 0) + 1; return false; } } else s.n = 0; s.x = c.x; s.z = c.z; s.t = W.clock; }
    return false;
  }
  /* turn to it and swing what is in hand: the blow lands (or misses) by the same rules as a player's */
  function hwSwing(c, ai, j, x, z) {
    c.dx = c.dz = 0; const yaw = Math.atan2(x - c.x, z - c.z); c.faceYaw = yaw; if (Math.abs(angWrap(c.yaw - yaw)) > 0.2 || c.c.st !== 'idle' || W.clock < (ai.swT || 0)) return;
    ai.holdT = 0; if (startAttack(c, 'right')) { ai.swT = W.clock + 0.5; if (j.tg) j.tg.hit = true; } else ai.swT = W.clock + 1.5;
  }
  function hwAcquire(c, ai, j, k, need, dt) {
    if (!j.stock && hwCount(k) > 0) {   // from their own store first
      const s = hwStoreAt(); if (!hwGo(c, ai, j, s.x, s.z, s.r + 1.3, dt)) return;
      for (const [id, n] of hwStockTake(k, k === 'log' ? Math.min(need, LOG_MAX - hwHeld(c, 'log')) : need)) { if (id === 'log') { let g = 0; while (g < n && grabLog(c, 'oak')) g++; hwStockAdd('log', n - g); } else hwStockAdd(id, invAdd(c, id, n)); }
      lookChanged(c); return; }
    if (k === 'plank') return hwSaw(c, ai, j, dt);
    if (k === 'clay') return hwDig(c, ai, j, dt);
    if (HW_DERIVE[k]) return hwDerive(c, ai, j, k, need, dt);
    let tg = j.tg; if (tg && tg.hit && c.c.st === 'idle' && tg.kind !== 'tree') tg = j.tg = null;
    if (tg) { const o = tg.o, live = tg.kind === 'item' ? W.items.has(tg.id) : tg.kind === 'plant' ? o.ripe : tg.kind === 'rock' ? W.rocks.has(tg.id) : W.trees.has(tg.id) && (tg.kind === 'tree' ? o.st === 'stand' || o.st === 'fall' : o.st === 'down' && o.logs > 0);
      if (!live || tg.k !== k) tg = j.tg = null; else if (W.clock - tg.t0 > (tg.kind === 'tree' ? 200 : 100)) { HW_BAD.set(tg.id, W.clock + 600); tg = j.tg = null; } }
    if (!tg) { tg = j.tg = hwFind(c, k, need); if (k === 'log' && c.carry && (!tg || tg.kind !== 'item')) { j.tg = null; j.needs.log = hwHeld(c, 'log'); return; }   // hands full and no more lying about: take what there is
      if (!tg) return hwQuit(c, ai, 8); }
    const o = tg.o;
    if (tg.kind === 'item') { if (hwGo(c, ai, j, o.x, o.z, 1.1, dt)) { takeItem(c, o); if (W.items.has(o.id)) HW_BAD.set(o.id, W.clock + 120); else lookChanged(c); j.tg = null; } return; }
    if (tg.kind === 'plant') { if (hwGo(c, ai, j, o.x, o.z, 1.0, dt)) { c.faceYaw = Math.atan2(o.x - c.x, o.z - c.z); tg.w = (tg.w || 0) + dt; if (tg.w > 1.2) { harvest(c, o); j.tg = null; } } return; }
    if (tg.kind === 'tree') { if (o.st === 'fall') { o.byHW = true; c.dx = c.dz = 0; return; } if (hwGo(c, ai, j, o.x, o.z, o.r + 0.95, dt)) hwSwing(c, ai, j, o.x, o.z); return; }
    if (tg.kind === 'rock') { if (hwGo(c, ai, j, o.x, o.z, o.s * 0.85 + 0.8, dt)) hwSwing(c, ai, j, o.x, o.z); return; }
    hwTrunk(c, ai, j, o, dt);
  }
  /* the peddler calls: what the fields have given beyond their need goes for ore, so a village with poor rock can still work metal */
  function hwTrade(ped) { const H = W.hw; if (!H || H.dead || !hwBuilt(H.sp)) return; let got = 0; for (const [k, keep, per] of [['wheat', 30, 4], ['carrot', 12, 4], ['onion', 12, 4]]) { const lots = Math.min(Math.floor((hwCount(k) - keep) / per), 16 - got); if (lots < 1) continue; hwStockTake(k, lots * per); got += lots; }
    if (!got) return; hwStockAdd('copper_ore', got); H.oreK = {}; ev({ k: 'acry', id: ped.id }); for (const p of charsNear(ped.x, ped.z, 30)) if (p.client) p.msg(`${ped.name} trades the Hearthwardens ${got} copper ore for their spare harvest.`, 'info', 'hwtrade'); }
  /* is there ore of that kind anywhere they could walk to (looked for afresh every couple of minutes) */
  function hwOreKnown(k) { const H = W.hw, K = H.oreK || (H.oreK = {}); const q = K[k]; if (q && W.clock < q.until) return q.ok; let ok = false; for (const r of W.rocks.values()) if (r.ore === HW_ORE[k] && Math.abs(r.x - H.x) < HW_R * 3 && Math.abs(r.z - H.z) < HW_R * 3 && !hwBad(r.id) && S.waterDepth(r.x, r.z) <= 0) { ok = true; break; } K[k] = { ok, until: W.clock + 150 }; return ok; }
  /* clay: from the nearest clay bank if the land has one, otherwise from a pit they dig beyond the wall */
  function hwClaySpot() { const H = W.hw; if (H.clay) return H.clay; let best = null, bd = 1e9; for (let dx = -HW_R; dx <= HW_R; dx += 3) for (let dz = -HW_R; dz <= HW_R; dz += 3) { const x = H.x + dx, z = H.z + dz, d = Math.hypot(dx, dz); if (d < HW_RING_R + 3 || d >= bd || !S.clayAt(x, z) || S.waterDepth(x, z) > 0.15 || S.slopeAt(x, z) > S.MAX_SLOPE || S.inTown(x, z, 10) || freeAt(x, z) === null) continue; bd = d; best = [x, z, 1]; }
    if (!best) for (let k = 0; k < 24 && !best; k++) { const a = (H.gateA || 0) + 0.5 + k * 0.26, x = H.x + Math.cos(a) * (HW_RING_R + 7), z = H.z + Math.sin(a) * (HW_RING_R + 7); if (freeAt(x, z) !== null && S.waterDepth(x, z) <= 0) best = [r2(x), r2(z), 0]; }
    return H.clay = best || [H.x, H.z, 0]; }
  function hwDig(c, ai, j, dt) { const p = hwClaySpot(); if (!hwGo(c, ai, j, p[0], p[1], 1.3, dt)) return; c.faceYaw = Math.atan2(p[0] - c.x, p[1] - c.z); c.dx = c.dz = 0; j.dg = (j.dg || 0) + dt; if (j.dg >= (p[2] ? 1.2 : 2.6)) { j.dg = 0; digClay(c); } }   // a pit is slower going than a clay bank
  /* things made at a fire: bricks at the kiln, bars at the furnace. The stuff is fetched first (from the store or the ground), then worked a piece at a time. */
  function hwDerive(c, ai, j, k, need, dt) {
    const [src, sk, T] = HW_DERIVE[k], st = hwBuilt(W.hw[sk]); if (!st) return hwQuit(c, ai, 5); const have = invCount(c, src);
    if (have < need) { if (!hwCan(c, src)) return hwQuit(c, ai, 20); return hwAcquire(c, ai, j, src, need - have, dt); }
    if (!hwGo(c, ai, j, st.x, st.z, st.r + 1.1, dt)) return; c.dx = c.dz = 0; c.faceYaw = Math.atan2(st.x - c.x, st.z - c.z); j.pt = (j.pt || 0) + dt; j.born = Math.max(j.born, W.clock - 300);
    if (j.pt >= T) { j.pt = 0; invTake(c, src, 1); invAdd(c, k, 1); if (!st.fuel || st.fuel < 30) { st.fuel = 60; ev({ k: 'struct', s: structOut(st) }); } }
  }
  /* nothing to do by day: one or two of them walk a round of the land about the village and come home */
  function hwPatrol(c, ai, j, dt) {
    const H = W.hw; if (!j.pts) { j.pts = []; const a0 = rand(0, 6.28), dir = Math.random() < 0.5 ? 1 : -1; for (let k = 0; k < 4; k++) { for (let t = 0; t < 6; t++) { const a = a0 + dir * k * 1.3 + rand(-0.3, 0.3), r = rand(30, 62), x = H.x + Math.cos(a) * r, z = H.z + Math.sin(a) * r; if (freeAt(x, z) !== null && S.waterDepth(x, z) <= 0 && !S.inTown(x, z, 14)) { j.pts.push([x, z]); break; } } } j.pts.push([H.x + Math.cos(H.gateA || 0) * (HW_RING_R - 3), H.z + Math.sin(H.gateA || 0) * (HW_RING_R - 3)]); j.wi = 0; }
    if (isNight() || j.wi >= j.pts.length) { c.patAt = W.clock + rand(50, 140); return hwQuit(c, ai, 2); }
    const p = j.pts[j.wi]; if ((j.stuck || 0) >= 2) { j.stuck = 0; j.wi++; return; }
    if (hwGo(c, ai, j, p[0], p[1], 2.4, dt)) { c.dx = c.dz = 0; j.lk = (j.lk || 0) + dt; c.faceYaw += dt * 0.9; if (j.lk > 3.5) { j.lk = 0; j.wi++; } }
  }
  /* a felled trunk: any branches still on it come off first, then the far end is cut into logs */
  function hwTrunk(c, ai, j, o, dt) {
    const ux = Math.sin(o.fallDir), uz = Math.cos(o.fallDir); let px, pz;
    if (o.br) { let bk = 0; while (!(o.br & (1 << bk))) bk++; S.branchPos(o, bk, _p); px = _p.x; pz = _p.z; } else { const m = 0.4 + S.trunkLen(o, o.logs) - S.LOG_LEN / 2; px = o.x + ux * m; pz = o.z + uz * m; }
    const side = ((c.x - px) * uz - (c.z - pz) * ux) >= 0 ? 1 : -1, off = c.w.reach * 0.6 + 0.5;
    if (hwGo(c, ai, j, px + uz * side * off, pz - ux * side * off, 0.4, dt)) hwSwing(c, ai, j, px, pz);
  }
  /* clearing ground: a tree is felled, cut up and its stump grubbed out; a boulder is broken up */
  function hwClearStep(c, ai, j, dt) {
    const H = W.hw, done = () => { H.clear = (H.clear || []).filter(q => q.id !== j.clear); hwQuit(c, ai, 0.3); };
    if (j.ck === 'rock') { const o = W.rocks.get(j.clear); if (!o) return done(); if (hwGo(c, ai, j, o.x, o.z, o.s * 0.85 + 0.8, dt)) hwSwing(c, ai, j, o.x, o.z); return; }
    const o = W.trees.get(j.clear); if (!o) return done();
    if (o.st === 'fall') { o.byHW = true; c.dx = c.dz = 0; return; } if (o.st === 'down' && (o.logs > 0 || o.br)) return hwTrunk(c, ai, j, o, dt);
    if (hwGo(c, ai, j, o.x, o.z, o.r + 0.95, dt)) hwSwing(c, ai, j, o.x, o.z);
  }
  /* the field: tilling with a hoe, sowing whatever seed is in hand, reaping what is ripe */
  function hwFarmStep(c, ai, j, dt) {
    const H = W.hw;
    if (j.farm === 'till') { const t = (H.till || [])[0]; if (!t) return hwQuit(c, ai, 0.3); if (!hwGo(c, ai, j, t.x, t.z, 0.9, dt)) return; if (c.equip.main !== 'hoe' && !hwWield(c, 'hoe')) return hwQuit(c, ai, 2);
      c.faceYaw = Math.atan2(t.x - c.x, t.z - c.z); j.w = (j.w || 0) + dt; if (j.w < 1.6) return; j.w = 0; H.till.shift();
      if (![...W.structs.values()].some(st => st.slot === t.slot && st.type === 'farm_plot')) { const st = addStruct({ type: 'farm_plot', x: t.x, z: t.z, rot: t.rot, slot: t.slot, owner: HW, built: true }); if (st) { (H.plots = H.plots || []).push(st.id); ev({ k: 'struct', s: structOut(st) }); ev({ k: 'harvest', id: c.id, type: 'plant', x: r2(t.x), z: r2(t.z) }); } }
      return; }
    const sow = j.farm === 'sow'; if (sow && seedOf(c) < 0) return hwQuit(c, ai, 0.3);
    let best = null, bd = 1e9; for (const st of hwPlots()) { if (sow ? st.crop : !(st.crop && st.g >= 1)) continue; const d = Math.hypot(st.x - c.x, st.z - c.z); if (d < bd) { bd = d; best = st; } }
    if (!best) return hwQuit(c, ai, 0.3); if (!hwGo(c, ai, j, best.x, best.z, 0.9, dt)) return;
    c.faceYaw = Math.atan2(best.x - c.x, best.z - c.z); j.w = (j.w || 0) + dt; if (j.w < 0.9) return; j.w = 0; plotUse(c, best);
  }
  /* tree seeds go back in the ground, out beyond the wall, so there is wood for later */
  function hwReplant(c, ai, j, dt) {
    const H = W.hw, idx = c.inv.findIndex(s => s && HW_TSEED.includes(s.id)); if (idx < 0 || (j.tries || 0) > 5) return hwQuit(c, ai, (j.tries || 0) > 5 ? 40 : 0.3);
    if (!j.spot) { for (let k = 0; k < 12 && !j.spot; k++) { let x, z; if (j.planted) { const a = rand(0, 6.28), d = rand(3.2, 5.5); x = c.x + Math.cos(a) * d; z = c.z + Math.sin(a) * d; } else { const a = rand(0, 6.28), d = HW_RING_R + rand(8, 40); x = H.x + Math.cos(a) * d; z = H.z + Math.sin(a) * d; }
        if (Math.hypot(x - H.x, z - H.z) < HW_RING_R + 6 || S.waterDepth(x, z) > -0.1 || S.slopeAt(x, z) > 0.7 || freeAt(x, z) === null || hwObst([[x, z]], 2.8).length) continue; j.spot = [x, z]; } if (!j.spot) { j.tries = (j.tries || 0) + 1; return; } }
    const d = Math.hypot(j.spot[0] - c.x, j.spot[1] - c.z); if (d > 1.5) { hwGo(c, ai, j, j.spot[0], j.spot[1], 1.5, dt); return; }
    if (d < 0.7) { j.spot = null; j.tries = (j.tries || 0) + 1; return; } c.dx = c.dz = 0; c.yaw = c.faceYaw = Math.atan2(j.spot[0] - c.x, j.spot[1] - c.z); j.w = (j.w || 0) + dt; if (j.w < 1) return; j.w = 0;
    const n0 = c.inv[idx].n; plantTree(c, idx); if (!c.inv[idx] || c.inv[idx].n < n0) j.planted = true; else j.tries = (j.tries || 0) + 1; j.spot = null;
  }
  /* planks: a log laid on the sawhorse and sawn, like anyone's */
  function hwSaw(c, ai, j, dt) {
    const saw = hwBuilt(W.hw.saw); if (!saw) return hwQuit(c, ai, 6); const at = () => hwGo(c, ai, j, saw.x, saw.z, saw.r + 1.1, dt);
    if ((saw.done || []).some(d => d.owner === c.name)) { if (at()) takeDone(c, saw); return; }
    if ((saw.orders || []).some(o => o.owner === c.name)) { if (at()) { c.faceYaw = Math.atan2(saw.x - c.x, saw.z - c.z); workOn(saw, c, dt, 1); } return; }
    if (hwHeld(c, 'log') > 0) { if (at()) { if (!craft1(c, 'plank', true)) j.stuck = (j.stuck || 0) + 1; lookChanged(c); } return; }
    hwAcquire(c, ai, j, 'log', 1, dt);
  }
  function hwDeliver(c, ai, j, dt) {
    const H = W.hw;
    if (j.make) { const r = RECIPES.find(x => x.id === j.make); if (r.station) { const t = hwStation(r.station); if (!t) return hwQuit(c, ai, 5); if (!hwGo(c, ai, j, t.x, t.z, t.r + 1.1, dt)) return; }
      if (r.station && S.workOf(r) > 0) {   // bench work: the job is laid on the station, worked at until it is done, and the thing picked up
        const t = hwStation(r.station), mine = q => q.owner === c.name && (q.rid === j.make || q.id === j.make);
        if ((t.done || []).some(mine)) { takeDone(c, t); lookChanged(c); return hwQuit(c, ai, 0.5); }
        if ((t.orders || []).some(mine)) { c.dx = c.dz = 0; c.faceYaw = Math.atan2(t.x - c.x, t.z - c.z); workOn(t, c, dt, 1); return; }
        if (j.ordered || !craft1(c, j.make, true)) return hwQuit(c, ai, 3); j.ordered = true; return; }
      const sl = ITEMS[j.make].slot; if (sl && c.equip[sl] && c.equip[sl] !== j.make) { if (invAdd(c, c.equip[sl], 1) === 0) c.equip[sl] = null; }
      craft1(c, j.make, true); recalc(c); lookChanged(c); return hwQuit(c, ai, 0.5); }
    if (j.fuel) { const f = hwBuilt(j.fuel); if (!f) return hwQuit(c, ai, 1); if (!hwGo(c, ai, j, f.x, f.z, f.r + 1.1, dt)) return; const n = Math.min(invCount(c, 'branch'), 5); if (n) { invTake(c, 'branch', n); f.fuel += FUEL.branch * n; ev({ k: 'struct', s: structOut(f) }); } return hwQuit(c, ai, 0.5); }
    if (j.site) { const st = W.structs.get(j.site); if (st && !st.built) { if (hwGo(c, ai, j, st.x, st.z, st.r + 1.2, dt)) { deposit(c, st); lookChanged(c); hwQuit(c, ai, 0.3); } return; } j.site = 0; }
    const s = hwStoreAt(); if (!hwGo(c, ai, j, s.x, s.z, s.r + 1.3, dt)) return;
    if (c.carry && c.carry.type === 'log') { hwStockAdd('log', c.carry.n); c.carry = null; }
    for (let i = 0; i < c.inv.length; i++) { const it = c.inv[i]; if (!it || !ITEMS[it.id] || ITEMS[it.id].slot || S.AMMO[it.id]) continue; hwStockAdd(it.id, it.n); c.inv[i] = null; }
    lookChanged(c); hwQuit(c, ai, 0.3);
  }
  /* what most needs doing: a tool of their own, the fire kept alight, the building in hand, clothes on their back, then something put by */
  function hwPickJob(c) {
    const H = W.hw, tool = hwToolOf(c), mates = hwMembers(), needsOf = id => Object.assign({}, RECIPES.find(x => x.id === id).needs);
    if (c.equip.main !== tool && !hwWield(c, tool)) return { needs: needsOf(tool), make: tool };
    let job = null; const fire = hwBuilt(H.fire);
    if (fire && fire.fuel < 120 && !mates.some(o => o !== c && o.ai.job && o.ai.job.fuel)) job = { needs: { branch: 4 }, fuel: fire.id };
    const busy = f => mates.some(o => o !== c && o.ai.job && f(o.ai.job));
    if (!job && (H.till || []).length && !busy(q => q.farm === 'till')) job = c.equip.main === 'hoe' || invCount(c, 'hoe') ? { needs: {}, farm: 'till' } : { needs: needsOf('hoe'), make: 'hoe' };
    if (!job && !busy(q => q.farm === 'reap' || q.farm === 'sow')) { const P = hwPlots(), empty = P.filter(q => !q.crop).length;
      if (P.some(q => q.crop && q.g >= 1)) job = { needs: {}, farm: 'reap' };
      else if (empty) { if (seedOf(c) >= 0) job = { needs: {}, farm: 'sow' }; else { const k = HW_CSEED.find(q => hwCount(q) > 0); if (k) job = { needs: { [k]: Math.min(hwCount(k), empty, 8) }, farm: 'sow' }; } } }
    if (!job && (H.clear || []).length) { const ob = H.clear.find(q => !busy(oj => oj.clear === q.id) && (q.k === 'rock' ? (c.w && c.w.mine) > 0 : (c.w && c.w.chop) > 0)); if (ob) job = { needs: {}, clear: ob.id, ck: ob.k }; }
    if (!job && hwBuilt(H.table)) {   // a bow each and arrows for it, before anything else is built: they mean to be able to defend themselves
      if (c.equip.main !== 'shortbow' && !invCount(c, 'shortbow')) job = { needs: needsOf('shortbow'), make: 'shortbow' };
      else if (invCount(c, 'arrow_crude') < 12) job = { needs: needsOf('arrow_crude'), make: 'arrow_crude' }; }
    const st = hwSite();
    if (!job && st) { const B = BUILDS[st.type]; let bk = null, bn = 0, bs = -1;
      for (const k in B.needs) { let rem = B.needs[k] - (st.have[k] || 0); for (const o of mates) { const oj = o !== c && o.ai.job; if (oj && oj.site === st.id && oj.needs[k]) rem -= oj.needs[k]; } if (rem <= 0 || !hwCan(c, k)) continue;
        const sc = rem / B.needs[k] + (hwCount(k) > 0 ? 0.5 : 0) + (k === 'stone' && tool === 'stone_pick' ? 1 : 0) + ((k === 'log' || k === 'plank') && tool === 'stone_axe' ? 0.3 : 0); if (sc > bs) { bs = sc; bk = k; bn = Math.min(rem, HW_CAP[k] || 8); } }
      if (bk) job = { needs: { [bk]: bn }, site: st.id }; }
    if (!job) for (const [sl, id] of HW_WEAR) { if (c.equip[sl]) continue; const r = RECIPES.find(x => x.id === id); if (r.station && !hwStation(r.station)) continue; job = { needs: needsOf(id), make: id }; break; }
    if (!job && hwBuilt(H.anvil) && hwCan(c, 'copper_bar')) {   // the copper age: a better tool, a spear to fight with, then a helm and a mail shirt
      const tl = c.hw % 3 === 0 ? 'copper_pick' : 'copper_axe'; if (!hwHas(c, tl)) job = { needs: needsOf(tl), make: tl };
      else if ((c.w && c.w.mine) > 0 && hwCount('copper_ore') + hwCount('copper_bar') < 14 && hwOreKnown('copper_ore') && !busy(q => q.stock && q.needs.copper_ore)) job = { needs: { copper_ore: 6 }, stock: true };   // the pick-men keep the furnace fed for everyone before they see to their own mail else if (!hwHas(c, 'copper_spear')) job = { needs: needsOf('copper_spear'), make: 'copper_spear' };
      else for (const [sl, id] of HW_METAL) if (c.equip[sl] !== id) { job = { needs: needsOf(id), make: id }; break; } }
    if (!job && !busy(q => q.replant)) for (const k of HW_TSEED) { const n = hwCount(k) + invCount(c, k) + (HW_SEEDN[k] || 0); if (n > 0) { job = { needs: { [k]: Math.max(invCount(c, k), Math.min(n, 3)) }, replant: true }; break; } }
    if (!job) for (const k in HW_KEEP) { let n = hwCount(k); for (const o of mates) { const oj = o !== c && o.ai.job; if (oj && oj.stock && oj.needs[k]) n += oj.needs[k]; } if (n < HW_KEEP[k] && !(HW_ORE[k] && !(hwBuilt(H.furnace) && (c.w && c.w.mine) > 0)) && hwCan(c, k) && (k !== 'log' || (c.w && c.w.chop) > 0)) { job = { needs: { [k]: HW_CAP[k] || 6 }, stock: true }; break; } }
    const loose = c.inv.filter(s => s && ITEMS[s.id] && !ITEMS[s.id].slot && !S.AMMO[s.id]).length;
    if (!job) return c.carry || loose ? { needs: {}, dump: true } : (H.pi >= HW_BASE && !isNight() && W.clock > (c.patAt || 0) && mates.filter(o => o !== c && o.ai.job && o.ai.job.patrol).length < 4 ? { needs: {}, patrol: 1 } : null);
    if ((c.carry && !job.needs.log && !job.needs.plank) || loose > 8) return { needs: {}, dump: true };
    return job;
  }
  /* one warden's working life, a tick at a time. False when there is nothing to do: then they stand at their place by the fire. */
  function hwWork(c, ai, dt) {
    const H = W.hw; if (!H || H.dead || !c.hw || c.hwGone) return false;
    if (c.c.st !== 'idle') { c.dx = c.dz = 0; ai.busyT = (ai.busyT || 0) + dt; if (ai.busyT > 6) { c.c.st = 'idle'; c.c.t = 0; ai.busyT = 0; } return true; } ai.busyT = 0;   // a swing or a draw that never finished must not root them to the spot
    let j = ai.job;
    if (!j && isNight() && !c.carry && W.clock > (ai.noBed || 0)) {   // night, and nothing in hand: home to bed, if they have one
      const bed = hwBuilt((H.beds || [])[c.hw - 1]); if (bed) { const bj = ai.bedJ || (ai.bedJ = {}); if (Math.hypot(bed.x - c.x, bed.z - c.z) < 1.5) { ai.bedJ = null; npcSleep(c, bed); return true; } hwGo(c, ai, bj, bed.x, bed.z, 1.4, dt); bj.t0 = bj.t0 || W.clock; if ((bj.stuck || 0) >= 1 || W.clock - bj.t0 > 40) { ai.bedJ = null; if (Math.hypot(bed.x - c.x, bed.z - c.z) < 16) { npcSleep(c, bed); return true; } ai.noBed = W.clock + 60; } return true; } }   // jammed at their own door, or half a minute getting there: they are home, so to bed with them
    if (!j) { ai.jobT = (ai.jobT || 0) - dt; if (ai.jobT > 0) return false; j = ai.job = hwPickJob(c); if (!j) { ai.jobT = 4; return false; } j.born = W.clock; }
    if (W.clock - j.born > 480 || (j.stuck || 0) >= 3) {   // getting nowhere: give the errand up, and if that keeps happening step clear of whatever has them hemmed in
      if ((j.stuck || 0) >= 3 && (ai.jam = (ai.jam || 0) + 1) >= 2) { const p = spawnPoint(c.x, c.z, 1.5, 4); if (p) { c.x = p.x; c.z = p.z; c.y = c.gy = S.terrainH(p.x, p.z); ev({ k: 'tp', id: c.id }); } ai.jam = 0; }
      hwQuit(c, ai, 2); return false; }
    if (j.clear) { hwClearStep(c, ai, j, dt); return true; }
    if (j.patrol) { hwPatrol(c, ai, j, dt); return true; }
    if (!j.dump && !j.ordered) for (const k in j.needs) { const need = j.needs[k] - hwHeld(c, k); if (need > 0) { hwAcquire(c, ai, j, k, need, dt); return true; } }
    if (j.farm) hwFarmStep(c, ai, j, dt); else if (j.replant) hwReplant(c, ai, j, dt); else hwDeliver(c, ai, j, dt); return true;
  }
  function hwFound() {
    const h = hwPickHex(); if (!h) return false; const st = W.structs.get(h.towerId), n = ((W.hw && W.hw.n) || 0) + 1;
    W.hw = { v: 2, kos: (W.hw && W.hw.kos) || {}, plots: [], till: [], beds: [], clear: [], n, hex: h.key, tower: st.id, x: st.x, z: st.z, gateA: +Math.atan2(S.TC.z - st.z, S.TC.x - st.x).toFixed(3), age: 0, pi: 0, site: 0, claimed: false, foes: {}, ids: [], mem: {}, built: [], stock: {}, raid: null, raidAt: 0, backAt: 0 };
    broadcastMsg(`Three strangers who call themselves the Hearthwardens have come to the ruined watchtower in ${S.hexRefAt(st.x, st.z)} with nothing but their hands.`, 'info'); return true;
  }
  function hwClaimed(st) { const H = W.hw; H.claimed = true; st.upAt = 0; towerLog(st, 'Rebuilt by the Hearthwardens.'); broadcastMsg(`The Hearthwardens have rebuilt the watchtower in ${S.hexRefAt(st.x, st.z)} and claimed the land around it.`, 'info'); }
  function hwPost(i) { const H = W.hw, a = i * 2.39996 + 0.7, r = 3.0 + (i % 3) * 1.2; return [H.x + Math.cos(a) * r, H.z + Math.sin(a) * r, a + Math.PI]; }
  /* a member: one who was already of the camp comes back as they were (after a restart); a newcomer walks in from the wilds with nothing */
  function hwSpawn(i) {
    const H = W.hw, fresh = !H.mem[i], used = new Set(Object.values(H.mem).map(r => r.nm));
    const rec = H.mem[i] = H.mem[i] || { nm: pick(HW_NAMES.filter(n => !used.has(n))) || 'Wynn', app: { race: 'human', skin: pick(SKINS), hair: pick(HAIRS), hairStyle: Math.floor(Math.random() * 3), beard: Math.random() < 0.4 } };
    const p = hwPost(i); let sx = p[0], sz = p[1]; if (fresh) { const q = spawnPoint(H.x, H.z, 34, 46); if (q) { sx = q.x; sz = q.z; } } for (let k = 0; k < 8 && freeAt(sx, sz) === null; k++) { sx = H.x + rand(-5, 5); sz = H.z + rand(-5, 5); }
    const c = spawnNpc('warden', sx, sz, { post: p }); c.name = 'Warden ' + rec.nm; c.hw = i + 1; c.app = rec.app; c.guildTag = HW; rec.id = c.id;
    if (rec.equip) Object.assign(c.equip, rec.equip); if (rec.inv) for (const s of rec.inv) if (ITEMS[s.id]) invAdd(c, s.id, s.n); if (rec.logs) c.carry = { type: 'log', n: rec.logs, wood: 'oak' };
    c.ai.range = 22; c.ai.leash = 0; recalc(c); lookChanged(c); return c;
  }
  function hwClear(keepBuilt) { const H = W.hw; const s = H.site && H.site !== H.tower && W.structs.get(H.site); if (s && !s.built) { W.structs.delete(s.id); gridRemovePt(s); ev({ k: 'sgone', id: s.id }); } if (!keepBuilt) for (const id of (H.built || []).concat(H.plots || [])) { const st = W.structs.get(id); if (st) { W.structs.delete(id); gridRemovePt(st); navDirty(st.x, st.z, 10); ev({ k: 'sgone', id }); } } }
  function hwWipe() { if (!W.hw) return; for (const c of [...W.chars.values()]) if (c.team === 'warden') removeChar(c); if (!W.hw.dead) { hwClear(false); const t = W.structs.get(W.hw.tower); if (t && t.owner === HW) { t.owner = ''; towerRuin(t, 'siege', null); } else if (t && !t.built && t.builder === HW) { t.builder = ''; t.have = {}; ev({ k: 'struct', s: structOut(t) }); } } W.hw = { kos: W.hw.kos || {}, n: (W.hw.n || 0) + 1, dead: true, again: W.clock + 20 }; }
  /* someone else has taken the tower they came for: they give the place up and try their luck elsewhere */
  function hwLeave() { const H = W.hw; hwClear(true); for (const c of hwMembers()) { c.ai.fleeing = true; c.hwGone = W.clock + 25; } broadcastMsg(`The Hearthwardens have given up the watchtower in ${S.hexRefAt(H.x, H.z)} and moved on.`, 'info'); W.hw = { kos: H.kos || {}, n: H.n, dead: true, again: W.clock + 300 }; }
  /* their tower has been brought down: the camp is lost. What they built is left ownerless for whoever wants it, and so is everything in their stockpile. */
  function hwFallen(st, by) {
    const H = W.hw; if (!H || H.dead || H.tower !== st.id) return; hwClear(true);
    for (const id of H.built || []) { const o = W.structs.get(id); if (!o) continue; o.owner = ''; ev({ k: 'struct', s: structOut(o) }); }
    for (const c of W.chars.values()) if (c.team === 'warden' && c.alive && c.ai) { c.ai.fleeing = true; c.hwGone = W.clock + 25; }
    broadcastMsg(`${by && by.name ? by.name : 'Someone'} has broken the Hearthwardens' camp in ${S.hexRefAt(H.x, H.z)}. The wardens are scattered.`, 'bad');
    W.hw = { kos: H.kos || {}, n: H.n, dead: true, again: W.clock + 3600 };
  }
  /* a war party: once the camp is built and six strong, three of them put down their work and set out against a player who is online, to kill and to break a way in. They turn for home, and back to their work, if their quarry leaves the world. */
  const hwInvHas = (m, id) => (m.inv || []).some(s => s && s.id === id);
  function hwRaidStep() {
    const H = W.hw, R = H.raid;
    if (R) { const alive = R.ids.map(id => W.chars.get(id)).filter(m => m && m.alive && m.ai), prey = settlerOnline(R.who), home = !alive.length || W.clock > R.until || !prey || !prey.alive || prey.x > S.DUN.x;
      for (const m of alive) { if (home) { if (m.hwWar) { m.maxHp = m.hwWar.maxHp; m.hp = Math.min(m.hp, m.maxHp); m.dmgMul = m.hwWar.dmgMul; m.ai.skill = m.hwWar.skill; m.hwWar = null; } m.hwRaid = false; m.raid = null; m.bashing = null; m.ai.target = null; m.ai.range = 22; m.ai.post = hwPost(m.hw - 1); }
        else { m.ai.post = [R.b.x, R.b.z, 0]; raidBashStep(m); } }
      if (home) { H.raid = null; H.raidAt = W.clock + 900; } else if (W.clock - R.aimAt > 6) { const g = hwGoal(prey); R.b.x = g.x; R.b.z = g.z; R.aimAt = W.clock; }
      return; }
    if (W.clock < (H.raidAt || 0)) return; const mates = hwMembers(); if (!H.raidNow && (H.pi < HW_BASE || mates.length < 6)) return; if (mates.length < 3) return;
    let prey = null, bd = 700; for (const c of W.chars.values()) { if (c.kind !== 'player' || !c.client || !c.alive || c.x > S.DUN.x || S.inTown(c.x, c.z, 20) || c.deck || (!hwFoe(c.name) && c.prog && c.prog.lvl < 3)) continue; const d = Math.hypot(c.x - H.x, c.z - H.z) * (hwFoe(c.name) ? 0.25 : 1); if (d < bd && d > 10) { bd = d; prey = c; } }
    if (!prey) { H.raidAt = W.clock + 120; return; } H.raidNow = false;
    const g = hwGoal(prey), R2 = { who: prey.name, ids: [], until: W.clock + 900, b: { x: g.x, z: g.z }, aimAt: W.clock };
    for (const m of mates.slice().sort((a, b) => ((b.w.dmg || 0) - (a.w.dmg || 0))).slice(0, Math.max(3, Math.min(6, mates.length - 2)))) { if (m.sleep) wake(m); hwDropLogs(m); m.ai.job = null; m.hwWar = { maxHp: m.maxHp, dmgMul: m.dmgMul, skill: m.ai.skill }; m.maxHp = Math.round(m.maxHp * 1.8); m.hp = m.maxHp; m.dmgMul = (m.dmgMul || 1) * 1.5; m.ai.skill = Math.max(m.ai.skill || 0, 0.75); if (m.equip.main === 'shortbow' || hwInvHas(m, 'shortbow')) invAdd(m, 'arrow_crude', 20); m.hwRaid = true; m.raid = R2; m.rpos = { x: m.x, z: m.z, t: W.clock }; m.ai.post = [g.x, g.z, 0]; m.ai.range = 26; R2.ids.push(m.id); }
    H.raid = R2; prey.msg(`A Hearthwarden war party has set out from ${S.hexRefAt(H.x, H.z)}. They are coming for you.`, 'bad', 'hwraid');
  }
  /* where a war party heads: the nearest door or gate of its quarry's within reach of them, or failing that the quarry */
  function hwGoal(prey) { let best = null, bd = 90; for (const st of W.structs.values()) { if (!st.built || !st.owner || !S.isDoorPiece(st.type) || !sameSide(st.owner, prey.name)) continue; const d = Math.hypot(st.x - prey.x, st.z - prey.z); if (d < bd) { bd = d; best = st; } } return best ? { x: best.x, z: best.z } : { x: prey.x, z: prey.z }; }
  /* the plan moves on when the building in hand is finished, and the next one is marked out */
  function hwAdvance() {
    const H = W.hw; if (H.pi >= HW_PLAN.length) return; const q = HW_PLAN[H.pi], next = () => { H.pi++; H.site = 0; if (H.pi >= HW_PLAN.length) broadcastMsg(`The Hearthwardens' village in ${S.hexRefAt(H.x, H.z)} stands finished. They have hands to spare now.`, 'bad'); };
    if (q[0] === 'field') {   // no site: the plan moves on when the last of the field has been tilled
      if (!H.fieldSet) { H.fieldSet = true; const f = hwAt(-5.5, 0); H.till = hwFieldCells(f[0], f[1], 2.7); } if (!(H.till || []).length) next(); return; }
    let st = H.site && W.structs.get(H.site);
    if (q[0] === 'cabin' && H.site && !st) { if (hwHoused()) return next(); H.site = 0; }   // a finished kit is gone: its cabin stands in its place
    if (st && st.built) {
      if (st.type === 'stockpile') { st.inv = st.inv || {}; for (const k in H.stock || {}) st.inv[k] = (st.inv[k] || 0) + H.stock[k]; H.stock = {}; H.sp = st.id; ev({ k: 'struct', s: structOut(st) }); }
      if (st.type === 'campfire') H.fire = st.id; if (st.type === 'brick_kiln') H.kiln = st.id; if (st.type === 'furnace') H.furnace = st.id; if (st.type === 'anvil') H.anvil = st.id; if (st.type === 'palisade_gate') { H.gate = st.id; st.open = true; ev({ k: 'struct', s: structOut(st) }); ev({ k: 'door', id: st.id, open: 1 }); } if (st.type === 'sawhorse') H.saw = st.id; if (st.type === 'crafting_table') H.table = st.id; if (st.id !== H.tower) H.built.push(st.id);
      return next(); }
    if (!st) H.site = 0;
    if (!H.site) { if (q[0] === 'claim_tower') H.site = H.tower; else { const s2 = hwPlace(q); if (s2 === 'skip') next(); else if (s2 && s2 !== 'wait') H.site = s2.id; } }
  }
  function stepWardens() {
    if (!W.hexes || !W.hexes.length) return;
    if (!W.hw) { W.hw = { n: 0, dead: true, again: W.clock + 90 }; return; }
    if (!W.hw.dead && W.hw.v !== 2) hwWipe();   // a camp from before they learned to work for their keep: it is gone, and a new band will come
    const H = W.hw; if (H.dead) { for (const c of [...W.chars.values()]) if (c.team === 'warden' && c.hwGone && c.hwGone < W.clock) removeChar(c); if (W.clock >= H.again && !hwFound()) H.again = W.clock + 600; return; }
    const tw = W.structs.get(H.tower);
    if (H.claimed) { if (!tw || !tw.built || tw.owner !== HW) { hwFallen(tw || { id: H.tower }, null); return; } }
    else if (!tw || (tw.built && tw.owner !== HW) || (tw.builder && tw.builder !== HW && W.clock - (tw.lastDep || 0) < 1800)) { hwLeave(); return; }
    H.age += 2; hwAdvance();
    { const g = hwBuilt(H.gate); if (g) { const ms = hwMembers(), want = !(isNight() && !H.raid && ms.length > 0 && ms.every(m => m.sleep && Math.hypot(m.x - H.x, m.z - H.z) < HW_RING_R)); if (!!g.open !== want) { g.open = want; ev({ k: 'struct', s: structOut(g) }); ev({ k: 'door', id: g.id, open: want ? 1 : 0 }); } } }
    for (const i of Object.keys(H.mem)) { const rec = H.mem[i]; if (!rec.id) { const c = hwSpawn(+i); H.ids.push(c.id); continue; } const c = W.chars.get(rec.id); if (!c || !c.alive) { delete H.mem[i]; continue; }
      rec.equip = Object.assign({}, c.equip); rec.inv = c.inv.filter(Boolean).map(s => ({ id: s.id, n: s.n })); rec.logs = c.carry && c.carry.type === 'log' ? c.carry.n : 0; }
    H.ids = H.ids.filter(id => { const c = W.chars.get(id); return c && c.alive; });
    H.beds = (H.beds || []).filter(id => hwBuilt(id)); H.plots = (H.plots || []).filter(id => W.structs.has(id)); const want = Math.max(3, Math.min(HW_MAX, H.beds.length));
    if (W.clock >= (H.scanAt || 0)) { H.scanAt = W.clock + 20; HW_SEEDN = {}; for (const it of W.items.values()) if (HW_TSEED.includes(it.type) && Math.abs(it.x - H.x) < HW_R && Math.abs(it.z - H.z) < HW_R && !hwBad(it.id)) HW_SEEDN[it.type] = (HW_SEEDN[it.type] || 0) + 1;
      /* more seed than the field can take: a second, bigger field is broken outside the gate */
      if (H.fieldSet && !H.field2 && !(H.till || []).length && hwPlots().length && !hwPlots().some(q => !q.crop) && HW_CSEED.some(k => hwCount(k) > 0)) { H.field2 = true; const f = hwAt(HW_RING_R + 7, 7); H.till = hwFieldCells(f[0], f[1], 4.4); } }
    if (H.ids.length < want && W.clock >= (H.backAt || 0)) { let i = 0; while (H.mem[i]) i++; const c = hwSpawn(i); H.ids.push(c.id); H.backAt = W.clock + (H.fresh ? 480 : 2); if (H.ids.length >= 3) H.fresh = true; }
    hwRaidStep();
  }
  function towerClaimed(st, c) {
    st.owner = st.builder || c.name; st.hp = null; st.stash = st.stash || {}; st.upAt = W.clock + S.UPKEEP_SEC; st.builder = ''; st.ledger = []; if (st.owner === HW) return hwClaimed(st); towerLog(st, `Claimed by ${st.owner}.`);
    broadcastMsg(`${st.owner} rebuilt a watchtower and claimed the land around it.`, 'info'); const o = settlerOnline(st.owner); if (o) o.msg('This hex is yours: you and your party can build in it. Keep its upkeep in the tower (F) or it decays.', 'good', 'claim');
  }
  function towerRuin(st, why, by) {
    const was = st.owner; if (was === HW) hwFallen(st, by); if (was) towerLog(st, why === 'decay' ? `Fell into ruin after its upkeep went unpaid. The stash (${tlist(st.stash || {}) || 'empty'}) spilled out in a bag beside it.` : `Brought down by ${by && by.name ? by.name : 'someone'}. The stash (${tlist(st.stash || {}) || 'empty'}) spilled out in a bag beside it.`); if (st.stash && Object.keys(st.stash).length) { const loot = Object.entries(st.stash).filter(([k, n]) => n > 0 && k !== 'log').map(([id, n]) => ({ id, n })); if (loot.length) lootBag(st.x + 1.8, st.z, loot, 'Watchtower stash'); for (let i = 0; i < (st.stash.log || 0) && i < 12; i++) spawnItem('log', st.x + rand(-2, 2), 0.4, st.z + rand(-2, 2), 0, 0, 0, undefined, true); }
    st.built = false; st.have = {}; st.hp = null; st.owner = ''; st.builder = ''; st.stash = {}; st.upAt = 0; st.burnUntil = 0; navDirty(st.x, st.z, 3); ev({ k: 'struct', s: structOut(st) }); ev({ k: 'thud', x: r2(st.x), z: r2(st.z), big: 1 });
    if (was) { broadcastMsg(why === 'decay' ? `${was}'s watchtower fell into ruin: its upkeep went unpaid.` : `${by && by.name ? by.name : 'Someone'} brought down ${was}'s watchtower. The land is unclaimed.`, 'bad'); }
  }
  function damageTower(st, a, dmg) {
    if (!st.built || !(dmg > 0)) return;
    if (st.moba) {   // the lane's towers: only the other side can harm them, the outer tower shields the inner, and both shield the keep
      if (!a || !a.side || a.side === st.moba || !Match || Match.over) return; const up = k => Match.towers.some(id => { const o = W.structs.get(id); return o && o.built && o.moba === st.moba && (k ? o.tk === k : true); });
      if (st.core ? up(0) : st.tk === 2 && up(1)) return a.msg(st.core ? 'The keep cannot be harmed while a tower of theirs still stands.' : 'The inner tower cannot be harmed while the outer one stands.', 'info', 'post'); }
    else if (a && a.kind === 'player' && sameSide(st.owner, a.name)) return a.msg('That is your own watchtower.', 'info', 'post');
    st.hp = (st.hp == null ? S.TOWER_HP : st.hp) - dmg; ev({ k: 'bash', id: st.id, a: a ? a.id : 0, x: r2(st.x), z: r2(st.z) }); if (st.moba && Match && W.clock - (Match.hpAt || 0) > 0.2) mobaTowerHp();
    if (st.owner && W.clock - (st.warnAt || 0) > 60) { st.warnAt = W.clock; const o = settlerOnline(st.owner); if (o) o.msg(`Your watchtower is under attack${a && a.name ? ' by ' + a.name : ''}!`, 'bad', 'towatk'); }
    if (st.hp > 0) { if (Math.random() < 0.4) ev({ k: 'struct', s: structOut(st) }); return; }
    towerRuin(st, 'attack', a);
  }
  /* a tower's ledger: the last few things that happened to its stash, kept with the save */
  const tlist = o => Object.entries(o).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${(ITEMS[k] ? ITEMS[k].name : k).toLowerCase()}`).join(', ');
  function towerLog(st, text) { st.ledger = (st.ledger || []).concat([[Date.now(), text]]).slice(-14); }
  /* once an hour each tower takes its upkeep from its stash (gold buys whatever material is missing); unpaid, it loses an eighth of its strength */
  function stepTowers() {
    for (const st of W.structs.values()) {
      if (st.type !== 'claim_tower') continue;
      if (!st.built) { if (st.builder && W.clock - (st.lastDep || 0) > 1800) { st.builder = ''; } continue; }
      if (st.owner === HW || st.moba) continue;   // the Hearthwardens keep their own tower up; the lane's towers want no upkeep
      if (!st.upAt) st.upAt = W.clock + S.UPKEEP_SEC;
      const out = towerOut(st), sig = JSON.stringify(out.up);
      if (W.clock >= st.upAt) {
        st.upAt = Math.max(st.upAt + S.UPKEEP_SEC, W.clock + 60); const u = out.up, sh = st.stash = st.stash || {};
        const pay = S.upkeepPay(sh, u);
        if (pay.ok) { for (const [k, n] of Object.entries(pay.take)) { sh[k] -= n; if (sh[k] <= 0) delete sh[k]; } if (st.hp != null) { st.hp += S.TOWER_HP * 0.1; if (st.hp >= S.TOWER_HP) st.hp = null; }
          const sub = Object.keys(pay.short).length ? ` (gold bought the missing ${tlist(pay.short)})` : ''; towerLog(st, `Paid upkeep: ${tlist(pay.take)}${sub}.`);
          const left = S.upkeepHours(sh, u, 4), o = settlerOnline(st.owner); if (left < 3 && o) o.msg(`Your watchtower's stash covers only ${left} more hour${left === 1 ? '' : 's'} of upkeep. Top it up (F at the tower).`, 'info', 'upkeep'); }
        else { st.hp = (st.hp == null ? S.TOWER_HP : st.hp) - S.TOWER_HP * S.UPKEEP_DECAY; const o = settlerOnline(st.owner); towerLog(st, `Missed upkeep: needed ${pay.gold} gold (counting missing materials), had ${sh.gold_coin || 0}. Strength down to ${Math.max(0, Math.round(st.hp))}.`); if (st.hp <= 0) { towerRuin(st, 'decay'); continue; } if (o) o.msg(`Your watchtower could not pay its upkeep (it needs ${pay.gold} gold or the materials) and is falling apart. Put gold and materials in it (F).`, 'bad', 'upkeep'); }
        ev({ k: 'struct', s: structOut(st) }); st._sig = sig; continue;
      }
      if (st._sig !== sig) { st._sig = sig; ev({ k: 'struct', s: structOut(st) }); }
    }
  }
  /* F at a standing tower: put upkeep in, or (its holder) take it back out */
  function towerOp(c, m) {
    const st = W.structs.get(+m.id); if (!st || st.type !== 'claim_tower' || !st.built || !c.alive || Math.hypot(st.x - c.x, st.z - c.z) > 4) return;
    const sh = st.stash = st.stash || {}, up = S.upkeepFor(hexStructTypes(st));
    if (m.op === 'put' || m.op === 'get') {   // one material at a time, like a chest, but only upkeep materials and silver
      const k = m.item; if (!S.STASH_ITEMS.includes(k)) return; const want = Math.max(1, Math.min(9999, m.n | 0 || 1));
      if (m.op === 'put') { const room = S.stashCap(k, up) - (sh[k] || 0); if (room <= 0) return c.msg(`The stash already holds ${S.UPKEEP_STASH} hours' worth of ${(ITEMS[k] || {}).name || k}.`, 'info', 'stash');
        let n; if (k === 'log') { if (!(c.carry && c.carry.type === 'log')) return c.msg('Carry logs to the tower to put them in.', 'info', 'stash'); n = Math.min(room, want, c.carry.n); c.carry.n -= n; if (c.carry.n <= 0) c.carry = null; }
        else { n = Math.min(room, want, invCount(c, k)); if (n <= 0) return; invTake(c, k, n); }
        sh[k] = (sh[k] || 0) + n; towerLog(st, `${c.name} put in ${tlist({ [k]: n })}.`); }
      else { if (!sameSide(st.owner, c.name)) return c.msg('Only the holder of the tower and their party or guild can take from its stash.', 'info'); let n = Math.min(want, sh[k] || 0); if (n <= 0) return;
        if (k === 'log') { if (c.carry && c.carry.type !== 'log') return c.msg('Your hands are full.', 'info'); const have = c.carry ? c.carry.n : 0; n = Math.min(n, LOG_MAX - have); if (n <= 0) return c.msg('You can\'t carry more logs.', 'info'); for (let i = 0; i < n; i++) logAdd(c, 'oak'); }
        else { const left = invAdd(c, k, n); n -= left; if (n <= 0) return c.msg('Your bags are full.', 'info'); }
        sh[k] -= n; if (sh[k] <= 0) delete sh[k]; towerLog(st, `${c.name} took ${tlist({ [k]: n })}.`); }
      c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); return;
    }
    if (m.op === 'stash') {
      let gave = []; for (const k of S.STASH_ITEMS) { const cap = S.stashCap(k, up), room = cap - (sh[k] || 0); if (room <= 0) continue;
        if (k === 'log') { if (c.carry && c.carry.type === 'log') { const n = Math.min(room, c.carry.n); c.carry.n -= n; if (c.carry.n <= 0) c.carry = null; sh.log = (sh.log || 0) + n; gave.push(`${n} log${n > 1 ? 's' : ''}`); } continue; }
        const n = Math.min(room, invCount(c, k)); if (n > 0) { invTake(c, k, n); sh[k] = (sh[k] || 0) + n; gave.push(`${n} ${ITEMS[k] ? ITEMS[k].name.toLowerCase() : k}`); } }
      if (!gave.length) return c.msg(`You have nothing the tower needs (gold, stone, fiber, or a carried log), or its stash is full (${S.UPKEEP_STASH} hours of upkeep).`, 'info', 'stash');
      c.youDirty = true; towerLog(st, `${c.name} put in ${gave.join(', ')}.`); c.msg(`Into the tower's stash: ${gave.join(', ')}.`, 'good'); ev({ k: 'struct', s: structOut(st) }); return;
    }
    if (m.op === 'take') { if (c.name !== st.owner) return c.msg('Only the holder of the tower can take from its stash.', 'info');
      const was = Object.assign({}, sh); for (const k of Object.keys(sh)) { if (k === 'log') continue; const left = invAdd(c, k, sh[k]); sh[k] = left; if (!left) delete sh[k]; } const got = {}; for (const k in was) if ((was[k] || 0) > (sh[k] || 0)) got[k] = was[k] - (sh[k] || 0); if (Object.keys(got).length) towerLog(st, `${c.name} took ${tlist(got)}.`); c.youDirty = true; ev({ k: 'struct', s: structOut(st) }); return; }
  }

  /* ---------------- the forts: mercenary guard posts, capture, upgrades (the starter town is neutral) ---------------- */
  const fortLv = id => S.TOWN_LV[(W.forts[id] || {}).level] || S.TOWN_LV[1];
  const postOf = (fid, i) => [...W.structs.values()].find(s => s.type === 'guard_post' && s.fort === fid && s.post === i);
  const fortSide = (fid, name) => { const T = W.forts[fid]; const o = T && T.owner; if (!o || !name) return false; if (name === o) return true; const P = partyOf(o); return !!(P && P.members.has(name)); };
  const sideOf = name => FORTS.some(F => fortSide(F.id, name));
  const fortAt = (x, z, pad) => FORTS.find(F => Math.hypot(x - F.cx, z - F.cz) < F.half + (pad || 0)) || null;
  /* each guard post sends out mercenaries: one to each side of its gate, one walking the ring or the yard, one at the post itself */
  function guardRoles(fid) {
    const F = FORT[fid], keep = (W.roles || []).filter(r => r.role === 'merc' && r.fort === fid); W.roles = (W.roles || []).filter(r => !(r.role === 'merc' && r.fort === fid));
    for (const gp of F.guardPosts) for (let s = 0; s < fortLv(fid).guards; s++) {
      const old = keep.find(r => r.pidx === gp.i && r.slot === s); const r = old || { role: 'merc', fort: fid, pidx: gp.i, slot: s, id: 0, respawnAt: 0 };
      const ix = gp.x - F.cx, iz = gp.z - F.cz;
      if (s === 0) r.post = F.posts[gp.gate * 2]; else if (s === 2) r.post = F.posts[gp.gate * 2 + 1]; else if (s === 1) r.route = F.patrols[gp.i % 2 ? 0 : 1]; else r.post = [gp.x - Math.sign(ix) * 1.8, gp.z - Math.sign(iz) * 1.8, Math.atan2(-ix, -iz)];
      W.roles.push(r);
    }
    for (const r of keep) if (!W.roles.includes(r) && r.id) { const c = W.chars.get(r.id); if (c) { removeChar(c); } }
  }
  const guardsAlive = fid => (W.roles || []).filter(r => r.role === 'merc' && r.fort === fid && r.id).map(r => W.chars.get(r.id)).filter(c => c && c.alive && Math.hypot(c.x - FORT[fid].cx, c.z - FORT[fid].cz) < FORT[fid].half + 12);
  function fortOut(fid) { const T = W.forts[fid], F = FORT[fid]; return { addons: Object.keys(T.addons || {}), id: fid, name: F.name, tier: F.tier, owner: T.owner, level: T.level, coffer: T.coffer, guards: guardsAlive(fid).length, posts: [...W.structs.values()].filter(s => s.type === 'guard_post' && s.fort === fid).sort((a, b) => a.post - b.post).map(s => s.built ? 1 : 0), cap: T.cap ? { by: T.cap.by, t: Math.round(T.cap.t), st: T.cap.st } : null }; }
  const fortsOut = () => FORTS.map(F => fortOut(F.id));
  function fortSync(fid) { ev(Object.assign({ k: 'fort' }, fortOut(fid))); }
  function damagePost(st, a, dmg) {
    if (!st.built || !(dmg > 0) || !st.fort) return; const fid = st.fort, F = FORT[fid]; if (a && a.kind === 'player' && fortSide(fid, a.name)) return a.msg('That is your own guard post.', 'info', 'post');
    const mx = fortLv(fid).php; st.hp = (st.hp == null ? mx : st.hp) - dmg; ev({ k: 'bash', id: st.id, a: a ? a.id : 0, x: r2(st.x), z: r2(st.z) });
    if (a && a.kind === 'player' && W.forts[fid].owner) flag(a, `attacking ${F.name}`);
    if (a && a.alive) for (const r of W.roles || []) if (r.role === 'merc' && r.fort === fid && r.id) { const g = W.chars.get(r.id); if (g && g.alive && g.ai && g.ai.onHit && Math.hypot(g.x - st.x, g.z - st.z) < 30) g.ai.onHit(a); }
    if (st.hp > 0) { if (Math.random() < 0.4) ev({ k: 'struct', s: structOut(st) }); return; }
    st.built = false; st.have = {}; st.hp = null; st.ruinAt = W.clock; navDirty(st.x, st.z, 3); ev({ k: 'struct', s: structOut(st) }); ev({ k: 'thud', x: r2(st.x), z: r2(st.z), big: 1 });
    const left = [...W.structs.values()].filter(s => s.type === 'guard_post' && s.fort === fid && s.built).length; broadcastMsg(`${a && a.name ? a.name : 'Someone'} brought down one of ${F.name}'s guard posts. ${left ? left + ' still stand' : 'None stand now'}.`, 'bad'); fortSync(fid);
  }
  function fortCapture(fid, by, leader) {
    const T = W.forts[fid], F = FORT[fid], was = T.owner; T.owner = leader; T.cap = null; T.taxAt = W.clock + 300;
    // the mercenaries take the new lord's coin: the ones still standing go home, fresh ones come from the posts
    for (const r of W.roles || []) if (r.role === 'merc' && r.fort === fid && r.id) { const g = W.chars.get(r.id); if (g) removeChar(g); r.id = 0; r.respawnAt = W.clock + 20; }
    broadcastMsg(`${leader}${by !== leader ? ' and their party' : ''} captured ${F.name}${was ? ` from ${was}` : ''}! Its mercenaries serve them now.`, 'good');
    for (const c of W.chars.values()) if (c.kind === 'player' && fortSide(fid, c.name) && Math.hypot(c.x - F.cx, c.z - F.cz) < F.half + 10) { gainXp(c, 400 + 150 * F.tier, 'capture'); c.flagT = 0; c.youDirty = true; }
    fortSync(fid);
  }
  /* hold a fort's yard for five minutes with every mercenary dead and nobody defending it */
  function stepFort(F, dt) {
    const fid = F.id, T = W.forts[fid], cz = F.center; let changed = false;
    if (T.owner && W.clock >= (T.taxAt || 0)) { T.taxAt = W.clock + 300; if (T.coffer < 300 * T.level) { T.coffer = Math.min(300 * T.level, T.coffer + fortLv(fid).tax * (1 + 0.25 * (F.tier - 3))); T.coffer = Math.round(T.coffer); changed = true; } }
    if (!T.owner) for (const s of W.structs.values()) if (s.type === 'guard_post' && s.fort === fid && !s.built && W.clock - (s.ruinAt || 0) > 600) { s.built = true; s.have = Object.assign({}, BUILDS.guard_post.needs); s.hp = null; addPieceBoxes(s); navDirty(s.x, s.z, 3); ev({ k: 'struct', s: structOut(s) }); changed = true; }
    if (fortLv(fid).heal) for (const c of W.chars.values()) if (c.kind === 'player' && c.alive && fortSide(fid, c.name) && Math.hypot(c.x - F.cx, c.z - F.cz) < F.half) c.hp = Math.min(c.maxHp, c.hp + fortLv(fid).heal * dt);
    const inZone = [...W.chars.values()].filter(c => c.kind === 'player' && c.alive && c.state !== 'dead' && c.x <= S.DUN.x && Math.hypot(c.x - cz.x, c.z - cz.z) < cz.r);
    const att = inZone.filter(c => !fortSide(fid, c.name)), def = inZone.filter(c => fortSide(fid, c.name)), guards = guardsAlive(fid).length;
    const groups = new Map(); for (const c of att) { const P = partyOf(c.name), k = P ? 'p' + P.id : c.name; if (!groups.has(k)) groups.set(k, c.name); }
    const prev = T.cap ? T.cap.st : null;
    if (att.length) {
      const [key, leader] = [...groups.entries()][0];
      if (!T.cap && guards) { /* nobody can start taking the fort while a mercenary still stands */ }
      else if (!T.cap || T.cap.key !== key) { if (!T.cap || T.cap.t < 5) { T.cap = { key, by: leader, leader, t: 0, st: 'capturing', idle: 0 }; broadcastMsg(`${leader} is trying to capture ${F.name}!`, 'bad'); const o = T.owner && settlerOnline(T.owner); if (o) o.msg(`${F.name} is under attack! Get back to its yard.`, 'bad', 'townatk'); } }
      if (T.cap && T.cap.key === key) { T.cap.idle = 0; if (groups.size > 1 || def.length || guards) T.cap.st = guards ? 'guards' : 'contested'; else { T.cap.st = 'capturing'; const half = T.cap.t < S.TOWN_HOLD / 2; T.cap.t += dt; if (half && T.cap.t >= S.TOWN_HOLD / 2) broadcastMsg(`${T.cap.by} has held ${F.name} for half the time needed!`, 'bad'); if (T.cap.t >= S.TOWN_HOLD) { fortCapture(fid, T.cap.key, T.cap.leader); return; } } }
      else if (T.cap) T.cap.st = 'contested';
      changed = !!T.cap;
    } else if (T.cap) { T.cap.idle += dt; T.cap.st = 'away'; T.cap.t = Math.max(0, T.cap.t - dt * 2); if (T.cap.t <= 0 && T.cap.idle > 10) { T.cap = null; } changed = true; }
    if (changed || prev !== (T.cap && T.cap.st)) fortSync(fid);
  }
  function stepForts(dt) { for (const F of FORTS) stepFort(F, dt); }
  function fortOp(c, m) {
    const F = c && FORTS.find(F => F.standard && Math.hypot(c.x - F.standard.x, c.z - F.standard.z) < 4); if (!c || !c.alive || !F) return c && c.msg("Stand by a fort's standard in its yard.", 'info');
    const fid = F.id, T = W.forts[fid];
    if (m.op === 'collect') { if (c.name !== T.owner) return c.msg(`Only the lord of ${F.name} can take from its coffer.`, 'info'); if (!T.coffer) return c.msg('The coffer is empty.', 'info'); const n = T.coffer; T.coffer = 0; invAdd(c, 'gold_coin', n); c.youDirty = true; c.msg(`You take ${n} gold from the coffer of ${F.name}.`, 'good'); return fortSync(fid); }
    if (m.op === 'addon') {   // the Town Architect: the lord pays, and the thing is built in the yard
      const A = S.TOWN_ADDONS[m.k]; if (!A) return; if (c.name !== T.owner) return c.msg(`Only the lord of ${F.name} can have things built here.`, 'info'); T.addons = T.addons || {}; if (T.addons[m.k]) return c.msg(`${F.name} already has one.`, 'info');
      if (!payGold(c, A.cost)) return c.msg(`That costs ${A.cost} gold. You have ${Math.floor(coinValue(c))}.`, 'info'); T.addons[m.k] = { at: Date.now() }; c.youDirty = true; stepFortAddons(true); broadcastMsg(`${T.owner} has had an ${A.name.toLowerCase()} built in ${F.name}.`, 'good'); return fortSync(fid); }
    if (m.op === 'upgrade') { if (!fortSide(fid, c.name)) return c.msg(`Only the lord of ${F.name} and their party can improve it.`, 'info'); const nx = S.TOWN_LV[T.level + 1]; if (!nx) return c.msg(`${F.name} is as strong as it gets.`, 'info');
      const miss = Object.entries(nx.cost).filter(([k, n]) => invCount(c, k) < n).map(([k, n]) => `${n - invCount(c, k)} ${ITEMS[k] ? ITEMS[k].name : k}`); if (miss.length) return c.msg('You still need ' + miss.join(', ') + '.', 'info');
      for (const [k, n] of Object.entries(nx.cost)) invTake(c, k, n); T.level++; guardRoles(fid); for (const s of W.structs.values()) if (s.type === 'guard_post' && s.fort === fid) s.hp = null; c.youDirty = true; broadcastMsg(`${T.owner}'s ${F.name} grows stronger (level ${T.level}): more mercenaries, tougher posts, more taxes.`, 'good'); return fortSync(fid); }
  }
  /* ---------------- what a lord has had built in a captured town. Each add-on is a station in the yard and somebody to work it; both are put back if they are ever missing. ---------------- */
  function stepFortAddons(now) {
    for (const F of FORTS) { const T = W.forts[F.id], A = T && T.addons && T.addons.alchemist; if (!A || !F.standard) continue;
      if (A.x == null) { let p = null; for (const [dx, dz] of [[5, 0], [-5, 0], [0, 5], [0, -5], [4, 4], [-4, 4], [4, -4], [-4, -4], [7, 0], [0, 7]]) { const x = F.standard.x + dx, z = F.standard.z + dz; if (freeAt(x, z) !== null && freeAt(x + 1.3, z) !== null) { p = [x, z]; break; } } if (!p) { const q = spawnPoint(F.standard.x, F.standard.z, 3, 8); p = q ? [q.x, q.z] : [F.standard.x + 5, F.standard.z]; } A.x = r2(p[0]); A.z = r2(p[1]); }
      if (![...W.structs.values()].some(st => st.type === 'alchemist_station' && Math.hypot(st.x - A.x, st.z - A.z) < 1.5)) { const st = addStruct({ type: 'alchemist_station', x: A.x, z: A.z, rot: 0, built: true, owner: '', town: true, fort: F.id }); if (st) ev({ k: 'struct', s: structOut(st) }); }
      const cur = A.npc && W.chars.get(A.npc); if (cur && cur.alive) continue; if (!now && W.clock < (A.back || 0)) continue; if (cur || A.npc) { A.npc = 0; if (!now && !A.back) { A.back = W.clock + 60; continue; } } A.back = 0;
      const q = new Char({ kind: 'civ', name: 'Alchemist', team: 'civ', x: A.x + 1.25, z: A.z, hp: 400, equip: { chest: 'robe', feet: 'boots', head: ITEMS.hood ? 'hood' : null }, yaw: -Math.PI / 2 }); q.y = q.gy = S.terrainH(q.x, q.z); q.vendor = 'alchemist'; q.fort = F.id; q.laneShop = true; q.app = Object.assign({}, q.app, { hair: 0xd8d8d8, beard: true }); addChar(q); A.npc = q.id; }
  }
  /* the alchemist's trade: a ring or necklace from your bags, gold on the bench, and it comes back the same rarity with a fresh roll of what it gives */
  function alchOut(c, npc, extra) { const F = FORT[npc.fort]; return Object.assign({ t: 'alch', id: npc.id, town: F ? F.name : '', gold: Math.floor(coinValue(c)), costs: S.TRANSMUTE_COST }, extra || {}); }
  function alchOp(c, npc, m) {
    if (m.op !== 'transmute') return; const i = m.idx | 0, s = c.inv[i], D = s && S.ringDef(s.id); if (!D) return c.msg('He only works on rings and necklaces. Take it off first if you are wearing it.', 'info', 'shop');
    const tier = D.ring.tier, cost = S.TRANSMUTE_COST[tier] || 10; if (!payGold(c, cost)) return c.msg(`Transmuting that costs ${cost} gold.`, 'info', 'shop');
    let id = s.id; for (let k = 0; k < 20 && (id === s.id || JSON.stringify(Object.keys(S.ringDef(id).ring.stats).sort()) === JSON.stringify(Object.keys(D.ring.stats).sort()) && k < 6); k++) id = `${D.ring.neck ? 'neck' : 'ring'}_${tier}_${randi(1, 99999)}`;
    const was = D.name; c.inv[i] = null; const left = invAdd(c, id, 1); if (left) spawnItem(id, c.x, 1, c.z, 0, 1, 0); c.youDirty = true; ev({ k: 'heal', id: npc.id });
    const N = S.ringDef(id); c.msg(`The ${was} goes into the alembic and comes out a ${N.name}: ${S.describeRing(N.ring)}.`, 'good', 'shop'); send(c.client, alchOut(c, npc, { made: id }));
  }
  /* mercenaries: deadly, and the deadlier the further the fort is from the starter town */
  const MERC_K = { 3: 1, 4: 1.25, 5: 1.6 };
  /* ---------------- the city's people ----------------
     Citizens walk the pavements and the parks: from one spot to another along their block, now and then across a
     street to the next block, pausing to look around. Sunder's townsfolk behaviour does the rest: they scream and run
     when there is trouble, cower, and get up again. */
  const CITIZENS = 200;
  class CityCivAI extends CivAI {
    // sent somewhere for a reason (the queue at a hot dog cart): walk there, then stand and wait, facing `face`
    onHit(a) { if (a && a.kind === 'player') { const h = this.c.hurtBy || (this.c.hurtBy = {}); h[a.name] = (h[a.name] || 0) + 1; } this.visit = null; super.onHit(a); }
    divert(x, z, face, cb) { this.visit = { x, z, face, cb }; this.mode = 'visit'; this.t = 40; this.tx = x; this.tz = z; this.path = null; this.pathT = undefined; }
    resume() { const was = this.visit; this.visit = null; if (was && (this.mode === 'visit' || this.mode === 'wait')) { this.mode = 'wander'; this.t = 25; const p = this.pickTarget(); this.tx = p.x; this.tz = p.z; this.path = null; this.pathT = undefined; } }
    update(dt) {
      const c = this.c;
      if ((this.mode === 'visit' || this.mode === 'wait') && c.state === 'active') {
        for (const f of W.fear) if (f.t > this.lastFear && Math.hypot(f.x - c.x, f.z - c.z) < f.r) { this.visit = null; this.fear(f.x, f.z); }
        this.lastFear = W.clock; c.panic = false; c.cower = false;
        if (this.visit) {
          const V = this.visit, d = Math.hypot(V.x - c.x, V.z - c.z);
          if (this.mode === 'visit') { this.t -= dt; if (d < 0.4) { this.mode = 'wait'; c.dx = c.dz = 0; if (V.cb) V.cb(c); } else if (this.t < 0) { this.resume(); } else pathSteer(c, this, V.x, V.z, 1.3); }
          else { c.dx = c.dz = 0; if (V.face != null) c.faceYaw = V.face; if (d > 1.2) { this.mode = 'visit'; this.t = 20; } }
          if (this.mode !== 'wait' && Math.hypot(c.dx, c.dz) > 0.3) c.faceYaw = Math.atan2(c.dx, c.dz);
          return;
        }
      }
      super.update(dt);
    }
    pickTarget() {
      const c = this.c, C = S.city(); if (!C) return spawnPoint(c.x, c.z, 2, 8);
      for (let k = 0; k < 12; k++) {
        // mostly further along the same pavement or path; sometimes across to the next block
        const far = Math.random() < 0.25, a = Math.random() * 6.28, d = far ? rand(25, 60) : rand(6, 22);
        const x = S.clampWX(c.x + Math.cos(a) * d, 4), z = S.clampWZ(c.z + Math.sin(a) * d, 4);
        if (citizenSpot(x, z)) return { x, z };
      }
      return spawnPoint(c.x, c.z, 1, 5);
    }
  }
  // a place a citizen would walk to: dry, on a pavement, a path or a plaza, not inside anything
  function citizenSpot(x, z) {
    if (S.waterDepth(x, z) > -0.4 || S.terrainH(x, z) < 0.1) return false;   // the street itself (kerb height 0) and anything wet
    let ok = true; near(x, z, 1.5, o => { if (o.ob === 'box' && !o.high && boxPush(o, x, z, 0.6)) ok = false; }); return ok;
  }
  function stepCitizens() {
    let n = 0; for (const c of W.chars.values()) if (c.citizen) { if (!c.alive && c.deadT > 30) { removeChar(c); continue; } n++; }
    for (let k = 0; k < 60 && n < CITIZENS; k++) {
      const x = rand(S.CITYLIB.BOUNDS.x0 + 30, S.CITYLIB.BOUNDS.x1 - 30), z = rand(S.CITYLIB.BOUNDS.z0 + 30, S.CITYLIB.HALF - 4);
      if (!citizenSpot(x, z)) continue;
      // not right in front of a player
      let seen = false; for (const p of W.chars.values()) if (p.kind === 'player' && Math.hypot(p.x - x, p.z - z) < 25) seen = true; if (seen && W.clock > 30) continue;
      makeCitizen(x, z); n++;
    }
  }
  const CITY_FEM = new Set(['Ava', 'Carla', 'Elena', 'Grace', 'Imani', 'Kim', 'Maya', 'Olivia', 'Priya', 'Rosa', 'Tara', 'Vera', 'Xena', 'Zoe', 'Nora', 'June', 'Ines', 'Lena', 'Mei', 'Hana', 'Ruby']);
  function makeCitizen(x, z) {
    const c = new Char({ kind: 'civ', name: pick(CITY_NAMES), team: 'civ', x, z, hp: 60, equip: S.randomOutfit(), yaw: rand(-3, 3) });
    c.race = 'human'; const fem = CITY_FEM.has(c.name); c.app = { race: 'human', skin: pick(SKINS), hair: pick(HAIRS), hairStyle: fem ? (Math.random() < 0.75 ? 1 : 0) : [0, 0, 0, 0, 1, 2][randi(0, 5)], beard: !fem && Math.random() < 0.22 }; c.armed = false; c.citizen = true; c.ai = new CityCivAI(c);
    addChar(c); return c;
  }
  const CITY_NAMES = ['Ava', 'Ben', 'Carla', 'Dev', 'Elena', 'Frank', 'Grace', 'Hiro', 'Imani', 'Jake', 'Kim', 'Luis', 'Maya', 'Nate', 'Olivia', 'Priya', 'Quinn', 'Rosa', 'Sam', 'Tara', 'Umar', 'Vera', 'Wes', 'Xena', 'Yusuf', 'Zoe', 'Marco', 'Nora', 'Theo', 'June', 'Leo', 'Ines', 'Omar', 'Lena', 'Ray', 'Mei', 'Dante', 'Hana', 'Felix', 'Ruby'];
  function townPopulate() {
    if (!W.roles) return;
    for (const r of W.roles) {
      const cur = r.id && W.chars.get(r.id);
      if (cur && cur.alive) continue;
      if (r.role === 'merc') { const ps = postOf(r.fort, r.pidx); if (!ps || !ps.built) continue; }
      if (r.id && !r.respawnAt) r.respawnAt = W.clock + (r.role === 'merc' ? 90 : 60);
      if (r.respawnAt && W.clock < r.respawnAt) continue;
      let p;
      if (r.role === 'civ') p = r.id ? { x: r.home.doorPt[0], z: r.home.doorPt[1] } : spawnPoint(S.TC.x, S.TC.z, 2, 9);
      else p = r.post ? { x: r.post[0], z: r.post[1] } : { x: r.route[0][0], z: r.route[0][1] };
      if (r.role === 'merc') { const ps = postOf(r.fort, r.pidx), F = FORT[r.fort]; p = { x: ps.x - Math.sign(ps.x - F.cx) * 1.7, z: ps.z - Math.sign(ps.z - F.cz) * 1.7 }; }
      const c = spawnNpc(r.role === 'civ' ? 'townsfolk' : r.role === 'merc' ? 'merc' : 'guard', p.x, p.z, r); r.id = c.id; r.respawnAt = 0;
      if (r.role === 'marshal') marshalArm(c);
      if (r.role === 'merc') { const F = FORT[r.fort], k = MERC_K[F.tier] || 1; c.fort = r.fort; c.maxHp = c.hp = Math.round(c.maxHp * fortLv(r.fort).ghp * k); c.dmgMul = (c.dmgMul || 1) * k * (W.forts[r.fort].level >= 3 ? 1.25 : 1); c.ai.leash = 34; if (!c.ai.post) c.ai.post = [F.cx, F.cz, 0]; }
    }
  }

  /* ---------------- networking ---------------- */
  /* a connected player's place, bag and health go into their profile (on leaving, and before every shutdown save) */
  /* ================= the Lane: a battleground instance =================
     Two teams, one lane, a castle at each end, two towers a side. Joining puts a player's real character away exactly as a logout does
     (their saved profile is never touched while they are in a match) and gives them a fresh match character: level 1, a class of their
     choosing and that class's starter kit. Dying costs time, not gear. The match ends when a castle's keep falls; everyone gets their real
     character back where they left it. */
  const MB = S.MOBA; let Match = null;
  const MOBA_KIT = {
    fighter: { equip: { main: 'sword', off: 'shield_round' }, inv: [] }, paladin: { equip: { main: 'mace', off: 'shield_round' }, inv: [] },
    ranger: { equip: { main: 'shortbow' }, inv: [['arrow_crude', 60], ['dagger', 1]] }, rogue: { equip: { main: 'dagger', off: 'dagger' }, inv: [] },
    mage: { equip: { main: 'wand_fire' }, inv: [['club', 1]] }, cleric: { equip: { main: 'wand_heal' }, inv: [['club', 1]] }
  };
  const mobaFree = (x, z) => x > MB.x0 && x < MB.x0 + MB.len && Math.abs(z) < MB.half && !S.mobaWallAt(x, z, 0.35);   // open ground: inside the field and not in a rock wall
  const mobaName = side => 'Team ' + MB.names[side];
  const mobaClients = () => [...clients].filter(cl => cl.match);
  function mobaSay(text, cls) { for (const cl of mobaClients()) send(cl, { t: 'msg', text, cls: cls || 'info' }); }
  function mobaSpot(side) { const C = MB.castle[side], dir = side === 'A' ? 1 : -1; return { x: C.x + dir * rand(3.2, 5.6), z: C.z + rand(-3.5, 3.5) }; }   // in the castle yard, between the keep and the gate
  /* lay the field out: castles (a palisade with its gate standing open, and the keep inside it), towers with two archers on each, the jungle */
  function mobaStart() {
    if (Match) return Match; const M = Match = { t0: W.clock, waveAt: W.clock + 20, structs: [], chars: [], mobs: [], camp: [], trees: [], rocks: [], boxes: [], turrets: [], barrels: [], core: {}, towers: [], arch: {}, players: new Map(), over: 0, winner: '' };
    const put = (o, side, extra) => { const st = addStruct(Object.assign({ built: true, owner: mobaName(side), y: MB.y }, o)); Object.assign(st, { moba: side }, extra || {}); M.structs.push(st.id); ev({ k: 'struct', s: structOut(st) }); return st; };
    for (const side of ['A', 'B']) { const C = MB.castle[side], dir = side === 'A' ? 1 : -1;
      M.core[side] = put({ type: 'claim_tower', x: C.x - dir * 1.0, z: C.z }, side, { core: true, hp: null }).id;
      put({ type: 'campfire', x: C.x - dir * 4.5, z: C.z + 5, fuel: 1e9 }, side);
      const q = new Char({ kind: 'civ', name: 'Quartermaster', team: 'civ', x: C.x - dir * 4.6, z: C.z - 5, hp: 500, equip: { chest: 'doublet', legs: 'trousers_dark', feet: 'boots', back: side === 'A' ? 'cape_blue' : 'cape_red' }, yaw: dir > 0 ? 0.6 : -0.6 }); q.y = q.gy = MB.y; q.vendor = 'lane'; q.shopSide = side; q.laneShop = true; addChar(q); M.chars.push(q.id); }
    MB.towers.forEach((T, ti) => { const st = put({ type: 'claim_tower', x: T.x, z: T.z }, T.side, { tk: T.k, hp: 1500 }); M.towers.push(st.id);   // each tower is a turret: a launcher on its top that looses bolts by itself
      const g = new Char({ kind: 'turret', name: `${MB.names[T.side]} tower`, team: 'moba', x: T.x, z: T.z, hp: 1 }); g.side = T.side; g.y = g.gy = MB.y + S.TOWERS.claim_tower.deck + 1.0; g.race = null; M.turrets.push({ i: ti, st: st.id, g, cd: 2 }); });
    for (const b of MB.barrels) M.barrels.push({ x: b.x, z: b.z, id: 0, at: 0 });
    const SC = S.mobaScenery();   // the jungle: trees and boulders that cannot be cut or broken, and the rock walls, which are solid to everyone and everything
    for (const t of SC.trees) { const tr = Object.assign({ id: newId(), st: 'stand' }, t); addTree(tr); M.trees.push(tr.id); ev({ k: 'tree', tr: treeOut(tr) }); }
    for (const q of SC.rocks) { const r = Object.assign({ id: newId() }, q); addRock(r); r.ore = ''; M.rocks.push(r.id); ev({ k: 'rock', r: rockOut(r) }); }
    for (const w of MB.walls.concat(MB.rim, MB.gates)) { const b = { ob: 'box', kind: 'dwall', x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1, y0: MB.y - 1, h: 12 }; gridAdd(b); M.boxes.push(b); }
    return M;
  }
  /* a fresh level 1 character sheet for the match: nothing from the player's own progress but their race and looks */
  function mobaProg(cl, cls, race) { const real = progOf(cl.name), key = '\u0000moba'; delete W.progress[key]; const p = progOf(key); delete W.progress[key]; p.cls = cls; p.race = S.RACES[race] ? race : real.race || 'human'; p.app = real.app; p.moba = { kit: S.MOBA_LV.kits[cls].slice(), rank: {}, pts: 1 }; return p; }
  function mobaKit(cls) { const K = MOBA_KIT[cls] || MOBA_KIT.fighter, inv = new Array(INV_SIZE).fill(null); let i = 0; for (const [id, n] of K.inv.concat([['bandage', 3]])) inv[i++] = { id, n };
    return { inv, equip: Object.assign({ head: null, chest: 'fiber_shirt', legs: 'fiber_pants', feet: 'fiber_wraps', hands: null, back: null, main: null, off: null }, K.equip) }; }
  /* make (or remake, after a death) a player's match character from their match kit, at their castle */
  function mobaChar(cl) {
    const m = cl.match, real = W.profiles[cl.name], sp = mobaSpot(m.side);
    W.profiles[cl.name] = { inv: m.kit.inv, equip: m.kit.equip, eqx: {}, carry: null, x: sp.x, z: sp.z, hp: 130, fed: S.HUNGER.start };
    let c; try { c = spawnPlayer(cl); } finally { if (real) W.profiles[cl.name] = real; else delete W.profiles[cl.name]; }
    c.prog = m.prog; c.race = m.prog.race; c.app = Object.assign({}, c.app, { race: c.race }); c.side = m.side; c.moba = true; c.armed = true; recalc(c); c.hp = c.maxHp; lookChanged(c); send(cl, youOut(c)); sendProg(c); return c;
  }
  function mobaJoin(cl, side, cls, race) {
    const c = W.chars.get(cl.charId); if (cl.match) return 'You are already in the lane.'; if (!c || !c.alive || c.state !== 'active') return 'You have to be on your feet to join.'; if (c.x > S.DUN.x || c.deck || c.mount || c.carry) return 'Leave the dungeon, the ship or the saddle, and put down what you carry, first.';
    const M = mobaStart(); if (M.over) return 'That match is over. Try again in a moment.';
    if (side !== 'A' && side !== 'B') { let a = 0, b = 0; for (const s of M.players.values()) s === 'A' ? a++ : b++; side = a <= b ? 'A' : 'B'; } if (!S.CLASSES[cls]) cls = (c.prog && c.prog.cls) || 'fighter';
    stashProfile(cl); saveCompanions(cl.name); for (const m of companionsOf(cl.name)) removeChar(m);   // the real character is put away as a logout would put it away
    cl.match = { side, cls, prog: mobaProg(cl, cls, race), kit: mobaKit(cls), deaths: 0, kills: 0, gold: 0, backAt: 0 }; c.client = null; removeChar(c); M.players.set(cl.name, side);
    const nc = mobaChar(cl); mobaHud(cl); mobaSay(`${cl.name} joins ${mobaName(side)} as a ${S.CLASSES[cls].name.toLowerCase()}.`);
    nc.msg(`You fight for ${mobaName(side)}. Break the enemy towers, then the keep in their castle. You have a point to spend on an ability (click it above the hotbar, or Ctrl+1 to 5). Your own character is safe and waits where you left it.`, 'good'); return '';
  }
  /* out of the match: the match character is thrown away and the real one comes back as from a login */
  function mobaLeave(cl, why) {
    if (!cl.match) return; const c = W.chars.get(cl.charId); cl.match = null; if (Match) Match.players.delete(cl.name); if (c) { c.client = null; removeChar(c); }
    const nc = spawnPlayer(cl); send(cl, { t: 'moba', on: 0 }); if (why) nc.msg(why, 'info'); return nc;
  }
  /* a death in the lane: gear is kept, and the way back is a wait at the castle that grows as the match goes on */
  function mobaDied(t, killer) {
    const cl = t.client, m = cl.match; m.kit = { inv: t.inv.map(s => s && Object.assign({}, s)), equip: Object.assign({}, t.equip) }; t.inv.fill(null); for (const s in t.equip) t.equip[s] = null; t.eqx = {};
    m.deaths++; const wait = Math.round(Math.min(45, 6 + 2 * m.deaths + (Match ? (W.clock - Match.t0) / 90 : 0))); m.backAt = W.clock + wait;
    send(cl, { t: 'dead', by: killer && killer.name ? killer.name : '', wait }); mobaSay(killer && killer.name ? `${t.name} was killed by ${killer.name}.` : `${t.name} died.`, t.side === 'A' ? 'info' : 'info');
  }
  function mobaRespawn(cl) { const m = cl.match; if (W.clock < m.backAt) return send(cl, { t: 'msg', text: `You return in ${Math.ceil(m.backAt - W.clock)} s.`, cls: 'info' }); const c = W.chars.get(cl.charId); if (c && c.alive) return; if (c) { c.client = null; c.kind = 'corpse'; } mobaChar(cl); }
  const mobaTowerHp = () => { const M = Match; if (!M) return; M.hpAt = W.clock; const L = []; for (const id of M.towers.concat([M.core.A, M.core.B])) { const st = W.structs.get(id); if (!st) continue; const mx = st.core ? S.TOWER_HP : 1500; L.push([r2(st.x), r2(st.z), st.built ? Math.max(0, Math.round(st.hp == null ? mx : st.hp)) : 0, mx]); } for (const cl of mobaClients()) send(cl, { t: 'lane', hp: L }); };
  const mobaHud = cl => { const m = cl.match; if (m) send(cl, { t: 'moba', on: 1, side: m.side, name: MB.names[m.side], gold: m.gold, k: m.kills, d: m.deaths, t0: Match ? Math.round(W.clock - Match.t0) : 0 }); };
  const mobaLevelMods = lvl => ({ hp: 14 * (lvl - 1), dmg: 0.035 * (lvl - 1), sta: 0.02 * (lvl - 1), mana: 0.03 * (lvl - 1) });   // what every match level gives by itself
  /* gold and experience for a player in the match; a level brings a point to spend and a little health back */
  function mobaGain(cl, gold, xp) {
    const m = cl.match; if (!m) return; m.gold += gold; const p = m.prog, c = W.chars.get(cl.charId); let up = 0;
    if (p.lvl < S.MOBA_LV.max) { p.xp += xp; while (p.lvl < S.MOBA_LV.max && p.xp >= S.MOBA_LV.need(p.lvl)) { p.xp -= S.MOBA_LV.need(p.lvl); p.lvl++; p.moba.pts++; up++; } if (p.lvl >= S.MOBA_LV.max) p.xp = 0; }
    if (c && c.alive && c.client === cl) { if (up) { recalc(c); c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.25); ev({ k: 'lvlup', id: c.id, lvl: p.lvl }); c.msg(`Level ${p.lvl}! You have ${p.moba.pts} point${p.moba.pts === 1 ? '' : 's'} to spend on your abilities.`, 'good', 'lvl'); } if (gold) send(cl, { t: 'msg', text: `+${gold} gold`, cls: 'good' }); sendProg(c); }
    mobaHud(cl);
  }
  /* who gets what for a kill: everyone on the other side who hurt it in its last moments shares the gold, and each gets experience; the one who struck the last blow gets more of both */
  function mobaCredit(t, killer) {
    const now = W.clock, names = Object.keys(t.assist || {}).filter(n => now - t.assist[n] < 12), last = killer && killer.kind === 'player' && killer.side && killer.side !== t.side ? killer.name : null; if (last && !names.includes(last)) names.push(last); if (!names.length) return;
    const lv = t.prog ? t.prog.lvl : 1, B = t.kind === 'player' ? { g: 100 + 15 * lv, x: 70 + 15 * lv } : t.hero ? { g: 60 + 10 * (t.botLv || 1), x: 50 + 10 * (t.botLv || 1) } : t.camp === 'big' ? { g: 120, x: 200 } : t.camp ? { g: 30, x: 36 } : t.perch ? { g: 40, x: 60 } : t.w && t.w.ranged ? { g: 22, x: 34 } : { g: 18, x: 28 };
    for (const n of names) { const cl = mobaClients().find(q => q.name === n); if (!cl || cl.match.side === t.side) continue; const lh = n === last; if (lh && (t.kind === 'player' || t.hero)) cl.match.kills++; mobaGain(cl, Math.round(B.g / names.length * (lh ? 1.25 : 1)), Math.round(B.x * (names.length > 1 ? 0.7 : 1) * (lh ? 1.5 : 1))); }
  }
  /* a point spent: a new ability, or the next rank of one already known, if the character is of the level that rank asks for */
  function mobaSpend(cl, i) {
    const m = cl.match, c = W.chars.get(cl.charId); if (!m || !c || !(i >= 0 && i < 5)) return; const P = m.prog.moba, id = P.kit[i], r = P.rank[id] || 0;
    if (P.pts <= 0) return c.msg('You have no points to spend.', 'info', 'mpt'); if (r >= 4) return c.msg(`${S.ABIL[id].name} is as strong as it gets.`, 'info', 'mpt');
    if (m.prog.lvl < S.mobaGate(i, r)) return c.msg(`${S.ABIL[id].name} rank ${r + 1} needs level ${S.mobaGate(i, r)}.`, 'info', 'mpt');
    P.rank[id] = r + 1; P.pts--; c.msg(r ? `${S.ABIL[id].name} is now rank ${r + 1}.` : `You learn ${S.ABIL[id].name}.`, 'good'); c.youDirty = true; sendProg(c); send(cl, youOut(c));
  }
  /* a wave: footmen and a bowman set out from each castle gate and march on whatever of the enemy's still stands */
  function mobaWave(side) {
    const M = Match, C = MB.castle[side], dir = side === 'A' ? 1 : -1, mins = (W.clock - M.t0) / 60; let live = 0; for (const id of M.mobs) { const m = W.chars.get(id); if (m && m.alive && m.side === side) live++; } if (live >= 20) return;
    for (let i = 0; i < 4; i++) { const bow = i === 3, x = C.x + dir * (MB.gateD + 4 + (bow ? -1.5 : 0)), z = (i - 1.5) * 1.4, m = spawnNpc(bow ? 'archer' : 'bandit', x, z, { post: [x, z, dir > 0 ? Math.PI / 2 : -Math.PI / 2] });
      m.name = MB.names[side] + (bow ? ' Bowman' : ' Footman'); m.team = 'moba'; m.side = side; m.mob = true; m.laneZ = z; m.mobOff = rand(-0.8, 0.8);
      m.equip = { main: bow ? 'shortbow' : pick(['club', 'wood_spear', 'stone_axe']), off: null, chest: 'fiber_shirt', legs: 'fiber_pants', feet: 'fiber_wraps', head: null, hands: null, back: side === 'A' ? 'cape_blue' : 'cape_red' };
      m.maxHp = m.hp = Math.round((bow ? 45 : 65) * (1 + 0.05 * mins)); m.dmgMul = 0.55 * (1 + 0.04 * mins); m.ai.range = bow ? 16 : 11; m.ai.leash = 0; m.ai.skill = 0.3; recalc(m); lookChanged(m); M.mobs.push(m.id); }
  }
  /* a wave soldier with nobody to fight: march down the lane to the enemy's next standing tower (or, with the towers gone, in through the gate to the keep) and batter it */
  function mobaMarch(c, ai, dt) {
    const M = Match; if (!M || M.over) { c.dx = c.dz = 0; return true; } const foe = c.side === 'A' ? 'B' : 'A';
    let st = c.mobSt && W.structs.get(c.mobSt); if (!st || !st.built) { st = null; for (const k of [1, 2]) { const id = M.towers.find(q => { const o = W.structs.get(q); return o && o.built && o.moba === foe && o.tk === k; }); if (id) { st = W.structs.get(id); break; } } if (!st) st = W.structs.get(M.core[foe]); c.mobSt = st ? st.id : 0; }
    if (!st || !st.built) { c.dx = c.dz = 0; return true; }
    if (Math.abs(c.z) > 10.4) {   // strayed into the jungle: back to the lane through the nearest opening
      const sg = c.z > 0 ? 1 : -1, gx = MB.gaps.reduce((b, q) => Math.abs(q - c.x) < Math.abs(b - c.x) ? q : b), tz = Math.abs(c.z) > 18.5 && Math.abs(c.x - gx) > 3 ? sg * 20.5 : sg * 6; pathSteer(c, ai, gx, tz, 2.8); if (Math.hypot(c.dx, c.dz) > 0.2) c.faceYaw = Math.atan2(c.dx, c.dz); return true; }
    { const O = MB.castle[c.side], od = c.side === 'A' ? 1 : -1, rel = (c.x - O.x) * od;   // still inside their own castle: round the keep if need be, then out through the gate
      if (Math.abs(c.z) < 10.6 && rel > -24 && rel < MB.gateD + 1.4) { const wx = rel < 2.2 ? O.x + od * 2.6 : O.x + od * (MB.gateD + 2), wz = rel < 2.2 ? (c.z >= 0 ? 1 : -1) * 3.6 : 0; pathSteer(c, ai, wx, wz, 2.6); if (Math.hypot(c.dx, c.dz) > 0.2) c.faceYaw = Math.atan2(c.dx, c.dz); return true; } }
    const bow = c.w && c.w.ranged, face = c.side === 'A' ? -1 : 1, gap = bow ? 6.5 : 2.25; let sx, sz, last = true;
    if (st.core) { const C = MB.castle[foe], gx = C.x + face * (MB.gateD + 1.6); if ((c.x - C.x) * face > MB.gateD + 0.3 && !(Math.abs(c.x - gx) < 1.5 && Math.abs(c.z) < 0.9)) { sx = gx; sz = Math.abs(gx - c.x) > 14 ? c.laneZ : clamp(c.mobOff * 0.6, -0.5, 0.5); last = false; } else { sx = st.x + face * Math.min(gap, 4.5); sz = st.z + c.mobOff * 0.7; } }
    else { sx = st.x + c.mobOff; sz = st.z - Math.sign(st.z) * gap; if (Math.abs(c.x - sx) > 10) { sz = c.laneZ; last = false; } }
    const d = Math.hypot(sx - c.x, sz - c.z); if (d > 0.55) { pathSteer(c, ai, sx, sz, 2.4); if (Math.hypot(c.dx, c.dz) > 0.2) c.faceYaw = Math.atan2(c.dx, c.dz); return true; }
    if (!last) return true;   // only a waypoint: the next step heads on
    if (bow) { c.dx = c.dz = 0; c.faceYaw = Math.atan2(st.x - c.x, st.z - c.z); if (W.clock >= (ai.swT || 0)) { ai.swT = W.clock + 1.7; damageTower(st, c, 9 * (c.dmgMul || 1) / 0.55); } return true; }
    hwSwing(c, ai, {}, st.x, st.z); return true;
  }
  /* the quartermaster in each castle sells for match gold. What is bought is gone with the match character when the match ends. */
  const LANE_GOODS = (() => { const L = [], add = (cat, rows) => { for (const [id, g, n] of rows) if (ITEMS[id] || /^(ring|neck)@/.test(id)) L.push({ cat, id, g, n: n || 1 }); };
    add('Supplies', [['bandage', 30, 3], ['bread', 30, 2], ['arrow_feather', 40, 30], ['arrow_iron', 90, 30], ['bolt_feather', 50, 30], ['bolt_iron', 100, 30]]);
    add('Potions', [['potion_swift', 90], ['potion_iron', 110], ['potion_might', 110], ['potion_vigor', 160]]);
    add('Weapons', [['dagger', 90], ['steel_dagger', 300], ['mythril_dagger', 700], ['sword', 150], ['steel_sword', 450], ['mythril_sword', 1000], ['mace', 200], ['steel_mace', 520], ['mythril_mace', 1100], ['greatsword', 320], ['steel_greatsword', 700], ['mythril_greatsword', 1400],
      ['longbow', 300], ['crossbow', 480], ['wand_fire', 150], ['wand_frost', 200], ['wand_force', 220], ['wand_storm', 260], ['wand_heal', 220]]);
    add('Shields', [['shield_round', 100], ['shield_kite', 260], ['steel_shield_kite', 500], ['mythril_shield_kite', 900]]);
    add('Armour', [['cap_leather', 60], ['jerkin', 120], ['pants_leather', 100], ['boots', 60], ['robe', 80], ['helm_kettle', 220], ['chainmail', 420], ['gauntlets', 200], ['sabatons', 180], ['greaves', 420], ['helm_iron', 400], ['plate', 800], ['steel_chainmail', 750], ['steel_plate', 1300], ['mythril_plate', 2000]]);
    add('Trinkets', [['ring@0', 250], ['ring@2', 600], ['neck@1', 450], ['neck@3', 1100]]);
    return L; })();
  const lanePrice = id => { const G = LANE_GOODS.find(q => q.id === id); return G ? Math.floor(G.g / G.n / 2) : /^(ring|neck)_\d/.test(id) ? Math.floor(((LANE_GOODS.find(q => q.id === id.split('_')[0] + '@' + id.split('_')[1]) || {}).g || 0) / 2) : 0; };   // what the quartermaster gives for one of a thing: half its price
  function laneShopOut(c, npc) { const m = c.client && c.client.match; return { t: 'shop', kind: 'lane', id: npc.id, name: npc.name, gold: m ? m.gold : 0, mine: !!m && m.side === npc.shopSide, goods: LANE_GOODS,
    sell: c.inv.map((q, i) => q && lanePrice(q.id) > 0 ? [i, q.id, q.n, lanePrice(q.id)] : null).filter(Boolean) }; }
  function laneShopOp(c, npc, m) {
    const cl = c.client, M = cl && cl.match; if (!M || M.side !== npc.shopSide) return c.msg('This quartermaster serves the other side.', 'info', 'shop');
    if (m.op === 'lbuy') { const G = LANE_GOODS[m.i | 0]; if (!G) return; if (M.gold < G.g) return c.msg(`That costs ${G.g} gold; you have ${M.gold}.`, 'info', 'shop');
      const tr = /^(ring|neck)@(\d)$/.exec(G.id), id = tr ? jewel(tr[1], +tr[2]) : G.id; M.gold -= G.g; giveOrDrop(c, id, G.n); c.msg(`You buy ${ITEMS[id] ? ITEMS[id].name : 'a trinket'}${G.n > 1 ? ' ×' + G.n : ''} for ${G.g} gold.`, 'good', 'shop'); }
    else if (m.op === 'lsell') { const i = m.idx | 0, q = c.inv[i], pr = q && lanePrice(q.id); if (!pr) return; M.gold += pr; q.n--; if (q.n <= 0) c.inv[i] = null; c.msg(`Sold for ${pr} gold.`, 'info', 'shop'); }
    c.youDirty = true; mobaHud(cl);
  }
  /* the jungle: neutral camps that keep to themselves until someone comes for them. Clearing one pays better than the lane; the Champion in the middle pays the whole team and leaves them stronger for a while. */
  function mobaCamp(i) {
    const M = Match, C = MB.camps[i], mins = (W.clock - M.t0) / 60, k = 1 + 0.06 * mins, ids = M.camp[i].ids = [];
    const mk = (kind, name, dx, dz, hp, dmg, equip) => { const x = C.x + dx, z = C.z + dz, m = spawnNpc(kind, x, z, { post: [x, z, Math.atan2(-dx, -dz - Math.sign(C.z) * 6)] }); m.name = name; m.team = 'moba'; m.side = 'N'; m.camp = C.big ? 'big' : 'small';
      if (equip) Object.assign(m.equip, equip); m.maxHp = m.hp = Math.round(hp * k); m.dmgMul = dmg * k; m.ai.range = C.big ? 9 : 7; m.ai.leash = C.big ? 20 : 16; m.ai.skill = C.big ? 0.7 : 0.4; recalc(m); lookChanged(m); M.chars.push(m.id); ids.push(m.id); return m; };
    if (C.big) mk('knight', 'The Lane Champion', 0, 0, 950, 1.5, { back: 'cape_royal' });
    else { mk('brigand', 'Jungle Stalker', -1.6, 0.6, 120, 0.8, { back: null }); mk('brigand', 'Jungle Stalker', 1.6, 0.6, 120, 0.8, { back: null }); mk('mage', 'Jungle Shaman', 0, -1.6, 85, 0.8); }
  }
  function stepCamps() {
    const M = Match; if (M.over) return;
    MB.camps.forEach((C, i) => { const K = M.camp[i] || (M.camp[i] = { ids: [], at: M.t0 + (C.big ? 180 : 45), up: false });
      if (K.up) { const live = K.ids.map(id => W.chars.get(id)).filter(m => m && m.alive); if (!live.length) { K.up = false; K.at = W.clock + (C.big ? 240 : 75); if (C.big) mobaSay('The Lane Champion has fallen. Another will come to the clearing in four minutes.', 'info'); } }
      else if (W.clock >= K.at) { K.up = true; mobaCamp(i); if (C.big) mobaSay('The Lane Champion has come to the clearing in the southern jungle. Whoever brings it down wins gold and strength for their whole team.', 'good'); } });
  }
  /* the Champion's death: gold, experience and two minutes of extra strength for every player on the side that struck it down */
  function mobaBoon(side) { for (const cl of mobaClients()) { if (cl.match.side !== side) continue; mobaGain(cl, 150, 120); const c = W.chars.get(cl.charId); if (c && c.alive) { addFx(c, 'lane_boon', 120, { dmg: 0.15, res: 0.1 }); c.msg("The Champion's strength is yours for two minutes: you hit 15% harder and take 10% less.", 'good'); } } mobaSay(`${mobaName(side)} has slain the Lane Champion!`, 'good'); }
  /* ---- bots: stand-ins that fill each side to three. They march and fight like the wave soldiers but are far tougher, grow with the match, and come back at their castle after a wait as a player does. ---- */
  const BOT_NAMES = ['Bram', 'Cora', 'Dane', 'Elsa', 'Finn', 'Greta', 'Hugo', 'Ines', 'Jarl', 'Kara', 'Lief', 'Mila'], BOT_CLS = ['fighter', 'ranger', 'paladin', 'mage', 'rogue', 'fighter'];
  function mobaBotSpawn(B) {
    const M = Match, sp = mobaSpot(B.side), lvl = clamp(1 + Math.floor((W.clock - M.t0) / 75), 1, 20), K = MOBA_KIT[B.cls], main = K.equip.main, up = lvl >= 10 && ITEMS['steel_' + main] ? 'steel_' + main : main;
    const c = spawnNpc(WEAPONS[main].ranged === 'wand' ? 'mage' : WEAPONS[main].ranged ? 'archer' : 'bandit', sp.x, sp.z, { post: [sp.x, sp.z, 0] }); c.name = B.name; c.team = 'moba'; c.side = B.side; c.mob = true; c.hero = true; c.botLv = lvl; c.laneZ = rand(-2.2, 2.2); c.mobOff = rand(-0.8, 0.8);
    c.equip = { head: lvl >= 8 ? 'helm_kettle' : null, chest: lvl >= 6 ? 'chainmail' : 'jerkin', legs: 'pants_leather', feet: 'boots', hands: null, back: B.side === 'A' ? 'cape_blue' : 'cape_red', main: up, off: K.equip.off || null };
    c.maxHp = c.hp = 150 + 16 * lvl; c.dmgMul = 0.9 + 0.04 * lvl; c.ai.range = 14; c.ai.leash = 0; c.ai.skill = 0.55; recalc(c); lookChanged(c); B.id = c.id; B.backAt = 0; M.chars.push(c.id); return c;
  }
  /* keep each side at three: a bot for every place no player has taken */
  function mobaBots() {
    const M = Match; if (!M || M.over) return; M.bots = M.bots || [];
    for (const side of ['A', 'B']) { let humans = 0; for (const sd of M.players.values()) if (sd === side) humans++; const mine = M.bots.filter(b => b.side === side), want = Math.max(0, 3 - humans);
      while (mine.length > want) { const b = mine.pop(), c = W.chars.get(b.id); if (c) removeChar(c); M.bots.splice(M.bots.indexOf(b), 1); }
      while (mine.length < want) { const used = new Set(M.bots.map(b => b.name)), nm = pick(BOT_NAMES.filter(n => !used.has(n + ' (bot)'))) + ' (bot)', b = { side, cls: BOT_CLS[(M.bots.length + (side === 'B' ? 2 : 0)) % BOT_CLS.length], name: nm, id: 0, deaths: 0, backAt: 0 }; M.bots.push(b); mine.push(b); mobaBotSpawn(b); } }
  }
  function stepBots() {
    const M = Match; if (!M || M.over || !M.bots) return;
    for (const b of M.bots) { const c = W.chars.get(b.id); if (c && c.alive) { const lvl = clamp(1 + Math.floor((W.clock - M.t0) / 75), 1, 20); if (lvl > c.botLv) { const add = 16 * (lvl - c.botLv); c.botLv = lvl; c.maxHp += add; c.hp += add; c.dmgMul = 0.9 + 0.04 * lvl; } continue; } if (!b.backAt) { b.deaths++; b.backAt = W.clock + Math.min(45, 6 + 2 * b.deaths + (W.clock - M.t0) / 90); } else if (W.clock >= b.backAt) { if (c) removeChar(c); mobaBotSpawn(b); } }
  }
  /* ---- the queue: players sign up from the Instances window; when a match can take them they are asked to enter, and those who say yes go in ---- */
  const laneQ = new Map(); let laneFound = null;
  function laneState(cl) { const q = laneQ.get(cl), f = laneFound && laneFound.list.includes(cl); send(cl, { t: 'lane', q: q ? 1 : 0, cls: q ? q.cls : '', n: laneQ.size, found: f ? Math.max(1, Math.ceil(laneFound.until - W.clock)) : 0, ok: q && q.ok ? 1 : 0, inMatch: cl.match ? 1 : 0, running: Match && !Match.over ? 1 : 0, players: Match ? Match.players.size : 0 }); }
  function laneOp(cl, m) {
    if (S.CITY_MODE) return;   // no instances in the city
    const c = W.chars.get(cl.charId);
    if (m.op === 'queue') { if (cl.match) return; if (!c || !c.alive) return send(cl, { t: 'msg', text: 'You have to be alive to queue.', cls: 'info' }); laneQ.set(cl, { cls: S.CLASSES[m.cls] ? m.cls : (c.prog && c.prog.cls) || 'fighter', race: S.RACES[m.race] ? m.race : '', ok: false }); }
    else if (m.op === 'unqueue') { laneQ.delete(cl); if (laneFound) laneFound.list = laneFound.list.filter(q => q !== cl); }
    else if (m.op === 'accept') { const q = laneQ.get(cl); if (q && laneFound && laneFound.list.includes(cl)) { q.ok = true; if (laneFound.list.every(o => (laneQ.get(o) || {}).ok)) laneFound.until = W.clock; } }
    else if (m.op === 'recall') { mobaRecall(cl, !!m.via); return; }
    else if (m.op === 'leave') { if (cl.match) { mobaLeave(cl, 'You left the match. You are back where you were.'); mobaBots(); } }
    laneState(cl); stepLaneQ();
  }
  function stepLaneQ() {
    for (const cl of [...laneQ.keys()]) if (!clients.has(cl) || cl.match) laneQ.delete(cl);
    if (!laneFound) { if (!laneQ.size || (Match && Match.over)) return; const room = 6 - (Match ? Match.players.size : 0); if (room <= 0) return; laneFound = { until: W.clock + 20, list: [...laneQ.keys()].slice(0, room) }; for (const cl of laneFound.list) laneState(cl); return; }
    laneFound.list = laneFound.list.filter(cl => laneQ.has(cl)); if (laneFound.list.length && W.clock < laneFound.until) return;
    const F = laneFound; laneFound = null;
    for (const cl of F.list) { const q = laneQ.get(cl); laneQ.delete(cl); if (!q.ok) { send(cl, { t: 'msg', text: 'You did not answer in time and are out of the queue.', cls: 'info' }); laneState(cl); continue; } const why = mobaJoin(cl, '', q.cls, q.race); if (why) send(cl, { t: 'msg', text: why, cls: 'info' }); laneState(cl); }
    mobaBots();
  }
  /* recall: stand still for six seconds, unhurt, and you are back in your castle yard. And the yard is a fountain: its own side mends fast there. */
  function mobaRecall(cl, via) { const c = W.chars.get(cl.charId); if (!cl.match || !Match || !c || !c.alive || c.state !== 'active') return; if (c.recall) { c.recall = null; return send(cl, { t: 'lane', recall: 0 }); }
    let secs = 6, to = null, what = '';
    if (via) {   // at one of your own towers: five seconds, and you are in your castle. At your own keep: five seconds, and you stand behind your foremost tower.
      const side = cl.match.side, near = Match.towers.concat([Match.core[side]]).map(id => W.structs.get(id)).filter(st => st && st.built && st.moba === side && Math.hypot(st.x - c.x, st.z - c.z) < 5.5).sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[0]; if (!near) return; secs = 5;
      if (near.core) { const fr = Match.towers.map(id => W.structs.get(id)).filter(st => st && st.built && st.moba === side).sort((p, q) => p.tk - q.tk)[0]; if (!fr) return c.msg('You have no tower left standing to go to.', 'info'); const dir = side === 'A' ? -1 : 1; to = { x: fr.x + dir * 3.2, z: 0 }; what = 'tower'; } else what = 'castle'; }
    c.recall = { until: W.clock + secs, x: c.x, z: c.z, hp: c.hp, to }; send(cl, { t: 'lane', recall: secs, what }); ev({ k: 'heal', id: c.id }); }
  function stepRecall() {
    for (const cl of mobaClients()) { const c = W.chars.get(cl.charId), r = c && c.recall; if (!r) continue;
      if (!c.alive || c.state !== 'active' || Math.hypot(c.x - r.x, c.z - r.z) > 0.6 || c.hp < r.hp - 0.5 || c.c.st !== 'idle') { c.recall = null; send(cl, { t: 'lane', recall: 0, broke: 1 }); continue; } r.hp = Math.max(r.hp, c.hp);
      if (W.clock >= r.until) { c.recall = null; const sp = r.to || mobaSpot(cl.match.side); c.x = sp.x; c.z = sp.z; c.y = c.gy = S.terrainH(sp.x, sp.z); c.vx = c.vz = 0; ev({ k: 'tp', id: c.id }); ev({ k: 'heal', id: c.id }); send(cl, { t: 'lane', recall: 0, done: 1 }); } }
  }
  /* the towers shoot by themselves: every second or so a bolt at the nearest enemy within reach, soldiers and bots before players */
  function stepTurrets(dt) {
    const M = Match; if (!M || M.over) return; const mins = (W.clock - M.t0) / 60;
    for (const T of M.turrets) { const st = W.structs.get(T.st); if (!st || !st.built) continue; T.cd -= dt; if (T.cd > 0) continue; T.cd = 0.25;
      let best = null, bs = 1e9; for (const t of charsNear(st.x, st.z, 24)) { if (!t.alive || t.state === 'dead' || !t.side || t.side === 'N' || t.side === T.g.side || hidden(t) || Math.abs(t.z) > 10.3) continue; const d = Math.hypot(t.x - st.x, t.z - st.z); if (d > 24) continue; const sc = d + (t.kind === 'player' ? 100 : 0); if (sc < bs) { bs = sc; best = t; } }
      if (!best) continue; const g = T.g; g.yaw = g.faceYaw = Math.atan2(best.x - g.x, best.z - g.z); g.aimX = best.x; g.aimZ = best.z; g.aimY = best.y + 1.0; g.aimId = best.id;
      fireProj(g, 'bolt', 52, 24 * (1 + 0.03 * mins), 0.008); T.cd = 1.5; ev({ k: 'tshot', i: T.i, x: r2(best.x), z: r2(best.z) }); }
  }
  /* barrels stand about the field: break one open (a blow or a shot) for what is in it. A new one is rolled out a minute and a half later. */
  function mobaBarrel(st, by) {
    const M = Match, cl = by && by.kind === 'player' && by.client; if (!M || !cl || !cl.match) return; const B = M.barrels.find(b => b.id === st.id); if (!B) return;
    W.structs.delete(st.id); gridRemovePt(st); ev({ k: 'sgone', id: st.id }); ev({ k: 'thud', x: r2(st.x), z: r2(st.z) }); B.id = 0; B.at = W.clock + 90;
    const r = Math.random(), bow = by.w && by.w.ranged === 'xbow' ? 'bolt_feather' : 'arrow_feather';
    if (r < 0.35) { const g = randi(15, 35); mobaGain(cl, g, 0); by.msg(`The barrel held ${g} gold.`, 'good', 'brl'); }
    else if (r < 0.6) { const n = randi(1, 2); giveOrDrop(by, 'bandage', n); by.msg(`The barrel held ${n} bandage${n > 1 ? 's' : ''}.`, 'good', 'brl'); }
    else if (r < 0.8) { giveOrDrop(by, 'bread', 1); by.msg('The barrel held a loaf of bread.', 'good', 'brl'); }
    else { giveOrDrop(by, bow, 12); by.msg(`The barrel held twelve ${bow === 'bolt_feather' ? 'bolts' : 'arrows'}.`, 'good', 'brl'); }
    by.youDirty = true;
  }
  function stepBarrels() { const M = Match; for (const B of M.barrels) { if (B.id || W.clock < B.at) continue; const st = addStruct({ type: 'stick_barrel', x: B.x, z: B.z, built: true, owner: '', y: S.terrainH(B.x, B.z) }); st.moba = 'N'; st.barrel = true; B.id = st.id; M.structs.push(st.id); ev({ k: 'struct', s: structOut(st) }); } }
  function mobaEnd() {
    const M = Match; if (!M) return; const mins = (W.clock - M.t0) / 60;
    for (const cl of mobaClients()) { const m = cl.match, win = !!M.winner && m.side === M.winner, res = { t: 'lane', result: 1, win: win ? 1 : 0, drawn: M.winner ? 0 : 1, k: m.kills, d: m.deaths, lvl: m.prog.lvl, mins: Math.round(mins), gold: 0, xp: 0 };
      const nc = mobaLeave(cl, M.winner ? `${mobaName(M.winner)} won the match. You are back where you were.` : 'The match is over. You are back where you were.');
      if (M.winner && mins >= 3 && nc && nc.prog) { res.gold = win ? 12 : 5; res.xp = Math.round(XPL.need(nc.prog.lvl) * (win ? 0.15 : 0.06)); giveOrDrop(nc, 'gold_coin', res.gold); gainXp(nc, res.xp, 'lane'); nc.msg(`For the match: ${res.gold} gold and ${res.xp} experience.`, 'good'); }   // something real to take home
      send(cl, res); laneState(cl); }
    for (const id of M.chars.concat(M.mobs)) { const c = W.chars.get(id); if (c) removeChar(c); } for (const id of M.structs) { const st = W.structs.get(id); if (st) { W.structs.delete(id); gridRemovePt(st); ev({ k: 'sgone', id }); } }
    for (const id of M.trees) { const t = W.trees.get(id); if (t) removeTree(t); } for (const id of M.rocks) { const r = W.rocks.get(id); if (r) { W.rocks.delete(id); gridRemovePt(r); ev({ k: 'rock', id, gone: 1 }); } } for (const b of M.boxes) gridRemove(b); for (const it of [...W.items.values()]) if (S.inMoba(it.x, it.z)) removeItem(it);
    Match = null;
  }
  function stepMoba() {
    const M = Match; if (!M) return; const here = new Set(mobaClients().map(cl => cl.name)); for (const nm of [...M.players.keys()]) if (!here.has(nm)) M.players.delete(nm);
    for (const id of M.towers) { const st = W.structs.get(id); if (st && !st.built && !st.fell) { st.fell = true; for (const aid of M.arch[id] || []) { const a = W.chars.get(aid); if (a && a.alive) die(a, null, 0, 0, 0); } mobaSay(`${mobaName(st.moba)} has lost ${st.tk === 1 ? 'its outer' : 'its inner'} tower!`, 'bad'); for (const cl of mobaClients()) if (cl.match.side !== st.moba) mobaGain(cl, 120, 90); } }
    M.mobs = M.mobs.filter(id => { const m = W.chars.get(id); if (m && !m.alive && W.clock - (m.deadAt || (m.deadAt = W.clock)) > 12) { removeChar(m); return false; } return !!m; });
    stepBots();
    if (!M.over && W.clock >= M.waveAt && M.players.size) { M.waveAt = W.clock + 30; mobaWave('A'); mobaWave('B'); }
    for (const cl of mobaClients()) { const c = W.chars.get(cl.charId), C = MB.castle[cl.match.side]; if (c && c.alive && Math.abs(c.z) < 10.5 && Math.abs(c.x - C.x) < MB.gateD && c.hp < c.maxHp) { c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.14); c.sta = STA.max; if (c.mana != null) c.mana = Math.max(c.mana, c.maxMana || c.mana); c.youDirty = true; } }   // the castle yard mends its own
    mobaTowerHp(); stepCamps(); stepBarrels(); M.chars = M.chars.filter(id => { const a = W.chars.get(id); if (a && a.camp && !a.alive && W.clock - (a.deadAt || (a.deadAt = W.clock)) > 12) { removeChar(a); return false; } return !!a; });
    for (const id of M.chars) { const a = W.chars.get(id); if (a && a.laneShop) { a.hp = a.maxHp; continue; } if (a && a.alive && a.perch) { a.y = a.gy = a.perch; a.vy = 0; } }
    if (!M.over) for (const side of ['A', 'B']) { const core = W.structs.get(M.core[side]); if (!core || !core.built) { M.over = W.clock; M.winner = side === 'A' ? 'B' : 'A'; mobaSay(`The keep of ${mobaName(side)} has fallen. ${mobaName(M.winner)} wins!`, 'good'); break; } }
    if (M.over && W.clock - M.over > 12) return mobaEnd();
    if (!M.over && !M.players.size && W.clock - M.t0 > 30) mobaEnd();
  }
  /* ---------------- pets: orders, stance, barding and bags ---------------- */
  /* a ridden animal gallops on its own stamina: about fifteen seconds flat out, then it is winded and walks until it has half its wind back */
  function mountRun(h, r, dt) { if (h.sta == null) h.sta = 100; if (h.exh && h.sta >= 50) { h.exh = false; r.youDirty = true; } const run = !!r.inp.run && !h.exh; if (run && h.ride && h.ride.spd > HORSE.walk + 0.4) { h.sta = Math.max(0, h.sta - 6.5 * dt); h.staDelay = 1.5; if (h.sta <= 0) { h.exh = true; r.youDirty = true; r.msg(`Your ${SPECIES[h.sp].name.toLowerCase()} is winded. Let it catch its breath.`, 'info', 'winded'); } } return run; }
  /* twice a second each player is told how their pets nearby are doing: health and stamina, for the bars on screen */
  function petHud() { const by = new Map(); for (const a of W.chars.values()) if (a.sp && a.owner && a.alive && !SPECIES[a.sp].boat) { let L = by.get(a.owner); if (!L) by.set(a.owner, L = []); L.push(a); }
    for (const cl of clients) { const c = W.chars.get(cl.charId); if (!c) continue; const L = (by.get(c.name) || []).filter(a => Math.hypot(a.x - c.x, a.z - c.z) < 80); if (!L.length && !cl.hadPets) continue; cl.hadPets = L.length > 0;
      send(cl, { t: 'pets', L: L.slice(0, 8).map(a => [a.id, petName(a), Math.max(0, Math.round(a.hp)), Math.round(a.maxHp), Math.round(a.sta == null ? 100 : a.sta), c.mount === a.id ? 1 : 0]) }); } }
  function petOf(a) { return a.pet || (a.pet = { stance: 'def', armor: null, bags: null, inv: {} }); }
  const petName = a => a.petName || SPECIES[a.sp].name;
  const petStore = a => ({ name: 'pack', store: { stacks: a.pet && a.pet.bags ? S.petBagSlots(a.sp) : 0 } });
  function petOut(a, open) { const P = petOf(a), SP = SPECIES[a.sp]; return { t: 'pet', open: open ? 1 : undefined, id: a.id, sp: a.sp, name: petName(a), hp: Math.round(a.hp), mhp: Math.round(a.maxHp), stance: P.stance, follow: a.ai && a.ai.follow ? 1 : 0, armor: P.armor, bags: P.bags, inv: P.inv, slots: P.bags ? S.petBagSlots(a.sp) : 0, fights: SP.predator ? 1 : 0, mount: SP.mount ? 1 : 0 }; }
  const myPets = (c, r) => [...W.chars.values()].filter(a => a.sp && a.alive && a.owner === c.name && !SPECIES[a.sp].boat && Math.hypot(a.x - c.x, a.z - c.z) < r);
  function petAttack(c, a, t) { const SP = SPECIES[a.sp]; if (!SP.predator || !grown(a) || a.rider || !a.ai) return false; a.ai.target = t; a.ai.mode = 'hunt'; a.ai.t = 30; a.ai.order = W.clock + 30; return true; }
  function petOp(c, m) {
    if (!c || !c.alive) return;
    if (m.op === 'cmd') {   // an order to every pet of yours in earshot: stay, follow, attack, or a stance
      const L = myPets(c, 45); if (!L.length) return c.msg('You have no pet close enough to hear you.', 'info', 'pet');
      if (m.cmd === 'stay' || m.cmd === 'follow') { for (const a of L) { a.ai.follow = m.cmd === 'follow'; if (m.cmd === 'stay') { a.ai.target = null; a.ai.mode = 'idle'; a.ai.order = 0; } } c.msg(m.cmd === 'follow' ? (L.length > 1 ? 'Your pets follow you.' : `Your ${petName(L[0]).toLowerCase()} follows you.`) : (L.length > 1 ? 'Your pets stay here.' : `Your ${petName(L[0]).toLowerCase()} stays here.`), 'info', 'pet'); }
      else if (m.cmd === 'agg' || m.cmd === 'def' || m.cmd === 'pas') { for (const a of L) petOf(a).stance = m.cmd; c.msg(`Your pet${L.length > 1 ? 's are' : ' is'} now ${m.cmd === 'agg' ? 'aggressive: it goes for bandits, the dead and wild predators that come near' : m.cmd === 'def' ? 'defensive: it fights what attacks you' : 'passive: it will not fight'}.`, 'info', 'pet'); }
      else if (m.cmd === 'attack') { let t = W.chars.get(m.tid || c.aimId); if (!t || !t.alive || t === c) { t = null; let bd = 4; for (const o of charsNear(c.aimX != null ? c.aimX : c.x, c.aimZ != null ? c.aimZ : c.z, 4)) { if (!o.alive || o === c || o.owner === c.name || (o.sp && SPECIES[o.sp].boat)) continue; const d = Math.hypot(o.x - c.aimX, o.z - c.aimZ); if (d < bd) { bd = d; t = o; } } }
        if (!t || t.owner === c.name || Math.hypot(t.x - c.x, t.z - c.z) > 40) return c.msg('Point at what your pet should attack.', 'info', 'pet'); if (t.kind === 'player' && S.inTown(t.x, t.z, 4)) return c.msg('Not inside the town.', 'info', 'pet');
        let n = 0; for (const a of L) if (petAttack(c, a, t)) n++; if (!n) return c.msg('None of your pets here will fight (only wolves and lions do, and not while ridden).', 'info', 'pet'); ev({ k: 'acry', id: L[0].id }); c.msg(`Your pet${n > 1 ? 's go' : ' goes'} for ${t.name || (t.sp ? 'the ' + SPECIES[t.sp].name.toLowerCase() : 'it')}.`, 'info', 'pet'); }
      for (const a of L) if (c.client && c.petOpen === a.id) send(c.client, petOut(a)); return; }
    let a = W.chars.get(m.id); if (m.op === 'open' && !a) a = myPets(c, 45).sort((p, q) => Math.hypot(p.x - c.x, p.z - c.z) - Math.hypot(q.x - c.x, q.z - c.z))[0];
    if (!a || !a.sp || !a.alive || a.owner !== c.name || SPECIES[a.sp].boat) return m.op === 'open' ? c.msg('You have no pet nearby. Tame an animal by feeding it.', 'info', 'pet') : undefined;
    const P = petOf(a), nm = petName(a).toLowerCase(), near = Math.hypot(a.x - c.x, a.z - c.z) < 4.5, upd = look => { if (look) lookChanged(a); c.youDirty = true; send(c.client, petOut(a)); };
    if (m.op === 'open') { c.petOpen = a.id; return send(c.client, petOut(a, 1)); }
    if (m.op === 'close') { c.petOpen = 0; return; }
    if (m.op === 'stance') { if (['agg', 'def', 'pas'].includes(m.v)) P.stance = m.v; return upd(); }
    if (m.op === 'follow') { a.ai.follow = !!m.v; if (!m.v) { a.ai.target = null; a.ai.mode = 'idle'; a.ai.order = 0; } return upd(); }
    if (!near) return c.msg(`Get closer to your ${nm}.`, 'info', 'pet');
    if (m.op === 'gear') {   // put barding or bags on
      const G = S.PET_GEAR[m.item]; if (!G || invCount(c, m.item) < 1) return; if (P[G.slot]) { if (invAdd(c, P[G.slot], 1)) return c.msg('Your bags are full.', 'info', 'full'); }
      invTake(c, m.item, 1); P[G.slot] = m.item; ev({ k: 'acry', id: a.id }); return upd(true); }
    if (m.op === 'ungear') {
      const slot = m.slot === 'bags' ? 'bags' : 'armor'; if (!P[slot]) return; if (slot === 'bags' && Object.keys(P.inv).length) return c.msg('Empty the bags first.', 'info', 'pet'); if (invAdd(c, P[slot], 1)) return c.msg('Your bags are full.', 'info', 'full'); P[slot] = null; return upd(true); }
    if (m.op === 'put') {
      const id = m.item; if (!ITEMS[id] || !P.bags) return; const B = petStore(a), room = S.storeRoom(B, P.inv, id); if (room <= 0) return c.msg('The bags are full.', 'info', 'full');
      const n = Math.min(room, invCount(c, id), m.n === 1 ? 1 : m.n === -1 ? 1e9 : (ITEMS[id].stack || 1)); if (n <= 0) return c.msg('That cannot go in the bags (enchanted things and full packs stay with you).', 'info', 'pet'); invTake(c, id, n); P.inv[id] = (P.inv[id] || 0) + n; return upd(); }
    if (m.op === 'take') {
      const id = m.item, have = P.inv[id] || 0; if (!have) return; const want = Math.min(have, m.n === 1 ? 1 : m.n === -1 ? have : (ITEMS[id] ? ITEMS[id].stack || 1 : 1)), left = invAdd(c, id, want), n = want - left; if (!n) return c.msg('Your bags are full.', 'info', 'full'); P.inv[id] = have - n; if (!P.inv[id]) delete P.inv[id]; return upd(); }
  }
  /* a pet that dies leaves what it wore and carried in a bag where it fell */
  function petDrop(a) { const P = a.pet; if (!P) return; const L = []; if (P.armor) L.push({ id: P.armor, n: 1 }); if (P.bags) L.push({ id: P.bags, n: 1 }); for (const k in P.inv) { let n = P.inv[k]; const mx = (ITEMS[k] && ITEMS[k].stack) || 1; while (n > 0) { L.push({ id: k, n: Math.min(n, mx) }); n -= mx; } } P.armor = P.bags = null; P.inv = {}; if (L.length) lootBag(a.x, a.z, L, `${a.owner ? a.owner + "'s " : ''}${petName(a).toLowerCase()}`); }
  /* ---------------- the Marshal of Hearthwick: one guard above the rest. He steps through the air to whoever breaks the peace, binds them where they stand,
     and brings his hammer down so that everyone near him goes over. He sees the unseen, keeps his feet, and comes back a minute after he falls. ---------------- */
  function marshalArm(c) {
    c.marshal = true; c.name = 'Marshal of Hearthwick'; c.maxHp = c.hp = 1400; c.dmgMul = 1.7; c.spd = Math.max(c.spd || 1, 1.2); c.rad = 0.6;
    c.equip = Object.assign({}, c.equip, { main: 'warhammer', off: null, chest: 'plate', head: 'helm_iron', legs: 'greaves', feet: 'sabatons', hands: 'gauntlets', back: 'cape_blue' });
    if (c.ai) { c.ai.skill = 0.95; c.ai.windup = 0.42; c.ai.aggr = 1.6; } c.M = { blink: 0, slam: 0, bind: 0, look: 0 }; recalc(c); lookChanged(c);
  }
  function stepMarshal(dt) {
    const r = (W.roles || []).find(q => q.role === 'marshal'), c = r && r.id && W.chars.get(r.id); if (!c || !c.alive || !c.ai) return; const M = c.M || (c.M = { blink: 0, slam: 0, bind: 0, look: 0 }), ai = c.ai;
    if (c.state === 'kd' || c.state === 'down') { c.state = 'active'; c.stateT = 0; ev({ k: 'up', t: c.id }); }   // he does not stay down
    if (c.frozenT > 0) c.frozenT = 0; if (c.burnT > 1) c.burnT = 1;
    if (!ai.target || !ai.target.alive) { if (c.hp < c.maxHp) c.hp = Math.min(c.maxHp, c.hp + 40 * dt);   // out of a fight he mends fast
      if (W.clock >= M.look) { M.look = W.clock + 1;   // he walks his round like the rest of the watch. A guard of the town with a quarry he would take himself calls him to it.
        let t = null; for (const g of W.chars.values()) { if (g === c || g.team !== 'law' || !g.alive || !g.ai || g.fort) continue; const q = g.ai.target; if (!q || !q.alive || q === c || !hostileTo(ai, q) || Math.hypot(q.x - S.TC.x, q.z - S.TC.z) > S.TOWN_HALF + 45) continue; t = q; break; }
        if (t) ai.target = t; else if (Math.hypot(c.x - S.TC.x, c.z - S.TC.z) > S.TOWN_HALF + 30 && W.clock >= M.blink && ai.route && ai.route.length) { const q = spawnPoint(ai.route[0][0], ai.route[0][1], 0.3, 1.8); if (q) { ev({ k: 'abil', id: c.id, a: 'blinkout', x: r2(c.x), z: r2(c.z) }); c.x = q.x; c.z = q.z; c.y = c.gy = S.terrainH(q.x, q.z); ev({ k: 'tp', id: c.id }); M.blink = W.clock + 6; } } }   // far outside the walls with nothing to do: he steps home
      return; }
    const t = ai.target, d = Math.hypot(t.x - c.x, t.z - c.z); if (Math.hypot(t.x - S.TC.x, t.z - S.TC.z) > S.TOWN_HALF + 70 || t.x > S.DUN.x) { ai.target = null; return; }   // he does not hunt far beyond the walls
    if (d > 3.2 && W.clock >= M.blink && c.c.st === 'idle') {   // the step: out of the air behind his quarry
      let q = null; for (const back of [1.3, 1.8, -1.4]) { const x = t.x - Math.sin(t.yaw) * back, z = t.z - Math.cos(t.yaw) * back; if (freeAt(x, z) !== null) { q = { x, z }; break; } } if (!q) q = spawnPoint(t.x, t.z, 1, 2.2);
      if (q) { ev({ k: 'abil', id: c.id, a: 'blinkout', x: r2(c.x), z: r2(c.z) }); c.x = q.x; c.z = q.z; c.y = c.gy = S.terrainH(q.x, q.z); c.vx = c.vz = 0; c.yaw = c.faceYaw = Math.atan2(t.x - c.x, t.z - c.z); ev({ k: 'tp', id: c.id }); M.blink = W.clock + 5;
        if (W.clock >= M.bind && t.state === 'active') { M.bind = W.clock + 9; M.slam = Math.max(M.slam, W.clock + 2.4); t.frozenT = Math.max(t.frozenT || 0, 1.8); t.c.st = 'idle'; t.drawing = false; t.wantCast = false; ev({ k: 'freeze', t: t.id, on: 1 }); if (t.msg) t.msg('The Marshal steps out of the air behind you. His ward holds you where you stand!', 'bad', 'marshal'); } } }
    if (W.clock >= M.slam) { const near = charsNear(c.x, c.z, 4.2).filter(p => p !== c && p.alive && !p.sp && p.team !== 'law' && p.team !== 'civ' && (p === t || hostileTo(ai, p))); if (near.length) {   // the hammer: everyone near him who is his to deal with goes over
        M.slam = W.clock + 8; ev({ k: 'abil', id: c.id, a: 'slam', x: r2(c.x), z: r2(c.z), r: 4.2 }); ev({ k: 'thud', x: r2(c.x), z: r2(c.z), big: 1 });
        for (const p of near) { const dx = p.x - c.x, dz = p.z - c.z, l = Math.hypot(dx, dz) || 1; hurt(p, c, { src: 'melee', dmg: 26, kind: 'blunt', dism: 0, knock: 6, dx: dx / l, dz: dz / l, seg: 'torso' }); if (p.alive) knockDown(p, dx / l, dz / l, 7); } } }
  }
  /* a death totem stands where a player died and holds the experience they lost there. Touching it wins that back. Dying again before then brings the old
     totem down, and what it held is gone for good; the new death raises its own. */
  function deathTotem(t, lost) {
    for (const st of [...W.structs.values()]) if (st.type === 'death_totem' && st.owner === t.name) { W.structs.delete(st.id); gridRemovePt(st); ev({ k: 'sgone', id: st.id }); if (st.xp > 0 && t.client) setTimeout(() => t.msg && t.msg(`Your old death totem has fallen. The ${st.xp} experience it held is lost for good.`, 'bad'), 1500); }
    if (!(lost > 0)) return; let x = t.x, z = t.z; if (x > S.DUN.x || t.deck || S.waterDepth(x, z) > 0.3) { const p = spawnPoint(S.TC.x, S.TC.z, S.TOWN_HALF + 4, S.TOWN_HALF + 10) || { x: S.TC.x, z: S.TC.z }; x = p.x; z = p.z; }   // a death in a dungeon, aboard or in deep water: the totem rises outside the town
    const st = addStruct({ type: 'death_totem', x: r2(x), z: r2(z), rot: rand(0, 6.28), built: true, owner: t.name, y: S.terrainH(x, z) }); st.xp = lost; ev({ k: 'struct', s: structOut(st) });
    if (t.client) setTimeout(() => t.client && send(t.client, { t: 'msg', text: `A death totem stands where you fell${x !== t.x ? ' (it has risen outside Hearthwick)' : ''}, holding the ${lost} experience you lost. Touch it to win that back. Die again first and it is gone.`, cls: 'info' }), 2500);
  }
  function stepTotems() {
    for (const st of W.structs.values()) { if (st.type !== 'death_totem') continue; if (!st.born) st.born = W.clock; if (!(st.xp > 0) || W.clock - st.born > 86400) { W.structs.delete(st.id); gridRemovePt(st); ev({ k: 'sgone', id: st.id }); return; } const c = settlerOnline(st.owner); if (!c || !c.alive || c.moba || Math.hypot(c.x - st.x, c.z - st.z) > 2.3) continue;
      const p = c.prog, n = st.xp || 0; W.structs.delete(st.id); gridRemovePt(st); ev({ k: 'sgone', id: st.id }); if (n > 0 && p) { p.xp += n; let up = 0; while (p.lvl < XPL.max && p.xp >= XPL.need(p.lvl)) { p.xp -= XPL.need(p.lvl); p.lvl++; p.pts++; p.draws++; up++; } if (up) { ev({ k: 'lvlup', id: c.id, lvl: p.lvl }); c.hp = c.maxHp; } sendProg(c); c.msg(`You touch your death totem and win back ${n} experience.`, 'good'); ev({ k: 'heal', id: c.id }); } return; }
  }
  function stashProfile(cl) { if (cl.match) return; const c = cl.joined && W.chars.get(cl.charId); if (c && c.alive && c.client) W.profiles[cl.name] = { inv: c.inv, equip: c.equip, eqx: c.eqx, carry: c.carry, x: c.x, z: c.z, deck: deckSave(c), hp: Math.min(c.hp, c.maxHp - (c.ringHp || 0)), fed: c.fed, blood: c.blood || undefined }; }
  function send(cl, obj) { if (cl.ws.readyState === 1) cl.ws.send(JSON.stringify(obj)); }
  function broadcastMsg(text, cls) { for (const cl of clients) send(cl, { t: 'msg', text, cls }); }
  function nearbyMsg(x, z, r, text, cls) { for (const cl of clients) { const c = W.chars.get(cl.charId); if (c && Math.hypot(c.x - x, c.z - z) < r) send(cl, { t: 'msg', text, cls }); } }
  /* ---------------- accounts: up to 5 characters each ---------------- */
  const CHAR_SLOTS = 5;
  function acctChars(acct) { W.accounts = W.accounts || {}; const L = (W.accounts[acct] || []).filter(n => W.progress && W.progress[n]); W.accounts[acct] = L; return L; }
  const ownerOf = name => { for (const a in W.accounts || {}) if (W.accounts[a].some(n => n.toLowerCase() === name.toLowerCase())) return a; return null; };
  const onlineAs = name => [...clients].some(o => o.joined && o.name && o.name.toLowerCase() === name.toLowerCase());
  function sendChars(cl, err) {
    const list = acctChars(cl.acct).map(n => { const p = W.progress[n]; return { name: n, race: p.race || 'human', lvl: p.lvl, cls: p.cls, app: p.app || null, online: onlineAs(n) }; });
    send(cl, { t: 'chars', list, max: CHAR_SLOTS, err: err || null });
  }
  function charOp(cl, m) {
    const mine = acctChars(cl.acct), name = String(m.name || '');
    const own = mine.find(n => n === name);
    if (m.t === 'create') {
      const nm = name.replace(/[^\w \-']/g, '').trim().slice(0, 16); if (nm.length < 2) return sendChars(cl, 'Names need at least 2 letters.');
      if (mine.length >= CHAR_SLOTS) return sendChars(cl, `All ${CHAR_SLOTS} slots are full. Delete a character first.`);
      const o = ownerOf(nm); if (o && o !== cl.acct) return sendChars(cl, `Someone already has a character called ${nm}.`);
      if (mine.some(n => n.toLowerCase() === nm.toLowerCase())) return sendChars(cl, `You already have ${nm}.`);
      const legacy = W.progress && W.progress[nm]; const p = progOf(nm);
      if (S.CITY_MODE) m.race = 'human';   // everyone in the city is human
      if (S.CITY_MODE) { const o = m.outfit && typeof m.outfit === 'object' ? m.outfit : {}; p.outfit = {}; for (const sl of ['chest', 'legs', 'feet', 'head']) { const id = String(o[sl] || ''); if (S.ITEMS[id] && S.ITEMS[id].modern && S.ITEMS[id].slot === sl) p.outfit[sl] = id; } }
      if (!legacy || !p.race) { p.race = S.RACES[m.race] ? m.race : 'human'; const R = S.RACES[p.race]; for (const a in S.ATTRS) p.attrs[a] = S.BASE_ATTR + (p.attrs[a] - S.BASE_ATTR) + R.attrs[a] - S.BASE_ATTR; }
      p.app = Object.assign(sanitizeApp(m.app), { race: p.race }); p.born = p.born || Date.now(); if (!p.cls && S.CLASSES[m.cls]) { p.cls = m.cls; progOf(nm); }
      W.accounts[cl.acct] = mine.concat(nm); log(`${nm} (${p.race}) created`); return sendChars(cl);
    }
    if (!own) return sendChars(cl, 'That character is not yours.');
    const p = W.progress[own];
    if (m.t === 'delchar') { W.accounts[cl.acct] = mine.filter(n => n !== own); delete W.progress[own]; delete W.profiles[own]; delete W.beds[own]; for (const it of W.items.values()) if (it.type === 'bag' && it.ownerName === own) it.owner = ''; log(`${own} deleted`); return sendChars(cl); }
    if (m.t === 'play') {
      if (onlineAs(own)) return sendChars(cl, `${own} is already in the world.`);
      if ([...clients].filter(o => o.joined).length >= MAX_PLAYERS) return sendChars(cl, 'Server is full.');
      cl.name = own; cl.app = Object.assign(sanitizeApp(p.app), { race: p.race }); cl.race = p.race; cl.outfit = p.outfit || null; cl.joined = true; cl.chunks = null; welcome(cl); spawnPlayer(cl); chunkSync(cl, true);
      broadcastMsg(`${own} joined`, 'info'); log(`${own} joined (${clients.size} connected)`);
    }
  }
  /* leave the world (or the body) and go back to the character list */
  function toSelect(cl) {
    const c = W.chars.get(cl.charId);
    if (c && c.alive) { W.profiles[cl.name] = { inv: c.inv, equip: c.equip, eqx: c.eqx, carry: c.carry, x: c.x, z: c.z, deck: deckSave(c), hp: Math.min(c.hp, c.maxHp - (c.ringHp || 0)), fed: c.fed, blood: c.blood || undefined }; saveCompanions(cl.name); removeChar(c); }
    else if (c) { c.client = null; c.kind = 'corpse'; }
    broadcastMsg(`${cl.name} left`, 'info'); socialLeft(cl.name); cl.joined = false; cl.charId = 0; cl.name = null; sendChars(cl);
  }
  /* ---------------- levels: XP, attribute points, class and card drafts ---------------- */
  const XPL = S.XPL;
  function progOf(name) { W.progress = W.progress || {}; const p = W.progress[name] || (W.progress[name] = { lvl: 1, xp: 0, pts: 0, attrs: {}, cls: null, cards: [], draws: 0, hand: null }); for (const a in S.ATTRS) if (p.attrs[a] == null) p.attrs[a] = S.BASE_ATTR;
    // the galaxy arrived after these characters: a class they already had becomes their first class star, with its signature skill on Z, both free
    if (!p.stars) { p.stars = []; p.sfree = 0; p.slots = [null, null, null]; if (p.cls && S.GALAXY.stars[p.cls + ':0']) { p.stars.push(p.cls + ':0', p.cls + ':1'); p.sfree = 2; p.slots[0] = S.GALAXY.stars[p.cls + ':1'].skill; } }
    if (!p.slots) p.slots = [null, null, null];
    // the class chosen when the character was made is its first class star, free; Z stays empty until a skill star is taken
    if (p.cls && S.GALAXY.stars[p.cls + ':0'] && !p.stars.some(id => S.GALAXY.stars[id] && S.GALAXY.stars[id].kind === 'class')) { p.stars.unshift(p.cls + ':0'); p.sfree = (p.sfree || 0) + 1; }
    return p; }
  /* the galaxy: take a star, or put one of your skills in a slot */
  function starOp(c, m) {
    const p = c.prog;
    if (m.op === 'star') {
      const why = S.starBlock(p, String(m.id)); if (why) { c.msg(why, 'info', 'star'); return sendProg(c); } const st = S.GALAXY.stars[m.id], before = S.starState(p);
      p.stars.push(st.id); if (st.kind === 'class' && before.classes === 0) { p.sfree = (p.sfree || 0) + 1; if (!p.cls) p.cls = st.cls; }
      if (st.kind === 'skill') { const n = S.starState(p).slots; for (let i = 0; i < n; i++) if (!p.slots[i]) { p.slots[i] = st.skill; break; } }
      c.msg(st.kind === 'class' ? (before.classes ? `The ${st.name} arm is open to you.` : `You are a ${st.name}. Take the stars along its arm with the points you earn as you level.`) : st.kind === 'skill' ? `New skill: ${st.name}. ${S.ABIL[st.skill].desc}` : st.kind === 'slot' ? `${st.name}: a new skill slot (${st.slot === 1 ? 'Y' : 'U'}).` : `${st.name}: ${st.desc}.`, 'good', 'star');
      recalc(c); c.youDirty = true; return sendProg(c);
    }
    if (m.op === 'slot') {
      const i = m.i | 0, st = S.starState(p); if (i < 0 || i >= st.slots) return; const sk = m.skill ? String(m.skill) : null; if (sk && !st.skills.has(sk)) return;
      for (let k = 0; k < p.slots.length; k++) if (sk && p.slots[k] === sk) p.slots[k] = null; p.slots[i] = sk; c.youDirty = true; return sendProg(c);
    }
  }
  function recalc(c) {
    if (!c.prog) return; const m = S.calcMods(c.prog, extraMods(c)); c.mods = m; const hp = Math.round(m.hp || 0), was = c.modHp || 0;
    if (hp !== was) { c.maxHp = Math.max(20, c.maxHp + hp - was); c.hp = clamp(c.hp + Math.max(0, hp - was), 1, c.maxHp); c.modHp = hp; } c.youDirty = true;
  }
  const healMul = c => Math.max(0.2, 1 + ((c.mods && c.mods.heal) || 0));
  const attrMods = A => { const o = {}; for (const a in A) for (const k in S.ATTRS[a].per) o[k] = (o[k] || 0) + S.ATTRS[a].per[k] * A[a]; return o; };
  function extraMods(c) { const R = S.RACES[c.race], L = []; if (c.moba && c.prog && c.prog.moba) L.push(mobaLevelMods(c.prog.lvl)); if (R) { L.push(R.mods); if (R.night && (c.moba || isNight())) L.push(R.night); } for (const f of c.fx || []) L.push(f.mods); for (const sl in c.eqx || {}) if (c.equip[sl] && c.eqx[sl] && c.eqx[sl].en) L.push(c.eqx[sl].en.mods); if (c.blood) L.push(Object.fromEntries(Object.entries(BLOOD_PER).map(([k, v]) => [k, v * c.blood]))); return L; }
  /* ---------------- abilities: Z = class, X / T = race ---------------- */
  const hidden = c => c.hideUntil > W.clock;
  const seesHidden = c => !!c && (c.team === 'law' || c.night === 'wraith' || c.sp === 'leviathan' || (typeof BossAI !== 'undefined' && c.ai instanceof BossAI) || !!(c.sp && SPECIES[c.sp] && SPECIES[c.sp].boss));   // bosses, the Leviathan, wraiths and town guards see the unseen; nothing else does
  const unseenBy = (c, t) => hidden(t) && !seesHidden(c);
  function unhide(c) { if (hidden(c)) { c.hideUntil = 0; ev({ k: 'abil', id: c.id, a: 'unhide' }); } }
  const fxFlag = (c, f) => !!(c.fx && c.fx.some(q => q.flag === f && q.until > W.clock));
  function addFx(c, id, dur, mods) { c.fx = (c.fx || []).filter(f => f.id !== id); c.fx.push({ id, until: W.clock + dur, mods }); recalc(c); }
  function stepFx(c) {
    if (!c.fx || !c.fx.length) return; const n = c.fx.length; c.fx = c.fx.filter(f => f.until > W.clock);
    if (c.fx.length !== n) { c.youDirty = true; if (c.wolf && !c.fx.some(f => f.id === 'wolf')) setWolf(c, false); recalc(c); }
    if (c.mods && c.mods.regen && c.alive && c.hp < c.maxHp && c.state !== 'dead') { c.hp = Math.min(c.maxHp, c.hp + c.mods.regen * healMul(c) / 30); if (tickN % 15 === 0) c.youDirty = true; }
  }
  function setWolf(c, on) { c.wolf = on; c.app = Object.assign({}, c.app, { wolf: on ? 1 : undefined }); lookChanged(c); if (!on) c.msg('You turn back.', 'info'); }
  function abilOut(c) { if (!c.prog) return null; return S.abilSlots(c.prog).map(id => id ? [id, r2(Math.max(0, ((c.acd || {})[id] || 0) - W.clock))] : null); }
  function frontChar(c, r, cos) { let best = null, bd = 1e9; const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); for (const t of W.chars.values()) { if (t === c || !t.alive || t.state === 'dead' || t.id === c.mount) continue; const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz); if (d > r + (t.rad || 0.3) || d < 0.01 || (dx * fx + dz * fz) / d < cos) continue; if (d < bd) { bd = d; best = t; } } return best; }
  const foe = (c, t) => c.side || t.side ? t !== c && t.alive && t.state !== 'dead' && !!c.side && !!t.side && c.side !== t.side : t !== c && t.alive && t.state !== 'dead' && !(t.kind === 'player' && c.kind === 'player' && ((partyOf(c.name) && partyOf(c.name) === partyOf(t.name)) || guildmates(c.name, t.name))) && t.companion !== c.name && !(t.sp && t.owner === c.name);
  const ally = (c, t) => c.side || t.side ? t === c || (!!c.side && c.side === t.side) : t === c || (t.kind === 'player' && c.kind === 'player' && ((partyOf(c.name) && partyOf(c.name) === partyOf(t.name)) || guildmates(c.name, t.name))) || t.companion === c.name || (t.sp && t.owner === c.name) || (t.companion && partyOf(c.name) && partyOf(c.name).members.has(t.companion));
  function debuff(t, c, dur, weak, slow) { if (weak) { t.weakUntil = W.clock + dur; t.weakK = weak; } if (slow) { t.slowUntil = W.clock + dur; t.slowK = slow; } if (t.alive && t.state === 'active' && (t.c.st === 'windup' || t.c.st === 'idle')) { t.c.st = 'stagger'; t.c.t = 0; t.c.dur = 0.5; } if (t.ai && t.ai.onHit) t.ai.onHit(c); if (t.kind === 'player') t.msg(slow ? 'You are chilled to the bone!' : 'You are blinded and reeling!', 'bad', 'debuff'); }
  const circles = [];
  function stepCircles(dt) { for (let i = circles.length - 1; i >= 0; i--) { const C = circles[i]; if (W.clock > C.until) { circles.splice(i, 1); continue; } for (const t of W.chars.values()) { if (!t.alive || t.state === 'dead' || !ally(C.owner, t) || Math.hypot(t.x - C.x, t.z - C.z) > C.r) continue; if (t.hp < t.maxHp) { t.hp = Math.min(t.maxHp, t.hp + 6 * healMul(t) * (1 + ((C.owner.mods && C.owner.mods.magic) || 0)) * dt); if (tickN % 15 === 0) t.youDirty = true; } } } }
  /* skills from the galaxy, described by data: strike, cone, nova, ring, proj, lightning, dash, tp, hide, heal, circle, buff */
  const EVIL = t => t.zombie || t.race === 'undead' || t.race === 'vampire' || t.wolf || t.team === 'undead';
  function castSkill(c, A, id) {
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), src = A.mana ? 'magic' : A.fx === 'proj' && A.proj !== 'fire' && A.proj !== 'ice' ? 'ranged' : 'melee', mag = 1;
    const aimAt = () => { const ad = Math.atan2(c.aimX - c.x, c.aimZ - c.z); if (Number.isFinite(ad) && Math.hypot(c.aimX - c.x, c.aimZ - c.z) > 0.3) c.yaw = c.faceYaw = ad; };
    const hit = (t, dmg, kd, dx, dz) => { if (!(dmg > 0)) return; const d = Math.hypot(dx, dz) || 1; hurt(t, c, { src, dmg: dmg * (A.evil && EVIL(t) ? A.evil : 1), kind: A.fire ? 'blunt' : (A.kind || 'cut'), dism: 0, knock: kd ? 6 : 3, dx: dx / d, dz: dz / d, seg: 'torso', spell: A.fire ? 'fire' : undefined }); if (t.alive && A.fire) t.burnT = Math.max(t.burnT || 0, 2.5); if (t.alive && kd && !(t.sp && SPECIES[t.sp].boss)) knockDown(t, dx / d, dz / d, 5); };
    const after = () => { if (A.self) addFx(c, id + '_self', A.sdur || 5, A.self); if (A.hide) { c.hideUntil = W.clock + A.hide; for (const o of W.chars.values()) if (o.ai && o.ai.target === c && !seesHidden(o)) o.ai.target = null; } };
    const spend = () => { if (A.mana) { c.mana -= A.mana * (1 - ((c.mods && c.mods.cost) || 0)); c.manaDelay = MANA.delay; } };
    switch (A.fx) {
      case 'strike': { aimAt(); const t = frontChar(c, 2.4, 0.3); if (!t) { c.msg('Nobody in front of you.', 'info', 'abil'); return false; }
        for (let k = 0; k < (A.n || 1); k++) setTimeout(() => { if (!c.alive || !t.alive) return; let dmg = A.dmg; if (A.wdmg) dmg = Math.max(dmg, A.wdmg * ((c.equip.main && WEAPONS[c.equip.main] && !WEAPONS[c.equip.main].ranged ? WEAPONS[c.equip.main].dmg : 0))); if (A.exec && t.hp < t.maxHp * 0.35) dmg *= A.exec; const before = t.hp; hit(t, dmg, A.kd, t.x - c.x, t.z - c.z); if (A.drain) { c.hp = Math.min(c.maxHp, c.hp + Math.max(0, before - t.hp) * A.drain); c.youDirty = true; } if (t.alive && A.stagger && t.state === 'active') { t.c.st = 'stagger'; t.c.t = 0; t.c.dur = 0.7; } ev({ k: 'abil', id: c.id, a: 'sk', fx: 'strike', x: r2(t.x), z: r2(t.z), s: id }); }, k * (A.gap || 0.15) * 1000);
        c.c.st = 'idle'; break; }
      case 'cone': { aimAt(); const f2x = Math.sin(c.yaw), f2z = Math.cos(c.yaw); for (const t of [...W.chars.values()]) { if (!foe(c, t)) continue; const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz); if (d > A.r + (t.rad || 0.3) || d < 0.01 || (dx * f2x + dz * f2z) / d < (A.arc || 0.3)) continue; hit(t, A.dmg, A.kd, dx, dz); if (t.alive && A.stagger && t.state === 'active') { t.c.st = 'stagger'; t.c.t = 0; t.c.dur = 0.8; } }
        ev({ k: 'abil', id: c.id, a: 'sk', fx: 'cone', x: r2(c.x), z: r2(c.z), r: A.r, yaw: r2(c.yaw), fire: A.fire ? 1 : 0, s: id }); break; }
      case 'nova': { for (const t of [...W.chars.values()]) { if (!foe(c, t)) continue; const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz); if (d > A.r || d < 0.01) continue; hit(t, A.dmg, A.kd, dx, dz); if (t.alive && (A.slow || A.weak)) debuff(t, c, A.sdur || A.wdur || 4, A.weak || 0, A.slow || 0); }
        if (A.r >= 3.5) W.fear.push({ x: c.x, z: c.z, r: A.r + 6, t: W.clock }); ev({ k: 'abil', id: c.id, a: 'sk', fx: 'nova', x: r2(c.x), z: r2(c.z), r: A.r, s: id }); break; }
      case 'ring': { let x = c.x, z = c.z; if (!A.self) { aimAt(); const dx = c.aimX - c.x, dz = c.aimZ - c.z, d = Math.hypot(dx, dz), k = d > 18 ? 18 / d : 1; x = c.x + dx * k; z = c.z + dz * k; }
        addRing(c, x, z, A.r, A.t || 0.8, A.dmg, false, !!A.fire, { kd: A.kd, slow: A.slow, weak: A.weak, sdur: A.sdur, src: A.mana ? 'magic' : 'ranged' }); if (A.circle) circles.push({ x, z, r: A.r, until: W.clock + 6, owner: c }); break; }
      case 'proj': { aimAt(); const base = c.yaw, ax = c.aimX, az = c.aimZ, d = Math.max(4, Math.hypot(ax - c.x, az - c.z)), n = A.n || 1;
        for (let k = 0; k < n; k++) { const off = n > 1 ? (k - (n - 1) / 2) * (A.spread || 0.1) : 0; c.aimX = c.x + Math.sin(base + off) * d; c.aimZ = c.z + Math.cos(base + off) * d; fireProj(c, A.proj, A.sp, A.dmg * mag); }
        c.aimX = ax; c.aimZ = az; ev({ k: 'shoot', id: c.id }); break; }
      case 'lightning': aimAt(); lightning(c); break;
      case 'dash': { const sgn = A.back ? -1 : 1; c.dash = { t: 0, dur: A.dur, dx: fx * sgn, dz: fz * sgn, sp: A.sp, hit: A.dmg ? new Set() : undefined, dmg: A.dmg }; c.c.st = 'idle'; ev({ k: 'abil', id: c.id, a: 'charge', dx: r2(fx * sgn), dz: r2(fz * sgn), sp: A.sp, dur: A.dur }); break; }
      case 'tp': { let tx = c.aimX - c.x, tz = c.aimZ - c.z, d = Math.hypot(tx, tz); if (d < 0.5) { tx = fx; tz = fz; d = 1; } tx /= d; tz /= d; d = Math.min(A.range, Math.max(d, 1.5)); let best = null; const wall = wallAlong(c, tx, tz, d); if (wall) d = Math.max(0, wall - 0.5);
        for (let k = d; k >= 0.5; k -= 0.25) { const x = c.x + tx * k, z = c.z + tz * k; if ((x <= S.DUN.x && !S.inWorld(x, z, 2)) || freeAt(x, z) === null || S.waterDepth(x, z) > S.SWIM_DEPTH) continue; best = { x, z }; break; }
        if (!best) { c.msg('Nowhere to step there.', 'info', 'abil'); return false; } ev({ k: 'abil', id: c.id, a: 'blinkout', x: r2(c.x), z: r2(c.z) }); c.x = best.x; c.z = best.z; c.vx = c.vz = 0; c.y = c.gy = S.terrainH(c.x, c.z); ev({ k: 'tp', id: c.id }); break; }
      case 'hide': c.hideUntil = W.clock + A.dur; c.c.st = 'idle'; c.drawing = false; for (const o of W.chars.values()) if (o.ai && o.ai.target === c && !seesHidden(o)) o.ai.target = null; ev({ k: 'abil', id: c.id, a: 'vanish' }); break;
      case 'heal': { for (const t of W.chars.values()) { if (!t.alive || !(t === c || (A.allies && ally(c, t) && Math.hypot(t.x - c.x, t.z - c.z) < A.allies))) continue; t.hp = Math.min(t.maxHp, t.hp + t.maxHp * A.pct * healMul(t)); if (A.cleanse) { t.bleed = 0; t.burnT = 0; t.slowUntil = 0; t.weakUntil = 0; } t.youDirty = true; ev({ k: 'heal', id: t.id, from: c.id }); } break; }
      case 'circle': circles.push({ x: c.x, z: c.z, r: A.r, until: W.clock + A.dur, owner: c }); ev({ k: 'abil', id: c.id, a: 'heal_circle', x: r2(c.x), z: r2(c.z), r: A.r, dur: A.dur }); if (A.mods) for (const t of W.chars.values()) if (t.alive && (t === c || (ally(c, t) && Math.hypot(t.x - c.x, t.z - c.z) < (A.allies || 6)))) addFx(t, id, A.dur, A.mods); break;
      case 'buff': for (const t of W.chars.values()) { if (!t.alive || !(t === c || (A.allies && ally(c, t) && t.prog && Math.hypot(t.x - c.x, t.z - c.z) < A.allies))) continue; addFx(t, id, A.dur, A.mods); } ev({ k: 'abil', id: c.id, a: 'sk', fx: 'buff', x: r2(c.x), z: r2(c.z), r: A.allies || 1, s: id }); break;
      default: return false;
    }
    spend(); after(); return true;
  }
  function useAbility(c, slot) {
    const id = S.abilSlots(c.prog)[slot], A0 = id && S.ABIL[id]; if (!A0 || !c.alive) return; const A = c.prog.moba && slot < 5 ? S.mobaRanked(id, c.prog.moba.rank[id] || 1) : A0;
    if (id === 'wolf' && c.wolf) { c.fx = (c.fx || []).filter(f => f.id !== 'wolf'); setWolf(c, false); recalc(c); return; } // press again to change back
    const left = ((c.acd || {})[id] || 0) - W.clock; if (left > 0) return c.msg(`${A.name} is ready in ${Math.ceil(left)} s.`, 'info', 'abil');
    if (A.night && !c.moba && !isNight()) return c.msg(`${A.name} only works at night.`, 'info', 'abil');
    const free = id === 'resolve'; if (!free && (c.state !== 'active' || c.frozenT > 0 || c.climb)) return;
    if (A.mana && c.mana < A.mana) return c.msg('Not enough mana.', 'info', 'mana');
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw); let ok = true;
    switch (id) {
      case 'second_wind': c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.3 * healMul(c)); c.sta = STA.max; c.bleed = 0; break;
      case 'vanish': c.hideUntil = W.clock + A.dur; c.c.st = 'idle'; c.drawing = false; for (const o of W.chars.values()) if (o.ai && o.ai.target === c && !seesHidden(o)) o.ai.target = null; break;
      case 'blink': { let tx = c.aimX - c.x, tz = c.aimZ - c.z; let d = Math.hypot(tx, tz); if (d < 0.5) { tx = fx; tz = fz; d = 1; } tx /= d; tz /= d; d = Math.min(A.range, Math.max(d, 2));
        let best = null; for (let k = d; k >= 1; k -= 0.5) { const x = c.x + tx * k, z = c.z + tz * k; if ((x <= S.DUN.x && !S.inWorld(x, z, 2)) || freeAt(x, z) === null || S.waterDepth(x, z) > S.SWIM_DEPTH || wallCross(c.x, c.z, x, z)) continue; best = { x, z }; break; }
        if (!best) { ok = false; c.msg('Nowhere to teleport there.', 'info', 'abil'); break; } ev({ k: 'abil', id: c.id, a: 'blinkout', x: r2(c.x), z: r2(c.z) }); c.x = best.x; c.z = best.z; c.vx = c.vz = 0; c.y = c.gy = S.terrainH(c.x, c.z); ev({ k: 'tp', id: c.id }); c.mana -= A.mana; c.manaDelay = MANA.delay; break; }
      case 'resolve': if (c.state === 'kd') { c.state = 'active'; c.stateT = 0; ev({ k: 'up', t: c.id }); } else if (c.state !== 'active') { ok = false; break; } c.bleed = 0; addFx(c, id, A.dur, A.mods); break;
      case 'orc_str': case 'orc_tough': addFx(c, id, A.dur, attrMods(A.attrs)); break;
      case 'slam': { ev({ k: 'abil', id: c.id, a: 'slam', x: r2(c.x), z: r2(c.z), r: A.r }); W.fear.push({ x: c.x, z: c.z, r: 14, t: W.clock });
        for (const t of [...W.chars.values()]) { if (!foe(c, t) || t.sp && SPECIES[t.sp].boss) continue; const dx = t.x - c.x, dz = t.z - c.z, dd = Math.hypot(dx, dz); if (dd > A.r || dd < 0.01) continue; hurt(t, c, { src: 'melee', dmg: A.dmg, kind: 'blunt', dism: 0, knock: 4, dx: dx / dd, dz: dz / dd, seg: 'shinL' }); if (t.alive) knockDown(t, dx / dd, dz / dd, 6); } break; }
      case 'charge': c.dash = { t: 0, dur: 0.5, dx: fx, dz: fz, sp: 15, hit: new Set(), dmg: 14 }; c.c.st = 'idle'; ev({ k: 'abil', id: c.id, a: 'charge', dx: r2(fx), dz: r2(fz), sp: 15, dur: 0.5 }); break;
      case 'leap': { const dk = c.deck && c.deck.lvl === 0 ? W.chars.get(c.deck.id) : null; if (!dk && (c.deck || c.y > c.gy + 0.05 || c.swim)) { ok = false; break; } if (dk) offDeckInAir(c, dk, 0); const vy = 15, air = 2 * vy / STA.grav; c.vy = vy; c.dash = { t: 0, dur: air, dx: fx, dz: fz, sp: 6.5 }; c.noFallUntil = W.clock + air + 1; ev({ k: 'abil', id: c.id, a: 'leap', dx: r2(fx), dz: r2(fz), sp: 6.5, dur: r2(air), vy }); break; }
      case 'shed': c.bleed = 0; addFx(c, id, A.dur, A.mods); break;
      case 'stench': { ev({ k: 'abil', id: c.id, a: 'stench', x: r2(c.x), z: r2(c.z) }); for (const t of W.chars.values()) { if (!foe(c, t) || Math.hypot(t.x - c.x, t.z - c.z) > A.r) continue; t.fx = (t.fx || []).filter(f => f.id !== 'stench'); t.fx.push({ id: 'stench', until: W.clock + A.dur, mods: { weak: 0.25 } }); t.weakUntil = W.clock + A.dur; t.weakK = 0.25; if (t.c.st === 'windup' || t.c.st === 'idle') { t.c.st = 'stagger'; t.c.t = 0; t.c.dur = 0.6; } if (t.prog) recalc(t); if (t.ai && t.ai.onHit) t.ai.onHit(c); } break; }
      case 'bite': { const ad = Math.atan2(c.aimX - c.x, c.aimZ - c.z); if (Number.isFinite(ad) && Math.hypot(c.aimX - c.x, c.aimZ - c.z) > 0.3) c.yaw = c.faceYaw = ad; const t = frontChar(c, 1.6, 0.2);
        if (!t || (t.sp && SPECIES[t.sp].boss) || t.heldBy || t.mount) { ok = false; c.msg('Nobody close enough to grab.', 'info', 'abil'); break; } startGrab(c, t, 'bite', 1.0); break; }
      case 'consume': { let body = null, bd = 2.2; for (const t of W.chars.values()) { if (t.alive || t.drained || t.sp || t.heldBy) continue; const d = Math.hypot(t.x - c.x, t.z - c.z); if (d < bd) { bd = d; body = t; } }
        if (!body) { ok = false; c.msg('No fresh body close enough to pick up.', 'info', 'abil'); break; } startGrab(c, body, 'consume', 3.0); break; }
      case 'wolf': addFx(c, id, 1e9, A.mods); setWolf(c, true); ev({ k: 'abil', id: c.id, a: 'howl' }); break;
      case 'howl': { ev({ k: 'abil', id: c.id, a: 'howl' }); W.fear.push({ x: c.x, z: c.z, r: A.r + 6, t: W.clock }); for (const t of W.chars.values()) { if (t === c || !t.alive || Math.hypot(t.x - c.x, t.z - c.z) > A.r) continue; if (foe(c, t)) { t.fx = (t.fx || []).filter(f => f.id !== 'howlw'); t.fx.push({ id: 'howlw', until: W.clock + A.dur, mods: { weak: 0.2 } }); t.weakUntil = W.clock + A.dur; t.weakK = 0.2; if (t.prog) recalc(t); if (t.sp && t.ai && t.ai.flee && !SPECIES[t.sp].boss) t.ai.flee(c, 6); } else if (t.prog) addFx(t, 'howl', A.dur, { melee: 0.1 }); } addFx(c, 'howl', A.dur, { melee: 0.1 }); break; }
      case 'triple': { const w = c.w; if (w.ranged !== 'bow') { ok = false; c.msg('Triple Shot needs a bow in your hands.', 'info', 'abil'); break; } if (!c.armed) setArmed(c, true);
        const ax = c.aimX, az = c.aimZ, ay = c.aimY, aid = c.aimId, base = Math.atan2(ax - c.x, az - c.z), d = Math.max(4, Math.hypot(ax - c.x, az - c.z)); let n = 0; c.yaw = c.faceYaw = base;
        for (const off of [0, -0.13, 0.13]) { const am = bestAmmo(c, 'bow'); if (!am) break; if (am.id && !saveAmmo(c)) invTake(c, am.id, 1); c.aimX = c.x + Math.sin(base + off) * d; c.aimZ = c.z + Math.cos(base + off) * d; c.aimId = off ? 0 : aid; fireProj(c, 'arrow', w.vel, w.dmg * am.A.dmg, am.A.spread).ammo = am.id; n++; }
        c.aimX = ax; c.aimZ = az; c.aimY = ay; c.aimId = aid; c.youDirty = true; if (!n) { ok = false; c.msg('You have no arrows.', 'info', 'ammo'); break; } ev({ k: 'shoot', id: c.id }); c.nockT = c.nockTot = (w.nock || 1); break; }
      case 'smite': { const t = frontChar(c, 2.3, 0.3); if (!t) { ok = false; c.msg('Nobody in front of you to smite.', 'info', 'abil'); break; } const evil = t.zombie || t.race === 'undead' || t.race === 'vampire' || t.wolf || t.team === 'undead';
        hurt(t, c, { src: 'melee', dmg: A.dmg * (evil ? 2 : 1), kind: 'blunt', dism: 0, knock: 6, dx: fx, dz: fz, seg: 'torso' }); if (t.alive) knockDown(t, fx, fz, 6); ev({ k: 'abil', id: c.id, a: 'smite', x: r2(t.x), z: r2(t.z) }); break; }
      case 'heal_circle': circles.push({ x: c.x, z: c.z, r: A.r, until: W.clock + A.dur, owner: c }); c.mana -= A.mana; c.manaDelay = MANA.delay; ev({ k: 'abil', id: c.id, a: 'heal_circle', x: r2(c.x), z: r2(c.z), r: A.r, dur: A.dur }); break;
      case 'rally': for (const t of W.chars.values()) if (t.prog && t.alive && ally(c, t) && Math.hypot(t.x - c.x, t.z - c.z) < A.r) addFx(t, 'rally', A.dur, { dmg: 0.1, sta: 0.3 }); break;
      case 'fey_step': { let tx = c.aimX - c.x, tz = c.aimZ - c.z; let d = Math.hypot(tx, tz); if (d < 0.5) { tx = fx; tz = fz; d = 1; } tx /= d; tz /= d; d = Math.min(A.range, Math.max(d, 1.5)); let best = null; const wall = wallAlong(c, tx, tz, d); if (wall) d = Math.max(0, wall - 0.5);
        { const okAt = k => { const x = c.x + tx * k, z = c.z + tz * k; return (x <= S.DUN.x && !S.inWorld(x, z, 2)) || freeAt(x, z) === null || S.waterDepth(x, z) > S.SWIM_DEPTH ? null : { x, z }; };
          best = d >= 0.5 ? okAt(d) : null; for (let k = d + 0.25; !wall && !best && k <= A.range + 0.01; k += 0.25) best = okAt(k); for (let k = d - 0.25; !best && k >= 0.5; k -= 0.25) best = okAt(k); }
        if (!best) { ok = false; c.msg('Nowhere to step to there.', 'info', 'abil'); break; } ev({ k: 'abil', id: c.id, a: 'blinkout', x: r2(c.x), z: r2(c.z) }); c.x = best.x; c.z = best.z; c.vx = c.vz = 0; c.y = c.gy = S.terrainH(c.x, c.z); ev({ k: 'tp', id: c.id }); break; }
      case 'dirty_trick': ev({ k: 'abil', id: c.id, a: 'dirty_trick', x: r2(c.x), z: r2(c.z), yaw: r2(c.yaw) }); for (const t of W.chars.values()) { if (!foe(c, t)) continue; const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz); if (d > A.r || d < 0.01 || (dx * fx + dz * fz) / d < 0.45) continue; debuff(t, c, A.dur, 0.25, 0); } break;
      case 'snack': c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.2 * healMul(c)); if (c.fed != null) { c.fed = Math.min(100, c.fed + 25); hungerStage(c); } ev({ k: 'eat', id: c.id }); break;
      case 'boulder': fireProj(c, 'boulder', 19, A.dmg); ev({ k: 'abil', id: c.id, a: 'boulder' }); break;
      case 'rear': ev({ k: 'abil', id: c.id, a: 'rear' }); for (const t of [...W.chars.values()]) { if (!foe(c, t) || (t.sp && SPECIES[t.sp].boss)) continue; const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz); if (d > A.r + (t.rad || 0.3) || d < 0.01 || (dx * fx + dz * fz) / d < 0.3) continue; hurt(t, c, { src: 'melee', dmg: A.dmg, kind: 'blunt', dism: 0, knock: 8, dx: dx / d, dz: dz / d, seg: 'torso' }); if (t.alive) knockDown(t, dx / d, dz / d, 7); } break;
      case 'tail_whip': ev({ k: 'abil', id: c.id, a: 'tail_whip', x: r2(c.x), z: r2(c.z) }); for (const t of [...W.chars.values()]) { if (!foe(c, t) || (t.sp && SPECIES[t.sp].boss)) continue; const dx = t.x - c.x, dz = t.z - c.z, d = Math.hypot(dx, dz); if (d > A.r + (t.rad || 0.3) || d < 0.01) continue; hurt(t, c, { src: 'melee', dmg: A.dmg, kind: 'blunt', dism: 0, knock: 10, dx: dx / d, dz: dz / d, seg: Math.random() < 0.5 ? 'shinL' : 'shinR' }); if (t.alive && t.state === 'active') { t.c.st = 'stagger'; t.c.t = 0; t.c.dur = 0.6; } } break;
      case 'tongue': { let best = null, bd = 1.6; for (const t of W.chars.values()) { if (!foe(c, t) || (t.sp && SPECIES[t.sp].boss) || t.mount) continue; const d0 = Math.hypot(t.x - c.x, t.z - c.z); if (d0 > A.range) continue; const d = Math.hypot(t.x - c.aimX, t.z - c.aimZ); if (d < bd) { bd = d; best = t; } }
        { // small prey is swallowed whole: wild rabbits and chickens, squirrels, insects, fish
          const near = (x, z) => Math.hypot(x - c.x, z - c.z) <= A.range ? Math.hypot(x - c.aimX, z - c.aimZ) : 99; let prey = null, pd = best && !(best.sp === 'rabbit' || best.sp === 'chicken') ? Math.min(bd, 1.0) : 1.6;
          if (best && (best.sp === 'rabbit' || best.sp === 'chicken') && !best.owner && !best.pen && !best.tamed) { prey = { k: 'beast', o: best, x: best.x, z: best.z, y: best.y + 0.25, fed: 34, hp: 40, name: SPECIES[best.sp].name.toLowerCase() }; pd = bd; }
          for (const q of critters.values()) { const d = near(q.x, q.z); if (d < pd) { pd = d; prey = { k: 'crit', o: q, x: q.x, z: q.z, y: q.y + 0.1, fed: q.k === 'squirrel' ? 16 : 4, hp: q.k === 'squirrel' ? 22 : 10, name: q.k }; } }
          for (const f of fishes.values()) { const d = near(f.x, f.z); if (d < pd) { pd = d; prey = { k: 'fish', o: f, x: f.x, z: f.z, y: Math.min(f.y, S.WL) + 0.05, fed: 26, hp: 30, name: 'fish' }; } }
          if (prey) { const ux = prey.x - c.x, uz = prey.z - c.z; c.yaw = c.faceYaw = Math.atan2(ux, uz); ev({ k: 'abil', id: c.id, a: 'tongue', t: 0, x: r2(prey.x), z: r2(prey.z), y: r2(prey.y), eat: 1 });
            if (prey.k === 'beast') removeChar(prey.o); else if (prey.k === 'crit') { critters.delete(prey.o.id); ev({ k: 'crgone', id: prey.o.id, caught: c.id }); } else { const f = prey.o; fishes.delete(f.id); ev({ k: 'fgone', id: f.id, dead: 1 }); if (f.lure) { const ln = lines.get(f.lure); if (ln && ln.fish === f.id) endLine(ln, 'gone'); } }
            if (c.fed != null) c.fed = Math.min(100, c.fed + prey.fed); { const h0 = c.hp; c.hp = Math.min(c.maxHp, c.hp + prey.hp); c.bleed = Math.max(0, (c.bleed || 0) - 1); c.youDirty = true; ev({ k: 'eat', id: c.id }); ev({ k: 'heal', id: c.id }); c.msg(`You swallow the ${prey.name} whole${c.hp > h0 ? ` (+${Math.round(c.hp - h0)} health)` : ''}.`, 'good', 'abil'); } break; } }
        if (!best) { ok = false; c.msg('Aim at someone or at small prey within 7 m.', 'info', 'abil'); break; } const ox = best.x, oz = best.z; const ux = (best.x - c.x), uz = (best.z - c.z), ul = Math.hypot(ux, uz) || 1; best.x = c.x + ux / ul * 1.1; best.z = c.z + uz / ul * 1.1; best.vx = best.vz = 0; ev({ k: 'tp', id: best.id });
        if (best.alive && best.state === 'active') { best.c.st = 'stagger'; best.c.t = 0; best.c.dur = 0.9; } c.yaw = c.faceYaw = Math.atan2(ux, uz); ev({ k: 'abil', id: c.id, a: 'tongue', t: best.id, x: r2(ox), z: r2(oz) }); if (best.ai && best.ai.onHit) best.ai.onHit(c); if (innocent(best, c)) flag(c, 'attacked an innocent'); break; }
      case 'bone_chill': ev({ k: 'abil', id: c.id, a: 'bone_chill', x: r2(c.x), z: r2(c.z), r: A.r }); for (const t of W.chars.values()) { if (!foe(c, t) || Math.hypot(t.x - c.x, t.z - c.z) > A.r) continue; debuff(t, c, A.dur, 0.15, 0.4); } break;
      default: if (A.fx) ok = castSkill(c, A, id); else if (A.mods) addFx(c, id, A.dur, A.mods); else ok = false;
    }
    if (!ok) return; if (id !== 'vanish') unhide(c);
    c.acd[id] = W.clock + A.cd; c.youDirty = true; if (!A.fx && !['slam', 'stench', 'bite', 'consume', 'charge', 'leap', 'howl', 'wolf', 'smite', 'heal_circle', 'dirty_trick', 'boulder', 'rear', 'tail_whip', 'tongue', 'bone_chill'].includes(id)) ev({ k: 'abil', id: c.id, a: id }); c.msg(`${A.name}!`, 'good', 'abilok');
  }
  /* werewolves change with the night; vampires get chased out of town */
  function stepRaces() {
    const night = isNight();
    for (const c of W.chars.values()) {
      if (c.kind !== 'player' || !c.alive || !c.race) continue; const R = S.RACES[c.race];
      if (c.race === 'frogfolk' && c.missing.size) { c.regrowT = (c.regrowT || 0) + 2; if (c.regrowT >= 20) { c.regrowT = 0; regrow(c, false); } } else c.regrowT = 0;
      if (R.night && c.moba) { if (!c.wasNight) { c.wasNight = true; recalc(c); } } else if (R.night && c.wasNight !== night) { c.wasNight = night; recalc(c); c.msg(night ? 'Night falls. You feel the wolf in you.' : 'Dawn. The wolf sleeps.', 'info'); if (!night && c.wolf) { c.fx = c.fx.filter(f => f.id !== 'wolf'); setWolf(c, false); recalc(c); } }
      if (R.townBan || c.wolf) { const inT = S.inTown(c.x, c.z, 8); if (inT && !c.inTownWarn) c.msg(c.wolf ? 'The town guards attack a wolf on sight. Change back or get out!' : 'The town guards attack vampires on sight. Get out!', 'bad'); c.inTownWarn = inT; } else c.inTownWarn = false;
    }
  }
  /* vampires: grab someone and bite them (1 s), or lift a body and drink from it (3 s) */
  const BLOOD_MAX = 10, BLOOD_PER = { melee: 0.04, hp: 5, leech: 0.01 };
  function startGrab(c, t, kind, dur) {
    c.grab = { t: t.id, kind, T: 0, dur, bit: false }; t.heldBy = c.id; c.c.st = 'idle'; c.drawing = false; c.band = null; c.vx = c.vz = 0;
    if (t.alive && t.state === 'active') { t.c.st = 'idle'; t.drawing = false; t.band = null; t.vx = t.vz = 0; if (t.mount) dismount(t, true); }
    c.youDirty = t.youDirty = true; ev({ k: 'grab', id: c.id, t: t.id, kind, dur }); if (t.alive && t.ai && t.ai.onHit) t.ai.onHit(c); if (t.alive && innocent(t, c)) flag(c, 'attacked an innocent');
  }
  function endGrab(c, why) { const g = c.grab; if (!g) return; const t = W.chars.get(g.t); if (t && t.heldBy === c.id) { t.heldBy = 0; t.youDirty = true; } c.grab = null; c.youDirty = true; ev({ k: 'grab', id: c.id, t: g.t, end: 1 }); }
  function stepGrab(c, dt) {
    const g = c.grab; if (!g) return; g.T += dt; const t = W.chars.get(g.t);
    if (!t || c.state !== 'active' || !c.alive || Math.hypot(t.x - c.x, t.z - c.z) > 3 || (g.kind === 'bite' && (!t.alive || t.state === 'dead') && !g.bit)) return endGrab(c);
    c.vx = c.vz = 0; c.dx = c.dz = 0; c.yaw = c.faceYaw = Math.atan2(t.x - c.x, t.z - c.z);
    if (g.kind === 'bite' && !g.bit && g.T >= 0.6) { g.bit = true; const A = S.ABIL.bite; const e = hurt(t, c, { src: 'melee', dmg: A.dmg, kind: 'pierce', dism: 0, knock: 0, dx: Math.sin(c.yaw), dz: Math.cos(c.yaw), seg: 'head' }); if (e > 0 && c.alive) { c.hp = Math.min(c.maxHp, c.hp + e * healMul(c)); c.youDirty = true; } ev({ k: 'abil', id: c.id, a: 'bite', t: t.id }); }
    if (g.T >= g.dur) {
      if (g.kind === 'consume') { t.drained = true; c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.35 * healMul(c)); if (c.fed != null) { c.fed = Math.min(100, c.fed + 40); hungerStage(c); }
        if ((c.blood || 0) < BLOOD_MAX) { c.blood = (c.blood || 0) + 1; recalc(c); } c.msg(`You drink deep. Blood ×${c.blood}: ${S.describeMods(Object.fromEntries(Object.entries(BLOOD_PER).map(([k, v]) => [k, v * c.blood])))} until you die.`, 'good', 'blood'); ev({ k: 'abil', id: c.id, a: 'consume', t: t.id, x: r2(t.x), z: r2(t.z) }); c.youDirty = true; }
      endGrab(c);
    }
  }
  /* trample and leap move the body; trample knocks down whoever it runs through */
  function stepDash(c, dt) {
    const D = c.dash; if (!D) return; D.t += dt; if (D.t >= D.dur || c.state !== 'active') { c.dash = null; c.vx *= 0.3; c.vz *= 0.3; return; }
    if (D.hit) for (const t of [...W.chars.values()]) { if (!foe(c, t) || D.hit.has(t.id) || t.sp && SPECIES[t.sp].boss) continue; if (Math.hypot(t.x - c.x, t.z - c.z) < 1.1 + (t.rad || 0.3)) { D.hit.add(t.id); hurt(t, c, { src: 'melee', dmg: D.dmg, kind: 'blunt', dism: 0, knock: 8, dx: D.dx, dz: D.dz, seg: 'torso' }); if (t.alive) knockDown(t, D.dx, D.dz, 8); } }
  }
  function progOut(c) { const p = c.prog, h = p.hand; return { t: 'prog', moba: p.moba || undefined, race: p.race || 'human', lvl: p.lvl, xp: Math.floor(p.xp), need: p.moba ? S.MOBA_LV.need(p.lvl) : XPL.need(p.lvl), max: p.lvl >= (p.moba ? S.MOBA_LV.max : XPL.max), pts: p.pts, attrs: p.attrs, cls: p.cls, cards: p.cards, draws: p.draws, mods: c.mods || {}, stars: p.stars || [], slots: p.slots || [], spts: S.starState(p).avail, sfree: p.sfree || 0, sbonus: p.sbonus || 0, hand: h ? { cls: !!h.cls, n: h.cards.length, up: h.up.map(i => [i, h.cards[i]]) } : null }; }
  function sendProg(c) { if (c.client) send(c.client, progOut(c)); }
  function gainXp(c, n, why, share) {
    if (c && c.companion) c = [...W.chars.values()].find(o => o.kind === 'player' && o.name === c.companion && o.alive) || null;
    if (!c || c.kind !== 'player' || !c.prog || c.moba || !(n > 0)) return; const p = c.prog;
    if (!share) { const pt = partyOf(c.name); if (pt) for (const nm of pt.members) { if (nm === c.name) continue; const o = [...W.chars.values()].find(q => q.kind === 'player' && q.name === nm && q.alive); if (o && Math.hypot(o.x - c.x, o.z - c.z) < 40) gainXp(o, n * (0.4 + ((c.mods && c.mods.party) || 0)), why, true); } }
    if (p.lvl >= XPL.max) return; p.xp += n * (1 + ((c.mods && c.mods.xp) || 0)); let up = 0;
    while (p.lvl < XPL.max && p.xp >= XPL.need(p.lvl)) { p.xp -= XPL.need(p.lvl); p.lvl++; p.pts++; p.draws++; up++; }
    if (up) { c.msg(`Level ${p.lvl}! You have ${p.pts} attribute point${p.pts === 1 ? '' : 's'} and ${p.draws} card draw${p.draws === 1 ? '' : 's'} (K), and ${S.starState(p).avail} star point${S.starState(p).avail === 1 ? '' : 's'} for the galaxy (J).`, 'good', 'lvl'); ev({ k: 'lvlup', id: c.id, lvl: p.lvl }); c.hp = c.maxHp; c.youDirty = true; }
    sendProg(c);
  }
  /* ---------------- arenas: a portal key opens a way into a generated arena with waves of enemies and a Warden ---------------- */
  const DUN = S.DUN, dungeons = new Map(), portals = new Map();
  const DUN_POOL = { 1: ['zombie', 'zombie', 'bandit'], 2: ['zombie', 'ghost', 'bandit', 'archer'], 3: ['ghost', 'spectre', 'archer'], 4: ['spectre', 'wraith', 'mage'], 5: ['wraith', 'abomination', 'spectre'] };
  const WARDENS = {
    1: { name: 'Warden of the Deep', race: 'warden', skin: 0x6f7c80, moves: 'warden1', eq: { main: 'warhammer', chest: 'chainmail', legs: 'pants_leather', hands: 'gauntlets', feet: 'sabatons', back: 'cape_red' } },
    2: { name: 'The Pale Warden', race: 'warden_pale', skin: 0xcfe4ff, moves: 'warden2', ghostly: true, spd: 1.15, eq: { main: 'sword' } },
    3: { name: 'The Hollow Warden', race: 'warden_hollow', skin: 0x4a4658, moves: 'warden3', eq: { main: 'mace', hands: 'gauntlets' } },
    4: { name: 'The Hungering Warden', race: 'warden_hunger', skin: 0x5a4a4a, moves: 'warden4', leech: 0.5, spd: 1.2, eq: { main: 'execaxe', chest: 'plate', legs: 'greaves', hands: 'gauntlets', feet: 'sabatons' } },
    5: { name: 'The Bloated Warden', race: 'warden_bloat', skin: 0x8a6a62, moves: 'warden5', split: true, rad: 0.75, spd: 0.95, eq: { main: 'warhammer' } }
  };
  const DUN_BOSS = { 1: 'zombie', 2: 'ghost', 3: 'spectre', 4: 'wraith', 5: 'abomination' };
  const dunAt = x => { if (x <= DUN.x) return null; for (const d of dungeons.values()) if (x >= d.x0 && x < d.x0 + DUN.n * DUN.tile) return d; return null; };
  function dunFree(x, z) { if (S.inMoba(x, z)) return mobaFree(x, z); const d = dunAt(x); if (!d) return false; const i = Math.floor((x - d.x0) / DUN.tile), j = Math.floor((z - d.z0) / DUN.tile); if (i < 0 || j < 0 || i >= DUN.n || j >= DUN.n) return false; if (!d.g[j * DUN.n + i]) return false;
    // keep a little clearance from the walls
    const fx = (x - d.x0) / DUN.tile - i, fz = (z - d.z0) / DUN.tile - j, m = 0.12; if (fx < m && !d.g[j * DUN.n + i - 1]) return false; if (fx > 1 - m && !d.g[j * DUN.n + i + 1]) return false; if (fz < m && !d.g[(j - 1) * DUN.n + i]) return false; if (fz > 1 - m && !d.g[(j + 1) * DUN.n + i]) return false; return true; }
  const tileC = (d, i, j) => ({ x: d.x0 + (i + 0.5) * DUN.tile, z: d.z0 + (j + 0.5) * DUN.tile });
  function dunPath(ax, az, bx, bz) {
    const d = dunAt(ax); if (!d || d !== dunAt(bx)) return null; const n = DUN.n, T = DUN.tile, ti = x => Math.floor((x - d.x0) / T), tj = z => Math.floor((z - d.z0) / T);
    const s0 = tj(az) * n + ti(ax), g0 = tj(bz) * n + ti(bx); if (!d.g[s0] || !d.g[g0]) return null; const prev = new Int32Array(n * n).fill(-1); prev[s0] = s0; const q = [s0];
    for (let h = 0; h < q.length; h++) { const k = q[h]; if (k === g0) break; const i = k % n, j = (k / n) | 0; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue; const kk = nj * n + ni; if (!d.g[kk] || prev[kk] >= 0) continue; prev[kk] = k; q.push(kk); } }
    if (prev[g0] < 0) return null; const pts = []; let k = g0; while (k !== s0) { const c = tileC(d, k % n, (k / n) | 0); pts.push([c.x, c.z]); k = prev[k]; } pts.reverse(); if (pts.length) pts[pts.length - 1] = [bx, bz]; return pts;
  }
  /* every portal leads to its own arena: an oval of stone, random pillars and rubble for cover, gates the enemies pour through */
  function genArena(tier) {
    const n = DUN.n, g = new Uint8Array(n * n), c = (n - 1) / 2, rx = rand(19, 23.5), rz = rand(18, 23.5), wob = rand(0, 6.28), lobes = randi(3, 6);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const dx = (i - c) / rx, dz = (j - c) / rz, a = Math.atan2(dz, dx), r = 1 + 0.07 * Math.sin(a * lobes + wob); if (dx * dx + dz * dz < r * r) g[j * n + i] = 1; }
    // pillars and rubble, never on the centre or the entrance
    const cover = [], want = randi(4, 6 + tier); for (let tries = 0; cover.length < want && tries < 300; tries++) { const w = randi(2, 3), h = randi(2, 3), i = randi(6, n - 9), j = randi(6, n - 9); if (Math.hypot(i - c, j - c) < 7 || Math.hypot(i - c, j - (n - 5)) < 9 || cover.some(q => Math.hypot(q[0] - i, q[1] - j) < 6)) continue; let ok = true; for (let b = j - 2; b <= j + h + 1; b++) for (let a = i - 2; a <= i + w + 1; a++) if (!g[b * n + a]) ok = false; if (!ok) continue; for (let b = j; b < j + h; b++) for (let a = i; a < i + w; a++) g[b * n + a] = 0; cover.push([i, j, w, h]); }
    // gates: floor tiles on the rim (north, east, west), entrance at the south
    const gates = []; for (const ang of [Math.PI * 1.5, 0, Math.PI, Math.PI * 1.25, Math.PI * 1.75]) { for (let r = 26; r > 4; r -= 0.5) { const i = Math.round(c + Math.cos(ang) * r), j = Math.round(c + Math.sin(ang) * r); if (i >= 0 && j >= 0 && i < n && j < n && g[j * n + i]) { gates.push([i, j]); break; } } }
    let ent = null; for (let j = n - 1; j > 0 && !ent; j--) if (g[j * n + Math.round(c)]) ent = [Math.round(c), j - 3];
    const lights = []; for (let k = 0; k < 10; k++) { const a = (k + 0.5) / 10 * 6.28; for (let r = 26; r > 4; r -= 0.5) { const i = Math.round(c + Math.cos(a) * r), j = Math.round(c + Math.sin(a) * r); if (g[j * n + i]) { lights.push([i, j]); break; } } }
    return { g, gates, ent, mid: [Math.round(c), Math.round(c)], lights, cover, shape: { c, rx, rz, lobes, wob } };
  }
  function makeDungeon(tier, owner, back) {
    if (S.CITY_MODE) return null;   // no instances in the city
    let slot = -1; for (let i = 0; i < DUN.slots; i++) if (![...dungeons.values()].some(d => d.slot === i)) { slot = i; break; } if (slot < 0) return null;
    const A = genArena(tier), g = A.g; let tw = 'none'; { let r = Math.random() * Object.values(S.TWISTS).reduce((a, q) => a + q.w, 0); for (const [k, q] of Object.entries(S.TWISTS)) { r -= q.w; if (r <= 0) { tw = k; break; } } }
    const d = { twist: tw, id: newId(), slot, tier, g, arena: A, x0: DUN.x + 40 + slot * DUN.slotW, z0: -DUN.n * DUN.tile / 2, boxes: [], mobs: [], made: W.clock, lastOcc: W.clock, owner: owner.name, back, done: false, wave: 0, waves: 3 + Math.ceil(tier / 2) + (tw === 'horde' ? 1 : 0), next: 0 };
    const n = DUN.n, T = DUN.tile, wall = (i, j) => !g[j * n + i] && [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].some(([a, b]) => { const ii = i + a, jj = j + b; return ii >= 0 && jj >= 0 && ii < n && jj < n && g[jj * n + ii]; });
    for (let j = 0; j < n; j++) { let i = 0; while (i < n) { if (!wall(i, j)) { i++; continue; } let e = i; while (e + 1 < n && wall(e + 1, j)) e++; const b = { ob: 'box', kind: 'dwall', x0: d.x0 + i * T, x1: d.x0 + (e + 1) * T, z0: d.z0 + j * T, z1: d.z0 + (j + 1) * T, y0: DUN.y, h: 4.5, dun: d.id }; d.boxes.push(b); gridAdd(b); i = e + 1; } }
    dungeons.set(d.id, d);
    const e = tileC(d, A.ent[0], A.ent[1]); d.entry = e; ev({ k: 'dun', d: dunOut(d) });
    openPortal(e.x, e.z, back.x, back.z, d.id, 'exit', 1e9); return d;
  }
  const dunOut = d => ({ kind: d.kind || undefined, depth: d.depth || undefined, twist: d.twist, id: d.id, tier: d.tier, x0: d.x0, z0: d.z0, n: DUN.n, tile: DUN.tile, g: Array.from(d.g).join(''), boxes: d.boxes.map(b => [r2(b.x0), r2(b.z0), r2(b.x1), r2(b.z1)]), lights: d.arena.lights, gates: d.arena.gates, cover: d.arena.cover, shape: d.arena.shape });
  function openPortal(x, z, tx, tz, dun, kind, life) { const p = { id: newId(), x, z, tx, tz, dun, kind, until: W.clock + life }; portals.set(p.id, p); ev({ k: 'portal', p: portalOut(p) }); return p; }
  const portalOut = p => ({ id: p.id, x: r2(p.x), z: r2(p.z), kind: p.kind, tier: (dungeons.get(p.dun) || {}).tier || 1, mine: (dungeons.get(p.dun) || {}).kind === 'mine' ? (dungeons.get(p.dun).depth || 1) : undefined });
  function closePortal(p) { portals.delete(p.id); ev({ k: 'portal', id: p.id, gone: 1 }); }
  function usePortal(c, p) {
    if (p.kind === 'down') { const d = dungeons.get(p.dun); if (!d) return; let nd = d.below && dungeons.get(d.below); if (!nd) { nd = makeMine(d.depth + 1, c, d.back); if (!nd) return c.msg('The way down is choked with rubble for now (too many dungeons are open). Try again shortly.', 'info'); d.below = nd.id; } p.tx = nd.entry.x; p.tz = nd.entry.z; p.to = nd.id; }
    if (c.mount) dismount(c); if (c.grab) endGrab(c); c.climb = null; c.roll = null; const q = spawnPoint(p.tx, p.tz, 0.6, 2.2); c.x = q.x; c.z = q.z; c.y = c.gy = S.terrainH(c.x, c.z); c.vx = c.vz = c.vy = 0;
    c.dun = p.kind === 'enter' ? p.dun : p.kind === 'down' ? p.to : 0; ev({ k: 'tp', id: c.id }); ev({ k: 'abil', id: c.id, a: 'portal' }); c.youDirty = true;
    for (const m of W.chars.values()) if (m.companion === c.name && m.alive) { const r = spawnPoint(c.x, c.z, 1, 2.5); m.x = r.x; m.z = r.z; m.y = S.terrainH(m.x, m.z); ev({ k: 'tp', id: m.id }); }
    if (p.kind === 'down') { const nd = dungeons.get(p.to); if (nd) mineHail(c, nd); }
    if (p.kind === 'enter') { const d = dungeons.get(p.dun); c.msg(`You step into a tier ${d ? d.tier : '?'} arena. Survive ${d ? d.waves : 'the'} waves and the Warden of the Deep comes for you. The portal behind you leads back.`, 'info'); }
  }
  function useKey(c, idx) {
    const s = c.inv[idx]; const it = s && ITEMS[s.id]; if (!it || it.kind !== 'key') return;
    if (c.x > DUN.x) return c.msg('You are already in a dungeon.', 'info'); if (S.settlementAt(c.x, c.z, 10)) return c.msg('The town wards stop portals from opening here. Head out into the wild.', 'info');
    const f = frontPos(c, 1.8); if (freeAt(f.x, f.z) === null) return c.msg('No room to open a portal here.', 'info');
    const d = makeDungeon(it.tier, c, { x: f.x, z: f.z }); if (!d) return c.msg('Too many dungeons are open right now. Try again later.', 'info');
    s.n--; if (!s.n) c.inv[idx] = null; c.youDirty = true; d.enter = openPortal(f.x, f.z, d.entry.x, d.entry.z, d.id, 'enter', 180);
    c.msg(`The key crumbles and a portal tears open (tier ${it.tier}). It stays open for 3 minutes, so bring friends.`, 'good'); const TW = S.TWISTS[d.twist]; if (TW.name) c.msg(`Arena twist: ${TW.name}. ${TW.desc}`, 'bad');
  }
  function arenaSpawn(d, kind, boss) {
    const [gi, gj] = pick(d.arena.gates), p = tileC(d, gi, gj), K = 1 + 0.3 * (d.tier - 1), mid = tileC(d, d.arena.mid[0], d.arena.mid[1]);
    const m = spawnNpc(kind, p.x + rand(-0.8, 0.8), p.z + rand(-0.8, 0.8), { post: [mid.x, mid.z, 0], route: null }); m.dun = d.id; m.team = 'undead'; m.dunTier = d.tier; m.dunK = K * (boss ? 1.2 : 1);
    m.maxHp = m.hp = Math.round(m.maxHp * K * (boss ? (d.twist === 'twins' ? 2.0 : 3.2) : 1)); if (d.twist === 'frenzy') { m.spd = (m.spd || 1) * 1.33; if (m.ai && m.ai.windup) m.ai.windup /= 1.33; } if (d.twist === 'glass') m.dmgMul = (m.dmgMul || 1) * 2; m.dmgMul = (m.dmgMul || 1) * (boss ? 1.3 + 0.15 * (d.tier - 1) : 1 + 0.15 * (d.tier - 1)); m.ai.range = 45; m.ai.leash = 80;
    const pl = [...W.chars.values()].filter(c => c.kind === 'player' && c.alive && dunAt(c.x) === d && !unseenBy(m, c)); if (pl.length) m.ai.target = pick(pl);
    if (boss) { // each tier has its own Warden: a crowned revenant with its own body, gear and moves, and a leash as wide as the arena
      const V = WARDENS[d.tier] || WARDENS[1]; m.dunBoss = true; m.name = V.name; m.ghostly = !!V.ghostly; m.rad = V.rad || 0.55; m.spd = Math.max(m.spd || 1, V.spd || 1.05); m.wsplit = V.split ? [0.66, 0.33] : null; m.wleech = V.leech || 0;
      m.app = Object.assign({}, m.app, { race: V.race, skin: V.skin });
      m.equip = Object.assign({ main: null, off: null, chest: null, legs: null, hands: null, feet: null, head: null, back: null }, V.eq);
      m.ai = new BossAI(m, { x: mid.x, z: mid.z }, V.moves); m.ai.L = 60; if (m.ai.fighter) { m.ai.fighter.range = 60; m.ai.fighter.leash = 90; m.ai.fighter.post = [mid.x, mid.z, 0]; } for (const mv of m.ai.moves) if (mv.dmg) mv.dmg = Math.round(mv.dmg * (1 + 0.2 * (d.tier - 1)));
      lookChanged(m); d.bossId = m.id; } ev({ k: 'zdust', x: r2(m.x), z: r2(m.z), rise: 1 }); d.mobs.push(m.id); return m;
  }
  function stepArena(d) {
    if (d.done) return; const inside = [...W.chars.values()].filter(c => c.kind === 'player' && c.alive && dunAt(c.x) === d); if (!inside.length) return;
    const alive = d.mobs.filter(id => { const m = W.chars.get(id); return m && m.alive; }); d.mobs = alive;
    if (alive.length && d.twist === 'embers' && W.clock >= (d.emberAt || 0)) { d.emberAt = W.clock + rand(3.5, 5.5); const own = W.chars.get(alive[0]); for (const c of inside) for (let k = 0; k < 2; k++) addRing(own, c.x + rand(-2.5, 2.5), c.z + rand(-2.5, 2.5), rand(1.3, 1.9), 1.5, 10 + 3 * d.tier, false, true); }
    if (alive.length) { for (const id of alive) { const m = W.chars.get(id); if (!m.ai.target || !m.ai.target.alive) { const see = inside.filter(p => !unseenBy(m, p)); if (see.length) m.ai.target = pick(see); } } return; }
    if (!d.next) { d.next = W.clock + (d.wave ? 6 : 8); if (d.wave) ev({ k: 'cheer', x: r2(d.x0 + DUN.n * DUN.tile / 2), z: 0, big: 0 }); const say = d.wave >= d.waves ? 'The Warden of the Deep is coming…' : d.wave ? `Wave ${d.wave} cleared. Wave ${d.wave + 1} of ${d.waves} in a few seconds…` : `The arena wakes. Wave 1 of ${d.waves} is coming…`; for (const c of inside) c.msg(say, d.wave ? 'good' : 'info'); return; }
    if (W.clock < d.next) return; d.next = 0;
    if (d.wave >= d.waves) { const b1 = arenaSpawn(d, DUN_BOSS[d.tier], true); if (d.twist === 'twins') { const b2 = arenaSpawn(d, DUN_BOSS[d.tier], true); b2.twin = b1.id; b1.twin = b2.id; d.bossId = b1.id; } d.wave++; return; }
    d.wave++; const cnt = Math.round((2 + d.wave + Math.ceil(d.tier / 2) + Math.max(0, inside.length - 1) * 2) * (d.twist === 'horde' ? 1.5 : 1)); for (let k = 0; k < cnt; k++) arenaSpawn(d, pick(DUN_POOL[d.tier]), false);
    for (const c of inside) c.msg(`Wave ${d.wave} of ${d.waves}!`, 'bad', 'wave');
  }
  function dunBossDied(b) {
    const d = dungeons.get(b.dun); if (!d || d.done) return; if (b.twin) { const o = W.chars.get(b.twin); if (o && o.alive) { for (const p of W.chars.values()) if (p.kind === 'player' && dunAt(p.x) === d) p.msg('One Warden falls. Its twin still stands!', 'good'); return; } }
    d.done = true; const t = d.tier, TW = S.TWISTS[d.twist] || {};
    const loot = [{ id: 'gold_coin', n: Math.round(randi(15, 25) * t * (TW.gold || 1)) }, { id: 'iron_ore', n: randi(3, 5) + t }, { id: pick(['game_meat', 'venison', 'fiber', 'wheat']), n: randi(3, 5) }]; if (t >= 3) loot.push({ id: 'iron_bar', n: randi(1, 2) });
    if (Math.random() < 0.4 + (TW.essence || 0)) loot.push({ id: (Math.random() < 0.5 ? 'essence_c' : 'essence_i') + t, n: 1 }); // at most one essence, of one kind: no endless key loop
    if (TW.potion) loot.push({ id: pick(Object.keys(S.POTIONS).slice(0, Math.min(8, 2 + t * 2))), n: 1 }); if (TW.gear) loot.push({ id: pick(S.KITS.weapons.concat(S.KITS.armor)), n: 1 });
    if (t >= 2) loot.push({ id: pick(S.KITS.weapons.concat(S.KITS.armor)), n: 1 }); if (t >= 4) loot.push({ id: pick(S.KITS.weapons.concat(S.KITS.armor)), n: 1 });
    if (Math.random() < 0.25 + 0.12 * t + (TW.jewel || 0)) loot.push({ id: jewel(Math.random() < 0.5 ? 'ring' : 'neck', jewelRoll((t - 1) / 4)), n: 1 });
    const ch = lootBag(b.x, b.z, loot, 'Dungeon hoard'); if (ch) { ch.chest = true; ch.life = 900; ev({ k: 'item', i: itemOut(ch) }); }
    ev({ k: 'cheer', x: r2(b.x), z: r2(b.z), big: 1 }); { const q = spawnPoint(b.x, b.z, 3, 4.5); openPortal(q.x, q.z, d.back.x, d.back.z, d.id, 'exit', 1e9); }
    for (const o of W.chars.values()) if (o.kind === 'player' && dunAt(o.x) === d) o.msg('The Warden falls! Its hoard lies where it died, and a way home has opened beside it.', 'good'); for (const id of d.mobs) { const m = W.chars.get(id); if (m && m.alive && !m.dunBoss) m.hp = Math.min(m.hp, 1); }
  }
  function dunClose(d) {
    for (const b of d.boxes) gridRemove(b); for (const c of [...W.chars.values()]) if (dunAt(c.x) === d) { if (c.kind === 'player' && c.alive) { const q = spawnPoint(d.back.x, d.back.z, 0.6, 2.5); c.x = q.x; c.z = q.z; c.y = S.terrainH(q.x, q.z); c.dun = 0; ev({ k: 'tp', id: c.id }); c.msg('The dungeon collapses and throws you back out.', 'info'); } else if (c.kind !== 'player' || !c.client) removeChar(c); }
    for (const it of [...W.items.values()]) if (it.x >= d.x0 && it.x < d.x0 + DUN.n * DUN.tile) removeItem(it); for (const id of d.rocks || []) { const r = W.rocks.get(id); if (r) { W.rocks.delete(id); gridRemovePt(r); ev({ k: 'rock', id, gone: 1 }); } } for (const p of [...portals.values()]) if (p.dun === d.id) closePortal(p);
    if (d.kind === 'mine' && d.depth === 1) for (const st of W.structs.values()) if (st.type === 'mine_shaft' && st.mine === d.id) { st.mine = 0; st.mineAt = Date.now() + S.MINE.cd * 1000; }   // the shaft is shut for an hour once everyone has left it
    dungeons.delete(d.id); ev({ k: 'dun', id: d.id, gone: 1 });
  }
  function stepDungeons() {
    for (const p of [...portals.values()]) if (W.clock > p.until) closePortal(p);
    for (const d of [...dungeons.values()]) { const occ = [...W.chars.values()].some(c => c.kind === 'player' && c.alive && c.client && dunAt(c.x) === d); if (occ) d.lastOcc = W.clock;
      if (d.kind === 'mine') { stepMine(d, occ); if ((!occ && W.clock - d.lastOcc > 240) || W.clock - d.made > 5400) dunClose(d); continue; }
      stepArena(d); const enterOpen = d.enter && portals.has(d.enter.id); if ((!occ && !enterOpen && W.clock - d.lastOcc > 90) || W.clock - d.made > 2400) dunClose(d); }
  }
  /* ---------------- the mine: a shaft down into levels of tunnels and chambers, each richer in ore and worse in what guards it ---------------- */
  const MINE_POOL = { 1: ['zombie', 'zombie', 'goblin_cutter'], 2: ['zombie', 'ghost', 'trog_brute'], 3: ['ghost', 'spectre', 'trog_brute'], 4: ['spectre', 'wraith', 'ash_cultist'], 5: ['wraith', 'abomination', 'ash_knight'], 6: ['wraith', 'ash_knight'] };
  /* a level: chambers joined by winding tunnels two tiles wide. The way in is at one end and the way down at the far one. */
  function genMine(depth) {
    const n = DUN.n, g = new Uint8Array(n * n), set = (i, j) => { if (i > 1 && j > 1 && i < n - 2 && j < n - 2) g[j * n + i] = 1; }, disc = (ci, cj, r) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + 1) set(ci + i, cj + j); };
    const rooms = []; for (let t = 0; rooms.length < 6 + Math.min(2, depth >> 1) && t < 400; t++) { const r = randi(3, 5), ci = randi(r + 3, n - r - 4), cj = randi(r + 3, n - r - 4); if (rooms.some(q => Math.hypot(q.i - ci, q.j - cj) < q.r + r + 5)) continue; rooms.push({ i: ci, j: cj, r }); }
    rooms.sort((a, b) => (b.j - a.j) || (a.i - b.i)); const order = [rooms[0]], left = rooms.slice(1); while (left.length) { const last = order[order.length - 1]; left.sort((a, b) => Math.hypot(a.i - last.i, a.j - last.j) - Math.hypot(b.i - last.i, b.j - last.j)); order.push(left.shift()); }
    for (const q of order) disc(q.i, q.j, q.r);
    const dig = (a, b) => { let i = a.i, j = a.j, guard = 0; while ((i !== b.i || j !== b.j) && guard++ < 400) { const di = Math.sign(b.i - i), dj = Math.sign(b.j - j); if (di && (!dj || Math.random() < 0.55)) i += di; else if (dj) j += dj; if (Math.random() < 0.18) { if (Math.random() < 0.5) i += randi(-1, 1); else j += randi(-1, 1); } i = clamp(i, 3, n - 4); j = clamp(j, 3, n - 4); set(i, j); set(i + 1, j); set(i, j + 1); set(i + 1, j + 1); } };
    for (let k = 1; k < order.length; k++) dig(order[k - 1], order[k]); if (order.length > 3) dig(order[0], order[order.length - 2]);
    const lights = []; for (const q of order) for (let k = 0; k < 3; k++) { const a = k * 2.1 + q.i; lights.push([Math.round(q.i + Math.cos(a) * (q.r - 0.6)), Math.round(q.j + Math.sin(a) * (q.r - 0.6))]); }
    return { g, rooms: order, lights, gates: [], cover: [], shape: null, ent: [order[0].i, order[0].j], mid: [order[order.length - 1].i, order[order.length - 1].j] };
  }
  function makeMine(depth, owner, back) {
    let slot = -1; for (let i = 0; i < DUN.slots; i++) if (![...dungeons.values()].some(d => d.slot === i)) { slot = i; break; } if (slot < 0) return null;
    const A = genMine(depth), g = A.g, n = DUN.n, T = DUN.tile;
    const d = { kind: 'mine', depth, twist: 'none', id: newId(), slot, tier: Math.min(5, depth), g, arena: A, x0: DUN.x + 40 + slot * DUN.slotW, z0: -DUN.n * DUN.tile / 2, boxes: [], mobs: [], rocks: [], made: W.clock, lastOcc: W.clock, owner: owner.name, back, done: true, wave: 0, waves: 0, next: 0 };
    const wall = (i, j) => !g[j * n + i] && [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].some(([a, b]) => { const ii = i + a, jj = j + b; return ii >= 0 && jj >= 0 && ii < n && jj < n && g[jj * n + ii]; });
    for (let j = 0; j < n; j++) { let i = 0; while (i < n) { if (!wall(i, j)) { i++; continue; } let e = i; while (e + 1 < n && wall(e + 1, j)) e++; const b = { ob: 'box', kind: 'dwall', x0: d.x0 + i * T, x1: d.x0 + (e + 1) * T, z0: d.z0 + j * T, z1: d.z0 + (j + 1) * T, y0: DUN.y, h: 4.5, dun: d.id }; d.boxes.push(b); gridAdd(b); i = e + 1; } }
    dungeons.set(d.id, d); const e = tileC(d, A.ent[0], A.ent[1]); d.entry = e; ev({ k: 'dun', d: dunOut(d) });
    openPortal(e.x, e.z - 1.6, back.x, back.z, d.id, 'exit', 1e9);
    if (depth < S.MINE.depth) { const m = tileC(d, A.mid[0], A.mid[1]); openPortal(m.x, m.z, m.x, m.z, d.id, 'down', 1e9); }
    // ore: boulders against the walls of every chamber and along the tunnels, of the kinds this depth carries
    const OW = S.MINE.ores[depth] || S.MINE.ores[S.MINE.depth], tot = Object.values(OW).reduce((a, b) => a + b, 0), roll = () => { let r = Math.random() * tot; for (const k in OW) { r -= OW[k]; if (r <= 0) return k; } return Object.keys(OW)[0]; };
    const edge = []; for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) if (g[j * n + i] && (!g[j * n + i - 1] || !g[j * n + i + 1] || !g[(j - 1) * n + i] || !g[(j + 1) * n + i]) && Math.hypot(i - A.ent[0], j - A.ent[1]) > 3 && Math.hypot(i - A.mid[0], j - A.mid[1]) > 2.5) edge.push([i, j]);
    for (let k = 0, want = 14 + depth * 3; k < want && edge.length; k++) { const [i, j] = edge.splice(randi(0, edge.length - 1), 1)[0], p = tileC(d, i, j); if (d.rocks.some(id => { const o = W.rocks.get(id); return o && Math.hypot(o.x - p.x, o.z - p.z) < 2.2; })) continue;
      const r = { id: newId(), x: r2(p.x + rand(-0.2, 0.2)), z: r2(p.z + rand(-0.2, 0.2)), s: +rand(0.7, 1.15).toFixed(2), rot: +rand(0, 6.28).toFixed(2) }; addRock(r); r.y = DUN.y; r.ore = roll(); r.hp = Math.round(r.hp * (1 + 0.25 * depth)); d.rocks.push(r.id); ev({ k: 'rock', r: rockOut(r) }); }
    // what lives here: a pack in every chamber but the first, tougher with every level; and at the bottom, the Balrogs
    const K = 1 + 0.5 * (depth - 1); for (let q = 1; q < A.rooms.length; q++) { const R = A.rooms[q], c0 = tileC(d, R.i, R.j), cnt = depth >= S.MINE.depth ? 1 : randi(2, 3) + (depth >> 2);
      for (let k = 0; k < cnt; k++) { const a = rand(0, 6.28), x = c0.x + Math.cos(a) * rand(0.5, (R.r - 1.2) * T), z = c0.z + Math.sin(a) * rand(0.5, (R.r - 1.2) * T); if (!dunFree(x, z)) continue; const m = spawnNpc(pick(MINE_POOL[depth] || MINE_POOL[5]), x, z, { post: [x, z, a], route: null });
        m.dun = d.id; m.team = 'undead'; m.dunTier = Math.min(5, depth); m.dunK = K; m.mineMob = true; m.maxHp = m.hp = Math.round(m.maxHp * K); m.dmgMul = (m.dmgMul || 1) * (1 + 0.3 * (depth - 1)); m.ai.range = 13; m.ai.leash = 26; d.mobs.push(m.id); } }
    if (depth >= S.MINE.depth) for (let q = Math.max(1, A.rooms.length - 3); q < A.rooms.length; q++) { const R = A.rooms[q], c0 = tileC(d, R.i, R.j), m = spawnNpc('abomination', c0.x, c0.z, { post: [c0.x, c0.z, 0], route: null });
      m.dun = d.id; m.team = 'undead'; m.dunTier = 5; m.dunK = 6; m.balrog = true; m.name = 'Balrog'; m.maxHp = m.hp = 5200; m.dmgMul = 5.5; m.spd = 1.35; m.rad = 0.8; m.app = Object.assign({}, m.app, { skin: 0x3a0c06 }); m.equip = Object.assign({}, m.equip, { main: 'execaxe' }); m.ai.range = 30; m.ai.leash = 70; m.ai.skill = 0.9; recalc(m); lookChanged(m); d.mobs.push(m.id); }
    return d;
  }
  function mineHail(c, d) { c.msg(`Level ${d.depth}: ${S.MINE.names[d.depth] || 'the deep'}. ${Object.keys(S.MINE.ores[d.depth] || {}).map(k => S.ORES[k].name).join(', ')} in the rock.${d.depth >= S.MINE.depth ? ' Something vast is burning down here.' : d.depth === S.MINE.depth - 1 ? ' The way down from here glows red. Nobody comes back from it.' : ''} The blue way leads back to the surface.`, d.depth >= 5 ? 'bad' : 'info'); }
  function mineEnter(c, st) {
    if (S.CITY_MODE) return;
    if (c.mount) return c.msg('Get down first.', 'info'); let d = st.mine && dungeons.get(st.mine);
    if (!d && st.mineAt > Date.now()) return c.msg(`The shaft is shut while the deep settles. It opens again in ${Math.ceil((st.mineAt - Date.now()) / 60000)} min.`, 'info', 'mine');
    if (!d) { const b = spawnPoint(st.x, st.z, st.r + 0.8, st.r + 2.2) || { x: st.x + 2, z: st.z }; d = makeMine(1, c, { x: b.x, z: b.z }); if (!d) return c.msg('The shaft is blocked for now (too many dungeons are open). Try again shortly.', 'info'); st.mine = d.id; }
    if (c.grab) endGrab(c); c.climb = null; c.roll = null; const q = d.entry; c.x = q.x + rand(-0.6, 0.6); c.z = q.z + rand(0.2, 1); c.y = c.gy = S.terrainH(c.x, c.z); c.vx = c.vz = c.vy = 0; c.dun = d.id; ev({ k: 'tp', id: c.id }); c.youDirty = true; d.lastOcc = W.clock;
    for (const m of W.chars.values()) if ((m.companion === c.name || (m.sp && m.owner === c.name && m.ai && m.ai.follow && Math.hypot(m.x - st.x, m.z - st.z) < 12)) && m.alive && !(m.sp && SPECIES[m.sp].boat)) { m.x = c.x + rand(-1, 1); m.z = c.z + rand(0.5, 1.5); m.y = S.terrainH(m.x, m.z); ev({ k: 'tp', id: m.id }); }
    mineHail(c, d);
  }
  /* the levels look after themselves: mobs go for whoever comes near, and a Balrog sets alight anyone who stands close to it */
  function stepMine(d, occ) {
    if (!occ) return; d.mobs = d.mobs.filter(id => { const m = W.chars.get(id); return m && m.alive; });
    for (const id of d.mobs) { const m = W.chars.get(id); if (!m.balrog) continue; for (const p of charsNear(m.x, m.z, 4.2)) if (p !== m && p.alive && p.team !== 'undead') { p.burnT = Math.max(p.burnT || 0, 3.5); } if (Math.random() < 0.5) ev({ k: 'zdust', x: r2(m.x + rand(-1, 1)), z: r2(m.z + rand(-1, 1)), rise: 1 }); }
  }
  /* corporeal essence: anything a player kills may leave one, graded by how tough it was */
  function mobTier(t) { if (t.dunTier) return Math.min(5, t.dunTier + (t.dunBoss ? 1 : 0)); if (t.sp && SPECIES[t.sp].boss) return 5; if (t.poi && t.ai instanceof BossAI) return 5; if (t.night) return NIGHT[t.night].tier;
    const hp = t.maxHp || 50; return hp >= 300 ? 5 : hp >= 150 ? 4 : hp >= 100 ? 3 : hp >= 60 ? 2 : 1; }
  function dropEssence(t, killer) {
    if (!killer || typeof killer !== 'object' || t.kind === 'player' || t.companion || (t.sp && t.owner)) return; const pk = killer.kind === 'player' || killer.companion; if (!pk) return;
    if (t.dun) return; // the arena pays out through the Warden's hoard only
    const tier = mobTier(t), boss = (t.sp && SPECIES[t.sp].boss) || (t.poi && t.ai instanceof BossAI); if (Math.random() > (boss ? 0.35 : 0.05)) return;
    spawnItem('essence_c' + tier, t.x, 0.8, t.z, rand(-0.6, 0.6), 2, rand(-0.6, 0.6));
  }
  function killXp(t, killer) {
    if (!killer || typeof killer !== 'object' || killer === t) return; const K = XPL.kill; let n;
    if (t.sp) n = SPECIES[t.sp].boss ? K.boss : (K[t.sp] || Math.max(5, Math.round(SPECIES[t.sp].hp / 4))); else if (t.poi && t.ai instanceof BossAI) n = K.boss; else if (t.night) n = (K[t.night] || K.zombie) * (t.dunK || 1) * (t.dunBoss ? 4 : 1); else if (t.kind === 'player') n = K.player; else n = K[t.kind] || Math.round(10 + (t.maxHp || 50) / 4);
    gainXp(killer, n, 'kill');
  }
  function lvlOp(c, m) {
    const p = c.prog; if (!p) return; if (m.op === 'star' || m.op === 'slot') return starOp(c, m);
    if (m.op === 'attr') { if (p.pts <= 0 || !S.ATTRS[m.a]) return; p.attrs[m.a]++; p.pts--; recalc(c); return sendProg(c); }
    if (m.op === 'draw') { if (p.draws <= 0 || p.hand) return sendProg(c);
      if (!p.cls) p.hand = { cls: 1, cards: Object.keys(S.CLASSES), up: [0, 1, 2] };
      else { const deck = Object.keys(S.CARDS).filter(id => S.CARDS[id].deck === p.cls); const hand = []; while (hand.length < Math.min(XPL.handSize, deck.length)) { const id = pick(deck); if (!hand.includes(id)) hand.push(id); } p.hand = { cards: hand, up: [] }; }
      return sendProg(c); }
    const h = p.hand; if (!h) return; const i = m.i | 0; if (i < 0 || i >= h.cards.length) return;
    if (m.op === 'flip') { if (h.cls || h.up.includes(i) || h.up.length >= XPL.flips) return; h.up.push(i); return sendProg(c); }
    if (m.op === 'pick') { if (!h.up.includes(i)) return; const id = h.cards[i];
      if (h.cls) { p.cls = id; if (S.starState(p).classes === 0 && S.GALAXY.stars[id + ':0']) { p.stars.push(id + ':0'); p.sfree = (p.sfree || 0) + 1; } c.msg(`You are now a ${S.CLASSES[id].name}. Your future card draws come from the ${S.CLASSES[id].name.toLowerCase()} deck.`, 'good'); }
      else { p.cards.push(id); c.msg(`${S.CARDS[id].name}: ${S.CARDS[id].desc}.`, 'good'); }
      p.draws--; p.hand = null; recalc(c); if (h.cls) c.msg(`Your ${S.CLASSES[id].name} arm is open in the galaxy (J): spend star points there for skills like ${S.ABIL[S.CLASS_ABIL[id]].name}.`, 'good'); return sendProg(c); }
  }
  function youOut(c) { if (c.carry && c.carry.type === 'log') logWoods(c); const hm = c.mount && W.chars.get(c.mount); if (c.inv && c.equip) fitInv(c); return { t: 'you', ways: c.client ? waysOf(c).map(o => [wayKey(o), wayName(o), r2(o.x), r2(o.z), o.type === 'waystone' ? 1 : 0]) : undefined, br: c.breath == null ? undefined : Math.round(c.breath), pull: c.wagon || undefined, haul: hm && hm.wagon ? 1 : undefined, side: c.client ? sideNames(c.name) : undefined, id: c.id, hp: Math.max(0, Math.round(c.hp)), maxHp: c.maxHp, inv: c.inv, equip: c.equip, eqx: c.eqx && Object.keys(c.eqx).length ? c.eqx : undefined, carry: c.carry, flag: Math.ceil(c.flagT), dead: !c.alive, st: c.state, ammoSel: c.ammoSel || null, bm: W.blood ? 1 : 0, fxs: (c.fx || []).filter(f => f.show && f.until > W.clock).map(f => [f.show, Math.ceil(f.until - W.clock), f.flag || '']), missing: [...c.missing], bleed: c.bleed > 0 ? 1 : 0, arrows: c.arrows ? c.arrows.length : 0, grave: graveOut(c), admin: c.admin, buff: c.buff ? { id: c.buff.id, left: Math.ceil(c.buff.until - W.clock), t: c.buff.t } : null, rl: timerOut(c), fed: Math.round(c.fed == null ? 100 : c.fed), ab: abilOut(c), mex: (() => { const h = c.mount && W.chars.get(c.mount); return h && h.exh ? 1 : undefined; })(), night: c.moba || isNight() ? 1 : 0, blood: c.blood || 0, grab: c.grab ? 1 : 0, held: c.heldBy ? 1 : 0 }; }
  /* what the reload wheel shows: [seconds left, full time] for a reload, a bow nock or a spell cooldown */
  function timerOut(c) { const w = c.w; if (!c.loaded && c.reloadT > 0) return [r2(c.reloadT), c.reloadTot || w.reload || c.reloadT]; if (c.nockT > 0) return [r2(c.nockT), c.nockTot || w.nock || c.nockT]; if (c.cd > 0 && w.ranged === 'wand') return [r2(c.cd), c.cdTot || w.cd || c.cd]; return null; }
  function spawnPlayer(cl) {
    const prof = W.profiles[cl.name];
    const pg = progOf(cl.name); if (!pg.race) { pg.race = cl.race || 'human'; const R = S.RACES[pg.race]; for (const a in S.ATTRS) pg.attrs[a] += R.attrs[a] - S.BASE_ATTR; }
    let p = prof && prof.x != null && !(prof.x > S.DUN.x && !dunAt(prof.x) && !S.inMoba(prof.x, prof.z)) ? { x: prof.x, z: prof.z } : S.CITY_MODE ? (() => { const q = S.citySpawn(); return spawnPoint(q.x, q.z, 0, 1.2); })() : S.RACES[pg.race].townBan ? (() => { const a = rand(-1.4, 0.2); return spawnPoint(S.TC.x + Math.cos(a) * 48, S.TC.z + Math.sin(a) * 48, 0, 6); })() : spawnPoint(S.TC.x, S.TC.z, 2.5, 6.5);
    let onDeck = null; if (prof && prof.deck) { const sh = shipByKey(prof.deck.key); if (sh && sh.alive) { onDeck = { id: sh.id, lvl: prof.deck.lvl, lx: prof.deck.lx, lz: prof.deck.lz }; p = { x: sh.x, z: sh.z }; } }
    if (!prof && W.beds[cl.name] && W.structs.get(W.beds[cl.name]) && W.structs.get(W.beds[cl.name]).ship) { const b = W.structs.get(W.beds[cl.name]), sh = shipByKey(b.ship); if (sh && sh.alive) { if (sh.sp === 'galleon') onDeck = { id: sh.id, lvl: 1, lx: b.lx * 0.3, lz: b.lz }; else { const sp = S.boatDeckSpot(sh.sp, b.lvl || 0, b.lx, b.lz, sh.furn || shipExtras(sh)) || [0, -1]; onDeck = { id: sh.id, lvl: b.lvl || 0, lx: sp[0], lz: sp[1] }; } p = { x: sh.x, z: sh.z }; } }
    else if (!prof && W.beds[cl.name]) { const b = W.structs.get(W.beds[cl.name]); if (b && b.built && b.type === 'bed') { p = { x: b.x, z: b.z, y: (b.y || 0) + BUILDS.bed.h }; } else delete W.beds[cl.name]; }   // you wake standing on your bed
    const c = new Char({ kind: 'player', name: cl.name, team: 'player', x: p.x, z: p.z, hp: 130, app: cl.app }); if (p.y != null) { c.y = c.gy = p.y; c.onGround = true; }
    if (prof && prof.equip && prof.equip.pack !== undefined) { const pk = prof.equip.pack; delete prof.equip.pack; if (pk) { const cape = prof.equip.back; prof.equip.back = pk; if (cape) { const k = prof.inv.findIndex(v => !v); if (k >= 0) prof.inv[k] = { id: cape, n: 1 }; else prof.inv.push({ id: cape, n: 1 }); } } }   // packs used to have a slot of their own: now they are worn on the back (a cape that was there goes into the inventory)
    if (prof && prof.equip && prof.equip.back === 'quiver') { prof.equip.back = null; prof.equip.quiver = 'quiver'; if (prof.eqx && prof.eqx.back) { prof.eqx.quiver = prof.eqx.back; delete prof.eqx.back; } }   // quivers used to be worn on the back
    if (prof) { const pn = Math.max(S.invSizeOf(prof.equip), prof.equip && prof.equip.back && S.PACKS[prof.equip.back] ? 0 : 0); c.inv = prof.inv.slice(0, pn); while (c.inv.length < pn) c.inv.push(null); Object.assign(c.equip, prof.equip); c.eqx = prof.eqx || {}; c.carry = prof.carry && prof.carry.type === 'log' ? prof.carry : null; if (prof.carry && prof.carry.type === 'branch') invAdd(c, 'branch', prof.carry.n); c.hp = Math.max(30, prof.hp || 130); if (prof.fed != null) c.fed = prof.fed; }
    c.prog = pg; c.race = pg.race; c.app = Object.assign({}, c.app, { race: pg.race }); c.fx = []; c.acd = {};
    if (S.CITY_MODE && !prof) { const o = cl.outfit && typeof cl.outfit === 'object' ? cl.outfit : {}, R = S.randomOutfit(); for (const sl of ['chest', 'legs', 'feet', 'head']) { const id = o[sl]; c.equip[sl] = id && S.ITEMS[id] && S.ITEMS[id].modern && S.ITEMS[id].slot === sl ? id : sl === 'head' ? null : R[sl]; } }
    if (prof && prof.blood) c.blood = Math.min(BLOOD_MAX, prof.blood);   // a vampire's Blood stacks last until death, not until logout
    if (c.fed == null) c.fed = S.HUNGER.start; hungerStage(c); recalc(c);
    if (cl.race && cl.race !== pg.race) setTimeout(() => c.msg(`${cl.name} is a ${S.RACES[pg.race].name}. A name keeps the race it first played as.`, 'info'), 500);
    c.client = cl; c.admin = !!cl.admin; cl.charId = c.id; addChar(c); if (onDeck && W.chars.get(onDeck.id)) { { const sh = W.chars.get(onDeck.id); if (!S.boatDeckFree(sh.sp, onDeck.lvl, onDeck.lx, onDeck.lz, 0.3)) { const sp = S.boatDeckSpot(sh.sp, onDeck.lvl, 0, onDeck.lvl ? 0 : 1.8) || [0, 0]; onDeck.lx = sp[0]; onDeck.lz = sp[1]; } } deckBoard(c, W.chars.get(onDeck.id), onDeck.lvl, onDeck.lx, onDeck.lz); } applyRingHp(c); send(cl, youOut(c)); sendProg(c); if (prof && prof.companions) for (const cm of prof.companions) spawnCompanion(c, cm); return c;
  }
  /* the world streams in by 50 m chunks around each player: trees, rocks, plants and ground items */
  const CH = 50, CH_LOAD = 110, CH_DROP = 170;   // the camera sees ~40 m and fog ends at 95 m
  const chKey = (x, z) => Math.floor(x / CH) + ',' + Math.floor(z / CH);
  /* which trees, rocks and plants sit in each chunk (built once; regrown rocks are added as they appear) */
  let CHI = null;
  function chunkIndex() { if (CHI) return CHI; CHI = new Map(); const put = (o, f) => { const k = chKey(o.x, o.z); let e = CHI.get(k); if (!e) CHI.set(k, e = { t: [], r: [], p: [] }); e[f].push(o); }; for (const t of W.trees.values()) put(t, 't'); for (const r of W.rocks.values()) put(r, 'r'); for (const p of W.plants.values()) put(p, 'p'); CHI.put = put; return CHI; }
  function chunkSync(cl, force) {
    const c = W.chars.get(cl.charId); if (!c) return; if (!cl.chunks || force) cl.chunks = new Set();
    const want = new Set(), ci = Math.floor(c.x / CH), cj = Math.floor(c.z / CH), R = Math.ceil(CH_LOAD / CH);
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) { const mx = (i + 0.5) * CH, mz = (j + 0.5) * CH; if (Math.hypot(mx - c.x, mz - c.z) < CH_LOAD + CH * 0.71) want.add(i + ',' + j); }
    const add = [...want].filter(k => !cl.chunks.has(k)).map(k => { const [i, j] = k.split(',').map(Number); return [Math.hypot((i + 0.5) * CH - c.x, (j + 0.5) * CH - c.z), k]; }).sort((a, b) => a[0] - b[0]).slice(0, 6).map(q => q[1]), drop = [...cl.chunks].filter(k => { if (want.has(k)) return false; const [i, j] = k.split(',').map(Number); return Math.hypot((i + 0.5) * CH - c.x, (j + 0.5) * CH - c.z) > CH_DROP + CH * 0.71; });
    if (!add.length && !drop.length) return;
    for (const k of add) cl.chunks.add(k); for (const k of drop) cl.chunks.delete(k);
    const A = new Set(add), inA = o => A.has(chKey(o.x, o.z));
    const msg = { t: 'chunk', add, drop, size: CH };
    if (add.length) { msg.trees = []; msg.rocks = []; msg.plants = []; const IX = chunkIndex();
      for (const k of add) { const e = IX.get(k); if (!e) continue; for (const t of e.t) if (W.trees.get(t.id) === t) msg.trees.push(treeOut(t)); for (const r of e.r) if (W.rocks.get(r.id) === r) msg.rocks.push(rockOut(r)); for (const p of e.p) if (W.plants.get(p.id) === p) msg.plants.push(plantOut(p)); }
      msg.items = []; for (const it of W.items.values()) if (inA(it)) msg.items.push(itemOut(it)); }
    send(cl, msg);
  }
  /* creatures far from every player sleep: they keep their place and cost nothing until someone comes near */
  const WAKE_R = 90, LOD_R = 45;
  function stepDormancy() {
    const ps = [...W.chars.values()].filter(c => c.kind === 'player' && c.client);
    for (const c of W.chars.values()) { if (c.client || c.companion || c.heldBy || c.mount || c.rider || c.team === 'warden' || c.side) { c.dorm = false; c.lod = false; continue; } let nd = 1e9; for (const p of ps) { const d = Math.max(Math.abs(p.x - c.x), Math.abs(p.z - c.z)); if (d < nd) nd = d; } c.dorm = c.alive && c.state === 'active' && !(c.burnT > 0) && nd > WAKE_R; c.lod = !c.dorm && nd > LOD_R && !(c.ai && c.ai.target) && !c.poi && !c.fort; if (c.dorm) { c.vx = c.vz = c.dx = c.dz = 0; } }
  }
  function welcome(cl) {
    const chars = [...W.chars.values()].map(c => c.lookOut());
    send(cl, {
      t: 'welcome', s2: cl.s2tok, v: VERSION, protocol: S.PROTOCOL, name: serverName, me: cl.name, forts: fortsOut(), seed: W.seed, pois: W.pois.map(poiOut), time: W.time, dayLen: W.dayLen, wx: wxOut(), tm: W.clock,
      trees: [], rocks: [], items: [], chars, chunk: CH,
      plants: [], structs: [...W.structs.values()].map(structOut), dungeons: [...dungeons.values()].map(dunOut), portals: [...portals.values()].map(portalOut)
    });
  }
  function onMessage(cl, m) {
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello') {
      if (cl.joined || cl.acct) return;
      if (m.protocol !== S.PROTOCOL) { send(cl, { t: 'kick', reason: `Version mismatch. Server is ${VERSION}; update your game.` }); cl.ws.close(); return; }
      const acct = String(m.acct || ''); if (!/^[A-Za-z0-9]{16,64}$/.test(acct)) { send(cl, { t: 'kick', reason: 'Bad account key.' }); cl.ws.close(); return; }
      { const B = W.bans || (W.bans = { accts: {}, ips: {} }), b = B.accts[acct] || (cl.ip && B.ips[cl.ip]); if (b) { send(cl, { t: 'kick', reason: `You are banned from this server${b.reason ? ': ' + b.reason : '.'}` }); log(`banned ${b.names ? b.names.join('/') : acct.slice(0, 6)} tried to join from ${cl.ip || '?'}`); try { cl.ws.close(); } catch (e) { } return; } }
      cl.acct = acct; return sendChars(cl);
    }
    if (!cl.acct) return;
    if (m.t === 'create' || m.t === 'play' || m.t === 'delchar') { if (!cl.joined) charOp(cl, m); return; }
    if (m.t === 'tosel') { if (cl.joined) toSelect(cl); return; }
    if (!cl.joined) return;
    const c = W.chars.get(cl.charId);
    if (m.t === 'respawn') { if (cl.match) return mobaRespawn(cl); if (!c || !c.alive) { if (c) { c.client = null; c.kind = 'corpse'; } spawnPlayer(cl); } return; }
    if (m.t === 'ping') { if (!c || (c.pingAt || 0) > W.clock) return; c.pingAt = W.clock + 0.6; const x = +m.x, z = +m.z; if (!Number.isFinite(x) || !Number.isFinite(z)) return; const o = { t: 'ping', from: cl.name, x: r2(x), z: r2(z) }; const P = partyOf(cl.name); if (P) { for (const n of P.members) sendTo(n, o); } else send(cl, o); return; }
    if (m.t === 'chat') { const text = String(m.text || '').slice(0, 160).trim(); if (text) for (const o of clients) send(o, { t: 'chat', from: cl.name, text, flagged: c && c.flagT > 0 }); return; }
    if (m.t === 'cmd') { command(cl, c, String(m.text || '').trim()); return; }
    if (m.t === 'way') { wayGo(c, m); return; }
    if (m.t === 'mine') { const L = []; for (const b of W.chars.values()) if (isBoat(b) && b.alive && b.owner && sameSide(b.owner, c.name)) L.push([b.sp, r2(b.x), r2(b.z), b.owner === c.name ? 1 : 0]); for (const st of W.structs.values()) if (st.type === 'wagon' && st.built && st.owner && sameSide(st.owner, c.name)) L.push(['wagon', r2(st.x), r2(st.z), st.owner === c.name ? 1 : 0]); for (const it of W.items.values()) if (it.wreck && it.label && it.label.includes(c.name + "'s")) L.push(['wreck', r2(it.x), r2(it.z), 1]); send(cl, { t: 'mine', list: L.slice(0, 60) }); return; }
    if (!c) return;
    if (m.t === 'social') { socialOp(c, m); return; }
    if (m.t === 'trade') { tradeOp(c, m); return; }
    if (m.t === 'store') { storeOp(c, m); return; }
    if (m.t === 'pet') { petOp(c, m); return; }
    if (m.t === 'bed') { bedOp(c, m); return; }
    if (m.t === 'town') { fortOp(c, m); return; }
    if (m.t === 'tower') { towerOp(c, m); return; }
    if (m.t === 'pen') { penOp(c, m); return; }
    if (m.t === 'guild') { guildOp(c, m); return; }
    if (m.t === 'shop') { shopOp(c, m); return; }
    if (m.t === 'lvl') { const c = W.chars.get(cl.charId); if (c && c.alive) lvlOp(c, m); return; }
    if (m.t === 'lane') { if (cl.joined) laneOp(cl, m); return; }
    if (m.t === 'mspend') { if (cl.match) mobaSpend(cl, m.i | 0); return; }
    if (m.t === 'abil') { const c = W.chars.get(cl.charId); if (c && c.prog && [0, 1, 2, 3, 4, 5, 6].includes(m.slot) && (m.slot < 5 || c.moba)) useAbility(c, m.slot); return; }
    if (m.t === 'talk') { const c = W.chars.get(cl.charId); if (!c || !TALK) return;
      if (m.op === 'open') TALK.open(c, m.id | 0); else if (m.op === 'say') TALK.say(c, m.text); else if (m.op === 'typing') TALK.typing(c); else if (m.op === 'bye') TALK.close(c); return; }
    if (m.t === 'city') { const c = W.chars.get(cl.charId); if (!c || !ECON) return;
      if (m.op === 'atm') ECON.atm(c, m.dir === 'dep' ? 'dep' : 'wd', m.amt); else if (m.op === 'work') ECON.work(c); else if (m.op === 'buy') ECON.buy(c); else if (m.op === 'phone') { c.phone = !!m.on; } return; }
    if (m.t === 'in') {
      const I = c.inp; if (Number.isFinite(m.seq) && m.seq <= I.seq && I.seq - m.seq < 60) return; I.mx = clamp(+m.mx || 0, -1, 1); I.mz = clamp(+m.mz || 0, -1, 1); I.run = !!m.run; I.dv = m.dv > 0 ? 1 : m.dv < 0 ? -1 : 0; if (Number.isFinite(m.yaw)) I.yaw = m.yaw;
      I.blk = !!m.blk; I.bdir = DIRS.includes(m.bdir) ? m.bdir : I.bdir; if (Number.isFinite(m.seq)) I.seq = m.seq; I.fw = m.fw > 0 ? 1 : m.fw < 0 ? -1 : 0; I.steer = Number.isFinite(m.steer) ? m.steer : null;
      if (m.sail !== undefined && c.mount) { const b = W.chars.get(c.mount); if (b && isBoat(b) && b.rider === c.id && S.BOATS[b.sp].sails) b.sail = clamp(m.sail | 0, 0, 2); }
      c.crouch = !!m.crouch && c.state === 'active' && !c.mount && !c.sleep;
      if (m.kick && c.alive && c.state === 'active' && shoveBoat(c)) m.kick = 0;
      if (c.car) { if (CARS) CARS.input(c, clamp(+m.th || 0, -1, 1), clamp(+m.st || 0, -1, 1), m.hb ? 1 : 0); if (m.horn && W.clock - (c.hornT || 0) > 0.25) { c.hornT = W.clock; ev({ k: 'horn', v: c.car }); } m.jump = 0; m.roll = 0; m.kick = 0; m.atk = 0; m.arm = undefined; I.mx = I.mz = 0; }
      if (c.mount) { m.jump = 0; m.roll = 0; m.kick = 0; } if (c.deck) { if (m.jump && c.state === 'active' && c.frozenT <= 0) deckJump(c, +m.fx || 0, +m.fz || 0); m.jump = 0; m.roll = 0; }
      if (c.sleep && (Math.abs(I.mx) + Math.abs(I.mz) > 0.2 || m.atk || m.jump || m.roll)) { wake(c); m.jump = 0; m.roll = 0; }
      if (c.state === 'active' && c.frozenT <= 0) {
        c.faceYaw = I.yaw;
        if (Number.isFinite(m.ax) && Number.isFinite(m.az)) { c.aimX = m.ax; c.aimY = Number.isFinite(m.ay) ? m.ay : 1.1; c.aimZ = m.az; c.aimId = Number.isInteger(m.aid) ? m.aid : 0; }
        if (m.atk && DIRS.includes(m.atk)) startAttack(c, m.atk);
        if (m.rel) { fishRelease(c); c.c.held = false; if (c.drawing) rangedRelease(c); c.wantCast = false; }
        if (m.feint) feint(c);
        if (m.arm !== undefined) setArmed(c, !!m.arm);
        if (m.roll) startRoll(c, m.roll);
        if (m.kick && !c.climb && !c.roll && c.kickT < 0 && !c.missing.has('legR') && !c.missing.has('shinR') && !c.carry && c.sta >= 6) { c.kickT = 0; c.kicked = false; c.spend(STA.kick); }
        if (m.jump && !c.climb && !c.mount && !c.carry && c.y < S.WL + 1.2) for (const b of charsNear(c.x, c.z, 16)) if (isGalleon(b) && b.alive && (!b.owner || sameSide(b.owner, c.name)) && ladderNear(b, c.x, c.z)[0] < 1.7) { galleonBoard(c, b); m.jump = 0; break; }
        if (m.jump && c.swim && !c.climb && !c.mount && c.state === 'active' && tryClimb(c, +m.fx || 0, +m.fz || 0, true)) m.jump = 0;
        if (m.jump && !c.roll && !c.climb && !c.swim && c.y <= c.gy + 0.02 && c.sta >= 6 && !tryClimb(c, +m.fx || 0, +m.fz || 0) && !c.missing.has('legL') && !c.missing.has('legR') && !c.missing.has('shinL') && !c.missing.has('shinR')) { c.vy = STA.jumpVel * (c.carry && c.carry.type === 'log' ? (c.carry.n > 1 ? 0.45 : 0.6) : 1) * (1 + ((c.mods && c.mods.jump) || 0)); c.spend(STA.jump); c.band = null; }
        if (m.use) useAction(c, 'use'); if (m.gather) useAction(c, 'gather'); if (m.drop) dropAction(c, m.drop === 'all');
      }
      return;
    }
    if (m.t === 'inv') { invOp(c, m); return; }
    if (m.t === 'craft') { craft(c, m.id, m.n); return; }
    if (m.t === 'place') { placeBuild(c, m); return; }
    if (m.t === 'fire') { fireOp(c, m); return; }
    if (m.t === 'take') { const it = W.items.get(m.id); if (!it || !c.alive || c.state !== 'active' || Math.hypot(it.x - c.x, it.z - c.z) > 2.6 || Math.abs(it.y - c.y) > 1.6) return; if (it.type.startsWith('carcass_') && ITEMS[it.type] && ITEMS[it.type].heavy) return useAction(c); return takeItem(c, it, m.idx == null ? 'all' : m.idx); }
    if (m.t === 'unbuild') { unbuild(c, W.structs.get(m.id)); return; }
  }
  function sanitizeApp(a) { a = a || {}; return { race: S.RACES[a.race] ? a.race : undefined, wolf: a.wolf ? 1 : undefined, skin: Number.isInteger(a.skin) ? a.skin : pick(SKINS), hair: Number.isInteger(a.hair) ? a.hair : pick(HAIRS), hairStyle: clamp(a.hairStyle | 0, 0, 2), beard: !!a.beard }; }
  /* ---------------- who is on, and the door: a list of everyone connected with every character on their account, kick and ban ---------------- */
  function playersOut(cl) {
    const B = W.bans || (W.bans = { accts: {}, ips: {} }), L = [];
    for (const o of clients) { if (!o.acct) continue; const c = o.joined ? W.chars.get(o.charId) : null, names = acctChars(o.acct);
      L.push({ k: o.acct.slice(0, 8), name: o.joined ? o.name : '', me: o === cl ? 1 : 0, adm: o.admin ? 1 : 0, ip: o.ip || '', chars: names.map(n => ({ n, lvl: (W.progress[n] || {}).lvl || 1, race: (W.progress[n] || {}).race || 'human' })), at: c ? (c.moba ? 'in the Lane' : c.x > S.DUN.x ? 'in a dungeon' : S.hexRefAt(c.x, c.z) + ' (' + Math.round(c.x) + ', ' + Math.round(c.z) + ')') : 'choosing a character', hp: c ? Math.round(c.hp) + '/' + Math.round(c.maxHp) : '' }); }
    const bans = Object.entries(B.accts).map(([k, b]) => ({ k: k.slice(0, 8), names: b.names || [], ip: b.ip || '', by: b.by || '', at: b.at || 0, reason: b.reason || '' }));
    send(cl, { t: 'plist', L, bans });
  }
  /* find an account by the first letters of its key, or by any character name on it (online or not) */
  function acctFind(q) { q = String(q || ''); if (!q) return null; const lo = q.toLowerCase(); for (const a in W.accounts) if (a.slice(0, 8) === q) return a; for (const o of clients) if (o.acct && (o.acct.slice(0, 8) === q || (o.name && o.name.toLowerCase() === lo))) return o.acct; for (const a in W.accounts) if ((W.accounts[a] || []).some(n => n.toLowerCase() === lo)) return a; return null; }
  function bootAcct(acct, reason) { let n = 0; for (const o of [...clients]) if (o.acct === acct) { send(o, { t: 'kick', reason }); n++; setTimeout(() => { try { o.ws.close(); } catch (e) { } }, 150); } return n; }
  function command(cl, c, text) {
    const out = lines => send(cl, { t: 'con', lines: [].concat(lines) });
    if (!cl.admin) {
      if (text === ADMIN_CODE) { cl.admin = true; if (c) { c.admin = true; c.youDirty = true; } out(['Access granted.', ...HELP]); log(`${cl.name} unlocked the debug console`); }
      else out('Locked. Enter the access code.');
      return;
    }
    const [cmd, ...args] = text.split(/\s+/); const a0 = args[0], n = Math.min(30, Math.max(1, parseInt(args[1] || args[0]) || 1));
    switch ((cmd || '').toLowerCase()) {
      case 'help': case '?': return out(HELP);
      case 'spawn': {
        if (SPECIES[a0]) { const cnt = Math.min(20, Math.max(1, parseInt(args[1]) || 1)); for (let i = 0; i < cnt; i++) { const p = spawnPoint(c ? c.x : 0, c ? c.z : 0, 4, 9); spawnAnimal(a0, p.x, p.z); } return out(`Spawned ${cnt} ${SPECIES[a0].name.toLowerCase()}${cnt > 1 ? 's' : ''}.`); }
        if (!PRESETS[a0] || a0 === 'townsfolk') return out('Usage: spawn <civ|guard|bandit|knight|archer|mage|chicken|rabbit|deer|lion|horse> [count]');
        const cnt = Math.min(30, Math.max(1, parseInt(args[1]) || 1)); const ox = c ? c.x : 0, oz = c ? c.z : 0;
        for (let i = 0; i < cnt; i++) { const p = spawnPoint(ox, oz, 6, 12); spawnNpc(a0, p.x, p.z); }
        return out(`Spawned ${cnt} ${a0}${cnt > 1 ? 's' : ''}.`);
      }
      case 'give': {
        if (!c || !c.alive) return out('You need to be alive.');
        if (a0 === 'log' || /^log_/.test(a0 || '')) { const w0 = a0 === 'log' ? args[1] : a0.slice(4), wd = S.WOODS[w0] ? w0 : 'oak'; dropCarry(c); c.carry = { type: 'log', n: 1, wood: wd }; c.youDirty = true; return out(`Now carrying a ${wd} log (logs are carried in your arms, not kept in your bags).`); }
        if (!ITEMS[a0]) return out('Unknown item. Items: ' + Object.keys(ITEMS).join(', ') + ', branch, log');
        const left = invAdd(c, a0, Math.min(99, parseInt(args[1]) || 1)); return out(left ? `Inventory full (${left} not given).` : `Gave ${a0}.`);
      }
      case 'heal': if (c && c.alive) { c.hp = c.maxHp; c.missing.clear(); c.bleed = 0; if (c.state === 'down' || c.state === 'kd') { c.state = 'active'; c.youDirty = true; ev({ k: 'up', t: c.id }); } lookChanged(c); ev({ k: 'heal', id: c.id }); return out('Healed.'); } return out('You need to be alive.');
      case 'raid': { const names = RAID_LV.map(q => q.n.toLowerCase()), want = String(a0 || '').toLowerCase(); let i = names.indexOf(want); if (i < 0 && /^[1-5]$/.test(want)) i = +want - 1; if (want === 'off') { W.raidNext = 0; W.forceBlood = false; return out('Next night is an ordinary night again.'); } if (i < 0) return out('Usage: raid <' + names.join('|') + '|off>   sets how hard the raid on the next night is.');
        W.raidNext = i; W.forceBlood = true; const any = banners().length || FORTS.some(F => W.forts[F.id].owner); return out(`Next night: a ${RAID_LV[i].n.toLowerCase()} raid (${RAID_LV[i].waves} waves, about ${RAID_LV[i].k}x the numbers).` + (any ? '' : ' Nobody holds a settlement or a fort to be raided yet: the dead will only roam thicker.') + (isNight() ? ' It is night already, so it comes with the next nightfall.' : '')); }
      case 'boats': { if (String(a0 || '').toLowerCase() !== 'clear') return out('Usage: boats clear (removes every boat and ship in the world, with what is aboard)'); let n = 0; for (const b of [...W.chars.values()]) { if (!isBoat(b)) continue; for (const c of W.chars.values()) { if (c.deck && c.deck.id === b.id) leaveDeck(c); if (c.mount === b.id) dismount(c, true); } if (b.key) for (const st of [...W.structs.values()]) if (st.ship === b.key) { W.structs.delete(st.id); ev({ k: 'sgone', id: st.id }); for (const [nm, id] of Object.entries(W.beds)) if (id === st.id) delete W.beds[nm]; } removeChar(b); n++; } for (const it of [...W.items.values()]) if (it.wreck) removeItem(it); return out(`Removed ${n} boat${n === 1 ? '' : 's'} and every wreck.`); }
      case 'weather': { const k = String(a0 || '').toLowerCase(); if (!S.WEATHERS.includes(k)) return out('Usage: weather <' + S.WEATHERS.join('|') + '>'); setWeather(k, 6); return out(`Weather: ${k} for the next six minutes.`); }
      case 'season': { const i = S.SEASONS.map(q => q.toLowerCase()).indexOf(String(a0 || '').toLowerCase()); if (i < 0) return out('Usage: season <spring|summer|autumn|winter>'); W.seasonOff = ((i - S.seasonOf(W.nightN || 0)) % 4 + 4) % 4; W.wxSeason = undefined; stepWeather(); sendTime(); return out(`It is ${S.SEASONS[i].toLowerCase()} now.`); }
      case 'lane': { const cl = c && c.client; if (!cl) return;
        if (a0 === 'leave') { if (!cl.match) return out('You are not in the lane.'); mobaLeave(cl, 'You left the match.'); return; }
        if (a0 === 'end') { mobaEnd(); return out('The match is ended.'); }
        if (a0 === 'win') { if (!Match) return out('No match.'); const side = (args[1] || '').toUpperCase() === 'B' ? 'A' : 'B', core = W.structs.get(Match.core[side]); if (core) towerRuin(core, 'attack', c); return out(`${mobaName(side)}'s keep is brought down.`); }
        const side = (a0 || '').toUpperCase(), cls = (S.CLASSES[a0] ? a0 : args[1]) || ''; const why = mobaJoin(cl, side === 'A' || side === 'B' ? side : '', cls); if (!why && a0 !== 'solo' && args[1] !== 'solo') mobaBots(); return why ? out(why) : undefined; }
      case 'wardens': { const H = W.hw; if (a0 === 'reset') { hwWipe(); return out('The Hearthwardens are gone. A new band will come shortly.'); } if (!H || H.dead) return out('No Hearthwarden camp right now' + (H ? ` (a band arrives in ${Math.max(0, Math.round(H.again - W.clock))} s).` : '.'));
        if (a0 === 'raid') { H.raidAt = 0; H.raidNow = true; return out('A war party will set out if a player of level 3 or more is in reach.'); }
        if (a0 === 'gift') { for (const [k, n] of [['log', 30], ['branch', 60], ['stone', 50], ['fiber', 80], ['plank_oak', 40]]) hwStockAdd(k, n); return out('Their store has been filled.'); }
        if (a0 === 'forgive') { H.kos = {}; return out('The Hearthwardens have forgotten every grudge.'); }
        if (a0 === 'come') { H.backAt = 0; return out('The next newcomer will arrive now, if there is a bed for them.'); }
        const st = hwSite(), B = st && BUILDS[st.type], inv = hwInv();
        out(`Hearthwardens in ${S.hexRefAt(H.x, H.z)} (${Math.round(H.x)}, ${Math.round(H.z)}), ${Math.round(H.age / 60)} min old, step ${H.pi}/${HW_PLAN.length}` + (st ? `: building a ${B.name.toLowerCase()} (${Object.keys(B.needs).map(k => `${st.have[k] || 0}/${B.needs[k]} ${k}`).join(', ')})` : H.pi >= HW_PLAN.length ? ': camp finished' : ': no site'));
        out('Kill on sight: ' + (Object.keys(H.kos || {}).join(', ') || 'nobody'));
        out(`It is ${isNight() ? 'night' : 'day'} (${W.time.toFixed(1)}h). Stations: fire ${hwBuilt(H.fire) ? 'yes' : 'NO'}, table ${hwBuilt(H.table) ? 'yes' : 'NO'}, saw ${hwBuilt(H.saw) ? 'yes' : 'NO'}, stockpile ${hwBuilt(H.sp) ? 'yes' : 'NO'}, gate ${hwBuilt(H.gate) ? 'yes' : 'no'}, kiln ${hwBuilt(H.kiln) ? 'yes' : 'no'}, furnace ${hwBuilt(H.furnace) ? 'yes' : 'no'}, anvil ${hwBuilt(H.anvil) ? 'yes' : 'no'}. Site id ${H.site || 0}${H.site && !W.structs.get(H.site) ? ' (MISSING)' : ''}, next: ${H.pi < HW_PLAN.length ? HW_PLAN[H.pi].join(' ') : 'none'}.`);
        for (const m of hwMembers()) { const j = m.ai.job, t = m.ai.target; out(`  ${m.name} #${m.hw} ${Math.round(m.hp)}hp, ${Math.round(Math.hypot(m.x - H.x, m.z - H.z))}m out, holds ${m.equip.main || 'nothing'}, ${m.sleep ? 'asleep' : t ? 'fighting ' + (t.name || t.sp || '?') : j ? 'job ' + (j.site ? 'site' : j.make ? 'make ' + j.make : j.stock ? 'stock' : j.patrol ? 'patrol' : j.clear ? 'clear' : j.farm ? 'farm' : j.till ? 'till' : j.dump ? 'dump' : Object.keys(j).slice(0, 3).join('/')) + ' ' + JSON.stringify(j.needs || {}) + ' for ' + Math.round(W.clock - j.born) + 's' : 'idle'}, swing state ${m.c.st}${m.hwRaid ? ', raiding' : ''}${m.dormant ? ', DORMANT' : ''}${m.ai.constructor.name !== 'FighterAI' ? ', ai ' + m.ai.constructor.name : ''}`); }
        out('Store: ' + (Object.keys(inv).map(k => `${inv[k]} ${k}`).join(', ') || 'empty') + ` · cabins ${(H.beds || []).length} · plots ${hwPlots().length} (${hwPlots().filter(q => q.crop).length} sown)` + ((H.clear || []).length ? ` · clearing ${H.clear.length} thing(s) off the next site` : ''));
        for (const c of hwMembers()) { const j = c.ai.job; out(`${c.name} [${c.equip.main || 'bare hands'}${c.equip.chest ? ', clothed' : ''}${invCount(c, 'shortbow') || c.equip.main === 'shortbow' ? ', bow + ' + invCount(c, 'arrow_crude') + ' arrows' : ''}] ${c.sleep ? 'asleep' : c.hwRaid ? 'on a war party' : c.ai.target ? 'fighting' : !j ? 'idle' : j.dump ? 'putting things away' : (j.make ? 'making ' + j.make : j.fuel ? 'feeding the fire' : j.clear ? 'clearing a ' + j.ck : j.farm ? { till: 'tilling', sow: 'sowing', reap: 'reaping' }[j.farm] : j.replant ? 'planting trees' : j.site ? 'building' : 'stocking up') + ': ' + Object.keys(j.needs).map(k => `${hwHeld(c, k)}/${j.needs[k]} ${k}`).join(', ') + (j.tg ? ` (at a ${j.tg.kind})` : '')}`); }
        return; }
      case 'bloodmoon': { if (W.blood) { endBlood(); return out('Blood moon ended.'); } W.forceBlood = true; if (isNight()) W.wasNightBM = false; else { W.time = 20.6; sendTime(); } return out('The blood moon rises.'); }
      case 'time': { const h = parseFloat(a0); if (!(h >= 0 && h < 24)) return out('Usage: time <0-24>'); W.time = h; sendTime(); return out(`Time set to ${h}:00.`); }
      case 'daylen': { const m = parseFloat(a0); if (!(m >= 1 && m <= 240)) return out('Usage: daylen <minutes 1-240>'); W.dayLen = m * 60; sendTime(); return out(`A full day now lasts ${m} minutes.`); }
      case 'bag': { if (!c) return out('No character.'); const L = [...W.items.values()].filter(i => i.type === 'bag' && i.ownerName === c.name && !i.chest).sort((p, q) => (q.born || 0) - (p.born || 0)); if (!L.length) return out('You have no loot bag lying around.'); const b = L[0], f = frontPos(c, 0.9); b.x = f.x; b.z = f.z; b.y = S.terrainH(f.x, f.z) + 0.07; b.vx = b.vy = b.vz = 0; b.rest = true; b.born = W.clock; ev({ k: 'item', i: itemOut(b) }); return out(`Brought your bag (${b.inv.length} stacks) to you${L.length > 1 ? `; ${L.length - 1} older bag${L.length > 2 ? 's' : ''} still out there` : ''}.`); }
      case 'dungeon': { if (!c) return out('No character.'); const t = clamp(parseInt(a0) || 1, 1, 5); invAdd(c, 'portal_key_' + t, 1); c.youDirty = true; return out(`Gave a tier ${t} portal key. Use it from your bags.`); }
      case 'xp': { if (!c) return out('No character.'); const v = parseInt(a0); if (!(v > 0)) return out('Usage: xp <amount>'); gainXp(c, v / (1 + ((c.mods && c.mods.xp) || 0)), 'admin', true); return out(`Gave ${v} XP.`); }
      case 'feed': { if (!c) return out('No character.'); const v = parseFloat(a0); if (!(v >= 0 && v <= 100)) return out('Usage: feed <0-100>'); c.fed = v; hungerStage(c); c.youDirty = true; return out(`Hunger set to ${v}.`); }
      case 'perf': {
        const o = {}; for (const k in PROF.sum) o[k] = (PROF.sum[k] / Math.max(1, PROF.n)).toFixed(2) + '/' + PROF.max[k].toFixed(1);
        const mu = process.memoryUsage(), MB = v => (v / 1048576).toFixed(0);
        out(`tick ms avg/max over ${PROF.n} ticks (${PROF.slow || 0} over 33 ms): ` + JSON.stringify(o) + ` · ${W.chars.size} chars, ${[...W.chars.values()].filter(c => !c.dorm).length} awake`);
        out(`stalls: worst event-loop delay ${loopMon ? (loopMon.max / 1e6).toFixed(0) : '?'} ms (p99 ${loopMon ? (loopMon.percentile(99) / 1e6).toFixed(0) : '?'}) · GC ${GCS.n} runs, ${GCS.ms.toFixed(0)} ms total, worst ${GCS.max.toFixed(0)} ms` + (GCS.big.length ? ` · big pauses: ${GCS.big.join(', ')}` : ''));
        out(`memory: heap ${MB(mu.heapUsed)}/${MB(mu.heapTotal)} MB, process ${MB(mu.rss)} MB · machine ${MB(os.freemem())} MB free of ${MB(os.totalmem())} MB, load ${os.loadavg().map(v => v.toFixed(2)).join(' ')}`);
        if (PROF.spikes && PROF.spikes.length) out('slow ticks: ' + PROF.spikes.slice(-6).map(p => `${p.at}s ${p.ms}ms ` + Object.keys(p).filter(k => k !== 'at' && k !== 'ms').map(k => k + ' ' + p[k]).join(' ')).join(' | '));
        PROF.sum = {}; PROF.max = {}; PROF.n = 0; PROF.slow = 0; PROF.spikes = []; GCS.n = 0; GCS.ms = 0; GCS.max = 0; GCS.big = []; if (loopMon) loopMon.reset(); return;
      }
      case 'tp': { const x = parseFloat(args[0]), z = parseFloat(args[1]); if (!c || !Number.isFinite(x) || !Number.isFinite(z)) return out('Usage: tp <x> <z>'); c.x = S.clampWX(x, 1); c.z = S.clampWZ(z, 1); ev({ k: 'tp', id: c.id }); return out(`Teleported to ${x}, ${z}.`); }
      case 'kill': {
        let k = 0; for (const t of W.chars.values()) { if (!t.alive) continue; if (a0 === 'npcs' ? t.kind !== 'player' : a0 && t.name.toLowerCase() === args.join(' ').toLowerCase()) { die(t, null, 0, 0, 2); k++; } }
        return out(k ? `Killed ${k}.` : 'Usage: kill npcs | kill <name>');
      }
      case 'clear': { let k = 0; for (const t of [...W.chars.values()]) if (!t.alive && !(t.client && W.chars.get(t.client.charId) === t)) { removeChar(t); k++; } ev({ k: 'clear' }); return out(`Removed ${k} bodies.`); }
      case 'regrow': {
        const g = S.genWorld(W.seed); for (const t of W.trees.values()) t.dead = true; W.trees.clear(); W.rocks.clear(); grid.clear();
        for (const t of g.trees) addTree(Object.assign(t, { st: 'stand' })); for (const r of g.rocks) addRock(r);
        for (const g2 of [S.genSea(W.seed), S.genWest(W.seed)]) { for (const t of g2.trees) { delete t.isle; addTree(Object.assign(t, { id: newId(), st: 'stand' })); } for (const r of g2.rocks) { delete r.isle; addRock(Object.assign(r, { id: newId() })); } }
        for (const st of W.structs.values()) gridAdd(st); addTownColliders(); NAV.dirty = true; NAV.lastBuild = -9;
        for (const p of W.plants.values()) { p.ripe = true; }
        for (const cl2 of clients) send(cl2, { t: 'world', trees: [...W.trees.values()].map(treeOut), rocks: [...W.rocks.values()].map(rockOut), plants: [...W.plants.values()].map(plantOut) });
        return out('Forest and rocks regrown.');
      }
      case 'build': { if (!c) return; let k = 0; for (const st of [...W.structs.values()]) if (!st.built && Math.hypot(st.x - c.x, st.z - c.z) < 12) { st.built = true; NAV.dirty = true; st.have = Object.assign({}, BUILDS[st.type].needs); if (BUILDS[st.type].prefab) { expandPrefab(st, c); k++; continue; } if (BUILDS[st.type].boat) { launchBoat(st, c); k++; continue; } if (isPiece(st)) addPieceBoxes(st); ev({ k: 'struct', s: structOut(st) }); k++; } return out(`Finished ${k} construction site${k === 1 ? '' : 's'} near you.`); }
      case 'unbuild': { if (!c) return; const st = nearStruct(c, 3); if (!st) return out('No structure within 3 m.'); W.structs.delete(st.id); if (W.beds[c.name] === st.id) delete W.beds[c.name]; NAV.dirty = true; ev({ k: 'sgone', id: st.id }); return out('Removed.'); }
      case 'camps': { return out((W.pois || []).map(p => `${p.id} ${p.type} at ${p.x}, ${p.z} — ${p.state}`).join('\n')); }
      case 'kit': {
        if (!c || !c.alive) return out('You need to be alive.'); const list = S.KITS[a0]; if (!list) return out('Usage: kit <weapons|armor|supplies|smith>');
        const b = spawnItem('bag', c.x + Math.sin(c.yaw) * 0.9, 0.8, c.z + Math.cos(c.yaw) * 0.9, 0, 1, 0); b.inv = list.map(e => Array.isArray(e) ? { id: e[0], n: e[1] } : { id: e, n: 1 }); b.owner = c.name; b.ownerName = c.name; b.ownerFlagged = false; ev({ k: 'item', i: itemOut(b) });
        return out(`Dropped a bag with ${list.length} ${a0} at your feet. Press F on it to pick what you want.`);
      }
      case 'lootrain': { const ox = c ? c.x : 0, oz = c ? c.z : 0; const all = S.KITS.weapons.concat(S.KITS.armor); for (let i = 0; i < 8; i++) { const it = spawnItem(pick(all), ox + rand(-3, 3), rand(6, 9), oz + rand(-3, 3), rand(-1, 1), 0, rand(-1, 1)); it.single = true; } return out('Loot falls from the sky.'); }
      case 'battle': {
        const ox = c ? c.x : 0, oz = c ? c.z : 0; const a = spawnPoint(ox, oz, 12, 15);
        for (let i = 0; i < 6; i++) { const p = spawnPoint(a.x, a.z, 0, 3); spawnNpc(pick(['bandit', 'bandit', 'knight', 'archer', 'mage']), p.x, p.z); const q = spawnPoint(ox, oz, 2, 5); spawnNpc('guard', q.x, q.z); }
        return out('Six raiders against six guards. Fight!');
      }
      case 'players': playersOut(cl); return out(`${[...clients].filter(o => o.joined).length} playing, ${[...clients].filter(o => o.acct && !o.joined).length} choosing a character.`);
      case 'kickp': { const acct = acctFind(args.join(' ')); if (!acct) return out('No such player.'); if (acct === cl.acct) return out('That is you.'); const n = bootAcct(acct, 'You were removed from the server by an admin.'); log(`${cl.name} kicked ${acctChars(acct).join('/')}`); playersOut(cl); return out(n ? `Kicked ${acctChars(acct).join(', ') || acct.slice(0, 8)}.` : 'They are not connected.'); }
      case 'ban': { const B = W.bans || (W.bans = { accts: {}, ips: {} }), acct = acctFind(a0); if (!acct) return out('No such player. Use a character name (online or not) or the key shown in the Players tab.'); if (acct === cl.acct) return out('You cannot ban yourself.');
        const on = [...clients].find(o => o.acct === acct), ip = on && on.ip, names = acctChars(acct), reason = args.slice(1).join(' ').slice(0, 120), rec = { names, ip: ip || '', by: cl.name, at: Date.now(), reason };
        B.accts[acct] = rec; if (ip && ip !== cl.ip && ip !== '127.0.0.1' && ip !== '::1') B.ips[ip] = rec; bootAcct(acct, `You are banned from this server${reason ? ': ' + reason : '.'}`); log(`${cl.name} banned ${names.join('/')} (${ip || 'no address'})${reason ? ': ' + reason : ''}`); playersOut(cl);
        return out(`Banned ${names.join(', ') || acct.slice(0, 8)}${ip && B.ips[ip] ? ' and their address' : ''}. Every character on that account is shut out.`); }
      case 'unban': { const B = W.bans || (W.bans = { accts: {}, ips: {} }), lo = args.join(' ').toLowerCase(); let n = 0; for (const k of Object.keys(B.accts)) { const b = B.accts[k]; if (k.slice(0, 8) === args[0] || (b.names || []).some(x => x.toLowerCase() === lo)) { if (b.ip) delete B.ips[b.ip]; delete B.accts[k]; n++; } } if (n) log(`${cl.name} unbanned ${lo}`); playersOut(cl); return out(n ? `Unbanned ${args.join(' ')}.` : 'No ban by that name.'); }
      case 'bans': { const B = W.bans || { accts: {} }, L = Object.values(B.accts); return out(L.length ? L.map(b => `${(b.names || []).join(', ') || '(no characters)'} — by ${b.by || '?'}${b.reason ? ', ' + b.reason : ''}${b.ip ? ', address too' : ''}`) : 'Nobody is banned.'); }
      case 'totems': { const L = [...W.structs.values()].filter(st => st.type === 'death_totem'); if (/clear/.test(text)) { for (const st of L) { W.structs.delete(st.id); gridRemovePt(st); ev({ k: 'sgone', id: st.id }); } return out(`Removed ${L.length} death totem${L.length === 1 ? '' : 's'}.`); } return out(L.length ? L.map(st => `${st.owner}: ${st.xp || 0} xp at ${Math.round(st.x)}, ${Math.round(st.z)} (${S.hexRefAt(st.x, st.z)})`).join('\n') : 'No death totems stand.'); }
      case 'tame': { if (!c) return; let best = null, bd = 6; for (const a of W.chars.values()) if (a.sp && a.alive) { const d = Math.hypot(a.x - c.x, a.z - c.z); if (d < bd) { bd = d; best = a; } } if (!best) return out('No animal within 6 m.'); best.owner = c.name; best.team = 'pet'; best.ai.follow = true; best.ai.mode = 'idle'; best.ai.target = null; lookChanged(best); return out(`Tamed the ${SPECIES[best.sp].name.toLowerCase()}.`); }
      case 'levelup': { if (!c || !c.prog) return out('No character.'); const p = c.prog, n = Math.max(1, Math.min(100, parseInt(a0) || 1)); let up = 0; while (up < n && p.lvl < XPL.max) { p.lvl++; p.pts++; p.draws++; up++; } if (!up) return out(`Already at the top level (${XPL.max}).`); p.xp = 0; ev({ k: 'lvlup', id: c.id, lvl: p.lvl }); c.hp = c.maxHp; c.youDirty = true; sendProg(c); return out(`Level ${p.lvl}: ${p.pts} attribute point${p.pts === 1 ? '' : 's'}, ${p.draws} card draw${p.draws === 1 ? '' : 's'}.`); }
      case 'clearbags': { let k = 0; for (const it of [...W.items.values()]) if (it.type === 'bag') { removeItem(it); k++; } return out(`Removed ${k} loot bag${k === 1 ? '' : 's'}.`); }
      case 'resetworld': {
        if (a0 !== 'confirm') return out('This wipes the entire world: every structure, item, NPC and player inventory. Type: resetworld confirm');
        log(`${cl.name} reset the world`); resetWorld(); return;
      }
      case 'flag': if (c) { flag(c, 'debug'); return out('Flagged.'); } return;
      case 'unflag': if (c) { c.flagT = 0; c.youDirty = true; ev({ k: 'flag', id: c.id, on: 0 }); return out('Flag cleared.'); } return;
      case 'save': save(); return out(savePath ? 'World saved.' : 'This server has no save file.');
      case 'who': return out([...clients].filter(o => o.joined).map(o => { const cc = W.chars.get(o.charId); return `${o.name}${cc ? ` @ ${cc.x.toFixed(0)},${cc.z.toFixed(0)}` : ''}${o.admin ? ' (admin)' : ''}`; }));
      case 'pos': return out(c ? `You are at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}` : '');
      default: return out(`Unknown command "${cmd}". Type help.`);
    }
  }
  const HELP = [
    'Commands:',
    '  spawn <civ|guard|bandit|knight|archer|mage> [count]   spawn NPCs near you',
    '  spawn <chicken|rabbit|deer|lion|horse> [count]        spawn animals near you',
    '  players                                   who is connected, with every character on their account (also the Players tab)',
    '  kickp <name>                              disconnect a player',
    '  ban <name> [reason]                       ban a player: every character on their account, and their address',
    '  unban <name>   ·   bans                   lift a ban   ·   list the bans',
    '  totems [clear]                            list the death totems that stand (whose, how much, where), or remove them all',
    '  tame                                      tame the nearest animal',
    '  kit <weapons|armor|supplies|smith>            drop a bag of weapons, armor or bandages and food',
    '  lootrain / battle                         rain random gear / raiders vs guards',
    '  raid <basic|hard|brutal|nightmare|insane|off>  how hard the raid on the next night is',
    '  weather <clear|rain|storm|snow|blizzard> / season <spring|summer|autumn|winter>',
    '  give <item> [count]                       e.g. give sword, give stone 10, give log, give branch 12',
    '  heal                                      full health and limbs back',
    '  time <0-24> / daylen <minutes>            set time of day / day length',
    '  tp <x> <z> / pos                          teleport / show position',
    '  bag                                       bring your latest death bag to you',
    '  feed <0-100>                              set how full you are',
    '  xp <amount>                               give yourself experience',
    '  dungeon <1-5>                             give yourself a portal key',
    '  kill npcs | kill <name>                   kill characters',
    '  clear                                     remove dead bodies',
    '  regrow                                    regrow all trees and rocks',
    '  build / unbuild                           finish nearby sites / remove the nearest structure',
    '  clearbags                                 remove every loot bag',
    '  resetworld confirm                        wipe and regenerate the whole world',
    '  flag / unflag                             toggle your criminal flag',
    '  who / save                                list players / save the world',
    '  perf / copy                               performance report (copied to the clipboard by itself) / copy everything in this console'
  ];
  function resetWorld() {
    W.chars.clear(); projs.length = 0; W.structs.clear(); W.plants.clear(); W.profiles = {}; W.progress = {}; W.events = []; W.fear = [];
    W.beds = {}; W.graves = {}; W.forts = freshForts(); freshWorld((Math.random() * 1e9) | 0); NAV.dirty = true; navBuild();
    W.accounts = {}; for (const cl of clients) { if (cl.joined) { cl.joined = false; cl.charId = 0; cl.name = null; } if (cl.acct) { send(cl, { t: 'msg', text: 'The world has been reset. Make a new character.', cls: 'info' }); sendChars(cl); } }
    save();
  }
  function sendTime() { const wx = wxOut(); for (const cl of clients) send(cl, { t: 'time', time: W.time, dayLen: W.dayLen, wx }); }
  /* ---------------- seasons and weather ----------------
     A season lasts SEASON_DAYS days. The weather turns every few minutes: mostly fair, with rain and the odd storm; in winter it snows instead,
     and a storm is a blizzard. It is the same over the whole map (the snow country shows its rain as snow). Nothing here is saved but the season. */
  const season = () => S.seasonOf((W.nightN || 0) + (W.seasonOff || 0) * S.SEASON_DAYS);
  const wxOut = () => ({ k: W.wx ? W.wx.k : 'clear', p: W.wx ? r2(W.wx.p) : 0, s: season(), d: ((W.nightN || 0) % S.SEASON_DAYS) + 1 });
  const wet = () => !!W.wx && W.wx.k !== 'clear';
  function setWeather(k, mins) { W.wx = { k, p: k === 'clear' ? 0 : k === 'storm' || k === 'blizzard' ? 1 : 0.6, until: W.clock + (mins || rand(3, 7)) * 60 }; sendTime(); }
  function stepWeather() {
    if (!W.wx) W.wx = { k: 'clear', p: 0, until: W.clock + rand(4, 9) * 60 };
    const sn = season(); if (W.wxSeason !== sn) { const first = W.wxSeason === undefined; W.wxSeason = sn; if (!first) broadcastMsg(['Spring has come: the land greens again.', 'Summer is here.', 'Autumn: the leaves are turning.', 'Winter has come. Snow lies on the ground.'][sn], 'info'); sendTime(); }
    if (W.clock < W.wx.until) { if (sn === 3 && (W.wx.k === 'rain' || W.wx.k === 'storm')) setWeather(W.wx.k === 'storm' ? 'blizzard' : 'snow', (W.wx.until - W.clock) / 60); return; }
    const r = Math.random(), was = W.wx.k, odds = [[0.72, 0.9], [0.78, 0.93], [0.66, 0.86], [0.6, 0.86]][sn]; let k = r < odds[0] ? 'clear' : r < odds[1] ? 'rain' : 'storm'; if (was !== 'clear' && k !== 'clear' && Math.random() < 0.5) k = 'clear';
    if (sn === 3) k = k === 'rain' ? 'snow' : k === 'storm' ? 'blizzard' : k; setWeather(k, k === 'clear' ? rand(6, 14) : k === 'storm' || k === 'blizzard' ? rand(2.5, 5) : rand(3, 7));
    if (k !== was) broadcastMsg({ clear: 'The sky clears.', rain: 'Rain is coming in.', storm: 'A storm breaks: thunder, wind and driving rain.', snow: 'It begins to snow.', blizzard: 'A snow storm howls in.' }[k], k === 'storm' || k === 'blizzard' ? 'bad' : 'info');
  }
  /* ---------------- small wildlife ---------------- */
  const CRIT = S.CRITTERS, CRIT_K = S.CRITTER_K, critters = new Map();
  const critNear = (x, z, r, k) => { let n = 0; for (const q of critters.values()) if (q.k === k && Math.abs(q.x - x) < r && Math.abs(q.z - z) < r) n++; return n; };
  function critSpawn(kind, x, z, tree) {
    const D = CRIT[kind], g = S.terrainH(x, z), q = { id: newId(), k: kind, x, z, y: g + (D.y ? rand(D.y[0], D.y[1]) : 0), hx: x, hz: z, tx: x, tz: z, ty: 0, t: 0, hp: D.hp, life: rand(70, 150), m: 0 };
    if (D.tree) { q.tree = tree.id; q.a = rand(0, 6.28); q.u = 0; q.goal = rand(0.5, 1); q.m = 1; q.wait = 0; q.x = tree.x; q.z = tree.z; q.y = g; }
    critters.set(q.id, q); return q;
  }
  const treeTop = t => t.h * (t.type === 'pine' ? 0.34 : 0.58);   // where the trunk goes into the leaves
  function critGone(q, dead, by) {
    critters.delete(q.id); ev({ k: 'crgone', id: q.id, dead: dead ? 1 : 0 });
    if (dead && q.k === 'squirrel') { const it = spawnItem('game_meat', q.x, 0.2, q.z, rand(-1, 1), 1.5, rand(-1, 1)); if (by && by.msg) by.msg('You killed a squirrel.', 'info', 'crit'); }
  }
  function critHit(q, by, dmg) { q.hp -= dmg; if (q.hp <= 0) critGone(q, true, by); else { q.flee = 3; } }
  function critStrike(a, reach, fx, fz, cosLim) {
    for (const q of [...critters.values()]) { if (Math.abs(q.x - a.x) > reach + 1 || Math.abs(q.z - a.z) > reach + 1) continue; const dx = q.x - a.x, dz = q.z - a.z, d = Math.hypot(dx, dz);
      if (d > reach + 0.4 || (d > 0.3 && (dx * fx + dz * fz) / d < cosLim) || q.y - a.y > 2.4 || a.y - q.y > 1.2) continue; critHit(q, a, a.w.dmg * (a.c.power || 1)); }
  }
  function critShot(p) { for (const q of [...critters.values()]) if (Math.hypot(q.x - p.x, q.z - p.z) < 0.4 && Math.abs(q.y - p.y) < 0.5) { critHit(q, p.owner && W.chars.get(p.owner.id || p.owner), p.dmg || 10); return true; } return false; }
  /* fireflies near a jar-carrier can be caught: the nearest one, and its neighbours, go into the jar */
  function critCatch(c, q) {
    if (invCount(c, 'jar') < 1) return c.msg('You need a glass jar to catch fireflies. Smelt sand into one at a furnace.', 'info', 'crit');
    invTake(c, 'jar', 1); if (invAdd(c, 'firefly_lamp', 1) > 0) { invAdd(c, 'jar', 1); return c.msg('Inventory full.', 'info', 'full'); }
    let n = 0; for (const o of [...critters.values()]) if (o.k === 'firefly' && Math.hypot(o.x - q.x, o.z - q.z) < 2.4 && n < 6) { critters.delete(o.id); ev({ k: 'crgone', id: o.id, caught: c.id }); n++; }
    c.youDirty = true; c.msg(`You catch ${n > 1 ? n + ' fireflies' : 'a firefly'} in the jar: a firefly lamp. Place it from the build menu (lights).`, 'good', 'crit');
  }
  function stepCritters(dt) {
    const pl = []; for (const c of W.chars.values()) if (c.kind === 'player' && c.alive && c.x <= S.DUN.x) pl.push(c);
    const night = isNight(), sn = season(), rainy = wet(), h = W.time, day = h > 6.5 && h < 19;
    if (tickN % 20 === 3) for (const c of pl) { if (critters.size > 300) break;
      for (const kind of CRIT_K) { const D = CRIT[kind]; if ((D.day && (!day || rainy || sn === 3)) || (D.night && (!night || rainy || sn === 3))) continue; if (critNear(c.x, c.z, 30, kind) >= D.cap || Math.random() > 0.35) continue;
        const a = rand(0, 6.28), d = rand(9, 22), x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; if (!S.inWorld(x, z, 4) || S.settlementAt(x, z, 2)) continue; const B = S.BIOMES[S.biomeAt(x, z)], wd = S.waterDepth(x, z);
        if (D.tree) { let best = null; near(x, z, 8, o => { if (o.ob === 'tree' && W.trees.has(o.id) && o.st === 'stand' && o.h > 5 && (!best || Math.random() < 0.4)) best = o; }); if (best && ![...critters.values()].some(q => q.tree === best.id)) critSpawn(kind, best.x, best.z, best); continue; }
        if (D.water) { let ok = wd > 0.05 && wd < 2.5; if (!ok) for (let k = 0; k < 6 && !ok; k++) { const b = k / 6 * 6.28; if (S.waterDepth(x + Math.cos(b) * 5, z + Math.sin(b) * 5) > 0.1) ok = true; } if (!ok) continue; }
        else if (wd > 0.2 || !(B.grass > 0.3)) continue;
        const n = D.group[0] + Math.floor(Math.random() * (D.group[1] - D.group[0] + 1)); for (let i = 0; i < n; i++) critSpawn(kind, x + rand(-1.5, 1.5), z + rand(-1.5, 1.5)); } }
    for (const q of [...critters.values()]) {
      const D = CRIT[q.k]; q.life -= dt; if ((tickN + q.id) % 30 === 0) { q.far = !pl.some(c => Math.abs(c.x - q.x) < 42 && Math.abs(c.z - q.z) < 42); if ((D.day && (!day || rainy)) || (D.night && (!night || rainy))) q.life = Math.min(q.life, rand(1, 6)); }
      if (q.life <= 0 || q.far) { critGone(q, false); continue; }
      if (D.tree) {   // a squirrel: up the trunk, a look round, down again, a dash to the next tree; up and away if you come close
        const t = W.trees.get(q.tree); if (!t || t.st !== 'stand') { critGone(q, false); continue; }
        const g = S.terrainH(t.x, t.z), top = treeTop(t), scared = pl.some(c => Math.hypot(c.x - q.x, c.z - q.z) < 3.5);
        if (q.run) {   // on the ground between trees
          const dx = t.x - q.x, dz = t.z - q.z, d = Math.hypot(dx, dz), sp = D.spd * (scared ? 1.5 : 1); if (d < t.r + 0.12) { q.run = 0; q.u = 0; q.goal = rand(0.5, 1); q.a = Math.atan2(q.z - t.z, q.x - t.x); q.m = 1; } else { q.x += dx / d * sp * dt; q.z += dz / d * sp * dt; q.y = S.terrainH(q.x, q.z); q.m = 0; } continue; }
        if (scared && q.goal < 0.9) { q.goal = 1; q.wait = 0; }
        if (q.wait > 0) { q.wait -= dt; if (q.wait <= 0) { if (q.u > 0.3) { q.goal = Math.random() < 0.7 ? 0 : rand(0.3, 1); } else { q.goal = rand(0.5, 1); } } }
        else { const du = (q.goal - q.u), st = D.spd * (scared ? 1.4 : 0.8) / Math.max(1, top) * dt; if (Math.abs(du) <= st) { q.u = q.goal; q.wait = rand(0.6, 3);
            if (q.u <= 0.001 && !scared && Math.random() < 0.6) { let nb = null; near(t.x, t.z, 9, o => { if (o.ob === 'tree' && o.id !== t.id && W.trees.has(o.id) && o.st === 'stand' && o.h > 5 && (!nb || Math.random() < 0.35)) nb = o; }); if (nb) { q.tree = nb.id; q.run = 1; q.wait = 0; } } }
          else { q.u += Math.sign(du) * st; q.a += dt * 0.9 * Math.sign(du); q.m = du > 0 ? 1 : 2; } }
        q.x = t.x + Math.cos(q.a) * (t.r + 0.07); q.z = t.z + Math.sin(q.a) * (t.r + 0.07); q.y = g + q.u * top; if (q.wait > 0 && !q.run) q.m = q.u > 0.02 ? 3 : 0;
        continue;
      }
      // flyers drift from spot to spot round where they turned up; a hit or someone rushing in sends them off
      q.t -= dt; if (q.t <= 0) { q.t = q.k === 'dragonfly' ? rand(0.5, 1.8) : rand(1.5, 4); const a = rand(0, 6.28), d = rand(0.5, D.roam); q.tx = q.hx + Math.cos(a) * d; q.tz = q.hz + Math.sin(a) * d; q.ty = rand(D.y[0], D.y[1]); if (q.k === 'dragonfly' && Math.random() < 0.4) q.hold = rand(0.4, 1.2); }
      if (q.flee > 0) { q.flee -= dt; }
      if (q.hold > 0) { q.hold -= dt; continue; }
      const dx = q.tx - q.x, dz = q.tz - q.z, d = Math.hypot(dx, dz), sp = D.spd * (q.flee > 0 ? 2.2 : 1); if (d > 0.05) { const st = Math.min(d, sp * dt); q.x += dx / d * st; q.z += dz / d * st; }
      const gy = Math.max(S.terrainH(q.x, q.z), S.WL) + q.ty; q.y += (gy - q.y) * Math.min(1, dt * 2);
    }
  }
  function critSnap(vx, vz) { const L = []; for (const q of critters.values()) if (Math.abs(q.x - vx) < 40 && Math.abs(q.z - vz) < 40) L.push([q.id, CRIT_K.indexOf(q.k), r2(q.x), r2(q.z), r2(q.y), q.m || 0]); return L; }
  /* dig a handful of sand on a beach */
  function digSand(c) {
    if ((c.digT || 0) > W.clock) return; c.digT = W.clock + 0.8;
    const n = Math.random() < 0.4 ? 2 : 1, left = invAdd(c, 'sand', n); if (left === n) return c.msg('Inventory full.', 'info', 'full');
    const x = c.x + Math.sin(c.yaw) * 0.6, z = c.z + Math.cos(c.yaw) * 0.6; ev({ k: 'dig', id: c.id, x: r2(x), z: r2(z) }); c.msg(`+${n - left} Sand (${invCount(c, 'sand')})`, 'good'); c.youDirty = true;
  }

  /* ---------------- main loop ---------------- */
  let tickN = 0, saveT = 0, timeT = 0;
  /* tick timing by section, for finding hitches: _debug.prof() */
  const PROF = { sum: {}, max: {}, n: 0, worst: 0 };
  // hitch recorder for the admin 'perf' command: garbage collection pauses and event-loop stalls, not just tick time
  const GCS = { n: 0, ms: 0, max: 0, big: [] }; let gcObs = null, loopMon = null;
  try { gcObs = new PerformanceObserver(l => { for (const e of l.getEntries()) { GCS.n++; GCS.ms += e.duration; GCS.max = Math.max(GCS.max, e.duration); if (e.duration > 15) { GCS.big.push(`${W.clock.toFixed(0)}s ${e.duration.toFixed(0)}ms${e.detail && e.detail.kind === 4 ? ' full' : ''}`); if (GCS.big.length > 8) GCS.big.shift(); } } }); gcObs.observe({ entryTypes: ['gc'] }); } catch (e) { }
  try { loopMon = monitorEventLoopDelay({ resolution: 10 }); loopMon.enable(); } catch (e) { } let _pt = 0; const now_ = () => Number(process.hrtime.bigint()) / 1e6;
  const pmark = name => { const t = now_(); if (name) { const d = t - _pt; PROF.sum[name] = (PROF.sum[name] || 0) + d; PROF.max[name] = Math.max(PROF.max[name] || 0, d); if (d > 2) (PROF.cur || (PROF.cur = {}))[name] = +d.toFixed(1); } _pt = t; };
  function tick() {
    const t0 = now_(); pmark();
    const dt = TICK; W.clock += dt; tickN++; NAV.budget = 4; navMaybeRebuild(); pmark('nav');
    W.time = (W.time + 24 * dt / W.dayLen) % 24;
    if (tickN % 15 === 4) { stepDormancy(); for (const cl of clients) if (cl.joined) chunkSync(cl); } pmark('chunks');
    for (const c of W.chars.values()) {
      if (c.dorm) continue;
      if (c.client && c.state === 'active') {
        const I = c.inp; const l = Math.hypot(I.mx, I.mz); const sp = speedFor(c);
        c.dx = l > 0.01 ? I.mx / Math.max(1, l) * sp : 0; c.dz = l > 0.01 ? I.mz / Math.max(1, l) * sp : 0;
        if (c.c.st !== 'windup' && c.c.st !== 'strike' && c.c.st !== 'recover' && c.c.st !== 'stagger') setBlock(c, I.blk && !c.carry && !c.w.ranged && c.frozenT <= 0 && c.armed, I.bdir);
      }
      if (c.frozenT > 0) { c.frozenT -= dt; c.dx = c.dz = 0; c.vx = c.vz = 0; c.c.st = 'idle'; if (c.frozenT <= 0) { c.frozenT = 0; ev({ k: 'freeze', t: c.id, on: 0 }); } }
      if (c.kind === 'player' && c.workAt) stepWork(c, dt); if (c.working && W.clock - (c.workSeen || 0) > 0.3) c.working = 0;
      if (c.burnT > 0) { c.burnT -= dt; if (c.alive) { c.hp -= 9 * dt; c.youDirty = true; if (c.ai && c.ai.fear) c.ai.fear(c.x + rand(-1, 1), c.z + rand(-1, 1)); if (c.hp <= 0) { if (c.mods && c.mods.undying) c.hp = 1; else die(c, c.lastHit, 0, 0, 1); } } }
      if (c.alive) stepRanged(c, dt);
      if (c.ai && c.state === 'active' && c.frozenT <= 0 && (!c.lod || (tickN + c.id) % 3 === 0)) { c.ai.update(c.lod ? dt * 3 : dt); if (c.ai instanceof FighterAI && c.carry && !(c.team === 'warden' && !c.ai.target)) dropCarry(c); }
      if (c.ai && !(c.ai instanceof FighterAI)) { /* civ */ } else if (c.ai) { const sp = Math.hypot(c.dx, c.dz); if (sp > 4.3) { c.dx *= 4.3 / sp; c.dz *= 4.3 / sp; } }
      if (c.climb) { c.climb.t += dt; const u = Math.min(1, c.climb.t / c.climb.dur); const p = S.climbPath(c.climb, u); c.x = p.x; c.z = p.z; c.y = p.y; c.vx = c.vz = c.vy = 0; c.dx = c.dz = 0; if (u >= 1 || c.state !== 'active') { const cl = c.climb, sh = cl.ship && W.chars.get(cl.ship); c.climb = null; c.gy = S.supportAt(c.x, c.z, c.y, standCands(c.x, c.z)); if (sh && sh.alive && u >= 1 && c.alive) deckBoard(c, sh, 0, cl.lx, cl.lz); } }
      if (c.rider) { const r = W.chars.get(c.rider); if (!r || r.mount !== c.id) { c.rider = 0; c.ride = null; } else if (c.state === 'active' && c.ride) { c.ride.cap = c.wagon ? WG.horseMul : 1; c.rideVel = isBoat(c) ? S.boatStep(c.ride, { steer: r.inp.steer, sail: c.sail, fw: r.inp.fw, run: r.inp.run }, dt, S.BOATS[c.sp]) : S.rideStep(c.ride, r.inp.mx, r.inp.mz, mountRun(c, r, dt), dt); c.yaw = c.faceYaw = c.ride.yaw; } }
      if (c.sleep) { const b = W.structs.get(c.sleep.bed); if (!b || !b.built) wake(c); else { c.x = b.x; c.z = b.z; c.vx = c.vz = 0; if (c.alive && c.hp < c.maxHp) { c.hp = Math.min(c.maxHp, c.hp + 1.5 * dt); if (tickN % 30 === 0) c.youDirty = true; } } }
      if (!c.car) moveChar(c, dt);
      if (c.roll) { c.roll.t += dt; if (c.roll.t >= ROLL.dur || c.state !== 'active') c.roll = null; }
      if (c.state === 'active' && c.frozenT <= 0 && !c.sp) updateCombat(c, dt);
      if (c.manaDelay > 0) c.manaDelay -= dt; else if (c.mana < MANA.max) c.mana = Math.min(MANA.max, c.mana + MANA.regen * (1 + ((ringOf(c) || NO_RING).mana || 0) + ((c.mods && c.mods.mana) || 0)) * dt);
      if (c.band) {
        c.band.t += dt;
        if (c.state !== 'active' || c.roll || c.climb || c.c.st === 'windup' || c.c.st === 'strike') c.band = null;
        else if (c.band.t >= BANDAGE.dur / (1 + ((c.mods && c.mods.band) || 0))) { c.band = null; if (invCount(c, 'bandage')) { invTake(c, 'bandage', 1); c.hp = Math.min(c.maxHp, c.hp + BANDAGE.heal * healMul(c)); c.bleed = 0; c.youDirty = true; c.msg(`Bandaged (+${BANDAGE.heal} health, bleeding stopped).`, 'good'); ev({ k: 'heal', id: c.id, band: 1 }); } }
      }
      // stamina & vertical motion
      const onBoat = c.mount && isBoat(W.chars.get(c.mount)), moving = Math.hypot(c.vx, c.vz) > 3.4 && !(onBoat && (c.seat || W.chars.get(c.mount).sp !== 'rowboat'));
      if (c.client && c.inp.run && moving && !c.crouch && c.sta > 0 && c.state === 'active' && (!c.mount || onBoat)) { c.sta = Math.max(0, c.sta - STA.sprint * (1 - Math.min(0.7, (c.mods && c.mods.sprint) || 0)) * dt); c.staDelay = 0.5; }
      else if (c.staDelay > 0) c.staDelay -= dt;
      else if (c.sta < STA.max && !c.swim) c.sta = Math.min(STA.max, c.sta + (c.c.st === 'block' ? STA.regenBlock : STA.regen) * (c.buff ? 1 + c.buff.sta : 1) * (1 + ((ringOf(c) || NO_RING).sta || 0)) * (c.hunger ? 1 + c.hunger.sta : 1) * (1 + ((c.mods && c.mods.sta) || 0)) * dt);
      if (c.buff) stepBuff(c, dt); if (c.kind === 'player' && !S.CITY_MODE) stepHunger(c, dt); stepFx(c); if (c.dash) stepDash(c, dt); if (c.grab) stepGrab(c, dt); if (c.hideUntil && !hidden(c) && c.hideUntil > 0) { c.hideUntil = 0; ev({ k: 'abil', id: c.id, a: 'unhide' }); }
      if (isBoat(c)) { c.swim = false; c.gy = c.y = S.WL; c.vy = 0; c.onGround = true; }
      else if (isSea(c)) { c.swim = false; c.vy = 0; c.onGround = true; }
      else if (c.deck || c.car) { c.swim = false; c.vy = 0; c.onGround = true; }
      else if (c.sp && SPECIES[c.sp] && SPECIES[c.sp].fly && c.alive) { c.swim = false; c.vy = 0; c.onGround = true; c.gy = Math.max(S.terrainH(c.x, c.z), S.WL) + SPECIES[c.sp].fly + Math.sin(W.clock * 2 + c.id) * 0.25; c.y += (c.gy - c.y) * Math.min(1, dt * 3); }
      else if (!c.climb && !c.mount) {
        // over deep water you only start swimming once you come down to the surface: a leap or jump carries across
        const depth = S.waterDepth(c.x, c.z), wasSwim = c.swim, deep = depth > S.SWIM_DEPTH; c.swim = deep && c.alive && (wasSwim || c.state !== 'active' || c.y <= Math.max(S.terrainH(c.x, c.z), S.swimY(c.sp)) + 0.3) && !(c.kind === 'player' && c.y > S.WL + 0.12 && c.vy <= 0.01 && S.supportAt(c.x, c.z, c.y + 0.05, standCands(c.x, c.z)) > S.WL + 0.1);
        if (c.swim) { const top = S.swimY(c.sp);
          if (c.kind === 'player') { const can = c.alive && c.state === 'active'; let dv = can ? ((c.inp && c.inp.dv) || 0) : 1; if (S.DIVE.noDive[c.race] && dv < 0) dv = 0; c.dive = S.diveStep(c.dive || 0, dv, top - (S.terrainH(c.x, c.z) + 0.3), dt);
            for (const b of charsNear(c.x, c.z, 16)) { if (!isBoat(b) || !b.alive) continue; const [lx, lz] = toLocal(b, c.x, c.z), B = S.BOATS[b.sp]; if (Math.abs(lz) > B.len / 2 + 0.3) continue; const px = S.hullPush(b.sp, lx, lz, c.dive);
              if (px !== null) { const [wx, wz] = toWorld(b, px, lz); c.x = wx; c.z = wz; } else if (c.dive > 0 && Math.abs(lx) < S.boatHalf(b.sp, clamp(lz, -B.len / 2 + 0.05, B.len / 2 - 0.05)) + 0.3) c.dive = Math.max(c.dive, (B.draft || 0.4) + 0.55); }   // a hull is solid at the surface; under its keel you cannot come up
          } else c.dive = 0;   // swim down with crouch, up with jump; hurt or out cold, you float up
          c.gy = top - (c.dive || 0); c.y = c.gy; c.vy = 0; c.onGround = false; if (!wasSwim) { ev({ k: 'splash', x: r2(c.x), z: r2(c.z), big: 1 }); c.c.st = 'idle'; c.drawing = false; c.band = null; c.roll = null; } }
        else {
          const sc = standCands(c.x, c.z); c.gy = S.supportAt(c.x, c.z, c.y, sc); if (deep) c.gy = Math.max(c.gy, S.swimY(c.sp)); const y0v = c.y;
          if (c.onGround && c.vy <= 0 && c.y > c.gy && c.y - c.gy < 0.5) c.y = c.gy;   // follow the ground down slopes instead of hopping
          if (c.y > c.gy + 0.001 || c.vy > 0) { c.vy -= STA.grav * dt; c.y += c.vy * dt; if (c.vy > 0) { const cl = S.ceilingAt(c.x, c.z, y0v, sc); if (c.y + S.HEAD > cl) { c.y = Math.max(c.gy, cl - S.HEAD); c.vy = 0; } } if (c.y <= c.gy) { const v = c.vy; c.y = c.gy; c.vy = 0; if (v < -fallSafe(c) && !c.sp && c.alive && !deep && !(c.noFallUntil > W.clock)) fallHurt(c, -v); } } else { c.y = c.gy; c.vy = 0; }
          if (c.state !== 'active') { c.y = c.gy; c.vy = 0; }
          c.onGround = c.y <= c.gy + 0.001;
        }
        if (!c.swim) c.dive = 0;
        if (c.kind === 'player' && c.alive) {   // breath: it runs out with your head under and comes back in the air; out of breath, you drown
          const mx0 = S.breathOf(c.race, fxFlag(c, 'tide')), mx = isFinite(mx0) ? mx0 : 999; if (c.breath == null || c.breath > mx) c.breath = mx; const under = isFinite(mx0) && c.swim && (c.dive || 0) > S.DIVE.head, b0 = Math.ceil(c.breath);
          if (under) { c.breath = Math.max(0, c.breath - dt); if (c.breath <= 0) { c.drownB = (c.drownB || 0) + dt; if (c.drownB > 1) { c.drownB = 0; hurt(c, null, { dmg: S.DIVE.hurt, kind: 'blunt', dism: 0, knock: 0, dx: 0, dz: 0, seg: 'torso', drown: 1 }); c.msg('You are drowning! Swim up (Space).', 'bad', 'drown'); } } }
          else c.breath = Math.min(mx, c.breath + mx / S.DIVE.back * dt);
          if (Math.ceil(c.breath) !== b0 && (Math.ceil(c.breath) % 5 === 0 || c.breath <= 0 || c.breath >= mx)) c.youDirty = true; }
        if (c.swim && c.alive && !c.sp) { const mv = Math.hypot(c.vx, c.vz) > 0.3, busy = c.c.st !== 'idle', fish = (S.RACES[c.race] && S.RACES[c.race].swim) || fxFlag(c, 'tide'); if ((mv && !fish) || busy) { c.sta = Math.max(0, c.sta - (mv ? 3.5 : 1.5) * dt); c.staDelay = 1; } else if (c.staDelay > 0) c.staDelay -= dt; else c.sta = Math.min(STA.max, c.sta + S.SWIM.tread * (c.hunger ? 1 + c.hunger.sta : 1) * dt); if (c.sta <= 0) { c.drownT = (c.drownT || 0) + dt; if (c.drownT > 1) { c.drownT = 0; hurt(c, null, { dmg: 7, kind: 'blunt', dism: 0, knock: 0, dx: 0, dz: 0, seg: 'head', drown: 1 }); } } }
      }
      if (c.state === 'kd') { c.stateT -= dt; if (c.stateT <= 0) { c.state = 'active'; c.c.st = 'idle'; c.youDirty = true; ev({ k: 'up', t: c.id }); } }
      if (c.alive && c.bleed > 0) { c.hp -= c.bleed * (1 - Math.min(0.8, (c.mods && c.mods.bleed) || 0)) * dt; c.youDirty = true; if (c.hp <= 0) die(c, c.lastHit, 0, 0, 1); }
      if (c.flagT > 0) { c.flagT -= dt; if (c.flagT <= 0) { c.flagT = 0; c.youDirty = true; ev({ k: 'flag', id: c.id, on: 0 }); c.msg('You are no longer flagged.', 'good'); } }
      if (!c.alive && c.sp && SPECIES[c.sp].boss) { c.deadT += dt; if (c.deadT > 20) removeChar(c); continue; }
      if (!c.alive && isFae(c)) { c.deadT = (c.deadT || 0) + dt; if (c.deadT > (c.sp === 'wisp' ? 0.6 : 9)) { removeChar(c); continue; } }
      if (!c.alive && isSea(c)) { c.deadT = (c.deadT || 0) + dt; if (c.deadT > 10) { removeChar(c); continue; } }
      if (!c.alive && isBoat(c)) { c.deadT += dt; if (c.deadT > 3.5) { shipWreck(c); ev({ k: 'splash', x: r2(c.x), z: r2(c.z), big: 1 }); const o = c.owner && settlerOnline(c.owner); if (o) o.msg(`Your ${c.name.toLowerCase()} has sunk. The wreck lies on the sea bed where it went down: dive to it for what was aboard.`, 'bad'); removeChar(c); } continue; }
      if (!c.alive && c.sp) { c.deadT += dt; if (c.deadT > 1.3) { const it = spawnItem(SPECIES[c.sp].carcass, c.x, 0.05, c.z, 0, 0, 0, undefined, true); it.ry = c.yaw; ev({ k: 'item', i: itemOut(it) }); removeChar(c); } continue; }
      if (!c.alive) { c.deadT += dt; if (c.deadT > 120 && !(c.client && W.chars.get(c.client.charId) === c)) removeChar(c); }
    }
    pmark('chars'); if (CARS) CARS.step(TICK, W.clock); if (TALK && tickN % 5 === 0) TALK.step(); if (ECON) { ECON.step(TICK); if (tickN % 15 === 0) for (const p of W.chars.values()) if (p.kind === 'player' && p.client && p.client.ws && p.moneyTold !== p.client) { p.moneyTold = p.client; ECON.tell(p); } } stepCircles(TICK);
    for (const c of W.chars.values()) if (c.heldBy) { const g = W.chars.get(c.heldBy); if (!g || !g.grab || g.grab.t !== c.id) { c.heldBy = 0; continue; } if (c.alive && c.state === 'active') { const fx = Math.sin(g.yaw), fz = Math.cos(g.yaw); c.x = g.x + fx * 0.62; c.z = g.z + fz * 0.62; c.vx = c.vz = 0; c.faceYaw = c.yaw = Math.atan2(g.x - c.x, g.z - c.z); c.c.st = c.c.st === 'block' ? 'idle' : c.c.st; } }
    stepDecks();
    for (const c of W.chars.values()) if (c.mount) { const h = W.chars.get(c.mount); if (!h || !h.alive || h.state !== 'active' || c.state !== 'active') { dismount(c, true); continue; } if (isBoat(h) && c.seat) { const [sx, sz] = seatPos(h, c.seat); c.x = sx; c.z = sz; } else { c.x = h.x; c.z = h.z; } c.y = h.y + (isBoat(h) ? S.boatDeckY(h.sp, 0) : 0); c.gy = c.y; c.vx = h.vx; c.vz = h.vz; }
    // separation between living characters
    cgBuild();
    for (const a of W.chars.values()) { if (a.state !== 'active' || a.dorm) continue; for (const b of charsNear(a.x, a.z, 2)) { if (b.id <= a.id || b.state !== 'active' || b.dorm) continue; if (a.mount || b.mount || a.sleep || b.sleep || a.deck || b.deck) continue; const R = a.rad + b.rad; const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz; if (d2 > R * R || d2 < 1e-8) continue;
      const d = Math.sqrt(d2), p = (R - d) * 0.5; a.x -= dx / d * p; a.z -= dz / d * p; b.x += dx / d * p; b.z += dz / d * p;
    } }
    pmark('sep'); stepTrees(dt); stepItems(dt); stepStructs(dt); stepWagons(); stepProjectiles(dt); stepFish(dt); stepCritters(dt); if (tickN % 30 === 11 && !S.CITY_MODE) stepWeather(); stepLines(dt); stepSea(dt); pirateGuns(dt); stepSwallowed(dt); if (tickN % 150 === 77) stepFaeWild(); pmark('world');
    if (tickN % 30 === 0) { stepPlants(); stepRocks(); stepFarms(1); stepBagLogs(); stepPens(1); }
    pmark('p30'); if (tickN % 60 === 1) { if (S.CITY_MODE) { stepCitizens(); stepBlood(); } else { townPopulate(); stepSettlements(); if (tickN % 150 === 1) stepSigns(); stepPOIs(); stepTreasure(); stepIsleLife(); stepPeddler(); stepWardens(); stepMoba(); stepLaneQ(); stepFortAddons(); stepBands(); stepZombies(); stepBlood(); stepRaces(); stepDungeons(); } }
    pmark('p60'); if (tickN % 30 === 7 && !S.CITY_MODE) stepForts(1);
    if (tickN % 150 === 11 && !S.CITY_MODE) stepTowers();
    if (tickN % 30 === 17) stepBurning();
    if (tickN % 8 === 3) stepRaidBash();
    if (tickN % 30 === 7) partySync();
    stepRings();
    pmark('misc'); if (tickN % 60 === 7 && !S.CITY_MODE) stepWildlife(); pmark('wild');
    if (tickN % 15 === 3) for (const it of [...W.items.values()]) if (it.type === 'bag' && W.clock - (it.born || 0) >= (it.life || BAG_LIFE)) removeItem(it);
    W.fear = W.fear.filter(f => W.clock - f.t < 1.5);
    pmark('misc2'); if (tickN % SNAP_EVERY === 0) snapshot(); pmark('snap');
    if (Match) { stepTurrets(dt); stepRecall(); } stepMarshal(dt); if (tickN % 10 === 3) stepTotems(); if (tickN % 15 === 7) petHud();
    saveT += dt; if (saveT > 60) { saveT = 0; saveBegin(); } saveStep(); pmark('save'); const tt = now_() - t0; PROF.n++; PROF.sum.total = (PROF.sum.total || 0) + tt; PROF.max.total = Math.max(PROF.max.total || 0, tt); if (tt > 33) PROF.slow = (PROF.slow || 0) + 1; if (tt > 20) { (PROF.spikes || (PROF.spikes = [])).push({ at: +W.clock.toFixed(1), ms: +tt.toFixed(1), ...PROF.cur }); if (PROF.spikes.length > 30) PROF.spikes.shift(); } PROF.cur = null;
    timeT += dt; if (timeT > 15) { timeT = 0; sendTime(); }
  }
  function charRow(c) {
    const cc = c.c; const carry = c.carry ? (c.carry.type === 'log' ? 19 + c.carry.n : c.carry.n) : 0;
    const flags = (hidden(c) ? 1024 : 0) | (c.casting > 0 ? 512 : 0) | (c.flagT > 0 ? 1 : 0) | (c.cower ? 2 : 0) | (c.panic ? 4 : 0) | (c.crouch ? 8 : 0) | (c.armed ? 16 : 0) | (c.band ? 32 : 0) | (c.sleep || c.townBed ? 64 : 0) | (c.owner ? 128 : 0) | (c.swim ? 256 : 0) | (c.working ? (c.workKind === 2 ? 4096 : 2048) : 0) | (cc.hand === 'L' && c.offW ? 8192 : 0);
    return [c.id, r2(c.x), r2(c.z), r2(c.yaw), r2(c.vx), r2(c.vz), ST[c.state], CST[cc.st] || 0, DIRS.indexOf(cc.st === 'block' ? cc.bdir : cc.dir), r2(cc.dur ? (cc.t + (cc.st === 'windup' ? cc.charge : 0)) / cc.dur : 0), r2(cc.dur), DIRS.indexOf(cc.bdir), Math.max(0, Math.round(c.hp / c.maxHp * 100)), carry, flags, c.kickT >= 0 ? r2(c.kickT) : -1, r2(c.y),
      c.drawing ? r2(Math.min(1, c.drawT / (((WEAPONS[c.equip.main] || {}).draw || 1) / (1 + ((ringOf(c) || NO_RING).draw || 0) + ((c.mods && c.mods.draw) || 0))))) : -1, (c.loaded ? 1 : 0) | (c.frozenT > 0 ? 2 : 0) | (c.burnT > 0 ? 4 : 0), r2(c.gy), c.climb ? r2(Math.min(1, c.climb.t / c.climb.dur)) : -1, c.roll ? r2(c.roll.t / ROLL.dur) : -1, c.mount || c.rider || 0, c.deck ? c.deck.id : 0, c.deck ? r2(c.deck.lx) : 0, c.deck ? r2(c.deck.lz) : 0, c.deck ? c.deck.lvl : 0, c.sail || 0, c.car ? c.car * 4 + c.seat : 0];
  }
  function snapshot() {
    const events = W.events; W.events = [];
    const moving = [...W.items.values()].filter(i => !i.rest);
    for (const cl of clients) {
      if (!cl.joined) continue; const me = W.chars.get(cl.charId); const vx = me ? me.x : 0, vz = me ? me.z : 0;
      const rows = []; for (const c of W.chars.values()) if (Math.abs(c.x - vx) < VIEW && Math.abs(c.z - vz) < VIEW) rows.push(charRow(c));
      const its = moving.filter(i => Math.abs(i.x - vx) < VIEW && Math.abs(i.z - vz) < VIEW).map(i => [i.id, r2(i.x), r2(i.y), r2(i.z)]);
      const [fr, lr] = fishSnap(vx, vz), cr = critters.size ? critSnap(vx, vz) : [];
      const msg = { t: 's', wt: Date.now() % 100000000, tm: r2(W.clock), c: rows, ack: me ? me.inp.seq : 0, sta: me ? Math.round(me.sta) : 0, mana: me ? Math.round(me.mana) : 0, band: me && me.band ? r2(me.band.t * (1 + ((me.mods && me.mods.band) || 0)) / BANDAGE.dur) : 0 }; if (its.length) msg.i = its; if (fr.length) msg.f = fr; if (cr.length) msg.cr = cr; if (lr.length) msg.ln = lr; if (events.length) msg.ev = events;
      if (CARS) { if (!cl.carsK) { cl.carsK = new Set(); msg.pk = [...CARS.taken]; } const [vr, vi] = CARS.rows(vx, vz, VIEW + 20, cl.carsK); msg.v = vr; if (vi.length) msg.vi = vi; }
      msg.q = ++cl.sq; { const str = JSON.stringify(msg); if (cl.ws.readyState === 1) cl.ws.send(str); if (cl.ws2 && cl.ws2.readyState === 1 && cl.ws2.bufferedAmount < 262144) cl.ws2.send(str); }
      if (me && me.youDirty) { if (me.equip.quiver) quiverFix(me); send(cl, youOut(me)); }
    }
    for (const c of W.chars.values()) c.youDirty = false;
    if (CARS) CARS.clean();
  }

  /* ---------------- boot ---------------- */
  if (!load()) freshWorld(opts.seed || (Math.random() * 1e9) | 0);
  navBuild();
  const httpServer = http.createServer((req, res) => {
    if (req.url === '/status' || req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify({ name: serverName, version: VERSION, protocol: S.PROTOCOL, players: [...clients].filter(c => c.joined).length, max: MAX_PLAYERS, time: W.time }));
    } else { res.writeHead(404); res.end(); }
  });
  const wss = new WebSocketServer({ server: httpServer, maxPayload: 64 * 1024, perMessageDeflate: { threshold: 500, zlibDeflateOptions: { level: 3, memLevel: 7 }, concurrencyLimit: 8 } });   // updates are squeezed so each one fits in a single network packet: a lost packet then costs one update, not a multi-packet one
  /* Every player has two connections: the main one, and a second that carries only copies of the position updates (and of the player's own inputs coming back).
     If a packet is lost on one, that connection stalls until it is sent again, but the other usually keeps flowing, so the game does not freeze. */
  wss.on('connection', (ws, req) => {
    const tok = /[?&]s2=([0-9a-f]{16,64})/.exec((req && req.url) || '');
    if (tok) { let own = null; for (const q of clients) if (q.s2tok === tok[1]) { own = q; break; } if (!own) { try { ws.close(); } catch (e) { } return; }
      if (own.ws2) { try { own.ws2.close(); } catch (e) { } } own.ws2 = ws; ws.on('error', () => { }); ws.on('close', () => { if (own.ws2 === ws) own.ws2 = null; });
      ws.on('message', data => { const now = Date.now(); if (now - own.winStart > 1000) { own.winStart = now; own.msgs = 0; } if (++own.msgs > 120) return; let m; try { m = JSON.parse(data); } catch (e) { return; } if (!m || m.t !== 'in') return; try { onMessage(own, m); } catch (e) { log('error handling message:', e.stack || e); } });
      return; }
    const ip = String(((req && req.headers && req.headers['x-forwarded-for']) || '').split(',')[0].trim() || (req && req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
    const cl = { ws, ip, joined: false, name: '', charId: 0, admin: false, app: null, msgs: 0, winStart: Date.now(), s2tok: require('crypto').randomBytes(12).toString('hex'), sq: 0, ws2: null };
    clients.add(cl);
    ws.on('message', data => {
      const now = Date.now(); if (now - cl.winStart > 1000) { cl.winStart = now; cl.msgs = 0; } if (++cl.msgs > 120) return;
      let m; try { m = JSON.parse(data); } catch (e) { return; }
      try { onMessage(cl, m); } catch (e) { log('error handling message:', e.stack || e); }
    });
    ws.on('close', () => {
      clients.delete(cl); if (cl.ws2) { try { cl.ws2.close(); } catch (e) { } cl.ws2 = null; } if (!cl.joined) return;
      const c = W.chars.get(cl.charId);
      if (c && c.car && CARS) { const v = CARS.all.get(c.car); if (v) CARS.exitTo(c, v, true); else c.car = 0; }
      if (c && c.alive) { if (!cl.match) { W.profiles[cl.name] = { inv: c.inv, equip: c.equip, eqx: c.eqx, carry: c.carry, x: c.x, z: c.z, deck: deckSave(c), hp: Math.min(c.hp, c.maxHp - (c.ringHp || 0)), fed: c.fed, blood: c.blood || undefined }; saveCompanions(cl.name); } removeChar(c); }   // in a match the real character was put away on joining; the match character is simply dropped
      else if (c) c.client = null;
      broadcastMsg(`${cl.name} left`, 'info'); log(`${cl.name} left`); socialLeft(cl.name);
    });
    ws.on('error', () => { });
  });
  /* fixed-step loop on the wall clock: the world's clock never drifts from real time, so clients' smoothing stays in step; a late tick is caught up (at most 3 at once) */
  let nextTick = now_(), loop = null, running = true;
  const runLoop = () => { if (!running) return; const t = now_(); let n = 0; while (t >= nextTick && n < 3) { try { tick(); } catch (e) { log('tick error:', e.stack || e); } nextTick += TICK * 1000; n++; } if (t - nextTick > 250) nextTick = t; loop = setTimeout(runLoop, Math.max(0, Math.min(TICK * 1000, nextTick - now_()))); };
  runLoop();
  httpServer.on('error', e => { log('server error:', e.message); running = false; clearTimeout(loop); if (opts.onError) opts.onError(e); });
  httpServer.listen(port, () => { log(`${serverName} v${VERSION} listening on port ${port}`); if (opts.onListening) opts.onListening(); });
  function stop() { try { gcObs && gcObs.disconnect(); loopMon && loopMon.disable(); } catch (e) { } running = false; clearTimeout(loop); for (const cl of clients) { try { stashProfile(cl); if (cl.joined && !cl.match) saveCompanions(cl.name); } catch (e) { } } save(); for (const cl of clients) try { cl.ws.close(); } catch (e) { } wss.close(); httpServer.close(); }
  return { get talk() { return TALK; }, stop, port, world: W, save, _debug: { cars: () => CARS, tick, FORTS, craft, lookChanged, packOn, quiverFix, invAdd, fireOp, sever, startRoll, startRoll, fortOp, stepFortAddons, shopOp, useAction: typeof useAction === 'function' ? useAction : null, takeItem, knockDown, townPopulate, stepPeddler, hwTrade, vendorOp, vendorOut, makeMine, mineEnter, usePortal, dungeons, portals, dunFree, petOp, petOf, petOut, animalUse, hostileTo, tryClimb, grabLog, dropCarry, dropAction, logWoods, spawnPlayer, deathTotem, mobaBarrel, towerRuin, laneOp, mobaBots, shopOp, mobaGain, mobaSpend, mobaWave, useAbility, damageTower, die, command, mobaJoin, mobaLeave, mobaEnd, match: () => Match, storeOp, plotUse, hwPickJob, hwFind, hwMembers, hwInv, hurt, stepWildlife, sleepIn, wake, shipFurniture, wallCross, hostileTo, TOWN, castSkill, stepWardens, hwRaidStep, findPath, losClear, navBuild, NAV, rangedRelease, speedFor, saveBegin, saveStep, damageStruct, worldHit, ignite, stepBurning, enhance, storeOp, invOp, invPut, packOff, stepIsleLife, stepTreasure, wayUse, wayGo, useTargets, deckJump, shipWreck, takeItem, rangedPress, invCount, useAbility, critters, critSpawn, setWeather, stepWeather, ev, structOut, signStatus, stepSigns, bedroomOf, stepSettlements, penOp, stepPens, sizeAnimal, spawnAnimal, die, hurt, stepFaeWild, shipByKey, deckBoard, galleonBoard, spawnSea, stepSea, seaBag, projs, fishes, lines, spawnSchool, stepFish, stepLines, castLine, spawnBoat, launchBoat, mountHorse, spawnItem, bedroomOf, addStruct, prof: () => { const o = {}; for (const k in PROF.sum) o[k] = [+(PROF.sum[k] / Math.max(1, PROF.n)).toFixed(2), +PROF.max[k].toFixed(1)]; o.ticks = PROF.n; o.slow = PROF.slow || 0; o.spikes = PROF.spikes || []; return o; }, profReset: () => { PROF.sum = {}; PROF.max = {}; PROF.n = 0; PROF.slow = 0; }, worldHit, towerOp, stepTowers, damageTower, claimBlocks, HEXES, CompanionAI, W_forts: () => W.forts, FORTS, fortOp, damagePost, stepForts, guardsAlive, guardRoles, freeAt, fireProj, makeDungeon, findPath, dungeons, portals, stepDungeons, NIGHT, gainXp, lvlOp, recalc, spawnNpc, hurt, stepZombies, lightNear, command, findPath, losClear, NAV, knockDown, fireProj, projs } };
}

module.exports = { start, VERSION };
if (require.main === module) {
  const srv = start({ port: +process.env.PORT || 7778, save: process.env.SAVE || path.join(__dirname, 'data', 'world.json') });
  const quit = () => { console.log('[city] saving and shutting down'); srv.stop(); setTimeout(() => process.exit(0), 300); };
  process.on('SIGINT', quit); process.on('SIGTERM', quit);
}
