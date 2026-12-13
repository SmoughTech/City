// City — cars on the Sunder server: traffic, parked cars that come alive when someone gets in, cars players drive or
// leave lying around, crashes between them, people in the way, and cars that go into the water.
// (From City 0.7's vehicles, now driving Sunder characters: a player in a car has c.car = car id and c.seat.)
const CITY = require('../shared/city.js');
const CAR = require('../shared/vehicle.js');
const { Traffic } = require('./traffic.js');

function Cars(ctx) {
  const { S, C, W, ev, rand, charsNear, hurt, spawnCitizen, msg } = ctx;
  const CW = CITY.world(C);
  // the car's world: the city's boxes, and the ground (kerbs, bridges) from the shared ground height
  const world = { near: CW.near, ground: (x, z, maxY) => { const g = S.terrainH(x, z); return g < -0.2 ? 0 : Math.min(g, maxY == null ? 9 : maxY + 0.15); } };
  const all = new Map(), taken = new Set();
  let nid = 1;
  const traffic = Traffic({ rand });

  function make(o, t, c, npc) {
    const v = { id: nid++, t, T: CITY.CAR_TYPES[t], c, s: CAR.fresh(o.x, o.z, o.yaw), seats: [0, 0, 0, 0], npc: npc || null, idle: 0, wet: 0, inp: { th: 0, st: 0, hb: 0 } };
    all.set(v.id, v); v.fresh = true; return v;
  }
  const npcLook = () => ({ skin: Math.floor(rand() * 6), shirt: CITY.CAR_COLORS[Math.floor(rand() * CITY.CAR_COLORS.length)], hair: Math.floor(rand() * 5) });
  function addTraffic(avoid) { return traffic.spawn(o => make(o, Math.floor(rand() * 4), Math.floor(rand() * CITY.CAR_COLORS.length), npcLook()), avoid); }
  function remove(v) {
    all.delete(v.id); traffic.remove(v); gone.push(v.id);
    for (const id of v.seats) if (id) { const c = W.chars.get(id); if (c) exitTo(c, v, true); }
  }
  const gone = [];
  // the parked car someone reaches for becomes a real one; its box stops blocking
  function wake(i) {
    const pc = C.cars[i]; taken.add(i); C.boxes[pc.box].off = true; ctx.boxOff(pc.box);
    ev({ k: 'pk', i });
    return make({ x: pc.x, z: pc.z, yaw: pc.yaw }, pc.t, pc.c, null);
  }
  // the driver of a traffic car gets out (pulled out, or after a crash): shaken, sometimes angry
  function evict(v, by) {
    traffic.remove(v); v.ai = false;
    if (!v.npc) return;
    const sin = Math.sin(v.s.yaw), cos = Math.cos(v.s.yaw), off = v.T.w / 2 + 0.8;
    const n = spawnCitizen(v.s.x + cos * off, v.s.z - sin * off);
    v.npc = null; v.dirty = true;
    if (n && by && n.ai && n.ai.fear) n.ai.fear(by.x, by.z);
  }
  // F on foot: the closest car within reach of a door. Returns true if F was about a car.
  function use(c) {
    if (c.car) { leave(c); return true; }
    if (c.state !== 'active' || c.swim || c.mount) return false;
    let best = null, bd = 9, parked = -1;
    for (const v of all.values()) { if (!CAR.inside(v.s, v.T, c.x, c.z, 1.4)) continue; const d = Math.hypot(v.s.x - c.x, v.s.z - c.z); if (d < bd) { bd = d; best = v; parked = -1; } }
    C.cars.forEach((pc, i) => {
      if (taken.has(i)) return; const dd = Math.hypot(pc.x - c.x, pc.z - c.z); if (dd > 5) return;
      if (!CAR.inside({ x: pc.x, z: pc.z, yaw: pc.yaw }, CITY.CAR_TYPES[pc.t], c.x, c.z, 1.4)) return;
      if (dd < bd) { bd = dd; best = null; parked = i; }
    });
    let v = best; if (parked >= 0) v = wake(parked); if (!v) return false;
    if (v.wet) { msg(c, 'It is full of water. It will not start.'); return true; }
    let seat = -1;
    if (traffic.cars.has(v)) { evict(v, c); seat = 0; }
    else if (!v.seats[0]) seat = 0; else seat = v.seats.indexOf(0);
    if (seat < 0) { msg(c, 'There is no room in that car.'); return true; }
    v.seats[seat] = c.id; c.car = v.id; c.seat = seat; c.vx = c.vz = 0; c.dx = c.dz = 0; c.c.st = 'idle'; c.crouch = false; c.roll = null; v.idle = 0; v.dirty = true;
    ev({ k: 'car', id: c.id, v: v.id, seat });
    if (c.client && !c.carTold) { c.carTold = true; msg(c, seat === 0 ? 'Driving: W accelerate, S brake and reverse, A and D steer, Space handbrake, E horn, F to get out.' : 'Riding along. F to get out.'); }
    return true;
  }
  function leave(c) {
    const v = all.get(c.car); if (!v) { c.car = 0; return; }
    if (Math.hypot(v.s.vx, v.s.vz) > 7 && c.seat === 0) { msg(c, 'Too fast to get out.'); return; }
    exitTo(c, v, false);
  }
  function exitTo(c, v, forced) {
    const sin = Math.sin(v.s.yaw), cos = Math.cos(v.s.yaw), off = v.T.w / 2 + 0.55;
    // the driver and the seat behind get out on the left, the others on the right; the other side if that is blocked
    const sides = c.seat === 0 || c.seat === 2 ? [1, -1] : [-1, 1], fwd = c.seat >= 2 ? -0.9 : 0.3;
    let spot = null;
    for (const sd of sides) {
      const x = v.s.x + cos * off * sd + sin * fwd, z = v.s.z - sin * off * sd + cos * fwd;
      let free = S.waterDepth(x, z) < 0.3; CW.near(x, z, 0.5, b => { if (!b.off && x > b.x0 - 0.3 && x < b.x1 + 0.3 && z > b.z0 - 0.3 && z < b.z1 + 0.3 && b.y1 > 0.5) free = false; });
      if (free) { spot = { x, z }; break; } if (!spot) spot = { x, z };
    }
    v.seats[c.seat] = 0; c.car = 0; c.seat = 0; v.dirty = true;
    c.x = spot.x; c.z = spot.z; c.y = c.gy = Math.max(S.terrainH(c.x, c.z), S.WL - 1.2); c.vx = c.vz = c.vy = 0; c.yaw = c.faceYaw = v.s.yaw;
    ev({ k: 'car', id: c.id, v: 0, x: +c.x.toFixed(2), z: +c.z.toFixed(2) }); ev({ k: 'tp', id: c.id });
  }
  // the driver's keys: kept on the car until the next input arrives
  function input(c, th, st, hb) { const v = all.get(c.car); if (!v || c.seat !== 0) return; v.inp.th = th; v.inp.st = st; v.inp.hb = hb; }

  const people = (x, z, r) => charsNear(x, z, r).filter(p => !p.car && p.state === 'active' && (p.kind === 'player' || p.kind === 'civ'));
  let topT = 0;
  function step(dt, t) {
    // traffic: topped up out of sight of players, stepped along its lanes
    topT -= dt;
    if (topT <= 0) {
      topT = 1; const players = [...W.chars.values()].filter(p => p.kind === 'player' && p.client);
      const want = Math.min(70, 20 + players.length * 40);
      for (let k = 0; k < 6 && traffic.cars.size < want; k++) addTraffic((x, z) => players.some(p => Math.hypot(p.x - x, p.z - z) < 45));
    }
    const list = [...all.values()];
    traffic.step(dt, t, list, people);
    for (const v of all.values()) {
      if (traffic.cars.has(v)) continue;
      const driver = v.seats[0] && W.chars.get(v.seats[0]);
      if (driver && !v.wet) { CAR.step(v.s, v.inp, dt, world, v.T); v.idle = 0; }
      else { if (Math.abs(v.s.vx) + Math.abs(v.s.vz) + Math.abs(v.s.w) > 0.02) CAR.step(v.s, { th: 0, st: 0, hb: 1 }, dt, world, v.T); v.idle += dt; }
      // into the water: it floats a moment, then sinks to the bottom, and is no good after that
      const g = S.terrainH(v.s.x, v.s.z);
      if (g < -0.25) { if (!v.wet) { v.wet = 1; ev({ k: 'splash', x: +v.s.x.toFixed(2), z: +v.s.z.toFixed(2), big: 1 }); } v.s.vx *= Math.pow(0.15, dt); v.s.vz *= Math.pow(0.15, dt); v.s.w *= Math.pow(0.1, dt); v.s.y += (Math.max(g, S.WL - 2.2) - v.s.y) * Math.min(1, dt * 0.6); }
      // everyone in it goes with it
      for (const id of v.seats) if (id) {
        const c = W.chars.get(id); if (!c || c.car !== v.id) continue;
        c.x = v.s.x; c.z = v.s.z; c.yaw = c.faceYaw = v.s.yaw; c.vx = v.s.vx; c.vz = v.s.vz; c.y = c.gy = v.s.y;
        if (v.wet && v.s.y < S.WL - 0.6) exitTo(c, v, true);   // the water is coming in: everyone out
      }
    }
    // crashes: anything not on rails against everything
    for (const a of list) {
      if (traffic.cars.has(a)) continue;
      for (const b of list) {
        if (b === a || (b.id < a.id && !traffic.cars.has(b))) continue;
        if (Math.abs(a.s.x - b.s.x) > 7 || Math.abs(a.s.z - b.s.z) > 7) continue;
        const inTraffic = traffic.cars.has(b);
        const imp = CAR.collideCars(a.s, a.T, b.s, inTraffic ? Object.assign({}, b.T, { mass: b.T.mass * 3 }) : b.T);
        if (!imp) continue;
        if (imp > 2) ev({ k: 'crash', x: +a.s.x.toFixed(2), z: +a.s.z.toFixed(2), s: +Math.min(1, imp / 15).toFixed(2) });
        if (inTraffic) { if (imp > 3) { const by = a.seats[0] ? W.chars.get(a.seats[0]) : null; evict(b, by); } else traffic.place(b); }
      }
    }
    // people in the way: pushed aside at a crawl, knocked flying above it (traffic only ever nudges)
    for (const v of all.values()) {
      const sp = Math.hypot(v.s.vx, v.s.vz); if (sp < 0.3 && traffic.cars.has(v)) continue;
      for (const p of charsNear(v.s.x, v.s.z, v.T.l / 2 + 1)) {
        if (p.car || !p.alive || p.mount) continue;
        const r = CAR.inside(v.s, v.T, p.x, p.z, 0.35); if (!r) continue;
        if (sp > 3.5 && !traffic.cars.has(v)) {
          if ((p.carHitT || 0) > t - 0.6) continue; p.carHitT = t;
          const dx = v.s.vx / sp, dz = v.s.vz / sp, by = v.seats[0] ? W.chars.get(v.seats[0]) : null;
          hurt(p, by && by !== p ? by : null, { src: 'car', dmg: sp * 3.2, kind: 'blunt', dism: 0, knock: 4 + sp * 0.9, dx, dz, forceDown: true, seg: 'torso' });
          v.s.vx *= 0.88; v.s.vz *= 0.88; ev({ k: 'crash', x: +p.x.toFixed(2), z: +p.z.toFixed(2), s: +Math.min(1, sp / 25).toFixed(2), body: 1 });
          continue;
        }
        const sin = Math.sin(v.s.yaw), cos = Math.cos(v.s.yaw), side = r.rt >= 0 ? 1 : -1;
        if (Math.abs(r.fwd) > v.T.l / 2) { const f = r.fwd > 0 ? 1 : -1, nf = v.T.l / 2 + 0.36 - Math.abs(r.fwd); p.x += sin * f * nf; p.z += cos * f * nf; }
        else { const need = v.T.w / 2 + 0.36 - Math.abs(r.rt); p.x += -cos * side * need; p.z += sin * side * need; }
      }
    }
    // tidy up: cars nobody has touched for a while, far from everyone, go away
    for (const v of [...all.values()]) {
      if (traffic.cars.has(v) || v.seats.some(Boolean) || v.idle < 180) continue;
      let seen = false; for (const p of W.chars.values()) if (p.kind === 'player' && Math.hypot(p.x - v.s.x, p.z - v.s.z) < 160) { seen = true; break; }
      if (!seen) remove(v);
    }
  }
  // what one client is sent about the cars near it: full rows for new or changed ones, positions for the rest
  function rows(x, z, R, known) {
    const out = [], intro = [];
    for (const v of all.values()) {
      if (Math.abs(v.s.x - x) > R || Math.abs(v.s.z - z) > R) continue;
      const s = v.s, sp = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
      out.push([v.id, Math.round(s.x * 20), Math.round(s.z * 20), Math.round(s.yaw * 1000), Math.round(sp * 10), Math.round(s.steer * 100), v.seats[0] || (v.npc ? -1 : 0), Math.round(s.y * 100), v.inp.th < 0 && sp > 0.5 ? 1 : 0]);
      if (!known.has(v.id) || v.dirty) { known.add(v.id); intro.push([v.id, v.t, v.c, v.npc || 0, v.seats, v.wet]); }
    }
    for (const id of known) if (!all.has(id) || (() => { const v = all.get(id); return Math.abs(v.s.x - x) > R + 10 || Math.abs(v.s.z - z) > R + 10; })()) { known.delete(id); intro.push([id, -1]); }
    return [out, intro];
  }
  function clean() { for (const v of all.values()) v.dirty = false; }
  return { all, taken, traffic, use, leave, input, step, rows, clean, remove, exitTo };
}
module.exports = { Cars };
