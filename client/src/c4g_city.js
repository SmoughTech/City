'use strict';
/* ================= THE CITY (client): streets, buildings, water =================
   Turns the shared layout (shared/city.js) into meshes in Sunder's scene: blocks and pavements, buildings, parks, street
   furniture, and the water: the river and its bridges, the harbour with its quay, piers and beach, park ponds and plaza
   pools. Everything static is merged per block, so the whole city is about a hundred draw calls. This replaces Sunder's
   terrain, grass, forests and towns. */
const CITY = SH.CITYLIB;
// colours here are screen colours (0xrrggbb) turned linear for the vertex buffers (Sunder lights in linear space)
const _clin = new Map();
function clin(hex) {
  let v = _clin.get(hex); if (v) return v;
  const f = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  v = [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)]; _clin.set(hex, v); return v;
}
function shade(hex, k) { const r = Math.min(255, ((hex >> 16) & 255) * k) | 0, g = Math.min(255, ((hex >> 8) & 255) * k) | 0, b = Math.min(255, (hex & 255) * k) | 0; return (r << 16) | (g << 8) | b; }
/* ---------- the mesh builder (from City's own engine) ----------
   Builds flat-shaded, vertex-coloured geometry from simple shapes, the low-poly look. Everything static is merged into a few
   big meshes, so a whole neighbourhood costs a handful of draw calls. Shapes are placed with a matrix stack (at / push / pop). */
// affine 3x4 matrices as plain arrays [a b c tx, d e f ty, g h i tz], so the builder needs nothing from three.js
const M3 = {
  id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
  mul(a, b) { // a * b
    const o = new Array(12);
    for (let r = 0; r < 3; r++) {
      const i = r * 4;
      o[i] = a[i] * b[0] + a[i + 1] * b[4] + a[i + 2] * b[8];
      o[i + 1] = a[i] * b[1] + a[i + 1] * b[5] + a[i + 2] * b[9];
      o[i + 2] = a[i] * b[2] + a[i + 1] * b[6] + a[i + 2] * b[10];
      o[i + 3] = a[i] * b[3] + a[i + 1] * b[7] + a[i + 2] * b[11] + a[i + 3];
    }
    return o;
  },
  tr: (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z],
  ry: t => { const c = Math.cos(t), s = Math.sin(t); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]; },
  rx: t => { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]; },
  rz: t => { const c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]; },
  sc: (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0]
};
class MB {
  constructor() { this.p = []; this.c = []; this.m = M3.id(); this.st = []; }
  get count() { return this.p.length / 9; }
  push() { this.st.push(this.m.slice()); return this; }
  pop() { this.m = this.st.pop(); return this; }
  reset() { this.m = M3.id(); this.st.length = 0; return this; }
  // move the origin to (x, y, z) and turn it by ry (then rx, rz), relative to the current origin
  at(x, y, z, ry, rx, rz) {
    this.m = M3.mul(this.m, M3.tr(x, y, z));
    if (ry) this.m = M3.mul(this.m, M3.ry(ry));
    if (rx) this.m = M3.mul(this.m, M3.rx(rx));
    if (rz) this.m = M3.mul(this.m, M3.rz(rz));
    return this;
  }
  scale(x, y, z) { this.m = M3.mul(this.m, M3.sc(x, y, z)); return this; }
  _pt(a) { const m = this.m, x = a[0], y = a[1], z = a[2]; this.p.push(m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]); }
  tri(a, b, c, col) {
    const k = typeof col === 'number' ? clin(col) : col;
    this._pt(a); this._pt(b); this._pt(c);
    for (let i = 0; i < 3; i++) this.c.push(k[0], k[1], k[2]);
    return this;
  }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); return this; }
  // box centred on x/z, standing on y (y is the bottom); skip: string of faces to leave out (b t n s e w)
  box(x, y, z, w, h, d, col, skip) {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2, c = col;
    const S = skip == null ? 'b' : skip;
    if (!S.includes('t')) this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], c);
    if (!S.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c);
    if (!S.includes('s')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c);
    if (!S.includes('n')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], c);
    if (!S.includes('e')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], c);
    if (!S.includes('w')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], c);
    return this;
  }
  // box from corner to corner
  span(x0, y0, z0, x1, y1, z1, col, skip) { return this.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, col, skip); }
  // upright prism / cylinder / cone: radius r0 at the bottom, r1 at the top
  prism(x, y, z, r0, r1, h, n, col, capCol, a0) {
    a0 = a0 || 0; const P = [];
    for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; P.push([Math.sin(a), Math.cos(a)]); }
    for (let i = 0; i < n; i++) {
      const [s0, c0] = P[i], [s1, c1] = P[(i + 1) % n];
      if (r1 > 0) this.quad([x + s0 * r0, y, z + c0 * r0], [x + s1 * r0, y, z + c1 * r0], [x + s1 * r1, y + h, z + c1 * r1], [x + s0 * r1, y + h, z + c0 * r1], col);
      else this.tri([x + s0 * r0, y, z + c0 * r0], [x + s1 * r0, y, z + c1 * r0], [x, y + h, z], col);
      if (r1 > 0 && capCol !== null) this.tri([x, y + h, z], [x + s0 * r1, y + h, z + c0 * r1], [x + s1 * r1, y + h, z + c1 * r1], capCol || col);
    }
    return this;
  }
  // a round blob: icosahedron (20 faces) stretched by sx, sy, sz
  ico(x, y, z, r, col, sx, sy, sz) {
    sx = (sx || 1) * r; sy = (sy || 1) * r; sz = (sz || 1) * r;
    const t = (1 + Math.sqrt(5)) / 2, n = Math.hypot(1, t);
    const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v => [x + v[0] / n * sx, y + v[1] / n * sy, z + v[2] / n * sz]);
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (const f of F) this.tri(V[f[0]], V[f[1]], V[f[2]], typeof col === 'function' ? col() : col);
    return this;
  }
  // a box whose top is narrower or wider than its bottom (torso, shoes, car bodies): bottom w0 x d0, top w1 x d1, top shifted forward by sh
  taper(x, y, z, w0, d0, w1, d1, h, col, sh) {
    sh = sh || 0;
    const b = [[x - w0 / 2, y, z - d0 / 2], [x + w0 / 2, y, z - d0 / 2], [x + w0 / 2, y, z + d0 / 2], [x - w0 / 2, y, z + d0 / 2]];
    const t = [[x - w1 / 2, y + h, z - d1 / 2 + sh], [x + w1 / 2, y + h, z - d1 / 2 + sh], [x + w1 / 2, y + h, z + d1 / 2 + sh], [x - w1 / 2, y + h, z + d1 / 2 + sh]];
    this.quad(t[0], t[3], t[2], t[1], col); this.quad(b[0], b[1], b[2], b[3], col);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(b[j], b[i], t[i], t[j], col); }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(this.p), col = new Float32Array(this.c), nor = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 9) {
      const ax = pos[i + 3] - pos[i], ay = pos[i + 4] - pos[i + 1], az = pos[i + 5] - pos[i + 2];
      const bx = pos[i + 6] - pos[i], by = pos[i + 7] - pos[i + 1], bz = pos[i + 8] - pos[i + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (let k = 0; k < 9; k += 3) { nor[i + k] = nx; nor[i + k + 1] = ny; nor[i + k + 2] = nz; }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (g.computeBoundingSphere) g.computeBoundingSphere();
    return g;
  }
  mesh(mat, shadows) {
    const m = new THREE.Mesh(this.geometry(), mat);
    m.castShadow = shadows !== false; m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix && m.updateMatrix();
    return m;
  }
}
// shared materials: solid painted surfaces, glass, see-through mesh (fences)
const MAT = {
  solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }),
  glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.25, emissive: 0x000000 }),
  wire: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.2, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide })
};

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
    if (this.group) { scene.remove(this.group); this.group.traverse(o => o.geometry && o.geometry.dispose()); for (const b of this.cols || []) Col.removeBox(b); }
    this.seed = seed;
    const C = this.city = SH.city() || CITY.gen(seed); this.world = CITY.world(C);   // (the camera keeps out of walls with its ray)
    // the city's walls and furniture block you on this side too (the server has the same boxes)
    this.cols = SH.cityBoxes().map(b => Col.addBox(b));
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
      carMesh(c.ps, c.pg, v.x, 0, v.z, v.yaw, v.t, CITY.CAR_COLORS[v.c]);
      this.parked[i] = { c, s: [s0, c.ps.p.length], g: [g0, c.pg.p.length], x: v.x, z: v.z };
    });
    waterworks(G);
    let tris = 0;
    for (const c of chunks.values()) {
      if (c.flat.count) { const m = c.flat.mesh(MAT.solid, false); G.add(m); tris += c.flat.count; }
      if (c.s.count) { G.add(c.s.mesh(CUT.solid, true)); tris += c.s.count; }
      if (c.g.count) { G.add(c.g.mesh(CUT.glass, false)); tris += c.g.count; }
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
    this.tris = tris;
    scene.add(G);
  },
  // every frame: lamps and their light pools by night, the see-through hole round you, the signals
  tick(dt) {
    if (!this.group) return;
    const n = clamp(G.night || 0, 0, 1);
    GLOW.lamp.color.setRGB(0.25 + 2.2 * n, 0.24 + 2.0 * n, 0.2 + 1.5 * n); GLOW.pool.opacity = 0.32 * n; this.poolMesh.visible = n > 0.05;
    const c = me(); if (c) CUT.at(c.pos, camera.position);
    if (typeof Net !== 'undefined' && Net.connected) this.signals(performance.now() / 1000 + (Net.offset || 0));
  },
  // a parked car someone drove off: squash its triangles out of sight and stop it blocking
  hiddenParked: [],
  hideParked(i) {
    if (!this.hiddenParked.includes(i)) this.hiddenParked.push(i);
    const P = this.parked && this.parked[i]; if (!P) return;
    const C = this.city.cars[i]; if (C) { this.city.boxes[C.box].off = true; const cb = this.cols && this.cols[C.box]; if (cb && !cb.off) { cb.off = true; Col.removeBox(cb); } }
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
  ground(G) { cityGround(G); }
};

/* ---------- ground: pavements, kerbs, yards, parks, the court ---------- */
function blockGround(mb, b0) {
  const y = CITY.CURB, W = CITY.WALK;
  const b = Object.assign({}, b0); if (b0.river === 's') b.z1 = CITY.CH0; else if (b0.river === 'n') b.z0 = CITY.CH1;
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
    if (j === CITY.RIVER_J) { const c = CITY.streetC(i); continue; }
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
      if (j === CITY.RIVER_J && dx) continue; if (j === CITY.RIVER_J && Math.abs(ez - CITY.RIVER_C) < 12) continue;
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

/* ================= CITY: street furniture and cars ================= */
function propMesh(mb, gl, wire, p) {
  const y = p.bridge ? 0 : SH.terrainH(p.x, p.z) > 0.1 || p.k === 'rail' ? CITY.CURB : 0, s = p.s || 1;
  mb.reset(); gl.reset(); wire.reset();
  mb.push().at(p.x, y, p.z, p.yaw);
  gl.push().at(p.x, y, p.z, p.yaw);
  switch (p.k) {
    case 'lamp': {
      mb.prism(0, 0, 0, 0.16, 0.14, 0.4, 6, PAL.darkMetal);
      mb.prism(0, 0.4, 0, 0.09, 0.07, 4.8, 6, 0x6c7078);
      mb.box(0, 5.05, 0.65, 0.08, 0.08, 1.3, 0x6c7078);
      mb.box(0, 4.88, 1.3, 0.34, 0.2, 0.6, 0x4a4e56);
      mb.box(0, 4.86, 1.3, 0.26, 0.03, 0.48, 0x8a8a84, 'tnsew');
      const G = CityView.glow;
      if (G) {
        G.lamp.reset(); G.lamp.push().at(p.x, y, p.z, p.yaw); G.lamp.box(0, 4.855, 1.3, 0.26, 0.03, 0.48, 0xfff3c4, 'tnsew'); G.lamp.pop();
        // a pool of light on the ground under the lamp
        G.pool.reset(); G.pool.push().at(p.x, y, p.z, p.yaw);
        const r = 4.2, n = 10;
        for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2; G.pool.tri([0, 0.03, 1.3], [Math.sin(a1) * r, 0.03, 1.3 + Math.cos(a1) * r], [Math.sin(a0) * r, 0.03, 1.3 + Math.cos(a0) * r], 0xffe2a0); }
        G.pool.pop();
      }
      break;
    }
    case 'light': {
      mb.prism(0, 0, 0, 0.09, 0.08, 3.6, 6, 0x3d4047);
      // one head faces traffic along x, one along z; their lit lamps are separate meshes switched by the signal plan
      for (const [axis, a] of [['x', Math.atan2(p.fx || 1, 0)], ['z', Math.atan2(0, p.fz || 1)]]) {
        mb.push().at(0, 0, 0, a);
        mb.box(0, 2.55, 0.18, 0.34, 0.95, 0.24, 0x2b2d31);
        mb.box(0, 3.25, 0.31, 0.2, 0.18, 0.04, 0x5a2a26); mb.box(0, 2.98, 0.31, 0.2, 0.18, 0.04, 0x5a4e22); mb.box(0, 2.7, 0.31, 0.2, 0.18, 0.04, 0x1f3f2a);
        mb.box(0, 3.45, 0.24, 0.36, 0.05, 0.3, 0x2b2d31);
        mb.pop();
        const G = CityView.glow; if (G) for (const [k, y, col] of [['r', 3.25, 0xff4a3a], ['y', 2.98, 0xffc83a], ['g', 2.7, 0x3aff7a]]) {
          const g = G.tl[axis][k]; g.reset(); g.push().at(p.x, y + CITY.CURB, p.z, a); g.box(0, -0.0, 0.335, 0.19, 0.17, 0.01, col, 'btnew'); g.pop();
        }
      }
      mb.box(0.18, 1.9, 0, 0.12, 0.35, 0.32, 0x2b2d31); // push button box
      break;
    }
    case 'tree': {
      if (p.pit) { mb.span(-0.65, 0.002, -0.65, 0.65, 0.008, 0.65, 0x6e5a45, 'b'); mb.box(0, 0, -0.65, 1.3, 0.05, 0.06, PAL.kerb, 'b'); mb.box(0, 0, 0.65, 1.3, 0.05, 0.06, PAL.kerb, 'b'); }
      const R = CITY.rng((p.x * 73856093) ^ (p.z * 19349663));
      const g = [0x6aa84f, 0x5b9a43, 0x7dbb5a, 0x4f8f3c][Math.floor(R() * 4)], tr = 0x7a5536;
      mb.prism(0, 0, 0, 0.15 * s, 0.1 * s, 2.3 * s, 6, tr);
      mb.ico(0, 2.9 * s, 0, 1.35 * s, g, 1, 0.9, 1);
      mb.ico(0.55 * s, 3.4 * s, 0.2 * s, 0.95 * s, shade(g, 1.08), 1, 0.9, 1);
      mb.ico(-0.45 * s, 3.55 * s, -0.25 * s, 0.85 * s, shade(g, 0.92), 1, 0.9, 1);
      if (p.park) mb.ico(0.1 * s, 4.1 * s, 0.1 * s, 0.75 * s, shade(g, 1.12), 1, 0.9, 1);
      break;
    }
    case 'hydrant': {
      const r = 0xd63c2f;
      mb.prism(0, 0, 0, 0.17, 0.17, 0.08, 6, shade(r, 0.8));
      mb.prism(0, 0.08, 0, 0.13, 0.12, 0.5, 6, r);
      mb.prism(0, 0.58, 0, 0.15, 0.15, 0.05, 6, shade(r, 0.8));
      mb.ico(0, 0.66, 0, 0.12, r, 1, 0.7, 1);
      mb.box(0.15, 0.36, 0, 0.12, 0.12, 0.12, shade(r, 0.85)); mb.box(-0.15, 0.36, 0, 0.12, 0.12, 0.12, shade(r, 0.85));
      break;
    }
    case 'bin': mb.prism(0, 0, 0, 0.27, 0.3, 0.88, 8, 0x2f6b45); mb.prism(0, 0.88, 0, 0.32, 0.3, 0.07, 8, 0x255538); break;
    case 'bench': {
      const wood = 0xa0703c, leg = 0x3a3d44;
      for (const x of [-0.75, 0.75]) { mb.box(x, 0, 0, 0.08, 0.45, 0.5, leg); mb.box(x, 0.45, -0.22, 0.08, 0.45, 0.08, leg); }
      for (const z of [-0.18, 0, 0.18]) mb.box(0, 0.45, z, 1.75, 0.05, 0.14, wood);
      for (const yy of [0.62, 0.78]) mb.box(0, yy, -0.25, 1.75, 0.12, 0.05, wood);
      break;
    }
    case 'dumpster': {
      const c = p.c || 0x2f7d4a;
      mb.taper(0, 0.18, 0, 1.9, 1.1, 2.0, 1.25, 1.0, c);
      mb.push().at(0, 1.18, -0.62, 0, -0.12); mb.box(0, 0, 0.62, 2.05, 0.06, 1.3, shade(c, 0.75)); mb.pop();
      for (const [x, z] of [[-0.8, -0.4], [0.8, -0.4], [-0.8, 0.4], [0.8, 0.4]]) mb.box(x, 0, z, 0.14, 0.18, 0.14, 0x222226);
      break;
    }
    case 'planter': mb.box(0, 0, 0, 1.4 * s, 0.6, 1.4 * s, 0xbdb8ae); mb.span(-0.62 * s, 0.6, -0.62 * s, 0.62 * s, 0.62, 0.62 * s, 0x6e5a45, 'b'); mb.ico(0, 0.95, 0, 0.6 * s, 0x5b9a43, 1, 0.8, 1); break;
    case 'hoop': {
      const m = 0x4a4e55;
      mb.prism(0, 0, -0.6, 0.11, 0.09, 3.3, 6, m);
      mb.box(0, 3.0, -0.3, 0.1, 0.1, 0.6, m);
      mb.box(0, 2.75, 0.02, 1.8, 1.05, 0.06, 0xf4f4f4);
      mb.box(0, 2.95, 0.06, 0.6, 0.45, 0.02, 0xd63c2f); mb.box(0, 3.0, 0.07, 0.5, 0.35, 0.02, 0xf4f4f4);
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; mb.box(Math.sin(a) * 0.23, 2.98, 0.3 + Math.cos(a) * 0.23, 0.07, 0.03, 0.07, 0xe67e22); }
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; mb.box(Math.sin(a) * 0.17, 2.7, 0.3 + Math.cos(a) * 0.17, 0.015, 0.28, 0.015, 0xf2f2f2); }
      break;
    }
    case 'rail': {
      // an iron railing: posts every two metres, a top rail and a middle rail
      const L = p.len, h = p.bridge ? 1.05 : 1.15, n = Math.max(1, Math.round(L / 2)), m = 0x3c4048;
      for (let i = 0; i <= n; i++) mb.box(-L / 2 + i * L / n, 0, 0, 0.07, h, 0.07, m);
      mb.box(0, h - 0.07, 0, L, 0.07, 0.1, m); mb.box(0, h * 0.5, 0, L, 0.04, 0.04, m);
      for (let t = -L / 2 + 0.25; t < L / 2; t += 0.25) mb.box(t, 0.1, 0, 0.025, h * 0.4, 0.025, m);
      break;
    }
    case 'bollard': mb.prism(0, 0, 0, 0.16, 0.14, 0.55, 8, 0x2c2f36); mb.prism(0, 0.55, 0, 0.2, 0.2, 0.08, 8, 0x2c2f36); break;
    case 'fence': {
      const L = p.len, h = p.tall ? 3 : 1.2, n = Math.max(1, Math.round(L / 2.5)), m = 0x6f747c;
      for (let i = 0; i <= n; i++) mb.prism(-L / 2 + i * L / n, 0, 0, 0.05, 0.05, h, 6, m);
      mb.box(0, h - 0.06, 0, L, 0.06, 0.06, m); mb.box(0, 0.08, 0, L, 0.05, 0.05, m);
      wire.push().at(p.x, y, p.z, p.yaw);
      wire.quad([-L / 2, 0.05, 0], [L / 2, 0.05, 0], [L / 2, h - 0.05, 0], [-L / 2, h - 0.05, 0], 0x9aa0a6);
      wire.pop();
      break;
    }
    case 'hotdog': {
      // a steel cart on two wheels with a striped umbrella; the vendor stands behind it (local -z)
      const steel = 0xc9ccd1;
      mb.span(-0.9, 0.35, -0.5, 0.9, 1.0, 0.5, steel, '');
      mb.span(-0.92, 0.98, -0.52, 0.92, 1.04, 0.52, 0xe8eaee, '');
      mb.box(0, 0.45, 0.505, 1.5, 0.42, 0.01, 0xd63c2f, 'bn');                                    // red front panel
      mb.box(0, 0.5, 0.515, 1.1, 0.3, 0.01, 0xf4d03f, 'bn');                                      // yellow sign
      mb.box(-0.35, 1.04, 0, 0.5, 0.1, 0.4, 0x8a8d92); mb.box(0.35, 1.04, -0.05, 0.42, 0.14, 0.32, 0x6b6e74); // grill and steam tray
      for (let i = 0; i < 4; i++) mb.box(-0.5 + i * 0.1, 1.14, 0.05, 0.05, 0.04, 0.16, 0xc0703a);  // sausages
      mb.box(0.75, 1.04, 0.25, 0.12, 0.2, 0.12, 0xd63c2f); mb.box(0.6, 1.04, 0.25, 0.12, 0.2, 0.12, 0xf1c40f); // ketchup, mustard
      for (const sx of [-1, 1]) { mb.push().at(sx * 0.95, 0.3, 0, 0, 0, Math.PI / 2); mb.prism(0, -0.04, 0, 0.3, 0.3, 0.08, 10, 0x2b2d31); mb.pop(); }
      mb.box(0, 0.05, 0.45, 0.06, 0.3, 0.06, 0x6b6e74);
      mb.prism(0.0, 1.04, 0, 0.03, 0.03, 1.4, 6, 0xd8d8d8);
      // umbrella: alternating red and white panels
      for (let i = 0; i < 10; i++) { const a0 = i / 10 * Math.PI * 2, a1 = (i + 1) / 10 * Math.PI * 2, r = 1.25; mb.tri([0, 2.75, 0], [Math.sin(a1) * r, 2.35, Math.cos(a1) * r], [Math.sin(a0) * r, 2.35, Math.cos(a0) * r], i % 2 ? 0xf7f3ea : 0xd63c2f); mb.tri([0, 2.74, 0], [Math.sin(a0) * r, 2.34, Math.cos(a0) * r], [Math.sin(a1) * r, 2.34, Math.cos(a1) * r], 0x8a2a22); }
      break;
    }
    case 'atm': {
      // a cash machine set into the wall, facing the pavement (local +z)
      mb.span(-0.38, 0, -0.25, 0.38, 1.85, 0.12, 0x3d4a5a, 'b');
      mb.span(-0.42, 1.85, -0.25, 0.42, 2.0, 0.2, 0x2e86c1, 'b');                                  // lit header
      mb.box(0, 1.2, 0.13, 0.42, 0.3, 0.01, 0x7fd0f0, 'bn');                                       // screen
      mb.push().at(0, 0.9, 0.12, 0, -0.5); mb.box(0, 0, 0.05, 0.4, 0.03, 0.18, 0x2b2d31); mb.pop(); // keypad shelf
      mb.box(0.12, 1.05, 0.135, 0.12, 0.02, 0.01, 0x111111, 'bn'); mb.box(0, 0.62, 0.135, 0.3, 0.03, 0.01, 0x111111, 'bn'); // card and cash slots
      break;
    }
    case 'fountain': {
      const st = 0xd0cabf;
      mb.prism(0, 0, 0, 2.7, 2.7, 0.65, 8, st, shade(st, 0.9));
      gl.prism(0, 0.1, 0, 2.4, 2.4, 0.48, 8, 0x5fb8d8, 0x6fc4e2);
      mb.prism(0, 0.5, 0, 0.35, 0.28, 1.4, 8, st);
      mb.prism(0, 1.9, 0, 0.5, 1.0, 0.3, 8, st);
      gl.prism(0, 2.18, 0, 0.85, 0.85, 0.04, 8, 0x6fc4e2);
      gl.ico(0, 2.5, 0, 0.25, 0xbfe6f5, 0.6, 1.4, 0.6);
      break;
    }
  }
  mb.pop(); gl.pop();
}

/* ---------- cars ----------
   Each model is a side profile (where the bonnet, roof and boot are along the car), extruded across its width with
   rounded shoulders, wheel arches cut out round the tyres, a glass cabin with pillars, lamps, bumpers, plates and mirrors.
   Cars you can see inside of (the ones in play, not the parked rows) also get seats, a dashboard and a steering wheel. */
const CAR_SHAPES = {
  // body: [z, top y] from the back bumper to the front; cabin: belt line z0..z1, roof z2..z3 at roof height; wheel radius;
  // seats: hip point [x, y, z] for driver, front passenger, rear left, rear right; wheel: steering wheel centre and tilt
  sedan: { body: [[-2.25, 0.6], [-2.22, 0.84], [-2.05, 0.9], [-1.35, 0.93], [0.95, 0.93], [1.25, 0.9], [2.12, 0.8], [2.25, 0.58]], cabin: [-1.3, 1.0, -0.72, 0.28, 1.5], wr: 0.34, sill: 0.3,
    seats: [[0.38, 0.55, -0.1], [-0.38, 0.55, -0.1], [0.4, 0.58, -0.98], [-0.4, 0.58, -0.98]], wheel: [0.38, 0.84, 0.22, 0.4], recline: 0.4, foot: 0.68 },
  hatch: { body: [[-1.95, 0.62], [-1.92, 0.9], [-1.8, 0.96], [0.72, 0.96], [1.0, 0.92], [1.85, 0.82], [1.95, 0.6]], cabin: [-1.82, 0.78, -1.62, 0.05, 1.53], wr: 0.32, sill: 0.3,
    seats: [[0.37, 0.58, -0.15], [-0.37, 0.58, -0.15], [0.38, 0.6, -1.0], [-0.38, 0.6, -1.0]], wheel: [0.37, 0.87, 0.17, 0.4], recline: 0.38, foot: 0.64 },
  coupe: { body: [[-2.15, 0.56], [-2.12, 0.78], [-1.95, 0.84], [-1.25, 0.87], [0.85, 0.87], [1.2, 0.83], [2.05, 0.7], [2.15, 0.52]], cabin: [-1.22, 0.9, -0.5, 0.06, 1.36], wr: 0.34, sill: 0.26,
    seats: [[0.38, 0.44, -0.18], [-0.38, 0.44, -0.18], [0.36, 0.48, -0.95], [-0.36, 0.48, -0.95]], wheel: [0.38, 0.72, 0.15, 0.5], recline: 0.45, foot: 0.74 },
  van: { body: [[-2.45, 0.66], [-2.43, 1.02], [1.5, 1.02], [1.75, 1.0], [2.35, 0.94], [2.45, 0.64]], cabin: [-2.4, 1.52, -2.36, 0.86, 2.06], wr: 0.36, sill: 0.34,
    seats: [[0.42, 0.9, 0.78], [-0.42, 0.9, 0.78], [0.42, 0.92, -0.35], [-0.42, 0.92, -0.35]], wheel: [0.42, 1.2, 1.12, 0.65], recline: 0.15, foot: 0.55 }
};
const carShape = t => CAR_SHAPES[CITY.CAR_TYPES[t].k];
// height of the body's top edge at z along a car
function carTopAt(K, zz) { const B = K.body; for (let i = 1; i < B.length; i++) if (zz <= B[i][0]) { const a = B[i - 1], b = B[i], k = (zz - a[0]) / (b[0] - a[0] || 1); return a[1] + (b[1] - a[1]) * k; } return B[B.length - 1][1]; }

function carMesh(mb, gl, x, y, z, yaw, t, col, noWheels, inside) {
  const T = CITY.CAR_TYPES[t], K = carShape(t), w = T.w, l = T.l, hw = w / 2;
  const dark = shade(col, 0.55), trimC = 0x2b2d31, chrome = 0xb8bcc2, sill = K.sill, wr = K.wr;
  const wb = l / 2 - (T.k === 'van' ? 0.72 : 0.78), wheels = [-wb, wb];
  mb.reset(); gl.reset();
  mb.push().at(x, y, z, yaw); gl.push().at(x, y, z, yaw);
  // top of the body at any point along the car
  const B = K.body;
  const topAt = zz => { for (let i = 1; i < B.length; i++) if (zz <= B[i][0]) { const a = B[i - 1], b = B[i], k = (zz - a[0]) / (b[0] - a[0] || 1); return a[1] + (b[1] - a[1]) * k; } return B[B.length - 1][1]; };
  // the bottom edge of the side: the sill, curving up over each wheel
  const archR = wr + 0.07;
  const botAt = zz => { for (const c of wheels) { const d = zz - c; if (Math.abs(d) < archR) return Math.max(sill, wr + Math.sqrt(archR * archR - d * d)); } return sill; };
  // sample points along the car: the profile corners plus close steps round the arches
  const zs = new Set(B.map(p => p[0]));
  for (const c of wheels) for (let k = -6; k <= 6; k++) zs.add(c + archR * k / 6);
  const Z = [...zs].filter(v => v >= -l / 2 && v <= l / 2).sort((a, b) => a - b);
  const ch = 0.09; // rounded shoulder: the top edge is pulled in and down a little
  for (let i = 0; i < Z.length - 1; i++) {
    const z0 = Z[i], z1 = Z[i + 1], t0 = topAt(z0), t1 = topAt(z1), b0 = botAt(z0), b1 = botAt(z1);
    for (const sx of [1, -1]) {
      const X = sx * hw, Xi = sx * (hw - ch);
      // side panel
      if (sx < 0) mb.quad([X, b0, z0], [X, b1, z1], [X, t1 - ch * 0.6, z1], [X, t0 - ch * 0.6, z0], col);
      else mb.quad([X, b1, z1], [X, b0, z0], [X, t0 - ch * 0.6, z0], [X, t1 - ch * 0.6, z1], col);
      // shoulder
      if (sx < 0) mb.quad([X, t0 - ch * 0.6, z0], [X, t1 - ch * 0.6, z1], [Xi, t1, z1], [Xi, t0, z0], shade(col, 1.06));
      else mb.quad([X, t1 - ch * 0.6, z1], [X, t0 - ch * 0.6, z0], [Xi, t0, z0], [Xi, t1, z1], shade(col, 1.06));
      // a dark rocker strip along the bottom, and the wheel well above the tyre
      if (b0 === sill && b1 === sill) { if (sx < 0) mb.quad([X + 0.005, sill, z0], [X + 0.005, sill, z1], [X + 0.005, sill + 0.08, z1], [X + 0.005, sill + 0.08, z0], dark); else mb.quad([X - 0.005, sill, z1], [X - 0.005, sill, z0], [X - 0.005, sill + 0.08, z0], [X - 0.005, sill + 0.08, z1], dark); }
      else { if (sx < 0) mb.quad([X, b1, z1], [X, b0, z0], [X - 0.32, b0, z0], [X - 0.32, b1, z1], 0x1d1e22); else mb.quad([X, b0, z0], [X, b1, z1], [X + 0.32, b1, z1], [X + 0.32, b0, z0], 0x1d1e22); }
    }
    // the top (bonnet, roof line under the cabin, boot)
    mb.quad([-(hw - ch), t0, z0], [-(hw - ch), t1, z1], [hw - ch, t1, z1], [hw - ch, t0, z0], col);
    // underside
    mb.quad([-hw, sill, z0], [hw, sill, z0], [hw, sill, z1], [-hw, sill, z1], 0x1d1e22);
  }
  // nose and tail
  const zf = l / 2, zr = -l / 2, tf = topAt(zf), tr = topAt(zr);
  mb.quad([-hw, sill, zf], [hw, sill, zf], [hw, tf - ch * 0.6, zf], [-hw, tf - ch * 0.6, zf], col);
  mb.quad([-hw, tf - ch * 0.6, zf], [hw, tf - ch * 0.6, zf], [hw - ch, tf, zf], [-(hw - ch), tf, zf], shade(col, 1.06));
  mb.quad([hw, sill, zr], [-hw, sill, zr], [-hw, tr - ch * 0.6, zr], [hw, tr - ch * 0.6, zr], col);
  mb.quad([hw, tr - ch * 0.6, zr], [-hw, tr - ch * 0.6, zr], [-(hw - ch), tr, zr], [hw - ch, tr, zr], shade(col, 1.06));
  // bumpers, grille, plates
  mb.box(0, sill - 0.02, zf - 0.04, w + 0.02, 0.24, 0.16, trimC); mb.box(0, sill - 0.02, zr + 0.04, w + 0.02, 0.24, 0.16, trimC);
  mb.box(0, sill + 0.27, zf + 0.005, w * 0.42, 0.17, 0.02, 0x1b1c20, 'bn');
  mb.box(0, sill + 0.02, zf + 0.05, 0.52, 0.12, 0.01, 0xf4f4f0, 'bn'); mb.box(0, sill + 0.34, zr - 0.012, 0.52, 0.12, 0.01, 0xf4f4f0, 'bs');
  // lamps (the glowing faces are separate meshes on cars in play; parked ones get painted lenses)
  const ly = carTopAt(K, zf - 0.06) - 0.13, ty = carTopAt(K, zr + 0.06) - 0.13;
  for (const sx of [-1, 1]) { mb.box(sx * (hw - 0.3), ly, zf - 0.03, 0.4, 0.12, 0.08, 0xe8e4d4, 'bn'); mb.box(sx * (hw - 0.26), ty, zr + 0.03, 0.36, 0.12, 0.08, 0xb02a22, 'bs'); }
  // door seams and handles
  const [c0, c1, r0, r1, rh] = K.cabin, belt = topAt((c0 + c1) / 2);
  const doors = T.k === 'coupe' ? [c1 - 0.05, c0 + 0.1] : T.k === 'van' ? [c1 - 0.05, c1 - 1.0, c0 + 0.6] : [c1 - 0.05, (c0 + c1) / 2 - 0.05, c0 + 0.15];
  for (const sx of [1, -1]) for (const dz of doors) {
    const X = sx * (hw + 0.004), b = botAt(dz);
    if (sx < 0) mb.quad([X, b + 0.02, dz - 0.012], [X, b + 0.02, dz + 0.012], [X, belt - 0.06, dz + 0.012], [X, belt - 0.06, dz - 0.012], dark); else mb.quad([X, b + 0.02, dz + 0.012], [X, b + 0.02, dz - 0.012], [X, belt - 0.06, dz - 0.012], [X, belt - 0.06, dz + 0.012], dark);
  }
  for (const sx of [1, -1]) for (const dz of doors.slice(0, -1)) mb.box(sx * (hw + 0.012), belt - 0.18, dz - 0.25, 0.025, 0.04, 0.14, chrome);
  // cabin: glass all round, painted pillars over it, the roof
  const bw = hw - 0.07, rw = hw - (T.k === 'van' ? 0.1 : 0.22);
  const glassC = PAL.glassDark;
  for (const sx of [1, -1]) {
    const P = [[sx * bw, belt, c0], [sx * bw, belt, c1], [sx * rw, rh, r1], [sx * rw, rh, r0]];
    if (sx < 0) gl.quad(P[0], P[1], P[2], P[3], glassC); else gl.quad(P[1], P[0], P[3], P[2], glassC);
  }
  gl.quad([-bw, belt, c1], [bw, belt, c1], [rw, rh, r1], [-rw, rh, r1], glassC);           // windscreen
  gl.quad([bw, belt, c0], [-bw, belt, c0], [-rw, rh, r0], [rw, rh, r0], glassC);           // rear window
  mb.quad([-rw, rh, r0], [-rw, rh, r1], [rw, rh, r1], [rw, rh, r0], col);                // roof
  mb.quad([-rw, rh, r0], [rw, rh, r0], [rw, rh - 0.05, r0 - 0.02], [-rw, rh - 0.05, r0 - 0.02], dark);
  // pillars: A at the windscreen, B in the middle (not on vans), C at the back, sitting just outside the glass
  const pill = (sx, za, zb, wdt) => {
    const o = 0.012, X0 = sx * (bw + o), X1 = sx * (rw + o);
    const a0 = [X0, belt, za - wdt], a1 = [X0, belt, za + wdt], b0 = [X1, rh, zb + wdt], b1 = [X1, rh, zb - wdt];
    if (sx < 0) mb.quad(a0, a1, b0, b1, col); else mb.quad(a1, a0, b1, b0, col);
  };
  for (const sx of [1, -1]) {
    pill(sx, c1 - 0.06, r1 - 0.04, 0.06); pill(sx, c0 + 0.08, r0 + 0.05, T.k === 'hatch' ? 0.16 : 0.09);
    if (T.k !== 'van' && T.k !== 'coupe') { const zm = (c0 + c1) / 2 + 0.1, zt = (r0 + r1) / 2 + 0.06; pill(sx, zm, zt, 0.05); }
  }
  // wing mirrors
  for (const sx of [1, -1]) { mb.box(sx * (hw + 0.09), belt - 0.02, c1 - 0.22, 0.14, 0.11, 0.16, col); mb.box(sx * (hw + 0.161), belt - 0.005, c1 - 0.22, 0.005, 0.08, 0.12, 0x6d8aa8, 'tbnsw'); }
  // wheels (cars in play have their own, so they can turn and steer)
  if (!noWheels) for (const sx of [-1, 1]) for (const wz of wheels) {
    mb.push().at(sx * (hw - 0.17), wr, wz, 0, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2);
    mb.prism(0, -0.11, 0, wr, wr, 0.22, 10, 0x23242a); mb.prism(0, 0.11, 0, wr * 0.6, wr * 0.6, 0.012, 10, chrome);
    mb.pop();
  }
  // the inside: floor, seats, dashboard, the door cards (so you do not see through the doors from inside)
  if (inside) {
    const I = inside, seatC = 0x3a3d44, dash = 0x26282d;
    I.reset(); I.push().at(x, y, z, yaw);
    I.span(-hw + 0.08, sill - 0.02, c0 + 0.05, hw - 0.08, sill + 0.02, c1, 0x2c2e33, 'b');
    for (const sx of [1, -1]) { const X = sx * (hw - 0.03); if (sx < 0) I.quad([X, sill + 0.05, c1], [X, sill + 0.05, c0], [X, belt, c0], [X, belt, c1], 0x45474e); else I.quad([X, sill + 0.05, c0], [X, sill + 0.05, c1], [X, belt, c1], [X, belt, c0], 0x45474e); }
    I.span(-bw + 0.05, belt - 0.32, c1 - 0.42, bw - 0.05, belt + 0.02, c1 - 0.02, dash, 'b');
    K.seats.forEach((st, i) => {
      if (i >= 2 && T.k === 'coupe') { /* small back bench */ }
      const [sx, sy, sz] = st, cw = 0.48;
      I.box(sx, sy - 0.16, sz + 0.02, cw, 0.12, 0.5, seatC);                     // cushion
      I.push().at(sx, sy - 0.08, sz - 0.24, 0, -K.recline - 0.12);
      I.box(0, 0, 0, cw, 0.62, 0.11, shade(seatC, 1.1));                           // back
      I.box(0, 0.62, 0.0, 0.28, 0.18, 0.1, shade(seatC, 1.1));                     // head rest
      I.pop();
    });
    I.pop();
  }
  mb.pop(); gl.pop();
}

// the steering wheel as its own little mesh, so it can turn; centred on the hub, rim in its local x-y plane
function steeringWheel() {
  const mb = new MB(), r = 0.19, n = 14, c = 0x1d1e22;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; mb.push().at(Math.sin(a) * r, Math.cos(a) * r, 0, 0, 0, -a); mb.box(0, -0.045, 0, 0.03, 0.09, 0.035, c); mb.pop(); }
  mb.box(0, -0.04, 0, 0.09, 0.08, 0.05, 0x303238); mb.box(-0.09, -0.015, 0, 0.18, 0.03, 0.025, c); mb.box(0.09, -0.015, 0, 0.18, 0.03, 0.025, c); mb.box(0, -0.18, 0, 0.03, 0.14, 0.025, c);
  return mb.geometry();
}

/* ---------- seeing yourself behind buildings ----------
   The camera looks down from behind you, so a building on the near side of the street would hide you. Building surfaces
   between the camera and you are cut away in a soft-edged cone, so you always see yourself and what is around you. */
const CUT = (() => {
  const U = { uCutP: { value: new V3() }, uCutC: { value: new V3() }, uCutOn: { value: 1 } };
  const make = base => {
    const m = base.clone(), proto = THREE.MeshStandardMaterial.prototype.onBeforeCompile;
    m.onBeforeCompile = function (sh, r) {
      if (proto) proto.call(this, sh, r);
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', 'varying vec3 vCutW;\n#include <common>').replace('#include <begin_vertex>', '#include <begin_vertex>\n vCutW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', 'varying vec3 vCutW; uniform vec3 uCutP; uniform vec3 uCutC; uniform float uCutOn;\n#include <common>').replace('void main() {', `void main() {
        if (uCutOn > 0.5) { vec3 ax = uCutP - uCutC; float L = dot(ax, ax); float t = dot(vCutW - uCutC, ax) / L;
          if (t > 0.0 && t < 0.97 && vCutW.y > uCutP.y - 0.6) { vec3 q = uCutC + ax * t; float d = length(vCutW - q); float R = 1.2 + 5.5 * t; if (d < R) discard; } }`);
    };
    return m;
  };
  return { solid: make(MAT.solid), glass: make(MAT.glass), at(p, cam) { U.uCutP.value.set(p.x, p.y + 1.0, p.z); U.uCutC.value.copy(cam); }, on(v) { U.uCutOn.value = v ? 1 : 0; } };
})();

/* ---------- the ground round the city, the river, the harbour, ponds and pools ---------- */
const WATER_MAT = new THREE.MeshStandardMaterial({ color: 0x2d6a86, transparent: true, opacity: 0.78, roughness: 0.12, metalness: 0.08, depthWrite: false });
function cityGround(G) {
  const H = CITY.HALF, E = CITY.EDGE, Q = CITY.QUAY, s = new MB();
  // asphalt under the streets, north and south of the river; grass round the edges, and on out to the horizon
  s.quad([-H, 0, -H], [-H, 0, CITY.CH0], [H, 0, CITY.CH0], [H, 0, -H], PAL.asphalt);
  s.quad([-H, 0, CITY.CH1], [-H, 0, H], [H, 0, H], [H, 0, CITY.CH1], PAL.asphalt);
  const y = CITY.CURB, grass = 0x86b85c, far = 0x7aa855;
  for (const [x0, z0, x1, z1] of [[-H - E, -H - E, H + E, -H], [-H - E, -H, -H, CITY.CH0], [-H - E, CITY.CH1, -H, H], [H, -H, H + E, CITY.CH0], [H, CITY.CH1, H + E, H]]) { s.span(x0, -0.5, z0, x1, y, z1, grass, 'b'); }
  for (const [x0, z0, x1, z1] of [[-1500, -1500, 1500, -H - E], [-1500, -H - E, -H - E, H], [H + E, -H - E, 1500, H]]) s.quad([x0, y - 0.01, z0], [x0, y - 0.01, z1], [x1, y - 0.01, z1], [x1, y - 0.01, z0], far);
  // the kerbs where the street meets the grass
  s.span(-H - 0.2, 0, -H - 0.2, H + 0.2, y, -H, PAL.kerb, 'b');
  G.add(s.mesh(MAT.solid, false));
}
// ground that is not flat (banks, beds, the beach, slipways) drawn straight from the shared ground height
function heightPatch(mb, x0, z0, x1, z1, step, colAt, skip) {
  const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step)), dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const ax = x0 + i * dx, az = z0 + j * dz, bx = ax + dx, bz = az + dz;
    if (skip && skip((ax + bx) / 2, (az + bz) / 2)) continue;
    const h = (x, z) => SH.terrainH(x, z), a = [ax, h(ax, az), az], b = [ax, h(ax, bz), bz], c = [bx, h(bx, bz), bz], d = [bx, h(bx, az), az];
    mb.quad(a, b, c, d, colAt((ax + bx) / 2, (az + bz) / 2, (a[1] + b[1] + c[1] + d[1]) / 4));
  }
}
const stoneAt = (x, z, h) => h > CITY.CURB - 0.01 ? PAL.walk : h > -0.5 ? 0xa9a59a : h > -1.4 ? 0x7d7a70 : 0x5f6058;
function waterworks(G) {
  const C = CityView.city, s = new MB(), surf = new MB(), Q = CITY.QUAY, H = CITY.HALF, E = CITY.EDGE, y = CITY.CURB, WL = SH.WL;
  const onBridge = (x, z) => C.bridges.some(b => x >= b.x0 && x <= b.x1 && z > b.z0 - 0.01 && z < b.z1 + 0.01);
  // the river: stone banks sloping into a dark bed, the bridges over it
  heightPatch(s, -H - E, CITY.CH0, H + E, CITY.CH1, 1, stoneAt, onBridge);
  for (const b of C.bridges) {
    // the deck at road level, a footway each side, and the arch that carries it, seen from the water
    s.span(b.x0, -0.7, b.z0 - 0.3, b.x1, 0, b.z1 + 0.3, PAL.asphalt, '');
    s.span(b.x0, 0, b.z0, b.x0 + 2, 0.12, b.z1, PAL.walk, 'b'); s.span(b.x1 - 2, 0, b.z0, b.x1, 0.12, b.z1, PAL.walk, 'b');
    for (const x of [b.x0 - 0.01, b.x1 + 0.01]) { const fx = x < (b.x0 + b.x1) / 2 ? -1 : 1;
      for (let k = 0; k < 14; k++) { const a0 = k / 14 * Math.PI, a1 = (k + 1) / 14 * Math.PI, cz = (b.z0 + b.z1) / 2, rz = (b.z1 - b.z0) / 2 - 1, ry = 1.6;
        const p0 = [cz - Math.cos(a0) * rz, -0.7 - (1 - Math.sin(a0)) * 0], q0 = [cz - Math.cos(a1) * rz, 0];
        s.quad([x, -0.7, q0[0]], [x, -0.7, p0[0]], [x, WL - 0.2 - Math.sin(a0) * 0 + (Math.sin(a0) * ry - ry) - 0.6, p0[0]], [x, WL - 0.2 + (Math.sin(a1) * ry - ry) - 0.6, q0[0]], 0xb7b0a2); }
      s.span(Math.min(x, x + fx * 0.4), CITY.BED.river, b.z0 - 0.5, Math.max(x, x + fx * 0.4), -0.7, b.z0 + 1.2, 0xa29b8c, 'b');
      s.span(Math.min(x, x + fx * 0.4), CITY.BED.river, b.z1 - 1.2, Math.max(x, x + fx * 0.4), -0.7, b.z1 + 0.5, 0xa29b8c, 'b');
    }
    // the road markings carry on over the bridge
    const cx = (b.x0 + b.x1) / 2; for (let z = b.z0 + 1; z < b.z1 - 1; z += 6) s.quad([cx - 0.08, 0.012, z], [cx - 0.08, 0.012, z + 3], [cx + 0.08, 0.012, z + 3], [cx + 0.08, 0.012, z], PAL.dash);
  }
  surf.quad([-H - E, WL, CITY.CH0], [-H - E, WL, CITY.CH1], [H + E, WL, CITY.CH1], [H + E, WL, CITY.CH0], 0xffffff);
  // the harbour: a promenade, the quay wall, the piers, slipways, a sandy beach, the sea out to the horizon
  s.span(-H - E, 0, H, C.beach.x0 - 2, y, Q, PAL.walk, 'b');
  for (let x = -H - E; x < C.beach.x0 - 2; x += 2) s.quad([x, y + 0.004, H + 0.2], [x, y + 0.004, Q - 0.2], [x + 0.05, y + 0.004, Q - 0.2], [x + 0.05, y + 0.004, H + 0.2], PAL.seam);
  s.span(-H - E, CITY.BED.sea - 0.2, Q, C.beach.x0 - 2, y, Q + 0.35, 0x9c968a, 'b');                          // the quay wall
  s.span(-H - E, y, Q - 0.25, C.beach.x0 - 2, y + 0.06, Q, 0xdedad0, 'b');                                     // its coping
  for (const p of C.piers) {
    s.span(p.x0, y - 0.25, p.z0, p.x1, y, p.z1, 0x8a6a48, 'b');                                                    // deck
    for (let z = p.z0 + 1; z < p.z1; z += 0.6) s.quad([p.x0, y + 0.004, z], [p.x0, y + 0.004, z + 0.05], [p.x1, y + 0.004, z + 0.05], [p.x1, y + 0.004, z], 0x6e5236);
    for (let z = p.z0 + 2; z < p.z1; z += 4) for (const x of [p.x0 + 0.3, p.x1 - 0.3]) s.prism(x, CITY.BED.sea, z, 0.2, 0.2, y - 0.25 - CITY.BED.sea, 8, 0x5a4632);
  }
  for (const r of C.ramps) heightPatch(s, r.x0, Q, r.x1, r.z1 + 4, 0.5, () => 0xb0aa9c);
  heightPatch(s, C.beach.x0 - 2, H, H + E, Q + 30, 1, (x, z, h) => h > -0.2 ? 0xe6d6a8 : h > -1 ? 0xcdbb8a : 0xa89a74);
  { const x0 = -H - E, x1 = H + E; s.quad([x0, CITY.BED.sea, Q], [x0, CITY.BED.sea, CITY.SEA_END + 400], [x1, CITY.BED.sea, CITY.SEA_END + 400], [x1, CITY.BED.sea, Q], 0x4f5a58);
    s.quad([-1500, CITY.BED.sea, H], [-1500, CITY.BED.sea, 1900], [x0, CITY.BED.sea, 1900], [x0, CITY.BED.sea, H], 0x4f5a58); s.quad([x1, CITY.BED.sea, H], [x1, CITY.BED.sea, 1900], [1500, CITY.BED.sea, 1900], [1500, CITY.BED.sea, H], 0x4f5a58); }
  surf.quad([-1500, WL, H + 2], [-1500, WL, 1900], [1500, WL, 1900], [1500, WL, H + 2], 0xffffff);
  // ponds and pools
  for (const w of C.water) {
    if (w.k === 'pond') {
      heightPatch(s, w.x - w.rx, w.z - w.rz, w.x + w.rx, w.z + w.rz, 0.7, (x, z, h) => h > 0.05 ? PAL.grass : h > -0.6 ? 0x8a7a58 : 0x5a5640, (x, z) => Math.hypot((x - w.x) / (w.rx + 0.5), (z - w.z) / (w.rz + 0.5)) > 1);
      const n = 28; for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2; surf.tri([w.x, WL, w.z], [w.x + Math.cos(a1) * w.rx, WL, w.z + Math.sin(a1) * w.rz], [w.x + Math.cos(a0) * w.rx, WL, w.z + Math.sin(a0) * w.rz], 0xffffff); }
      // reeds and stones round the edge
      const R = CITY.rng(Math.round(w.x * 31 + w.z * 7)); for (let i = 0; i < 26; i++) { const a = R() * 6.283, q = 1 + R() * 0.12, x = w.x + Math.cos(a) * w.rx * q, z = w.z + Math.sin(a) * w.rz * q;
        if (R() < 0.6) for (let k = 0; k < 4; k++) s.prism(x + (R() - 0.5) * 0.5, SH.terrainH(x, z) - 0.05, z + (R() - 0.5) * 0.5, 0.025, 0, 0.7 + R() * 0.6, 3, 0x6f8a3a); else s.ico(x, SH.terrainH(x, z), z, 0.25 + R() * 0.2, 0x9a978c, 1, 0.6, 1); }
    } else if (w.k === 'pool') {
      // tiled basin: white rim, blue tiles, a slope into the shallow end
      heightPatch(s, w.x0, w.z0, w.x1, w.z1, 0.5, (x, z, h) => h > -0.3 ? 0xd8eef4 : 0x5fb6d8);
      for (const [a, b, c, d] of [[w.x0, w.z0, w.x1, w.z0], [w.x0, w.z1, w.x1, w.z1], [w.x0, w.z0, w.x0, w.z1], [w.x1, w.z0, w.x1, w.z1]]) {
        if (a === c) s.quad([a, CITY.BED.pool, b], [a, CITY.BED.pool, d], [a, y, d], [a, y, b], 0x6fc0e0); else s.quad([a, CITY.BED.pool, b], [c, CITY.BED.pool, d], [c, y, d], [a, y, b], 0x6fc0e0);
      }
      s.span(w.x0 - 0.5, y, w.z0 - 0.5, w.x1 + 0.5, y + 0.04, w.z0, 0xf2f2ee, 'b'); s.span(w.x0 - 0.5, y, w.z1, w.x1 + 0.5, y + 0.04, w.z1 + 0.5, 0xf2f2ee, 'b');
      s.span(w.x0 - 0.5, y, w.z0, w.x0, y + 0.04, w.z1, 0xf2f2ee, 'b'); s.span(w.x1, y, w.z0, w.x1 + 0.5, y + 0.04, w.z1, 0xf2f2ee, 'b');
      surf.quad([w.x0, WL, w.z0], [w.x0, WL, w.z1], [w.x1, WL, w.z1], [w.x1, WL, w.z0], 0xffffff);
    }
  }
  G.add(s.mesh(MAT.solid, false));
  const wm = surf.mesh(WATER_MAT, false); wm.receiveShadow = true; wm.renderOrder = 2; G.add(wm); CityView.waterMesh = wm;
}
// pond and pool water is a lighter blue than the river and the sea
