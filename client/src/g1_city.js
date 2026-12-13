'use strict';
/* ================= CITY: the streets and buildings =================
   Turns the shared layout into meshes. Everything is merged per block (solid, glass, fence wire), so the whole city is
   about 80 draw calls. Building details (window frames, cornices, fire escapes, awnings) come from each building's own seed. */
const PAL = {
  asphalt: 0x5b5f68, dash: 0xf3f3ef, walk: 0xdedfe2, kerb: 0xc4c5ca, kerbTop: 0xf0f0f2, seam: 0xcacbd0,
  yard: 0xbebfc4, alley: 0xa7a8ae, grass: 0x8cc463, path: 0xe4d8bf, plaza: 0xe9e1d3, plazaLine: 0xd3c9b7,
  court: 0xb4513a, courtLine: 0xf6f2ea, courtEdge: 0x6f9d4f, lot: 0x60636b, water: 0x4aa8c4, wall: 0xcdc8bf,
  glass: 0x8fc4e4, glassDark: 0x3c5a78, metal: 0x7a7f87, darkMetal: 0x3a3d44, door: 0x6b3f26, vent: 0xd3d5d9
};

// lit surfaces ignore the scene's lights; their brightness follows the time of day (see Sky)
const GLOW = {
  lamp: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  pool: new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  signal: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
};
const CityView = {
  group: null, city: null, world: null, seed: null,
  build(seed) {
    if (this.seed === seed && this.group) return;
    if (this.group) { GFX.scene.remove(this.group); this.group.traverse(o => o.geometry && o.geometry.dispose()); }
    this.seed = seed;
    const C = this.city = CITY.gen(seed);
    this.world = CITY.world(C);
    const G = this.group = new THREE.Group(); G.name = 'city';
    const chunks = new Map();
    const chunk = (x, z) => {
      const i = clamp(Math.floor((x + CITY.HALF) / CITY.PITCH), 0, CITY.NB - 1), j = clamp(Math.floor((z + CITY.HALF) / CITY.PITCH), 0, CITY.NB - 1), k = j * CITY.NB + i;
      let c = chunks.get(k); if (!c) chunks.set(k, c = { s: new MB(), g: new MB(), w: new MB(), flat: new MB(), ps: new MB(), pg: new MB() });
      return c;
    };
    const tl = () => ({ r: new MB(), y: new MB(), g: new MB() });
    this.glow = { lamp: new MB(), pool: new MB(), tl: { x: tl(), z: tl() } };
    this.parked = [];
    this.ground(G);
    for (const b of C.blocks) blockGround(chunk(b.x0 + 1, b.z0 + 1).flat, b);
    for (const a of C.areas) areaGround(chunk((a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2).flat, a);
    const roads = new MB(); roadMarks(roads); G.add(roads.mesh(MAT.solid, false));
    for (const b of C.buildings) { const c = chunk((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2); buildingMesh(c.s, c.g, b); }
    for (const p of C.props) { const c = chunk(p.x, p.z); propMesh(c.s, c.g, c.w, p); }
    // parked cars get meshes of their own, and each remembers its stretch of them, so one can vanish when it drives off
    C.cars.forEach((v, i) => {
      const c = chunk(v.x, v.z), s0 = c.ps.p.length, g0 = c.pg.p.length;
      carMesh(c.ps, c.pg, v.x, CITY.inBlock(v.x, v.z) ? CITY.CURB : 0, v.z, v.yaw, v.t, CITY.CAR_COLORS[v.c]);
      this.parked[i] = { c, s: [s0, c.ps.p.length], g: [g0, c.pg.p.length], x: v.x, z: v.z };
    });
    let tris = 0;
    for (const c of chunks.values()) {
      if (c.flat.count) { const m = c.flat.mesh(MAT.solid, false); G.add(m); tris += c.flat.count; }
      if (c.s.count) { G.add(c.s.mesh(MAT.solid, true)); tris += c.s.count; }
      if (c.g.count) { G.add(c.g.mesh(MAT.glass, false)); tris += c.g.count; }
      if (c.w.count) { const m = c.w.mesh(MAT.wire, false); m.renderOrder = 2; G.add(m); tris += c.w.count; }
      if (c.ps.count) { c.psMesh = c.ps.mesh(MAT.solid, true); G.add(c.psMesh); tris += c.ps.count; }
      if (c.pg.count) { c.pgMesh = c.pg.mesh(MAT.glass, false); G.add(c.pgMesh); tris += c.pg.count; }
    }
    // things that light up: street lamps and their pools of light at night, and the traffic signals
    const gl = this.glow;
    this.lampMesh = gl.lamp.mesh(GLOW.lamp, false); G.add(this.lampMesh);
    this.poolMesh = gl.pool.mesh(GLOW.pool, false); this.poolMesh.receiveShadow = false; this.poolMesh.renderOrder = 3; G.add(this.poolMesh);
    this.tlMesh = {};
    for (const a of ['x', 'z']) for (const k of ['r', 'y', 'g']) { const m = gl.tl[a][k].mesh(GLOW.signal, false); m.visible = false; G.add(m); this.tlMesh[a + k] = m; }
    for (const i of this.hiddenParked || []) this.hideParked(i);
    this.tris = tris;
    GFX.scene.add(G);
  },
  // a parked car someone drove off: squash its triangles out of sight and stop it blocking
  hiddenParked: [],
  hideParked(i) {
    if (!this.hiddenParked.includes(i)) this.hiddenParked.push(i);
    const P = this.parked && this.parked[i]; if (!P) return;
    const C = this.city.cars[i]; if (C) this.city.boxes[C.box].off = true;
    for (const [m, r] of [[P.c.psMesh, P.s], [P.c.pgMesh, P.g]]) {
      if (!m) continue;
      const a = m.geometry.attributes.position, arr = a.array;
      for (let k = r[0]; k < r[1]; k += 3) { arr[k] = P.x; arr[k + 1] = -20; arr[k + 2] = P.z; }
      a.needsUpdate = true;
    }
  },
  // the signals: which lamps are lit, from the shared plan and the server's clock
  signals(t) {
    if (!this.tlMesh) return;
    for (const a of ['x', 'z']) { const s = CITY.light(t, a); for (const k of ['r', 'y', 'g']) this.tlMesh[a + k].visible = s === k; }
  },
  ground(G) {
    const H = CITY.HALF;
    // the sea round the island, the sea wall, and the asphalt everything stands on
    const sea = new MB(); sea.quad([-1600, -1.6, -1600], [-1600, -1.6, 1600], [1600, -1.6, 1600], [1600, -1.6, -1600], PAL.water);
    const wm = new THREE.Mesh(sea.geometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1 }));
    wm.receiveShadow = true; G.add(wm);
    const s = new MB();
    s.quad([-H, 0, -H], [-H, 0, H], [H, 0, H], [H, 0, -H], PAL.asphalt);
    const e = 2.4;
    s.span(-H - e, -2, -H - e, H + e, 0.02, -H, PAL.wall, 'b'); s.span(-H - e, -2, H, H + e, 0.02, H + e, PAL.wall, 'b');
    s.span(-H - e, -2, -H, -H, 0.02, H, PAL.wall, 'b'); s.span(H, -2, -H, H + e, 0.02, H, PAL.wall, 'b');
    // railing along the outer edge
    const rail = PAL.metal;
    for (const [ax, az, bx, bz] of [[-H - 2, -H - 2, H + 2, -H - 2], [-H - 2, H + 2, H + 2, H + 2], [-H - 2, -H - 2, -H - 2, H + 2], [H + 2, -H - 2, H + 2, H + 2]]) {
      const len = Math.hypot(bx - ax, bz - az), n = Math.floor(len / 3);
      for (let i = 0; i <= n; i++) { const t = i / n; s.box(lerp(ax, bx, t), 0, lerp(az, bz, t), 0.08, 1.05, 0.08, rail); }
      if (az === bz) { s.span(ax, 1.0, az - 0.04, bx, 1.08, az + 0.04, rail); s.span(ax, 0.5, az - 0.03, bx, 0.55, az + 0.03, rail); }
      else { s.span(ax - 0.04, 1.0, az, ax + 0.04, 1.08, bz, rail); s.span(ax - 0.03, 0.5, az, ax + 0.03, 0.55, bz, rail); }
    }
    G.add(s.mesh(MAT.solid, false));
  }
};

/* ---------- ground: pavements, kerbs, yards, parks, the court ---------- */
function blockGround(mb, b) {
  const y = CITY.CURB, W = CITY.WALK;
  mb.span(b.x0, 0, b.z0, b.x1, y, b.z1, PAL.kerb, 'b');
  mb.quad([b.x0, y + 0.001, b.z0], [b.x0, y + 0.001, b.z1], [b.x1, y + 0.001, b.z1], [b.x1, y + 0.001, b.z0], PAL.walk);
  // kerb stones along the edge and paving seams across the pavement
  const yy = y + 0.004, k = 0.3;
  for (const [x0, z0, x1, z1] of [[b.x0, b.z0, b.x1, b.z0 + k], [b.x0, b.z1 - k, b.x1, b.z1], [b.x0, b.z0, b.x0 + k, b.z1], [b.x1 - k, b.z0, b.x1, b.z1]]) mb.quad([x0, yy, z0], [x0, yy, z1], [x1, yy, z1], [x1, yy, z0], PAL.kerbTop);
  for (let t = b.x0 + 2; t < b.x1 - 1; t += 2) { mb.quad([t, yy, b.z0 + k], [t, yy, b.z0 + W], [t + 0.05, yy, b.z0 + W], [t + 0.05, yy, b.z0 + k], PAL.seam); mb.quad([t, yy, b.z1 - W], [t, yy, b.z1 - k], [t + 0.05, yy, b.z1 - k], [t + 0.05, yy, b.z1 - W], PAL.seam); }
  for (let t = b.z0 + 2; t < b.z1 - 1; t += 2) { mb.quad([b.x0 + k, yy, t], [b.x0 + k, yy, t + 0.05], [b.x0 + W, yy, t + 0.05], [b.x0 + W, yy, t], PAL.seam); mb.quad([b.x1 - W, yy, t], [b.x1 - W, yy, t + 0.05], [b.x1 - k, yy, t + 0.05], [b.x1 - k, yy, t], PAL.seam); }
  const L = [b.x0 + W, b.z0 + W, b.x1 - W, b.z1 - W];
  mb.quad([L[0], yy, L[1]], [L[0], yy, L[3]], [L[2], yy, L[3]], [L[2], yy, L[1]], PAL.yard);
  mb.quad([L[0], yy + 0.001, L[1]], [L[0], yy + 0.001, L[1] + 0.06], [L[2], yy + 0.001, L[1] + 0.06], [L[2], yy + 0.001, L[1]], PAL.seam);
}

function flatRect(mb, x0, z0, x1, z1, y, col) { mb.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], col); }

function areaGround(mb, a) {
  const y = CITY.CURB + 0.008;
  switch (a.k) {
    case 'grass': flatRect(mb, a.x0, a.z0, a.x1, a.z1, y + 0.002, PAL.grass); break;
    case 'path': flatRect(mb, a.x0, a.z0, a.x1, a.z1, y + 0.004, PAL.path); break;
    case 'yard': flatRect(mb, a.x0, a.z0, a.x1, a.z1, y, PAL.yard); break;
    case 'alley': flatRect(mb, a.x0, a.z0, a.x1, a.z1, y, PAL.alley); break;
    case 'plaza': {
      flatRect(mb, a.x0, a.z0, a.x1, a.z1, y, PAL.plaza);
      for (let x = a.x0 + 4; x < a.x1; x += 4) flatRect(mb, x, a.z0, x + 0.06, a.z1, y + 0.002, PAL.plazaLine);
      for (let z = a.z0 + 4; z < a.z1; z += 4) flatRect(mb, a.x0, z, a.x1, z + 0.06, y + 0.002, PAL.plazaLine);
      break;
    }
    case 'park_lot': {
      flatRect(mb, a.x0, a.z0, a.x1, a.z1, y, PAL.lot);
      for (let x = a.x0 + 2; x < a.x1 - 1; x += 2.8) for (const [z0, z1] of [[a.z0 + 1.5, a.z0 + 6.5], [a.z1 - 6.5, a.z1 - 1.5]]) flatRect(mb, x, z0, x + 0.1, z1, y + 0.002, PAL.dash);
      if (a.lines) for (let x = a.x0 + 2; x < a.x1 - 1; x += 2.8) for (const z of [a.z0 + 10.5, a.z0 + 16]) flatRect(mb, x, z - 2.5, x + 0.1, z + 2.5, y + 0.002, PAL.dash);
      break;
    }
    case 'court': {
      flatRect(mb, a.x0 - 1.4, a.z0 - 1.4, a.x1 + 1.4, a.z1 + 1.4, y + 0.005, PAL.courtEdge);
      flatRect(mb, a.x0, a.z0, a.x1, a.z1, y + 0.007, PAL.court);
      const L = (x0, z0, x1, z1) => flatRect(mb, x0, z0, x1, z1, y + 0.009, PAL.courtLine), t = 0.08, cx = (a.x0 + a.x1) / 2, cz = (a.z0 + a.z1) / 2;
      L(a.x0, a.z0, a.x1, a.z0 + t); L(a.x0, a.z1 - t, a.x1, a.z1); L(a.x0, a.z0, a.x0 + t, a.z1); L(a.x1 - t, a.z0, a.x1, a.z1); L(a.x0, cz - t / 2, a.x1, cz + t / 2);
      const ring = (x, z, r, a0, a1) => { const n = 20; for (let i = 0; i < n; i++) { const p = a0 + (a1 - a0) * i / n, q = a0 + (a1 - a0) * (i + 1) / n; mb.quad([x + Math.sin(p) * (r - t), y + 0.009, z + Math.cos(p) * (r - t)], [x + Math.sin(p) * r, y + 0.009, z + Math.cos(p) * r], [x + Math.sin(q) * r, y + 0.009, z + Math.cos(q) * r], [x + Math.sin(q) * (r - t), y + 0.009, z + Math.cos(q) * (r - t)], PAL.courtLine); } };
      ring(cx, cz, 1.8, 0, Math.PI * 2);
      for (const [z, dir] of [[a.z0, 1], [a.z1, -1]]) {
        const kz = z + dir * 5.8;
        L(cx - 2.45, Math.min(z, kz), cx - 2.45 + t, Math.max(z, kz)); L(cx + 2.45 - t, Math.min(z, kz), cx + 2.45, Math.max(z, kz)); L(cx - 2.45, kz - t / 2, cx + 2.45, kz + t / 2);
        ring(cx, kz, 1.8, dir > 0 ? -Math.PI / 2 : Math.PI / 2, dir > 0 ? Math.PI / 2 : Math.PI * 1.5);
        ring(cx, z + dir * 1.6, 6.75, dir > 0 ? -Math.PI * 0.42 : Math.PI * 0.58, dir > 0 ? Math.PI * 0.42 : Math.PI * 1.42);
      }
      break;
    }
  }
}

/* ---------- road markings: centre dashes, zebra crossings, stop lines ---------- */
function roadMarks(mb) {
  const R = CITY.ROAD, y = 0.012, N = CITY.NB, H = CITY.HALF;
  for (let j = 0; j <= N; j++) for (let i = 0; i < N; i++) {
    const c = CITY.streetC(j), a = CITY.streetC(i) + R / 2 + 4.5, b = CITY.streetC(i + 1) - R / 2 - 4.5;
    for (let t = a + 1; t < b - 2; t += 6) { flatRect(mb, t, c - 0.08, t + 3, c + 0.08, y, PAL.dash); flatRect(mb, c - 0.08, t, c + 0.08, t + 3, y, PAL.dash); }
    // parking lane edge, a thin line
    for (const s of [-1, 1]) { const e = c + s * (R / 2 - 2.5); flatRect(mb, a, e - 0.05, b, e + 0.05, y, PAL.dash); flatRect(mb, e - 0.05, a, e + 0.05, b, y, PAL.dash); }
  }
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = CITY.streetC(i), z = CITY.streetC(j);
    // a crossing on each road leaving the junction
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ex = x + dx * (R / 2 + 2.1), ez = z + dz * (R / 2 + 2.1);
      if (Math.abs(ex) > H - 1 || Math.abs(ez) > H - 1) continue;
      for (let k = -R / 2 + 0.9; k < R / 2 - 0.8; k += 1.15) {
        if (dx) flatRect(mb, ex - 1.6, z + k, ex + 1.6, z + k + 0.6, y, PAL.dash); else flatRect(mb, x + k, ez - 1.6, x + k + 0.6, ez + 1.6, y, PAL.dash);
      }
      // stop line on the incoming half (traffic keeps right)
      const sx = x + dx * (R / 2 + 4.3), sz = z + dz * (R / 2 + 4.3);
      if (dx) flatRect(mb, sx - 0.2, dx > 0 ? z - R / 2 + 0.3 : z, sx + 0.2, dx > 0 ? z : z + R / 2 - 0.3, y, PAL.dash);
      else flatRect(mb, dz > 0 ? x : x - R / 2 + 0.3, sz - 0.2, dz > 0 ? x + R / 2 - 0.3 : x, sz + 0.2, y, PAL.dash);
    }
  }
}

/* ---------- buildings ---------- */
const FACES = {
  // origin corner, turn, and which way the face runs; local +z is out of the wall
  n: b => [b.x1, b.z0, Math.PI, b.x1 - b.x0],
  s: b => [b.x0, b.z1, 0, b.x1 - b.x0],
  e: b => [b.x1, b.z1, Math.PI / 2, b.z1 - b.z0],
  w: b => [b.x0, b.z0, -Math.PI / 2, b.z1 - b.z0]
};

function buildingMesh(mb, gl, b) {
  const st = CITY.STYLES[b.style], R = CITY.rng(b.seed);
  const wall = st.wall, trim = st.trim, h = b.h, y0 = CITY.CURB - 0.02;
  const kind = b.kind, brick = [0, 1, 3, 7].includes(b.style);
  mb.reset(); gl.reset();
  // body, roof and parapet
  mb.span(b.x0, y0, b.z0, b.x1, h, b.z1, wall, 'bt');
  const p = 0.3, ph = kind === 'booth' ? 0.15 : kind === 'shop' || kind === 'diner' ? 0.6 : 0.75;
  mb.span(b.x0 + p, h - 0.25, b.z0 + p, b.x1 - p, h - 0.05, b.z1 - p, st.roof, 'b');
  for (const [x0, z0, x1, z1] of [[b.x0, b.z0, b.x1, b.z0 + p], [b.x0, b.z1 - p, b.x1, b.z1], [b.x0, b.z0 + p, b.x0 + p, b.z1 - p], [b.x1 - p, b.z0 + p, b.x1, b.z1 - p]]) mb.span(x0, h, z0, x1, h + ph, z1, wall, 'b');
  // cornice: a cap on the parapet, heavier on older buildings
  const capOut = b.cornice === 0 ? 0.08 : 0.32;
  mb.span(b.x0 - capOut, h + ph, b.z0 - capOut, b.x1 + capOut, h + ph + (b.cornice ? 0.32 : 0.14), b.z1 + capOut, trim, '');
  if (b.cornice >= 1) mb.span(b.x0 - 0.14, h + ph - 0.3, b.z0 - 0.14, b.x1 + 0.14, h + ph, b.z1 + 0.14, shade(trim, 0.86), 'bt');
  if (b.cornice === 2 && b.floors > 2) mb.span(b.x0 - 0.1, h - FH_ * 1 + 0.0, b.z0 - 0.1, b.x1 + 0.1, h - FH_ + 0.25, b.z1 + 0.1, trim, '');
  // plinth and a string course over the ground floor
  mb.span(b.x0 - 0.05, y0, b.z0 - 0.05, b.x1 + 0.05, 0.62, b.z1 + 0.05, shade(wall, 0.72), 'b');
  if (b.floors > 1 && (brick || kind === 'tower')) mb.span(b.x0 - 0.08, GF_ - 0.18, b.z0 - 0.08, b.x1 + 0.08, GF_ + 0.06, b.z1 + 0.08, trim, '');
  if (b.floors > 2 && brick && R() < 0.5) for (let k = 2; k < b.floors; k++) mb.span(b.x0 - 0.05, GF_ + (k - 1) * FH_ - 0.08, b.z0 - 0.05, b.x1 + 0.05, GF_ + (k - 1) * FH_ + 0.04, b.z1 + 0.05, shade(wall, 0.85), 'b');
  if (kind === 'diner') mb.span(b.x0 - 0.06, 3.0, b.z0 - 0.06, b.x1 + 0.06, 3.5, b.z1 + 0.06, 0xc0392b, 'b');

  for (const f of ['n', 's', 'e', 'w']) {
    const flag = b.faces[f]; if (!flag) continue;
    const [ox, oz, ry, L] = FACES[f](b);
    mb.push().at(ox, 0, oz, ry); gl.push().at(ox, 0, oz, ry);
    face(mb, gl, b, st, R, f, flag, L);
    mb.pop(); gl.pop();
  }
  // roof clutter
  for (const r of b.roof) roofThing(mb, gl, b, st, r, h);
  if (b.sign === 'burger') burger(mb, (b.x0 + b.x1) / 2, h + 0.6, (b.z0 + b.z1) / 2);
  mb.reset(); gl.reset();
}
const GF_ = CITY.GF, FH_ = CITY.FH;

function face(mb, gl, b, st, R, f, flag, L) {
  const trim = st.trim, wall = st.wall, kind = b.kind, front = f === b.front;
  const tower = kind === 'tower';
  const nb = Math.max(1, Math.floor((L - 1) / (tower ? 3.4 : 3.1))), bay = L / nb;
  // upper floors
  if (tower) {
    for (let i = 0; i <= nb; i++) mb.box(i * bay, GF_, 0.08, 0.42, b.h - GF_, 0.16, trim, 'bn');
    for (let k = 1; k < b.floors; k++) {
      const fy = GF_ + (k - 1) * FH_;
      mb.span(0, fy - 0.05, 0, L, fy + 0.55, 0.1, shade(wall, 0.95), 'bn');
      for (let i = 0; i < nb; i++) gl.quad([i * bay + 0.21, fy + 0.55, 0.02], [i * bay + bay - 0.21, fy + 0.55, 0.02], [i * bay + bay - 0.21, fy + FH_ - 0.05, 0.02], [i * bay + 0.21, fy + FH_ - 0.05, 0.02], (i + k) % 5 === 0 ? PAL.glassDark : PAL.glass);
    }
  } else if (b.floors > 1) {
    const back = flag === 2, w = back ? 1.05 : b.arch ? 1.15 : 1.25, hh = back ? 1.5 : 1.75;
    for (let k = 1; k < b.floors; k++) {
      const yb = GF_ + (k - 1) * FH_ + 0.8;
      for (let i = 0; i < nb; i++) {
        const cx = (i + 0.5) * bay;
        if (b.fire === f && !back && Math.abs(cx - L / 2) < 2.4) { win(mb, gl, cx, yb - 0.75, 1.0, 2.35, trim, false, false, true); continue; } // a door onto the fire escape
        win(mb, gl, cx, yb, w, hh, trim, b.arch && !back, back);
        if (!back && R() < b.ac) mb.box(cx + 0.2, yb - 0.02, 0.3, 0.72, 0.46, 0.6, PAL.vent, 'b');
      }
    }
  }
  // ground floor
  if (flag === 2) {
    mb.box(L * 0.3, CITY.CURB, 0.03, 1.0, 2.2, 0.06, shade(PAL.door, 0.8), 'bn');
    if (L > 6) win(mb, gl, L * 0.7, 1.4, 0.9, 1.0, trim, false, true);
    return;
  }
  const shopFront = b.shop === 1 && (front || kind !== 'walkup');
  if (tower) lobby(mb, gl, b, L, nb, bay, trim, front);
  else if (shopFront) storefront(mb, gl, b, L, nb, bay, trim, R, front);
  else if (b.shop === 2 && front) {
    const gw = Math.min(3.2, L - 1.5);
    mb.box(L / 2, CITY.CURB, 0.06, gw + 0.4, 3.3, 0.12, trim, 'bn');
    for (let y = CITY.CURB; y < 3.1; y += 0.3) mb.box(L / 2, y, 0.13, gw, 0.28, 0.04, y % 0.6 < 0.3 ? 0xb8bcc2 : 0xa8acb2, 'bn');
  } else {
    // a front door up two steps, windows either side
    const dx = front ? L / 2 : -1;
    for (let i = 0; i < nb; i++) { const cx = (i + 0.5) * bay; if (front && Math.abs(cx - dx) < bay / 2) continue; win(mb, gl, cx, 1.25, 1.2, 1.9, trim, false, false); }
    if (front) {
      mb.box(dx, CITY.CURB, 0.1, 1.7, 3.15, 0.2, trim, 'bn');
      mb.box(dx, CITY.CURB + 0.36, 0.11, 1.2, 2.55, 0.2, PAL.door, 'bn');
      gl.quad([dx - 0.35, 2.0, 0.215], [dx + 0.35, 2.0, 0.215], [dx + 0.35, 2.7, 0.215], [dx - 0.35, 2.7, 0.215], PAL.glass);
      mb.box(dx, CITY.CURB, 0.55, 2.0, 0.18, 1.1, shade(trim, 0.8), 'b');
      mb.box(dx, CITY.CURB + 0.18, 0.4, 1.8, 0.18, 0.8, shade(trim, 0.9), 'b');
      mb.box(dx, 3.25, 0.35, 2.0, 0.15, 0.7, trim, '');
    }
  }
  // fire escape: a landing per floor, rails, stairs zig-zagging down, a drop ladder over the pavement
  if (b.fire === f && b.floors > 2) fireEscape(mb, b, L);
}

// one window: glass with a white frame, a sill, a lintel (or an arch), a glazing bar or two
function win(mb, gl, cx, yb, w, h, trim, arch, plain, door) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = yb + h, fr = 0.13, d = 0.1;
  gl.quad([x0, yb, 0.012], [x1, yb, 0.012], [x1, y1, 0.012], [x0, y1, 0.012], door ? PAL.glassDark : PAL.glass);
  mb.box(cx, yb - 0.14, 0.12, w + 0.45, 0.14, 0.24, trim, 'bn');                    // sill
  if (plain) return;
  mb.box(x0 - fr / 2, yb, d / 2, fr, h, d, trim, 'bnt'); mb.box(x1 + fr / 2, yb, d / 2, fr, h, d, trim, 'bnt'); // jambs
  if (arch) {
    const r = w / 2 + fr, n = 6;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + i / n * Math.PI, c = -Math.PI / 2 + (i + 1) / n * Math.PI;
      mb.quad([cx + Math.sin(a) * (r - fr), y1 + Math.cos(a) * (r - fr) * 0.8, d], [cx + Math.sin(a) * r, y1 + Math.cos(a) * r * 0.8, d], [cx + Math.sin(c) * r, y1 + Math.cos(c) * r * 0.8, d], [cx + Math.sin(c) * (r - fr), y1 + Math.cos(c) * (r - fr) * 0.8, d], trim);
      gl.tri([cx, y1, 0.012], [cx + Math.sin(a) * (r - fr), y1 + Math.cos(a) * (r - fr) * 0.8, 0.012], [cx + Math.sin(c) * (r - fr), y1 + Math.cos(c) * (r - fr) * 0.8, 0.012], PAL.glass);
    }
    mb.box(cx, y1 + (r - fr) * 0.8 - 0.02, d / 2 + 0.03, 0.22, 0.32, d + 0.06, shade(trim, 0.9), 'bn');  // keystone
  } else {
    mb.box(cx, y1, d / 2 + 0.02, w + fr * 2 + 0.16, 0.22, d + 0.04, trim, 'bn');        // lintel
  }
  if (!door) { mb.box(cx, yb, 0.04, 0.06, h, 0.05, trim, 'bnt'); mb.box(cx, yb + h * 0.62, 0.04, w, 0.06, 0.05, trim, 'bn'); }
}

function storefront(mb, gl, b, L, nb, bay, trim, R, front) {
  const top = GF_ - 0.2, signY = top - 0.95, awnC = b.awn >= 0 ? CITY.AWNINGS[b.awn] : 0x2d3037;
  const signC = b.kind === 'diner' ? 0xffffff : b.awn >= 0 && R() < 0.5 ? 0x2d3037 : awnC;
  mb.span(0, signY, 0, L, top, 0.16, signC, 'bn');                                     // sign band
  if (b.kind === 'diner' || R() < 0.7) mb.span(L * 0.25, signY + 0.22, 0.16, L * 0.75, top - 0.22, 0.2, b.kind === 'diner' ? 0xc0392b : 0xf4f1e8, 'bn'); // lettering panel
  for (let i = 0; i <= nb; i++) mb.box(Math.min(L - 0.2, Math.max(0.2, i * bay)), CITY.CURB, 0.08, 0.4, signY - CITY.CURB, 0.16, trim, 'bn'); // piers
  for (let i = 0; i < nb; i++) {
    const a = i * bay + 0.22, c = (i + 1) * bay - 0.22, door = front && i === Math.floor(nb / 2);
    mb.span(a, CITY.CURB, 0, c, door ? CITY.CURB + 0.05 : 0.72, 0.1, shade(b.kind === 'diner' ? 0xc0392b : trim, 0.75), 'bn');  // stall riser
    gl.quad([a, door ? CITY.CURB + 0.05 : 0.72, 0.02], [c, door ? CITY.CURB + 0.05 : 0.72, 0.02], [c, signY - 0.05, 0.02], [a, signY - 0.05, 0.02], door ? PAL.glassDark : PAL.glass);
    if (door) { mb.box((a + c) / 2, CITY.CURB, 0.05, 0.08, signY - CITY.CURB, 0.08, trim, 'bn'); mb.box((a + c) / 2 - 0.25, 1.2, 0.09, 0.04, 0.5, 0.04, 0xd8d8d8, 'bn'); }
    else mb.box((a + c) / 2, 0.72, 0.04, 0.05, signY - 0.78, 0.05, trim, 'bn');
  }
  // awning over the shop front
  if (b.awn >= 0) {
    const ay = signY - 0.05, out = 1.35, drop = 0.7, striped = R() < 0.45;
    const n = striped ? Math.max(2, Math.round(L / 0.8)) : 1;
    for (let i = 0; i < n; i++) {
      const a = 0.15 + (L - 0.3) * i / n, c = 0.15 + (L - 0.3) * (i + 1) / n, col = striped && i % 2 ? 0xf7f3ea : awnC;
      mb.quad([a, ay, 0.05], [a, ay - drop, out], [c, ay - drop, out], [c, ay, 0.05], col);
      mb.quad([a, ay - drop, out], [a, ay - drop - 0.28, out], [c, ay - drop - 0.28, out], [c, ay - drop, out], shade(col, 0.85));
      mb.quad([c, ay, 0.05], [c, ay - drop, out], [a, ay - drop, out], [a, ay, 0.05], shade(col, 0.6)); // underside
    }
    mb.tri([0.15, ay, 0.05], [0.15, ay - drop - 0.28, out], [0.15, ay - drop, out], shade(awnC, 0.8));
    mb.tri([L - 0.15, ay, 0.05], [L - 0.15, ay - drop, out], [L - 0.15, ay - drop - 0.28, out], shade(awnC, 0.8));
  }
}

function lobby(mb, gl, b, L, nb, bay, trim, front) {
  for (let i = 0; i <= nb; i++) mb.box(i * bay, CITY.CURB, 0.12, 0.5, GF_ - CITY.CURB, 0.24, trim, 'bn');
  for (let i = 0; i < nb; i++) gl.quad([i * bay + 0.25, CITY.CURB, 0.02], [(i + 1) * bay - 0.25, CITY.CURB, 0.02], [(i + 1) * bay - 0.25, GF_ - 0.25, 0.02], [i * bay + 0.25, GF_ - 0.25, 0.02], PAL.glassDark);
  if (front) { const c = L / 2; mb.span(c - 2.4, GF_ - 0.5, 0, c + 2.4, GF_ - 0.25, 2.6, trim, ''); mb.box(c - 2.2, CITY.CURB, 2.4, 0.12, GF_ - 0.65, 0.12, PAL.metal); mb.box(c + 2.2, CITY.CURB, 2.4, 0.12, GF_ - 0.65, 0.12, PAL.metal); }
}

function fireEscape(mb, b, L) {
  const m = PAL.metal, w = 3.6, cx = L / 2, d = 1.25;
  for (let k = 1; k < b.floors; k++) {
    const y = GF_ + (k - 1) * FH_ - 0.08;
    mb.span(cx - w / 2, y, 0, cx + w / 2, y + 0.08, d, shade(m, 0.85), 'n');            // landing
    mb.span(cx - w / 2, y + 0.98, d - 0.04, cx + w / 2, y + 1.04, d + 0.02, m, 'n');      // top rail
    mb.span(cx - w / 2, y + 0.5, d - 0.03, cx + w / 2, y + 0.53, d, m, 'n');
    for (const sx of [cx - w / 2, cx + w / 2]) { mb.span(sx - 0.03, y + 0.98, 0, sx + 0.03, y + 1.04, d, m, 'n'); }
    for (let t = 0; t <= 6; t++) { const x = cx - w / 2 + t * w / 6; mb.span(x - 0.025, y, d - 0.03, x + 0.025, y + 1.0, d, m, 'n'); }
    // brackets under the landing
    mb.tri([cx - w / 2 + 0.1, y, 0.01], [cx - w / 2 + 0.1, y - 0.7, 0.01], [cx - w / 2 + 0.1, y, d - 0.1], m);
    mb.tri([cx + w / 2 - 0.1, y, 0.01], [cx + w / 2 - 0.1, y, d - 0.1], [cx + w / 2 - 0.1, y - 0.7, 0.01], m);
    if (k < b.floors - 1) {
      // stairs up to the next landing, alternating sides
      const s = k % 2 ? 1 : -1, x0 = cx - s * (w / 2 - 0.3), x1 = cx + s * (w / 2 - 0.9), y1 = y + FH_;
      const len = Math.hypot(x1 - x0, y1 - y), ang = Math.atan2(y1 - y, x1 - x0);
      mb.push().at(x0, y + 0.08, d / 2 + 0.1, 0, 0, ang);
      mb.box(len / 2, -0.04, 0, len, 0.08, 0.6, shade(m, 0.8), '');
      mb.box(len / 2, 0.85, 0.32, len, 0.05, 0.04, m, ''); // hand rail
      mb.pop();
    }
  }
  // drop ladder from the first landing
  const y = GF_ - 0.08;
  mb.span(cx + w / 2 - 0.9, y - 2.2, d - 0.35, cx + w / 2 - 0.85, y, d - 0.3, m, ''); mb.span(cx + w / 2 - 0.35, y - 2.2, d - 0.35, cx + w / 2 - 0.3, y, d - 0.3, m, '');
  for (let t = 1; t < 8; t++) mb.span(cx + w / 2 - 0.9, y - t * 0.28, d - 0.35, cx + w / 2 - 0.3, y - t * 0.28 + 0.04, d - 0.3, m, '');
}

function roofThing(mb, gl, b, st, r, h) {
  const y = h - 0.05;
  if (r.k === 'vent') { mb.box(r.x, y, r.z, r.w, r.h, r.d, PAL.vent); mb.box(r.x, y + r.h, r.z, r.w * 0.6, 0.12, r.d * 0.6, shade(PAL.vent, 0.85)); }
  else if (r.k === 'hut') { mb.span(r.x, y, r.z, r.x + r.w, y + r.h, r.z + r.d, st.wall, 'b'); mb.span(r.x - 0.12, y + r.h, r.z - 0.12, r.x + r.w + 0.12, y + r.h + 0.18, r.z + r.d + 0.12, st.trim, ''); mb.span(r.x + r.w / 2 - 0.45, y, r.z + r.d, r.x + r.w / 2 + 0.45, y + 2.1, r.z + r.d + 0.05, PAL.darkMetal, 'b'); }
  else if (r.k === 'tank') {
    const wood = 0x8b5e3c;
    for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) mb.box(r.x + dx, y, r.z + dz, 0.12, 2.2, 0.12, PAL.darkMetal);
    mb.span(r.x - 1.2, y + 2.1, r.z - 1.2, r.x + 1.2, y + 2.25, r.z + 1.2, PAL.darkMetal);
    mb.prism(r.x, y + 2.25, r.z, 1.25, 1.2, 2.4, 10, wood);
    for (const yy of [2.7, 3.6, 4.3]) mb.prism(r.x, y + yy, r.z, 1.27, 1.27, 0.08, 10, PAL.darkMetal, null);
    mb.prism(r.x, y + 4.65, r.z, 1.38, 0, 0.9, 10, shade(wood, 0.7));
  } else if (r.k === 'sky') { mb.box(r.x + 0.8, y, r.z + 0.6, 1.8, 0.35, 1.4, st.trim); gl.quad([r.x, y + 0.36, r.z], [r.x, y + 0.36, r.z + 1.2], [r.x + 1.6, y + 0.36, r.z + 1.2], [r.x + 1.6, y + 0.36, r.z], PAL.glass); }
}

// the big burger on the diner roof
function burger(mb, x, y, z) {
  const bun = 0xd99a4a, top = 0xe0a352;
  mb.box(x - 0.5, y - 0.6, z, 0.15, 1.4, 0.15, PAL.darkMetal); mb.box(x + 0.5, y - 0.6, z, 0.15, 1.4, 0.15, PAL.darkMetal);
  y += 0.8;
  mb.prism(x, y, z, 1.45, 1.6, 0.45, 12, bun);
  mb.prism(x, y + 0.45, z, 1.75, 1.7, 0.18, 12, 0x6aa84f);                   // lettuce
  mb.prism(x, y + 0.63, z, 1.62, 1.62, 0.42, 12, 0x6b3a22);                  // patty
  mb.taper(x, y + 1.05, z, 2.9, 2.9, 2.9, 2.9, 0.08, 0xf1c40f);              // cheese
  mb.prism(x, y + 1.13, z, 1.5, 1.5, 0.16, 12, 0xd63c2f);                    // tomato
  mb.ico(x, y + 1.35, z, 1.7, top, 1, 0.62, 1);                              // bun top
  const R = CITY.rng(7);
  for (let i = 0; i < 18; i++) { const a = R() * 6.28, rr = R() * 1.25, yy = y + 1.35 + Math.sqrt(Math.max(0, 1 - (rr / 1.7) ** 2)) * 1.05; mb.box(x + Math.sin(a) * rr, yy, z + Math.cos(a) * rr, 0.12, 0.05, 0.07, 0xfaf3e0); }
}
