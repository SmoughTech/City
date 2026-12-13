
/* ================= ARENAS (dungeon instances) AND PORTALS ================= */
const Dungeons = {
  list: new Map(), lights: [], dark: null,
  /* a colosseum: sand floor, a curved stone wall, tiered stands full of spectators, columns and arches, iron gates, braziers */
  /* a level of the mine: rough rock floor, tunnels and chambers walled in dark stone, timber props and torches on the walls */
  setMine(d) {
    const g = new THREE.Group(), T = d.tile, n = d.n, y = SH.DUN.y, deep = (d.depth || 1) / 6, at = (i, j) => d.g[j * n + i] === '1';
    if (!this.dark) { this.dark = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshBasicMaterial({ color: 0x050405 })); this.dark.rotation.x = -Math.PI / 2; this.dark.position.set(SH.DUN.x + 1800, y - 0.06, 0); scene.add(this.dark); }
    { const pos = [], col = [], idx = [], base = new THREE.Color().setRGB(0.25 + 0.1 * deep, 0.23 - 0.06 * deep, 0.21 - 0.08 * deep), c = new THREE.Color(); let v = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (!at(i, j)) continue; const x0 = d.x0 + i * T, z0 = d.z0 + j * T, k = 0.75 + SH.fbm(x0 / 3, z0 / 3, 51, 2) * 0.5; c.copy(base).multiplyScalar(k); pos.push(x0, y + 0.01, z0, x0 + T, y + 0.01, z0, x0 + T, y + 0.01, z0 + T, x0, y + 0.01, z0 + T); for (let q = 0; q < 4; q++) col.push(c.r, c.g, c.b); idx.push(v, v + 2, v + 1, v, v + 3, v + 2); v += 4; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); m.receiveShadow = true; g.add(m); }
    { const wm = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.20 + 0.10 * deep, 0.18 - 0.05 * deep, 0.20 - 0.08 * deep), roughness: 1 }), im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wm, d.boxes.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new V3(), sc = new V3();
      d.boxes.forEach(([x0, z0, x1, z1], k) => { p.set((x0 + x1) / 2, y + 2.25, (z0 + z1) / 2); sc.set(x1 - x0, 4.5, z1 - z0); m4.compose(p, q, sc); im.setMatrixAt(k, m4); }); im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; g.add(im);
      const capM = new THREE.MeshBasicMaterial({ color: 0x030203 }), cap = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.05, 1), capM, d.boxes.length); d.boxes.forEach(([x0, z0, x1, z1], k) => { p.set((x0 + x1) / 2, y + 4.52, (z0 + z1) / 2); sc.set(x1 - x0 + 0.02, 1, z1 - z0 + 0.02); m4.compose(p, q, sc); cap.setMatrixAt(k, m4); }); cap.frustumCulled = false; g.add(cap); }
    const torches = [], wood = mat(0x5a4028, { rough: 0.95 }), fl = new THREE.MeshBasicMaterial({ color: deep > 0.8 ? 0xff4a1a : 0xffa040 });
    for (const [li, lj] of d.lights || []) { if (!at(li, lj)) continue; const lx = d.x0 + (li + 0.5) * T, lz = d.z0 + (lj + 0.5) * T; g.add(mk(cyl(0.05, 0.06, 1.7, 6), wood, lx, y + 0.85, lz)); const f = mk(new THREE.ConeGeometry(0.16, 0.42, 6), fl, lx, y + 1.9, lz); g.add(f); torches.push(new V3(lx, y + 2.0, lz)); }
    for (let j = 2; j < n - 2; j += 5) for (let i = 2; i < n - 2; i += 5) { if (!at(i, j) || !at(i + 1, j) || at(i - 1, j) || at(i + 2, j)) continue; const x0 = d.x0 + i * T, z0 = d.z0 + (j + 0.5) * T; g.add(mk(box(0.22, 3.2, 0.22), wood, x0 + 0.15, y + 1.6, z0)); g.add(mk(box(0.22, 3.2, 0.22), wood, x0 + 2 * T - 0.15, y + 1.6, z0)); g.add(mk(box(2 * T, 0.24, 0.26), wood, x0 + T, y + 3.3, z0)); }
    const cols = []; for (const [x0, z0, x1, z1] of d.boxes) cols.push(Col.addBox({ x0, z0, x1, z1, y0: y, h: 4.5 }));
    scene.add(g); this.list.set(d.id, { d, g, cols, torches });
  },
  set(d) {
    if (this.list.has(d.id)) return; if (d.kind === 'mine') return this.setMine(d); const g = new THREE.Group(), T = d.tile, n = d.n, y = SH.DUN.y, S = d.shape;
    if (!this.dark) { this.dark = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshBasicMaterial({ color: 0x050405 })); this.dark.rotation.x = -Math.PI / 2; this.dark.position.set(SH.DUN.x + 1800, y - 0.06, 0); scene.add(this.dark); }
    const cx = d.x0 + (S.c + 0.5) * T, cz = d.z0 + (S.c + 0.5) * T, RX = S.rx * T, RZ = S.rz * T, rim = a => 1 + 0.07 * Math.sin(a * S.lobes + S.wob);
    const at = (a, k, out) => out.set(cx + Math.cos(a) * RX * rim(a) * k, 0, cz + Math.sin(a) * RZ * rim(a) * k);
    // ring geometry following the arena outline: from k0 to k1 (multiples of the rim) at heights h0..h1
    const ring = (k0, k1, h0, h1, col, seg = 96) => { const pos = [], idx = [], q = new V3(), p2 = new V3(); for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; at(a, k0, q); at(a, k1, p2); pos.push(q.x, y + h0, q.z, p2.x, y + h1, p2.z); if (i < seg) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.95, side: THREE.DoubleSide })); m.receiveShadow = true; g.add(m); return m; };
    // sand
    { const pos = [], idx = [], seg = 96, q = new V3(); pos.push(cx, y + 0.01, cz); for (let i = 0; i <= seg; i++) { at(i / seg * Math.PI * 2, 1.02, q); pos.push(q.x, y + 0.01, q.z); if (i < seg) idx.push(0, i + 2, i + 1); } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb89a6c, roughness: 1 })); m.receiveShadow = true; g.add(m);
      for (let k = 0; k < 14; k++) { const a = rand(0, 6.28), r = rand(0, 0.8); at(a, r, q); const st = mk(new THREE.CircleGeometry(rand(0.4, 1.4), 10), new THREE.MeshBasicMaterial({ color: pick([0x7a2a1e, 0x9a8460, 0x6a5a40]), transparent: true, opacity: 0.35, depthWrite: false })); st.rotation.x = -Math.PI / 2; st.position.set(q.x, y + 0.02, q.z); g.add(st); } }
    // the arena wall (podium) and the tiers of the stands behind it
    ring(1.0, 1.0, 0, 3.6, 0xa89880); ring(1.0, 1.05, 3.6, 3.6, 0x8a7a64);
    const tiers = 5, rows = []; for (let t = 0; t < tiers; t++) { const k0 = 1.05 + t * 0.07, k1 = k0 + 0.07, h = 3.6 + t * 1.25; ring(k0, k0, h, h + 1.25, t % 2 ? 0x9a8a74 : 0x8e7e68); ring(k0, k1, h + 1.25, h + 1.25, t % 2 ? 0x7a6a56 : 0x84745e); rows.push({ k: k0 + 0.035, h: h + 1.25 }); }
    ring(1.05 + tiers * 0.07, 1.05 + tiers * 0.07, 3.6 + tiers * 1.25, 3.6 + tiers * 1.25 + 3, 0xa09078);
    // columns and arches along the top
    const top = 3.6 + tiers * 1.25, kTop = 1.05 + tiers * 0.07, colM = mat(0xc8bca4, { rough: 0.8 }), q = new V3(), q2 = new V3();
    for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; at(a, kTop - 0.01, q); const c1 = mk(cyl(0.35, 0.4, 3.2, 8), colM, q.x, y + top + 1.6, q.z); g.add(c1); at(a + Math.PI / 40, kTop - 0.01, q2); const arch = mk(box(0.5, 0.45, 0.5), colM, q2.x, y + top + 3.35, q2.z); arch.scale.x = q.distanceTo(q2) * 2.1; arch.rotation.y = -a - Math.PI / 2; g.add(arch); }
    // the crowd
    this.crowd = this.crowd || []; const people = [];
    try { const N = 260, geo = new THREE.CylinderGeometry(0.22, 0.28, 0.9, 6), im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), N), headG = new THREE.SphereGeometry(0.16, 6, 5), ih = new THREE.InstancedMesh(headG, new THREE.MeshStandardMaterial({ color: 0xd8b08a, roughness: 0.8 }), N), m4 = new THREE.Matrix4(), cl = new THREE.Color();
      for (let i = 0; i < N; i++) { const row = pick(rows), a = rand(0, 6.28); if (Math.abs(angWrap(a - Math.PI / 2)) < 0.22) continue; at(a, row.k + rand(-0.015, 0.015), q); const p = { x: q.x, y: y + row.h + 0.45, z: q.z, ph: rand(0, 6.28), i }; people.push(p); m4.makeTranslation(p.x, p.y, p.z); im.setMatrixAt(i, m4); m4.makeTranslation(p.x, p.y + 0.6, p.z); ih.setMatrixAt(i, m4); if (im.setColorAt) im.setColorAt(i, cl.setHex(pick([0x8a2a2a, 0x2a4a8a, 0x6a6a2a, 0x4a2a6a, 0x8a6a3a, 0x3a6a4a, 0x9a9080]))); }
      if (im.instanceColor) im.instanceColor.needsUpdate = true; g.add(im); g.add(ih); this.crowd.push({ did: d.id, im, ih, people, m4 }); } catch (e) { }
    // gates: an arch of stone with a dark opening and iron bars, on the rim facing in
    const ironM = mat(0x2a2a2e, { metal: 0.7, rough: 0.5 }), stoneM = mat(0xb0a28a, { rough: 0.85 });
    for (const [gi, gj] of d.gates || []) { const gx = d.x0 + (gi + 0.5) * T, gz = d.z0 + (gj + 0.5) * T, a = Math.atan2((gz - cz) / RZ, (gx - cx) / RX); at(a, 1.0, q); const G2 = new THREE.Group(); G2.position.set(q.x, y, q.z); G2.rotation.y = -a + Math.PI / 2;
      G2.add(mk(box(4.2, 4.6, 1.2), stoneM, 0, 2.3, 0.3)); const hole = mk(box(2.6, 3.4, 1.3), new THREE.MeshBasicMaterial({ color: 0x050304 }), 0, 1.7, 0.25); G2.add(hole); for (let k = -2; k <= 2; k++) G2.add(mk(box(0.08, 3.3, 0.08), ironM, k * 0.55, 1.7, -0.45)); for (const yy of [1.1, 2.4]) G2.add(mk(box(2.6, 0.08, 0.08), ironM, 0, yy, -0.45)); g.add(G2); }
    // braziers around the rim, and lights that follow you to the nearest ones
    const torches = [], bowlM = mat(0x3a3430, { metal: 0.6, rough: 0.5 });
    for (const [li, lj] of d.lights || []) { const lx = d.x0 + (li + 0.5) * T, lz = d.z0 + (lj + 0.5) * T, a = Math.atan2((lz - cz) / RZ, (lx - cx) / RX); at(a, 0.95, q); const B = new THREE.Group(); B.position.set(q.x, y, q.z); B.add(mk(cyl(0.08, 0.12, 1.3, 6), bowlM, 0, 0.65, 0)); B.add(mk(cyl(0.45, 0.25, 0.3, 10), bowlM, 0, 1.4, 0)); B.add(mk(sph(0.3, 8), new THREE.MeshBasicMaterial({ color: 0xffa040 }), 0, 1.6, 0)); g.add(B); torches.push(new V3(q.x, y + 2.2, q.z)); }
    // cover: weathered column stumps and fallen blocks where the pillars are
    for (const [ci, cj, cw, ch] of d.cover || []) { const x = d.x0 + (ci + cw / 2) * T, z = d.z0 + (cj + ch / 2) * T, w = cw * T, h = ch * T; const r = Math.min(w, h) * 0.45; const hh = rand(1.6, 3.6); g.add(mk(cyl(r * 0.85, r, hh, 10), stoneM, x, y + hh / 2, z)); g.add(mk(cyl(r * 1.1, r * 1.15, 0.3, 10), stoneM, x, y + 0.15, z)); if (Math.random() < 0.6) { const blk = mk(cyl(r * 0.8, r * 0.85, rand(1, 1.6), 10), stoneM, x + rand(-1, 1) * w * 0.6, y + r * 0.8, z + rand(-1, 1) * h * 0.6); blk.rotation.z = Math.PI / 2; blk.rotation.y = rand(0, 3); g.add(blk); } }
    // banners hanging over the wall
    for (let i = 0; i < 12; i++) { const a = (i + 0.25) / 12 * Math.PI * 2; at(a, 1.004, q); const bn = mk(box(1.1, 2.2, 0.04), mat(pick([0x8a1a1a, 0x1a3a7a, 0x7a6a1a]), { rough: 0.9 }), q.x, y + 2.5, q.z); bn.rotation.y = -a + Math.PI / 2; g.add(bn); }
    const cols = []; for (const [x0, z0, x1, z1] of d.boxes) cols.push(Col.addBox({ x0, z0, x1, z1, y0: y, h: 4.5 }));
    scene.add(g); this.list.set(d.id, { d, g, cols, torches });
  },
  cheer(e) { const big = !!e.big; SFX.noise({ dur: big ? 3.5 : 2.2, f: 900, f2: 600, q: 0.4, v: big ? 0.55 : 0.35, a: 0.3 }); SFX.noise({ dur: big ? 3 : 1.8, f: 1800, f2: 1200, q: 0.6, v: 0.2, a: 0.4 }); for (const C of this.crowd || []) C.cheerUntil = G.time + (big ? 5 : 3); },
  remove(id) { const o = this.list.get(id); if (!o) return; scene.remove(o.g); for (const c of o.cols) Col.removeBox(c); this.list.delete(id); this.crowd = (this.crowd || []).filter(C => C.did !== id); },
  load(L) { for (const id of [...this.list.keys()]) this.remove(id); for (const d of L || []) this.set(d); },
  inside(x) { return x > SH.DUN.x; },
  twistAt(x) { for (const o of this.list.values()) if (x >= o.d.x0 - 5 && x <= o.d.x0 + o.d.n * o.d.tile + 5) return o.d.twist; return null; },
  update(dt) {
    if (!this.lights.length) for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffa850, 0, 16, 1.6); scene.add(l); this.lights.push(l); }
    const c = me(); const inD = c && this.inside(c.pos.x); let ts = [];
    if (inD) for (const o of this.list.values()) for (const t of o.torches) ts.push(t); ts.sort((a, b) => a.distanceToSquared(c.pos) - b.distanceToSquared(c.pos));
    this.lights.forEach((l, i) => { const t = ts[i]; if (t && t.distanceTo(c.pos) < 30) { l.position.copy(t); l.intensity = (this.twistAt(c.pos.x) === 'dark' ? 0.45 : 1.6) + Math.sin(G.time * 9 + i) * 0.15; } else l.intensity = 0; });
    { const el = $('twistTag'), tw = inD && this.twistAt(c.pos.x), T = tw && SH.TWISTS[tw]; if (T && T.name) { el.classList.remove('hidden'); el.textContent = 'Arena twist: ' + T.name; el.title = T.desc; } else el.classList.add('hidden'); }
    for (const C of this.crowd || []) { if (!inD) break; const hype = C.cheerUntil > G.time ? 1 : 0.15; for (const p of C.people) { const yy = p.y + Math.max(0, Math.sin(G.time * (hype > 0.5 ? 9 : 3) + p.ph)) * 0.25 * hype; C.m4.makeTranslation(p.x, yy, p.z); C.im.setMatrixAt(p.i, C.m4); C.m4.makeTranslation(p.x, yy + 0.6, p.z); C.ih.setMatrixAt(p.i, C.m4); } C.im.instanceMatrix.needsUpdate = true; C.ih.instanceMatrix.needsUpdate = true; }
    this.fireT = (this.fireT || 0) + dt; if (this.fireT > 0.05) { this.fireT = 0; for (const s of Structs.map.values()) { if (!s.burn) continue; const B = SH.BUILDS[s.type], bx = SH.pieceBoxes(s.type, s.x, s.z, s.rot)[0]; for (let i = 0; i < 3; i++) { const x = bx ? rand(bx.x0, bx.x1) : s.x + rand(-0.6, 0.6), z = bx ? rand(bx.z0, bx.z1) : s.z + rand(-0.6, 0.6), y = (s.y || 0) + rand(0.2, (B.h || 2) * 0.9); FXS.spawn(new V3(x, y, z), rand(-0.2, 0.2), rand(1.2, 2.4), rand(-0.2, 0.2), pick([0xff7a20, 0xffb040, 0xff5010]), rand(0.35, 0.7)); if (Math.random() < 0.3) FXS.spawn(new V3(x, y + 1, z), rand(-0.3, 0.3), rand(0.8, 1.4), rand(-0.3, 0.3), 0x3a3430, rand(0.8, 1.4)); } } }
    if (Structs.shaking) for (const s of Structs.shaking) { s.shakeT -= dt; if (s.shakeT <= 0 || !s.obj) { if (s.obj) s.obj.position.set(s.x, s.y, s.z); Structs.shaking.delete(s); } else s.obj.position.set(s.x + rand(-0.05, 0.05), s.y, s.z + rand(-0.05, 0.05)); }
    Portals.update(dt);
  }
};
const Portals = {
  list: new Map(),
  set(p) { if (this.list.has(p.id)) return; const g = new THREE.Group(), col = p.kind === 'exit' ? 0x7ad8ff : p.kind === 'down' ? (p.mine >= 5 ? 0xff2a10 : 0xffa030) : [0, 0x9a7aff, 0xa86aff, 0xc05ae8, 0xe04ab8, 0xff3a6a][p.tier] || 0xa86aff;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.09, 10, 36), new THREE.MeshBasicMaterial({ color: col })); ring.position.y = 1.15; g.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.9, 32), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })); disc.position.y = 1.15; g.add(disc);
    g.position.set(p.x, GH(p.x, p.z), p.z); scene.add(g); this.list.set(p.id, { p, g, ring, disc, col }); SFX.zap(g.position); },
  remove(id) { const o = this.list.get(id); if (o) { scene.remove(o.g); this.list.delete(id); } },
  load(L) { for (const id of [...this.list.keys()]) this.remove(id); for (const p of L || []) this.set(p); },
  nearest(x, z, r) { let best = null, bd = r; for (const o of this.list.values()) { const d = Math.hypot(o.p.x - x, o.p.z - z); if (d < bd) { bd = d; best = o.p; } } return best; },
  update(dt) { const cam = camera.position; for (const o of this.list.values()) { o.g.rotation.y = Math.atan2(cam.x - o.p.x, cam.z - o.p.z); o.disc.material.opacity = 0.35 + 0.15 * Math.sin(G.time * 3); o.ring.rotation.z += dt * 0.8; if (Math.random() < 0.5) { const a = rand(0, 6.28); FXS.spawn(new V3(o.p.x + Math.cos(a) * 0.9, o.g.position.y + 1.15 + Math.sin(a) * 0.9, o.p.z), -Math.cos(a) * 0.8, -Math.sin(a) * 0.8, 0, o.col, 0.8); } } }
};
