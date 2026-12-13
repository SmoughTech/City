'use strict';
/* ================= CORE: placed feet =================
   Feet that stay where they land. Each foot is planted on the ground in the world; the body walks on over it, and when the
   gait says so the foot lifts, swings in an arc to a spot ahead of where the body will be, and lands (on a kerb if there is
   one). The legs are then solved to reach the feet (two-bone IK), the pelvis settles to the height the legs allow, and the
   shoes stay flat on the ground, rolling off the toes as they lift. */
const _ik = { q: new THREE.Quaternion(), q2: new THREE.Quaternion(), e: new THREE.Euler(0, 0, 0, 'YXZ'), v: new V3() };
const IK_LEG = 0.43 + 0.46; // hip to ankle, in body units
Object.assign(Person.prototype, {
  // where a foot rests under the body when standing
  footHome(side, st, out, wide) {
    const S = this.S, y = this.yaw, rx = Math.cos(y), rz = -Math.sin(y), fx = Math.sin(y), fz = Math.cos(y);
    const w = (this.hipX + 0.02 + (wide || 0)) * S, g = this.pose.guard;
    const fwd = g * (side < 0 ? 0.14 : -0.12) * S;                 // fists up: one foot forward, one back
    return out.set(st.x + rx * side * w + fx * fwd, st.y, st.z + rz * side * w + fz * fwd);
  },
  ikLegs(dt, st) {
    const W = Person.world, S = this.S, j = this.j, B = this.blend;
    const vx = st.vx || 0, vz = st.vz || 0, v = Math.hypot(vx, vz);
    const ground = (x, z) => W.ground(x, z, st.y + 0.5);
    if (!this.feet) {
      this.feet = [-1, 1].map(side => { const p = this.footHome(side, st, new V3()); p.y = ground(p.x, p.z); return { side, p, from: new V3(), to: new V3(), t: -1, dur: 0.3, yaw: this.yaw, yaw0: this.yaw }; });
      this.gait = 0; this.pelvY = st.y + 0.925 * S;
    }
    const F = this.feet, run = B.run;
    // the gait: steps per second from speed and stride; how long a foot is in the air
    const stepLen = lerp(0.62, 1.2, run) * S, cadence = v / stepLen, period = cadence > 0.01 ? 1 / cadence : 1;
    const swing = clamp(period * lerp(0.82, 1.2, run), 0.16, 0.42), stance = Math.max(0.05, 2 * period - swing);
    const start = (f, dur) => { f.from.copy(f.p); f.t = 0; f.dur = dur; f.yaw0 = f.yaw; };
    if (v > 0.35) {
      const g0 = Math.floor(this.gait); this.gait += dt * cadence;
      if (Math.floor(this.gait) !== g0) { const f = F[Math.floor(this.gait) & 1]; if (f.t < 0) start(f, swing); }
      // a foot left far behind (a teleport, a shove) is put back under the body
      for (const f of F) if (f.t < 0 && Math.hypot(f.p.x - st.x, f.p.z - st.z) > 2.5 * S) { this.footHome(f.side, st, f.p); f.p.y = ground(f.p.x, f.p.z); }
    } else {
      // standing: step a foot back under the body if it ends up out of place (after stopping or turning on the spot)
      if (F[0].t < 0 && F[1].t < 0) {
        let worst = null, err = 0.1 * S;
        for (const f of F) {
          const h = this.footHome(f.side, st, _ik.v);
          let dy = this.yaw - f.yaw; dy = Math.abs(Math.atan2(Math.sin(dy), Math.cos(dy)));
          const e = Math.hypot(f.p.x - h.x, f.p.z - h.z) + dy * 0.25 * S;
          if (e > err) { err = e; worst = f; }
        }
        if (worst) start(worst, 0.28);
      }
      this.gait = 0.5;
    }
    // move the feet
    for (const f of F) {
      if (f.t < 0) continue;
      f.t += dt / f.dur;
      const k = Math.min(1, f.t), left = Math.max(0, (1 - k) * f.dur);
      // aim for where the hip will be half a stance after landing, so the foot passes under the body mid-stance
      const lead = v > 0.35 ? left + stance * 0.5 : 0;
      this.footHome(f.side, st, f.to); f.to.x += vx * lead; f.to.z += vz * lead; f.to.y = ground(f.to.x, f.to.z);
      const e = k * k * (3 - 2 * k);
      f.p.lerpVectors(f.from, f.to, e);
      const lift = (0.06 + 0.09 * run) * S * (v > 0.35 ? 1 : 0.6) + Math.max(0, f.to.y - f.from.y);
      f.p.y = lerp(f.from.y, f.to.y, e) + Math.sin(Math.PI * k) * lift;
      let dy = this.yaw - f.yaw0; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); f.yaw = f.yaw0 + dy * e;
      if (f.t >= 1) { f.t = -1; f.p.copy(f.to); f.yaw = this.yaw; if (Person.onStep) Person.onStep(this, f.p, clamp(0.35 + v / 4, 0.3, 1.3)); }
    }
    // the pelvis: as high as standing allows, but never so high a leg would have to stretch past straight
    const ank = 0.047 * S, reach = IK_LEG * S * 0.992, y = this.yaw, rx = Math.cos(y), rz = -Math.sin(y);
    let want = st.y + (0.925 - 0.03 * run - 0.05 * this.pose.guard) * S;
    for (const f of F) {
      const hx = st.x + rx * f.side * this.hipX * S, hz = st.z + rz * f.side * this.hipX * S;
      const d = Math.hypot(f.p.x - hx, f.p.z - hz);
      want = Math.min(want, f.p.y + ank + Math.sqrt(Math.max(0, reach * reach - d * d)) + 0.0);
    }
    this.pelvY += (want - this.pelvY) * Math.min(1, dt * 18); this.pelvY = Math.min(this.pelvY, want + 0.01);
    j.hips.position.y = (this.pelvY - st.y) / S;
    this.root.updateMatrixWorld(true);
    // legs reach for the ankles; then the shoes are laid flat (rolling onto the toes as they lift)
    for (const f of F) {
      const sd = f.side < 0 ? 'L' : 'R';
      this.reach(sd, _ik.v.set(f.p.x, f.p.y + ank, f.p.z), true, 0.46);
      const ft = j['ft' + sd]; if (!ft) continue;
      j['kn' + sd].updateMatrixWorld(true);
      j['kn' + sd].getWorldQuaternion(_ik.q);
      const k = f.t < 0 ? 0 : f.t, pitch = f.t < 0 ? 0 : 0.6 * Math.sin(Math.PI * k) * (1 - k * 1.5);
      _ik.q2.setFromEuler(_ik.e.set(pitch, f.yaw, 0, 'YXZ'));
      ft.quaternion.copy(_ik.q.invert().multiply(_ik.q2));
    }
    // arms and chest keep time with the feet: an arm swings forward with the opposite leg
    if (v > 0.35) this.phase = Math.PI * (this.gait - swing * cadence) + Math.PI / 2;
  },
  // back to the walk cycle (sitting, falling): shoes back on the shins
  ikOff() { this.feet = null; for (const k of ['ftL', 'ftR']) if (this.j[k]) this.j[k].quaternion.set(0, 0, 0, 1); }
});
