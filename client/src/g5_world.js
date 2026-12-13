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
      const p = new Person(o.info.look, { lod: true, seed: o.info.name }); GFX.scene.add(p.root); this.views.set(id, p); p.npcId = id;
    }
    const W = CityView.world;
    for (const [id, p] of this.views) {
      const o = Net.ents.get(id); if (!o) { this.remove(id); continue; }
      const st = Net.sampleNpc(o); if (!st) { p.root.visible = false; continue; }
      p.root.visible = true;
      st.y = W.ground(st.x, st.z, 1.2);
      const d = Math.hypot(st.x - cam.x, st.z - cam.z);
      p.setFar(d > 42);
      st.serve = false;
      // someone who starts running away sometimes screams
      if (st.flee && !p.fled && d < 30 && Math.random() < 0.4) Voice.react(p, 'scream');
      p.fled = !!st.flee;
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
const CAR_GLASS = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.42, depthWrite: false });
const CAR_GLOW = { head: new THREE.MeshBasicMaterial({ color: 0xfff2c0, toneMapped: false }), tail: new THREE.MeshBasicMaterial({ color: 0x7a1810, toneMapped: false }) };
const WHEEL_GEO = {};
const wheelGeo = wr => {
  if (WHEEL_GEO[wr]) return WHEEL_GEO[wr];
  const mb = new MB(), tyre = 0x23242a, rim = 0xb5b8bd;
  // a tyre with a rim on each side; the axle is along x
  mb.at(0, 0, 0, 0, 0, Math.PI / 2); mb.prism(0, -0.11, 0, wr, wr, 0.22, 12, tyre); mb.prism(0, 0.11, 0, wr * 0.62, wr * 0.62, 0.012, 10, rim);
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; mb.push().at(Math.sin(a) * wr * 0.32, 0.123, Math.cos(a) * wr * 0.32); mb.box(0, 0, 0, 0.05, 0.006, 0.05, 0x8a8d92); mb.pop(); }
  mb.reset(); mb.at(0, 0, 0, 0, 0, -Math.PI / 2); mb.prism(0, 0.1, 0, wr, wr, 0.01, 12, tyre); mb.prism(0, 0.11, 0, wr * 0.62, wr * 0.62, 0.012, 10, rim);
  return (WHEEL_GEO[wr] = mb.geometry());
};
const WHEEL_RIM = steeringWheel();

class CarView {
  constructor(info) {
    const T = this.T = CITY.CAR_TYPES[info.t], K = this.K = carShape(info.t);
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    const mb = new MB(), gl = new MB(), inside = new MB();
    carMesh(mb, gl, 0, 0, 0, 0, info.t, CITY.CAR_COLORS[info.c], true, inside);
    const m = new THREE.Mesh(mb.geometry(), MAT.solid); m.castShadow = true; m.receiveShadow = true; this.body.add(m);
    const ins = new THREE.Mesh(inside.geometry(), MAT.solid); ins.receiveShadow = true; this.body.add(ins);
    const g = new THREE.Mesh(gl.geometry(), CAR_GLASS); g.renderOrder = 2; this.body.add(g);
    // steering wheel on its column, tilted toward the driver
    const [wx, wy, wz, tilt] = K.wheel;
    this.wheelMount = new THREE.Group(); this.wheelMount.position.set(wx, wy, wz); this.wheelMount.rotation.x = tilt; // top of the rim leans toward the dashboard this.body.add(this.wheelMount);
    this.wheelRim = new THREE.Mesh(WHEEL_RIM, MAT.solid); this.wheelMount.add(this.wheelRim);
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.4), MAT.solid); col.position.set(0, 0, 0.22); col.material = new THREE.MeshStandardMaterial({ color: linColor(0x1d1e22), roughness: 0.7 }); this.wheelMount.add(col); // the column into the dash
    // lamps that glow: headlights at the front, tail lights behind (their own material, so brakes can light them)
    this.tailMat = CAR_GLOW.tail.clone();
    const zf = T.l / 2, zr = -T.l / 2, ly = carTopAt(K, zf - 0.06) - 0.13, ty = carTopAt(K, zr + 0.06) - 0.13;
    for (const sx of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.11, 0.02), CAR_GLOW.head); h.position.set(sx * (T.w / 2 - 0.3), ly + 0.06, zf + 0.015); this.body.add(h);
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.02), this.tailMat); t.position.set(sx * (T.w / 2 - 0.26), ty + 0.06, zr - 0.015); this.body.add(t);
    }
    this.wheels = [];
    const wb = T.l / 2 - (T.k === 'van' ? 0.72 : 0.78);
    for (const sx of [-1, 1]) for (const sz of [1, -1]) {
      const hub = new THREE.Group(); hub.position.set(sx * (T.w / 2 - 0.17), K.wr, sz * wb); this.root.add(hub);
      const w = new THREE.Mesh(wheelGeo(K.wr), MAT.solid); w.castShadow = true; hub.add(w);
      this.wheels.push({ hub, w, front: sz > 0 });
    }
    this.spin = 0; this.pitch = 0; this.roll = 0; this.lastSp = 0; this.lastYaw = null; this.steer = 0; this.brake = 0;
    this.driver = null; this.npcLook = info.npc;
    GFX.scene.add(this.root);
  }
  dispose() {
    // anyone sat inside goes back to the street before the car goes away
    for (const c of [...this.body.children]) if (c.userData.person && c.userData.person !== this.driver) GFX.scene.add(c);
    this.root.traverse(o => { if (o.geometry && !Object.values(WHEEL_GEO).includes(o.geometry) && o.geometry !== WHEEL_RIM) o.geometry.dispose(); });
    this.tailMat.dispose();
    if (this.driver) this.driver.dispose();
    GFX.scene.remove(this.root);
  }
  // hip point of a seat in the car: driver front left, passenger front right, two behind
  seatPos(seat) { return this.K.seats[seat] || this.K.seats[0]; }
  // where the hands go on the wheel (world space): the -x hand at ten to, the +x hand at ten past, turning with the wheel
  grips() {
    this.wheelMount.updateMatrixWorld(true);
    const r = 0.18, a = Math.PI / 3;
    const t = this.wheelRim.rotation.z, c = Math.cos(t), s = Math.sin(t);
    return [[-Math.sin(a) * r, Math.cos(a) * r], [Math.sin(a) * r, Math.cos(a) * r]].map(([x, y]) => this.wheelMount.localToWorld(new V3(x * c - y * s, x * s + y * c, 0)));
  }
  // put a person in a seat (they ride in the car's body, so they lean with it)
  seat(person, seat, dt) {
    if (person.root.parent !== this.body) { this.body.add(person.root); person.root.userData.person = person; }
    const s = this.seatPos(seat), S = person.S || 1, K = this.K;
    // feet flat on the floor in the footwell ahead of the seat
    const fz = s[2] + (seat < 2 ? K.foot : K.foot * 0.75), fy = K.sill + 0.02;
    this.body.updateMatrixWorld(true);
    const feet = [new V3(s[0] - 0.11, fy, fz), new V3(s[0] + 0.11, fy, fz)].map(v => this.body.localToWorld(v));
    person.update(dt, { x: s[0], y: s[1] - 0.925 * S, z: s[2], yaw: 0, seat: 1, g: 1, vx: 0, vz: 0, recline: K.recline, reach: seat === 0 ? this.grips() : null, feet });
  }
  update(dt, st, camDist) {
    this.root.position.set(st.x, st.y || 0, st.z); this.root.rotation.y = st.yaw;
    const sp = st.sp;
    this.spin += sp * dt / this.K.wr;
    this.steer += ((st.steer || 0) - this.steer) * Math.min(1, dt * 12);
    for (const w of this.wheels) { w.w.rotation.x = this.spin; w.hub.rotation.y = w.front ? this.steer : 0; }
    this.wheelRim.rotation.z = -this.steer * 5.5;
    // the body leans: back under acceleration, forward under braking, out of a corner
    let yr = 0; if (this.lastYaw != null) { let d = st.yaw - this.lastYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yr = d / Math.max(dt, 1e-3); }
    this.lastYaw = st.yaw;
    const acc = (sp - this.lastSp) / Math.max(dt, 1e-3); this.lastSp = sp;
    // for the sound: speed, how hard it is speeding up, and how much it slides sideways
    this.sp = sp; this.acc = this.acc == null ? acc : this.acc + (acc - this.acc) * Math.min(1, dt * 8); this.driven = !!st.driver;
    if (this.lastX != null && dt > 0) { const vx = (st.x - this.lastX) / dt, vz = (st.z - this.lastZ) / dt, lat = Math.abs(vx * Math.cos(st.yaw) - vz * Math.sin(st.yaw)); this.slip = (this.slip || 0) + (lat - (this.slip || 0)) * Math.min(1, dt * 10); }
    this.lastX = st.x; this.lastZ = st.z;
    this.pitch += (clamp(-acc * 0.006, -0.05, 0.05) - this.pitch) * Math.min(1, dt * 6);
    this.roll += (clamp(yr * sp * 0.0035, -0.06, 0.06) - this.roll) * Math.min(1, dt * 6);
    this.body.rotation.set(this.pitch, 0, this.roll);
    // brake lights when slowing hard (or holding the brake), dim tail lights otherwise
    const braking = st.braking != null ? st.braking : (sp > 0.5 && acc < -1.5);
    this.brake += ((braking ? 1 : 0) - this.brake) * Math.min(1, dt * 12);
    const n = Sky.night; this.tailMat.color.setRGB(0.45 + n * 0.6 + this.brake * 1.6, 0.08 + this.brake * 0.15, 0.06 + this.brake * 0.1);
    // a citizen at the wheel, drawn only up close
    if (this.npcLook && st.driver === -1) {
      if (!this.driver && camDist < 55) { this.driver = new Person(this.npcLook); this.body.add(this.driver.root); }
      if (this.driver) { this.driver.root.visible = camDist < 70; if (camDist < 70) this.seat(this.driver, 0, dt); }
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
      if (id === Net.veh && Net.mode === 'drive' && mine) st = { x: mine.x, y: mine.y, z: mine.z, yaw: mine.yaw, sp: mine.vx * Math.sin(mine.yaw) + mine.vz * Math.cos(mine.yaw), steer: mine.steer, driver: Net.id, braking: mine.braking };
      else st = Net.sampleCar(o);
      if (!st) continue;
      v.update(dt, st, Math.hypot(st.x - cam.x, st.z - cam.z));
    }
  }
};
