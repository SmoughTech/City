/* ================= MULTIPLAYER WORLD (client) ================= */
const SH = window.SHARED;
const CST_N = ['idle', 'windup', 'strike', 'recover', 'block', 'stagger'];
const ST_N = ['active', 'kd', 'down', 'dead'];
const Net = {
  ws: null, connected: false, myId: 0, you: null, chars: new Map(), looks: new Map(), offset: null, seq: 0, hist: [], sendT: 0, queued: {},
  time: 8, dayLen: 1200, timeAt: 0, serverName: '', url: '', name: '', app: null, admin: false, lastSnap: 0
};
const serverNow = () => performance.now() / 1000 + (Net.offset || 0);
const me = () => { const e = Net.chars.get(Net.myId); return e ? e.c : null; };

/* ---------- ground ---------- */
function grassTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#4d6236'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) { const g = randi(60, 115); x.fillStyle = `rgba(${g - 25},${g + 12},${g - 45},${rand(0.08, 0.3)})`; x.fillRect(rand(0, 512), rand(0, 512), rand(1, 3), rand(2, 7)); }
  for (let i = 0; i < 50; i++) { x.fillStyle = `rgba(95,80,52,${rand(0.06, 0.16)})`; x.beginPath(); x.ellipse(rand(0, 512), rand(0, 512), rand(10, 46), rand(6, 28), rand(0, 3), 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30); t.anisotropy = 4; return t;
}
function detailTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#d8d8d8'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 7000; i++) { const g = randi(150, 255); x.fillStyle = `rgba(${g},${g},${g},${rand(0.12, 0.35)})`; x.fillRect(rand(0, 256), rand(0, 256), rand(1, 3), rand(2, 6)); }
  for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(150,150,150,${rand(0.08, 0.18)})`; x.beginPath(); x.ellipse(rand(0, 256), rand(0, 256), rand(8, 30), rand(5, 18), rand(0, 3), 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
const World = {
  built: false, seed: null, objs: [],
  build() { if (this.built) return; this.built = true; Trees.init(); Rocks.init(); Plants.init(); Lights.init(); Town.build(); },
  /* terrain, water and the forest rim for this world's seed; the ground itself is built in 50 m chunks around you as you go */
  CH: 50, chunks: new Map(), groundMat: null, tuftGeo: null, tuftMats: {},
  setTerrain(seed) {
    if (this.seed === seed) return; this.seed = seed;
    for (const o of this.objs) { scene.remove(o); if (o.geometry) o.geometry.dispose(); } this.objs = [];
    for (const ch of this.chunks.values()) this.dropChunk(ch); this.chunks.clear();
    const T = SH.genTerrain(seed); SH.setTerrain(T);
    if (SH.CITY_MODE) { Grass.clear(); CityView.build(seed); return; }   // the city instead of Sunder's lands
    const E = T.E; setTimeout(() => Sea.build(), 0); Town.syncIsle(seed);
    Grass.clear(); if (!this.groundMat) { const gt = GX.tex('ground'); this.groundMat = new THREE.MeshStandardMaterial({ map: gt.map, normalMap: gt.normalMap, vertexColors: true, roughness: 1 }); this.groundMat.normalScale.set(0.9, 0.9);
      // the same ground picture read twice more at broad scales breaks up the repeat: big soft patches of lighter and darker turf
      this.groundMat.onBeforeCompile = sh => { sh.uniforms.gfxSnow = GFX.uSnow; sh.vertexShader = sh.vertexShader.replace('#include <common>', 'varying float vGfxY;\n#include <common>').replace('#include <begin_vertex>', '#include <begin_vertex>\n vGfxY = (modelMatrix * vec4(position, 1.0)).y;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', 'uniform float gfxSnow; varying float vGfxY;\n#include <common>').replace('#include <map_fragment>', '#include <map_fragment>\n float mac = texture2D(map, vUv * 0.113).g; float mac2 = texture2D(map, vUv * 0.031 + 0.37).g; diffuseColor.rgb *= (0.62 + 0.55 * mac) * (0.7 + 0.42 * mac2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(1.05, 0.98, 0.8), 0.22);').replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.54, 0.62), 0.92 * smoothstep(0.42, 0.62, mac * 0.55 + mac2 * 0.3 + gfxSnow * 0.52) * step(0.01, gfxSnow) * smoothstep(' + (SH.WL + 0.12).toFixed(3) + ', ' + (SH.WL + 0.4).toFixed(3) + ', vGfxY));'); }; const tg = new THREE.ConeGeometry(0.05, 0.28, 3); tg.translate(0, 0.14, 0); this.tuftGeo = tg; }
    this.biomeCols = SH.BIOMES.map(b => [new THREE.Color(b.ground), new THREE.Color(b.ground2)]);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(E - SH.XMIN + 34, E + SH.ZMAX + 34), new THREE.MeshStandardMaterial({ color: 0x2d5f7c, transparent: true, opacity: 0.74, roughness: 0.15, metalness: 0.05, depthWrite: false }));
    water.rotation.x = -Math.PI / 2; water.position.x = (E + SH.XMIN - 34) / 2; water.position.z = (SH.ZMAX + 34 - E) / 2; water.position.y = SH.WL; water.renderOrder = 2; this.add(water); this.water = water;
    // a dark forest on the mountains around the edge of the world
    { const tr = new THREE.CylinderGeometry(0.2, 0.28, 2, 6); tr.translate(0, 1, 0); const lf = new THREE.ConeGeometry(1.5, 4.2, 7); lf.translate(0, 3.6, 0);
      const pts = []; const H = SH.HALF, XW = SH.XMIN; for (let a = -H; a < H; a += 4.5) for (const off of [2, 9, 16]) { const o = off + rand(-1.5, 1.5); pts.push([a + rand(-1, 1), -H - o + 12], [XW - o + 12, a + rand(-1, 1)], [H + o - 12, a + rand(-1, 1)]); }
      for (let a = XW; a < -H; a += 4.5) for (const off of [2, 9, 16]) pts.push([a + rand(-1, 1), -H - off - rand(-1.5, 1.5) + 12]);   // the north edge runs on over the western lands
      const m1 = new THREE.InstancedMesh(tr, mat(0x3a2a1c), pts.length), m2 = new THREE.InstancedMesh(lf, mat(0x223a22), pts.length); const M = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new V3();
      pts.forEach(([x, z], k) => { const s = rand(1, 1.6); sc.set(s, s, s); M.compose(new V3(x, GH(x, z), z), q, sc); m1.setMatrixAt(k, M); m2.setMatrixAt(k, M); });
      m1.frustumCulled = m2.frustumCulled = false; this.add(m1); this.add(m2); }
  },
  /* ground for one 50 m chunk: biome colours blended at the borders, slopes go to dirt and rock, shores to sand */
  buildChunk(ci, cj) {
    const T = SH.terrainH, C = this.CH, n = C + 1, x0 = ci * C, z0 = cj * C, seed = this.seed; const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
    const cc = new THREE.Color(), tmp = new THREE.Color(); const K = { dirt: new THREE.Color(0x8a7650), rock: new THREE.Color(0x85807a), sand: new THREE.Color(0xbcae80), mud: new THREE.Color(0x5e5444), clay: new THREE.Color(0x9a5e40), dark: new THREE.Color(0x4f6a38), snowrock: new THREE.Color(0x9aa0a8), ash: new THREE.Color(0x2a2624) };
    const BI = SH.BIOME_ID;
    // biome colours blended on a coarse 5 m grid (they change slowly), then filled in between
    const G5 = 5, gn = C / G5 + 1, gcol = new Float32Array(gn * gn * 3), gb = new Uint8Array(gn * gn);
    for (let gj = 0; gj < gn; gj++) for (let gi = 0; gi < gn; gi++) { const x = x0 + gi * G5, z = z0 + gj * G5, n1 = SH.fbm(x / 18, z / 18, seed + 41, 2); let r = 0, g = 0, bb = 0;
      for (let q = 0; q < 5; q++) { const ox = q === 1 ? 7 : q === 2 ? -7 : 0, oz = q === 3 ? 7 : q === 4 ? -7 : 0; const b = SH.biomeAt(x + ox + (SH.noise(x / 5, z / 5, 3) - 0.5) * 6, z + oz); if (q === 0) gb[gj * gn + gi] = b; const bc = this.biomeCols[b]; tmp.copy(bc[0]).lerp(bc[1], n1); r += tmp.r / 5; g += tmp.g / 5; bb += tmp.b / 5; }
      const k3 = (gj * gn + gi) * 3; gcol[k3] = r; gcol[k3 + 1] = g; gcol[k3 + 2] = bb; }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = x0 + i, z = z0 + j; let h = T(x, z); if (SH.settlementAt(x, z, 0.5)) h -= 0.03;
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z; uv[k * 2] = x / 7; uv[k * 2 + 1] = z / 7;
      const hx = T(x + 0.5, z) - T(x - 0.5, z), hz = T(x, z + 0.5) - T(x, z - 0.5), L = Math.hypot(hx, 1, hz); nor[k * 3] = -hx / L; nor[k * 3 + 1] = 1 / L; nor[k * 3 + 2] = -hz / L;
      // soft biome borders: average the biome colours a few metres around
      { const fi = i / G5, fj = j / G5, gi = Math.min(gn - 2, Math.floor(fi)), gj = Math.min(gn - 2, Math.floor(fj)), u = fi - gi, v = fj - gj, a = (gj * gn + gi) * 3, b = a + 3, c2 = a + gn * 3, d = c2 + 3;
        cc.r = (gcol[a] * (1 - u) + gcol[b] * u) * (1 - v) + (gcol[c2] * (1 - u) + gcol[d] * u) * v; cc.g = (gcol[a + 1] * (1 - u) + gcol[b + 1] * u) * (1 - v) + (gcol[c2 + 1] * (1 - u) + gcol[d + 1] * u) * v; cc.b = (gcol[a + 2] * (1 - u) + gcol[b + 2] * u) * (1 - v) + (gcol[c2 + 2] * (1 - u) + gcol[d + 2] * u) * v; }
      const bmain = gb[Math.round(j / G5) * gn + Math.round(i / G5)];
      if (bmain !== BI.snow && bmain !== BI.ash) cc.lerp(K.dark, SH.fbm(x / 7, z / 7, seed + 43, 1) * 0.3);
      const sl = Math.hypot(hx, hz);
      if (sl > 0.55) cc.lerp(bmain === BI.snow ? K.snowrock : bmain === BI.ash ? K.ash : K.dirt, Math.min(1, (sl - 0.55) * 2)); if (sl > 0.95) cc.lerp(bmain === BI.badlands ? tmp.setHex(0xa0583a) : K.rock, Math.min(1, (sl - 0.95) * 2.5));
      if (h < SH.WL + 0.45) cc.lerp(bmain === BI.snow ? K.snowrock : K.sand, Math.min(1, (SH.WL + 0.45 - h) * 2.2)); if (SH.clayAt(x, z)) cc.lerp(K.clay, 0.8); if (h < SH.WL - 0.05) cc.lerp(K.mud, Math.min(1, (SH.WL - 0.05 - h) * 1.5));
      if (bmain !== BI.snow && bmain !== BI.ash) { const l = 0.3 * cc.r + 0.59 * cc.g + 0.11 * cc.b; cc.r = (cc.r + (l - cc.r) * 0.18) * 0.80; cc.g = (cc.g + (l - cc.g) * 0.18) * 0.74; cc.b = (cc.b + (l - cc.b) * 0.18) * 0.62; }   // earthier, less acid: the grass and ferns carry the green
      if (x > SH.DUN.x) Lane.ground(cc, x, z, h);   // the lane paints its own ground: two realms, the old middle, the river, and the dark flat tops of the mesas
      col[k * 3] = cc.r; col[k * 3 + 1] = cc.g; col[k * 3 + 2] = cc.b;
    }
    if (!this.idx) { const idx = new Uint16Array(C * C * 6); let q = 0; for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; } this.idx = new THREE.BufferAttribute(idx, 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(this.idx); g.computeBoundingSphere && g.computeBoundingSphere();
    const ground = new THREE.Mesh(g, this.groundMat); ground.receiveShadow = true; scene.add(ground);
    // grass tufts on dry, gentle ground, as thick as the biome allows
    const B = SH.BIOMES[SH.biomeAt(x0 + C / 2, z0 + C / 2)], NT = Math.round(260 * B.grass); let tufts = null;
    if (NT > 0) {
      const tm = this.tuftMats[B.id] || (this.tuftMats[B.id] = new THREE.MeshLambertMaterial({ color: (((B.ground >> 16 & 255) * 0.82) << 16) | (((B.ground >> 8 & 255) * 0.82) << 8) | ((B.ground & 255) * 0.82) }));
      tufts = new THREE.InstancedMesh(this.tuftGeo, tm, NT); const m4 = new THREE.Matrix4(), qq = new THREE.Quaternion(), p = new V3(), sc = new V3(); const R = SH.rng((ci * 7919 + cj * 104729) >>> 0); let c = 0;
      for (let t = 0; t < NT * 3 && c < NT; t++) { const x = x0 + R() * C, z = z0 + R() * C, h = T(x, z); if (h < SH.WL + 0.3 || SH.slopeAt(x, z) > 0.6 || SH.settlementAt(x, z, 1) || (x > SH.DUN.x && (SH.mobaDirt(x, z) > 0.35 || SH.mobaRock(x, z) > 0.2 || SH.mobaRiver(x, z) > 0.2))) continue; p.set(x, h, z); qq.setFromAxisAngle(UP, R() * 6.28); const k = 0.6 + R() * 0.9; sc.set(k, k * (0.7 + R() * 0.8), k); m4.compose(p, qq, sc); tufts.setMatrixAt(c++, m4); }
      tufts.count = c; scene.add(tufts);
    }
    return { ci, cj, ground, tufts };
  },
  dropChunk(ch) { scene.remove(ch.ground); ch.ground.geometry.dispose(); if (ch.tufts) { scene.remove(ch.tufts); ch.tufts.dispose && ch.tufts.dispose(); } },
  /* keep the ground built within ~130 m of you (fog hides the rest), a chunk a frame */
  stepChunks(px, pz) {
    if (SH.CITY_MODE) return;
    const lane = px > SH.DUN.x && SH.inMobaWide(px, pz); if (this.seed == null || (px > SH.DUN.x && !lane)) return; const C = this.CH, ci = Math.floor(px / C), cj = Math.floor(pz / C), R = 4, H = SH.HALF + 34; let built = 0;
    const want = []; for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) { if (lane ? !SH.inMobaWide((i + 0.5) * C, (j + 0.5) * C) : ((i + 1) * C < SH.XMIN - 34 || i * C > H || (j + 1) * C < -H || j * C > SH.ZMAX + 34)) continue; const d = Math.hypot((i + 0.5) * C - px, (j + 0.5) * C - pz); if (d < 130 && !this.chunks.has(i + ',' + j)) want.push([d, i, j]); }
    want.sort((a, b) => a[0] - b[0]); for (const [, i, j] of want) { if (built >= (this.chunks.size < 8 ? 40 : 1)) break; this.chunks.set(i + ',' + j, this.buildChunk(i, j)); built++; }
    for (const [k, ch] of this.chunks) if (Math.hypot((ch.ci + 0.5) * C - px, (ch.cj + 0.5) * C - pz) > 180) { this.dropChunk(ch); this.chunks.delete(k); }
  },
  add(o) { scene.add(o); this.objs.push(o); }
};

/* ---------- near-only instancing ----------
   Instanced meshes can't be culled per instance, so everything loaded (out to ~190 m) used to be drawn twice a frame
   (once for shadows). Each kind now repacks a few times a second with only what is within NEAR_R of you. */
let NEAR_R = 55; const _pkM = new THREE.Matrix4(), _pkW = new THREE.Color(1, 1, 1);   // (wider when the camera comes down to look along the ground)
function packNear(items, meshes, cap, px, pz, show) {
  let k = 0;
  for (const it of items) { if (k >= cap) break; if (Math.abs(it.x - px) > NEAR_R || Math.abs(it.z - pz) > NEAR_R || (show && !show(it))) continue; for (const m of meshes) { m.setMatrixAt(k, it.M); if (m.instanceColor) m.setColorAt(k, it.tint || _pkW); } k++; }
  for (const m of meshes) { m.count = k; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
}
/* ---------- trees ---------- */
const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
const Trees = {
  map: new Map(), parts: {}, inst: {}, counts: { pine: 0, oak: 0, birch: 0 }, cap: { pine: 3000, oak: 3000, birch: 3000 }, free: { pine: [], oak: [], birch: [] },
  init() {
    const P = (geo, color, x, y, z, rot) => { const g = geo.clone(); if (rot) g.rotateY(rot); g.translate(x, y, z); return { geo: g, mat: mat(color, { rough: 0.95 }) }; };
    const ico = (r) => new THREE.IcosahedronGeometry(r, 0);
    // every tree: a bark trunk with boughs, a dark heart, leaf sprays lit from the top, and a pool of shade on the ground (parts marked ground stay put when it falls)
    this.parts = GX.treeParts();
    for (const t in this.parts) {
      this.inst[t] = this.parts[t].map(pp => { const m = new THREE.InstancedMesh(pp.geo, pp.mat, this.cap[t]); m.setColorAt(0, _pkW); m.instanceColor.array.fill(1); m.count = 0; m.castShadow = !pp.ground; m.receiveShadow = !pp.ground; m.frustumCulled = false; if (pp.ground) m.renderOrder = 1; if (pp.mat.userData.depth) m.customDepthMaterial = pp.mat.userData.depth; scene.add(m); return m; });
    }
  },
  matFor(t) { const s = t.h / 7; const q = new THREE.Quaternion().setFromAxisAngle(UP, (t.id * 2.399) % 6.28); return new THREE.Matrix4().compose(new V3(t.x, GH(t.x, t.z) - 0.06, t.z), q, new V3(s, s, s)); },
  clear() {
    for (const f of this.faded.values()) scene.remove(f.g); this.faded.clear();
    for (const t of this.map.values()) { this.dropGroup(t); if (t.col) Col.remove(t.col); }
    this.map.clear(); for (const k in this.counts) { this.counts[k] = 0; this.free[k] = []; } for (const k in this.inst) for (const m of this.inst[k]) m.count = 0; this.dirty = true;
  },
  load(list) { this.clear(); for (const d of list) this.add(d); },
  add(d) {
    if (this.map.has(d.id)) return this.update(d);
    const t = Object.assign({}, d, { fallDir: d.fd, vel: 0 }); t.on = true; t.M = this.matFor(t); this.dirty = true; if (t.x > SH.DUN.x) t.tint = Lane.treeTint(t.x, t.id);
    t.col = Col.add({ x: t.x, z: t.z, r: t.r, h: GH(t.x, t.z) + 8, tree: t });
    this.map.set(t.id, t); this.apply(t);
  },
  remove(id) { Chunks.kill(0, id);     const t = this.map.get(id); if (!t) return; if (this.faded.has(id)) { scene.remove(this.faded.get(id).g); this.faded.delete(id); }
    this.dropGroup(t); if (t.col) Col.remove(t.col); this.map.delete(id); this.dirty = true;
  },
  fadeMats: {}, faded: new Map(),
  updateFade(px, pz, dt) {
    const cy = G.camYaw || 0, dx = Math.sin(cy), dz = Math.cos(cy); const want = new Set();
    Col.near(px, pz, 7, o => {
      const t = o.tree; if (!t || t.st !== 'stand') return; const s = t.h / 7; const rx = t.x - px, rz = t.z - pz;
      const along = rx * dx + rz * dz, lat = Math.abs(rx * dz - rz * dx);
      if (along > -0.8 && along < (t.h - 1.2) / 1.57 + 1.0 && lat < 1.45 * s + 0.35) want.add(t.id);
    });
    for (const id of want) if (!this.faded.has(id)) {
      const t = this.map.get(id); if (!this.fadeMats[t.type]) this.fadeMats[t.type] = this.parts[t.type].map(pp => { const m = pp.mat.clone(); m.onBeforeCompile = pp.mat.onBeforeCompile; m.transparent = true; m.opacity = 0.25; m.depthWrite = false; return m; });
      const g = new THREE.Group(); this.parts[t.type].forEach((pp, i) => { if (!pp.ground) g.add(new THREE.Mesh(pp.geo, this.fadeMats[t.type][i])); }); g.matrixAutoUpdate = false; g.matrix.copy(t.M); scene.add(g);
      this.setInst(t, false); this.faded.set(id, { g, t, off: 0 });
    }
    for (const [id, f] of this.faded) {
      if (want.has(id) && f.t.st === 'stand') { f.off = 0; continue; }
      f.off += dt; if (f.off < 0.25 && f.t.st === 'stand') continue;
      scene.remove(f.g); this.faded.delete(id); if (f.t.st === 'stand') this.setInst(f.t, true);
    }
  },
  setInst(t, on) { if (t.on !== on) { t.on = on; this.dirty = true; } },
  packT: 0, px: 1e9, pz: 1e9,
  pack(px, pz, dt) {
    this.packT -= dt; if (!this.dirty && this.packT > 0 && Math.abs(px - this.px) + Math.abs(pz - this.pz) < 6) return; this.packT = 0.5; this.dirty = false; this.px = px; this.pz = pz;
    const by = { pine: [], oak: [], birch: [] }; for (const t of this.map.values()) if (t.on && by[t.type]) by[t.type].push(t);
    for (const k in by) packNear(by[k], this.inst[k], this.cap[k], px, pz);
  },
  dropGroup(t) { if (t.grp) { scene.remove(t.grp); t.grp = null; } if (t.brM) { for (const b of t.brM) if (b) scene.remove(b); t.brM = null; } t.inner = null; t.trunkM = null; },
  update(d) { const t = this.map.get(d.id); if (!t) return; const prev = t.st, ph = t.h, pr = t.r; Object.assign(t, d);
    if (t.h !== ph) { t.M = this.matFor(t); this.dirty = true; } if (t.r !== pr && t.col) { Col.remove(t.col); t.col = Col.add({ x: t.x, z: t.z, r: t.r, h: GH(t.x, t.z) + 8, tree: t }); }   // saplings growing
    t.fallDir = d.fd; if (d.st === 'fall' && prev !== 'fall') { t.ang = 0.04; t.vel = 0.15; } if (d.st !== 'fall' && d.st !== 'stand') t.ang = Math.PI / 2; this.apply(t, prev); },
  apply(t, prev) {
    if (t.st !== 'stand' && this.faded.has(t.id)) { scene.remove(this.faded.get(t.id).g); this.faded.delete(t.id); }
    if (t.st === 'stand') { if (!this.faded.has(t.id)) this.setInst(t, true); this.dropGroup(t); t.col.h = 8; return; }
    this.setInst(t, false); t.col.h = 0.35;
    if (!t.grp) {
      const g = new THREE.Group(); g.position.set(t.x, GH(t.x, t.z) - 0.06, t.z);
      const stump = mk(cyl(t.r * 1.02, t.r * 1.18, 0.36, 8), mat(0x4a3424), 0, 0.18, 0); stump.receiveShadow = true; g.add(stump);
      g.add(mk(cyl(t.r * 0.95, t.r * 0.95, 0.01, 8), mat(0xcaa678), 0, 0.365, 0));
      const pivot = new THREE.Group(); pivot.position.y = 0.36; g.add(pivot); const inner = new THREE.Group(); pivot.add(inner);
      t.grp = g; t.pivot = pivot; t.inner = inner; scene.add(g);
    }
    const inner = t.inner; t.pivot.rotation.y = t.fallDir;
    if (t.st === 'fall' && prev !== 'fall') {
      inner.clear(); const s = t.h / 7; const full = new THREE.Group(); full.position.y = -0.36; full.scale.set(s, s, s); full.rotation.y = (t.id * 2.399) % 6.28 - t.fallDir;
      for (const pp of this.parts[t.type]) { if (pp.ground) continue; const m = new THREE.Mesh(pp.geo, pp.mat); m.castShadow = true; if (pp.mat.userData.depth) m.customDepthMaterial = pp.mat.userData.depth; full.add(m); }
      inner.add(full);
    }
    if (t.st === 'down' || t.st === 'stump') {
      inner.clear(); inner.rotation.x = Math.PI / 2;
      if (t.st === 'down') {
        const L = SH.trunkLen(t, t.logs); const bark = this.parts[t.type][0].mat;
        const tr = mk(cyl(t.r * 0.8, t.r, L, 8), bark, 0, 0.4 + L / 2, 0); tr.castShadow = true; inner.add(tr);
        inner.add(mk(cyl(t.r * 0.78, t.r * 0.78, 0.01, 8), mat(0xcaa678), 0, 0.4 + L + 0.006, 0));
        // branches lying on the ground
        const n = SH.TREE_TYPES[t.type].branches; if (!t.brM) t.brM = new Array(n).fill(null);
        const leafC = this.parts[t.type][1].mat; const p = {};
        for (let k = 0; k < n; k++) {
          const has = !!(t.br & (1 << k));
          if (has && !t.brM[k]) {
            SH.branchPos(t, k, p); const b = new THREE.Group(); b.position.set(p.x, GH(p.x, p.z) + 0.12, p.z); b.rotation.y = t.fallDir + (k % 2 ? 0.9 : -0.9) + rand(-0.3, 0.3);
            const st = mk(cyl(0.025, 0.04, 1.3, 5), mat(0x5a3f28)); st.rotation.x = Math.PI / 2; b.add(st);
            for (let j = 0; j < 3; j++) { const lf = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), leafC, rand(-0.15, 0.15), 0.12 + rand(0, 0.1), -0.3 + j * 0.3); lf.scale.setScalar(rand(0.22, 0.34)); b.add(lf); }
            scene.add(b); t.brM[k] = b;
          } else if (!has && t.brM[k]) { scene.remove(t.brM[k]); t.brM[k] = null; }
        }
      } else if (t.brM) { for (const b of t.brM) if (b) scene.remove(b); t.brM = null; }
    }
    if (t.st === 'fall') inner.rotation.x = t.ang;
  },
  step(dt) {
    for (const t of this.map.values()) {
      if (t.st !== 'fall' || !t.inner) continue;
      const st = { ang: t.ang, vel: t.vel }; SH.fallStep(st, dt, t.h); t.ang = st.ang; t.vel = st.vel; t.inner.rotation.x = t.ang;
    }
  }
};

/* ---------- rocks ---------- */
const ROCK_CAP = 3000, ROCK_GREY = new THREE.Color(1, 1, 1), ROCK_ORE = new THREE.Color(1.3, 0.76, 0.52), _oreT = {};
/* boulders with ore are tinted toward the ore's colour */
function oreTint(k) { if (_oreT[k]) return _oreT[k]; const O = SH.ORES[k]; if (!O) return ROCK_ORE; const r = (O.col >> 16 & 255) / 255, g = (O.col >> 8 & 255) / 255, b = (O.col & 255) / 255; return _oreT[k] = new THREE.Color(0.8 + r * 0.22, 0.8 + g * 0.22, 0.8 + b * 0.22); }
/* ---------- what makes each ore boulder recognisable: veins, nodules, crystals and shards on the rock, built in the unit boulder's space ---------- */
function oreDecor(ore) {
  const g = new THREE.Group(); let seed = 0; for (const ch of ore) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  /* where a ray from outside meets the ore rock (the same shape Rocks draws for ore), and which way that face looks */
  const hit = d => { const key = d.join(','); if (hit.c[key]) return hit.c[key]; const P = hit.geo.attributes.position, dl = Math.hypot(d[0], d[1], d[2]), dir = new V3(-d[0] / dl, -d[1] / dl, -d[2] / dl), org = new V3(d[0] / dl * 3, d[1] / dl * 3, d[2] / dl * 3), ray = new THREE.Ray(org, dir), A = new V3(), B = new V3(), C = new V3(), q = new V3(); let best = 1e9, n = new V3(d[0] / dl, d[1] / dl, d[2] / dl), p = org.clone().addScaledVector(dir, 2.2);
    for (let i = 0; i < P.count; i += 3) { A.fromBufferAttribute(P, i); B.fromBufferAttribute(P, i + 1); C.fromBufferAttribute(P, i + 2); if (ray.intersectTriangle(A, B, C, false, q)) { const t = q.distanceTo(org); if (t < best) { best = t; p = q.clone(); n = new V3().crossVectors(B.clone().sub(A), C.clone().sub(A)).normalize(); if (n.dot(dir) > 0) n.negate(); } } }
    return (hit.c[key] = { p, n, t: p.length() }); }; hit.c = {}; hit.geo = GX.boulder(3, 0);
  const dirs = n => { const out = []; for (let i = 0; out.length < n && i < 200; i++) { const y = 0.15 + rnd() * 0.85, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y), d = [Math.cos(a) * r, y, Math.sin(a) * r]; if (out.every(o => o[0] * d[0] + o[1] * d[1] + o[2] * d[2] < 0.82)) out.push(d); } return out; };
  const place = (geo, m, d, dist, sx, sy, sz, roll, tilt) => { const o = new THREE.Mesh(geo, m); const y = hit(d).n.clone(), up = Math.abs(y.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0), x = new V3().crossVectors(up, y).normalize(), z = new V3().crossVectors(x, y);
    const c = Math.cos(roll || 0), sn = Math.sin(roll || 0), x2 = x.clone().multiplyScalar(c).addScaledVector(z, sn), z2 = z.clone().multiplyScalar(c).addScaledVector(x, -sn); if (tilt) { y.addScaledVector(x2, tilt).normalize(); x2.addScaledVector(y, -x2.dot(y)).normalize(); z2.crossVectors(x2, y); }
    // the basis (x2, y, z2) as an XYZ Euler rotation, then plain position and scale
    const m13 = z2.x, ry = Math.asin(Math.max(-1, Math.min(1, m13))); if (Math.abs(m13) < 0.9999) o.rotation.set(Math.atan2(-z2.y, z2.z), ry, Math.atan2(-y.x, x2.x)); else o.rotation.set(Math.atan2(y.z, y.y), ry, 0);
    { const hp = hit(d), off = dist - hp.t; o.position.set(hp.p.x + hp.n.x * off, hp.p.y + hp.n.y * off, hp.p.z + hp.n.z * off); } o.scale.set(sx, sy, sz); g.add(o); return o; };
  const sph = new THREE.SphereGeometry(1, 7, 5), cube = new THREE.BoxGeometry(1, 1, 1), cone = new THREE.ConeGeometry(1, 1, 5).translate(0, 0.5, 0), prism = new THREE.CylinderGeometry(0.3, 1, 1, 6).translate(0, 0.5, 0), tip = new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0);
  const glow = c => new THREE.MeshBasicMaterial({ color: c });
  // how far the boulder's surface is along a direction (it is a dodecahedron: 12 flat faces)
  const PHI = (1 + Math.sqrt(5)) / 2, FN = []; for (const a of [-1, 1]) for (const b of [-PHI, PHI]) for (const v of [[0, b, a], [b, a, 0], [a, 0, b]]) { const l = Math.hypot(...v); FN.push(v.map(q => q / l)); }
  const surf = d => hit(d).t;
  const crystals = (m, n, r, len, tm) => { for (const d of dirs(n)) { const L = len * (0.7 + rnd() * 0.6), t = (rnd() - 0.5) * 0.7; place(prism, m, d, surf(d) - 0.05, r, L, r, rnd() * 3, t); if (tm) place(tip, tm, d, surf(d) - 0.05, r * 0.55, L * 1.12, r * 0.55, rnd() * 3, t); } };
  const veins = (m, n, len, w) => { for (const d of dirs(n)) place(cube, m, d, surf(d) + 0.005, len * (0.7 + rnd() * 0.6), 0.04, w, rnd() * Math.PI); };
  const nubs = (m, n, r) => { for (const d of dirs(n)) { const k = r * (0.7 + rnd() * 0.6); place(sph, m, d, surf(d), k, k * 0.6, k * 0.9, rnd() * 3); } };
  switch (ore) {
    case 'copper': nubs(mat(0x3aa58a, { rough: 0.7 }), 6, 0.2); nubs(mat(0xd8823e, { metal: 1, rough: 0.35 }), 5, 0.11); break;            // green patina patches and bright copper nuggets
    case 'tin': veins(mat(0xf4f8fa, { metal: 1, rough: 0.25 }), 10, 0.75, 0.1); break;                                                          // thin bright white veins
    case 'iron': veins(mat(0xa8401c, { rough: 0.8 }), 9, 0.7, 0.14); nubs(mat(0x5a2414, { rough: 0.7 }), 5, 0.14); break;                       // rust-red streaks and dark red lumps
    case 'coal': nubs(mat(0x0e0e10, { rough: 0.35 }), 9, 0.2); break;                                                                           // shiny black seams bulging from a dark heap
    case 'flint': nubs(mat(0x3e4456, { rough: 0.25 }), 8, 0.22); break;                                                                         // knobbly blue-grey nodules
    case 'titanium': crystals(mat(0xeef2f8, { metal: 1, rough: 0.15 }), 9, 0.065, 0.36); break;                                                   // little silvery needles
    case 'obsidian': for (const d of dirs(7)) place(cone, mat(0x120a1a, { rough: 0.1 }), d, 0.7, 0.13, 0.5 + rnd() * 0.35, 0.09, rnd() * 3, (rnd() - 0.5) * 0.8); break;   // glassy black shards
    case 'mythril': crystals(glow(0x8ad4ff), 6, 0.07, 0.4, glow(0xd8f2ff)); break;                                                              // pale blue crystal spires that shine
    case 'magmite': veins(glow(0xff6a18), 10, 0.75, 0.09); nubs(glow(0xffc050), 5, 0.1); break;                                                  // glowing orange cracks and embers
    case 'star': crystals(glow(0xc89cff), 5, 0.09, 0.45, glow(0xf4e8ff)); nubs(glow(0xffffff), 4, 0.04); break;                                 // violet crystals with white sparkles
  }
  return g;
}
const OreDecor = {
  kinds: {}, cap: 900,
  kind(ore) { let k = this.kinds[ore]; if (k !== undefined) return k; const proto = oreDecor(ore); if (!proto.children.length) return (this.kinds[ore] = null); mergeGroup(proto); proto.updateMatrixWorld(true); const parts = [];
    proto.traverse(o => { if (!o.isMesh) return; const m = new THREE.InstancedMesh(o.geometry, o.material, this.cap); m.count = 0; m.castShadow = true; m.frustumCulled = false; scene.add(m); parts.push({ mesh: m, local: new THREE.Matrix4().copy(o.matrixWorld) }); });
    return (this.kinds[ore] = { parts, n: 0, free: [] }); },
  _m: new THREE.Matrix4(),
  add(r) { const k = this.kind(r.ore); if (!k) return; const i = k.free.length ? k.free.pop() : k.n < this.cap ? k.n++ : -1; if (i < 0) return; r.dec = i; for (const p of k.parts) { p.mesh.setMatrixAt(i, this._m.multiplyMatrices(r.M, p.local)); p.mesh.count = k.n; p.mesh.instanceMatrix.needsUpdate = true; } },
  remove(r) { const k = r.ore && this.kinds[r.ore]; if (!k || r.dec == null) return; for (const p of k.parts) { p.mesh.setMatrixAt(r.dec, ZERO_M); p.mesh.instanceMatrix.needsUpdate = true; } k.free.push(r.dec); r.dec = null; },
  clear() { for (const k of Object.values(this.kinds)) if (k) { k.n = 0; k.free = []; for (const p of k.parts) p.mesh.count = 0; } }
};
const Rocks = {
  meshes: [], map: new Map(), n: [0, 0, 0, 0], free: [[], [], [], []],
  init() {
    const mat0 = new THREE.MeshStandardMaterial({ color: 0x79756e, roughness: 0.95, vertexColors: true }); mat0.userData.grain = 1.7;
    for (let v = 0; v < 4; v++) { const m = new THREE.InstancedMesh(GX.boulder(3, v), mat0, v ? 1400 : ROCK_CAP); for (let i = 0; i < 8; i++) m.setColorAt(i, ROCK_GREY); m.castShadow = true; m.receiveShadow = true; m.count = 0; m.frustumCulled = false; scene.add(m); this.meshes.push(m); }
    this.mesh = this.meshes[0];
  },
  clear() { for (const r of this.map.values()) Col.remove(r.col); this.map.clear(); this.n = [0, 0, 0, 0]; this.free = [[], [], [], []]; for (const m of this.meshes) m.count = 0; OreDecor.clear(); },
  add(d) {
    if (this.map.has(d.id)) return; let v = d.ore ? 0 : (d.id * 7 + Math.floor(Math.abs(d.x) * 3)) % 4; if (v && this.n[v] >= 1400 && !this.free[v].length) v = 0; const mesh = this.meshes[v], cap = v ? 1400 : ROCK_CAP;   // ore always shows in the first build, which its veins are cut to fit
    const idx = this.free[v].length ? this.free[v].pop() : this.n[v] < cap ? this.n[v]++ : -1; if (idx < 0) return;
    const q = new THREE.Quaternion(), e = new THREE.Euler(); const r = Object.assign({}, d, { idx, v }); e.set(r.rot * 0.12, r.rot, r.rot * 0.08); q.setFromEuler(e);
    r.y = GH(r.x, r.z); const sy = v === 2 ? 1.05 : v === 1 ? 0.8 : 0.72; r.M = new THREE.Matrix4().compose(new V3(r.x, r.y + r.s * (v === 2 ? 0.34 : 0.24), r.z), q, new V3(r.s, r.s * sy, r.s * 0.95));
    mesh.setMatrixAt(idx, r.M); mesh.setColorAt(idx, r.ore ? oreTint(r.ore) : r.x > SH.DUN.x ? Lane.rockTint(r.x) : ROCK_GREY); r.col = Col.add({ x: r.x, z: r.z, r: r.s * 0.85, h: r.y + r.s * 0.9, top: r.y + r.s * 0.95, standR: r.s * 0.6 }); this.map.set(r.id, r); if (r.ore) OreDecor.add(r);
    mesh.count = this.n[v]; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  },
  load(list) { this.clear(); for (const d of list) this.add(d); },
  remove(id) { Chunks.kill(1, id); const r = this.map.get(id); if (!r) return; const mesh = this.meshes[r.v || 0]; mesh.setMatrixAt(r.idx, ZERO_M); mesh.instanceMatrix.needsUpdate = true; Col.remove(r.col); OreDecor.remove(r); this.map.delete(id); this.free[r.v || 0].push(r.idx); }
};

/* ---------- ground items ---------- */
/* ---------- loose stones and branches lying on the ground: drawn instanced, a couple of draw calls for thousands ---------- */
const Litter = {
  types: new Set(['stone', 'branch']), kinds: {}, _m: new THREE.Matrix4(), dirty: false, packT: 0, px: 1e9, pz: 1e9,
  kind(id) {
    let k = this.kinds[id]; if (k) return k; const cap = id === 'stone' ? 4000 : 2500;
    const proto = buildItemModel(id); proto.updateMatrixWorld(true); const parts = [];
    proto.traverse(o => { if (!o.isMesh) return; const m = new THREE.InstancedMesh(o.geometry, o.material, cap); m.count = 0; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); parts.push({ mesh: m, local: new THREE.Matrix4().copy(o.matrixWorld) }); });
    return (this.kinds[id] = { parts, cap, items: new Map(), seq: 0 });
  },
  /* entries are tokens; only the ones near you get drawn (see pack) */
  add(id) { const k = this.kind(id); const tok = ++k.seq; k.items.set(tok, { x: 0, z: 0, M: new THREE.Matrix4() }); this.dirty = true; return tok; },
  set(id, tok, M) { const e = this.kinds[id] && this.kinds[id].items.get(tok); if (!e) return; e.M.copy(M); e.x = M.elements[12]; e.z = M.elements[14]; this.dirty = true; },
  free(id, tok) { const k = this.kinds[id]; if (k && k.items.delete(tok)) this.dirty = true; },
  clear() { for (const id in this.kinds) { const k = this.kinds[id]; k.items.clear(); for (const p of k.parts) p.mesh.count = 0; } },
  pack(px, pz, dt) {
    this.packT -= dt; if (!this.dirty && this.packT > 0 && Math.abs(px - this.px) + Math.abs(pz - this.pz) < 5) return; this.packT = 0.5; this.dirty = false; this.px = px; this.pz = pz;
    for (const id in this.kinds) { const k = this.kinds[id]; let n = 0;
      for (const e of k.items.values()) { if (n >= k.cap) break; if (Math.abs(e.x - px) > NEAR_R || Math.abs(e.z - pz) > NEAR_R) continue; for (const p of k.parts) p.mesh.setMatrixAt(n, this._m.multiplyMatrices(e.M, p.local)); n++; }
      for (const p of k.parts) { p.mesh.count = n; p.mesh.instanceMatrix.needsUpdate = true; } }
  }
};
const Items = {
  floats: new Set(),
  map: new Map(), protos: new Map(),
  /* one built model per item type, cloned after that (clones share geometry and materials) */
  model(id) { let p = this.protos.get(id); if (!p) { p = buildItemModel(id); p.traverse(o => { if (o.isMesh) o.castShadow = true; }); this.protos.set(id, p); } if (typeof p.clone !== 'function') { const o = buildItemModel(id); o.traverse(m => { if (m.isMesh) m.castShadow = true; }); return o; } const o = p.clone(); o.userData = { ...p.userData }; return o; },
  clear() { for (const it of this.map.values()) { if (it.lit == null) scene.remove(it.obj); if (it.ring) scene.remove(it.ring); } this.map.clear(); Litter.clear(); },
  /* a lying stone or branch that starts moving gets a real model again */
  unlit(it) { if (it.lit == null) return; Litter.free(it.type, it.lit); it.lit = null; const o = this.model(it.type), q = it.obj; o.position.copy(q.position); o.rotation.copy(q.rotation); scene.add(o); it.obj = o; },
  drawRing(it, f) {
    const x = it.ringCv.getContext('2d'); x.clearRect(0, 0, 64, 64);
    x.lineWidth = 8; x.strokeStyle = 'rgba(10,8,6,0.6)'; x.beginPath(); x.arc(32, 32, 23, 0, Math.PI * 2); x.stroke();
    x.lineWidth = 5; x.strokeStyle = f < 0.2 ? '#ff6a4a' : '#f3e2b0'; x.beginPath(); x.arc(32, 32, 23, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); x.stroke();
    it.ring.material.map.needsUpdate = true;
  },
  set(d) {
    Chunks.kill(3, d.id); let it = this.map.get(d.id);
    const floats = !d.wreck && d.rest && d.y < SH.WL + 0.1 && GH(d.x, d.z) < SH.WL - 0.15;
    if (!it && d.rest && !floats && !d.st && !d.chest && !d.purse && !d.wood && d.dl === undefined && Litter.types.has(d.type)) { const idx = Litter.add(d.type); if (idx > 0) { it = { id: d.id, type: d.type, obj: new THREE.Object3D(), tx: d.x, ty: d.y, tz: d.z, lit: idx }; this.map.set(d.id, it); } }
    if (!it) { const obj = d.wreck ? wreckModel(d.wreck, SH.WL - d.y) : d.st ? stuckAmmoModel(d.type, d.st) : this.model(d.chest ? 'chest' : d.barrel ? 'sea_barrel' : d.remains ? 'sea_remains' : d.purse ? 'purse' : d.type === 'log' && d.wood ? 'log_' + d.wood : d.type); if (d.st) obj.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(obj); it = { id: d.id, type: d.type, obj, tx: d.x, ty: d.y, tz: d.z }; this.map.set(d.id, it); obj.position.set(d.x, d.y, d.z); }
    it.tx = d.x; it.ty = d.y; it.tz = d.z; it.rest = !!d.rest; if (floats && it.lit == null) { it.float = 1; Items.floats.add(it); } else if (it.float) { it.float = 0; Items.floats.delete(it); } it.wreck = d.wreck || null; it.owner = d.owner; it.ry = d.ry || 0; it.full = d.full || 0; it.enn = d.enn || null; if (d.inv) it.inv = d.inv; it.chest = !!d.chest; it.label = d.label; it.crime = !!d.crime; it.purse = !!d.purse; if (UI.lootOpen) UI.renderLoot();
    if (d.type === 'bag' && d.dl !== undefined) {
      it.expire = performance.now() / 1000 + d.dl; it.life = d.dt || 300;
      if (!it.ring) { it.ringCv = document.createElement('canvas'); it.ringCv.width = it.ringCv.height = 64; it.ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(it.ringCv), transparent: true, depthWrite: false })); it.ring.scale.set(0.42, 0.42, 0.42); it.ring.renderOrder = 4; scene.add(it.ring); it.ringQ = -1; }
    }
    if (it.lit != null && !it.rest) this.unlit(it);
    const o = it.obj; if (o.userData.stuck) { o.position.set(d.x, d.y, d.z); return; } o.rotation.order = 'YXZ';
    // only tools and gear are laid flat; resources, food and carcasses rest the way they are modelled
    const res = d.type === 'branch' || d.type === 'log' || d.type === 'stone' || d.type === 'bag' || !ITEMS[d.type] || !ITEMS[d.type].slot;
    if (it.rest) {
      o.position.set(d.x, d.y, d.z);
      if (res) o.rotation.set(0, it.ry, 0);
      else { const sd = ITEMS[d.type]; o.rotation.set(sd && sd.slot === 'off' ? -Math.PI / 2 : Math.PI / 2, it.ry, 0); o.updateMatrixWorld(true); _box3n.setFromObject(o); const g0 = GH(d.x, d.z), base = d.y - g0 > 0.3 ? d.y - 0.07 : Math.max(g0, d.y - 0.07); o.position.y += base + 0.015 - _box3n.min.y; }   // its lowest point sits just on the ground (or the floor it lies on): it used to be set near sea level, under any higher ground
    } else if (!res) { o.rotation.set(it.ry * 3, it.ry, 0); }
    if (it.lit != null) { o.updateMatrix(); Litter.set(it.type, it.lit, o.matrix); }
  },
  moveRow(r) { const it = this.map.get(r[0]); if (!it) return; it.tx = r[1]; it.ty = r[2]; it.tz = r[3]; it.rest = false; this.unlit(it); },
  remove(id) { Chunks.kill(3, id); const it = this.map.get(id); if (!it) return; this.floats.delete(it); if (it.lit != null) { Litter.free(it.type, it.lit); it.lit = null; } else scene.remove(it.obj); if (it.ring) scene.remove(it.ring); this.map.delete(id); },
  step(dt) {
    const k = 1 - Math.exp(-dt * 18);
    const now = performance.now() / 1000;
    for (const it of this.map.values()) { if (!it.ring) continue; const f = clamp((it.expire - now) / it.life, 0, 1), q = Math.ceil(f * 60); if (q !== it.ringQ) { it.ringQ = q; this.drawRing(it, f); } it.ring.position.copy(it.obj.position).y += 0.62; }
    for (const it of this.map.values()) { if (it.rest) continue; const p = it.obj.position; p.x += (it.tx - p.x) * k; p.y += (it.ty - p.y) * k; p.z += (it.tz - p.z) * k; it.obj.rotation.y += dt * 4; }
  },
  nearest(x, z, r) { let best = null, bd = r; for (const it of this.map.values()) { const p = it.obj.position; const d = Math.hypot(p.x - x, p.z - z); if (d < bd && p.y - GH(p.x, p.z) < 1.3) { bd = d; best = it; } } return best; }
};
const _box3n = new THREE.Box3();

/* ---------- name tags ---------- */
/* a single spent arrow or bolt stuck in the ground, tilted the way it flew */
function stuckAmmoModel(id, st) {
  const g = new THREE.Group(), bolt = id.startsWith('bolt'), iron = /iron/.test(id), L = bolt ? 0.36 : 0.6, inner = new THREE.Group();
  const sh = mk(cyl(0.009, 0.009, L, 4), mat(iron ? 0x6a6c72 : 0x8a6a44, iron ? { metal: 0.6 } : {}), 0, L * 0.35, 0); inner.add(sh);
  if (!/crude/.test(id)) for (const a of [0, 2.1, 4.2]) { const f = mk(box(0.002, 0.07, 0.03), mat(0xe8e0d0), Math.cos(a) * 0.012, L * 0.35 + L / 2 - 0.05, Math.sin(a) * 0.012); f.rotation.y = a; inner.add(f); }
  inner.rotation.x = -0.55; g.add(inner); g.rotation.y = Math.atan2(-st[0], -st[1]) + Math.PI; g.userData.stuck = true; return g;
}
/* name tags size themselves to the text, so long names are never cut off; an optional second line (a guild) sits under the name */
function makeTag(text, color, sub) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), F1 = '600 30px Segoe UI,system-ui,sans-serif', F2 = 'italic 600 22px Segoe UI,system-ui,sans-serif';
  x.font = F1; let w = x.measureText(text).width; if (sub) { x.font = F2; w = Math.max(w, x.measureText(sub).width); }
  const W = Math.max(256, Math.ceil(w + 28)), H = sub ? 90 : 56; c.width = W; c.height = H;
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,.85)';
  x.font = F1; x.strokeText(text, W / 2, 30); x.fillStyle = color; x.fillText(text, W / 2, 30);
  if (sub) { x.font = F2; x.lineWidth = 5; x.strokeText(sub, W / 2, 68); x.fillStyle = '#c9b8ff'; x.fillText(sub, W / 2, 68); }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  s.scale.set(1.5 * W / 256, 0.33 * H / 56, 1); if (sub && s.center) s.center.set(0.5, 1 - 30 / H);   // keep the name line where it always was
  s.renderOrder = 4; s.userData.text = text; s.userData.color = color; return s;
}
function tagColor(e) { if (e.flagged) return '#ff5a4a'; if (e.look.team === 'bandit' || e.look.team === 'undead') return '#ff8a6a'; if (e.look.team === 'law') return '#8fc0ff'; if (e.look.kind === 'player') return e.id === Net.myId ? '#f3d998' : Social.inParty(e.look.name) ? '#8ae07a' : '#ffffff'; return '#d8d0bc'; }
function refreshTag(e) {
  const c = e.c; if (c.setGear && e.look) c.setGear(e.look.pg); if (c.tag) { c.scene.remove(c.tag); c.tag = null; }
  if (c.monster) { c.tag = makeTag(e.look.name, '#ff8a6a'); c.tag.scale.multiplyScalar(1.3); c.scene.add(c.tag); return; }
  if (c.beast) { if (!e.look.owner) return; c.tag = makeTag(`${e.look.owner}'s ${e.look.name.toLowerCase()}`, e.look.owner === Net.name ? '#b8f0a0' : '#d8d0b8'); c.tag.scale.multiplyScalar(0.8); c.scene.add(c.tag); return; }
  if (e.look.comp) { const mine = e.look.comp === Net.name, pal = mine || Social.inParty(e.look.comp); c.tag = makeTag((mine ? '★ ' : '') + e.look.name + (e.flagged ? ' ⚑' : ''), e.flagged ? '#ff5a4a' : pal ? '#8ae07a' : '#ffffff'); c.scene.add(c.tag); return; }
  if (e.look.jeweler && !e.flagged) { c.tag = makeTag(`${e.look.name} · jeweler`, '#f0d890'); c.tag.scale.multiplyScalar(0.8); c.scene.add(c.tag); return; }
  if (e.look.job) { c.tag = makeTag(`${e.look.name} · ${e.look.job}` + (e.flagged ? ' ⚑' : ''), e.flagged ? '#ff5a4a' : e.look.home === Net.name ? '#b8f0a0' : '#d8d0b8'); c.tag.scale.multiplyScalar(0.85); c.scene.add(c.tag); return; }
  if (e.look.kind === 'civ' && !e.flagged) return;
  c.tag = makeTag(e.look.name + (e.flagged ? ' ⚑' : ''), Lane.tag(e) || tagColor(e), e.look.kind === 'player' && e.look.guild ? `‹ ${e.look.guild} ›` : ''); c.scene.add(c.tag);
}

/* ---------- characters from the server ---------- */
const TEAM_RING = { bandit: 0xd04030, law: 0x4a8fe0, undead: 0x7a9a40 };
/* The server tells every client about every creature in the world, but a model is only built for the ones that actually come into view:
   the rest are kept as a note (Net.looks) until a position update for them arrives, and go back to being a note half a minute after they were last seen. */
function onLook(L) { if (Net.chars.has(L.id) || L.id === Net.myId) return buildLook(L); Net.looks.set(L.id, L); return null; }
function wakeChar(id) { const L = Net.looks.get(id); if (!L) return null; Net.looks.delete(id); return buildLook(L); }
function restChars(now) {   // called now and then: creatures long out of sight give up their models
  for (const e of Net.chars.values()) { if (e.id === Net.myId || e.look.kind === 'player' || !e.seen || now - e.seen < 30 || e.id === Net.mountId || (Net.deck && Net.deck.id === e.id) || e.c.rag) continue; const c = e.c; e.look.x = c.pos.x; e.look.z = c.pos.z; if (c.alive === false || c.state === 'dead') e.look.st = 'dead'; Net.looks.set(e.id, e.look); c.dispose(); Net.chars.delete(e.id); }
}
function buildLook(L) {
  let e = Net.chars.get(L.id);
  if (L.sp) {
    if (e && e.c.beast) { const o = e.c;   // an animal that grew a stage rebuilds in place
      if ((L.sex || null) === (o.sex || null) && (L.ag == null ? 1 : L.ag) === (o.ag == null ? 1 : o.ag)) { e.look = L; refreshTag(e); return e; }
      const c = new Beast({ sp: L.sp, seed: L.id * 7919, pos: o.pos.clone(), yaw: o.yaw, sex: L.sex, ag: L.ag }); c.rYaw = o.rYaw; c.faceYaw = o.faceYaw; c.gy = o.gy; c.hp = o.hp; o.dispose(); e.c = c; e.look = L; refreshTag(e); return e; }
    const P0 = new V3(L.x || 0, 0, L.z || 0), c = isMonster(L.sp) ? new Monster({ sp: L.sp, pos: P0 }) : new Beast({ sp: L.sp, seed: L.id * 7919, pos: P0, sex: L.sex, ag: L.ag }); e = { id: L.id, c, look: L, buf: [], flagged: false, seen: 0, hp: 100 }; Net.chars.set(L.id, e); refreshTag(e);
    if (L.st === 'dead') c.die(); return e;
  }
  if (!e) {
    const isMe = L.id === Net.myId;
    const c = new Character({ team: L.team, name: L.name, isPlayer: isMe, pos: new V3(L.x || 0, 0, L.z || 0), equip: Object.assign({}, L.equip), hp: 100, skin: L.app.skin, hair: L.app.hair, hairStyle: L.app.hairStyle, beard: L.app.beard, race: L.app.race, wolf: L.app.wolf, voice: L.kind === 'civ' ? rand(420, 680) : L.kind === 'zombie' ? rand(110, 170) : rand(260, 420) });
    c.net = true; c.alive = true; c.zombie = L.kind === 'zombie';
    e = { id: L.id, c, look: L, buf: [], flagged: false, seen: 0, hp: 100 };
    Net.chars.set(L.id, e);
    const rc = isMe ? 0xf3d998 : TEAM_RING[L.team] || (L.kind === 'player' ? 0xdddddd : 0);
    if (rc) addRing(c, rc);
    if (L.missing && L.missing.length) { c.missing = new Set(L.missing); c.rebuild(); }
    refreshTag(e);
    if (L.st === 'dead') { c.die(null, null, null); }
    if (isMe) { G.player = c; UI.refresh(); }
    return e;
  }
  const c = e.c; const guildChanged = (e.look && e.look.guild) !== L.guild; const eqChanged = JSON.stringify(c.equip) !== JSON.stringify(L.equip); const missChanged = JSON.stringify([...c.missing].sort()) !== JSON.stringify([...L.missing].sort());
  e.look = L; if ((L.app.race || null) !== c.race || !!L.app.wolf !== c.wolf) c.setRace(L.app.race || null, L.app.wolf);
  if (eqChanged || (missChanged && L.missing.length < c.missing.size)) { c.equip = Object.assign({}, L.equip); if (missChanged) { c.missing = new Set(L.missing); c.stumps = []; } c.rebuild(); }
  if (guildChanged) refreshTag(e);
  if (e.id === Net.myId) UI.refresh();
}
function addRing(ch, color) {
  const r = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 28), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false }));
  r.rotation.x = -Math.PI / 2; r.renderOrder = 1; ch.scene.add(r); ch.ring = r;
}
/* characters far from you are put to sleep on this machine: not posed, not animated, taken out of the scene.
   The client knows every NPC in the world but only the ones near you get updates, so posing the rest was wasted work. */
const SLEEP_R = 85;
function charObjs(c) { const L = []; for (const k in c.segs) L.push(c.segs[k]); for (const o of [c.weaponObj, c.offObj, c.carryObj, c.tag, c.ring, c.tele, c.cape && c.cape.mesh, c.horse && c.horse.root, c.root]) if (o) L.push(o); return L; }
function setAsleep(e, on) {
  const c = e.c; e.asleep = on;
  for (const o of charObjs(c)) { if (on) { if (o.parent) { o.userData._sp = o.parent === Park ? scene : o.parent; o.parent.remove(o); } } else if (!o.parent) (o.userData._sp || c.scene || scene).add(o); }
}
Net.sleepT = 0;
function stepSleep(dt) {
  Net.sleepT -= dt; if (Net.sleepT > 0) return; Net.sleepT = 0.25; if ((Net.restN = (Net.restN || 0) + 1) % 20 === 0) restChars(performance.now() / 1000);
  const m = Net.chars.get(Net.myId); if (!m) return; const px = m.c.pos.x, pz = m.c.pos.z, now = performance.now() / 1000;
  for (const e of Net.chars.values()) {
    const c = e.c; if (e.id === Net.myId || c.gone) { if (e.asleep) setAsleep(e, false); continue; }
    const far = Math.abs(c.pos.x - px) > SLEEP_R || Math.abs(c.pos.z - pz) > SLEEP_R;
    const sleep = far && !(c.rag && !c.rag.asleep) && !(e.id === Net.mountId) && !(c.rider && c.rider === Net.myId);
    if (sleep) setAsleep(e, true); else if (e.asleep) setAsleep(e, false);   // re-run while asleep so anything rebuilt meanwhile is taken out too
  }
}
function removeChar(id) { Net.looks.delete(id); const e = Net.chars.get(id); if (!e) return; e.c.dispose(); Net.chars.delete(id); }

function setSail(d) { const e = Net.mountId && Net.chars.get(Net.mountId), B = e && SH.BOATS[e.look.sp]; if (!B || !Net.ride || !B.sails) return; const n = clamp((Net.sail || 0) + d, 0, 2); if (n === (Net.sail || 0)) return; Net.sail = n; queueAction('sail', n); feed(SH.SAIL_NAMES[n], 'info'); SFX.noise({ dur: 0.35, f: d > 0 ? 500 : 900, f2: d > 0 ? 180 : 400, q: 0.8, v: 0.22, pos: e.c.pos }); }
function applyRow(e, r, isMe) {
  if (e.c && e.c.D && e.c.D.boat) e.c.sailLv = Net.ride && Net.mountId === e.id ? (Net.sail || 0) : (r[27] || 0);
  const c = e.c; const st = ST_N[r[6]];
  if (c.beast) {
    c.rider = r[22] || 0; e.hp = r[12]; c.casting = !!(r[14] & 512);
    if (!(c.rider && c.rider === Net.myId && Net.ride)) { c.vel.set(r[4], 0, r[5]); c.pos.set(r[1], 0, r[2]); c.yaw = r[3]; c.gy = r[16] || 0; }
    if (st === 'dead' && c.alive) c.die(); if (r[15] >= 0 && r[15] < 0.2 && c.bite < 0) c.bite = r[15];
    return;
  }
  c.setHidden(!!(r[14] & 1024) || !!c.fow); c.sleeping = !!(r[14] & 64); if (!isMe) { c.swimming = !!(r[14] & 256); e.dk = r[23] ? { id: r[23], lx: r[24], lz: r[25] } : null; } { const me2 = r[22] ? Net.chars.get(r[22]) : null; c.mountC = me2 && me2.c.beast ? me2.c : me2 && me2.c.horse ? me2.c.horse : null; }
  if (SH.CITY_MODE) { const cc = r[28] || 0; if (isMe) CarNet.setMine(cc); if (cc && CarNet.views.has(Math.floor(cc / 4))) { c.mountC = CarNet.seatOf(Math.floor(cc / 4), cc % 4); c.seat = cc % 4; } c.inCar = cc; }
  c.vel.set(r[4], 0, r[5]);
  if (!isMe || st !== 'active' || c.state !== 'active') { c.pos.set(r[1], 0, r[2]); }
  if (!isMe) { c.yaw = r[3]; c.faceYaw = r[3]; c.aim.set(r[1] + Math.sin(r[3]) * 6, 1.25 + (r[16] || 0), r[2] + Math.cos(r[3]) * 6); }
  const cs = CST_N[r[7]] || 'idle';
  if (!(isMe && Net.localAtk > 0 && cs === 'idle')) {
    if (cs !== 'idle' && cs !== 'block') c.atkLeft = !!(r[14] & 8192); c.combat.st = cs; c.combat.dir = SH.DIRS[r[8]] || 'right'; c.combat.blockDir = SH.DIRS[r[11]] || 'left'; c.combat.dur = r[10] || 0.3; c.combat.t = r[9] * (r[10] || 0);
    if (cs === 'block') c.combat.dir = 'right';
  }
  const fl = r[14]; c.cower = !!(fl & 2); c.crouchT = c.cower ? 0.95 : (fl & 8 ? 0.62 : 0); c.panicArms = fl & 4 ? 1 : 0; c.kickT = r[15];
  if (!isMe) { const py = c.airY || 0; c.groundY = r[19] || 0; c.airY = Math.max(0, (r[16] || 0) - c.groundY); if (py > 0.08 && c.airY < 0.01) c.pOffV.y -= 1.2; c.climbU = r[20] == null ? -1 : r[20]; c.rollU = r[21] == null ? -1 : r[21]; c.armed = !!(fl & 16); }
  else { { const dk = Net.noDeckT > performance.now() ? 0 : r[23] || 0; if (r[23] && !dk) { } else if (dk) { if (!Net.deck || Net.deck.id !== dk || (Net.deck.lvl !== r[26] && SH.stairY(Net.deck.lx, Net.deck.lz, ((Net.chars.get(Net.deck.id) || {}).look || {}).sp) === null)) { Net.deck = { id: dk, lx: r[24], lz: r[25], lvl: r[26] }; Net.hist = []; Net.climb = null; } } else if (Net.deck) { Net.deck = null; Net.hist = []; } }
    if (Net.you) Net.you.st = st; if (performance.now() - (Net.armT || 0) > 700) Net.armed = !!(fl & 16); c.armed = Net.armed; if (!Net.climb && r[20] >= 0 && st === 'active') { c.pos.set(r[1], 0, r[2]); Net.localY = r[16] || 0; c.climbU = r[20]; c._srvClimbT = performance.now(); } }
  c.banding = !!(fl & 32); c.working = (fl & 4096) ? 2 : (fl & 2048) ? 1 : 0;
  if (st === 'active' && c.state === 'ragdoll' && c.alive && c.rag && !c.downed) { const now = performance.now(); if (!c._upWait) c._upWait = now; else if (now - c._upWait > 700) { c._upWait = 0; c.getUp(); } } else c._upWait = 0;
  const dr = r[17] == null ? -1 : r[17], f2 = r[18] || 0; c.drawing = dr >= 0; c.drawAmt = Math.max(0, dr); c.loaded = !!(f2 & 1);
  if ((f2 & 2) && c.frozen <= 0 && c.alive && c.state === 'active') c.freeze(999); else if (!(f2 & 2) && c.frozen > 0) c.unfreeze();
  if (f2 & 4) c.burning = Math.max(c.burning, 0.25);
  const flagged = !!(fl & 1); if (flagged !== e.flagged) { e.flagged = flagged; refreshTag(e); }
  e.hp = r[12];
  if (c.state === 'active' || c.state === 'getup') c.setCarry(r[13] ? (r[13] >= 20 ? { type: 'log', n: r[13] - 19 } : { type: 'branch', n: r[13] }) : null);
  // recover from missed events
  if (st === 'active' && c.state === 'kd' && c.alive) { c.state = 'active'; c.crouch = 1; c.crouchT = 0; }   // a centaur gets its legs back under it
  if (st === 'active' && c.state === 'ragdoll' && c.alive) c.getUp();
  else if (st === 'dead' && c.alive) c.die(null, null, null);
  else if ((st === 'kd' || st === 'down') && c.state === 'active') { c.knockdown(new V3(0, 1, 0)); if (st === 'down') c.downed = true; }
}
/* clock sync: follow the best (least delayed) arrival over the last 1.5 s, so a server hitch that drops time is
   picked up within a second instead of drifting for many; the playback delay grows with measured jitter */
Net.tq = []; Net.delay = 0.15; Net.delayT = 0.15; Net.ipT = 0;
Net.syncSnap = function (now, target) {
  const q = Net.tq; q.push(now, target); while (q.length > 2 && now - q[0] > 1.5) q.splice(0, 2);
  let win = -1e9, late = 0; for (let i = 1; i < q.length; i += 2) if (q[i] > win) win = q[i];
  for (let i = 1; i < q.length; i += 2) late = Math.max(late, win - q[i]);
  if (Net.offset == null || Math.abs(win - Net.offset) > 1.0) Net.offset = win; else Net.offset += (win - Net.offset) * 0.12;
  Net.delayT = clamp(0.1 + late * 0.85, 0.13, 0.36);
};
function interpolate() {
  const tnow = performance.now() / 1000, fdt = Net.ipT ? Math.min(0.1, tnow - Net.ipT) : 0.016; Net.ipT = tnow;
  Net.delay += (Net.delayT - Net.delay) * Math.min(1, fdt * (Net.delayT > Net.delay ? 4 : 0.5));
  const rt = serverNow() - Net.delay, decay = Math.exp(-fdt * 7);
  for (const e of Net.chars.values()) {
    if (e.id === Net.myId || !e.buf.length) continue;
    const b = e.buf; while (b.length > 2 && b[1].tm <= rt) b.shift();
    let r;
    if (b.length >= 2 && b[0].tm <= rt && b[1].tm > rt) {
      const A = b[0].r, B = b[1].r, t = (rt - b[0].tm) / (b[1].tm - b[0].tm);
      r = B.slice(); r[1] = A[1] + (B[1] - A[1]) * t; r[2] = A[2] + (B[2] - A[2]) * t; r[3] = A[3] + angWrap(B[3] - A[3]) * t; r[16] = (A[16] || 0) + ((B[16] || 0) - (A[16] || 0)) * t; r[19] = (A[19] || 0) + ((B[19] || 0) - (A[19] || 0)) * t; if (A[20] >= 0 && B[20] >= 0) r[20] = A[20] + (B[20] - A[20]) * t; if (A[21] >= 0 && B[21] >= 0) r[21] = A[21] + (B[21] - A[21]) * t;
      if (A[7] === B[7]) r[9] = A[9] + (B[9] - A[9]) * t;
    } else { const L = b[b.length - 1]; r = L.r; const ahead = rt - L.tm; if (ahead > 0 && L.r[6] === 0) { const k = Math.min(ahead, 0.35); r = L.r.slice(); r[1] = L.r[1] + (L.r[4] || 0) * k; r[2] = L.r[2] + (L.r[5] || 0) * k; } }
    // soak up any jump bigger than the thing could have moved this frame and ease it out, so late data never pops
    if (e.tx != null) {
      const jx = r[1] - e.tx, jz = r[2] - e.tz, j = Math.hypot(jx, jz), vmax = (Math.hypot(r[4] || 0, r[5] || 0) * 1.6 + 1.5) * fdt + 0.03;
      if (j > 8) { e.ex = e.ez = 0; } else if (j > vmax) { const k = (j - vmax) / j; e.ex -= jx * k; e.ez -= jz * k; }
    }
    e.tx = r[1]; e.tz = r[2]; e.ex = (e.ex || 0) * decay; e.ez = (e.ez || 0) * decay;
    if (Math.abs(e.ex) > 0.002 || Math.abs(e.ez) > 0.002) { if (r === (b[0] && b[0].r) || r === (b[b.length - 1] && b[b.length - 1].r)) r = r.slice(); r[1] += e.ex; r[2] += e.ez; }
    applyRow(e, r, false);
  }
}

/* ---------- local player: input, prediction, reconciliation ---------- */
Net.localAtk = 0; Net.localY = 0; Net.localVy = 0; Net.sta = SH.STA.max;
function standCandsC(x, z) { const out = []; Col.near(x, z, 2.5, o => { if (o.box || o.standR) out.push(o); }); return out; }
function freeAtC(x, z) {
  if ((x <= SH.DUN.x && !SH.inWorld(x, z, 1)) || SH.waterDepth(x, z) > 0.3 || SH.slopeAt(x, z) > SH.MAX_SLOPE) return null; let ok = true;
  Col.near(x, z, 2, o => { if (o.tree && Math.hypot(o.x - x, o.z - z) < o.r + 0.3) ok = false; if (o.box && !o.high && SH.climbMode(o) !== 'top' && x > o.x0 - 0.3 && x < o.x1 + 0.3 && z > o.z0 - 0.3 && z < o.z1 + 0.3) ok = false; });
  return ok ? SH.supportAt(x, z, GH(x, z) + 2.4, standCandsC(x, z)) : null;
}
function circleObstaclesY(p, r, y) {
  const st = SH.CLIMB.step;
  Col.near(p.x, p.z, 2.5, b => {
    if (b.box) { if ((b.y0 || 0) + b.h <= y + st || (b.y0 || 0) > y + 1.6) return; const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1); const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz; if (d2 >= r * r) return; if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; } else { const l = p.x - b.x0, rr = b.x1 - p.x, f = p.z - b.z0, bk = b.z1 - p.z, m = Math.min(l, rr, f, bk); if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === f) p.z = b.z0 - r; else p.z = b.z1 + r; } return; }
    if (b.h < 0.3 && !b.top) return; const top = b.top !== undefined ? b.top : b.h; if (!b.tree && top <= y + st) return;
    const R = b.r + r; const dx = p.x - b.x, dz = p.z - b.z; const d = Math.hypot(dx, dz); if (d < R && d > 1e-4) { p.x = b.x + dx / d * R; p.z = b.z + dz / d * R; }
  });
}
const legGone = c => c.missing.has('legL') || c.missing.has('legR') || c.missing.has('shinL') || c.missing.has('shinR');
function facingFor(c) { const I = Net.inp || {}; let fx = I.mx || 0, fz = I.mz || 0; const l = Math.hypot(fx, fz); if (l < 0.3) return [Math.sin(c.yaw), Math.cos(c.yaw)]; return [fx / l, fz / l]; }
function tryJump() {
  const c = me(); if (c && c.state === 'active' && Net.you && Net.swim && !Net.climb) { queueAction('jump', 1); return; }   // in the water Space still reaches the server: it climbs a ship's ladder if you are at one
  if (!c || c.state !== 'active' || !Net.you || Net.climb || Net.roll || Net.swim || legGone(c)) return;
  if (Net.deck) { if (Net.deck.lvl !== 0 || Net.sta < 6) return; const e = Net.chars.get(Net.deck.id); Net.shipAir = Net.deck.id; Net.shipAirP = e ? { x: e.c.pos.x, z: e.c.pos.z } : null; Net.shipAirT = performance.now(); Net.noDeckT = performance.now() + 450; Net.deck = null; Net.ground = Net.localY; }   // aboard: a real jump from where you stand; the ship carries you while you are in the air
  if (Net.localY > (Net.ground || 0) + 0.02 || Net.sta < 6) return;
  const [fx, fz] = facingFor(c); queueAction('jump', 1); queueAction('fx', +fx.toFixed(3)); queueAction('fz', +fz.toFixed(3));
  if (!Net.you.carry && Net.sta >= 8 && (c.hasLeftHand() || c.hasRightHand())) {
    const L = SH.findLedge(c.pos.x, c.pos.z, Net.localY, fx, fz, standCandsC(c.pos.x, c.pos.z), freeAtC);
    if (L) { Net.climb = { cl: L, t: 0 }; Net.sta -= 10; c.combat.st = 'idle'; Net.localAtk = 0; SFX.climb(c.pos); return; }
  }
  Net.localVy = SH.STA.jumpVel * (Net.you.carry && Net.you.carry.type === 'log' ? (Net.you.carry.n > 1 ? 0.45 : 0.6) : 1) * (1 + ((Level.p && Level.p.mods && Level.p.mods.jump) || 0)); Net.sta -= SH.STA.jump;
}
function tryRoll() {
  const c = me(); if (!c || c.state !== 'active' || !Net.you || Net.climb || Net.roll || legGone(c) || c.frozen > 0) return;
  if (Net.localY > (Net.ground || 0) + 0.05 || Net.swim || SH.waterDepth(c.pos.x, c.pos.z) > 0.5 || Net.sta < SH.STA.roll || (Net.you.carry && Net.you.carry.type === 'log') || c.combat.st === 'strike') return;
  const I = Net.inp || {}; let dx = I.mx || 0, dz = I.mz || 0; const l = Math.hypot(dx, dz); if (l < 0.2) { dx = Math.sin(c.yaw); dz = Math.cos(c.yaw); } else { dx /= l; dz /= l; }
  Net.roll = { t: 0, dx, dz }; Net.sta -= SH.STA.roll; queueAction('roll', [+dx.toFixed(3), +dz.toFixed(3)]); c.combat.st = 'idle'; Net.localAtk = 0; SFX.roll(c.pos);
}
function slideSteep(c, ox, oz, y) {
  if (!SH.steepAt(ox, oz, c.pos.x, c.pos.z, y)) return;
  if (!SH.steepAt(ox, oz, c.pos.x, oz, y)) { c.pos.z = oz; c.vel.z = 0; } else if (!SH.steepAt(ox, oz, ox, c.pos.z, y)) { c.pos.x = ox; c.vel.x = 0; } else { c.pos.x = ox; c.pos.z = oz; c.vel.x = c.vel.z = 0; }
}
function splashAt(x, z, big) {
  const p = new V3(x, SH.WL + 0.05, z); SFX.noise({ dur: big ? 0.6 : 0.3, f: 1200, f2: 500, q: 0.8, v: big ? 0.35 : 0.15, type: 'lowpass', pos: p, a: 0.02 });
  for (let i = 0; i < (big ? 26 : 10); i++) FXS.spawn(p, rand(-1.2, 1.2), rand(1.5, 3.5), rand(-1.2, 1.2), 0xcfe8f4, rand(0.35, 0.7), 9);
}
function localSpeed(c, mx, mz) {
  const you = Net.you; const crouch = !!(Input.keys.ControlLeft || Input.keys.ControlRight);
  const il = Math.hypot(mx, mz), back = il > 0.1 && (mx * Math.sin(c.faceYaw) + mz * Math.cos(c.faceYaw)) / il < -0.3;
  let sp = (Input.keys.ShiftLeft || Input.keys.ShiftRight) && !crouch && Net.sta > 1 && !back ? 5.8 : crouch ? 1.6 : back ? 2.5 : 3.0;
  if (Net.band > 0) sp = Math.min(sp, 1.3); if (!Net.deck && !(Net.localY > SH.WL + 0.05)) sp *= SH.waterSpeed(c.pos.x, c.pos.z);
  if (c.combat.st === 'block') sp = 1.7; if (c.combat.st === 'strike') sp *= 0.6;
  const cv = you && you.carry; if (cv) sp *= cv.type === 'log' ? (cv.n > 1 ? 0.45 : 0.55) : (cv.n > 6 ? 0.82 : 0.92);
  if (you && you.pull) sp *= SH.WAGON.footMul;
  if (!c.loaded && you && you.equip && (SH.WEAPONS[you.equip.main] || {}).ranged === 'xbow') sp *= 0.5;
  if (c.missing.size) sp *= 0.85; return sp;
}
function predict(dt) {
  const c = me(); if (!c || !Net.you) return;
  const K = Input.keys; let mx = 0, mz = 0;
  if (!G.uiFocus && !G.invOpen) { if (K.KeyW) mz -= 1; if (K.KeyS) mz += 1; if (K.KeyA) mx -= 1; if (K.KeyD) mx += 1; }
  const l = Math.hypot(mx, mz); if (l) { mx /= l; mz /= l; }
  { const cy = G.camYaw || 0, cs = Math.cos(cy), sn = Math.sin(cy); const rx = mx * cs + mz * sn, rz = -mx * sn + mz * cs; mx = rx; mz = rz; }
  /* auto-walk (N): keeps you going the way you were heading until you press N or a movement key again */
  if (Net.auto === 1) { const a = l ? [mx, mz] : [Math.sin(c.faceYaw), Math.cos(c.faceYaw)]; Net.auto = { x: a[0], z: a[1] }; }
  if (Net.auto && (c.state === 'dead' || !Net.you || Net.you.st === 'dead')) Net.auto = null;
  if (Net.auto) { if (!l) Net.auto.rel = true; else if (Net.auto.rel) Net.auto = null; }   // let go of the keys, then touch one again: that stops it
  if (Net.auto) { mx = Net.auto.x; mz = Net.auto.z; }
  if (Net.lockUntil > performance.now() / 1000) { mx = 0; mz = 0; }
  const aim = mouseWorld(); c.aim.copy(aim);
  const yaw = Math.atan2(aim.x - c.pos.x, aim.z - c.pos.z);
  Net.inp = { dv: Net.swim ? Net.dv || 0 : 0, mx, mz, ax: +aim.x.toFixed(2), ay: +aim.y.toFixed(2), az: +aim.z.toFixed(2), aid: Aim.hover ? Aim.hover.id : 0, run: !!(K.ShiftLeft || K.ShiftRight), yaw, fw: G.uiFocus || G.invOpen ? 0 : (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0), steer: Net.ride && !G.uiFocus && !G.invOpen && Math.hypot(aim.x - c.pos.x, aim.z - c.pos.z) > 2.5 ? +yaw.toFixed(3) : undefined, blk: !G.uiFocus && !G.invOpen && Input.rDown && !Build.type, bdir: Input.dir, crouch: !G.uiFocus && !!(K.ControlLeft || K.ControlRight) };
  if (Net.climb && (c.state !== 'active' || Net.you.st !== 'active')) { Net.climb = null; c.climbU = -1; }
  if (SH.CITY_MODE && CarNet.mine) {
    const s = CarNet.drive(dt, K);
    if (s) {
      Net.inp.mx = Net.inp.mz = 0; Net.inp.run = false; Net.inp.th = CarNet.mine.inp.th; Net.inp.st = CarNet.mine.inp.st; Net.inp.hb = CarNet.mine.inp.hb;
      c.pos.set(s.x, 0, s.z); c.vel.set(0, 0, 0); const gy = s.y || 0; Net.localY = gy; Net.localVy = 0; c.airY = 0; c.groundY = gy; Net.ground = gy; Net.swim = false; c.swimming = false; c.climbU = -1; c.rollU = -1; Net.climb = null; Net.roll = null;
      c.yaw = c.faceYaw = s.yaw; c.mountC = CarNet.views.has(CarNet.mine.id) ? CarNet.seatOf(CarNet.mine.id, CarNet.mine.seat) : null; c.seat = CarNet.mine.seat;
      if (Net.inp) Net.inp.yaw = s.yaw;
      Net.sendT += dt; if (Net.sendT >= 1 / 30) { Net.sendT = 0; const m = Object.assign({ t: 'in', seq: ++Net.seq }, Net.inp, Net.queued); Net.queued = {}; send(m); Net.hist.push({ t: performance.now(), seq: Net.seq, x: c.pos.x, z: c.pos.z }); if (Net.hist.length > 120) Net.hist.shift(); }
      return;
    }
  } else if (Net.inp) { Net.inp.th = 0; Net.inp.st = 0; Net.inp.hb = 0; }
  const mountE = Net.mountId ? Net.chars.get(Net.mountId) : null;
  const BT = mountE && SH.BOATS[mountE.look.sp];
  if (BT && Net.ride && c.state === 'active' && Net.you.st === 'active') {   // steering a boat: it only goes where the water is deep enough for its hull
    const v = SH.boatStep(Net.ride, { steer: Net.inp.steer, sail: Net.sail || 0, fw: Net.inp.fw, run: Net.inp.run }, dt, BT), ox = c.pos.x, oz = c.pos.z; c.vel.set(v[0], 0, v[1]); c.pos.x += v[0] * dt; c.pos.z += v[1] * dt;
    if (!SH.boatFits(BT, c.pos.x, c.pos.z, Net.ride.yaw)) { if (SH.boatFits(BT, c.pos.x, oz, Net.ride.yaw)) c.pos.z = oz; else if (SH.boatFits(BT, ox, c.pos.z, Net.ride.yaw)) c.pos.x = ox; else { c.pos.x = ox; c.pos.z = oz; } Net.ride.spd *= -0.25; }
    c.pos.x = clamp(c.pos.x, SH.XMIN + 3, SH.HALF - 3); c.pos.z = clamp(c.pos.z, -SH.HALF + 3, SH.ZMAX - 3); const ny = SH.WL;
    c.faceYaw = yaw; c.yaw += clamp(angWrap(yaw - c.yaw), -8 * dt, 8 * dt); Net.localY = ny; Net.localVy = 0; c.airY = 0; c.groundY = ny; Net.ground = ny; Net.swim = false; c.swimming = false; c.climbU = -1; c.rollU = -1;
    const h = mountE.c; h.pos.copy(c.pos); h.gy = ny; h.yaw = Net.ride.yaw; h.vel.copy(c.vel); c.mountC = h;
  } else if (BT && !Net.ride) {   // a passenger: sit in your seat and look around
    const h = mountE.c, st = BT.seats[Net.seat || 0] || [0, 0], sy = Math.sin(h.rYaw), cy = Math.cos(h.rYaw); c.pos.set(h.pos.x + st[0] * cy + st[1] * sy, 0, h.pos.z - st[0] * sy + st[1] * cy); c.vel.copy(h.vel); const gy = SH.WL;
    Net.localY = gy; Net.localVy = 0; c.airY = 0; c.groundY = gy; Net.ground = gy; Net.swim = false; c.swimming = false; c.climbU = -1; c.rollU = -1; c.faceYaw = yaw; c.yaw += clamp(angWrap(yaw - c.yaw), -8 * dt, 8 * dt); c.mountC = h;
  } else if (mountE && Net.ride && c.state === 'active' && Net.you.st === 'active') {
    Net.ride.cap = Net.you && Net.you.haul ? SH.WAGON.horseMul : 1; const v = SH.rideStep(Net.ride, mx, mz, !!(K.ShiftLeft || K.ShiftRight) && !(Net.you && Net.you.mex), dt), wm = c.pos.y > SH.WL + 0.05 ? 1 : SH.waterSpeed(c.pos.x, c.pos.z); c.vel.set(v[0] * wm, 0, v[1] * wm);
    const ox = c.pos.x, oz = c.pos.z, hy = SH.waterDepth(ox, oz) > SH.SWIM_DEPTH ? SH.swimY('horse') : GH(ox, oz); c.pos.x += c.vel.x * dt; c.pos.z += c.vel.z * dt; slideSteep(c, ox, oz, hy); circleObstaclesY(c.pos, 0.5, hy);
    const ny = SH.waterDepth(c.pos.x, c.pos.z) > SH.SWIM_DEPTH ? SH.swimY('horse') : GH(c.pos.x, c.pos.z);
    c.faceYaw = yaw; c.yaw += clamp(angWrap(yaw - c.yaw), -8 * dt, 8 * dt); Net.localY = ny; Net.localVy = 0; c.airY = 0; c.groundY = ny; Net.ground = ny; Net.swim = false; c.swimming = false; c.climbU = -1; c.rollU = -1;
    const h = mountE.c; h.pos.copy(c.pos); h.gy = ny; h.yaw = Net.ride.yaw; h.vel.copy(c.vel); c.mountC = h;
  } else if (mountE && !Net.ride && mountE.c.horse) {
    // riding on a centaur's back: they steer, we just sit and look around
    const h = mountE.c; c.pos.copy(h.pos); c.vel.copy(h.vel); const gy = h.gyS || 0; Net.localY = gy; Net.localVy = 0; c.airY = 0; c.groundY = gy; Net.ground = gy; Net.swim = false; c.swimming = false; c.climbU = -1; c.rollU = -1;
    c.faceYaw = yaw; c.yaw += clamp(angWrap(yaw - c.yaw), -8 * dt, 8 * dt); c.mountC = h.horse;
  } else if (Net.deck && Net.chars.get(Net.deck.id)) {   // walking a ship's deck: move in the ship's own frame and ride along with it
    const D = Net.deck, h = Net.chars.get(D.id).c, yw = h.yaw, s = Math.sin(yw), co = Math.cos(yw), XT = Structs.shipExtras(D.id), DF = (x, z) => SH.boatDeckFree(h.sp, D.lvl, x, z, 0.3, XT);
    const sp = c.state === 'active' && Net.you.st === 'active' && !(Net.you && Net.you.sleep) ? localSpeed(c, mx, mz) : 0, wx = mx * sp, wz = mz * sp;
    let nx = D.lx + (wx * co - wz * s) * dt, nz = D.lz + (wx * s + wz * co) * dt;
    if (!DF(nx, nz)) { if (DF(nx, D.lz)) nz = D.lz; else if (DF(D.lx, nz)) nx = D.lx; else { nx = D.lx; nz = D.lz; } }
    D.lx = nx; D.lz = nz; SH.deckStairs(h.sp, D); const hp = h.pos; c.pos.set(hp.x + nx * co + nz * s, 0, hp.z - nx * s + nz * co); c.vel.set(wx, 0, wz); if (c.desired) c.desired.set(wx, 0, wz);
    const gy = SH.WL + SH.boatDeckY(h.sp, D.lvl, D.lx, D.lz); Net.localY = gy; Net.localVy = 0; c.airY = 0; c.groundY = gy; Net.ground = gy; Net.swim = false; c.swimming = false; c.climbU = -1; c.rollU = -1; c.mountC = null;
    c.faceYaw = yaw; c.yaw += clamp(angWrap(yaw - c.yaw), -10 * dt, 10 * dt);
  } else if (Net.climb) {
    // climbing: follow the shared climb path
    Net.climb.t += dt; const cl = Net.climb.cl, u = Math.min(1, Net.climb.t / cl.dur), p = SH.climbPath(cl, u);
    c.pos.x = p.x; c.pos.z = p.z; Net.localY = p.y; Net.localVy = 0; c.vel.set(0, 0, 0); c.climbU = u; c.climbData = cl; c.yaw = c.faceYaw = Math.atan2(cl.dx, cl.dz); c.airY = 0; c.groundY = p.y; Net.ground = p.y;
    if (u >= 1) { Net.climb = null; c.climbU = -1; Net.hist = []; }
  } else {
    if (!(r20Climbing(c))) c.climbU = -1;
    const deep = SH.waterDepth(c.pos.x, c.pos.z) > SH.SWIM_DEPTH, swim = deep && c.alive && (Net.swim || Net.localY <= Math.max(GH(c.pos.x, c.pos.z), SH.swimY()) + 0.3) && !(Net.localY > SH.WL + 0.12 && Net.localVy <= 0.01 && SH.supportAt(c.pos.x, c.pos.z, Net.localY + 0.05, standCandsC(c.pos.x, c.pos.z)) > SH.WL + 0.1); let g;
    if (swim) { const top = SH.swimY(), K2 = Input.keys, free = !(G.uiFocus || G.invOpen) && c.state === 'active', dv0 = free ? (K2.Space ? 1 : 0) - (K2.ControlLeft || K2.ControlRight ? 1 : 0) : c.state === 'active' ? 0 : 1, dv = dv0 < 0 && SH.DIVE.noDive[Level.p && Level.p.race] ? 0 : dv0; Net.dive = SH.diveStep(Net.dive || 0, dv, top - (SH.terrainH(c.pos.x, c.pos.z) + 0.3), dt); Net.dv = dv;
      for (const e of Net.chars.values()) { const sp = e.look && e.look.sp, B = SH.BOATS[sp]; if (!B || !e.c || e.c.state === 'dead') continue; const b = e.c, dx = c.pos.x - b.pos.x, dz = c.pos.z - b.pos.z; if (Math.abs(dx) + Math.abs(dz) > 30) continue; const sn = Math.sin(b.yaw), cs = Math.cos(b.yaw), lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; if (Math.abs(lz) > B.len / 2 + 0.3) continue; const px = SH.hullPush(sp, lx, lz, Net.dive);
        if (px !== null) { c.pos.x = b.pos.x + px * cs + lz * sn; c.pos.z = b.pos.z - px * sn + lz * cs; } else if (Net.dive > 0 && Math.abs(lx) < SH.boatHalf(sp, clamp(lz, -B.len / 2 + 0.05, B.len / 2 - 0.05)) + 0.3) Net.dive = Math.max(Net.dive, (B.draft || 0.4) + 0.55); }   // a hull is solid at the surface
      g = top - Net.dive; if (!Net.swim) splashAt(c.pos.x, c.pos.z, true); Net.localY = g; Net.localVy = 0; Net.onGround = false; }
    else { Net.dive = 0; Net.dv = 0;
      if (Net.shipAir) { const be = Net.chars.get(Net.shipAir); if (!be || (performance.now() - Net.shipAirT > 200 && Net.onGround)) Net.shipAir = 0; else { const bp = be.c.pos; if (Net.shipAirP && Math.abs(bp.x - Net.shipAirP.x) + Math.abs(bp.z - Net.shipAirP.z) < 2) { c.pos.x += bp.x - Net.shipAirP.x; c.pos.z += bp.z - Net.shipAirP.z; } Net.shipAirP = { x: bp.x, z: bp.z }; } }
      const scC = standCandsC(c.pos.x, c.pos.z), y0v = Net.localY; g = SH.supportAt(c.pos.x, c.pos.z, Net.localY, scC); if (deep) g = Math.max(g, SH.swimY());
      if (deep) for (const e of Net.chars.values()) { const sp = e.look && e.look.sp; if (!SH.BOATS[sp] || !e.c || e.c.state === 'dead') continue; const b = e.c, dx = c.pos.x - b.pos.x, dz = c.pos.z - b.pos.z; if (Math.abs(dx) + Math.abs(dz) > 12) continue; const sn = Math.sin(b.yaw), cs = Math.cos(b.yaw), top = SH.WL + SH.boatDeckY(sp, 0); if (Net.localY >= top - 0.3 && SH.boatDeckFree(sp, 0, dx * cs - dz * sn, dx * sn + dz * cs, 0.25)) g = Math.max(g, top); }   // a boat's floor holds you up: drop onto it and you are aboard
      if (Net.onGround && Net.localVy <= 0 && Net.localY > g && Net.localY - g < 0.5) Net.localY = g;
      if (Net.localY > g + 0.001 || Net.localVy > 0) { Net.localVy -= SH.STA.grav * dt; Net.localY += Net.localVy * dt; if (Net.localVy > 0) { const cl = SH.ceilingAt(c.pos.x, c.pos.z, y0v, scC); if (Net.localY + SH.HEAD > cl) { Net.localY = Math.max(g, cl - SH.HEAD); Net.localVy = 0; } } if (Net.localY <= g) { if (Net.localVy < -2.5) { c.pOffV.y -= 1.3; SFX.step(c.pos); } if (Net.localVy < -10.5) G.shake = Math.max(G.shake, 0.5); Net.localY = g; Net.localVy = 0; } }
      else { Net.localY = g; Net.localVy = 0; }
      if (c.state !== 'active') { Net.localY = g; Net.localVy = 0; }
      Net.onGround = Net.localY <= g + 0.001;
    }
    Net.swim = swim; c.swimming = swim; Net.ground = g;
    c.groundY = g; c.airY = Math.max(0, Net.localY - g);
    if (c.state === 'active' && Net.you.st === 'active') {
      if (Net.dash && performance.now() / 1000 < Net.dash.until) { c.vel.set(Net.dash.vx, 0, Net.dash.vz); c.rollU = -1; }
      else if (Net.roll) {
        Net.roll.t += dt; const u = Math.min(1, Net.roll.t / SH.ROLL.dur), sp = SH.rollSpeed(u);
        c.vel.set(Net.roll.dx * sp, 0, Net.roll.dz * sp); c.rollU = u; c.yaw = c.faceYaw = Math.atan2(Net.roll.dx, Net.roll.dz);
        if (u >= 1) { Net.roll = null; c.rollU = -1; }
      } else {
        c.rollU = -1;
        const sp = localSpeed(c, mx, mz); c.desired.set(mx * sp, 0, mz * sp); c.faceYaw = yaw;
        const acc = 22 * dt; const ex = c.desired.x - c.vel.x, ez = c.desired.z - c.vel.z, el = Math.hypot(ex, ez);
        if (el > acc) { c.vel.x += ex / el * acc; c.vel.z += ez / el * acc; } else { c.vel.x = c.desired.x; c.vel.z = c.desired.z; }
        const tr = (c.combat.st === 'strike' ? 4 : 11) * dt; c.yaw += clamp(angWrap(c.faceYaw - c.yaw), -tr, tr);
      }
      const ox = c.pos.x, oz = c.pos.z; c.pos.x += c.vel.x * dt; c.pos.z += c.vel.z * dt; slideSteep(c, ox, oz, Net.localY); circleObstaclesY(c.pos, 0.3, Net.localY);
    } else { Net.roll = null; c.rollU = -1; }
  }
  if (Net.localAtk > 0) Net.localAtk -= dt;
  Net.sendT += dt;
  if (Net.sendT >= 1 / 30) {
    Net.sendT = 0; const m = Object.assign({ t: 'in', seq: ++Net.seq }, Net.inp, Net.queued); Net.queued = {};
    send(m); Net.hist.push({ t: performance.now(), seq: Net.seq, dl: Net.deck ? [Net.deck.lx, Net.deck.lz] : null, x: c.pos.x, z: c.pos.z, ry: Net.ride ? Net.ride.yaw : undefined, rs: Net.ride ? Net.ride.spd : 0 }); if (Net.hist.length > 120) Net.hist.shift();
  }
}
function r20Climbing(c) { return c.climbU >= 0 && !Net.climb && c._srvClimbT && performance.now() - c._srvClimbT < 200; }
function queueAction(k, v) { Net.queued[k] = v; }
/* after the ship has been placed for this frame, lay your own position back onto its deck */
function deckPlace() {
  /* other people aboard a ship stand on its deck, not in the world: they are placed in the ship's own frame (smoothed between updates) so they ride with it
     rigidly instead of trailing and leaning as if they were running at the ship's speed */
  const fdt = Math.min(0.1, Net.dkT ? performance.now() / 1000 - Net.dkT : 0.016); Net.dkT = performance.now() / 1000;
  for (const e of Net.chars.values()) { if (e.id === Net.myId || !e.dk || !e.c || e.c.state === 'dead') { if (e.dkS) e.dkS = null; continue; } const be = Net.chars.get(e.dk.id); if (!be || !be.c) continue; const h = be.c, s = Math.sin(h.yaw), co = Math.cos(h.yaw);
    const S0 = e.dkS && e.dkS.id === e.dk.id ? e.dkS : (e.dkS = { id: e.dk.id, lx: e.dk.lx, lz: e.dk.lz }), k = 1 - Math.exp(-fdt * 12), ox = S0.lx, oz = S0.lz; S0.lx += (e.dk.lx - S0.lx) * k; S0.lz += (e.dk.lz - S0.lz) * k;
    const vx = fdt > 0 ? (S0.lx - ox) / fdt : 0, vz = fdt > 0 ? (S0.lz - oz) / fdt : 0; e.c.pos.x = h.pos.x + S0.lx * co + S0.lz * s; e.c.pos.z = h.pos.z - S0.lx * s + S0.lz * co; e.c.vel.set(vx * co + vz * s, 0, -vx * s + vz * co); }
  if (!Net.deck) return; const e = Net.chars.get(Net.deck.id), c = me(); if (!e || !c) return; const h = e.c, s = Math.sin(h.yaw), co = Math.cos(h.yaw); c.pos.set(h.pos.x + Net.deck.lx * co + Net.deck.lz * s, 0, h.pos.z - Net.deck.lx * s + Net.deck.lz * co); }
function reconcile(row, ack) {
  const c = me(); if (!c) return;
  if (CarNet.mine || row[28]) { Net.hist = []; return; }   // in a car: the car's own prediction places you
  if (Net.deck && row[23]) {   // on a deck: correct the place in the ship's frame
    const i = Net.hist.findIndex(h => h.seq === ack); if (i < 0) return; const h = Net.hist[i]; Net.hist.splice(0, i + 1); if (!h.dl) return;
    const ex = row[24] - h.dl[0], ez = row[25] - h.dl[1], err = Math.hypot(ex, ez); if (err > 1.5) { Net.deck.lx = row[24]; Net.deck.lz = row[25]; Net.hist = []; return; }
    const k = err > 0.4 ? 0.5 : 0.2; Net.deck.lx += ex * k; Net.deck.lz += ez * k; for (const q of Net.hist) if (q.dl) { q.dl[0] += ex * k; q.dl[1] += ez * k; } return; }
  if (Net.snapNext) { Net.snapNext = false; c.pos.set(row[1], 0, row[2]); if (row[16] != null) { Net.localY = row[16]; Net.localVy = 0; Net.ground = row[16]; } Net.hist = []; return; }
  if (Net.climb || row[20] >= 0) { Net.hist = []; return; }
  if (c.state !== 'active' || ST_N[row[6]] !== 'active') { Net.hist = []; return; }
  const i = Net.hist.findIndex(h => h.seq === ack); if (i < 0) return;
  const h = Net.hist[i]; const ex = row[1] - h.x, ez = row[2] - h.z; const err = Math.hypot(ex, ez);
  Net.hist.splice(0, i + 1);
  if (err > 2.5) { c.pos.set(row[1], 0, row[2]); Net.hist = []; return; }
  const k = err > 0.6 ? 0.5 : 0.25; c.pos.x += ex * k; c.pos.z += ez * k; for (const q of Net.hist) { q.x += ex * k; q.z += ez * k; }
  if (Net.ride && h.ry !== undefined) { const hr = Net.rowsById && Net.rowsById.get(Net.mountId); if (hr) { const ey = angWrap(hr[3] - h.ry); Net.ride.yaw = angWrap(Net.ride.yaw + ey * k); for (const q of Net.hist) if (q.ry !== undefined) q.ry += ey * k; const hs = Math.hypot(hr[4], hr[5]) * Math.sign(Math.cos(Math.atan2(hr[4], hr[5]) - hr[3]) || 1); Net.ride.spd += (hs - h.rs) * k * 0.5; } }
}

/* ---------- events ---------- */
function segPoint(c, seg) { const d = SEG_DEFS[seg] || SEG_DEFS.torso; const a = c.joints[d[0]], b = c.joints[d[1]]; return new V3().addVectors(a, b).multiplyScalar(0.5); }
function onEvent(e) {
  if (onMagicEvent(e)) return;
  switch (e.k) {
    case 'look': onLook(e); break;
    case 'gone': removeChar(e.id); break;
    case 'hit': {
      const t = Net.chars.get(e.t); if (!t) break; const c = t.c; const p = segPoint(c, SEG_DEFS[e.seg] ? e.seg : 'torso'); const dir = new V3(e.dx, 0.25, e.dz).normalize();
      if (e.m) { sparks(p, 10); SFX.clang(p); } else SFX.hit(p, e.e > 25);
      if (e.e > 2) { Blood.burst(p, dir, Math.min(70, e.e * 1.6) * (e.m ? 0.45 : 1), 2.5); if (e.e > 18) SFX.squish(p); }
      if (c.state === 'active') c.applyImpulse(new V3(e.dx, 0, e.dz), 3 + e.e * 0.05); else if (c.rag) c.rag.impulse(SEG_DEFS[e.seg] || SEG_DEFS.torso, new V3(e.dx * 3, 1, e.dz * 3));
      Nums.hit(e, p); c.pain(e.e); if (e.t === Net.myId) { painFlash(clamp(e.e / 30, 0.25, 1)); G.shake = Math.max(G.shake, 0.18); }
      break;
    }
    case 'block': { const t = Net.chars.get(e.t), a = Net.chars.get(e.a); if (!t) break; const p = t.c.joints.sternum.clone(); if (a) p.lerp(a.c.joints.sternum, 0.4); if (e.kick) SFX.thunk(p); else { SFX.clang(p); sparks(p, 16); } break; }
    case 'sever': { const t = Net.chars.get(e.t); if (t) t.c.sever(e.p, new V3(e.dx, 0, e.dz), null); break; }
    case 'down': { const t = Net.chars.get(e.t); if (!t) break; const c = t.c; if (c.state === 'active' || c.state === 'getup') { if (c.state === 'getup') { c.state = 'active'; c.gu = null; } c.knockdown(new V3(e.dx * e.f, 2, e.dz * e.f)); } if (e.perm) c.downed = true; break; }
    case 'up': { const t = Net.chars.get(e.t); if (t && t.c.state === 'ragdoll') { t.c.downed = false; t.c.getUp(); } break; }
    case 'die': { const t = Net.chars.get(e.t); if (!t) { const L0 = Net.looks.get(e.t); if (L0) L0.st = 'dead'; break; } const c = t.c; if (c.beast) { if (e.dx || e.dz) c.applyImpulse(new V3(e.dx || 0, 0, e.dz || 0), 6); c.die(); beastCry(c); Blood.burst(c.joints.pelvis, new V3(e.dx, 0.5, e.dz), 40, 2); break; } if (c.state === 'getup') { c.state = 'active'; c.gu = null; } c.die(null, new V3(e.dx * e.f, 1.5, e.dz * e.f), 'torso'); break; }
    case 'heal': { const t = Net.chars.get(e.id); if (!t) break; const c = t.c; if (e.from || e.band) { if (!e.band) SFX.heal(c.joints.pelvis); for (let i = 0; i < (e.band ? 10 : 22); i++) FXS.spawn(c.joints.pelvis, rand(-0.6, 0.6), rand(0.6, 2.4), rand(-0.6, 0.6), e.band ? 0xf0e8d0 : 0x80ffb0, rand(0.35, 0.7), -1); const a = e.from && Net.chars.get(e.from); if (a && a !== t) { const A = a.c.joints.haR, B = c.joints.sternum; for (let i = 0; i < 16; i++) { const q = new V3().lerpVectors(A, B, i / 16); FXS.spawn(q, rand(-0.3, 0.3), rand(0.2, 1), rand(-0.3, 0.3), 0x80ffb0, rand(0.25, 0.45), -1); } } break; } c.missing.clear(); c.stumps = []; c.downed = false; c.rebuild(); if (c.state === 'ragdoll') c.getUp(); for (let i = 0; i < 24; i++) FXS.spawn(c.joints.pelvis, rand(-1, 1), rand(0.5, 3), rand(-1, 1), 0x80ffc0, rand(0.4, 0.9)); break; }
    case 'tshot': Lane.shot(e); break;
    case 'bubble': { const t = Net.chars.get(e.id); if (!t) break; if (TalkUI.open && (e.id === TalkUI.id || e.id === Net.myId)) break; Bubbles.add(t, e.text); Voice.speak(t, e.text, { range: 22 }); break; }
    case 'horn': { const v = CarNet.views.get(e.v); if (v && !(CarNet.mine && CarNet.mine.id === e.v)) CityAudio.horn(v.pos, true); break; }
    case 'crash': CityAudio.crash(e, e.s || 0.5, e.body); break;
    case 'sale': { const t = Net.chars.get(e.by || e.id); if (t) CityAudio.coins(t.c.pos); break; }
    case 'pk': { if (typeof CityView !== 'undefined') CityView.hideParked(e.i); break; }
    case 'car': { const t = Net.chars.get(e.id); if (t) { CityAudio.door(t.c.pos); if (!e.v) { t.c.mountC = null; t.c.inCar = 0; } } if (e.id === Net.myId && !e.v) { CarNet.setMine(0); Net.hist = []; } break; }
    case 'tp': { if (e.id === Net.myId) { Net.hist = []; Net.climb = null; Net.roll = null; } break; }
    case 'splash': { splashAt(e.x, e.z, !!e.big); break; }
    case 'cannon': { const p = new V3(e.x, e.y, e.z); for (let i = 0; i < 26; i++) FXS.spawn(p, rand(-1.5, 1.5), rand(0.5, 3), rand(-1.5, 1.5), i < 6 ? 0xffc060 : 0x9a9690, rand(0.5, 1.1), 7); SFX.thud(p, true); SFX.noise({ dur: 0.9, f: 260, f2: 60, q: 0.7, v: 0.6, type: 'lowpass', pos: p, a: 0.005 }); break; }
    case 'spores': { const p = new V3(e.x, GH(e.x, e.z) + 0.8, e.z); for (let i = 0; i < 46; i++) FXS.spawn(p, rand(-1, 1) * e.r * 0.9, rand(0.2, 1.6), rand(-1, 1) * e.r * 0.9, i % 3 ? 0xb8e070 : 0xe0d070, rand(0.8, 1.6), 1.5); SFX.noise({ dur: 0.6, f: 900, f2: 300, q: 0.5, v: 0.18, type: 'lowpass', pos: p, a: 0.05 }); break; }
    case 'gulp': { const t = Net.chars.get(e.id); if (t) { t.c.full = true; setTimeout(() => { t.c.full = false; }, 2600); SFX.thud(t.c.pos, false); } if (e.t === Net.myId) feed('Swallowed by a giant toad!', 'bad'); break; }
    case 'spout': { const p = new V3(e.x, SH.WL + 0.6, e.z); for (let i = 0; i < 40; i++) FXS.spawn(p, rand(-0.6, 0.6), rand(5, 9), rand(-0.6, 0.6), 0xe8f4f8, rand(0.5, 0.9), 8); SFX.noise({ dur: 1.0, f: 700, f2: 300, q: 0.5, v: 0.25, type: 'lowpass', pos: p, a: 0.08 }); break; }
    case 'fgone': case 'fflop': case 'fland': case 'fcast': case 'fnib': case 'fbite': case 'fhook': case 'fmiss': case 'fline': Fish.onEvent(e); break;
    case 'way': Ways.fx(e); break;
    case 'crgone': Critters.onEvent(e); break;
    case 'cheer': Dungeons.cheer(e); break;
    case 'work': { const p = new V3(e.x, GH(e.x, e.z) + 0.9, e.z); if (e.kind !== 2 && SFX.play('metal', p, { v: 0.5, range: 30 })) { } else if (e.kind === 2) SFX.noise({ dur: 0.35, f: 2600, f2: 1800, q: 1.2, v: 0.22, pos: p }); else { SFX.clang(p); for (let i = 0; i < 5; i++) FXS.spawn(p.clone(), rand(-1.5, 1.5), rand(0.5, 2), rand(-1.5, 1.5), 0xffb040, rand(0.15, 0.3)); } break; }
    case 'craftdone': { const p = new V3(e.x, GH(e.x, e.z) + 1, e.z); if (!SFX.play('ui_ok', p, { v: 0.45, jit: 0 })) SFX.tone({ f: 660, f2: 990, dur: 0.25, v: 0.18, type: 'triangle', pos: p }); break; }
    case 'fort': Forts.set(e); break;
    case 'dun': if (e.gone) Dungeons.remove(e.id); else Dungeons.set(e.d); break;
    case 'portal': if (e.gone) Portals.remove(e.id); else Portals.set(e.p); break;
    case 'abil': if (e.id === Net.myId && e.sp) { Net.dash = { vx: e.dx * e.sp, vz: e.dz * e.sp, until: performance.now() / 1000 + e.dur }; if (e.vy) { if (Net.deck) { const be = Net.chars.get(Net.deck.id); Net.shipAir = Net.deck.id; Net.shipAirP = be ? { x: be.c.pos.x, z: be.c.pos.z } : null; Net.shipAirT = performance.now(); Net.noDeckT = performance.now() + 600; Net.deck = null; } Net.localVy = e.vy; Net.localY += 0.05; } } Abil.fx(e); break;
    case 'grab': { const g = Net.chars.get(e.id), t = Net.chars.get(e.t);
      if (e.end) { if (g) g.c.grab = null; if (t) t.c.heldT = 0; if (e.id === Net.myId || e.t === Net.myId) Net.lockUntil = 0; break; }
      if (g) g.c.grab = { kind: e.kind, t0: G.time, dur: e.dur, c: t ? t.c : null }; if (t && e.kind === 'bite') t.c.heldT = G.time + e.dur;
      if (e.id === Net.myId || e.t === Net.myId) Net.lockUntil = performance.now() / 1000 + e.dur + 0.3;
      if (g) { const p = g.c.pos.clone(); p.y = GH(p.x, p.z) + 1.2; if (e.kind === 'bite') { if (!SFX.play('bite', p, { v: 0.5 })) SFX.noise({ dur: 0.3, f: 300, f2: 700, q: 1, v: 0.3, pos: p }); } else SFX.noise({ dur: 0.6, f: 200, f2: 120, q: 0.8, v: 0.25, pos: p, a: 0.2 }); }
      break; }
    case 'lvlup': { const t = Net.chars.get(e.id); if (!t) break; const p = t.c.pos.clone(); p.y = GH(p.x, p.z) + 0.2; for (let i = 0; i < 60; i++) { const a = i / 60 * 6.28; FXS.spawn(p, Math.cos(a) * 2.2, rand(1.5, 4), Math.sin(a) * 2.2, pick([0xf3d998, 0xffe8a0, 0xffffff]), rand(0.8, 1.4), 1.5); } SFX.tone({ f: 523, f2: 1046, dur: 0.6, v: 0.25, type: 'triangle', pos: p }); SFX.tone({ f: 659, f2: 1318, dur: 0.7, v: 0.18, type: 'sine', pos: p, a: 0.08 }); if (e.id === Net.myId) feed(`Level ${e.lvl}! Press K to spend your point and draw a card.`, 'good'); break; }
    case 'zdust': { const p = new V3(e.x, GH(e.x, e.z) + (e.burn ? 1.0 : 0.15), e.z); if (e.burn) { fireBurst(p, 6, 1.2); for (let i = 0; i < 4; i++) FXS.spawn(p, rand(-0.6, 0.6), rand(1, 2.5), rand(-0.6, 0.6), 0x3a3632, rand(0.8, 1.4), -0.5); break; }
      for (let i = 0; i < (e.rise ? 26 : 16); i++) FXS.spawn(p, rand(-1.6, 1.6), rand(0.6, 2.8), rand(-1.6, 1.6), pick([0x4a3a28, 0x5a4a34, 0x2a2622]), rand(0.5, 1.1), 7);
      if (e.rise && SFX.play('zombie', p, { v: 0.5, rate: 0.85 })) { } else if (e.rise) { SFX.noise({ dur: 0.9, f: 220, f2: 90, q: 1.2, v: 0.5, pos: p, a: 0.08 }); SFX.tone({ f: 95, f2: 70, dur: 1.1, v: 0.22, type: 'sawtooth', pos: p, a: 0.2 }); } else SFX.noise({ dur: 0.5, f: 300, f2: 120, q: 1, v: 0.35, pos: p }); break; }
    case 'mount': {
      const t = Net.chars.get(e.id), h = e.h ? Net.chars.get(e.h) : null;
      if (e.id === Net.myId) { if (e.h) { Net.mountId = e.h; Net.seat = e.seat || 0; Net.sail = 0; Net.ride = e.cen ? null : { yaw: e.yaw || 0, spd: 0 }; Net.climb = null; Net.roll = null; Net.hist = []; } else { Net.mountId = 0; Net.seat = 0; Net.ride = null; Net.snapNext = true; } }
      if (t) { t.c.mountC = h ? (h.c.horse || h.c) : null; t.c.seat = e.seat || 0; SFX.noise({ dur: 0.25, f: 500, f2: 250, q: 1, v: 0.15, pos: t.c.pos, bus: 'step' }); }
      if (h && Math.random() < 0.5) beastCry(h.c); break;
    }
    case 'sleep': { if (e.id === Net.myId) Net.snapNext = true; break; }
    case 'acry': { const t = Net.chars.get(e.id); if (t && t.c.beast) beastCry(t.c); break; }
    case 'feed': { const t = Net.chars.get(e.id); if (!t) break; const p = t.c.joints.headTop; SFX.noise({ dur: 0.3, f: 900, f2: 500, q: 2, v: 0.12, pos: p }); for (let i = 0; i < 5; i++) FXS.spawn(p, rand(-0.3, 0.3), rand(0.5, 1.2), rand(-0.3, 0.3), 0xffb0c0, rand(0.4, 0.7), -0.5); break; }
    case 'tamed': { const t = Net.chars.get(e.id); if (!t) break; SFX.heal(t.c.joints.pelvis); beastCry(t.c); for (let i = 0; i < 24; i++) FXS.spawn(t.c.joints.pelvis, rand(-0.8, 0.8), rand(1, 2.5), rand(-0.8, 0.8), 0xffe080, rand(0.4, 0.8), -1); break; }
    case 'wmove': Structs.wmove(e); break;
    case 'door': { const s = Structs.map.get(e.id); if (s && !SFX.play(e.open ? 'door_open' : 'door_close', new V3(s.x, 1, s.z), { v: 0.5 })) SFX.noise({ dur: 0.45, f: 380, f2: e.open ? 260 : 520, q: 6, v: 0.16, pos: new V3(s.x, 1, s.z), a: 0.05 }); break; }
    case 'butcher': { const p = new V3(e.x, GH(e.x, e.z) + 0.2, e.z); SFX.squish(p); Blood.burst(p, new V3(0, 1, 0), 30, 1.5); Decals.pool(e.x, e.z, 0.5); break; }
    case 'climb': { const t = Net.chars.get(e.id); if (!t) break; t.c.climbData = e.cl; if (e.id === Net.myId) { if (Net.climb) Net.climb.cl = e.cl; else { Net.climb = { cl: e.cl, t: 0 }; SFX.climb(t.c.pos); } } else SFX.climb(t.c.pos); break; }
    case 'dodge': { const t = Net.chars.get(e.id); if (!t) break; SFX.dodge(t.c.pos); for (let i = 0; i < 8; i++) FXS.spawn(t.c.joints.pelvis, rand(-1, 1), rand(0, 1), rand(-1, 1), 0xe8e8f0, rand(0.25, 0.45), 4); break; }
    case 'bandage': { const t = Net.chars.get(e.id); if (t) SFX.wrap(t.c.joints.haL); break; }
    case 'flag': { const t = Net.chars.get(e.id); if (t) { t.flagged = !!e.on; refreshTag(t); } break; }
    case 'scream': { const t = Net.chars.get(e.id); if (t) SFX.scream(t.c.joints.neck, t.c.voice, t.c.race); break; }
    case 'chop': { const p = new V3(e.x, 1.0, e.z); SFX.chop(p); for (let i = 0; i < 10; i++) FXS.spawn(p, rand(-2, 2), rand(0.5, 3), rand(-2, 2), pick([0xc8a070, 0x8a6a40, 0xe0c090]), rand(0.3, 0.7), 9); break; }
    case 'mine': { const p = new V3(e.x, GH(e.x, e.z) + 0.6, e.z); SFX.clink(p); sparks(p, e.ore ? 12 : 6); for (let i = 0; i < 8; i++) FXS.spawn(p, rand(-2, 2), rand(0.5, 3), rand(-2, 2), 0xb0aca4, rand(0.3, 0.6), 9); break; }
    case 'bash': { const s = Structs.map.get(e.id); const p = new V3(e.x, GH(e.x, e.z) + 1, e.z); if (e.mx && (e.a === Net.myId || (s && s.owner === Net.name))) Nums.add(new V3(e.x, GH(e.x, e.z) + 2.2, e.z), Math.ceil(e.hp / e.mx * 100) + '%', e.a === Net.myId ? '#ffd860' : '#ff6a5a', false); SFX.thud(p, false); for (let i = 0; i < 8; i++) FXB.spawn(p, rand(-1.2, 1.2), rand(0.2, 1.2), rand(-1.2, 1.2), 0x6a5a40, rand(0.3, 0.6), 1); if (s) { s.shakeT = 0.25; (Structs.shaking = Structs.shaking || new Set()).add(s); } const a = Net.chars.get(e.a); if (a && a.c.attackPose) a.c.attackPose(); break; }
    case 'blood': { if (e.on) { SFX.noise({ dur: 4, f: 120, f2: 60, q: 0.6, v: 0.5, a: 0.8 }); G.shake = Math.max(G.shake, 0.25); } break; }
    case 'ench': { const p = new V3(e.x, GH(e.x, e.z) + 1.0, e.z), col = [0, 0xc8c8c0, 0x7ad07a, 0x6aa8ff, 0xc07aff, 0xffb040][e.t] || 0xffffff; for (let i = 0; i < 26; i++) FXB.spawn(p, rand(-0.9, 0.9), rand(0.6, 2.2), rand(-0.9, 0.9), col, rand(0.5, 1.0), -1.2); if (SFX.noise) SFX.noise({ dur: 0.5, f: 900, f2: 2600, q: 3, v: 0.18, type: 'bandpass', pos: p }); break; }
    case 'thud': { const p = new V3(e.x, GH(e.x, e.z) + 0.5, e.z); SFX.thud(p, !!e.big); if (e.big) { G.shake = Math.max(G.shake, 0.3); for (let i = 0; i < 30; i++) FXB.spawn(p, rand(-2, 2), rand(0, 1), rand(-2, 2), 0x6a5a40, rand(0.5, 1), 1); } else if (e.rock) SFX.clink(p); break; }
    case 'tree': Trees.update(e.tr); break;
    case 'tadd': if (Chunks.has(e.tr.x, e.tr.z)) Trees.add(e.tr); break;
    case 'tgone': Trees.remove(e.id); break;
    case 'rock': if (e.gone) Rocks.remove(e.id); else if (e.r && Chunks.has(e.r.x, e.r.z)) Rocks.add(e.r); break;
    case 'dig': { const p = new V3(e.x, GH(e.x, e.z) + 0.1, e.z); if (!SFX.play('step_dirt', p, { v: 0.5, rate: 0.8 })) SFX.noise({ dur: 0.22, f: 500, f2: 200, q: 0.9, v: 0.3, type: 'lowpass', pos: p }); for (let i = 0; i < 10; i++) FXS.spawn(p, rand(-1, 1), rand(1, 2.5), rand(-1, 1), pick([0x8f6048, 0x7a5038, 0x9a6a50]), rand(0.3, 0.6), 9); break; }
    case 'item': if (Items.map.has(e.i.id) || Chunks.has(e.i.x, e.i.z)) Items.set(e.i); break;
    case 'ring': Tele.ring(e); break;
    case 'tele': Tele.lane(e); break;
    case 'poi': Camps.set(e.p); break;
    case 'bcast': { const t = Net.chars.get(e.id); if (t) SFX.noise({ dur: 0.7, f: 160, f2: 80, q: 1.4, v: 0.4, type: 'lowpass', pos: t.c.pos.clone(), a: 0.1 }); break; }
    case 'igone': Items.remove(e.id); break;
    case 'craft': { const t = Net.chars.get(e.id); if (t) { if (e.id === Net.myId) SFX.pickup(); else SFX.click(t.c.pos); for (let i = 0; i < 10; i++) FXS.spawn(t.c.joints.haR, rand(-1, 1), rand(0, 2), rand(-1, 1), 0xf3d998, 0.4); } break; }
    case 'plant': Plants.set(e.p); break;
    case 'harvest': { const p = new V3(e.x, GH(e.x, e.z) + 0.3, e.z); if (!SFX.play('step_grass', p, { v: 0.45, rate: 1.3 })) SFX.noise({ dur: 0.18, f: 1400, f2: 600, q: 1.2, v: 0.25, pos: p }); for (let i = 0; i < 8; i++) FXS.spawn(p, rand(-1, 1), rand(0.5, 2), rand(-1, 1), e.type === 'berry' ? 0xc0182a : 0x8aa04a, rand(0.3, 0.6), 6); break; }
    case 'struct': Structs.set(e.s); if (e.s.type === 'guard_post') Forts.refresh(); break;
    case 'sgone': Structs.remove(e.id); break;
    case 'built': { const s = Structs.map.get(e.id); const p = s ? new V3(s.x, (s.y || 0) + 0.5, s.z) : null; if (p) { if (!SFX.play('plank', p, { v: 0.6 })) SFX.tone({ f: 300, f2: 600, dur: 0.3, v: 0.25, type: 'triangle', pos: p }); for (let i = 0; i < 24; i++) FXS.spawn(p, rand(-1.5, 1.5), rand(0.5, 2.5), rand(-1.5, 1.5), 0xf3d998, rand(0.4, 0.8), 4); } break; }
    case 'drink': { const t = Net.chars.get(e.id); if (t) { const p = t.c.joints.headTop.clone(); FXB.burst(p, e.big ? 30 : 12, e.big ? 3 : 1.6, e.col, 0.1, 2.5); } break; }
    case 'eat': { const t = Net.chars.get(e.id); if (t && !SFX.play('eat', t.c.joints.headTop, { v: 0.35 })) SFX.noise({ dur: 0.25, f: 700, f2: 300, q: 2, v: 0.25, pos: t.c.joints.headTop }); break; }
    case 'clear': { for (const g of G.gibs) g.dispose(); G.gibs = []; Debris.clear(); Blood.clear(); Decals.clear(); break; }
  }
}

/* ---------- connection ---------- */
function send(o) { if (Net.ws && Net.ws.readyState === 1) { const s = JSON.stringify(o); Net.ws.send(s); if (o.t === 'in' && Net.ws2 && Net.ws2.readyState === 1) Net.ws2.send(s); } }   // inputs go up both connections; the server drops the copy
function connect(url, acct) {
  Net.url = url; UI.status('Connecting to ' + url + '…');
  let ws; try { ws = new WebSocket(url); } catch (err) { UI.status('Bad server address: ' + err.message, true); return; }
  Net.ws = ws;
  ws.onopen = () => { Net.linked = true; send({ t: 'hello', acct, protocol: SH.PROTOCOL }); };
  Net.lastQ = 0; if (Net.ws2) { try { Net.ws2.close(); } catch (e) { } Net.ws2 = null; }
  const onData = (ev, second) => { let m; try { m = JSON.parse(ev.data); } catch (e) { return; } if (second && m.t !== 's') return; if (m.t === 's' && !Net.inWorld) return; if (m.t === 's' && m.q != null) { if (m.q <= Net.lastQ) return; Net.lastQ = m.q; if (second) Lag.s2n = (Lag.s2n || 0) + 1; }
    if (m.t === 'welcome' && m.s2 && !second) { try { const u = new URL(url); u.searchParams.set('s2', m.s2); if (Net.ws2) { try { Net.ws2.close(); } catch (e) { } } const w2 = new WebSocket(u.toString()); Net.ws2 = w2; w2.onmessage = e2 => { if (Net.ws2 === w2) onData(e2, true); }; w2.onerror = () => { }; w2.onclose = () => { if (Net.ws2 === w2) Net.ws2 = null; }; } catch (e) { Net.ws2 = null; } }
    if (m.t === 's') { Lag.sn++; Lag.sb += ev.data.length; if (ev.data.length > Lag.smax) Lag.smax = ev.data.length; } else if (ev.data.length > Lag.big) { Lag.big = ev.data.length; Lag.bigT = m.t; } const t0 = performance.now(); try { onMsg(m); } catch (e) { console.error(e && e.stack ? e.stack : e); Lag.errs = (Lag.errs || 0) + 1; Lag.lastErr = String(e && e.stack ? e.stack : e).split('\n').slice(0, 3).join(' | ').slice(0, 300); } const d = performance.now() - t0; Lag.msg += d; Lag.busy += d; };
  ws.onmessage = ev => onData(ev, false);
  ws.onclose = () => { if (Net.ws2) { try { Net.ws2.close(); } catch (e) { } Net.ws2 = null; } const was = Net.connected || Net.linked; Net.linked = false; $('charsel').classList.add('hidden'); Net.connected = false; UI.disconnected(was ? 'Disconnected from the server.' : 'Could not reach the server at ' + url + '.'); };
  ws.onerror = () => { };
}
function resetWorld() {
  for (const id of [...Net.chars.keys()]) removeChar(id); Net.looks.clear();
  Items.clear(); Shots.clear(); for (const g of G.gibs) g.dispose(); G.gibs = []; Debris.clear(); Blood.clear(); Decals.clear(); Net.hist = []; Net.offset = null; Net.mountId = 0; Net.ride = null;
}
/* which 50 m chunks of trees, rocks, plants and items the server has sent us */
const Chunks = {
  size: 50, set: new Set(), q: [], qi: 0, pend: new Map(),
  /* something removed (chopped, mined, picked) before its queued add ran must not pop back in */
  kill(kind, id) { const e = this.pend.get(kind + ':' + id); if (e) { e[0] = -1; this.pend.delete(kind + ':' + id); } },
  key(x, z) { return Math.floor(x / this.size) + ',' + Math.floor(z / this.size); },
  has(x, z) { return this.set.has(this.key(x, z)); },
  reset(size) { this.size = size; this.set.clear(); this.q.length = 0; this.qi = 0; this.pend.clear(); },
  onMsg(m) {
    if (m.drop && m.drop.length) {
      // one pass over everything for all dropped chunks together, not one pass per chunk
      const dk = new Set(m.drop); for (const k of dk) this.set.delete(k);
      const S = this.size, dn = new Set([...dk].map(k => { const [i, j] = k.split(',').map(Number); return (i + 512) * 1024 + j + 512; })), gone = (x, z) => dn.has((Math.floor(x / S) + 512) * 1024 + Math.floor(z / S) + 512);
      const rm = []; for (const t of Trees.map.values()) if (gone(t.x, t.z)) rm.push(t.id); for (const id of rm) Trees.remove(id); rm.length = 0;
      for (const r of Rocks.map.values()) if (gone(r.x, r.z)) rm.push(r.id); for (const id of rm) Rocks.remove(id); rm.length = 0;
      for (const p of Plants.map.values()) if (gone(p.x, p.z)) rm.push(p.id); for (const id of rm) Plants.remove(id); rm.length = 0;
      for (const it of Items.map.values()) { const o = it.obj.position; if (gone(o.x, o.z)) rm.push(it.id); } for (const id of rm) Items.remove(id);
      // anything still waiting to be built in a dropped chunk is skipped
      for (let n = this.qi; n < this.q.length; n++) { const e = this.q[n]; if (e && e[0] >= 0 && gone(e[3], e[4])) { this.pend.delete(e[0] + ':' + e[2]); this.q[n] = null; } }
    }
    for (const k of m.add || []) this.set.add(k);
    // queue the contents and build them a few milliseconds a frame so running into new ground never hitches
    const Q = (k, d) => { const e = k === 2 ? [k, d, d[0], d[2], d[3]] : [k, d, d.id, d.x, d.z]; this.q.push(e); this.pend.set(k + ':' + e[2], e); };
    for (const t of m.trees || []) Q(0, t); for (const r of m.rocks || []) Q(1, r); for (const p of m.plants || []) Q(2, p);
    for (const it of m.items || []) { if (it.type === 'bag' || Items.map.has(it.id)) Items.set(it); else { const e = [3, it, it.id, it.x, it.z]; this.q.push(e); this.pend.set('3:' + it.id, e); } }   // loose things on the ground are built a few a frame like the trees, so a new stretch of country does not stall the game
  },
  pump(ms) {
    if (this.qi >= this.q.length) return; const t0 = performance.now();
    while (this.qi < this.q.length) {
      const e = this.q[this.qi++]; if (!e || e[0] < 0) continue; const d = e[1]; this.pend.delete(e[0] + ':' + e[2]);
      if (e[0] === 0) { if (!Trees.map.has(e[2])) Trees.add(d); } else if (e[0] === 1) Rocks.add(d); else if (e[0] === 3) Items.set(d); else Plants.add(d);
      if ((this.qi & 7) === 0 && performance.now() - t0 > ms) break;
    }
    if (this.qi >= this.q.length) { this.q.length = 0; this.qi = 0; } else if (this.qi > 4096) { this.q = this.q.slice(this.qi); this.qi = 0; }
  }
};
function onMsg(m) {
  switch (m.t) {
    case 'chunk': Chunks.onMsg(m); break;
    case 'req': Social.request(m); break;
    case 'party': Social.onParty(m); break;
    case 'guild': Guild.open(m); break;
    case 'prog': Level.onProg(m); break;
    case 'duel': Social.onDuel(m); break;
    case 'trade': Social.onTrade(m); break;
    case 'welcome':
      if (typeof Preload !== 'undefined') setTimeout(() => Preload.start(), 0);
      Net.inWorld = true;   // updates are let in only from here: one that raced ahead of this message on the second connection would be wiped by the reset below (its copy on this connection follows)
      World.build(); if (SH.CITY_MODE) CarNet.reset(); if (m.seed != null) World.setTerrain(m.seed); resetWorld(); Net.connected = true; Net.serverV = m.v; Net.serverName = m.name; Net.time = m.time; Net.dayLen = m.dayLen; Net.timeAt = performance.now() / 1000; Weather.set(m.wx);
      Chunks.reset(m.chunk || 50); Forts.load(m.forts || []); Dungeons.load(m.dungeons); Portals.load(m.portals); Trees.load(m.trees); Rocks.load(m.rocks); for (const it of m.items) Items.set(it); Plants.load(m.plants || []); Structs.load(m.structs || []); Camps.load(m.pois || []);
      for (const L of m.chars) onLook(L);
      Net.name = m.me; Net.you = null; Net.myId = 0; $('charsel').classList.add('hidden'); UI.hideDeath(); UI.connected(); break;
    case 'you': {
      const first = !Net.you || Net.myId !== m.id; Net.you = m; Net.youAt = performance.now() / 1000; Net.admin = m.admin; Abil.onYou(m); Net.rl = m.rl ? { left: m.rl[0], total: m.rl[1], at: performance.now() / 1000 } : null;
      if (first) { Net.myId = m.id; const e = Net.chars.get(m.id) || wakeChar(m.id); if (e) { G.player = e.c; e.c.isPlayer = true; if (e.c.ring) { e.c.scene.remove(e.c.ring); } addRing(e.c, 0xf3d998); refreshTag(e); } }
      UI.refresh(); if (typeof Level !== 'undefined' && Level.open && Level.p) Level.render(); if (!m.dead) UI.hideDeath(); break;
    }
    case 's': {
      const now = performance.now() / 1000; const target = m.tm - now; Net.syncSnap(now, target); if (Net.lastSnapAt) Lag.snapGap((now - Net.lastSnapAt) * 1000, m.wt != null && Net.lastSnapWt != null ? (m.wt - Net.lastSnapWt + 100000000) % 100000000 : (m.tm - Net.lastSnapTm) * 1000); Net.lastSnapAt = now; Net.lastSnapTm = m.tm; Net.lastSnapWt = m.wt;
      if (m.ack && m.ack !== Net.ackSeen) { Net.ackSeen = m.ack; const h0 = Net.hist.find(q => q.seq === m.ack); if (h0 && h0.t) { const rt = performance.now() - h0.t; Lag.rtN = (Lag.rtN || 0) + 1; Lag.rtSum = (Lag.rtSum || 0) + rt; if (rt > (Lag.rtMax || 0)) Lag.rtMax = rt; if (rt > 400) Lag.rtBad = (Lag.rtBad || 0) + 1; } }
      Net.lastSnap = now; if (m.sta != null) { Net.sta = m.sta; if (Net.you) Net.you.sta = m.sta; } if (m.mana != null) Net.mana = m.mana; Net.band = m.band || 0;
      if (SH.CITY_MODE) CarNet.snap(m);
      if (m.ev) { for (const e of m.ev) { G.evPos = evPos(e); onEvent(e); } G.evPos = null; }
      Net.rowsById = new Map(); for (const r of m.c) Net.rowsById.set(r[0], r);
      let built = 0; for (const r of m.c) { let e = Net.chars.get(r[0]); if (!e && (built < 3 || r[0] === Net.myId) && Net.looks.has(r[0])) { e = wakeChar(r[0]); built++; } if (!e) continue; e.seen = now; if (r[0] === Net.myId) { applyRow(e, r, true); reconcile(r, m.ack); } else { const lb = e.buf[e.buf.length - 1]; if (lb && m.tm - lb.tm > 0.6) e.buf.length = 0; e.buf.push({ tm: m.tm, r }); if (e.buf.length > 30) e.buf.shift(); } }
      /* someone who was close by and is suddenly missing from the server's updates has stepped through a portal or been moved away: take them off the screen
         at once instead of leaving them standing where they were last seen (they come back the moment updates for them resume) */
      { const mr = Net.rowsById.get(Net.myId); if (mr) { const mx = Net.chars.get(Net.myId); const px = mx ? mx.c.pos.x : 0, pz = mx ? mx.c.pos.z : 0;
        for (const e of Net.chars.values()) { if (Net.rowsById.has(e.id)) { e.miss = 0; continue; } if (e.id === Net.myId || e.id === Net.mountId || (Net.deck && Net.deck.id === e.id)) continue; const c = e.c; if (Math.abs(c.pos.x - px) > 60 || Math.abs(c.pos.z - pz) > 60) { e.miss = 0; continue; }
          if ((e.miss = (e.miss || 0) + 1) < 8) continue; e.look.x = c.pos.x; e.look.z = c.pos.z; Net.looks.set(e.id, e.look); c.dispose(); Net.chars.delete(e.id); } } }
      if (m.i) for (const r of m.i) Items.moveRow(r);
      Fish.sync(m.f); Fish.syncLines(m.ln); Critters.sync(m.cr);
      break;
    }
    case 'msg': feed(m.text, m.cls === 'bad' ? '' : m.cls); break;
    case 'money': Money.set(m); break;
    case 'atmMsg': $('atmMsg').textContent = m.text; break;
    case 'shift': Work.set(m); break;
    case 'shiftT': Work.tick(m); break;
    case 'talk': TalkUI.start(m); break;
    case 'talkLine': TalkUI.line(m); break;
    case 'talkEnd': TalkUI.end(m.text); break;
    case 'talkWait': feed('They are still answering.', 'info'); break;
    case 'chat': UI.chatLine(m.from, m.text, m.flagged); break;
    case 'con': UI.conLines(m.lines); break;
    case 'plist': UI.dbgPlayers(m); break;
    case 'dead': UI.showDeath(m.by); if (m.wait) Lane.died(m.wait); break;
    case 'moba': Lane.set(m); break;
    case 'lane': Lane.onLane(m); break;
    case 'pet': Pets.on(m); break;
    case 'pets': Pets.hud(m.L); break;
    case 'alch': Alch.on(m); break;
    case 'ping': Pings.add(m); break;
    case 'shop': Shop.open(m); break;
    case 'bedopts': { const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), P = $('bedPanel'); P.innerHTML = `<h3>ASSIGN BED <span style="cursor:pointer" id="bedCl">✕</span></h3><div style="font-size:11px;color:var(--dim);margin:2px 0 6px">Now: ${esc(m.cur || 'nobody')}</div>` + m.opts.map((o, i) => `<button class="bopt" data-i="${i}">${esc(o.lbl)}</button>`).join(''); P.classList.remove('hidden');
      P.querySelectorAll('.bopt').forEach(b => b.onclick = () => { const o = m.opts[+b.dataset.i]; send({ t: 'bed', id: m.id, op: 'set', k: o.k, n: o.n }); P.classList.add('hidden'); }); $('bedCl').onclick = () => P.classList.add('hidden'); break; }
    case 'chars': Net.inWorld = false; CharSel.show(m); break;
    case 'kick': UI.disconnected(m.reason); break;
    case 'ways': Ways.open(m); break;
    case 'mine': Social.mine = m.list || []; if (typeof Social.drawMap === 'function' && !$('mapPanel')?.classList.contains('hidden')) try { Social.drawMap(); } catch (e) { } break;
    case 'time': Net.time = m.time; Net.dayLen = m.dayLen; Net.timeAt = performance.now() / 1000; Weather.set(m.wx); break;
    case 'world': Trees.load(m.trees); Rocks.load(m.rocks); if (m.plants) Plants.load(m.plants); for (const s of Structs.map.values()) if (s.col) { Col.remove(s.col); Col.add(s.col); } break;
  }
}

/* ---------- day / night ---------- */
const DAY = { sky: new THREE.Color(0x93a7b2), dusk: new THREE.Color(0x7a5848), night: new THREE.Color(0x0b111c), sunW: new THREE.Color(0xffe8cb), sunO: new THREE.Color(0xffa060), moon: new THREE.Color(0x8aa0d0), tmp: new THREE.Color() };
function timeOfDay() { return (Net.time + (performance.now() / 1000 - Net.timeAt) * 24 / Net.dayLen) % 24; }
/* the moon on the water: a pale glade of glittering streaks where the moonlight reflects toward the camera (the water's own highlight is softened at night) */
const MoonGlint = {
  mesh: null, frames: [], t: 0, f: 0,
  frame(seed) { const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d'); let r = seed;
    const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    const core = g.createRadialGradient(64, 128, 2, 64, 128, 60); core.addColorStop(0, 'rgba(235,240,255,0.55)'); core.addColorStop(1, 'rgba(235,240,255,0)'); g.save(); g.translate(64, 128); g.scale(0.55, 2.0); g.translate(-64, -128); g.fillStyle = core; g.fillRect(0, 0, 128, 256); g.restore();
    for (let i = 0; i < 70; i++) { const v = (rnd() + rnd() + rnd()) / 3, y = v * 256, fall = Math.exp(-Math.pow((y - 128) / 70, 2)), w = (6 + rnd() * 26) * (0.4 + fall), x = 64 + (rnd() - 0.5) * 60 * (0.3 + fall) - w / 2;
      g.fillStyle = `rgba(240,244,255,${(0.25 + rnd() * 0.6) * fall})`; g.fillRect(x, y, w, 1 + rnd() * 1.6); }
    const t = new THREE.CanvasTexture(c); return t; },
  update(dt) { if (this.mesh) this.mesh.visible = false; return;   // (retired: the moon now shows as a silver edge on every wave, drawn by the sea itself)
    const night = G.night || 0, me0 = me(); if (!this.mesh) { if (night < 0.05) return; for (let i = 0; i < 4; i++) this.frames.push(this.frame(1234 + i * 977));
      this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.frames[0], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); this.mesh.renderOrder = 3; scene.add(this.mesh); }
    const indoors = me0 && me0.pos.x > SH.DUN.x && !Lane.in(me0.pos), on = night > 0.05 && !indoors; this.mesh.visible = on; if (!on) return;
    // the spot on the water where the moon's light bounces up into the camera
    const L = _mg.copy(sun.position).sub(sun.target.position).normalize(); if (L.y <= 0.05) { this.mesh.visible = false; return; }
    const C = camera.position;
    const vx = -L.x, vz = -L.z, k = (C.y - SH.WL) / L.y, X = C.x - vx * k, Z = C.z - vz * k;   // camera minus the mirrored light direction, down to the water
    const hx = C.x - X, hz = C.z - Z, hl = Math.hypot(hx, hz) || 1; this.mesh.position.set(X + hx / hl * 2.5, SH.WL + 0.02, Z + hz / hl * 2.5); this.mesh.rotation.y = Math.atan2(hx, hz); this.mesh.scale.set(2.6, 1, 9);
    this.t += dt; if (this.t > 0.22) { this.t = 0; this.f = (this.f + 1) % this.frames.length; this.mesh.material.map = this.frames[this.f]; }
    this.mesh.material.opacity = 0.16 * clamp((night - 0.05) * 2, 0, 1);   // a faint sheen: the bright streaks drew the eye too much
  }
};
const _mg = new V3();
function applyDayNight() {
  const inLane = typeof Lane !== 'undefined' && Lane.in(me() && me().pos), h = inLane ? 14.6 : timeOfDay(); const a = (h - 6) / 12 * Math.PI; const el = Math.sin(a);   // it is always midday in the lane
  const day = clamp(el * 3 + 0.3, 0, 1); G.night = 1 - day;
  const duskAmt = clamp(1 - Math.abs(el) * 4, 0, 1);
  const c = DAY.tmp.copy(DAY.night).lerp(DAY.sky, day); c.lerp(DAY.dusk, duskAmt * 0.55 * (day > 0 ? 1 : 0.5));
  scene.background = scene.background || new THREE.Color(); scene.background.copy(c); scene.fog.color.copy(c);
  const T = G.camTarget;
  if (el > -0.05) { sun.color.copy(DAY.sunO).lerp(DAY.sunW, clamp(el * 2.5, 0, 1)); sun.intensity = clamp(el * 2.2, 0.05, 1.1) * 0.8; sun.position.set(T.x + Math.cos(a) * 14, T.y + Math.max(2, el * 20), T.z + 6); }
  else { sun.color.copy(DAY.moon); sun.intensity = 0.24; sun.position.set(T.x - 8, T.y + 16, T.z - 4); }
  if (World.water) World.water.material.roughness = 0.15 + 0.5 * clamp((1 - day) * 1.5, 0, 1);   // no sun-like glare disc at night: the moon glade does the shining
  sun.target.position.set(T.x, T.y, T.z);
  hemi.intensity = (0.15 + 0.6 * day) * 1.35; hemi.color.setHex(day > 0.3 ? 0xdfe8ff : 0x6a7aa8); hemi.groundColor.setHex(day > 0.3 ? 0x4a4436 : 0x151520);   // a soft, sky-lit day: less hard sun, more light in the shade
  if (inLane) { scene.background.setHex(0x07060d); scene.fog.color.setHex(0x07060d); hemi.color.setHex(0xd8dcff); hemi.groundColor.setHex(0x40345a); sun.color.setHex(0xfff0d8); }
  { const c = me(); if (c && c.pos.x > SH.DUN.x && !inLane) { const dk = Dungeons.twistAt && Dungeons.twistAt(c.pos.x) === 'dark'; scene.background.setHex(0x050405); scene.fog.color.setHex(0x050405); sun.intensity = dk ? 0.02 : 0.12; sun.color.setHex(0x8a90b0); hemi.intensity = dk ? 0.05 : 0.22; hemi.color.setHex(0x6a6a80); hemi.groundColor.setHex(0x1a1410); G.night = 1; } }
  if (Net.you && Net.you.bm && G.night > 0.2) { const k = Math.min(1, (G.night - 0.2) * 1.6); scene.background.lerp(DAY.tmp.setHex(0x3a0a08), k * 0.75); scene.fog.color.copy(scene.background); sun.color.lerp(DAY.tmp.setHex(0xff3a28), k); sun.intensity = Math.max(sun.intensity, 0.32 * k); hemi.color.lerp(DAY.tmp.setHex(0x8a2a22), k * 0.7); }
  Weather.light();
  GFX.uRim.value = 0.36 * clamp(hemi.intensity, 0.06, 1);   // the edge light is sky light: it fades with the day
  if (Net.you && Net.you.fxs && Net.you.fxs.some(f => f[2] === 'nv')) { const dk = hemi.intensity < 0.6; hemi.intensity = Math.max(hemi.intensity, 0.85); if (dk) { hemi.color.setHex(0xa8d8b8); hemi.groundColor.setHex(0x2a3a30); } }
  return h;
}
