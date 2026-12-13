/* ================= CITY: cars on the client =================
   Cars come from the server in their own rows (msg.v: id, x, z, yaw, speed, steer, driver, y, brake; msg.vi: what each
   car is). Other people's cars are drawn a little in the past, between two rows. The car you drive runs the same physics
   as the server (shared/vehicle.js) on your own keys, and is eased toward where the server says it is.
   People in cars are ordinary characters: their pose sits them in a seat of the car's body (CarSeat), hands on the wheel. */
const CAR_GLASS = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.35, transparent: true, opacity: 0.42, depthWrite: false });
const CAR_GLOW = { head: new THREE.MeshBasicMaterial({ color: 0xfff2c0, toneMapped: false }), tail: new THREE.MeshBasicMaterial({ color: 0x7a1810, toneMapped: false }) };
const CAR_COL_MAT = new THREE.MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.7 });
const WHEEL_GEO = {};
const wheelGeo = wr => {
  if (WHEEL_GEO[wr]) return WHEEL_GEO[wr];
  const mb = new MB(), tyre = 0x23242a, rim = 0xb5b8bd;
  mb.at(0, 0, 0, 0, 0, Math.PI / 2); mb.prism(0, -0.11, 0, wr, wr, 0.22, 12, tyre); mb.prism(0, 0.11, 0, wr * 0.62, wr * 0.62, 0.012, 10, rim);
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; mb.push().at(Math.sin(a) * wr * 0.32, 0.123, Math.cos(a) * wr * 0.32); mb.box(0, 0, 0, 0.05, 0.006, 0.05, 0x8a8d92); mb.pop(); }
  mb.reset(); mb.at(0, 0, 0, 0, 0, -Math.PI / 2); mb.prism(0, 0.1, 0, wr, wr, 0.01, 12, tyre); mb.prism(0, 0.11, 0, wr * 0.62, wr * 0.62, 0.012, 10, rim);
  return (WHEEL_GEO[wr] = mb.geometry());
};
let WHEEL_RIM = null;
const SKIN_TONES = [0xf1c9a5, 0xe0ac86, 0xc68e63, 0x9c6b47, 0x7a4f33, 0x5a3a26], HAIR_TONES = [0x2a1d14, 0x5a3b22, 0x8a6a3a, 0xc9a35a, 0x1a1a1a];

class CarView {
  constructor(info) {
    const T = this.T = CITY.CAR_TYPES[info.t], K = this.K = carShape(info.t);
    if (!WHEEL_RIM) WHEEL_RIM = steeringWheel();
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    const mb = new MB(), gl = new MB(), inside = new MB();
    carMesh(mb, gl, 0, 0, 0, 0, info.t, CITY.CAR_COLORS[info.c], true, inside);
    const m = new THREE.Mesh(mb.geometry(), MAT.solid); m.castShadow = true; m.receiveShadow = true; this.body.add(m);
    const ins = new THREE.Mesh(inside.geometry(), MAT.solid); ins.receiveShadow = true; this.body.add(ins);
    const g = new THREE.Mesh(gl.geometry(), CAR_GLASS); g.renderOrder = 2; this.body.add(g);
    const [wx, wy, wz, tilt] = K.wheel;
    this.wheelMount = new THREE.Group(); this.wheelMount.position.set(wx, wy, wz); this.wheelMount.rotation.x = tilt; this.body.add(this.wheelMount);
    this.wheelRim = new THREE.Mesh(WHEEL_RIM, MAT.solid); this.wheelMount.add(this.wheelRim);
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.4), CAR_COL_MAT); col.position.set(0, 0, 0.22); this.wheelMount.add(col);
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
    this.spin = 0; this.pitch = 0; this.roll = 0; this.lastSp = 0; this.lastYaw = null; this.steer = 0; this.brake = 0; this.sp = 0; this.acc = 0; this.slip = 0;
    this.npc = info.npc || null; this.bust = null; this.yaw = 0; this.pos = new V3();
    scene.add(this.root);
  }
  dispose() {
    this.root.traverse(o => { if (o.geometry && !Object.values(WHEEL_GEO).includes(o.geometry) && o.geometry !== WHEEL_RIM) o.geometry.dispose(); });
    this.tailMat.dispose(); scene.remove(this.root);
  }
  // a citizen at the wheel of a traffic car: a simple seated figure (shirt, arms to the wheel, head), drawn only up close
  makeBust(look) {
    const mb = new MB(), s = this.K.seats[0], skin = SKIN_TONES[look.skin % 6], shirt = CITY.CAR_COLORS[look.shirt % CITY.CAR_COLORS.length] || 0x445566, hair = HAIR_TONES[look.hair % 5];
    const r = this.K.recline * 0.6;
    mb.push().at(s[0], s[1], s[2], 0, -r, 0);
    mb.box(0, 0, 0.02, 0.36, 0.5, 0.22, shirt);               // torso
    mb.box(0, 0.5, 0.04, 0.1, 0.08, 0.1, skin);               // neck
    mb.box(0, 0.6, 0.05, 0.2, 0.24, 0.22, skin);              // head
    mb.box(0, 0.74, 0.02, 0.22, 0.07, 0.24, hair);
    mb.pop();
    mb.box(s[0], s[1] - 0.06, s[2] + 0.25, 0.34, 0.14, 0.5, 0x33384a);   // lap and thighs
    for (const sd of [-1, 1]) { mb.push().at(s[0] + sd * 0.2, s[1] + 0.3, s[2] + 0.12, 0, -1.1, 0); mb.box(0, -0.05, 0, 0.09, 0.09, 0.42, shirt); mb.pop(); }
    const m = new THREE.Mesh(mb.geometry(), MAT.solid); m.castShadow = true; return m;
  }
  // where the hands go on the wheel (world space): ten to and ten past, turning with the wheel
  grips(out) {
    this.wheelMount.updateMatrixWorld(true);
    const r = 0.18, a = Math.PI / 3, t = this.wheelRim.rotation.z, c = Math.cos(t), s = Math.sin(t);
    [[-Math.sin(a) * r, Math.cos(a) * r], [Math.sin(a) * r, Math.cos(a) * r]].forEach(([x, y], i) => out[i].set(x * c - y * s, x * s + y * c, 0).applyMatrix4(this.wheelMount.matrixWorld));
    return out;
  }
  update(dt, st, camDist) {
    this.root.position.set(st.x, st.y || 0, st.z); this.root.rotation.y = st.yaw; this.pos.set(st.x, st.y || 0, st.z); this.yaw = st.yaw;
    const sp = st.sp;
    this.spin += sp * dt / this.K.wr;
    this.steer += ((st.steer || 0) - this.steer) * Math.min(1, dt * 12);
    for (const w of this.wheels) { w.w.rotation.x = this.spin; w.hub.rotation.y = w.front ? this.steer : 0; }
    this.wheelRim.rotation.z = -this.steer * 5.5;
    let yr = 0; if (this.lastYaw != null) { let d = st.yaw - this.lastYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yr = d / Math.max(dt, 1e-3); }
    this.lastYaw = st.yaw;
    const acc = (sp - this.lastSp) / Math.max(dt, 1e-3); this.lastSp = sp;
    this.sp = sp; this.acc += (acc - this.acc) * Math.min(1, dt * 8); this.driven = !!st.driver;
    if (this.lastX != null && dt > 0) { const vx = (st.x - this.lastX) / dt, vz = (st.z - this.lastZ) / dt, lat = Math.abs(vx * Math.cos(st.yaw) - vz * Math.sin(st.yaw)); this.slip += (Math.min(lat, 20) - this.slip) * Math.min(1, dt * 10); }
    this.lastX = st.x; this.lastZ = st.z;
    this.pitch += (clamp(-this.acc * 0.006, -0.05, 0.05) - this.pitch) * Math.min(1, dt * 6);
    this.roll += (clamp(yr * sp * 0.0035, -0.06, 0.06) - this.roll) * Math.min(1, dt * 6);
    this.body.rotation.set(this.pitch, 0, this.roll);
    const braking = st.braking != null ? st.braking : (sp > 0.5 && this.acc < -1.5);
    this.brake += ((braking ? 1 : 0) - this.brake) * Math.min(1, dt * 12);
    const n = clamp(G.night || 0, 0, 1); this.tailMat.color.setRGB(0.45 + n * 0.6 + this.brake * 1.6, 0.08 + this.brake * 0.15, 0.06 + this.brake * 0.1);
    if (this.npc && st.driver === -1) {
      if (!this.bust && camDist < 60) { this.bust = this.makeBust(this.npc); this.body.add(this.bust); }
      if (this.bust) this.bust.visible = camDist < 75;
    } else if (this.bust) { this.body.remove(this.bust); this.bust.geometry.dispose(); this.bust = null; }
    this.root.updateMatrixWorld(true);
  }
}

/* a seat in a car, as the "mount" a character's ride pose sits on */
class CarSeat {
  constructor(id, seat) { this.id = id; this.seatN = seat; this.car = true; this.gone = false; this._g = [new V3(), new V3()]; }
  get view() { return CarNet.views.get(this.id); }
  get rYaw() { const v = this.view; return v ? v.yaw : 0; }
  // the hip point of the seat, in the world
  saddle(out, seat) { const v = this.view; if (!v) { this.gone = true; return out; } const s = v.K.seats[seat == null ? this.seatN : seat] || v.K.seats[0]; v.body.updateMatrixWorld(true); return out.set(s[0], s[1], s[2]).applyMatrix4(v.body.matrixWorld); }
  local(out, x, y, z) { const v = this.view; v.body.updateMatrixWorld(true); return out.set(x, y, z).applyMatrix4(v.body.matrixWorld); }
}

const CarNet = {
  cars: new Map(),     // id -> { info: {t, c, npc, seats, wet}, buf: [[time, x, z, yaw, sp, steer, driver, y, brake]], st }
  views: new Map(),
  seats: new Map(),    // "car:seat" -> CarSeat
  mine: null,          // the car I'm in: { id, seat, s (my prediction when driving), T }
  delay: 0.12,
  seatOf(id, seat) { const k = id * 4 + seat; let s = this.seats.get(k); if (!s) this.seats.set(k, s = new CarSeat(id, seat)); s.gone = !this.views.has(id); return s; },
  reset() { for (const v of this.views.values()) v.dispose(); this.views.clear(); this.cars.clear(); this.seats.clear(); this.mine = null; },
  snap(m) {
    const now = performance.now() / 1000;
    if (m.pk && typeof CityView !== 'undefined') for (const i of m.pk) CityView.hideParked(i);
    if (m.vi) for (const r of m.vi) {
      if (r[1] === -1) { this.cars.delete(r[0]); const v = this.views.get(r[0]); if (v) { v.dispose(); this.views.delete(r[0]); } continue; }
      let o = this.cars.get(r[0]); if (!o) this.cars.set(r[0], o = { buf: [], st: {}, info: null });
      const was = o.info; o.info = { t: r[1], c: r[2], npc: r[3] || null, seats: r[4], wet: r[5] };
      const v = this.views.get(r[0]); if (v && was && !o.info.npc) v.npc = null;
    }
    if (m.v) for (const r of m.v) {
      const o = this.cars.get(r[0]); if (!o) continue;
      o.buf.push([now, r[1] / 20, r[2] / 20, r[3] / 1000, r[4] / 10, r[5] / 100, r[6], r[7] / 100, r[8]]); if (o.buf.length > 12) o.buf.shift();
    }
  },
  sample(o, latest) {
    const b = o.buf, st = o.st; if (!b.length) return null;
    let A, B, k;
    if (latest) { A = B = b[b.length - 1]; k = 1; }
    else { const t = performance.now() / 1000 - this.delay; let i = b.length - 1; while (i > 0 && b[i - 1][0] > t) i--; B = b[i]; A = b[i - 1] || B; k = B[0] > A[0] ? clamp((t - A[0]) / (B[0] - A[0]), 0, 1.25) : 1; }
    let dy = B[3] - A[3]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    st.x = A[1] + (B[1] - A[1]) * k; st.z = A[2] + (B[2] - A[2]) * k; st.yaw = A[3] + dy * Math.min(1, k);
    st.sp = A[4] + (B[4] - A[4]) * Math.min(1, k); st.steer = B[5]; st.driver = B[6]; st.y = A[7] + (B[7] - A[7]) * Math.min(1, k); st.braking = !!B[8];
    return st;
  },
  world: { near: (x, z, r, f) => CityView.world && CityView.world.near(x, z, r, f), ground: (x, z, maxY) => { const g = SH.terrainH(x, z); return g < -0.2 ? 0 : Math.min(g, maxY == null ? 9 : maxY + 0.15); } },
  // my seat, from my own row (car * 4 + seat, or 0)
  setMine(code) {
    const id = code ? Math.floor(code / 4) : 0, seat = code % 4;
    if (!id) { if (this.mine) { this.mine = null; G.camYawFollow = 0; } return; }
    if (this.mine && this.mine.id === id && this.mine.seat === seat) return;
    const o = this.cars.get(id); if (!o || !o.info || !o.buf.length) return;   // wait until the car itself has arrived
    const st = this.sample(o, true), T = CITY.CAR_TYPES[o.info.t];
    const s = CORE_CAR.fresh(st.x, st.z, st.yaw); s.y = st.y; const sp = st.sp; s.vx = Math.sin(st.yaw) * sp; s.vz = Math.cos(st.yaw) * sp;
    this.mine = { id, seat, s, T, inp: { th: 0, st: 0, hb: 0 }, acc: 0 };
    if (G.zoom < 0.5) G.camYaw = st.yaw + Math.PI;   // behind the car
  },
  // driving: my keys run my car here; the server's rows pull it gently back to where the server has it
  drive(dt, keys) {
    const M = this.mine; if (!M) return null;
    const o = this.cars.get(M.id); if (!o) { this.mine = null; return null; }
    if (M.seat !== 0) { const st = this.sample(o); return st && { x: st.x, y: st.y, z: st.z, yaw: st.yaw }; }
    const s = M.s, focus = !G.uiFocus && !G.invOpen;
    M.inp.th = focus ? (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) : 0;
    M.inp.st = focus ? (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) : 0;
    M.inp.hb = focus && keys.Space ? 1 : 0;
    if (o.info && o.info.wet) M.inp.th = 0;
    M.acc = Math.min(M.acc + dt, 0.1);
    while (M.acc >= 1 / 60) { M.acc -= 1 / 60; CORE_CAR.step(s, M.inp, 1 / 60, this.world, M.T); }
    // the server's newest row, carried forward by how old it is (about half a round trip plus a tick)
    const b = o.buf[o.buf.length - 1];
    if (b) {
      const lead = clamp(performance.now() / 1000 - b[0], 0, 0.2) + 0.06, sx = b[1] + Math.sin(b[3]) * b[4] * lead, sz = b[2] + Math.cos(b[3]) * b[4] * lead;
      const ex = sx - s.x, ez = sz - s.z, e = Math.hypot(ex, ez);
      if (e > 6) { s.x = sx; s.z = sz; s.yaw = b[3]; s.vx = Math.sin(b[3]) * b[4]; s.vz = Math.cos(b[3]) * b[4]; }
      else { const k = Math.min(1, dt * (e > 1.5 ? 4 : 1.5)); s.x += ex * k; s.z += ez * k; let dy = b[3] - s.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); if (Math.abs(dy) > 0.02) s.yaw += dy * Math.min(1, dt * 1.5); }
      s.y += (b[7] - s.y) * Math.min(1, dt * 6);
    }
    return s;
  },
  // every frame, after the snapshots are placed: move every car's model, sit people in their seats
  frame(dt) {
    const cam = camera.position;
    for (const [id, o] of this.cars) {
      if (!o.info) continue;
      let v = this.views.get(id);
      let st;
      if (this.mine && this.mine.id === id && this.mine.seat === 0) { const s = this.mine.s; st = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, sp: s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw), steer: s.steer, driver: Net.myId, braking: this.mine.inp.th < 0 && s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw) > 0.5 }; }
      else st = this.sample(o);
      if (!st) continue;
      const d = Math.hypot(st.x - cam.x, st.z - cam.z);
      if (!v) { if (d > 150) continue; v = new CarView(o.info); this.views.set(id, v); }
      else if (d > 190) { v.dispose(); this.views.delete(id); continue; }
      v.update(dt, st, d);
    }
    for (const s of this.seats.values()) s.gone = !this.views.has(s.id);
  },
  // the car nearest a point (for the "get in" prompt)
  nearest(x, z, r) {
    let best = null, bd = r;
    for (const [id, v] of this.views) { if (CORE_CAR.inside({ x: v.pos.x, z: v.pos.z, yaw: v.yaw }, v.T, x, z, 1.3)) { const d = Math.hypot(v.pos.x - x, v.pos.z - z); if (d < bd) { bd = d; best = { id, v }; } } }
    const C = CityView.city; if (C) C.cars.forEach((pc, i) => { if (CityView.hiddenParked.includes(i)) return; const d = Math.hypot(pc.x - x, pc.z - z); if (d < bd && d < 5 && CORE_CAR.inside({ x: pc.x, z: pc.z, yaw: pc.yaw }, CITY.CAR_TYPES[pc.t], x, z, 1.3)) { bd = d; best = { parked: i }; } });
    return best;
  }
};
