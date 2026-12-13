/* ================= FISH AND FISHING LINES =================
   Fish come from the server as rows [id, kind, x, z, heading, state, y, size]; state 0 swims, 1 is on a line, 2 flops on land.
   New fish rise out of the depths as they fade in, so a school seems to swim up; fish that leave sink and fade. */
const FISH_K = Object.keys(SH.FISH);
const Fish = {
  map: new Map(), lines: new Map(), hud: null, nib: 0, biteT: 0,
  init() {
    const h = document.createElement('div'); h.id = 'fishHud';
    h.style.cssText = 'position:fixed;left:50%;bottom:24%;transform:translateX(-50%);text-align:center;font:600 15px/1.3 system-ui,sans-serif;color:#eaf4ff;text-shadow:0 1px 3px #000,0 0 8px #000;pointer-events:none;display:none;z-index:6';
    h.innerHTML = '<div id="fishTxt"></div><div id="fishBar" style="margin:6px auto 0;width:220px;height:10px;border-radius:5px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.35);overflow:hidden;display:none"><div id="fishTen" style="height:100%;width:0;background:#6ad06a"></div></div>';
    document.body.appendChild(h); this.hud = h;
  },
  /* -------- swimming fish -------- */
  sync(rows) {
    const seen = new Set();
    for (const r of rows || []) {
      const [id, ki, x, z, h, st, y, sz] = r; seen.add(id); let f = this.map.get(id);
      if (!f) { f = this.make(id, FISH_K[ki], sz); f.x = x; f.z = z; f.y = y; f.h = h; this.map.set(id, f); }
      f.tx = x; f.tz = z; f.ty = y; f.th = h; if (f.st !== st) { f.st = st; f.stT = 0; } f.gone = 0;
    }
    for (const f of this.map.values()) if (!seen.has(f.id) && !f.gone) f.gone = 1;
  },
  make(id, sp, sz) {
    const g = fishModel(sp, sz || 1), mats = new Map();
    g.traverse(o => { if (o.isMesh) { let m = mats.get(o.material); if (!m) { m = o.material.clone(); m.transparent = true; m.opacity = 0; mats.set(o.material, m); } o.material = m; o.renderOrder = -1; o.castShadow = false; } });
    scene.add(g); return { id, sp, sz: sz || 1, g, mats: [...mats.values()], tail: g.userData.tail, len: g.userData.len, a: 0, rise: -0.9, st: 0, stT: 0, ph: Math.random() * 6, spd: 0, hop: -1, side: Math.random() < 0.5 ? 1 : -1, gone: 0 };
  },
  drop(f) { scene.remove(f.g); for (const m of f.mats) m.dispose(); this.map.delete(f.id); },
  onEvent(e) {
    if (e.k === 'fgone') { const f = this.map.get(e.id); if (f) { if (e.grab || e.dead) this.drop(f); else f.gone = 1; } return; }
    if (e.k === 'fflop') { const f = this.map.get(e.id); if (f) { f.hop = 0; f.tx = e.x; f.tz = e.z; f.side = -f.side; SFX.noise && SFX.noise({ dur: 0.08, f: 900, f2: 300, q: 1, v: 0.12, type: 'lowpass', pos: new V3(e.x, f.y, e.z), a: 0.005 }); } return; }
    if (e.k === 'fland') { const f = this.map.get(e.id); if (f) { f.hop = 0; splashAt(f.x, f.z, false); } return; }
    const ln = this.lines.get(e.id) || (e.k === 'fcast' ? this.line(e.id) : null); if (!ln) return;
    if (e.k === 'fcast') { ln.fly = { t: 0, dur: e.d, tx: e.x, tz: e.z, from: null }; ln.st = 0; ln.x = e.x; ln.z = e.z; SFX.noise && SFX.noise({ dur: 0.25, f: 2500, f2: 900, q: 0.6, v: 0.08, type: 'bandpass', pos: new V3(e.x, SH.WL, e.z), a: 0.01 }); }
    else if (e.k === 'fnib') { ln.nib = 0.3; if (e.id === Net.myId) this.nib = 2.5; }
    else if (e.k === 'fbite') { ln.bite = 1; splashAt(ln.x, ln.z, false); if (e.id === Net.myId) { this.biteT = SH.FISHING.biteWin; this.nib = 0; } }
    else if (e.k === 'fhook' || e.k === 'fmiss') { ln.bite = 0; if (e.id === Net.myId) this.biteT = 0; }
    else if (e.k === 'fline') { this.dropLine(e.id); if (e.id === Net.myId) { this.biteT = 0; this.nib = 0; } }
  },
  /* -------- lines -------- */
  line(cid) {
    let ln = this.lines.get(cid); if (ln) return ln;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(17 * 3), 3));
    const mesh = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xe8e8e0, transparent: true, opacity: 0.75 })); mesh.frustumCulled = false; scene.add(mesh);
    const bob = new THREE.Group(); bob.add(mk(sph(0.045, 8), mat(0xd83a2a, { rough: 0.5 }), 0, 0.03, 0)); bob.add(mk(sph(0.044, 8), mat(0xf0ece0, { rough: 0.5 }), 0, -0.012, 0)); bob.add(mk(cyl(0.006, 0.006, 0.07, 4), mat(0xf0ece0), 0, 0.09, 0)); scene.add(bob);
    ln = { cid, mesh, geo, bob, x: 0, z: 0, st: 1, fish: 0, ten: 0, run: 0, reel: 0, len: 0, nib: 0, bite: 0, fly: null, bx: null }; this.lines.set(cid, ln); return ln;
  },
  dropLine(cid) { const ln = this.lines.get(cid); if (!ln) return; scene.remove(ln.mesh); scene.remove(ln.bob); ln.geo.dispose(); ln.mesh.material.dispose(); this.lines.delete(cid); },
  syncLines(rows) {
    const seen = new Set();
    for (const r of rows || []) { const [cid, x, z, st, fish, ten, run, reel, len] = r; seen.add(cid); const ln = this.line(cid); ln.x = x; ln.z = z; if (st !== 2) ln.bite = 0; ln.st = st; ln.fish = fish; ln.ten = ten; ln.run = run; ln.reel = reel; ln.len = len; if (st === 2) ln.bite = 1; }
    for (const cid of [...this.lines.keys()]) if (!seen.has(cid) && !(this.lines.get(cid).fly && this.lines.get(cid).fly.t < this.lines.get(cid).fly.dur)) this.dropLine(cid);
  },
  tip(cid, out) {
    const e = Net.chars.get(cid); if (!e) return null; const c = e.c, w = c.weaponObj;
    if (w && w.visible && w.userData.tip) { w.updateMatrixWorld(); return w.localToWorld(out.set(0, w.userData.tip, 0)); }
    return out.copy(c.joints.haR || c.pos).setY((c.joints.haR ? c.joints.haR.y : c.pos.y + 1.2) + 0.3);
  },
  update(dt) {
    const t = G.time;
    for (const f of [...this.map.values()]) {
      f.stT += dt; const g = f.g;
      if (f.gone) { f.a -= dt * 1.1; f.rise -= dt * 0.6; if (f.a <= 0) { this.drop(f); continue; } }
      else { f.a = Math.min(1, f.a + dt * 0.9); f.rise = Math.min(0, f.rise + dt * 0.75); }
      const k = Math.min(1, dt * (f.st === 2 ? 14 : 6)), ox = f.x, oz = f.z; f.x += (f.tx - f.x) * k; f.z += (f.tz - f.z) * k; f.y += (f.ty - f.y) * Math.min(1, dt * 5); f.h += angWrap(f.th - f.h) * Math.min(1, dt * 7);
      const sp = Math.hypot(f.x - ox, f.z - oz) / Math.max(dt, 1e-3); f.spd += (sp - f.spd) * Math.min(1, dt * 4);
      const op = f.st === 2 ? 1 : f.a * (f.st === 1 ? 0.95 : 0.88); for (const m of f.mats) m.opacity = op;
      if (f.st === 2) {   // flopping on the ground: lying on its side, hopping now and then
        let hy = 0; if (f.hop >= 0) { f.hop += dt; const u = f.hop / 0.34; if (u >= 1) f.hop = -1; else hy = Math.sin(u * Math.PI) * (0.12 + f.len * 0.25); }
        g.position.set(f.x, f.y + f.len * 0.12 + hy, f.z); const flip = f.hop >= 0 ? f.side * Math.PI / 2 + (f.hop / 0.34) * Math.PI * f.side : f.side * Math.PI / 2;
        g.rotation.set(Math.sin(t * 18 + f.ph) * 0.15, f.h, flip, 'YXZ'); f.tail.rotation.y = Math.sin(t * 22 + f.ph) * 0.7; continue;
      }
      if (f.st === 1 && f.y > SH.WL + 0.03) {   // on the line but out of the water: dragged over the ground on its side, slapping its tail
        for (const m of f.mats) m.opacity = 1; g.position.set(f.x, f.y + 0.04 + Math.abs(Math.sin(t * 11 + f.ph)) * 0.04, f.z); g.rotation.set(Math.sin(t * 15 + f.ph) * 0.12, f.h, Math.PI / 2 * (f.ph % 2 < 1 ? 1 : -1), 'YXZ'); f.tail.rotation.y = Math.sin(t * 24 + f.ph) * 0.7; continue; }
      if (f.st === 1) {   // fighting on a line: at the surface, rolling and thrashing
        g.position.set(f.x, SH.WL - 0.04 + Math.abs(Math.sin(t * 9 + f.ph)) * 0.05 + Sea.h(f.x, f.z), f.z); g.rotation.set(Math.sin(t * 7) * 0.3, f.h + Math.sin(t * 13 + f.ph) * 0.35, Math.sin(t * 11 + f.ph) * 0.6, 'YXZ'); f.tail.rotation.y = Math.sin(t * 26) * 0.8;
        if (Math.random() < dt * 3) FXS.spawn(new V3(f.x, SH.WL + 0.03, f.z), rand(-0.8, 0.8), rand(0.8, 2), rand(-0.8, 0.8), 0xcfe8f4, rand(0.3, 0.5), 6); continue;
      }
      f.ph += dt * (3 + f.spd * 6); g.position.set(f.x, f.y + f.rise + Math.sin(f.ph * 0.3) * 0.02 + Sea.h(f.x, f.z) * 0.7, f.z); g.rotation.set(0, f.h + Math.sin(f.ph) * 0.06, 0); f.tail.rotation.y = Math.sin(f.ph) * (0.25 + Math.min(0.4, f.spd * 0.15));
    }
    const T = _fT, P = _fP, M = _fM;
    for (const ln of this.lines.values()) {
      if (!this.tip(ln.cid, T)) { ln.mesh.visible = ln.bob.visible = false; continue; } ln.mesh.visible = true;
      let end = P, sag;
      if (ln.fly && ln.fly.t < ln.fly.dur) {   // the float in flight, from the rod tip in an arc to where it lands
        ln.fly.t += dt; if (!ln.fly.from) ln.fly.from = T.clone(); const u = Math.min(1, ln.fly.t / ln.fly.dur), d = Math.hypot(ln.fly.tx - ln.fly.from.x, ln.fly.tz - ln.fly.from.z);
        P.set(ln.fly.from.x + (ln.fly.tx - ln.fly.from.x) * u, ln.fly.from.y + (SH.WL - ln.fly.from.y) * u + Math.sin(u * Math.PI) * (0.8 + d * 0.12), ln.fly.from.z + (ln.fly.tz - ln.fly.from.z) * u); sag = 0;
      } else if (ln.st === 3) { const f = this.map.get(ln.fish); P.set(f ? f.g.position.x : ln.x, f ? Math.max(SH.WL + 0.02, f.g.position.y + 0.03) : SH.WL + 0.02, f ? f.g.position.z : ln.z); sag = 0.15 * (1 - Math.min(1, ln.ten * 1.6)); }
      else { ln.nib = Math.max(0, ln.nib - dt); const dip = ln.bite ? -0.09 - Math.abs(Math.sin(t * 20)) * 0.04 : ln.nib > 0 ? -Math.sin(ln.nib / 0.3 * Math.PI) * 0.06 : Math.sin(t * 2.2 + ln.cid) * 0.012; P.set(ln.x, SH.WL + dip, ln.z); sag = 0.35; }
      if (ln.st !== 0 || !(ln.fly && ln.fly.t < ln.fly.dur)) P.y += Sea.h(P.x, P.z); ln.bob.visible = ln.st !== 3; ln.bob.position.copy(P); if (ln.bite) ln.bob.rotation.z = Math.sin(t * 25) * 0.4; else ln.bob.rotation.z = 0;
      const d = T.distanceTo(P), arr = ln.geo.attributes.position.array; M.lerpVectors(T, P, 0.5); M.y -= sag * Math.min(2.5, d * 0.12) * (ln.st === 3 ? 1 : 1);
      for (let i = 0; i <= 16; i++) { const u = i / 16, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u; arr[i * 3] = a * T.x + b * M.x + c * P.x; arr[i * 3 + 1] = Math.max(SH.WL - 0.1, a * T.y + b * M.y + c * P.y); arr[i * 3 + 2] = a * T.z + b * M.z + c * P.z; }
      ln.geo.attributes.position.needsUpdate = true; ln.mesh.material.color.setHex(ln.st === 3 && ln.ten > 0.7 ? 0xffb0a0 : 0xe8e8e0);
    }
    for (const it of Items.floats) { const o = it.obj, k = it.id % 7; o.position.y = it.ty + Math.sin(t * 1.3 + k) * 0.05 + Sea.h(o.position.x, o.position.z); o.rotation.x = Math.sin(t * 0.9 + k) * 0.08; o.rotation.z = Math.sin(t * 1.1 + k * 2) * 0.08; }
    this.hudUpdate(dt);
  },
  hudUpdate(dt) {
    if (!this.hud) return; const ln = this.lines.get(Net.myId); this.biteT = Math.max(0, this.biteT - dt); this.nib = Math.max(0, this.nib - dt);
    if (!ln) { this.hud.style.display = 'none'; return; } this.hud.style.display = 'block'; const tx = $('fishTxt'), bar = $('fishBar'), ten = $('fishTen');
    if (ln.st === 3) {
      bar.style.display = 'block'; const v = clamp(ln.ten, 0, 1); ten.style.width = (v * 100).toFixed(0) + '%'; ten.style.background = v > 0.75 ? '#e04a3a' : v > 0.5 ? '#e0b03a' : '#6ad06a';
      tx.innerHTML = ln.run ? `<span style="color:#ffb070;font-size:18px">It's running!</span> ${ln.reel ? '<span style="color:#ff8070">Let go or the line will snap!</span>' : 'Let it run.'}` : `${ln.reel ? 'Reeling in…' : '<b>Hold left mouse</b> to reel it in.'} <span style="opacity:.7">${ln.len.toFixed(1)} m</span>`;
    } else {
      bar.style.display = 'none';
      tx.innerHTML = ln.bite || this.biteT > 0 ? '<span style="color:#ffe070;font-size:22px">Bite! Click now!</span>' : this.nib > 0 ? 'Something is nibbling…' : ln.st === 0 ? '' : '<span style="opacity:.85">Waiting for a bite… · click to reel the float in</span>';
    }
  },
  /* a prompt for the nearest flopping fish, or a reminder how to cast when you hold a rod by the water */
  prompt(c) {
    let best = null; for (const f of this.map.values()) { if (f.st !== 2 || f.gone) continue; const d = Math.hypot(f.x - c.pos.x, f.z - c.pos.z); if (d < 1.5 && (!best || d < best[0])) best = [d - 0.4, `<kbd>E</kbd> Grab the ${SH.FISH[f.sp].name.toLowerCase()}!`]; }
    if (best) return best;
    if (c.mainDef && c.mainDef.rod && !this.lines.has(Net.myId) && Net.armed) { for (let a = 0; a < 6.28; a += 0.8) for (const r of [3, 6, 10]) if (SH.waterDepth(c.pos.x + Math.sin(a) * r, c.pos.z + Math.cos(a) * r) > 0.5) return [9, 'Face the water and <b>hold left mouse</b> to cast: the longer you hold, the farther it goes']; }
    return null;
  }
};
const _fT = new V3(), _fP = new V3(), _fM = new V3();
Fish.init();
