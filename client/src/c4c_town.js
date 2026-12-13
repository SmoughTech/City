/* ================= STARTER TOWN (client rendering) ================= */
const TOWN = SH.genTown(), FORTS_C = SH.genForts();
function dirtTexture(base, rep) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3500; i++) { const g = randi(70, 130); x.fillStyle = `rgba(${g + 20},${g},${g - 30},${rand(0.08, 0.3)})`; x.fillRect(rand(0, 256), rand(0, 256), rand(1, 4), rand(1, 4)); }
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(60,48,30,${rand(0.05, 0.15)})`; x.beginPath(); x.ellipse(rand(0, 256), rand(0, 256), rand(6, 26), rand(4, 14), rand(0, 3), 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.anisotropy = 4; return t;
}
function cobbleTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#5d574c'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 140; i++) { x.fillStyle = `hsl(35,${randi(4, 10)}%,${randi(34, 50)}%)`; x.beginPath(); x.ellipse(rand(0, 256), rand(0, 256), rand(8, 14), rand(6, 11), rand(0, 3), 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4); return t;
}
const Town = {
  roofs: [], lights: [], faders: [], built: false, forts: FORTS_C,
  fmat(color) { return new THREE.MeshStandardMaterial({ color, roughness: 0.95, transparent: false, opacity: 1 }); },
  occludes(b, h, px, pz, dx, dz) {
    const dmax = (h - 1.0) / 1.57 + 0.35; const pad = 0.45;
    for (let d = 0.15; d <= dmax; d += 0.3) { const x = px + dx * d, z = pz + dz * d; if (x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) return true; }
    return false;
  },
  /* the island city depends on this world's islands: build it when the terrain is known, and rebuild it if the world changes */
  syncIsle(seed) { if (this.isleSeed === seed) return; this.isleSeed = seed; for (const o of this.isleObjs || []) scene.remove(o); this.isleObjs = []; const i = FORTS_C.findIndex(F => F.id === 'isle'); if (i >= 0) FORTS_C.splice(i, 1);
    const F = SH.genForts().find(F => F.id === 'isle'); if (!F) return; FORTS_C.push(F); const n0 = scene.children.length; if (this.built) this.buildOne(F, true); this.isleObjs = scene.children.slice(n0); },
  build() {
    if (this.built) return; this.built = true;
    this.buildOne(TOWN, false); for (const F of FORTS_C) this.buildOne(F, true);
  },
  /* one walled place: the starter town, or a fort (taller palisade, barracks, no well) */
  buildOne(TOWN, fort) {
    const n0 = scene.children.length; try { this.buildParts(TOWN, fort); } finally { this.mergeStatic(n0); }
  },
  /* the town is hundreds of small static pieces: fold them into one mesh per look per 20 m patch (fading pieces keep their own material) */
  mergeStatic(n0) {
    if (!canMerge()) return; const fade = new Set(); for (const f of this.faders) for (const m of f.mats) fade.add(m); const roofs = new Set(this.roofs.map(r => r.roof));
    const by = new Map(); scene.updateMatrixWorld(true);
    for (const top of scene.children.slice(n0)) { if (roofs.has(top) || top.instanceMatrix) continue;
      top.traverse(o => { if (!o.isMesh || o.instanceMatrix || o.children.length || !o.visible || Array.isArray(o.material)) return; const id = fade.has(o.material) ? 'F' + o.material.uuid : mergeKey(o.material); if (id == null) return;
        const e = o.matrixWorld.elements, key = id + '@' + Math.floor(e[12] / 20) + ',' + Math.floor(e[14] / 20); let L = by.get(key); if (!L) by.set(key, L = []); L.push(o); }); }
    for (const list of by.values()) { if (list.length < 2) continue; const own = fade.has(list[0].material);
      try { const geo = bakeGeos(list.map(o => ({ geo: o.geometry, m: o.matrixWorld.clone(), color: o.material.color })), !own); const mesh = new THREE.Mesh(geo, own ? list[0].material : mergedMat(list[0].material)); mesh.castShadow = list.some(o => o.castShadow); mesh.receiveShadow = list.some(o => o.receiveShadow); for (const o of list) o.parent.remove(o); scene.add(mesh); } catch (e) { console.warn('town merge skipped', e); } }
    for (const top of scene.children.slice(n0)) if (top.isGroup && !roofs.has(top) && top.children.length === 0) scene.remove(top);
  },
  buildParts(TOWN, fort) {
    const T = TOWN.half, CX = TOWN.cx, CZ = TOWN.cz, PH = fort ? 3.2 : 2.6;
    for (const b of TOWN.boxes) Col.addBox(b);
    // ground inside the walls and roads
    const flat = (w, d, mtl, x, z, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mtl); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m; };
    { const gnd = new THREE.Mesh(new THREE.CircleGeometry(T + 0.6, 64), new THREE.MeshStandardMaterial({ map: dirtTexture(fort ? '#5a5444' : '#6a6244', [10, 10]), roughness: 1 })); gnd.rotation.x = -Math.PI / 2; gnd.position.set(CX, 0.003, CZ); gnd.receiveShadow = true; scene.add(gnd); }
    const road = new THREE.MeshStandardMaterial({ map: dirtTexture('#7a6a4a', [1, 14]), roughness: 1 });
    flat(4.6, T * 2 + 14, road, CX, CZ, 0.006); const road2 = flat(4.6, T * 2 + 14, road, CX, CZ, 0.0065); road2.rotation.z = Math.PI / 2;
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(5.6, 40), new THREE.MeshStandardMaterial({ map: cobbleTexture(), roughness: 0.95 })); plaza.rotation.x = -Math.PI / 2; plaza.position.set(CX, 0.009, CZ); plaza.receiveShadow = true; scene.add(plaza);
    // palisade: a ring of pointed logs, in short arcs so the stretch between you and the camera can fade
    const spacing = 0.36, logG = new THREE.CylinderGeometry(0.17, 0.19, PH, 6).translate(0, PH / 2, 0), tipG = new THREE.ConeGeometry(0.17, 0.4, 6).translate(0, PH + 0.2, 0);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new V3(); let li = 0;
    for (const [a0, a1] of TOWN.arcs) { const total = Math.round((a1 - a0) * T / spacing), per = 27;
      for (let s0 = 0; s0 < total; s0 += per) { const n = Math.min(per, total - s0); const lm = this.fmat(fort ? 0x4a3828 : 0x5a4028), tm = this.fmat(0x4a3420); const logM = new THREE.InstancedMesh(logG, lm, n), tipM = new THREE.InstancedMesh(tipG, tm, n); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
        for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * (s0 + i + 0.5) / total, x = CX + Math.cos(a) * T, z = CZ + Math.sin(a) * T; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); const h = 0.92 + ((li * 37) % 17) / 100; q.setFromAxisAngle(UP, li++); m4.compose(new V3(x, 0, z), q, sv.set(1, h, 1)); logM.setMatrixAt(i, m4); tipM.setMatrixAt(i, m4); }
        logM.castShadow = tipM.castShadow = true; logM.receiveShadow = true; scene.add(logM); scene.add(tipM); Far.tag(logM, (x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + 0.5); Far.tag(tipM, (x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + 0.5);
        this.faders.push({ mats: [lm, tm], box: { x0: x0 - 0.3, z0: z0 - 0.3, x1: x1 + 0.3, z1: z1 + 0.3 }, h: PH + 0.4, fade: 1 }); } }
    // towers
    const wood = mat(0x5a4028), dark = mat(0x3e2c1c), roofC = mat(0x6a3a2a);
    for (const b of TOWN.boxes) if (b.kind === 'tower') {
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, w = b.x1 - b.x0, H = b.h; const dm = this.fmat(0x3e2c1c), wm = this.fmat(0x5a4028), rm = this.fmat(0x6a3a2a);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) scene.add(mk(box(0.2, H, 0.2), dm, cx + sx * (w / 2 - 0.1), H / 2, cz + sz * (w / 2 - 0.1)));
      scene.add(mk(box(w + 0.3, 0.15, w + 0.3), wm, cx, H - 0.9, cz)); scene.add(mk(box(w + 0.3, 0.5, 0.08), wm, cx, H - 0.6, cz - w / 2 - 0.1)); scene.add(mk(box(w + 0.3, 0.5, 0.08), wm, cx, H - 0.6, cz + w / 2 + 0.1));
      const rf = mk(new THREE.ConeGeometry(w * 0.95, 1.2, 4), rm, cx, H + 0.45, cz); rf.rotation.y = Math.PI / 4; scene.add(rf);
      this.faders.push({ mats: [dm, wm, rm], box: b, h: H + 1, fade: 1 });
    }
    // houses
    const plaster = mat(0xd8cdb0, { rough: 0.95 }), timber = mat(0x4a3424), floor = mat(0x7a5a3a);
    for (const h of TOWN.houses) {
      for (const wl of h.walls) { const w = wl.x1 - wl.x0, d = wl.z1 - wl.z0; const pm = this.fmat(h.kind === 'smithy' ? 0x6a6a66 : 0xd8cdb0), tm = this.fmat(0x4a3424); const m = mk(box(w, wl.h, d), pm, (wl.x0 + wl.x1) / 2, wl.h / 2, (wl.z0 + wl.z1) / 2); m.receiveShadow = true; scene.add(m); scene.add(mk(box(w + 0.03, 0.16, d + 0.03), tm, (wl.x0 + wl.x1) / 2, wl.h - 0.05, (wl.z0 + wl.z1) / 2));
        // a timber frame over the plaster and a stone footing under it
        const [tg, fg] = GX.wallFrame(wl), wm = GX.pbr('wood', { color: 0xd8ccb8, transparent: false, opacity: 1 }), tf = new THREE.Mesh(tg, wm), ft = new THREE.Mesh(fg, this.stoneM || (this.stoneM = GX.pbr('stone'))); tf.castShadow = true; tf.receiveShadow = true; ft.receiveShadow = true; scene.add(tf); scene.add(ft);
        this.faders.push({ mats: [pm, tm, wm], box: wl, h: 2.6, fade: 1 }); }
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) scene.add(mk(box(0.26, 2.52, 0.26), timber, h.cx + sx * h.w / 2, 1.26, h.cz + sz * h.d / 2));
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(h.w, h.d), floor); fl.rotation.x = -Math.PI / 2; fl.position.set(h.cx, 0.012, h.cz); fl.receiveShadow = true; scene.add(fl);
      // furniture
      if (h.kind === 'house') { for (const b of h.beds || []) { const hz = Math.cos(b.yaw); scene.add(mk(box(1.0, 0.35, 1.9), mat(0x6a4a2a), b.x, 0.18, b.z)); scene.add(mk(box(0.9, 0.1, 1.7), mat(0xc8b8a0), b.x, 0.4, b.z)); scene.add(mk(box(0.6, 0.12, 0.34), mat(0xe8e0d0), b.x, 0.5, b.z + hz * 0.68)); scene.add(mk(box(1.02, 0.55, 0.1), mat(0x5a3a20), b.x, 0.45, b.z + hz * 0.95)); } scene.add(mk(box(0.9, 0.5, 0.6), mat(0x6a4a2a), h.cx + h.w / 2 - 0.8, 0.25, h.cz)); }
      if (h.kind === 'tavern') { for (const [x, z] of [[-1.5, -1.2], [1.2, 1.2], [1.5, -1.4]]) { scene.add(mk(cyl(0.5, 0.5, 0.08, 10), mat(0x7a5a3a), h.cx + x, 0.75, h.cz + z)); scene.add(mk(cyl(0.08, 0.1, 0.72, 6), timber, h.cx + x, 0.36, h.cz + z)); } scene.add(mk(box(0.6, 1.05, 4.4), mat(0x6a4a2a), h.cx + 2.6, 0.52, h.cz)); for (let i = 0; i < 3; i++) scene.add(mk(cyl(0.3, 0.3, 0.7, 10), mat(0x7a5a38), h.cx + 3.0, 0.35, h.cz - 1.4 + i * 1.4)); const sign = mk(box(0.06, 0.5, 1.2), mat(0x8a6a3a), h.cx - h.w / 2 - 0.45, 2.2, h.cz + 1.3); scene.add(sign); }
      // roof: gable along the longer side, fades when you step inside
      // thatch: thick layered straw, each roof weathered a little differently (the smithy's is smoke-darkened)
      const wth = Math.random(), sk = h.kind === 'smithy' ? 0.62 : h.kind === 'tavern' ? 0.86 : 1, rm = GX.pbr('thatch', { roughness: 1, transparent: false, opacity: 1 }); rm.color.setRGB((0.92 - wth * 0.22) * sk, (0.9 - wth * 0.2) * sk, (0.84 - wth * 0.1) * sk); rm.normalScale.set(1.3, 1.3);
      const roof = new THREE.Group(); roof.position.set(h.cx, 2.5, h.cz);
      const along = h.w >= h.d, span = (along ? h.d : h.w) / 2 + 0.35, len = (along ? h.w : h.d) + 0.6, pitch = 0.62, slope = span / Math.cos(pitch);
      for (const s of [-1, 1]) { const pg = new THREE.BoxGeometry(along ? len + 0.5 : slope + 0.45, 0.34, along ? slope + 0.45 : len + 0.5); GX.uvScale(pg, len / 3, slope / 3.2, !along); const p = new THREE.Mesh(pg, rm); p.castShadow = true; p.receiveShadow = true; if (along) { p.rotation.x = -s * pitch; p.position.set(0, Math.tan(pitch) * span / 2 + 0.1, -s * span / 2); } else { p.rotation.z = s * pitch; p.position.set(-s * span / 2, Math.tan(pitch) * span / 2 + 0.1, 0); } roof.add(p); }
      // gable ends: flush with the outside of the end walls, shaped to the underside of the roof so nothing overlaps
      const tp = Math.tan(pitch), under = x => tp * (span - Math.abs(x)) - 0.05 / Math.cos(pitch) - 0.015, bw = span - 0.11;
      const gable = new THREE.Shape(); gable.moveTo(-bw, 0); gable.lineTo(bw, 0); gable.lineTo(bw, Math.max(0, under(bw))); gable.lineTo(0, under(0)); gable.lineTo(-bw, Math.max(0, under(bw))); gable.closePath();
      const gg = new THREE.ShapeGeometry(gable); const gmat = new THREE.MeshStandardMaterial({ color: 0xc8bc9c, roughness: 0.95, side: THREE.DoubleSide });
      for (const s of [-1, 1]) { const gm = new THREE.Mesh(gg, gmat); const off = len / 2 - 0.3 + 0.245; if (along) { gm.rotation.y = Math.PI / 2; gm.position.x = s * off; } else gm.position.z = s * off; roof.add(gm); }
      { const cg = new THREE.CylinderGeometry(0.24, 0.24, len + 0.5, 9); GX.uvScale(cg, 1, len / 3); cg.rotateZ(Math.PI / 2); if (!along) cg.rotateY(Math.PI / 2); const cap = new THREE.Mesh(cg, rm); cap.position.y = tp * span + 0.24; cap.castShadow = true; roof.add(cap); }   // the ridge roll
      scene.add(roof); this.roofs.push({ h, roof, mats: roof.children.map(c => c.material), fade: 1 });
    }
    // well, stalls, props, braziers
    for (const p of TOWN.props) {
      const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = p.rot || 0;
      if (p.kind === 'stall') { g.add(mk(box(2.2, 0.9, 0.8), mat(0x7a5a3a), 0, 0.45, 0)); for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(mk(box(0.1, 2.2, 0.1), timber, sx * 1.05, 1.1, sz * 0.38)); const cl = pick([0xb03a2a, 0x2a5a9a, 0xc8a030, 0x3a7a3a]); for (let i = 0; i < 6; i++) { const s = mk(box(0.37, 0.05, 1.2), mat(i % 2 ? cl : 0xe8e0d0), -0.93 + i * 0.37, 2.25, 0); s.rotation.x = 0.18; g.add(s); } for (let i = 0; i < 5; i++) g.add(mk(sph(0.08, 6), mat(pick([0xc0182a, 0xe07a20, 0x8aa04a, 0xd8c0d0])), rand(-0.9, 0.9), 0.95, rand(-0.25, 0.25))); }
      else if (p.kind === 'anvil') { g.add(mk(box(0.3, 0.4, 0.3), mat(0x4a3424), 0, 0.2, 0)); g.add(mk(box(0.55, 0.18, 0.24), mat(0x3a3a3e, { metal: 1 }), 0, 0.5, 0)); }
      else if (p.kind === 'forge') { g.add(mk(box(1.5, 1.0, 1.5), mat(0x6a645c), 0, 0.5, 0)); g.add(mk(box(0.8, 0.12, 0.8), mat(0xff5a10, { emissive: 0xff4a00 }), 0, 1.02, 0)); g.add(mk(box(0.5, 1.8, 0.5), mat(0x5a544c), -0.4, 1.8, -0.4)); this.lights.push({ x: p.x, y: 1.4, z: p.z, i: 1.8 }); }
      else if (p.kind === 'brazier') { g.add(mk(cyl(0.06, 0.08, 1.0, 6), mat(0x2e2a26, { metal: 1 }), 0, 0.5, 0)); g.add(mk(cyl(0.3, 0.18, 0.22, 8), mat(0x2e2a26, { metal: 1 }), 0, 1.1, 0)); coalBed((geo, mt, x, y, z) => { const o = mk(geo, mt, x, y, z); g.add(o); return o; }, true, c => mat(c), 0, 1.23, 0, 0.27); this.lights.push({ x: p.x, y: 1.6, z: p.z, i: 1.6, fire: true, fy: 1.22, fw: 0.5, fh: 0.78 }); }
      else if (p.kind === 'barrels') { for (const [x, z] of [[-0.25, -0.2], [0.3, 0.1], [-0.1, 0.35]]) g.add(mk(cyl(0.28, 0.28, 0.8, 10), mat(0x7a5a38), x, 0.4, z)); }
      else if (p.kind === 'crates') { g.add(mk(box(0.7, 0.7, 0.7), mat(0x8a6a40), -0.15, 0.35, 0)); g.add(mk(box(0.5, 0.5, 0.5), mat(0x9a7a48), 0.3, 0.25, 0.25)); g.add(mk(box(0.5, 0.5, 0.5), mat(0x8a6a40), -0.1, 0.95, 0.05)); }
      else if (p.kind === 'standard') { g.add(mk(cyl(0.08, 0.1, 5.2, 8), mat(0x4a3424), 0, 2.6, 0)); g.add(mk(sph(0.14, 8), mat(0xd8b850, { metal: 0.8 }), 0, 5.25, 0)); { const arm = mk(cyl(0.04, 0.04, 1.6, 6), mat(0x4a3424), 0.75, 4.9, 0); arm.rotation.z = Math.PI / 2; g.add(arm); } const fm = mat(fort ? 0x5a2222 : 0x3a5a8a, { rough: 0.85 }); fm.side = THREE.DoubleSide; const fl = mk(box(1.4, 2.0, 0.03), fm, 0.75, 3.85, 0); g.add(fl); g.add(mk(box(0.6, 0.6, 0.04), mat(0xd8b850), 0.75, 4.05, 0)); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; g.add(mk(box(0.3, 0.25, 0.3), mat(0x7d7a74), Math.cos(a) * 0.35, 0.12, Math.sin(a) * 0.35)); } const so = { flag: fl, mat: fm }; if (fort) TOWN.standardObj = so; else this.standard = so; }
      else if (p.kind === 'hay') { const hh = mk(cyl(0.55, 0.55, 1.0, 12), mat(0xc8a858), 0, 0.55, 0); hh.rotation.z = Math.PI / 2; g.add(hh); }
      else if (p.kind === 'bench') { g.add(mk(box(1.6, 0.08, 0.4), mat(0x7a5a38), 0, 0.45, 0)); g.add(mk(box(0.1, 0.45, 0.35), timber, -0.7, 0.22, 0)); g.add(mk(box(0.1, 0.45, 0.35), timber, 0.7, 0.22, 0)); }
      g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); scene.add(g);
    }
    // well
    const wl = new THREE.Group(); wl.add(mk(cyl(0.85, 0.9, 0.9, 14, true), mat(0x7d7a74), 0, 0.45, 0)); wl.add(mk(cyl(0.7, 0.7, 0.02, 14), mat(0x1a2a3a, { rough: 0.2 }), 0, 0.6, 0)); for (const s of [-1, 1]) wl.add(mk(box(0.12, 1.8, 0.12), timber, s * 0.8, 0.9, 0)); { const ax = mk(cyl(0.06, 0.06, 1.7, 6), timber, 0, 1.6, 0); ax.rotation.z = Math.PI / 2; wl.add(ax); } const wr = mk(new THREE.ConeGeometry(1.25, 0.7, 4), roofC, 0, 2.1, 0); wr.rotation.y = Math.PI / 4; wl.add(wr);
    wl.position.set(CX, 0, CZ); wl.traverse(o => { if (o.isMesh) o.castShadow = true; }); if (!fort) scene.add(wl);
    // gate arches
    for (const [x, z, r] of [[0, -T, 0], [0, T, 0], [-T, 0, Math.PI / 2], [T, 0, Math.PI / 2]]) { const a = mk(box(5.4, 0.35, 0.4), wood, CX + x, PH + 0.7, CZ + z); a.rotation.y = r; scene.add(a); }
  },
  update(dt) {
    const c = me(); const px = c ? c.pos.x : 1e9, pz = c ? c.pos.z : 1e9;
    const cy = G.camYaw || 0, dx = Math.sin(cy), dz = Math.cos(cy); const k = Math.min(1, dt * 7);
    for (const f of this.faders) {
      const b = f.box; if (f.fade === 1 && (Math.abs(b.x0 - px) > 40 || Math.abs(b.z0 - pz) > 40)) continue; const near = px > b.x0 - 9 && px < b.x1 + 9 && pz > b.z0 - 9 && pz < b.z1 + 9;
      const inside = f.roof && px > b.x0 && px < b.x1 && pz > b.z0 && pz < b.z1; const target = inside ? 0.06 : near && this.occludes(b, f.h, px, pz, dx, dz) ? 0.22 : 1; if (Math.abs(target - f.fade) < 0.005 && f.fade === target) continue;
      f.fade += (target - f.fade) * k; if (Math.abs(target - f.fade) < 0.01) f.fade = target;
      for (const m of f.mats) { m.opacity = f.fade; m.depthWrite = f.fade > 0.95; m.transparent = f.fade < 0.999; }
    }
    for (const r of this.roofs) {
      if (r.fade === 1 && (Math.abs(r.h.cx - px) > 40 || Math.abs(r.h.cz - pz) > 40)) continue;
      const inside = Math.abs(px - r.h.cx) < r.h.w / 2 + 0.2 && Math.abs(pz - r.h.cz) < r.h.d / 2 + 0.2;
      const hb = { x0: r.h.cx - r.h.w / 2 - 0.4, x1: r.h.cx + r.h.w / 2 + 0.4, z0: r.h.cz - r.h.d / 2 - 0.4, z1: r.h.cz + r.h.d / 2 + 0.4 };
      const target = inside ? 0.08 : this.occludes(hb, 4.6, px, pz, dx, dz) ? 0.25 : 1; if (r.fade === target) { r.roof.visible = r.fade > 0.03; continue; }
      r.fade += (target - r.fade) * Math.min(1, dt * 6); if (Math.abs(target - r.fade) < 0.01) r.fade = target;
      for (const m of new Set(r.mats)) { m.opacity = r.fade; m.depthWrite = r.fade > 0.95; m.transparent = r.fade < 0.999; }
      r.roof.visible = r.fade > 0.03;
    }
    for (const l of this.lights) if (l.fire && Math.abs(l.x - px) < 60 && Math.abs(l.z - pz) < 60 && Math.random() < 0.7) FXB.spawn(_sfx.set(l.x, 1.25, l.z), rand(-0.12, 0.12), rand(0.6, 1.4), rand(-0.12, 0.12), pick([0xff7a1a, 0xffa030, 0xff5010]), rand(0.3, 0.6), -1);
  }
};

/* ================= PROJECTILES & MAGIC EFFECTS (client) ================= */
const Shots = {
  map: new Map(),
  spawn(e) {
    let mesh;
    if (e.type === 'arrow' || e.type === 'bolt') mesh = arrowMesh(e.type === 'bolt');
    else if (e.type === 'ball') { mesh = new THREE.Group(); mesh.add(mk(sph(0.03, 6), mat(0x2a2a2e))); const tr = mk(cyl(0.01, 0.01, 1.2, 4), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.35 })); tr.rotation.x = Math.PI / 2; tr.position.z = -0.6; mesh.add(tr); }
    else if (e.type === 'cannon') { mesh = new THREE.Group(); mesh.add(mk(sph(0.15, 10), mat(0x1e1e22, { metal: 0.5 }))); }
    else if (e.type === 'boulder') { mesh = new THREE.Group(); const b = mk(new THREE.DodecahedronGeometry(0.55, 0), mat(0x7d7a74, { rough: 1 })); b.castShadow = true; mesh.add(b); }
    else if (e.type === 'spark') { mesh = new THREE.Group(); mesh.add(mk(sph(0.16, 10), mat(0xd0c0ff, { emissive: 0x8a6aff }))); mesh.add(glowSprite(0x9a7aff, 1.3)); }
    else if (e.type === 'fire') { mesh = new THREE.Group(); mesh.add(mk(sph(0.07, 8), mat(0xffa040, { emissive: 0xff6a1a }))); mesh.add(glowSprite(0xff7a2a, 0.55)); }
    else { mesh = new THREE.Group(); const c = mk(cone(0.05, 0.32, 6), MAT_ICE); c.position.y = -0.16; mesh.add(c); mesh.add(glowSprite(0x8fe3ff, 0.5)); }
    if (e.fire && mesh) { mesh.add(glowSprite(0xff7a2a, 0.5)); }
    const s = { id: e.id, type: e.type, mesh, pos: new V3(e.x, e.y, e.z), vel: new V3(e.vx, e.vy, e.vz), g: e.g, age: 0, fire: !!e.fire };
    scene.add(mesh); this.orient(s); this.map.set(e.id, s);
    const o = Net.chars.get(e.o); if (o && (e.type === 'arrow' || e.type === 'bolt')) SFX.twang(o.c.joints.haL);
  },
  orient(s) { orientTo(s.mesh, s.pos, _pa2.copy(s.pos).add(s.vel), UP); },
  step(dt) {
    for (const s of this.map.values()) {
      s.vel.y -= s.g * dt; s.pos.addScaledVector(s.vel, dt); s.age += dt; this.orient(s); if (s.fire && Math.random() < 0.7) FXS.spawn(s.pos.clone(), rand(-0.2, 0.2), rand(0.2, 0.6), rand(-0.2, 0.2), pick([0xff7a20, 0xffb040]), rand(0.25, 0.45));
      if (s.type === 'fire' && Math.random() < 0.9) FXB.spawn(s.pos, rand(-0.3, 0.3), rand(0, 0.5), rand(-0.3, 0.3), pick([0xff7a1a, 0xffa030, 0xff4a10]), rand(0.2, 0.45), -1);
      else if (s.type === 'ice') FXS.spawn(s.pos, rand(-0.2, 0.2), rand(-0.2, 0.2), rand(-0.2, 0.2), 0xbff0ff, 0.3);
      if (s.age > 5) this.drop(s.id);
    }
    // arrows in the ground and walls go away after a minute, ones in shields and creatures after three; ones in players stay until pulled out
    this.sweep = (this.sweep || 0) + dt; if (this.sweep > 1) { this.sweep = 0; for (let i = G.stuck.length - 1; i >= 0; i--) { const m = G.stuck[i], u = m.userData, age = G.time - (u.born != null ? u.born : (u.born = G.time)); const pl = u.cid && Net.chars.get(u.cid), keep = pl && pl.look && !pl.look.sp && pl.c.alive && u.pid; if ((!m.parent || m.parent === scene) ? age > 60 : (!keep && age > 180)) { if (m.parent) m.parent.remove(m); G.stuck.splice(i, 1); } } }
  },
  drop(id) { const s = this.map.get(id); if (!s) return; scene.remove(s.mesh); this.map.delete(id); },
  hit(e) {
    const s = this.map.get(e.id); if (!s) return; this.map.delete(e.id);
    const dir = s.vel.clone().normalize();
    if (e.ice) { scene.remove(s.mesh); const p = new V3(e.x != null ? e.x : s.pos.x, e.y != null ? e.y : s.pos.y, e.z != null ? e.z : s.pos.z); SFX.frost(p); FXS.burst(p, 30, 3, 0xbff0ff, 0.5, 6); return; }
    if (e.gone) { scene.remove(s.mesh); return; }
    if (e.shield) { const t = Net.chars.get(e.t); if (t && t.c.offObj) { SFX.thunk(s.pos); t.c.offObj.updateMatrixWorld(true); t.c.offObj.attach(s.mesh); s.mesh.userData.born = G.time; G.stuck.push(s.mesh); } else scene.remove(s.mesh); return trimStuck(); }
    if (e.t) {
      const t = Net.chars.get(e.t); const g = t && t.c.segs && t.c.segs[e.seg];
      if (g) { s.pos.set(e.x, e.y, e.z); if (t.c.joints) { const sp = segPoint(t.c, e.seg); s.pos.lerp(sp, 0.6); } s.pos.addScaledVector(dir, 0.07); s.mesh.position.copy(s.pos); g.updateMatrixWorld(true); g.attach(s.mesh); s.mesh.userData.pid = e.id; s.mesh.userData.cid = e.t; s.mesh.userData.born = G.time; G.stuck.push(s.mesh); }
      else scene.remove(s.mesh);
      return trimStuck();
    }
    s.pos.set(e.x, e.y, e.z); this.orient(s); SFX.thunk(s.pos); s.mesh.userData.born = G.time; G.stuck.push(s.mesh); trimStuck();
  },
  clear() { for (const s of this.map.values()) scene.remove(s.mesh); this.map.clear(); }
};
const _pa2 = new V3();
function trimStuck() { while (G.stuck.length > 160) { const m = G.stuck.shift(); if (m.parent) m.parent.remove(m); } }
const BOLTS = [], RINGS = [];
function boltLine(a, b) {
  const n = 9; let prev = a.clone(); const m = mat(0xe4dcff, { basic: true });
  for (let i = 1; i <= n; i++) {
    const t = i / n; const q = new V3().lerpVectors(a, b, t); if (i < n) q.add(new V3(rand(-0.25, 0.25), rand(-0.2, 0.2), rand(-0.25, 0.25)));
    const s = new THREE.Mesh(box(0.04, 1, 0.04), m); s.scale.y = prev.distanceTo(q); orientTo(s, prev, q, UP); s.position.lerpVectors(prev, q, 0.5); scene.add(s); BOLTS.push({ m: s, t: 0.16 });
    if (Math.random() < 0.5) FXS.spawn(q, rand(-1, 1), rand(-1, 1), rand(-1, 1), 0xc8b8ff, 0.3); prev = q;
  }
  flashLight.position.copy(b).setY(1.6); flashLight.intensity = 4; flashLight.color.set(0xb8a8ff);
}
function fxStep(dt) {
  for (let i = BOLTS.length - 1; i >= 0; i--) { BOLTS[i].t -= dt; if (BOLTS[i].t <= 0) { scene.remove(BOLTS[i].m); BOLTS.splice(i, 1); } }
  for (let i = RINGS.length - 1; i >= 0; i--) { const r = RINGS[i]; r.t += dt; r.m.scale.setScalar(1 + r.t * 14); r.m.material.opacity = 0.6 * (1 - r.t / 0.4); if (r.t > 0.4) { scene.remove(r.m); r.m.geometry.dispose(); RINGS.splice(i, 1); } }
  flashLight.intensity = Math.max(0, flashLight.intensity - dt * 25);
}
function onMagicEvent(e) {
  switch (e.k) {
    case 'proj': Shots.spawn(e); return true;
    case 'phit': Shots.hit(e); return true;
    case 'pull': { for (let i = G.stuck.length - 1; i >= 0; i--) { const m = G.stuck[i]; if (m.userData.pid === e.pid) { const par = m.parent; G.stuck.splice(i, 1); try { const p = new V3(); m.getWorldPosition(p); FXB.burst(p, 8, 1.5, 0x8a1010, 0.12, 3); } catch (er) { } if (par) par.remove(m); } } return true; }
    case 'shoot': { const t = Net.chars.get(e.id); if (!t) return true; const hp = t.c.joints.haR;
      if (e.gun) { const p = hp.clone().addScaledVector(t.c.bladeDir || new V3(Math.sin(t.c.yaw), 0, Math.cos(t.c.yaw)), 0.4); SFX.noise({ dur: 0.5, f: 2400, f2: 200, q: 0.5, v: 0.7, type: 'lowpass', pos: p, a: 0.001 }); SFX.noise({ dur: 1.2, f: 300, f2: 80, q: 1, v: 0.35, type: 'lowpass', pos: p, a: 0.01 }); G.shake = Math.max(G.shake, t.id === Net.myId ? 0.25 : 0.08);
        for (let i = 0; i < 14; i++) FXB.spawn(p, rand(-0.6, 0.6), rand(-0.2, 0.6), rand(-0.6, 0.6), pick([0xffd080, 0xffa040]), rand(0.15, 0.3), -1); for (let i = 0; i < 18; i++) FXS.spawn(p, rand(-0.5, 0.5), rand(0.2, 1.2), rand(-0.5, 0.5), pick([0xd8d4cc, 0xc0bcb4, 0xe8e4dc]), rand(0.8, 1.6), 1); { const W0 = SH.WEAPONS[t.c.equip.main] || {}, rifle = !!W0.twoH, d = new V3(Math.sin(t.c.yaw), 0, Math.cos(t.c.yaw)); const bd = t.c.bladeDir; if (bd) { d.copy(bd); d.y = clamp(d.y, -0.15, 0.25); d.normalize(); } Smoke.plume(p, d, rifle ? 6.5 : 3, rifle ? 26 : 12); } flashLight.position.copy(p); flashLight.intensity = 3; flashLight.color.set(0xffc080); return true; }
      SFX.twang(hp); if (e.x) SFX.thunk(hp); return true; }
    case 'reloaded': { const t = Net.chars.get(e.id); if (t) SFX.click(t.c.joints.haR); return true; }
    case 'cast': { const t = Net.chars.get(e.id); if (!t) return true; t.c.castT = 0.3; const col = { fire: 0xff6a1a, frost: 0x8fe3ff, storm: 0xc8b8ff, force: 0xf2f2ff }[e.sp] || 0xffffff; const p = t.c.joints.haR.clone().addScaledVector(t.c.bladeDir, 0.34); for (let i = 0; i < 10; i++) FXS.spawn(p, rand(-1, 1), rand(-1, 1), rand(-1, 1), col, 0.35); if (e.sp === 'fire') SFX.fire(p); else if (e.sp === 'frost') SFX.frost(p); return true; }
    case 'boom': { const p = new V3(e.x, e.y, e.z); SFX.boom(p); G.shake = Math.max(G.shake, 0.5); flashLight.position.copy(p).setY(1.5); flashLight.intensity = 7; flashLight.color.set(0xff8a3a); fireBurst(p, 110, 4); FXS.burst(p, 50, 7, 0xffd060, 0.6, 8); Decals.add(p.x, p.z, e.r * 0.45, 0x161211, 0.009); for (const g of G.gibs) for (const n in g.rag.pts) { const q = g.rag.pts[n]; const d = q.p.distanceTo(p); if (d < e.r * 1.3) g.rag.impulse([n], new V3().subVectors(q.p, p).setY(0).normalize().multiplyScalar(8 * (1 - d / (e.r * 1.3))).add(new V3(0, 5 * (1 - d / (e.r * 1.3)), 0))); } return true; }
    case 'zap': { SFX.zap(new V3(e.pts[0][0], e.pts[0][1], e.pts[0][2])); for (let i = 1; i < e.pts.length; i++) { const a = new V3(...e.pts[i - 1]), b = new V3(...e.pts[i]); boltLine(a, b); sparks(b, 12); } return true; }
    case 'force': { const p = new V3(e.x, GH(e.x, e.z) + 0.6, e.z); SFX.whoosh(p); G.shake = Math.max(G.shake, 0.2); const fx = Math.sin(e.yaw), fz = Math.cos(e.yaw); for (let k = 0; k < 70; k++) FXS.spawn(p, fx * rand(4, 10) + rand(-2.5, 2.5), rand(-0.5, 1.5), fz * rand(4, 10) + rand(-2.5, 2.5), 0xe8f0ff, rand(0.3, 0.6)); const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 32, 1, -0.6, 1.2), new THREE.MeshBasicMaterial({ color: 0xe8f0ff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.rotation.z = Math.atan2(fz, fx); ring.position.copy(p); scene.add(ring); RINGS.push({ m: ring, t: 0 }); return true; }
    case 'push': { const t = Net.chars.get(e.t); if (t && t.c.rag) t.c.rag.impulseAll(new V3(e.dx * e.f, 3, e.dz * e.f)); return true; }
    case 'freeze': { const t = Net.chars.get(e.t); if (!t) return true; if (e.on) { if (t.c.frozen <= 0) t.c.freeze(999); SFX.frost(t.c.joints.pelvis); if (e.t === Net.myId) painFlash(0.4); } else t.c.unfreeze(); return true; }
    case 'shatter': { const t = Net.chars.get(e.t); if (t && !t.c.gone) { t.c.lastHitBy = null; t.c.shatter(new V3(e.dx, 0, e.dz)); } return true; }
    case 'char': { const t = Net.chars.get(e.t); if (t) t.c.applyCharred(); return true; }
    case 'heavy': { const t = Net.chars.get(e.id); if (t) SFX.swing(t.c.pos, true); return true; }
    case 'feint': { const t = Net.chars.get(e.id); if (t) SFX.noise({ dur: 0.12, f: 1200, f2: 500, q: 1, v: 0.15, pos: t.c.pos }); return true; }
  }
  return false;
}
