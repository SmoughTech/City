/* ================= WEATHER, SEASONS, SMALL WILDLIFE, FIRE =================
   The server says what the weather and the season are; everything you see of them is made here:
   rain and snow round the camera, a darker sky, haze, lightning, how hard the wind blows through grass, trees, sails and flags,
   the colour of the leaves and the snow lying on the ground. */
const Weather = {
  k: 'clear', p: 0, season: 1, day: 1, rain: 0, snow: 0, dark: 0, gust: 1, haze: 0, cover: 0, flash: 0, nextBolt: 8, rainM: null, snowM: null, wind: { x: 1, z: 0, k: 0.6, a: 0 },
  LEAF: [[0.9, 1.1, 0.82], [1, 1, 1], [3.3, 1.2, 0.3], [1.2, 0.8, 0.5]], BARE: [0, 0, 0.12, 0.72], GROUND: [[0.94, 1.08, 0.88], [1, 1, 1], [1.14, 0.98, 0.76], [0.92, 0.92, 0.95]],
  set(wx) { if (!wx) return; this.k = wx.k || 'clear'; this.p = wx.p || 0; if (wx.s !== undefined) this.season = wx.s; this.day = wx.d || 1; },
  init() {
    const N = 1500, rp = new Float32Array(N * 6), rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    this.rainM = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xb8c8dc, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); this.rainM.frustumCulled = false; this.rainM.renderOrder = 5; this.rainM.visible = false; scene.add(this.rainM);
    this.drops = []; for (let i = 0; i < N; i++) this.drops.push([rand(-20, 20), rand(0, 16), rand(-20, 20), rand(0.8, 1.2)]);
    const M = 2200, sp = new Float32Array(M * 3), sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const c = GX.cvs(32), x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 1, 16, 16, 15); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    this.snowM = new THREE.Points(sg, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), color: 0xffffff, size: 0.11, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); this.snowM.frustumCulled = false; this.snowM.renderOrder = 5; this.snowM.visible = false; scene.add(this.snowM);
    this.flakes = []; for (let i = 0; i < M; i++) this.flakes.push([rand(-20, 20), rand(0, 14), rand(-20, 20), rand(0, 6.28), rand(0.7, 1.3)]);
  },
  /* called early in the frame: sets the wind and the shared knobs the shaders read */
  update(dt) {
    if (!this.rainM) this.init(); const c = me(), T = G.camTarget, t = typeof Sea !== 'undefined' ? Sea.t() : G.time, inDun = !!(c && c.pos.x > SH.DUN.x);
    const cold = this.season === 3 || (c && SH.BIOMES[SH.biomeAt(c.pos.x, c.pos.z)].id === 'snow'), wet = this.k !== 'clear' && !inDun, hard = this.k === 'storm' || this.k === 'blizzard';
    const snowing = wet && (this.k === 'snow' || this.k === 'blizzard' || cold), k = Math.min(1, dt * 0.35), to = (a, b) => a + (b - a) * k;
    this.rain = to(this.rain, wet && !snowing ? (hard ? 1 : 0.55) : 0); this.snow = to(this.snow, snowing ? (hard ? 1 : 0.55) : 0);
    this.dark = to(this.dark, wet ? (hard ? 0.62 : 0.34) : 0); this.haze = to(this.haze, wet ? (this.k === 'blizzard' ? 0.85 : hard ? 0.5 : snowing ? 0.42 : 0.28) : 0); this.gust = to(this.gust, hard ? 2.5 : wet ? 1.5 : 1);
    this.cover += ((inDun ? 0 : Math.max(this.season === 3 ? 0.72 : 0, snowing ? 1 : 0, cold && !inDun && this.season !== 3 ? 0 : 0)) - this.cover) * Math.min(1, dt * (snowing ? 0.05 : 0.03)); if (this.first === undefined) { this.first = 1; this.cover = this.season === 3 ? 0.72 : 0; }
    const W = SH.wind(t); this.wind.x = W.x; this.wind.z = W.z; this.wind.a = W.a; this.wind.k = W.k * this.gust;
    GFX.uTime.value = t % 10000; GFX.uWind.value.set(W.x, W.z, this.wind.k); GFX.uSnow.value = this.cover;
    // the season colours ease over as it turns
    const L = this.LEAF[this.season], Gd = this.GROUND[this.season], e = Math.min(1, dt * 0.2), lf = GFX.uLeaf.value; lf.r += (L[0] - lf.r) * e; lf.g += (L[1] - lf.g) * e; lf.b += (L[2] - lf.b) * e; GFX.uBare.value += (this.BARE[this.season] - GFX.uBare.value) * e;
    if (!this.gcol) { this.gcol = new THREE.Color(1, 1, 1); lf.setRGB(L[0], L[1], L[2]); GFX.uBare.value = this.BARE[this.season]; this.gcol.setRGB(Gd[0], Gd[1], Gd[2]); }
    this.gcol.r += (Gd[0] - this.gcol.r) * e; this.gcol.g += (Gd[1] - this.gcol.g) * e; this.gcol.b += (Gd[2] - this.gcol.b) * e;
    if (World.groundMat) World.groundMat.color.copy(this.gcol); if (Grass.mat) Grass.mat.color.setRGB(this.gcol.r * (1 + this.cover * 0.5), this.gcol.g * (1 + this.cover * 0.6), this.gcol.b * (1 + this.cover * 0.9));
    { const w = GFX.uBare.value; for (const m of GFX.coreMats) { if (!m.userData.c0) m.userData.c0 = m.color.clone(); m.color.copy(m.userData.c0).lerp(Weather._twig, Math.min(1, w * 1.25)); m.visible = w < 0.4; } }
    GX.flagStep(dt, t, this.wind);
    // rain: streaks slanting down the wind, in a box that follows the camera
    const wx = W.x * this.wind.k * 3.2, wz = W.z * this.wind.k * 3.2;
    if (this.rain > 0.02) { const n = Math.floor(this.drops.length * Math.min(1, this.rain * 1.2)), a = this.rainM.geometry.attributes.position, sp = 20, len = 0.5 + this.rain * 0.35;
      for (let i = 0; i < n; i++) { const d = this.drops[i]; d[1] -= sp * d[3] * dt; d[0] += wx * dt; d[2] += wz * dt; if (d[1] < 0) { d[1] += 16; d[0] = rand(-20, 20); d[2] = rand(-20, 20); if (Math.random() < 0.02 && SH.waterDepth(T.x + d[0], T.z + d[2]) > 0.2 && typeof splashAt === 'function' && Math.abs(d[0]) < 9 && Math.abs(d[2]) < 9) FXS.spawn(_sfx.set(T.x + d[0], SH.WL + 0.05, T.z + d[2]), 0, 0.6, 0, 0xcfe8f4, 0.25, 6); }
        const x = T.x + d[0], y = T.y + d[1], z = T.z + d[2]; a.setXYZ(i * 2, x, y, z); a.setXYZ(i * 2 + 1, x - wx * len / sp, y + len, z - wz * len / sp); }
      a.needsUpdate = true; this.rainM.geometry.setDrawRange(0, n * 2); this.rainM.material.opacity = 0.16 + 0.26 * this.rain; this.rainM.visible = !(Net.deck && Net.deck.lvl === 1); } else this.rainM.visible = false;   // no rain or snow falls below deck
    // snow: flakes that drift and swirl; a blizzard drives them flat
    if (this.snow > 0.02) { const n = Math.floor(this.flakes.length * Math.min(1, this.snow * 1.15)), a = this.snowM.geometry.attributes.position, fall = 1.5 + this.snow, dv = this.k === 'blizzard' ? 2.6 : 1;
      for (let i = 0; i < n; i++) { const f = this.flakes[i]; f[1] -= fall * f[4] * dt; f[3] += dt * 1.7; f[0] += (wx * dv + Math.sin(f[3]) * 0.6) * dt; f[2] += (wz * dv + Math.cos(f[3] * 0.8) * 0.6) * dt; if (f[1] < 0) f[1] += 14; if (f[0] > 20) f[0] -= 40; else if (f[0] < -20) f[0] += 40; if (f[2] > 20) f[2] -= 40; else if (f[2] < -20) f[2] += 40; a.setXYZ(i, T.x + f[0], T.y + f[1], T.z + f[2]); }
      a.needsUpdate = true; this.snowM.geometry.setDrawRange(0, n); this.snowM.material.opacity = 0.55 + 0.4 * this.snow; this.snowM.visible = !(Net.deck && Net.deck.lvl === 1); } else this.snowM.visible = false;
    // lightning in a storm: a double flash, and thunder after it
    if (this.k === 'storm' && !inDun && this.rain > 0.5) { this.nextBolt -= dt; if (this.nextBolt <= 0) { this.nextBolt = rand(5, 16); this.flash = 1; const far = rand(0.3, 2.2); setTimeout(() => { if (SFX.noise) { SFX.noise({ dur: 2.4, f: 140, f2: 35, q: 0.5, v: 0.5 / (1 + far * 0.5), type: 'lowpass', a: 0.02 }); SFX.noise({ dur: 0.5, f: 900, f2: 120, q: 0.4, v: 0.25 / (1 + far), type: 'lowpass', a: 0.005 }); } G.shake = Math.max(G.shake, 0.12 / (1 + far)); }, far * 1000); } }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.6);
  },
  /* called after the day and night light is set: the weather dims and greys it */
  light() {
    const c = me(); if (c && c.pos.x > SH.DUN.x) { const u = Lane.in(c.pos) ? G.camU || 0 : 0; scene.fog.near = 42 + 10 * u; scene.fog.far = 95 + 40 * u; return; }   // no weather indoors, nor in the lane: its sky is always clear
    const d = this.dark, u = G.camU || 0; if (d > 0.01) { const grey = Weather._grey.setRGB(0.16, 0.18, 0.21).lerp(Weather._snowSky, this.snow > this.rain ? 0.75 : 0).multiplyScalar(1 - 0.75 * (G.night || 0)); scene.background.lerp(grey, d * 0.9); scene.fog.color.copy(scene.background); sun.intensity *= 1 - d * 0.75; hemi.intensity *= 1 - d * 0.3; }
    const fl = this.flash > 0 ? (this.flash > 0.55 || (this.flash > 0.2 && this.flash < 0.38) ? 1 : 0.15) : 0; if (fl) { hemi.intensity += 1.6 * fl; scene.background.lerp(Weather._bolt, 0.45 * fl); scene.fog.color.copy(scene.background); }
    scene.fog.near = (42 + 10 * u) * (1 - 0.62 * this.haze); scene.fog.far = (95 + 40 * u) * (1 - 0.5 * this.haze);
  },
  label() { return SH.SEASONS[this.season] + (this.k !== 'clear' ? ' · ' + ({ rain: 'rain', storm: 'storm', snow: 'snow', blizzard: 'snow storm' }[this.k] || '') : ''); }
};
Weather._grey = new THREE.Color(); Weather._snowSky = new THREE.Color().setRGB(0.42, 0.45, 0.5); Weather._bolt = new THREE.Color().setRGB(0.75, 0.8, 0.95); Weather._twig = new THREE.Color(0x3a3026);

/* ---------- small wildlife ----------
   Rows from the server: [id, kind, x, z, y, mode]. Kinds: butterfly, dragonfly, firefly, squirrel (mode: 0 on the ground, 1 climbing up, 2 climbing down, 3 sitting on the trunk).
   They fade in where they turn up and fade out when they leave; the flutter, the darting and the blinking are done here. */
const Critters = {
  map: new Map(), geo: {},
  sync(rows) {
    const seen = new Set();
    for (const r of rows || []) { const [id, ki, x, z, y, m] = r; seen.add(id); let q = this.map.get(id); if (!q) { q = this.make(id, SH.CRITTER_K[ki]); q.x = x; q.z = z; q.y = y; this.map.set(id, q); } q.tx = x; q.tz = z; q.ty = y; q.m = m; q.gone = 0; }
    for (const q of this.map.values()) if (!seen.has(q.id) && !q.gone) q.gone = 1;
  },
  wingGeo() { if (this.geo.wing) return this.geo.wing; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.04, 0.09, 0, 0.07, 0.1, 0, -0.01, 0, 0, 0.04, 0.1, 0, -0.01, 0.07, 0, -0.07, 0, 0, 0.04, 0.07, 0, -0.07, 0, 0, -0.04], 3)); g.computeVertexNormals(); return (this.geo.wing = g); },
  make(id, k) {
    const g = new THREE.Group(), mats = [], M = (col, o) => { const m = new THREE.MeshStandardMaterial(Object.assign({ color: col, roughness: 0.8, transparent: true, opacity: 0, side: THREE.DoubleSide }, o || {})); mats.push(m); return m; }, q = { id, k, g, mats, a: 0, gone: 0, ph: (id * 2.399) % 6.283, yaw: 0, x: 0, y: 0, z: 0, wings: [] };
    if (k === 'butterfly') { const cols = [0xf0a020, 0xe8e0d0, 0x5a8ae0, 0xe85a3a, 0xf0d840, 0x9a5ad0], wm = M(cols[id % cols.length]), bm = M(0x2a2420); g.add(mk(cyl(0.008, 0.008, 0.09, 4), bm)).rotation.x = Math.PI / 2;
      for (const sd of [-1, 1]) { const w = new THREE.Mesh(this.wingGeo(), wm); w.scale.x = sd; g.add(w); q.wings.push(w); } }
    else if (k === 'dragonfly') { const cols = [0x2a8a9a, 0x3a9a4a, 0xa83a2a, 0x3a5ac0], bm = M(cols[id % cols.length], { metalness: 0.5, roughness: 0.35 }), wm = M(0xd8ecf4, { roughness: 0.2 }); wm.userData.maxA = 0.45; const b = mk(cyl(0.006, 0.012, 0.2, 5), bm, 0, 0, -0.03); b.rotation.x = Math.PI / 2; g.add(b); g.add(mk(sph(0.02, 6), bm, 0, 0, 0.08));
      for (const sd of [-1, 1]) for (const fz of [0.045, 0.0]) { const w = mk(box(0.16, 0.002, 0.035), wm, sd * 0.085, 0.012, fz); g.add(w); q.wings.push(w); } }
    else if (k === 'firefly') { const gm = new THREE.MeshBasicMaterial({ color: 0xd8ff60, transparent: true, opacity: 0, toneMapped: false }); mats.push(gm); g.add(new THREE.Mesh(sph(0.022, 6), gm));
      const hm = new THREE.SpriteMaterial({ map: GX.tex('glowdot'), color: 0xc8ff50, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }); hm.userData.maxA = 0.9; mats.push(hm); const h = new THREE.Sprite(hm); h.scale.setScalar(0.42); g.add(h); q.glow = hm; q.core = gm; }
    else { const cols = [0x8a5a34, 0x9a6238, 0x6a5a50, 0xa86a3a], fm = M(cols[id % cols.length]), bl = M(0xe8dcc8), dk = M(0x1a1412); fm.userData.grain = 1.8;
      const body = mk(sph(1, 8), fm); body.scale.set(0.05, 0.05, 0.085); g.add(body); const belly = mk(sph(1, 6), bl, 0, -0.012, 0.01); belly.scale.set(0.04, 0.035, 0.07); g.add(belly);
      const head = mk(sph(1, 8), fm, 0, 0.025, 0.1); head.scale.set(0.035, 0.034, 0.042); g.add(head); for (const sd of [-1, 1]) { g.add(mk(sph(0.007, 5), dk, sd * 0.024, 0.035, 0.115)); const e = mk(cone(0.012, 0.03, 4), fm, sd * 0.02, 0.06, 0.09); g.add(e); g.add(mk(box(0.012, 0.03, 0.02), fm, sd * 0.035, -0.04, 0.05)); g.add(mk(box(0.014, 0.03, 0.03), fm, sd * 0.038, -0.04, -0.05)); }
      const tail = new THREE.Group(); tail.position.set(0, 0.02, -0.08); g.add(tail); for (let i = 0; i < 4; i++) { const s = mk(sph(1, 6), fm, 0, 0.03 + i * 0.035, -0.02 - i * 0.012 + (i > 1 ? (i - 1) * 0.02 : 0)); s.scale.set(0.03 + i * 0.004, 0.035, 0.03 + i * 0.004); tail.add(s); } q.tail = tail; }
    g.traverse(o => { if (o.isMesh) { o.castShadow = k === 'squirrel'; } }); scene.add(g); return q;
  },
  drop(q) { scene.remove(q.g); for (const m of q.mats) m.dispose(); this.map.delete(q.id); },
  onEvent(e) { const q = this.map.get(e.id); if (!q) return; if (e.dead) { const p = _sfx.set(q.x, q.y, q.z); for (let i = 0; i < (q.k === 'squirrel' ? 8 : 4); i++) FXS.spawn(p, rand(-0.8, 0.8), rand(0.3, 1.5), rand(-0.8, 0.8), q.k === 'squirrel' ? 0x8a1a1a : q.k === 'firefly' ? 0xc8ff50 : 0xe8e0d0, rand(0.25, 0.5), 4); this.drop(q); } else if (e.caught) { q.gone = 1; q.catch = e.caught; } else q.gone = 1; },
  update(dt) {
    const t = G.time;
    for (const q of [...this.map.values()]) {
      q.a = clamp(q.a + (q.gone ? -dt * 1.6 : dt * 0.9), 0, 1); if (q.gone && q.a <= 0) { this.drop(q); continue; }
      if (q.catch) { const e = Net.chars.get(q.catch); if (e) { q.tx = e.c.pos.x; q.tz = e.c.pos.z; q.ty = (e.c.groundY || 0) + 1.0; } }
      const ox = q.x, oz = q.z, k = Math.min(1, dt * (q.k === 'squirrel' ? 12 : q.catch ? 9 : 5)); q.x += (q.tx - q.x) * k; q.z += (q.tz - q.z) * k; q.y += (q.ty - q.y) * k;
      const vx = q.x - ox, vz = q.z - oz, sp = Math.hypot(vx, vz) / Math.max(dt, 1e-3); if (sp > 0.15) { const w = Math.atan2(vx, vz); let d = w - q.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; q.yaw += d * Math.min(1, dt * 8); }
      const g = q.g; let px = q.x, py = q.y, pz = q.z;
      if (q.k === 'butterfly') { const f = Math.sin(t * 19 + q.ph); py += Math.sin(t * 3.1 + q.ph) * 0.12 + f * 0.02; px += Math.sin(t * 1.7 + q.ph * 2) * 0.18; pz += Math.cos(t * 1.3 + q.ph) * 0.18; q.wings[0].rotation.z = 0.25 + f * 0.95; q.wings[1].rotation.z = -(0.25 + f * 0.95); g.rotation.set(0.25, q.yaw + Math.sin(t * 2 + q.ph) * 0.5, 0, 'YXZ'); }
      else if (q.k === 'dragonfly') { py += Math.sin(t * 5 + q.ph) * 0.03; const f = Math.sin(t * 70 + q.ph) * 0.35; q.wings.forEach((w, i) => { w.rotation.z = (i < 2 ? 1 : -1) * f * (i % 2 ? 1 : -1); }); g.rotation.set(0, q.yaw, 0); }
      else if (q.k === 'firefly') { px += Math.sin(t * 0.9 + q.ph) * 0.25; pz += Math.cos(t * 0.7 + q.ph * 1.3) * 0.25; py += Math.sin(t * 1.1 + q.ph * 2) * 0.15; const bl = Math.pow(Math.max(0, Math.sin(t * (1.1 + (q.id % 5) * 0.13) + q.ph)), 3); q.glow.userData.maxA = 0.15 + 0.85 * bl; q.core.userData.maxA = 0.3 + 0.7 * bl; }
      else { const up = q.m === 1 || q.m === 3, down = q.m === 2; if (q.m === 0) { g.rotation.set(0, q.yaw, 0); py += Math.abs(Math.sin(t * 16 + q.ph)) * 0.04 * Math.min(1, sp); } else g.rotation.set(down ? Math.PI / 2 : -Math.PI / 2, q.ph, 0, 'YXZ');   // on the trunk: nose up, or nose down on the way back
        if (q.tail) q.tail.rotation.x = (q.m === 0 ? -0.5 : 0.2) + Math.sin(t * 9 + q.ph) * 0.18; }
      g.position.set(px, py, pz); for (const m of q.mats) m.opacity = q.a * (m.userData.maxA === undefined ? 1 : m.userData.maxA);
    }
  },
  /* the nearest firefly to a spot, for the catch prompt */
  fireflyNear(x, z, r) { let bd = r, b = null; for (const q of this.map.values()) if (q.k === 'firefly' && !q.gone) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; b = q; } } return b ? bd : -1; }
};

/* ---------- fire ----------
   Every flame in the world is one soft sheet that turns to face you, drawn from a moving noise picture: a white-gold heart, orange body, red licks that tear off the top.
   Under each fire the ground glows. Lights.update hands over the list of what is burning each frame: [x, y, z, width, height]. */
const Flames = {
  mesh: null, glow: null, cap: 96,
  init() {
    const g = new THREE.InstancedBufferGeometry(), p = new THREE.PlaneGeometry(1, 1); p.translate(0, 0.5, 0); g.index = p.index; g.setAttribute('position', p.attributes.position); g.setAttribute('uv', p.attributes.uv);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3); this.aSz = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3); g.setAttribute('aPos', this.aPos); g.setAttribute('aSz', this.aSz);
    const m = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uN: { value: GX.tex('detail') } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 aPos; attribute vec3 aSz; varying vec2 vU; varying float vPh;
        void main() { vU = uv; vPh = aSz.z; vec3 f = normalize(cameraPosition - aPos); vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f)); vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), cross(f, r), 0.4));
          vec3 wp = aPos + r * position.x * aSz.x + up * position.y * aSz.y; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
      fragmentShader: `uniform float uT; uniform sampler2D uN; varying vec2 vU; varying float vPh;
        void main() { float t = uT, y = vU.y; float n1 = texture2D(uN, vec2(vU.x * 0.55 + vPh, y * 0.45 - t * 0.85 + vPh)).r, n2 = texture2D(uN, vec2(vU.x * 1.1 - vPh * 2.0, y * 0.9 - t * 1.55)).g;
          float sway = (n1 - 0.5) * 0.5 * y, d = abs(vU.x - 0.5 + sway) * 2.0 / max(0.05, 1.0 - y * 0.82);
          float body = (1.0 - d) * (1.25 - y) + (n1 * n2 * 2.4 - 0.62) * (0.35 + y); float a = smoothstep(0.02, 0.5, body - y * 0.42) * smoothstep(0.0, 0.07, y);
          float heat = clamp(body * 1.3 - y * 0.9, 0.0, 1.0); vec3 col = mix(vec3(0.85, 0.12, 0.01), vec3(1.0, 0.45, 0.05), smoothstep(0.0, 0.45, heat)); col = mix(col, vec3(1.0, 0.86, 0.45), smoothstep(0.45, 0.95, heat));
          gl_FragColor = vec4(col * a * 1.35, a); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh); g.instanceCount = 0;
    const gg = new THREE.PlaneGeometry(1, 1); gg.rotateX(-Math.PI / 2); this.glow = new THREE.InstancedMesh(gg, new THREE.MeshBasicMaterial({ map: GX.tex('glowdot'), color: 0xff8a30, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), this.cap); this.glow.frustumCulled = false; this.glow.renderOrder = 2; this.glow.count = 0; scene.add(this.glow);
  },
  /* L: [[x, y, z, w, h, glowRadius, groundY]] */
  set(L) {
    if (!this.mesh) this.init(); const n = Math.min(this.cap, L.length), t = performance.now() / 1000, m4 = _pkM, q = Flames._q, p = Flames._p, s = Flames._s; let gn = 0;
    for (let i = 0; i < n; i++) { const f = L[i], fl = 0.9 + Math.sin(t * 9 + f[0] * 3.1) * 0.06 + Math.sin(t * 23 + f[2] * 1.7) * 0.05; this.aPos.setXYZ(i, f[0], f[1], f[2]); this.aSz.setXYZ(i, f[3] * fl, f[4] * (2 - fl), (f[0] * 0.37 + f[2] * 0.61) % 1);
      if (f[5] > 0) { p.set(f[0], f[6] + 0.04, f[2]); const r = f[5] * (0.9 + (fl - 0.9) * 2.5); s.set(r, 1, r); m4.compose(p, q, s); this.glow.setMatrixAt(gn++, m4); } }
    this.aPos.needsUpdate = true; this.aSz.needsUpdate = true; this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0; this.mesh.material.uniforms.uT.value = t % 1000; this.glow.count = gn; this.glow.instanceMatrix.needsUpdate = true; this.glow.material.opacity = 0.2 + 0.4 * (G.night || 0);
  }
};
Flames._q = new THREE.Quaternion(); Flames._p = new V3(); Flames._s = new V3();
