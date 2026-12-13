// City — fist fights. A punch lands a moment after the swing on whoever is closest in front within arm's reach.
// Citizens who get hit either run or, if they are the brave sort, put their fists up and fight back for a while.
// Enough damage (or a car) knocks anyone over; they get back up after a few seconds.
const CITY = require('../shared/city.js');

function Combat(ctx) {
  const { players, life, W, ev, rand } = ctx;
  const pending = [];
  const RANGE = 1.4, CONE = Math.cos(70 * Math.PI / 180);

  function punch(p, t) {
    if (p.veh || p.down || t < (p.punchAt || 0)) return false;
    p.punchAt = t + 0.4; p.combatUntil = t + 4; p.side = p.side ? 0 : 1;
    ev({ t: 'pu', id: p.id, side: p.side }, p.s.x, p.s.z);
    pending.push({ at: t + 0.13, by: p, npc: false });
    return true;
  }
  function npcPunch(n, t) {
    n.punchAt = t + 0.95; n.side = n.side ? 0 : 1;
    ev({ t: 'pu', id: n.id, side: n.side }, n.x, n.z);
    pending.push({ at: t + 0.15, by: n, npc: true });
  }
  const pos = (e, npc) => npc ? [e.x, e.z, e.yaw] : [e.s.x, e.s.z, e.s.yaw];

  // the nearest person in front of the attacker
  function target(a, npc) {
    const [ax, az, ay] = pos(a, npc), fx = Math.sin(ay), fz = Math.cos(ay);
    let best = null, bd = RANGE, bn = false;
    const test = (x, z, e, isN) => {
      const dx = x - ax, dz = z - az, d = Math.hypot(dx, dz);
      if (d > bd || d < 1e-3) return;
      if ((dx * fx + dz * fz) / d < CONE) return;
      best = e; bd = d; bn = isN;
    };
    for (const p of players.values()) if (p !== a && !p.veh && !p.down) test(p.s.x, p.s.z, p, false);
    life.around(ax, az, RANGE + 0.5, n => { if (n !== a && n.state !== 'down' && n.state !== 'in') test(n.x, n.z, n, true); });
    return best ? { e: best, npc: bn } : null;
  }

  function hit(v, isN, by, byN, dmg, t) {
    const [bx, bz] = pos(by, byN), [vx, vz] = pos(v, isN);
    let dx = vx - bx, dz = vz - bz; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    v.hp -= dmg; v.lastHit = t;
    if (isN && !byN && by.key) { v.hurtBy = v.hurtBy || {}; v.hurtBy[by.key] = (v.hurtBy[by.key] || 0) + 1; } // they will remember who hit them
    ev({ t: 'hit', id: v.id }, vx, vz);
    if (isN) {
      v.x += dx * 0.3; v.z += dz * 0.3;
      if (v.hp <= 0) return knock(v, true, dx, dz, 3, t);
      react(v, by, byN, t);
    } else {
      v.s.vx += dx * 3; v.s.vz += dz * 3;
      if (v.hp <= 0) return knock(v, false, dx, dz, 3, t);
    }
  }

  // knocked over by a fist or a car: flung along (dx, dz), down for a few seconds
  function knock(v, isN, dx, dz, speed, t, by) {
    if (isN) {
      if (v.state === 'in') return;
      v.state = 'down'; v.downUntil = t + 6 + rand() * 3; v.vx = dx * speed * 0.7; v.vz = dz * speed * 0.7; v.hp = Math.min(v.hp, 0);
      v.yaw = Math.atan2(-dx, -dz);
      life.out.add(v);
    } else {
      v.down = t + 4.5; v.hp = 0; v.s.vx = dx * speed * 0.7; v.s.vz = dz * speed * 0.7; v.combatUntil = 0;
    }
    ev({ t: 'down', id: v.id, dx: Math.round(dx * 100) / 100, dz: Math.round(dz * 100) / 100, sp: Math.round(speed * 10) / 10 }, isN ? v.x : v.s.x, isN ? v.z : v.s.z);
  }

  // a citizen decides what to do about being hit
  function react(n, by, byN, t) {
    if (n.state === 'fight' && n.foe === by) { n.fightUntil = t + 10; return; }
    if (n.brave === undefined) n.brave = rand() < 0.32;
    n.foe = by; n.foeN = byN;
    if (n.brave) { n.state = 'fight'; n.fightUntil = t + 10; n.punchAt = t + 0.6; }
    else { n.state = 'flee'; n.fleeUntil = t + 9 + rand() * 4; }
    life.out.add(n);
  }

  // movement while fleeing or fighting (called by the citizens' step)
  const mv = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 1, yaw: 0 };
  function steer(n, dt, t) {
    const foe = n.foe, fp = foe ? pos(foe, n.foeN) : null;
    const gone = !foe || (n.foeN ? foe.state === 'in' : !players.has(foe.id) || foe.veh);
    if (n.state === 'flee') {
      if (t > n.fleeUntil || gone) { n.state = 'walk'; return life.resume(n); }
      let dx = n.x - fp[0], dz = n.z - fp[1]; const d = Math.hypot(dx, dz) || 1;
      if (d > 35) { n.state = 'walk'; return life.resume(n); }
      move(n, dx / d, dz / d, 4.6, dt);
    } else if (n.state === 'fight') {
      const foeDown = foe && (n.foeN ? foe.state === 'down' : foe.down);
      if (t > n.fightUntil || gone || foeDown) { n.state = 'walk'; return life.resume(n); }
      let dx = fp[0] - n.x, dz = fp[1] - n.z; const d = Math.hypot(dx, dz) || 1;
      if (d > 18) { n.state = 'walk'; return life.resume(n); }
      n.yaw = Math.atan2(dx, dz);
      if (d > 1.05) move(n, dx / d, dz / d, d > 4 ? 4.2 : 2.2, dt); else { n.vx = n.vz = 0; if (t >= (n.punchAt || 0)) npcPunch(n, t); }
    }
  }
  function move(n, dx, dz, sp, dt) {
    n.vx = dx * sp; n.vz = dz * sp; n.yaw = Math.atan2(dx, dz);
    mv.x = n.x + n.vx * dt; mv.z = n.z + n.vz * dt; mv.y = W.ground(n.x, n.z, 1); mv.vx = n.vx; mv.vz = n.vz;
    W.collide(mv, 0.3, 1.7, 0.42);
    n.x = mv.x; n.z = mv.z;
  }

  function step(dt, t) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const q = pending[i]; if (t < q.at) continue;
      pending.splice(i, 1);
      const a = q.by; if (q.npc ? a.state === 'down' : (a.down || !players.has(a.id))) continue;
      const tg = target(a, q.npc); if (!tg) continue;
      hit(tg.e, tg.npc, a, q.npc, q.npc ? 6 + rand() * 4 : 12 + rand() * 5, t);
    }
    for (const p of players.values()) {
      if (p.down && t >= p.down) { p.down = 0; p.hp = 50; }
      if (!p.down && p.hp < 100 && t - (p.lastHit || 0) > 6) p.hp = Math.min(100, p.hp + 4 * dt);
    }
  }

  return { punch, step, steer, knock, hit };
}

module.exports = { Combat };
