// Core: on-foot movement shared by the server (authority) and the client (prediction).
// The world passed in supplies ground(x, z, y) and collide(state, radius, height).
(function (root, factory) {
  const M = factory();
  if (typeof module === 'object' && module.exports) module.exports = M; else root.CORE_MOVE = M;
})(typeof self !== 'undefined' ? self : this, function () {
  const P = {
    walk: 1.6, jog: 4.4, run: 7.2,      // metres per second for gait 0, 1, 2
    accel: 18, decel: 22, air: 0.22,     // how fast speed changes; share of control while in the air
    gravity: 24, jump: 6.8,              // jump reaches about 0.95 m
    radius: 0.32, height: 1.75, stepUp: 0.42
  };

  // s: {x, y, z, vx, vy, vz, g (on ground 0/1), yaw}; inp: {mx, mz (world direction, length <= 1), gait 0/1/2, jump 0/1}
  function step(s, inp, dt, world, p) {
    p = p || P;
    let mx = +inp.mx || 0, mz = +inp.mz || 0;
    const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    const speed = inp.gait === 2 ? p.run : inp.gait === 0 ? p.walk : p.jog;
    const tx = mx * speed, tz = mz * speed;
    const rate = (ml > 0.01 ? p.accel : p.decel) * (s.g ? 1 : p.air);
    let dx = tx - s.vx, dz = tz - s.vz;
    const dl = Math.hypot(dx, dz), lim = rate * dt;
    if (dl > lim) { dx *= lim / dl; dz *= lim / dl; }
    s.vx += dx; s.vz += dz;
    if (inp.jump && s.g) { s.vy = p.jump; s.g = 0; }
    s.vy -= p.gravity * dt;

    // horizontal movement in sub-steps so fast movers do not pass through thin things
    const n = Math.max(1, Math.ceil(Math.hypot(s.vx, s.vz) * dt / (p.radius * 0.7)));
    for (let i = 0; i < n; i++) {
      s.x += s.vx * dt / n; s.z += s.vz * dt / n;
      world.collide(s, p.radius, p.height, p.stepUp);
    }

    // vertical: land, step up onto low things, stick to the ground when walking off a curb
    s.y += s.vy * dt;
    const gh = world.ground(s.x, s.z, s.y + p.stepUp);
    if (s.y <= gh) { s.y = gh; if (s.vy < 0) s.vy = 0; s.g = 1; }
    else if (s.g && s.vy <= 0 && s.y - gh < p.stepUp) { s.y = gh; s.vy = 0; }
    else s.g = 0;

    // facing: where you are going, or where you are aiming (inp.face) while squared up for a fight
    const aim = inp.face != null && isFinite(inp.face);
    if (ml > 0.05 || aim) {
      const want = aim ? inp.face : Math.atan2(mx, mz);
      let d = want - s.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      const turn = (aim ? 16 : s.g ? 12 : 5) * dt;
      s.yaw += Math.abs(d) < turn ? d : Math.sign(d) * turn;
      s.yaw = Math.atan2(Math.sin(s.yaw), Math.cos(s.yaw));
    }
  }

  function fresh(x, y, z, yaw) { return { x, y, z, vx: 0, vy: 0, vz: 0, g: 1, yaw: yaw || 0 }; }

  return { P, step, fresh };
});
