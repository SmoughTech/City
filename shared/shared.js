/* City — shared rules used by both the server (Node) and the game client (browser). Built on Sunder's: everything about
   moving, fighting, swimming and bodies is Sunder's own; the world is the city (shared/city.js) instead of Sunder's lands.
   CITY_MODE turns Sunder's world generation off: no terrain, forests, rocks, towns, forts, islands or camps. */
(function (root) {
  'use strict';
  const PROTOCOL = 201;   // City on the Sunder engine (City 0.7 and earlier spoke 4; Sunder speaks 1xx)
  const CITY_MODE = true;
  const CITYLIB = typeof module !== 'undefined' && module.exports && typeof require === 'function' ? require('./city.js') : root.CITY;
  let CITYW = null;       // this world's city layout (from the seed)
  const INV_SIZE = 24;
  /* packs: worn in the pack slot, each adds places to your inventory */
  const PACKS = { satchel: 8, backpack: 16, explorer_pack: 24 };
  const QUIVER_SLOTS = 4;   // a worn quiver (its own slot) adds this many places at the very end of the inventory, for arrows and bolts only (quiverOk)
  const invSizeOf = equip => INV_SIZE + ((equip && PACKS[equip.back]) || 0) + (equip && equip.quiver ? QUIVER_SLOTS : 0);   // a pack is worn on the back, where a cape would go; the places past the first INV_SIZE are the pack's own, and stay with it when it comes off
  const HALF = 500;           // the mainland is 1000 x 1000 m
  const SEA = 1000, ZMAX = HALF + SEA, WEST = 1000, XMIN = -HALF - WEST;   // the western lands and the western sea run another 1000 m past the old west edge (x = -500 to -1500), which makes the world a 2000 m square
  const _SEA_NOTE = 0;   // the southern sea runs from the mainland's south coast (z = 500) to z = 1500
  const inWorld = (x, z, pad = 0) => x > XMIN + pad && x < HALF - pad && z > -HALF + pad && z < ZMAX - pad;
  const CB = CITYLIB.BOUNDS;
  const clampWX = (x, pad = 0) => Math.min(CB.x1 - pad, Math.max(CB.x0 + pad, x)), clampWZ = (z, pad = 0) => Math.min(CB.z1 - pad, Math.max(CB.z0 + pad, z));
  const TC = { x: -5000, z: -5000 };   // Sunder's starter town: there is none in the city, so it is put far outside the world
  const FORT_R = 21;
  const FORTS = [];   // no forts in the city   // the last two stand in the western lands
  /* how dangerous a spot is: 0 at the starter town, 1 in the far north-east corner; tiers 1-5 */
  const danger = (x, z) => Math.min(1, Math.hypot(x - TC.x, z - TC.z) / 1050);
  const tierAt = (x, z) => 1 + Math.min(4, Math.floor(danger(x, z) * 5));
  const SPAWN_R = 12;         // clear area around the origin
  const DIRS = ['left', 'right', 'up', 'down'];
  const MIRROR = { left: 'right', right: 'left', up: 'up', down: 'down' };

  function rng(seed) { let a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash2(x, z, s) { let h = (x * 374761393 + z * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function noise(x, z, s) {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi; const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = hash2(xi, zi, s), b = hash2(xi + 1, zi, s), c = hash2(xi, zi + 1, s), d = hash2(xi + 1, zi + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, z, s, oct) { let a = 0, f = 1, amp = 0.5, n = 0; for (let i = 0; i < oct; i++) { a += noise(x * f, z * f, s + i * 31) * amp; n += amp; f *= 2.03; amp *= 0.5; } return a / n; }
  const sstep = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };

  /* ---------------- terrain: seeded heightmap with biomes, rivers and lakes ---------------- */
  const WL = -0.45;                       // water level
  let TERR = null;                        // current terrain (one world per process)
  /* biomes: the meadows round the starter town are gentle; it gets colder to the north, drier to the east, and the north-east corner is ash and fire */
  const BIOMES = [
    { id: 'meadow', name: 'Greenmeadow', ground: 0x6f9447, ground2: 0x86a04c, trees: { oak: 0.5, birch: 0.42, pine: 0.08 }, dens: 0.8, rocks: 0.6, grass: 1 },
    { id: 'plains', name: 'The Wold', ground: 0x7e9449, ground2: 0x9aa055, trees: { oak: 0.7, birch: 0.3 }, dens: 0.35, rocks: 0.8, grass: 1 },
    { id: 'forest', name: 'Deepwood', ground: 0x56783a, ground2: 0x4a6a34, trees: { oak: 0.45, birch: 0.3, pine: 0.25 }, dens: 1.3, rocks: 0.7, grass: 0.8 },
    { id: 'swamp', name: 'Mirefen', ground: 0x4c5a32, ground2: 0x5c5a3a, trees: { oak: 0.75, birch: 0.25 }, dens: 0.85, rocks: 0.3, grass: 0.9 },
    { id: 'taiga', name: 'Pinehollow', ground: 0x5b7048, ground2: 0x6d7a58, trees: { pine: 0.85, birch: 0.15 }, dens: 1.2, rocks: 1.1, grass: 0.6 },
    { id: 'snow', name: 'The Rime', ground: 0xdfe4e8, ground2: 0xc6ced6, trees: { pine: 1 }, dens: 0.45, rocks: 1.4, grass: 0 },
    { id: 'badlands', name: 'Redscar', ground: 0xb07a4a, ground2: 0xc28e58, trees: { oak: 0.6, pine: 0.4 }, dens: 0.1, rocks: 1.6, grass: 0.15 },
    { id: 'ash', name: 'Cinderwaste', ground: 0x3e3a38, ground2: 0x524440, trees: { pine: 1 }, dens: 0.05, rocks: 1.5, grass: 0 },
    { id: 'isle', name: 'The Saltisles', ground: 0x8aa24e, ground2: 0x9aac5a, trees: { oak: 0.45, birch: 0.55 }, dens: 0.7, rocks: 0.7, grass: 0.9 },
    { id: 'sea', name: 'The Shattered Sea', ground: 0xb8a878, ground2: 0xa89868, trees: {}, dens: 0, rocks: 0, grass: 0 },
    { id: 'fae', name: 'The Fae Isle', ground: 0x4a7c86, ground2: 0x6a5c9c, trees: {}, dens: 0, rocks: 0.6, grass: 1.3 },
    { id: 'tide', name: 'Crab Isle', ground: 0xd8c690, ground2: 0xc8b27a, trees: {}, dens: 0, rocks: 0.8, grass: 0.25 }
  ];
  const BIOME_ID = {}; BIOMES.forEach((b, i) => BIOME_ID[b.id] = i);
  const ASH_C = { x: 440, z: -440 }, ASH_W = { x: -1310, z: 290 };   // a second burnt land in the far south-west
  /* low-frequency climate: cold (north), wet, dry (east), ash (north-east corner), start (near the starter town) */
  function climateRaw(x, z, seed) {
    const cold = sstep(0.25, 0.85, (-z / HALF) * 0.7 + 0.15 + (fbm(x / 170, z / 170, seed + 41, 2) - 0.5) * 0.55);
    const wet = fbm(x / 120, z / 120, seed + 43, 3);
    let dry = sstep(0.45, 0.85, (x / HALF) * 0.6 + 0.3 + (fbm(x / 150, z / 150, seed + 47, 2) - 0.5) * 0.55) * (1 - cold);
    const awx = x + (fbm(x / 110, z / 110, seed + 51, 2) - 0.5) * 190, awz = z + (fbm(x / 110, z / 110, seed + 52, 2) - 0.5) * 190;   // the burnt lands' outlines are pulled about so they are not round
    let ash = sstep(0.0, 0.25, 1 - Math.hypot(awx - ASH_C.x, awz - ASH_C.z) / (260 + (fbm(x / 60, z / 60, seed + 45, 2) - 0.5) * 120));
    if (x < -HALF) {   // the western lands: a desert in the far north-west, burnt ground in the south-west
      dry = Math.max(dry, sstep(0.45, 0.85, ((-x - HALF) / WEST) * 0.75 + (-z / HALF) * 0.22 - 0.02 + (fbm(x / 150, z / 150, seed + 47, 2) - 0.5) * 0.55) * (1 - cold * 0.6));
      ash = Math.max(ash, sstep(0.0, 0.25, 1 - Math.hypot(awx - ASH_W.x, awz - ASH_W.z) / (190 + (fbm(x / 60, z / 60, seed + 45, 2) - 0.5) * 110))); }
    const start = 1 - sstep(0.13, 0.25, danger(x, z));
    return [cold, wet, dry, ash, start];
  }
  function biomeOf(c) {
    const [cold, wet, dry, ash, start] = c;
    if (ash > 0.5) return 7;                // ash
    if (start > 0.5) return 0;              // meadow
    if (cold > 0.72) return 5;              // snow
    if (cold > 0.42) return 4;              // taiga
    if (dry > 0.5) return 6;                // badlands
    if (wet > 0.63) return 3;                // swamp
    if (wet > 0.5) return 2;               // forest
    return 1;                               // plains
  }
  const SETTLE_FLAT = 34;
  function genTerrain(seed) {
    if (CITY_MODE) return { seed, city: CITYLIB.gen(seed) };
    const E = HALF + 34, res = 1, N = Math.round(E * 2 / res) + 1, H = new Float32Array(N * N);
    // climate on a coarse 4 m grid (it changes slowly), looked up with bilinear filtering
    const cres = 4, CN = Math.round(E * 2 / cres) + 1, C = [0, 1, 2, 3, 4].map(() => new Float32Array(CN * CN));
    for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) { const c = climateRaw(-E + i * cres, -E + j * cres, seed); for (let f = 0; f < 5; f++) C[f][j * CN + i] = c[f]; }
    const R = rng((seed ^ 0x5eed) >>> 0);
    // rivers: two long ones running west-east, a western link between them and a southern branch; each meanders about its line
    const mk = (axis, base, from, to, w, depth) => { const p1 = R() * 6.28, p2 = R() * 6.28, p3 = R() * 6.28, A = 22 + R() * 10; return { axis, base, from, to, w, depth, f: t => base + Math.sin(t / 95 + p1) * A + Math.sin(t / 38 + p2) * 9 + Math.sin(t / 14 + p3) * 2.5, reach: A + 12 + w + 10 }; };
    const rivers = [mk('x', 188 + R() * 16, -E, E, 5.5, 1.3), mk('x', -200 + R() * 16, -E, E, 5, 1.2), mk('z', -190 + R() * 12, -200, 195, 3.4, 0.8), mk('z', 200 + R() * 14, 185, E, 3.2, 0.75), mk('z', 108 + R() * 12, -200, 195, 1.8, 0.55)];
    const settle = [{ x: TC.x, z: TC.z, r: TOWN_HALF }].concat(FORTS.filter(f => f.id !== 'isle').map(f => ({ x: f.x, z: f.z, r: FORT_R })));
    const riverD = (x, z) => { let best = 1e9; for (const rv of rivers) { const t = rv.axis === 'x' ? x : z, c = rv.axis === 'x' ? z : x; if (t < rv.from || t > rv.to) continue; const fc = rv.f(t); if (Math.abs(c - fc) > rv.reach + 40) continue; const sl = rv.f(t + 0.5) - rv.f(t - 0.5); best = Math.min(best, Math.abs(c - fc) / Math.sqrt(1 + sl * sl) - rv.w); } return best; };
    const lakes = [];
    for (let k = 0; k < 600 && lakes.length < 16; k++) {
      const x = (R() * 2 - 1) * (HALF - 40), z = (R() * 2 - 1) * (HALF - 40), r = 12 + R() * 16;
      if (settle.some(s => Math.hypot(s.x - x, s.z - z) < s.r + SETTLE_FLAT + r * 1.6 + 8) || riverD(x, z) < r * 1.6 + 10 || lakes.some(l => Math.hypot(l.x - x, l.z - z) < (l.r + r) * 1.6 + 20)) continue;
      lakes.push({ x, z, r, e: 0.6 + R() * 0.7, a: R() * 3 });
    }
    const carve = (h, d, w, depth) => { if (d < w) return Math.min(h, WL - depth * (1 - (d / w) * (d / w))); if (d < w + 8) return Math.min(h, WL + 0.2 + (d - w) * 0.32); return h; };
    const T = { seed, H, N, E, res, WL, C, CN, cres, rivers, lakes };
    // climate south of the old coast too (the landmasses there have regions of their own now), on the same spacing
    { const SCZ = Math.round((ZMAX + 34 - E) / cres) + 1, SC = [0, 1, 2, 3, 4].map(() => new Float32Array(CN * SCZ)); for (let j = 0; j < SCZ; j++) for (let i = 0; i < CN; i++) { const c = climateRaw(-E + i * cres, E + j * cres, seed); for (let f = 0; f < 5; f++) SC[f][j * CN + i] = c[f]; } T.SC = SC; T.SCZ = SCZ; }
    const capes = T.capes = genCapes(seed);
    const cl = [0, 0, 0, 0, 0];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -E + i * res, z = -E + j * res; climateAt(T, x, z, cl); const [cold, wet, dry, ash] = cl;
      let h = 1.3 + (fbm(x / 48, z / 48, seed + 1, 3) - 0.5) * 4.2 + (noise(x / 13, z / 13, seed + 2) - 0.5) * 0.7;
      const p = fbm(x / 72, z / 72, seed + 11, 2); h += 3.0 * sstep(0.585, 0.6, p) + 2.6 * sstep(0.69, 0.703, p);
      // mountains in the cold north, mesas in the dry east, broken ground in the ashlands, sunken pools in the fens
      const mt = sstep(0.55, 0.95, cold); if (mt > 0) { const rg = 1 - Math.abs(fbm(x / 80, z / 80, seed + 13, 3) * 2 - 1); h += mt * rg * rg * 16; }
      if (dry > 0.2) { const p2 = fbm(x / 55, z / 55, seed + 17, 2); h += sstep(0.2, 0.6, dry) * (4.5 * sstep(0.53, 0.545, p2) + 4 * sstep(0.63, 0.645, p2)); }
      if (ash > 0.1) h += ash * (fbm(x / 26, z / 26, seed + 19, 2) - 0.35) * 7;
      const sw = sstep(0.6, 0.7, wet) * (1 - dry) * (1 - cold) * (1 - ash); if (sw > 0) h = h * (1 - sw) + sw * (WL + 0.25 + (noise(x / 8, z / 8, seed + 23) - 0.56) * 1.7);
      // the town and the forts sit on flat ground
      for (const st of settle) { const dx = x - st.x, dz = z - st.z; if (Math.abs(dx) > st.r + SETTLE_FLAT + 40 || Math.abs(dz) > st.r + SETTLE_FLAT + 40) continue; const d = Math.hypot(dx, dz) - (st.r + 8); h *= sstep(0, SETTLE_FLAT, d); }
      // rivers (distance measured across their local direction)
      for (const rv of rivers) {
        const t = rv.axis === 'x' ? x : z, c = rv.axis === 'x' ? z : x; if (t < rv.from - 8 || t > rv.to + 8) continue; const fc = rv.f(t); if (Math.abs(c - fc) > rv.reach) continue;
        const sl = rv.f(t + 0.5) - rv.f(t - 0.5); let d = Math.abs(c - fc) / Math.sqrt(1 + sl * sl); const over = Math.max(rv.from - t, t - rv.to, 0); d = Math.hypot(d, over);
        h = carve(h, d, rv.w + noise(t / 30, 3, seed + 5) * 1.6, rv.depth + noise(t / 22, 7, seed + 6) * 1.2);
      }
      for (const L of lakes) { const cx = x - L.x, cz = z - L.z; if (Math.abs(cx) > L.r * 1.8 || Math.abs(cz) > L.r * 1.8) continue; const ca = Math.cos(L.a), sa = Math.sin(L.a); const u = (cx * ca + cz * sa) / L.r, v = (-cx * sa + cz * ca) / (L.r * L.e); const de = Math.sqrt(u * u + v * v) * (1 + (noise(x / 9, z / 9, seed + 9) - 0.5) * 0.25); if (de < 1) h = Math.min(h, WL - 2.6 * (1 - de * de) - 0.05); else if (de < 1.6) h = Math.min(h, WL + 0.2 + (de - 1) * L.r * 0.3); }
      const ed = Math.max(x, -z) - (HALF - 12), es = z - coastZ(x, seed); if (es > 0) h += (seabed(x, z, seed) - h) * sstep(0, 42, es);
      if (z > HALF - 130) for (const I of capes) if (Math.abs(x - I.x) < I.R && Math.abs(z - I.z) < I.R) h = Math.max(h, isleH(I, x, z, seed));   // the south coast slopes into the sea (the old west cliff is gone: the western lands carry on from there)
      if (ed > 0) h += ed * 0.5 + sstep(0, 8, ed) * 5;
      H[j * N + i] = h;
    }
    for (let i = 1; i < N - 1; i += 2) H[(N - 1) * N + i] = (H[(N - 1) * N + i - 1] + H[(N - 1) * N + i + 1]) / 2;   // the last row meets the sea's coarser grid: make it agree with it between that grid's points
    // the southern sea on a 2 m grid: a seabed that deepens offshore, islands, and cliffs at the far edges
    { const SR = 2, SZ0 = E, SNX = Math.round(2 * E / SR) + 1, SNZ = Math.round((ZMAX + 34 - SZ0) / SR) + 1, S = new Float32Array(SNX * SNZ), isles = genIsles(seed);
      /* a walled city on the first big island east of the middle (the nearest of them to the mainland; the easternmost if none lies east): its ground is levelled like every town's */
      { const lands = isles.filter(I => I.kind === 'land'), east = lands.filter(I => I.x > 0).sort((a, b) => a.z - b.z), pick = east[0] || lands.slice().sort((a, b) => b.x - a.x)[0]; T.oldCity = pick ? [Math.round(pick.x), Math.round(pick.z)] : null; }   // where Saltmoor used to stand (the old waystones still keep clear of it, so they stay where they were)
      const masses = genMasses(seed), SE = masses.filter(M => !M.west), special = isles.filter(I => I.kind === 'pirate' || I.kind === 'fae' || I.kind === 'crab'), clearOf = (x, z) => Math.min(...special.map(K => Math.hypot(x - K.x, z - K.z) - (K.r * 1.3 + 115)), 1e9), cands = [SE[0].city], landOK = q => q[0] < HALF - 80 && q[1] < ZMAX - 80 && [[0, 0], [55, 0], [-55, 0], [0, 55], [0, -55]].every(o => massQ(SE[0], q[0] + o[0], q[1] + o[1]) < 0.8), spot = (() => { for (let gx = 380; gx >= 0; gx -= 30) for (let gz = 1250; gz <= 1400; gz += 30) cands.push([gx, gz]); return cands.find(q => clearOf(q[0], q[1]) > 0 && landOK(q)) || cands.filter(landOK).sort((a, b) => clearOf(b[0], b[1]) - clearOf(a[0], a[1]))[0] || cands[0]; })(), IF = { id: 'isle', name: 'Saltmoor', x: Math.round(spot[0]), z: Math.round(spot[1]), tier: 4 }; T.isleFort = IF; T.masses = masses;   // the walled city of the isles stands on the great south-eastern landmass
      { const R2 = rng((seed ^ 0x1a4e5) >>> 0); for (const M of SE) { M.rivers = []; M.lakes = []; for (let k = 0; k < 300 && M.lakes.length < 4; k++) { const l = M.lobes[Math.floor(R2() * M.lobes.length)], a = R2() * 6.283, d = l.r * R2() * 0.55, x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d, r = 10 + R2() * 14; if (massQ(M, x, z) > 0.6 || Math.hypot(x - IF.x, z - IF.z) < FORT_R + SETTLE_FLAT + r * 1.6 + 8 || M.lakes.some(q => Math.hypot(q.x - x, q.z - z) < (q.r + r) * 1.6 + 20)) continue; M.lakes.push({ x, z, r, e: 0.6 + R2() * 0.7, a: R2() * 3 }); } } }
      for (const I of capes) isles.push(I); const cl2 = [0, 0, 0, 0, 0];
      for (let j = 0; j < SNZ; j++) for (let i = 0; i < SNX; i++) { const x = -E + i * SR, z = SZ0 + j * SR; let h = seabed(x, z, seed); for (const I of isles) if (Math.abs(x - I.x) < I.R && Math.abs(z - I.z) < I.R) h = Math.max(h, isleH(I, x, z, seed)); for (const M of SE) if (x > M.x0 && x < M.x1 && z > M.z0 && z < M.z1) { let hm = massH(T, M, x, z, seed, cl2, carve); for (const K of special) { const d = Math.hypot(x - K.x, z - K.z), rk = K.r * 1.3 + 15; if (d < rk + 40) hm -= 30 * (1 - sstep(rk, rk + 40, d)) * sstep(FORT_R + SETTLE_FLAT + 4, FORT_R + SETTLE_FLAT + 40, Math.hypot(x - IF.x, z - IF.z)); } h = Math.max(h, hm); }   // the pirate, fae and crab isles keep a bay of open water around them
        if (IF && Math.abs(x - IF.x) < FORT_R + SETTLE_FLAT + 12 && Math.abs(z - IF.z) < FORT_R + SETTLE_FLAT + 12) h *= sstep(0, SETTLE_FLAT, Math.hypot(x - IF.x, z - IF.z) - (FORT_R + 8));
        const ed = Math.max(x - (HALF - 12), z - (ZMAX - 12)); if (ed > 0) h += ed * 0.5 + sstep(0, 8, ed) * 5; S[j * SNX + i] = h; }
      for (const I of capes) isles.pop(); Object.assign(T, { S, SR, SZ0, SNX, SNZ, isles }); }
    genWestTerrain(T, seed, carve);
    return T;
  }

  /* The west: everything past the old west edge, on one 2 m grid. North of the coast it is land made the same way as the mainland (so the ground runs on without a seam),
     with its own rivers and lakes; south of it the sea carries on, with its own islands. Nothing east of x = -500 is touched. */
  function genWestTerrain(T, seed, carve) {
    const E = T.E, WR = 1, X0 = XMIN - 34, Z0 = -E, NX = Math.round((-HALF - X0) / WR) + 1, NZ = Math.round((E - Z0) / WR) + 1, H = new Float32Array(NX * NZ);   // the land on a 1 m grid like the mainland's; the sea below it on a 2 m grid like the old sea's
    // climate for the west on the same 4 m spacing as the mainland's, lined up with it
    { const cres = T.cres, WCN = Math.round((-E - X0) / cres) + 1, WCZ = Math.round((ZMAX + 34 - Z0) / cres) + 1, WC = [0, 1, 2, 3, 4].map(() => new Float32Array(WCN * WCZ));
      for (let j = 0; j < WCZ; j++) for (let i = 0; i < WCN; i++) { const c = climateRaw(X0 + i * cres, Z0 + j * cres, seed); for (let f = 0; f < 5; f++) WC[f][j * WCN + i] = c[f]; }
      Object.assign(T, { WC, WCN, WCZ, WX0: X0 }); }
    const R = rng((seed ^ 0x3e57a) >>> 0);
    const mk = (axis, base, from, to, w, depth) => { const p1 = R() * 6.28, p2 = R() * 6.28, p3 = R() * 6.28, A = 22 + R() * 10; return { axis, base, from, to, w, depth, f: t => base + Math.sin(t / 95 + p1) * A + Math.sin(t / 38 + p2) * 9 + Math.sin(t / 14 + p3) * 2.5, reach: A + 12 + w + 10 }; };
    // the mainland's two long rivers carry on west and end in lakes; new ones link them and run down to the western sea
    const endN = -1040 - R() * 120, endS = -900 - R() * 120;
    const rivers = [Object.assign({}, T.rivers[0], { from: endS, to: -E + 60 }), Object.assign({}, T.rivers[1], { from: endN, to: -E + 60 }),
      mk('z', -760 - R() * 60, -200, 195, 3.2, 0.8), mk('z', -1180 - R() * 60, -330, ZMAX, 3.6, 0.85), mk('z', -640 - R() * 40, 190, HALF + 34, 2.6, 0.7), mk('x', 800 + R() * 60, -1400, -700, 3, 0.75)];   // the fourth runs on south through the south-western landmass to the sea; the last crosses that landmass from west to east
    const riverD = (x, z) => { let best = 1e9; for (const rv of rivers) { const t = rv.axis === 'x' ? x : z, c = rv.axis === 'x' ? z : x; if (t < rv.from || t > rv.to) continue; const fc = rv.f(t); if (Math.abs(c - fc) > rv.reach + 40) continue; const sl = rv.f(t + 0.5) - rv.f(t - 0.5); best = Math.min(best, Math.abs(c - fc) / Math.sqrt(1 + sl * sl) - rv.w); } return best; };
    const lakes = [{ x: endS, z: T.rivers[0].f(endS), r: 26, e: 0.9, a: 0.4 }, { x: endN, z: T.rivers[1].f(endN), r: 30, e: 0.8, a: 1.1 }];
    const settle = FORTS.filter(f => f.west).map(f => ({ x: f.x, z: f.z, r: FORT_R })), SW = (T.masses || []).filter(M => M.west);
    for (const M of SW) { M.rivers = [rivers[3], rivers[5]]; M.lakes = []; for (let k = 0; k < 400 && M.lakes.length < 6; k++) { const l = M.lobes[Math.floor(R() * M.lobes.length)], a = R() * 6.283, d = l.r * R() * 0.55, x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d, r = 11 + R() * 16; if (z < HALF + 40 || massQ(M, x, z) > 0.6 || riverD(x, z) < r * 1.6 + 10 || M.lakes.some(q => Math.hypot(q.x - x, q.z - z) < (q.r + r) * 1.6 + 20)) continue; M.lakes.push({ x, z, r, e: 0.6 + R() * 0.7, a: R() * 3 }); } }
    for (let k = 0; k < 700 && lakes.length < 20; k++) {
      const x = -HALF - 50 - R() * (WEST - 100), z = (R() * 2 - 1) * (HALF - 40), r = 12 + R() * 18;
      if (settle.some(q => Math.hypot(q.x - x, q.z - z) < q.r + SETTLE_FLAT + r * 1.6 + 8) || riverD(x, z) < r * 1.6 + 10 || lakes.some(l => Math.hypot(l.x - x, l.z - z) < (l.r + r) * 1.6 + 20)) continue;
      lakes.push({ x, z, r, e: 0.6 + R() * 0.7, a: R() * 3 });
    }
    const allLakes = T.lakes.filter(L => L.x - L.r * 1.8 < -HALF + 4).concat(lakes), wisles = genIslesW(seed, T.isles), capesW = (T.capes || []).filter(I => I.x - I.R < -HALF + 4), isles = T.isles.filter(I => I.x - I.R < -HALF + 4).concat(wisles, capesW);
    const cl = [0, 0, 0, 0, 0];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = X0 + i * WR, z = Z0 + j * WR; let h;
      {
        climateAt(T, x, z, cl); const [cold, wet, dry, ash] = cl;
        h = 1.3 + (fbm(x / 48, z / 48, seed + 1, 3) - 0.5) * 4.2 + (noise(x / 13, z / 13, seed + 2) - 0.5) * 0.7;
        const p = fbm(x / 72, z / 72, seed + 11, 2); h += 3.0 * sstep(0.585, 0.6, p) + 2.6 * sstep(0.69, 0.703, p);
        const mt = sstep(0.55, 0.95, cold); if (mt > 0) { const rg = 1 - Math.abs(fbm(x / 80, z / 80, seed + 13, 3) * 2 - 1); h += mt * rg * rg * 16; }
        if (dry > 0.2) { const p2 = fbm(x / 55, z / 55, seed + 17, 2); h += sstep(0.2, 0.6, dry) * (4.5 * sstep(0.53, 0.545, p2) + 4 * sstep(0.63, 0.645, p2)); }
        if (ash > 0.1) h += ash * (fbm(x / 26, z / 26, seed + 19, 2) - 0.35) * 7;
        const sw = sstep(0.6, 0.7, wet) * (1 - dry) * (1 - cold) * (1 - ash); if (sw > 0) h = h * (1 - sw) + sw * (WL + 0.25 + (noise(x / 8, z / 8, seed + 23) - 0.56) * 1.7);
        for (const st of settle) { const dx = x - st.x, dz = z - st.z; if (Math.abs(dx) > st.r + SETTLE_FLAT + 40 || Math.abs(dz) > st.r + SETTLE_FLAT + 40) continue; h *= sstep(0, SETTLE_FLAT, Math.hypot(dx, dz) - (st.r + 8)); }
        for (const rv of rivers) {
          const t = rv.axis === 'x' ? x : z, c = rv.axis === 'x' ? z : x; if (t < rv.from - 8 || t > rv.to + 8) continue; const fc = rv.f(t); if (Math.abs(c - fc) > rv.reach) continue;
          const sl = rv.f(t + 0.5) - rv.f(t - 0.5); let d = Math.abs(c - fc) / Math.sqrt(1 + sl * sl); const over = Math.max(rv.from - t, t - rv.to, 0); d = Math.hypot(d, over);
          h = carve(h, d, rv.w + noise(t / 30, 3, seed + 5) * 1.6, rv.depth + noise(t / 22, 7, seed + 6) * 1.2);
        }
        for (const L of allLakes) { const cx = x - L.x, cz = z - L.z; if (Math.abs(cx) > L.r * 1.8 || Math.abs(cz) > L.r * 1.8) continue; const ca = Math.cos(L.a), sa = Math.sin(L.a); const u = (cx * ca + cz * sa) / L.r, v = (-cx * sa + cz * ca) / (L.r * L.e); const de = Math.sqrt(u * u + v * v) * (1 + (noise(x / 9, z / 9, seed + 9) - 0.5) * 0.25); if (de < 1) h = Math.min(h, WL - 2.6 * (1 - de * de) - 0.05); else if (de < 1.6) h = Math.min(h, WL + 0.2 + (de - 1) * L.r * 0.3); }
        const es = z - coastZ(x, seed); if (es > 0) h += (seabed(x, z, seed) - h) * sstep(0, 42, es);
        if (z > HALF - 130) { for (const I of capesW) if (Math.abs(x - I.x) < I.R && Math.abs(z - I.z) < I.R) h = Math.max(h, isleH(I, x, z, seed)); for (const M of SW) if (x > M.x0 && x < M.x1 && z > M.z0 && z < M.z1) h = Math.max(h, massH(T, M, x, z, seed, cl, carve)); }   // the south-western landmass is the same ground carried on south
      }
      const ed = Math.max(-z - (HALF - 12), (XMIN + 12) - x); if (ed > 0) h += ed * 0.5 + sstep(0, 8, ed) * 5;
      H[j * NX + i] = h;
    }
    const SR = 2, SNX = Math.round((-HALF - X0) / SR) + 1, SNZ = Math.round((ZMAX + 34 - E) / SR) + 1, WS = new Float32Array(SNX * SNZ);
    for (let j = 0; j < SNZ; j++) for (let i = 0; i < SNX; i++) { const x = X0 + i * SR, z = E + j * SR; let h = seabed(x, z, seed); for (const I of isles) if (Math.abs(x - I.x) < I.R && Math.abs(z - I.z) < I.R) h = Math.max(h, isleH(I, x, z, seed)); for (const M of SW) if (x > M.x0 && x < M.x1 && z > M.z0 && z < M.z1) h = Math.max(h, massH(T, M, x, z, seed, cl, carve));
      const ed = Math.max((XMIN + 12) - x, z - (ZMAX - 12)); if (ed > 0) h += ed * 0.5 + sstep(0, 8, ed) * 5; WS[j * SNX + i] = h; }
    for (let i = 1; i < NX - 1; i += 2) H[(NZ - 1) * NX + i] = (H[(NZ - 1) * NX + i - 1] + H[(NZ - 1) * NX + i + 1]) / 2;
    Object.assign(T, { W: H, WR, WZ0: Z0, WNX: NX, WNZ: NZ, WS, WSR: SR, WSNX: SNX, WSNZ: SNZ, wisles, wrivers: rivers, wlakes: lakes });
  }
  /* Two great landmasses: one fills the south-west corner of the world and joins the western lands' coast, one fills the south-east corner of the old sea.
     They are built like the big islands, from overlapping lobes, only far larger. Fixed places (a little different in outline for every world). */
  function genMasses(seed) {
    const R = rng((seed ^ 0x3a55e5) >>> 0), mk = (id, west, L, city) => { const lobes = L.map(([x, z, r]) => ({ x: x + (R() - 0.5) * 30, z: z + (R() - 0.5) * 30, r: r * (0.92 + R() * 0.16) })); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, sx = 0, sz = 0; for (const l of lobes) { x0 = Math.min(x0, l.x - l.r * 2.4); x1 = Math.max(x1, l.x + l.r * 2.4); z0 = Math.min(z0, l.z - l.r * 2.4); z1 = Math.max(z1, l.z + l.r * 2.4); sx += l.x; sz += l.z; }
      return { id, kind: 'land', mass: 1, west, x: sx / lobes.length, z: sz / lobes.length, r: 200, top: 8 + R() * 3, lobes, x0, x1, z0, z1, city }; };
    return [
      mk(200, 1, [[-1300, 520, 165], [-1085, 512, 160], [-905, 505, 105], [-1240, 700, 185], [-1010, 650, 175], [-885, 590, 105], [-1275, 945, 165], [-1075, 880, 165], [-1195, 1075, 105]]),
      mk(201, 0, [[300, 1315, 150], [145, 1375, 100], [-15, 1405, 70], [395, 1215, 85]], [300, 1320])
    ];
  }
  /* how far out from the middle of a landmass a point is: under 1 is on it (0 at the heart of a lobe) */
  function massQ(M, x, z) { let q = 1e9; for (const L of M.lobes) { const d = Math.hypot(x - L.x, z - L.z) / L.r; if (d < q) q = d; } return q; }
  const onMass = (x, z) => { const T = TERR; if (!T) return false; for (const M of T.masses || []) if (x > M.x0 && x < M.x1 && z > M.z0 && z < M.z1 && massQ(M, x, z) < 1.12) return true; for (const I of T.capes || []) if (Math.hypot(x - I.x, z - I.z) < I.r * 1.25) return true; return false; };
  /* the ground of the open country before rivers, lakes and towns are cut into it: the same recipe everywhere (mainland, western lands, the southern landmasses) */
  function landBase(x, z, seed, cl) {
    const [cold, wet, dry, ash] = cl;
    let h = 1.3 + (fbm(x / 48, z / 48, seed + 1, 3) - 0.5) * 4.2 + (noise(x / 13, z / 13, seed + 2) - 0.5) * 0.7;
    const p = fbm(x / 72, z / 72, seed + 11, 2); h += 3.0 * sstep(0.585, 0.6, p) + 2.6 * sstep(0.69, 0.703, p);
    const mt = sstep(0.55, 0.95, cold); if (mt > 0) { const rg = 1 - Math.abs(fbm(x / 80, z / 80, seed + 13, 3) * 2 - 1); h += mt * rg * rg * 16; }
    if (dry > 0.2) { const p2 = fbm(x / 55, z / 55, seed + 17, 2); h += sstep(0.2, 0.6, dry) * (4.5 * sstep(0.53, 0.545, p2) + 4 * sstep(0.63, 0.645, p2)); }
    if (ash > 0.1) h += ash * (fbm(x / 26, z / 26, seed + 19, 2) - 0.35) * 7;
    const sw = sstep(0.6, 0.7, wet) * (1 - dry) * (1 - cold) * (1 - ash); if (sw > 0) h = h * (1 - sw) + sw * (WL + 0.25 + (noise(x / 8, z / 8, seed + 23) - 0.56) * 1.7);
    return h;
  }
  /* a landmass: open country like the mainland's (its own lakes and rivers), easing down to a shore with bays and headlands */
  function massH(T, M, x, z, seed, cl, carve) {
    const q0 = massQ(M, x, z), q = q0 + (fbm(x / 62, z / 62, seed + 91, 3) - 0.5) * 0.75 * sstep(0.3, 0.75, q0);
    if (q >= 1) return WL + 0.35 - (q - 1) * 9;
    climateAt(T, x, z, cl); let h = landBase(x, z, seed, cl);
    for (const rv of M.rivers || []) { const t = rv.axis === 'x' ? x : z, c = rv.axis === 'x' ? z : x; if (t < rv.from - 8 || t > rv.to + 8) continue; const fc = rv.f(t); if (Math.abs(c - fc) > rv.reach) continue;
      const sl = rv.f(t + 0.5) - rv.f(t - 0.5); let d = Math.abs(c - fc) / Math.sqrt(1 + sl * sl); const over = Math.max(rv.from - t, t - rv.to, 0); d = Math.hypot(d, over); h = carve(h, d, rv.w + noise(t / 30, 3, seed + 5) * 1.6, rv.depth + noise(t / 22, 7, seed + 6) * 1.2); }
    for (const L of M.lakes || []) { const cx = x - L.x, cz = z - L.z; if (Math.abs(cx) > L.r * 1.8 || Math.abs(cz) > L.r * 1.8) continue; const ca = Math.cos(L.a), sa = Math.sin(L.a); const u = (cx * ca + cz * sa) / L.r, v = (-cx * sa + cz * ca) / (L.r * L.e); const de = Math.sqrt(u * u + v * v) * (1 + (noise(x / 9, z / 9, seed + 9) - 0.5) * 0.25); if (de < 1) h = Math.min(h, WL - 2.6 * (1 - de * de) - 0.05); else if (de < 1.6) h = Math.min(h, WL + 0.2 + (de - 1) * L.r * 0.3); }
    const inland = 1 - sstep(0.6, 1, q), shore = WL + 0.5; return shore + inland * (h - shore);
  }
  /* where the mainland's south coast runs: no longer a straight line, but bays cut north into the land (and capes built out into the sea: genCapes) */
  function coastZ(x, seed) { const k = Math.min(sstep(70, 170, Math.abs(x - TC.x)), sstep(70, 170, Math.abs(x - 385))); return HALF - 12 - k * (44 * sstep(0.42, 0.78, noise(x / 130, 7.7, seed + 71)) + 16 * noise(x / 41, 3.3, seed + 72)); }   // (the bays keep clear of the starter town and of Dunmere, which stand near the coast)
  function genCapes(seed) {
    const R = rng((seed ^ 0xca9e5) >>> 0), L = [];
    for (let x = -700 + R() * 60; x < 450; x += 120 + R() * 110) { if (R() < 0.25) continue; const r = 38 + R() * 46, z = HALF + 2 + R() * 34, lobes = [{ x, z, r }]; if (R() < 0.6) { const a = 0.6 + R() * 1.9, d = r * (0.6 + R() * 0.5); lobes.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, r: r * (0.5 + R() * 0.3) }); }
      L.push({ id: 300 + L.length, kind: 'isle', cape: 1, x: +x.toFixed(1), z: +z.toFixed(1), r: +r.toFixed(1), R: r * 2.6 + 40, top: 2.5 + R() * 3, lobes }); }
    return L;
  }
  /* the western sea's islands (their own dice, so the old islands stay exactly where they are) */
  function genIslesW(seed, old) {
    const R = rng((seed ^ 0x77e57) >>> 0), L = [], want = ['land', 'land', 'land', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle'];
    for (const kind of want) for (let t = 0; t < 600; t++) {
      const r = kind === 'land' ? 80 + R() * 50 : 24 + R() * 16, x = XMIN + 70 + r + R() * (WEST - 120 - r - (r * 1.9 + 20)), z = HALF + 95 + r + R() * (SEA - 190 - 2 * r);   // their skirts stop short of the old sea, so the seabed meets cleanly
      if (L.concat(old || []).some(o => Math.hypot(o.x - x, o.z - z) < o.r + r + 55)) continue;
      const lobes = [{ x, z, r }]; if (kind === 'land') for (let k = 0; k < 3; k++) { const a = R() * 6.28, d = r * (0.45 + R() * 0.35); lobes.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, r: r * (0.45 + R() * 0.25) }); }
      const top = kind === 'land' ? 7 + R() * 7 : 2.5 + R() * 3;
      L.push({ id: 100 + L.length, kind, west: 1, x: +x.toFixed(1), z: +z.toFixed(1), r: +r.toFixed(1), R: r * 1.9 + 20, top, lobes }); break;
    }
    return L;
  }
  /* the seabed: shallow by the coast, deeper further out, with banks and trenches */
  function seabed(x, z, seed) { const dc = Math.max(0, z - HALF); return WL - (1.6 + Math.min(12, dc / 32) + (fbm(x / 90, z / 90, seed + 81, 3) - 0.5) * 3.2 * sstep(20, 120, dc)); }
  /* islands: little ones about the size of a claim hex, a few big landmasses made of overlapping lobes, and some with a purpose (a pirate stronghold, strange isles) */
  function genIsles(seed) {
    const R = rng((seed ^ 0x15e5) >>> 0), L = [], want = ['land', 'land', 'land', 'pirate', 'fae', 'crab', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle', 'isle'];
    for (const kind of want) for (let t = 0; t < 600; t++) {
      const r = kind === 'land' ? 80 + R() * 50 : kind === 'isle' ? 24 + R() * 16 : 40 + R() * 12, x = (R() * 2 - 1) * (HALF - 70 - r), z = HALF + 95 + r + R() * (SEA - 190 - 2 * r);
      if (L.some(o => Math.hypot(o.x - x, o.z - z) < o.r + r + 55)) continue;
      const lobes = [{ x, z, r }]; if (kind === 'land') for (let k = 0; k < 3; k++) { const a = R() * 6.28, d = r * (0.45 + R() * 0.35); lobes.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, r: r * (0.45 + R() * 0.25) }); }
      const top = kind === 'land' ? 7 + R() * 7 : kind === 'pirate' ? 4 : kind === 'fae' ? 8 : 2.5 + R() * 3;
      L.push({ id: L.length, kind, x: +x.toFixed(1), z: +z.toFixed(1), r: +r.toFixed(1), R: r * 1.9 + 20, top, lobes }); break;
    }
    return L;
  }
  function isleH(I, x, z, seed) {
    let best = -1e9; const nz = (fbm(x / 34, z / 34, seed + 91, 3) - 0.5) * 0.5;
    for (const L of I.lobes) { const q = Math.hypot(x - L.x, z - L.z) / L.r + nz; let h;
      if (q < 1) { const inland = 1 - sstep(0.5, 0.95, q); h = WL + 0.35 + 0.5 * (1 - sstep(0.85, 1, q)) + inland * (I.top + (fbm(x / 22, z / 22, seed + 93, 3) - 0.5) * I.top * (I.kind === 'pirate' ? 0.2 : 0.8)); }
      else h = WL + 0.35 - (q - 1) * 9; best = Math.max(best, h); }
    return best;
  }
  function climateAt(T, x, z, out) {
    if (z > T.E && x >= -T.E && T.SC) { const fx = Math.min(T.CN - 1.001, Math.max(0, (x + T.E) / T.cres)), fz = Math.min(T.SCZ - 1.001, Math.max(0, (z - T.E) / T.cres)); const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * T.CN + i, N = T.CN;
      for (let f = 0; f < 5; f++) { const A = T.SC[f]; out[f] = (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + N] * (1 - u) + A[k + N + 1] * u) * v; } return out; }
    if (x < -T.E && T.WC) { const fx = Math.min(T.WCN - 1.001, Math.max(0, (x - T.WX0) / T.cres)), fz = Math.min(T.WCZ - 1.001, Math.max(0, (z + T.E) / T.cres)); const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * T.WCN + i, N = T.WCN;
      for (let f = 0; f < 5; f++) { const A = T.WC[f]; out[f] = (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + N] * (1 - u) + A[k + N + 1] * u) * v; } return out; }
    const fx = Math.min(T.CN - 1.001, Math.max(0, (x + T.E) / T.cres)), fz = Math.min(T.CN - 1.001, Math.max(0, (z + T.E) / T.cres)); const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * T.CN + i, N = T.CN;
    for (let f = 0; f < 5; f++) { const A = T.C[f]; out[f] = (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + N] * (1 - u) + A[k + N + 1] * u) * v; }
    return out;
  }
  const _cl = [0, 0, 0, 0, 0];
  /* which biome a point is in (index into BIOMES); climate() gives the smooth fields behind it */
  function biomeAt(x, z) { if (CITY_MODE) return 0; if (x > DUN.x) return inMobaWide(x, z) && Math.abs(z) > 14 ? 2 : 0;   /* the lane's own ground: meadow down the lane, forest in the jungle */ if (!TERR) return 0; if (z > HALF + 24 && x <= DUN.x) { const F = TERR.faeI || (TERR.faeI = (TERR.isles || []).find(i => i.kind === 'fae') || { x: 1e9, z: 1e9, r: 0 }); if ((x - F.x) ** 2 + (z - F.z) ** 2 < (F.r * 1.35) ** 2) return terrainH(x, z) > WL - 0.2 ? BIOME_ID.fae : BIOME_ID.sea; const C = TERR.crabI || (TERR.crabI = (TERR.isles || []).find(i => i.kind === 'crab') || { x: 1e9, z: 1e9, r: 0 }); if ((x - C.x) ** 2 + (z - C.z) ** 2 < (C.r * 1.35) ** 2) return terrainH(x, z) > WL - 0.2 ? BIOME_ID.tide : BIOME_ID.sea; if (terrainH(x, z) <= WL - 0.2) return BIOME_ID.sea; if (!onMass(x, z)) return BIOME_ID.isle; } return biomeOf(climateAt(TERR, x, z, _cl)); }
  function climate(x, z, out) { return TERR && !CITYW ? climateAt(TERR, x, z, out || [0, 0, 0, 0, 0]) : [0, 0, 0, 0, 1]; }
  /* Waystones. Old runic gates stand about the world (the same places for a given world). Wake one by touching it; a guildstone can be raised into one.
     From any waystone you know you can step to any other, for incorporeal essence: one for every 500 m, at least one. */
  const WAY = { up: { stone: 20, iron_bar: 4, essence_i1: 3 }, per: 500, cd: 8, names: ['Northwatch', 'Eastmere', 'Highmoor', 'Westfall', 'Lowfen', 'Southreach', 'Farshore', 'Stormrest', 'Greywater', 'Emberhold', 'Frostgate', 'Sunspire', 'Duskhollow', 'Thornwick', 'Mistral', 'Oldstones', 'Ravenmark', 'Saltgate', 'Windrest', 'Cinderfall', 'Gullwatch', 'Tidemark', 'Farwater', 'Sablecliff', 'Hollowmere', 'Redfern', 'Stonewake', 'Lastlight'] };
  const wayCost = (ax, az, bx, bz) => Math.max(1, Math.ceil(Math.hypot(ax - bx, az - bz) / WAY.per));
  function genWaystones(seed) {
    if (CITY_MODE) { return []; }
    const R = rng((seed ^ 0x77a75) >>> 0), L = [], T = TERR, P = genPOIs(seed), ok = (x, z) => terrainH(x, z) > WL + 1.4 && [[6, 0], [-6, 0], [0, 6], [0, -6]].every(o => terrainH(x + o[0], z + o[1]) > WL + 0.9) && slopeAt(x, z) < 0.4 && settlementAt(x, z, 45) === null && !(T && T.oldCity && L.length < 9 && Math.hypot(x - T.oldCity[0], z - T.oldCity[1]) < FORT_R + 45) && !P.some(q => Math.hypot(q.x - x, q.z - z) < 70) && !L.some(w => Math.hypot(w.x - x, w.z - z) < 120);
    const put = (x, z) => L.push({ key: 'w' + L.length, name: WAY.names[L.length % WAY.names.length] + ' Waystone', x: Math.round(x), z: Math.round(z) });
    for (const cz of [-290, 290]) for (const cx of [-300, 0, 300]) for (let t = 0; t < 60; t++) { const x = cx + (R() - 0.5) * 220, z = cz + (R() - 0.5) * 220; if (Math.max(Math.abs(x), Math.abs(z)) < HALF - 40 && ok(x, z)) { put(x, z); break; } }
    for (const I of (T && T.isles) || []) { if (I.kind !== 'land') continue; for (let t = 0; t < 80; t++) { const a = R() * 6.283, d = I.r * (0.25 + R() * 0.5), x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d; if (ok(x, z)) { put(x, z); break; } } }
    // the west and the two landmasses, with their own dice (so nothing that changes among the old ones can move these)
    { const R2 = rng((seed ^ 0x77a76) >>> 0);
      for (const cz of [-290, 290]) for (const cx of [-700, -1000, -1300]) for (let t = 0; t < 60; t++) { const x = cx + (R2() - 0.5) * 220, z = cz + (R2() - 0.5) * 220; if (x > XMIN + 40 && x < -HALF - 20 && Math.abs(z) < HALF - 40 && ok(x, z)) { put(x, z); break; } }
      for (const I of (T && T.wisles) || []) { if (I.kind !== 'land') continue; for (let t = 0; t < 80; t++) { const a = R2() * 6.283, d = I.r * (0.25 + R2() * 0.5), x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d; if (ok(x, z)) { put(x, z); break; } } }
      for (const M of (T && T.masses) || []) for (const l of M.lobes.slice(0, M.west ? 4 : 2)) for (let t = 0; t < 80; t++) { const a = R2() * 6.283, d = l.r * R2() * 0.6, x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d; if (inWorld(x, z, 30) && ok(x, z)) { put(x, z); break; } } }
    return L;
  }
  function setTerrain(T) { TERR = T; CITYW = T && T.city || null; const i = FORTS.findIndex(f => f.id === 'isle'); if (i >= 0) FORTS.splice(i, 1); if (T && T.isleFort) FORTS.push(T.isleFort); }   // the island city belongs to this world's islands, so it joins the list of forts when the terrain is set
  /* dungeons live far east of the map, on a flat stone floor */
  const DUN = { x: HALF + 300, y: 2, tile: 1.5, n: 52, slotW: 160, slots: 8 };
  /* the Lane: a battleground instance far east of the dungeons, in daylight. One lane runs along x with a castle at each end and four towers along it,
     two a side, each a tile (80 m, one hex centre to the next) from its neighbours. Rock walls shut the lane off from the jungle on either side, with three
     openings a side; more ridges divide the jungle into glades, and the Champion's pit lies in the south. The whole field sits in a ring of cliffs.
     Everything here is laid out in map coordinates: u = x - x0 along the lane, z across it. */
  const MOBA = (() => { const T = 80, x0 = DUN.x + 1500, a = x0 + 40, len = T * 5 + 80, half = 58, R = (u0, u1, z0, z1) => ({ x0: x0 + u0, x1: x0 + u1, z0, z1 });
    const walls = [], gaps = [100, 240, 380], cuts = [18, ...gaps.flatMap(g => [g - 5, g + 5]), len - 18];
    for (let k = 0; k < cuts.length; k += 2) { walls.push(R(cuts[k], cuts[k + 1], 10.5, 17)); walls.push(R(cuts[k], cuts[k + 1], -17, -10.5)); }   // the lane's two walls, with their openings
    walls.push(R(11, 18, -17, 17), R(len - 18, len - 11, -17, 17));   // behind each castle
    const gates = []; for (const cu of [40 + 11.5, len - 40 - 11.5]) for (const sg of [-1, 1]) gates.push(sg < 0 ? R(cu - 1, cu + 1, -10.6, -1.8) : R(cu - 1, cu + 1, 1.8, 10.6));   // the castles' curtain walls: built stone, not rock, so they are no part of the terrain
    for (const sg of [1, -1]) for (const u of [195, 280]) walls.push(sg > 0 ? R(u, u + 5, 24, 41) : R(u, u + 5, -41, -24));   // ridges that part the jungle into three glades a side
    walls.push(R(221, 227, -half, -32), R(253, 259, -half, -32));   // the Champion's pit: open to the north
    const rim = [R(-6, 2, -half - 6, half + 6), R(len - 2, len + 6, -half - 6, half + 6), R(-6, len + 6, half - 2, half + 6), R(-6, len + 6, -half - 6, -half + 2)];
    const trails = [[[100, 9], [102, 18], [128, 30], [160, 36]], [[380, 9], [378, 18], [352, 30], [320, 36]], [[160, 36], [190, 45], [240, 42], [290, 45], [320, 36]],
      [[100, -9], [102, -18], [128, -30], [160, -36]], [[380, -9], [378, -18], [352, -30], [320, -36]], [[240, -30], [240, -40]], [[160, -36], [186, -46], [210, -44], [212, -26], [240, -22], [268, -26], [270, -44], [294, -46], [320, -36]]]
      .map(L => L.map(([u, z]) => [x0 + u, z]));
    return { x0, len, half, lane: 8, tile: T, y: DUN.y, walls, rim, gates, trails, gaps: gaps.map(g => x0 + g),
      castle: { A: { x: a, z: 0 }, B: { x: a + T * 5, z: 0 } },
      towers: [{ side: 'A', k: 2, x: a + T, z: -6.5 }, { side: 'A', k: 1, x: a + T * 2, z: 6.5 }, { side: 'B', k: 1, x: a + T * 3, z: -6.5 }, { side: 'B', k: 2, x: a + T * 4, z: 6.5 }],   // k 1: the outer tower, nearest the middle; k 2: the inner one
      camps: [{ x: x0 + 160, z: 36 }, { x: x0 + 160, z: -36 }, { x: x0 + 320, z: 36 }, { x: x0 + 320, z: -36 }, { x: x0 + 240, z: -44, big: 1 }],   // four small camps and the Champion's pit
      top: 4.6, mid: x0 + len / 2, glade: { x: x0 + 240, z: 42 }, names: { A: 'Azure', B: 'Crimson' }, gateD: 11.5, gateW: 1.8,   // each castle is the walled end of the lane: a stone curtain wall across it, gateD in front of the keep, with a gate gateW to either side of the middle
      barrels: [[70, 8.2], [170, -8.3], [240, 8.4], [240, -8.4], [310, 8.3], [410, -8.2], [112, 17], [368, 17], [112, -17], [368, -17], [150, 44], [176, 28], [330, 44], [304, 28], [150, -44], [176, -28], [330, -44], [304, -28], [228, 47], [252, 36], [216, -40], [264, -40], [60, 30], [420, 30], [60, -30], [420, -30]].map(([u, z]) => ({ x: x0 + u, z })) }; })();
  const inMoba = (x, z) => x > MOBA.x0 - 6 && x < MOBA.x0 + MOBA.len + 6 && Math.abs(z) < MOBA.half + 6;
  const inMobaWide = (x, z) => x > MOBA.x0 - 60 && x < MOBA.x0 + MOBA.len + 60 && Math.abs(z) < MOBA.half + 60;   // the field and the hills around it
  const _rd = (r, x, z) => Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));   // how far outside a rectangle
  const mobaWallAt = (x, z, pad) => { for (const r of MOBA.gates) if (x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad) return true; for (const r of MOBA.walls) if (x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad) return true; return x < MOBA.x0 + 2 - pad || x > MOBA.x0 + MOBA.len - 2 + pad || Math.abs(z) > MOBA.half - 2 + pad; };
  /* how worn to bare earth the ground is: the lane, the castle yards, the ground round each tower, the camps and the trails through the jungle */
  function mobaDirt(x, z) {
    const M = MOBA; if (!inMoba(x, z)) return 0; const n = (fbm(x / 5, z / 5, 911, 2) - 0.5) * 2.4, s = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }; let d = 0;
    if (x > M.castle.A.x && x < M.castle.B.x) d = Math.max(d, 1 - s(3.4, 5.6, Math.abs(z) + n));
    for (const k of ['A', 'B']) d = Math.max(d, 1 - s(11, 14.5, Math.hypot(x - M.castle[k].x, z) + n));
    for (const t of M.towers) d = Math.max(d, 1 - s(2.6, 4.6, Math.hypot(x - t.x, z - t.z) + n * 0.6));
    for (const c of M.camps) d = Math.max(d, 1 - s(c.big ? 7 : 4.6, c.big ? 10 : 7, Math.hypot(x - c.x, z - c.z) + n));
    for (const L of M.trails) for (let i = 0; i + 1 < L.length; i++) { const ax = L[i][0], az = L[i][1], bx = L[i + 1][0] - ax, bz = L[i + 1][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz))); d = Math.max(d, 0.85 * (1 - s(0.9, 2.3, Math.hypot(x - ax - bx * t, z - az - bz * t) + n * 0.5))); }
    return d;
  }
  /* the lie of the land: the lane and yards are level; the jungle rolls gently; walls and ridges stand up as steep rock; and outside the field the hills climb away */
  /* the river: from the pond in the northern glade, out through the middle opening, across the lane at a ford and in through the southern opening to a pool before the Champion's pit */
  const mobaRiverX = z => MOBA.mid + 3.2 * Math.sin(z / 8.5);
  function mobaRiver(x, z) { if (z < -27 || z > 40) return 0; const d = Math.abs(x - mobaRiverX(z)), w = 2.6 + (z < -20 ? (-20 - z) * 0.45 : 0); if (d > w + 1.6) return 0; const t = Math.max(0, Math.min(1, (w + 1.6 - d) / 1.6)); return t * t * (3 - 2 * t) * Math.max(0, Math.min(1, (z + 27) / 2)); }
  /* which realm the ground belongs to: -1 the Azure side, +1 the Crimson side, 0 the old ground in the middle */
  const mobaZone = x => Math.max(-1, Math.min(1, (x - MOBA.mid) / 70));
  /* the walls are mesas: sheer rock with the top cut off flat, all at one height, and nothing can be seen above it. Outside the field the same flat top runs on. */
  function mobaTop(x, z) { const M = MOBA; if (x < M.x0 + 2 || x > M.x0 + M.len - 2 || Math.abs(z) > M.half - 2) return true; for (const r of M.walls) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return true; return false; }
  function mobaH0(x, z) {
    const M = MOBA, s = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }; let h = M.y;
    const az = Math.abs(z), roll = s(20, 28, az) * (fbm(x / 16, z / 16, 733, 3) - 0.45) * 1.8; let flat = 1; for (const c of M.camps.concat([M.glade])) flat = Math.min(flat, s(c.big ? 9 : 6, c.big ? 15 : 12, Math.hypot(x - c.x, z - c.z)));
    h += roll * flat; { const pd = Math.hypot(x - M.glade.x, z - M.glade.z); if (pd < 8.5) h -= 1.05 * (1 - s(2.5, 8.5, pd)); } h -= 0.62 * mobaRiver(x, z);
    let wd = 1e9; for (const r of M.walls) wd = Math.min(wd, _rd(r, x, z)); const out = Math.max(M.x0 + 2 - x, x - (M.x0 + M.len - 2), az - (M.half - 2)); wd = Math.min(wd, Math.max(0, -out));
    if (wd < 1.3) h = Math.max(h, M.y + M.top * (1 - s(0, 1.3, wd)));
    return h;
  }
  let _mh = null; const MH = { u0: -62, z0: -MOBA.half - 62, nu: MOBA.len + 125, nz: (MOBA.half + 62) * 2 + 1 };
  function mobaH(x, z) {   // (sampled from a 1 m grid worked out once: the land is asked for its height many times a tick)
    if (!_mh) { _mh = new Float32Array(MH.nu * MH.nz); for (let j = 0; j < MH.nz; j++) for (let i = 0; i < MH.nu; i++) _mh[j * MH.nu + i] = mobaH0(MOBA.x0 + MH.u0 + i, MH.z0 + j); }
    const fx = x - MOBA.x0 - MH.u0, fz = z - MH.z0, i = Math.max(0, Math.min(MH.nu - 2, Math.floor(fx))), j = Math.max(0, Math.min(MH.nz - 2, Math.floor(fz))), u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fz - j)), k = j * MH.nu + i;
    return (_mh[k] * (1 - u) + _mh[k + 1] * u) * (1 - v) + (_mh[k + MH.nu] * (1 - u) + _mh[k + MH.nu + 1] * u) * v;
  }
  /* how much bare rock shows: the walls and ridges, and the cliffs that ring the field */
  function mobaRock(x, z) { const M = MOBA; let wd = 1e9; for (const r of M.walls) wd = Math.min(wd, _rd(r, x, z)); const out = Math.max(M.x0 + 2 - x, x - (M.x0 + M.len - 2), Math.abs(z) - (M.half - 2)); wd = Math.min(wd, Math.max(0, -out)); return wd < 2.0 ? 1 - Math.max(0, wd - 1.2) / 0.8 : 0; }
  /* the jungle's trees and boulders: the same every match. Trees stand thick in the jungle and on the hills outside, never on bare earth, a wall or the lane;
     boulders lie along the foot of the walls and here and there among the trees. */
  function mobaScenery() {
    const M = MOBA, R = rng(987654321), trees = [], rocks = [], types = Object.keys(TREE_TYPES), near = (L, x, z, d) => L.some(o => Math.abs(o.x - x) < d && Math.abs(o.z - z) < d && Math.hypot(o.x - x, o.z - z) < d);
    for (let i = 0; i < 16000 && trees.length < 1150; i++) { const x = M.x0 - 34 + R() * (M.len + 68), z = (R() * 2 - 1) * (M.half + 34), inside = x > M.x0 + 3 && x < M.x0 + M.len - 3 && Math.abs(z) < M.half - 3;
      if (!inside || Math.abs(z) < 18.5 || mobaWallAt(x, z, 2.4) || mobaDirt(x, z) > 0.12 || mobaRiver(x, z) > 0.02 || Math.hypot(x - M.glade.x, z - M.glade.z) < 8.5) continue; if (near(trees, x, z, inside ? 2.5 : 3.4)) continue;
      const zn = mobaZone(x), ty = zn > 0.25 ? (R() < 0.8 ? 'pine' : 'birch') : zn < -0.25 ? (R() < 0.7 ? 'oak' : 'birch') : types[Math.floor(R() * types.length)]; trees.push({ x: +x.toFixed(2), z: +z.toFixed(2), type: ty, h: +(5.5 + R() * 4.5).toFixed(2), r: +(0.22 + R() * 0.18).toFixed(3) }); }
    for (let i = 0; i < 4000 && rocks.length < 170; i++) { const x = M.x0 + 4 + R() * (M.len - 8), z = (R() * 2 - 1) * (M.half - 4), foot = mobaWallAt(x, z, 2.6) && !mobaWallAt(x, z, 1.0), big = R() < 0.3;
      if (Math.abs(z) < 9.4 || mobaDirt(x, z) > 0.1 || mobaWallAt(x, z, 1.5) || mobaRiver(x, z) > 0.02 || (!foot && R() < 0.82)) continue; if (M.gaps.some(g => Math.abs(x - g) < 6.5 && Math.abs(z) < 16)) continue; const sz = foot ? 0.7 + R() * (big ? 1.1 : 0.6) : 0.5 + R() * 0.7; if (near(rocks, x, z, 1.6 + sz) || near(trees, x, z, 1.2 + sz)) continue;
      rocks.push({ x: +x.toFixed(2), z: +z.toFixed(2), s: +sz.toFixed(2), rot: +(R() * 6.28).toFixed(2) }); }
    return { trees, rocks };
  }
  function terrainH(x, z) {
    if (CITYW) return CITYW.groundAt(x, z);
    if (x > DUN.x) return inMobaWide(x, z) ? mobaH(x, z) : DUN.y;
    const T = TERR; if (!T) return 0;
    if (x < -HALF && T.W) { const sea = z > T.E, R = sea ? T.WSR : T.WR, NXW = sea ? T.WSNX : T.WNX, NZW = sea ? T.WSNZ : T.WNZ, fx = (x - T.WX0) / R, fz = (z - (sea ? T.E : T.WZ0)) / R; let i = Math.floor(fx), j = Math.floor(fz); if (i < 0) i = 0; if (j < 0) j = 0; if (i > NXW - 2) i = NXW - 2; if (j > NZW - 2) j = NZW - 2;
      const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fz - j)), S = sea ? T.WS : T.W, N = NXW, k = j * N + i, a = S[k], b = S[k + 1], c = S[k + N], d = S[k + N + 1];
      return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); }
    if (z > T.E && T.S) { const fx = (x + T.E) / T.SR, fz = (z - T.SZ0) / T.SR; let i = Math.floor(fx), j = Math.floor(fz); if (i < 0) i = 0; if (j < 0) j = 0; if (i > T.SNX - 2) i = T.SNX - 2; if (j > T.SNZ - 2) j = T.SNZ - 2;
      const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fz - j)), S = T.S, N = T.SNX, k = j * N + i, a = S[k], b = S[k + 1], c = S[k + N], d = S[k + N + 1];
      return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v); }
    const fx = (x + T.E) / T.res, fz = (z + T.E) / T.res; let i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0) i = 0; if (j < 0) j = 0; if (i > T.N - 2) i = T.N - 2; if (j > T.N - 2) j = T.N - 2; const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fz - j)); const H = T.H, N = T.N, k = j * N + i;
    const a = H[k], b = H[k + 1], c = H[k + N], d = H[k + N + 1];   // same two triangles (diagonal b-c) as the drawn ground
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }
  const waterDepth = (x, z) => WL - terrainH(x, z);
  function slopeAt(x, z) { const e = 0.35; return Math.hypot(terrainH(x + e, z) - terrainH(x - e, z), terrainH(x, z + e) - terrainH(x, z - e)) / (2 * e); }
  /* clay banks: patches of the shoreline you can dig with F */
  /* beach sand: the strip between the waterline and the turf, away from the snow */
  function sandAt(x, z) { const h = terrainH(x, z); return h > WL - 0.12 && h < WL + 0.42 && !clayAt(x, z) && BIOMES[biomeAt(x, z)].id !== 'snow'; }
  /* ---------- small wildlife ----------
     Butterflies and dragonflies by day, fireflies after dark, squirrels in the trees. Like fish they are not always there: they turn up around you and go again. */
  const CRITTERS = {
    butterfly: { name: 'Butterfly', hp: 1, spd: 1.0, roam: 5, y: [0.5, 1.7], cap: 5, group: [1, 3], day: 1 },
    dragonfly: { name: 'Dragonfly', hp: 1, spd: 3.4, roam: 8, y: [0.4, 1.3], cap: 3, group: [1, 2], day: 1, water: 1 },
    firefly: { name: 'Firefly', hp: 1, spd: 0.4, roam: 3, y: [0.4, 1.9], cap: 12, group: [4, 7], night: 1 },
    squirrel: { name: 'Squirrel', hp: 4, spd: 3.2, cap: 3, group: [1, 1], day: 1, tree: 1 }
  };
  const CRITTER_K = Object.keys(CRITTERS);
  /* ---------- seasons and weather ---------- */
  const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'], SEASON_DAYS = 6, WEATHERS = ['clear', 'rain', 'storm', 'snow', 'blizzard'];
  const seasonOf = day => Math.floor(Math.max(0, day) / SEASON_DAYS) % 4;
  function clayAt(x, z) {
    if (CITY_MODE) return false;
    const T = TERR; if (!T) return false; const h = terrainH(x, z); if (h < WL - 0.55 || h > WL + 0.35 || inTown(x, z, 2)) return false;
    return fbm(x / 9, z / 9, T.seed + 77, 2) > 0.47;
  }
  /* rusty boulders that give iron ore: most rocks on cliffs and slopes, a few elsewhere */
  function oreRock(r) {
    const hsh = ((r.id * 2654435761) >>> 0) / 4294967296; if (!(slopeAt(r.x, r.z) > 0.3 ? hsh < 0.7 : hsh < 0.25)) return '';
    const h2 = ((r.id * 40503 + 977) >>> 0) % 10007 / 10007; if (tierAt(r.x, r.z) >= 4 && h2 < 0.03) return 'star';
    const W = BIOME_ORES[BIOMES[biomeAt(r.x, r.z)].id]; let t = 0; for (const k in W) t += W[k]; let a = ((r.id * 2246822519 + 3266489917) >>> 0) / 4294967296 * t; for (const k in W) { a -= W[k]; if (a <= 0) return k; } return Object.keys(W)[0];
  }
  /* moving to (x1,z1) with feet at y: blocked when the ground there is above you and too steep to walk up */
  const MAX_SLOPE = 1.15, SWIM_DEPTH = 1.25;
  /* diving: hold crouch to swim down and jump to swim up. Your head is under below `head`; breath (seconds) runs out there and comes back at the surface */
  const DIVE = { down: 2.2, up: 2.8, head: 0.4, breath: 60, gills: 240, back: 12, hurt: 9, race: { frogfolk: 180, reptilian: 120, undead: Infinity }, noDive: { centaur: 1 } };
  /* how many seconds of breath a race has (Infinity: it does not breathe, and has no meter); a Tide potion gives anyone four minutes */
  function breathOf(race, tide) { const b = DIVE.race[race] || DIVE.breath; return tide ? Math.max(b, DIVE.gills) : b; }
  /* a swimmer against a hull: at the surface the hull is solid, so you are pushed to the nearer side; dived below the keel you pass under. Returns the corrected sideways place, or null */
  function hullPush(sp, lx, lz, dive) { const B = BOATS[sp]; if (!B || Math.abs(lz) > B.len / 2 + 0.25 || dive > (B.draft || 0.4) + 0.5) return null; const hh = boatHalf(sp, Math.max(-B.len / 2 + 0.05, Math.min(B.len / 2 - 0.05, lz))) + 0.3; if (Math.abs(lx) >= hh) return null; return (lx < 0 ? -1 : 1) * hh; }
  function diveStep(dive, dv, maxD, dt) { let v = dv < 0 ? DIVE.down : dv > 0 ? -DIVE.up : dive > 0 && dive < DIVE.head ? -0.8 : 0; return Math.min(Math.max(0, maxD), Math.max(0, dive + v * dt)); }
  function steepAt(x0, z0, x1, z1, y) {
    const h1 = terrainH(x1, z1); if (h1 <= y + 0.04) return false; const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz); if (l < 1e-6) return false;
    return (h1 - terrainH(x1 - dx / l * 0.3, z1 - dz / l * 0.3)) / 0.3 > MAX_SLOPE;
  }
  function waterSpeed(x, z) { const d = waterDepth(x, z); return d > SWIM_DEPTH ? 0.45 : d > 0.25 ? 1 - 0.45 * Math.min(1, (d - 0.25) / 1.0) : 1; }
  const swimY = sp => sp && SPECIES[sp] && SPECIES[sp].boat ? WL : WL - (sp && SPECIES[sp] ? Math.max(0.2, SPECIES[sp].h * 0.6) : 1.2);
  /* footprint base for a structure: null if too steep or wet */
  /* the ground a structure covers */
  function footprint(type, x, z, rot, ext) { const B = BUILDS[type]; if (B.piece === 'plot') return [{ x0: x - 0.6, x1: x + 0.6, z0: z - 0.6, z1: z + 0.6 }]; return (B.piece || type === 'bed') ? pieceBoxes(type, x, z, rot, 0, 0, ext) : [{ x0: x - B.r, x1: x + B.r, z0: z - B.r, z1: z + B.r }]; }
  /* the top of a built floor under x,z (furniture and stations stand on it), or null */
  function floorTopAt(x, z, list) { let top = null; for (const s of list || []) { const B = BUILDS[s.type]; if (!B || B.shape !== 'floor' || s.built === false || s.built === 0 || Math.abs(s.x - x) > 2.2 || Math.abs(s.z - z) > 2.2) continue; for (const b of pieceBoxes(s.type, s.x, s.z, s.rot, s.y || 0, s.fd || 0, s)) if (x >= b.x0 - 0.05 && x <= b.x1 + 0.05 && z >= b.z0 - 0.05 && z <= b.z1 + 0.05) { const t = +((b.y0 || 0) + b.h).toFixed(2); if (top === null || t > top) top = t; } } return top; }
  function siteBase(type, x, z, rot) {
    const B = BUILDS[type]; if (!B) return null; const boxes = footprint(type, x, z, rot);
    let lo = 1e9, hi = -1e9;
    for (const b of boxes) for (const [px, pz] of [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1], [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]]) { const h = terrainH(px, pz); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (lo < WL + 0.05) return null; if (B.piece === 'tower') return hi - lo > 1.2 ? null : +lo.toFixed(2);   // a tower's posts go into the slope
    if (B.piece === 'pen') return hi - lo > 0.9 ? null : +((lo + hi) / 2).toFixed(2);   // a pen's posts and stilts go down into the slope
    if (hi - lo > (B.piece === 'roof' ? 99 : 0.55)) return null; return +hi.toFixed(2);
  }

  /* Main-hand weapons/tools: combat stats (server) — visuals live in the client */
  const WEAPONS = {
    fists: { dmg: 7, speed: 1.7, reach: 0.12, kind: 'blunt', dism: 0, knock: 3 },
    stone_axe: { dmg: 16, speed: 1.0, reach: 0.56, kind: 'cut', dism: 0.7, knock: 3, chop: 1 },
    stone_pick: { dmg: 14, speed: 0.9, reach: 0.56, kind: 'pierce', dism: 0.2, knock: 3, mine: 1 },
    stone_knife: { dmg: 11, speed: 1.5, reach: 0.26, kind: 'cut', dism: 0.45, knock: 2 },
    hoe: { dmg: 9, speed: 1.1, reach: 0.6, kind: 'blunt', dism: 0, knock: 3 },
    fishing_rod: { dmg: 3, speed: 1.0, reach: 0.9, kind: 'blunt', dism: 0, knock: 1, rod: true },
    iron_axe: { dmg: 22, speed: 1.05, reach: 0.6, kind: 'cut', dism: 0.9, knock: 3, chop: 2 },
    iron_pick: { dmg: 19, speed: 0.95, reach: 0.6, kind: 'pierce', dism: 0.25, knock: 3, mine: 2 },
    wood_spear: { dmg: 20, speed: 1.0, reach: 1.3, kind: 'pierce', dism: 0.2, knock: 4, twoH: true, spear: true },
    club: { dmg: 16, speed: 1.1, reach: 0.56, kind: 'blunt', dism: 0.04, knock: 6 },
    dagger: { dmg: 15, speed: 1.6, reach: 0.28, kind: 'cut', dism: 0.5, knock: 2 },
    sword: { dmg: 24, speed: 1.15, reach: 0.74, kind: 'cut', dism: 0.75, knock: 3, chop: 0.3 },
    cutlass: { dmg: 23, speed: 1.3, reach: 0.66, kind: 'cut', dism: 0.8, knock: 3 },
    axe: { dmg: 30, speed: 0.95, reach: 0.64, kind: 'cut', dism: 1.3, knock: 4, chop: 1.6 },
    mace: { dmg: 28, speed: 1.0, reach: 0.5, kind: 'blunt', dism: 0.12, knock: 7 },
    greatsword: { dmg: 40, speed: 0.82, reach: 1.12, kind: 'cut', dism: 1.4, knock: 6, twoH: true, chop: 0.5 },
    warhammer: { dmg: 46, speed: 0.7, reach: 0.9, kind: 'blunt', dism: 0.3, knock: 13, twoH: true, mine: 1 },
    execaxe: { dmg: 50, speed: 0.66, reach: 0.95, kind: 'cut', dism: 2.2, knock: 7, twoH: true, chop: 2 },
    spear: { dmg: 30, speed: 1.05, reach: 1.45, kind: 'pierce', dism: 0.2, knock: 4, twoH: true, spear: true },
    shortbow: { ranged: 'bow', sta: 10, dmg: 22.5, draw: 0.7, nock: 1.1, vel: 34, twoH: true, speed: 1, reach: 0.12, kind: 'blunt', dism: 0, knock: 2 },
    longbow: { ranged: 'bow', sta: 16, dmg: 37.5, draw: 1.2, nock: 1.6, vel: 46, twoH: true, speed: 1, reach: 0.12, kind: 'blunt', dism: 0, knock: 2 },
    crossbow: { ranged: 'xbow', dmg: 43.5, reload: 4.5, vel: 52, twoH: true, speed: 1, reach: 0.12, kind: 'blunt', dism: 0, knock: 2 },
    arbalest: { ranged: 'xbow', dmg: 67.5, reload: 7.0, vel: 64, twoH: true, speed: 1, reach: 0.12, kind: 'blunt', dism: 0, knock: 2 },
    flintlock_pistol: { ranged: 'gun', dmg: 70, reload: 7.5, vel: 95, spread: 0.02, speed: 1, reach: 0.12, kind: 'blunt', dism: 0, knock: 2 },
    flintlock_rifle: { ranged: 'gun', dmg: 125, reload: 11, vel: 130, spread: 0.006, twoH: true, speed: 1, reach: 0.12, kind: 'blunt', dism: 0, knock: 2 },
    wand_heal: { ranged: 'wand', spell: 'heal', cd: 1.3, mana: 28, speed: 1, dmg: 6, reach: 0.12, kind: 'blunt', dism: 0, knock: 2 },
    wand_fire: { ranged: 'wand', spell: 'fire', cd: 1.2, mana: 40, speed: 1, dmg: 6, reach: 0.12, kind: 'blunt', dism: 0, knock: 2 },
    wand_frost: { ranged: 'wand', spell: 'frost', cd: 1.1, mana: 12, speed: 1, dmg: 6, reach: 0.12, kind: 'blunt', dism: 0, knock: 2 },
    wand_storm: { ranged: 'wand', spell: 'storm', cd: 0.9, mana: 22, speed: 1, dmg: 6, reach: 0.12, kind: 'blunt', dism: 0, knock: 2 },
    wand_force: { ranged: 'wand', spell: 'force', cd: 2.4, mana: 18, speed: 1, dmg: 6, reach: 0.12, kind: 'blunt', dism: 0, knock: 2 }
  };
  /* Everything that can sit in an inventory slot */
  /* fish: fresh water (rivers, ponds) or the sea; len is the body length in metres; pull and stam set how hard and how long it fights on the line */
  const FISH = {
    perch: { name: 'Perch', sea: 0, len: 0.24, hp: 3, spd: 1.5, burst: 3.2, pull: 0.45, stam: 4, col: [0x5e7034, 0xd8c060], fin: 0xd86a30, school: [3, 6], w: 1 },
    trout: { name: 'Trout', sea: 0, len: 0.34, hp: 5, spd: 1.7, burst: 3.8, pull: 0.6, stam: 6, col: [0x5a6650, 0xe8b0a8], fin: 0x8a8a70, spots: 1, school: [2, 4], w: 0.8 },
    carp: { name: 'Carp', sea: 0, len: 0.48, hp: 8, spd: 1.1, burst: 2.6, pull: 0.8, stam: 9, col: [0x8a6a2a, 0xd8b060], fin: 0x9a5a28, school: [1, 3], w: 0.5 },
    pike: { name: 'Pike', sea: 0, len: 0.78, hp: 14, spd: 1.4, burst: 5, pull: 1.15, stam: 12, col: [0x45552e, 0xd8d8a0], fin: 0x7a6a3a, spots: 1, school: [1, 1], w: 0.14 },
    mackerel: { name: 'Mackerel', sea: 1, len: 0.3, hp: 4, spd: 2.1, burst: 4.5, pull: 0.6, stam: 5, col: [0x2a5a6a, 0xe0e8e8], fin: 0x3a5a5a, stripes: 1, school: [4, 7], w: 1 },
    cod: { name: 'Cod', sea: 1, len: 0.58, hp: 9, spd: 1.2, burst: 3, pull: 0.9, stam: 9, col: [0x7a7050, 0xe8e2cc], fin: 0x6a6040, spots: 1, school: [1, 3], w: 0.6 },
    snapper: { name: 'Red Snapper', sea: 1, len: 0.46, hp: 7, spd: 1.5, burst: 3.6, pull: 0.8, stam: 8, col: [0xc8463a, 0xf4b8a8], fin: 0xd85a48, school: [2, 4], w: 0.5 },
    tuna: { name: 'Tuna', sea: 1, len: 1.05, hp: 22, spd: 2.4, burst: 6, pull: 1.5, stam: 16, col: [0x1a2a5a, 0xc8ccd8], fin: 0xd8b030, school: [1, 2], w: 0.25, deep: 1 }
  };
  const FISHING = { castMin: 3, castMax: 15, lineMax: 24, reel: 1.7, biteWin: 1.6, near: 14, cap: 9 };
  const ITEMS0 = {
    stone: { name: 'Stone', stack: 20, kind: 'res' },
    stone_axe: { name: 'Stone Axe', slot: 'main', stack: 1, kind: 'tool' },
    stone_pick: { name: 'Stone Pickaxe', slot: 'main', stack: 1, kind: 'tool' },
    stone_knife: { name: 'Stone Knife', slot: 'main', stack: 1, kind: 'tool' },
    wood_spear: { name: 'Wooden Spear', slot: 'main', stack: 1, kind: 'tool' },
    club: { name: 'Wooden Club', slot: 'main', stack: 1, kind: 'tool' },
    dagger: { name: 'Dagger', slot: 'main', stack: 1, kind: 'tool' }, sword: { name: 'Arming Sword', slot: 'main', stack: 1, kind: 'tool' },
    axe: { name: 'Battle Axe', slot: 'main', stack: 1, kind: 'tool' }, mace: { name: 'Flanged Mace', slot: 'main', stack: 1, kind: 'tool' },
    greatsword: { name: 'Greatsword', slot: 'main', stack: 1, kind: 'tool' }, warhammer: { name: 'War Hammer', slot: 'main', stack: 1, kind: 'tool' },
    execaxe: { name: "Executioner's Axe", slot: 'main', stack: 1, kind: 'tool' }, spear: { name: 'Spear', slot: 'main', stack: 1, kind: 'tool' },
    shield_round: { name: 'Round Shield', slot: 'off', stack: 1, kind: 'wear', armor: { arms: 0.05 } },
    shield_kite: { name: 'Kite Shield', slot: 'off', stack: 1, kind: 'wear', armor: { arms: 0.1 } },
    cap_leather: { name: 'Leather Cap', slot: 'head', stack: 1, kind: 'wear', armor: { head: 0.15 } },
    helm_kettle: { name: 'Kettle Hat', slot: 'head', stack: 1, kind: 'wear', armor: { head: 0.42 } },
    helm_iron: { name: 'Great Helm', slot: 'head', stack: 1, kind: 'wear', armor: { head: 0.62 } },
    hood: { name: 'Hood', slot: 'head', stack: 1, kind: 'wear', armor: { head: 0.05 } },
    jerkin: { name: 'Leather Jerkin', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.2, arms: 0.1 } },
    chainmail: { name: 'Chainmail', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.42, arms: 0.3 } },
    plate: { name: 'Plate Cuirass', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.66, arms: 0.38 } },
    trousers: { name: 'Brown Trousers', slot: 'legs', stack: 1, kind: 'wear', armor: {} },
    trousers_dark: { name: 'Dark Trousers', slot: 'legs', stack: 1, kind: 'wear', armor: {} },
    pants_leather: { name: 'Leather Pants', slot: 'legs', stack: 1, kind: 'wear', armor: { legs: 0.15 } },
    greaves: { name: 'Plate Greaves', slot: 'legs', stack: 1, kind: 'wear', armor: { legs: 0.55 } },
    boots: { name: 'Leather Boots', slot: 'feet', stack: 1, kind: 'wear', armor: { legs: 0.05 } },
    sabatons: { name: 'Iron Sabatons', slot: 'feet', stack: 1, kind: 'wear', armor: { legs: 0.12 } },
    gauntlets: { name: 'Gauntlets', slot: 'hands', stack: 1, kind: 'wear', armor: { arms: 0.15 } },
    satchel: { name: 'Satchel', slot: 'back', stack: 1, kind: 'wear', armor: {} }, backpack: { name: 'Backpack', slot: 'back', stack: 1, kind: 'wear', armor: {} }, explorer_pack: { name: 'Explorer\'s Pack', slot: 'back', stack: 1, kind: 'wear', armor: {} },
    cape_red: { name: 'Red Cape', slot: 'back', stack: 1, kind: 'wear', armor: {} },
    cape_blue: { name: 'Blue Cape', slot: 'back', stack: 1, kind: 'wear', armor: {} },
    fiber: { name: 'Plant Fiber', stack: 30, kind: 'res' },
    plank: { name: 'Plank', stack: 20, kind: 'res', float: 1 }, plank_oak: { name: 'Oak Plank', stack: 20, kind: 'res' }, plank_birch: { name: 'Birch Plank', stack: 20, kind: 'res' }, plank_pine: { name: 'Pine Plank', stack: 20, kind: 'res' },
    log_oak: { name: 'Oak Log', stack: 1, kind: 'res' }, log_birch: { name: 'Birch Log', stack: 1, kind: 'res' }, log_pine: { name: 'Pine Log', stack: 1, kind: 'res' }, branch: { name: 'Branch', stack: 20, kind: 'res' },
    clay: { name: 'Clay', stack: 30, kind: 'res' }, raw_brick: { name: 'Unfired Brick', stack: 30, kind: 'res' }, brick: { name: 'Brick', stack: 40, kind: 'res' },
    raw_tile: { name: 'Unfired Roof Tile', stack: 30, kind: 'res' }, roof_tile: { name: 'Roof Tile', stack: 40, kind: 'res' },
    iron_ore: { name: 'Iron Ore', stack: 20, kind: 'res' }, iron_bar: { name: 'Iron Bar', stack: 20, kind: 'res' },
    hoe: { name: 'Hoe', slot: 'main', stack: 1, kind: 'tool' }, bucket: { name: 'Bucket', stack: 1, kind: 'res' }, bucket_water: { name: 'Bucket of Water', stack: 1, kind: 'res' },
    acorn: { name: 'Acorn', stack: 20, kind: 'res', tree: 'oak' }, pine_cone: { name: 'Pine Cone', stack: 20, kind: 'res', tree: 'pine' }, birch_seed: { name: 'Birch Seeds', stack: 20, kind: 'res', tree: 'birch' },
    carrot_seed: { name: 'Carrot Seeds', stack: 30, kind: 'res', seed: 'carrot' }, onion_seed: { name: 'Onion Sets', stack: 30, kind: 'res', seed: 'onion' }, wheat_seed: { name: 'Wheat Seeds', stack: 30, kind: 'res', seed: 'wheat' },
    wheat: { name: 'Wheat', stack: 30, kind: 'res' }, dough: { name: 'Dough', stack: 10, kind: 'food', food: 2, cook: 'bread', cookT: 25 }, bread: { name: 'Bread', stack: 10, kind: 'food', food: 40, buff: { sta: 0.25, t: 300 } },
    egg: { name: 'Egg', stack: 12, kind: 'food', food: 4, cook: 'boiled_egg', cookT: 12 }, boiled_egg: { name: 'Boiled Egg', stack: 12, kind: 'food', food: 16, buff: { hp: 0.3, sta: 0.1, t: 180 } },
    vegetable_soup: { name: 'Vegetable Soup', stack: 5, kind: 'food', food: 35, buff: { hp: 1.0, sta: 0.3, t: 480 } },
    rabbit_stew: { name: 'Rabbit Stew', stack: 5, kind: 'food', food: 50, buff: { hp: 1.5, sta: 0.35, max: 20, t: 600 } },
    smoked_venison: { name: 'Smoked Venison', stack: 10, kind: 'food', food: 28, buff: { hp: 0.4, sta: 0.15, t: 600 } },
    fishing_rod: { name: 'Fishing Rod', slot: 'main', stack: 1, kind: 'tool' },
    cooked_fish: { name: 'Grilled Fish', stack: 10, kind: 'food', food: 16, buff: { hp: 0.3, t: 180 } }, fish_steak: { name: 'Fish Steak', stack: 10, kind: 'food', food: 26, buff: { hp: 0.5, t: 180 } }, smoked_fish: { name: 'Smoked Fish', stack: 10, kind: 'food', food: 22, buff: { hp: 0.3, sta: 0.15, t: 600 } },
    crab_meat: { name: 'Raw Crab', stack: 10, kind: 'food', food: 3, cook: 'boiled_crab', cookT: 14 }, boiled_crab: { name: 'Boiled Crab', stack: 10, kind: 'food', food: 22, buff: { hp: 0.4, sta: 0.1, t: 180 } }, chitin: { name: 'Chitin Plate', stack: 30, kind: 'res' }, king_claw: { name: "King Crab's Claw", stack: 5, kind: 'res', trophy: true },
    chitin_helm: { name: 'Chitin Helm', slot: 'head', stack: 1, kind: 'wear', armor: { head: 0.36 } }, chitin_cuirass: { name: 'Chitin Cuirass', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.4, arms: 0.22 } }, chitin_greaves: { name: 'Chitin Greaves', slot: 'legs', stack: 1, kind: 'wear', armor: { legs: 0.36 } },
    fae_crystal: { name: 'Fae Crystal', stack: 30, kind: 'res' }, moonbloom: { name: 'Moonbloom', stack: 20, kind: 'res' }, glowcap: { name: 'Glowcap', stack: 20, kind: 'food', food: 5, buff: { sta: 0.25, t: 120 } }, heartwood: { name: 'Ancient Heartwood', stack: 5, kind: 'res', trophy: true },
    jerky: { name: 'Jerky', stack: 10, kind: 'food', food: 20, buff: { sta: 0.2, t: 600 } },
    dried_mushroom: { name: 'Dried Mushrooms', stack: 10, kind: 'food', food: 10, buff: { hp: 0.2, t: 420 } },
    cauldron: { name: 'Cauldron', stack: 1, kind: 'res' },
    sand: { name: 'Sand', stack: 30, kind: 'res' }, jar: { name: 'Glass Jar', stack: 10, kind: 'res' }, firefly_lamp: { name: 'Firefly Lamp', stack: 10, kind: 'res' },
    iron_rod: { name: 'Iron Rod', stack: 40, kind: 'res' },
    flintlock_pistol: { name: 'Flintlock Pistol', slot: 'main', stack: 1, kind: 'tool' }, flintlock_rifle: { name: 'Flintlock Rifle', slot: 'main', stack: 1, kind: 'tool' }, iron_ball: { name: 'Iron Shot', stack: 60, kind: 'ammo' }, stone_shot: { name: 'Stone Shot', stack: 60, kind: 'ammo' }, silver_shot: { name: 'Silver Shot', stack: 60, kind: 'ammo' }, powder_satchel: { name: 'Gunpowder Satchel', stack: 40, kind: 'ammo' },
    undead_essence: { name: 'Undead Essence', stack: 50, kind: 'res' },
    essence_c1: { name: 'Corporeal Essence I', stack: 20, kind: 'res', tier: 1 }, essence_c2: { name: 'Corporeal Essence II', stack: 20, kind: 'res', tier: 2 }, essence_c3: { name: 'Corporeal Essence III', stack: 20, kind: 'res', tier: 3 }, essence_c4: { name: 'Corporeal Essence IV', stack: 20, kind: 'res', tier: 4 }, essence_c5: { name: 'Corporeal Essence V', stack: 20, kind: 'res', tier: 5 },
    whetstone_1: { name: 'Rough Whetstone', stack: 10, kind: 'res', tier: 1 }, whetstone_2: { name: 'Fine Whetstone', stack: 10, kind: 'res', tier: 2 }, whetstone_3: { name: 'Tempered Whetstone', stack: 10, kind: 'res', tier: 3 }, whetstone_4: { name: 'Masterwork Whetstone', stack: 10, kind: 'res', tier: 4 }, whetstone_5: { name: 'Mythic Whetstone', stack: 10, kind: 'res', tier: 5 },
    rune_1: { name: 'Faint Enchantment Rune', stack: 10, kind: 'res', tier: 1 }, rune_2: { name: 'Lesser Enchantment Rune', stack: 10, kind: 'res', tier: 2 }, rune_3: { name: 'Greater Enchantment Rune', stack: 10, kind: 'res', tier: 3 }, rune_4: { name: 'Grand Enchantment Rune', stack: 10, kind: 'res', tier: 4 }, rune_5: { name: 'Mythic Enchantment Rune', stack: 10, kind: 'res', tier: 5 },
    essence_i1: { name: 'Incorporeal Essence I', stack: 20, kind: 'res', tier: 1 }, essence_i2: { name: 'Incorporeal Essence II', stack: 20, kind: 'res', tier: 2 }, essence_i3: { name: 'Incorporeal Essence III', stack: 20, kind: 'res', tier: 3 }, essence_i4: { name: 'Incorporeal Essence IV', stack: 20, kind: 'res', tier: 4 }, essence_i5: { name: 'Incorporeal Essence V', stack: 20, kind: 'res', tier: 5 },
    portal_key_1: { name: 'Portal Key I', stack: 5, kind: 'key', tier: 1 }, portal_key_2: { name: 'Portal Key II', stack: 5, kind: 'key', tier: 2 }, portal_key_3: { name: 'Portal Key III', stack: 5, kind: 'key', tier: 3 }, portal_key_4: { name: 'Portal Key IV', stack: 5, kind: 'key', tier: 4 }, portal_key_5: { name: 'Portal Key V', stack: 5, kind: 'key', tier: 5 },
    gold_coin: { name: 'Gold Coin', stack: 999, kind: 'res' }, silver_coin: { name: 'Silver Coin', stack: 999, kind: 'res' },
    arrow_crude: { name: 'Crude Arrow', stack: 50, kind: 'ammo' }, arrow_feather: { name: 'Fletched Arrow', stack: 50, kind: 'ammo' }, arrow_iron: { name: 'Iron Arrow', stack: 50, kind: 'ammo' }, arrow_fire: { name: 'Fire Arrow', stack: 50, kind: 'ammo' }, bolt_fire: { name: 'Fire Bolt', stack: 50, kind: 'ammo' },
    bolt_crude: { name: 'Crude Bolt', stack: 50, kind: 'ammo' }, bolt_feather: { name: 'Fletched Bolt', stack: 50, kind: 'ammo' }, bolt_iron: { name: 'Iron Bolt', stack: 50, kind: 'ammo' },
    minotaur_horn: { name: 'Minotaur Horn', stack: 5, kind: 'res', trophy: true }, giant_tooth: { name: "Giant's Tooth", stack: 5, kind: 'res', trophy: true },
    eye_lens: { name: 'Giant Eye Lens', stack: 5, kind: 'res', trophy: true }, centaur_hoof: { name: 'Centaur Hoof', stack: 5, kind: 'res', trophy: true }, knight_sigil: { name: "Black Knight's Sigil", stack: 5, kind: 'res', trophy: true },
    iron_axe: { name: 'Iron Axe', slot: 'main', stack: 1, kind: 'tool' }, iron_pick: { name: 'Iron Pickaxe', slot: 'main', stack: 1, kind: 'tool' },
    carcass_rabbit: { name: 'Rabbit Carcass', stack: 5, kind: 'res' }, carcass_chicken: { name: 'Chicken Carcass', stack: 5, kind: 'res' },
    carcass_deer: { name: 'Deer Carcass', stack: 1, kind: 'res', heavy: true }, carcass_lion: { name: 'Mountain Lion Carcass', stack: 1, kind: 'res', heavy: true }, carcass_horse: { name: 'Horse Carcass', stack: 1, kind: 'res', heavy: true },
    skinned_rabbit: { name: 'Skinned Rabbit', stack: 5, kind: 'food', food: 5, cook: 'cooked_rabbit', cookT: 20 }, cooked_rabbit: { name: 'Roast Rabbit', stack: 5, kind: 'food', food: 30, buff: { hp: 0.5, t: 180 } },
    plucked_chicken: { name: 'Plucked Chicken', stack: 5, kind: 'food', food: 5, cook: 'roast_chicken', cookT: 22 }, roast_chicken: { name: 'Roast Chicken', stack: 5, kind: 'food', food: 35, buff: { hp: 0.6, t: 180 } },
    venison: { name: 'Raw Venison', stack: 10, kind: 'food', food: 5, cook: 'venison_steak', cookT: 18 }, venison_steak: { name: 'Venison Steak', stack: 10, kind: 'food', food: 25, buff: { hp: 0.5, t: 180 } },
    lion_meat: { name: 'Raw Lion Meat', stack: 10, kind: 'food', food: 4, cook: 'lion_steak', cookT: 18 }, lion_steak: { name: 'Lion Steak', stack: 10, kind: 'food', food: 22, buff: { hp: 0.4, sta: 0.1, t: 180 } },
    horse_meat: { name: 'Raw Horse Meat', stack: 10, kind: 'food', food: 4, cook: 'horse_steak', cookT: 18 }, horse_steak: { name: 'Horse Steak', stack: 10, kind: 'food', food: 22, buff: { hp: 0.4, t: 180 } },
    rabbit_pelt: { name: 'Rabbit Pelt', stack: 10, kind: 'res' }, feather: { name: 'Feather', stack: 30, kind: 'res' }, deer_hide: { name: 'Deer Hide', stack: 10, kind: 'res' },
    lion_pelt: { name: 'Lion Pelt', stack: 5, kind: 'res' }, horse_hide: { name: 'Horse Hide', stack: 10, kind: 'res' },
    cape_lion: { name: 'Lion Pelt Cape', slot: 'back', stack: 1, kind: 'wear', armor: { torso: 0.04 } },
    cape_wolf: { name: 'Wolf Pelt Cloak', slot: 'back', stack: 1, kind: 'wear', armor: { torso: 0.05 } }, cape_bear: { name: 'Bearskin Cloak', slot: 'back', stack: 1, kind: 'wear', armor: { torso: 0.08 } }, cape_lurker: { name: 'Lurker-Hide Mantle', slot: 'back', stack: 1, kind: 'wear', armor: { torso: 0.07 } },
    charcoal: { name: 'Charcoal', stack: 20, kind: 'res' },
    berries: { name: 'Berries', stack: 20, kind: 'food', food: 6 },
    potion_regrowth: { name: 'Potion of Regrowth', stack: 5, kind: 'food', food: 10, regrow: 1 },
    mushroom: { name: 'Mushroom', stack: 10, kind: 'food', food: 3, cook: 'mushroom_cooked', cookT: 10 },
    mushroom_cooked: { name: 'Roasted Mushroom', stack: 10, kind: 'food', food: 14, buff: { hp: 0.25, t: 90 } },
    carrot: { name: 'Wild Carrot', stack: 10, kind: 'food', food: 6, cook: 'carrot_cooked', cookT: 14 },
    carrot_cooked: { name: 'Roasted Carrot', stack: 10, kind: 'food', food: 13, buff: { hp: 0.25, t: 90 } },
    onion: { name: 'Wild Onion', stack: 10, kind: 'food', food: 4, cook: 'onion_cooked', cookT: 12 },
    onion_cooked: { name: 'Roasted Onion', stack: 10, kind: 'food', food: 10, buff: { hp: 0.2, t: 90 } },
    torch: { name: 'Torch', slot: 'off', stack: 1, kind: 'wear', armor: {} },
    fiber_shirt: { name: 'Fiber Shirt', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.05 } },
    fiber_pants: { name: 'Fiber Trousers', slot: 'legs', stack: 1, kind: 'wear', armor: { legs: 0.04 } },
    fiber_wraps: { name: 'Foot Wraps', slot: 'feet', stack: 1, kind: 'wear', armor: { legs: 0.02 } },
    straw_hat: { name: 'Straw Hat', slot: 'head', stack: 1, kind: 'wear', armor: { head: 0.02 } },
    bandana: { name: 'Bandana', slot: 'head', stack: 1, kind: 'wear', armor: { head: 0.03 } }, tricorne: { name: "Captain's Tricorne", slot: 'head', stack: 1, kind: 'wear', armor: { head: 0.18 } },
    cutlass: { name: 'Cutlass', slot: 'main', stack: 1, kind: 'tool' }, pirate_coat: { name: 'Pirate Coat', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.1, arms: 0.06 } },
    shortbow: { name: 'Short Bow', slot: 'main', stack: 1, kind: 'tool' }, longbow: { name: 'Longbow', slot: 'main', stack: 1, kind: 'tool' },
    crossbow: { name: 'Crossbow', slot: 'main', stack: 1, kind: 'tool' }, arbalest: { name: 'Arbalest', slot: 'main', stack: 1, kind: 'tool' },
    wand_fire: { name: 'Wand of Fire', slot: 'main', stack: 1, kind: 'tool' }, wand_frost: { name: 'Frost Wand', slot: 'main', stack: 1, kind: 'tool' },
    wand_heal: { name: 'Healing Wand', slot: 'main', stack: 1, kind: 'tool' }, bandage: { name: 'Bandage', stack: 10, kind: 'med', heal: 40 },
    wand_storm: { name: 'Storm Wand', slot: 'main', stack: 1, kind: 'tool' }, wand_force: { name: 'Wand of Force', slot: 'main', stack: 1, kind: 'tool' },
    hat_wizard: { name: 'Wizard Hat', slot: 'head', stack: 1, kind: 'wear', armor: {} }, crown: { name: 'Crown', slot: 'head', stack: 1, kind: 'wear', armor: {} },
    robe: { name: 'Wizard Robe', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.05 } }, doublet: { name: 'Noble Doublet', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.06 } },
    kilt: { name: 'Kilt', slot: 'legs', stack: 1, kind: 'wear', armor: {} }, sandals: { name: 'Sandals', slot: 'feet', stack: 1, kind: 'wear', armor: {} },
    gloves: { name: 'Leather Gloves', slot: 'hands', stack: 1, kind: 'wear', armor: { arms: 0.05 } },
    cloak_dark: { name: 'Traveler Cloak', slot: 'back', stack: 1, kind: 'wear', armor: { torso: 0.03 } }, cape_royal: { name: 'Royal Cape', slot: 'back', stack: 1, kind: 'wear', armor: {} },
    quiver: { name: 'Quiver', slot: 'quiver', stack: 1, kind: 'wear', armor: {} },
    tunic_red: { name: 'Tunic', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.02 }, color: 0x8a3b2b },
    tunic_blue: { name: 'Tunic', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.02 }, color: 0x3b5d8f },
    tunic_green: { name: 'Tunic', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.02 }, color: 0x4f7a3a },
    tunic_brown: { name: 'Tunic', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.02 }, color: 0x7a6a3a },
    tunic_yellow: { name: 'Tunic', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.02 }, color: 0xb08a3a },
    tunic_purple: { name: 'Tunic', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.02 }, color: 0x5a3a6a },
    tunic_teal: { name: 'Tunic', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.02 }, color: 0x2f5f6f },
    tunic_grey: { name: 'Tunic', slot: 'chest', stack: 1, kind: 'wear', armor: { torso: 0.02 }, color: 0x666a72 }
  };
  /* rings: the id carries the tier and a seed, so every ring rolls the same stats on server and client */
  const RING_TIERS = [{ name: 'Common', n: 1, k: 1, col: 0xb8b8b8 }, { name: 'Uncommon', n: 2, k: 1.15, col: 0x6ac46a }, { name: 'Rare', n: 3, k: 1.35, col: 0x5a8ae8 }, { name: 'Epic', n: 3, k: 1.75, col: 0xa85ae0 }, { name: 'Legendary', n: 4, k: 2.3, col: 0xf0a030 }];
  const RING_STATS = { dmg: { name: 'damage', base: 0.05, noun: 'Fury' }, atk: { name: 'attack speed', base: 0.05, noun: 'Haste' }, draw: { name: 'draw speed', base: 0.08, noun: 'the Archer' }, sta: { name: 'stamina regen', base: 0.1, noun: 'Endurance' }, hp: { name: 'max health', base: 8, flat: true, noun: 'Vigor' }, mana: { name: 'mana regen', base: 0.12, noun: 'the Mage' }, def: { name: 'less damage taken', base: 0.04, noun: 'Warding' } };
  function ringDef(id) {
    const m = /^(ring|neck)_(\d)_(\d+)$/.exec(id); if (!m) return undefined; const neck = m[1] === 'neck'; m.splice(1, 1); const T = RING_TIERS[+m[1]] || RING_TIERS[0], R = rng(+m[2]); const keys = Object.keys(RING_STATS), stats = {};
    for (let i = 0; i < T.n; i++) { let k; do k = keys[Math.floor(R() * keys.length)]; while (stats[k] !== undefined); const S = RING_STATS[k]; const v = S.base * T.k * (0.7 + R() * 0.6); stats[k] = S.flat ? Math.round(v) : Math.round(v * 100) / 100; }
    const first = Object.keys(stats)[0]; return { name: `${T.name} ${(neck ? ['Amulet', 'Pendant', 'Torc', 'Locket'] : ['Band', 'Ring', 'Signet', 'Loop'])[Math.floor(R() * 4)]} of ${RING_STATS[first].noun}`, slot: neck ? 'neck' : 'ring', stack: 1, kind: 'wear', armor: {}, ring: { tier: +m[1], stats, neck } };
  }
  const describeRing = r => Object.entries(r.stats).map(([k, v]) => RING_STATS[k].flat ? `+${v} ${RING_STATS[k].name}` : `+${Math.round(v * 100)}% ${RING_STATS[k].name}`).join(', ');
  /* ---------------- ores and metals ---------------- */
  /* ore in boulders: how hard a pick has to be to get it out, its colour on the rock, and what a furnace makes of it */
  const ORES = {
    flint: { name: 'Flint', item: 'flint', hard: 1, col: 0x4a4a52 },
    crystal: { name: 'Fae Crystal', item: 'fae_crystal', hard: 1, col: 0xa070ff },
    copper: { name: 'Copper', item: 'copper_ore', hard: 1, col: 0xc0703a, bar: 'copper_bar', t: 30 },
    tin: { name: 'Tin', item: 'tin_ore', hard: 1, col: 0xc8ccd0, bar: 'tin_bar', t: 30 },
    coal: { name: 'Coal', item: 'coal', hard: 1, col: 0x26262a },
    iron: { name: 'Iron', item: 'iron_ore', hard: 2, col: 0xb06a40, bar: 'iron_bar', t: 35 },
    titanium: { name: 'Titanium', item: 'titanium_ore', hard: 3, col: 0xe0e6f0, bar: 'titanium_bar', t: 60 },
    obsidian: { name: 'Obsidian', item: 'obsidian', hard: 3, col: 0x2a1c3a },
    mythril: { name: 'Mythril', item: 'mythril_ore', hard: 3.5, col: 0x6ac0f0, bar: 'mythril_bar', t: 70 },
    magmite: { name: 'Magmite', item: 'magmite_ore', hard: 4.5, col: 0xff6020, bar: 'magmite_bar', t: 80 },
    star: { name: 'Star Metal', item: 'star_ore', hard: 5, col: 0xb8a8ff, bar: 'star_bar', t: 100 }
  };
  const ORE_OF_ITEM = {}; for (const k in ORES) ORE_OF_ITEM[ORES[k].item] = k;
  /* which ores each biome's boulders carry (weights) */
  const BIOME_ORES = {
    meadow: { copper: 6, tin: 3, flint: 4, coal: 2 }, plains: { copper: 5, tin: 3, flint: 5, coal: 2, iron: 1 }, forest: { copper: 3, tin: 2, coal: 4, iron: 3 },
    swamp: { iron: 5, tin: 3, coal: 3 }, taiga: { iron: 5, coal: 3, titanium: 1.5, copper: 1 }, snow: { iron: 3, mythril: 2.5, titanium: 2.5 },
    badlands: { copper: 4, iron: 4, flint: 3, titanium: 2, coal: 2 }, ash: { magmite: 3, obsidian: 4, iron: 1 }, isle: { copper: 3, tin: 4, iron: 2, coal: 2 }, sea: { tin: 1 }, fae: { crystal: 8, tin: 1 }, tide: { tin: 3, copper: 2, coal: 1 }
  };
  /* metal tiers for tools and swords: k scales damage against iron, mine is how hard an ore the pick can break, chop how fast the axe cuts */
  const METALS = {
    copper: { name: 'Copper', bar: 'copper_bar', col: 0xc07040, k: 1.0, mine: 1.5, chop: 1.5 },
    bronze: { name: 'Bronze', bar: 'bronze_bar', col: 0xb08a3a, k: 1.12, mine: 2, chop: 1.75 },
    iron: { name: 'Iron', bar: 'iron_bar', col: 0x6a6c72, k: 1.25, mine: 2.5, chop: 2 },
    steel: { name: 'Steel', bar: 'steel_bar', col: 0x9aa0a8, k: 1.4, mine: 3, chop: 2.3 },
    titanium: { name: 'Titanium', bar: 'titanium_bar', col: 0xd0d6de, k: 1.55, mine: 3.5, chop: 2.6 },
    mythril: { name: 'Mythril', bar: 'mythril_bar', col: 0x7ac0e8, k: 1.7, mine: 4, chop: 2.9 },
    dwarven: { name: 'Dwarven Steel', bar: 'dwarven_bar', col: 0x8a7a5a, k: 1.85, mine: 4.5, chop: 3.2 },
    magmite: { name: 'Magmite', bar: 'magmite_bar', col: 0xd8602a, k: 2.0, mine: 5, chop: 3.4 },
    darksteel: { name: 'Darksteel', bar: 'darksteel_bar', col: 0x3a3448, k: 2.1, mine: 5, chop: 3.5 },
    star: { name: 'Star Metal', bar: 'star_bar', col: 0xc8b8ff, k: 2.3, mine: 6, chop: 3.8 }
  };
  /* tool ids per metal; iron keeps its old ids */
  const metalTool = (m, t) => m === 'iron' ? (t === 'sword' ? 'sword' : 'iron_' + t) : m + '_' + t;
  /* every metal also makes every forged weapon; iron keeps the plain ids (dagger, axe, mace...) */
  const METAL_ARMS = { dagger: { base: 'dagger', nm: 'Dagger', bars: 1, wood: { branch: 1 } }, spear: { base: 'spear', nm: 'Spear', bars: 1, wood: { branch: 2 } }, battleaxe: { base: 'axe', nm: 'Battle Axe', bars: 3, wood: { plank: 1 } }, mace: { base: 'mace', nm: 'Mace', bars: 4, wood: { plank: 1 } },
    greatsword: { base: 'greatsword', nm: 'Greatsword', bars: 6, wood: { plank: 1 } }, warhammer: { base: 'warhammer', nm: 'War Hammer', bars: 6, wood: { plank: 2 } }, execaxe: { base: 'execaxe', nm: "Executioner's Axe", bars: 7, wood: { plank: 2 } } };
  const metalArm = (m, t) => m === 'iron' ? METAL_ARMS[t].base : m + '_' + t;
  for (const k in ORES) { const O = ORES[k]; if (!ITEMS0[O.item]) ITEMS0[O.item] = { name: O.item.endsWith('_ore') ? O.name + ' Ore' : O.name, stack: 20, kind: 'res' }; if (O.bar && !ITEMS0[O.bar]) ITEMS0[O.bar] = { name: O.name + ' Bar', stack: 20, kind: 'res' }; }
  for (const m in METALS) { const M = METALS[m]; if (!ITEMS0[M.bar]) ITEMS0[M.bar] = { name: M.name + ' Bar', stack: 20, kind: 'res' };
    for (const t of ['pick', 'axe', 'sword']) { const id = metalTool(m, t), base = WEAPONS[t === 'pick' ? 'iron_pick' : t === 'axe' ? 'iron_axe' : 'sword'];
      WEAPONS[id] = Object.assign({}, base, { dmg: Math.round(base.dmg * M.k / (m === 'iron' ? M.k : 1.25)) }, t === 'pick' ? { mine: M.mine } : t === 'axe' ? { chop: M.chop } : {});
      if (m !== 'iron') WEAPONS[id].base = t === 'pick' ? 'iron_pick' : t === 'axe' ? 'iron_axe' : 'sword';
      if (!ITEMS0[id]) ITEMS0[id] = { name: `${M.name} ${t === 'pick' ? 'Pickaxe' : t === 'axe' ? 'Axe' : 'Sword'}`, slot: 'main', stack: 1, kind: 'tool' }; }
    if (m !== 'iron') for (const t in METAL_ARMS) { const A = METAL_ARMS[t], base = WEAPONS[A.base], id = metalArm(m, t);
      WEAPONS[id] = Object.assign({}, base, { dmg: Math.round(base.dmg * M.k / 1.25), base: A.base }, base.chop ? { chop: +(base.chop * M.chop / 2).toFixed(2) } : {});
      ITEMS0[id] = { name: `${M.name} ${A.nm}`, slot: 'main', stack: 1, kind: 'tool' }; } }
  /* and every metal armor piece and shield: better metal, less damage through (1 - (1 - a)^(k / iron k)) */
  const METAL_ARMOR = ['helm_kettle', 'helm_iron', 'gauntlets', 'sabatons', 'greaves', 'chainmail', 'plate', 'shield_round', 'shield_kite'];
  const metalArmor = (m, t) => m === 'iron' ? t : m + '_' + t;
  for (const m in METALS) { if (m === 'iron') continue; const M = METALS[m], e = M.k / METALS.iron.k;
    for (const t of METAL_ARMOR) { const B = ITEMS0[t], armor = {}; for (const k in B.armor) armor[k] = +(1 - Math.pow(1 - B.armor[k], e)).toFixed(3);
      ITEMS0[metalArmor(m, t)] = Object.assign({}, B, { name: `${M.name} ${B.name.replace(/^Iron /, '')}`, armor, metal: m, base: t }); } }
  /* what merchants and traveling peddlers sell, priced in silver (10 silver = 1 gold) */
  const VENDOR_GOODS = [{ id: 'bread', n: 1, s: 4 }, { id: 'bandage', n: 1, s: 6 }, { id: 'torch', n: 1, s: 3 }, { id: 'arrow_feather', n: 10, s: 12 }, { id: 'bolt_feather', n: 10, s: 15 }, { id: 'carrot_seed', n: 3, s: 4 }, { id: 'wheat_seed', n: 3, s: 4 }, { id: 'onion_seed', n: 3, s: 5 }, { id: 'bucket', n: 1, s: 20 }];
  const PEDDLE = { first: 300, gap: [720, 1320], stay: 240, life: 900, near: 30 };
  /* an iron description reworded for another metal */
  const metalText = (t, m) => { const n = METALS[m].name, l = n.toLowerCase(), an = /^[aeiou]/i.test(n) ? 'an ' : 'a '; const o = (t || '').replace(/\ban iron\b/g, an + l).replace(/\bAn iron\b/g, an[0].toUpperCase() + an.slice(1) + l).replace(/\biron\b/g, l).replace(/\bIron\b/g, n); return o === t ? `${t} Made of ${l}.`.trim() : o; };
  const KNIVES = new Set(['stone_knife', 'dagger', 'flint_knife', 'obsidian_dagger', ...Object.keys(METALS).filter(m => m !== 'iron').map(m => m + '_dagger')]);
  const isKnife = id => KNIVES.has(id);
  WEAPONS.flint_knife = { dmg: 13, speed: 1.5, reach: 0.28, kind: 'cut', dism: 0.55, knock: 2 }; ITEMS0.flint_knife = { name: 'Flint Knife', slot: 'main', stack: 1, kind: 'tool' };
  WEAPONS.obsidian_dagger = { dmg: 21, speed: 1.65, reach: 0.3, kind: 'cut', dism: 0.9, knock: 2 }; ITEMS0.obsidian_dagger = { name: 'Obsidian Dagger', slot: 'main', stack: 1, kind: 'tool' };
  for (const [k, f] of Object.entries(FISH)) ITEMS0['fish_' + k] = { name: f.name, stack: f.len > 0.7 ? 3 : 10, kind: 'food', food: Math.round(2 + f.len * 6), cook: f.len >= 0.45 ? 'fish_steak' : 'cooked_fish', cookT: Math.round(10 + f.len * 14), float: 1, fish: k };
  /* modern clothes (City): a style in a colour, the colour in the id (tee_2e86c1). Clothes protect nothing; they are looks. */
  const MODERN = {
    tee: { name: 'T-shirt', slot: 'chest', cols: 'top' }, tank: { name: 'Tank top', slot: 'chest', cols: 'top' }, longsleeve: { name: 'Long-sleeve top', slot: 'chest', cols: 'top' },
    shirt: { name: 'Shirt', slot: 'chest', cols: 'shirt' }, hoodie: { name: 'Hoodie', slot: 'chest', cols: 'top' }, jacket: { name: 'Jacket', slot: 'chest', cols: 'jacket' },
    jeans: { name: 'Jeans', slot: 'legs', cols: 'denim' }, chinos: { name: 'Trousers', slot: 'legs', cols: 'bottom' }, shorts: { name: 'Shorts', slot: 'legs', cols: 'bottom' },
    skirt: { name: 'Skirt', slot: 'legs', cols: 'bottom' }, joggers: { name: 'Joggers', slot: 'legs', cols: 'bottom' },
    sneakers: { name: 'Trainers', slot: 'feet', cols: 'shoe' }, shoes: { name: 'Shoes', slot: 'feet', cols: 'leather' }, workboots: { name: 'Boots', slot: 'feet', cols: 'leather' },
    cap: { name: 'Cap', slot: 'head', cols: 'top' }, beanie: { name: 'Beanie', slot: 'head', cols: 'top' }
  };
  const MODERN_COLS = {
    top: [0xf2f2f2, 0x2b2b30, 0x8c8c92, 0xc0392b, 0xe67e22, 0xf1c40f, 0x27ae60, 0x16a085, 0x2e86c1, 0x34495e, 0x8e44ad, 0xe891b0, 0x7b4a2a, 0xd8c8a0, 0x3d5a9e, 0x5b7a3a],
    shirt: [0xf2f2f2, 0xbcd4ec, 0xf4e6c8, 0xe8b8c0, 0x9ab8a0, 0x2b2b30], jacket: [0x2b2b30, 0x4a3a2a, 0x3d4a5e, 0x5b6a3a, 0x8a2a2a, 0xa88a58, 0x3a3a48],
    denim: [0x3d5a9e, 0x2e4370, 0x6b86b8, 0x24242a, 0x8aa0c8], bottom: [0x2b2b30, 0x8c8c92, 0xd8c8a0, 0x34495e, 0x7b4a2a, 0x5b6a3a, 0xc0392b, 0x2e86c1],
    shoe: [0xf2f2f2, 0x222226, 0xc0392b, 0x2e86c1, 0x8c8c92, 0x27ae60], leather: [0x2a1e16, 0x4a3022, 0x6b4428, 0x1a1a1c]
  };
  const colHex = c => c.toString(16).padStart(6, '0');
  for (const k in MODERN) for (const c of MODERN_COLS[MODERN[k].cols]) ITEMS0[k + '_' + colHex(c)] = { name: MODERN[k].name, slot: MODERN[k].slot, stack: 1, kind: 'wear', armor: {}, color: c, modern: k };
  // a random everyday outfit (citizens, and anyone who turns up with nothing on)
  function randomOutfit(R) {
    R = R || Math.random; const pick = a => a[Math.floor(R() * a.length)], id = (k, cols) => k + '_' + colHex(pick(MODERN_COLS[cols || MODERN[k].cols]));
    const top = pick(['tee', 'tee', 'tee', 'longsleeve', 'shirt', 'shirt', 'hoodie', 'hoodie', 'jacket', 'jacket', 'tank']);
    const legs = pick(['jeans', 'jeans', 'jeans', 'chinos', 'chinos', 'shorts', 'skirt', 'joggers']);
    return { chest: id(top), legs: id(legs), feet: id(pick(['sneakers', 'sneakers', 'shoes', 'workboots'])), head: R() < 0.18 ? id(pick(['cap', 'beanie'])) : null };
  }
  const ITEMS = new Proxy(ITEMS0, { get(t, k) { if (k in t) return t[k]; if (typeof k === 'string' && (k.startsWith('ring_') || k.startsWith('neck_'))) { const d = ringDef(k); if (d) t[k] = d; return d; } return undefined; }, has(t, k) { return k in t || (typeof k === 'string' && !!ringDef(k)); } });
  const KITS = {
    weapons: ['sword', 'dagger', 'axe', 'mace', 'club', 'greatsword', 'warhammer', 'execaxe', 'spear', 'shortbow', 'longbow', 'crossbow', 'arbalest', 'wand_fire', 'wand_frost', 'wand_storm', 'wand_force', 'wand_heal', 'shield_round', 'shield_kite'],
    supplies: [['bandage', 10], ['berries', 10], ['carrot_cooked', 5]],
    smith: [['iron_bar', 20], ['brick', 40], ['clay', 30], ['roof_tile', 20], ['plank', 20], ['iron_ore', 10], ['raw_brick', 12], 'iron_pick'],
    armor: ['cap_leather', 'helm_iron', 'helm_kettle', 'hat_wizard', 'hood', 'crown', 'jerkin', 'chainmail', 'plate', 'robe', 'doublet', 'pants_leather', 'greaves', 'kilt', 'boots', 'sabatons', 'sandals', 'gloves', 'gauntlets', 'cape_red', 'cloak_dark', 'cape_royal', 'quiver']
  };
  const CARRY = { log: { name: 'Log', max: 1 } };
  const RECIPES = [
    ...[1, 2, 3, 4, 5].map(t => ({ id: 'portal_key_' + t, name: 'Portal Key ' + ['I', 'II', 'III', 'IV', 'V'][t - 1], needs: { ['essence_c' + t]: 1, ['essence_i' + t]: 1 }, desc: `Opens a portal to a tier ${t} dungeon. Use it from your bags out in the wild.` })),
    { id: 'stone_axe', name: 'Stone Axe', needs: { branch: 1, stone: 2 }, desc: 'Chops trees, branches and logs.' },
    { id: 'stone_pick', name: 'Stone Pickaxe', needs: { branch: 1, stone: 3 }, desc: 'Breaks boulders into stones.' },
    { id: 'stone_knife', name: 'Stone Knife', needs: { stone: 2 }, desc: 'Fast and short. Skinning comes later.' },
    { id: 'club', name: 'Wooden Club', needs: { branch: 2 }, desc: 'A heavy stick that knocks people down.' },
    { id: 'bandage', name: 'Bandage', needs: { fiber: 3 }, desc: 'Takes a few seconds to apply. Stops bleeding and heals 40.' },
    { id: 'wood_spear', name: 'Wooden Spear', needs: { branch: 2, stone: 1 }, desc: 'Long reach, two-handed thrusts.' },
    { id: 'fiber_wraps', name: 'Foot Wraps', needs: { fiber: 3 }, desc: 'Better than bare feet.' },
    { id: 'torch', name: 'Torch', needs: { branch: 1, fiber: 2 }, station: 'fire', desc: 'Held in the off hand. Lights up the night.' },
    { id: 'chitin_helm', name: 'Chitin Helm', needs: { chitin: 6, fiber: 4 }, station: 'table', desc: 'Light, hard crab shell. Nearly as good as iron, and nothing to smelt.' },
    { id: 'chitin_cuirass', name: 'Chitin Cuirass', needs: { chitin: 14, fiber: 8 }, station: 'table', desc: 'Overlapping plates of crab shell.' },
    { id: 'chitin_greaves', name: 'Chitin Greaves', needs: { chitin: 9, fiber: 6 }, station: 'table', desc: 'Shell plates strapped over the legs.' },
    { id: 'fiber_shirt', name: 'Fiber Shirt', needs: { fiber: 8 }, station: 'table', desc: 'Woven from plant fiber.' },
    { id: 'fiber_pants', name: 'Fiber Trousers', needs: { fiber: 6 }, station: 'table', desc: 'Woven from plant fiber.' },
    { id: 'straw_hat', name: 'Straw Hat', needs: { fiber: 4 }, station: 'table', desc: 'Keeps the sun off.' },
    { id: 'sticks_to_planks', name: 'Plank from Sticks', icon: 'plank', needs: { branch: 6 }, outs: [['plank', 1]], desc: 'Lash and trim six sticks into a rough plank.' },
    { id: 'planks_to_sticks', name: 'Sticks ×4', icon: 'branch', needs: { plank: 1 }, outs: [['branch', 4]], station: 'mill', desc: 'Rip a plank down into four sticks at a sawmill.' },
    { id: 'plank', name: 'Planks ×4', needs: { log: 1 }, out: 4, station: 'saw', work: 8, desc: 'Lay a carried log on a sawhorse and saw it into four planks of its wood.' },
    { id: 'skin_rabbit', name: 'Skin a Rabbit', icon: 'skinned_rabbit', needs: { carcass_rabbit: 1 }, outs: [['skinned_rabbit', 1], ['rabbit_pelt', 1]], tool: 'knife', desc: 'Needs a knife. Gives meat and a pelt.' },
    { id: 'pluck_chicken', name: 'Pluck a Chicken', icon: 'plucked_chicken', needs: { carcass_chicken: 1 }, outs: [['plucked_chicken', 1], ['feather', 4]], tool: 'knife', desc: 'Needs a knife. Gives meat and feathers.' },
    { id: 'quiver', name: 'Quiver', needs: { deer_hide: 2, fiber: 6, branch: 1 }, station: 'table', desc: 'Worn in its own slot: four more places in your bags, for arrows and bolts only. Takes an enchantment rune for an archer\'s power.' },
    { id: 'satchel', name: 'Satchel', needs: { rabbit_pelt: 2, fiber: 10 }, station: 'table', desc: 'A small bag on a strap. Worn in the pack slot: 8 more places in your inventory.' },
    { id: 'backpack', name: 'Backpack', needs: { satchel: 1, deer_hide: 3, fiber: 12 }, station: 'table', desc: 'A framed leather pack built up from a satchel: 16 more places in your inventory.' },
    { id: 'explorer_pack', name: 'Explorer\'s Pack', needs: { backpack: 1, bear_pelt: 2, iron_bar: 2 }, station: 'table', desc: 'A big iron-framed pack with a bedroll, built up from a backpack: 24 more places in your inventory.' },
    { id: 'cap_leather', name: 'Leather Cap', needs: { deer_hide: 1, fiber: 2 }, station: 'table', desc: 'Stitched from deer hide.' },
    { id: 'boots', name: 'Leather Boots', needs: { deer_hide: 1, fiber: 2 }, station: 'table', desc: 'Stitched from deer hide.' },
    { id: 'pants_leather', name: 'Leather Pants', needs: { deer_hide: 2, fiber: 3 }, station: 'table', desc: 'Stitched from deer hide.' },
    { id: 'jerkin', name: 'Leather Jerkin', needs: { deer_hide: 3, fiber: 4 }, station: 'table', desc: 'Stitched from deer hide.' },
    { id: 'hood', name: 'Fur Hood', needs: { rabbit_pelt: 3 }, station: 'table', desc: 'Sewn from rabbit pelts.' },
    { id: 'cape_lion', name: 'Lion Pelt Cape', needs: { lion_pelt: 1, fiber: 2 }, station: 'table', desc: 'Proof you won.' },
    { id: 'cape_wolf', name: 'Wolf Pelt Cloak', needs: { wolf_pelt: 2, fiber: 2 }, station: 'table', desc: 'Warm and grey.' },
    { id: 'cape_bear', name: 'Bearskin Cloak', needs: { bear_pelt: 1, fiber: 3 }, station: 'table', desc: 'Heavy, and it turns a blade.' },
    { id: 'cape_lurker', name: 'Lurker-Hide Mantle', needs: { lurker_hide: 1, fiber: 2 }, station: 'table', desc: 'Scaly and tough.' },
    { id: 'arrow_fire', name: 'Fire Arrows ×10', needs: { arrow_crude: 10, fiber: 4, charcoal: 1 }, out: 10, station: 'fire', desc: 'Pitch-soaked rags on crude arrows, lit as you loose them. They set people, beasts and wooden buildings alight. Pick them with B.' },
    { id: 'bolt_fire', name: 'Fire Bolts ×10', needs: { bolt_crude: 10, fiber: 4, charcoal: 1 }, out: 10, station: 'fire', desc: 'Pitch-soaked rags on crude bolts. They set people, beasts and wooden buildings alight. Pick them with B.' },
    { id: 'arrow_crude', name: 'Crude Arrows ×10', needs: { branch: 4, stone: 2 }, out: 10, desc: 'A sharpened stick. Flies wild and hits soft.' },
    { id: 'arrow_feather', name: 'Fletched Arrows ×10', needs: { branch: 4, stone: 2, feather: 5 }, out: 10, desc: 'Feathers keep it straight. Accurate.' },
    { id: 'arrow_iron', name: 'Iron Arrows ×10', needs: { iron_rod: 3, feather: 5 }, out: 10, desc: 'Iron shaft and head. Accurate and hits hard.' },
    { id: 'bolt_crude', name: 'Crude Bolts ×10', needs: { branch: 4, stone: 2 }, out: 10, desc: 'Crossbow ammo. Flies wild.' },
    { id: 'bolt_feather', name: 'Fletched Bolts ×10', needs: { branch: 4, stone: 2, feather: 5 }, out: 10, desc: 'Crossbow ammo. Accurate.' },
    { id: 'bolt_iron', name: 'Iron Bolts ×10', needs: { iron_rod: 3, feather: 5 }, out: 10, desc: 'Crossbow ammo. Accurate and hits hard.' },
    { id: 'stone_shot', name: 'Stone Shot ×8', needs: { stone: 2 }, out: 8, desc: 'Chipped pebbles for a flintlock. Cheap, light and wild: less damage, poor aim.' },
    { id: 'iron_ball', name: 'Iron Shot ×8', needs: { iron_bar: 1 }, out: 8, station: 'anvil', desc: 'Round iron shot for flintlock pistols and rifles. The standard load.' },
    { id: 'silver_shot', name: 'Silver Shot ×8', needs: { silver_coin: 6 }, out: 8, station: 'anvil', desc: 'Dense, true-flying shot cast from silver coin. Hits harder than iron.' },
    { id: 'powder_satchel', name: 'Gunpowder Satchels ×6', needs: { charcoal: 2, flint: 1, fiber: 2 }, out: 6, station: 'table', desc: 'Small cloth satchels of black powder. A flintlock burns one with every shot, along with the shot itself.' },
    { id: 'flintlock_pistol', name: 'Flintlock Pistol', needs: { iron_bar: 3, plank: 1 }, station: 'anvil', desc: 'One loud, heavy shot, then a long reload.' },
    { id: 'flintlock_rifle', name: 'Flintlock Rifle', needs: { iron_bar: 5, plank: 2 }, station: 'anvil', desc: 'Very accurate and deadly at range. A very long reload.' },
    { id: 'iron_rod', name: 'Iron Rods ×4', needs: { iron_bar: 1 }, out: 4, station: 'anvil', desc: 'Drawn iron for arrow and bolt shafts.' },
    { id: 'fishing_rod', name: 'Fishing Rod', needs: { branch: 2, fiber: 6 }, desc: 'Hold the left mouse button to cast farther, then wait for a bite. Click when the float goes under, hold to reel in, and let go when the fish runs or the line snaps.' },
    { id: 'hoe', name: 'Hoe', needs: { branch: 2, stone: 1 }, desc: 'Tills soil into farm plots (Build tab).' },
    { id: 'bucket', name: 'Bucket', needs: { plank: 3, fiber: 2 }, station: 'table', desc: 'Fill it at any water (F), then water your crops (F).' },
    { id: 'dough', name: 'Dough', needs: { wheat: 3 }, station: 'table', desc: 'Bake it on a campfire into bread.' },
    { id: 'raw_brick', name: 'Mold Bricks ×2', needs: { clay: 3 }, out: 2, desc: 'Shape clay into bricks. Fire them in a brick kiln.' },
    { id: 'raw_tile', name: 'Mold Roof Tiles ×2', needs: { clay: 3 }, out: 2, desc: 'Shape clay into roof tiles. Fire them in a brick kiln.' },
    { id: 'shortbow', name: 'Short Bow', needs: { branch: 2, fiber: 4 }, station: 'table', desc: 'Quick to draw.' },
    { id: 'longbow', name: 'Longbow', needs: { plank: 2, fiber: 6 }, station: 'table', desc: 'Slow to draw, hits hard.' },
    { id: 'cauldron', name: 'Cauldron', needs: { iron_bar: 2 }, station: 'anvil', desc: 'Hang it over a campfire (open the fire with F) to cook soups and stews.' },
    { id: 'shield_round', name: 'Round Shield', needs: { plank: 4, iron_bar: 1 }, station: 'anvil', desc: 'Planks bound with an iron rim.' },
    { id: 'iron_axe', name: 'Iron Axe', needs: { iron_bar: 2, branch: 1 }, station: 'anvil', desc: 'Chops twice as fast as stone.' },
    { id: 'iron_pick', name: 'Iron Pickaxe', needs: { iron_bar: 2, branch: 1 }, station: 'anvil', desc: 'Mines twice as fast and finds more ore.' },
    { id: 'dagger', name: 'Dagger', needs: { iron_bar: 1, branch: 1 }, station: 'anvil', desc: 'Fast, short, and a good skinning knife.' },
    { id: 'spear', name: 'Spear', needs: { iron_bar: 1, branch: 2 }, station: 'anvil', desc: 'An iron head on a long shaft.' },
    { id: 'sword', name: 'Arming Sword', needs: { iron_bar: 3, plank: 1 }, station: 'anvil', desc: 'The all-rounder.' },
    { id: 'axe', name: 'Battle Axe', needs: { iron_bar: 3, plank: 1 }, station: 'anvil', desc: 'Lops off limbs. Chops trees well too.' },
    { id: 'mace', name: 'Flanged Mace', needs: { iron_bar: 4, plank: 1 }, station: 'anvil', desc: 'Knocks people down, armor or not.' },
    { id: 'crossbow', name: 'Crossbow', needs: { iron_bar: 2, plank: 3, fiber: 4 }, station: 'anvil', desc: 'Point and shoot. Slow to reload.' },
    { id: 'greatsword', name: 'Greatsword', needs: { iron_bar: 6, plank: 1 }, station: 'anvil', desc: 'Two hands, long reach.' },
    { id: 'warhammer', name: 'War Hammer', needs: { iron_bar: 6, plank: 2 }, station: 'anvil', desc: 'Crushes armor and breaks rocks.' },
    { id: 'execaxe', name: "Executioner's Axe", needs: { iron_bar: 7, plank: 2 }, station: 'anvil', desc: 'Huge, slow, final.' },
    { id: 'shield_kite', name: 'Kite Shield', needs: { iron_bar: 3, plank: 4 }, station: 'anvil', desc: 'Covers more of you.' },
    { id: 'helm_kettle', name: 'Kettle Hat', needs: { iron_bar: 3 }, station: 'anvil', desc: 'A wide iron brim.' },
    { id: 'gauntlets', name: 'Gauntlets', needs: { iron_bar: 3, deer_hide: 1 }, station: 'anvil', desc: 'Iron plates on leather gloves.' },
    { id: 'sabatons', name: 'Iron Sabatons', needs: { iron_bar: 3 }, station: 'anvil', desc: 'Armored boots.' },
    { id: 'helm_iron', name: 'Great Helm', needs: { iron_bar: 5 }, station: 'anvil', desc: 'Covers the whole head.' },
    { id: 'greaves', name: 'Plate Greaves', needs: { iron_bar: 6, deer_hide: 1 }, station: 'anvil', desc: 'Plate for the legs.' },
    { id: 'chainmail', name: 'Chainmail', needs: { iron_bar: 8 }, station: 'anvil', desc: 'Thousands of riveted rings.' },
    { id: 'plate', name: 'Plate Cuirass', needs: { iron_bar: 10, deer_hide: 1 }, station: 'anvil', desc: 'The best protection there is.' }
  ];
  for (const m in METALS) { if (m === 'iron') continue; const b = METALS[m].bar;
    RECIPES.push({ id: metalTool(m, 'pick'), name: `${METALS[m].name} Pickaxe`, needs: { [b]: 2, branch: 1 }, station: 'anvil', desc: `Breaks ore up to ${Object.values(ORES).filter(o => o.hard <= METALS[m].mine).map(o => o.name.toLowerCase()).slice(-2).join(' and ')}.` },
      { id: metalTool(m, 'axe'), name: `${METALS[m].name} Axe`, needs: { [b]: 2, branch: 1 }, station: 'anvil', desc: 'Chops faster the better the metal.' },
      { id: metalTool(m, 'sword'), name: `${METALS[m].name} Sword`, needs: { [b]: 3, plank: 1 }, station: 'anvil', desc: 'An arming sword in a finer metal.' });
    for (const t of METAL_ARMOR) { const r0 = RECIPES.find(r => r.id === t); if (!r0) continue; const needs = {}; for (const k in r0.needs) needs[k === 'iron_bar' ? b : k] = r0.needs[k]; RECIPES.push({ id: metalArmor(m, t), name: ITEMS0[metalArmor(m, t)].name, needs, station: 'anvil', desc: metalText(r0.desc, m) }); }
    for (const t in METAL_ARMS) { const A = METAL_ARMS[t]; RECIPES.push({ id: metalArm(m, t), name: `${METALS[m].name} ${A.nm}`, needs: Object.assign({ [b]: A.bars }, A.wood), station: 'anvil', desc: `${A.nm === "Executioner's Axe" ? 'An executioner\'s axe' : (/^[AEIOU]/.test(A.nm) ? 'An ' : 'A ') + A.nm.toLowerCase()} forged from ${METALS[m].name.toLowerCase()}.` }); } }
  RECIPES.push(
    { id: 'bronze_bar', name: 'Bronze Bars ×4', needs: { copper_bar: 3, tin_bar: 1 }, out: 4, station: 'anvil', work: 8, desc: 'Melt copper with a little tin.' },
    { id: 'steel_bar', name: 'Steel Bars ×2', needs: { iron_bar: 2, coal: 2 }, out: 2, station: 'anvil', work: 10, desc: 'Fold coal into hot iron.' },
    { id: 'dwarven_bar', name: 'Dwarven Steel ×2', needs: { steel_bar: 2, mythril_bar: 1 }, out: 2, station: 'anvil', work: 14, desc: 'Steel quenched with mythril, the old way.' },
    { id: 'darksteel_bar', name: 'Darksteel ×2', needs: { steel_bar: 2, magmite_bar: 1, obsidian: 2 }, out: 2, station: 'anvil', work: 16, desc: 'Steel, magmite and black glass hammered together.' },
    { id: 'flint_knife', name: 'Flint Knife', needs: { flint: 2, branch: 1, fiber: 1 }, desc: 'A knapped flint blade: sharper than stone.' },
    { id: 'obsidian_dagger', name: 'Obsidian Dagger', needs: { obsidian: 3, branch: 1, fiber: 2 }, desc: 'Volcanic glass: the sharpest edge there is.' });
  const STATIONS = { mill: { name: 'Sawmill', build: 'sawmill' }, saw: { name: 'Sawhorse', build: 'sawhorse' }, table: { name: 'Crafting Table', build: 'crafting_table' }, fire: { name: 'lit Campfire', build: 'campfire' }, anvil: { name: 'Anvil', build: 'anvil' } };
  const BUILDS = {
    campfire: { name: 'Campfire', needs: { branch: 6, stone: 4 }, r: 0.45, h: 0.35, desc: 'Burns branches and logs. Cooks food and lights the night.' },
    sawhorse: { name: 'Sawhorse', needs: { log: 1, branch: 4, fiber: 2 }, r: 0.55, h: 0.9, desc: 'Lay a carried log on it (F), then stand at it and saw (F) to cut it into four planks. Settlers who craft will saw for you.' },
    sawmill: { name: 'Sawmill', needs: { log: 4, plank: 6, iron_bar: 2 }, r: 0.8, h: 1.3, desc: 'A treadle saw with an iron blade. Cuts planks into sticks (Sticks ×4 in the crafting menu, standing next to it).' },
    crafting_table: { name: 'Crafting Table', needs: { log: 2, branch: 4, fiber: 2 }, r: 0.55, h: 0.85, desc: 'Unlocks clothing and other table recipes.' },
    bed: { name: 'Bed', needs: { plank: 4, fiber: 8, log: 1 }, r: 0.7, h: 0.5, desc: 'F to sleep: heals you and sets where you wake up after dying. Settlers move in for a bed in a bedroom of their own: a small house of their own: at least 2×2 floor squares, four walls with a door, a roof over every square, one bed and a piece of furniture.' },
    // furniture: a settler's bedroom needs at least one piece
    torch_pole: { name: 'Torch Pole', needs: { branch: 3, fiber: 2 }, r: 0.2, h: 2.3, desc: 'A pitch torch on a post. F lights or puts it out.' },
    twin_torch: { name: 'Twin Torch Post', needs: { log: 1, branch: 2, fiber: 4 }, r: 0.3, h: 2.4, desc: 'A post with a crossbar and a torch at each end, for gates and paths. F lights or puts it out.' },
    iron_torch: { name: 'Iron Torch Stand', needs: { iron_bar: 2, branch: 1, fiber: 2 }, r: 0.25, h: 1.9, desc: 'A twisted iron stand with a caged torch. F lights or puts it out.' },
    stone_brazier: { name: 'Stone Brazier', needs: { stone: 10, coal: 2 }, r: 0.45, h: 1.2, desc: 'A wide stone fire bowl on a plinth. Throws a big warm light. F lights or puts it out.' },
    iron_brazier: { name: 'Iron Brazier', needs: { iron_bar: 3, coal: 2 }, r: 0.4, h: 1.1, desc: 'An iron fire basket on three legs. F lights or puts it out.' },
    hanging_brazier: { name: 'Hanging Brazier', needs: { log: 1, iron_bar: 2, coal: 2 }, r: 0.35, h: 2.6, desc: 'A fire basket hung on chains from a timber arm. F lights or puts it out.' },
    lamp_post: { name: 'Lamp Post', needs: { plank: 2, iron_bar: 1, fiber: 2 }, r: 0.2, h: 2.6, desc: 'A glazed oil lantern on a post: a steady, smokeless light. F lights or puts it out.' },
    firefly_lamp: { name: 'Firefly Lamp', needs: { firefly_lamp: 1 }, r: 0.13, h: 0.3, item: 'firefly_lamp', desc: 'A glass jar of fireflies: a soft green-gold light that needs no fuel. Smelt sand into a jar at a furnace, then catch fireflies in it at night (E). Set it on the ground, a floor or a table.' },
    lamp_stand: { name: 'Lamp Stand', needs: { plank: 2, iron_bar: 1, fiber: 2 }, r: 0.25, h: 1.5, furn: true, desc: 'A tall stand with an oil lamp for indoors. Counts as furniture. F lights or puts it out.' },
    candle_stand: { name: 'Candle Stand', needs: { iron_bar: 1, fiber: 3 }, r: 0.22, h: 1.3, furn: true, desc: 'An iron candelabra with three candles. Counts as furniture. F lights or puts it out.' },
    chair: { name: 'Chair', needs: { plank: 3 }, r: 0.35, h: 0.95, furn: true, desc: 'A plank chair. Furniture for a bedroom or hall.' },
    stool: { name: 'Stool', needs: { plank: 2, branch: 2 }, r: 0.28, h: 0.5, furn: true, desc: 'A three-legged stool. Counts as furniture.' },
    table: { name: 'Table', needs: { plank: 5, log: 1 }, r: 0.65, h: 0.8, furn: true, desc: 'A sturdy plank table. Counts as furniture.' },
    nightstand: { name: 'Nightstand', needs: { plank: 3, fiber: 2 }, r: 0.3, h: 0.6, furn: true, desc: 'A small bedside table with a candle. Counts as furniture.' },
    bench: { name: 'Bench', needs: { plank: 4, log: 1 }, r: 0.6, h: 0.5, furn: true, desc: 'A long plank bench. Counts as furniture.' },
    wardrobe: { name: 'Wardrobe', needs: { plank: 8, iron_bar: 1 }, r: 0.55, h: 1.9, furn: true, desc: 'A tall clothes wardrobe. Counts as furniture.' },
    bookshelf: { name: 'Bookshelf', needs: { plank: 6, fiber: 4 }, r: 0.55, h: 1.8, furn: true, desc: 'Shelves of bound notes and oddments. Counts as furniture.' },
    rug: { name: 'Rug', needs: { fiber: 14 }, r: 0.8, h: 0.02, furn: true, flat: true, desc: 'A woven fiber rug. Counts as furniture; you can walk over it.' },

    log_floor: { name: 'Log Floor', needs: { plank: 6 }, r: 1.2, h: 0.22, piece: 'cell', shape: 'floor', desc: 'Plank floor on log joists. 2.4 m square, snaps to the grid.' },
    log_wall: { name: 'Log Wall', needs: { log: 3 }, r: 1.2, h: 2.6, piece: 'edge', shape: 'wall', desc: 'Stacked logs, one carried log at a time.' },
    log_window: { name: 'Log Wall, Window', needs: { log: 2, plank: 2 }, r: 1.2, h: 2.6, piece: 'edge', shape: 'window', desc: 'A log wall with a shuttered window.' },
    log_doorway: { name: 'Log Wall, Door', needs: { log: 2, plank: 4 }, r: 1.2, h: 2.6, piece: 'edge', shape: 'doorway', desc: 'A log wall with a plank door. F opens and closes it.' },
    log_roof: { name: 'Thatch Roof', needs: { plank: 4, fiber: 6 }, r: 1.2, h: 0.3, piece: 'roof', shape: 'roof', desc: 'Sits on top of walls. Needs at least two walls around its square.' },
    log_steps: { name: 'Steps', needs: { plank: 4, log: 1 }, r: 1.2, h: 0.6, piece: 'edge', shape: 'steps', desc: 'Steps down from the edge of a floor to the ground: as many as it takes. Place them along an outer edge of a floor.' },
    palisade_wall: { name: 'Palisade Wall', needs: { log: 3, branch: 2 }, r: 1.2, h: 3.6, piece: 'pal', shape: 'pal', pal: { len: 2.4 }, desc: 'A 2.4 m run of tall sharpened logs. Each log stands on the ground under it, so it follows slopes. It can be climbed over from the inside only. While placing: the green arrow is the inside and the red arrow is the outside; F flips them. Bring an end near another palisade end and it joins on.' },
    palisade_short: { name: 'Palisade (Short)', needs: { log: 2, branch: 1 }, r: 0.6, h: 3.6, piece: 'pal', shape: 'pal', pal: { len: 1.2 }, desc: 'Half a palisade wall, for closing small gaps. Climbable from the inside only; F flips the sides while placing.' },
    palisade_curve: { name: 'Palisade Curve', needs: { log: 4, branch: 3 }, r: 1.9, h: 3.6, piece: 'pal', shape: 'pal', pal: { arc: Math.PI / 4, R: 4.8 }, desc: 'An eighth of a circle of palisade (about 3.8 m). Joined to a palisade end, it bends toward whichever side your cursor is on. Eight make a ring.' },
    palisade_gate: { name: 'Palisade Gate', needs: { log: 3, plank: 4, iron_bar: 1 }, r: 1.2, h: 3.6, piece: 'pal', shape: 'pal', pal: { len: 2.4, gate: 1.9 }, desc: 'A heavy palisade gate that swings toward the inside. F opens and closes it. Joins onto palisade ends like a wall.' },
    palisade_ring: { name: 'Palisade Ring', needs: { log: 48, branch: 30, plank: 4, iron_bar: 1 }, r: 8.4, h: 3.6, piece: 'pal', shape: 'pal', pal: { ring: 8, gate: 2.2 }, desc: 'A prefab: a closed ring of palisade 16 m across with a gate, placed in one go. The inside is the middle of the ring. Wheel or R turns the gate to face where you want.' },
    log_fence: { name: 'Fence', needs: { branch: 4, log: 1 }, r: 1.2, h: 1.05, piece: 'edge', shape: 'fence', desc: 'Keeps animals in. People can climb over.' },
    log_gate: { name: 'Fence Gate', needs: { plank: 3, branch: 3 }, r: 1.2, h: 1.05, piece: 'edge', shape: 'gate', desc: 'A gate for your fence. F opens and closes it.' },
    claim_tower: { name: 'Watchtower', needs: { log: 6, stone: 20, branch: 12, fiber: 16 }, r: 1.4, h: 6, piece: 'tower', hidden: true, desc: 'A ruined watchtower. Rebuild it to claim this stretch of land: only you and your party can build in its hex while it stands and its upkeep is paid.' },
    lookout: { name: 'Lookout Tower', needs: { log: 6, plank: 12, branch: 8, fiber: 6 }, r: 1.1, h: 5.4, piece: 'tower', desc: 'A timber tower with a railed platform at 4.2 m, high enough to shoot down over palisade walls. Climb its ladder (jump at the ladder side) and press F at the top to climb back down.' },
    chicken_coop: { name: 'Chicken Coop', needs: { plank: 10, branch: 8, fiber: 6 }, r: 1.9, h: 1.8, piece: 'pen', desc: 'A raised hen house with nest boxes and a fenced run. Put your tamed chickens in and keep grain or berries in its feed box: hens lay eggs, and with a rooster the eggs hatch into chicks.' },
    rabbit_hutch: { name: 'Rabbit Hutch', needs: { plank: 8, branch: 6, fiber: 4 }, r: 1.6, h: 1.3, piece: 'pen', desc: 'A hutch on legs with a small run. A buck and a doe with carrots, wheat or berries in the feed box will raise litters of kits.' },
    kennel: { name: 'Wolf Kennel', needs: { log: 2, plank: 12, branch: 6 }, r: 2.4, h: 1.4, piece: 'pen', desc: 'A plank-fenced yard with a den box for tamed wolves. Keep raw meat in its feed box; a male and a female will raise pups.' },
    deer_paddock: { name: 'Deer Paddock', needs: { log: 6, branch: 16, fiber: 8 }, r: 3.2, h: 2.3, piece: 'pen', desc: 'A tall rail fence round a grazing yard, with a hay rack under a lean-to. A buck and a doe with berries, carrots or wheat in the rack will raise fawns.' },
    stable: { name: 'Stable', needs: { log: 8, plank: 20, branch: 10, fiber: 8 }, r: 3.6, h: 3.2, piece: 'pen', desc: 'A timber stable with stalls, a feed trough and a fenced paddock. A stallion and a mare with carrots, onions or wheat in the trough will raise foals.' },
    lion_den: { name: 'Lion Den', needs: { stone: 30, log: 4, plank: 8 }, r: 3.0, h: 2.0, piece: 'pen', desc: 'A dry-stone enclosure with a rock shelter for tamed mountain lions. Keep raw meat in its feed box; a lion and a lioness will raise cubs.' },
    waystone: { name: 'Waystone', needs: {}, r: 1.1, h: 3.2, hidden: true, desc: 'An old runic gate, broken but not dead. Wake it and you can travel between the waystones you know.' },
    guard_post: { name: 'Guard Post', needs: { log: 4, plank: 10, iron_bar: 3 }, r: 1.3, h: 4.8, piece: 'tower', hidden: true, desc: 'A town watchtower. Guards come from it while it stands.' },
    death_totem: { name: 'Death Totem', needs: {}, r: 0.3, h: 1.9, hidden: true, desc: 'Raised where someone died. Whoever it was raised for wins back the experience they lost there by touching it. It falls if they die again first.' },
    guildstone: { name: 'Guildstone', needs: { stone: 30, plank: 4, fiber: 8 }, r: 0.6, h: 2.4, desc: 'Founds and keeps a guild: a lasting party that stays together while members are offline. Raise it anywhere you may build: outdoors, inside your house, or on the deck of your galleon. Then press F at it to found the guild. Others apply here, and the guild is managed here. One per player. Press E at your own to raise it into a Guild Waystone (20 stone, 4 iron bars, 3 incorporeal essence): a runic gate your guild can travel to and from.' },
    cabin: { name: 'Log Cabin', needs: {}, r: 2.4, h: 4.0, piece: 'prefab', prefab: 'cabin', desc: 'A whole one-room log cabin from a single site: 2×2 floor, a door, shuttered windows, a lean-to roof, a bed, nightstand, table, chair, rug and a lamp, and a sign by the door. Ready for a settler.' },
    cottage: { name: 'Cottage', needs: {}, r: 2.9, h: 4.2, piece: 'prefab', prefab: 'cottage', desc: 'A long log cottage with a steep thatched gable roof: 2×3 floor, a door, shuttered windows, a bed, nightstand, table, chair, bench, rug, lamp and candles, and a sign by the door.' },
    brick_house: { name: 'Brick House', needs: {}, r: 3.0, h: 4.4, piece: 'prefab', prefab: 'brick_house', desc: 'A brick house with a tiled gable roof: 3×2 floor, a door, shuttered windows, a bed, nightstand, wardrobe, bookshelf, table, chair, rug and a lamp, and a sign by the door.' },
    house_roof: { name: 'Roof', needs: {}, r: 2.4, h: 1.6, piece: 'hroof', shape: 'hroof', hidden: true, desc: 'The roof of a ready-made house.' },
    settle_sign: { name: 'Settlement Sign', needs: { plank: 2, branch: 1 }, r: 0.2, h: 1.3, desc: 'A sign by a house door. F turns it between Open for settlement and Closed: a settler only moves into the bedroom next to an open sign. Shows what the house still needs.' },
    town_banner: { name: 'Settlement Banner', needs: { plank: 2, branch: 4, fiber: 6 }, r: 0.35, h: 3.2, desc: 'Founds your settlement. Settlers move in when there are free bedrooms within 30 m of it (each a small house of its own: at least 2×2 floor squares, four walls with a door, a roof over every square, one bed and a piece of furniture). One per player.' },
    smoke_rack: { name: 'Smoke Rack', needs: { branch: 6, fiber: 4 }, r: 0.45, h: 1.4, desc: 'Smokes meat and mushrooms slowly. Needs a lit campfire within 2.5 m.' },
    stick_barrel: { name: 'Barrel of Sticks', needs: { plank: 4, fiber: 2 }, r: 0.4, h: 1.0, store: { only: ['branch'], cap: 80 }, desc: 'Holds up to 80 branches.' },
    log_pallet: { name: 'Log Pallet', needs: { plank: 4, branch: 4 }, r: 0.95, h: 0.4, store: { only: ['log'], cap: 12 }, desc: 'Stack up to 12 logs. F with a log in your arms puts it down here.' },
    rock_box: { name: 'Box of Rocks', needs: { plank: 5 }, r: 0.5, h: 0.6, store: { only: ['stone', 'clay', 'flint', 'coal', 'obsidian'].concat(Object.values(ORES).filter(o => o.bar).map(o => o.item)), cap: 100 }, desc: 'Holds stone, clay, ore, coal, flint and obsidian.' },
    rowboat: { name: 'Rowboat', needs: { plank: 16, log: 2, fiber: 6 }, r: 0.8, h: 0.8, boat: true, desc: 'A small wooden boat with oars. Build it on water by the shore: once finished, F gets in. WASD rows, Shift pulls harder (costs stamina), F gets out. Narrow enough for the rivers.' },
    galleon: { name: 'Galleon', needs: { log: 40, plank: 220, iron_bar: 24, fiber: 140 }, r: 6.5, h: 9, boat: true, desc: 'A big three-masted ship with a wide walkable deck, a wheel to steer by, and stairs down to a roomy lower deck with four bunks and three chests. Slow to turn, fast in open water and very tough. Needs deep water: build it off the coast or beside a dock. Bring materials over many trips.' },
    sailboat: { name: 'Sailboat', needs: { plank: 90, log: 14, fiber: 50, iron_bar: 6 }, r: 2.2, h: 3.2, boat: true, desc: 'A single-masted ship about half the size of a galleon: an open deck with room for a crew, and a cabin below with a bunk and a sea chest. Build it on deep water by the shore. Left click lets the sails down, right click hauls them up; steer with the mouse.' },
    dock: { name: 'Dock', needs: { log: 4, plank: 14 }, r: 1.2, h: 0.6, piece: 'dock', desc: 'A plank pier from the shore out over the water, with steps up from the bank and a low landing for small boats. Place it with the land end on the bank; any angle (wheel or R turns it). Press F on your finished dock to lengthen it, and again to make it a ship dock with a stage level with a galleon\'s deck.' },
    wagon: { name: 'Wagon', needs: { plank: 14, log: 2, iron_bar: 2 }, r: 0.95, h: 1.1, store: { stacks: 16 }, wagon: true, desc: 'A four-wheeled cart that holds 16 stacks and opens like an unlocked chest. Press F at its tongue to pull it by hand (you walk slower), or ride a horse up to the tongue and press F to hitch it. F at the tongue on foot unhitches it. Can be built anywhere.' },
    chest: { name: 'Chest', needs: { plank: 6, iron_bar: 1 }, r: 0.5, h: 0.6, furn: true, store: { stacks: 24, perm: true }, desc: 'Holds 24 stacks of anything. You choose who may open it: only you, your party, your guild, or anyone.' },
    stockpile: { name: 'Stockpile', store: { cap: 400 }, needs: { plank: 4, log: 1 }, r: 0.7, h: 0.7, desc: 'Settlers bring what they gather and harvest here. F takes everything that fits in your bags.' },
    farm_plot: { name: 'Farm Plot', needs: {}, r: 0.6, h: 0.05, piece: 'plot', shape: 'plot', instant: true, tool: 'hoe', desc: 'Till a 1.2 m square of soil with a hoe. Then plant seeds in it with F.' },
    brick_kiln: { name: 'Brick Kiln', needs: { clay: 10, stone: 8 }, r: 0.65, h: 1.5, desc: 'Fires bricks and roof tiles. Burns branches and logs.' },
    furnace: { name: 'Furnace', needs: { brick: 12, clay: 4, stone: 4 }, r: 0.6, h: 1.7, desc: 'Smelts iron ore into iron bars. Burns branches and logs.' },
    anvil: { name: 'Anvil', needs: { copper_bar: 3, log: 1 }, r: 0.42, h: 0.8, desc: 'Forge iron tools, weapons and armor here.' },
    brick_floor: { name: 'Brick Floor', needs: { brick: 8 }, r: 1.2, h: 0.22, piece: 'cell', shape: 'floor', mat: 'brick', desc: 'Laid brick paving. 2.4 m square, snaps to the grid.' },
    brick_wall: { name: 'Brick Wall', needs: { brick: 14 }, r: 1.2, h: 2.6, piece: 'edge', shape: 'wall', mat: 'brick', desc: 'A solid brick wall.' },
    brick_window: { name: 'Brick Wall, Window', needs: { brick: 10, plank: 2 }, r: 1.2, h: 2.6, piece: 'edge', shape: 'window', mat: 'brick', desc: 'A brick wall with a shuttered window.' },
    brick_doorway: { name: 'Brick Wall, Door', needs: { brick: 10, plank: 4 }, r: 1.2, h: 2.6, piece: 'edge', shape: 'doorway', mat: 'brick', desc: 'A brick wall with a plank door. F opens and closes it.' },
    tile_roof: { name: 'Tile Roof', needs: { roof_tile: 10, plank: 4 }, r: 1.2, h: 0.3, piece: 'roof', shape: 'roof', mat: 'tile', desc: 'Fired clay tiles. Sits on top of walls.' }
  };
  /* stations that burn fuel and turn what you put in them into something else */
  const FIRES = {
    campfire: { name: 'Campfire', slots: 3, verb: 'Cook' },
    brick_kiln: { name: 'Brick Kiln', slots: 4, batch: 6, verb: 'Fire', make: { raw_brick: ['brick', 30], raw_tile: ['roof_tile', 30], clay: ['brick', 45] } },
    furnace: { name: 'Furnace', slots: 3, batch: 4, verb: 'Smelt', make: Object.assign({ sand: ['jar', 25] }, Object.fromEntries(Object.values(ORES).filter(o => o.bar).map(o => [o.item, [o.bar, o.t]]))) },
    smoke_rack: { name: 'Smoke Rack', slots: 4, batch: 4, verb: 'Smoke', needFire: 2.6, make: { venison: ['smoked_venison', 90], game_meat: ['jerky', 90], shark_meat: ['jerky', 90], whale_meat: ['jerky', 90], lion_meat: ['jerky', 90], horse_meat: ['jerky', 90], mushroom: ['dried_mushroom', 60], ...Object.fromEntries(Object.keys(FISH).map(k => ['fish_' + k, ['smoked_fish', 75]])) } }
  };
  /* one-pot meals for a campfire with a cauldron hung over it; water comes from a bucket */
  const POT = {
    vegetable_soup: { name: 'Vegetable Soup', needs: { carrot: 2, onion: 1, mushroom: 1, bucket_water: 1 }, t: 40, n: 2 },
    rabbit_stew: { name: 'Rabbit Stew', needs: { skinned_rabbit: 1, carrot: 1, onion: 1, bucket_water: 1 }, t: 50, n: 2 },
    potion_regrowth: { name: 'Potion of Regrowth', needs: { undead_essence: 3, mushroom: 2, berries: 4, bucket_water: 1 }, t: 60, n: 1 }
  };
  /* potions brewed from essences: each tier of essence makes a stronger one */
  const POTIONS = {
    potion_night: { name: 'Potion of Night Eyes', t: 480, mods: {}, flag: 'nv', col: 0x3a5ab0, desc: 'You see in the dark.', needs: { essence_i1: 1, mushroom: 1, bucket_water: 1 } },
    potion_tide: { name: 'Potion of the Tide', t: 360, mods: {}, flag: 'tide', col: 0x2aa8b8, desc: 'Swimming costs no stamina, and you fight at full strength in water.', needs: { essence_c1: 1, berries: 2, bucket_water: 1 } },
    potion_swift: { name: 'Potion of Swiftness', t: 150, mods: { speed: 0.2, sta: 0.35, sprint: 0.3 }, col: 0xe8d040, needs: { essence_i2: 1, berries: 3, bucket_water: 1 } },
    potion_iron: { name: 'Potion of Iron Skin', t: 180, mods: { res: 0.25, kdres: 0.3 }, col: 0x8a8a96, needs: { essence_c2: 1, iron_ore: 2, bucket_water: 1 } },
    potion_ward: { name: 'Potion of Spirit Ward', t: 300, mods: {}, flag: 'ward', col: 0xd8ecff, desc: 'Ghosts, spectres and wraiths hit you for half damage, and your blows land on them in full.', needs: { essence_i3: 1, dried_mushroom: 2, bucket_water: 1 } },
    potion_might: { name: 'Draught of Might', t: 180, mods: { melee: 0.25, knock: 0.3 }, col: 0xc03a2a, needs: { essence_c3: 1, venison: 1, bucket_water: 1 } },
    potion_vigor: { name: 'Elixir of Vigor', t: 600, mods: { hp: 30, heal: 0.5, sta: 0.2 }, col: 0x3ad060, needs: { essence_c4: 1, essence_i4: 1, mushroom: 2, berries: 2, bucket_water: 1 } },
    potion_moonbloom: { name: 'Moonbloom Elixir', t: 600, mods: { hp: 40, heal: 0.8 }, col: 0xc8b8ff, desc: 'Brewed from the flowers of the Fae Isle: much more health, and it comes back fast.', needs: { moonbloom: 2, fae_crystal: 1, bucket_water: 1 } },
    potion_fleet: { name: 'Fae Fleetfoot', t: 240, mods: { speed: 0.3, sprint: 0.4, sta: 0.4 }, col: 0x7ae8d0, desc: 'Light on your feet for four minutes.', needs: { glowcap: 2, fae_crystal: 1, bucket_water: 1 } },
    potion_undeath: { name: 'Draught of Undeath', t: 900, mods: {}, flag: 'undeath', col: 0x7a2a9a, desc: 'Once, a blow that would kill you leaves you standing at a third of your health.', needs: { essence_c5: 1, essence_i5: 1, bucket_water: 1 } }
  };
  for (const id in POTIONS) { const P = POTIONS[id]; ITEMS[id] = { name: P.name, stack: 5, kind: 'food', food: 0, potion: 1 }; POT[id] = { name: P.name, needs: P.needs, t: 45, n: 1 }; }
  const describeBuff = b => !b ? '' : [b.hp ? `+${b.hp} health/s` : '', b.sta ? `+${Math.round(b.sta * 100)}% stamina regen` : '', b.max ? `+${b.max} max health` : ''].filter(Boolean).join(', ') + ` for ${b.t >= 120 ? Math.round(b.t / 60) + ' min' : b.t + ' s'}`;
  function fireMake(type, id) {
    const F = FIRES[type]; if (!F) return null;
    if (id && id.startsWith('pot:')) { const P = POT[id.slice(4)]; return P && type === 'campfire' ? { out: id.slice(4), t: P.t, burn: false } : null; }
    if (!F.make) { const d = ITEMS[id]; return d && d.cook ? { out: d.cook, t: d.cookT, burn: true } : null; }
    const m = F.make[id]; return m ? { out: m[0], t: m[1], burn: false } : null;
  }
  const FUEL = { log: 150, branch: 30, coal: 120, charcoal: 90 };
  const COOK_SLOTS = 3, BURN_AFTER = 45;
  const PLANTS = {
    berry: { name: 'Berry bush', verb: 'Pick berries', give: 'berries', n: [2, 4], regrow: 240 },
    fiber: { name: 'Fiber grass', verb: 'Gather fiber', give: 'fiber', n: [2, 3], regrow: 180, seed: ['wheat_seed', 0.15] },
    mushroom: { name: 'Mushroom', verb: 'Pick mushroom', give: 'mushroom', n: [1, 2], regrow: 300 },
    moonbloom: { name: 'Moonbloom', verb: 'Pick the moonbloom', give: 'moonbloom', n: [1, 2], regrow: 600 },
    glowcap: { name: 'Glowcaps', verb: 'Pick glowcaps', give: 'glowcap', n: [1, 3], regrow: 400 },
    carrot: { name: 'Wild carrot', verb: 'Pull carrot', give: 'carrot', n: [1, 2], regrow: 360, seed: ['carrot_seed', 0.45] },
    onion: { name: 'Wild onion', verb: 'Pull onion', give: 'onion', n: [1, 2], regrow: 360, seed: ['onion_seed', 0.45] }
  };
  /* farming: growth is measured in game days; dry soil grows slowly */
  const CROPS = {
    carrot: { name: 'Carrots', seed: 'carrot_seed', give: 'carrot', n: [2, 4], days: 1.0 },
    onion: { name: 'Onions', seed: 'onion_seed', give: 'onion', n: [2, 4], days: 1.0 },
    wheat: { name: 'Wheat', seed: 'wheat_seed', give: 'wheat', n: [3, 5], days: 1.5 }
  };
  /* settlements: a banner, beds and the settlers who move in */
  const SETTLE = { r: 30, maxPer: 10, maxAll: 40, arrive: 0.1, gap: 70, jobs: ['farmer', 'gatherer', 'crafter', 'guard'], stock: 400 };
  const FARM = { dry: 0.3, wetDays: 0.75, cell: 1.2, waterR: 2.0 };
  const STA = { max: 150, regen: 20, regenBlock: 7, delay: 0.9, sprint: 14, jump: 12, kick: 12, roll: 16, jumpVel: 5.7, grav: 16, attack: w => 5 + w.dmg * 0.22, blocked: dmg => 6 + dmg * 0.35 };
  /* ammunition: bows shoot arrows, crossbows shoot bolts; the best you carry is used first */
  const quiverOk = id => !!(AMMO[id] && (AMMO[id].for === 'bow' || AMMO[id].for === 'xbow'));
  const AMMO = {
    arrow_fire: { for: 'bow', dmg: 0.8, spread: 0.012, rank: 0, keep: 0, fire: 1 }, bolt_fire: { for: 'xbow', dmg: 0.85, spread: 0.01, rank: 0, keep: 0, fire: 1 },
    arrow_iron: { for: 'bow', dmg: 1.3, spread: 0.004, rank: 3, keep: 0.85 }, arrow_feather: { for: 'bow', dmg: 1.0, spread: 0.007, rank: 2, keep: 0.7 }, arrow_crude: { for: 'bow', dmg: 0.7, spread: 0.075, rank: 1, keep: 0.55 },
    bolt_iron: { for: 'xbow', dmg: 1.3, spread: 0.003, rank: 3, keep: 0.85 }, iron_ball: { for: 'gun', dmg: 1, spread: 0, rank: 2 }, stone_shot: { for: 'gun', dmg: 0.62, spread: 0.035, rank: 1 }, silver_shot: { for: 'gun', dmg: 1.22, spread: 0, rank: 3 }, bolt_feather: { for: 'xbow', dmg: 1.0, spread: 0.006, rank: 2, keep: 0.7 }, bolt_crude: { for: 'xbow', dmg: 0.7, spread: 0.06, rank: 1, keep: 0.55 }
  };
  /* labor: how long a recipe takes to work at its station (seconds of one worker); anvil work grows with the iron in it */
  const workOf = r => r.work != null ? r.work : r.station === 'anvil' ? 5 + 3 * Object.entries(r.needs || {}).filter(([k]) => k.endsWith('_bar')).reduce((a, [, n]) => a + n, 0) : r.station === 'table' && ITEMS[r.id] && (ITEMS[r.id].slot === 'main' || ITEMS[r.id].slot === 'off') ? 6 : 0;
  const BOW = { holdDrain: 14, minDraw: 0.2, curve: 1.6, sweet: 0.7 };   // sweet: seconds a full draw can be held before the arm starts to tire
  const MANA = { max: 100, regen: 6, delay: 1.2 };
  const ROLL = { dur: 0.55, dist: 3.4, i0: 0.04, i1: 0.38 };
  const BANDAGE = { dur: 3.0, heal: 40 };
  const BAG_LIFE = 600;
  /* climbing and standing on things. Boxes: {x0,z0,x1,z1,h,kind}; circles: {x,z,r,top,standR} */
  const CLIMB = { minH: 0.45, maxH: 2.7, reach: 0.62, step: 0.32 };
  const cl01 = (v, a, b) => v < a ? a : v > b ? b : v;
  function climbMode(b) { return (b.kind === 'palisade' || b.kind === 'fence' || b.kind === 'bigpal') ? 'over' : (b.kind === 'prop' || b.kind === 'roof' || b.kind === 'stall' || b.kind === 'well' || b.kind === 'floor' || b.kind === 'bed' || b.kind === 'deck') ? 'top' : null; }
  /* building pieces on a 2.4 m grid */
  const GRID = 2.4, WALL_H = 2.6, WALL_T = 0.3;
  /* storage capacity: most stores count items, chests count stacks */
  const stackOf = id => (ITEMS[id] && ITEMS[id].stack) || 1;
  function storeUsed(B, inv) { let n = 0; for (const k in inv || {}) if (inv[k] > 0) n += B.store.stacks ? Math.ceil(inv[k] / stackOf(k)) : inv[k]; return n; }
  function storeRoom(B, inv, id) { const cur = (inv && inv[id]) || 0; if (B.store.stacks) return Math.max(0, (B.store.stacks - (storeUsed(B, inv) - Math.ceil(cur / stackOf(id)))) * stackOf(id) - cur); return Math.max(0, B.store.cap - storeUsed(B, inv)); }
  const storeCap = B => B.store.stacks || B.store.cap;
  /* building frames: the first floor of a building can sit at any angle; every piece next to it snaps to that building's grid.
     Pieces without a frame (built before frames existed) use the world grid. */
  const FRAME0 = { id: '', x: 0, z: 0, a: 0 };
  function toLocal(F, x, z) { const dx = x - F.x, dz = z - F.z, c = Math.cos(F.a), s = Math.sin(F.a); return [dx * c - dz * s, dx * s + dz * c]; }
  function toWorld(F, lx, lz) { const c = Math.cos(F.a), s = Math.sin(F.a); return [F.x + lx * c + lz * s, F.z - lx * s + lz * c]; }
  /* a new building's frame, so that its first floor square is centred on x,z at angle a */
  function newFrame(id, x, z, a) { const F = { id, x: 0, z: 0, a }; const [ox, oz] = toWorld(F, GRID / 2, GRID / 2); F.x = +(x - ox).toFixed(3); F.z = +(z - oz).toFixed(3); F.a = +(+a).toFixed(4); return F; }
  /* the building next to x,z: its frame (the world grid for old pieces), or null if there is none within reach */
  function frameNear(x, z, list) { let best = null, bd = 4.2; for (const s of list || []) { const B = BUILDS[s.type]; if (!B || !B.piece || B.piece === 'plot' || B.piece === 'pal') continue; const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } } return best ? (best.frame || FRAME0) : null; }
  const slotPre = F => F && F.id ? F.id + '|' : '';
  function snapPiece(type, px, pz, lock, F) {
    const k = BUILDS[type] && BUILDS[type].piece; if (!k) return null; F = F || FRAME0;
    if (k === 'plot') { const P = 1.2, i = Math.floor(px / P), j = Math.floor(pz / P); return { x: (i + 0.5) * P, z: (j + 0.5) * P, rot: 0, slot: 'p:' + i + ':' + j, i, j }; }
    const [lx, lz] = toLocal(F, px, pz); let r;
    if (k === 'cell' || k === 'roof') { const i = Math.floor(lx / GRID), j = Math.floor(lz / GRID); r = { x: (i + 0.5) * GRID, z: (j + 0.5) * GRID, rot: 0, slot: (k === 'cell' ? 'f:' : 'r:') + i + ':' + j, i, j }; }
    else { const i = Math.round(lx / GRID), j = Math.round(lz / GRID), ci = Math.floor(lx / GRID), cj = Math.floor(lz / GRID);
      if (lock === 'x' || (lock !== 'z' && Math.abs(lz - j * GRID) <= Math.abs(lx - i * GRID))) r = { x: (ci + 0.5) * GRID, z: j * GRID, rot: 0, slot: 'e:' + ci + ':' + j + ':h', ci, j, o: 'h' };
      else r = { x: i * GRID, z: (cj + 0.5) * GRID, rot: Math.PI / 2, slot: 'e:' + i + ':' + cj + ':v', i, cj, o: 'v' }; }
    const [wx, wz] = toWorld(F, r.x, r.z); r.lx = r.x; r.lz = r.z; r.x = +wx.toFixed(3); r.z = +wz.toFixed(3); r.rot = +(r.rot + F.a).toFixed(4); r.lslot = r.slot; r.slot = slotPre(F) + r.slot; r.frame = F; return r;
  }
  /* house edges: which side has a floor (in the edge's own frame: [-z side, +z side]) */
  function edgeFloors(sn, list) {
    if (!sn || !sn.o) return [false, false]; const F = sn.frame || FRAME0, pre = slotPre(F), has = k => { for (const s of list || []) { const B = BUILDS[s.type]; if (B && B.shape === 'floor' && s.slot === pre + k) return true; } return false; };
    return sn.o === 'h' ? [has('f:' + sn.ci + ':' + (sn.j - 1)), has('f:' + sn.ci + ':' + sn.j)] : [has('f:' + (sn.i - 1) + ':' + sn.cj), has('f:' + sn.i + ':' + sn.cj)];
  }
  /* steps down from a floor edge: which side is open, and how many steps reach the ground */
  const STEP = { rise: 0.2, run: 0.34, w: 1.6, max: 14 };
  function stepsPlan(sn, list, groundH) {
    if (!sn || !sn.o) return { ok: false, why: 'Point at the outer edge of a floor.' }; const F = sn.frame || FRAME0, pre = slotPre(F), floors = new Map();
    for (const s of list || []) { const B = BUILDS[s.type]; if (B && B.shape === 'floor' && s.slot && s.slot.startsWith(pre) && s.slot.slice(pre.length).startsWith('f:')) floors.set(s.slot.slice(pre.length), s); }
    const A = sn.o === 'h' ? floors.get('f:' + sn.ci + ':' + (sn.j - 1)) : floors.get('f:' + (sn.i - 1) + ':' + sn.cj), Bf = sn.o === 'h' ? floors.get('f:' + sn.ci + ':' + sn.j) : floors.get('f:' + sn.i + ':' + sn.cj);
    if (!!A === !!Bf) return { ok: false, why: A ? 'Steps go on an outer edge, not between two floors.' : 'Steps go along the edge of a floor.' };
    const fl = A || Bf, out = A ? 1 : -1, top = +((fl.y || 0) + 0.22).toFixed(2);   // out: +1 = toward +local z (or +x)
    const lo = sn.o === 'h' ? [0, out] : [out, 0], G = groundH || terrainH; let n = 1;
    for (; n <= STEP.max; n++) { const d = n * STEP.run, [ex, ez] = toWorld(F, sn.lx + lo[0] * d, sn.lz + lo[1] * d); if (top - n * STEP.rise <= G(ex, ez) + 0.06) break; }
    if (n > STEP.max) return { ok: false, why: 'Too high above the ground for steps here.' }; if (top - G(...toWorld(F, sn.lx + lo[0] * 0.2, sn.lz + lo[1] * 0.2)) < 0.12) return { ok: false, why: 'This floor is already at ground level.' };
    const run = n * STEP.run, [cx, cz] = toWorld(F, sn.lx + lo[0] * run / 2, sn.lz + lo[1] * run / 2), rot = +((sn.o === 'h' ? (out > 0 ? 0 : Math.PI) : (out > 0 ? Math.PI / 2 : -Math.PI / 2)) + F.a).toFixed(4);
    return { ok: true, x: +cx.toFixed(3), z: +cz.toFixed(3), rot, steps: { n, top, run: +run.toFixed(3) }, slot: sn.slot + ':s' };
  }
  /* a room: the grid cells reachable from i,j without crossing a wall, window or door; null if it leaks (more than max cells) */
  function roomCells(i, j, walls, max) {
    const seen = new Set([i + ':' + j]), q = [[i, j]];
    while (q.length) { const [a, b] = q.pop(); if (seen.size > (max || 40)) return null;
      for (const [na, nb, e] of [[a, b - 1, 'e:' + a + ':' + b + ':h'], [a, b + 1, 'e:' + a + ':' + (b + 1) + ':h'], [a - 1, b, 'e:' + a + ':' + b + ':v'], [a + 1, b, 'e:' + (a + 1) + ':' + b + ':v']]) { const k = na + ':' + nb; if (walls.has(e) || seen.has(k)) continue; seen.add(k); q.push([na, nb]); } }
    return seen;
  }
  /* edges around grid cell i,j */
  const cellEdges = (i, j) => ['e:' + i + ':' + j + ':h', 'e:' + i + ':' + (j + 1) + ':h', 'e:' + i + ':' + j + ':v', 'e:' + (i + 1) + ':' + j + ':v'];
  /* palisades: runs of sharpened logs along a path; every log stands on the ground under it */
  const PAL = { gap: 0.3, h: 3.6, gateH: 3.4, sink: 0.45, half: 0.17 };
  const _palC = {};
  function palPath(type, bend) {
    const P = BUILDS[type] && BUILDS[type].pal; if (!P) return null; bend = bend < 0 ? -1 : 1; const key = type + bend; if (_palC[key]) return _palC[key];
    const logs = [], ends = []; let gate = null; const put = (x, z, tx, tz, door) => logs.push({ x, z, nx: -tz, nz: tx, door: !!door });
    if (P.ring) { const R = P.ring, g = P.gate / 2 / R, n = Math.round(2 * Math.PI * R / PAL.gap); for (let k = 0; k < n; k++) { const a = (k + 0.5) / n * 2 * Math.PI - Math.PI; put(R * Math.cos(a), R * Math.sin(a), -Math.sin(a), Math.cos(a), Math.abs(a) < g); } gate = [R * Math.cos(-g), R * Math.sin(-g), R * Math.cos(g), R * Math.sin(g)]; }
    else if (P.arc) { const R = P.R, A = P.arc, n = Math.max(2, Math.round(R * A / PAL.gap)); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n * A; put(R * Math.sin(t), bend * R * (1 - Math.cos(t)), Math.cos(t), bend * Math.sin(t)); } ends.push({ x: 0, z: 0, ox: -1, oz: 0 }, { x: R * Math.sin(A), z: bend * R * (1 - Math.cos(A)), ox: Math.cos(A), oz: bend * Math.sin(A) }); }
    else { const L = P.len, n = Math.max(2, Math.round(L / PAL.gap)); for (let k = 0; k < n; k++) { const x = -L / 2 + (k + 0.5) * L / n; put(x, 0, 1, 0, P.gate && Math.abs(x) < P.gate / 2); } ends.push({ x: -L / 2, z: 0, ox: -1, oz: 0 }, { x: L / 2, z: 0, ox: 1, oz: 0 }); if (P.gate) gate = [-P.gate / 2, 0, P.gate / 2, 0]; }
    return (_palC[key] = { logs, ends, gate });
  }
  const palW = (x, z, rot, lx, lz) => { const c = Math.cos(rot), s = Math.sin(rot); return [x + lx * c + lz * s, z - lx * s + lz * c]; };
  /* the open ends of a placed palisade piece in the world: position and the direction leading away from it */
  function palEnds(type, x, z, rot, bend) { const P = palPath(type, bend); if (!P) return []; const c = Math.cos(rot || 0), s = Math.sin(rot || 0); return P.ends.map(e => ({ x: x + e.x * c + e.z * s, z: z - e.x * s + e.z * c, ox: e.ox * c + e.oz * s, oz: -e.ox * s + e.oz * c })); }
  /* a new piece continuing from an open end: its pivot and angle so that its first end sits on that end */
  function palAttach(type, e, bend) { const P = palPath(type, bend), st = P.ends[0], rot = Math.atan2(-e.oz, e.ox), [px, pz] = palW(0, 0, rot, st.x, st.z); return { x: e.x - px, z: e.z - pz, rot }; }
  /* fd: how far the foundation reaches down below y0, so raised floors and walls are solid to the ground */
  function pieceBoxes(type, x, z, rot, y0, fd, ext) { const L = pieceBoxes0(type, x, z, rot, ext); if (BUILDS[type] && (BUILDS[type].shape === 'steps' || BUILDS[type].shape === 'pal')) return L; fd = fd > 0 ? fd : 0; for (const b of L) { if (b.lift) { b.y0 = (y0 || 0) + b.lift; continue; } if (!(y0 || fd)) continue; if (fd && b.kind !== 'bed' && !b.door) { b.y0 = (y0 || 0) - fd; b.h += fd; } else b.y0 = y0 || 0; } return L; }
  /* building level: pieces join the level of the building next to them; the foundation fills the gap down to the ground */
  const LEVEL = { up: 0.45, down: 2.2, join: 3.5 };
  function pieceLevel(type, x, z, rot, list) {
    const B = BUILDS[type]; if (!B) return { y: null, why: 'none' };
    if (type === 'bed') for (const f of list || []) { const FB = BUILDS[f.type]; if (FB && FB.shape === 'floor' && f.built !== false && f.built !== 0 && Math.abs(f.x - x) < 1.2 && Math.abs(f.z - z) < 1.2) return { y: +((f.y || 0) + 0.22).toFixed(2), fd: 0, why: '' }; }
    if (B.piece === 'plot' || !B.piece) { const y = siteBase(type, x, z, rot); return { y, fd: 0, why: y === null ? 'steep' : '' }; }
    const fp = footprint(type, x, z, rot); let lo = 1e9, hi = -1e9;
    for (const b of fp) for (let u = 0; u <= 1; u += 0.5) for (let v = 0; v <= 1; v += 0.5) { const h = terrainH(b.x0 + (b.x1 - b.x0) * u, b.z0 + (b.z1 - b.z0) * v); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    let ref = null, bd = LEVEL.join;
    for (const s of list || []) { const SB = BUILDS[s.type]; if (!SB || !SB.piece || SB.piece === 'plot' || SB.piece === 'pal' || s.y == null) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; ref = s; } }
    if (B.piece === 'roof') return { y: ref ? ref.y : hi, fd: 0, why: '' };
    if (lo < WL + 0.05) return { y: null, why: 'wet' };
    const y = ref ? ref.y : hi;
    if (hi - y > LEVEL.up) return { y: null, why: 'high' };
    if (y - lo > LEVEL.down) return { y: null, why: 'low' };
    return { y: +y.toFixed(2), fd: +Math.max(0, y - lo).toFixed(2), why: '' };
  }
  const LEVEL_WHY = { wet: 'The ground there is too wet to build on.', high: 'The ground rises too much here for this building level.', low: 'Too far above the ground here; the foundation would be too tall.', steep: 'The ground there is too steep or too wet to build on.' };
  /* a piece at any angle: its boxes cut into small squares, each set axis-aligned where the piece really is */
  function rotBoxes(L, x, z, rot) {
    const out = [], c = Math.cos(rot), s = Math.sin(rot), ac = Math.abs(c), as = Math.abs(s);
    for (const b of L) { const w = b.x1 - b.x0, d = b.z1 - b.z0, nx = Math.max(1, Math.ceil(w / 0.42)), nz = Math.max(1, Math.ceil(d / 0.42)), hx = w / nx / 2, hz = d / nz / 2;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const lx = b.x0 + (i + 0.5) * w / nx, lz = b.z0 + (j + 0.5) * d / nz, wx = x + lx * c + lz * s, wz = z - lx * s + lz * c, ex = ac * hx + as * hz, ez = as * hx + ac * hz;
        const o = Object.assign({}, b, { x0: wx - ex, x1: wx + ex, z0: wz - ez, z1: wz + ez }); out.push(o); } }
    return out;
  }
  function pieceBoxes0(type, x, z, rot, ext) {
    rot = rot || 0; const shp = (BUILDS[type] && BUILDS[type].shape) || type;
    if (shp === 'steps') { const S = (ext && ext.steps) || { n: 2, top: terrainH(x, z) + 0.4, run: 0.68 }, L = []; const base = Math.min(S.top - S.n * STEP.rise, terrainH(x, z)) - 0.4;
      for (let k = 1; k <= S.n; k++) { const a0 = -S.run / 2 + (k - 1) * STEP.run, a1 = a0 + STEP.run; L.push({ x0: -STEP.w / 2, x1: STEP.w / 2, z0: a0, z1: a1, h: S.top - k * STEP.rise + STEP.rise * 0.5 - base, y0: base, kind: 'floor' }); }
      // local z runs away from the floor; turn the steps to face out
      return rotBoxes(L.map(b => Object.assign(b, { z0: b.z0, z1: b.z1 })), x, z, rot).map(b => { b.y0 = base; return b; }); }
    if (shp === 'pal') { const P = palPath(type, ext && ext.bend), c = Math.cos(rot), s = Math.sin(rot), ins = (ext && ext.ins) || 1, h = PAL.half;
      return P.logs.map(l => { const wx = x + l.x * c + l.z * s, wz = z - l.x * s + l.z * c, nx = l.nx * c + l.nz * s, nz = -l.nx * s + l.nz * c, o = { x0: wx - h, x1: wx + h, z0: wz - h, z1: wz + h, y0: terrainH(wx, wz) - PAL.sink, h: (l.door ? PAL.gateH : PAL.h) + PAL.sink, kind: 'bigpal', inN: [+(nx * ins).toFixed(3), +(nz * ins).toFixed(3)] }; if (l.door) o.door = true; return o; }); }
    if (TOWERS[type]) return towerBoxes(type, x, z, rot);   // towers turn in quarter steps and lay out their own boxes
    if (type === 'dock') return rotBoxes(dockBoxes(ext && ext.lv), x, z, rot);   // the struct stands at DOCK.base (posts in the water)
    if (PENS[type]) return penBoxes(type, x, z, rot);
    if (BUILDS[type] && BUILDS[type].prefab) { const P = PREFABS[BUILDS[type].prefab], hw = P.w * GRID / 2, hd = P.d * GRID / 2; return rotBoxes([{ x0: -hw, x1: hw, z0: -hd, z1: hd, h: 0.22, kind: 'floor' }], x, z, rot); }
    if (type === 'house_roof') { const w = (ext && ext.hw) || 1, d = (ext && ext.hd) || 1, hw = w * GRID / 2, hd = d * GRID / 2, under = [x, z, rot, hw + 0.3, hd + 0.3]; return rotBoxes([{ x0: -hw - 0.11, x1: hw + 0.11, z0: -hd - 0.11, z1: hd + 0.11, h: 0.3, kind: 'roof', lift: WALL_H, high: true }], x, z, rot).map(b => Object.assign(b, { lift: WALL_H, under })); }
    if (Math.abs(Math.sin(2 * rot)) > 0.02) { const L = pieceBoxes0(type, 0, 0, 0, ext); const R = rotBoxes(L, x, z, rot); if (ext && ext.ins && (shp === 'bigpal' || shp === 'bgate')) for (const b of R) b.inN = [+(ext.ins * Math.sin(rot)).toFixed(3), +(ext.ins * Math.cos(rot)).toFixed(3)]; return R; }
    const al = Math.abs(Math.sin(rot || 0)) < 0.5, H = GRID / 2;
    const seg = (a0, a1, t, h, kind, door) => { const o = al ? { x0: x + a0, x1: x + a1, z0: z - t, z1: z + t } : { x0: x - t, x1: x + t, z0: z + a0, z1: z + a1 }; o.h = h; o.kind = kind; if (door) o.door = true; return o; };
    switch ((BUILDS[type] && BUILDS[type].shape) || type) {
      case 'wall': case 'window': return [seg(-H, H, WALL_T / 2, WALL_H, 'logwall')];
      case 'doorway': return [seg(-H, -0.55, WALL_T / 2, WALL_H, 'logwall'), seg(0.55, H, WALL_T / 2, WALL_H, 'logwall'), seg(-0.55, 0.55, 0.08, 2.1, 'logwall', true)];
      case 'fence': return [seg(-H, H, 0.1, 1.05, 'fence')];
      case 'bigpal': case 'bgate': { const L = shp === 'bigpal' ? [seg(-H, H, 0.22, 3.6, 'bigpal')] : [seg(-H, -0.95, 0.22, 3.6, 'bigpal'), seg(0.95, H, 0.22, 3.6, 'bigpal'), seg(-0.95, 0.95, 0.12, 3.4, 'bigpal', true)]; if (ext && ext.ins) for (const b of L) b.inN = [+(ext.ins * Math.sin(rot)).toFixed(3), +(ext.ins * Math.cos(rot)).toFixed(3)]; return L; }
      case 'gate': return [seg(-H, -0.7, 0.1, 1.05, 'fence'), seg(0.7, H, 0.1, 1.05, 'fence'), seg(-0.7, 0.7, 0.08, 1.05, 'fence', true)];
      case 'plot': return [];
      case 'floor': return [{ x0: x - H, x1: x + H, z0: z - H, z1: z + H, h: 0.22, kind: 'floor' }];
      case 'roof': return [{ x0: x - 1.31, x1: x + 1.31, z0: z - 1.31, z1: z + 1.31, h: 0.3, kind: 'roof', lift: WALL_H, high: true }];
      case 'guard_post': return [{ x0: x - 1.1, x1: x + 1.1, z0: z - 1.1, z1: z + 1.1, h: 4.8, kind: 'post' }];
      case 'claim_tower': case 'lookout': return towerBoxes(type, x, z, rot);
      case 'bed': return [al ? { x0: x - 0.5, x1: x + 0.5, z0: z - 1.05, z1: z + 1.05, h: 0.5, kind: 'bed' } : { x0: x - 1.05, x1: x + 1.05, z0: z - 0.5, z1: z + 0.5, h: 0.5, kind: 'bed' }];
    }
    return [];
  }
  /* wildlife */
  const SPECIES = {
    chicken: { name: 'Chicken', hp: 12, r: 0.2, h: 0.5, walk: 0.9, run: 4.2, flee: 6, tame: { food: ['berries'], n: 2 }, carcass: 'carcass_chicken', butcher: [['plucked_chicken', 1], ['feather', 4]], wild: 60, herd: 3 },
    rabbit: { name: 'Rabbit', hp: 8, r: 0.18, h: 0.35, walk: 1.1, run: 6.5, flee: 9, tame: { food: ['carrot'], n: 2 }, carcass: 'carcass_rabbit', butcher: [['skinned_rabbit', 1], ['rabbit_pelt', 1]], wild: 150, herd: 1 },
    deer: { name: 'Deer', hp: 55, r: 0.42, h: 1.45, walk: 1.4, run: 7.8, flee: 14, tame: { food: ['berries', 'carrot'], n: 4 }, carcass: 'carcass_deer', butcher: [['venison', 4], ['deer_hide', 2]], wild: 110, herd: 3 },
    lion: { name: 'Mountain Lion', hp: 90, r: 0.42, h: 1.0, walk: 1.6, run: 7.2, flee: 0, predator: true, dmg: [7, 12], tame: { food: ['venison', 'skinned_rabbit', 'plucked_chicken', 'horse_meat', 'lion_meat'], n: 2 }, carcass: 'carcass_lion', butcher: [['lion_meat', 2], ['lion_pelt', 1]], wild: 30, herd: 1 },
    horse: { name: 'Horse', hp: 140, r: 0.5, h: 1.75, walk: 1.5, run: 7.5, flee: 10, ride: true, tame: { food: ['carrot', 'onion'], n: 3 }, carcass: 'carcass_horse', butcher: [['horse_meat', 5], ['horse_hide', 2]], wild: 50, herd: 3 }
  };
  /* wild beasts by biome: where they live (biomes), how far from town they start (minTier), and how they treat you */
  Object.assign(SPECIES, {
    fox: { name: 'Fox', hp: 22, r: 0.2, h: 0.45, walk: 1.2, run: 7.2, flee: 10, carcass: 'carcass_fox', butcher: [['game_meat', 1], ['rabbit_pelt', 2]], wild: 50, herd: 1, biomes: ['meadow', 'plains', 'forest'] },
    goat: { name: 'Mountain Goat', hp: 45, r: 0.3, h: 0.9, walk: 1.2, run: 6.8, flee: 11, carcass: 'carcass_goat', butcher: [['game_meat', 2], ['deer_hide', 1]], wild: 60, herd: 3, biomes: ['snow', 'taiga', 'badlands'] },
    elk: { name: 'Elk', hp: 120, r: 0.55, h: 2.0, walk: 1.5, run: 7.6, flee: 15, carcass: 'carcass_elk', butcher: [['game_meat', 5], ['deer_hide', 3]], wild: 45, herd: 3, biomes: ['taiga', 'snow', 'forest'] },
    boar: { name: 'Wild Boar', hp: 80, r: 0.38, h: 0.85, walk: 1.3, run: 6.6, flee: 0, predator: true, aggroR: 2.5, dmg: [8, 14], carcass: 'carcass_boar', butcher: [['game_meat', 3], ['deer_hide', 1]], wild: 60, herd: 2, biomes: ['forest', 'swamp', 'plains', 'meadow'] },
    wolf: { name: 'Grey Wolf', tame: { food: ['game_meat', 'venison', 'lion_meat'], n: 3 }, hp: 70, r: 0.35, h: 0.85, walk: 1.6, run: 7.8, flee: 0, predator: true, aggroR: 8, dmg: [7, 11], carcass: 'carcass_wolf', butcher: [['game_meat', 2], ['wolf_pelt', 1]], wild: 50, herd: 3, biomes: ['forest', 'taiga', 'plains'], minTier: 2 },
    snow_wolf: { name: 'Rime Wolf', hp: 110, r: 0.4, h: 0.95, walk: 1.7, run: 8.2, flee: 0, predator: true, aggroR: 10, dmg: [11, 16], carcass: 'carcass_snow_wolf', butcher: [['game_meat', 2], ['wolf_pelt', 2]], wild: 30, herd: 3, biomes: ['snow'], minTier: 3 },
    bear: { name: 'Brown Bear', hp: 260, r: 0.62, h: 1.4, walk: 1.4, run: 6.8, flee: 0, predator: true, aggroR: 7, dmg: [16, 26], carcass: 'carcass_bear', butcher: [['game_meat', 6], ['bear_pelt', 1]], wild: 25, herd: 1, biomes: ['forest', 'taiga'], minTier: 2 },
    lurker: { name: 'Bog Lurker', hp: 160, r: 0.5, h: 0.6, walk: 1.0, run: 6.0, flee: 0, predator: true, aggroR: 6, dmg: [14, 22], carcass: 'carcass_lurker', butcher: [['game_meat', 3], ['lurker_hide', 1]], wild: 30, herd: 1, biomes: ['swamp'], minTier: 2 },
    ash_hound: { name: 'Ash Hound', hp: 150, r: 0.4, h: 0.95, walk: 1.8, run: 8.6, flee: 0, predator: true, aggroR: 14, dmg: [14, 20], burn: 3, carcass: 'carcass_ash_hound', butcher: [['game_meat', 2], ['wolf_pelt', 1], ['charcoal', 2]], wild: 30, herd: 3, biomes: ['ash'], minTier: 4 }
  });
  SPECIES.lion.biomes = ['badlands', 'taiga', 'plains']; SPECIES.lion.minTier = 2; SPECIES.lion.aggroR = 7;
  SPECIES.deer.biomes = ['meadow', 'plains', 'forest']; SPECIES.horse.biomes = ['meadow', 'plains']; SPECIES.chicken.biomes = ['meadow', 'plains']; SPECIES.rabbit.biomes = ['meadow', 'plains', 'forest', 'taiga'];
  for (const k of ['fox', 'goat', 'elk', 'boar', 'wolf', 'snow_wolf', 'bear', 'lurker', 'ash_hound']) ITEMS0['carcass_' + k] = { name: SPECIES[k].name + ' Carcass', stack: 1, kind: 'res', heavy: true };
  Object.assign(ITEMS0, { game_meat: { name: 'Raw Game Meat', stack: 10, kind: 'food', food: 4, cook: 'game_steak', cookT: 16 }, game_steak: { name: 'Game Steak', stack: 10, kind: 'food', food: 24 },
    wolf_pelt: { name: 'Wolf Pelt', stack: 5, kind: 'res' }, bear_pelt: { name: 'Bear Pelt', stack: 5, kind: 'res' }, lurker_hide: { name: 'Lurker Hide', stack: 5, kind: 'res' } });
  /* bosses guard camps around the map */
  Object.assign(SPECIES, {
    minotaur: { name: 'Minotaur', boss: true, hp: 650, r: 0.75, h: 2.7, walk: 1.6, run: 5.6, dmg: [22, 32], reach: 2.2, drop: 'minotaur_horn' },
    treant: { name: 'The Elder Treant', boss: true, hp: 1500, r: 1.15, h: 5.2, walk: 1.2, run: 3.4, dmg: [34, 48], reach: 3.2, drop: 'heartwood' },
    king_crab: { name: 'The King Crab', boss: true, hp: 1800, r: 1.7, h: 2.2, walk: 1.4, run: 4.2, dmg: [32, 46], reach: 2.8, drop: 'king_claw', shellFront: 0.35 },
    crab: { name: 'Giant Crab', hp: 70, r: 0.5, h: 0.7, walk: 1.6, run: 5.2, flee: 0, fae: true, isle: 'crab', aggroR: 9, dmg: [8, 13], reach: 1.0, wild: 0 },
    shellback: { name: 'Shellback Crab', hp: 230, r: 0.85, h: 1.1, walk: 1.2, run: 3.4, flee: 0, fae: true, isle: 'crab', aggroR: 10, dmg: [16, 24], reach: 1.5, shellFront: 0.15, wild: 0 },
    sporeling: { name: 'Sporeling', hp: 75, r: 0.4, h: 1.2, walk: 1.0, run: 3.6, flee: 0, fae: true, aggroR: 10, dmg: [7, 11], reach: 1.0, spores: { r: 3.4, cd: 9, t: 4, slow: 0.55 }, wild: 0 },
    giant_toad: { name: 'Giant Toad', hp: 280, r: 0.95, h: 1.5, walk: 1.3, run: 5.2, flee: 0, fae: true, aggroR: 11, dmg: [10, 16], reach: 1.8, swallow: { t: 2.6, dps: 7 }, wild: 0 },
    wisp: { name: 'Mana Wisp', hp: 50, r: 0.3, h: 0.6, walk: 1.8, run: 5.0, flee: 0, fae: true, fly: 1.6, aggroR: 12, drain: { r: 7, mana: 9, hp: 2 }, wild: 0 },
    giant: { name: 'Hill Giant', boss: true, hp: 950, r: 1.0, h: 4.4, walk: 1.5, run: 4.2, dmg: [30, 42], reach: 3.0, drop: 'giant_tooth' },
    eye: { name: 'The Watching Eye', boss: true, hp: 520, r: 0.9, h: 3.4, walk: 1.4, run: 3.6, dmg: [0, 0], reach: 0, fly: true, drop: 'eye_lens' },
    centaur: { name: 'Centaur Warlord', boss: true, hp: 720, r: 0.65, h: 2.6, walk: 2.0, run: 8.4, dmg: [24, 34], reach: 2.2, drop: 'centaur_hoof' }
  });
  /* camps: weaker guards leashed around a chest, and the boss that holds its key */
  const CAMPS = {
    crab: { name: 'The Tide Cave', boss: 'king_crab', mobs: ['crab', 'crab', 'crab', 'shellback'], drop: 'king_claw', only: true, sea: true },
    fae: { name: 'The Fae Grove', boss: 'treant', mobs: ['sporeling', 'sporeling', 'sporeling', 'giant_toad', 'wisp', 'wisp'], drop: 'heartwood', only: true, sea: true },
    pirate: { name: 'Pirate Fortress', boss: 'pirate_captain', mobs: ['pirate', 'pirate', 'pirate', 'pirate_gunner'], drop: 'tricorne', only: true, sea: true },
    knight: { name: 'Black Knight\'s camp', boss: 'black_knight', mobs: ['bandit', 'bandit', 'bandit', 'archer'], drop: 'knight_sigil', near: true },
    minotaur: { name: 'Minotaur\'s lair', boss: 'minotaur', mobs: ['bandit', 'bandit', 'bandit', 'bandit'] },
    giant: { name: 'Giant\'s hill', boss: 'giant', mobs: ['bandit', 'archer', 'archer'] },
    eye: { name: 'Shrine of the Eye', boss: 'eye', mobs: ['mage', 'mage', 'mage'] },
    centaur: { name: 'Centaur war camp', boss: 'centaur', mobs: ['archer', 'archer', 'archer', 'bandit'] }
  };
  /* each boss's moves: rings on the ground that fill in before they hit, and volleys of projectiles */
  const BOSS_MOVES = {
    black_knight: [{ k: 'slam', r: 3.4, t: 1.4, dmg: 26, cd: 9 }],
    king_crab: [{ k: 'slam', r: 4.6, t: 1.3, dmg: 36, cd: 8 }, { k: 'rings', n: 4, r: 2.6, t: 1.6, dmg: 28, cd: 11 }, { k: 'summon', kind: 'crab', n: 3, t: 1.0, cd: 18 }, { k: 'charge', t: 0.7, speed: 11, dur: 1.0, dmg: 30, cd: 13 }],
    treant: [{ k: 'rings', n: 5, r: 2.4, t: 1.6, dmg: 30, cd: 9 }, { k: 'slam', r: 4.4, t: 1.4, dmg: 34, cd: 10 }, { k: 'summon', kind: 'sporeling', n: 3, t: 1.2, cd: 20 }],
    pirate_captain: [{ k: 'volley', proj: 'ball', n: 2, speed: 45, dmg: 28, spread: 0.07, cd: 6 }, { k: 'slam', r: 3.2, t: 1.1, dmg: 24, cd: 8 }, { k: 'summon', kind: 'pirate', n: 2, t: 1.0, cd: 22 }],
    warden: [{ k: 'slam', r: 3.8, t: 1.3, dmg: 24, cd: 8 }, { k: 'charge', t: 0.65, speed: 13, dur: 1.0, dmg: 24, cd: 11 }, { k: 'rings', n: 4, r: 2.4, t: 1.6, dmg: 26, cd: 13 }],
    warden1: [{ k: 'slam', r: 3.8, t: 1.3, dmg: 22, cd: 8 }, { k: 'charge', t: 0.65, speed: 13, dur: 1.0, dmg: 22, cd: 11 }, { k: 'summon', kind: 'zombie', n: 3, t: 1.2, cd: 22 }],
    warden2: [{ k: 'phase', t: 0.4, dur: 2.6, cd: 12 }, { k: 'blink', t: 0.35, cd: 8 }, { k: 'wail', r: 7, t: 0.8, cd: 14 }, { k: 'slam', r: 3.4, t: 1.2, dmg: 22, cd: 9 }],
    warden3: [{ k: 'volley', proj: 'spark', n: 5, speed: 17, dmg: 16, spread: 0.16, cd: 5 }, { k: 'blink', t: 0.35, cd: 7 }, { k: 'rings', n: 4, r: 2.2, t: 1.5, dmg: 26, cd: 10, zap: 1 }, { k: 'slam', r: 3.4, t: 1.2, dmg: 24, cd: 10 }],
    warden4: [{ k: 'drain', r: 6.5, t: 1.1, dmg: 14, cd: 9 }, { k: 'charge', t: 0.6, speed: 14, dur: 1.0, dmg: 26, cd: 10 }, { k: 'slam', r: 3.6, t: 1.2, dmg: 26, cd: 9 }],
    warden5: [{ k: 'slam', r: 4.8, t: 1.5, dmg: 32, cd: 8, kd: 1 }, { k: 'charge', t: 0.7, speed: 12, dur: 1.1, dmg: 30, cd: 12 }, { k: 'rings', n: 5, r: 2.6, t: 1.7, dmg: 30, cd: 12 }],
    minotaur: [{ k: 'slam', r: 4.2, t: 1.3, dmg: 34, cd: 8 }, { k: 'charge', t: 0.7, speed: 12, dur: 1.1, dmg: 30, cd: 11 }],
    giant: [{ k: 'rings', n: 4, r: 2.6, t: 1.7, dmg: 38, cd: 9 }, { k: 'volley', proj: 'boulder', n: 3, speed: 15, dmg: 30, spread: 0.22, cd: 7 }, { k: 'slam', r: 5.0, t: 1.5, dmg: 30, cd: 12 }],
    eye: [{ k: 'volley', proj: 'spark', n: 5, speed: 17, dmg: 18, spread: 0.18, cd: 3.2 }, { k: 'rings', n: 5, r: 2.2, t: 1.5, dmg: 30, cd: 7.5, zap: 1 }],
    centaur: [{ k: 'charge', t: 0.6, speed: 15, dur: 1.0, dmg: 32, cd: 8 }, { k: 'slam', r: 3.6, t: 1.1, dmg: 28, cd: 7 }, { k: 'volley', proj: 'arrow', n: 5, speed: 34, dmg: 22, spread: 0.12, cd: 9 }]
  };
  /* boss camps all over the map: the weaker kinds near the starter town, the worst ones far away */
  const CAMP_BAND = { knight: [0.06, 0.3, 3], centaur: [0.22, 0.6, 3], minotaur: [0.4, 0.78, 3], giant: [0.5, 0.9, 3], eye: [0.6, 1, 3] };
  /* each camp sits in the middle of a hex of its own (that hex has no watchtower and can't be built on), on dry ground well back from any water, and camps keep their distance */
  /* the pirate fortress on its island: a square stone fort with a gun tower at each corner, a gate toward the mainland,
     a vault at the back for the treasure, and a pier down to deep water with the pirates' ship moored alongside */
  const CRAB = {};
  function crabIsle(seed) {
    if (CRAB[seed] !== undefined) return CRAB[seed]; const I = genIsles(seed).find(i => i.kind === 'crab'); if (!I) return (CRAB[seed] = null);
    const R = rng((seed ^ 0xc4ab) >>> 0), h = (x, z) => isleH(I, x, z, seed), cave = [I.x, I.z], boulders = [], pools = [], bones = [];
    // the cave: a horseshoe of great rocks, open toward the sea on the side the island slopes down to
    let open = 0, lo = 1e9; for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, v = h(I.x + Math.cos(a) * I.r * 0.8, I.z + Math.sin(a) * I.r * 0.8); if (v < lo) { lo = v; open = a; } }
    for (let k = 0; k < 15; k++) { const a = open + 0.55 + k / 14 * (6.283 - 1.1), r = 7 + R() * 0.8, x = I.x + Math.cos(a) * r, z = I.z + Math.sin(a) * r; boulders.push([+x.toFixed(2), +z.toFixed(2), +(2.2 + R() * 1.2).toFixed(2), +(R() * 6.28).toFixed(2)]); }
    const roof = [+(I.x - Math.cos(open) * 1.5).toFixed(2), +(I.z - Math.sin(open) * 1.5).toFixed(2)];
    for (let k = 0; k < 200 && pools.length < 10; k++) { const a = R() * 6.283, d = I.r * (0.55 + R() * 0.4), x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d; if (h(x, z) < WL + 0.15 || h(x, z) > WL + 1.6 || pools.some(q => Math.hypot(q[0] - x, q[1] - z) < 6)) continue; pools.push([+x.toFixed(2), +z.toFixed(2), +(1 + R() * 1.5).toFixed(2)]); }
    for (let k = 0; k < 200 && bones.length < 6; k++) { const a = R() * 6.283, d = I.r * (0.3 + R() * 0.6), x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d; if (h(x, z) < WL + 0.3 || Math.hypot(x - I.x, z - I.z) < 11) continue; bones.push([+x.toFixed(2), +z.toFixed(2), +(R() * 6.28).toFixed(2), +(0.8 + R() * 0.6).toFixed(2)]); }
    const boxes = boulders.map(([x, z, s]) => ({ x0: x - s * 0.55, x1: x + s * 0.55, z0: z - s * 0.55, z1: z + s * 0.55, h: s * 2, y0: h(x, z) - 0.5, kind: 'rock' }));
    return (CRAB[seed] = { x: I.x, z: I.z, r: I.r, isle: I.id, cave, open, roof, boulders, pools, bones, boxes });
  }
  const FAE = {};
  function faeIsle(seed) {
    if (FAE[seed] !== undefined) return FAE[seed]; const I = genIsles(seed).find(i => i.kind === 'fae'); if (!I) return (FAE[seed] = null);
    const R = rng((seed ^ 0xfae1) >>> 0), shrooms = [], crystals = [], plants = [], land = (x, z, m) => isleH(I, x, z, seed) > WL + (m || 0.6), grove = [I.x, I.z];
    for (let k = 0; k < 400 && shrooms.length < 26; k++) { const a = R() * 6.283, d = Math.sqrt(R()) * I.r * 0.95, x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d; if (!land(x, z, 0.8) || Math.hypot(x - grove[0], z - grove[1]) < 12 || shrooms.some(q => Math.hypot(q[0] - x, q[1] - z) < 6)) continue; shrooms.push([+x.toFixed(2), +z.toFixed(2), +(3 + R() * 5).toFixed(2), +(0.25 + R() * 0.25).toFixed(2), Math.floor(R() * 3)]); }
    for (let k = 0; k < 300 && crystals.length < 18; k++) { const a = R() * 6.283, d = Math.sqrt(R()) * I.r, x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d; if (!land(x, z, 0.5) || Math.hypot(x - grove[0], z - grove[1]) < 9 || shrooms.some(q => Math.hypot(q[0] - x, q[1] - z) < 3) || crystals.some(q => Math.hypot(q[0] - x, q[1] - z) < 5)) continue; crystals.push([+x.toFixed(2), +z.toFixed(2), +(0.7 + R() * 1.4).toFixed(2), +(R() * 6.28).toFixed(2)]); }
    for (let k = 0; k < 300 && plants.length < 40; k++) { const a = R() * 6.283, d = Math.sqrt(R()) * I.r, x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d; if (!land(x, z, 0.4) || shrooms.some(q => Math.hypot(q[0] - x, q[1] - z) < 1.5)) continue; plants.push({ type: R() < 0.45 ? 'moonbloom' : 'glowcap', x: +x.toFixed(2), z: +z.toFixed(2) }); }
    const stones = []; for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283; stones.push([+(grove[0] + Math.cos(a) * 8).toFixed(2), +(grove[1] + Math.sin(a) * 8).toFixed(2), +(a + Math.PI / 2).toFixed(2)]); }
    const boxes = shrooms.map(([x, z, , r]) => ({ x0: x - r - 0.1, x1: x + r + 0.1, z0: z - r - 0.1, z1: z + r + 0.1, h: 10, y0: isleH(I, x, z, seed) - 0.5, kind: 'stem' })).concat(stones.map(([x, z]) => ({ x0: x - 0.45, x1: x + 0.45, z0: z - 0.45, z1: z + 0.45, h: 3.2, y0: isleH(I, x, z, seed) - 0.4, kind: 'stone' })));
    return (FAE[seed] = { x: I.x, z: I.z, r: I.r, isle: I.id, grove, shrooms, crystals, plants, stones, boxes });
  }
  const PF = {};
  function pirateFort(seed) {
    if (PF[seed] !== undefined) return PF[seed]; const I = genIsles(seed).find(i => i.kind === 'pirate'); if (!I) return (PF[seed] = null);
    const x = I.x, z = I.z, g = isleH(I, x, z, seed), H = 14, T = 1.0, WH = 4.2, boxes = [], B = (x0, z0, x1, z1, h, kind, y0 = g - 0.6) => { const b = { x0: x + Math.min(x0, x1), z0: z + Math.min(z0, z1), x1: x + Math.max(x0, x1), z1: z + Math.max(z0, z1), h: h + 0.6, y0, kind }; boxes.push(b); return b; };
    B(-H, H - T / 2, H, H + T / 2, WH, 'wall'); B(-H - T / 2, -H, -H + T / 2, H, WH, 'wall'); B(H - T / 2, -H, H + T / 2, H, WH, 'wall');   // south, west and east walls
    B(-H, -H - T / 2, -2.6, -H + T / 2, WH, 'wall'); B(2.6, -H - T / 2, H, -H + T / 2, WH, 'wall');   // the north wall with its gate
    const towers = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { B(sx * H - 1.8, sz * H - 1.8, sx * H + 1.8, sz * H + 1.8, 6.4, 'tower'); towers.push([x + sx * H, z + sz * H, g + 6.4]); }
    // the vault: stone walls round the treasure, a doorway toward the yard
    const vx = 0, vz = 8.5, vw = 3.6, vd = 2.6; B(vx - vw, vz + vd - 0.3, vx + vw, vz + vd + 0.3, 3.2, 'wall'); B(vx - vw - 0.3, vz - vd, vx - vw + 0.3, vz + vd, 3.2, 'wall'); B(vx + vw - 0.3, vz - vd, vx + vw + 0.3, vz + vd, 3.2, 'wall');
    B(vx - vw, vz - vd - 0.3, vx - 0.9, vz - vd + 0.3, 3.2, 'wall'); B(vx + 0.9, vz - vd - 0.3, vx + vw, vz - vd + 0.3, 3.2, 'wall'); { const e = B(vx - vw - 0.3, vz - vd - 0.3, vx + vw + 0.3, vz + vd + 0.3, 0.5, 'eave', g + 3.2); e.high = true; }
    // the pier: from the beach north of the gate out to water deep enough for a ship
    let sz0 = -H - 2; while (sz0 > -I.r * 2 && isleH(I, x, z + sz0, seed) > WL + 0.2) sz0 -= 0.5; let sz1 = sz0; while (sz1 > -I.r * 2 - 40 && WL - Math.max(seabed(x, z + sz1, seed), isleH(I, x, z + sz1, seed)) < 2.6) sz1 -= 0.5; sz1 -= 2;
    const top = WL + 0.62; B(-1.3, sz1, 1.3, sz0 + 1.5, top - (WL - 2.5), 'floor', WL - 2.5).h = top - (WL - 2.5);
    const ship = { x: x + 4.6, z: z + sz1 + 7.5 }; boxes.push({ x0: ship.x - 2.3, x1: ship.x + 2.3, z0: ship.z - 7.6, z1: ship.z + 7.6, y0: WL - 2, h: 6, kind: 'hull' });
    return (PF[seed] = { x, z, g, H, WH, isle: I.id, boxes, towers, vault: [x + vx, z + vz, vw, vd], chest: [x + vx, z + vz + 0.6], pier: [x, z + sz0 + 1.5, z + sz1], ship, gate: [x, z - H] });
  }
  function genPOIs(seed) {
    if (CITY_MODE) { return []; }
    const R = rng(seed + 991), out = [], cells = [], types = ['knight', 'minotaur', 'giant', 'eye', 'centaur'];
    for (let r = -14; r <= 14; r++) for (let q = -16; q <= 16; q++) { const c = hexCenter(q, r), key = hexKey(q, r); if (Math.abs(c.x) > HALF - 30 || Math.abs(c.z) > HALF - 30 || hexKeyAt(TC.x, TC.z) === key || FORTS.some(f => hexKeyAt(f.x, f.z) === key)) continue; cells.push({ key, x: c.x, z: c.z }); }
    for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = cells[i]; cells[i] = cells[j]; cells[j] = t; }
    const dryAround = (x, z) => { for (let dx = -14; dx <= 14; dx += 3.5) for (let dz = -14; dz <= 14; dz += 3.5) { if (dx * dx + dz * dz > 196) continue; if (slopeAt(x + dx, z + dz) > 0.5 || waterDepth(x + dx, z + dz) > -0.3) return false; }
      for (const rr of [20, 28]) for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; if (waterDepth(x + Math.cos(a) * rr, z + Math.sin(a) * rr) > -0.2) return false; } return true; };
    for (const type of types) { const [d0, d1, n] = CAMP_BAND[type]; let made = 0;
      for (const c of cells) { if (made >= n) break; const dg = danger(c.x, c.z); if (dg < d0 || dg > d1 || settlementAt(c.x, c.z, 60)) continue;
        if (out.some(p => p.key === c.key || Math.hypot(p.x - c.x, p.z - c.z) < (p.type === type ? (type === 'knight' ? 200 : 160) : 110))) continue; if (!dryAround(c.x, c.z)) continue;
        out.push({ id: out.length + 1, type, key: c.key, x: +c.x.toFixed(1), z: +c.z.toFixed(1), tier: tierAt(c.x, c.z) }); made++; } }
    { const F = pirateFort(seed); if (F) out.push({ id: out.length + 1, type: 'pirate', key: hexKeyAt(F.x, F.z), x: F.x, z: F.z, tier: Math.max(4, tierAt(F.x, F.z)), chest: F.chest }); }
    { const F = faeIsle(seed); if (F) out.push({ id: out.length + 1, type: 'fae', key: hexKeyAt(F.grove[0], F.grove[1]), x: F.grove[0], z: F.grove[1], tier: Math.max(4, tierAt(F.x, F.z)) }); }
    { const F = crabIsle(seed); if (F) out.push({ id: out.length + 1, type: 'crab', key: hexKeyAt(F.cave[0], F.cave[1]), x: F.cave[0], z: F.cave[1], tier: Math.max(4, tierAt(F.x, F.z)) }); }
    // the western lands get their own lairs, picked with their own dice after everything else so the old ones never move
    { const R2 = rng(seed + 7919), wc = []; for (let r = -14; r <= 14; r++) for (let q = -33; q <= 0; q++) { const c = hexCenter(q, r); if (c.x >= -(HALF - 30) || c.x < XMIN + 30 || Math.abs(c.z) > HALF - 30) continue; wc.push({ key: hexKey(q, r), x: c.x, z: c.z }); }
      for (let i = wc.length - 1; i > 0; i--) { const j = Math.floor(R2() * (i + 1)); const t = wc[i]; wc[i] = wc[j]; wc[j] = t; }
      for (const type of types) { const [d0, d1] = CAMP_BAND[type]; let made = 0;
        for (const c of wc) { if (made >= 3) break; const dg = danger(c.x, c.z); if (dg < d0 || dg > Math.max(d1, type === 'eye' || type === 'giant' ? 1.01 : d1) || settlementAt(c.x, c.z, 70) || out.some(p => p.key === c.key || Math.hypot(p.x - c.x, p.z - c.z) < (p.type === type ? 160 : 110))) continue; if (!dryAround(c.x, c.z)) continue;
          out.push({ id: out.length + 1, type, key: c.key, x: +c.x.toFixed(1), z: +c.z.toFixed(1), tier: tierAt(c.x, c.z), west: 1 }); made++; } } }
    // and the two southern landmasses: lairs of every kind, about as thick on the ground as in the north
    { const R3 = rng(seed + 15013), T = TERR; for (const M of (T && T.masses) || []) { const mc = []; for (let r = 9; r <= 23; r++) for (let q = -40; q <= 16; q++) { const c = hexCenter(q, r); if (c.z < HALF + 60 || c.x < M.x0 || c.x > M.x1 || c.z < M.z0 || c.z > M.z1 || !inWorld(c.x, c.z, 40) || massQ(M, c.x, c.z) > 0.8) continue; mc.push({ key: hexKey(q, r), x: c.x, z: c.z }); }
        for (let i = mc.length - 1; i > 0; i--) { const j = Math.floor(R3() * (i + 1)); const t = mc[i]; mc[i] = mc[j]; mc[j] = t; }
        const want = M.west ? 7 : 3, order = ['giant', 'eye', 'minotaur', 'centaur', 'knight', 'eye', 'giant']; let made = 0;
        for (const c of mc) { if (made >= want) break; const type = order[made % order.length]; if (settlementAt(c.x, c.z, 70) || out.some(p => p.key === c.key || Math.hypot(p.x - c.x, p.z - c.z) < 120) || !dryAround(c.x, c.z)) continue;
          out.push({ id: out.length + 1, type, key: c.key, x: +c.x.toFixed(1), z: +c.z.toFixed(1), tier: Math.max(3, tierAt(c.x, c.z)), south: 1 }); made++; } } }
    return out;
  }
  const HORSE = { walk: 3.3, gallop: 8.6, back: -1.2, turn: 2.9, acc: 5, dec: 7, saddle: 1.12 };
  /* boats: how they handle. draft = how deep the hull sits (they can't go where the water is shallower); seats are spots aboard, the first one steers */
  const BOATS = {
    rowboat: { name: 'Rowboat', hp: 160, r: 0.75, len: 3.2, beam: 1.2, draft: 0.32, walk: 2.1, run: 3.5, back: -0.9, turn: 1.7, acc: 1.5, dec: 1.2, seats: [[0, -0.45], [0, 0.6]] },
    galleon: { name: 'Galleon', hp: 2200, r: 3.4, len: 24, beam: 7.2, draft: 1.6, walk: 3.4, run: 8.8, back: -0.6, turn: 0.36, acc: 0.36, dec: 0.28, seats: [[0, -8.9]], deck: true, sails: true },
    sailboat: { name: 'Sailboat', hp: 800, r: 2.1, len: 13, beam: 4.4, draft: 0.95, walk: 3.2, run: 7.4, back: -0.7, turn: 0.62, acc: 0.6, dec: 0.42, seats: [[0, -5.5]], deck: true, sails: true }
  };
  /* the open sea: driftwood, barrels and creatures drift up out of sight around anyone out on the water; the farther south, the more dangerous.
     minD is the least depth a creature swims in, swimD how deep it cruises, len its length in metres */
  Object.assign(SPECIES, {
    shark: { name: 'Shark', hp: 130, r: 0.55, h: 1.0, walk: 0, run: 0, flee: 0, sea: true, len: 3.2, minD: 1.4, swimD: 0.5, cruise: 2.4, burst: 7.5, turn: 2.6, acc: 1.6, aggro: 30, dmg: [14, 22], boatDmg: [10, 18], wild: 0 },
    whale: { name: 'Whale', hp: 1100, r: 2.4, h: 2.6, walk: 0, run: 0, flee: 0, sea: true, len: 14, minD: 4.5, swimD: 0.95, cruise: 1.6, burst: 4.5, turn: 0.45, acc: 0.5, aggro: 0, dmg: [20, 30], boatDmg: [55, 75], wild: 0 },
    leviathan: { name: 'The Leviathan', hp: 3200, r: 1.9, h: 3.0, walk: 0, run: 0, flee: 0, sea: true, boss: true, len: 26, minD: 4, swimD: 3.2, cruise: 3.2, burst: 9, turn: 1.1, acc: 1.0, aggro: 55, dmg: [30, 45], boatDmg: [70, 110], wild: 0 }
  });
  Object.assign(ITEMS0, {
    driftwood: { name: 'Driftwood', stack: 20, kind: 'res', float: 1 },
    shark_meat: { name: 'Raw Shark', stack: 10, kind: 'food', food: 4, cook: 'shark_steak', cookT: 18, float: 1 }, shark_steak: { name: 'Shark Steak', stack: 10, kind: 'food', food: 24, buff: { hp: 0.4, t: 180 } },
    whale_meat: { name: 'Raw Whale Meat', stack: 10, kind: 'food', food: 5, cook: 'whale_steak', cookT: 22, float: 1 }, whale_steak: { name: 'Whale Steak', stack: 10, kind: 'food', food: 30, buff: { hp: 0.5, sta: 0.1, t: 240 } }
  });
  RECIPES.push({ id: 'driftwood_planks', name: 'Planks from Driftwood', icon: 'plank', needs: { driftwood: 2 }, outs: [['plank', 2]], desc: 'Split sea-bleached driftwood into planks.' });
  /* what floats in a barrel, by how far out it drifted (0 near the coast, 1 at the far south edge) */
  const SEA_BARREL = t => ({ coins: { silver_coin: [3, 10 + Math.round(t * 20), 1], gold_coin: [1, 2 + Math.round(t * 6), 0.25 + t * 0.6] }, always: [['essence_i' + Math.min(5, 1 + Math.floor(t * 5)), 1, 1, 0.08 + t * 0.2]], rolls: [2, 3 + Math.round(t * 2)],
    pool: [['plank', 2, 5, 3], ['fiber', 3, 6, 3], ['driftwood', 2, 4, 2], ['iron_ore', 1, 3 + Math.round(t * 3), 2], ['copper_ore', 1, 3, 1.5], ['tin_ore', 1, 3, 1.5], ['coal', 1, 3, 1.5], ['carrot_seed', 1, 3, 1], ['wheat_seed', 1, 3, 1], ['onion_seed', 1, 2, 0.8], ['feather', 2, 5, 1], ['arrow_feather', 2, 6, 1], ['arrow_iron', 1, 4, 0.3 + t], ['iron_bar', 1, 1, 0.15 + t * 0.4], ['bandage', 1, 1, 0.15], ['bread', 1, 1, 0.2]] });
  const SEA_REMAINS = { shark: { always: [['shark_meat', 2, 4, 1]], coins: {} }, whale: { always: [['whale_meat', 6, 10, 1]], coins: {} }, leviathan: { always: [['whale_meat', 4, 8, 1], ['essence_i5', 2, 3, 1], ['essence_i4', 1, 3, 1]], coins: { gold_coin: [40, 90, 1] } } };
  /* waves (looks only: the server keeps the sea flat). Four swells rolling in from the south-south-west; how big they are depends on how deep
     and how open the water is: ripples on rivers and ponds, a gentle swell off the coast, heavy seas in the far south. The water shader uses the same numbers */
  const WAVES = { base: 0.34, list: [[-0.25, -1, 24, 1], [0.35, -1, 14, 0.55], [-0.75, -1, 8.5, 0.3], [0.9, -1, 5.2, 0.16]].map(([dx, dz, L, a], i) => { const l = Math.hypot(dx, dz), k = 2 * Math.PI / L; return { dx: dx / l, dz: dz / l, k, w: Math.sqrt(9.8 * k) * 0.8, a, p: i * 1.7 }; }) };
  function waveSwell(x, z, depth) { const d = depth ?? waterDepth(x, z); if (d <= 0.05) return 0; const open = z > HALF - 10 ? 0.35 + 0.9 * Math.min(1, Math.max(0, (z - HALF) / SEA)) : 0.1; return open * sstep(0.4, 6, d); }
  function waveH(x, z, t, sw) { const A = WAVES.base * (WAVES.chop || 1) * (sw ?? waveSwell(x, z)); if (A <= 0) return 0; let h = 0; for (const W of WAVES.list) h += W.a * A * Math.sin(W.k * (W.dx * x + W.dz * z) - W.w * t + W.p); return h; }
  /* the galleon's decks, in the ship's own frame: x to the side, z toward the bow; heights are above the waterline */
  /* The galleon, in its own frame (x to the side, z to the bow, y from the waterline). L: half its length. A flight of stairs runs down from the main deck
     (top at stair.z1) to the lower deck (foot at stair.z0); you walk it, and you are on whichever deck is nearer. */
  const GALLEON = {
    L: 12, deck: [2.0, 0.08], helm: [0, -8.9], wheel: [0, -8.1], sideZ: -3.4,   // sideZ: where the boarding ladders hang, one each side
    stair: { x: 0, w: 0.6, z0: 1.2, z1: 4.6 }, hatch: [0, 2.9], ladder: [0, 1.2],
    masts: [[0, 7.2, 0.34], [0, -1.2, 0.38], [0, -6.6, 0.3]],
    beds: [[-2.5, -6.4, 0], [2.5, -6.4, Math.PI], [-2.5, -3.6, 0], [2.5, -3.6, Math.PI]],
    chests: [[-2.55, 5.4, Math.PI / 2], [2.55, 5.4, -Math.PI / 2], [0, -9.3, 0]], zu: [-11.4, 10.9], zl: [-9.9, 7.8]
  };
  /* the sailboat: a single-masted ship half the galleon's size, laid out the same way. An open deck with the helm aft, a flight of steps down amidships
     to a cabin under the deck with one bunk and one sea chest (real furniture: its own models, not part of the hull's) */
  const SLOOP = {
    L: 6.5, deck: [1.15, -0.6], helm: [0, -5.5], wheel: [0, -4.7], sideZ: -1.2,
    stair: { x: 0, w: 0.45, z0: -2.2, z1: -0.2 }, hatch: [0, -1.2], ladder: [0, -2.2],
    masts: [[0, 1.5, 0.2]], beds: [[-1.05, 2.3, 0]], chests: [[1.15, 2.2, -Math.PI / 2]], zu: [-6.1, 5.6], zl: [-4.6, 3.7], real: true
  };
  const SHIPS = { galleon: GALLEON, sailboat: SLOOP };
  function sloopHalf(z) { if (z > 6.5 || z < -6.5) return 0; if (z > 1) return 2.2 * Math.sqrt(Math.max(0, 1 - ((z - 1) / 5.5) ** 2)); if (z < -3) return 2.2 - 0.5 * (-3 - z) / 3.5; return 2.2; }
  function hullHalfOf(sp, z) { return sp === 'sailboat' ? sloopHalf(z) : hullHalf(z); }
  function hullHalf(z) { if (z > 12 || z < -12) return 0; if (z > 3) return 3.6 * Math.sqrt(Math.max(0, 1 - ((z - 3) / 9) ** 2)); if (z < -7.5) return 3.6 - 0.68 * (-7.5 - z) / 4.5; return 3.6; }
  /* on the stairs: the height of the tread under you (from the waterline), or null when you are not on them */
  function stairY(x, z, sp) { const G = SHIPS[sp] || GALLEON, st = G.stair; if (Math.abs(x - st.x) > st.w + 0.02 || z <= st.z0 || z >= st.z1) return null; return G.deck[1] + (G.deck[0] - G.deck[1]) * (z - st.z0) / (st.z1 - st.z0); }
  /* after a step aboard: walking the stairs carries you from one deck to the other */
  function deckStairs(sp, D) { if (!SHIPS[sp]) return; const st = SHIPS[sp].stair; if (Math.abs(D.lx - st.x) > st.w + 0.02 || D.lz <= st.z0 || D.lz >= st.z1) return; D.lvl = (D.lz - st.z0) / (st.z1 - st.z0) > 0.5 ? 0 : 1; }
  function deckFree(lvl, x, z, r, sp) {
    r = r || 0.3; const G = SHIPS[sp] || GALLEON, hullHalf = q => hullHalfOf(sp, q), st = G.stair, ax = Math.abs(x - st.x), big = Math.max(0, r - 0.3);
    if (lvl === 0) {
      if (z < G.zu[0] || z > G.zu[1] || Math.abs(x) > hullHalf(z) - 0.35 - r * 0.5) return false; for (const [mx, mz, mr] of G.masts) if (Math.hypot(x - mx, z - mz) < mr + r) return false; if (Math.hypot(x - G.wheel[0], z - G.wheel[1]) < 0.35 + r) return false;
      if (big) { if (ax < st.w + 0.5 + r && z > st.z0 - 0.5 - r && z < st.z1 + 0.9 + r) return false; }   // nothing gets built on or at the head of the stairs
      else { if (ax > st.w && ax < st.w + 0.42 && z > st.z0 - 0.4 && z < st.z1 - 0.25) return false; if (ax <= st.w + 0.42 && z > st.z0 - 0.45 && z <= st.z0) return false; }   // the rails round the stairwell: the way in is at the head of the stairs
      return true; }
    if (z < G.zl[0] || z > G.zl[1] || Math.abs(x) > hullHalf(z) - 0.55 - r * 0.5) return false;
    if (big) { if (ax < st.w + 0.5 + r && z > st.z0 - 0.9 - r && z < st.z1 + 0.5 + r) return false; }
    else { if (ax > st.w && ax < st.w + 0.42 && z > st.z0 + 0.3 && z < st.z1 + 0.4) return false; if (ax <= st.w + 0.42 && z >= st.z1 && z < st.z1 + 0.45) return false; }   // the sides of the stairs: the way up is at their foot
    for (const [bx, bz] of G.beds) if (Math.abs(x - bx) < 0.48 + r * 0.8 && Math.abs(z - bz) < 1.05 + r * 0.8) return false;
    for (const [cx, cz, cr] of G.chests) { const w = Math.abs(Math.sin(cr)) > 0.5 ? [0.32, 0.5] : [0.5, 0.32]; if (Math.abs(x - cx) < w[0] + r * 0.8 && Math.abs(z - cz) < w[1] + r * 0.8) return false; }
    return true;
  }
  for (const [k, B] of Object.entries(BOATS)) SPECIES[k] = { name: B.name, hp: B.hp, r: B.r, h: 0.9, walk: 0, run: 0, flee: 0, boat: true };
  /* one step at the helm. I = { steer: the heading you point at with the mouse (or null to hold course), sail: 0 furled / 1 half / 2 full,
     fw: 1 pulling the oars / -1 backing water, run: pulling hard }. Sails set the speed; a rowboat goes while you row. The rudder bites harder the faster you go. */
  const SAIL_NAMES = ['Sails furled', 'Half sail', 'Full sail'];
  function boatStep(s, I, dt, B) {
    let target = 0, da = 0; const steer = I && Number.isFinite(I.steer);
    if (steer) { da = angW(I.steer - s.yaw); const way = Math.abs(s.spd), tr = B.turn * Math.min(1, way / (0.3 * B.walk)) * (0.35 + 0.65 * Math.min(1, way / Math.max(1, B.walk) + 0.3)) * dt; s.yaw = angW(s.yaw + Math.max(-tr, Math.min(tr, da))); }   // no way on, no steering: a moored boat does not spin after the mouse
    const ease = Math.max(0.35, Math.cos(Math.min(Math.abs(da), 1.2)));   // a hard turn spills wind and way
    if (B.sails) { const lv = I ? I.sail | 0 : 0; target = lv >= 2 ? B.run : lv === 1 ? B.walk : 0; target *= ease; if (!lv && I && I.fw < 0) target = B.back; }
    else if (I && I.fw > 0) target = (I.run ? B.run : B.walk) * ease; else if (I && I.fw < 0) target = B.back;
    const a = (Math.abs(target) > Math.abs(s.spd) ? B.acc : B.dec) * dt; s.spd += Math.max(-a, Math.min(a, target - s.spd));
    return [Math.sin(s.yaw) * s.spd, Math.cos(s.yaw) * s.spd];
  }
  /* the wind over the sea: where it blows toward and how hard (0..1), the same for everyone at the same moment. It fills and swings the sails. */
  function wind(t) { const a = 0.9 + 1.3 * Math.sin(t / 97) + 0.6 * Math.sin(t / 41 + 1.3), k = 0.72 + 0.2 * Math.sin(t / 23 + 0.7) + 0.08 * Math.sin(t / 5.3); return { a, x: Math.sin(a), z: Math.cos(a), k }; }
  /* ---------- standing in boats ----------
     Every boat has a floor you can stand and walk on, in the boat's own frame (x to its side, z to its bow). */
  function boatHalf(sp, z) { if (SHIPS[sp]) return hullHalfOf(sp, z); const B = BOATS[sp], t = z / B.len + 0.5; if (t < 0 || t > 1) return 0; return B.beam / 2 * (1 - Math.pow(Math.max(0, t - 0.5) / 0.5, 1.7)) * (t < 0.1 ? 0.78 + t * 2.2 : 1); }
  function boatDeckY(sp, lvl, x, z) { if (SHIPS[sp] && x !== undefined) { const y = stairY(x, z, sp); if (y !== null) return y; } return SHIPS[sp] ? SHIPS[sp].deck[lvl || 0] : -0.18; }   // small boats: their floorboards, a little below the waterline
  /* extra = things built aboard: [x, z, radius, level] */
  function boatDeckFree(sp, lvl, x, z, r, extra) {
    r = r || 0.3;
    if (SHIPS[sp]) { if (!deckFree(lvl, x, z, r, sp)) return false; }
    else { const B = BOATS[sp]; if (lvl || !B) return false; if (z < -B.len / 2 + 0.3 || z > (B.fore || B.len / 2 - 0.55) || Math.abs(x) > boatHalf(sp, z) - 0.1 - r * 0.5) return false; if (B.mast && Math.hypot(x - B.mast[0], z - B.mast[1]) < B.mast[2] + r * 0.6) return false; }
    if (extra) for (const e of extra) if (e[3] === lvl && Math.hypot(x - e[0], z - e[1]) < e[2] + r * 0.7) return false;
    return true;
  }
  /* the nearest free standing spot aboard to a point in the boat's frame */
  function boatDeckSpot(sp, lvl, x, z, extra) {
    const B = BOATS[sp], L = B.len / 2; let tz = Math.max(-L + 0.5, Math.min(L - 0.8, z)), h = Math.max(0, boatHalf(sp, tz) - (SHIPS[sp] ? 0.75 : 0.3)), tx = Math.max(-h, Math.min(h, x));
    for (let k = 0; k < 40 && !boatDeckFree(sp, lvl, tx, tz, 0.3, extra); k++) { tz += tz > -0.5 ? -0.2 : 0.2; tx *= 0.8; }
    return boatDeckFree(sp, lvl, tx, tz, 0.3, extra) ? [tx, tz] : null;
  }
  // can a boat's hull sit here? (deep enough under its bow, middle and stern)
  function boatFits(B, x, z, yaw) { const fx = Math.sin(yaw), fz = Math.cos(yaw), L = B.len * 0.42; for (const k of [-L, 0, L]) if (waterDepth(x + fx * k, z + fz * k) < B.draft) return false; if (B.beam > 3) for (const k of [-L * 0.5, L * 0.3]) for (const sd of [-1, 1]) if (waterDepth(x + fx * k + fz * sd * B.beam * 0.42, z + fz * k - fx * sd * B.beam * 0.42) < B.draft * 0.6) return false; return inWorld(x, z, 3); }
  const angW = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  /* one riding step: state {yaw, spd}; mx,mz world-space input; returns velocity */
  function rideStep(s, mx, mz, run, dt) {
    const il = Math.hypot(mx, mz); let target = 0;
    if (il > 0.1) {
      const da = angW(Math.atan2(mx, mz) - s.yaw);
      if (Math.abs(da) > 2.5) target = HORSE.back;
      else { const tr = HORSE.turn * (1 - 0.45 * Math.max(0, s.spd) / HORSE.gallop) * dt; s.yaw = angW(s.yaw + Math.max(-tr, Math.min(tr, da))); target = (run ? HORSE.gallop : HORSE.walk) * Math.max(0.3, Math.cos(Math.min(Math.abs(da), 1.25))); }
      target *= s.cap || 1;
    }
    const a = (Math.abs(target) > Math.abs(s.spd) ? HORSE.acc : HORSE.dec) * dt; s.spd += Math.max(-a, Math.min(a, target - s.spd));
    return [Math.sin(s.yaw) * s.spd, Math.cos(s.yaw) * s.spd];
  }
  const boxTop = o => (o.y0 || 0) + o.h;
  function blocksAt(o, y) { if (o.x0 !== undefined) return boxTop(o) > y + CLIMB.step && (o.y0 || 0) < y + 1.6; return o.top === undefined || o.top > y + CLIMB.step; }
  /* the lowest overhead box (a roof, the eaves of a house) above someone standing at y: a jump stops there */
  const HEAD = 1.85;
  function ceilingAt(x, z, y, cands, r = 0.2) { let c = Infinity; for (const o of cands) if (o.x0 !== undefined && o.y0 !== undefined && o.y0 > y + 1.0 && x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r) c = Math.min(c, o.y0); return c; }
  function supportAt(x, z, y, cands, g0) {
    let g = g0 === undefined ? terrainH(x, z) : g0;
    for (const o of cands) {
      if (o.x0 !== undefined) { const t = boxTop(o); if (climbMode(o) !== 'top' || t > y + CLIMB.step || t <= g) continue; if (x >= o.x0 - 0.05 && x <= o.x1 + 0.05 && z >= o.z0 - 0.05 && z <= o.z1 + 0.05) g = t; }
      else if (o.standR && o.top <= y + CLIMB.step && o.top > g && Math.hypot(x - o.x, z - o.z) <= o.standR) g = o.top;
    }
    return g;
  }
  function findLedge(x, z, y, fx, fz, cands, freeAt) {
    let best = null, bd = 1e9;
    for (const o of cands) {
      let top, ex, ez, dx, dz, d, mode, depth, latC = null;
      if (o.x0 !== undefined) {
        mode = climbMode(o); if (!mode) continue; top = boxTop(o);
        const inX = x >= o.x0 && x <= o.x1, inZ = z >= o.z0 && z <= o.z1; if (o.kind === 'roof' && x > o.x0 - 0.05 && x < o.x1 + 0.05 && z > o.z0 - 0.05 && z < o.z1 + 0.05) continue;
        if (o.under) { const [ux, uz, ur, uw, ud] = o.under, c = Math.cos(ur), sn = Math.sin(ur), lx = (x - ux) * c - (z - uz) * sn, lz = (x - ux) * sn + (z - uz) * c; if (Math.abs(lx) < uw && Math.abs(lz) < ud) continue; }   // from inside a house you can't climb up through its roof
        ex = cl01(x, o.x0, o.x1); ez = cl01(z, o.z0, o.z1); d = Math.hypot(ex - x, ez - z); if (d > CLIMB.reach) continue;
        let xf = !inX && (inZ || Math.abs(ex - x) >= Math.abs(ez - z));
        if (xf) { dx = x < o.x0 ? 1 : -1; dz = 0; depth = o.x1 - o.x0; latC = [o.z0, o.z1]; } else { dx = 0; dz = z < o.z0 ? 1 : -1; depth = o.z1 - o.z0; latC = [o.x0, o.x1]; }
      } else {
        if (!o.standR) continue; mode = 'top'; top = o.top; const cx = o.x - x, cz = o.z - z, cd = Math.hypot(cx, cz) || 1e-4;
        { let walled = false; for (const w of cands) { if (w.x0 === undefined || w.high || climbMode(w)) continue; for (let k = 1; k < 8 && !walled; k++) { const px = x + cx * k / 8, pz = z + cz * k / 8; if (px > w.x0 && px < w.x1 && pz > w.z0 && pz < w.z1) walled = true; } if (walled) break; } if (walled) continue; }   // not a bed or a table on the far side of a wall: that was a way in through any house wall
        d = cd - o.r; if (d > CLIMB.reach) continue; dx = cx / cd; dz = cz / cd; ex = o.x - dx * o.r; ez = o.z - dz * o.r; depth = o.r * 2;
      }
      if (o.inN && dx * o.inN[0] + dz * o.inN[1] > 0) continue;   // a tall palisade can only be climbed from its inside
      if (o.ladN && (dx * o.ladN[0] + dz * o.ladN[1] > -0.7 || (dx ? Math.abs(z - (o.z0 + o.z1) / 2) : Math.abs(x - (o.x0 + o.x1) / 2)) > 0.75)) continue;   // a tower only by its ladder
      const dh = top - y; if (dh < CLIMB.minH || dh > (o.climbH || CLIMB.maxH + (o.kind === 'roof' ? 0.45 : 0) + (o.kind === 'bigpal' ? 2.2 : 0))) continue;
      if (dx * fx + dz * fz < 0.5) continue;
      let x1, z1, y1;
      if (mode === 'over') { x1 = ex + dx * (depth + 0.5); z1 = ez + dz * (depth + 0.5); y1 = freeAt ? freeAt(x1, z1) : 0; if (y1 === null) continue; }
      else if (o.x0 !== undefined) {
        const inset = Math.min(0.45, depth / 2); x1 = ex + dx * inset; z1 = ez + dz * inset;
        if (dx) { z1 = latC[1] - latC[0] < 0.4 || o.ladN ? (latC[0] + latC[1]) / 2 : cl01(z1, latC[0] + 0.2, latC[1] - 0.2); } else { x1 = latC[1] - latC[0] < 0.4 || o.ladN ? (latC[0] + latC[1]) / 2 : cl01(x1, latC[0] + 0.2, latC[1] - 0.2); }
        y1 = top;
      } else { x1 = o.x - dx * Math.min(o.standR * 0.5, 0.3); z1 = o.z - dz * Math.min(o.standR * 0.5, 0.3); y1 = top; }
      if (mode === 'over' && y1 !== null && o.x0 !== undefined) { const gt = terrainH(x1, z1); if (gt > y1) y1 = gt; }
      if (d < bd) { bd = d; best = { mode, ex: +ex.toFixed(2), ez: +ez.toFixed(2), dx, dz, top: +top.toFixed(2), x0: +x.toFixed(2), z0: +z.toFixed(2), y0: +y.toFixed(2), x1: +x1.toFixed(2), z1: +z1.toFixed(2), y1: +y1.toFixed(2), dur: +(0.6 + 0.22 * dh + (mode === 'over' ? 0.25 : 0)).toFixed(2) }; }
    }
    if (!best && TERR) {
      // natural ledges: a terrain step ahead that is too steep to walk but low enough to climb
      for (let st = 0.15; st <= CLIMB.reach + 0.35; st += 0.1) {
        const ex = x + fx * st, ez = z + fz * st, hh = terrainH(ex, ez); if (hh - y < CLIMB.minH) continue; if (hh - y > CLIMB.maxH + 0.3) break;
        let tx = ex + fx * 0.5, tz = ez + fz * 0.5; const top = terrainH(tx, tz); if (top - y > CLIMB.maxH || top - y < CLIMB.minH || Math.abs(top - terrainH(tx + fx * 0.3, tz + fz * 0.3)) > 0.45) break;
        if (freeAt && freeAt(tx, tz) === null) break;
        best = { mode: 'top', ex: +ex.toFixed(2), ez: +ez.toFixed(2), dx: +fx.toFixed(3), dz: +fz.toFixed(3), top: +top.toFixed(2), x0: +x.toFixed(2), z0: +z.toFixed(2), y0: +y.toFixed(2), x1: +tx.toFixed(2), z1: +tz.toFixed(2), y1: +top.toFixed(2), dur: +(0.6 + 0.22 * (top - y)).toFixed(2) }; break;
      }
    }
    return best;
  }
  const easeIO = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  /* feet position along a climb, u in 0..1 */
  function climbPath(cl, u) {
    if (cl.mode === 'down') {   // off the deck, down the ladder outside, and a step back from its foot
      const ox = cl.ex + cl.dx * 0.32, oz = cl.ez + cl.dz * 0.32;
      if (u < 0.2) { const k = easeIO(u / 0.2); return { x: cl.x0 + (ox - cl.x0) * k, z: cl.z0 + (oz - cl.z0) * k, y: cl.y0 - 0.25 * k }; }
      if (u < 0.9) { const k = (u - 0.2) / 0.7; return { x: ox, z: oz, y: cl.y0 - 0.25 + (cl.y1 - cl.y0 + 0.25) * k }; }
      const k = easeIO((u - 0.9) / 0.1); return { x: ox + (cl.x1 - ox) * k, z: oz + (cl.z1 - oz) * k, y: cl.y1 };
    }
    const hx = cl.ex - cl.dx * 0.32, hz = cl.ez - cl.dz * 0.32, hy = Math.max(cl.y0, cl.top - 0.8);
    if (u < 0.5) { const k = easeIO(u / 0.5), kk = Math.min(1, u / 0.18); return { x: cl.x0 + (hx - cl.x0) * kk, z: cl.z0 + (hz - cl.z0) * kk, y: cl.y0 + (hy - cl.y0) * k }; }
    const mx = cl.ex + cl.dx * 0.15, mz = cl.ez + cl.dz * 0.15;
    if (u < 0.8) { const k = easeIO((u - 0.5) / 0.3); return { x: hx + (mx - hx) * k, z: hz + (mz - hz) * k, y: hy + (cl.top - hy) * k }; }
    const k = easeIO((u - 0.8) / 0.2); const hop = cl.mode === 'over' ? Math.sin(Math.PI * k) * 0.15 : 0;
    return { x: mx + (cl.x1 - mx) * k, z: mz + (cl.z1 - mz) * k, y: cl.top + (cl.y1 - cl.top) * k * k + hop };
  }
  /* roll distance travelled at progress u (ease-out) */
  const rollSpeed = u => ROLL.dist * 2 * (1 - u) / ROLL.dur;
  const SLOTS = ['head', 'chest', 'legs', 'feet', 'hands', 'back', 'main', 'off', 'ring', 'quiver'];
  /* centaurs wear two body pieces (torso + horse body) and two leg pieces (front + hind legs); each counts half */
  const DOUBLE_SLOTS = { chest2: 'chest', legs2: 'legs', ring2: 'ring' };
  /* two weapons: any one-handed melee weapon can go in the off hand; swings then alternate hands. The off hand hits a little lighter, and you recover sooner between blows. */
  const DUAL = { offDmg: 0.8, recover: 0.7 };
  const offhandable = id => { const w = WEAPONS[id]; return !!(w && id !== 'fists' && !w.twoH && !w.ranged && !w.rod && !w.spell); };
  const dualOff = equip => { const o = equip && equip.off, m = equip && equip.main && WEAPONS[equip.main]; return o && offhandable(o) && !(m && (m.twoH || m.ranged || m.rod || m.spell)) ? o : null; };
  const slotOpen = (race, slot) => slot === 'ring2' || race === 'centaur';
  const armorK = (race, slot) => race === 'centaur' && (slot === 'chest' || slot === 'chest2' || slot === 'legs' || slot === 'legs2') ? 0.5 : 1;

  /* Trees */
  const TREE_TYPES = {
    pine: { branches: 6, color: 0x2f4f2a }, oak: { branches: 7, color: 0x3d5a2a }, birch: { branches: 5, color: 0x6a8a3a }
  };
  const LOG_LEN = 1.5;
  function treeHp(t) { return Math.round(4 + t.r * 14); }
  function logCount(t) { return Math.max(2, Math.floor((t.h - 1) / LOG_LEN)); }
  function trunkLen(t, logs) { return logs * LOG_LEN; }
  /* world position of branch k of a fallen tree (on the ground), base at (t.x,t.z) */
  function branchPos(t, k, out) {
    const n = TREE_TYPES[t.type].branches; const f = 0.45 + 0.5 * (k / Math.max(1, n - 1));
    const along = 0.4 + f * (t.h - 0.4); const side = (k % 2 ? 1 : -1) * (0.35 + 0.15 * ((k * 7) % 3));
    const dx = Math.sin(t.fallDir), dz = Math.cos(t.fallDir);
    out.x = t.x + dx * along + dz * side; out.z = t.z + dz * along - dx * side; out.y = 0.35; return out;
  }
  /* falling: rigid rod about its base */
  function fallStep(st, dt, h) {
    const acc = 1.5 * 9.8 / Math.max(2, h) * Math.sin(st.ang);
    st.vel += acc * dt; st.ang += st.vel * dt;
    if (st.ang >= Math.PI / 2) { st.ang = Math.PI / 2; st.vel = st.vel > 0.6 ? -st.vel * 0.18 : 0; return st.vel === 0; }
    return false;
  }

  /* ---------- the starter town (fixed layout, shared by server and client) ---------- */
  const TOWN_HALF = 18, TOWN_FLAT = 24;   // the radius of the round palisade; the flattened ground around the town stays as it was
  function inTown(x, z, pad) { return Math.hypot(x - TC.x, z - TC.z) < TOWN_HALF + (pad || 0); }
  const inFort = (x, z, pad) => FORTS.find(f => Math.hypot(x - f.x, z - f.z) < FORT_R + (pad || 0)) || null;
  /* the town can be captured and upgraded: guards per guard post, guard toughness, post strength and taxes by level */
  const TOWN_LV = { 1: { guards: 2, ghp: 1, php: 500, tax: 6 }, 2: { guards: 3, ghp: 1.4, php: 750, tax: 12, cost: { gold_coin: 200, plank: 40, iron_bar: 10 } }, 3: { guards: 4, ghp: 1.8, php: 1000, tax: 20, heal: 1.5, cost: { gold_coin: 500, iron_bar: 25, stone: 60 } } };
  const TOWN_HOLD = 300, TOWN_ZONE = 6;
  /* wood: each kind of tree gives its own logs and planks; recipes that ask for planks take any kind */
  const WOODS = { oak: { name: 'Oak', bark: 0x5a3f28, wood: 0xb08a5a, end: 0xc8a070 }, birch: { name: 'Birch', bark: 0xe6e2d6, wood: 0xe4d2a8, end: 0xeadcb8 }, pine: { name: 'Pine', bark: 0x6a4030, wood: 0xd8b072, end: 0xe0bc80 } };
  const CATS = { plank: ['plank', 'plank_oak', 'plank_birch', 'plank_pine'] };
  /* every portal key rolls a twist on its arena: the rarer the twist, the richer the hoard */
  const TWISTS = {
    none: { w: 40, name: '', desc: '' },
    dark: { w: 15, name: 'Darkness', desc: 'The braziers are low; you can barely see past your own torch.', gold: 1.25 },
    frenzy: { w: 15, name: 'Frenzy', desc: 'The dead move and strike a third faster.', gold: 1.3 },
    embers: { w: 10, name: 'Embers', desc: 'Burning patches flare up under your feet. Keep moving.', gold: 1.4, potion: 1 },
    horde: { w: 10, name: 'Horde', desc: 'One more wave, and every wave is half again as big.', gold: 1.5, essence: 0.25 },
    twins: { w: 6, name: 'Twin Wardens', desc: 'Two Wardens come at the end, each a little weaker.', gold: 1.8, gear: 1, jewel: 0.25 },
    glass: { w: 4, name: 'Glass Bones', desc: 'Everyone, you and the dead alike, deals double damage.', gold: 2, jewel: 1 }
  };
  /* walled settlements: the neutral starter town in the south-west corner, and four forts (three corners and the middle) held by mercenaries until someone takes them */
  function genSettlement(kind, cx, cz, id) {
    const fort = kind === 'fort', T = fort ? FORT_R : TOWN_HALF, gate = 2.2, boxes = [], houses = [], props = [];
    const B = (x0, z0, x1, z1, h, kind) => { const b = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), h, kind }; boxes.push(b); return b; };
    // a round palisade with four gates (east, south, west, north); its colliders are short steps around the circle
    const gateA = [0, Math.PI / 2, Math.PI, -Math.PI / 2], gHalf = (gate + 0.15) / T;
    const arcs = []; for (let k = 0; k < 4; k++) { const a0 = gateA[k] + gHalf + 0.06, a1 = gateA[k] + Math.PI / 2 - gHalf - 0.06; arcs.push([a0, a1]); }
    for (const [a0, a1] of arcs) { const n = Math.ceil((a1 - a0) * T / 0.34); for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, x = Math.cos(a) * T, z = Math.sin(a) * T; const b = B(x - 0.2, z - 0.2, x + 0.2, z + 0.2, fort ? 3.2 : 2.6, 'palisade'); b.a = a; } }
    for (const g of gateA) for (const sd of [-1, 1]) { const a = g + sd * (gHalf + 0.04), x = Math.cos(a) * (T + 0.1), z = Math.sin(a) * (T + 0.1); const b = B(x - 0.75, z - 0.75, x + 0.75, z + 0.75, fort ? 5.2 : 4.4, 'tower'); b.a = a; }
    const house = (name, hx, hz, w, d, door, kind) => {
      const t = 0.22, hw = w / 2, hd = d / 2, g = 0.68, H = 2.5; const h = { name, cx: hx, cz: hz, w, d, door, kind, walls: [] };
      const wall = (x0, z0, x1, z1) => h.walls.push(B(x0, z0, x1, z1, H, 'wall'));
      const side = (nm, x0, z0, x1, z1, horiz) => {
        if (door === nm.toUpperCase()) return; // fully open side
        if (door === nm) { if (horiz) { const m = (x0 + x1) / 2; wall(x0, z0, m - g, z1); wall(m + g, z0, x1, z1); } else { const m = (z0 + z1) / 2; wall(x0, z0, x1, m - g); wall(x0, m + g, x1, z1); } }
        else wall(x0, z0, x1, z1);
      };
      side('n', hx - hw - t, hz - hd - t, hx + hw + t, hz - hd + t, true); side('s', hx - hw - t, hz + hd - t, hx + hw + t, hz + hd + t, true);
      side('w', hx - hw - t, hz - hd, hx - hw + t, hz + hd, false); side('e', hx + hw - t, hz - hd, hx + hw + t, hz + hd, false);
      const dd = door.toLowerCase(); h.doorPt = { n: [hx, hz - hd - 1.3], s: [hx, hz + hd + 1.3], w: [hx - hw - 1.3, hz], e: [hx + hw + 1.3, hz] }[dd];
      h.inPt = { n: [hx, hz - hd + 0.9], s: [hx, hz + hd - 0.9], w: [hx - hw + 0.9, hz], e: [hx + hw - 0.9, hz] }[dd];
      { const e = B(hx - hw - t, hz - hd - t, hx + hw + t, hz + hd + t, 0.6, 'eave'); e.y0 = H; e.high = true; }
      // homes get two beds against the wall opposite the door, clear of the walls and the doorway; the head is at the wall
      if (kind === 'house' && (dd === 'n' || dd === 's')) { const back = dd === 's' ? -1 : 1, bz = hz + back * (hd - t - 0.98); h.beds = [0, 1].map(i => ({ x: hx - hw + t + 0.58 + i * 1.18, z: bz, yaw: back < 0 ? Math.PI : 0 })); }
      houses.push(h); return h;
    };
    const brazier = (x, z) => { props.push({ kind: 'brazier', x, z }); B(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 1.0, 'prop'); };
    let pois, publicStructs, guardPosts = [], patrols;
    if (!fort) {
      let hn = 1;
      for (const x of [-7.6, 7.6]) { house('House ' + hn++, x, -8.6, 5, 4, 's', 'house'); house('House ' + hn++, x, 8.6, 5, 4, 'n', 'house'); }
      house('The Split Log Tavern', 9.2, 0, 5, 5.2, 'w', 'tavern');
      house('Smithy', -9.4, 0, 5, 4.6, 'E', 'smithy');
      B(-0.85, -0.85, 0.85, 0.85, 0.95, 'well');
      for (const [x, z, r] of [[-4.6, 4.8, Math.PI], [4.6, 4.8, Math.PI]]) { B(x - 1.1, z - 0.4, x + 1.1, z + 0.4, 1.0, 'stall'); props.push({ kind: 'stall', x, z, rot: r }); }
      props.push({ kind: 'forge', x: -10.9, z: -1.1 }); B(-11.7, -1.9, -10.1, -0.3, 1.1, 'prop');
      for (const [x, z] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6], [-2.9, -12.2], [2.9, -12.2], [-2.9, 12.2], [2.9, 12.2], [-12.2, -2.9], [-12.2, 2.9], [12.2, -2.9], [12.2, 2.9]]) brazier(x, z);
      for (const [x, z, k] of [[-13, -5.5, 'barrels'], [13, -5.5, 'crates'], [-13, 5.5, 'hay'], [13, 5.5, 'barrels']]) { props.push({ kind: k, x, z }); B(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 1.0, 'prop'); }
      for (const [x, z, r] of [[-3.8, 0, Math.PI / 2], [3.8, 0, Math.PI / 2]]) props.push({ kind: 'bench', x, z, rot: r });
      pois = [[0, -2.2], [2.2, 0], [0, 2.2], [-2.2, 0], [-4.6, 3.7], [4.6, 3.7], [5.8, 0.6], [-6.2, 1], [0, -6], [0, 6]];
      publicStructs = [{ type: 'campfire', x: 3, z: -4.6, eternal: true }, { type: 'crafting_table', x: -3, z: -4.6 }, { type: 'sawhorse', x: -1.4, z: -7.4 }, { type: 'anvil', x: -9.1, z: 0.8 }];
    } else {
      // a fort: two barracks, an armory, braziers around the yard, the standard in the middle and four guard posts that send out mercenaries
      house('Barracks', -8, -10, 7, 4, 's', 'barracks'); house('Barracks', 8, -10, 7, 4, 's', 'barracks'); house('Armory', 0, 11, 6, 4, 'n', 'smithy');
      for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4], [-14, 0], [14, 0], [-2.9, 15.5], [2.9, 15.5], [-2.9, -15.5], [2.9, -15.5]]) brazier(x, z);
      for (const [x, z, k] of [[-11, 6, 'crates'], [11, 6, 'barrels'], [-12, 9, 'barrels'], [12, 9, 'crates']]) { props.push({ kind: k, x, z }); B(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 1.0, 'prop'); }
      props.push({ kind: 'standard', x: 0, z: -3.6 }); B(-0.3, -3.9, 0.3, -3.3, 3, 'prop');
      pois = [[0, 2], [3, 0], [-3, 0], [0, -6], [6, 4], [-6, 4]];
      publicStructs = [{ type: 'campfire', x: 3, z: -6.5, eternal: true }];
      guardPosts = [Math.PI / 4, 3 * Math.PI / 4, -3 * Math.PI / 4, -Math.PI / 4].map((a, i) => ({ i, x: Math.cos(a) * (T - 2.4), z: Math.sin(a) * (T - 2.4), gate: i }));
    }
    // guards stand inside each gate and walk a ring inside the wall (and the plaza in town)
    const posts = []; for (const g of gateA) for (const sd of [-1, 1]) { const a = g + sd * 0.11, r = T - 1.6; posts.push([Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)) + Math.PI]); }
    const ring = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; ring.push([Math.cos(a) * (T - 3), Math.sin(a) * (T - 3)]); }
    patrols = [[[-4.5, -4], [4.5, -4], [4.5, 3.4], [-4.5, 3.4]], ring];
    // everything above was laid out around (0,0): move it to its place in the world
    const X = x => Math.round((x + cx) * 100) / 100, Z = z => Math.round((z + cz) * 100) / 100;
    for (const b of boxes) { b.x0 = X(b.x0); b.x1 = X(b.x1); b.z0 = Z(b.z0); b.z1 = Z(b.z1); }
    for (const h of houses) { h.cx = X(h.cx); h.cz = Z(h.cz); h.doorPt = [X(h.doorPt[0]), Z(h.doorPt[1])]; h.inPt = [X(h.inPt[0]), Z(h.inPt[1])]; if (h.beds) for (const b of h.beds) { b.x = X(b.x); b.z = Z(b.z); } }
    for (const p of props) { p.x = X(p.x); p.z = Z(p.z); }
    for (const p of publicStructs) { p.x = X(p.x); p.z = Z(p.z); } for (const g of guardPosts) { g.x = X(g.x); g.z = Z(g.z); }
    pois = pois.map(p => [X(p[0]), Z(p[1])]); const posts2 = posts.map(p => [X(p[0]), Z(p[1]), p[2]]); patrols = patrols.map(r => r.map(p => [X(p[0]), Z(p[1])]));
    const std = props.find(p => p.kind === 'standard');
    return { kind, id: id || 'town', cx, cz, half: T, gate, gateA, arcs, boxes, houses, props, pois, posts: posts2, patrols, publicStructs, guardPosts, center: { x: cx, z: cz, r: TOWN_ZONE }, standard: std ? { x: std.x, z: std.z } : null };
  }
  const TOWN_NAME = 'Hearthwick';
  const genTown = () => CITY_MODE ? { kind: 'town', id: 'town', cx: TC.x, cz: TC.z, half: TOWN_HALF, gate: 2.2, gateA: [], arcs: [], boxes: [], houses: [], props: [], pois: [], posts: [], patrols: [[], []], publicStructs: [], guardPosts: [], center: { x: TC.x, z: TC.z, r: TOWN_ZONE }, standard: null } : genSettlement('town', TC.x, TC.z, 'town');
  const genForts = () => FORTS.map(f => Object.assign(genSettlement('fort', f.x, f.z, f.id), { name: f.name, tier: f.tier }));
  /* which walled place (town or fort) a point is in */
  function settlementAt(x, z, pad) { if (Math.hypot(x - TC.x, z - TC.z) < TOWN_HALF + (pad || 0)) return 'town'; for (const f of FORTS) if (Math.hypot(x - f.x, z - f.z) < FORT_R + (pad || 0)) return f.id; return null; }

  function genWorld(seed) {
    if (CITY_MODE) { if (!TERR || TERR.seed !== seed) setTerrain(genTerrain(seed)); return { trees: [], rocks: [], items: [], plants: [], nextId: 1 }; }
    if (!TERR || TERR.seed !== seed) setTerrain(genTerrain(seed));
    const dry = (x, z, sl) => terrainH(x, z) > WL + 0.35 && slopeAt(x, z) < (sl || 0.8) && Math.max(Math.abs(x), Math.abs(z)) < HALF - 6;
    const walled = (x, z, pad) => settlementAt(x, z, pad) !== null;
    const R = rng(seed); const trees = [], rocks = [], items = [];
    let id = 1;
    const pickW = (w, r) => { let t = 0; for (const k in w) t += w[k]; let a = r * t; for (const k in w) { a -= w[k]; if (a <= 0) return k; } return Object.keys(w)[0]; };
    for (let gx = -HALF + 2; gx < HALF - 2; gx += 3.6) for (let gz = -HALF + 2; gz < HALF - 2; gz += 3.6) {
      const x = gx + (R() - 0.5) * 3, z = gz + (R() - 0.5) * 3; const r1 = R(), r2 = R(), r3 = R(), r4 = R();
      if (walled(x, z, 7) || Math.hypot(x - TC.x, z - TC.z) < TOWN_HALF + 12 || !dry(x, z)) continue;
      const B = BIOMES[biomeAt(x, z)];
      const dens = noise(x / 22, z / 22, seed) * 0.8 + noise(x / 7, z / 7, seed + 7) * 0.35;
      if (r1 > ((dens - 0.35) * 1.25) * B.dens) continue;
      const type = pickW(B.trees, (r2 + noise(x / 30, z / 30, seed + 3)) / 2);
      const h = type === 'pine' ? 6 + r3 * 4 : type === 'oak' ? 5 + r3 * 3 : 5 + r3 * 3.5;
      const r = (type === 'oak' ? 0.24 : type === 'pine' ? 0.2 : 0.15) + r4 * 0.1;
      trees.push({ id: id++, x: +x.toFixed(2), z: +z.toFixed(2), type, h: +h.toFixed(2), r: +r.toFixed(3) });
    }
    for (let i = 0; i < 9000 && rocks.length < 5200; i++) {
      const x = (R() * 2 - 1) * (HALF - 8), z = (R() * 2 - 1) * (HALF - 8), r1 = R(), s = 0.55 + R() * 1.0, rot = R() * 6.28;
      const sl = slopeAt(x, z), B = BIOMES[biomeAt(x, z)];
      if (i % 3 === 2) { if (sl < 0.5 || sl > 1.6 || terrainH(x, z) < WL + 0.3) continue; } else if (!dry(x, z, 1.0) || r1 > B.rocks * 0.55) continue;
      if (walled(x, z, 6)) continue;
      rocks.push({ id: id++, x: +x.toFixed(2), z: +z.toFixed(2), s: +s.toFixed(2), rot: +rot.toFixed(2) });
    }
    for (let i = 0; i < 7000; i++) {
      const ix = (R() * 2 - 1) * (HALF - 10), iz = (R() * 2 - 1) * (HALF - 10), r1 = R(); if (walled(ix, iz, 3) || !dry(ix, iz, 1)) continue;
      const B = BIOMES[biomeAt(ix, iz)]; const br = i % 2 && r1 < 0.3 + B.dens * 0.6;
      items.push({ type: br ? 'branch' : 'stone', x: +ix.toFixed(2), z: +iz.toFixed(2) });
    }
    const plants = [];
    // trees and rocks on a coarse grid so the spacing checks stay quick on the big map
    const G = new Map(), gk = (x, z) => Math.floor(x / 8) * 4096 + Math.floor(z / 8);
    for (const t of trees) { const k = gk(t.x, t.z); (G.get(k) || G.set(k, []).get(k)).push([t.x, t.z, 0]); }
    for (const k of rocks) { const q = gk(k.x, k.z); (G.get(q) || G.set(q, []).get(q)).push([k.x, k.z, k.s]); }
    const tooClose = (x, z, r) => { const cx = Math.floor(x / 8), cz = Math.floor(z / 8); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L = G.get((cx + a) * 4096 + cz + b); if (L) for (const [px, pz, ps] of L) if (Math.hypot(px - x, pz - z) < ps + r) return true; } return false; };
    const place = (type, count, accept) => {
      let made = 0;
      for (let tries = 0; tries < count * 30 && made < count; tries++) {
        const cx = (R() * 2 - 1) * (HALF - 6), cz = (R() * 2 - 1) * (HALF - 6), r1 = R();
        const dens = noise(cx / 22, cz / 22, seed) * 0.8 + noise(cx / 7, cz / 7, seed + 7) * 0.35, b = BIOMES[biomeAt(cx, cz)].id;
        if (!accept(dens, b, r1)) continue;
        const cluster = type === 'fiber' ? 3 + Math.floor(R() * 4) : type === 'berry' ? 1 + Math.floor(R() * 2) : 1 + Math.floor(R() * 3);
        for (let k = 0; k < cluster && made < count; k++) {
          const x = cx + (R() - 0.5) * 3, z = cz + (R() - 0.5) * 3;
          if (walled(x, z, 3) || !dry(x, z) || tooClose(x, z, type === 'berry' ? 0.9 : 0.5)) continue;
          plants.push({ id: id++, type, x: +x.toFixed(2), z: +z.toFixed(2) }); made++;
        }
      }
    };
    const cold = b => b === 'snow' || b === 'ash';
    place('fiber', 6500, (dn, b, r) => dn < 0.6 && !cold(b) && (b !== 'badlands' || r < 0.3));
    place('berry', 2400, (dn, b) => dn > 0.35 && dn < 0.75 && !cold(b) && b !== 'badlands');
    place('mushroom', 2600, (dn, b, r) => (dn > 0.6 || b === 'swamp') && !cold(b) && (b !== 'badlands' || r < 0.2));
    place('carrot', 1300, (dn, b) => dn < 0.5 && (b === 'meadow' || b === 'plains' || b === 'forest'));
    place('onion', 1300, (dn, b) => dn < 0.5 && (b === 'meadow' || b === 'plains' || b === 'forest'));
    return { trees, rocks, items, plants, nextId: id };
  }

  /* the western lands' and western islands' trees, rocks, plants and loose branches and stones (added once, to older worlds too) */
  function genWest(seed) {
    if (CITY_MODE) { return { trees: [], rocks: [], items: [], plants: [] }; }
    const R = rng((seed ^ 0x3e571) >>> 0), T = TERR, trees = [], rocks = [], items = [], plants = [];
    const X0 = XMIN + 6, X1 = -(HALF - 6), inL = (x, z) => x > X0 && x < X1 && Math.abs(z) < HALF - 6;
    const dry = (x, z, sl) => terrainH(x, z) > WL + 0.35 && slopeAt(x, z) < (sl || 0.8) && inL(x, z);
    const pickW = (w, r) => { let t = 0; for (const k in w) t += w[k]; let a = r * t; for (const k in w) { a -= w[k]; if (a <= 0) return k; } return Object.keys(w)[0]; };
    const rx = () => X0 + R() * (X1 - X0), rz = () => (R() * 2 - 1) * (HALF - 6);
    for (let gx = X0; gx < X1; gx += 3.6) for (let gz = -HALF + 2; gz < HALF - 2; gz += 3.6) {
      const x = gx + (R() - 0.5) * 3, z = gz + (R() - 0.5) * 3; const r1 = R(), r2 = R(), r3 = R(), r4 = R();
      if (!dry(x, z)) continue;
      const B = BIOMES[biomeAt(x, z)]; const dens = noise(x / 22, z / 22, seed) * 0.8 + noise(x / 7, z / 7, seed + 7) * 0.35;
      if (r1 > ((dens - 0.35) * 1.25) * B.dens) continue;
      const type = pickW(B.trees, (r2 + noise(x / 30, z / 30, seed + 3)) / 2), h = type === 'pine' ? 6 + r3 * 4 : type === 'oak' ? 5 + r3 * 3 : 5 + r3 * 3.5, r = (type === 'oak' ? 0.24 : type === 'pine' ? 0.2 : 0.15) + r4 * 0.1;
      trees.push({ x: +x.toFixed(2), z: +z.toFixed(2), type, h: +h.toFixed(2), r: +r.toFixed(3) });
    }
    for (let i = 0; i < 9000 && rocks.length < 5200; i++) {
      const x = rx(), z = rz(), r1 = R(), s = 0.55 + R() * 1.0, rot = R() * 6.28; const sl = slopeAt(x, z), B = BIOMES[biomeAt(x, z)];
      if (i % 3 === 2) { if (sl < 0.5 || sl > 1.6 || terrainH(x, z) < WL + 0.3 || !inL(x, z)) continue; } else if (!dry(x, z, 1.0) || r1 > B.rocks * 0.55) continue;
      rocks.push({ x: +x.toFixed(2), z: +z.toFixed(2), s: +s.toFixed(2), rot: +rot.toFixed(2) });
    }
    for (let i = 0; i < 7000; i++) { const ix = rx(), iz = rz(), r1 = R(); if (!dry(ix, iz, 1)) continue; const B = BIOMES[biomeAt(ix, iz)]; items.push({ type: i % 2 && r1 < 0.3 + B.dens * 0.6 ? 'branch' : 'stone', x: +ix.toFixed(2), z: +iz.toFixed(2) }); }
    const G = new Map(), gk = (x, z) => Math.floor(x / 8) * 4096 + Math.floor(z / 8);
    for (const t of trees) { const k = gk(t.x, t.z); (G.get(k) || G.set(k, []).get(k)).push([t.x, t.z, 0]); }
    for (const k of rocks) { const q = gk(k.x, k.z); (G.get(q) || G.set(q, []).get(q)).push([k.x, k.z, k.s]); }
    const tooClose = (x, z, r) => { const cx = Math.floor(x / 8), cz = Math.floor(z / 8); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L = G.get((cx + a) * 4096 + cz + b); if (L) for (const [px, pz, ps] of L) if (Math.hypot(px - x, pz - z) < ps + r) return true; } return false; };
    const place = (type, count, accept) => { let made = 0;
      for (let tries = 0; tries < count * 30 && made < count; tries++) {
        const cx = rx(), cz = rz(), r1 = R(), dens = noise(cx / 22, cz / 22, seed) * 0.8 + noise(cx / 7, cz / 7, seed + 7) * 0.35, b = BIOMES[biomeAt(cx, cz)].id; if (!accept(dens, b, r1)) continue;
        const cluster = type === 'fiber' ? 3 + Math.floor(R() * 4) : type === 'berry' ? 1 + Math.floor(R() * 2) : 1 + Math.floor(R() * 3);
        for (let k = 0; k < cluster && made < count; k++) { const x = cx + (R() - 0.5) * 3, z = cz + (R() - 0.5) * 3; if (!dry(x, z) || tooClose(x, z, type === 'berry' ? 0.9 : 0.5)) continue; plants.push({ type, x: +x.toFixed(2), z: +z.toFixed(2) }); made++; } } };
    const cold = b => b === 'snow' || b === 'ash';
    place('fiber', 6500, (dn, b, r) => dn < 0.6 && !cold(b) && (b !== 'badlands' || r < 0.3));
    place('berry', 2400, (dn, b) => dn > 0.35 && dn < 0.75 && !cold(b) && b !== 'badlands');
    place('mushroom', 2600, (dn, b, r) => (dn > 0.6 || b === 'swamp') && !cold(b) && (b !== 'badlands' || r < 0.2));
    place('carrot', 1300, (dn, b) => dn < 0.5 && (b === 'meadow' || b === 'plains' || b === 'forest'));
    place('onion', 1300, (dn, b) => dn < 0.5 && (b === 'meadow' || b === 'plains' || b === 'forest'));
    // the western islands
    const dryI = (x, z, sl) => terrainH(x, z) > WL + 0.45 && slopeAt(x, z) < (sl || 0.8) && inWorld(x, z, 10) && x < -HALF;
    for (const I of (T && T.wisles) || []) {
      const span = I.r * 1.4, area = Math.PI * I.r * I.r, nT = Math.round(area / 45), nR = Math.round(area / 260), nP = Math.round(area / 30); let c = 0;
      for (let k = 0; k < nT * 3 && c < nT; k++) { const x = I.x + (R() * 2 - 1) * span, z = I.z + (R() * 2 - 1) * span, r3 = R(), r4 = R(), ty = R() < 0.5 ? 'oak' : 'birch'; if (!dryI(x, z) || terrainH(x, z) < WL + 0.9) continue; trees.push({ x: +x.toFixed(2), z: +z.toFixed(2), type: ty, h: +(5 + r3 * 3).toFixed(2), r: +((ty === 'oak' ? 0.24 : 0.15) + r4 * 0.1).toFixed(3) }); c++; }
      c = 0; for (let k = 0; k < nR * 4 && c < nR; k++) { const x = I.x + (R() * 2 - 1) * span, z = I.z + (R() * 2 - 1) * span, sc = 0.55 + R() * 1.0, rot = R() * 6.28; if (!dryI(x, z, 1.2)) continue; rocks.push({ x: +x.toFixed(2), z: +z.toFixed(2), s: +sc.toFixed(2), rot: +rot.toFixed(2) }); c++; }
      c = 0; for (let k = 0; k < nP * 2 && c < nP; k++) { const x = I.x + (R() * 2 - 1) * span, z = I.z + (R() * 2 - 1) * span, r1 = R(); if (!dryI(x, z)) continue; plants.push({ type: r1 < 0.55 ? 'fiber' : r1 < 0.75 ? 'berry' : r1 < 0.88 ? 'mushroom' : r1 < 0.94 ? 'carrot' : 'onion', x: +x.toFixed(2), z: +z.toFixed(2) }); c++; }
      for (let k = 0; k < Math.round(area / 90); k++) { const x = I.x + (R() * 2 - 1) * span, z = I.z + (R() * 2 - 1) * span; if (!dryI(x, z, 1)) continue; items.push({ type: R() < 0.55 ? 'branch' : 'stone', x: +x.toFixed(2), z: +z.toFixed(2) }); }
    }
    for (let k = 0; k < 900; k++) { const x = XMIN + 20 + R() * (WEST - 30), z = HALF - 40 + R() * (SEA - 20), h = terrainH(x, z); if (h < WL + 0.1 || h > WL + 0.7 || !inWorld(x, z, 12)) continue; items.push({ type: 'branch', x: +x.toFixed(2), z: +z.toFixed(2) }); }
    return { trees, rocks, items, plants };
  }
  /* the two landmasses' trees, rocks, plants and loose branches and stones, grown by region like the mainland's */
  function genMass(seed) {
    if (CITY_MODE) { return { trees: [], rocks: [], items: [], plants: [] }; }
    const R = rng((seed ^ 0x3a55e6) >>> 0), T = TERR, trees = [], rocks = [], items = [], plants = [];
    const pickW = (w, r) => { let t = 0; for (const k in w) t += w[k]; let a = r * t; for (const k in w) { a -= w[k]; if (a <= 0) return k; } return Object.keys(w)[0]; };
    for (const M of (T && T.masses) || []) {
      const X0 = Math.max(XMIN + 8, M.x0), X1 = Math.min(HALF - 8, M.x1), Z0 = Math.max(HALF - 6, M.z0), Z1 = Math.min(ZMAX - 8, M.z1), area = (X1 - X0) * (Z1 - Z0) / 1e6;
      const inM = (x, z) => x > X0 && x < X1 && z > Z0 && z < Z1 && massQ(M, x, z) < 1.1 && settlementAt(x, z, 8) === null, dry = (x, z, sl) => inM(x, z) && terrainH(x, z) > WL + 0.35 && slopeAt(x, z) < (sl || 0.8);
      const rx = () => X0 + R() * (X1 - X0), rz = () => Z0 + R() * (Z1 - Z0);
      for (let gx = X0; gx < X1; gx += 3.6) for (let gz = Z0; gz < Z1; gz += 3.6) {
        const x = gx + (R() - 0.5) * 3, z = gz + (R() - 0.5) * 3; const r1 = R(), r2 = R(), r3 = R(), r4 = R(); if (!dry(x, z)) continue;
        const B = BIOMES[biomeAt(x, z)], dens = noise(x / 22, z / 22, seed) * 0.8 + noise(x / 7, z / 7, seed + 7) * 0.35; if (r1 > ((dens - 0.35) * 1.25) * B.dens) continue;
        const type = pickW(B.trees, (r2 + noise(x / 30, z / 30, seed + 3)) / 2), h = type === 'pine' ? 6 + r3 * 4 : type === 'oak' ? 5 + r3 * 3 : 5 + r3 * 3.5, r = (type === 'oak' ? 0.24 : type === 'pine' ? 0.2 : 0.15) + r4 * 0.1;
        trees.push({ x: +x.toFixed(2), z: +z.toFixed(2), type, h: +h.toFixed(2), r: +r.toFixed(3) });
      }
      for (let i = 0; i < 9000 * area; i++) { const x = rx(), z = rz(), r1 = R(), sc = 0.55 + R() * 1.0, rot = R() * 6.28; if (!inM(x, z)) continue; const sl = slopeAt(x, z), B = BIOMES[biomeAt(x, z)];
        if (i % 3 === 2) { if (sl < 0.5 || sl > 1.6 || terrainH(x, z) < WL + 0.3) continue; } else if (!dry(x, z, 1.0) || r1 > B.rocks * 0.55) continue; rocks.push({ x: +x.toFixed(2), z: +z.toFixed(2), s: +sc.toFixed(2), rot: +rot.toFixed(2) }); }
      for (let i = 0; i < 7000 * area; i++) { const x = rx(), z = rz(), r1 = R(); if (!dry(x, z, 1)) continue; const B = BIOMES[biomeAt(x, z)]; items.push({ type: i % 2 && r1 < 0.3 + B.dens * 0.6 ? 'branch' : 'stone', x: +x.toFixed(2), z: +z.toFixed(2) }); }
      const cold = b => b === 'snow' || b === 'ash';
      for (let i = 0; i < 30000 * area; i++) { const cx = rx(), cz = rz(), r1 = R(), r2 = R(); if (!inM(cx, cz)) continue; const dn = noise(cx / 22, cz / 22, seed) * 0.8 + noise(cx / 7, cz / 7, seed + 7) * 0.35, b = BIOMES[biomeAt(cx, cz)].id; if (cold(b) || (b === 'badlands' && r2 > 0.25)) continue;
        const type = r1 < 0.5 ? 'fiber' : r1 < 0.68 ? 'berry' : r1 < 0.86 ? 'mushroom' : r1 < 0.93 ? 'carrot' : 'onion'; if (type === 'fiber' ? dn > 0.6 : type === 'berry' ? dn < 0.35 || dn > 0.75 : type === 'mushroom' ? dn < 0.6 && b !== 'swamp' : dn > 0.5) continue;
        const n = type === 'fiber' ? 3 : 1; for (let k = 0; k < n; k++) { const x = cx + (R() - 0.5) * 3, z = cz + (R() - 0.5) * 3; if (dry(x, z)) plants.push({ type, x: +x.toFixed(2), z: +z.toFixed(2) }); } }
    }
    const G = new Set(), uniq = L => L.filter(o => { const k = Math.round(o.x / 1.2) + ',' + Math.round(o.z / 1.2); if (G.has(k)) return false; G.add(k); return true; });
    return { trees: uniq(trees), rocks: uniq(rocks), items, plants: uniq(plants) };
  }
  /* Who lives where on the islands: every island (and each part of the two landmasses) has its own residents, the same ones for a given world.
     pirates / castaways are armed people around a camp fire; crabs and herds are animals. */
  function genIsleLife(seed) {
    if (CITY_MODE) { return []; }
    const R = rng((seed ^ 0x11fe) >>> 0), T = TERR, out = [], kinds = ['castaways', 'herd', 'crabs', 'pirates', 'herd', 'castaways', 'crabs', 'herd'];
    const ok = (x, z) => terrainH(x, z) > WL + 0.7 && slopeAt(x, z) < 0.5 && inWorld(x, z, 12) && settlementAt(x, z, 60) === null && !out.some(q => Math.hypot(q.x - x, q.z - z) < 45);
    const put = (cx, cz, r, n) => { for (let m = 0; m < n; m++) for (let t = 0; t < 60; t++) { const a = R() * 6.283, d = r * (0.1 + R() * 0.7), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (ok(x, z)) { const kind = kinds[out.length % kinds.length]; out.push({ k: out.length, kind, x: +x.toFixed(1), z: +z.toFixed(1), herd: ['goat', 'deer', 'chicken', 'boar', 'rabbit'][Math.floor(R() * 5)], tier: Math.max(2, tierAt(x, z)) }); break; } } };
    for (const I of ((T && T.isles) || []).filter(I => I.kind === 'land' || I.kind === 'isle').concat((T && T.wisles) || [])) put(I.x, I.z, I.r, I.kind === 'land' ? 3 : 1);
    for (const M of (T && T.masses) || []) for (const l of M.lobes) put(l.x, l.z, l.r, Math.max(2, Math.round(l.r / 55)));
    return out;
  }
  /* Treasure: old chests left on the plain islands (three on each big one, one on each small one) and a few buried about the western lands. The same spots for a given world. */
  function genTreasure(seed) {
    if (CITY_MODE) { return []; }
    const R = rng((seed ^ 0x7ea5e) >>> 0), T = TERR, out = [], P = genPOIs(seed);
    const ok = (x, z) => terrainH(x, z) > WL + 0.7 && slopeAt(x, z) < 0.5 && inWorld(x, z, 12) && settlementAt(x, z, 45) === null && !P.some(q => Math.hypot(q.x - x, q.z - z) < 40) && !out.some(q => Math.hypot(q.x - x, q.z - z) < 30);
    const isles = ((T && T.isles) || []).filter(I => I.kind === 'land' || I.kind === 'isle').concat((T && T.wisles) || []);
    for (const I of isles) { const n = I.kind === 'land' ? 3 : 1; for (let m = 0; m < n; m++) for (let t = 0; t < 60; t++) { const a = R() * 6.283, d = I.r * (0.15 + R() * 0.7), x = I.x + Math.cos(a) * d, z = I.z + Math.sin(a) * d; if (ok(x, z)) { out.push({ k: out.length, x: +x.toFixed(1), z: +z.toFixed(1), tier: Math.max(2, tierAt(x, z)), isle: 1 }); break; } } }
    for (let m = 0; m < 14; m++) for (let t = 0; t < 60; t++) { const x = XMIN + 30 + R() * (WEST - 60), z = (R() * 2 - 1) * (HALF - 30); if (ok(x, z)) { out.push({ k: out.length, x: +x.toFixed(1), z: +z.toFixed(1), tier: tierAt(x, z) }); break; } }
    { const R2 = rng((seed ^ 0x7ea5f) >>> 0); for (const M of (T && T.masses) || []) for (const l of M.lobes) for (let m = 0; m < 2; m++) for (let t = 0; t < 60; t++) { const a = R2() * 6.283, d = l.r * (0.1 + R2() * 0.75), x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d; if (ok(x, z)) { out.push({ k: out.length, x: +x.toFixed(1), z: +z.toFixed(1), tier: Math.max(2, tierAt(x, z)), isle: 1 }); break; } } }
    return out;
  }
  /* the islands' trees, rocks, plants and loose branches and stones (added to older worlds once, when the sea first appears) */
  function genSea(seed) {
    if (CITY_MODE) { return { trees: [], rocks: [], items: [], plants: [] }; }
    const R = rng((seed ^ 0x5ea5) >>> 0), T = TERR, isles = (T && T.isles) || [], trees = [], rocks = [], items = [], plants = [];
    const dry = (x, z, sl) => terrainH(x, z) > WL + 0.45 && slopeAt(x, z) < (sl || 0.8) && inWorld(x, z, 10);
    for (const I of isles) {
      const span = I.r * 1.4, area = Math.PI * I.r * I.r, nT = Math.round(area / (I.kind === 'pirate' ? 220 : 45)), nR = Math.round(area / 260), nP = Math.round(area / 30);
      for (let k = 0; k < nT * 3 && trees.filter(t => t.isle === I.id).length < nT; k++) { const x = I.x + (R() * 2 - 1) * span, z = I.z + (R() * 2 - 1) * span, r3 = R(), r4 = R(), ty = R() < 0.5 ? 'oak' : 'birch';
        if (!dry(x, z) || terrainH(x, z) < WL + 0.9) continue; trees.push({ isle: I.id, x: +x.toFixed(2), z: +z.toFixed(2), type: ty, h: +(5 + r3 * 3).toFixed(2), r: +((ty === 'oak' ? 0.24 : 0.15) + r4 * 0.1).toFixed(3) }); }
      for (let k = 0; k < nR * 4 && rocks.filter(t => t.isle === I.id).length < nR; k++) { const x = I.x + (R() * 2 - 1) * span, z = I.z + (R() * 2 - 1) * span, sc = 0.55 + R() * 1.0, rot = R() * 6.28; if (!dry(x, z, 1.2)) continue; rocks.push({ isle: I.id, x: +x.toFixed(2), z: +z.toFixed(2), s: +sc.toFixed(2), rot: +rot.toFixed(2) }); }
      for (let k = 0; k < nP * 2 && plants.filter(t => t.isle === I.id).length < nP; k++) { const x = I.x + (R() * 2 - 1) * span, z = I.z + (R() * 2 - 1) * span, r1 = R(); if (!dry(x, z)) continue;
        plants.push({ isle: I.id, type: r1 < 0.55 ? 'fiber' : r1 < 0.75 ? 'berry' : r1 < 0.88 ? 'mushroom' : r1 < 0.94 ? 'carrot' : 'onion', x: +x.toFixed(2), z: +z.toFixed(2) }); }
      for (let k = 0; k < Math.round(area / 90); k++) { const x = I.x + (R() * 2 - 1) * span, z = I.z + (R() * 2 - 1) * span; if (!dry(x, z, 1)) continue; items.push({ type: R() < 0.55 ? 'branch' : 'stone', x: +x.toFixed(2), z: +z.toFixed(2) }); }
    }
    // driftwood washed up on the mainland's south shore and the island beaches
    for (let k = 0; k < 900; k++) { const x = (R() * 2 - 1) * (HALF - 20), z = HALF - 40 + R() * (SEA - 20), h = terrainH(x, z); if (h < WL + 0.1 || h > WL + 0.7 || !inWorld(x, z, 12)) continue; items.push({ type: 'branch', x: +x.toFixed(2), z: +z.toFixed(2) }); }
    return { trees, rocks, items, plants };
  }
  /* ---------------- territory: the map is cut into ~80 m hexes; every hex without a town or fort has a watchtower to claim ---------------- */
  const HEX = 46.2;                        // centre to corner; flat side to flat side is about 80 m
  function hexRound(q, r) { const s = -q - r; let rq = Math.round(q), rr = Math.round(r); const rs = Math.round(s); const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s); if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs; return [rq, rr]; }
  function hexOf(x, z) { return hexRound((Math.sqrt(3) / 3 * x - z / 3) / HEX, (2 / 3 * z) / HEX); }
  const hexKey = (q, r) => q + ',' + r;
  /* a grid reference for every hex in the world, land or sea: a column letter and a row number, like F12 (columns run west to east, rows north to south) */
  const HEX_R0 = Math.floor(-HALF / (HEX * 1.5)) - 1, HEX_C0 = Math.floor(XMIN / (HEX * Math.sqrt(3))) - 1;
  const hexLetters = n => { let s = ''; n = Math.max(0, n); do { s = String.fromCharCode(65 + n % 26) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };
  const hexRef = (q, r) => hexLetters(q + (r - (r & 1)) / 2 - HEX_C0) + (r - HEX_R0);
  const hexRefAt = (x, z) => { const [q, r] = hexOf(x, z); return hexRef(q, r); };
  const hexKeyAt = (x, z) => { const [q, r] = hexOf(x, z); return q + ',' + r; };
  function hexCenter(q, r) { return { x: HEX * Math.sqrt(3) * (q + r / 2), z: HEX * 1.5 * r }; }
  function hexCorners(q, r) { const c = hexCenter(q, r), out = []; for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i - 30); out.push([c.x + HEX * Math.cos(a), c.z + HEX * Math.sin(a)]); } return out; }
  /* every hex on the map: its centre, which town or fort sits in it (if any) and where its watchtower stands */
  function genHexes(seed) {
    if (CITY_MODE) { return []; }
    const camps = new Map(seed != null ? genPOIs(seed).map(p => [p.key, p.type]) : []), out = [], places = [{ id: 'town', x: TC.x, z: TC.z }].concat(FORTS.map(f => ({ id: f.id, x: f.x, z: f.z })));
    for (let r = -14; r <= 23; r++) for (let q = -28; q <= 16; q++) {
      const c = hexCenter(q, r), old = c.z <= HALF - 8; if (old ? Math.abs(c.x) > HALF - 8 || Math.abs(c.z) > HALF - 8 : Math.abs(c.x) > HALF - 8 || c.z > ZMAX - 8) continue;
      const key = hexKey(q, r), main = places.find(p => hexKeyAt(p.x, p.z) === key);
      let tower = null, sea = false;
      if (!old) { let land = 0, n = 0; for (let k = 0; k < 37; k++) { const a = k * 2.399, d = Math.sqrt(k / 37) * HEX * 0.9; n++; if (terrainH(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d) > WL + 0.3) land++; } sea = land / n < 0.15; }
      if (!main && !camps.has(key) && !sea) {
        // stand the tower on dry, gentle ground near the middle of the hex, clear of the walls
        for (let k = 0; k < (old ? 160 : 500) && !tower; k++) { const a = k * 2.399, d = Math.sqrt(k) * 2.2, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; if ((old ? Math.abs(x) > HALF - 14 || Math.abs(z) > HALF - 14 : !inWorld(x, z, 14)) || hexKeyAt(x, z) !== key) continue;
          if (terrainH(x, z) < WL + 0.5 || settlementAt(x, z, 30)) continue; let ok = true; for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6], [0, 0]]) if (slopeAt(x + ox, z + oz) > 0.45 || terrainH(x + ox, z + oz) < WL + 0.4) ok = false; if (ok) tower = { x: +x.toFixed(2), z: +z.toFixed(2) }; }
      }
      out.push({ key, q, r, x: c.x, z: c.z, main: main ? main.id : null, camp: camps.get(key) || null, tower, sea: sea || undefined, tier: tierAt(c.x, c.z), biome: biomeAt(c.x, c.z) });
    }
    // the west's hexes, after all the old ones
    for (let r = -14; r <= 23; r++) for (let q = -34; q <= 0; q++) {
      const c = hexCenter(q, r); if (c.x >= -(HALF - 8) || c.x < XMIN + 8 || c.z < -(HALF - 8) || c.z > ZMAX - 8) continue;
      const key = hexKey(q, r); let tower = null, land = 0, n = 0; for (let k = 0; k < 37; k++) { const a = k * 2.399, d = Math.sqrt(k / 37) * HEX * 0.9; n++; if (terrainH(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d) > WL + 0.3) land++; } const sea = land / n < 0.15;
      const main = places.find(p => hexKeyAt(p.x, p.z) === key);
      if (!main && !camps.has(key) && !sea) for (let k = 0; k < 500 && !tower; k++) { const a = k * 2.399, d = Math.sqrt(k) * 2.2, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d; if (!inWorld(x, z, 14) || x > -HALF - 2 || hexKeyAt(x, z) !== key) continue;
        if (terrainH(x, z) < WL + 0.5 || settlementAt(x, z, 30)) continue; let ok = true; for (const [ox, oz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6], [0, 0]]) if (slopeAt(x + ox, z + oz) > 0.45 || terrainH(x + ox, z + oz) < WL + 0.4) ok = false; if (ok) tower = { x: +x.toFixed(2), z: +z.toFixed(2) }; }
      out.push({ key, q, r, x: c.x, z: c.z, main: main ? main.id : null, camp: camps.get(key) || null, tower, sea: sea || undefined, tier: tierAt(c.x, c.z), biome: biomeAt(c.x, c.z) });
    }
    return out;
  }
  /* upkeep for one payment (every real hour the server runs): a little for the tower itself, more for each thing built in its hex. The stash holds a day's worth */
  const TOWER_HP = 3000, UPKEEP_ITEMS = ['gold_coin', 'log', 'stone', 'fiber'], UPKEEP_SEC = 3600, UPKEEP_STASH = 48, UPKEEP_K = 0.4;
  /* one upkeep payment from a stash: materials first; anything missing is bought with gold from the stash at these prices */
  const UPKEEP_GOLD = { log: 1, stone: 1, fiber: 1 }, UPKEEP_DECAY = 1 / 8;
  function upkeepPay(stash, up) {
    const take = {}; let gold = up.gold_coin || 0; const short = {};
    for (const k in up) { if (k === 'gold_coin' || !(up[k] > 0)) continue; const have = stash[k] || 0, use = Math.min(have, up[k]); if (use) take[k] = use; if (use < up[k]) { short[k] = up[k] - use; gold += short[k] * (UPKEEP_GOLD[k] || 1); } }
    const g = stash.gold_coin || 0, sv = stash.silver_coin || 0; if (g + Math.floor(sv / 10) < gold) return { ok: false, short, gold };   // silver counts too: 10 silver for a gold
    if (gold) { const tg = Math.min(g, gold); if (tg) take.gold_coin = tg; if (gold > tg) take.silver_coin = (gold - tg) * 10; } return { ok: true, take, short, gold };
  }
  /* what a tower's stash takes: the upkeep materials plus silver; each holds two days' worth */
  const STASH_ITEMS = ['gold_coin', 'silver_coin', 'log', 'stone', 'fiber'];
  const stashCap = (k, up) => k === 'silver_coin' ? Math.max(UPKEEP_STASH * 10, (up.gold_coin || 0) * UPKEEP_STASH * 10) : Math.max(UPKEEP_STASH, ((up && up[k]) || 0) * UPKEEP_STASH);
  /* climbable towers: a solid body up to the deck (climbed only by its ladder side), rails round the deck with a gap where the ladder arrives */
  const TOWERS = { claim_tower: { deck: 5.1, half: 1.3, ladder: 0 }, lookout: { deck: 4.2, half: 1.0, ladder: 0 } };
  const towerRot = rot => Math.round((rot || 0) / (Math.PI / 2)) * (Math.PI / 2);
  function towerLadder(type, x, z, rot) { const T = TOWERS[type]; if (!T) return null; const r = towerRot(rot), nx = Math.round(Math.sin(r)), nz = Math.round(Math.cos(r)); return { nx, nz, ex: x + nx * T.half, ez: z + nz * T.half, deck: T.deck, half: T.half }; }
  function towerBoxes(type, x, z, rot) {
    const T = TOWERS[type], L = towerLadder(type, x, z, rot), H = T.half, t = 0.12, rh = 1.05, out = [{ x0: x - H, x1: x + H, z0: z - H, z1: z + H, h: T.deck, kind: 'deck', climbH: T.deck + 0.4, ladN: [L.nx, L.nz] }];
    const rail = (x0, x1, z0, z1) => out.push({ x0, x1, z0, z1, y0: T.deck, lift: T.deck, h: rh, kind: 'rail' });   // lift keeps the railing up on the deck once the tower's base height is added
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const lad = nx === L.nx && nz === L.nz;
      if (nx) { const xe = x + nx * (H - t / 2); rail(xe - t / 2, xe + t / 2, z - H, z + H); }
      else { const ze = z + nz * (H - t / 2); rail(x - H, x + H, ze - t / 2, ze + t / 2); } void lad; }   // a bar closes the ladder opening too: the ladder is climbed with Space and F, never walked off
    return out;
  }
  /* animal pens and breeding. Every tamable animal is male or female and starts life young (age 0 to 1, grown at 1).
     A pen keeps its animals as records, feeds them from its feed box, and breeds them: hens lay eggs (fertile only with a rooster),
     mammals need a grown male and female. Times are in game days (W.dayLen seconds). */
  const PEN_MEAT = ['game_meat', 'venison', 'lion_meat', 'horse_meat', 'skinned_rabbit', 'plucked_chicken'];
  const BREED = {
    chicken: { pen: 'chicken_coop', m: 'Rooster', f: 'Hen', y: 'Chick', mP: 0.35, grow: 1.5, eat: 1, food: ['wheat', 'wheat_seed', 'berries'], lay: 0.5, hatch: 1 },
    rabbit: { pen: 'rabbit_hutch', m: 'Buck', f: 'Doe', y: 'Kit', mP: 0.5, grow: 1, eat: 1, food: ['carrot', 'wheat', 'berries'], mate: 0.25, gest: 0.75, litter: [2, 4] },
    deer: { pen: 'deer_paddock', m: 'Buck', f: 'Doe', y: 'Fawn', mP: 0.45, grow: 2.5, eat: 2, food: ['berries', 'carrot', 'wheat'], mate: 0.4, gest: 2, litter: [1, 1] },
    horse: { pen: 'stable', m: 'Stallion', f: 'Mare', y: 'Foal', mP: 0.45, grow: 3, eat: 3, food: ['carrot', 'onion', 'wheat'], mate: 0.5, gest: 3, litter: [1, 1] },
    lion: { pen: 'lion_den', m: 'Lion', f: 'Lioness', y: 'Cub', mP: 0.4, grow: 2.5, eat: 2, food: PEN_MEAT, mate: 0.5, gest: 2, litter: [1, 3] },
    wolf: { pen: 'kennel', m: 'Wolf', f: 'She-wolf', y: 'Pup', mP: 0.5, grow: 2, eat: 2, food: PEN_MEAT, mate: 0.4, gest: 1.5, litter: [1, 3] }
  };
  // layout in the pen's own space (the gate side faces +z): the house [x0, z0, x1, z1, height], the yard the animals roam in [x0, z0, x1, z1], the fence height
  const PENS = {
    chicken_coop: { sp: 'chicken', cap: 10, hx: 1.9, hz: 1.7, fence: 0.95, house: [-1.9, -1.7, 0.2, -0.6, 1.8], yard: [-1.65, -0.35, 1.65, 1.45] },
    rabbit_hutch: { sp: 'rabbit', cap: 10, hx: 1.6, hz: 1.5, fence: 0.7, house: [-1.6, -1.5, 1.6, -0.8, 1.3], yard: [-1.4, -0.55, 1.4, 1.3] },
    kennel: { sp: 'wolf', cap: 6, hx: 2.4, hz: 2.2, fence: 1.4, house: [-2.4, -2.2, -0.8, -0.9, 1.4], yard: [-2.1, -0.6, 2.1, 1.95] },
    deer_paddock: { sp: 'deer', cap: 6, hx: 3.2, hz: 3.2, fence: 1.8, house: [-3.2, -3.2, 0.2, -2.1, 2.3], yard: [-2.85, -1.75, 2.85, 2.85] },
    stable: { sp: 'horse', cap: 4, hx: 3.6, hz: 3.4, fence: 1.4, house: [-3.6, -3.4, 3.6, -1.4, 3.2], yard: [-3.15, -0.95, 3.15, 3.05] },
    lion_den: { sp: 'lion', cap: 4, hx: 3.0, hz: 3.0, fence: 2.0, house: [-3.0, -3.0, -0.4, -1.5, 2.0], yard: [-2.6, -1.2, 2.6, 2.6] }
  };
  /* ready-made houses: one site builds the whole thing from ordinary pieces (so doors, windows, bedrooms and settlers all work as usual).
     Plans are in the house's own space: u across (w cells), v deep (d cells), the front with the door at v = d; furniture in metres from the centre */
  const PREFABS = {
    cabin: { w: 2, d: 2, mat: 'log', roof: 'shed', door: 1, furn: [['bed', -1.6, -1.25, Math.PI], ['nightstand', -0.85, -1.95, 0], ['rug', 0.15, 0.2, Math.PI / 2], ['table', -1.35, 1.25, 0], ['chair', -0.45, 1.3, -Math.PI / 2], ['lamp_stand', 1.85, -1.85, 0]] },
    cottage: { w: 2, d: 3, mat: 'log', roof: 'gable', door: 1, furn: [['bed', -1.6, -2.45, Math.PI], ['nightstand', -0.85, -3.15, 0], ['rug', 0.1, -0.6, 0], ['table', -1.3, 1.6, 0], ['chair', -0.4, 1.65, -Math.PI / 2], ['bench', -1.3, 2.55, 0], ['lamp_stand', 1.85, -3.05, 0], ['candle_stand', -1.95, 0.4, 0]] },
    brick_house: { w: 3, d: 2, mat: 'brick', roof: 'gable', door: 1, furn: [['bed', -2.8, -1.25, Math.PI], ['nightstand', -2.05, -1.95, 0], ['wardrobe', 3.25, -0.6, -Math.PI / 2], ['bookshelf', 0.3, -2.05, 0], ['rug', -0.2, 0.1, Math.PI / 2], ['table', -2.4, 1.25, 0], ['chair', -1.5, 1.3, -Math.PI / 2], ['lamp_stand', 3.15, -2.0, 0], ['candle_stand', 2.0, 1.95, 0]] }
  };
  const PREFAB_K = 0.9;   // a kit costs 90% of building the pieces one by one
  function prefabPlan(key) {
    const P = PREFABS[key], M = P.mat === 'brick' ? 'brick' : 'log', edges = [];
    for (let u = 0; u < P.w; u++) { edges.push({ u, v: P.d, o: 'h', kind: u === P.door ? 'doorway' : 'window' }); edges.push({ u, v: 0, o: 'h', kind: P.w >= 3 && u === 1 ? 'window' : 'wall' }); }
    for (let v = 0; v < P.d; v++) for (const u of [0, P.w]) edges.push({ u, v, o: 'v', kind: v === Math.floor(P.d / 2) ? 'window' : 'wall' });
    for (const e of edges) { e.type = M + '_' + e.kind; e.flip = (e.o === 'h' && e.v === 0) || (e.o === 'v' && e.u === 0); }
    const hw = P.w * GRID / 2, hd = P.d * GRID / 2, doorX = (P.door + 0.5) * GRID - hw;
    return { P, floor: M + '_floor', roofMat: M === 'brick' ? 'tile' : 'thatch', edges, hw, hd, doorX, sign: { lx: doorX + 0.95, lz: hd + 0.4, rot: 0 } };
  }
  for (const [k, B] of Object.entries(BUILDS)) if (B.prefab) {   // the kit's price: every piece and piece of furniture, less 10%
    const L = prefabPlan(B.prefab), n = {}, add = (t, m = 1) => { for (const [i, q] of Object.entries(BUILDS[t].needs)) n[i] = (n[i] || 0) + q * m; };
    add(L.floor, L.P.w * L.P.d); for (const e of L.edges) add(e.type); add(L.roofMat === 'tile' ? 'tile_roof' : 'log_roof', L.P.w * L.P.d); for (const f of L.P.furn) add(f[0]); add('settle_sign'); add('log_steps');
    for (const i in n) n[i] = Math.max(1, Math.round(n[i] * PREFAB_K)); B.needs = n; }
  // where a house goes: its frame puts floor square (0,0) in the right place for a house centred on x,z facing rot
  function prefabFrame(type, x, z, rot, id) { const L = prefabPlan(BUILDS[type].prefab), c = Math.cos(rot), s = Math.sin(rot), lx = GRID / 2 - L.hw, lz = GRID / 2 - L.hd; return newFrame(id || 'F0', x + lx * c + lz * s, z - lx * s + lz * c, rot); }
  // the floor level for a house here: the highest ground under it, with foundations down to the lowest
  function prefabLevel(type, x, z, rot) { const L = prefabPlan(BUILDS[type].prefab), c = Math.cos(rot), s = Math.sin(rot); let lo = 1e9, hi = -1e9;
    for (let a = -1; a <= 1; a += 0.25) for (let b = -1; b <= 1; b += 0.25) { const lx = a * L.hw, lz = b * L.hd, h = terrainH(x + lx * c + lz * s, z - lx * s + lz * c); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (lo < WL + 0.05) return { y: null, why: 'wet' }; if (hi - lo > LEVEL.down) return { y: null, why: 'low' }; return { y: +hi.toFixed(2), lo, why: '' }; }
  /* lights you build: where the flame sits, how bright, whether it is an open fire (smoke and sparks), lamp colour */
  const LIGHTS = {
    torch_pole: { y: 2.15, i: 1.5, fire: 1 }, twin_torch: { y: 2.25, i: 2.0, fire: 1 }, iron_torch: { y: 1.75, i: 1.6, fire: 1 },
    stone_brazier: { y: 1.3, i: 2.6, fire: 1 }, iron_brazier: { y: 1.2, i: 2.4, fire: 1 }, hanging_brazier: { y: 1.95, i: 2.4, fire: 1, ox: 0.85 },
    lamp_post: { y: 2.3, i: 1.8, col: 0xffd08a }, lamp_stand: { y: 1.45, i: 1.3, col: 0xffc878 }, candle_stand: { y: 1.3, i: 1.0, col: 0xffc070 }, firefly_lamp: { y: 0.16, i: 0.75, col: 0xc8f060, soft: 1 }
  };
  const quarterTurn = type => !!(TOWERS[type] || PENS[type]);
  function penBoxes(type, x, z, rot) {
    const P = PENS[type], r = towerRot(rot), t = 0.06, [a0, b0, a1, b1, hh] = P.house, L = [{ x0: a0, z0: b0, x1: a1, z1: b1, h: hh, kind: 'pen' }];
    L.push({ x0: -P.hx, x1: P.hx, z0: P.hz - t, z1: P.hz + t, h: P.fence, kind: 'fence' }, { x0: -P.hx, x1: P.hx, z0: -P.hz - t, z1: -P.hz + t, h: P.fence, kind: 'fence' });
    L.push({ x0: -P.hx - t, x1: -P.hx + t, z0: -P.hz, z1: P.hz, h: P.fence, kind: 'fence' }, { x0: P.hx - t, x1: P.hx + t, z0: -P.hz, z1: P.hz, h: P.fence, kind: 'fence' });
    const c = Math.round(Math.cos(r)), sn = Math.round(Math.sin(r));   // quarter turns keep boxes square to the world, so no need to cut them up
    return L.map(b => { const xa = x + b.x0 * c + b.z0 * sn, za = z - b.x0 * sn + b.z0 * c, xb = x + b.x1 * c + b.z1 * sn, zb = z - b.x1 * sn + b.z1 * c; return Object.assign({}, b, { x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: Math.min(za, zb), z1: Math.max(za, zb) }); });
  }
  // a point in the pen's yard (u, v from 0 to 1) in world space
  function penYardPt(type, x, z, rot, u, v) { const P = PENS[type], r = towerRot(rot), c = Math.cos(r), s = Math.sin(r), [a0, b0, a1, b1] = P.yard, lx = a0 + (a1 - a0) * u, lz = b0 + (b1 - b0) * v; return { x: x + lx * c + lz * s, z: z - lx * s + lz * c }; }
  // what an animal is called: Hen, Rooster, Chick; Mare, Stallion, Foal
  function animalTitle(sp, sex, ag) { const B = BREED[sp]; if (!B) return (SPECIES[sp] || { name: sp }).name; return ag != null && ag < 1 ? B.y : sex === 'm' ? B.m : B.f; }
  // how big a young animal is drawn and how tough it is
  const youngScale = ag => ag == null || ag >= 1 ? 1 : 0.42 + 0.58 * Math.max(0, ag);
  function upkeepHours(stash, up, max = 999) { const s = Object.assign({}, stash); let n = 0; for (; n < max; n++) { const p = upkeepPay(s, up); if (!p.ok) break; for (const k in p.take) s[k] -= p.take[k]; } return n; }
  function upkeepFor(types) {
    const u = { gold_coin: 4, log: 0, stone: 0, fiber: 2 };
    for (const t of types) { const B = BUILDS[t]; if (!B || t === 'claim_tower' || t === 'guard_post') continue;
      if (B.piece === 'plot') u.fiber += 0.25; else if (B.piece) { if (B.mat === 'brick' || B.mat === 'tile') { u.stone += 0.35; u.gold_coin += 0.15; } else { u.log += 0.2; u.gold_coin += 0.1; } }
      else if (t === 'town_banner') u.gold_coin += 5; else if (t === 'campfire') { } else if (t === 'bed') u.gold_coin += 1; else u.gold_coin += 1; }
    for (const k in u) u[k] = Math.ceil(u[k] * UPKEEP_K - 1e-9); return u;   // everything costs 40% of the old rate
  }
  const BUILD_ANYWHERE = { campfire: 1, wagon: 1, firefly_lamp: 1 };
  /* how much battering a wall, fence, door or gate takes before it comes down (0: it cannot be broken). Doors and gates are the strongest part of a wall, so a locked house is real protection. */
  function structHp(type) { const B = BUILDS[type]; if (!B) return 0; if (B.piece === 'pal') return type === 'palisade_ring' ? 6000 : B.pal && B.pal.gate ? 4000 : 10000; if (B.piece !== 'edge') return 0; const door = B.shape === 'doorway' || B.shape === 'gate', tall = B.h > 2; return Math.round((door ? (tall ? 2040 : 510) : (tall ? 6000 : 600)) * (B.mat === 'brick' ? 2.2 : 1)); }   // walls are far tougher than the doors and gates in them: the way in is through the door
  const isDoorPiece = type => { const B = BUILDS[type]; return !!B && (B.shape === 'doorway' || B.shape === 'gate' || !!(B.pal && B.pal.gate)); };
  const WAGON = { tongue: 2.0, horseBack: 0.9, footMul: 0.72, horseMul: 0.8 };

  /* what NPCs leave behind: coins, then a few rolls from a weighted pool [id, min, max, weight]; always = [id, min, max, chance] */
  const DROPS = {   // mostly ingredients (fiber, raw meat, grain, ore); finished food, bandages and iron are rare, so crafting them still matters
    bandit: { coins: { silver_coin: [4, 14, 1], gold_coin: [1, 3, 0.4] }, rolls: [1, 3], pool: [['arrow_crude', 2, 4, 3], ['feather', 2, 5, 3], ['fiber', 2, 4, 3], ['wheat', 1, 3, 1.5], ['game_meat', 1, 2, 1.5], ['skinned_rabbit', 1, 1, 1], ['bandage', 1, 1, 0.4], ['jerky', 1, 1, 0.3]] },
    archer: { coins: { silver_coin: [3, 10, 1], gold_coin: [1, 2, 0.3] }, rolls: [2, 3], pool: [['arrow_feather', 2, 5, 4], ['arrow_crude', 2, 5, 2], ['bolt_feather', 2, 4, 2], ['feather', 3, 7, 4], ['fiber', 2, 3, 1.5], ['plucked_chicken', 1, 1, 1], ['egg', 1, 2, 1], ['arrow_iron', 1, 3, 0.4], ['bandage', 1, 1, 0.3]] },
    mage: { coins: { silver_coin: [6, 16, 1], gold_coin: [1, 3, 0.7] }, rolls: [1, 3], pool: [['mushroom', 1, 3, 2], ['onion', 1, 2, 2], ['carrot', 1, 3, 2], ['berries', 2, 4, 2], ['fiber', 2, 3, 1.5], ['feather', 2, 4, 1], ['vegetable_soup', 1, 1, 0.3], ['bandage', 1, 1, 0.3]] },
    guard: { coins: { silver_coin: [5, 15, 1], gold_coin: [1, 2, 0.4] }, rolls: [1, 2], pool: [['bolt_feather', 2, 5, 3], ['bolt_iron', 1, 3, 2], ['fiber', 2, 4, 2], ['iron_ore', 1, 2, 1], ['wheat', 1, 3, 1.5], ['venison', 1, 1, 1], ['bandage', 1, 1, 0.4], ['bread', 1, 1, 0.3]] },
    townsfolk: { coins: { silver_coin: [1, 8, 0.8] }, rolls: [0, 2], pool: [['wheat', 1, 3, 3], ['egg', 1, 2, 2], ['berries', 2, 5, 2], ['carrot', 1, 3, 2], ['onion', 1, 2, 1], ['fiber', 1, 3, 1], ['bread', 1, 1, 0.4]] },
    zombie: { coins: { silver_coin: [1, 4, 0.6], gold_coin: [1, 1, 0.08] }, always: [['undead_essence', 1, 2, 0.75], ['essence_i1', 1, 1, 0.07]], rolls: [0, 1], pool: [['feather', 1, 3, 1], ['fiber', 1, 2, 1]] },
    ghost: { coins: { silver_coin: [3, 9, 0.8], gold_coin: [1, 2, 0.2] }, always: [['essence_i2', 1, 1, 0.1], ['undead_essence', 1, 2, 0.4]], rolls: [0, 1], pool: [['fiber', 1, 2, 1], ['mushroom', 1, 2, 1]] },
    spectre: { coins: { silver_coin: [6, 14, 1], gold_coin: [1, 3, 0.4] }, always: [['essence_i3', 1, 1, 0.13], ['undead_essence', 1, 3, 0.5]], rolls: [1, 2], pool: [['onion', 1, 2, 1], ['carrot', 1, 2, 1], ['fiber', 2, 3, 1], ['bandage', 1, 1, 0.2]] },
    wraith: { coins: { silver_coin: [8, 18, 1], gold_coin: [2, 5, 0.7] }, always: [['essence_i4', 1, 1, 0.16], ['undead_essence', 2, 3, 0.6]], rolls: [1, 2], pool: [['game_meat', 1, 2, 1], ['arrow_iron', 2, 5, 1], ['iron_ore', 1, 3, 1], ['smoked_venison', 1, 1, 0.2]] },
    abomination: { coins: { gold_coin: [4, 10, 1] }, always: [['essence_i5', 1, 1, 0.22], ['undead_essence', 3, 5, 1]], rolls: [2, 3], pool: [['game_meat', 2, 3, 1], ['fiber', 3, 5, 1], ['iron_ore', 2, 4, 1], ['rabbit_stew', 1, 1, 0.2], ['bandage', 1, 2, 0.3]] }
  };
  /* bosses: their trophy plus supplies, in a bag at the body */
  const BOSS_BAG = { coins: { gold_coin: [10, 20, 1] }, rolls: [3, 4], pool: [['game_meat', 2, 4, 2], ['venison', 2, 3, 2], ['fiber', 4, 8, 3], ['iron_ore', 3, 6, 3], ['coal', 3, 6, 2], ['arrow_iron', 4, 8, 2], ['bolt_iron', 3, 6, 1], ['iron_ball', 4, 8, 1], ['bandage', 1, 2, 0.6], ['rabbit_stew', 1, 1, 0.4]] };
  function rollDrops(D, R) {
    R = R || Math.random; const out = new Map(), add = (id, n) => { if (n > 0 && ITEMS[id]) out.set(id, (out.get(id) || 0) + n); }, ri = (a, b) => a + Math.floor(R() * (b - a + 1));
    for (const id in D.coins || {}) { const [a, b, ch] = D.coins[id]; if (R() < ch) add(id, ri(a, b)); }
    for (const [id, a, b, ch] of D.always || []) if (R() < ch) add(id, ri(a, b));
    const pool = (D.pool || []).filter(p => ITEMS[p[0]]), tot = pool.reduce((s, p) => s + p[3], 0); const n = D.rolls ? ri(D.rolls[0], D.rolls[1]) : 0;
    for (let i = 0; i < n && tot > 0; i++) { let r = R() * tot; for (const p of pool) { r -= p[3]; if (r <= 0) { add(p[0], ri(p[1], p[2])); break; } } }
    return [...out].map(([id, n]) => ({ id, n }));
  }
  /* hunger: 100 = full; drops ~1 point a minute standing still, faster when you sprint */
  const HUNGER = { start: 85, drain: 100 / 2400, perFood: 1.5, stages: [
    { at: 50, name: 'Fed', sta: 0, dmg: 0, speed: 0 },
    { at: 25, name: 'Hungry', sta: -0.25, dmg: 0, speed: 0, msg: 'You are getting hungry. Stamina recovers more slowly.' },
    { at: 10, name: 'Starving', sta: -0.5, dmg: -0.15, speed: -0.06, msg: 'You are starving: weaker, slower, and short of breath. Eat something.' },
    { at: 0, name: 'Famished', sta: -0.7, dmg: -0.3, speed: -0.15, hurt: 0.5, floor: 0.2, msg: 'You are famished and wasting away. Eat now!' }] };
  const SWIM = { tread: 6, dmg: 0.75 };
  /* ---------------- levels, attributes and cards ---------------- */
  // every effect is a "mod": fractions unless noted (hp is flat health)
  const MOD_TEXT = {
    dmg: ['all damage', '%'], melee: ['melee damage', '%'], ranged: ['bow and crossbow damage', '%'], gun: ['flintlock damage', '%'], magic: ['spell damage', '%'],
    res: ['less damage taken', '%'], hp: ['max health', ''], sta: ['stamina regen', '%'], mana: ['mana regen', '%'], speed: ['move speed', '%'],
    draw: ['bow draw speed', '%'], reload: ['reload speed', '%'], atk: ['attack speed', '%'], cdr: ['shorter spell cooldowns', '%'], cost: ['cheaper spells', '%'],
    block: ['cheaper blocking', '%'], knock: ['knockback', '%'], bleed: ['slower bleeding', '%'], leech: ['of melee damage heals you', '%'], hunger: ['slower hunger', '%'],
    sprint: ['cheaper sprinting and rolling', '%'], keep: ['more arrows recovered', '%'], save: ['chance to not use ammo', '%'], xp: ['experience', '%'], heal: ['healing received', '%'],
    fire: ['fire spell damage', '%'], storm: ['lightning damage', '%'], frost: ['longer freezes', '%'], force: ['force push strength', '%'], kdres: ['chance to shrug off knockdowns', '%'],
    hold: ['less stamina to hold a drawn bow', '%'], price: ['cheaper recruiting', '%'], comp: ['companion health and damage', '%'], flag: ['shorter criminal flag', '%'],
    shield: ['of damage taken drains mana instead', '%'], rage: ['melee damage below 40% health', '%'], exec: ['damage to foes below 30% health', '%'], beast: ['damage to animals and monsters', '%'],
    far: ['ranged damage beyond 15 m', '%'], party: ['XP shared with your party', '%'], band: ['faster bandaging', '%']
  };
  const BASE_ATTR = 5;
  const ATTRS = {
    str: { name: 'Strength', short: 'STR', per: { melee: 0.03, knock: 0.04, block: 0.02, hp: 2 }, desc: 'Melee damage, knockback, cheaper blocking, a little health.' },
    con: { name: 'Constitution', short: 'CON', per: { hp: 6, res: 0.01, bleed: 0.04, hunger: 0.03 }, desc: 'Health, toughness, slower bleeding and hunger.' },
    dex: { name: 'Dexterity', short: 'DEX', per: { ranged: 0.03, draw: 0.03, reload: 0.03, atk: 0.02, speed: 0.006 }, desc: 'Ranged damage, draw and reload speed, attack speed, a little move speed.' },
    int: { name: 'Intelligence', short: 'INT', per: { magic: 0.04, cost: 0.02, cdr: 0.02, xp: 0.01 }, desc: 'Spell damage, cheaper and faster spells, a little experience.' },
    wis: { name: 'Wisdom', short: 'WIS', per: { mana: 0.05, heal: 0.03, sta: 0.02, hunger: 0.02 }, desc: 'Mana regen, healing received, stamina regen, slower hunger.' },
    chr: { name: 'Charisma', short: 'CHR', per: { price: 0.03, comp: 0.04, flag: 0.04, party: 0.05 }, desc: 'Cheaper recruiting, stronger companions, shorter criminal flag, more XP for your party.' }
  };
  const CLASSES = {
    fighter: { name: 'Fighter', desc: 'Steel and grit. Fighter cards make melee, armor and stamina stronger.', mods: { melee: 0.1, hp: 10, block: 0.1 } },
    ranger: { name: 'Ranger', desc: 'Bows, crossbows and powder. Ranger cards make ranged combat, speed and survival stronger.', mods: { ranged: 0.1, gun: 0.05, draw: 0.05, speed: 0.03 } },
    mage: { name: 'Mage', desc: 'Wands and will. Mage cards make spells, mana and healing stronger.', mods: { magic: 0.1, mana: 0.15, cost: 0.05 } },
    rogue: { name: 'Rogue', desc: 'Quick blades and dirty tricks. Rogue cards make you faster, deadlier against wounded foes and harder to pin down.', mods: { atk: 0.08, speed: 0.04, exec: 0.1 } },
    paladin: { name: 'Paladin', desc: 'Holy steel. Paladin cards make you tougher, hit harder and heal better.', mods: { melee: 0.06, res: 0.05, heal: 0.1 } },
    cleric: { name: 'Cleric', desc: 'Faith and mending. Cleric cards make healing, mana and protection stronger.', mods: { heal: 0.2, mana: 0.15, magic: 0.05 } }
  };
  const CARDS = {
    // fighter
    brawler: { deck: 'fighter', name: "Brawler's Grip", mods: { melee: 0.12 } }, ironhide: { deck: 'fighter', name: 'Iron Hide', mods: { res: 0.08 } },
    secondbreath: { deck: 'fighter', name: 'Deep Lungs', mods: { sta: 0.2 } }, shieldwall: { deck: 'fighter', name: 'Shieldwall', mods: { block: 0.25 } },
    heavyhands: { deck: 'fighter', name: 'Heavy Hands', mods: { knock: 0.25, melee: 0.04 } }, thickblood: { deck: 'fighter', name: 'Thick Blood', mods: { bleed: 0.3, hp: 10 } },
    berserker: { deck: 'fighter', name: 'Berserker', mods: { rage: 0.25 } }, quickstrikes: { deck: 'fighter', name: 'Quick Strikes', mods: { atk: 0.1 } },
    bulwark: { deck: 'fighter', name: 'Bulwark', mods: { hp: 25 } }, executioner: { deck: 'fighter', name: 'Executioner', mods: { exec: 0.25 } },
    bloodthirst: { deck: 'fighter', name: 'Bloodthirst', mods: { leech: 0.06 } }, surefoot: { deck: 'fighter', name: 'Sure-footed', mods: { kdres: 0.4 } },
    marathon: { deck: 'fighter', name: 'Marathon', mods: { sprint: 0.25 } }, veteran: { deck: 'fighter', name: 'Veteran', mods: { dmg: 0.05, res: 0.04 } },
    // ranger
    steadyaim: { deck: 'ranger', name: 'Steady Aim', mods: { ranged: 0.15 } }, quickdraw: { deck: 'ranger', name: 'Quick Draw', mods: { draw: 0.15 } },
    nimble: { deck: 'ranger', name: 'Nimble Fingers', mods: { reload: 0.15 } }, fletcher: { deck: 'ranger', name: "Fletcher's Luck", mods: { keep: 0.25 } },
    fleet: { deck: 'ranger', name: 'Fleet-footed', mods: { speed: 0.06 } }, deadeye: { deck: 'ranger', name: 'Deadeye', mods: { far: 0.2 } },
    lightstep: { deck: 'ranger', name: 'Light Step', mods: { sprint: 0.2, speed: 0.02 } }, hunter: { deck: 'ranger', name: 'Hunter', mods: { beast: 0.25 } },
    survivor: { deck: 'ranger', name: 'Survivor', mods: { hunger: 0.25, heal: 0.05 } }, strongarms: { deck: 'ranger', name: 'Strong Arms', mods: { hold: 0.4 } },
    evasion: { deck: 'ranger', name: 'Evasion', mods: { res: 0.06, sprint: 0.1 } }, medic: { deck: 'ranger', name: 'Field Medic', mods: { heal: 0.3, band: 0.3 } },
    pouch: { deck: 'ranger', name: 'Ammo Pouch', mods: { save: 0.3 } }, powder: { deck: 'ranger', name: 'Powder Monkey', mods: { gun: 0.15, reload: 0.1 } },
    // mage
    focus: { deck: 'mage', name: 'Arcane Focus', mods: { magic: 0.15 } }, deepwell: { deck: 'mage', name: 'Deep Well', mods: { mana: 0.25 } },
    quickcast: { deck: 'mage', name: 'Quick Casting', mods: { cdr: 0.15 } }, frugal: { deck: 'mage', name: 'Frugal Magic', mods: { cost: 0.15 } },
    pyro: { deck: 'mage', name: 'Pyromancer', mods: { fire: 0.25 } }, stormcall: { deck: 'mage', name: 'Stormcaller', mods: { storm: 0.25 } },
    frostbind: { deck: 'mage', name: 'Frostbinder', mods: { frost: 0.4 } }, forcemaster: { deck: 'mage', name: 'Forcemaster', mods: { force: 0.3 } },
    healgift: { deck: 'mage', name: "Healer's Gift", mods: { heal: 0.25 } }, manashield: { deck: 'mage', name: 'Mana Shield', mods: { shield: 0.15 } },
    scholar: { deck: 'mage', name: 'Scholar', mods: { xp: 0.15 } }, ward: { deck: 'mage', name: 'Arcane Ward', mods: { res: 0.06, mana: 0.1 } },
    // rogue
    backstab: { deck: 'rogue', name: 'Backstab', mods: { exec: 0.25 } }, swift: { deck: 'rogue', name: 'Swift Blades', mods: { atk: 0.12 } }, shadowstep: { deck: 'rogue', name: 'Shadowstep', mods: { speed: 0.06, sprint: 0.15 } },
    slippery: { deck: 'rogue', name: 'Slippery', mods: { evade: 0.06 } }, cutthroat: { deck: 'rogue', name: 'Cutthroat', mods: { melee: 0.12 } }, bleeder: { deck: 'rogue', name: 'Opportunist', mods: { rage: 0.2, melee: 0.04 } },
    pickpocket: { deck: 'rogue', name: 'Silver Tongue', mods: { price: 0.15, flag: 0.25 } }, tumble: { deck: 'rogue', name: 'Tumbler', mods: { sprint: 0.25 } }, poisoner: { deck: 'rogue', name: 'Poisoner', mods: { dmg: 0.06 } },
    thrower: { deck: 'rogue', name: 'Light Fingers', mods: { save: 0.25, keep: 0.2 } }, hardtokill: { deck: 'rogue', name: 'Hard to Kill', mods: { hp: 15, bleed: 0.25 } }, nightblade: { deck: 'rogue', name: 'Nightblade', mods: { melee: 0.06, atk: 0.06 } },
    // paladin
    zeal: { deck: 'paladin', name: 'Zeal', mods: { melee: 0.12 } }, aegis: { deck: 'paladin', name: 'Aegis', mods: { res: 0.08 } }, devotion: { deck: 'paladin', name: 'Devotion', mods: { heal: 0.2, hp: 10 } },
    bastion: { deck: 'paladin', name: 'Bastion', mods: { block: 0.3 } }, crusader: { deck: 'paladin', name: 'Crusader', mods: { hp: 25 } }, judgement: { deck: 'paladin', name: 'Judgement', mods: { exec: 0.2, knock: 0.15 } },
    steadfast: { deck: 'paladin', name: 'Steadfast', mods: { kdres: 0.4 } }, oath: { deck: 'paladin', name: 'Oath of Mercy', mods: { leech: 0.04 } }, vigil: { deck: 'paladin', name: 'Vigil', mods: { sta: 0.2 } },
    holyfire: { deck: 'paladin', name: 'Holy Fire', mods: { magic: 0.15, melee: 0.04 } }, purity: { deck: 'paladin', name: 'Purity', mods: { bleed: 0.4, hunger: 0.2 } }, champion: { deck: 'paladin', name: 'Champion', mods: { dmg: 0.05, res: 0.04 } },
    // cleric
    mending: { deck: 'cleric', name: 'Mending', mods: { heal: 0.25 } }, prayer: { deck: 'cleric', name: 'Prayer', mods: { mana: 0.25 } }, sanctuary: { deck: 'cleric', name: 'Sanctuary', mods: { res: 0.07 } },
    grace: { deck: 'cleric', name: 'Grace', mods: { cdr: 0.12 } }, temperance: { deck: 'cleric', name: 'Temperance', mods: { cost: 0.15 } }, smiter: { deck: 'cleric', name: 'Wrath', mods: { magic: 0.15 } },
    shepherd: { deck: 'cleric', name: 'Shepherd', mods: { comp: 0.2, party: 0.15 } }, fasting: { deck: 'cleric', name: 'Fasting', mods: { hunger: 0.3 } }, halo: { deck: 'cleric', name: 'Halo', mods: { hp: 20 } },
    blessing: { deck: 'cleric', name: 'Blessing', mods: { sta: 0.15, mana: 0.1 } }, martyr: { deck: 'cleric', name: 'Martyr', mods: { heal: 0.1, res: 0.04 } }, pilgrim: { deck: 'cleric', name: 'Pilgrim', mods: { speed: 0.04, hunger: 0.1 } },
    battlemage: { deck: 'mage', name: 'Battle Mage', mods: { melee: 0.1, magic: 0.08 } }, ley: { deck: 'mage', name: 'Leyline', mods: { mana: 0.12, cdr: 0.06 } }
  };
  const MOD_NEG = { res: 'more damage taken', bleed: 'faster bleeding', hunger: 'faster hunger', block: 'costlier blocking', cost: 'costlier spells', cdr: 'longer spell cooldowns', sprint: 'costlier sprinting and rolling', price: 'pricier recruiting', flag: 'longer criminal flag', hold: 'more stamina to hold a drawn bow', keep: 'fewer arrows recovered', frost: 'shorter freezes', evade: 'chance to evade hits' };
  const describeMods = m => Object.entries(m || {}).filter(([k, v]) => Math.abs(v) > 1e-9 && MOD_TEXT[k]).map(([k, v]) => { const [t, u] = MOD_TEXT[k], neg = v < 0 && MOD_NEG[k]; const n = u === '%' ? Math.round(Math.abs(v) * 100) + '%' : Math.round(Math.abs(v)); return (neg ? '+' : v > 0 ? '+' : '-') + n + ' ' + (neg || t); }).join(', ');
  for (const id in CARDS) CARDS[id].desc = describeMods(CARDS[id].mods);
  const XPL = { max: 60, need: L => Math.round(80 * Math.pow(L, 1.6)), handSize: 5, flips: 3,
    kill: { bandit: 30, archer: 30, mage: 40, guard: 35, knight: 400, zombie: 18, ghost: 30, spectre: 45, wraith: 70, abomination: 150, civ: 5, player: 60, rabbit: 4, chicken: 3, deer: 10, horse: 12, lion: 40, boss: 400 },
    act: { tree: 8, rock: 6, ore: 2, harvest: 1, craft: 3, build: 4, tame: 25, cook: 2 } };
  /* sum every source of mods: attributes (relative to 5), class, cards, and anything extra (race, abilities) */
  /* Whetstones and enchantment runes. Monsters drop them: tougher ones drop the better kinds, and the lesser kinds more often.
     At an anvil a whetstone goes onto a weapon and a rune onto a piece of armour, and leaves it with one bonus picked by chance (its strength set by the tier).
     Doing it again replaces the bonus with a new roll. The bonus works while the thing is worn or held. */
  const ENCH_ALL = t => { const k = t >= 5 ? 3 : t >= 3 ? 2 : 1, o = {}; for (const a in ATTRS) for (const x in ATTRS[a].per) o[x] = (o[x] || 0) + ATTRS[a].per[x] * k; return [o, `+${k} to every attribute`]; };
  const ENCH = {
    whetstone: [
      { id: 'keen', name: 'Keen', w: 3, roll: t => [{ melee: 0.03 * t, ranged: 0.03 * t }, `+${3 * t}% weapon damage`] },
      { id: 'swift', name: 'Swift', w: 3, roll: t => [{ atk: 0.03 * t, draw: 0.03 * t, reload: 0.03 * t }, `+${3 * t}% attack, draw and reload speed`] },
      { id: 'brutal', name: 'Brutal', w: 2, roll: t => [{ knock: 0.08 * t, melee: 0.015 * t }, `+${8 * t}% knockback, +${+(1.5 * t).toFixed(1)}% melee damage`] },
      { id: 'arcane', name: 'Arcane', w: 2, roll: t => [{ magic: 0.04 * t, cost: 0.015 * t }, `+${4 * t}% spell damage, spells ${+(1.5 * t).toFixed(1)}% cheaper`] },
      { id: 'balanced', name: 'Balanced', w: 1.5, roll: ENCH_ALL }
    ],
    rune: [
      { id: 'vital', name: 'of Vitality', w: 3, roll: t => [{ hp: 8 * t }, `+${8 * t} health`] },
      { id: 'ward', name: 'of Warding', w: 3, roll: t => [{ res: 0.012 * t }, `${+(1.2 * t).toFixed(1)}% less damage taken`] },
      { id: 'fleet', name: 'of Fleetness', w: 2, roll: t => [{ speed: 0.012 * t }, `+${+(1.2 * t).toFixed(1)}% move speed`] },
      { id: 'vigor', name: 'of Vigor', w: 2, roll: t => [{ sta: 0.05 * t }, `+${5 * t}% stamina regen`] },
      { id: 'mend', name: 'of Mending', w: 2, roll: t => [{ heal: 0.04 * t, bleed: 0.04 * t }, `+${4 * t}% healing received, slower bleeding`] },
      { id: 'insight', name: 'of Insight', w: 1.5, roll: t => [{ xp: 0.02 * t, mana: 0.04 * t }, `+${2 * t}% experience, +${4 * t}% mana regen`] },
      { id: 'might', name: 'of Might', w: 1.5, roll: ENCH_ALL }
    ],
    /* a rune on a quiver gives an archer's power instead of an armour bonus */
    quiver: [
      { id: 'hawk', name: 'of the Hawk', w: 3, roll: t => [{ draw: 0.04 * t, ranged: 0.03 * t }, `+${4 * t}% draw speed, +${3 * t}% bow damage`] },
      { id: 'plenty', name: 'of Plenty', w: 2.5, roll: t => [{ save: 0.08 * t }, `${8 * t}% of shots use no arrow`] },
      { id: 'flame', name: 'of Flame', w: 2, roll: t => [{ qfire: 0.12 * t }, `${12 * t}% of your arrows set what they hit alight`] },
      { id: 'frost', name: 'of Frost', w: 2, roll: t => [{ qfrost: 0.12 * t }, `${12 * t}% of your arrows slow what they hit by 35% for 3 s`] },
      { id: 'volley', name: 'of the Volley', w: 2, roll: t => [{ qvolley: 0.06 * t }, `${6 * t}% chance to loose a second arrow for free`] }
    ]
  };
  const ENCH_RARITY = ['', 'Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'], ENCH_COL = ['', '#c8c8c0', '#7ad07a', '#6aa8ff', '#c07aff', '#ffb040'];
  const enchKind = id => /^whetstone_\d$/.test(id) ? 'whetstone' : /^rune_\d$/.test(id) ? 'rune' : null;
  /* what a stone can go on: whetstones on anything held as a weapon, runes on anything worn as armour or on the back (not packs, rings or necklaces) */
  function enchFits(stoneId, targetId) { const k = enchKind(stoneId), d = ITEMS[targetId]; if (!k || !d || !d.slot) return false; if (k === 'whetstone') return (d.slot === 'main' || d.slot === 'off') && !!WEAPONS[targetId]; return ['head', 'chest', 'legs', 'feet', 'hands', 'back', 'quiver'].includes(d.slot) && !PACKS[targetId]; }
  function enchRoll(stoneId, R, targetId) { const k = enchKind(stoneId); if (!k) return null; R = R || Math.random; const t = +stoneId.slice(-1), L = ENCH[targetId === 'quiver' && k === 'rune' ? 'quiver' : k], tot = L.reduce((a, q) => a + q.w, 0); let r = R() * tot, E = L[0]; for (const q of L) { r -= q.w; if (r <= 0) { E = q; break; } } const [mods, desc] = E.roll(t); return { k: E.id, t, name: E.name, desc, mods }; }
  const enchName = (id, en) => { const n = (ITEMS[id] || { name: id }).name; return !en ? n : en.name.startsWith('of ') ? n + ' ' + en.name : en.name + ' ' + n; };
  /* what a slain creature of this tier leaves: a chance of one stone; of those it can leave (its tier and below), the lesser ones come up more often */
  function enchDrop(tier, R) { R = R || Math.random; const T = Math.max(1, Math.min(5, tier | 0)); if (R() > 0.05 + 0.045 * T) return null; let tot = 0; for (let k = 1; k <= T; k++) tot += T - k + 1.5; let r = R() * tot, pickK = 1; for (let k = 1; k <= T; k++) { r -= T - k + 1.5; if (r <= 0) { pickK = k; break; } } return (R() < 0.5 ? 'whetstone_' : 'rune_') + pickK; }
  function calcMods(p, extra) {
    const m = {}; const add = (o, k = 1) => { for (const x in o || {}) m[x] = (m[x] || 0) + o[x] * k; };
    if (p) { for (const a in ATTRS) add(ATTRS[a].per, ((p.attrs && p.attrs[a]) != null ? p.attrs[a] : BASE_ATTR) - BASE_ATTR); if (p.cls && CLASSES[p.cls]) add(CLASSES[p.cls].mods); for (const id of p.cards || []) if (CARDS[id]) add(CARDS[id].mods);
      for (const id of p.stars || []) { const st = GALAXY.stars[id]; if (!st) continue; if (st.mods) add(st.mods); if (st.attrs) for (const a in st.attrs) add(ATTRS[a].per, st.attrs[a]); if (st.kind === 'class' && st.cls !== p.cls && CLASSES[st.cls]) add(CLASSES[st.cls].mods); } }
    for (const e of extra || []) add(e);
    if (m.res) m.res = Math.min(0.6, m.res); if (m.cdr) m.cdr = Math.min(0.6, m.cdr); if (m.cost) m.cost = Math.min(0.7, m.cost); if (m.shield) m.shield = Math.min(0.5, m.shield);
    return m;
  }
  /* ---------------- races and abilities ---------------- */
  Object.assign(MOD_TEXT, { evade: ['chance to evade hits', '%'], regen: ['health per second', ''], jump: ['jump height', '%'], weak: ['less damage dealt', '%'] });
  for (const id in CARDS) CARDS[id].desc = describeMods(CARDS[id].mods);   // again, now that every effect has its wording (Slippery had none)
  const RACES = {
    human: { name: 'Human', attrs: { str: 5, con: 5, dex: 5, int: 5, wis: 5, chr: 5 }, mods: { xp: 0.1 }, scale: 1, abil: ['resolve', 'rally'], desc: 'Adaptable and quick to learn. +10% XP.' },
    elf: { name: 'Elf', attrs: { str: 4, con: 4, dex: 7, int: 5, wis: 5, chr: 5 }, mods: { draw: 0.1, speed: 0.03 }, scale: 1.06, ears: 'long', skins: [0xf3dcc8, 0xe8d0b4, 0xd9bc98, 0xc8b49c], abil: ['elf_focus', 'fey_step'], desc: 'Graceful archers with sharp eyes.' },
    dwarf: { name: 'Dwarf', attrs: { str: 6, con: 7, dex: 4, int: 5, wis: 5, chr: 3 }, mods: { res: 0.06, kdres: 0.25, speed: -0.04 }, scale: 0.82, wide: 1.18, skins: [0xe8b8a0, 0xd8a088, 0xc08870, 0x9a6a50], abil: ['stoneskin', 'stubborn'], desc: 'Short, broad and hard to knock over.' },
    orc: { name: 'Orc', attrs: { str: 8, con: 7, dex: 4, int: 3, wis: 4, chr: 4 }, mods: { melee: 0.05 }, scale: 1.1, wide: 1.1, tusks: 1, skins: [0x6a8a4a, 0x5a7a3a, 0x7a8a50, 0x4f6a3a], abil: ['orc_str', 'orc_tough'], desc: 'Brutal strength and a thick hide.' },
    goblin: { name: 'Goblin', attrs: { str: 3, con: 4, dex: 8, int: 6, wis: 4, chr: 5 }, mods: { speed: 0.06, sprint: 0.15, hp: -15 }, scale: 0.75, ears: 'wide', skins: [0x8a9a3a, 0x9aa050, 0x7a8a30, 0xa0a860], abil: ['scurry', 'dirty_trick'], desc: 'Small, fast and sneaky.' },
    halfling: { name: 'Halfling', attrs: { str: 3, con: 5, dex: 6, int: 5, wis: 5, chr: 6 }, mods: { price: 0.1, keep: 0.1, hp: -15 }, scale: 0.72, abil: ['lucky', 'snack'], desc: 'Tiny, charming and very lucky.' },
    giant: { name: 'Giant', attrs: { str: 9, con: 9, dex: 3, int: 3, wis: 4, chr: 2 }, mods: { hp: 40, speed: -0.08 }, scale: 1.38, wide: 1.1, abil: ['slam', 'boulder'], desc: 'Huge and slow. Shakes the ground.' },
    centaur: { name: 'Centaur', attrs: { str: 7, con: 6, dex: 6, int: 4, wis: 5, chr: 2 }, mods: { speed: 0.14, sprint: 0.15, hp: 35, res: 0.05 }, scale: 1.18, legs: 0x6a4a30, abil: ['charge', 'rear'], desc: 'Born to run. Tramples anything in the way. Wears two body pieces and two leg pieces, and can offer other players a ride (hold F on them).' },
    reptilian: { bald: 1, name: 'Reptilian', attrs: { str: 6, con: 6, dex: 6, int: 4, wis: 5, chr: 3 }, mods: { res: 0.04, bleed: 0.2 }, scale: 1.02, swim: 1, skins: [0x4a7a4a, 0x3a6a5a, 0x6a7a3a, 0x5a8a6a], abil: ['shed', 'tail_whip'], desc: 'Scaled hide and cold patience. Swims without tiring.' },
    frogfolk: { bald: 1, name: 'Frogman', attrs: { str: 4, con: 5, dex: 7, int: 5, wis: 6, chr: 3 }, mods: { jump: 0.45 }, scale: 0.92, swim: 1, skins: [0x5a9a4a, 0x3a8a6a, 0x7aa05a, 0x4a7a3a], abil: ['leap', 'tongue'], desc: 'Huge jumps. Swims without tiring. Lost limbs grow back on their own.' },
    troglodyte: { bald: 1, name: 'Troglodyte', attrs: { str: 7, con: 7, dex: 5, int: 3, wis: 5, chr: 3 }, mods: { res: 0.05 }, scale: 0.96, wide: 1.1, skins: [0x7a7a70, 0x6a6a64, 0x8a8478, 0x5a5a54], abil: ['stench', 'cave_rage'], desc: 'Cave-dwelling brutes with an awful stink.' },
    undead: { bald: 1, name: 'Undead', attrs: { str: 5, con: 6, dex: 4, int: 6, wis: 6, chr: 3 }, mods: { bleed: 0.8, heal: -0.3 }, nohunger: 1, scale: 1, skins: [0xb8b4a0, 0xa8a48e, 0x9a9e8a, 0xc4bca6], abil: ['deathsdoor', 'bone_chill'], desc: 'Never hungry and barely bleeds, but heals poorly. Zombies leave you alone.' },
    vampire: { name: 'Vampire', attrs: { str: 6, con: 5, dex: 6, int: 5, wis: 4, chr: 4 }, mods: { leech: 0.04, speed: 0.03 }, townBan: 1, scale: 1.02, skins: [0xece4e4, 0xe0d8dc, 0xd4ccd4, 0xc8bcc4], abil: ['bite', 'consume'], desc: 'Drinks from the living and the dead. Banned from town: the guards attack vampires there.' },
    werewolf: { name: 'Werewolf', attrs: { str: 7, con: 6, dex: 6, int: 3, wis: 5, chr: 3 }, mods: {}, night: { melee: 0.1, speed: 0.08 }, scale: 1.04, abil: ['wolf', 'howl'], desc: 'Stronger at night. Abilities only work at night. In Wolf Form the town guards attack you on sight.' }
  };
  /* body plans: bone length factors (leg, torso, arm, head, foot), shoulder/hip width, limb bulk, and overall size */
  const BODY = {
    human: { sc: 1 },
    elf: { sc: 1.04, leg: 1.08, arm: 1.05, head: 0.94, wide: 0.88, girth: 0.82 },
    dwarf: { sc: 0.98, leg: 0.58, torso: 0.92, arm: 0.82, head: 1.15, foot: 1.2, wide: 1.45, girth: 1.4 },
    halfling: { sc: 0.8, leg: 0.74, torso: 0.82, arm: 0.84, head: 1.22, foot: 1.5, wide: 0.95, girth: 0.95 },
    goblin: { sc: 0.82, leg: 0.78, torso: 0.82, arm: 1.18, head: 1.32, foot: 1.25, wide: 0.78, girth: 0.72, hunch: 0.25 },
    orc: { sc: 1.08, torso: 1.12, arm: 1.1, wide: 1.3, girth: 1.3 },
    giant: { sc: 1.3, leg: 1.05, torso: 1.1, arm: 1.1, head: 0.88, wide: 1.32, girth: 1.42 },
    troglodyte: { sc: 0.98, leg: 0.84, arm: 1.22, head: 1.08, wide: 1.25, girth: 1.25, hunch: 0.3 },
    reptilian: { sc: 1, torso: 1.05, head: 1.05, wide: 0.95, girth: 0.95, tail: 1 },
    frogfolk: { sc: 0.9, leg: 0.84, torso: 0.9, arm: 0.95, head: 1.25, foot: 1.5, wide: 1.15, girth: 1.08 },
    undead: { sc: 1, arm: 1.05, head: 0.92, wide: 0.8, girth: 0.6, hunch: 0.14, skel: 1 },
    vampire: { sc: 1.02, leg: 1.05, head: 0.95, wide: 0.95, girth: 0.85 },
    werewolf: { sc: 1 }, wolf: { sc: 1.18, torso: 1.15, arm: 1.18, head: 1.12, foot: 1.45, wide: 1.3, girth: 1.3, hunch: 0.3, tail: 1 },
    centaur: { sc: 1, torso: 1.05, arm: 1.05, wide: 1.1, girth: 1.05, horse: 1 },
    zombie: { sc: 1, arm: 1.06, girth: 0.9, hunch: 0.22 },
    ghost: { sc: 1.04, girth: 0.85, arm: 1.05, ghost: 0xbfd8ff, alpha: 0.42, noLegs: 1, float: 0.45 },
    spectre: { sc: 1.2, girth: 0.78, arm: 1.22, head: 1.05, ghost: 0x2c2f44, alpha: 0.62, noLegs: 1, float: 0.55, eyes: 0x60e8ff },
    wraith: { sc: 1.12, girth: 0.9, arm: 1.1, hunch: 0.15, noLegs: 1, float: 0.2, robe: 0x141218, eyes: 0xff3020 },
    warden: { sc: 1.55, leg: 1.02, torso: 1.1, arm: 1.12, head: 0.95, wide: 1.3, girth: 1.25, hunch: 0.1, eyes: 0x8af0ff },
    warden_pale: { sc: 1.6, torso: 1.1, arm: 1.2, head: 0.95, wide: 1.2, girth: 1.0, ghost: 0xcfe4ff, alpha: 0.5, noLegs: 1, float: 0.5, eyes: 0xe8f6ff },
    warden_hollow: { sc: 1.6, leg: 1.05, torso: 1.1, arm: 1.25, head: 1.0, wide: 1.15, girth: 0.95, hunch: 0.12, robe: 0x1c1826, eyes: 0xb08aff },
    warden_hunger: { sc: 1.7, leg: 1.12, torso: 1.12, arm: 1.3, head: 0.9, wide: 1.1, girth: 0.82, hunch: 0.3, eyes: 0xff3020 },
    warden_bloat: { sc: 1.7, leg: 0.85, torso: 1.05, arm: 1.1, head: 0.9, wide: 1.8, girth: 1.95, hunch: 0.08, eyes: 0xc8ff60 },
    abomination: { sc: 1.55, leg: 0.88, torso: 1.1, arm: 1.3, head: 0.72, wide: 1.6, girth: 1.75, hunch: 0.35 }
  };
  const bodyOf = (race, wolf) => { const b = BODY[wolf ? 'wolf' : race] || BODY.human; return { sc: b.sc || 1, leg: b.leg || 1, torso: b.torso || 1, arm: b.arm || 1, head: b.head || 1, foot: b.foot || 1, wide: b.wide || 1, girth: b.girth || 1, hunch: b.hunch || 0, tail: b.tail || 0, horse: b.horse || 0, ghost: b.ghost || 0, alpha: b.alpha || 1, noLegs: b.noLegs || 0, float: b.float || 0, eyes: b.eyes || 0, robe: b.robe || 0 }; };
  /* how high a race's shoulders are (where arrows leave the bow), and how tall it stands, relative to a human */
  const raceH = (race, wolf) => { const b = bodyOf(race, wolf); return b.horse ? 1.55 : b.sc * (0.85 * b.leg + 0.5 * b.torso) / 1.35; };
  const ABIL = {
    // class abilities (Z)
    second_wind: { name: 'Second Wind', cd: 90, desc: 'Heal 30% of your health, refill stamina and stop bleeding.' },
    vanish: { name: 'Vanish', cd: 60, dur: 6, desc: 'Turn invisible for 6 s. Enemies lose track of you. Attacking breaks it.' },
    blink: { name: 'Teleport', cd: 25, mana: 25, range: 10, desc: 'Teleport up to 10 m toward your cursor.' },
    triple: { name: 'Triple Shot', cd: 15, desc: 'With a bow: loose three full-strength arrows in a fan toward your cursor (uses up to 3 arrows).' },
    smite: { name: 'Smite', cd: 12, dmg: 28, desc: 'A holy blow on whoever is in front of you: heavy damage (double against undead, vampires and wolves) and a knockdown.' },
    heal_circle: { name: 'Healing Circle', cd: 40, mana: 30, r: 4, dur: 6, desc: 'A circle of light at your feet for 6 s that heals you and your allies inside it (6 health a second).' },
    // racial abilities (X and T)
    rally: { name: 'Rally', cd: 60, r: 12, dur: 10, desc: 'You and allies within 12 m deal 10% more damage and recover stamina 30% faster for 10 s.' },
    fey_step: { name: 'Fey Step', cd: 15, range: 6, desc: 'Step through the air up to 6 m toward your cursor. Walls stop it.' },
    stubborn: { name: 'Stubborn', cd: 45, dur: 10, mods: { kdres: 1, block: 0.5 }, desc: 'Cannot be knocked down, and blocking costs half the stamina, for 10 s.' },
    dirty_trick: { name: 'Dirty Trick', cd: 25, r: 4, dur: 4, desc: 'Throw grit in the faces of enemies in front of you (4 m): they stagger and deal 25% less damage for 4 s.' },
    snack: { name: 'Second Breakfast', cd: 60, desc: 'Pull a snack from a pocket: heal 20% and sate 25 hunger.' },
    boulder: { name: 'Boulder Toss', cd: 20, dmg: 30, desc: 'Hurl a boulder at your cursor. Knocks down whoever it hits.' },
    rear: { name: 'Rear Up', cd: 15, r: 2.4, dmg: 20, desc: 'Rear and lash out with your hooves: knocks down and hurts everyone in front of you.' },
    tail_whip: { name: 'Tail Whip', cd: 12, r: 2.3, dmg: 12, desc: 'Spin and sweep your tail: knocks back and hurts everyone around you.' },
    tongue: { name: 'Tongue Lash', cd: 15, range: 7, desc: 'Lash out with your tongue and yank someone up to 7 m away to you, staggered. Small prey (fish, insects, squirrels, wild rabbits and chickens) is swallowed whole, which feeds and heals you.' },
    cave_rage: { name: 'Cave Rage', cd: 50, dur: 10, mods: { melee: 0.25, res: 0.15 }, desc: '+25% melee damage and 15% less damage taken for 10 s.' },
    bone_chill: { name: 'Bone Chill', cd: 35, r: 5, dur: 6, desc: 'Enemies within 5 m are chilled: 40% slower and deal 15% less damage for 6 s.' },
    resolve: { name: 'Resolve', cd: 60, dur: 6, mods: { res: 0.25 }, desc: 'Get up from a knockdown, stop bleeding, and take 25% less damage for 6 s.' },
    elf_focus: { name: 'Elven Focus', cd: 60, dur: 10, mods: { draw: 0.5, ranged: 0.15 }, desc: 'Draw bows 50% faster and do 15% more ranged damage for 10 s.' },
    stoneskin: { name: 'Stoneskin', cd: 60, dur: 6, mods: { res: 0.5, speed: -0.2 }, desc: 'Take 50% less damage but move 20% slower for 6 s.' },
    orc_str: { name: 'Orc Strength', cd: 60, dur: 15, attrs: { str: 4 }, desc: '+4 STR for 15 s.' },
    orc_tough: { name: 'Orc Toughness', cd: 60, dur: 15, attrs: { con: 4 }, desc: '+4 CON for 15 s.' },
    scurry: { name: 'Scurry', cd: 30, dur: 5, mods: { speed: 0.4, sprint: 0.5 }, desc: 'Move 40% faster for 5 s.' },
    lucky: { name: 'Lucky', cd: 45, dur: 5, mods: { evade: 0.5 }, desc: 'Half of all hits miss you for 5 s.' },
    slam: { name: 'Ground Slam', cd: 30, r: 3.4, dmg: 15, desc: 'Knock down everyone within 3.4 m.' },
    charge: { name: 'Trample', cd: 25, desc: 'Charge forward, knocking down and hurting anyone in your path.' },
    shed: { name: 'Shed Skin', cd: 60, dur: 5, mods: { regen: 5 }, desc: 'Stop bleeding and regenerate 25 health over 5 s.' },
    leap: { name: 'Leap', cd: 10, desc: 'A huge leap: high into the air and far forward in a great arc. No fall damage.' },
    stench: { name: 'Stench', cd: 40, r: 5, dur: 6, desc: 'Enemies within 5 m stagger and deal 25% less damage for 6 s.' },
    deathsdoor: { name: "Death's Door", cd: 90, dur: 8, mods: { undying: 1 }, desc: 'You cannot drop below 1 health for 8 s.' },
    bite: { name: 'Bite', cd: 8, dmg: 18, desc: 'Grab whoever is in front of you and sink your teeth into their neck (1 s). Heals you for all the damage dealt.' },
    consume: { name: 'Consume', cd: 6, desc: 'Lift a fresh body and drink from it (3 s): heal 35%, sate your hunger, and gain a Blood stack (+4% melee damage, +5 max health, +1% lifesteal each, up to 10) that lasts until you die.' },
    wolf: { name: 'Wolf Form', cd: 90, dur: 30, night: 1, mods: { melee: 0.3, speed: 0.2, res: 0.1, regen: 2 }, desc: 'Night only. Turn into a wolf until dawn (press again to change back): +30% melee damage, +20% speed, 10% less damage taken, regenerate.' },
    howl: { name: 'Howl', cd: 40, r: 12, dur: 8, night: 1, desc: 'Night only. Enemies within 12 m deal 20% less damage and allies 10% more, for 8 s.' }
  };
  /* ================= THE GALAXY: one spiral arm per class, a hundred stars on each =================
     Stars are bought with star points (1 a level, 3 every fifth level, 10 at 60). A star can be taken when a star it is linked to is yours.
     The first class star is free; a second class arm opens at level 5, a third at 20, then 35, 45 and 55.
     Skill stars grant abilities you slot into Z (and Y, U once a Discipline star opens them). */
  const SKILLS = {
    // fighter
    dual_strike: { name: 'Dual Strike', cd: 8, fx: 'strike', n: 2, dmg: 16, gap: 0.18, ico: '⚔', desc: 'Two fast strikes on whoever is in front of you.' },
    shield_bash: { name: 'Shield Bash', cd: 12, fx: 'cone', r: 2.2, arc: 0.5, dmg: 10, stagger: 1, ico: '⛨', desc: 'Slam forward: hurts and staggers everyone in front of you.' },
    war_cry: { name: 'War Cry', cd: 45, fx: 'buff', allies: 10, dur: 10, mods: { dmg: 0.12, res: 0.08 }, ico: '📯', desc: 'You and allies within 10 m deal 12% more damage and take 8% less for 10 s.' },
    whirlwind: { name: 'Whirlwind', cd: 14, fx: 'nova', r: 2.6, dmg: 20, ico: '🌀', desc: 'Spin with your weapon out: hurts everyone within 2.6 m.' },
    iron_skin: { name: 'Iron Skin', cd: 45, fx: 'buff', dur: 6, mods: { res: 0.35, kdres: 1 }, ico: '🛡', desc: 'Take 35% less damage and cannot be knocked down for 6 s.' },
    cleave: { name: 'Cleave', cd: 10, fx: 'cone', r: 2.8, arc: 0.2, dmg: 30, ico: '🪓', desc: 'A huge sweeping blow across everything in front of you.' },
    earthshaker: { name: 'Earthshaker', cd: 30, fx: 'nova', r: 4, dmg: 26, kd: 1, ico: '💥', desc: 'Strike the ground: hurts and knocks down everyone within 4 m.' },
    last_stand: { name: 'Last Stand', cd: 120, fx: 'buff', dur: 7, mods: { undying: 1, melee: 0.3 }, ico: '✊', desc: 'For 7 s you cannot drop below 1 health and deal 30% more melee damage.' },
    stone_fist: { name: 'Stone Fist', cd: 14, fx: 'strike', n: 1, dmg: 24, kd: 1, ico: '🪨', desc: 'A crushing blow that knocks your foe off their feet.' },
    // ranger
    volley: { name: 'Volley', cd: 14, fx: 'ring', r: 3, t: 0.9, dmg: 18, ico: '➶', desc: 'Loose arrows high: they rain down on a 3 m circle at your cursor.' },
    snare_trap: { name: 'Snare', cd: 18, fx: 'ring', r: 2.5, t: 0.6, dmg: 6, slow: 0.6, sdur: 4, ico: '⛓', desc: 'Throw a snare at your cursor: everyone caught is slowed 60% for 4 s.' },
    piercing_shot: { name: 'Piercing Shot', cd: 10, fx: 'proj', proj: 'arrow', sp: 60, dmg: 36, ico: '➹', desc: 'A single heavy arrow, fast and hard-hitting. Needs no ammunition.' },
    evasive_leap: { name: 'Evasive Leap', cd: 10, fx: 'dash', back: 1, sp: 13, dur: 0.35, ico: '↶', desc: 'Spring backwards out of reach.' },
    hunters_focus: { name: "Hunter's Focus", cd: 40, fx: 'buff', dur: 10, mods: { ranged: 0.25, draw: 0.3 }, ico: '🎯', desc: '+25% ranged damage and 30% faster draw for 10 s.' },
    camouflage: { name: 'Camouflage', cd: 50, fx: 'hide', dur: 5, ico: '🍃', desc: 'Blend into the land: invisible for 5 s. Attacking breaks it.' },
    rain_of_arrows: { name: 'Rain of Arrows', cd: 35, fx: 'ring', r: 5, t: 1.4, dmg: 34, ico: '☔', desc: 'A storm of arrows on a 5 m circle at your cursor.' },
    call_of_the_wild: { name: 'Call of the Wild', cd: 70, fx: 'buff', allies: 12, dur: 12, mods: { speed: 0.15, sta: 0.3, ranged: 0.1 }, ico: '🐺', desc: 'You and allies within 12 m move 15% faster, recover stamina 30% faster and shoot 10% harder for 12 s.' },
    primal_roar: { name: 'Primal Roar', cd: 35, fx: 'nova', r: 6, dmg: 0, weak: 0.25, wdur: 6, self: { speed: 0.12 }, sdur: 6, ico: '🦁', desc: 'Roar: enemies within 6 m deal 25% less damage for 6 s and you run 12% faster.' },
    // mage
    fireball: { name: 'Fireball', cd: 6, mana: 25, fx: 'proj', proj: 'fire', sp: 22, dmg: 38, ico: '🔥', desc: 'Hurl a ball of fire at your cursor. It sets what it hits alight.' },
    frost_nova: { name: 'Frost Nova', cd: 16, mana: 25, fx: 'nova', r: 4, dmg: 10, slow: 0.6, sdur: 4, ico: '❄', desc: 'A burst of cold: hurts and slows everyone within 4 m by 60% for 4 s.' },
    chain_lightning: { name: 'Chain Lightning', cd: 9, mana: 20, fx: 'lightning', ico: '⚡', desc: 'Call lightning down at your cursor. It leaps between nearby foes.' },
    arcane_missiles: { name: 'Arcane Missiles', cd: 8, mana: 20, fx: 'proj', proj: 'ice', n: 3, spread: 0.12, sp: 30, dmg: 14, ico: '✶', desc: 'Three bolts of force fanned toward your cursor.' },
    mana_shield: { name: 'Mana Shield', cd: 40, mana: 20, fx: 'buff', dur: 10, mods: { shield: 0.35 }, ico: '🔮', desc: 'Your mana soaks up 35% of the damage you take for 10 s.' },
    flame_wave: { name: 'Flame Wave', cd: 12, mana: 30, fx: 'cone', r: 4, arc: 0.3, dmg: 26, fire: 1, ico: '🌋', desc: 'A wave of fire in front of you. Burns what it touches.' },
    meteor: { name: 'Meteor', cd: 40, mana: 50, fx: 'ring', r: 3.5, t: 1.3, dmg: 70, fire: 1, kd: 1, ico: '☄', desc: 'Call a meteor down on your cursor: huge damage, fire and knockdown in 3.5 m.' },
    haste: { name: 'Haste', cd: 90, mana: 40, fx: 'buff', allies: 10, dur: 10, mods: { cdr: 0.3, speed: 0.1 }, ico: '⏳', desc: 'You and allies within 10 m cast 30% faster and move 10% faster for 10 s.' },
    // rogue
    flurry: { name: 'Flurry', cd: 7, fx: 'strike', n: 3, dmg: 12, wdmg: 0.6, kind: 'pierce', gap: 0.12, ico: '✦', desc: 'Three lightning-quick stabs on whoever is in front of you, each for 60% of your weapon\'s damage (at least 12). They find the gaps in armor.' },
    shadowstep: { name: 'Shadowstep', cd: 12, fx: 'tp', range: 7, ico: '👣', desc: 'Step through the shadows up to 7 m toward your cursor.' },
    poison_blade: { name: 'Poisoned Blade', cd: 35, fx: 'buff', dur: 12, mods: { melee: 0.15, exec: 0.25 }, ico: '🧪', desc: '+15% melee damage and much deadlier blows on the wounded for 12 s.' },
    smoke_bomb: { name: 'Smoke Bomb', cd: 30, fx: 'nova', r: 4, dmg: 0, weak: 0.3, wdur: 5, hide: 2, ico: '💨', desc: 'Enemies within 4 m deal 30% less damage for 5 s, and you vanish for 2 s.' },
    fan_of_knives: { name: 'Fan of Knives', cd: 12, fx: 'proj', proj: 'arrow', n: 5, spread: 0.18, sp: 40, dmg: 10, ico: '🔪', desc: 'Throw five knives in a fan toward your cursor.' },
    backflip: { name: 'Backflip', cd: 8, fx: 'dash', back: 1, sp: 12, dur: 0.3, ico: '↺', desc: 'Flip backwards out of harm.' },
    assassinate: { name: 'Assassinate', cd: 20, fx: 'strike', n: 1, dmg: 30, exec: 2.5, ico: '🗡', desc: 'A killing thrust: triple damage on a foe below a third of their health.' },
    blade_dance: { name: 'Blade Dance', cd: 25, fx: 'nova', r: 2.4, dmg: 16, self: { speed: 0.2, evade: 0.15 }, sdur: 5, ico: '💃', desc: 'Whirl through the crowd: hurts everyone within 2.4 m, then move faster and dodge more for 5 s.' },
    blood_drain: { name: 'Blood Drain', cd: 16, fx: 'strike', n: 1, dmg: 22, drain: 0.6, ico: '🩸', desc: 'Tear at the foe in front of you and drink: heals you for 60% of the damage.' },
    // paladin
    judgment: { name: 'Judgment', cd: 9, fx: 'strike', n: 1, dmg: 26, evil: 2, ico: '⚖', desc: 'A righteous blow: double damage against the undead, vampires and wolves.' },
    divine_shield: { name: 'Divine Shield', cd: 45, fx: 'buff', dur: 4, mods: { res: 0.6 }, ico: '✴', desc: 'Take 60% less damage for 4 s.' },
    hammer_throw: { name: 'Hammer Throw', cd: 10, fx: 'proj', proj: 'boulder', sp: 22, dmg: 26, ico: '🔨', desc: 'Hurl a blessed hammer at your cursor. Knocks down whoever it hits.' },
    lay_on_hands: { name: 'Lay on Hands', cd: 75, fx: 'heal', pct: 0.5, ico: '🙌', desc: 'Heal 50% of your health at once.' },
    consecrate: { name: 'Consecrate', cd: 30, fx: 'ring', self: 1, r: 3.5, t: 0.3, dmg: 18, fire: 1, circle: 1, ico: '☀', desc: 'Hallow the ground around you: burns your foes and heals you and your allies who stand in it.' },
    aura_of_courage: { name: 'Aura of Courage', cd: 50, fx: 'buff', allies: 12, dur: 12, mods: { res: 0.12, kdres: 0.5 }, ico: '🔆', desc: 'You and allies within 12 m take 12% less damage and stand firmer for 12 s.' },
    holy_charge: { name: 'Holy Charge', cd: 18, fx: 'dash', sp: 15, dur: 0.5, dmg: 22, ico: '🐎', desc: 'Charge forward in a blaze of light, knocking down and hurting anyone in your path.' },
    avenging_wrath: { name: 'Avenging Wrath', cd: 120, fx: 'buff', dur: 12, mods: { melee: 0.3, heal: 0.3, res: 0.1 }, ico: '👼', desc: 'For 12 s: +30% melee damage, 30% more healing and 10% less damage taken.' },
    // cleric
    holy_light: { name: 'Holy Light', cd: 15, mana: 25, fx: 'heal', pct: 0.25, allies: 6, ico: '✨', desc: 'Heal yourself and allies within 6 m for 25% of their health.' },
    sacred_flame: { name: 'Sacred Flame', cd: 8, mana: 15, fx: 'ring', r: 2, t: 0.5, dmg: 22, fire: 1, ico: '🕯', desc: 'Holy fire falls on a 2 m circle at your cursor.' },
    purify: { name: 'Purify', cd: 25, mana: 15, fx: 'heal', pct: 0.1, allies: 6, cleanse: 1, ico: '💧', desc: 'Stop bleeding, burning, slows and weakness on you and allies within 6 m, and heal them a little.' },
    blessing: { name: 'Blessing', cd: 45, mana: 25, fx: 'buff', allies: 10, dur: 15, mods: { dmg: 0.1, sta: 0.25, mana: 0.2 }, ico: '🙏', desc: 'You and allies within 10 m deal 10% more damage and recover stamina and mana faster for 15 s.' },
    sanctuary: { name: 'Sanctuary', cd: 50, mana: 35, fx: 'circle', r: 4, dur: 8, mods: { res: 0.15 }, allies: 6, ico: '⛪', desc: 'A healing circle for 8 s, and you and allies within 6 m take 15% less damage meanwhile.' },
    divine_wrath: { name: 'Divine Wrath', cd: 25, mana: 30, fx: 'nova', r: 5, dmg: 24, evil: 2, ico: '⚡', desc: 'A blast of holy power: hurts everyone within 5 m, double against the undead.' },
    spirit_ward: { name: 'Spirit Ward', cd: 60, mana: 30, fx: 'buff', allies: 8, dur: 12, mods: { shield: 0.3, regen: 3 }, ico: '👻', desc: 'You and allies within 8 m: mana soaks 30% of damage and you regenerate 3 health a second for 12 s.' },
    miracle: { name: 'Miracle', cd: 150, mana: 60, fx: 'heal', pct: 0.6, allies: 12, cleanse: 1, ico: '🌟', desc: 'Heal yourself and every ally within 12 m for 60% and cleanse them.' }
  };
  Object.assign(ABIL, SKILLS);
  const ARM = {
    fighter: { col: '#e0703a', attrs: ['str', 'str', 'con', 'con', 'dex'], pool: [['melee', 0.03], ['hp', 6], ['res', 0.015], ['block', 0.05], ['sta', 0.05], ['knock', 0.06], ['kdres', 0.08], ['atk', 0.02]],
      skills: ['second_wind', 'dual_strike', 'shield_bash', 'war_cry', 'whirlwind', 'iron_skin', 'cleave', 'earthshaker', 'last_stand'],
      notables: [['Iron Will', { res: 0.06, kdres: 0.2 }], ['Hardened', { hp: 20, bleed: 0.15 }], ['Weapon Master', { melee: 0.1, atk: 0.04 }], ['Unbreakable', { block: 0.2, sta: 0.1 }], ['Brute Force', { knock: 0.2, melee: 0.06 }], ['Battle Rhythm', { atk: 0.08, sprint: 0.1 }], ['Bloodletter', { leech: 0.03, rage: 0.1 }], ['Juggernaut', { hp: 30, speed: -0.02, res: 0.05 }], ['Warlord', { dmg: 0.06, party: 0.1 }], ['Grit', { regen: 1, hunger: 0.15 }]],
      key: ['Avatar of War', { melee: 0.2, hp: 50, res: 0.1 }] },
    ranger: { col: '#6ac46a', attrs: ['dex', 'dex', 'wis', 'con', 'str'], pool: [['ranged', 0.03], ['draw', 0.04], ['reload', 0.04], ['speed', 0.01], ['sprint', 0.05], ['far', 0.05], ['keep', 0.05], ['beast', 0.06]],
      skills: ['triple', 'volley', 'snare_trap', 'piercing_shot', 'evasive_leap', 'hunters_focus', 'camouflage', 'rain_of_arrows', 'call_of_the_wild'],
      notables: [['Eagle Eye', { far: 0.2, ranged: 0.05 }], ['Quiver Craft', { save: 0.2, keep: 0.15 }], ['Swift Feet', { speed: 0.05, sprint: 0.15 }], ['Trapper', { beast: 0.25, hunger: 0.1 }], ['Steady Hands', { draw: 0.15, hold: 0.3 }], ['Powder Hands', { gun: 0.12, reload: 0.1 }], ['Woodsman', { hp: 15, regen: 0.5 }], ['Deadeye', { ranged: 0.1 }], ['Pathfinder', { speed: 0.03, sta: 0.15 }], ['Fieldcraft', { band: 0.3, heal: 0.1 }]],
      key: ['Eagle Lord', { ranged: 0.25, far: 0.3, speed: 0.06 }] },
    mage: { col: '#5a8ae8', attrs: ['int', 'int', 'wis', 'wis', 'con'], pool: [['magic', 0.03], ['mana', 0.05], ['cost', 0.02], ['cdr', 0.02], ['fire', 0.05], ['frost', 0.06], ['storm', 0.05], ['force', 0.05]],
      skills: ['blink', 'fireball', 'frost_nova', 'chain_lightning', 'arcane_missiles', 'mana_shield', 'flame_wave', 'meteor', 'haste'],
      notables: [['Arcane Mastery', { magic: 0.1 }], ['Deep Reserves', { mana: 0.25 }], ['Spellweaver', { cdr: 0.08, cost: 0.05 }], ['Pyromancy', { fire: 0.25 }], ['Glaciation', { frost: 0.3 }], ['Thunderhead', { storm: 0.25 }], ['Kinetics', { force: 0.25 }], ['Scholar', { xp: 0.1 }], ['Warding', { shield: 0.1, res: 0.03 }], ['Ley Tap', { mana: 0.1, cdr: 0.05 }]],
      key: ['Archmage', { magic: 0.3, mana: 0.3, cdr: 0.15 }] },
    rogue: { col: '#a86ae0', attrs: ['dex', 'dex', 'chr', 'str', 'int'], pool: [['atk', 0.03], ['exec', 0.05], ['speed', 0.01], ['evade', 0.01], ['sprint', 0.05], ['melee', 0.02], ['price', 0.04], ['flag', 0.06]],
      skills: ['vanish', 'flurry', 'shadowstep', 'poison_blade', 'smoke_bomb', 'fan_of_knives', 'backflip', 'assassinate', 'blade_dance'],
      notables: [['Cutthroat', { exec: 0.2 }], ['Quickblade', { atk: 0.08 }], ['Ghost Step', { evade: 0.04, speed: 0.03 }], ['Fence', { price: 0.15, flag: 0.2 }], ['Opportunist', { melee: 0.08, rage: 0.1 }], ['Acrobat', { sprint: 0.2, jump: 0.15 }], ['Light Fingers', { keep: 0.2, save: 0.15 }], ['Venomous', { dmg: 0.05, exec: 0.1 }], ['Slippery', { evade: 0.05 }], ['Survivor', { hp: 15, bleed: 0.2 }]],
      key: ['Shadow Sovereign', { atk: 0.2, exec: 0.4, evade: 0.08 }] },
    paladin: { col: '#e8c86a', attrs: ['str', 'con', 'wis', 'wis', 'chr'], pool: [['melee', 0.025], ['res', 0.015], ['heal', 0.05], ['hp', 5], ['kdres', 0.06], ['block', 0.04], ['magic', 0.02], ['bleed', 0.06]],
      skills: ['smite', 'judgment', 'divine_shield', 'hammer_throw', 'lay_on_hands', 'consecrate', 'aura_of_courage', 'holy_charge', 'avenging_wrath'],
      notables: [['Zealot', { melee: 0.08, magic: 0.04 }], ['Bulwark of Faith', { res: 0.06, block: 0.1 }], ['Devotion', { heal: 0.15, hp: 10 }], ['Oathkeeper', { kdres: 0.3, sta: 0.1 }], ['Crusader', { hp: 25 }], ['Mercy', { leech: 0.03, heal: 0.05 }], ['Holy Steel', { melee: 0.06, dmg: 0.03 }], ['Pure Heart', { bleed: 0.3, hunger: 0.15 }], ['Herald', { party: 0.15, comp: 0.1 }], ['Steadfast', { res: 0.05, kdres: 0.15 }]],
      key: ['Lightbringer', { res: 0.15, heal: 0.3, melee: 0.12, hp: 30 }] },
    cleric: { col: '#9fd8f0', attrs: ['wis', 'wis', 'int', 'chr', 'con'], pool: [['heal', 0.06], ['mana', 0.05], ['cost', 0.02], ['cdr', 0.015], ['res', 0.01], ['hp', 4], ['party', 0.04], ['comp', 0.04]],
      skills: ['heal_circle', 'holy_light', 'sacred_flame', 'purify', 'blessing', 'sanctuary', 'divine_wrath', 'spirit_ward', 'miracle'],
      notables: [['Mender', { heal: 0.2 }], ['Prayerful', { mana: 0.2 }], ['Temperance', { cost: 0.1 }], ['Grace', { cdr: 0.08 }], ['Shepherd', { comp: 0.2, party: 0.1 }], ['Faithful', { res: 0.05, hp: 10 }], ['Wrathful', { magic: 0.1 }], ['Fasting', { hunger: 0.25 }], ['Halo', { regen: 0.8 }], ['Sanctified', { heal: 0.1, mana: 0.1 }]],
      key: ['Saint', { heal: 0.5, mana: 0.4, regen: 2 }] }
  };
  /* stars only some races can take */
  const RACE_STARS = [
    { races: ['vampire', 'undead'], tag: 'Nightborn', mods: { leech: 0.03, res: 0.04 }, skill: 'blood_drain', arm: 'rogue' },
    { races: ['centaur', 'frogfolk', 'reptilian'], tag: 'Wild Blood', mods: { speed: 0.04, sta: 0.15 }, skill: 'primal_roar', arm: 'ranger' },
    { races: ['dwarf', 'giant', 'orc', 'troglodyte'], tag: 'Stoneblood', mods: { hp: 20, kdres: 0.25 }, skill: 'stone_fist', arm: 'fighter' },
    { races: ['elf', 'halfling', 'goblin'], tag: 'Quicksilver', mods: { evade: 0.04, draw: 0.08 } },
    { races: ['human'], tag: 'Adaptable', mods: { xp: 0.08, dmg: 0.03 } },
    { races: ['werewolf'], tag: 'Moon-touched', mods: { melee: 0.06, regen: 0.5 } }
  ];
  const STAR_LV = [0, 1, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44, 46, 48, 50];
  const GALAXY = (() => {
    const arms = Object.keys(CLASSES), stars = {}, NA = arms.length, SP = 64, R = rng(7177);
    const attrMod = (a, n) => ({ [a]: n });
    arms.forEach((cls, ai) => {
      const A = ARM[cls], id = i => cls + ':' + i, base = ai / NA * Math.PI * 2, pos = t => { const r = 0.17 + 0.81 * t, th = base + t * 3.2; return [Math.cos(th) * r, Math.sin(th) * r]; };
      const lvOf = t => STAR_LV[Math.min(STAR_LV.length - 1, Math.floor(t * STAR_LV.length))];
      let ni = 0, mi = 0, ati = 0, ri = 0;
      const minor = () => { const [k, v] = A.pool[(mi++) % A.pool.length], o = { [k]: v }; return { kind: 'minor', mods: o }; };
      const attr = () => { const a = A.attrs[(ati++) % A.attrs.length]; return { kind: 'attr', attrs: attrMod(a, 1), name: '+1 ' + ATTRS[a].name }; };
      const notable = () => { const [nm, m] = A.notables[(ni++) % A.notables.length]; return { kind: 'notable', name: nm, mods: m }; };
      const raceStar = () => { const RS = RACE_STARS[(ai + ri++) % RACE_STARS.length]; return { kind: 'race', name: RS.tag + ' ' + ['Vigor', 'Instinct', 'Lineage', 'Heritage'][ri % 4], mods: RS.mods, races: RS.races }; };
      // the spine
      const SKILL_AT = [1, 7, 14, 22, 30, 38, 46, 54, 60], SLOT_AT = { 26: 1, 50: 2 }, NOTE_AT = [4, 11, 18, 34, 42, 57];
      for (let i = 0; i < SP; i++) {
        const t = i / (SP - 1); let s;
        if (i === 0) s = { kind: 'class', name: CLASSES[cls].name, cls };
        else if (SKILL_AT.includes(i)) { const sk = A.skills[SKILL_AT.indexOf(i)]; s = { kind: 'skill', skill: sk, name: ABIL[sk].name }; }
        else if (SLOT_AT[i]) s = { kind: 'slot', slot: SLOT_AT[i], name: SLOT_AT[i] === 1 ? 'Second Discipline' : 'Third Discipline' };
        else if (i === SP - 1) s = { kind: 'keystone', name: A.key[0], mods: A.key[1] };
        else if (NOTE_AT.includes(i)) s = notable();
        else s = (i % 3 === 0) ? attr() : minor();
        const [x, y] = pos(t); s.id = id(i); s.arm = cls; s.i = i; s.x = x; s.y = y; s.links = i ? [id(i - 1)] : [];
        s.lvl = s.kind === 'class' ? 0 : s.kind === 'slot' ? (s.slot === 1 ? 15 : 30) : s.kind === 'keystone' ? 50 : (s.kind === 'skill' || s.kind === 'notable') ? Math.max(1, lvOf(t)) : 0;
        if (s.kind === 'skill' && i === 1) s.lvl = 1;
        stars[s.id] = s;
      }
      // side clusters: three stars hanging off the spine, ending in something worth the walk
      let k = SP;
      for (let c = 0; c < 12; c++) {
        const at = 3 + c * 5, root = stars[id(at)], t0 = at / (SP - 1), side = c % 2 ? 1 : -1, [x0, y0] = pos(t0), [x1, y1] = pos(Math.min(1, t0 + 0.02));
        const tx = x1 - x0, ty = y1 - y0, tl = Math.hypot(tx, ty) || 1, nx = -ty / tl * side, ny = tx / tl * side; let prev = root.id;
        for (let j = 0; j < 3; j++) {
          let s; const tip = j === 2;
          const RSK = RACE_STARS.find(q => q.arm === cls);
          if (tip && c === 8 && RSK) { s = { kind: 'skill', skill: RSK.skill, name: ABIL[RSK.skill].name, races: RSK.races }; s.lvl = Math.max(5, lvOf(t0)); }
          else if (tip && (c === 2 || c === 5 || c === 8 || c === 11)) { s = raceStar(); s.lvl = Math.max(5, lvOf(t0)); }
          else if (tip) { s = notable(); s.lvl = Math.max(1, lvOf(t0)); }
          else { s = j === 0 ? attr() : minor(); s.lvl = 0; }
          const d = 0.045 * (j + 1) + R() * 0.008; s.id = id(k++); s.arm = cls; s.i = k - 1; s.x = x0 + nx * d + tx / tl * (R() - 0.5) * 0.02; s.y = y0 + ny * d + ty / tl * (R() - 0.5) * 0.02; s.links = [prev]; stars[s.id] = s; stars[prev].links.push(s.id); prev = s.id;
        }
      }
      for (let i = 1; i < SP; i++) stars[id(i - 1)].links.push(id(i));
    });
    for (const s of Object.values(stars)) { s.cost = s.kind === 'class' ? 1 : 1; if (!s.name) s.name = describeMods(s.mods).replace(/^\+?/, '+').split(',')[0] || 'Star'; s.desc = s.kind === 'skill' ? ABIL[s.skill].desc : s.kind === 'class' ? CLASSES[s.cls].desc : s.kind === 'slot' ? `Opens another skill slot (${s.slot === 1 ? 'Y' : 'U'}).` : describeMods(s.mods || {}) || (s.attrs ? Object.entries(s.attrs).map(([a, n]) => `+${n} ${ATTRS[a].name}`).join(', ') : ''); }
    return { arms, stars, col: Object.fromEntries(arms.map(a => [a, ARM[a].col])) };
  })();
  /* star points earned by a level: 1 a level, 3 at every fifth level to 55, 10 at 60 */
  function starPointsAt(lvl) { let n = 0; for (let L = 2; L <= lvl; L++) n += L === 60 ? 10 : (L % 5 === 0 ? 3 : 1); return n; }
  /* class arms you may open at a level: the first is free, the second needs level 5, then 20, 35, 45, 55 */
  const CLASS_LV = [0, 5, 20, 35, 45, 55];
  /* attribute points from galaxy stars (they count the same as spent points) */
  function starAttrs(p) { const o = {}; for (const id of (p && p.stars) || []) { const st = GALAXY.stars[id]; if (st && st.attrs) for (const k in st.attrs) o[k] = (o[k] || 0) + st.attrs[k]; } return o; }
  function starState(p) {
    const own = new Set(p.stars || []), classes = (p.stars || []).filter(id => GALAXY.stars[id] && GALAXY.stars[id].kind === 'class').length;
    const spent = (p.stars || []).length - (p.sfree || 0), avail = starPointsAt(p.lvl || 1) + (p.sbonus || 0) - spent;
    const slots = 1 + ((p.stars || []).some(id => GALAXY.stars[id] && GALAXY.stars[id].kind === 'slot' && GALAXY.stars[id].slot === 1) ? 1 : 0) + ((p.stars || []).some(id => GALAXY.stars[id] && GALAXY.stars[id].kind === 'slot' && GALAXY.stars[id].slot === 2) ? 1 : 0);
    const skills = new Set(); for (const id of p.stars || []) { const s = GALAXY.stars[id]; if (s && s.kind === 'skill') skills.add(s.skill); }
    return { own, classes, avail, slots, skills };
  }
  /* why a star can't be taken now (null if it can) */
  function starBlock(p, id) {
    const s = GALAXY.stars[id]; if (!s) return 'No such star.'; const st = starState(p); if (st.own.has(id)) return 'Already yours.';
    if (s.races && !s.races.includes(p.race || 'human')) return `Only for ${s.races.map(r => RACES[r] ? RACES[r].name + 's' : r).join(', ')}.`;
    if (s.kind === 'class') { const need = st.classes < CLASS_LV.length ? CLASS_LV[st.classes] : 99; if ((p.lvl || 1) < need) return `Opening another class needs level ${need}.`; if (st.classes > 0 && st.avail < 1) return 'You need a star point.'; return null; }
    if ((p.lvl || 1) < s.lvl) return `Needs level ${s.lvl}.`;
    if (!s.links.some(l => st.own.has(l))) return 'Take a star linked to it first.';
    if (st.avail < s.cost) return 'You need a star point.';
    return null;
  }
  const CLASS_ABIL = { fighter: 'second_wind', rogue: 'vanish', mage: 'blink', ranger: 'triple', paladin: 'smite', cleric: 'heal_circle' };
  const ABIL_KEYS = ['KeyZ', 'KeyX', 'KeyT', 'KeyY', 'KeyU'];
  /* ability slots: Z, then the race's two (X, T), then Y and U once Discipline stars open them; Z, Y and U hold skills from your stars */
  /* the Lane's own levelling: one point a level to level 20, spent on four basic abilities and an ultimate (the last in the kit), each of four ranks.
     A rank can only be taken once the character is of the level it asks for, so nothing is maxed early. */
  const MOBA_LV = { max: 20, basic: [1, 3, 5, 7], ult: [6, 10, 14, 18], need: l => 50 + 30 * l,
    kits: { fighter: ['dual_strike', 'shield_bash', 'whirlwind', 'iron_skin', 'earthshaker'], ranger: ['piercing_shot', 'volley', 'snare_trap', 'evasive_leap', 'rain_of_arrows'], mage: ['fireball', 'frost_nova', 'arcane_missiles', 'mana_shield', 'meteor'],
      rogue: ['flurry', 'shadowstep', 'fan_of_knives', 'backflip', 'assassinate'], paladin: ['judgment', 'hammer_throw', 'divine_shield', 'holy_charge', 'avenging_wrath'], cleric: ['sacred_flame', 'holy_light', 'purify', 'blessing', 'miracle'] } };
  const mobaGate = (i, rank) => (i === 4 ? MOBA_LV.ult : MOBA_LV.basic)[rank];   // the level needed to take the next rank of kit slot i, which now stands at `rank`
  /* an ability as it is at a given rank: each rank hits harder, comes back sooner and lasts longer; the fourth also reaches further */
  const _rk = {};
  function mobaRanked(id, rank) { const key = id + rank; if (_rk[key]) return _rk[key]; const A = ABIL[id], k = Math.max(0, rank - 1), o = Object.assign({}, A);
    if (A.dmg) o.dmg = +(A.dmg * (1 + 0.3 * k)).toFixed(1); if (A.cd) o.cd = +(A.cd * (1 - 0.08 * k)).toFixed(1); if (A.pct) o.pct = +(A.pct * (1 + 0.25 * k)).toFixed(3); if (A.dur) o.dur = +(A.dur * (1 + 0.15 * k)).toFixed(1);
    if (A.mods) { o.mods = {}; for (const q in A.mods) o.mods[q] = A.mods[q] >= 1 ? A.mods[q] : +(A.mods[q] * (1 + 0.2 * k)).toFixed(3); } if (rank >= 4) { if (A.r) o.r = +(A.r * 1.25).toFixed(2); if (A.range) o.range = +(A.range * 1.25).toFixed(1); }
    return (_rk[key] = o); }
  function abilSlots(p) { if (p && p.moba) return p.moba.kit.map(id => (p.moba.rank[id] || 0) > 0 ? id : null).concat((RACES[p.race || 'human'] || RACES.human).abil.slice(0, 2));   /* in the lane: the five kit abilities, then the race's two */ const r = RACES[(p && p.race) || 'human'] || RACES.human, sl = (p && p.slots) || []; const n = p ? starState(p).slots : 1; return [sl[0] || null, r.abil[0] || null, r.abil[1] || null, n > 1 ? sl[1] || null : null, n > 2 ? sl[2] || null : null]; }
  /* docks grow: a short pier, a long pier out to deeper water, and a ship dock with a wide head and a raised stage level with a galleon's deck.
     Every dock has steps up from the bank and a low landing by the water for small boats. Lengths run from the land end (z = -len/2 of the first pier). */
  const DOCK = { len: 8, top: WL + 0.62, base: WL - 2.5, lens: [8, 14, 22], names: ['Dock', 'Long dock', 'Ship dock'], up: [null, { plank: 16 }, { plank: 30 }], stage: 3.0 };
  function dockBoxes(lv) {   // in the dock's own frame, heights above its base
    lv = Math.max(1, Math.min(3, lv || 1)); const D = DOCK, H = D.top - D.base, z0 = -D.len / 2, z1 = z0 + D.lens[lv - 1], L = [{ x0: -1.2, x1: 1.2, z0, z1, h: H, kind: 'floor' }];
    for (let i = 1; i <= 2; i++) L.push({ x0: -1.0, x1: 1.0, z0: z0 - 0.4 * i, z1: z0 - 0.4 * (i - 1), h: H - 0.2 * i, kind: 'floor' });   // steps down to the bank
    L.push({ x0: 1.2, x1: 2.0, z0: z1 - 4.2, z1: z1 - 1.0, h: H - 0.22, kind: 'floor' }, { x0: 2.0, x1: 2.9, z0: z1 - 4.2, z1: z1 - 1.0, h: H - 0.44, kind: 'floor' });   // the landing: two broad steps down to the water
    if (lv >= 3) { L.push({ x0: -3.6, x1: 3.6, z0: z1 - 2.6, z1, h: H, kind: 'floor' });   // the head
      const n = 7, rise = (GALLEON.deck[0] + WL - D.top) / n; for (let i = 1; i <= n; i++) L.push({ x0: -2.6, x1: -1.2, z0: z1 - 2.6 - 0.36 * (n - i + 1), z1: z1 - 2.6 - 0.36 * (n - i), h: H + rise * i, kind: 'floor' });   // stairs up along the pier's left side
      L.push({ x0: -3.6, x1: -1.2, z0: z1 - 2.6, z1, h: H + rise * n, kind: 'floor' }); }   // the boarding stage
    return L;
  }
  /* pets and mounts: what they can wear, how much a pack on each holds, and which of them can be ridden */
  const PET_GEAR = { barding_leather: { slot: 'armor', res: 0.25 }, barding_iron: { slot: 'armor', res: 0.45 }, saddlebags: { slot: 'bags' } };
  const petBagSlots = sp => ({ horse: 12, lion: 8, wolf: 6, snow_wolf: 6, deer: 6, bear: 8, boar: 6 }[sp] || 3);
  Object.assign(ITEMS, { barding_leather: { name: 'Leather Barding', stack: 1, kind: 'res' }, barding_iron: { name: 'Iron Barding', stack: 1, kind: 'res' }, saddlebags: { name: 'Saddlebags', stack: 1, kind: 'res' } });
  RECIPES.push({ id: 'saddlebags', name: 'Saddlebags', needs: { deer_hide: 2, fiber: 12 }, station: 'table', desc: 'A pair of bags for a tamed animal. A horse carries 12 stacks in them, a lion 8, a wolf or deer 6, small animals 3.' },
    { id: 'barding_leather', name: 'Leather Barding', needs: { deer_hide: 4, fiber: 10 }, station: 'table', desc: 'Hide armour for a tamed animal of any kind: it takes a quarter less damage.' },
    { id: 'barding_iron', name: 'Iron Barding', needs: { iron_bar: 6, deer_hide: 2 }, station: 'anvil', desc: 'Plate armour for a tamed animal of any kind: it takes 45% less damage.' });
  for (const k of ['horse', 'wolf', 'lion']) if (SPECIES[k]) SPECIES[k].mount = true;
  /* what a traveling peddler carries on top of the usual goods, and what he takes in trade (so many of a thing for so much silver) */
  const PEDDLER_GOODS = [{ id: 'copper_ore', n: 3, s: 9 }, { id: 'tin_ore', n: 3, s: 9 }, { id: 'iron_ore', n: 3, s: 15 }, { id: 'coal', n: 3, s: 6 }, { id: 'mine_blueprint', n: 1, s: 600 }];
  const PEDDLER_BUYS = [{ id: 'wheat', n: 2, s: 1 }, { id: 'carrot', n: 2, s: 1 }, { id: 'onion', n: 2, s: 1 }, { id: 'fiber', n: 4, s: 1 }, { id: 'plank', n: 2, s: 1 }, { id: 'stone', n: 5, s: 1 }, { id: 'clay', n: 4, s: 1 }, { id: 'rabbit_pelt', n: 1, s: 2 }, { id: 'deer_hide', n: 1, s: 4 }, { id: 'wolf_pelt', n: 1, s: 6 }, { id: 'bear_pelt', n: 1, s: 10 }].filter(q => ITEMS[q.id]);
  /* what the lord of a captured town can have built there, and what the alchemist charges to transmute a ring or necklace of each rarity */
  const TOWN_ADDONS = { alchemist: { name: "Alchemist's Station", cost: 250, desc: 'A bench of alembics in the yard, and an Alchemist to work it. For gold he transmutes a ring or necklace: same rarity, a fresh roll of what it gives.' } };
  const TRANSMUTE_COST = [10, 25, 60, 150, 400];
  BUILDS.alchemist_station = { name: "Alchemist's Station", needs: {}, r: 0.9, h: 1.4, hidden: true, desc: 'The alchemist of this town works here.' };
  BUILDS.mine_shaft = { name: 'Mine Shaft', needs: { log: 6, plank: 8, stone: 16 }, r: 1.3, h: 2.6, desc: 'A timbered shaft into the deep. Press F to climb down. Each level below is richer in ore and worse in what guards it: copper and tin at the top, iron, titanium, then mythril. Do not go to the sixth. Needs a mine blueprint in your bags (travelling peddlers sell them), which is used up. One shaft to a tile. After everyone has left, the shaft is shut for an hour.' };
  ITEMS.mine_blueprint = { name: 'Mine Blueprint', stack: 1, kind: 'res' };
  const MINE = { cd: 3600, depth: 6, ores: { 1: { copper: 5, tin: 3, coal: 3 }, 2: { iron: 5, copper: 2, coal: 3 }, 3: { iron: 5, titanium: 2, coal: 2 }, 4: { titanium: 4, iron: 2, mythril: 1.5 }, 5: { mythril: 4, titanium: 3 }, 6: { mythril: 6, star: 1 } }, names: ['', 'the Upper Workings', 'the Iron Galleries', 'the Long Dark', 'the Titan Seams', 'the Mythril Deeps', 'the Fire Below'] };
  /* the city's walls and street furniture as Sunder boxes: { x0, x1, z0, z1, y0, h, kind } */
  function cityBoxes() {
    if (!CITYW) return [];
    const K = { bld: 'wall', fence: 'fence', ledge: 'deck', car: 'prop' };
    return CITYW.boxes.map(b => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, y0: b.y0 || 0, h: b.y1 - (b.y0 || 0), kind: K[b.k] || 'prop', city: b.k }));
  }
  function citySpawn(R) { return CITYW ? CITYLIB.spawn(CITYW, R) : { x: 0, z: 0 }; }
  const SHARED = { MODERN, MODERN_COLS, randomOutfit, CITY_MODE, CITYLIB, city: () => CITYW, cityBoxes, citySpawn, quiverOk, QUIVER_SLOTS, TOWN_ADDONS, TRANSMUTE_COST, PEDDLER_GOODS, PEDDLER_BUYS, MINE, PET_GEAR, petBagSlots, MOBA, inMoba, inMobaWide, mobaWallAt, mobaDirt, mobaRock, mobaTop, mobaRiver, mobaRiverX, mobaZone, mobaH, mobaScenery, MOBA_LV, mobaGate, mobaRanked, structHp, isDoorPiece, onMass, massQ, coastZ, ENCH, ENCH_RARITY, ENCH_COL, enchKind, enchFits, enchRoll, enchName, enchDrop, WEST, XMIN, genMass, genIsleLife, genMasses, genWest, genTreasure, terrain: () => TERR, WAY, wayCost, genWaystones, PACKS, invSizeOf, DIVE, diveStep, breathOf, hullPush, stairY, deckStairs, sandAt, CRITTERS, CRITTER_K, SEASONS, SEASON_DAYS, WEATHERS, seasonOf, boatHalf, boatDeckY, boatDeckFree, boatDeckSpot, wind, SAIL_NAMES, dockBoxes, crabIsle, faeIsle, WAVES, waveSwell, waveH, pirateFort, hexRef, hexRefAt, DUAL, offhandable, dualOff, GALLEON, SHIPS, hullHalfOf, hullHalf, deckFree, SEA_BARREL, SEA_REMAINS, FISH, FISHING, BOATS, boatStep, boatFits, DOCK, genSea, SEA, ZMAX, inWorld, clampWX, clampWZ, seabed, PREFABS, prefabPlan, prefabFrame, prefabLevel, LIGHTS, BREED, PENS, PEN_MEAT, quarterTurn, penBoxes, penYardPt, animalTitle, youngScale, GALAXY, SKILLS, starPointsAt, starState, starBlock, CLASS_LV, TOWN_NAME, workOf, WOODS, CATS, TWISTS, TOWN_LV, TOWN_HOLD, TOWN_ZONE, POTIONS, HEAD, ceilingAt, DUN, slotOpen, DOUBLE_SLOTS, armorK, BODY, bodyOf, raceH, RACES, ABIL, CLASS_ABIL, ABIL_KEYS, abilSlots, MOD_TEXT, BASE_ATTR, ATTRS, CLASSES, CARDS, XPL, calcMods, describeMods, HUNGER, SWIM, DROPS, BOSS_BAG, rollDrops, PROTOCOL, INV_SIZE, KITS, TOWN_HALF, inTown, genTown, genForts, genSettlement, settlementAt, inFort, TC, FORTS, FORT_R, danger, tierAt, BIOMES, BIOME_ID, biomeAt, climate, HEX, hexOf, hexKey, hexKeyAt, hexCenter, hexCorners, genHexes, TOWER_HP, UPKEEP_ITEMS, upkeepFor, BUILD_ANYWHERE, HALF, SPAWN_R, DIRS, MIRROR, WEAPONS, ITEMS, CARRY, RECIPES, SLOTS, STATIONS, BUILDS, FUEL, COOK_SLOTS, BURN_AFTER, PLANTS, FIRES, fireMake, clayAt, oreRock, ORES, ORE_OF_ITEM, BIOME_ORES, METALS, metalTool, CROPS, FARM, footprint, SETTLE, AMMO, BOW, RING_TIERS, RING_STATS, ringDef, describeRing, pieceLevel, LEVEL_WHY, POT, describeBuff, CAMPS, BOSS_MOVES, genPOIs, STA, MANA, ROLL, BANDAGE, BAG_LIFE, CLIMB, climbMode, GRID, WALL_H, snapPiece, cellEdges, roomCells, starAttrs, VENDOR_GOODS, PEDDLE, metalText, METAL_ARMOR, metalArmor, METAL_ARMS, metalArm, isKnife, UPKEEP_GOLD, UPKEEP_DECAY, upkeepPay, upkeepHours, UPKEEP_SEC, UPKEEP_STASH, STASH_ITEMS, stashCap, TOWERS, towerRot, towerLadder, towerBoxes, floorTopAt, PAL, palPath, palEnds, palAttach, edgeFloors, WAGON, FRAME0, toLocal, toWorld, newFrame, frameNear, stepsPlan, STEP, storeUsed, storeRoom, storeCap, stackOf, pieceBoxes, WL, genTerrain, setTerrain, terrainH, waterDepth, slopeAt, steepAt, siteBase, MAX_SLOPE, SWIM_DEPTH, fbm, boxTop, waterSpeed, swimY, SPECIES, HORSE, rideStep, blocksAt, supportAt, findLedge, climbPath, rollSpeed, TREE_TYPES, LOG_LEN, treeHp, logCount, trunkLen, branchPos, fallStep, genWorld, rng, noise };
  root.SHARED = SHARED;
  if (typeof module !== 'undefined' && module.exports) module.exports = SHARED;
})(typeof self !== 'undefined' ? self : globalThis);
