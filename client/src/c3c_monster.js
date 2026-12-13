/* ================= BOSSES ================= */
// Big procedural monsters. They share the Beast interface (beast = true) so the net code,
// name tags and hit effects treat them like animals; only the model and animation differ.
const MONSTER_DEF = {
  minotaur: { kind: 'biped', s: 1.55, skin: 0x5a3a26, cloth: 0x3a2a20, head: 'bull', weapon: 'labrys' },
  giant: { kind: 'biped', s: 2.45, skin: 0xc8957a, cloth: 0x6a5238, head: 'giant', weapon: 'trunk' },
  centaur: { kind: 'centaur', s: 1.15, skin: 0xd0a080, coat: 0x6a3e22, weapon: 'greataxe' },
  eye: { kind: 'eye', s: 1.0, skin: 0xe8e0d0, iris: 0x7a3aa8 },
  treant: { kind: 'biped', s: 2.7, skin: 0x5a4028, cloth: 0x3a5a2a, head: 'treant', weapon: null }
};
const isMonster = sp => !!MONSTER_DEF[sp];
class Monster {
  constructor(o) {
    this.sp = o.sp; this.D = MONSTER_DEF[o.sp]; this.scene = scene; this.beast = true; this.monster = true; this.net = true;
    this.pos = (o.pos || new V3()).clone(); this.vel = new V3(); this.yaw = 0; this.faceYaw = 0; this.rYaw = 0; this.gy = undefined;
    this.alive = true; this.state = 'active'; this.gone = false; this.deadT = 0; this.fall = 0; this.bite = -1; this.casting = false; this.castA = 0;
    this.missing = new Set(); this.equip = {}; this.combat = { st: 'idle', dir: 'right' }; this.hp = 100; this.flinch = new V3(); this.flinchV = new V3();
    this.joints = {}; this.prevJ = {}; for (const n of JOINTS) { this.joints[n] = new V3(); this.prevJ[n] = new V3(); }
    this.rag = null; this.cape = null; this.weaponObj = null; this.offObj = null; this.ring = null; this.tag = null; this.rider = 0; this.sleeping = false;
    this.phase = 0; this.speed = 0; this.t = Math.random() * 10;
    this.build(); scene.add(this.root);
  }
  M(c, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.9 }, o || {})); }
  part(parent, geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; parent.add(m); return m; }
  piv(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g; }
  weapon(hand, kind) {
    const wd = this.M(0x4a3424), ir = this.M(0x55575c, { metalness: 0.6, roughness: 0.45 });
    if (kind === 'labrys') { this.part(hand, new THREE.CylinderGeometry(0.035, 0.04, 1.5, 6), wd, 0, -0.1, 0); for (const sd of [-1, 1]) { const b = this.part(hand, new THREE.CylinderGeometry(0.28, 0.28, 0.04, 3, 1, false, 0, Math.PI), ir, sd * 0.14, 0.52, 0); b.rotation.set(0, sd > 0 ? 0 : Math.PI, Math.PI / 2); } }
    else if (kind === 'trunk') { const t = this.part(hand, new THREE.CylinderGeometry(0.09, 0.16, 1.4, 7), this.M(0x5a3f28), 0, 0.15, 0); for (let i = 0; i < 3; i++) this.part(hand, new THREE.CylinderGeometry(0.02, 0.03, 0.3, 4), this.M(0x5a3f28), Math.cos(i * 2) * 0.12, 0.6 + i * 0.1, Math.sin(i * 2) * 0.12).rotation.z = 0.8; }
    else if (kind === 'greataxe') { this.part(hand, new THREE.CylinderGeometry(0.03, 0.035, 1.6, 6), wd, 0, 0.05, 0); const b = this.part(hand, new THREE.CylinderGeometry(0.34, 0.34, 0.035, 3, 1, false, 0, Math.PI * 0.9), ir, 0.16, 0.66, 0); b.rotation.set(0, 0, Math.PI / 2); }
  }
  arm(parent, side, skin, len) {
    const sh = this.piv(parent, side * 0.27, 0.5, 0); this.part(sh, new THREE.SphereGeometry(0.1, 8, 6), skin);
    this.part(sh, new THREE.CylinderGeometry(0.075, 0.065, len, 7), skin, 0, -len / 2, 0); const el = this.piv(sh, 0, -len, 0);
    this.part(el, new THREE.CylinderGeometry(0.065, 0.055, len * 0.95, 7), skin, 0, -len * 0.47, 0); const hand = this.piv(el, 0, -len * 0.95, 0); this.part(hand, new THREE.SphereGeometry(0.07, 7, 5), skin);
    return { sh, el, hand };
  }
  build() {
    const D = this.D, r = this.root = new THREE.Group(), body = this.body = this.piv(r, 0, 0, 0); body.scale.setScalar(D.s);
    const skin = this.M(D.skin), cloth = this.M(D.cloth || 0x3a2a20);
    if (D.kind === 'biped') {
      const hips = this.hips = this.piv(body, 0, 0.95, 0); this.part(hips, new THREE.BoxGeometry(0.42, 0.22, 0.26), cloth);
      this.legs = [-1, 1].map(sd => { const h = this.piv(hips, sd * 0.13, -0.05, 0); this.part(h, new THREE.CylinderGeometry(0.1, 0.085, 0.46, 7), D.head === 'bull' ? skin : cloth, 0, -0.23, 0); const k = this.piv(h, 0, -0.46, 0); this.part(k, new THREE.CylinderGeometry(0.08, 0.065, 0.44, 7), skin, 0, -0.22, 0); this.part(k, D.head === 'bull' ? new THREE.CylinderGeometry(0.07, 0.09, 0.1, 6) : new THREE.BoxGeometry(0.14, 0.08, 0.24), this.M(0x2a2420), 0, -0.45, 0.03); return { h, k }; });
      const torso = this.torso = this.piv(hips, 0, 0.1, 0); this.part(torso, new THREE.BoxGeometry(0.56, 0.62, 0.32), skin, 0, 0.3, 0); this.part(torso, new THREE.BoxGeometry(0.5, 0.16, 0.34), cloth, 0, 0.04, 0);
      if (D.head === 'giant') { this.part(torso, new THREE.SphereGeometry(0.3, 10, 8), skin, 0, 0.2, 0.06).scale.set(1, 0.9, 0.8); }
      const neck = this.neck = this.piv(torso, 0, 0.66, 0);
      if (D.head === 'bull') { const h = this.part(neck, new THREE.BoxGeometry(0.26, 0.26, 0.3), skin, 0, 0.13, 0.04); this.part(neck, new THREE.BoxGeometry(0.2, 0.16, 0.18), this.M(0x3a261a), 0, 0.07, 0.24);
        for (const sd of [-1, 1]) { const hn = this.part(neck, new THREE.ConeGeometry(0.045, 0.34, 6), this.M(0xe8dcc0), sd * 0.2, 0.28, 0.02); hn.rotation.z = -sd * 1.0; } this.part(neck, new THREE.TorusGeometry(0.05, 0.012, 5, 10), this.M(0xc8a040, { metalness: 0.7 }), 0, 0.02, 0.33); }
      else if (D.head === 'treant') {   // a bark face with glowing green eyes under a crown of leaves and twisted branches
        this.part(neck, new THREE.BoxGeometry(0.3, 0.36, 0.26), skin, 0, 0.18, 0.02); for (const sd of [-1, 1]) this.part(neck, new THREE.SphereGeometry(0.03, 6, 5), this.M(0x9aff8a, { emissive: 0x4ac03a }), sd * 0.07, 0.22, 0.15);
        const leaf = this.M(0x2e6a2a), leaf2 = this.M(0x4a8a34); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28; this.part(neck, new THREE.IcosahedronGeometry(0.22, 0), i % 2 ? leaf : leaf2, Math.cos(a) * 0.2, 0.5 + (i % 3) * 0.06, Math.sin(a) * 0.16); } this.part(neck, new THREE.IcosahedronGeometry(0.28, 0), leaf, 0, 0.66, 0);
        for (const sd of [-1, 1]) { const br = this.part(neck, new THREE.CylinderGeometry(0.02, 0.04, 0.5, 5), skin, sd * 0.22, 0.4, -0.05); br.rotation.z = -sd * 0.8; } for (const sd of [-1, 1]) { const m2 = this.part(torso, new THREE.SphereGeometry(0.16, 8, 6), leaf2, sd * 0.3, 0.6, 0); m2.scale.set(1, 0.5, 1); } }
      else { this.part(neck, new THREE.SphereGeometry(0.17, 10, 8), skin, 0, 0.16, 0.02); this.part(neck, new THREE.BoxGeometry(0.22, 0.14, 0.12), this.M(0x6a4a2a), 0, 0.06, 0.12); for (const sd of [-1, 1]) this.part(neck, new THREE.SphereGeometry(0.022, 5, 4), this.M(0x1a1410), sd * 0.06, 0.2, 0.16); }
      this.arms = [-1, 1].map(sd => this.arm(torso, sd, skin, 0.36));
      this.weapon(this.arms[1].hand, D.weapon); this.headY = 1.95;
    } else if (D.kind === 'centaur') {
      const coat = this.M(D.coat), hoof = this.M(0x2a2420);
      const barrel = this.hips = this.piv(body, 0, 1.15, 0); this.part(barrel, new THREE.SphereGeometry(1, 12, 9), coat).scale.set(0.34, 0.36, 0.8);
      this.legs = []; for (const fz of [0.55, -0.55]) for (const sd of [-1, 1]) { const h = this.piv(barrel, sd * 0.2, -0.15, fz); this.part(h, new THREE.CylinderGeometry(0.09, 0.06, 0.52, 7), coat, 0, -0.26, 0); const k = this.piv(h, 0, -0.52, 0); this.part(k, new THREE.CylinderGeometry(0.05, 0.045, 0.46, 6), coat, 0, -0.23, 0); this.part(k, new THREE.CylinderGeometry(0.055, 0.065, 0.08, 6), hoof, 0, -0.48, 0); this.legs.push({ h, k, front: fz > 0, sd }); }
      const tail = this.part(barrel, new THREE.CylinderGeometry(0.06, 0.02, 0.7, 5), this.M(0x2a1a10), 0, -0.1, -0.95); tail.rotation.x = -0.6;
      const torso = this.torso = this.piv(barrel, 0, 0.25, 0.62); this.part(torso, new THREE.BoxGeometry(0.46, 0.62, 0.28), skin, 0, 0.32, 0); this.part(torso, new THREE.BoxGeometry(0.5, 0.3, 0.32), this.M(0x5a4a3a, { metalness: 0.3 }), 0, 0.46, 0);
      const neck = this.neck = this.piv(torso, 0, 0.68, 0); this.part(neck, new THREE.SphereGeometry(0.15, 10, 8), skin, 0, 0.14, 0); this.part(neck, new THREE.BoxGeometry(0.3, 0.16, 0.32), this.M(0x2a1a10), 0, 0.22, -0.04);
      this.arms = [-1, 1].map(sd => this.arm(torso, sd, skin, 0.3)); this.weapon(this.arms[1].hand, 'greataxe'); this.headY = 2.3;
    } else {
      const eye = this.eyeG = this.piv(body, 0, 2.1, 0); this.part(eye, new THREE.SphereGeometry(0.75, 20, 14), skin);
      this.iris = this.part(eye, new THREE.SphereGeometry(0.34, 16, 10), this.M(D.iris, { emissive: D.iris, emissiveIntensity: 0.3 }), 0, 0, 0.55); this.iris.scale.z = 0.4;
      this.part(eye, new THREE.SphereGeometry(0.15, 10, 8), this.M(0x0a0608), 0, 0, 0.66).scale.z = 0.4;
      for (const sd of [-1, 1]) { const lid = this.part(eye, new THREE.SphereGeometry(0.79, 16, 8, 0, Math.PI * 2, 0, 0.9), this.M(0x6a4a5a), 0, 0, 0); lid.rotation.x = sd > 0 ? -0.15 : Math.PI + 0.15; }
      this.tents = []; for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, segs = []; let p = this.piv(eye, Math.cos(a) * 0.45, -0.55, Math.sin(a) * 0.45); for (let k = 0; k < 5; k++) { this.part(p, new THREE.SphereGeometry(0.09 - k * 0.013, 7, 5), this.M(0x6a4a5a)); segs.push(p); p = this.piv(p, 0, -0.17, 0); } this.tents.push({ segs, a }); }
      this.glow = glowSprite(D.iris, 2.2); this.glow.position.set(0, 0, 0.9); eye.add(this.glow); this.headY = 2.9;
    }
  }
  saddle(out) { return out.copy(this.pos); }
  die() { if (!this.alive) return; this.alive = false; this.state = 'dead'; this.fall = 0.001; this.deadT = 0; this.bite = -1; if (this.ring) this.ring.visible = false; }
  netUpdate(dt) {
    if (this.gone) return; this.t += dt;
    const lp = this._lp || (this._lp = this.pos.clone()); const md = Math.hypot(this.pos.x - lp.x, this.pos.z - lp.z); lp.copy(this.pos);
    const ms = dt > 0 && md < 4 ? md / dt : 0; this.speed += (Math.min(ms, 16) - this.speed) * Math.min(1, dt * 6);
    if (this.state === 'dead') { this.deadT += dt; this.fall = Math.min(1, this.fall + dt * 1.4); }
    if (this.bite >= 0) { this.bite += dt; if (this.bite > 0.6) this.bite = -1; }
    this.castA += ((this.casting ? 1 : 0) - this.castA) * Math.min(1, dt * 5);
    this.rYaw += angWrap(this.yaw - this.rYaw) * Math.min(1, dt * 6); this.pose(dt);
  }
  pose(dt) {
    const D = this.D, r = this.root, sp = this.speed, mv = clamp(sp / 2, 0, 1), s = D.s;
    const gy = this.gy ?? GH(this.pos.x, this.pos.z); r.position.set(this.pos.x, gy, this.pos.z); r.rotation.set(0, this.rYaw, 0);
    this.phase += dt * sp / (D.kind === 'centaur' ? 2.4 : 1.1 * s) * Math.PI * 2; const ph = this.phase;
    const sw = this.bite >= 0 ? this.bite / 0.6 : -1, ca = this.castA;
    if (D.kind === 'eye') {
      const e = this.eyeG; e.position.y = 2.1 + Math.sin(this.t * 1.6) * 0.15 - (this.fall > 0 ? ease(this.fall) * 1.6 : 0); e.rotation.x = this.fall > 0 ? ease(this.fall) * 1.2 : Math.sin(this.t * 0.7) * 0.06;
      this.iris.material.emissiveIntensity = 0.3 + ca * 1.6 + (this.alive ? 0 : -0.3); this.glow.material.opacity = 0.25 + ca * 0.7; this.glow.visible = this.alive; const pul = 1 + ca * 0.08 * Math.sin(this.t * 20); e.scale.setScalar(pul);
      for (const T of this.tents) T.segs.forEach((p, k) => { if (k) { p.rotation.x = Math.sin(this.t * 2.2 + T.a * 3 + k * 0.7) * 0.35; p.rotation.z = Math.cos(this.t * 1.9 + T.a * 2 + k) * 0.3; } });
    } else {
      const fall = this.fall > 0 ? ease(this.fall) : 0; this.body.rotation.x = -fall * Math.PI / 2 * 0.98; this.body.position.y = fall * 0.25 * s;
      if (D.kind === 'biped') {
        this.legs.forEach((L, i) => { const p = ph + i * Math.PI; L.h.rotation.x = Math.sin(p) * 0.55 * mv; L.k.rotation.x = Math.max(0, -Math.cos(p)) * 0.8 * mv; });
        this.hips.position.y = 0.95 - Math.abs(Math.sin(ph)) * 0.04 * mv; this.torso.rotation.y = Math.sin(ph) * 0.12 * mv;
        this.torso.rotation.x = 0.08 + (sw >= 0 ? (sw < 0.45 ? -0.25 * sw / 0.45 : 0.45 * Math.sin((sw - 0.45) / 0.55 * Math.PI)) : 0) + ca * -0.15;
      } else {
        this.legs.forEach(L => { const p = ph + (L.front ? 0 : Math.PI) + (L.sd > 0 ? Math.PI / 2 : 0); L.h.rotation.x = Math.sin(p) * 0.6 * mv; L.k.rotation.x = Math.max(0, Math.cos(p)) * 0.9 * mv; });
        this.hips.position.y = 1.15 + Math.abs(Math.sin(ph)) * 0.05 * mv; this.torso.rotation.x = -0.1 + (sw >= 0 ? 0.4 * Math.sin(sw * Math.PI) : 0);
      }
      const [aL, aR] = this.arms; const swing = Math.sin(ph) * 0.4 * mv;
      aL.sh.rotation.set(-swing - ca * 2.6, 0, -0.15 - ca * 0.3); aL.el.rotation.x = -0.3 - ca * 0.4;
      let rx = swing * 0.6 - 0.2, ez = -0.5;
      if (sw >= 0) { rx = sw < 0.45 ? -2.8 * sw / 0.45 : -2.8 + 3.6 * Math.min(1, (sw - 0.45) / 0.2); ez = -0.3; }
      aR.sh.rotation.set(rx - ca * 2.4, 0, 0.15 + ca * 0.3); aR.el.rotation.x = ez - ca * 0.3; aR.hand.rotation.x = 1.3;
      if (this.neck) this.neck.rotation.x = -0.1 + ca * -0.3;
    }
    // points the rest of the game uses (tags, blood, rings)
    const top = this.root.localToWorld(_mT.set(0, D.kind === 'eye' ? 2.9 : (this.headY + 0.2) * s, 0));
    this.joints.headTop.copy(top); this.joints.pelvis.set(this.pos.x, gy + (D.kind === 'eye' ? 2.1 : 1.0 * s), this.pos.z); this.joints.neck.copy(this.joints.pelvis).lerp(top, 0.75); this.joints.sternum.copy(this.joints.pelvis).lerp(top, 0.5);
    for (const n of ['face', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR']) this.joints[n].copy(this.joints.sternum); for (const n of ['hipL', 'hipR', 'knL', 'knR', 'ftL', 'ftR', 'toL', 'toR']) this.joints[n].copy(this.joints.pelvis);
  }
  applyImpulse(d, f) { } pain() { if (Math.random() < 0.4) beastCry(this); } knockdown() { } getUp() { } freeze() { } unfreeze() { } setCarry() { } rebuild() { } syncJoints() { }
  orient() { if (this.tag) this.tag.position.set(this.pos.x, this.joints.headTop.y + 0.5, this.pos.z); if (this.ring) this.ring.position.set(this.pos.x, (this.gy ?? GH(this.pos.x, this.pos.z)) + 0.02, this.pos.z); }
  dispose() { this.gone = true; scene.remove(this.root); if (this.tag) scene.remove(this.tag); if (this.ring) scene.remove(this.ring); }
}
const _mT = new V3();

/* ground telegraphs: rings fill in, then land; a charge shows its lane */
const Tele = {
  list: [],
  ring(e) {
    const g = new THREE.Group(), col = e.zap ? 0x9a8aff : e.fire ? 0xffa020 : 0xff5a2a; const y = GH(e.x, e.z) + 0.06; if (e.fire) setTimeout(() => { for (let i = 0; i < 26; i++) { const a = rand(0, 6.28), r = rand(0, e.r); FXS.spawn(new V3(e.x + Math.cos(a) * r, y + 0.1, e.z + Math.sin(a) * r), rand(-0.3, 0.3), rand(1.5, 3), rand(-0.3, 0.3), pick([0xff7a20, 0xffb040, 0xff5010]), rand(0.5, 0.9)); } }, (e.t || 1) * 1000);
    const out = new THREE.Mesh(new THREE.RingGeometry(e.r * 0.96, e.r, 48), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    const fill = new THREE.Mesh(new THREE.CircleGeometry(e.r, 48), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
    for (const m of [out, fill]) { m.rotation.x = -Math.PI / 2; g.add(m); } g.position.set(e.x, y, e.z); scene.add(g);
    this.list.push({ g, fill, out, t: 0, dur: e.t, kind: 'ring' });
  },
  lane(e) {
    const g = new THREE.Group(); const len = e.len, w = e.w; const geo = new THREE.PlaneGeometry(w, 1); geo.translate(0, 0.5, 0);
    const base = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide })); base.scale.y = len;
    const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide })); fill.scale.y = 0.01;
    for (const m of [base, fill]) { m.rotation.x = -Math.PI / 2; g.add(m); } g.position.set(e.x, GH(e.x, e.z) + 0.07, e.z); g.rotation.y = Math.atan2(e.dx, e.dz) + Math.PI; scene.add(g);
    this.list.push({ g, fill, out: base, t: 0, dur: e.t, kind: 'lane', len });
  },
  step(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const T = this.list[i]; T.t += dt; const f = clamp(T.t / T.dur, 0, 1);
      if (T.kind === 'ring') { T.fill.scale.setScalar(0.05 + 0.95 * f); T.fill.material.opacity = 0.1 + 0.5 * f; T.out.material.opacity = 0.5 + 0.5 * Math.abs(Math.sin(T.t * (6 + f * 14))); }
      else { T.fill.scale.y = Math.max(0.01, T.len * f); }
      if (T.t > T.dur + 0.15) { scene.remove(T.g); this.list.splice(i, 1); }
    }
  }
};

/* boss camps: tents, a banner, and the chest that stays locked while the boss lives */
const CAMP_COL = { crab: 0x8a3a20, fae: 0x4a3a7a, pirate: 0x16141a, knight: 0x2a2a30, minotaur: 0x7a2a1a, giant: 0x5a6a3a, eye: 0x4a2a6a, centaur: 0x8a6a2a };
const Camps = {
  list: new Map(),
  load(pois) { for (const c of this.list.values()) scene.remove(c.g); this.list.clear(); for (const p of pois) this.set(p); },
  set(p) {
    let c = this.list.get(p.id);
    if (!c && p.type === 'crab') { const cf = CrabIsle.build(p); if (cf) { scene.add(cf.g); c = { g: cf.g, chest: cf.chest, poi: p }; this.list.set(p.id, c); } }
    if (!c && p.type === 'fae') { const ff = FaeIsle.build(p); if (ff) { scene.add(ff.g); c = { g: ff.g, chest: ff.chest, poi: p }; this.list.set(p.id, c); } }
    if (!c && p.type === 'pirate') { const pf = PirateFort.build(p); if (pf) { scene.add(pf.g); c = { g: pf.g, chest: pf.chest, poi: p }; this.list.set(p.id, c); } }
    if (!c) {
      const g = new THREE.Group(); const y0 = GH(p.x, p.z); g.position.set(p.x, y0, p.z); const cloth = mat(CAMP_COL[p.type] || 0x5a4a3a, { rough: 1 }), wd = mat(0x4a3424);
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.5, x = Math.cos(a) * 8, z = Math.sin(a) * 8, tent = mk(new THREE.ConeGeometry(1.6, 2.2, 4), cloth, x, GH(p.x + x, p.z + z) - y0 + 1.1, z); tent.rotation.y = a + Math.PI / 4; tent.castShadow = true; g.add(tent); }
      const pole = mk(cyl(0.05, 0.06, 3.6, 6), wd, -2.2, 1.8, -1.2); g.add(pole); const ban = mk(box(0.8, 1.2, 0.02), cloth, -1.8, 2.8, -1.2); g.add(ban); g.add(mk(sph(0.14, 8), mat(0xe8dcc0), -2.2, 3.7, -1.2));
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; const st = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), mat(0x6d6a64), 3 + Math.cos(a) * 0.5, 0.08, 2 + Math.sin(a) * 0.5); st.scale.set(0.12, 0.09, 0.11); g.add(st); }
      for (const [x, z] of [[-3.5, 2.5], [3.2, -2.8]]) g.add(mk(box(0.7, 0.6, 0.7), mat(0x7a5a3a), x, GH(p.x + x, p.z + z) - y0 + 0.3, z));
      const chest = resourceModel('chest'); chest.scale.setScalar(1.3); const lock = new THREE.Group(); for (const x of [-0.25, 0.25]) lock.add(mk(box(0.05, 0.05, 0.9), mat(0x3a3a3e, { metal: 0.7 }), x, 0.5, 0)); lock.add(mk(box(0.16, 0.18, 0.08), mat(0x8a8a90, { metal: 0.8 }), 0, 0.42, 0.42)); chest.add(lock); g.add(chest);
      scene.add(g); c = { g, chest, poi: p }; this.list.set(p.id, c);
    }
    c.poi = p; c.at = performance.now() / 1000; c.chest.visible = p.state === 'idle' || p.state === 'fight' || p.state === 'boss' || p.state === 'empty' || p.state === 'locked';
    if (p.state === 'open' || p.state === 'cool') this.ring(c); else if (c.ring) c.ring.visible = false;
  },
  /* the cooldown ring: a circle on the ground around the camp that empties as the camp's quiet time runs out, with the time in the middle */
  ring(c) {
    if (!c.ring) { c.cv = document.createElement('canvas'); c.cv.width = c.cv.height = 256; const tex = new THREE.CanvasTexture(c.cv); c.ring = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })); c.ring.rotation.x = -Math.PI / 2; c.ring.position.set(c.poi.x, GH(c.poi.x, c.poi.z) + 0.25, c.poi.z); c.ring.renderOrder = 3; scene.add(c.ring); }
    c.ring.visible = true; c.drawnSec = -1; this.drawRing(c);
  },
  leftOf(c) { return Math.max(0, (c.poi.left || 0) - (performance.now() / 1000 - (c.at || 0))); },
  drawRing(c) {
    const left = this.leftOf(c), sec = Math.ceil(left); if (sec === c.drawnSec) return; c.drawnSec = sec; const f = Math.min(1, left / (c.poi.cd || 600)); const x = c.cv.getContext('2d'); x.clearRect(0, 0, 256, 256);
    x.lineWidth = 9; x.strokeStyle = 'rgba(10,8,6,0.5)'; x.beginPath(); x.arc(128, 128, 118, 0, Math.PI * 2); x.stroke();
    x.lineWidth = 6; x.strokeStyle = 'rgba(243,217,152,0.85)'; x.beginPath(); x.arc(128, 128, 118, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); x.stroke();
    x.font = '600 26px Segoe UI,system-ui,sans-serif'; x.textAlign = 'center'; x.fillStyle = 'rgba(0,0,0,0.6)'; const t = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; x.fillText(t, 129, 51); x.fillStyle = '#f3d998'; x.fillText(t, 128, 50);
    if (c.ring.material.map) c.ring.material.map.needsUpdate = true;
  },
  seen: null, seenKey: '',
  /* the map only shows a camp's quiet time if you were there while it was quiet */
  seenCool() { const key = (Explore.key || '') + '.camps'; if (this.seenKey !== key) { this.seenKey = key; try { this.seen = JSON.parse(localStorage.getItem(key) || '{}'); } catch (e) { this.seen = {}; } } return this.seen; },
  update(dt) {
    FaeIsle.update(); CrabIsle.update();
    const me0 = me(); const S0 = this.seenCool(); let dirty = false, near = null;
    for (const c of this.list.values()) {
      if (c.ring && c.ring.visible) { this.drawRing(c); if (this.leftOf(c) <= 0) c.ring.visible = false; }
      if (!me0) continue; const d = Math.hypot(c.poi.x - me0.pos.x, c.poi.z - me0.pos.z);
      if (d < 45 && (c.poi.state === 'open' || c.poi.state === 'cool')) { const until = Date.now() + this.leftOf(c) * 1000; if (!S0[c.poi.id] || Math.abs(S0[c.poi.id] - until) > 3000) { S0[c.poi.id] = until; dirty = true; } }
      if (d < 60 && (c.poi.state === 'fight' || c.poi.state === 'boss')) near = c;
    }
    if (dirty) try { localStorage.setItem(this.seenKey, JSON.stringify(S0)); } catch (e) { }
    const el = $('waveTag'); if (near) { el.classList.remove('hidden'); el.textContent = `${near.poi.name} · tier ${near.poi.tier} · ${near.poi.state === 'boss' ? 'the boss is out!' : `wave ${near.poi.wave} of ${near.poi.waves}`}`; } else el.classList.add('hidden');
  }
};
/* the pirate fortress, drawn from the same layout the server collides with: stone walls with battlements, gun towers flying black flags,
   an open gate, the treasure vault, the pier and the pirates' black-sailed ship */
const PirateFort = {
  cols: [],
  build(p) {
    for (const o of this.cols) Col.removeBox(o); this.cols = [];
    const F = SH.pirateFort(World.seed), g = new THREE.Group(); if (!F) return null; g.position.set(p.x, 0, p.z);
    const stone = mat(0x8a8478, { rough: 1 }), stoneD = mat(0x6e695f, { rough: 1 }), wood = mat(0x5a4028, { rough: 0.9 }), iron = mat(0x2a2a2e, { metal: 0.6 }), black = mat(0x16141a, { rough: 1 }), bone = mat(0xe8e2d0);
    const U = GEOS.box1 || (GEOS.box1 = new THREE.BoxGeometry(1, 1, 1)), B = (m, x, y, z, sx, sy, sz, ry) => { const o = mk(U, m, x - p.x, y, z - p.z); o.scale.set(sx, sy, sz); if (ry) o.rotation.y = ry; o.receiveShadow = true; g.add(o); return o; };
    for (const b of F.boxes) {
      this.cols.push(Col.addBox(b)); const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, w = b.x1 - b.x0, d = b.z1 - b.z0, y0 = b.y0 || 0, top = y0 + b.h;
      if (b.kind === 'wall' || b.kind === 'tower') { B(b.kind === 'tower' ? stoneD : stone, cx, (y0 + top) / 2, cz, w, b.h, d);
        const long = w > d, n = Math.floor((long ? w : d) / 1.3); for (let i = 0; i <= n; i++) { if (i % 2) continue; const t = n ? i / n : 0.5; B(stone, long ? b.x0 + 0.3 + t * (w - 0.6) : cx, top + 0.3, long ? cz : b.z0 + 0.3 + t * (d - 0.6), long ? 0.6 : w, 0.6, long ? d : 0.6); } }
      else if (b.kind === 'eave') B(wood, cx, y0 + 0.2, cz, w + 0.6, 0.35, d + 0.6);
      else if (b.kind === 'floor') { const tp = top; for (let z = b.z0; z < b.z1; z += 0.5) B(Math.round(z * 2) % 2 ? wood : mat(0x6a4c30, { rough: 0.9 }), cx, tp - 0.04, z + 0.25, w, 0.08, 0.47); for (let z = b.z0 + 0.3; z < b.z1; z += 2.6) for (const sx of [b.x0 + 0.15, b.x1 - 0.15]) { const ps = mk(cyl(0.13, 0.15, tp - y0 + 0.4, 7), wood, sx - p.x, (tp + y0) / 2 + 0.2, z - p.z); g.add(ps); } }
    }
    // the gun towers: a cannon on each, pointing out to sea, and a black flag with a skull
    F.towers.forEach(([tx, tz, ty], i) => { const out = Math.atan2(tx - F.x, tz - F.z), cg = new THREE.Group(); cg.position.set(tx - p.x, ty, tz - p.z); cg.rotation.y = out; g.add(cg);
      const br = mk(cyl(0.18, 0.24, 1.7, 10), iron, 0, 0.55, 0.3); br.rotation.x = Math.PI / 2 - 0.12; cg.add(br); cg.add(mk(box(0.7, 0.35, 0.9), wood, 0, 0.25, -0.1)); for (const sd of [-1, 1]) { const wh = mk(cyl(0.22, 0.22, 0.08, 10), wood, sd * 0.4, 0.22, 0); wh.rotation.z = Math.PI / 2; cg.add(wh); }
      for (let k = 0; k < 4; k++) cg.add(mk(sph(0.1, 6), iron, -0.25 + (k % 2) * 0.18, 0.1, -0.6 - Math.floor(k / 2) * 0.18));
      if (i % 2 === 0) { const pole = mk(cyl(0.05, 0.06, 4, 6), wood, 0, 2, -1.2); cg.add(pole); const fl = new THREE.Group(); fl.position.set(0, 3.5, -1.2); cg.add(fl); const cl = mk(box(0.02, 0.8, 1.3), black, 0, 0, -0.65); fl.add(cl); fl.add(mk(sph(0.14, 8), bone, 0.02, 0.1, -0.62)); for (const r of [0.6, -0.6]) { const b2 = mk(box(0.02, 0.05, 0.5), bone, 0.02, -0.15, -0.62); b2.rotation.x = r; fl.add(b2); } (this.flags = this.flags || []).push(cl); } });
    // the gate: two heavy doors swung open, a beam across the top
    const gx = F.gate[0], gz = F.gate[1], gy = F.g; B(wood, gx, gy + F.WH + 0.25, gz, 5.4, 0.5, 1.1); for (const sd of [-1, 1]) { const dr = B(wood, gx + sd * 2.6 + sd * 0.1, gy + 1.9, gz - 1.25, 0.22, 3.8, 2.4); for (const y of [0.8, 2.8]) B(iron, gx + sd * 2.7 + sd * 0.05, gy + y, gz - 1.25, 0.26, 0.12, 2.4); }
    // the vault's iron-bound door frame and a lantern; crates, barrels and a cooking fire in the yard
    { const [vx, vz, , vd] = F.vault; B(iron, vx, F.g + 2.6, vz - vd, 2.2, 0.2, 0.7); g.add(mk(sph(0.14, 8), mat(0xffd890, { emissive: 0xffb040 }), vx + 1.3 - p.x, F.g + 2.4, vz - vd - 0.45 - p.z)); }
    const R = n => (Math.sin(n * 12.9898) * 43758.5453) % 1; for (let i = 0; i < 14; i++) { const a = R(i + 1) * 6.28, r = 6 + Math.abs(R(i + 7)) * 5, x = F.x + Math.cos(a) * r, z = F.z + Math.sin(a) * r; if (Math.abs(x - F.vault[0]) < 4.5 && Math.abs(z - F.vault[1]) < 3.5) continue; const crate = i % 3 === 0; if (crate) B(wood, x, F.g + 0.35, z, 0.8, 0.7, 0.8, a); else { const b = resourceModel('sea_barrel'); b.rotation.z = Math.PI / 2; b.position.set(x - p.x, F.g + 0.4, z - p.z); g.add(b); } }
    { const fire = mk(cyl(0.6, 0.7, 0.2, 10), stoneD, -5 + F.x - p.x, F.g + 0.1, -4 + F.z - p.z); g.add(fire); g.add(mk(sph(0.3, 8), mat(0xff8030, { emissive: 0xff5010 }), -5 + F.x - p.x, F.g + 0.3, -4 + F.z - p.z)); }
    // the pirates' ship, moored beside the pier, sails furled black
    { const sh = new THREE.Group(), P = galleonModel(sh, c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 })); if (P.sailMat) { P.sailMat.color.setHex(0x26221e); P.sailMat.transparent = false; } sh.position.set(F.ship.x - p.x, SH.WL, F.ship.z - p.z); sh.rotation.y = Math.PI; g.add(sh); }
    const chest = resourceModel('chest'); chest.scale.setScalar(1.3); chest.position.set(F.chest[0] - p.x, GH(F.chest[0], F.chest[1]), F.chest[1] - p.z); g.add(chest);
    return { g, chest };
  }
};
/* the Fae Isle: giant glowing mushrooms, violet crystal spires, and a ring of standing stones round the grove where the Elder Treant waits */
const FaeIsle = {
  cols: [], caps: [],
  /* a cap you are standing under turns see-through, so it doesn't hide you */
  update() { const c = me(); if (!c || !this.caps.length) return; for (const q of this.caps) { const near = Math.hypot(q.x - c.pos.x, q.z - c.pos.z) < q.r; const o = near ? 0.22 : 1; if (Math.abs(q.m.opacity - o) > 0.01) { q.m.opacity += (o - q.m.opacity) * 0.15; q.m.depthWrite = q.m.opacity > 0.9; } } },
  build(p) {
    for (const o of this.cols) Col.removeBox(o); this.cols = []; this.caps = [];
    const F = SH.faeIsle(World.seed), g = new THREE.Group(); if (!F) return null; g.position.set(p.x, 0, p.z);
    for (const b of F.boxes) this.cols.push(Col.addBox(b));
    const stem = mat(0xd8d8c8, { rough: 0.8 }), gill = mat(0x8a7a9a), caps = [mat(0x6a4ab0, { emissive: 0x2a1a60 }), mat(0x2a9aa8, { emissive: 0x0a4a58 }), mat(0xc04a8a, { emissive: 0x501a3a })], dot = mat(0xf0f8ff, { emissive: 0x9ad8ff });
    const crys = mat(0xb890ff, { emissive: 0x4a2aa0, rough: 0.15 }), stone = mat(0x6a6a78, { rough: 1 }), rune = mat(0x8affd8, { emissive: 0x3ab89a });
    const at = (x, z) => [x - p.x, GH(x, z), z - p.z];
    for (const [x, z, h, r, ci] of F.shrooms) { const [lx, ly, lz] = at(x, z), cap = caps[ci % 3];
      const st = mk(cyl(r * 0.8, r * 1.15, h, 8), stem, lx, ly + h / 2, lz); st.rotation.z = Math.sin(x) * 0.06; g.add(st);
      const cr = h * 0.42 + 1.2, cm = cap.clone(); cm.transparent = true; const cp = mk(sph(cr, 12), cm, lx, ly + h, lz); cp.scale.y = 0.45; g.add(cp); const gl = mk(cyl(cr * 0.95, r, 0.2, 12), gill, lx, ly + h - 0.05, lz); g.add(gl); this.caps.push({ x, z, r: cr + 1.5, m: cm, dots: [] });
      for (let k = 0; k < 7; k++) { const a = k * 2.4 + x, rr = cr * (0.3 + (k % 3) * 0.22); const d = mk(sph(0.12 + (k % 2) * 0.06, 6), dot, lx + Math.cos(a) * rr, ly + h + cr * 0.42 * Math.sqrt(Math.max(0, 1 - (rr / cr) ** 2)), lz + Math.sin(a) * rr); g.add(d); } }
    for (const [x, z, s, ry] of F.crystals) { const [lx, ly, lz] = at(x, z); for (let k = 0; k < 5; k++) { const a = ry + k * 1.26, c = mk(cone(0.22 * s, (1.4 - k * 0.18) * s * 1.4, 5), crys, lx + Math.cos(a) * 0.3 * s * (k ? 1 : 0), ly + (1.4 - k * 0.18) * s * 0.6, lz + Math.sin(a) * 0.3 * s * (k ? 1 : 0)); c.rotation.set(Math.sin(a) * 0.3 * (k ? 1 : 0), 0, Math.cos(a) * 0.3 * (k ? 1 : 0)); g.add(c); } }
    for (const [x, z, ry] of F.stones) { const [lx, ly, lz] = at(x, z), s = mk(box(0.8, 3.2, 0.5), stone, lx, ly + 1.4, lz); s.rotation.y = ry; g.add(s); const r2 = mk(box(0.3, 0.5, 0.52), rune, lx, ly + 1.9, lz); r2.rotation.y = ry; g.add(r2); }
    { const [lx, ly, lz] = at(F.grove[0], F.grove[1]); const ring = mk(cyl(7.2, 7.2, 0.04, 40, true), mat(0x9affd8, { emissive: 0x3ab89a }), lx, ly + 0.05, lz); g.add(ring); }
    const chest = resourceModel('chest'); chest.scale.setScalar(1.3); chest.position.set(0, GH(p.x, p.z), 0); g.add(chest);
    return { g, chest };
  }
};
/* Crab Isle: a horseshoe of great rocks with a slab roof, the Tide Cave, where the King Crab's chest lies; tide pools and old whale bones on the sand */
const CrabIsle = {
  cols: [], roof: null,
  update() { const c = me(), q = this.roof; if (!c || !q) return; const o = Math.hypot(q.x - c.pos.x, q.z - c.pos.z) < 9 ? 0.2 : 1; if (Math.abs(q.m.opacity - o) > 0.01) { q.m.opacity += (o - q.m.opacity) * 0.15; q.m.depthWrite = q.m.opacity > 0.9; } },
  build(p) {
    for (const o of this.cols) Col.removeBox(o); this.cols = [];
    const F = SH.crabIsle(World.seed), g = new THREE.Group(); if (!F) return null; g.position.set(p.x, 0, p.z); for (const b of F.boxes) this.cols.push(Col.addBox(b));
    const rock = mat(0x6a645a, { rough: 1 }), rock2 = mat(0x7a7266, { rough: 1 }), weed = mat(0x2a5a3a), pool = new THREE.MeshStandardMaterial({ color: 0x2a8aa0, roughness: 0.1, transparent: true, opacity: 0.8 }), bone = mat(0xe8e0cc, { rough: 0.8 });
    const at = (x, z) => [x - p.x, GH(x, z), z - p.z], D12 = GEOS.dodec || (GEOS.dodec = new THREE.DodecahedronGeometry(1, 0));
    F.boulders.forEach(([x, z, s, ry], i) => { const [lx, ly, lz] = at(x, z), b = mk(D12, i % 2 ? rock : rock2, lx, ly + s * 0.7, lz); b.scale.set(s * 0.75, s * 1.05, s * 0.7); b.rotation.set(0.3, ry, 0.2); g.add(b); for (let k = 0; k < 3; k++) { const w = mk(sph(0.25, 6), weed, lx + Math.cos(ry + k * 2) * s * 0.6, ly + 0.15, lz + Math.sin(ry + k * 2) * s * 0.6); w.scale.y = 0.4; g.add(w); } });
    { const [lx, ly, lz] = at(F.roof[0], F.roof[1]), rm = rock.clone(); rm.transparent = true; this.roof = { x: F.roof[0], z: F.roof[1], m: rm }; const r = mk(D12, rm, lx, ly + 4.6, lz); r.scale.set(6.2, 1.1, 5.6); r.rotation.y = F.open; g.add(r); }   // the cave roof: walk under it into the dark
    for (const [x, z, s] of F.pools) { const [lx, ly, lz] = at(x, z), q = mk(cyl(s, s * 0.9, 0.08, 14), pool, lx, ly + 0.06, lz); g.add(q); for (let k = 0; k < 5; k++) { const a = k * 1.3, st = mk(D12, rock2, lx + Math.cos(a) * s * 1.1, ly + 0.15, lz + Math.sin(a) * s * 1.1); st.scale.setScalar(0.25 + (k % 2) * 0.12); g.add(st); } }
    for (const [x, z, ry, s] of F.bones) { const [lx, ly, lz] = at(x, z); for (let k = 0; k < 5; k++) { const rib = mk(torus(1.2 * s, 0.06 * s), bone, lx + Math.cos(ry) * (k - 2) * 0.6 * s, ly, lz - Math.sin(ry) * (k - 2) * 0.6 * s); rib.rotation.set(0, ry + Math.PI / 2, 0); rib.scale.y = 1.2; g.add(rib); } }
    const chest = resourceModel('chest'); chest.scale.setScalar(1.3); chest.position.set(0, GH(p.x, p.z), 0); g.add(chest);
    return { g, chest };
  }
};
