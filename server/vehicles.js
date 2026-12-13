// City — cars on the server: traffic, parked cars that come alive when someone gets in, cars players drive or leave
// lying around, crashes between them, and people in the way.
const CITY = require('../shared/city.js');
const CAR = require('../core/shared/vehicle.js');

function Vehicles(ctx) {
  const { city, W, players, life, traffic, combat, ev, rand } = ctx;
  const all = new Map();          // id -> vehicle (traffic, loose and driven alike)
  const taken = new Set();        // parked cars that have been driven off
  let nid = 200000;

  function make(o, t, c, npcLook) {
    const v = { id: nid++, t, T: CITY.CAR_TYPES[t], c, s: CAR.fresh(o.x, o.z, o.yaw), seats: [null, null, null, null], npc: npcLook || null, idle: 0 };
    all.set(v.id, v);
    return v;
  }
  function addTraffic(avoid) {
    return traffic.spawn(o => make(o, Math.floor(rand() * 4), Math.floor(rand() * CITY.CAR_COLORS.length), CITY.randomLook(rand)), avoid);
  }
  function remove(v) {
    all.delete(v.id); traffic.remove(v);
    for (const pid of v.seats) if (pid) { const p = players.get(pid); if (p) exitTo(p, v, true); }
  }

  // the parked car someone is reaching for becomes a real one
  function wake(i) {
    const pc = city.cars[i];
    taken.add(i); city.boxes[pc.box].off = true;
    ev({ t: 'pk', i }, null);
    return make({ x: pc.x, z: pc.z, yaw: pc.yaw }, pc.t, pc.c, null);
  }

  // pull the driver out of a traffic car; they are shaken, sometimes angry
  function evict(v, by, t) {
    traffic.remove(v); v.ai = false;
    if (!v.npc) return;
    const sin = Math.sin(v.s.yaw), cos = Math.cos(v.s.yaw), off = v.T.w / 2 + 0.8;
    const n = life.addStranger(v.npc, v.s.x + cos * off, v.s.z - sin * off);
    v.npc = null;
    if (by && rand() < 0.35) { n.state = 'fight'; n.foe = by; n.foeN = false; n.fightUntil = t + 10; n.brave = true; }
    else if (by) { n.state = 'flee'; n.foe = by; n.foeN = false; n.fleeUntil = t + 10; }
  }

  // F on foot: the closest car within reach of a door
  function use(p, t) {
    if (p.veh) return leave(p);
    if (p.down) return;
    let best = null, bd = 9, parked = -1;
    for (const v of all.values()) {
      const r = CAR.inside(v.s, v.T, p.s.x, p.s.z, 1.4); if (!r) continue;
      const d = Math.hypot(v.s.x - p.s.x, v.s.z - p.s.z); if (d < bd) { bd = d; best = v; parked = -1; }
    }
    city.cars.forEach((pc, i) => {
      if (taken.has(i)) return;
      const dd = Math.hypot(pc.x - p.s.x, pc.z - p.s.z); if (dd > 5) return;
      if (!CAR.inside({ x: pc.x, z: pc.z, yaw: pc.yaw }, CITY.CAR_TYPES[pc.t], p.s.x, p.s.z, 1.4)) return;
      if (dd < bd) { bd = dd; best = null; parked = i; }
    });
    let v = best;
    if (parked >= 0) v = wake(parked);
    if (!v) return;
    let seat = -1;
    if (traffic.cars.has(v)) { evict(v, p, t); seat = 0; }
    else if (!v.seats[0]) seat = 0;
    else seat = v.seats.indexOf(null);
    if (seat < 0) return;
    v.seats[seat] = p.id; p.veh = v.id; p.seat = seat; p.q.length = 0; p.combatUntil = 0;
    v.idle = 0;
    ctx.send(p, { t: 'veh', id: v.id, seat });
  }

  function leave(p) {
    const v = all.get(p.veh); if (!v) { p.veh = 0; return; }
    if (Math.hypot(v.s.vx, v.s.vz) > 7 && p.seat === 0) return; // too fast to get out
    exitTo(p, v, false);
  }
  function exitTo(p, v, forced) {
    const sin = Math.sin(v.s.yaw), cos = Math.cos(v.s.yaw), off = v.T.w / 2 + 0.55;
    // left door for the driver and the seat behind, right door for the others; try the other side if blocked
    const sides = p.seat === 0 || p.seat === 2 ? [1, -1] : [-1, 1];
    const fwd = p.seat >= 2 ? -0.9 : 0.3;
    let spot = null;
    for (const sd of sides) {
      const x = v.s.x + cos * off * sd + sin * fwd, z = v.s.z - sin * off * sd + cos * fwd;
      const s = { x, y: 0, z, vx: 0, vy: 0, vz: 0, g: 1, yaw: v.s.yaw }, x0 = x, z0 = z;
      s.y = W.ground(x, z, 1);
      W.collide(s, 0.32, 1.7, 0.42);
      if (Math.hypot(s.x - x0, s.z - z0) < 0.25) { spot = s; break; }
      if (!spot) spot = s;
    }
    v.seats[p.seat] = null;
    p.veh = 0; p.seat = 0;
    Object.assign(p.s, { x: spot.x, y: spot.y, z: spot.z, vx: 0, vy: 0, vz: 0, g: 1, yaw: v.s.yaw });
    p.q.length = 0;
    if (!forced) ctx.send(p, { t: 'veh', id: 0, seat: 0, at: [p.s.x, p.s.y, p.s.z, p.s.yaw] });
    else ctx.send(p, { t: 'veh', id: 0, seat: 0, at: [p.s.x, p.s.y, p.s.z, p.s.yaw] });
  }

  // players' driving input arrives through their input queue; this moves everything that is not traffic
  function drive(v, inp, dt) { CAR.step(v.s, inp, dt, W, v.T); v.idle = 0; }

  function step(dt, t) {
    // loose cars roll to a stop with the handbrake on
    for (const v of all.values()) {
      if (traffic.cars.has(v)) continue;
      if (!v.seats[0]) {
        if (Math.abs(v.s.vx) + Math.abs(v.s.vz) + Math.abs(v.s.w) > 0.02) CAR.step(v.s, { th: 0, st: 0, hb: 1 }, dt, W, v.T);
        v.idle += dt;
      }
      // passengers ride along
      for (const pid of v.seats) if (pid) { const p = players.get(pid); if (p) { p.s.x = v.s.x; p.s.z = v.s.z; p.s.y = v.s.y; p.s.yaw = v.s.yaw; p.s.vx = v.s.vx; p.s.vz = v.s.vz; } }
    }
    // crashes: anything not on rails against everything
    const list = [...all.values()];
    for (const a of list) {
      if (traffic.cars.has(a)) continue;
      for (const b of list) {
        if (b === a || (b.id < a.id && !traffic.cars.has(b))) continue;
        if (Math.abs(a.s.x - b.s.x) > 7 || Math.abs(a.s.z - b.s.z) > 7) continue;
        const inTraffic = traffic.cars.has(b);
        const imp = CAR.collideCars(a.s, a.T, b.s, inTraffic ? Object.assign({}, b.T, { mass: b.T.mass * 3 }) : b.T);
        if (!imp) continue;
        if (imp > 2) ev({ t: 'crash', x: a.s.x, z: a.s.z, k: Math.min(1, imp / 15) }, a.s.x, a.s.z);
        if (inTraffic) {
          if (imp > 3) { const by = a.seats[0] ? players.get(a.seats[0]) : null; evict(b, by, t); }
          else traffic.place(b); // a nudge: traffic holds its line
        }
      }
    }
    // people in the way: pushed aside at a crawl, knocked flying above it
    const hitPerson = (v, x, z, apply) => {
      const r = CAR.inside(v.s, v.T, x, z, 0.35); if (!r) return;
      const sp = Math.hypot(v.s.vx, v.s.vz);
      if (sp > 3.5 && !traffic.cars.has(v)) { const dx = v.s.vx / sp, dz = v.s.vz / sp; apply('knock', dx, dz, sp); v.s.vx *= 0.9; v.s.vz *= 0.9; return; } // traffic only ever nudges
      // nudge out the nearest side
      const sin = Math.sin(v.s.yaw), cos = Math.cos(v.s.yaw), side = r.rt >= 0 ? 1 : -1, need = v.T.w / 2 + 0.36 - Math.abs(r.rt);
      if (Math.abs(r.fwd) > v.T.l / 2) { const f = r.fwd > 0 ? 1 : -1, nf = v.T.l / 2 + 0.36 - Math.abs(r.fwd); apply('push', sin * f * nf, cos * f * nf); }
      else apply('push', -cos * side * need, sin * side * need);
    };
    for (const v of all.values()) {
      const moving = Math.abs(v.s.vx) + Math.abs(v.s.vz) > 0.3;
      if (!moving && traffic.cars.has(v)) continue;
      life.around(v.s.x, v.s.z, v.T.l / 2 + 1, n => {
        if (n.state === 'in' || n.state === 'down') return;
        hitPerson(v, n.x, n.z, (k, a, b, sp) => { if (k === 'knock') combat.knock(n, true, a, b, sp, t); else { n.x += a; n.z += b; } });
      });
      for (const p of players.values()) {
        if (p.veh || p.down) continue;
        if (Math.abs(p.s.x - v.s.x) > 5 || Math.abs(p.s.z - v.s.z) > 5) continue;
        hitPerson(v, p.s.x, p.s.z, (k, a, b, sp) => { if (k === 'knock') { p.hp -= sp * 5; p.lastHit = t; combat.knock(p, false, a, b, sp, t); } else { p.s.x += a; p.s.z += b; } });
      }
    }
    // tidy up: cars nobody has touched for a while, far from everyone, go away; traffic is topped up out of sight
    for (const v of [...all.values()]) {
      if (traffic.cars.has(v) || v.seats.some(Boolean) || v.idle < 180) continue;
      let seen = false; for (const p of players.values()) if (Math.hypot(p.s.x - v.s.x, p.s.z - v.s.z) < 160) { seen = true; break; }
      if (!seen) remove(v);
    }
  }

  return { all, taken, make, addTraffic, use, leave, drive, step, remove };
}

module.exports = { Vehicles };
