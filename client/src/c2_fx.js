/* ================= EFFECTS ================= */
const Blood = (() => {
  const MAX = 2600;
  const mesh = new THREE.InstancedMesh(box(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0x8a0606 }), MAX);
  mesh.count = 0; mesh.frustumCulled = false; scene.add(mesh);
  const P = new Float32Array(MAX * 3), Vv = new Float32Array(MAX * 3), S = new Float32Array(MAX), Lf = new Float32Array(MAX);
  let n = 0; const m4 = new THREE.Matrix4();
  function add(x, y, z, vx, vy, vz, s) {
    if (n >= MAX) return; const i = n++;
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; Vv[i * 3] = vx; Vv[i * 3 + 1] = vy; Vv[i * 3 + 2] = vz; S[i] = s; Lf[i] = 3;
  }
  return {
    burst(p, dir, count, speed = 3) {
      count = Math.min(count | 0, 160);
      for (let k = 0; k < count; k++) {
        const sp = speed * rand(0.2, 1.2);
        add(p.x, p.y, p.z, (dir ? dir.x : 0) * sp + rand(-1, 1) * speed * 0.55, (dir ? dir.y : 0) * sp + rand(0.2, 1.8) * speed * 0.5, (dir ? dir.z : 0) * sp + rand(-1, 1) * speed * 0.55, rand(0.02, 0.05));
      }
    },
    spurt(p, dir, power) {
      for (let k = 0; k < 2; k++) {
        const sp = rand(1.5, 3.5) * power;
        add(p.x, p.y, p.z, dir.x * sp + rand(-0.4, 0.4), dir.y * sp + rand(0, 1), dir.z * sp + rand(-0.4, 0.4), rand(0.02, 0.04));
      }
    },
    update(dt) {
      for (let i = 0; i < n; i++) {
        const j = i * 3; Vv[j + 1] -= 15 * dt; P[j] += Vv[j] * dt; P[j + 1] += Vv[j + 1] * dt; P[j + 2] += Vv[j + 2] * dt; Lf[i] -= dt;
        const gh = GH(P[j], P[j + 2]); if (P[j + 1] < gh + 0.01 || Lf[i] < 0) {
          if (P[j + 1] < gh + 0.05 && Math.random() < 0.55 && gh > SHARED.WL) Decals.add(P[j], P[j + 2], S[i] * rand(1.5, 4), 0x5e0303);
          n--; P[j] = P[n * 3]; P[j + 1] = P[n * 3 + 1]; P[j + 2] = P[n * 3 + 2]; Vv[j] = Vv[n * 3]; Vv[j + 1] = Vv[n * 3 + 1]; Vv[j + 2] = Vv[n * 3 + 2]; S[i] = S[n]; Lf[i] = Lf[n]; i--; continue;
        }
      }
      for (let i = 0; i < n; i++) { const s = S[i]; m4.makeScale(s, s, s); m4.setPosition(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); mesh.setMatrixAt(i, m4); }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
    },
    clear() { n = 0; }
  };
})();

const Decals = (() => {
  const MAX = 1800;
  const geo = new THREE.CircleGeometry(1, 12); geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MAX);
  mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh);
  const col = new THREE.Color(); mesh.setColorAt(0, col.set(0x000000));
  let head = 0, total = 0; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pv = new V3(), sv = new V3();
  const pools = [];
  // every mark remembers when it was made; blood soaks away after BLOOD_LIFE seconds, shrinking over its last BLOOD_FADE
  const BLOOD_LIFE = 45, BLOOD_FADE = 15, born = new Float32Array(MAX).fill(-1), life = new Float32Array(MAX), D = new Float32Array(MAX * 6); let fading = 0;
  const isBlood = c => { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255; return r > 30 && r > g * 2.5 && r > b * 2.5; };
  function set(i, x, z, sx, sz, rot, y) { const j = i * 6; D[j] = x; D[j + 1] = z; D[j + 2] = sx; D[j + 3] = sz; D[j + 4] = rot; D[j + 5] = y; q.setFromAxisAngle(UP, rot); pv.set(x, y, z); sv.set(sx, 1, sz); m4.compose(pv, q, sv); mesh.setMatrixAt(i, m4); }
  return {
    add(x, z, s, color, y, lf) {
      const i = head; head = (head + 1) % MAX; total++; born[i] = G.time || 0; life[i] = lf != null ? lf : isBlood(color) ? BLOOD_LIFE * rand(0.85, 1.15) : 0;
      set(i, x, z, s * rand(0.8, 1.2), s * rand(0.7, 1.3), rand(0, 6.28), y != null ? y : GH(x, z) + 0.012 + Math.random() * 0.004);
      col.set(color); col.offsetHSL(0, 0, rand(-0.03, 0.03)); mesh.setColorAt(i, col);
      mesh.count = Math.min(total, MAX); mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; return i;
    },
    pool(x, z, target) { const i = this.add(x, z, 0.05, 0x4e0202, 0.011, 60); pools.push({ i, x, z, s: 0.05, target, rot: rand(0, 6.28) }); },
    update(dt) {
      let dirty = false;
      for (let k = pools.length - 1; k >= 0; k--) {
        const p = pools[k]; if ((G.time || 0) - born[p.i] > life[p.i] - BLOOD_FADE) { pools.splice(k, 1); continue; } p.s += (p.target - p.s) * dt * 0.25; set(p.i, p.x, p.z, p.s, p.s * 0.85, p.rot, 0.011); dirty = true;
        if (p.target - p.s < 0.01) pools.splice(k, 1);
      }
      // blood soaks into the ground: shrink to nothing at the end of its life (checked a slice at a time)
      fading -= dt; if (fading <= 0) { fading = 0.25; const now = G.time || 0, n = Math.min(total, MAX);
        for (let i = 0; i < n; i++) { const L = life[i]; if (!(L > 0)) continue; const age = now - born[i]; if (age < L - BLOOD_FADE) continue; const j = i * 6;
          if (age >= L) { life[i] = 0; set(i, 0, 0, 0.0001, 0.0001, 0, -999); dirty = true; continue; }
          const k = (L - age) / BLOOD_FADE; q.setFromAxisAngle(UP, D[j + 4]); pv.set(D[j], D[j + 5], D[j + 1]); sv.set(D[j + 2] * k, 1, D[j + 3] * k); m4.compose(pv, q, sv); mesh.setMatrixAt(i, m4); dirty = true; } }
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
    },
    clear() { total = 0; head = 0; mesh.count = 0; pools.length = 0; life.fill(0); }, mesh
  };
})();

class FXPoints {
  constructor(max, size) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3); this.life = new Float32Array(max); this.ml = new Float32Array(max); this.grav = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.pts = new THREE.Points(this.geo, new THREE.PointsMaterial({ size, map: DOT_TEX, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.pts.frustumCulled = false; scene.add(this.pts); this.c = new THREE.Color();
  }
  spawn(p, vx, vy, vz, color, life, grav = 0) {
    if (this.n >= this.max) return; const i = this.n++, j = i * 3; this.c.set(color);
    this.pos[j] = p.x; this.pos[j + 1] = p.y; this.pos[j + 2] = p.z; this.vel[j] = vx; this.vel[j + 1] = vy; this.vel[j + 2] = vz;
    this.base[j] = this.c.r; this.base[j + 1] = this.c.g; this.base[j + 2] = this.c.b; this.life[i] = this.ml[i] = life; this.grav[i] = grav;
  }
  burst(p, count, speed, color, life, grav = 0) { for (let k = 0; k < count; k++) this.spawn(p, rand(-1, 1) * speed, rand(-1, 1) * speed, rand(-1, 1) * speed, color, life * rand(0.6, 1.2), grav); }
  update(dt) {
    const P = this.pos, V = this.vel;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3; this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const n = --this.n, k = n * 3;
        for (let a = 0; a < 3; a++) { P[j + a] = P[k + a]; V[j + a] = V[k + a]; this.base[j + a] = this.base[k + a]; }
        this.life[i] = this.life[n]; this.ml[i] = this.ml[n]; this.grav[i] = this.grav[n]; i--; continue;
      }
      V[j + 1] -= this.grav[i] * dt; V[j] *= 0.98; V[j + 2] *= 0.98;
      P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
      { const gh = GH(P[j], P[j + 2]) + 0.02; if (P[j + 1] < gh) { P[j + 1] = gh; V[j + 1] *= -0.3; } }
      const f = this.life[i] / this.ml[i]; this.col[j] = this.base[j] * f; this.col[j + 1] = this.base[j + 1] * f; this.col[j + 2] = this.base[j + 2] * f;
    }
    this.geo.setDrawRange(0, this.n); this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
  }
}
const FXB = new FXPoints(2500, 0.55), FXS = new FXPoints(3000, 0.12);
/* gun smoke: soft grey puffs that drift, swell and fade (normal blending so it reads as smoke in daylight) */
const Smoke = {
  list: [], pool: [],
  puff(p, vx, vy, vz, size, life, shade) {
    let s = this.pool.pop(); if (!s) { if (this.list.length > 260) return; s = new THREE.Sprite(new THREE.SpriteMaterial({ map: DOT_TEX, transparent: true, depthWrite: false })); s.renderOrder = 3; }
    { const g = Math.round(shade * 255); s.material.color.set((g << 16) | (g << 8) | Math.round(g * 0.97)); } s.material.opacity = 0; s.position.copy(p); s.scale.setScalar(size * 0.4); scene.add(s);
    this.list.push({ s, vx, vy, vz, size, t: 0, life, rot: rand(-0.5, 0.5) });
  },
  /* a jet of smoke along dir from p, length len metres */
  plume(p, dir, len, n) {
    const q = new V3();
    for (let i = 0; i < n; i++) { const u = i / (n - 1), sp = len * (0.6 + 0.9 * (1 - u)); q.copy(p).addScaledVector(dir, len * u * 0.25);
      this.puff(q, dir.x * sp * rand(0.8, 1.2) + rand(-0.3, 0.3), dir.y * sp * 0.5 + rand(0, 0.35), dir.z * sp * rand(0.8, 1.2) + rand(-0.3, 0.3), 0.55 + u * 1.3 + rand(0, 0.4), rand(2.6, 4.2), rand(0.72, 0.9)); }
  },
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const o = this.list[i]; o.t += dt; const k = o.t / o.life; if (k >= 1) { scene.remove(o.s); this.pool.push(o.s); this.list.splice(i, 1); continue; }
      const drag = Math.exp(-dt * 2.6); o.vx *= drag; o.vz *= drag; o.vy = o.vy * drag + 0.25 * dt;
      o.s.position.x += o.vx * dt; o.s.position.y += o.vy * dt; o.s.position.z += o.vz * dt;
      o.s.scale.setScalar(o.size * (0.4 + 1.6 * Math.sqrt(k))); o.s.material.opacity = Math.min(1, o.t / 0.08) * 0.62 * (1 - k) * (1 - k); o.s.material.rotation += o.rot * dt;
    }
  }
};
function sparks(p, n = 10) { for (let k = 0; k < n; k++) FXS.spawn(p, rand(-3, 3), rand(0, 4), rand(-3, 3), pick([0xffd27a, 0xffb040, 0xffffff]), rand(0.15, 0.4), 12); }
function fireBurst(p, n, spd = 2) { for (let k = 0; k < n; k++) FXB.spawn(p, rand(-1, 1) * spd, rand(0.5, 2) * spd * 0.7, rand(-1, 1) * spd, pick([0xff7a1a, 0xffa030, 0xff4a10, 0xffd060]), rand(0.3, 0.8), -1.5); }

const Debris = {
  list: [],
  add(p, v, color, size, mtl) {
    const m = mk(box(size, size * rand(0.6, 1.2), size * rand(0.6, 1.2)), mtl || mat(color), p.x, p.y, p.z);
    m.userData.v = v.clone(); m.userData.spin = new V3(rand(-12, 12), rand(-12, 12), rand(-12, 12)); m.userData.r = size * 0.5; m.userData.rest = false;
    scene.add(m); this.list.push(m);
    if (this.list.length > 300) { const o = this.list.shift(); scene.remove(o); }
  },
  update(dt) {
    for (const m of this.list) {
      const u = m.userData; if (u.rest) continue;
      u.v.y -= 16 * dt; m.position.addScaledVector(u.v, dt);
      m.rotation.x += u.spin.x * dt; m.rotation.y += u.spin.y * dt; m.rotation.z += u.spin.z * dt;
      const gh = GH(m.position.x, m.position.z) + u.r; if (m.position.y < gh) {
        m.position.y = gh; u.v.y *= -0.3; u.v.x *= 0.6; u.v.z *= 0.6; u.spin.multiplyScalar(0.5);
        if (Math.random() < 0.3) Decals.add(m.position.x, m.position.z, rand(0.05, 0.1), 0x5e0303);
        if (u.v.lengthSq() < 0.2) u.rest = true;
      }
      pushOutObstacles(m.position, u.r);
    }
  },
  clear() { for (const m of this.list) scene.remove(m); this.list = []; }
};

/* ================= SKELETON DEFINITIONS ================= */
const JOINTS = ['pelvis', 'neck', 'headTop', 'face', 'sternum', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'hipL', 'hipR', 'knL', 'knR', 'ftL', 'ftR', 'toL', 'toR'];
const JR = { pelvis: 0.11, neck: 0.08, headTop: 0.1, face: 0.08, sternum: 0.1, shL: 0.07, shR: 0.07, elL: 0.05, elR: 0.05, haL: 0.05, haR: 0.05, hipL: 0.08, hipR: 0.08, knL: 0.06, knR: 0.06, ftL: 0.05, ftR: 0.05, toL: 0.035, toR: 0.035 };
const SEG_DEFS = { torso: ['pelvis', 'neck'], head: ['neck', 'headTop'], uArmL: ['shL', 'elL'], fArmL: ['elL', 'haL'], uArmR: ['shR', 'elR'], fArmR: ['elR', 'haR'], thighL: ['hipL', 'knL'], shinL: ['knL', 'ftL'], footL: ['ftL', 'toL'], thighR: ['hipR', 'knR'], shinR: ['knR', 'ftR'], footR: ['ftR', 'toR'] };
const SEG_RAD = { torso: 0.16, head: 0.12, uArm: 0.06, fArm: 0.055, thigh: 0.075, shin: 0.06, foot: 0.05 };
const SEG_REGION = { torso: 'torso', head: 'head', uArm: 'arms', fArm: 'arms', thigh: 'legs', shin: 'legs', foot: 'legs' };
const segBase = s => s.replace(/[LR]$/, '');
const PIECES = {
  head: { cut: 'neck', j: ['headTop', 'face'], s: ['head'], sub: [] },
  armL: { cut: 'shL', j: ['elL', 'haL'], s: ['uArmL', 'fArmL'], sub: ['foreL'] }, armR: { cut: 'shR', j: ['elR', 'haR'], s: ['uArmR', 'fArmR'], sub: ['foreR'] },
  foreL: { cut: 'elL', j: ['haL'], s: ['fArmL'], sub: [] }, foreR: { cut: 'elR', j: ['haR'], s: ['fArmR'], sub: [] },
  legL: { cut: 'hipL', j: ['knL', 'ftL', 'toL'], s: ['thighL', 'shinL', 'footL'], sub: ['shinL'] }, legR: { cut: 'hipR', j: ['knR', 'ftR', 'toR'], s: ['thighR', 'shinR', 'footR'], sub: ['shinR'] },
  shinL: { cut: 'knL', j: ['ftL', 'toL'], s: ['shinL', 'footL'], sub: [] }, shinR: { cut: 'knR', j: ['ftR', 'toR'], s: ['shinR', 'footR'], sub: [] }
};
const SEG_PIECE = { head: 'head', uArmL: 'armL', fArmL: 'foreL', uArmR: 'armR', fArmR: 'foreR', thighL: 'legL', shinL: 'shinL', footL: 'shinL', thighR: 'legR', shinR: 'shinR', footR: 'shinR' };
const PIECE_NAME = { head: 'head', armL: 'left arm', armR: 'right arm', foreL: 'left hand', foreR: 'right hand', legL: 'left leg', legR: 'right leg', shinL: 'left foot', shinR: 'right foot' };
const STUMP_FROM = { neck: 'pelvis', shL: 'shR', shR: 'shL', elL: 'shL', elR: 'shR', hipL: 'neck', hipR: 'neck', knL: 'hipL', knR: 'hipR' };
const RAG_LINKS = [
  ['pelvis', 'neck', 1], ['neck', 'headTop', 1], ['neck', 'face', 1], ['headTop', 'face', 1],
  ['shL', 'elL', 1], ['elL', 'haL', 1], ['shR', 'elR', 1], ['elR', 'haR', 1],
  ['hipL', 'knL', 1], ['knL', 'ftL', 1], ['ftL', 'toL', 1], ['hipR', 'knR', 1], ['knR', 'ftR', 1], ['ftR', 'toR', 1],
  ['neck', 'shL', 1], ['neck', 'shR', 1], ['shL', 'shR', 1], ['pelvis', 'shL', 1], ['pelvis', 'shR', 1], ['pelvis', 'hipL', 1], ['pelvis', 'hipR', 1], ['hipL', 'hipR', 1],
  ['hipL', 'shL', 1], ['hipR', 'shR', 1], ['hipL', 'shR', 1], ['hipR', 'shL', 1],
  ['sternum', 'pelvis', 1], ['sternum', 'neck', 1], ['sternum', 'shL', 1], ['sternum', 'shR', 1], ['sternum', 'hipL', 1], ['sternum', 'hipR', 1],
  ['headTop', 'shL', 0.15], ['headTop', 'shR', 0.15], ['face', 'sternum', 0.15], ['headTop', 'sternum', 0.15],
  ['knL', 'toL', 0.6], ['knR', 'toR', 0.6]
];
function torsoFwd(J, out) {
  _oy.subVectors(J.neck, J.pelvis); _ox.subVectors(J.shR, J.shL);
  out.crossVectors(_oy, _ox); if (out.lengthSq() < 1e-8) out.set(0, 0, 1); return out.normalize();
}
const _mid = new V3();
function segRef(name, J, fwd, out) {
  const b = segBase(name);
  if (b === 'head' && J.face && J.headTop) { _mid.addVectors(J.neck, J.headTop).multiplyScalar(0.5); return out.subVectors(J.face, _mid); }
  if (b === 'foot') { const s = name.slice(-1); const k = J['kn' + s]; if (k) return out.subVectors(k, J['ft' + s]); }
  if (fwd) return out.copy(fwd);
  return out.set(0.3, 0.2, 1);
}

/* ================= RAGDOLL (Verlet) ================= */
const RAG_H = 1 / 60, GRAV = -19;
class Ragdoll {
  constructor() { this.pts = {}; this.cons = []; this.sleep = 0; this.asleep = false; }
  add(name, p, v, r) { const o = p.clone().addScaledVector(v, -RAG_H); this.pts[name] = { p: p.clone(), o, r }; }
  link(a, b, k) { const A = this.pts[a], B = this.pts[b]; if (!A || !B) return; this.cons.push({ a: A, b: B, len: A.p.distanceTo(B.p), k }); }
  remove(names) { for (const n of names) { const P = this.pts[n]; if (!P) continue; this.cons = this.cons.filter(c => c.a !== P && c.b !== P); delete this.pts[n]; } }
  impulse(names, v) { for (const n of names) { const P = this.pts[n]; if (P) P.o.addScaledVector(v, -RAG_H); } this.wake(); }
  impulseAll(v, fn) { for (const n in this.pts) this.pts[n].o.addScaledVector(v, -RAG_H * (fn ? fn(n) : 1)); this.wake(); }
  wake() { this.asleep = false; this.sleep = 0; }
  step() {
    if (this.asleep) return; let ke = 0, cnt = 0; const g = GRAV * RAG_H * RAG_H;
    for (const n in this.pts) {
      const P = this.pts[n], p = P.p, o = P.o;
      const vx = (p.x - o.x) * 0.997, vy = (p.y - o.y) * 0.997, vz = (p.z - o.z) * 0.997;
      o.copy(p); p.x += vx; p.y += vy + g; p.z += vz; ke += vx * vx + vy * vy + vz * vz; cnt++;
    }
    for (let it = 0; it < 6; it++) {
      for (const c of this.cons) {
        const a = c.a.p, b = c.b.p; const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; const df = (d - c.len) / d * 0.5 * c.k;
        a.x += dx * df; a.y += dy * df; a.z += dz * df; b.x -= dx * df; b.y -= dy * df; b.z -= dz * df;
      }
      if (it & 1) this.collide();
    }
    if (ke < 1.5e-6 * cnt) { this.sleep += RAG_H; if (this.sleep > 1.2) this.asleep = true; } else this.sleep = 0;
  }
  collide() {
    for (const n in this.pts) {
      const P = this.pts[n], p = P.p, o = P.o;
      const gr = GH(p.x, p.z) + P.r; if (p.y < gr) { const vy = p.y - o.y; p.y = gr; o.y = p.y + vy * 0.25; o.x = p.x - (p.x - o.x) * 0.86; o.z = p.z - (p.z - o.z) * 0.86; }
      pushOutObstacles(p, P.r, o);
    }
  }
}

const GIB_LIFE = 90;   // seconds a severed head or limb stays before it is gone
class Gib {
  constructor(sc) { this.scene = sc; this.rag = new Ragdoll(); this.segs = {}; this.cut = null; this.other = null; this.bleed = rand(1.5, 3); this.age = 0; this.pooled = false; }
  update(dt) {
    this.age += dt;
    if (this.bleed > 0 && this.cut && this.rag.pts[this.cut]) {
      this.bleed -= dt; const c = this.rag.pts[this.cut].p, o = this.rag.pts[this.other] && this.rag.pts[this.other].p;
      if (o && Math.random() < dt * 30) { _v9.subVectors(c, o).normalize(); Blood.spurt(c, _v9, 0.6); }
    }
    if (!this.pooled && this.rag.asleep) { this.pooled = true; const c = this.rag.pts[this.cut]; if (c) Decals.pool(c.p.x, c.p.z, rand(0.15, 0.3)); }
  }
  sync() {
    const J = {}; for (const n in this.rag.pts) J[n] = this.rag.pts[n].p;
    const sink = this.age > GIB_LIFE - 5 ? (this.age - GIB_LIFE + 5) * 0.1 : 0;   // the last few seconds: sink into the ground
    for (const s in this.segs) { const d = SEG_DEFS[s]; if (!J[d[0]] || !J[d[1]]) continue; segRef(s, J, null, _sr); orientTo(this.segs[s], J[d[0]], J[d[1]], _sr); if (sink) this.segs[s].position.y -= sink; }
  }
  dispose() { for (const s in this.segs) { this.scene.remove(this.segs[s]); disposeMerged(this.segs[s]); } this.segs = {}; }
}
const _v9 = new V3(), _sr = new V3(), _tf = new V3();

/* ================= CAPE (cloth) ================= */
class Cape {
  constructor(ch, def) {
    this.ch = ch; this.def = def; this.W = 4; this.H = 7; this.len = def.cape.len; this.init = false;
    const n = this.W * this.H; this.p = []; this.o = []; for (let i = 0; i < n; i++) { this.p.push(new V3()); this.o.push(new V3()); }
    const g = new THREE.BufferGeometry(); this.pos = new Float32Array(n * 3); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    const idx = []; for (let j = 0; j < this.H - 1; j++) for (let i = 0; i < this.W - 1; i++) { const a = j * this.W + i, b = a + 1, c = a + this.W, d = c + 1; idx.push(a, c, b, b, c, d); }
    g.setIndex(idx); this.geo = g;
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: def.cape.c, roughness: 0.9, side: THREE.DoubleSide }));
    this.mesh.castShadow = true; this.mesh.frustumCulled = false; ch.scene.add(this.mesh);
    this.up = new V3(); this.rt = new V3(); this.fw = new V3(); this.a = new V3(); this.C = new V3();
  }
  frame() {
    const J = this.ch.drawJ || this.ch.joints; this.up.subVectors(J.neck, J.pelvis).normalize(); this.rt.subVectors(J.shR, J.shL).normalize(); this.fw.crossVectors(this.up, this.rt).normalize();
    this.C.addVectors(J.neck, J.pelvis).multiplyScalar(0.5);
  }
  anchor(i, out) { const J = this.ch.drawJ || this.ch.joints, B = this.ch.body; const t = 0.08 + 0.84 * i / (this.W - 1); return out.lerpVectors(J.shL, J.shR, t).addScaledVector(this.fw, -0.125 * (B ? B.sc * B.girth : 1)).addScaledVector(this.up, 0.01); }
  update(dt) {
    const B = this.ch.body, W = this.W, H = this.H, sv = this.len * (B ? B.sc * B.torso * (0.55 + 0.45 * B.leg) : 1) / (H - 1);
    this.frame();
    if (!this.init) { for (let i = 0; i < W; i++) { this.anchor(i, this.a); for (let j = 0; j < H; j++) { const k = j * W + i; this.p[k].copy(this.a).addScaledVector(this.up, -j * sv).addScaledVector(this.fw, -0.02 * j); this.o[k].copy(this.p[k]); } } this.init = true; }
    const h = Math.min(dt, 1 / 30); if (h <= 0) { this.write(); return; }
    const g = -12 * h * h;
    for (let k = W; k < W * H; k++) { const p = this.p[k], o = this.o[k]; const vx = (p.x - o.x) * 0.96, vy = (p.y - o.y) * 0.96, vz = (p.z - o.z) * 0.96; o.copy(p); p.x += vx; p.y += vy + g; p.z += vz; }
    for (let i = 0; i < W; i++) { this.anchor(i, this.p[i]); this.o[i].copy(this.p[i]); }
    for (let it = 0; it < 4; it++) {
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const k = j * W + i;
        if (j > 0) this.sat(k - W, k, sv, j === 1);
        if (i > 0 && j > 0) this.sat(k - 1, k, 0.36 / (W - 1) * (1 + j / H * 0.35), false);
      }
      for (let k = W; k < W * H; k++) {
        const p = this.p[k]; _v9.subVectors(p, this.C); const d = _v9.dot(this.fw);
        if (d > -0.13) p.addScaledVector(this.fw, -(d + 0.13));
        { const gh = GH(p.x, p.z) + 0.02; if (p.y < gh) p.y = gh; }
      }
    }
    this.write();
  }
  sat(a, b, len, pinA) {
    const A = this.p[a], B = this.p[b]; _v9.subVectors(B, A); const d = _v9.length() || 1e-6; const df = (d - len) / d;
    if (pinA) B.addScaledVector(_v9, -df); else { A.addScaledVector(_v9, df * 0.5); B.addScaledVector(_v9, -df * 0.5); }
  }
  write() { for (let k = 0; k < this.p.length; k++) { this.pos[k * 3] = this.p[k].x; this.pos[k * 3 + 1] = this.p[k].y; this.pos[k * 3 + 2] = this.p[k].z; } this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals(); }
  dispose() { this.ch.scene.remove(this.mesh); this.geo.dispose(); }
}

/* ================= WORLD COLLISION ================= */
const Col = {
  cells: new Map(), C: 4,
  key(x, z) { return (Math.floor(x / 4) + 1000) * 4096 + (Math.floor(z / 4) + 1000); },
  add(o) { const k = this.key(o.x, o.z); let a = this.cells.get(k); if (!a) this.cells.set(k, a = []); a.push(o); return o; },
  remove(o) { const a = this.cells.get(this.key(o.x, o.z)); if (a) { const i = a.indexOf(o); if (i >= 0) a.splice(i, 1); } },
  clear() { this.cells.clear(); },
  addBox(b) { const o = Object.assign({ box: true }, b); for (let gx = Math.floor(o.x0 / 4); gx <= Math.floor(o.x1 / 4); gx++) for (let gz = Math.floor(o.z0 / 4); gz <= Math.floor(o.z1 / 4); gz++) { const k = (gx + 1000) * 4096 + (gz + 1000); let a = this.cells.get(k); if (!a) this.cells.set(k, a = []); a.push(o); } return o; },
  removeBox(o) { for (let gx = Math.floor(o.x0 / 4); gx <= Math.floor(o.x1 / 4); gx++) for (let gz = Math.floor(o.z0 / 4); gz <= Math.floor(o.z1 / 4); gz++) { const a = this.cells.get((gx + 1000) * 4096 + (gz + 1000)); if (a) { const i = a.indexOf(o); if (i >= 0) a.splice(i, 1); } } },
  near(x, z, r, fn) { const x0 = Math.floor((x - r) / 4), x1 = Math.floor((x + r) / 4), z0 = Math.floor((z - r) / 4), z1 = Math.floor((z + r) / 4); for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) { const a = this.cells.get((gx + 1000) * 4096 + (gz + 1000)); if (a) for (const o of a) fn(o); } }
};
function pushOutObstacles(p, r, o) {
  Col.near(p.x, p.z, 2.5, b => {
    const bt = b.box ? (b.y0 || 0) + b.h : b.h; if (p.y - r > bt) return; if (b.box && p.y + r < (b.y0 || 0)) return;
    if (b.box) { const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1); const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz; if (d2 >= r * r) return; const pen = r - Math.sqrt(d2); if (bt - (p.y - r) < pen + 0.05 && o) { p.y = bt + r; return; } if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; } else { const l = p.x - b.x0, rr = b.x1 - p.x, f = p.z - b.z0, bk = b.z1 - p.z, m = Math.min(l, rr, f, bk); if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === f) p.z = b.z0 - r; else p.z = b.z1 + r; } return; }
    const R = b.r + r; const dx = p.x - b.x, dz = p.z - b.z; const d2 = dx * dx + dz * dz; if (d2 >= R * R) return;
    const d = Math.sqrt(d2) || 1e-4; const pen = R - d;
    if (bt - (p.y - r) < pen && o) { p.y = bt + r; o.x = p.x - (p.x - o.x) * 0.86; o.z = p.z - (p.z - o.z) * 0.86; return; }
    p.x = b.x + dx / d * R; p.z = b.z + dz / d * R;
  });
  if (p.x > SH.DUN.x) return; // arenas are walled; the world edge doesn't apply there
  const lim = ARENA - r; if (p.x < SH.XMIN + r) p.x = SH.XMIN + r; if (p.x > lim) p.x = lim; if (p.z < -lim) p.z = -lim; if (p.z > SH.ZMAX - r) p.z = SH.ZMAX - r;
}
function circleObstacles(p, r) {
  Col.near(p.x, p.z, 2.5, b => {
    if (b.high) return;
    if (b.box) { const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1); const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz; if (d2 >= r * r) return; if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; } else { const l = p.x - b.x0, rr = b.x1 - p.x, f = p.z - b.z0, bk = b.z1 - p.z, m = Math.min(l, rr, f, bk); if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === f) p.z = b.z0 - r; else p.z = b.z1 + r; } return; }
    if (b.h < 0.3) return; const R = b.r + r; const dx = p.x - b.x, dz = p.z - b.z; const d = Math.hypot(dx, dz); if (d < R && d > 1e-4) { p.x = b.x + dx / d * R; p.z = b.z + dz / d * R; } });
  if (p.x > SH.DUN.x) return;
  const lim = ARENA - r; p.x = clamp(p.x, SH.XMIN + r, lim); p.z = clamp(p.z, -lim, SH.ZMAX - r);
}
function insideObstacle(p) { let hit = false; Col.near(p.x, p.z, 2, b => { if (b.box) { if (p.y < (b.y0 || 0) + b.h && p.y > (b.y0 || 0) && p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1) hit = true; return; } if (p.y < b.h && Math.hypot(p.x - b.x, p.z - b.z) < b.r) hit = true; }); return hit || (p.x <= SH.DUN.x && (Math.abs(p.x) > ARENA || Math.abs(p.z) > ARENA)); }

/* feed / flash */
function feed(text, cls) {
  const el = document.getElementById('feed'); const d = document.createElement('div'); d.textContent = text; if (cls) d.className = cls;
  el.prepend(d); while (el.children.length > 7) el.lastChild.remove();
  setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 600); }, 3800);
}
let flashT = 0; function painFlash(a) { flashT = Math.max(flashT, a); }
