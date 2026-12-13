'use strict';
/* ================= CITY: the living world on screen =================
   The sky through the day, citizens walking about, cars on the roads (and the one you drive). */

/* ---------- day and night ---------- */
const Sky = {
  hour: 8.5, night: 0,
  mix(a, b, t) { const f = (x, s) => (x >> s) & 255; const m = s => Math.round(f(a, s) + (f(b, s) - f(a, s)) * t); return (m(16) << 16) | (m(8) << 8) | m(0); },
  apply(h) {
    this.hour = h;
    const hd = ((h % 24) + 24) % 24;
    // light level: 0 at night, 1 in daylight, with a dawn and a dusk in between
    const th = (hd - 5.6) / 14.8 * Math.PI, up = hd > 5.6 && hd < 20.4 ? Math.sin(th) : 0;
    const L = clamp(up * 3.2, 0, 1), dusk = clamp(1 - Math.abs(L - 0.4) / 0.35, 0, 1) * (L < 1 ? 1 : 0);
    this.night = 1 - L;
    let sky = this.mix(0x18213a, 0xb7dcf2, L), fog = this.mix(0x1c2640, 0xc9e3f2, L);
    sky = this.mix(sky, 0xf2b088, dusk * 0.55); fog = this.mix(fog, 0xe9b894, dusk * 0.5);
    GFX.scene.background.setHex(sky); GFX.scene.fog.color.setHex(fog);
    GFX.scene.fog.near = lerp(60, 180, L); GFX.scene.fog.far = lerp(320, 520, L);
    // the sun crosses from east to south to west; at night a pale moon light from the south-west
    const d = GFX.sunDir;
    if (L > 0.02) d.set(Math.cos(th) * 0.85, Math.max(0.18, Math.sin(th)), 0.42).normalize(); else d.set(-0.45, 0.75, 0.35).normalize();
    const sc = linColor(this.mix(0x9fb2e8, this.mix(0xffb070, 0xfff0d8, clamp(L * 1.6 - 0.2, 0, 1)), Math.min(1, L * 3)));
    GFX.sun.color.copy(sc); GFX.sun.intensity = 0.22 + 1.5 * L;
    GFX.hemi.color.copy(linColor(this.mix(0x46557e, 0xe4f1ff, L))); GFX.hemi.groundColor.copy(linColor(this.mix(0x2a2a30, 0xcbb89c, L)));
    GFX.hemi.intensity = 0.32 + 0.48 * L;
    // windows, street lamps and their pools light up after dark
    const N = clamp((this.night - 0.25) / 0.6, 0, 1);
    MAT.glass.emissive.copy(linColor(0xffc77a)).multiplyScalar(N * 0.55);
    GLOW.lamp.color.setRGB(lerp(0.35, 1.6, N), lerp(0.35, 1.5, N), lerp(0.33, 1.2, N));
    GLOW.pool.opacity = N * 0.28;
    CAR_GLOW.head.color.setRGB(lerp(0.9, 2, N), lerp(0.88, 1.9, N), lerp(0.75, 1.5, N));
  }
};

/* ---------- citizens ---------- */
const DOING_TEXT = ['', 'heading home', 'on the way to work', 'going shopping', 'on a lunch break', 'having lunch in the park', 'off to the park', 'out for a walk', 'heading home', 'shaken up'];
const Crowd = {
  views: new Map(), queue: [],
  add(id) { if (!this.views.has(id) && !this.queue.includes(id)) this.queue.push(id); },
  remove(id) { const p = this.views.get(id); if (p) { p.dispose(); this.views.delete(id); } const i = this.queue.indexOf(id); if (i >= 0) this.queue.splice(i, 1); },
  clear() { for (const p of this.views.values()) p.dispose(); this.views.clear(); this.queue.length = 0; },
  update(dt, cam) {
    // build a few new people per frame so a crowd arriving does not stall the game
    for (let k = 0; k < 6 && this.queue.length; k++) {
      const id = this.queue.shift(), o = Net.ents.get(id); if (!o || !o.info.look) continue;
      const p = new Person(o.info.look, { lod: true }); GFX.scene.add(p.root); this.views.set(id, p);
    }
    const W = CityView.world;
    for (const [id, p] of this.views) {
      const o = Net.ents.get(id); if (!o) { this.remove(id); continue; }
      const st = Net.sampleNpc(o); if (!st) { p.root.visible = false; continue; }
      p.root.visible = true;
      st.y = W.ground(st.x, st.z, 1.2);
      const d = Math.hypot(st.x - cam.x, st.z - cam.z);
      p.setFar(d > 42);
      p.update(dt, st);
    }
  },
  // the citizen closest in front of you, for the name line on the HUD
  nearest(v, yaw) {
    let best = null, bd = 4;
    for (const [id, p] of this.views) {
      const o = Net.ents.get(id); if (!o || !o.st || o.st.x == null) continue;
      const dx = o.st.x - v.x, dz = o.st.z - v.z, d = Math.hypot(dx, dz);
      if (d > bd) continue;
      if (d > 1.2 && (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d < 0.3) continue;
      best = o; bd = d;
    }
    return best;
  }
};

/* ---------- cars ---------- */
const CAR_GLASS = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.55, depthWrite: false });
const CAR_GLOW = { head: new THREE.MeshBasicMaterial({ color: 0xfff2c0, toneMapped: false }), tail: new THREE.MeshBasicMaterial({ color: 0xff3020, toneMapped: false }) };
const WHEEL_GEO = (() => { const mb = new MB(); mb.at(0, 0, 0, 0, 0, Math.PI / 2); mb.prism(0, -0.12, 0, 0.34, 0.34, 0.24, 8, 0x23242a); mb.prism(0, 0.12, 0, 0.2, 0.2, 0.012, 8, 0xb5b8bd); mb.reset(); mb.at(0, 0, 0, 0, 0, -Math.PI / 2); mb.prism(0, 0.11, 0, 0.34, 0.34, 0.01, 8, 0x23242a); mb.prism(0, 0.12, 0, 0.2, 0.2, 0.012, 8, 0xb5b8bd); return mb.geometry(); })();

class CarView {
  constructor(info) {
    const T = this.T = CITY.CAR_TYPES[info.t];
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    const mb = new MB(), gl = new MB();
    carMesh(mb, gl, 0, 0, 0, 0, info.t, CITY.CAR_COLORS[info.c], true);
    const m = new THREE.Mesh(mb.geometry(), MAT.solid); m.castShadow = true; m.receiveShadow = true; this.body.add(m);
    const g = new THREE.Mesh(gl.geometry(), CAR_GLASS); g.renderOrder = 2; this.body.add(g);
    // lamps that glow: headlights at the front, tail lights behind
    const by = T.k === 'van' ? 0.3 + 0.75 : 0.3 + 0.55;
    for (const sx of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.13, 0.02), CAR_GLOW.head); h.position.set(sx * (T.w / 2 - 0.3), by - 0.18, T.l / 2 + 0.02); this.body.add(h);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.12, 0.02), CAR_GLOW.tail); t.position.set(sx * (T.w / 2 - 0.25), by - 0.18, -T.l / 2 - 0.02); this.body.add(t);
    }
    this.wheels = [];
    const wb = T.l / 2 - 0.78;
    for (const sx of [-1, 1]) for (const sz of [1, -1]) {
      const hub = new THREE.Group(); hub.position.set(sx * (T.w / 2 - 0.2), 0.34, sz * wb); this.root.add(hub);
      const w = new THREE.Mesh(WHEEL_GEO, MAT.solid); w.castShadow = true; hub.add(w);
      this.wheels.push({ hub, w, front: sz > 0 });
    }
    this.spin = 0; this.pitch = 0; this.roll = 0; this.lastSp = 0; this.lastYaw = null;
    this.driver = null; this.npcLook = info.npc;
    this.riders = new Map();
    GFX.scene.add(this.root);
  }
  dispose() {
    this.root.traverse(o => { if (o.geometry && o.geometry !== WHEEL_GEO) o.geometry.dispose(); });
    if (this.driver) this.driver.dispose();
    GFX.scene.remove(this.root);
  }
  // where a seat is, in the car: driver front left, passenger front right, two behind
  seatPos(seat) { return [seat === 0 || seat === 2 ? 0.4 : -0.4, 0.72, seat >= 2 ? -0.75 : 0.12]; }
  update(dt, st, camDist) {
    const T = this.T;
    this.root.position.set(st.x, st.y || 0, st.z); this.root.rotation.y = st.yaw;
    const sp = st.sp;
    this.spin += sp * dt / 0.34;
    for (const w of this.wheels) { w.w.rotation.x = this.spin; w.hub.rotation.y = w.front ? st.steer : 0; }
    // the body leans: back under acceleration, forward under braking, out of a corner
    let yr = 0; if (this.lastYaw != null) { let d = st.yaw - this.lastYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yr = d / Math.max(dt, 1e-3); }
    this.lastYaw = st.yaw;
    const acc = (sp - this.lastSp) / Math.max(dt, 1e-3); this.lastSp = sp;
    this.pitch += (clamp(-acc * 0.006, -0.05, 0.05) - this.pitch) * Math.min(1, dt * 6);
    this.roll += (clamp(yr * sp * 0.0035, -0.06, 0.06) - this.roll) * Math.min(1, dt * 6);
    this.body.rotation.set(this.pitch, 0, this.roll);
    // a citizen at the wheel, drawn only up close
    if (this.npcLook && st.driver === -1) {
      if (!this.driver && camDist < 55) { this.driver = new Person(this.npcLook); this.body.add(this.driver.root); }
      if (this.driver) { this.driver.root.visible = camDist < 70; const s = this.seatPos(0); this.driver.update(dt, { x: s[0], y: s[1] - 0.925 * this.driver.look.height, z: s[2], yaw: 0, seat: 1, g: 1 }); }
    } else if (this.driver) { this.driver.dispose(); this.driver = null; this.npcLook = null; }
  }
}

const CarViews = {
  views: new Map(),
  add(id) { const o = Net.cars.get(id); if (o && !this.views.has(id)) this.views.set(id, new CarView(o.info)); },
  remove(id) { const v = this.views.get(id); if (v) { v.dispose(); this.views.delete(id); } },
  clear() { for (const v of this.views.values()) v.dispose(); this.views.clear(); },
  update(dt, cam, mine) {
    for (const [id, v] of this.views) {
      const o = Net.cars.get(id); if (!o) { this.remove(id); continue; }
      let st;
      if (id === Net.veh && Net.mode === 'drive' && mine) st = { x: mine.x, y: mine.y, z: mine.z, yaw: mine.yaw, sp: mine.vx * Math.sin(mine.yaw) + mine.vz * Math.cos(mine.yaw), steer: mine.steer, driver: Net.id };
      else st = Net.sampleCar(o);
      if (!st) continue;
      v.update(dt, st, Math.hypot(st.x - cam.x, st.z - cam.z));
    }
  }
};
