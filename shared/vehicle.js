// City: car physics shared by the server (authority) and the client (prediction).
// A bicycle model with tyre slip: front and rear tyres push sideways in proportion to how far they slide, up to what grip
// allows, so cars understeer when pushed, oversteer on the handbrake and slide when they lose grip. At walking pace it
// switches to plain geometric steering, which is steadier when parking. Collisions with walls and props are boxes.
// Types carry: w, l (metres), mass (kg), engine (N), top (m/s), grip, lock (steering lock, rad).
(function (root, factory) {
  const V = factory();
  if (typeof module === 'object' && module.exports) module.exports = V; else root.CORE_CAR = V;
})(typeof self !== 'undefined' ? self : this, function () {
  const G = 9.81;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  function fresh(x, z, yaw) { return { x, y: 0, z, yaw, vx: 0, vz: 0, w: 0, steer: 0, hit: 0 }; }

  // s: state; inp: {th: -1..1 (accelerate / brake-reverse), st: -1..1 (left / right), hb: handbrake}; T: car type
  function step(s, inp, dt, world, T) {
    const n = 4, h = dt / n, m = T.mass, L = T.l * 0.62, a = L * 0.47, b = L * 0.53;
    const I = m * (T.l * T.l + T.w * T.w) / 12;
    const th = clamp(+inp.th || 0, -1, 1), st = clamp(+inp.st || 0, -1, 1), hb = !!inp.hb;
    s.hit = 0;
    for (let k = 0; k < n; k++) {
      const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), fx = sin, fz = cos, rx = -cos, rz = sin;
      let u = s.vx * fx + s.vz * fz, v = s.vx * rx + s.vz * rz, w = s.w; // forward, rightward speed; turn rate to the right
      // steering eases toward the wheel, with less lock at speed
      const lock = T.lock / (1 + Math.abs(u) / 16);
      const tgt = st * lock;
      s.steer += clamp(tgt - s.steer, -2.8 * h, 2.8 * h);
      const d = s.steer;
      // engine and brakes along the car
      let Fx = 0;
      const brake = m * 8.5;
      if (th > 0) Fx = u < -0.5 ? brake * th : T.engine * th * Math.pow(clamp(1 - u / T.top, 0, 1), 0.7);
      else if (th < 0) Fx = u > 0.5 ? -brake * -th : -T.engine * 0.5 * -th * clamp(1 + u / 9, 0, 1);
      Fx += -0.38 * u * Math.abs(u) - m * 0.15 * clamp(u, -1, 1);          // air and rolling
      if (!th) Fx -= m * 0.7 * clamp(u, -1, 1);                            // engine braking when you lift off
      if (hb && Math.abs(u) > 0.3) Fx -= Math.sign(u) * m * G * 0.35;      // the handbrake locks the rear wheels
      if (!th && Math.abs(u) < 0.25 && !hb) { Fx = 0; u *= 0.5; }          // come to rest instead of creeping
      // tyres sideways
      const Nf = m * G * b / L, Nr = m * G * a / L, mu = T.grip;
      // slip angles in each tyre's own frame, so they hold going forwards, backwards or sideways
      const vfl = v + a * w, cd = Math.cos(d), sd = Math.sin(d);
      const af = Math.atan2(vfl * cd - u * sd, Math.max(Math.abs(u * cd + vfl * sd), 1));
      const ar = Math.atan2(v - b * w, Math.max(Math.abs(u), 1));
      const Cf = Nf * mu * 7.5, Cr = Nr * mu * 10;
      // the rear has a little more grip than the front, so a car pushed too hard runs wide instead of spinning
      const limF = mu * Nf * 0.95, limR = mu * Nr * (hb ? 0.3 : 1.12);
      const Fyf = clamp(-Cf * af, -limF, limF);
      const rearLong = Math.min(Math.abs(Fx) * 0.5, limR * 0.95);          // drive and braking shared front and back
      const limR2 = Math.sqrt(Math.max(0, limR * limR - rearLong * rearLong)) || limR * 0.3;
      const Fyr = clamp(-Cr * ar, -limR2, limR2);
      // velocity is kept in world space and re-read in the car's frame each sub-step, so the frame's own turning is already counted
      u += ((Fx - Fyf * Math.sin(d)) / m) * h;
      v += ((Fyf * Math.cos(d) + Fyr) / m) * h;
      w += ((a * Fyf * Math.cos(d) - b * Fyr) / I) * h;
      // at walking pace and in reverse, steer by geometry: steadier, and the tyre model is poor there
      const kd = clamp((Math.hypot(u, v) - 2.5) / 4, 0, 1);
      const wk = u * Math.tan(d) / L;
      w = wk + (w - wk) * kd; v *= kd + (1 - kd) * Math.exp(-12 * h);
      s.vx = u * fx + v * rx; s.vz = u * fz + v * rz; s.w = w;
      s.yaw -= w * h;
      s.x += s.vx * h; s.z += s.vz * h;
      if (world) collide(s, T, world);
    }
    s.yaw = Math.atan2(Math.sin(s.yaw), Math.cos(s.yaw));
    if (world) { const g = world.ground(s.x, s.z, 0.2); s.y += (g - s.y) * Math.min(1, dt * 12); }
  }

  // push the car out of anything solid it overlaps and bounce it off, with a turn from where it hit
  function collide(s, T, world) {
    const hl = T.l / 2, hw = T.w / 2, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
    const f = [sin, cos], r = [-cos, sin], R = hl + 0.5;
    world.near(s.x, s.z, R, bx => {
      if (bx.off || bx.y1 < 0.45 || bx === s.ignore) return;
      const hit = satBox(s.x, s.z, f, r, hl, hw, (bx.x0 + bx.x1) / 2, (bx.z0 + bx.z1) / 2, [1, 0], [0, 1], (bx.x1 - bx.x0) / 2, (bx.z1 - bx.z0) / 2);
      if (!hit) return;
      s.x += hit.nx * hit.depth; s.z += hit.nz * hit.depth;
      impulse(s, T, hit.px, hit.pz, hit.nx, hit.nz, null);
    });
  }

  // separating-axis test between two boxes given centre, axes and half sizes; returns how to push the first one out
  function satBox(ax, az, af, ar, ahl, ahw, bx, bz, bf, br, bhl, bhw) {
    let best = Infinity, nx = 0, nz = 0;
    for (const n of [af, ar, bf, br]) {
      const ra = ahl * Math.abs(af[0] * n[0] + af[1] * n[1]) + ahw * Math.abs(ar[0] * n[0] + ar[1] * n[1]);
      const rb = bhl * Math.abs(bf[0] * n[0] + bf[1] * n[1]) + bhw * Math.abs(br[0] * n[0] + br[1] * n[1]);
      const dc = (ax - bx) * n[0] + (az - bz) * n[1];
      const o = ra + rb - Math.abs(dc);
      if (o <= 0) return null;
      if (o < best) { best = o; const sg = dc >= 0 ? 1 : -1; nx = n[0] * sg; nz = n[1] * sg; }
    }
    // contact: the corner of A furthest into B along the push direction
    let px = ax, pz = az, lo = Infinity;
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const cx = ax + af[0] * ahl * i + ar[0] * ahw * j, cz = az + af[1] * ahl * i + ar[1] * ahw * j;
      const dd = cx * nx + cz * nz; if (dd < lo) { lo = dd; px = cx; pz = cz; }
    }
    return { depth: best, nx, nz, px, pz };
  }

  // bounce body s (and other body o, if given and movable) apart at contact point p along normal n (pointing at s)
  function impulse(s, T, px, pz, nx, nz, o, To) {
    const m = T.mass, I = m * (T.l * T.l + T.w * T.w) / 12;
    const dx = px - s.x, dz = pz - s.z, wy = -s.w;
    let vpx = s.vx + wy * dz, vpz = s.vz - wy * dx;
    let im = 1 / m, kd = dz * nx - dx * nz, ii = kd * kd / I;
    let om = 0, oI = 0, okd = 0, odx = 0, odz = 0;
    if (o) {
      om = 1 / To.mass; oI = To.mass * (To.l * To.l + To.w * To.w) / 12; odx = px - o.x; odz = pz - o.z; okd = odz * nx - odx * nz;
      const owy = -(o.w || 0);
      vpx -= o.vx + owy * odz; vpz -= o.vz - owy * odx;
    }
    const vn = vpx * nx + vpz * nz;
    if (vn >= 0) return 0;
    const e = 0.18;
    const j = -(1 + e) * vn / (im + ii + om + (o ? okd * okd / oI : 0));
    s.vx += j * nx * im; s.vz += j * nz * im; s.w -= kd * j / I;
    // scrape: lose some speed along the wall too
    const tx = -nz, tz = nx, vt = s.vx * tx + s.vz * tz; s.vx -= tx * vt * 0.12; s.vz -= tz * vt * 0.12;
    if (o) { o.vx -= j * nx * om; o.vz -= j * nz * om; o.w = (o.w || 0) + okd * j / oI; }
    s.hit = Math.max(s.hit || 0, -vn);
    return -vn;
  }

  // two cars touching: push apart and exchange momentum; returns the impact speed (0 if none)
  function collideCars(A, TA, B, TB) {
    const fa = [Math.sin(A.yaw), Math.cos(A.yaw)], ra = [-fa[1], fa[0]], fb = [Math.sin(B.yaw), Math.cos(B.yaw)], rb = [-fb[1], fb[0]];
    const hit = satBox(A.x, A.z, fa, ra, TA.l / 2, TA.w / 2, B.x, B.z, fb, rb, TB.l / 2, TB.w / 2);
    if (!hit) return 0;
    const wa = TA.mass / (TA.mass + TB.mass);
    A.x += hit.nx * hit.depth * (1 - wa); A.z += hit.nz * hit.depth * (1 - wa);
    B.x -= hit.nx * hit.depth * wa; B.z -= hit.nz * hit.depth * wa;
    return impulse(A, TA, hit.px, hit.pz, hit.nx, hit.nz, B, TB);
  }

  // the four corners, for drawing hit boxes and for testing people against the car
  function inside(s, T, x, z, pad) {
    const dx = x - s.x, dz = z - s.z, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
    const fwd = dx * sin + dz * cos, rt = -dx * cos + dz * sin;
    return Math.abs(fwd) < T.l / 2 + pad && Math.abs(rt) < T.w / 2 + pad ? { fwd, rt } : null;
  }

  return { fresh, step, collideCars, inside, satBox };
});
