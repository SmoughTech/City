'use strict';
/* ================= CORE: ragdolls =================
   When someone is knocked over the body goes limp: its joints become points that fall, tumble and settle under gravity,
   held together by sticks (Verlet integration, the same idea Sunder uses). Each limb mesh is laid along the points it
   joins every frame. When they get up, the body is put back together and eases up from the ground. */
const RAG = { H: 1 / 60, G: -19 };
const RAG_LINKS = [
  ['pelvis', 'neck', 1], ['neck', 'head', 1], ['neck', 'face', 1], ['head', 'face', 1],
  ['shL', 'elL', 1], ['elL', 'haL', 1], ['shR', 'elR', 1], ['elR', 'haR', 1],
  ['hipL', 'knL', 1], ['knL', 'ftL', 1], ['hipR', 'knR', 1], ['knR', 'ftR', 1],
  ['neck', 'shL', 1], ['neck', 'shR', 1], ['shL', 'shR', 1], ['pelvis', 'shL', 1], ['pelvis', 'shR', 1], ['pelvis', 'hipL', 1], ['pelvis', 'hipR', 1], ['hipL', 'hipR', 1],
  ['hipL', 'shL', 1], ['hipR', 'shR', 1], ['hipL', 'shR', 1], ['hipR', 'shL', 1],
  ['sternum', 'pelvis', 1], ['sternum', 'neck', 1], ['sternum', 'shL', 1], ['sternum', 'shR', 1], ['sternum', 'hipL', 1], ['sternum', 'hipR', 1],
  ['head', 'shL', 0.15], ['head', 'shR', 0.15], ['face', 'sternum', 0.15], ['head', 'sternum', 0.15],
  ['hipL', 'ftL', 0.05], ['hipR', 'ftR', 0.05], ['shL', 'haL', 0.04], ['shR', 'haR', 0.04]
];
const RAG_R = { pelvis: 0.11, sternum: 0.1, neck: 0.08, head: 0.11, face: 0.08, shL: 0.07, shR: 0.07, elL: 0.05, elR: 0.05, haL: 0.05, haR: 0.05, hipL: 0.08, hipR: 0.08, knL: 0.06, knR: 0.06, ftL: 0.06, ftR: 0.06 };

class Ragdoll {
  constructor(world) { this.pts = {}; this.cons = []; this.world = world; this.acc = 0; this.still = 0; }
  add(name, p, v) { this.pts[name] = { p: p.clone(), o: p.clone().addScaledVector(v, -RAG.H), r: RAG_R[name] || 0.06 }; }
  link(a, b, k) { const A = this.pts[a], B = this.pts[b]; if (A && B) this.cons.push({ a: A, b: B, len: A.p.distanceTo(B.p), k }); }
  push(v, scale) { for (const n in this.pts) this.pts[n].o.addScaledVector(v, -RAG.H * (scale ? scale(n) : 1)); this.still = 0; }
  update(dt) {
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= RAG.H) { this.acc -= RAG.H; this.step(); }
  }
  step() {
    const g = RAG.G * RAG.H * RAG.H; let ke = 0, n = 0;
    for (const k in this.pts) {
      const P = this.pts[k], p = P.p, o = P.o;
      const vx = (p.x - o.x) * 0.996, vy = (p.y - o.y) * 0.996, vz = (p.z - o.z) * 0.996;
      o.copy(p); p.x += vx; p.y += vy + g; p.z += vz; ke += vx * vx + vy * vy + vz * vz; n++;
    }
    for (let it = 0; it < 6; it++) {
      for (const c of this.cons) {
        const a = c.a.p, b = c.b.p, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, f = (d - c.len) / d * 0.5 * c.k;
        a.x += dx * f; a.y += dy * f; a.z += dz * f; b.x -= dx * f; b.y -= dy * f; b.z -= dz * f;
      }
      if (it & 1) this.collide();
    }
    this.still = ke < 2e-6 * n ? this.still + RAG.H : 0;
  }
  collide() {
    const W = this.world;
    for (const k in this.pts) {
      const P = this.pts[k], p = P.p, o = P.o;
      // walls, parked cars, lamp posts: push out sideways
      if (W) W.near(p.x, p.z, P.r, b => {
        if (b.off || p.y > b.y1 + P.r || p.y < b.y0) return;
        const x0 = b.x0 - P.r, x1 = b.x1 + P.r, z0 = b.z0 - P.r, z1 = b.z1 + P.r;
        if (p.x <= x0 || p.x >= x1 || p.z <= z0 || p.z >= z1) return;
        // on top of something low (a bench, a car roof): rest on it
        if (p.y > b.y1 - 0.15) { p.y = b.y1 + P.r; o.y = p.y; return; }
        const l = p.x - x0, r = x1 - p.x, t = p.z - z0, bt = z1 - p.z, m = Math.min(l, r, t, bt);
        if (m === l) { p.x = x0; o.x = p.x + (p.x - o.x) * 0.3; } else if (m === r) { p.x = x1; o.x = p.x + (p.x - o.x) * 0.3; }
        else if (m === t) { p.z = z0; o.z = p.z + (p.z - o.z) * 0.3; } else { p.z = z1; o.z = p.z + (p.z - o.z) * 0.3; }
      });
      const gr = (W ? W.ground(p.x, p.z, p.y + 0.2) : 0) + P.r;
      if (p.y < gr) { const vy = p.y - o.y; p.y = gr; o.y = p.y + vy * 0.25; o.x = p.x - (p.x - o.x) * 0.8; o.z = p.z - (p.z - o.z) * 0.8; }
    }
  }
}

/* ---------- people going limp and getting back up ---------- */
const _rv = [new V3(), new V3(), new V3(), new V3(), new V3()], _rm = new THREE.Matrix4();
Object.assign(Person.prototype, {
  // where each joint is in the world right now (to start the ragdoll from the pose on screen)
  jointWorld() {
    const j = this.j, W = {};
    this.root.updateMatrixWorld(true);
    const at = (g, x, y, z) => new V3(x, y, z).applyMatrix4(g.matrixWorld);
    W.pelvis = at(j.hips, 0, 0, 0); W.sternum = at(j.chest, 0, 0.32, 0.12); W.neck = at(j.chest, 0, 0.5, 0);
    W.head = at(j.chest, 0, 0.84, 0); W.face = at(j.chest, 0, 0.7, 0.14);
    for (const s of ['L', 'R']) {
      W['sh' + s] = at(j['sh' + s], 0, 0, 0); W['el' + s] = at(j['el' + s], 0, 0, 0); W['ha' + s] = at(j['el' + s], 0, -0.36, 0);
      W['hip' + s] = at(j['hip' + s], 0, 0, 0); W['kn' + s] = at(j['kn' + s], 0, 0, 0); W['ft' + s] = at(j['kn' + s], 0, -0.44, 0);
    }
    return W;
  },
  // go limp, flung by push (world velocity, m/s)
  ragdoll(world, push) {
    if (this.rag || this.isFar || !this.root.parent) return;
    const W = this.jointWorld(), R = new Ragdoll(world);
    for (const n in W) R.add(n, W[n], new V3());
    for (const [a, b, k] of RAG_LINKS) R.link(a, b, k);
    if (push) R.push(push, n => /^(kn|ft)/.test(n) ? 0.35 : /^(head|face|neck|sternum)/.test(n) ? 1.25 : 1);
    this.rag = R;
    // lift the limbs out of their nesting so each can be laid along its own pair of points
    const j = this.j, scene = this.root.parent;
    this.ragHome = [];
    const S = this.S || 1;
    this.ragRoot = new THREE.Group(); scene.add(this.ragRoot);
    for (const k of ['hips', 'chest', 'shL', 'elL', 'shR', 'elR', 'hipL', 'knL', 'hipR', 'knR']) {
      const g = j[k]; this.ragHome.push([g, g.parent, g.position.clone()]);
      this.ragRoot.add(g); g.scale.setScalar(S); g.rotation.set(0, 0, 0);
    }
    this.root.visible = false;
    if (this.label) { this.root.remove(this.label); this.ragRoot.add(this.label); }
  },
  // put the body back together where the ragdoll came to rest, lying on its back, and let it ease up
  getUp() {
    if (!this.rag) return;
    const P = this.rag.pts, pel = P.pelvis.p, nk = P.neck.p;
    for (const [g, parent, pos] of this.ragHome) { parent.add(g); g.position.copy(pos); g.scale.setScalar(1); g.quaternion.set(0, 0, 0, 1); }
    if (this.label) { this.ragRoot.remove(this.label); this.root.add(this.label); }
    this.ragRoot.parent && this.ragRoot.parent.remove(this.ragRoot);
    this.ragRoot = null; this.ragHome = null; this.rag = null;
    this.root.visible = true;
    const dx = nk.x - pel.x, dz = nk.z - pel.z;
    if (Math.hypot(dx, dz) > 0.05) this.yaw = Math.atan2(-dx, -dz);
    this.pose.down = 1;
    this.ragRest = { x: pel.x, z: pel.z };
  },
  // two-bone reach: turn the shoulder and bend the elbow so the hand lands on a point in the world (a steering wheel)
  // the same for a leg: hip and knee, so the sole lands on a point (the floor of a car)
  reachLeg(side, target) { this.reach(side, target, true); },
  reach(side, target, leg, bLen) {
    const sh = this.j[(leg ? 'hip' : 'sh') + side], el = this.j[(leg ? 'kn' : 'el') + side], a = leg ? 0.43 : 0.27, b = bLen || (leg ? 0.5 : 0.36);
    const t = _rv[3].copy(target).applyMatrix4(_rm.copy(sh.parent.matrixWorld).invert()).sub(sh.position);
    const d = clamp(t.length(), 0.2, a + b - 0.002);
    const e = (leg ? 1 : -1) * (Math.PI - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1))); // elbows bend forward, knees back
    el.rotation.set(e, 0, 0);
    const h0 = _rv[4].set(0, -a - b * Math.cos(e), -b * Math.sin(e)).normalize();
    sh.quaternion.setFromUnitVectors(h0, t.normalize());
  },
  // each frame while limp: step the points, lay every limb along them
  ragUpdate(dt) {
    const R = this.rag, P = R.pts, j = this.j, S = this.S || 1;
    R.update(dt);
    const up = _rv[0].subVectors(P.neck.p, P.pelvis.p).normalize();
    const lat = _rv[1].subVectors(P.shL.p, P.shR.p);
    lat.addScaledVector(up, -lat.dot(up)).normalize();          // shL sits on the body's -x side, so this points along -x...
    lat.negate();                                               // ...and now along +x
    const fwd = _rv[2].crossVectors(lat, up).normalize();       // x cross y = z: the way the chest faces
    const place = (g, from, x, y, z) => { _rm.makeBasis(x, y, z); g.quaternion.setFromRotationMatrix(_rm); g.position.copy(from); };
    // torso: hips at the pelvis, chest just above it, both standing along pelvis -> neck
    place(j.hips, P.pelvis.p, lat, up, fwd);
    place(j.chest, _rv[3].copy(P.pelvis.p).addScaledVector(up, 0.1 * S), lat, up, fwd);
    // limbs hang along -y from their joint toward the next point
    const limb = (g, a, b) => {
      const y = _rv[3].subVectors(a, b).normalize();             // +y points back up the limb
      const z = _rv[4].copy(fwd).addScaledVector(y, -fwd.dot(y)); if (z.lengthSq() < 1e-6) z.copy(lat).cross(y); z.normalize();
      const x = new V3().crossVectors(y, z);
      place(g, a, x, y, z);
    };
    for (const s of ['L', 'R']) {
      limb(j['sh' + s], P['sh' + s].p, P['el' + s].p); limb(j['el' + s], P['el' + s].p, P['ha' + s].p);
      limb(j['hip' + s], P['hip' + s].p, P['kn' + s].p); limb(j['kn' + s], P['kn' + s].p, P['ft' + s].p);
    }
    if (this.label) this.label.position.copy(P.head.p).y += 0.6;
  }
});
