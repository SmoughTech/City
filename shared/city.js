// City — the city's layout, shared by the server and the client: blocks, buildings, parks, street furniture, and the
// water (a river with bridges, the harbour, park ponds, plaza pools) with the ground height everywhere. The layout is a pure
// function of the seed, so both sides build the same city. Sunder's shared rules (shared.js) ask this file for the ground.
(function (root, factory) {
  const C = factory();
  if (typeof module === 'object' && module.exports) module.exports = C; else root.CITY = C;
})(typeof self !== 'undefined' ? self : this, function () {
  const PROTOCOL = 4;

  /* ---------- grid ---------- */
  const ROAD = 12;          // kerb to kerb: two driving lanes and a parking lane each side
  const WALK = 4;           // pavement width
  const BLOCK = 72;         // a block including its pavement
  const PITCH = BLOCK + ROAD;
  const NB = 5;             // blocks across
  const SIZE = NB * PITCH + ROAD;
  const HALF = SIZE / 2;
  const CURB = 0.15;
  const GF = 4.2, FH = 3.2; // ground floor and upper floor heights

  /* ---------- water ---------- */
  const WATER_Y = -0.45;               // the water's surface (Sunder's WL)
  const RIVER_J = 3;                   // the river runs where east-west street 3 would be
  const RIVER_C = -HALF + ROAD / 2 + RIVER_J * PITCH;
  const CH0 = RIVER_C - ROAD / 2 - WALK, CH1 = RIVER_C + ROAD / 2 + WALK; // the channel takes the street and both pavements
  const BRIDGE_W = ROAD / 2 + 2;       // half width of a bridge: the road and a footway each side
  const QUAY = HALF + 8;               // the harbour's edge: a promenade along the south of the city, then the sea
  const SEA_END = HALF + 110;
  const EDGE = 24;                     // grass round the other three sides, then the edge of the world
  const BED = { river: -2.3, sea: -3.4, pond: -1.9, pool: -2.0 };
  const RAMPS = [-130, 0, 130], PIERS = [-70, 70], BEACH = [150, HALF + EDGE];
  const streetC = i => -HALF + ROAD / 2 + i * PITCH;
  const blockX0 = i => -HALF + ROAD + i * PITCH;

  function rng(seed) {
    let a = (seed >>> 0) || 1;
    const f = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    f.range = (lo, hi) => lo + f() * (hi - lo);
    f.int = (lo, hi) => Math.floor(lo + f() * (hi - lo + 1));
    f.pick = arr => arr[Math.floor(f() * arr.length)];
    f.chance = p => f() < p;
    return f;
  }

  /* ---------- building looks (indices the client turns into colours) ---------- */
  const STYLES = [
    { name: 'red brick', wall: 0xb8473a, trim: 0xf1ece4, roof: 0x8c8e96 },
    { name: 'salmon', wall: 0xe0806a, trim: 0xf6efe6, roof: 0x9a9ca4 },
    { name: 'cream', wall: 0xe8dcc0, trim: 0xffffff, roof: 0x9a9ca4 },
    { name: 'brown brick', wall: 0x8a5a3c, trim: 0xd9c9a8, roof: 0x7e8088 },
    { name: 'navy', wall: 0x3d5a9e, trim: 0xf4f4f0, roof: 0x9a9ca4 },
    { name: 'white', wall: 0xeeeae2, trim: 0xb9b4ac, roof: 0x9a9ca4 },
    { name: 'mustard', wall: 0xd6b44c, trim: 0x5a4a2a, roof: 0x8c8e96 },
    { name: 'dark red', wall: 0x8e2f2a, trim: 0xe8dccb, roof: 0x7a7c84 },
    { name: 'pink', wall: 0xeea8a0, trim: 0xffffff, roof: 0xa4a6ae },
    { name: 'grey', wall: 0xa8a8b0, trim: 0xf0f0f0, roof: 0x7e8088 }
  ];
  const AWNINGS = [0x2aa198, 0xc0392b, 0x2e86c1, 0x27ae60, 0x8e44ad, 0xe67e22, 0x34495e];
  const CAR_COLORS = [0xe8822a, 0x2c2c34, 0xd8d8dc, 0xc0392b, 0x2e6fb8, 0xf1c40f, 0x7f8c8d, 0x1e8449, 0xeeeeee, 0x6c3483];

  /* ---------- the city ---------- */
  function gen(seed) {
    const R = rng(seed * 7919 + 17);
    bid = 0;
    const C = { seed, buildings: [], props: [], cars: [], boxes: [], areas: [], blocks: [], water: [], cell: 12, grid: new Map() };

    // block plan: the middle block is a park with the basketball court; the rest is drawn from the mix below
    const kinds = [];
    const pool = ['row', 'row', 'row', 'row', 'row', 'row', 'shops', 'shops', 'tower', 'tower', 'lot', 'park'];
    for (let bz = 0; bz < NB; bz++) for (let bx = 0; bx < NB; bx++) kinds.push(R.pick(pool));
    const mid = Math.floor(NB / 2) * NB + Math.floor(NB / 2);
    kinds[mid] = 'park';
    const ensure = k => { if (!kinds.includes(k)) { let i; do i = R.int(0, kinds.length - 1); while (i === mid); kinds[i] = k; } };
    ensure('shops'); ensure('tower'); ensure('lot');

    for (let bz = 0; bz < NB; bz++) for (let bx = 0; bx < NB; bx++) {
      const kind = kinds[bz * NB + bx];
      const x0 = blockX0(bx), z0 = blockX0(bz), b = { bx, bz, kind, x0, z0, x1: x0 + BLOCK, z1: z0 + BLOCK, court: bz * NB + bx === mid };
      C.blocks.push(b);
      const lot = [x0 + WALK, z0 + WALK, x0 + BLOCK - WALK, z0 + BLOCK - WALK];
      // blocks on the river give their street-side pavement to the channel and keep a riverside walk inside
      b.river = bz === RIVER_J - 1 ? 's' : bz === RIVER_J ? 'n' : '';
      if (b.river === 's') lot[3] -= WALK; else if (b.river === 'n') lot[1] += WALK;
      if (kind === 'row') rowBlock(C, R, lot, 3, 7, 0.55);
      else if (kind === 'shops') shopBlock(C, R, lot);
      else if (kind === 'tower') towerBlock(C, R, lot);
      else if (kind === 'lot') parkingBlock(C, R, lot);
      else parkBlock(C, R, lot, b.court, b);
      pavement(C, R, b);
    }
    river(C, R); harbour(C, R); streets(C, R);
    for (const bd of C.buildings) addBox(C, bd.x0, bd.z0, bd.x1, bd.z1, 0, bd.h + 1, 'bld');
    places(C, R);
    extras(C, CITY_RNG(seed * 104729 + 11));
    C.groundAt = groundFn(C);
    return C;
  }

  let bid = 0;
  function building(C, R, x0, z0, x1, z1, o) {
    const floors = o.floors;
    const b = Object.assign({
      id: ++bid, x0, z0, x1, z1, floors, h: GF + (floors - 1) * FH,
      style: R.int(0, STYLES.length - 1), seed: R.int(1, 1e9),
      faces: { n: 0, s: 0, e: 0, w: 0 }, front: 'n', shop: 0, awn: -1, arch: R.chance(0.25), cornice: R.int(0, 2),
      fire: '', ac: R.range(0, 0.35), roof: [], kind: 'walkup', sign: ''
    }, o);
    if (!o.h) b.h = GF + (b.floors - 1) * FH;
    // roof clutter: vent boxes, a stair hut, a water tower now and then, skylights
    const w = x1 - x0, d = z1 - z0, rc = Math.min(w, d);
    if (rc > 6) {
      const n = R.int(1, 3);
      for (let i = 0; i < n; i++) b.roof.push({ k: 'vent', x: R.range(x0 + 1.5, x1 - 2.5), z: R.range(z0 + 1.5, z1 - 2.5), w: R.range(1, 2.2), d: R.range(1, 2), h: R.range(0.6, 1.2) });
      if (R.chance(0.6)) b.roof.push({ k: 'hut', x: R.range(x0 + 1, x1 - 4), z: R.range(z0 + 1, z1 - 4), w: 2.6, d: 3, h: 2.6 });
      if (b.floors >= 5 && R.chance(0.3)) b.roof.push({ k: 'tank', x: R.range(x0 + 2.5, x1 - 2.5), z: R.range(z0 + 2.5, z1 - 2.5) });
      if (R.chance(0.35)) b.roof.push({ k: 'sky', x: R.range(x0 + 1.5, x1 - 3), z: R.range(z0 + 1.5, z1 - 3) });
    }
    C.buildings.push(b);
    return b;
  }

  // split [a, b] into frontages of min..max metres; sometimes leaves a 4 m alley gap
  function split(R, a, b, min, max, alley) {
    const out = []; let x = a, gap = alley ? R.range(a + 14, b - 18) : -1;
    while (b - x > 0.01) {
      if (gap > 0 && x >= gap) { out.push({ a: x, b: x + 4, alley: true }); x += 4; gap = -1; continue; }
      let w = R.range(min, max);
      if (b - x - w < min) w = b - x;
      out.push({ a: x, b: x + w }); x += w;
    }
    return out;
  }

  function rowBlock(C, R, lot, fmin, fmax, shopP) {
    const [x0, z0, x1, z1] = lot;
    const dN = R.range(12, 16), dS = R.range(12, 16), dW = R.range(11, 14), dE = R.range(11, 14);
    const yard = [x0 + dW, z0 + dN, x1 - dE, z1 - dS];
    const mk = (bx0, bz0, bx1, bz1, front, faces) => {
      const fl = R.int(fmin, fmax), b = building(C, R, bx0, bz0, bx1, bz1, { floors: fl, front, faces });
      if (R.chance(shopP)) { b.shop = 1; b.awn = R.chance(0.7) ? R.int(0, AWNINGS.length - 1) : -1; }
      else if (R.chance(0.15)) b.shop = 2;
      if (fl >= 4 && R.chance(0.45)) {
        const street = ['n', 's', 'e', 'w'].filter(f => faces[f] === 1);
        if (street.length) b.fire = R.pick(street);
      }
    };
    const north = split(R, x0, x1, 8, 15, R.chance(0.6)), south = split(R, x0, x1, 8, 15, R.chance(0.6));
    north.forEach((s, i) => { if (s.alley) return alleyProps(C, R, s.a, z0, s.b, z0 + dN); mk(s.a, z0, s.b, z0 + dN, 'n', { n: 1, s: 2, w: i === 0 ? 1 : 0, e: i === north.length - 1 ? 1 : 0 }); });
    south.forEach((s, i) => { if (s.alley) return alleyProps(C, R, s.a, z1 - dS, s.b, z1); mk(s.a, z1 - dS, s.b, z1, 's', { s: 1, n: 2, w: i === 0 ? 1 : 0, e: i === south.length - 1 ? 1 : 0 }); });
    const west = split(R, z0 + dN, z1 - dS, 8, 14, false), east = split(R, z0 + dN, z1 - dS, 8, 14, false);
    west.forEach(s => mk(x0, s.a, x0 + dW, s.b, 'w', { w: 1, e: 2, n: 0, s: 0 }));
    east.forEach(s => mk(x1 - dE, s.a, x1, s.b, 'e', { e: 1, w: 2, n: 0, s: 0 }));
    // the yard behind: concrete, bins, a dumpster, a washing line of a fence
    C.areas.push({ k: 'yard', x0: yard[0], z0: yard[1], x1: yard[2], z1: yard[3] });
    for (let i = 0, n = R.int(1, 3); i < n; i++) prop(C, 'dumpster', R.range(yard[0] + 2, yard[2] - 2), R.range(yard[1] + 1.5, yard[3] - 1.5), R.pick([0, Math.PI / 2]), { c: R.pick([0x2f7d4a, 0x2a5d8a, 0x555a60]) });
    if (R.chance(0.6)) C.areas.push({ k: 'grass', x0: yard[0] + 3, z0: yard[1] + 3, x1: (yard[0] + yard[2]) / 2, z1: yard[3] - 3 });
  }

  function alleyProps(C, R, x0, z0, x1, z1) {
    C.areas.push({ k: 'alley', x0, z0, x1, z1 });
    const cx = (x0 + x1) / 2;
    if (R.chance(0.7)) prop(C, 'dumpster', cx, R.range(z0 + 3, z1 - 3), Math.PI / 2, { c: R.pick([0x2f7d4a, 0x2a5d8a]) });
    if (R.chance(0.5)) prop(C, 'bin', x0 + 0.6, R.range(z0 + 2, z1 - 2), 0, {});
  }

  function shopBlock(C, R, lot) {
    const [x0, z0, x1, z1] = lot;
    // low shops round the edge, a car park in the middle, a burger place on one corner
    const d = R.range(13, 17);
    const north = split(R, x0, x1, 9, 16, false), south = split(R, x0, x1, 9, 16, true);
    const mk = (a, b, c, e, front, faces, i) => {
      const s = building(C, R, a, b, c, e, { floors: R.int(1, 2), front, faces, shop: 1, awn: R.int(0, AWNINGS.length - 1), kind: 'shop', cornice: 1 });
      if (R.chance(0.3)) s.fire = '';
      return s;
    };
    north.forEach((s, i) => mk(s.a, z0, s.b, z0 + d, 'n', { n: 1, s: 2, w: i === 0 ? 1 : 0, e: i === north.length - 1 ? 1 : 0 }));
    south.forEach((s, i) => { if (s.alley) return; mk(s.a, z1 - d, s.b, z1, 's', { s: 1, n: 2, w: i === 0 ? 1 : 0, e: i === south.length - 1 ? 1 : 0 }); });
    // the diner on the west side, single storey, big burger on the roof
    const dn = building(C, R, x0, z0 + d + 4, x0 + 14, z0 + d + 18, { floors: 1, front: 'w', faces: { w: 1, e: 2, n: 2, s: 2 }, shop: 1, awn: 1, kind: 'diner', sign: 'burger', style: 5, cornice: 1, roof: [] });
    dn.roof = [];
    C.areas.push({ k: 'park_lot', x0: x0 + 16, z0: z0 + d + 2, x1: x1 - 2, z1: z1 - d - 2 });
    for (let x = x0 + 18; x < x1 - 4; x += 3) for (const zz of [z0 + d + 5, z1 - d - 5]) if (R.chance(0.45)) car(C, R, x + 1.2, zz, zz < (z0 + z1) / 2 ? 0 : Math.PI);
  }

  function towerBlock(C, R, lot) {
    const [x0, z0, x1, z1] = lot, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    C.areas.push({ k: 'plaza', x0, z0, x1, z1 });
    const w = R.range(20, 26), d = R.range(20, 26), ox = R.range(-8, 8), oz = R.range(-8, 8);
    building(C, R, cx + ox - w / 2, cz + oz - d / 2, cx + ox + w / 2, cz + oz + d / 2, { floors: R.int(10, 16), front: 'n', faces: { n: 1, s: 1, e: 1, w: 1 }, shop: 1, kind: 'tower', style: R.pick([2, 5, 6, 9, 4]), cornice: 2 });
    // planters and trees round the plaza edge, benches facing in
    for (let t = 0; t < 4; t++) {
      const along = t < 2;
      for (let s = 4; s < 60; s += 9) {
        const x = along ? x0 + s : (t === 2 ? x0 + 2 : x1 - 2), z = along ? (t === 0 ? z0 + 2 : z1 - 2) : z0 + s;
        if (Math.abs(x - (cx + ox)) < w / 2 + 2 && Math.abs(z - (cz + oz)) < d / 2 + 2) continue;
        prop(C, R.chance(0.5) ? 'tree' : 'planter', x, z, 0, { s: R.range(0.85, 1.2) });
      }
    }
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; const x = cx + ox + Math.sin(a) * (w / 2 + 4), z = cz + oz + Math.cos(a) * (d / 2 + 4); prop(C, 'bench', x, z, a + Math.PI, {}); }
    // a swimming pool in the plaza where there is room: deep at one end, a gentle slope into the shallow end
    const bx0 = cx + ox - w / 2 - 2, bx1 = cx + ox + w / 2 + 2, bz0 = cz + oz - d / 2 - 2, bz1 = cz + oz + d / 2 + 2;
    for (const [px, pz] of [[x0 + 12, z0 + 8], [x1 - 12, z0 + 8], [x0 + 12, z1 - 8], [x1 - 12, z1 - 8], [x0 + 9, cz], [x1 - 9, cz]]) {
      const P = { k: 'pool', x0: px - 7, x1: px + 7, z0: pz - 3.5, z1: pz + 3.5, shallow: px < cx ? 'w' : 'e' };
      if (P.x1 > bx0 && P.x0 < bx1 && P.z1 > bz0 && P.z0 < bz1) continue;
      if (C.boxes.some(b => b.x1 > P.x0 - 0.5 && b.x0 < P.x1 + 0.5 && b.z1 > P.z0 - 0.5 && b.z0 < P.z1 + 0.5)) continue;
      C.water.push(P); break;
    }
  }

  function parkingBlock(C, R, lot) {
    const [x0, z0, x1, z1] = lot;
    // buildings along the north, a car park with a booth on the rest
    const d = R.range(12, 15), row = split(R, x0, x1, 9, 15, false);
    row.forEach((s, i) => { const b = building(C, R, s.a, z0, s.b, z0 + d, { floors: R.int(3, 6), front: 'n', faces: { n: 1, s: 2, w: i === 0 ? 1 : 0, e: i === row.length - 1 ? 1 : 0 } }); if (R.chance(0.4)) { b.shop = 1; b.awn = R.int(0, AWNINGS.length - 1); } });
    C.areas.push({ k: 'park_lot', x0, z0: z0 + d, x1, z1, lines: 1 });
    building(C, R, x0 + 1, z1 - 4, x0 + 4, z1 - 1, { floors: 1, front: 's', faces: { n: 1, s: 1, e: 1, w: 1 }, kind: 'booth', style: 2, cornice: 0, h: 2.8, roof: [] });
    for (let x = x0 + 6; x < x1 - 2; x += 2.8) for (const zz of [z0 + d + 4, z0 + d + 13, z0 + d + 19, z1 - 4]) if (R.chance(0.5)) car(C, R, x, zz, R.chance(0.5) ? 0 : Math.PI);
    prop(C, 'fence', (x0 + x1) / 2, z0 + d + 0.2, 0, { len: x1 - x0 - 2 });
  }

  function parkBlock(C, R, lot, court, blk) {
    const [x0, z0, x1, z1] = lot, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    // a pond in the south-west quarter, with gently sloping banks you can wade in from
    const pond = { k: 'pond', x: cx - 14, z: cz + 14, rx: 9.5, rz: 6.5 }; C.water.push(pond); blk.pond = pond;
    const inPond = (x, z, pad) => Math.hypot((x - pond.x) / (pond.rx + pad), (z - pond.z) / (pond.rz + pad)) < 1;
    C.areas.push({ k: 'grass', x0, z0, x1, z1 });
    C.areas.push({ k: 'path', x0: cx - 1.6, z0, x1: cx + 1.6, z1 });
    C.areas.push({ k: 'path', x0, z0: cz - 1.6, x1, z1: cz + 1.6 });
    if (court) {
      // basketball court in the north-east quarter, fenced, two hoops
      const c = { x0: cx + 5, z0: z0 + 4, x1: cx + 5 + 16, z1: z0 + 4 + 26 };
      C.areas.push(Object.assign({ k: 'court' }, c));
      prop(C, 'hoop', (c.x0 + c.x1) / 2, c.z0 + 1.2, 0, {});
      prop(C, 'hoop', (c.x0 + c.x1) / 2, c.z1 - 1.2, Math.PI, {});
      for (const [a, b, rot, len] of [[(c.x0 + c.x1) / 2, c.z0 - 1, 0, 18], [(c.x0 + c.x1) / 2, c.z1 + 1, 0, 18], [c.x0 - 1, (c.z0 + c.z1) / 2, Math.PI / 2, 28], [c.x1 + 1, (c.z0 + c.z1) / 2, Math.PI / 2, 28]]) {
        if (rot === Math.PI / 2 && a < cx + 6) { prop(C, 'fence', a, (c.z0 + c.z1) / 2 - 8, rot, { len: 12, tall: 1 }); prop(C, 'fence', a, (c.z0 + c.z1) / 2 + 8, rot, { len: 12, tall: 1 }); continue; } // a gate on the path side
        prop(C, 'fence', a, b, rot, { len, tall: 1 });
      }
      prop(C, 'bench', cx + 3, z0 + 14, Math.PI / 2, {});
      prop(C, 'bench', cx + 3, z0 + 20, Math.PI / 2, {});
    } else prop(C, 'fountain', cx, cz, 0, {});
    // trees scattered off the paths and the court
    for (let i = 0; i < 26; i++) {
      const x = R.range(x0 + 2, x1 - 2), z = R.range(z0 + 2, z1 - 2);
      if (Math.abs(x - cx) < 3.5 || Math.abs(z - cz) < 3.5) continue;
      if (court && x > cx + 3 && x < cx + 23 && z < z0 + 32) continue;
      if (!court && Math.hypot(x - cx, z - cz) < 7) continue;
      if (inPond(x, z, 2)) continue;
      prop(C, 'tree', x, z, R.range(0, 6.28), { s: R.range(0.9, 1.35), park: 1 });
    }
    for (const [x, z, r] of [[cx - 6, cz - 2.6, 0], [cx - 12, cz + 2.6, Math.PI], [cx + 2.6, cz + 9, -Math.PI / 2], [cx - 2.6, cz - 12, Math.PI / 2]]) prop(C, 'bench', x, z, r, {});
  }

  // pavement furniture round a block: street lamps, trees in pits, hydrants, bins, traffic lights at the corners
  function pavement(C, R, b) {
    const sides = [
      { x0: b.x0, z0: b.z0, dx: 1, dz: 0, nx: 0, nz: -1 }, // north edge, kerb on the north
      { x0: b.x0, z0: b.z1, dx: 1, dz: 0, nx: 0, nz: 1 },
      { x0: b.x0, z0: b.z0, dx: 0, dz: 1, nx: -1, nz: 0 },
      { x0: b.x1, z0: b.z0, dx: 0, dz: 1, nx: 1, nz: 0 }
    ];
    const trees = b.kind === 'row' || b.kind === 'shops' ? R.chance(0.7) : b.kind !== 'park';
    for (const s of sides) {
      if ((b.river === 's' && s.nz === 1) || (b.river === 'n' && s.nz === -1)) continue; // that side is the river now
      const face = Math.atan2(s.nx, s.nz);
      const at = (t, inset) => [s.x0 + s.dx * t - s.nx * inset, s.z0 + s.dz * t - s.nz * inset];
      for (let t = 10; t <= BLOCK - 10; t += 26) { const [x, z] = at(t, 0.6); prop(C, 'lamp', x, z, face, {}); }
      if (trees) for (let t = 17; t <= BLOCK - 14; t += 13) { if (R.chance(0.25)) continue; const [x, z] = at(t + R.range(-1, 1), 1.3); prop(C, 'tree', x, z, R.range(0, 6.28), { s: R.range(0.75, 1), pit: 1 }); }
      { const [x, z] = at(R.range(6, 16), 0.55); prop(C, 'hydrant', x, z, face, {}); }
      if (R.chance(0.6)) { const [x, z] = at(R.range(20, 50), 0.7); prop(C, 'bin', x, z, face, {}); }
      if (R.chance(0.25)) { const [x, z] = at(R.range(20, 50), 1.1); prop(C, 'bench', x, z, face + Math.PI, {}); }
    }
    // traffic lights at every corner: one head faces traffic coming along the street in x, one along the street in z
    for (const [x, z, fx, fz] of [[b.x0 + 0.7, b.z0 + 0.7, 1, 1], [b.x1 - 0.7, b.z0 + 0.7, -1, 1], [b.x0 + 0.7, b.z1 - 0.7, 1, -1], [b.x1 - 0.7, b.z1 - 0.7, -1, -1]]) {
      if ((b.river === 's' && fz < 0) || (b.river === 'n' && fz > 0)) continue;
      prop(C, 'light', x, z, 0, { fx, fz });
    }
  }

  function streets(C, R) {
    // parked cars along the parking lanes, kept clear of junctions and crossings
    for (let j = 0; j <= NB; j++) for (let i = 0; i < NB; i++) {
      const a = streetC(i) + ROAD / 2 + 9, b = streetC(i + 1) - ROAD / 2 - 9, c = streetC(j);
      for (const side of [-1, 1]) {
        if (j === RIVER_J) { for (let t = a; t < b - 4; t += R.range(5.6, 7)) if (R.chance(0.42)) car(C, R, c + side * (ROAD / 2 - 1.25), t + 2.2, side > 0 ? Math.PI : 0); continue; } // no street along the river
        if ((j === 0 && side < 0) || (j === NB && side > 0)) continue;
        for (let t = a; t < b - 4; t += R.range(5.6, 7)) if (R.chance(0.42)) car(C, R, t + 2.2, c + side * (ROAD / 2 - 1.25), side > 0 ? Math.PI / 2 : -Math.PI / 2);
        for (let t = a; t < b - 4; t += R.range(5.6, 7)) if (R.chance(0.42)) car(C, R, c + side * (ROAD / 2 - 1.25), t + 2.2, side > 0 ? Math.PI : 0);
      }
    }
  }

  /* ---------- the river: a channel where street 3 was, a bridge for every avenue, railings along the banks ---------- */
  function river(C, R) {
    C.water.push({ k: 'river', x0: -HALF - EDGE, x1: HALF + EDGE, z0: CH0, z1: CH1 });
    C.bridges = [];
    for (let i = 0; i <= NB; i++) { const x = streetC(i); C.bridges.push({ x0: x - BRIDGE_W, x1: x + BRIDGE_W, z0: CH0, z1: CH1 }); }
    // railings along both banks between the bridges, and along each bridge's sides
    const xs = [-HALF - EDGE].concat(C.bridges.flatMap(b => [b.x0, b.x1])).concat([HALF + EDGE]);
    for (let k = 0; k < xs.length; k += 2) {
      const a = xs[k] + 0.3, b = xs[k + 1] - 0.3; if (b - a < 1) continue;
      // a gap in the railing halfway along each stretch, where the bank is low enough to wade in and out
      const m = (a + b) / 2;
      for (const z of [CH0 - 0.12, CH1 + 0.12]) { if (m - 3 - a > 1) prop(C, 'rail', (a + m - 3) / 2, z, 0, { len: m - 3 - a }); if (b - m - 3 > 1) prop(C, 'rail', (m + 3 + b) / 2, z, 0, { len: b - m - 3 }); }
      C.riverGaps = (C.riverGaps || []).concat([m]);
      for (let t = a + 6; t < b - 3; t += 18) for (const z of [CH0 - 0.7, CH1 + 0.7]) prop(C, 'lamp', t, z, z < RIVER_C ? 0 : Math.PI, {});
    }
    for (const b of C.bridges) for (const x of [b.x0 + 0.15, b.x1 - 0.15]) prop(C, 'rail', x, (CH0 + CH1) / 2, Math.PI / 2, { len: CH1 - CH0 + 0.6, bridge: 1 });
  }
  /* ---------- the harbour: a promenade, the quay, piers, slipways into the water and a little beach ---------- */
  function harbour(C, R) {
    C.water.push({ k: 'sea', x0: -HALF - EDGE, x1: HALF + EDGE, z0: QUAY, z1: SEA_END + 400 });
    C.piers = PIERS.map(x => ({ x0: x - 3, x1: x + 3, z0: QUAY - 0.2, z1: QUAY + 40 }));
    C.ramps = RAMPS.map(x => ({ x0: x - 4, x1: x + 4, z0: QUAY, z1: QUAY + 7 }));
    C.beach = { x0: BEACH[0], x1: BEACH[1], z0: QUAY - 2, z1: QUAY + 28 };
    // along the quay: lamps, bollards, benches; along the piers: bollards
    for (let x = -HALF + 6; x < HALF - 4; x += 16) {
      if (x > BEACH[0] - 2 || RAMPS.some(r => Math.abs(x - r) < 6) || PIERS.some(p => Math.abs(x - p) < 5)) continue;
      prop(C, 'lamp', x, HALF + 0.7, 0, {}); prop(C, 'bollard', x + 8, QUAY - 0.5, 0, {});
      if (R.chance(0.35)) prop(C, 'bench', x + 4, HALF + 2, Math.PI, {});
    }
    for (const p of C.piers) for (let z = p.z0 + 6; z < p.z1; z += 8) { prop(C, 'bollard', p.x0 + 0.4, z, 0, {}); prop(C, 'bollard', p.x1 - 0.4, z, 0, {}); }
    // the quay edge: a lip you can grab from the water and climb out by
    const edgeX = [-HALF - EDGE].concat(C.ramps.flatMap(r => [r.x0, r.x1])).concat(C.piers.flatMap(p => [p.x0, p.x1])).concat([C.beach.x0]).sort((a, b) => a - b);
    for (let k = 0; k < edgeX.length - 1; k++) {
      const a = edgeX[k], b = edgeX[k + 1], mid = (a + b) / 2;
      if (C.ramps.some(r => mid > r.x0 && mid < r.x1) || C.piers.some(p => mid > p.x0 && mid < p.x1) || mid > C.beach.x0) continue;
      addBox(C, a, QUAY - 0.6, b, QUAY + 0.35, BED.sea, CURB, 'ledge');
    }
    for (const p of C.piers) { addBox(C, p.x0 - 0.35, QUAY, p.x0 + 0.6, p.z1, BED.sea, CURB, 'ledge'); addBox(C, p.x1 - 0.6, QUAY, p.x1 + 0.35, p.z1, BED.sea, CURB, 'ledge'); addBox(C, p.x0 - 0.35, p.z1 - 0.6, p.x1 + 0.35, p.z1 + 0.35, BED.sea, CURB, 'ledge'); }
  }
  /* ---------- the ground: how high it is anywhere (water beds included). Sunder's terrainH calls this. ---------- */
  function groundFn(C) {
    const ponds = new Map(), pools = [];
    for (const w of C.water) if (w.k === 'pool') pools.push(w);
    for (const b of C.blocks) if (b.pond) ponds.set(b.bx * 16 + b.bz, b.pond);
    const lim = HALF + EDGE;
    return function ground(x, z) {
      if (z >= HALF) {
        if (z <= QUAY) return x > BEACH[0] - 2 ? beachH(x, z) : CURB;                  // the promenade
        for (const p of C.piers) if (x >= p.x0 && x <= p.x1 && z <= p.z1) return CURB;
        for (const r of C.ramps) if (x >= r.x0 && x <= r.x1 && z <= r.z1 + 3) return Math.max(BED.sea, CURB - (z - QUAY) * 0.42);
        if (x > BEACH[0] - 2) return beachH(x, z);
        return BED.sea;
      }
      if (z > CH0 && z < CH1) {
        for (const b of C.bridges) if (x >= b.x0 && x <= b.x1) return 0;               // the bridge deck, at road level
        const e = Math.min(z - CH0, CH1 - z);                                            // banks: steep stone, but you can wade out
        return Math.max(BED.river, CURB - e * 1.05);
      }
      if (x < -HALF || x > HALF || z < -HALF) return CURB;                               // the grass round the city
      const u = x + HALF - ROAD, v = z + HALF - ROAD;
      if (u < 0 || v < 0) return 0;
      const i = Math.floor(u / PITCH), j = Math.floor(v / PITCH);
      if (i >= NB || j >= NB || u - i * PITCH >= BLOCK || v - j * PITCH >= BLOCK) return 0; // street
      const pd = ponds.get(i * 16 + j);
      if (pd) { const q = Math.hypot((x - pd.x) / pd.rx, (z - pd.z) / pd.rz); if (q < 1) return Math.max(BED.pond, CURB - (1 - q) * Math.min(pd.rx, pd.rz) * 0.95); }
      for (const P of pools) if (x > P.x0 && x < P.x1 && z > P.z0 && z < P.z1) { const u2 = P.shallow === 'w' ? x - P.x0 : P.x1 - x; return Math.max(BED.pool, -0.15 - u2 * 0.45); }
      return CURB;
    };
    function beachH(x, z) { const t = clamp01((z - (QUAY - 2)) / 30); return CURB - t * (CURB - BED.sea) * 1.0 - Math.max(0, (BEACH[0] + 2 - x)) * 0.3; }
  }
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const BOUNDS = { x0: -HALF - EDGE + 1, x1: HALF + EDGE - 1, z0: -HALF - EDGE + 1, z1: SEA_END };

  // sizes and handling: mass kg, engine force N, top speed m/s, grip (tyre friction), steering lock rad
  const CAR_TYPES = [
    { k: 'sedan', w: 1.85, l: 4.5, h: 1.45, mass: 1400, engine: 9000, top: 52, grip: 1.05, lock: 0.6 },
    { k: 'hatch', w: 1.8, l: 3.9, h: 1.5, mass: 1150, engine: 7200, top: 46, grip: 1.0, lock: 0.65 },
    { k: 'coupe', w: 1.85, l: 4.3, h: 1.3, mass: 1300, engine: 12500, top: 62, grip: 1.15, lock: 0.58 },
    { k: 'van', w: 2, l: 4.9, h: 2.1, mass: 2100, engine: 9500, top: 40, grip: 0.9, lock: 0.55 }
  ];
  function car(C, R, x, z, yaw) {
    const t = R.int(0, CAR_TYPES.length - 1), T = CAR_TYPES[t];
    C.cars.push({ x, z, yaw, t, c: R.int(0, CAR_COLORS.length - 1), box: C.boxes.length });
    const along = Math.abs(Math.sin(yaw)) > 0.5, hw = (along ? T.l : T.w) / 2, hd = (along ? T.w : T.l) / 2;
    addBox(C, x - hw, z - hd, x + hw, z + hd, 0, T.h, 'car');
  }

  // props with their blocking boxes (radius or half sizes along the prop's own axes)
  const PROP_BOX = { bollard: [0.18, 0.18, 0.6], hotdog: [0.95, 0.55, 1.0], atm: [0.4, 0.3, 1.9], lamp: [0.15, 0.15, 5], light: [0.15, 0.15, 4], tree: [0.25, 0.25, 4], hydrant: [0.22, 0.22, 0.75], bin: [0.3, 0.3, 0.95], bench: [0.9, 0.3, 0.5], dumpster: [1.0, 0.65, 1.3], planter: [0.7, 0.7, 0.6], hoop: [0.3, 0.3, 3.4], fountain: [2.6, 2.6, 0.7] };
  function prop(C, k, x, z, yaw, o) {
    const p = Object.assign({ k, x, z, yaw }, o);
    C.props.push(p);
    if (k === 'fence' || k === 'rail') {
      const hl = p.len / 2, cos = Math.abs(Math.cos(yaw)) > 0.5;
      addBox(C, cos ? x - hl : x - 0.06, cos ? z - 0.06 : z - hl, cos ? x + hl : x + 0.06, cos ? z + 0.06 : z + hl, 0, k === 'rail' ? (p.bridge ? 1.05 : 1.15) : p.tall ? 3 : 1.2, 'fence');
      return p;
    }
    const b = PROP_BOX[k]; if (!b) return p;
    const s = p.s || 1, q = Math.abs(Math.sin(yaw)) > 0.7;
    const hx = (q ? b[1] : b[0]) * (k === 'tree' ? 1 : s), hz = (q ? b[0] : b[1]) * (k === 'tree' ? 1 : s);
    addBox(C, x - hx, z - hz, x + hx, z + hz, 0, CURB + b[2] * s, k);
    return p;
  }

  function addBox(C, x0, z0, x1, z1, y0, y1, k) {
    const b = { x0, z0, x1, z1, y0, y1, k }, i = C.boxes.length;
    C.boxes.push(b);
    const cs = C.cell;
    for (let gx = Math.floor(x0 / cs); gx <= Math.floor(x1 / cs); gx++) for (let gz = Math.floor(z0 / cs); gz <= Math.floor(z1 / cs); gz++) {
      const key = gx * 4096 + gz; let a = C.grid.get(key); if (!a) C.grid.set(key, a = []); a.push(i);
    }
  }

  /* ---------- who lives and works where ---------- */
  const SHOP_NAMES = ['Market', 'Books', 'Hardware', 'Bakery', 'Florist', 'Deli', 'Pharmacy', 'Records', 'Barber', 'Laundromat', 'Coffee', 'Tailor', 'Pizza', 'Grocers', 'Shoes', 'Electronics', 'Bodega', 'Noodles', 'Thrift', 'Bagels'];
  const OWNERS = ['Joe\'s', 'Rosa\'s', 'Lucky', 'Corner', 'Sunny', 'Golden', 'Blue Door', 'Uptown', 'Kim\'s', 'Patel', 'Marco\'s', 'Little', 'Big Apple', 'Harbor', 'Main Street', 'Nico\'s'];
  const JOBS = { Market: 'cashier', Books: 'bookseller', Hardware: 'clerk', Bakery: 'baker', Florist: 'florist', Deli: 'deli clerk', Pharmacy: 'pharmacist', Records: 'clerk', Barber: 'barber', Laundromat: 'attendant', Coffee: 'barista', Tailor: 'tailor', Pizza: 'pizza cook', Grocers: 'grocer', Shoes: 'shop assistant', Electronics: 'technician', Bodega: 'cashier', Noodles: 'cook', Thrift: 'shop assistant', Bagels: 'baker' };
  const OFFICE_JOBS = ['accountant', 'designer', 'programmer', 'lawyer', 'receptionist', 'manager', 'analyst', 'clerk', 'editor', 'architect'];
  const TOWERS = ['Sterling Tower', 'Meridian Building', 'Harbor Plaza', 'Atlas House', 'Crown Center'];
  function places(C, R) {
    const SN = ['Harbor St', 'Elm St', 'Oak St', 'Maple St', 'Cedar St', 'Bay St'], AV = ['1st Ave', '2nd Ave', '3rd Ave', '4th Ave', '5th Ave', '6th Ave'];
    let tw = 0;
    for (const b of C.buildings) {
      // the door: the middle of the front, and the pavement spot just outside it
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, f = b.front, o = 0.9;
      b.door = f === 'n' ? [cx, b.z0 - o] : f === 's' ? [cx, b.z1 + o] : f === 'w' ? [b.x0 - o, cz] : [b.x1 + o, cz];
      const street = f === 'n' || f === 's' ? SN[Math.round((b.door[1] - streetC(0)) / PITCH)] : AV[Math.round((b.door[0] - streetC(0)) / PITCH)];
      b.homes = b.kind === 'walkup' ? Math.max(0, b.floors - (b.shop ? 1 : 0)) * 3 : 0;
      b.jobs = 0;
      if (b.kind === 'tower') { b.name = TOWERS[tw++ % TOWERS.length]; b.jobs = b.floors * 6; b.work = 'office'; }
      else if (b.kind === 'diner') { b.name = R.pick(['Starlite Diner', 'Big Bun Burgers', 'The Patty Wagon']); b.jobs = 8; b.work = 'diner'; }
      else if (b.shop === 1 && b.kind !== 'booth') { const t = R.pick(SHOP_NAMES); b.name = R.chance(0.5) || / Ave$/.test(street) ? `${R.pick(OWNERS)} ${t}` : `${street.replace(/ St$/, '')} ${t}`; b.jobs = b.kind === 'shop' ? R.int(3, 6) : R.int(2, 3); b.work = t; }
      b.street = street;
    }
  }

  /* ---------- hot dog stands and cash machines ----------
     placed after everything else with their own random numbers, so adding them left the rest of the city as it was */
  const WORK = { hotdog: { wage: 16, price: 4, title: 'Hot dog vendor' } };
  function extras(C, R) {
    C.stands = []; C.atms = [];
    const clear = (x, z, hx, hz) => !C.boxes.some(b => !b.off && b.x1 > x - hx && b.x0 < x + hx && b.z1 > z - hz && b.z0 < z + hz);
    // a cart in each park (off the path, facing the pavement) and in each tower plaza
    for (const b of C.blocks) {
      if (b.kind !== 'park' && b.kind !== 'tower') continue;
      const lx0 = b.x0 + WALK, lz0 = b.z0 + WALK, cx = (b.x0 + b.x1) / 2;
      const tries = b.kind === 'park' ? [[cx - 4.5, lz0 + 3.5], [cx - 7, lz0 + 5], [cx + 4.5, lz0 + 40], [cx - 10, lz0 + 3.5]] : [[lx0 + 8.5, lz0 + 6], [lx0 + 17, lz0 + 6], [lx0 + 8.5, lz0 + 14], [lx0 + 40, lz0 + 6]];
      for (const [x, z] of tries) {
        if (!clear(x, z, 1.6, 2.6)) continue;
        const st = { id: C.stands.length, x, z, yaw: Math.PI, kind: 'hotdog', name: b.kind === 'park' ? (b.court ? 'Central Park Dogs' : 'Fountain Franks') : ['Plaza Dogs', 'Tower Top Dogs', 'Lunch Cart'][C.stands.filter(s => / Dogs$| Cart$/.test(s.name) && !/Park|Fountain/.test(s.name)).length % 3] };
        C.stands.push(st);
        prop(C, 'hotdog', x, z, Math.PI, { stand: st.id });
        break;
      }
    }
    // cash machines on shop walls, spread round the city: one per block that has a shop front, up to a dozen
    const seen = new Set();
    for (const b of C.buildings) {
      if (b.shop !== 1 || b.kind === 'diner' || b.kind === 'booth' || C.atms.length >= 12) continue;
      const bk = Math.floor((b.x0 + CITY_HALF()) / PITCH) * 16 + Math.floor((b.z0 + CITY_HALF()) / PITCH);
      if (seen.has(bk) || R.chance(0.35)) continue;
      const f = b.front, [dx, dz] = b.door, along = f === 'n' || f === 's';
      const off = Math.min(1.6, ((along ? b.x1 - b.x0 : b.z1 - b.z0) / 2) - 0.6);
      const x = along ? dx + off : (f === 'w' ? b.x0 - 0.25 : b.x1 + 0.25), z = along ? (f === 'n' ? b.z0 - 0.25 : b.z1 + 0.25) : dz + off;
      const yaw = f === 'n' ? Math.PI : f === 's' ? 0 : f === 'w' ? -Math.PI / 2 : Math.PI / 2;
      seen.add(bk);
      C.atms.push({ id: C.atms.length, x, z, yaw });
      prop(C, 'atm', x, z, yaw, {});
    }
  }
  const CITY_HALF = () => HALF;
  const CITY_RNG = s => rng(s);

  /* ---------- ground and walls ---------- */
  function inBlock(x, z) {
    const u = x + HALF - ROAD, v = z + HALF - ROAD;
    if (u < 0 || v < 0) return false;
    const i = Math.floor(u / PITCH), j = Math.floor(v / PITCH);
    if (i >= NB || j >= NB) return false;
    return u - i * PITCH < BLOCK && v - j * PITCH < BLOCK;
  }

  function world(C) {
    const cs = C.cell, seen = new Uint32Array(C.boxes.length); let stamp = 0;
    const near = (x, z, r, f) => {
      stamp++;
      for (let gx = Math.floor((x - r) / cs); gx <= Math.floor((x + r) / cs); gx++) for (let gz = Math.floor((z - r) / cs); gz <= Math.floor((z + r) / cs); gz++) {
        const a = C.grid.get(gx * 4096 + gz); if (!a) continue;
        for (const i of a) { if (seen[i] === stamp) continue; seen[i] = stamp; f(C.boxes[i]); }
      }
    };
    const W = {
      near, boxes: C.boxes,
      // highest walkable surface under (x, z) that is no higher than maxY
      ground(x, z, maxY) {
        let g = inBlock(x, z) ? CURB : 0;
        if (maxY == null) maxY = 1e9;
        near(x, z, 0, b => { if (b.off) return; if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && b.y1 <= maxY && b.y1 > g) g = b.y1; });
        return g;
      },
      collide(s, r, h, stepUp) {
        near(s.x, s.z, r, b => {
          if (b.off || b.y1 <= s.y + stepUp || s.y + h <= b.y0) return; // removed, low enough to step onto, or overhead
          const cx = Math.max(b.x0, Math.min(s.x, b.x1)), cz = Math.max(b.z0, Math.min(s.z, b.z1));
          let dx = s.x - cx, dz = s.z - cz; const d2 = dx * dx + dz * dz;
          if (d2 >= r * r) return;
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2), push = r - d; dx /= d; dz /= d;
            s.x += dx * push; s.z += dz * push;
            const vn = s.vx * dx + s.vz * dz; if (vn < 0) { s.vx -= vn * dx; s.vz -= vn * dz; }
          } else {
            // centre inside the box: leave by the nearest side
            const l = s.x - b.x0, rr = b.x1 - s.x, t = s.z - b.z0, bb = b.z1 - s.z, m = Math.min(l, rr, t, bb);
            if (m === l) { s.x = b.x0 - r; s.vx = Math.min(0, s.vx); } else if (m === rr) { s.x = b.x1 + r; s.vx = Math.max(0, s.vx); }
            else if (m === t) { s.z = b.z0 - r; s.vz = Math.min(0, s.vz); } else { s.z = b.z1 + r; s.vz = Math.max(0, s.vz); }
          }
        });
        // the sea wall round the city
        const lim = HALF - 0.6;
        if (s.x < -lim) { s.x = -lim; s.vx = Math.max(0, s.vx); } if (s.x > lim) { s.x = lim; s.vx = Math.min(0, s.vx); }
        if (s.z < -lim) { s.z = -lim; s.vz = Math.max(0, s.vz); } if (s.z > lim) { s.z = lim; s.vz = Math.min(0, s.vz); }
      },
      // first box hit along a segment (for the camera); returns the fraction 0..1
      ray(ax, ay, az, bx, by, bz) {
        let best = 1; const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dz);
        const steps = Math.max(1, Math.ceil(len / cs));
        stamp++;
        for (let k = 0; k <= steps; k++) {
          const px = ax + dx * k / steps, pz = az + dz * k / steps;
          const gx0 = Math.floor((px - 1) / cs), gz0 = Math.floor((pz - 1) / cs);
          for (let gx = gx0; gx <= gx0 + 1; gx++) for (let gz = gz0; gz <= gz0 + 1; gz++) {
            const a = C.grid.get(gx * 4096 + gz); if (!a) continue;
            for (const i of a) {
              if (seen[i] === stamp) continue; seen[i] = stamp;
              const b = C.boxes[i]; if (b.k !== 'bld') continue;
              let t0 = 0, t1 = 1;
              for (const [o, d, lo, hi] of [[ax, dx, b.x0, b.x1], [ay, dy, b.y0, b.y1], [az, dz, b.z0, b.z1]]) {
                if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) { t0 = 2; break; } continue; }
                let u0 = (lo - o) / d, u1 = (hi - o) / d; if (u0 > u1) { const q = u0; u0 = u1; u1 = q; }
                if (u0 > t0) t0 = u0; if (u1 < t1) t1 = u1; if (t0 > t1) break;
              }
              if (t0 <= t1 && t0 < best) best = t0;
            }
          }
        }
        return best;
      }
    };
    return W;
  }

  /* ---------- time ---------- */
  // one game hour lasts two real minutes; the clock is in hours (0..24)
  const CLOCK = { secPerHour: 120, start: 8.5 };

  // every junction runs the same signal plan: traffic along x, then traffic along z
  const LIGHTS = { green: 17, yellow: 3, red: 2 };
  const LIGHT_CYCLE = 2 * (LIGHTS.green + LIGHTS.yellow + LIGHTS.red);
  // state for traffic moving along an axis ('x' or 'z'): 'g', 'y' or 'r'
  function light(t, axis) {
    const half = LIGHTS.green + LIGHTS.yellow + LIGHTS.red;
    let u = ((t % LIGHT_CYCLE) + LIGHT_CYCLE) % LIGHT_CYCLE;
    if (axis === 'z') u = (u + half) % LIGHT_CYCLE;
    if (u < LIGHTS.green) return 'g';
    if (u < LIGHTS.green + LIGHTS.yellow) return 'y';
    return 'r';
  }

  /* ---------- streets for traffic ---------- */
  // directions: 0 east (+x), 1 south (+z), 2 west (-x), 3 north (-z); traffic keeps right
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const LANE = 1.75; // driving lane centre from the street centre line
  // lane centre line for direction d through junction (i, j): a point on it and its heading
  function laneAt(i, j, d, s) {
    const [dx, dz] = DIRS[d], cx = streetC(i), cz = streetC(j);
    // right of heading (dx, dz) is (-dz, dx)
    return [cx + dx * s - dz * LANE, cz + dz * s + dx * LANE];
  }
  function junctionOK(i, j) { return i >= 0 && j >= 0 && i <= NB && j <= NB; }

  /* ---------- pavements for walkers ---------- */
  // corner points of a block's pavement loop at inset q from the kerb: 0 NW, 1 NE, 2 SE, 3 SW
  function corner(b, k, q) { return [k === 0 || k === 3 ? b.x0 + q : b.x1 - q, k < 2 ? b.z0 + q : b.z1 - q]; }

  function spawn(C, R) {
    // on the pavement along the north side of the middle block, spread a little
    const m = Math.floor(NB / 2), x0 = blockX0(m), z0 = blockX0(m);
    const r = R ? R() : Math.random();
    return { x: x0 + 8 + r * 22, y: CURB, z: z0 + 2, yaw: Math.PI };
  }

  /* ---------- people ---------- */
  const LOOK = {
    skin: [0xf5d0b5, 0xeab894, 0xd9a273, 0xc18352, 0x9c6236, 0x7a4a28, 0x5a3520, 0x3e2416],
    hairCol: [0x1c1612, 0x3b2a1e, 0x6b4428, 0xa0703c, 0xd8b26a, 0xe8dcc4, 0x9a3a1e, 0x7a7a80, 0x2f4fa8, 0xd04a8a],
    hair: ['short', 'buzz', 'side part', 'curly', 'long', 'ponytail', 'bun', 'afro', 'mohawk', 'bald'],
    top: ['t-shirt', 'long sleeve', 'hoodie', 'jacket', 'tank top', 'button shirt'],
    bottom: ['jeans', 'trousers', 'shorts', 'skirt', 'joggers'],
    cloth: [0xf2f2f2, 0x2b2b30, 0x8c8c92, 0xc0392b, 0xe67e22, 0xf1c40f, 0x27ae60, 0x16a085, 0x2e86c1, 0x34495e, 0x8e44ad, 0xe891b0, 0x7b4a2a, 0xd8c8a0, 0x3d5a9e, 0x5b7a3a],
    shoes: [0xf2f2f2, 0x222226, 0x6b4428, 0xc0392b, 0x2e86c1, 0x8c8c92]
  };
  const clampI = (v, n, d) => { v = Math.floor(+v); return v >= 0 && v < n ? v : d; };
  function cleanLook(l) {
    l = l || {};
    const num = (v, lo, hi, d) => { v = +v; return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
    return {
      skin: clampI(l.skin, LOOK.skin.length, 1), hair: clampI(l.hair, LOOK.hair.length, 0), hairCol: clampI(l.hairCol, LOOK.hairCol.length, 1),
      top: clampI(l.top, LOOK.top.length, 0), topCol: clampI(l.topCol, LOOK.cloth.length, 8),
      bottom: clampI(l.bottom, LOOK.bottom.length, 0), botCol: clampI(l.botCol, LOOK.cloth.length, 14),
      shoes: clampI(l.shoes, LOOK.shoes.length, 0), body: clampI(l.body, 2, 0),
      height: Math.round(num(l.height, 0.9, 1.1, 1) * 100) / 100, build: Math.round(num(l.build, 0.85, 1.25, 1) * 100) / 100
    };
  }
  function randomLook(R) {
    R = R || Math.random;
    const i = n => Math.floor(R() * n);
    return cleanLook({ skin: i(8), hair: i(LOOK.hair.length), hairCol: i(6), top: i(LOOK.top.length), topCol: i(16), bottom: i(LOOK.bottom.length), botCol: i(16), shoes: i(6), body: i(2), height: 0.92 + R() * 0.16, build: 0.9 + R() * 0.25 });
  }
  const cleanName = s => String(s || '').replace(/[^\w .'-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);

  return {
    PROTOCOL, ROAD, WALK, BLOCK, PITCH, NB, SIZE, HALF, CURB, GF, FH, streetC, blockX0,
    WATER_Y, RIVER_J, RIVER_C, CH0, CH1, QUAY, SEA_END, EDGE, BED, BOUNDS,
    STYLES, AWNINGS, CAR_COLORS, CAR_TYPES, PROP_BOX, LOOK, CLOCK, LIGHTS, LIGHT_CYCLE, DIRS, LANE, JOBS, OFFICE_JOBS,
    light, laneAt, junctionOK, corner, WORK,
    rng, gen, world, inBlock, spawn, cleanLook, randomLook, cleanName
  };
});
