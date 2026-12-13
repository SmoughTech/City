/* ================= PLANTS, STRUCTURES, LIGHTS, PLACEMENT (client) ================= */
const Plants = {
  map: new Map(), parts: {}, inst: {}, counts: {}, CAP: 3000,
  init() {
    const ico = r => new THREE.IcosahedronGeometry(r, 0);
    const P = (geo, color, x, y, z, sx, sy, sz, ripeOnly, rz) => { const g = geo.clone(); if (rz) g.rotateZ(rz); g.scale(sx || 1, sy || 1, sz || 1); g.translate(x, y, z); return { geo: g, mat: mat(color, { rough: 0.9 }), ripe: !!ripeOnly }; };
    const blade = new THREE.ConeGeometry(0.035, 1, 3);
    this.parts = {
      berry: GX.bushParts().concat([[0.3, 0.45, 0.25], [-0.25, 0.5, 0.2], [0.1, 0.62, -0.25], [-0.3, 0.35, -0.2], [0.38, 0.3, -0.1], [0, 0.55, 0.38]].map(([x, y, z]) => P(new THREE.IcosahedronGeometry(0.07, 0), 0xd01c2e, x, y, z, 1, 1, 1, true))),
      fiber: [P(blade, 0x7a7a3a, 0, 0.08, 0, 1.2, 0.16, 1.2)].concat([[0, 0, 0, 0], [0.08, 0, 0.05, 0.2], [-0.07, 0, 0.04, -0.25], [0.02, 0, -0.08, 0.15], [-0.05, 0, -0.05, -0.1]].map(([x, , z, rz]) => P(blade, 0xa0a050, x, 0.5, z, 1, 1, 1, true, rz))),
      mushroom: [P(new THREE.CylinderGeometry(0.03, 0.035, 0.12, 6), 0xe8dcc0, 0, 0.06, 0, 1, 1, 1, true), P(new THREE.SphereGeometry(0.08, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xa8402a, 0, 0.11, 0, 1, 0.9, 1, true)],
      carrot: [P(new THREE.CylinderGeometry(0.08, 0.1, 0.04, 6), 0x5a4630, 0, 0.02, 0)].concat([-0.35, 0, 0.35].map(a => P(blade, 0x4a8a2a, Math.sin(a) * 0.06, 0.16, 0, 0.6, 0.3, 0.6, true, a))),
      moonbloom: [P(blade, 0x3a7a5a, 0, 0.2, 0, 0.7, 0.4, 0.7), { geo: (() => { const g = new THREE.SphereGeometry(0.09, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(1.2, 0.6, 1.2); g.translate(0, 0.4, 0); return g; })(), mat: mat(0xe0d4ff, { emissive: 0x6a4ac0 }), ripe: true }],
      glowcap: [[0, 0], [0.09, 0.05], [-0.07, 0.06]].flatMap(([x, z], i) => [P(new THREE.CylinderGeometry(0.02, 0.025, 0.1 + i * 0.03, 5), 0xd8e0e0, x, 0.05 + i * 0.015, z), { geo: (() => { const g = new THREE.SphereGeometry(0.06 - i * 0.008, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2); g.translate(x, 0.1 + i * 0.03, z); return g; })(), mat: mat(0x6af0e0, { emissive: 0x20a8b0 }), ripe: true }]),
      onion: [P(new THREE.CylinderGeometry(0.08, 0.1, 0.04, 6), 0x5a4630, 0, 0.02, 0)].concat([-0.15, 0.15].map(a => P(blade, 0x3a6a3a, Math.sin(a) * 0.04, 0.22, 0, 0.5, 0.42, 0.5, true, a)))
    };
    for (const t in this.parts) { this.counts[t] = 0; this.inst[t] = this.parts[t].map(pp => { const m = new THREE.InstancedMesh(pp.geo, pp.mat, this.CAP); m.count = 0; m.castShadow = t === 'berry' && !pp.ripe; m.receiveShadow = true; m.frustumCulled = false; if (pp.mat.userData.depth) m.customDepthMaterial = pp.mat.userData.depth; scene.add(m); return m; }); }
  },
  free: {},
  load(list) {
    this.map.clear(); for (const t in this.counts) { this.counts[t] = 0; this.free[t] = []; for (const m of this.inst[t]) m.count = 0; } this.dirty = true;
    for (const r of list) this.add(r);
  },
  add(r) {
    const [id, type, x, z, ripe] = r; if (!this.parts[type] || this.map.has(id)) return;
    const k = 0.8 + ((id * 7919) % 100) / 250; const q = new THREE.Quaternion().setFromAxisAngle(UP, (id * 2.399) % 6.28);
    this.map.set(id, { id, type, x, z, ripe: !!ripe, M: new THREE.Matrix4().compose(new V3(x, GH(x, z) - 0.02, z), q, new V3(k, k, k)) }); this.dirty = true;
  },
  remove(id) { Chunks.kill(2, id); if (this.map.delete(id)) this.dirty = true; },
  set(r) { const p = this.map.get(r[0]); if (!p) return; const rp = !!r[4]; if (p.ripe !== rp) { p.ripe = rp; this.dirty = true; } },
  /* only plants near you are drawn; ripe-only parts (berries) only on ripe plants */
  packT: 0, px: 1e9, pz: 1e9,
  pack(px, pz, dt) {
    this.packT -= dt; if (!this.dirty && this.packT > 0 && Math.abs(px - this.px) + Math.abs(pz - this.pz) < 5) return; this.packT = 0.5; this.dirty = false; this.px = px; this.pz = pz;
    const by = {}; for (const t in this.parts) by[t] = []; for (const p of this.map.values()) if (by[p.type]) by[p.type].push(p);
    for (const t in this.parts) { const parts = this.parts[t], inst = this.inst[t]; for (let i = 0; i < parts.length; i++) packNear(by[t], [inst[i]], this.CAP, px, pz, parts[i].ripe ? (p => p.ripe) : null); }
  },
  nearest(x, z, rad) { let best = null, bd = rad; for (const p of this.map.values()) { if (!p.ripe) continue; const d = Math.abs(p.x - x) + Math.abs(p.z - z); if (d > rad * 1.5) continue; const dd = Math.hypot(p.x - x, p.z - z); if (dd < bd) { bd = dd; best = p; } } return best; }
};

/* ---------- structures ---------- */
/* log building pieces. frac (0..1) shows real logs/planks stacked on an unfinished site */
/* crops in a plot: all the leaves merged into one mesh per growth stage */
const _cropMats = {}; const cropMat = c => _cropMats[c] || (_cropMats[c] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
function cropGeo(crop, st) {
  const key = 'crop:' + crop + ':' + st; if (GEOS[key]) return GEOS[key]; const k = 0.35 + 0.65 * Math.min(1, st / 4), parts = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const x = -0.42 + i * 0.28, z = -0.36 + j * 0.36;
    if (crop === 'wheat') { const n = st === 0 ? 1 : 3; for (let q = 0; q < n; q++) { const sx = x + (q - 1) * 0.05, zz = z + (q % 2) * 0.04; parts.push([cyl(0.008, 0.01, 0.75, 4), sx, 0.06 + 0.375 * k, zz, 0, (q - 1) * 0.12, k]); if (st >= 2) parts.push([cyl(0.022, 0.012, 0.12, 5), sx + (q - 1) * 0.045 * k, 0.1 + 0.75 * k, zz, 0, 0, k]); } }
    else { for (let q = 0; q < (crop === 'onion' ? 3 : 4); q++) { const a = q * 1.9 + i; parts.push([cone(crop === 'onion' ? 0.012 : 0.03, 0.3, crop === 'onion' ? 4 : 3), x + Math.cos(a) * 0.03, 0.06 + 0.15 * k, z + Math.sin(a) * 0.03, Math.sin(a) * 0.35, Math.cos(a) * 0.35, k]); }
      if (st >= 2) parts.push([sph(crop === 'onion' ? 0.04 : 0.028, 6), x, 0.05, z, 0, 0, 0.7, true]); }
  }
  const merge = list => {
    let n = 0; for (const p of list) { const g = p[0]; n += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new V3(), nm = new THREE.Matrix3();
    for (const [g, x, y, z, rx, rz, sy] of list) {
      e.set(rx, 0, rz); q.setFromEuler(e); m4.compose(new V3(x, y, z), q, new V3(1, sy, 1)); nm.getNormalMatrix(m4);
      const P = g.attributes.position, N = g.attributes.normal, I = g.index, cnt = I ? I.count : P.count;
      for (let t = 0; t < cnt; t++) { const idx = I ? I.getX(t) : t; v.fromBufferAttribute(P, idx).applyMatrix4(m4); pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z; v.fromBufferAttribute(N, idx).applyMatrix3(nm).normalize(); nor[o * 3] = v.x; nor[o * 3 + 1] = v.y; nor[o * 3 + 2] = v.z; o++; }
    }
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); bg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return bg;
  };
  let out; const real = parts.length && parts[0][0].attributes && parts[0][0].attributes.position && parts[0][0].attributes.normal;
  if (real) { const L = parts.filter(p => !p[7]), T = parts.filter(p => p[7]); out = { leaf: merge(L), top: T.length ? merge(T) : null }; } else out = { parts };
  return (GEOS[key] = out);
}
let _brickTex = null;
function brickTexture() {
  if (_brickTex) return _brickTex; const c = document.createElement('canvas'); c.width = 256; c.height = 174; const x = c.getContext('2d');
  x.fillStyle = '#b8ad98'; x.fillRect(0, 0, 256, 174); const bw = 256, bh = 87;
  for (let row = 0; row < 2; row++) for (let k = -1; k < 2; k++) { const off = row ? bw / 2 : 0, x0 = k * bw + off + 5, y0 = row * bh + 5; const r = 150 + Math.random() * 30 | 0, gg = 70 + Math.random() * 20 | 0, b = 48 + Math.random() * 14 | 0; x.fillStyle = `rgb(${r},${gg},${b})`; x.fillRect(x0, y0, bw - 10, bh - 10);
    for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '60,30,20' : '220,160,120'},${Math.random() * 0.15})`; x.fillRect(x0 + Math.random() * (bw - 14), y0 + Math.random() * (bh - 14), 3 + Math.random() * 8, 2 + Math.random() * 5); } }
  _brickTex = new THREE.CanvasTexture(c); _brickTex.wrapS = _brickTex.wrapT = THREE.RepeatWrapping; return _brickTex;
}
/* a box whose brick texture keeps real-world scale: one brick is 0.5 m x 0.17 m */
function brickBoxGeo(w, h, d) {
  const k = 'bb' + [w, h, d].map(v => v.toFixed(3)); if (GEOS[k]) return GEOS[k]; const g = new THREE.BoxGeometry(w, h, d); const uv = g.attributes && g.attributes.uv;
  if (uv) { const span = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * span[f][0] / 0.5, uv.getY(i) * span[f][1] / 0.34); } uv.needsUpdate = true; }
  return (GEOS[k] = g);
}
/* placement markers: which side of a wall is inside (green) and which is outside (red) */
const MARK_MAT = { in: new THREE.MeshBasicMaterial({ color: 0x5ee07a, transparent: true, opacity: 0.9, depthTest: false }), out: new THREE.MeshBasicMaterial({ color: 0xff5a44, transparent: true, opacity: 0.9, depthTest: false }), end: new THREE.MeshBasicMaterial({ color: 0xf3d998, transparent: true, opacity: 0.7, depthTest: false }) };
const _lbl = {};
function labelSprite(text, color) {
  if (!THREE.Sprite || !THREE.SpriteMaterial) return null; let m = _lbl[text];
  if (!m) { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const x = cv.getContext('2d'); if (!x) return null; x.font = 'bold 38px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineWidth = 8; x.strokeStyle = 'rgba(0,0,0,0.8)'; x.strokeText(text, 128, 34); x.fillStyle = color; x.fillText(text, 128, 34); m = _lbl[text] = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true }); }
  const sp = new THREE.Sprite(m); sp.scale.set(1.5, 0.38, 1); sp.renderOrder = 11; return sp;
}
/* an arrow lying flat, pointing along (vx, vz) */
function flatArrow(mat, x, y, z, vx, vz, len) { const g = new THREE.Group(); const head = new THREE.Mesh(cone(0.22, 0.45, 3), mat), shaft = new THREE.Mesh(box(0.1, 0.04, len), mat); head.rotation.x = Math.PI / 2; head.position.z = len / 2 + 0.2; g.add(shaft, head); g.rotation.y = Math.atan2(vx, vz); g.position.set(x, y, z); head.renderOrder = shaft.renderOrder = 10; return g; }
/* green INSIDE arrow pointing in, red OUTSIDE arrow pointing out, around the point (x, z) whose inward normal is (nx, nz) */
function palMarks(g, x, z, nx, nz, y, off) {
  g.add(flatArrow(MARK_MAT.in, x + nx * (off + 0.4), y, z + nz * (off + 0.4), -nx, -nz, 0.6)); g.add(flatArrow(MARK_MAT.out, x - nx * (off + 0.4), y, z - nz * (off + 0.4), -nx, -nz, 0.6));
  const a = labelSprite('INSIDE', '#7af09a'), b = labelSprite('OUTSIDE', '#ff8a70'); if (a) { a.position.set(x + nx * (off + 0.5), y + 1.0, z + nz * (off + 0.5)); g.add(a); } if (b) { b.position.set(x - nx * (off + 0.5), y + 1.0, z - nz * (off + 0.5)); g.add(b); }
}
function pieceModel(type, ghost, frac, d) {
  const g = new THREE.Group(), mats = []; g.userData.mats = mats; const H = SH.GRID / 2;
  const M = c => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }); mats.push(m); return m; };
  const logM = M(0x6a4a30), endM = M(0xc8a070), plankM = M(0xa8804e), darkM = M(0x4a3424), thatchM = M(0xc8a85a), clothM = M(0xd8ccb0), blanketM = M(0x8a3a2a);
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const B0 = SH.BUILDS[type] || {}, shape = B0.shape || type, brick = B0.mat === 'brick', tile = B0.mat === 'tile';
  // window shutters: open, they lie back against the wall either side; shut (F), they close over the opening
  const shutters = () => { const shut = !!(d && d.shut); for (const sx of [-1, 1]) { const sh = add(box(0.45, 0.66, 0.04), plankM, shut ? sx * 0.225 : sx * 0.7, 1.36, shut ? 0.17 : 0.19); sh.rotation.y = shut ? 0 : sx * 0.25; for (const y of [1.15, 1.57]) { const b = add(box(0.43, 0.06, 0.03), darkM, sh.position.x, y, sh.position.z + 0.03); b.rotation.y = sh.rotation.y; } } };
  let brickM = null; if (brick) { brickM = new THREE.MeshStandardMaterial({ map: brickTexture(), roughness: 0.95 }); mats.push(brickM); }
  const bbox = (x0, x1, y0, y1, t) => { const o = add(brickBoxGeo(x1 - x0, y1 - y0, t), brickM, (x0 + x1) / 2, (y0 + y1) / 2, 0); return o; };
  const brickRow = (y, x0, x1) => bbox(x0, x1, y - 0.17, y + 0.17, 0.3);
  const logRow0 = (y, x0, x1) => { const lg = add(cyl(0.17, 0.17, x1 - x0 + 0.16, 8), logM, (x0 + x1) / 2, y, 0); lg.rotation.z = Math.PI / 2; for (const ex of [x0 - 0.081, x1 + 0.081]) { const e = add(cyl(0.16, 0.16, 0.01, 8), endM, ex, y, 0); e.rotation.z = Math.PI / 2; } };
  const logRow = (y, x0, x1, i) => brick ? brickRow(y, x0, x1) : logRow0(y, x0, x1);
  const rows = ghost ? Math.round(7 * (frac || 0)) : 7;
  if (shape === 'steps') {   // treads from the floor's edge down to the ground; local +z runs away from the floor
    const S0 = (d && d.steps) || { n: 2, top: 0.4, run: 0.68 }, R = SH.STEP, wx = d ? d.x : 0, wz = d ? d.z : 0, base = Math.min(S0.top - S0.n * R.rise, GH(wx, wz)) - 0.4 - S0.top, gm = ghost ? GHOST_MAT : plankM;
    for (let k = 1; k <= S0.n; k++) { const t = -k * R.rise + R.rise * 0.5, a0 = -S0.run / 2 + (k - 1) * R.run, hgt = t - base; if (ghost && frac < 1 && k > Math.ceil(S0.n * Math.max(frac || 0, 0.15))) break; add(box(R.w, hgt, R.run + 0.02), gm, 0, base + hgt / 2, a0 + R.run / 2); if (!ghost) add(box(R.w + 0.02, 0.03, 0.06), darkM, 0, t + 0.005, a0 + 0.04); }
    if (!ghost) for (const sx of [-1, 1]) { const len = Math.hypot(S0.run, S0.n * R.rise), st = add(box(0.08, 0.2, len), darkM, sx * (R.w / 2 + 0.04), -S0.n * R.rise / 2 - 0.05, 0); st.rotation.x = Math.atan2(S0.n * R.rise, S0.run); }   // slope down and away from the floor, like the treads
    return g;
  }
  if (shape === 'pal') {   // sharpened logs along the piece's path, each standing on the ground under it; braces inside, stakes angled out on the outside
    const P = SH.palPath(type, d && d.bend), PA = SH.PAL, ins = (d && d.ins) || 1, rot = d ? d.rot || 0 : 0, ox = d ? d.x : 0, oz = d ? d.z : 0, oy = d ? d.y || 0 : 0, c0 = Math.cos(rot), s0 = Math.sin(rot), preview = !!(d && d.preview);
    const gl = (lx, lz) => d ? GH(ox + lx * c0 + lz * s0, oz - lx * s0 + lz * c0) - oy : 0, lm = ghost ? GHOST_MAT : logM, L = P.logs;
    const LOGH = PA.h + PA.sink, logGeo = cyl(0.15, 0.16, LOGH, 7), tipGeo = cone(0.15, 0.4, 7), n = ghost && !preview ? Math.ceil(L.length * Math.max(0.08, frac || 0)) : L.length, gys = L.map(l => gl(l.x, l.z));
    for (let i = 0; i < n; i++) { const l = L[i]; if (l.door) continue; const dh = ((i * 37) % 7) * 0.03 - 0.15; add(logGeo, lm, l.x, gys[i] - PA.sink + LOGH / 2 + dh, l.z); add(tipGeo, lm, l.x, gys[i] + PA.h + 0.2 + dh, l.z); }
    const bar = (ax, az, bx, bz, y, r, m, off) => { const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz); if (len < 0.05) return; const o = add(cyl(r, r, +len.toFixed(2), 6), m, (ax + bx) / 2 + off[0], y, (az + bz) / 2 + off[1]); o.rotation.order = 'YXZ'; o.rotation.y = Math.atan2(dx, dz); o.rotation.x = Math.PI / 2; return o; };
    if (!ghost) {
      for (let i = 0; i + 1 < L.length; i += 3) { const k = Math.min(L.length - 1, i + 3); if (L[i].door || L[k].door) continue; const a = L[i], b = L[k], nx = (a.nx + b.nx) / 2 * ins * 0.21, nz = (a.nz + b.nz) / 2 * ins * 0.21, gy = Math.min(gys[i], gys[k]); for (const y of [0.8, 2.4]) bar(a.x, a.z, b.x, b.z, gy + y, 0.06, darkM, [nx, nz]); }
      for (let i = 1; i < L.length; i += 3) { const l = L[i]; if (l.door) continue; const ux = -l.nx * ins, uz = -l.nz * ins, tilt = 0.85, len = 1.15, bx = l.x + ux * 0.2, bz = l.z + uz * 0.2, gy = gys[i];
        const st = add(cone(0.06, len, 5), logM, bx + ux * Math.sin(tilt) * len / 2, gy + 0.05 + Math.cos(tilt) * len / 2, bz + uz * Math.sin(tilt) * len / 2); st.rotation.order = 'YXZ'; st.rotation.y = Math.atan2(ux, uz); st.rotation.x = tilt; }
      if (P.gate) { const [gx0, gz0, gx1, gz1] = P.gate, g0 = gl(gx0, gz0), g1 = gl(gx1, gz1); for (const [x, z, gy] of [[gx0, gz0, g0], [gx1, gz1, g1]]) add(cyl(0.18, 0.2, 3.9 + PA.sink, 8), logM, x, gy + (3.9 - PA.sink) / 2, z);
        const top = Math.max(g0, g1) + 3.6; bar(gx0, gz0, gx1, gz1, top, 0.14, darkM, [0, 0]);
        const [px, pz, qx, qz, py] = ins > 0 ? [gx0, gz0, gx1, gz1, g0] : [gx1, gz1, gx0, gz0, g1], w = Math.hypot(qx - px, qz - pz), outer = new THREE.Group(); outer.position.set(px, py, pz); outer.rotation.y = Math.atan2(-(qz - pz), qx - px); g.add(outer);
        const piv = new THREE.Group(); outer.add(piv); const k = Math.max(2, Math.floor(w / 0.31)); for (let i = 0; i < k; i++) { const lg = new THREE.Mesh(cyl(0.14, 0.15, 3.2, 7), logM); lg.position.set(0.16 + i * (w - 0.1) / k, 1.62, 0); lg.castShadow = true; lg.userData.noMerge = true; piv.add(lg); }
        for (const y of [0.7, 2.5]) { const br = new THREE.Mesh(box(w - 0.1, 0.14, 0.08), darkM); br.position.set(w / 2, y, 0.18); br.userData.noMerge = true; piv.add(br); } g.userData.door = piv; }
      mergeGroup(g);
    }
    if (preview) { const m = L[Math.floor(L.length / 2)], gy = gys[Math.floor(L.length / 2)] + 0.35; palMarks(g, m.x, m.z, m.nx * ins, m.nz * ins, gy, 1.0); if (P.ends.length && !(SH.BUILDS[type].pal.ring)) for (const e of P.ends) { const ring = new THREE.Mesh(cyl(0.32, 0.32, 0.06, 14), MARK_MAT.end); ring.position.set(e.x, gl(e.x, e.z) + 0.05, e.z); ring.renderOrder = 9; g.add(ring); } }
    return g;
  }
  if (ghost) { const B = SH.BUILDS[type]; const gb = shape === 'plot' ? [1.15, 0.06, 1.15, 0.03] : shape === 'floor' ? [2.4, 0.22, 2.4, 0.11] : shape === 'roof' ? [2.6, 0.25, 2.6, 2.72] : type === 'bed' ? [1, 0.5, 2.1, 0.25] : [2.4, B.h, shape === 'fence' || shape === 'gate' ? 0.2 : 0.3, B.h / 2]; g.add(mk(box(gb[0], gb[1], gb[2]), GHOST_MAT, 0, gb[3], 0)); }
  const fd = !ghost && d && d.fd > 0.04 ? d.fd + 0.06 : 0;
  if (fd && /floor|wall|window|doorway|fence|gate/.test(shape)) { const stoneM = M(0x8a857c); if (shape === 'floor') add(box(2.4, fd, 2.4), stoneM, 0, -fd / 2, 0); else add(box(2.4, fd, shape === 'fence' || shape === 'gate' ? 0.16 : 0.34), stoneM, 0, -fd / 2, 0); }
  if (brick && shape !== 'floor') {
    const top = rows * 0.34 + (rows === 7 ? 0.22 : 0); if (top > 0) {
      if (shape === 'wall') bbox(-H, H, 0, top, 0.3);
      else if (shape === 'window') { bbox(-H, H, 0, Math.min(top, 1.02), 0.3); if (top > 1.02) { bbox(-H, -0.45, 1.02, Math.min(top, 1.7), 0.3); bbox(0.45, H, 1.02, Math.min(top, 1.7), 0.3); } if (top > 1.7) bbox(-H, H, 1.7, top, 0.3); if (!ghost) { add(box(0.95, 0.06, 0.4), plankM, 0, 1.03, 0); shutters(); } }
      else if (shape === 'doorway') { bbox(-H, -0.55, 0, Math.min(top, 2.1), 0.3); bbox(0.55, H, 0, Math.min(top, 2.1), 0.3); if (top > 2.1) bbox(-H, H, 2.1, top, 0.3); }
    }
    if (shape === 'doorway' && !ghost) { const piv = new THREE.Group(); piv.position.set(-0.55, 0, 0); g.add(piv); const d = new THREE.Mesh(box(1.08, 2.02, 0.07), plankM); d.position.set(0.54, 1.03, 0); d.castShadow = true; piv.add(d); for (const y of [0.4, 1.65]) { const b = new THREE.Mesh(box(1.0, 0.1, 0.03), darkM); b.position.set(0.54, y, 0.05); piv.add(b); } g.userData.door = piv; }
  }
  else if (shape === 'wall') for (let i = 0; i < rows; i++) logRow(0.17 + i * 0.34, -H, H, i);
  else if (shape === 'window') for (let i = 0; i < rows; i++) { const y = 0.17 + i * 0.34; if (i === 3 || i === 4) { logRow(y, -H, -0.45, i); logRow(y, 0.45, H, i); } else logRow(y, -H, H, i); if (!ghost && i === 6) { add(box(0.95, 0.06, 0.4), plankM, 0, 1.03, 0); shutters(); } }
  else if (shape === 'doorway') {
    for (let i = 0; i < rows; i++) { const y = 0.17 + i * 0.34; if (i < 6) { logRow(y, -H, -0.55, i); logRow(y, 0.55, H, i); } else logRow(y, -H, H, i); }
    if (!ghost) { const piv = new THREE.Group(); piv.position.set(-0.55, 0, 0); g.add(piv); const d = new THREE.Mesh(box(1.08, 2.02, 0.07), plankM); d.position.set(0.54, 1.03, 0); d.castShadow = true; piv.add(d); for (const y of [0.4, 1.65]) { const b = new THREE.Mesh(box(1.0, 0.1, 0.03), darkM); b.position.set(0.54, y, 0.05); piv.add(b); } const hd = new THREE.Mesh(sph(0.035, 6), darkM); hd.position.set(0.95, 1.05, 0.07); piv.add(hd); g.userData.door = piv; }
  }
  else if (shape === 'fence' || shape === 'gate') {
    const gate = shape === 'gate', posts = gate ? [-H, -0.72, 0.72, H] : [-H, 0, H], n = ghost ? Math.round(posts.length * (frac || 0)) : posts.length;
    posts.slice(0, n).forEach(x => add(cyl(0.07, 0.08, 1.12, 6), logM, x, 0.56, 0));
    if (!ghost || frac >= 0.99) { const segs = gate ? [[-H, -0.72], [0.72, H]] : [[-H, H]]; for (const [a, b] of segs) for (const y of [0.42, 0.88]) { const r = add(cyl(0.045, 0.045, b - a, 6), logM, (a + b) / 2, y, 0); r.rotation.z = Math.PI / 2; } }
    if (gate && !ghost) { const piv = new THREE.Group(); piv.position.set(-0.7, 0, 0); g.add(piv); for (const y of [0.3, 0.6, 0.9]) { const p = new THREE.Mesh(box(1.38, 0.1, 0.05), plankM); p.position.set(0.7, y, 0); p.castShadow = true; piv.add(p); } const br = new THREE.Mesh(box(0.06, 0.8, 0.05), darkM); br.position.set(0.7, 0.6, 0.03); br.rotation.z = 1.05; piv.add(br); g.userData.door = piv; }
  }
  else if (shape === 'plot') {
    const wet = d && d.wet, soil = M(wet ? 0x3e2c1e : 0x6a4c34), ridge = M(wet ? 0x4a3424 : 0x7a5a40);
    if (!ghost) { add(box(1.14, 0.05, 1.14), soil, 0, 0.0, 0); for (let i = 0; i < 4; i++) add(box(1.08, 0.05, 0.12), ridge, 0, 0.04, -0.42 + i * 0.28); }
    if (!ghost && d && d.crop) {
      const g = d.g || 0, st = Math.min(4, Math.floor(g * 4)), ripe = g >= 1;
      const leafC = d.crop === 'wheat' ? (ripe ? 0xd8b850 : st >= 2 ? 0xa8b048 : 0x6a9a3a) : 0x4f8a2e;
      const geo = cropGeo(d.crop, st); if (geo.leaf) { add(geo.leaf, cropMat(leafC), 0, 0, 0); if (geo.top) add(geo.top, cropMat(d.crop === 'onion' ? 0xd8c0d0 : 0xe07a20), 0, 0, 0); }
      else for (const [gg, x, y, z, rx, rz, sy, top] of geo.parts) { const o = add(gg, cropMat(top ? (d.crop === 'onion' ? 0xd8c0d0 : 0xe07a20) : leafC), x, y, z); o.rotation.set(rx, 0, rz); o.scale.y = sy; }
    }
  }
  else if (shape === 'floor' && brick) {
    const np = ghost ? Math.round(8 * (frac || 0)) : 8; if (np > 0) { const d = 2.4 * np / 8; const f = add(brickBoxGeo(2.4, 0.22, d), brickM, 0, 0.11, -1.2 + d / 2); }
  }
  else if (shape === 'floor') {
    const np = ghost ? Math.round(8 * (frac || 0)) : 8;
    if (!ghost || np > 0) for (const z of [-0.9, 0, 0.9]) { const j = add(cyl(0.08, 0.08, 2.4, 6), logM, 0, 0.08, z); j.rotation.z = Math.PI / 2; }
    for (let i = 0; i < np; i++) add(box(2.4, 0.05, 0.29), i % 2 ? plankM : M(0xb89060), 0, 0.195, -1.05 + i * 0.3);
  }
  else if (shape === 'roof' && tile) {
    if (!ghost || frac > 0) add(box(2.5, 0.05, 2.5), plankM, 0, 2.63, 0);
    if (!ghost) { const tM = M(0xa2462c), tM2 = M(0x8e3c26); add(box(2.6, 0.08, 2.6), tM2, 0, 2.7, 0); for (let i = 0; i < 9; i++) { const r = add(cyl(0.085, 0.085, 2.62, 8, true), i % 2 ? tM : tM2, -1.2 + i * 0.3, 2.76, 0); r.rotation.x = Math.PI / 2; r.scale.set(1, 1, 0.55); } for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, f = add(box(2.66, 0.1, 0.12), tM2, Math.sin(a) * 1.31, 2.66, Math.cos(a) * 1.31); f.rotation.order = 'YXZ'; f.rotation.set(0.4, a, 0); } }
  }
  else if (shape === 'roof') {
    if (!ghost || frac > 0) add(box(2.5, 0.05, 2.5), plankM, 0, 2.63, 0);
    if (!ghost) { add(box(2.62, 0.22, 2.62), thatchM, 0, 2.77, 0); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, f = add(box(2.62, 0.12, 0.1), thatchM, Math.sin(a) * 1.3, 2.62, Math.cos(a) * 1.3); f.rotation.order = 'YXZ'; f.rotation.set(0.4, a, 0); } }
  }
  else if (type === 'bed') {
    if (!ghost || frac > 0) { add(box(1.0, 0.28, 2.1), plankM, 0, 0.14, 0); add(box(1.0, 0.62, 0.08), darkM, 0, 0.31, 1.03); }
    if (!ghost) { add(box(0.9, 0.14, 1.92), clothM, 0, 0.35, -0.02); add(box(0.6, 0.1, 0.3), M(0xf0e8dc), 0, 0.47, 0.78); add(box(0.94, 0.06, 1.25), blanketM, 0, 0.44, -0.35); }
  }
  return g;
}
/* a climbable timber tower: (claim tower) a tapered stone plinth, four posts braced with X-frames, a plank deck with board parapets and a gap where the ladder comes up, a shingled pyramid roof; (lookout) the same frame open to the sky */
const claimLadderGap = () => false;
function towerFrame(g, type, m, ghost) {
  const T = SH.TOWERS[type], H = T.half, D = T.deck, claim = type === 'claim_tower', stone = m(0x8a847a), cap = m(0x6a645c), post = m(0x4a3220), beam = m(0x5e4228), board = m(0x7a5838), dark = m(0x30241a), shing = m(0x4a3a32);
  const P = H - 0.13, base = claim ? 1.2 : 0;
  if (claim) { const pl = mk(new THREE.CylinderGeometry(H * 1.3, (H + 0.25) * 1.414, base, 4), stone, 0, base / 2, 0); pl.rotation.y = Math.PI / 4; g.add(pl); const cp = mk(box(2 * H + 0.12, 0.14, 2 * H + 0.12), cap, 0, base + 0.02, 0); g.add(cp);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, b = mk(box(0.4, 0.16, 0.08), cap, Math.cos(a) * (H + 0.12), 0.35 + (i % 2) * 0.4, Math.sin(a) * (H + 0.12)); b.rotation.y = -a + Math.PI / 2; g.add(b); } }
  const topY = D + (claim ? 2.0 : 1.1);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mk(box(0.22, topY - base, 0.22), post, sx * P, (topY + base) / 2, sz * P));
  // X braces on every face and a girt half way up
  const lo = base + 0.25, hi = D - 0.3, span = 2 * P, ht = hi - lo, len = Math.hypot(span, ht), ang = Math.atan2(ht, span);
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) for (const sd of [-1, 1]) { const b = nx ? mk(box(0.08, 0.12, len), beam, nx * P, (lo + hi) / 2, 0) : mk(box(len, 0.12, 0.08), beam, 0, (lo + hi) / 2, nz * P); if (nx) b.rotation.x = sd * ang; else b.rotation.z = sd * ang; if (!(nz > 0 && claimLadderGap(type))) g.add(b); }
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const gt = mk(box(nx ? 0.1 : span, 0.14, nx ? span : 0.1), beam, nx * P, (lo + hi) / 2, nz * P); g.add(gt); }
  // the deck: planks over joists, with the joist ends showing
  g.add(mk(box(2 * H + 0.2, 0.16, 2 * H + 0.2), board, 0, D - 0.08, 0)); for (let i = -2; i <= 2; i++) g.add(mk(box(0.1, 0.14, 2 * H + 0.36), dark, i * H * 0.45, D - 0.22, 0));
  // parapets of upright boards on three sides; on the ladder side two short sections either side of the opening
  const rail = (x0, x1, z0, z1) => { const w = Math.max(x1 - x0, z1 - z0), along = x1 - x0 > z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, n = Math.max(2, Math.round(w / 0.16));
    g.add(mk(box(along ? w : 0.1, 0.1, along ? 0.1 : w), beam, cx, D + 1.0, cz)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5; g.add(mk(box(along ? w / n - 0.025 : 0.05, 0.9, along ? 0.05 : w / n - 0.025), board, along ? cx + t * w : cx, D + 0.48, along ? cz : cz + t * w)); } };
  const E = H - 0.06; rail(-H, H, -E - 0.03, -E + 0.03); rail(-E - 0.03, -E + 0.03, -H, H); rail(E - 0.03, E + 0.03, -H, H); rail(-H, -0.6, E - 0.03, E + 0.03); rail(0.6, H, E - 0.03, E + 0.03); for (const y of [D + 0.55, D + 1.0]) g.add(mk(box(1.25, 0.07, 0.07), beam, 0, y, E));   // bars across the ladder opening
  // the roof (claim tower): posts carry a shingled pyramid; the lookout has only tall corner posts with a top rail
  if (claim) { const rf = mk(new THREE.ConeGeometry((H + 0.55) * 1.414, 1.6, 4), shing, 0, topY + 0.8, 0); rf.rotation.y = Math.PI / 4; g.add(rf); g.add(mk(box(2 * H + 0.3, 0.14, 2 * H + 0.3), beam, 0, topY, 0)); g.add(mk(new THREE.ConeGeometry(0.08, 0.4, 6), dark, 0, topY + 1.75, 0)); }
  // the ladder up the +z face, from the ground to just above the deck
  const lz = H + 0.24, lt = D + 0.9; for (const sx of [-0.27, 0.27]) { const r = mk(box(0.07, lt, 0.07), beam, sx, lt / 2, lz); g.add(r); } for (let y = 0.3; y < lt - 0.1; y += 0.32) g.add(mk(box(0.54, 0.05, 0.06), board, 0, y, lz));
}
/* animal pens: a fenced yard (gate on local +z) with a house at the back. The animals inside are drawn by Pens */
function penModel(g, type, m, ghost, d) {
  const P = SH.PENS[type], hx = P.hx, hz = P.hz, F = P.fence, [a0, b0, a1, b1, hh] = P.house, R = (geo, mt, x, y, z, ry) => { const o = mk(geo, mt, x, y, z); if (ry) o.rotation.y = ry; g.add(o); return o; };
  const post = m(0x4a3424), rail = m(0x6a4a2c), board = m(0x7a5838), dark = m(0x2a2018), roof = m(0x5a3e30), straw = m(0xc8a85a), stone = m(0x8a847a), stone2 = m(0x6e6a62), wire = m(0x9a9a90);
  const pn = d && d.pen, food = pn ? Object.values(pn.food || {}).reduce((a, n) => a + n, 0) : 0, eggs = pn ? pn.eggs || 0 : 0;
  // the fence: posts every metre or so with rails, planks, wire or dry stone between, and a braced gate in the middle of the front
  const run = (x0, z0, x1, z1, gate) => { const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, ang = Math.atan2(ux, uz), n = Math.max(1, Math.round(L / 1.15));
    if (type === 'lion_den') { for (let i = 0; i < Math.round(L / 0.5); i++) for (let k = 0; k < 4; k++) { const t = (i + (k % 2) * 0.5 + 0.25) / Math.round(L / 0.5); if (t > 1) continue; const cx = x0 + (x1 - x0) * t, cz = z0 + (z1 - z0) * t; if (gate && Math.abs(cx * (uz ? 0 : 1) + cz * 0) < -1) continue;
        if (gate && Math.hypot(cx, cz - hz) < 0.7) continue; R(box(0.5, 0.48, 0.5), (i + k) % 3 ? stone : stone2, cx, 0.25 + k * 0.48, cz, ang + ((i * 7 + k) % 5 - 2) * 0.05); }
      if (gate) { for (const sx of [-0.72, 0.72]) R(box(0.2, F + 0.3, 0.2), post, sx, (F + 0.3) / 2, hz); for (let i = 0; i < 6; i++) R(box(0.07, F - 0.1, 0.07), m(0x3a3a3a), -0.55 + i * 0.22, F / 2, hz); R(box(1.4, 0.08, 0.08), m(0x3a3a3a), 0, F - 0.1, hz); R(box(1.4, 0.08, 0.08), m(0x3a3a3a), 0, 0.2, hz); }
      return; }
    for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; R(box(0.12, F + 0.55, 0.12), post, x, (F + 0.55) / 2 - 0.45, z); }
    const seg = (s0, s1) => { const sx = x0 + ux * s0, sz = z0 + uz * s0, ex = x0 + ux * s1, ez = z0 + uz * s1, cx = (sx + ex) / 2, cz = (sz + ez) / 2, w = s1 - s0; if (w < 0.05) return;
      if (type === 'kennel') { const k = Math.round(w / 0.16); for (let j = 0; j < k; j++) { const tt = s0 + (j + 0.5) * w / k; R(box(0.14, F - 0.05, 0.035), board, x0 + ux * tt, (F - 0.05) / 2, z0 + uz * tt, ang + Math.PI / 2); } R(box(0.05, 0.09, w), rail, cx, F - 0.25, cz, ang); }
      else if (type === 'chicken_coop' || type === 'rabbit_hutch') { for (const y of [0.08, F - 0.05]) R(box(0.05, 0.07, w), rail, cx, y, cz, ang); const k = Math.round(w / 0.12); for (let j = 1; j < k; j++) { const tt = s0 + j * w / k; R(box(0.012, F - 0.1, 0.012), wire, x0 + ux * tt, F / 2, z0 + uz * tt); } R(box(0.012, 0.012, w), wire, cx, F * 0.5, cz, ang); }
      else { const ys = type === 'deer_paddock' ? [0.45, 0.95, 1.4, F - 0.1] : [0.4, 0.85, F - 0.1]; for (const y of ys) R(box(0.07, 0.11, w), rail, cx, y, cz, ang); } };
    if (!gate) seg(0, L); else { const gw = type === 'stable' || type === 'deer_paddock' ? 0.85 : 0.6; seg(0, L / 2 - gw); seg(L / 2 + gw, L);
      for (const sd of [-1, 1]) R(box(0.16, F + 0.7, 0.16), post, x0 + ux * (L / 2 + sd * gw), (F + 0.7) / 2 - 0.45, z0 + uz * (L / 2 + sd * gw));
      const gx = x0 + ux * L / 2, gz = z0 + uz * L / 2, gh = F - 0.1; for (const y of [0.25, gh / 2 + 0.1, gh]) R(box(0.06, 0.1, gw * 2 - 0.1), board, gx, y, gz, ang);
      for (const sx of [-1, 1]) R(box(0.06, gh, 0.08), board, gx + ux * sx * (gw - 0.1), gh / 2 + 0.1, gz + uz * sx * (gw - 0.1), ang);
      const br = R(box(0.05, 0.08, Math.hypot(gw * 2 - 0.2, gh - 0.3)), board, gx, gh / 2 + 0.12, gz, ang); br.rotation.order = 'YXZ'; br.rotation.x = Math.atan2(gh - 0.3, gw * 2 - 0.2); }
  };
  run(-hx, hz, hx, hz, true); run(-hx, -hz, hx, -hz); run(-hx, -hz, -hx, hz); run(hx, -hz, hx, hz);
  // the yard floor: worn earth, straw for birds and rabbits
  R(box(2 * hx - 0.15, 0.03, 2 * hz - 0.15), type === 'chicken_coop' || type === 'rabbit_hutch' ? straw : m(0x6a5a3e), 0, 0.015, 0);
  const W = a1 - a0, D = b1 - b0, cx = (a0 + a1) / 2, cz = (b0 + b1) / 2;
  const gable = (w, d, y, h, mt, along) => { const half = (along ? d : w) / 2 + 0.15, sl = Math.hypot(half, h), ang = Math.atan2(h, half); for (const sd of [-1, 1]) { const r = R(box(along ? 0.08 : sl, 0.07, along ? sl : (d + 0.3)), mt, cx, y + h / 2, cz); if (along) { r.scale.set((w + 0.3) / 0.08, 1, 1); r.position.z = cz + sd * half / 2; r.rotation.x = sd * ang; } else { r.position.x = cx + sd * half / 2; r.rotation.z = -sd * ang; } } };
  if (type === 'chicken_coop') {   // a hen house on stilts: planked walls, a pitched roof, a little door with a ramp, a nest box on the side
    const fl = 0.55, top = 1.3; for (const [sx, sz] of [[a0 + 0.1, b0 + 0.1], [a1 - 0.1, b0 + 0.1], [a0 + 0.1, b1 - 0.1], [a1 - 0.1, b1 - 0.1]]) R(box(0.1, fl + 0.5, 0.1), post, sx, (fl + 0.5) / 2 - 0.5, sz);
    R(box(W, top - fl, D), board, cx, (fl + top) / 2, cz); for (let i = 0; i < 5; i++) R(box(W + 0.01, 0.025, D + 0.01), dark, cx, fl + 0.12 + i * 0.15, cz);
    gable(W, D, top, hh - top, roof, false); R(box(W + 0.1, 0.4, 0.04), board, cx, top + 0.15, b1 + 0.0).scale.set(1, 1, 1);
    R(box(0.3, 0.34, 0.03), dark, cx + 0.5, fl + 0.2, b1 + 0.01); const rp = R(box(0.3, 0.04, 0.9), board, cx + 0.5, fl / 2, b1 + 0.4); rp.rotation.x = Math.atan2(fl, 0.85); for (let i = 0; i < 4; i++) R(box(0.3, 0.03, 0.03), dark, cx + 0.5, fl * (0.8 - i * 0.22), b1 + 0.12 + i * 0.2);
    R(box(0.45, 0.35, D - 0.2), board, a0 - 0.2, fl + 0.25, cz); const lid = R(box(0.5, 0.04, D - 0.1), roof, a0 - 0.22, fl + 0.47, cz); lid.rotation.z = 0.25;
    if (eggs) for (let i = 0; i < Math.min(eggs, 5); i++) { const e = R(new THREE.SphereGeometry(0.035, 6, 5), m(0xf0e6d0), cx + 0.6 - i * 0.09, 0.06, b1 + 0.9); e.scale.y = 1.25; }
  } else if (type === 'rabbit_hutch') {   // a long hutch on legs: a wire front on one side, a closed sleeping box on the other, a sloping roof
    const fl = 0.45, top = 1.05; for (const sx of [a0 + 0.08, a1 - 0.08]) for (const sz of [b0 + 0.08, b1 - 0.08]) R(box(0.08, fl + 0.45, 0.08), post, sx, (fl + 0.45) / 2 - 0.45, sz);
    R(box(W, 0.05, D), board, cx, fl, cz); R(box(W, top - fl, 0.04), board, cx, (fl + top) / 2, b0 + 0.02); for (const sx of [a0, a1]) R(box(0.04, top - fl, D), board, sx, (fl + top) / 2, cz); R(box(W / 2, top - fl, 0.04), board, a0 + W / 4, (fl + top) / 2, b1);
    for (let i = 0; i < 12; i++) R(box(0.012, top - fl, 0.012), wire, cx + 0.05 + i * (W / 2 - 0.1) / 11, (fl + top) / 2, b1); R(box(W / 2, 0.04, 0.04), rail, cx + W / 4, top - 0.02, b1);
    const rf = R(box(W + 0.2, 0.05, D + 0.35), roof, cx, (top + hh) / 2 + 0.02, cz + 0.05); rf.rotation.x = Math.atan2(hh - top, D + 0.3);
  } else if (type === 'kennel') {   // a dog house with a gable roof and a round-topped door, a water bowl
    R(box(W, 0.9, D), board, cx, 0.45, cz); for (let i = 0; i < 6; i++) R(box(W + 0.01, 0.02, D + 0.01), dark, cx, 0.1 + i * 0.15, cz); gable(W, D, 0.9, hh - 0.9, roof, true);
    R(box(0.42, 0.5, 0.03), dark, cx, 0.25, b1 + 0.01); R(new THREE.CylinderGeometry(0.21, 0.21, 0.03, 10, 1, false, 0, Math.PI), dark, cx, 0.5, b1 + 0.01).rotation.set(Math.PI / 2, 0, Math.PI / 2);
    R(cyl(0.18, 0.14, 0.08, 10), m(0x6a6a72), cx + 1.3, 0.04, cz + 0.6);
  } else if (type === 'deer_paddock') {   // a lean-to on four posts sheltering a hay rack
    for (const sx of [a0 + 0.12, a1 - 0.12]) for (const [sz, h] of [[b0 + 0.12, hh], [b1 - 0.12, hh - 0.45]]) R(box(0.16, h, 0.16), post, sx, h / 2, sz);
    const rf = R(box(W + 0.3, 0.07, D + 0.4), roof, cx, hh - 0.2, cz); rf.rotation.x = Math.atan2(0.45, D); for (let i = 0; i < 6; i++) { const r2 = R(box(0.05, 0.03, D + 0.42), dark, a0 + 0.2 + i * (W - 0.4) / 5, hh - 0.16, cz); r2.rotation.x = rf.rotation.x; }
    const rk = R(box(W * 0.6, 0.65, 0.45), straw, cx, 1.05, cz); rk.scale.y = food ? 1 : 0.15; for (let i = 0; i < 8; i++) { const sl = R(box(0.04, 0.8, 0.04), rail, cx - W * 0.28 + i * W * 0.08, 1.05, cz + 0.25); sl.rotation.x = -0.3; }
  } else if (type === 'stable') {   // a stable: board walls, three stalls with half doors, a gable roof with an overhang over the yard
    R(box(W, hh - 0.4, 0.12), board, cx, (hh - 0.4) / 2, b0 + 0.06); for (const sx of [a0 + 0.06, a1 - 0.06]) R(box(0.12, hh - 0.4, D), board, sx, (hh - 0.4) / 2, cz);
    for (let i = 0; i < 4; i++) { const x = a0 + i * W / 3; R(box(0.18, hh - 0.4, 0.18), post, Math.min(a1 - 0.09, Math.max(a0 + 0.09, x)), (hh - 0.4) / 2, b1 - 0.09); if (i && i < 3) R(box(0.08, 1.3, D - 0.2), board, x, 0.65, cz); }
    for (let i = 0; i < 3; i++) { const x = a0 + (i + 0.5) * W / 3; R(box(W / 3 - 0.5, 0.95, 0.06), board, x, 0.55, b1 - 0.05); const br = R(box(0.05, 0.06, Math.hypot(W / 3 - 0.6, 0.8)), dark, x, 0.55, b1 - 0.01); br.rotation.order = 'YXZ'; br.rotation.y = Math.PI / 2; br.rotation.x = Math.atan2(0.8, W / 3 - 0.6); }
    R(box(W, 0.14, 0.16), post, cx, hh - 0.45, b1 - 0.09); gable(W, D + 1.0, hh - 0.4, 1.0, roof, true);
    const tr = R(box(1.4, 0.35, 0.4), board, cx, 0.2, b1 + 0.45); if (food) R(box(1.3, 0.05, 0.3), straw, cx, 0.34, b1 + 0.45); void tr;
  } else if (type === 'lion_den') {   // a cave of heaped boulders with a dark mouth, bones by the entrance
    const ico = GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)); for (let i = 0; i < 11; i++) { const t = i / 10, x = a0 + 0.3 + t * (W - 0.6), y = 0.45 + Math.sin(t * Math.PI) * 0.9, r = 0.55 + ((i * 7) % 4) * 0.12; const o = R(ico, i % 2 ? stone : stone2, x, y, cz - 0.1 + ((i * 3) % 3 - 1) * 0.12); o.scale.set(r, r * 0.85, r); o.rotation.set(i, i * 2, 0); }
    R(new THREE.SphereGeometry(0.55, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), dark, cx, 0, b1 - 0.15).scale.set(1.2, 1.3, 0.5); for (let i = 0; i < 3; i++) { const bn = R(cyl(0.03, 0.03, 0.4, 5), m(0xe8e0c8), cx + 0.6 + i * 0.25, 0.04, b1 + 0.6 + i * 0.1); bn.rotation.set(Math.PI / 2, 0, i); }
  }
  // the feed box inside the fence by the gate (birds and rabbits), a trough for the others; it shows food when there is some
  if (type !== 'stable' && type !== 'deer_paddock') { const fx = hx - 0.55, fz = hz - 0.45; R(box(0.7, 0.28, 0.34), board, fx, 0.14, fz); if (food) R(box(0.6, 0.04, 0.26), PEN_FOOD_COL[type] ? m(PEN_FOOD_COL[type]) : straw, fx, 0.27, fz); }
}
const PEN_FOOD_COL = { kennel: 0x8a2a24, lion_den: 0x8a2a24, rabbit_hutch: 0xe07a2a, chicken_coop: 0xd8b85a };
/* a ready-made house's roof, sitting on walls 2.6 m tall: a steep thatched or tiled gable along the long side, or a lean-to sloping to the front.
   Gable ends are stacked boards; the eaves overhang the walls */
function houseRoof(g, W, D, style, rm, M, y0) {
  const G = SH.GRID, hw = W * G / 2, hd = D * G / 2, top = (y0 || 0) + SH.WALL_H, tile = rm === 'tile', cov = M(tile ? 0xa04a30 : 0xc0a060), cov2 = M(tile ? 0x8a3a26 : 0xa88a4a), wood = M(0x5a3e26), board = M(0x7a5838), R = (geo, mt, x, y, z) => { const o = mk(geo, mt, x, y, z); o.receiveShadow = true; g.add(o); return o; };
  const ov = 0.25, th = tile ? 0.1 : 0.2, WT = 0.15;   // eaves overhang the outer face of the walls (walls are 0.3 thick)
  if (style === 'shed') {   // high at the back, low at the front
    const rise = 1.1, run = 2 * hd + 2 * ov, len = Math.hypot(run, rise), a = Math.atan2(rise, run), yAt = zz => top + rise * (hd + ov - zz) / run;
    const sl = R(box(2 * hw + 2 * ov, th, len), cov, 0, top + rise / 2 + th / 2, 0); sl.rotation.x = a;
    for (let k = 1; k < 5; k++) { const zz = -hd - ov + run * k / 5, r = R(box(2 * hw + 2 * ov + 0.02, 0.04, 0.08), cov2, 0, yAt(zz) + th + 0.01, zz); r.rotation.x = a; }
    for (const sx of [-1, 1]) for (let k = 0; k < 10; k++) { const zc = -hd - WT + (2 * hd + 2 * WT) * (k + 0.5) / 10, h = yAt(zc) - top + 0.3; R(box(0.14, h, (2 * hd + 2 * WT) / 10 + 0.01), board, sx * (hw + WT - 0.07), top - 0.3 + h / 2, zc); }
    const hb = yAt(-hd - WT) - top + 0.3; R(box(2 * hw + 2 * WT, hb, 0.14), board, 0, top - 0.3 + hb / 2, -hd - WT + 0.07);   // the tall back wall under the high eave
    R(box(2 * hw + 2 * ov, 0.18, 0.12), wood, 0, yAt(hd + ov) + 0.02, hd + ov); R(box(2 * hw + 2 * ov, 0.18, 0.12), wood, 0, yAt(-hd - ov) + 0.02, -hd - ov); return; }
  const alongX = W >= D, half = (alongX ? hd : hw) + ov, L = (alongX ? hw : hd) * 2 + 2 * ov, rise = tile ? 1.35 : 1.7, sl = Math.hypot(half, rise), a = Math.atan2(rise, half);
  for (const sd of [-1, 1]) { const p = alongX ? R(box(L, th, sl), cov, 0, top + rise / 2 + th / 2, sd * half / 2) : R(box(sl, th, L), cov, sd * half / 2, top + rise / 2 + th / 2, 0); if (alongX) p.rotation.x = sd * a; else p.rotation.z = -sd * a;
    for (let k = 1; k < (tile ? 7 : 4); k++) { const t = k / (tile ? 7 : 4), off = half * t, yy = top + rise * (1 - t) + th + 0.012; const r = alongX ? R(box(L + 0.02, 0.035, 0.1), cov2, 0, yy, sd * off) : R(box(0.1, 0.035, L + 0.02), cov2, sd * off, yy, 0); if (alongX) r.rotation.x = sd * a; else r.rotation.z = -sd * a; } }
  R(alongX ? box(L + 0.1, 0.16, 0.22) : box(0.22, 0.16, L + 0.1), cov2, 0, top + rise + th * 0.6, 0);   // ridge cap
  for (const e of [-1, 1]) { const pos = e * ((alongX ? hw : hd) + WT - 0.07), sz = rise / 1.5, t = new THREE.Mesh(cyl(1, 1, 1, 3), board); t.castShadow = t.receiveShadow = true; t.scale.set(half / 0.866, 0.14, sz); t.rotation.x = -Math.PI / 2;
    const gg = new THREE.Group(); gg.add(t); t.position.set(0, 0, 0); gg.position.set(alongX ? pos : 0, top + 0.5 * sz - 0.02, alongX ? 0 : pos); if (alongX) gg.rotation.y = Math.PI / 2; g.add(gg);
    if (alongX) R(box(0.16, 0.42, 2 * hd + 2 * WT), wood, pos, top - 0.13, 0); else R(box(2 * hw + 2 * WT, 0.42, 0.16), wood, 0, top - 0.13, pos); }   // a wall plate closing the gap between the top log and the gable
  for (const sd of [-1, 1]) { const pos = sd * ((alongX ? hd : hw) + WT - 0.07); if (alongX) R(box(2 * hw + 2 * WT, 0.42, 0.16), wood, 0, top - 0.11, pos); else R(box(0.16, 0.42, 2 * hd + 2 * WT), wood, pos, top - 0.11, 0); }   // and under the eaves
  for (const e of [-1, 1]) { const pos = e * ((alongX ? hw : hd) + ov - 0.04); for (const sd of [-1, 1]) { const b = alongX ? R(box(0.08, 0.16, sl), wood, pos, top + rise / 2 + th, sd * half / 2) : R(box(sl, 0.16, 0.08), wood, sd * half / 2, top + rise / 2 + th, pos); if (alongX) b.rotation.x = sd * a; else b.rotation.z = -sd * a; } }
}
/* the ghost and construction site of a ready-made house: floor, walls with the door and windows cut out, the roof and the furniture as blocks */
function prefabPreview(g, type, m) {
  const L = SH.prefabPlan(SH.BUILDS[type].prefab), P = L.P, G = SH.GRID, hw = L.hw, hd = L.hd, wall = m(P.mat === 'brick' ? 0xa0604a : 0x6a4a30), fl = m(0xa8804e), H = SH.WALL_H;
  g.add(mk(box(2 * hw, 0.22, 2 * hd), fl, 0, 0.11, 0));
  for (const e of L.edges) { const h = e.o === 'h', cx = h ? (e.u + 0.5) * G - hw : e.u * G - hw, cz = h ? e.v * G - hd : (e.v + 0.5) * G - hd, seg = (a0, a1, y0, y1) => { const o = mk(box(h ? a1 - a0 : 0.3, y1 - y0, h ? 0.3 : a1 - a0), wall, h ? cx + (a0 + a1) / 2 : cx, (y0 + y1) / 2, h ? cz : cz + (a0 + a1) / 2); g.add(o); };
    if (e.kind === 'wall') seg(-G / 2, G / 2, 0, H); else if (e.kind === 'window') { seg(-G / 2, G / 2, 0, 1.02); seg(-G / 2, G / 2, 1.7, H); seg(-G / 2, -0.45, 1.02, 1.7); seg(0.45, G / 2, 1.02, 1.7); } else { seg(-G / 2, -0.55, 0, H); seg(0.55, G / 2, 0, H); seg(-0.55, 0.55, 2.1, H); } }
  houseRoof(g, P.w, P.d, P.roof, L.roofMat, m, 0);
  for (const [t, x, z] of P.furn) { const B = SH.BUILDS[t]; g.add(mk(box(t === 'bed' ? 1.0 : B.r * 1.4, Math.max(0.05, B.h), t === 'bed' ? 2.1 : B.r * 1.4), m(0x9a7a50), x, 0.22 + Math.max(0.05, B.h) / 2, z)); }
}
/* torches, braziers and lamps: open flames are bright unlit cones over glowing coals; lamps have glowing glass. Off, the flames go and the glass goes dark */
const FLAME_SPOTS = {
  torch_pole: [[0, 2.17, 0, 0.26, 0.5, 1.5]], twin_torch: [[-0.58, 2.25, 0, 0.26, 0.5, 1.3], [0.58, 2.25, 0, 0.26, 0.5, 1.3]], iron_torch: [[0, 1.77, 0, 0.26, 0.5, 1.5]],
  stone_brazier: [[0, 1.2, 0, 0.82, 1.05, 2.6], [0.2, 1.2, 0.1, 0.4, 0.62, 0], [-0.17, 1.2, -0.13, 0.42, 0.7, 0], [-0.05, 1.2, 0.2, 0.34, 0.5, 0]],
  iron_brazier: [[0, 1.06, 0, 0.56, 0.85, 2.3], [0.1, 1.06, -0.1, 0.3, 0.5, 0], [-0.1, 1.06, 0.08, 0.3, 0.46, 0]], hanging_brazier: [[0.85, 1.8, 0, 0.3, 0.5, 1.8], [0.88, 1.8, 0.04, 0.18, 0.3, 0]],
  candle_stand: [[-0.24, 1.24, 0, 0.07, 0.13, 0], [0, 1.3, 0, 0.07, 0.13, 0.5], [0.24, 1.24, 0, 0.07, 0.13, 0]]
};
/* a bed of coals: dark lumps heaped in a bowl with the fire showing between them (cold and grey when the light is out) */
function coalBed(R, lit, m, x, y, z, r) { const hot = lit ? mat(0xff6a18, { basic: true }) : m(0x2a2422), hot2 = lit ? mat(0xffb040, { basic: true }) : m(0x343030), dk = m(lit ? 0x241a16 : 0x2e2a28), rg = GX.rng(Math.round(r * 100) + 5), ico = GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0));
  R(cyl(r * 0.96, r * 0.8, 0.03, 12), lit ? mat(0xd8400c, { basic: true }) : m(0x242020), x, y - 0.03, z);
  for (let i = 0; i < 11; i++) { const a = rg() * 6.283, d = Math.sqrt(rg()) * r * 0.8, s2 = r * (0.14 + rg() * 0.13), o = R(ico, i % 4 === 0 ? hot : i % 7 === 3 ? hot2 : dk, x + Math.cos(a) * d, y + s2 * 0.3 - 0.01, z + Math.sin(a) * d); o.scale.set(s2, s2 * 0.7, s2); o.rotation.set(rg() * 3, rg() * 3, rg() * 3); } }
function lightModel(g, type, m, ghost, on) {
  const wd = m(0x4a3424), wd2 = m(0x6a4a2c), ir = ghost ? GHOST_MAT : mat(0x2e2e32, { metal: 1, rough: 0.55 }), st = m(0x8a847a), st2 = m(0x6e6a62), R = (geo, mt, x, y, z) => { const o = mk(geo, mt, x, y, z); g.add(o); return o; };
  const lit = on && !ghost, fo = mat(0xff7a1a, { basic: true }), fy = mat(0xffd860, { basic: true }), coal = lit ? mat(0xff5010, { basic: true }) : m(0x2a2220), glass = lit ? mat(0xffe0a0, { basic: true }) : m(0x5a5444);
  const flame = (x, y, z, s) => { return;   // (flames are drawn by Flames now)
    const a = R(new THREE.ConeGeometry(0.09 * s, 0.32 * s, 7), fo, x, y + 0.14 * s, z); a.userData.noMerge = true; const b = R(new THREE.ConeGeometry(0.05 * s, 0.2 * s, 6), fy, x, y + 0.1 * s, z); b.userData.noMerge = true; };
  const torch = (x, y, z) => { R(cyl(0.035, 0.03, 0.45, 6), wd2, x, y - 0.2, z); R(cyl(0.07, 0.055, 0.16, 7), m(0x2a2018), x, y + 0.02, z); R(cyl(0.062, 0.07, 0.03, 7), lit ? mat(0xff7a20, { basic: true }) : m(0x1a1410), x, y + 0.105, z); R(cyl(0.074, 0.074, 0.02, 7), m(0x4a3a28), x, y - 0.02, z); };
  if (type === 'torch_pole') { R(cyl(0.06, 0.075, 2.0, 7), wd, 0, 1.0, 0); R(box(0.16, 0.08, 0.16), ir, 0, 1.92, 0); torch(0, 2.12, 0); }
  else if (type === 'twin_torch') { R(cyl(0.08, 0.1, 2.05, 7), wd, 0, 1.02, 0); R(box(1.3, 0.1, 0.1), wd, 0, 1.95, 0); for (const sx of [-1, 1]) { const br = R(box(0.06, 0.5, 0.06), wd2, sx * 0.3, 1.72, 0); br.rotation.z = sx * 0.8; R(box(0.12, 0.06, 0.12), ir, sx * 0.58, 2.02, 0); torch(sx * 0.58, 2.2, 0); } }
  else if (type === 'iron_torch') { R(cyl(0.22, 0.26, 0.06, 10), ir, 0, 0.03, 0); for (let k = 0; k < 3; k++) { const b = R(box(0.03, 1.5, 0.03), ir, Math.cos(k * 2.09) * 0.025, 0.8, Math.sin(k * 2.09) * 0.025); b.rotation.y = k * 0.5; b.rotation.z = 0.03 * (k - 1); }
    for (let k = 0; k < 5; k++) { const a = k / 5 * 6.28, b = R(box(0.02, 0.3, 0.02), ir, Math.cos(a) * 0.09, 1.66, Math.sin(a) * 0.09); b.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3); } R(new THREE.TorusGeometry(0.13, 0.012, 4, 12), ir, 0, 1.8, 0).rotation.x = Math.PI / 2; torch(0, 1.72, 0); }
  else if (type === 'stone_brazier') {   // a carved pedestal: square foot, stepped plinth, a tapered column with a collar, and a deep bowl with a thick lip
    R(box(0.74, 0.14, 0.74), st2, 0, 0.07, 0); R(box(0.6, 0.12, 0.6), st, 0, 0.2, 0); R(cyl(0.2, 0.27, 0.5, 8), st, 0, 0.51, 0); R(cyl(0.25, 0.2, 0.08, 8), st2, 0, 0.8, 0);
    R(cyl(0.52, 0.26, 0.3, 12), st, 0, 0.99, 0); R(cyl(0.56, 0.52, 0.09, 12), st2, 0, 1.17, 0); { const lip = R(new THREE.TorusGeometry(0.5, 0.045, 6, 16), st, 0, 1.21, 0); lip.rotation.x = Math.PI / 2; }
    R(cyl(0.46, 0.44, 0.05, 12), m(0x2a2624), 0, 1.165, 0); coalBed(R, lit, m, 0, 1.2, 0, 0.44); }
  else if (type === 'iron_brazier') { for (let k = 0; k < 3; k++) { const a = k * 2.09, l = R(box(0.04, 0.95, 0.04), ir, Math.cos(a) * 0.24, 0.45, Math.sin(a) * 0.24); l.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25); }
    R(new THREE.TorusGeometry(0.34, 0.025, 5, 16), ir, 0, 1.12, 0).rotation.x = Math.PI / 2; R(new THREE.TorusGeometry(0.2, 0.02, 5, 14), ir, 0, 0.86, 0).rotation.x = Math.PI / 2; for (let k = 0; k < 10; k++) { const a = k / 10 * 6.28, b = R(box(0.025, 0.32, 0.025), ir, Math.cos(a) * 0.27, 0.99, Math.sin(a) * 0.27); b.rotation.set(Math.sin(a) * 0.38, 0, -Math.cos(a) * 0.38); }
    R(cyl(0.28, 0.18, 0.12, 10), ir, 0, 1.0, 0); coalBed(R, lit, m, 0, 1.07, 0, 0.26); }
  else if (type === 'hanging_brazier') { R(box(0.16, 2.6, 0.16), wd, 0, 1.3, 0); R(box(1.1, 0.12, 0.12), wd, 0.5, 2.5, 0); const br = R(box(0.08, 0.6, 0.08), wd2, 0.2, 2.25, 0); br.rotation.z = 0.85;
    for (const [cx, cz] of [[0.72, 0.12], [0.98, 0.12], [0.85, -0.14]]) R(cyl(0.008, 0.008, 0.6, 4), ir, cx, 2.17, cz); R(new THREE.TorusGeometry(0.17, 0.02, 5, 14), ir, 0.85, 1.87, 0).rotation.x = Math.PI / 2;
    for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28; const b = R(box(0.02, 0.2, 0.02), ir, 0.85 + Math.cos(a) * 0.13, 1.78, Math.sin(a) * 0.13); b.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4); } R(cyl(0.13, 0.06, 0.08, 9), ir, 0.85, 1.76, 0); coalBed(R, lit, m, 0.85, 1.81, 0, 0.12); }
  else if (type === 'lamp_post') { R(cyl(0.06, 0.08, 2.1, 7), wd, 0, 1.05, 0); R(box(0.1, 0.1, 0.5), ir, 0, 2.08, 0.18); R(cyl(0.01, 0.01, 0.12, 4), ir, 0, 2.0, 0.4);
    R(box(0.2, 0.26, 0.2), glass, 0, 1.85, 0.4); for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) R(box(0.02, 0.28, 0.02), ir, sx * 0.1, 1.85, 0.4 + sz * 0.1); R(new THREE.ConeGeometry(0.17, 0.12, 4), ir, 0, 2.03, 0.4).rotation.y = Math.PI / 4; R(box(0.22, 0.03, 0.22), ir, 0, 1.71, 0.4); }
  else if (type === 'lamp_stand') { for (let k = 0; k < 3; k++) { const a = k * 2.09, l = R(box(0.03, 0.3, 0.03), wd2, Math.cos(a) * 0.12, 0.12, Math.sin(a) * 0.12); l.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); }
    R(cyl(0.025, 0.03, 1.2, 6), wd2, 0, 0.75, 0); R(cyl(0.12, 0.08, 0.06, 10), m(0xb8863a), 0, 1.36, 0); R(cyl(0.06, 0.08, 0.18, 10), glass, 0, 1.47, 0); }
  else if (type === 'candle_stand') { R(cyl(0.16, 0.2, 0.04, 10), ir, 0, 0.02, 0); R(cyl(0.02, 0.025, 1.05, 6), ir, 0, 0.55, 0); R(box(0.5, 0.02, 0.02), ir, 0, 1.08, 0);
    for (const x of [-0.24, 0, 0.24]) { const y = x ? 1.1 : 1.16; R(cyl(0.035, 0.03, 0.03, 8), ir, x, y, 0); R(cyl(0.02, 0.02, 0.13, 6), m(0xf0e8d0), x, y + 0.08, 0); flame(x, y + 0.15, 0, 0.35); } }
}
function structModel(type, ghost, frac, d) {
  if (SH.BUILDS[type] && ((SH.BUILDS[type].piece && type !== 'guard_post' && type !== 'claim_tower' && type !== 'lookout' && !SH.PENS[type] && !SH.BUILDS[type].prefab && type !== 'house_roof' && type !== 'dock') || type === 'bed')) return pieceModel(type, ghost, frac, d);
  const g = new THREE.Group(); const m = c => ghost ? GHOST_MAT : mat(c);
  if (SH.PENS[type]) { penModel(g, type, m, ghost, d); if (!ghost) mergeGroup(g); return g; }
  if (SH.LIGHTS[type] && type !== 'firefly_lamp') { lightModel(g, type, m, ghost, !(d && d.off)); return g; }
  if (SH.BOATS[type]) { boatModel(g, type, m, 0x7a5232); return g; }
  if (type === 'dock') {   // plank decks on posts, drawn from the same boxes you walk on: pier, steps to the bank, landing, and for a ship dock the head, stairs and stage
    const lv = (d && d.lv) || 1, bx = SH.dockBoxes(lv), wd = m(0x7a5838), wd2 = m(0x86603c), post = m(0x4a3424), dk = m(0x5e4228), H = SH.DOCK.top - SH.DOCK.base;
    for (const b of bx) { const w = b.x1 - b.x0, dp = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, along = dp >= w, n = Math.max(1, Math.round((along ? dp : w) / 0.66));
      for (let k = 0; k < n; k++) g.add(mk(along ? box(w - 0.04, 0.06, dp / n - 0.03) : box(w / n - 0.03, 0.06, dp - 0.04), k % 2 ? wd : wd2, along ? cx : b.x0 + (k + 0.5) * w / n, b.h - 0.03, along ? b.z0 + (k + 0.5) * dp / n : cz));
      if (w * dp > 1.2) for (const sx of [b.x0 + 0.1, b.x1 - 0.1]) { g.add(mk(box(0.14, 0.12, dp), dk, sx, b.h - 0.12, cz)); const np = Math.max(2, Math.round(dp / 2.6) + 1); for (let k = 0; k < np; k++) g.add(mk(cyl(0.11, 0.13, b.h + 0.35, 7), post, sx, (b.h + 0.35) / 2, b.z0 + 0.3 + k * (dp - 0.6) / (np - 1))); }
      else { const lo = Math.max(0, H - 1.2); g.add(mk(box(w, b.h - lo, dp - 0.04), dk, cx, (b.h + lo) / 2 - 0.04, cz)); } }   // a step: boxed in underneath
    { const z1 = -SH.DOCK.len / 2 + SH.DOCK.lens[lv - 1], xs = lv >= 3 ? [-3.5, -1.3, 1.1, 3.5] : [-1.1, 1.1]; for (const sx of xs) g.add(mk(cyl(0.06, 0.07, 0.4, 6), post, sx, (sx < -1.2 && lv >= 3 ? bx[bx.length - 1].h : H) + 0.18, z1 - 0.3)); }   // mooring bollards at the far end
    return g; }
  if (type === 'house_roof') { const mats = []; g.userData.mats = mats; houseRoof(g, (d && d.hw) || 2, (d && d.hd) || 2, (d && d.style) || 'gable', (d && d.rmat) || 'thatch', c => { if (ghost) return GHOST_MAT; const x = new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }); mats.push(x); return x; }, 0); return g; }
  if (SH.BUILDS[type] && SH.BUILDS[type].prefab) { prefabPreview(g, type, m); return g; }
  if (type === 'settle_sign') { const wd = m(0x5a3e26), bd = m(d && d.open ? 0x3a7a3a : 0x7a2a22), tx = m(0xe8dcb0); g.add(mk(box(0.1, 1.3, 0.1), wd, -0.32, 0.65, 0)); g.add(mk(box(0.7, 0.07, 0.07), wd, -0.02, 1.26, 0));
    for (const sx of [-0.18, 0.18]) g.add(mk(cyl(0.006, 0.006, 0.14, 4), m(0x2a2a2a), sx, 1.16, 0)); g.add(mk(box(0.56, 0.3, 0.04), bd, 0, 0.95, 0)); g.add(mk(box(0.4, 0.05, 0.045), tx, 0, 1.0, 0)); g.add(mk(box(0.3, 0.04, 0.045), tx, 0, 0.9, 0)); return g; }
  if (type === 'campfire') {
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; const s = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), m(0x7d7a74), Math.cos(a) * 0.48, 0.07, Math.sin(a) * 0.48); s.scale.set(0.13, 0.09, 0.11); s.rotation.y = a; g.add(s); }
    for (let i = 0; i < 4; i++) { const l = mk(cyl(0.05, 0.06, 0.75, 6), m(0x4a3424), 0, 0.2, 0); l.rotation.set(0.95, i * Math.PI / 2 + 0.4, 0); g.add(l); }
    if (!ghost) { const ash = mk(cyl(0.3, 0.32, 0.02, 10), mat(0x2a2420), 0, 0.01, 0); g.add(ash); const emb = mk(sph(0.14, 8), mat(0xff5a10, { emissive: 0xff4a00 }), 0, 0.06, 0); emb.scale.y = 0.4; emb.visible = false; g.add(emb); g.userData.embers = emb; }
    if (!ghost && d && d.pot) { const ir = mat(0x2a2a2e, { metal: 0.5, rough: 0.6 }); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.28, l = mk(cyl(0.025, 0.025, 1.45, 5), mat(0x4a3424), Math.cos(a) * 0.45, 0.68, Math.sin(a) * 0.45); l.rotation.set(-Math.sin(a) * 0.32, 0, Math.cos(a) * 0.32); g.add(l); }
      const pot = mk(GEOS.potG || (GEOS.potG = new THREE.SphereGeometry(0.26, 12, 8, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65)), ir, 0, 0.62, 0); g.add(pot); g.add(mk(cyl(0.2, 0.2, 0.02, 12), mat(0x7a5a2a, { rough: 0.3 }), 0, 0.74, 0)); g.add(mk(cyl(0.004, 0.004, 0.5, 4), ir, 0, 1.05, 0)); }
  } else if (type === 'brick_kiln') {
    const cl = m(0x9a6a4e), dk = m(0x6a4632);
    const dome = mk(GEOS.kdome || (GEOS.kdome = new THREE.SphereGeometry(0.82, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), cl, 0, 0.32, 0); dome.scale.y = 1.15; g.add(dome); g.add(mk(cyl(0.85, 0.9, 0.34, 14), cl, 0, 0.17, 0));
    g.add(mk(cyl(0.16, 0.2, 0.5, 8), dk, 0, 1.4, 0)); const mouth = mk(box(0.5, 0.42, 0.3), mat(ghost ? 0x9fd0ff : 0x1a1210), 0, 0.3, 0.74); g.add(mouth);
    if (!ghost) { const emb = mk(box(0.42, 0.3, 0.05), mat(0xff6a10, { emissive: 0xff5a00 }), 0, 0.28, 0.86); emb.visible = false; g.add(emb); g.userData.embers = emb; for (let i = 0; i < 6; i++) g.add(mk(box(0.24, 0.07, 0.11), m(0xa4573c), 0.95 + (i % 2) * 0.05, 0.04 + Math.floor(i / 2) * 0.075, -0.3 + (i % 3) * 0.12)); }
    g.userData.smokeY = 1.7;
  } else if (type === 'furnace') {
    const br = m(0xa4573c), dk = m(0x4a3a32);
    g.add(mk(box(1.25, 1.0, 1.25), br, 0, 0.5, 0)); g.add(mk(box(0.95, 0.5, 0.95), br, 0, 1.25, 0)); g.add(mk(cyl(0.22, 0.26, 0.9, 8), br, 0, 1.9, 0));
    for (const y of [0.25, 0.5, 0.75]) g.add(mk(box(1.27, 0.02, 1.27), m(0xb8ad98), 0, y, 0));
    g.add(mk(box(0.5, 0.45, 0.1), mat(ghost ? 0x9fd0ff : 0x140e0c), 0, 0.32, 0.6)); g.add(mk(box(0.8, 0.08, 0.3), dk, 0, 0.06, 0.75));
    if (!ghost) { const emb = mk(box(0.42, 0.36, 0.04), mat(0xff7a1a, { emissive: 0xff6a00 }), 0, 0.32, 0.66); emb.visible = false; g.add(emb); g.userData.embers = emb; }
    g.userData.smokeY = 2.4;
  } else if (type === 'sawhorse') { // two A-frames and a beam; a log lies on it while there is sawing to do
    const wd = m(0x6a4a30); for (const sx of [-0.55, 0.55]) for (const sz of [-1, 1]) { const lg = mk(box(0.07, 0.95, 0.07), wd, sx, 0.44, sz * 0.18); lg.rotation.x = sz * 0.38; g.add(lg); }
    g.add(mk(box(1.4, 0.1, 0.12), wd, 0, 0.86, 0)); for (const sx of [-0.55, 0.55]) g.add(mk(box(0.06, 0.06, 0.45), wd, sx, 0.3, 0));
    if (!ghost && d && d.log) { const l = resourceModel('log_' + d.log); l.position.y = 1.07; l.scale.setScalar(1.05); g.add(l); g.add(mk(box(0.03, 0.18, 0.5), mat(0xa8acb0, { metal: 0.7 }), 0.25, 1.2, 0.05)); }
  } else if (type === 'anvil') {
    const ir = ghost ? GHOST_MAT : mat(0x4a4c52, { metal: 0.6, rough: 0.45 });
    g.add(mk(cyl(0.3, 0.34, 0.55, 10), m(0x5a3f28), 0, 0.27, 0)); g.add(mk(box(0.22, 0.16, 0.2), ir, 0, 0.62, 0)); g.add(mk(box(0.62, 0.12, 0.24), ir, 0, 0.75, 0));
    const horn = mk(cone(0.1, 0.32, 8), ir, 0.45, 0.76, 0); horn.rotation.z = -Math.PI / 2; horn.scale.x = 1.2; g.add(horn);
    if (!ghost) { const hm = mk(cyl(0.015, 0.015, 0.32, 6), mat(0x6a4a30), -0.2, 0.83, 0.18); hm.rotation.z = Math.PI / 2; g.add(hm); g.add(mk(box(0.08, 0.06, 0.06), mat(0x3a3c40), -0.05, 0.83, 0.18)); }
  } else if (type === 'smoke_rack') {
    const wd = m(0x5a3f28); for (const sx of [-0.55, 0.55]) for (const sz of [-1, 1]) { const p = mk(cyl(0.03, 0.035, 1.5, 5), wd, sx, 0.7, sz * 0.18); p.rotation.x = sz * 0.25; g.add(p); }
    for (const y of [1.25, 0.95]) { const r = mk(cyl(0.022, 0.022, 1.2, 5), wd, 0, y, 0); r.rotation.z = Math.PI / 2; g.add(r); }
    if (!ghost) for (let i = 0; i < 4; i++) { const c = mk(box(0.1, 0.22, 0.04), mat(i % 2 ? 0x7a3020 : 0x8a4028, { rough: 0.8 }), -0.38 + i * 0.25, 1.06 - (i % 2) * 0.3, 0); g.add(c); }
    g.userData.smokeY = 1.3;
  } else if (type === 'claim_tower' && ghost) { // a ruined watchtower: a broken stone footing, fallen timbers and rubble; it fills in as materials arrive
    const st = mat(0x7d7870, { rough: 1 }), dk = mat(0x6a645c, { rough: 1 }), wd = mat(0x4a3424, { rough: 1 }), f = frac || 0;
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28, h = 0.25 + ((i * 37) % 7) / 10 + f * 0.9; const b = mk(box(0.62, h, 0.42), i % 3 ? st : dk, Math.cos(a) * 1.05, h / 2, Math.sin(a) * 1.05); b.rotation.y = -a; g.add(b); }
    for (let i = 0; i < 5; i++) { const b = mk(box(rand(1.6, 2.8), 0.18, 0.2), wd, rand(-1.4, 1.4), 0.1 + i * 0.06, rand(-1.6, 1.6)); b.rotation.y = rand(0, 3.14); b.rotation.z = rand(-0.12, 0.12); g.add(b); }
    for (let i = 0; i < 9; i++) { const r = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), st, rand(-2.2, 2.2), 0.08, rand(-2.2, 2.2)); r.scale.setScalar(rand(0.12, 0.28)); g.add(r); }
    if (f > 0.5) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mk(box(0.24, 2 + f * 2, 0.24), wd, sx * 0.85, 1 + f, sz * 0.85));
  } else if (type === 'claim_tower' || type === 'lookout') { towerFrame(g, type, m, ghost);   // a timber tower you can climb: ladder on local +z, railed deck at the height the collision uses
    if (type === 'claim_tower' && !ghost) { const dk = mat(0x3e2c1c), top = SH.TOWERS.claim_tower.deck + 2.0 + 1.6, fm = mat(0x8a8070, { rough: 0.85 }); fm.side = THREE.DoubleSide; g.add(mk(cyl(0.035, 0.035, 1.3, 5), dk, 0, top + 0.5, 0)); const fl = GX.flag(0.85, 0.5, fm); fl.position.set(0, top + 1.1, 0); g.add(fl); g.userData.townFlag = fm; }
  } else if (type === 'guard_post' && ghost) { // a ruined post: charred stumps and fallen timbers
    const ch = mat(0x2a2220, { rough: 1 }), wd = mat(0x4a3424, { rough: 1 }); for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mk(box(0.26, rand(0.4, 1.3), 0.26), ch, sx * 0.95, 0.4, sz * 0.95));
    for (let i = 0; i < 4; i++) { const b = mk(box(rand(1.4, 2.3), 0.16, 0.18), i % 2 ? ch : wd, rand(-0.6, 0.6), 0.1 + i * 0.07, rand(-0.7, 0.7)); b.rotation.y = rand(0, 3.14); b.rotation.z = rand(-0.15, 0.15); g.add(b); }
    const rf = mk(new THREE.ConeGeometry(1.5, 0.7, 4), mat(0x3a2420, { rough: 1 }), 0.4, 0.3, -0.2); rf.rotation.set(0.9, Math.PI / 4, 0.3); g.add(rf);
  } else if (type === 'guard_post') { // a two-storey watchtower with a roofed platform and a ladder
    const wd = m(0x5a4028), dk = m(0x3e2c1c), rf = m(0x6a3a2a);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mk(box(0.24, 4.4, 0.24), dk, sx * 0.95, 2.2, sz * 0.95));
    for (const y of [1.4, 3.1]) { g.add(mk(box(2.3, 0.16, 2.3), wd, 0, y, 0)); for (const [x, z, w, dd] of [[0, 1.1, 2.3, 0.08], [0, -1.1, 2.3, 0.08], [1.1, 0, 0.08, 2.3], [-1.1, 0, 0.08, 2.3]]) g.add(mk(box(w, 0.55, dd), wd, x, y + 0.36, z)); }
    for (const sd of [-1, 1]) { const br = mk(box(0.1, 2.3, 0.1), dk, 0, 2.2, sd * 1.0); br.rotation.x = 0.68 * sd; g.add(br); }
    const roof = mk(new THREE.ConeGeometry(1.95, 1.3, 4), rf, 0, 4.95, 0); roof.rotation.y = Math.PI / 4; g.add(roof);
    for (let i = 0; i < 7; i++) g.add(mk(box(0.5, 0.05, 0.05), wd, 0, 0.3 + i * 0.42, 1.25)); for (const sx of [-0.24, 0.24]) g.add(mk(box(0.05, 3.0, 0.05), wd, sx, 1.5, 1.25));
    if (!ghost) { const fm = mat(0x3a5a8a, { rough: 0.85 }); fm.side = THREE.DoubleSide; g.add(mk(cyl(0.03, 0.03, 1.2, 5), dk, 0, 6.0, 0)); const fl = GX.flag(0.75, 0.45, fm); fl.position.set(0, 6.58, 0); g.add(fl); g.userData.townFlag = fm; }
  } else if (SH.BUILDS[type] && SH.BUILDS[type].furn && type !== 'chest' && !SH.LIGHTS[type]) {
    const wd = m(0x7a5432), dk = m(0x4e3420), leg = (x, z, h, r) => g.add(mk(cyl(r || 0.03, r || 0.03, h, 5), dk, x, h / 2, z));
    if (type === 'chair') { g.add(mk(box(0.46, 0.06, 0.46), wd, 0, 0.45, 0)); for (const [x, z] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) leg(x, z, 0.45); g.add(mk(box(0.46, 0.5, 0.05), wd, 0, 0.74, -0.2)); }
    else if (type === 'stool') { g.add(mk(cyl(0.2, 0.2, 0.05, 10), wd, 0, 0.47, 0)); for (let k = 0; k < 3; k++) { const a = k * 2.09; leg(Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0.46); } }
    else if (type === 'table') { g.add(mk(box(1.25, 0.07, 0.82), wd, 0, 0.77, 0)); for (const [x, z] of [[-0.55, -0.34], [0.55, -0.34], [-0.55, 0.34], [0.55, 0.34]]) leg(x, z, 0.74, 0.045); }
    else if (type === 'nightstand') { g.add(mk(box(0.46, 0.56, 0.4), wd, 0, 0.28, 0)); g.add(mk(box(0.4, 0.01, 0.02), dk, 0, 0.36, 0.205)); g.add(mk(cyl(0.035, 0.035, 0.12, 8), m(0xe8e0c8), 0.1, 0.62, 0)); if (!ghost) g.add(mk(sph(0.022, 6), mat(0xffc860, { emissive: 0xffa020 }), 0.1, 0.7, 0)); }
    else if (type === 'bench') { g.add(mk(box(1.3, 0.06, 0.36), wd, 0, 0.46, 0)); for (const x of [-0.5, 0.5]) g.add(mk(box(0.06, 0.43, 0.32), dk, x, 0.215, 0)); }
    else if (type === 'wardrobe') { g.add(mk(box(0.96, 1.9, 0.56), wd, 0, 0.95, 0)); g.add(mk(box(0.02, 1.7, 0.01), dk, 0, 0.95, 0.285)); for (const x of [-0.06, 0.06]) g.add(mk(box(0.03, 0.12, 0.03), mat(0xd8b850, { metal: 1, rough: 0.4 }), x, 1.0, 0.3)); g.add(mk(box(1.0, 0.06, 0.6), dk, 0, 1.92, 0)); }
    else if (type === 'bookshelf') { g.add(mk(box(0.92, 1.8, 0.05), dk, 0, 0.9, -0.16)); for (const x of [-0.44, 0.44]) g.add(mk(box(0.04, 1.8, 0.36), wd, x, 0.9, 0)); for (let k = 0; k < 5; k++) g.add(mk(box(0.88, 0.035, 0.34), wd, 0, 0.05 + k * 0.42, 0));
      if (!ghost) { const cols = [0x8a2a22, 0x2a4a7a, 0x3a6a3a, 0x7a5a2a, 0x5a3a6a]; for (let k = 0; k < 4; k++) for (let i = 0; i < 7; i++) { if ((i * 7 + k * 3) % 5 === 0) continue; const h = 0.26 + ((i * 13 + k * 7) % 5) * 0.025; g.add(mk(box(0.09, h, 0.24), m(cols[(i + k * 2) % 5]), -0.33 + i * 0.11, 0.07 + k * 0.42 + h / 2, 0)); } } }
    else if (type === 'rug') { g.add(mk(box(1.6, 0.015, 1.1), m(0x8a3a2a), 0, 0.01, 0)); g.add(mk(box(1.3, 0.018, 0.8), m(0xc89a4a), 0, 0.012, 0)); g.add(mk(box(1.1, 0.02, 0.6), m(0x6a2a22), 0, 0.014, 0)); }
  } else if (type === 'wagon') {
    const wd = m(0x8a6038), dk = m(0x5a3c22), ir = ghost ? GHOST_MAT : mat(0x3a3a3e, { metal: 1, rough: 0.5 });
    g.add(mk(box(1.1, 0.08, 1.8), wd, 0, 0.62, 0)); for (const sx of [-1, 1]) g.add(mk(box(0.06, 0.34, 1.8), wd, sx * 0.52, 0.83, 0)); for (const sz of [-1, 1]) g.add(mk(box(1.1, 0.34, 0.06), wd, 0, 0.83, sz * 0.87));
    for (const sz of [-0.6, 0, 0.6]) for (const sx of [-1, 1]) g.add(mk(box(0.08, 0.4, 0.08), dk, sx * 0.55, 0.82, sz));
    const wheels = []; for (const [sx, sz] of [[-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6]]) { const wh = new THREE.Group(); wh.position.set(sx * 0.64, 0.34, sz); const rim = mk(cyl(0.34, 0.34, 0.07, 14), dk); rim.rotation.z = Math.PI / 2; wh.add(rim); const tyre = mk(cyl(0.345, 0.345, 0.05, 14), ir); tyre.rotation.z = Math.PI / 2; wh.add(tyre); for (let k = 0; k < 3; k++) { const sp = mk(box(0.04, 0.62, 0.05), wd); sp.rotation.x = k * Math.PI / 3; wh.add(sp); } g.add(wh); wheels.push(wh); }
    for (const sz of [-0.6, 0.6]) { const ax = mk(cyl(0.04, 0.04, 1.36, 6), ir, 0, 0.34, sz); ax.rotation.z = Math.PI / 2; g.add(ax); }
    const tg = mk(box(0.08, 0.07, 1.25), dk, 0, 0.47, 1.45); tg.rotation.x = 0.1; g.add(tg); g.add(mk(box(0.7, 0.06, 0.07), dk, 0, 0.41, 2.02));
    if (!ghost) { g.add(mk(box(0.9, 0.18, 0.5), m(0x9a8a6a), 0, 0.75, -0.35)); g.userData.wheels = wheels; }
  } else if (type === 'sawmill') {
    const wd = m(0x7a5432), dk = m(0x4e3420), ir = mat(0x8a8a90, { metal: 1, rough: 0.4 }); g.add(mk(box(1.8, 0.1, 0.8), wd, 0, 0.85, 0)); for (const [x, z] of [[-0.8, -0.32], [0.8, -0.32], [-0.8, 0.32], [0.8, 0.32]]) g.add(mk(box(0.1, 0.85, 0.1), dk, x, 0.42, z));
    const bl = mk(cyl(0.38, 0.38, 0.02, 24), ir, 0.1, 0.95, 0); bl.rotation.x = Math.PI / 2; g.add(bl); g.add(mk(box(0.06, 0.5, 0.06), dk, 0.1, 0.6, 0.2)); g.add(mk(cyl(0.3, 0.3, 0.06, 14), dk, 0.1, 0.35, 0.36)); if (!ghost) g.add(mk(box(1.2, 0.06, 0.24), m(0xa8804e), -0.3, 0.93, -0.18));
  } else if (type === 'firefly_lamp') {   // a glass jar with a wooden lid, fireflies drifting and blinking inside
    const gl = ghost ? GHOST_MAT : new THREE.MeshStandardMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.3, roughness: 0.08, depthWrite: false }); const jar = mk(cyl(0.075, 0.075, 0.17, 12), gl, 0, 0.085, 0); jar.userData.noMerge = true; jar.castShadow = false; g.add(jar); g.add(mk(cyl(0.062, 0.062, 0.026, 12), m(0x8a6a44), 0, 0.183, 0)); g.add(mk(cyl(0.078, 0.078, 0.012, 12), m(0x9ab0b8), 0, 0.006, 0));
    if (!ghost && !(d && d.off)) { const P = []; g.userData.pulse = P; const rg = GX.rng(77 + ((d && d.id) || 0));
      for (let i = 0; i < 6; i++) { const mm = new THREE.MeshBasicMaterial({ color: 0xdcff66, transparent: true, opacity: 1, toneMapped: false }); P.push({ m: mm, a: 1, w: 1.2 + rg() * 1.6, ph: rg() * 6.28 }); const o = new THREE.Mesh(sph(0.011, 6), mm); o.position.set((rg() - 0.5) * 0.09, 0.03 + rg() * 0.12, (rg() - 0.5) * 0.09); o.userData.noMerge = true; g.add(o); }
      const hm = new THREE.SpriteMaterial({ map: GX.tex('glowdot'), color: 0xc8f060, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }); P.push({ m: hm, a: 0.55, w: 0.8, ph: 1 }); const h = new THREE.Sprite(hm); h.scale.setScalar(0.6); h.position.y = 0.09; g.add(h); }
  } else if (type === 'waystone' || (type === 'guildstone' && d && d.way)) {   // a broken runic gate: a ring of carved stone on a stepped plinth, a piece of it fallen, its runes alight; a film of light hangs in it once you know it
    const st = m(0x8f8b83).clone(), st2 = m(0x77736c).clone(), wild = type === 'waystone', glow = ghost ? GHOST_MAT : new THREE.MeshBasicMaterial({ color: wild ? 0x7fd8ff : 0x9fb8ff, transparent: true, opacity: 1, toneMapped: false }), P = []; if (!ghost) { g.userData.pulse = P; P.push({ m: glow, a: 1, w: 0.9, ph: (d && d.id || 0) % 6, lo: 0.6 }); }
    if (st.emissive) { st.emissive.setHex(0x161b20); st2.emissive.setHex(0x12161a); } g.add(mk(cyl(1.25, 1.4, 0.18, 10), st2, 0, 0.09, 0)); g.add(mk(cyl(1.0, 1.15, 0.16, 10), st, 0, 0.26, 0)); const R0 = 1.15, cy = 0.34 + R0 + 0.12, N = 14;
    for (let i = 0; i < N; i++) { if (i === 11 || (wild && i === 4)) continue; const a = i / N * Math.PI * 2 + 0.22, seg = mk(box(0.34, 0.56, 0.3), i % 2 ? st : st2, Math.sin(a) * R0, cy - Math.cos(a) * R0, 0); seg.rotation.z = a; g.add(seg);
      const rn = mk(box(0.13, 0.27, 0.02), glow, Math.sin(a) * R0, cy - Math.cos(a) * R0, 0.16); rn.rotation.z = a + (i % 3) * 0.5; rn.userData.noMerge = true; g.add(rn); const rb = mk(box(0.2, 0.07, 0.02), glow, Math.sin(a) * R0, cy - Math.cos(a) * R0, -0.16); rb.rotation.z = a; rb.userData.noMerge = true; g.add(rb); }
    { const f = mk(box(0.34, 0.56, 0.3), st, 1.5, 0.2, 0.7); f.rotation.set(0.3, 0.8, 1.4); g.add(f); if (wild) { const f2 = mk(box(0.34, 0.5, 0.3), st2, -1.4, 0.18, -0.6); f2.rotation.set(1.2, 0.3, 0.4); g.add(f2); } }
    for (const sd of [-1, 1]) g.add(mk(box(0.3, 0.5, 0.4), st2, sd * 0.62, 0.55, 0));
    if (!ghost) { const fm = new THREE.MeshBasicMaterial({ color: wild ? 0x58c8ff : 0x8a9cff, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), film = new THREE.Mesh(new THREE.CircleGeometry(R0 - 0.2, 24), fm); film.position.set(0, cy, 0); film.userData.noMerge = true; film.visible = false; g.add(film); g.userData.wayFilm = film; g.userData.wayKey = wild ? d.wkey : 'g' + d.id; P.push({ m: fm, a: 0.42, w: 1.7, ph: 2, lo: 0.55 }); }
    if (!wild) { g.add(mk(box(0.5, 0.9, 0.26), m(0x6a665e), 0, 0.79, -0.5)); }
  } else if (type === 'alchemist_station') {   // a heavy bench with alembics and coloured flasks, a little brazier under a copper pot, and a shelf of bottles behind
    const wd = m(0x5a3e26), wd2 = m(0x3e2a1a), cu = m(0xb87333, { rough: 0.4, metal: 0.8 }), gl = c2 => new THREE.MeshStandardMaterial({ color: c2, transparent: true, opacity: 0.75, roughness: 0.1, emissive: c2, emissiveIntensity: 0.35 });
    g.add(mk(box(1.7, 0.1, 0.8), wd, 0, 0.86, 0)); for (const [px, pz] of [[-0.75, -0.32], [0.75, -0.32], [-0.75, 0.32], [0.75, 0.32]]) g.add(mk(box(0.1, 0.82, 0.1), wd2, px, 0.41, pz)); g.add(mk(box(1.6, 0.06, 0.7), wd2, 0, 0.3, 0));
    g.add(mk(box(1.7, 0.9, 0.08), wd2, 0, 1.36, -0.38)); g.add(mk(box(1.6, 0.05, 0.22), wd, 0, 1.3, -0.26)); g.add(mk(box(1.6, 0.05, 0.22), wd, 0, 1.62, -0.26));
    const cols = [0x4ad0ff, 0xff5a8a, 0x8aff5a, 0xffc040, 0xb070ff, 0xff7a30]; for (let k = 0; k < 6; k++) { const b = mk(cyl(0.05, 0.06, 0.16, 6), gl(cols[k]), -0.62 + k * 0.25, k % 2 ? 1.72 : 1.4, -0.26); g.add(b); g.add(mk(cyl(0.02, 0.02, 0.05, 5), wd2, -0.62 + k * 0.25, (k % 2 ? 1.72 : 1.4) + 0.1, -0.26)); }
    g.add(mk(cyl(0.16, 0.12, 0.12, 8), m(0x2a2a2e), -0.45, 0.97, 0.05)); g.add(mk(sph(0.17, 8), cu, -0.45, 1.16, 0.05)); const neck = mk(cyl(0.03, 0.05, 0.42, 6), cu, -0.2, 1.3, 0.05); neck.rotation.z = -1.1; g.add(neck); g.add(mk(sph(0.11, 8), gl(0x4ad0ff), 0.08, 1.02, 0.05));
    g.add(mk(sph(0.13, 8), gl(0xb070ff), 0.45, 1.04, 0.1)); g.add(mk(cyl(0.03, 0.03, 0.16, 6), gl(0xb070ff), 0.45, 1.2, 0.1)); g.add(mk(cyl(0.07, 0.09, 0.07, 8), m(0x8a8478), 0.66, 0.95, -0.12)); g.add(mk(box(0.24, 0.03, 0.32), m(0xd8ccb0), 0.2, 0.93, -0.2));
  } else if (type === 'mine_shaft') {   // a timbered pit-head: four posts and a roof beam with a windlass and rope over a black hole ringed with stone, and a ladder going down
    const wd = m(0x6a4a2c), wd2 = m(0x4e3620), st2 = m(0x6e6a64), hole = ghost ? GHOST_MAT : new THREE.MeshBasicMaterial({ color: 0x020202 });
    const pit = mk(cyl(0.95, 0.95, 0.06, 14), hole, 0, 0.05, 0); g.add(pit); for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283, b = mk(box(0.5, 0.3, 0.34), st2, Math.cos(a) * 1.12, 0.15, Math.sin(a) * 1.12); b.rotation.y = -a + Math.PI / 2; g.add(b); }
    for (const [px, pz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) g.add(mk(box(0.2, 2.5, 0.2), wd, px, 1.25, pz)); for (const pz of [-1.1, 1.1]) g.add(mk(box(2.5, 0.2, 0.22), wd2, 0, 2.5, pz)); for (const px of [-1.1, 1.1]) g.add(mk(box(0.22, 0.2, 2.5), wd2, px, 2.5, 0));
    const drum = mk(cyl(0.16, 0.16, 2.0, 8), wd, 0, 1.5, 0); drum.rotation.z = Math.PI / 2; g.add(drum); for (const px of [-1.0, 1.0]) g.add(mk(box(0.14, 1.5, 0.14), wd2, px, 0.75, 0)); g.add(mk(cyl(0.025, 0.025, 1.45, 5), m(0xb8a070), 0.2, 0.75, 0));
    for (const px of [-0.2, 0.2]) g.add(mk(box(0.06, 1.3, 0.06), wd2, px - 0.4, 0.5, 0.62)); for (let k = 0; k < 4; k++) g.add(mk(box(0.46, 0.05, 0.05), wd2, -0.4, 0.15 + k * 0.3, 0.62));
    const roof = mk(box(2.9, 0.1, 2.9), wd2, 0, 2.68, 0); g.add(roof);
  } else if (type === 'death_totem') {   // a carved post with a skull set on it, feathers and bone charms, and a thin pale light rising from it so its owner can find it
    const wd = m(0x4a3524), wd2 = m(0x6a4c30), bone = m(0xd8d0bc), glow = new THREE.MeshBasicMaterial({ color: 0x8fffd8 }), beam = new THREE.MeshBasicMaterial({ color: 0x8fffd8, transparent: true, opacity: 0.16, depthWrite: false });
    for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283, b = mk(sph(0.14, 6), m(0x5a5852), Math.cos(a) * 0.3, 0.06, Math.sin(a) * 0.3); b.scale.y = 0.6; g.add(b); }
    g.add(mk(cyl(0.11, 0.15, 1.5, 6), wd, 0, 0.75, 0)); for (const y of [0.45, 0.8, 1.15]) g.add(mk(cyl(0.165, 0.165, 0.07, 6), wd2, 0, y, 0));
    const arm = mk(cyl(0.045, 0.045, 0.9, 5), wd2, 0, 1.22, 0); arm.rotation.z = Math.PI / 2; g.add(arm); for (const sx of [-1, 1]) { const f = mk(box(0.07, 0.32, 0.02), m(sx < 0 ? 0xb03a32 : 0xe8e0d0), sx * 0.4, 1.03, 0); f.rotation.z = sx * 0.2; g.add(f); g.add(mk(sph(0.04, 5), bone, sx * 0.27, 1.12, 0)); }
    const sk = mk(sph(0.19, 8), bone, 0, 1.66, 0); sk.scale.set(1, 1.05, 1.1); g.add(sk); g.add(mk(box(0.2, 0.12, 0.2), bone, 0, 1.5, 0.03)); for (const sx of [-1, 1]) g.add(mk(sph(0.045, 6), glow, sx * 0.075, 1.67, 0.17));
    if (!ghost) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.22, 9, 8, 1, true), beam); b.position.y = 6.3; g.add(b); }
  } else if (type === 'guildstone') {   // a weathered standing stone in a ring of footing stones, cut with runes that glow blue and fade in and out, each in its own time
    const st = m(0x6a6763), dk = m(0x47443f), R0 = 0.36, R1 = 0.19, HT = 2.3, rg = GX.rng(4242);
    g.add(mk(cyl(0.66, 0.74, 0.14, 8), dk, 0, 0.07, 0));
    for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283 + 0.3, b = mk(ghost ? sph(1, 6) : GX.boulder(20 + k), ghost ? GHOST_MAT : dk, Math.cos(a) * 0.6, 0.12, Math.sin(a) * 0.6); const q = 0.15 + rg() * 0.09; b.scale.set(q, q * 0.7, q); b.rotation.y = rg() * 6; g.add(b); }
    const stone = new THREE.Group(); stone.rotation.set(0.03, 0.4, -0.045); g.add(stone);
    { const cg = new THREE.CylinderGeometry(R1, R0, HT, 6, 5).toNonIndexed(), p = cg.attributes.position, seen = new Map(); for (let i = 0; i < p.count; i++) { const key = p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3); let o = seen.get(key); if (!o) { const top = p.getY(i) > HT / 2 - 0.01; seen.set(key, o = [(rg() - 0.5) * 0.05, top ? (rg() - 0.3) * 0.22 : (rg() - 0.5) * 0.04, (rg() - 0.5) * 0.05]); } p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]); } cg.computeVertexNormals(); stone.add(mk(cg, st, 0, HT / 2 + 0.12, 0)); }
    if (!ghost) { const tex = GX.runeTex(), P = []; g.userData.pulse = P;
      const glow = (geo, a) => { const mm = new THREE.MeshBasicMaterial({ map: tex, color: 0x6cc4ff, transparent: true, opacity: a, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }); P.push({ m: mm, a, w: 0.5 + rg() * 0.9, ph: rg() * 6.283 }); const o = new THREE.Mesh(geo, mm); o.userData.noMerge = true; return o; };
      for (const f of [0, 1, 2, 3, 4, 5]) { const th = (f + 0.5) * Math.PI / 3, n = f % 2 ? 4 : 5; for (let i = 0; i < n; i++) { const y = 0.42 + i * (f % 2 ? 0.42 : 0.36) + (f % 2 ? 0.15 : 0), rr = (R0 + (R1 - R0) * (y / HT)) * Math.cos(Math.PI / 6) + 0.018, o = glow(GX.runeGeo((f * 3 + i * 5) % 8), 0.95); const sc = 0.8 + 0.5 * (1 - y / HT); o.scale.set(sc, sc * 1.15, 1); o.position.set(Math.sin(th) * rr, y + 0.12, Math.cos(th) * rr); o.rotation.set(0, th, 0); o.rotateX(-Math.atan2(R0 - R1, HT)); stone.add(o); } }
      const ring = glow(new THREE.RingGeometry(0.5, 0.7, 28), 0.5); ring.material.map = null; ring.rotation.x = -Math.PI / 2; ring.position.y = 0.155; P[P.length - 1].w = 0.45; g.add(ring); }
  } else if (type === 'town_banner') {
    g.add(mk(cyl(0.05, 0.06, 3.2, 6), m(0x5a3f28), 0, 1.6, 0)); { const arm = mk(cyl(0.025, 0.025, 1.1, 5), m(0x5a3f28), 0.5, 3.0, 0); arm.rotation.z = Math.PI / 2; g.add(arm); }
    if (ghost) g.add(mk(box(0.9, 1.3, 0.02), m(0x8a2a22), 0.5, 2.3, 0)); else { const fl = GX.flag(0.9, 1.3, 0x8a2a22, 7, true); fl.position.set(0.5, 2.95, 0); g.add(fl); const em = GX.flag(0.42, 0.42, 0xd8b850, 4, true); em.position.set(0.5, 2.72, 0.025); g.add(em); }   // the banner and its gold badge hang from the bar and swing with the wind
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28; const st = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), m(0x7d7a74), Math.cos(a) * 0.3, 0.06, Math.sin(a) * 0.3); st.scale.set(0.1, 0.08, 0.1); g.add(st); }
  } else if (type === 'stick_barrel' || type === 'rock_box' || type === 'log_pallet' || type === 'chest') {
    const B = SH.BUILDS[type], n = d && d.inv ? SH.storeUsed(B, d.inv) : 0, f = ghost ? 0 : n / SH.storeCap(B);
    if (type === 'stick_barrel') { g.add(mk(cyl(0.36, 0.32, 0.95, 12), m(0x7a5a38), 0, 0.475, 0)); for (const y of [0.18, 0.78]) g.add(mk(cyl(0.37, 0.37, 0.05, 12, true), m(0x3a3a3e), 0, y, 0)); for (let i = 0; i < Math.ceil(f * 14); i++) { const a = i * 2.4, r = 0.08 + (i % 3) * 0.08, st = mk(cyl(0.02, 0.025, 0.9, 5), mat(0x6a4a30), Math.cos(a) * r, 0.9, Math.sin(a) * r); st.rotation.set(Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2); g.add(st); } }
    else if (type === 'rock_box') { g.add(mk(box(0.9, 0.1, 0.9), m(0x8a6a44), 0, 0.05, 0)); for (const [x, z, w, dd] of [[0, 0.42, 0.9, 0.06], [0, -0.42, 0.9, 0.06], [0.42, 0, 0.06, 0.9], [-0.42, 0, 0.06, 0.9]]) g.add(mk(box(w, 0.5, dd), m(0x7a5a38), x, 0.3, z)); for (let i = 0; i < Math.ceil(f * 12); i++) { const s2 = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), mat(0x8a8780, { rough: 0.95 }), -0.25 + (i % 3) * 0.25, 0.18 + Math.floor(i / 9) * 0.14, -0.25 + (Math.floor(i / 3) % 3) * 0.25); s2.scale.set(0.13, 0.1, 0.12); g.add(s2); } }
    else if (type === 'log_pallet') { g.add(mk(box(1.8, 0.12, 1.2), m(0x8a6a44), 0, 0.06, 0)); for (const x of [-0.85, 0.85]) g.add(mk(box(0.1, 0.5, 1.2), m(0x6a4a2a), x, 0.3, 0)); const nl = ghost ? 0 : n; for (let i = 0; i < nl; i++) { const row = Math.floor(i / 4), col = i % 4; const lg = mk(cyl(0.16, 0.17, 1.6, 9), mat(0x5a3f28, { rough: 1 }), 0, 0.28 + row * 0.3, -0.45 + col * 0.3 + (row % 2) * 0.15); lg.rotation.z = Math.PI / 2; g.add(lg); } }
    else { const ch = resourceModel('chest'); if (ghost) ch.traverse(o => { if (o.isMesh) o.material = GHOST_MAT; }); g.add(ch); }
  } else if (type === 'stockpile') {
    g.add(mk(box(1.3, 0.12, 1.0), m(0x8a6a44), 0, 0.06, 0)); for (const x of [-0.6, 0.6]) g.add(mk(box(0.08, 0.7, 1.0), m(0x6a4a2a), x, 0.4, 0));
    if (!ghost && d && d.inv) { const n = Object.values(d.inv).reduce((a, k) => a + k, 0), ids = Object.keys(d.inv).filter(k => !/seed/.test(k)).slice(0, 6);
      for (let i = 0; i < Math.min(9, Math.ceil(n / 6)); i++) { const id = ids[i % Math.max(1, ids.length)]; if (!id) break; const o = resourceModel(id); o.position.set(-0.35 + (i % 3) * 0.35, 0.14 + Math.floor(i / 3) * 0.12, -0.25 + (i % 2) * 0.4); o.scale.setScalar(1.6); g.add(o); } }
  } else if (type === 'crafting_table') {
    const top = mk(box(1.25, 0.08, 0.72), m(0x9a7448), 0, 0.82, 0); g.add(top);
    for (const [x, z] of [[-0.55, -0.28], [0.55, -0.28], [-0.55, 0.28], [0.55, 0.28]]) g.add(mk(box(0.09, 0.8, 0.09), m(0x6a4a2a), x, 0.4, z));
    g.add(mk(box(1.1, 0.06, 0.06), m(0x6a4a2a), 0, 0.25, -0.28)); g.add(mk(box(1.1, 0.06, 0.06), m(0x6a4a2a), 0, 0.25, 0.28));
    if (!ghost) { const ax = weaponModel('stone_axe'); ax.rotation.set(Math.PI / 2, 0, 0.6); ax.position.set(-0.25, 0.88, 0.05); g.add(ax); const fb = resourceModel('fiber'); fb.position.set(0.35, 0.87, -0.1); g.add(fb); g.add(mk(box(0.3, 0.12, 0.2), mat(0x7d7a74), 0.25, 0.92, 0.15)); }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = !ghost; o.receiveShadow = !ghost; } });
  return g;
}
/* a tower or guard post is some thirty posts, rails and planks: fold them into one mesh per look (the roof's fading pieces apart from the rest; the flag is left alone) */
function foldObj(obj, roofSet) {
  try { if (!canMerge()) return; obj.updateMatrixWorld(true); const inv = obj.matrixWorld.clone().invert(), by = new Map();
    obj.traverse(o => { const m = o.material; if (!o.isMesh || o.instanceMatrix || o.children.length || !o.visible || !m || Array.isArray(m) || m === obj.userData.townFlag || o.geometry.morphAttributes.position) return; const mk0 = mergeKey(m); if (mk0 == null) return;
      const k = (roofSet && roofSet.has(m) ? 'r' : 'b') + mk0 + '#' + m.color.getHex() + (o.castShadow ? 'c' : '') + (o.receiveShadow ? 'r' : ''); let L = by.get(k); if (!L) by.set(k, L = []); L.push(o); });
    for (const L of by.values()) { if (L.length < 2) continue; const geo = bakeGeos(L.map(o => ({ geo: o.geometry, m: inv.clone().multiply(o.matrixWorld), color: o.material.color })), false), mesh = new THREE.Mesh(geo, L[0].material); mesh.castShadow = L[0].castShadow; mesh.receiveShadow = L[0].receiveShadow; for (const o of L) o.parent.remove(o); obj.add(mesh); }
  } catch (e) { console.warn('merge skipped', e); }
}
/* towers fade like trees when they stand between the camera and you; climb onto the deck and the roof turns see-through */
const TowerFade = {
  list: new Map(),
  add(s, obj) {
    const T = SH.TOWERS[s.type], topY = T.deck + (s.type === 'claim_tower' ? 2.0 : 1.1), clones = new Map(), body = [], roof = [];
    // the roof pieces (the beam frame under it, the shingles, the spire, the flag) get their own copies of the materials, so they fade apart from the posts and rails
    obj.traverse(o => { if (!o.isMesh || !o.material || Array.isArray(o.material)) return; const up = o.position.y >= topY - 0.1, k = (up ? 'r' : 'b') + o.material.uuid; let c = clones.get(k);
      if (!c) { c = o.material.clone(); clones.set(k, c); (up ? roof : body).push(c); if (o.material === obj.userData.townFlag) obj.userData.townFlag = c; } o.material = c; });
    foldObj(obj, new Set(roof));
    this.list.set(s.id, { s, obj, h: topY + 1.6, half: T.half, body, roof, fb: 1, fr: 1 });
  },
  set(mats, f) { for (const m of mats) { m.opacity = f; m.transparent = f < 0.999; m.depthWrite = f > 0.95; } },
  update(dt) {
    const c = me(); if (!c) return; const px = c.pos.x, pz = c.pos.z, cy = G.camYaw || 0, dx = Math.sin(cy), dz = Math.cos(cy), k = Math.min(1, dt * 7), py = Net.localY || 0;
    for (const [id, e] of this.list) {
      const s = Structs.map.get(id); if (!s || s.obj !== e.obj) { this.list.delete(id); continue; }
      const rx = s.x - px, rz = s.z - pz; if (Math.abs(rx) > 30 || Math.abs(rz) > 30) { if (e.fb === 1 && e.fr === 1) continue; }
      const along = rx * dx + rz * dz, lat = Math.abs(rx * dz - rz * dx), onDeck = Math.abs(rx) < e.half + 0.3 && Math.abs(rz) < e.half + 0.3 && py > (s.y || 0) + SH.TOWERS[s.type].deck - 0.5;
      const hides = !onDeck && along > -0.8 && along < (e.h - 1.2) / 1.57 + 1.0 && lat < e.half * 1.414 + 0.6;   // the same test trees use
      const tb = hides ? 0.25 : 1, tr = onDeck ? 0.08 : hides ? 0.25 : 1;
      if (e.fb !== tb) { e.fb += (tb - e.fb) * k; if (Math.abs(tb - e.fb) < 0.01) e.fb = tb; this.set(e.body, e.fb); }
      if (e.fr !== tr) { e.fr += (tr - e.fr) * k; if (Math.abs(tr - e.fr) < 0.01) e.fr = tr; this.set(e.roof, e.fr); }
    }
  }
};
const GHOST_MAT = new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.35, depthWrite: false });
const Structs = {
  map: new Map(), shipFurn: new Set(), pulsers: new Set(),
  /* a ship's bunks and chests follow it; you only reach them from the same deck */
  placeShip(beast) {
    const below = Net.deck && Net.deck.lvl === 1 && (Net.chars.get(Net.deck.id) || {}).c === beast, h = beast, sn = Math.sin(h.yaw), co = Math.cos(h.yaw), big = !!SH.BOATS[h.sp].deck;
    for (const s of this.shipFurn) { const e = Net.chars.get(s.ship); if (!e || e.c !== beast) continue; s.x = h.pos.x + s.lx * co + s.lz * sn; s.z = h.pos.z - s.lx * sn + s.lz * co; s.y = SH.WL + (s.ly != null ? s.ly : SH.boatDeckY(h.sp, s.lvl)); s.rot = h.yaw + s.lrot;
      if (s.real) { s.obj.position.set(s.x, s.y + (typeof Sea !== 'undefined' ? Sea.lift(h, s.lx, s.lz) : 0), s.z); s.obj.rotation.y = s.rot; s.obj.visible = h.state !== 'dead' && (!big || (s.lvl === 1 ? !!below : !below)); } } },
  /* things built aboard a ship get in the way on its decks: [x, z, radius, level] */
  shipExtras(id) { const L = []; for (const s of this.shipFurn) if (s.ship === id && s.user) L.push([s.lx, s.lz, Math.max(0.3, s.r * 0.8), s.lvl]); return L; },
  /* runes and other marks that fade in and out */
  pulse() { if (!this.pulsers.size) return; const t = G.time; for (const o of this.pulsers) for (const q of o.userData.pulse) { const lo = q.lo == null ? 0.1 : q.lo; q.m.opacity = q.a * (lo + (1 - lo) * Math.pow(0.5 + 0.5 * Math.sin(t * q.w + q.ph), 1.7)); } },
  sees(s) { return s.ship === undefined || (Net.deck && Net.deck.id === s.ship && Net.deck.lvl === s.lvl) || (s.ly != null && Net.mountId === s.ship); },
  clear() { for (const s of [...this.map.values()]) this.drop(s); this.map.clear(); },
  load(list) { this.clear(); for (const d of list) this.set(d); },
  set(d) {
    let s = this.map.get(d.id); const B = SH.BUILDS[d.type]; if (!B) return;
    if (d.ship !== undefined) {   // aboard a ship: placed with it every frame. A galleon's own bunks and chests are part of its model; a small boat's chest and anything built aboard are drawn on their own
      const real = !!d.user || d.ly != null, fr = d.built ? 1 : Object.keys(B.needs).reduce((a, k) => a + Math.min(B.needs[k], (d.have || {})[k] || 0), 0) / Math.max(1, Object.values(B.needs).reduce((a, n) => a + n, 0)), mk2 = 'ship' + (real ? (d.built ? 1 : 0) + ':' + fr.toFixed(2) + (SH.LIGHTS[d.type] ? (d.off ? 0 : 1) : '') : '');
      if (s && s.mkey !== mk2) { this.drop(s); s = null; }
      if (!s) { const obj = real ? structModel(d.type, !d.built, fr, d) : new THREE.Object3D(); if (real) { scene.add(obj); if (obj.userData.pulse) this.pulsers.add(obj); } s = { id: d.id, type: d.type, obj, cols: [], piece: d.type === 'bed', mkey: mk2, real, r: B.r, x: d.x, z: d.z, y: d.y || 0 }; this.map.set(d.id, s); this.shipFurn.add(s); }
      Object.assign(s, { built: !!d.built, user: d.user || 0, ly: d.ly, ship: d.ship, lvl: d.lvl, lx: d.lx, lz: d.lz, lrot: d.lrot, owner: d.owner, perm: d.perm || null, inv: d.inv || null, xi: d.xi || null, og: d.og || null, bh: d.bh || '', slots: d.slots || [], have: d.have || {}, fuel: d.fuel || 0, gname: d.gname, at: performance.now() / 1000 }); if (UI.storeId === s.id) UI.renderStore(); return; }
    const piece = !!(B.piece || d.type === 'bed');
    const frac = d.built ? 1 : Object.keys(B.needs).reduce((a, k) => a + Math.min(B.needs[k], (d.have || {})[k] || 0), 0) / Object.values(B.needs).reduce((a, n) => a + n, 0);
    const mkey = d.type === 'guildstone' ? 'gs' + (d.way ? 1 : 0) : d.type === 'dock' ? 'dk' + (d.lv || 1) : d.type === 'settle_sign' ? 'S' + (d.open ? 1 : 0) : SH.BUILDS[d.type].shape === 'window' ? 'w' + (d.shut ? 1 : 0) : SH.LIGHTS[d.type] ? 'L' + (d.off ? 0 : 1) : SH.PENS[d.type] ? 'pen' + (d.pen && Object.keys(d.pen.food || {}).length ? 1 : 0) + Math.min(5, (d.pen && d.pen.eggs) || 0) : d.type === 'sawhorse' ? (d.log || '') : d.type === 'farm_plot' ? (d.crop || '') + ':' + Math.floor((d.g || 0) * 4) + ':' + (d.wet ? 1 : 0) : d.type === 'campfire' ? (d.pot ? 'pot' : '') : SH.BUILDS[d.type] && SH.BUILDS[d.type].store && d.type !== 'stockpile' ? 'n' + Math.ceil((d.inv ? Object.values(d.inv).reduce((a, k) => a + k, 0) : 0) / (SH.BUILDS[d.type].store.cap / 6)) : d.type === 'stockpile' && d.inv ? Object.keys(d.inv).join(',') + ':' + Math.ceil(Object.values(d.inv).reduce((a, k) => a + k, 0) / 6) : '';
    if (s && (s.built !== !!d.built || s.mkey !== mkey || (piece && !d.built && Math.abs(frac - s.frac) > 1e-3))) { this.drop(s); s = null; }
    if (!s) {
      const obj = structModel(d.type, !d.built, frac, d); if (obj.userData.pulse) this.pulsers.add(obj); obj.position.set(d.x, d.y || 0, d.z); obj.rotation.y = SH.quarterTurn(d.type) ? SH.towerRot(d.rot) : d.rot || 0; scene.add(obj);
      s = { id: d.id, type: d.type, mkey, x: d.x, y: d.y || 0, z: d.z, r: B.r, obj, built: !!d.built, piece, frac, slot: d.slot, rot: d.rot || 0, cols: [], doorAng: d.open ? -1.6 : 0 };
      if (SH.TOWERS[d.type] && d.built) TowerFade.add(s, obj); else if (d.type === 'guard_post' && d.built) foldObj(obj, null);
      if (s.built && !piece && !d.haul) s.col = Col.add({ x: d.x, z: d.z, r: B.r, h: (d.y || 0) + B.h, top: (d.y || 0) + B.h, standR: d.type === 'crafting_table' || d.type === 'bed' ? B.r * 0.8 : undefined });
      const shp = B.shape; if (s.built && piece && obj.userData.mats && /wall|window|doorway|roof/.test(shp || '')) { const bxL = SH.pieceBoxes(shp === 'roof' ? 'log_floor' : d.type, d.x, d.z, d.rot), bx = { x0: Math.min(...bxL.map(b => b.x0)), x1: Math.max(...bxL.map(b => b.x1)), z0: Math.min(...bxL.map(b => b.z0)), z1: Math.max(...bxL.map(b => b.z1)) }; const fb = 0 ? { x0: Math.min(...SH.pieceBoxes(d.type, d.x, d.z, d.rot).map(b => b.x0)), x1: Math.max(...SH.pieceBoxes(d.type, d.x, d.z, d.rot).map(b => b.x1)), z0: Math.min(...SH.pieceBoxes(d.type, d.x, d.z, d.rot).map(b => b.z0)), z1: Math.max(...SH.pieceBoxes(d.type, d.x, d.z, d.rot).map(b => b.z1)) } : bx; Town.faders.push({ mats: obj.userData.mats, box: fb, h: /roof/.test(shp) ? 3.0 : 2.6, fade: 1, roof: /roof/.test(shp), sid: d.id }); }
      this.map.set(d.id, s);
    }
    if (piece && s.built && (s.open !== !!d.open || !s.cols.length)) { s.open = !!d.open; for (const o of s.cols) Col.removeBox(o); s.cols = []; for (const b of SH.pieceBoxes(d.type, d.x, d.z, d.rot, d.y || 0, d.fd || 0, d)) if (!(b.door && s.open)) s.cols.push(Col.addBox(b)); }
    s.town = !!d.tn; s.bank = d.bank || 0; if (d.lv) s.lv = d.lv; s.way = d.way || 0; s.wkey = d.wkey; s.wname = d.wname; Object.assign(s, { sw: d.sw || '', sopen: !!d.open, shut: !!d.shut, off: !!d.off, og: d.og || null, frame: d.frame || null, steps: d.steps, ins: d.ins, bend: d.bend, orders: d.orders, done: d.done, log: d.log, burn: d.burn, hp: d.hp, mhp: d.mhp, have: d.have || {}, fuel: d.fuel || 0, slots: d.slots || [], owner: d.owner, bh: d.bh || '', crop: d.crop || null, g: d.g || 0, wet: !!d.wet, inv: d.inv || null, xi: d.xi || null, xp: d.xp || 0, pop: d.pop || 0, pot: !!d.pot, perm: d.perm || null, at: performance.now() / 1000 });
    if (d.type === 'wagon') { this.wmove({ id: d.id, x: d.x, z: d.z, y: d.y || 0, rot: d.rot || 0 }); s.haul = d.haul || 0; if (s.haul && s.col) { Col.remove(s.col); s.col = null; } else if (!s.haul && !s.col && s.built) s.col = Col.add({ x: s.x, z: s.z, r: B.r, h: s.y + B.h, top: s.y + B.h }); }
    s.tw = d.tw || null; s.pen = d.pen || null; if (s.pen) s.pen.rx = performance.now() / 1000; if (SH.PENS[d.type]) Pens.sync(s); if (d.type === 'claim_tower' && s.obj && s.obj.userData.townFlag) s.obj.userData.townFlag.color.setHex(!d.owner ? 0x8a8070 : d.owner === Net.name || Social.inParty(d.owner) ? 0x2a8a3a : 0x9a2a22);
    if (s.obj.userData.embers) s.obj.userData.embers.visible = s.fuel > 0;
    if (UI.fireId === s.id) UI.renderFire(); if (UI.storeId === s.id) UI.renderStore();
  },
  wmove(e) { const s = this.map.get(e.id); if (!s) return; const B = SH.BUILDS[s.type]; if (s.tx === undefined) s.obj.rotation.order = 'YXZ'; s.x = s.tx = e.x; s.z = s.tz = e.z; s.y = s.ty = e.y; s.rot = s.trot = e.rot; if (s.col) { Col.remove(s.col); s.col = Col.add({ x: s.x, z: s.z, r: B.r, h: s.y + B.h, top: s.y + B.h }); } },
  drop(s) { this.shipFurn.delete(s); this.pulsers.delete(s.obj); scene.remove(s.obj); if (typeof disposeMerged === 'function') disposeMerged(s.obj); if (s.col) Col.remove(s.col); for (const o of s.cols || []) Col.removeBox(o); Town.faders = Town.faders.filter(f => f.sid !== s.id); this.map.delete(s.id); },
  remove(id) { const s = this.map.get(id); if (!s) return; this.drop(s); if (UI.fireId === id) UI.closeFire(); },
  fuelNow(s) { if (SH.FIRES[s.type] && SH.FIRES[s.type].needFire) return s.fuel > 0 ? 1 : 0; return Math.max(0, s.fuel - (s.fuel > 0 ? performance.now() / 1000 - s.at : 0)); },
  lit(s) { return !!SH.FIRES[s.type] && s.built && this.fuelNow(s) > 0; },
  nearest(x, z, rad, fn) { let best = null, bd = rad; for (const s of this.map.values()) { if ((fn && !fn(s)) || !this.sees(s)) continue; const d = Math.hypot(s.x - x, s.z - z) - s.r; if (d < bd) { bd = d; best = s; } } return best; },
  missing(s) { const B = SH.BUILDS[s.type]; return Object.keys(B.needs).filter(k => (s.have[k] || 0) < B.needs[k]).map(k => `${B.needs[k] - (s.have[k] || 0)} ${k}${B.needs[k] - (s.have[k] || 0) > 1 ? (k === 'branch' ? 'es' : 's') : ''}`); },
  step(dt) {
    for (const s of this.map.values()) {
      const fl = s.obj.userData.flag; if (fl) { fl.rotation.y = Math.sin(G.time * 1.7 + s.id) * 0.25; fl.position.x = 0.5 * Math.cos(fl.rotation.y); fl.position.z = -0.5 * Math.sin(fl.rotation.y); }
      if (s.tx !== undefined) { const o = s.obj, p = o.position, k = Math.min(1, dt * 10), ox = p.x, oz = p.z; p.x += (s.tx - p.x) * k; p.z += (s.tz - p.z) * k; p.y += (s.ty - p.y) * k; let da = s.trot - o.rotation.y; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2; o.rotation.y += da * k;
        const mv = Math.hypot(p.x - ox, p.z - oz); if (mv > 1e-4) { const fx = Math.sin(o.rotation.y), fz = Math.cos(o.rotation.y), back = (p.x - ox) * fx + (p.z - oz) * fz < 0 ? -1 : 1; for (const w of o.userData.wheels || []) w.rotation.x += back * mv / 0.34; o.rotation.x = -Math.atan2(GH(p.x + fx * 0.6, p.z + fz * 0.6) - GH(p.x - fx * 0.6, p.z - fz * 0.6), 1.2); } }
      const dr = s.obj.userData.door; if (dr) { const t = s.open ? -1.6 : 0; s.doorAng += (t - s.doorAng) * Math.min(1, dt * 7); dr.rotation.y = s.doorAng; }
      if (!this.lit(s)) continue;
      const k = Math.min(1, this.fuelNow(s) / 30 + 0.4);
      if (s.type !== 'campfire') { const sy = s.obj.userData.smokeY || 1.6, sm = _sfx.set(s.x, s.y + sy, s.z); if (Math.random() < 0.35) FXS.spawn(sm, rand(-0.15, 0.15), rand(0.8, 1.4), rand(-0.15, 0.15), pick([0x5a5652, 0x6a6662, 0x4a4642]), rand(1.0, 1.8), 1); if (Math.random() < 0.25) FXB.spawn(sm, rand(-0.1, 0.1), rand(0.6, 1.2), rand(-0.1, 0.1), pick([0xff7a1a, 0xffa030]), rand(0.15, 0.3), -1); continue; }
      const p = _sfx.set(s.x, s.y + 0.15, s.z);
      if (Math.random() < 0.3 * k) FXB.spawn(p, rand(-0.25, 0.25), rand(1.2, 2.6), rand(-0.25, 0.25), pick([0xff7a1a, 0xffa030, 0xff5010, 0xffc060]), rand(0.35, 0.8), -1.2);
      if (Math.random() < 0.15) FXS.spawn(p, rand(-0.5, 0.5), rand(2, 4), rand(-0.5, 0.5), 0xffd080, rand(0.6, 1.2), 1);
    }
  }
};
const _sfx = new V3();

/* ---------- dynamic lights: nearest fires and torches ---------- */
const Lights = {
  pool: [],
  init() { for (let i = 0; i < 8; i++) { const l = new THREE.PointLight(0xff9a40, 0, 12, 2); scene.add(l); this.pool.push(l); } },
  /* everything that burns or glows near you: the eight nearest get a real light (each flickering in its own time, warmer as it dips),
     and every fire gets its flame and the glow on the ground under it */
  update() {
    const src = [], fl = [], T = G.camTarget, nk = 0.45 + 0.55 * (G.night || 0), D2 = (x, z) => (x - T.x) ** 2 + (z - T.z) ** 2;
    for (const s of Structs.map.values()) { if (!Structs.lit(s) || !Structs.sees(s)) continue; const d = D2(s.x, s.z); if (d > 4900) continue; const camp = s.type === 'campfire', k = Math.min(1, Structs.fuelNow(s) / 40 + 0.45);
      src.push({ x: s.x, y: s.y + (camp ? 0.75 : 0.9), z: s.z, i: (camp ? 2.9 : 2.2) * k, d, fire: 1, far: 14 }); if (camp) fl.push([s.x, s.y + 0.1, s.z, 0.78 * k, 1.1 * k, 3.0 * k, s.y, d]); else fl.push([s.x, s.y + 0.35, s.z, 0.3, 0.4, 1.6, s.y, d]); }
    for (const s of Structs.map.values()) { const L = SH.LIGHTS[s.type]; if (!L || !s.built || s.off) continue; const dd = D2(s.x, s.z); if (dd > 3600) continue; const r = s.rot || 0, ox = L.ox || 0, x = s.x + ox * Math.cos(r), z = s.z - ox * Math.sin(r);
      src.push({ x, y: s.y + L.y + 0.15, z, i: L.i * nk, d: dd, fire: !!L.fire, soft: !!L.soft, col: L.col || 0, far: L.fire ? 12 : L.soft ? 6 : 10 }); const SP = FLAME_SPOTS[s.type]; if (SP) { const cr = Math.cos(r), sr = Math.sin(r); for (const q of SP) fl.push([s.x + q[0] * cr + q[2] * sr, s.y + q[1], s.z - q[0] * sr + q[2] * cr, q[3], q[4], q[5], s.y, dd]); } }
    for (const l of Town.lights) { const d = D2(l.x, l.z); if (d > 4900) continue; src.push({ x: l.x, y: l.y, z: l.z, i: l.i * (0.35 + 0.65 * (G.night || 0)), d, fire: !!l.fire, far: 12 }); if (l.fire) fl.push([l.x, l.fy !== undefined ? l.fy : l.y - 0.12, l.z, l.fw || 0.34, l.fh || 0.6, 1.9, l.y - 1.2, d]); }
    for (const e of Net.chars.values()) { const c = e.c; if (c.offObj && c.offDef && c.offDef.id === 'torch' && c.offObj.visible) { const p = c.offObj.localToWorld(_sfx.set(0, 0.55, 0)), d = D2(p.x, p.z); src.push({ x: p.x, y: p.y, z: p.z, i: 1.7, d, fire: 1, torch: 1, far: 11 }); fl.push([p.x, p.y - 0.1, p.z, 0.2, 0.4, 0, 0, d]); } }
    src.sort((a, b) => a.d - b.d); fl.sort((a, b) => a[7] - b[7]); const t = performance.now() / 1000;
    for (let i = 0; i < this.pool.length; i++) { const l = this.pool[i], s = src[i]; if (!s) { l.intensity = 0; continue; }
      const ph = s.x * 1.31 + s.z * 0.77, f = s.fire ? 0.84 + 0.1 * Math.sin(t * 9.5 + ph) + 0.07 * Math.sin(t * 23.7 + ph * 2.3) + 0.05 * Math.sin(t * 4.1 + ph * 0.6) : s.soft ? 0.9 + 0.1 * Math.sin(t * 1.3 + ph) : 1;
      l.position.set(s.x + (s.fire ? Math.sin(t * 13 + ph) * 0.04 : 0), s.y + (s.fire ? Math.sin(t * 17 + ph) * 0.03 : 0), s.z); l.intensity = s.i * f; l.distance = s.far || 10;
      if (s.fire) l.color.setRGB(1, 0.36 + 0.14 * f, 0.07 + 0.09 * f); else l.color.setHex(s.col || 0xff9a40); }
    Flames.set(fl);
    for (const s of src) if (s.torch && Math.random() < 0.3) FXB.spawn(_sfx.set(s.x, s.y, s.z), rand(-0.1, 0.1), rand(0.4, 1), rand(-0.1, 0.1), pick([0xff7a1a, 0xffa030]), rand(0.2, 0.4), -1);
  }
};

/* ---------- placement mode ---------- */
/* the placement preview: the real model in see-through ghost colours, so you can tell what you are placing (beds, doorways, windows, fences...) */
function ghostModel(type) {
  const B = SH.BUILDS[type] || {}, shp = B.shape || type, real = type === 'bed' || (B.piece && !['floor', 'roof', 'steps', 'pal', 'plot'].includes(shp) && type !== 'guard_post' && type !== 'claim_tower');
  if (!real) return structModel(type, true, 0);
  const g = structModel(type, false, 1); g.traverse(o => { if (o.isMesh) { o.material = GHOST_MAT; o.castShadow = o.receiveShadow = false; } }); g.userData.mats = []; g.userData.door = null; return g;
}
const groundPlane = new THREE.Plane(new V3(0, 1, 0), 0), _gp = new V3();
const Build = {
  type: null, rot: 0, ghost: null, valid: false, pos: new V3(),
  lock: '', remove: false, hoverId: null,
  startRemove() { this.cancel(); this.type = '__remove'; this.remove = true; this.ghost = new THREE.Group(); this.hl = new THREE.Mesh(box(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.35, depthWrite: false })); this.ghost.add(this.hl); scene.add(this.ghost); if (BuildMode.on) return; UI.toggleInv(false); feed('Remove tool: click one of your own pieces to take it down (you get half the materials back, or everything from an unfinished site). Hold Shift to keep going, right-click to stop.', 'info'); },
  turn() { if (this.remove) return; const B = SH.BUILDS[this.type]; if (B && B.piece === 'edge') { this.lock = this.lock === '' ? 'x' : this.lock === 'x' ? 'z' : ''; feed(this.lock === '' ? 'Walls: snap to the nearest edge' : this.lock === 'x' ? 'Walls: running east–west' : 'Walls: running north–south', 'info'); } else this.rot += SH.BUILDS[this.type] && (SH.BUILDS[this.type].piece === 'tower' || SH.BUILDS[this.type].piece === 'pen') ? Math.PI / 2 : SH.BUILDS[this.type] && (SH.BUILDS[this.type].piece === 'cell' || SH.BUILDS[this.type].piece === 'pal') ? Math.PI / 12 : Math.PI / 4; },
  start(type, quiet) { const rot0 = quiet ? this.rot : 0; this.cancel(); this.type = type; this.rot = rot0 || 0; this.ghostKey = null; this.flip = 1; this.hint = ''; this.ghost = ghostModel(type); scene.add(this.ghost); if (quiet) return; UI.toggleCraft(false); feed(SH.BUILDS[type].piece === 'plot' ? 'Tilling farm plots: left-click to till, hold Shift to keep tilling, right-click to stop' : SH.BUILDS[type].piece ? `Placing ${SH.BUILDS[type].name}: it snaps to the building grid. Left-click to place, right-click to cancel` : `Placing ${SH.BUILDS[type].name}: left-click to place, R to rotate, right-click to cancel`, 'info'); },
  cancel() { if (this.ghost) scene.remove(this.ghost); this.ghost = null; this.type = null; this.hint = ''; this.remove = false; this.hoverId = null; this.foundM = null; this.edgeM = null; this.edgeArr = null; this.edgeOut = null; },
  update() {
    if (!this.type) return; const c = me(); if (!c || !c.alive) return this.cancel();
    ndc.set(Input.mx / innerWidth * 2 - 1, -(Input.my / innerHeight) * 2 + 1); raycaster.setFromCamera(ndc, camera);
    groundPlane.constant = -(c.groundY || 0); const hit = raycaster.ray.intersectPlane(groundPlane, _gp); if (!hit) return;
    const B0 = SH.BUILDS[this.type] || {}, lim = B0.boat || B0.piece === 'dock' ? 8 : 5; const dx = _gp.x - c.pos.x, dz = _gp.z - c.pos.z, d = Math.hypot(dx, dz); if (d > lim) { _gp.x = c.pos.x + dx / d * lim; _gp.z = c.pos.z + dz / d * lim; }
    if (this.remove) {
      let best = null, bd = 1.6;
      for (const s of Structs.map.values()) { if (s.owner !== Net.name) continue; let d; if (s.piece && SH.BUILDS[s.type].piece !== 'plot') { d = 1e9; for (const b of SH.pieceBoxes(s.type, s.x, s.z, s.rot, 0, 0, s)) d = Math.min(d, Math.hypot(_gp.x - clamp(_gp.x, b.x0, b.x1), _gp.z - clamp(_gp.z, b.z0, b.z1))); if (SH.BUILDS[s.type].piece === 'roof') d += 0.4; if (SH.BUILDS[s.type].shape === 'floor') d += 0.35; } else d = Math.max(0, Math.hypot(s.x - _gp.x, s.z - _gp.z) - s.r); if (d < bd) { bd = d; best = s; } }
      this.hoverId = best ? best.id : null; this.valid = !!best; this.why = best ? '' : 'Point at one of your own pieces.'; this.hl.visible = !!best;
      if (best) { const B2 = SH.BUILDS[best.type]; let w = best.r * 2, dd = best.r * 2, h = Math.max(0.3, B2.h), cx = best.x, cz = best.z, y0 = best.y || 0;
        if (best.piece) { const bx = SH.pieceBoxes(best.type, best.x, best.z, best.rot, 0, 0, best); if (bx.length) { const x0 = Math.min(...bx.map(b => b.x0)), x1 = Math.max(...bx.map(b => b.x1)), z0 = Math.min(...bx.map(b => b.z0)), z1 = Math.max(...bx.map(b => b.z1)); w = x1 - x0; dd = z1 - z0; cx = (x0 + x1) / 2; cz = (z0 + z1) / 2; } else { w = dd = B2.piece === 'roof' ? 2.6 : 1.2; } if (B2.piece === 'roof') y0 += 2.6; }
        this.hl.scale.set(w + 0.08, h + 0.08, dd + 0.08); this.ghost.position.set(cx, y0 + h / 2, cz); }
      return;
    }
    const B = SH.BUILDS[this.type]; this.hint = '';
    if (Net.deck) return this.updateShip(c, B);
    if (B.piece === 'pal') return this.updatePal(c, B);
    if (B.piece === 'tower' || B.piece === 'pen') return this.updateTower(c, B);
    if (B.piece === 'prefab') return this.updatePrefab(c, B);
    if (B.boat || B.piece === 'dock') return this.updateWater(c, B);
    if (B.piece || this.type === 'bed') {
      let x = _gp.x, z = _gp.z, rot = Math.round(this.rot / (Math.PI / 2)) * (Math.PI / 2); this.slot = null; this.free = false; this.ext = {};
      if (B.piece === 'plot') { const sn = SH.snapPiece(this.type, x, z); x = sn.x; z = sn.z; rot = sn.rot; this.slot = sn.slot; this.cell = sn; }
      else if (B.piece) {
        // next to a building: its grid. A building's first floor: anywhere, at any angle (mouse wheel or R turns it)
        let F = SH.frameNear(x, z, Structs.map.values()); if (!F && B.piece === 'cell') { this.free = true; if (Input.wheel) { this.rot += Input.wheel * 0.09; Input.wheel = 0; } F = SH.newFrame('ghost', x, z, this.rot); } F = F || SH.FRAME0; this.frameA = F.a;
        const sn = SH.snapPiece(this.type, x, z, B.piece === 'edge' ? this.lock : '', F); x = sn.x; z = sn.z; rot = sn.rot; this.slot = F.id === 'ghost' ? null : sn.slot; this.cell = sn;
        if (B.shape === 'steps') { const pl = SH.stepsPlan(sn, Structs.map.values()); this.stepsWhy = pl.ok ? '' : pl.why; if (pl.ok) { x = pl.x; z = pl.z; rot = pl.rot; this.slot = pl.slot; this.ext.steps = pl.steps; const key = pl.steps.n + ':' + pl.steps.top; if (this.ghostKey !== key) { this.ghostKey = key; scene.remove(this.ghost); this.ghost = structModel(this.type, true, 1, { x, z, steps: pl.steps }); this.foundM = null; this.edgeM = null; scene.add(this.ghost); } } }
        if (B.shape === 'bigpal' || B.shape === 'bgate') this.ext.ins = (c.pos.x - x) * Math.sin(rot) + (c.pos.z - z) * Math.cos(rot) >= 0 ? 1 : -1;
      } else { const F = SH.frameNear(x, z, Structs.map.values()) || SH.FRAME0; rot = F.a + Math.round((this.rot - F.a) / (Math.PI / 2)) * (Math.PI / 2); }
      const lv = B.shape === 'steps' ? (this.ext.steps ? { y: this.ext.steps.top, fd: 0 } : { y: null, why: 'steps' }) : SH.pieceLevel(this.type, x, z, rot, Structs.map.values()), base = lv.y; this.pos.set(x, base ?? GH(x, z), z); this.placeRot = rot; this.ghost.position.copy(this.pos); this.ghost.rotation.y = rot;
      if (!this.foundM) { this.foundM = new THREE.Mesh(box(1, 1, 1), GHOST_MAT); this.ghost.add(this.foundM); }
      const fdv = base !== null && lv.fd > 0.04 ? lv.fd : 0; this.foundM.visible = !!fdv && /floor|wall|window|doorway|fence|gate/.test(B.shape || ''); if (fdv) { this.foundM.scale.set(2.4, fdv, B.shape === 'floor' ? 2.4 : 0.34); this.foundM.position.set(0, -fdv / 2, 0); }
      if (B.piece === 'edge') {
        if (!this.edgeM) { this.edgeM = new THREE.Group(); const em = new THREE.MeshBasicMaterial({ color: 0xf3d998, transparent: true, opacity: 0.5, depthWrite: false }); const ln = new THREE.Mesh(box(2.4, 0.03, 0.06), em); ln.position.y = 0.04; this.edgeM.add(ln); this.ghost.add(this.edgeM); }
        if (this.edgeM.parent !== this.ghost) this.ghost.add(this.edgeM);
        const sd = SH.edgeFloors(this.cell, Structs.map.values()), out = sd[0] && !sd[1] ? 1 : sd[1] && !sd[0] ? -1 : 0;   // local +z or -z is the outside: away from the floor
        if (this.edgeOut !== out || !this.edgeArr) { if (this.edgeArr) this.edgeM.remove(this.edgeArr); this.edgeArr = new THREE.Group(); if (out) palMarks(this.edgeArr, 0, 0, 0, -out, 0.12, 0.15); this.edgeM.add(this.edgeArr); this.edgeOut = out; }
        this.hint = `<b>${B.name}</b> · ` + (out ? 'the red arrow points <b style="color:#ff8a70">OUTSIDE</b>, away from the floor; green is the room' : sd[0] && sd[1] ? 'an inside wall between two floors' : 'no floor on either side yet, so it has no inside or outside: lay the floor first to see which way it faces') + ' · <kbd>R</kbd> locks the direction';
      }
      let ok = base !== null && SH.inWorld(x, z, 2) && !SH.settlementAt(x, z, 2) && Math.hypot(x - c.pos.x, z - c.pos.z) < 6; const cw = Towers.blocks(this.type, x, z); if (cw) ok = false; this.why = ok ? '' : cw ? 'Can\'t build here: ' + cw + '.' : base === null ? (lv.why === 'steps' ? this.stepsWhy : SH.LEVEL_WHY[lv.why]) || 'You can\'t build there.' : 'Too far, or inside the walls.';
      if (ok && this.slot) for (const s of Structs.map.values()) if (s.slot === this.slot) { ok = false; this.why = 'Something is already built there.'; }
      if (ok && B.piece === 'roof') { const pre = this.cell.frame && this.cell.frame.id ? this.cell.frame.id + '|' : '', ed = SH.cellEdges(this.cell.i, this.cell.j).map(e => pre + e); let n = 0; for (const s of Structs.map.values()) if (s.built && ed.includes(s.slot) && SH.BUILDS[s.type].h >= 2.5) n++; if (n < 2) { ok = false; this.why = 'A roof needs at least two finished walls around its square.'; } }
      if (ok && B.tool === 'hoe' && !(UI.have('hoe') > 0 || (Net.you && Net.you.equip.main === 'hoe'))) { ok = false; this.why = 'You need a hoe to till soil. Craft one from your inventory (I).'; }
      if (ok) for (const b of SH.footprint(this.type, x, z, rot, this.ext)) Col.near((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 3, o => { if (o.box || !(o.tree || o.standR)) return; const d = Math.hypot(o.x - clamp(o.x, b.x0, b.x1), o.z - clamp(o.z, b.z0, b.z1)); if (d < (o.tree ? o.r + 0.05 : o.r)) { ok = false; this.why = 'Something is in the way.'; } });
      this.valid = ok; GHOST_MAT.color.setHex(ok ? 0x9fd0ff : 0xff6a5a); return;
    }
    const ft = SH.floorTopAt(_gp.x, _gp.z, Structs.map.values()), nb = ft !== null ? ft : SH.siteBase(this.type, _gp.x, _gp.z, this.rot); this.pos.set(_gp.x, nb ?? GH(_gp.x, _gp.z), _gp.z); this.ghost.position.copy(this.pos); this.ghost.rotation.y = this.rot; this.placeRot = this.rot;
    let ok = nb !== null && SH.inWorld(_gp.x, _gp.z, 1.5) && !SH.settlementAt(_gp.x, _gp.z, 1.5);
    Col.near(_gp.x, _gp.z, 3, o => { if (o.box) { if (o.high || o.kind === 'floor' || o.kind === 'roof') return; if (Math.hypot(_gp.x - clamp(_gp.x, o.x0, o.x1), _gp.z - clamp(_gp.z, o.z0, o.z1)) < B.r + 0.1) ok = false; return; } if (Math.hypot(o.x - _gp.x, o.z - _gp.z) < o.r + B.r + 0.15) ok = false; });
    for (const s of Structs.map.values()) if (!s.piece && Math.hypot(s.x - _gp.x, s.z - _gp.z) < s.r + B.r + 0.1) ok = false;
    if (B.item) {   // something set down from your pack: on the ground, a floor, or a table top
      let tbl = null; ok = nb !== null || true; for (const s of Structs.map.values()) { if (s.piece || s.ship !== undefined) continue; const dd = Math.hypot(s.x - _gp.x, s.z - _gp.z); if (s.built && (s.type === 'table' || s.type === 'crafting_table') && dd < s.r - 0.05) tbl = s; else if (SH.BUILDS[s.type].item ? dd < 0.22 : dd < s.r + B.r + 0.1) ok = false; }
      Col.near(_gp.x, _gp.z, 3, o => { if (o.box && !(o.high || o.kind === 'floor' || o.kind === 'roof') && Math.hypot(_gp.x - clamp(_gp.x, o.x0, o.x1), _gp.z - clamp(_gp.z, o.z0, o.z1)) < B.r + 0.05) ok = false; if (o.tree && Math.hypot(o.x - _gp.x, o.z - _gp.z) < o.r + B.r + 0.1) ok = false; });
      if (tbl) { this.pos.y = tbl.y + SH.BUILDS[tbl.type].h; this.ghost.position.y = this.pos.y; } else if (nb === null) ok = false; if (ok && UI.have(B.item) < 1) { ok = false; this.noItem = 1; } else this.noItem = 0; }
    const cw = Towers.blocks(this.type, _gp.x, _gp.z); if (cw) ok = false;
    this.valid = ok; this.why = ok ? '' : cw ? 'Can\'t build here: ' + cw + '.' : this.noItem && B.item ? `You have no ${B.name.toLowerCase()} to set down.` : nb === null ? 'The ground there is too steep or too wet.' : ''; GHOST_MAT.color.setHex(ok ? 0x9fd0ff : 0xff6a5a);
  },
  updatePal(c, B) {
    if (Input.wheel) { this.rot += Input.wheel * 0.09; Input.wheel = 0; }
    let x = _gp.x, z = _gp.z, rot = this.rot, bend = 1, ins = 1, snap = null; const ring = !!B.pal.ring;
    if (!ring) { const ends = []; for (const s of Structs.map.values()) { const SB = SH.BUILDS[s.type]; if (!SB || !SB.pal || SB.pal.ring || Math.abs(s.x - x) > 9 || Math.abs(s.z - z) > 9) continue; SH.palEnds(s.type, s.x, s.z, s.rot, s.bend).forEach((e, i) => ends.push({ e, s, i })); }
      let bd = 1.8; for (const E of ends) { const dd = Math.hypot(E.e.x - x, E.e.z - z); if (dd >= bd) continue; if (ends.some(F => F.s !== E.s && Math.hypot(F.e.x - E.e.x, F.e.z - E.e.z) < 0.15)) continue; bd = dd; snap = E; } }
    if (snap) { const e = snap.e; if (B.pal.arc) bend = (x - e.x) * -e.oz + (z - e.z) * e.ox >= 0 ? 1 : -1; const a = SH.palAttach(this.type, e, bend); x = a.x; z = a.z; rot = a.rot; ins = (snap.i === 1 ? 1 : -1) * (snap.s.ins || 1); }
    else if (!ring) { const P = SH.palPath(this.type, bend), m = P.logs[Math.floor(P.logs.length / 2)], cc = Math.cos(rot), ss = Math.sin(rot), mx = x + m.x * cc + m.z * ss, mz = z - m.x * ss + m.z * cc, nx = m.nx * cc + m.nz * ss, nz = -m.nx * ss + m.nz * cc; ins = (c.pos.x - mx) * nx + (c.pos.z - mz) * nz >= 0 ? 1 : -1; }
    if (!ring) ins *= this.flip || 1;
    this.ext = { ins, bend }; this.slot = null; this.free = false; this.pos.set(x, GH(x, z), z); this.placeRot = rot;
    const key = [x.toFixed(2), z.toFixed(2), rot.toFixed(3), bend, ins].join(':'), now = performance.now();
    if (key !== this.ghostKey && (now - (this.ghostT || 0) > 70 || !snap !== !this.wasSnap)) { this.ghostKey = key; this.ghostT = now; scene.remove(this.ghost); this.ghost = structModel(this.type, true, 0, { x, z, y: this.pos.y, rot, ins, bend, preview: true }); scene.add(this.ghost); }
    this.wasSnap = !!snap; this.ghost.position.copy(this.pos); this.ghost.rotation.y = rot;
    const logs = SH.pieceBoxes(this.type, x, z, rot, 0, 0, this.ext); let ok = true, why = '', near0 = 1e9;
    for (let i = 0; i < logs.length; i++) { const b = logs[i], lx = (b.x0 + b.x1) / 2, lz = (b.z0 + b.z1) / 2; near0 = Math.min(near0, Math.hypot(lx - c.pos.x, lz - c.pos.z));
      if (!SH.inWorld(lx, lz, 2)) { ok = false; why = 'Too close to the edge of the world.'; break; }
      if (i % 4 === 0) { if (SH.settlementAt(lx, lz, 1)) { ok = false; why = 'You can\'t build inside these walls.'; break; } const cw = Towers.blocks(this.type, lx, lz); if (cw) { ok = false; why = 'Can\'t build here: ' + cw + '.'; break; } }
      Col.near(lx, lz, 2, o => { if (!ok || o.box || !(o.tree || o.standR)) return; const dd = Math.hypot(o.x - clamp(o.x, b.x0, b.x1), o.z - clamp(o.z, b.z0, b.z1)); if (dd < (o.tree ? o.r + 0.05 : o.r)) { ok = false; why = 'Something is in the way (a tree or rock).'; } }); if (!ok) break; }
    if (ok && near0 > 6.5) { ok = false; why = 'Too far away: move closer.'; }
    this.valid = ok; this.why = why; GHOST_MAT.color.setHex(ok ? 0x9fd0ff : 0xff6a5a);
    this.hint = `<b>${B.name}</b> · climbable from the green <b style="color:#7af09a">INSIDE</b> only, never from the red <b style="color:#ff8a70">OUTSIDE</b>` + (ring ? ' · the middle is the inside · wheel or <kbd>R</kbd> turns the gate' : ' · <kbd>F</kbd> flips the sides' + (snap ? (B.pal.arc ? ' · joined to a palisade end: move the cursor left or right to bend it' : ' · joined to a palisade end') : ' · wheel or <kbd>R</kbd> turns it · bring it to a yellow end ring to join on')) + (ok ? '' : ` · <span style="color:#ff8a70">${why}</span>`);
  },
  updateTower(c, B) {   // a lookout goes anywhere on your land; the wheel or R turns its ladder a quarter at a time
    if (Input.wheel) { this.rot += Math.sign(Input.wheel) * Math.PI / 2; Input.wheel = 0; }
    const x = _gp.x, z = _gp.z, rot = SH.towerRot(this.rot), PN = SH.PENS[this.type], H = PN ? Math.max(PN.hx, PN.hz) : SH.TOWERS[this.type].half, y = SH.siteBase(this.type, x, z, rot);
    this.pos.set(x, y ?? GH(x, z), z); this.placeRot = rot; this.slot = null; this.free = false; this.ext = null; this.ghost.position.copy(this.pos); this.ghost.rotation.y = rot;
    let ok = y !== null, why = ok ? '' : 'The ground is too steep or too wet.';
    if (ok && Math.hypot(x - c.pos.x, z - c.pos.z) > 6) { ok = false; why = 'Too far away: move closer.'; }
    if (ok && SH.settlementAt(x, z, 2)) { ok = false; why = 'You can\'t build inside these walls.'; }
    if (ok) { const cw = Towers.blocks(this.type, x, z); if (cw) { ok = false; why = 'Can\'t build here: ' + cw + '.'; } }
    if (ok) Col.near(x, z, H + 2, o => { if (!ok) return; if (o.box) { if (o.high || o.kind === 'floor' || o.kind === 'roof') return; if (o.x1 > x - H && o.x0 < x + H && o.z1 > z - H && o.z0 < z + H) { ok = false; why = 'Something is in the way.'; } } else if ((o.tree || o.standR || o.r) && Math.hypot(o.x - x, o.z - z) < (o.r || 0.5) + H) { ok = false; why = 'Something is in the way (a tree, rock or building).'; } });
    this.valid = ok; this.why = why; GHOST_MAT.color.setHex(ok ? 0x9fd0ff : 0xff6a5a);
    this.hint = PN ? `<b>${B.name}</b> · holds up to ${PN.cap} ${SH.SPECIES[PN.sp].name.toLowerCase()}s · the gate is on the side facing you when it is turned toward you · wheel or <kbd>R</kbd> turns it` : `<b>${B.name}</b> · the ladder is on the side facing you when it is turned toward you · wheel or <kbd>R</kbd> turns it` + (ok ? '' : ` · <span style="color:#ff8a70">${why}</span>`);
  },
  updatePrefab(c, B) {   // a whole house: square to the building next to it, else turned freely with the wheel or R
    if (Input.wheel) { this.rot += Math.sign(Input.wheel) * Math.PI / 8; Input.wheel = 0; }
    const x = _gp.x, z = _gp.z, F0 = SH.frameNear(x, z, [...Structs.map.values()].map(s => ({ type: s.type, x: s.x, z: s.z, frame: s.frame }))); let rot = this.rot;
    if (F0 && (F0.id || F0.a)) rot = F0.a + Math.round((rot - F0.a) / (Math.PI / 2)) * (Math.PI / 2);
    const lv = SH.prefabLevel(this.type, x, z, rot), L = SH.prefabPlan(B.prefab), ca = Math.cos(rot), sa = Math.sin(rot);
    this.pos.set(x, lv.y ?? GH(x, z), z); this.placeRot = rot; this.slot = null; this.free = false; this.ext = null; this.ghost.position.copy(this.pos); this.ghost.rotation.y = rot;
    let ok = lv.y !== null, why = ok ? '' : SH.LEVEL_WHY[lv.why] || 'The ground is too steep or too wet.';
    if (ok && Math.hypot(x - c.pos.x, z - c.pos.z) > 9) { ok = false; why = 'Too far away: move closer.'; }
    if (ok && SH.settlementAt(x, z, 4)) { ok = false; why = 'You can\'t build inside these walls.'; }
    if (ok) { const cw = Towers.blocks(this.type, x, z); if (cw) { ok = false; why = 'Can\'t build here: ' + cw + '.'; } }
    const inside = (px, pz, pad) => { const dx = px - x, dz = pz - z, lx = dx * ca - dz * sa, lz = dx * sa + dz * ca; return Math.abs(lx) < L.hw + pad && Math.abs(lz) < L.hd + pad; };
    if (ok) Col.near(x, z, Math.max(L.hw, L.hd) + 2, o => { if (!ok) return; if (o.box) { if (o.high) return; const cx = (o.x0 + o.x1) / 2, cz = (o.z0 + o.z1) / 2; if (inside(cx, cz, Math.min(o.x1 - o.x0, o.z1 - o.z0) / 2 - 0.15)) { ok = false; why = 'Another building is in the way.'; } } else if ((o.tree || o.r) && inside(o.x, o.z, (o.r || 0.4) * 0.7)) { ok = false; why = 'Something is in the way (a tree, rock or building).'; } });
    this.valid = ok; this.why = why; GHOST_MAT.color.setHex(ok ? 0x9fd0ff : 0xff6a5a);
    this.hint = `<b>${B.name}</b> · one site builds the whole house · the door faces the bottom of the ghost · wheel or <kbd>R</kbd> turns it` + (ok ? '' : ` · <span style="color:#ff8a70">${why}</span>`);
  },
  updateWater(c, B) {   // boats float where they are built; a dock runs from the bank out over the water
    if (Input.wheel) { this.rot += Math.sign(Input.wheel) * Math.PI / 12; Input.wheel = 0; }
    const x = _gp.x, z = _gp.z, rot = this.rot, dock = B.piece === 'dock', y = dock ? SH.DOCK.base : SH.WL, fx = Math.sin(rot), fz = Math.cos(rot), L = SH.DOCK.len / 2;
    this.pos.set(x, y, z); this.placeRot = rot; this.slot = null; this.free = false; this.ext = null; this.ghost.position.copy(this.pos); this.ghost.rotation.y = rot;
    let ok = true, why = '';
    if (dock) { if (GH(x - fx * (L - 0.6), z - fz * (L - 0.6)) < SH.WL + 0.05) { ok = false; why = 'The land end (toward you) must rest on the bank.'; } else if (SH.waterDepth(x + fx * (L - 0.6), z + fz * (L - 0.6)) < 0.5) { ok = false; why = 'The far end must reach water at least waist deep.'; } }
    else if (!SH.boatFits(SH.BOATS[this.type], x, z, rot)) { ok = false; why = `The water is too shallow for a ${B.name.toLowerCase()} here.`; }
    if (ok && Math.hypot(x - c.pos.x, z - c.pos.z) > 9) { ok = false; why = 'Too far away: move closer.'; }
    if (ok && SH.settlementAt(x, z, 2)) { ok = false; why = 'You can\'t build inside these walls.'; }
    if (ok && dock) { const cw = Towers.blocks(this.type, x, z); if (cw) { ok = false; why = 'Can\'t build here: ' + cw + '.'; } }
    this.valid = ok; this.why = why; GHOST_MAT.color.setHex(ok ? 0x9fd0ff : 0xff6a5a);
    this.hint = `<b>${B.name}</b> · ${dock ? 'the bank end goes toward the shore' : 'built where it floats; the bow points the way of the ghost'} · wheel or <kbd>R</kbd> turns it` + (ok ? '' : ` · <span style="color:#ff8a70">${why}</span>`);
  },
  /* aboard a galleon: both decks are its builder's ground, for things that stand on their own (no walls or floors) */
  updateShip(c, B) {
    const D = Net.deck, e = Net.chars.get(D.id), h = e && e.c; let ok = false, why = ''; if (!h) return; if (Input.wheel) { this.rot += Math.sign(Input.wheel) * Math.PI / 12; Input.wheel = 0; }
    const sp = e.look.sp, sn = Math.sin(h.yaw), co = Math.cos(h.yaw), dx = _gp.x - h.pos.x, dz = _gp.z - h.pos.z, lx = dx * co - dz * sn, lz = dx * sn + dz * co, top = SH.WL + SH.boatDeckY(sp, D.lvl), o = e.look.owner, G0 = SH.SHIPS[sp] || SH.GALLEON;
    const keep = D.lvl === 0 ? [G0.helm, G0.wheel, [SH.hullHalfOf(sp, G0.sideZ) - 0.8, G0.sideZ], [-(SH.hullHalfOf(sp, G0.sideZ) - 0.8), G0.sideZ]] : [];
    if (!SH.BOATS[sp].deck) why = 'There is no room to build in a boat this small.';
    else if (o && o !== Net.name && !Towers.side(o)) why = `This is ${o}'s ship: only its builder's crew can build aboard.`;
    else if (B.piece || B.boat || B.prefab || B.shape || B.tool || this.type === 'town_banner' || this.type === 'claim_tower' || SH.PENS[this.type]) why = 'That needs solid ground. Aboard you can build furniture, storage, lights, work stations and a guildstone.';
    else if (!SH.boatDeckFree(sp, D.lvl, lx, lz, B.r + 0.15, Structs.shipExtras(D.id))) why = 'Something is in the way, or it is too close to the rail.';
    else if (keep.some(k => Math.hypot(lx - k[0], lz - k[1]) < B.r + 0.75)) why = 'Keep the wheel, the hatch and the ladders clear.';
    else ok = true;
    this.pos.set(_gp.x, top, _gp.z); this.placeRot = this.rot; this.slot = null; this.free = false; this.ext = null; this.ghost.position.set(_gp.x, top + (typeof Sea !== 'undefined' ? Sea.lift(h, lx, lz) : 0), _gp.z); this.ghost.rotation.y = this.rot;
    this.valid = ok; this.why = why; GHOST_MAT.color.setHex(ok ? 0x9fd0ff : 0xff6a5a); this.hint = `<b>${B.name}</b> · building aboard · wheel or <kbd>R</kbd> turns it` + (ok ? '' : ` · <span style="color:#ff8a70">${why}</span>`);
  },
  flipSide() { const B = SH.BUILDS[this.type]; if (!B || !B.pal || B.pal.ring) return false; this.flip = -(this.flip || 1); this.ghostKey = null; return true; },
  place() {
    if (this.remove) { if (this.hoverId) send({ t: 'unbuild', id: this.hoverId }); if (!(Input.keys.ShiftLeft || Input.keys.ShiftRight) && !BuildMode.on) this.cancel(); return; }
    if (!this.type || !this.valid) { if (this.type) feed(this.why || 'Something is in the way.', 'info'); return; } const keep = !!SH.BUILDS[this.type].piece; send({ t: 'place', type: this.type, x: +this.pos.x.toFixed(3), z: +this.pos.z.toFixed(3), rot: +this.placeRot.toFixed(4), free: this.free ? 1 : 0, lock: this.lock || '', ins: this.ext && this.ext.ins, bend: this.ext && this.ext.bend }); if (!BuildMode.on && (!keep || !(Input.keys.ShiftLeft || Input.keys.ShiftRight))) this.cancel(); }
};
