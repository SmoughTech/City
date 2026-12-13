// City — citizens. Everyone has a home, most have a job with shift hours, and between those they run errands, sit in the
// park or wander. They walk the pavements, cross at the zebra crossings when the lights let them, and go in and out of
// buildings. Indoors they are just a timer; outdoors they move and can be met, bumped and fought.
const CITY = require('../shared/city.js');

const FIRST = ['Maria', 'James', 'Ana', 'Luis', 'Grace', 'Omar', 'Lena', 'Sam', 'Priya', 'Tom', 'Rosa', 'Kenji', 'Zoe', 'Mike', 'Aisha', 'Dan', 'Mei', 'Leo', 'Nora', 'Ivan', 'Chloe', 'Raj', 'Ella', 'Marco', 'Fatima', 'Ben', 'Sofia', 'Jamal', 'Hana', 'Paul', 'Ines', 'Theo', 'Yara', 'Max', 'Lucy', 'Kofi', 'Eva', 'Hugo', 'Nina', 'Carlos'];
const LAST = ['Lopez', 'Kim', 'Smith', 'Patel', 'Novak', 'Rossi', 'Okafor', 'Chen', 'Silva', 'Brown', 'Cohen', 'Garcia', 'Nguyen', 'Murphy', 'Ivanova', 'Sato', 'Haddad', 'Jensen', 'Moreau', 'Walker'];
const SPEED = { walk: [1.15, 1.6], run: 4.6 };

function Life(ctx) {
  const { city, W, clock, rand } = ctx;
  const NB = CITY.NB, H = CITY.HALF;
  const blocks = city.blocks;
  const bAt = (bx, bz) => bx >= 0 && bz >= 0 && bx < NB && bz < NB ? blocks[bz * NB + bx] : null;
  const npcs = [];          // everyone, indoors or out
  const out = new Set();    // the ones outdoors (moving, standing, fighting)
  let nid = 100000;

  /* ---------- the pavement graph: four corners per block, loops round blocks and zebra crossings between them ---------- */
  const N = NB * NB * 4, Q = 2.5, INF = 1e9;
  const D = Array.from({ length: N }, () => new Float64Array(N).fill(INF)), NX = Array.from({ length: N }, () => new Int16Array(N).fill(-1));
  const cross = new Map(); // "a,b" -> axis of the traffic crossed
  const node = (b, k) => (b.bz * NB + b.bx) * 4 + k;
  const link = (a, b, d, axis) => { D[a][b] = D[b][a] = d; NX[a][b] = b; NX[b][a] = a; if (axis) { cross.set(a + ',' + b, axis); cross.set(b + ',' + a, axis); } };
  for (const b of blocks) {
    for (let k = 0; k < 4; k++) link(node(b, k), node(b, (k + 1) % 4), CITY.BLOCK - 2 * Q);
    const e = bAt(b.bx + 1, b.bz), s = bAt(b.bx, b.bz + 1);
    if (e) { link(node(b, 1), node(e, 0), CITY.ROAD + 2 * Q, 'z'); link(node(b, 2), node(e, 3), CITY.ROAD + 2 * Q, 'z'); }
    if (s) { link(node(b, 3), node(s, 0), CITY.ROAD + 2 * Q, 'x'); link(node(b, 2), node(s, 1), CITY.ROAD + 2 * Q, 'x'); }
  }
  for (let i = 0; i < N; i++) { D[i][i] = 0; NX[i][i] = i; }
  for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) { const dik = D[i][k]; if (dik >= INF) continue; for (let j = 0; j < N; j++) { const v = dik + D[k][j]; if (v < D[i][j]) { D[i][j] = v; NX[i][j] = NX[i][k]; } } }

  // which block a point belongs to (nearest), and where it sits on that block's loop
  function blockOf(x, z) {
    const u = (x + H - CITY.ROAD / 2) / CITY.PITCH, v = (z + H - CITY.ROAD / 2) / CITY.PITCH;
    return bAt(Math.max(0, Math.min(NB - 1, Math.floor(u))), Math.max(0, Math.min(NB - 1, Math.floor(v))));
  }
  function onLoop(b, x, z, q) {
    // nearest side of the loop at inset q: 0 north (corner 0 to 1), 1 east, 2 south, 3 west
    const x0 = b.x0 + q, x1 = b.x1 - q, z0 = b.z0 + q, z1 = b.z1 - q;
    const cx = Math.max(x0, Math.min(x1, x)), cz = Math.max(z0, Math.min(z1, z));
    const d = [Math.abs(z - z0), Math.abs(x - x1), Math.abs(z - z1), Math.abs(x - x0)];
    let side = 0; for (let i = 1; i < 4; i++) if (d[i] < d[side]) side = i;
    const p = side === 0 ? [cx, z0] : side === 1 ? [x1, cz] : side === 2 ? [cx, z1] : [x0, cz];
    return { side, p };
  }

  // a list of waypoints from (x, z) to (tx, tz), along pavements and over crossings
  function route(n, x, z, tx, tz) {
    const q = n.q, A = blockOf(x, z), B = blockOf(tx, tz);
    const a = onLoop(A, x, z, q), b = onLoop(B, tx, tz, q);
    const pts = [{ x: a.p[0], z: a.p[1] }];
    const dist = (p, c) => Math.hypot(p[0] - c[0], p[1] - c[1]);
    const cornerP = (blk, k) => CITY.corner(blk, k, q);
    if (A === B && a.side === b.side) { pts.push({ x: b.p[0], z: b.p[1] }); }
    else {
      let best = INF, bs = 0, be = 0;
      for (const ka of [a.side, (a.side + 1) % 4]) for (const kb of [b.side, (b.side + 1) % 4]) {
        const na = node(A, ka), nb = node(B, kb);
        const c = dist(a.p, cornerP(A, ka)) + D[na][nb] + dist(b.p, cornerP(B, kb));
        if (c < best) { best = c; bs = na; be = nb; }
      }
      let cur = bs;
      const put = id => { const blk = blocks[Math.floor(id / 4)], [px, pz] = cornerP(blk, id % 4); pts.push({ x: px, z: pz, id }); };
      put(cur);
      let guard = 0;
      while (cur !== be && guard++ < 200) {
        const nx = NX[cur][be]; if (nx < 0) break;
        const ax = cross.get(cur + ',' + nx);
        put(nx); if (ax) pts[pts.length - 1].cross = ax;
        cur = nx;
      }
      pts.push({ x: b.p[0], z: b.p[1] });
    }
    pts.push({ x: tx, z: tz });
    return pts;
  }

  /* ---------- the people ---------- */
  const homes = [], works = [], shops = [], parks = blocks.filter(b => b.kind === 'park');
  for (const b of city.buildings) {
    for (let i = 0; i < b.homes; i++) homes.push(b);
    if (b.jobs) works.push(b);
    if (b.work && b.work !== 'office') shops.push(b);
  }
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  const slots = shuffle(works.flatMap(b => Array(b.jobs).fill(b)));
  const POP = ctx.population || 1300;
  const homeList = shuffle(homes.slice());
  for (let i = 0; i < POP; i++) {
    const home = homeList[i % homeList.length], work = i < slots.length && rand() < 0.85 ? slots[i] : null;
    const look = CITY.randomLook(rand);
    const name = FIRST[Math.floor(rand() * FIRST.length)] + ' ' + LAST[Math.floor(rand() * LAST.length)];
    let job = '', shift = null;
    if (work) {
      if (work.work === 'office') { job = CITY.OFFICE_JOBS[Math.floor(rand() * CITY.OFFICE_JOBS.length)]; shift = rand() < 0.8 ? [9, 17] : [8, 16]; }
      else if (work.work === 'diner') { job = rand() < 0.5 ? 'cook' : 'waiter'; shift = rand() < 0.5 ? [6, 14] : [14, 22]; }
      else { job = CITY.JOBS[work.work] || 'shop assistant'; shift = rand() < 0.6 ? [8, 16] : [12, 20]; }
      if (work.kind === 'walkup' && rand() < 0.5) job = 'shopkeeper';
    } else job = rand() < 0.5 ? 'retired' : rand() < 0.5 ? 'student' : 'between jobs';
    npcs.push({
      id: nid++, name, look, job, home, work, shift,
      wake: 6 + rand() * 2.5, bed: 21.5 + rand() * 3, q: 2.1 + rand() * 0.9, pace: SPEED.walk[0] + rand() * (SPEED.walk[1] - SPEED.walk[0]),
      jay: rand() < 0.06, hp: 40, x: home.door[0], z: home.door[1], yaw: 0, vx: 0, vz: 0, state: 'in', inside: home, until: 0, doing: 'home', lunch: -1
    });
  }

  const hour = () => clock.hour();
  const inShift = (n, h) => n.shift && (n.shift[0] < n.shift[1] ? h >= n.shift[0] && h < n.shift[1] : h >= n.shift[0] || h < n.shift[1]);
  const until = (h, add) => h + add; // hours on the running clock (not wrapped)
  const near = (list, b, maxD) => { const c = list.filter(o => o !== b && Math.hypot(o.door[0] - b.door[0], o.door[1] - b.door[1]) < maxD); return c.length ? c[Math.floor(rand() * c.length)] : list[Math.floor(rand() * list.length)]; };
  const parkSpot = p => { const cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2, alongX = rand() < 0.5, t = (rand() * 2 - 1) * 28; return alongX ? [cx + t, cz + (rand() - 0.5) * 2] : [cx + (rand() - 0.5) * 2, cz + t]; };

  // what to do next, given the time
  function plan(n) {
    const h = hour(), hd = h % 24;
    const go = (b, doing, stay) => ({ kind: 'in', b, doing, to: b.door, stay });
    if (inShift(n, hd)) {
      const mid = (n.shift[0] + n.shift[1]) / 2, day = Math.floor(h / 24);
      if (n.lunch !== day && hd > mid - 0.5 && hd < mid + 0.5 && rand() < 0.45 && n.inside === n.work) {
        n.lunch = day;
        if (rand() < 0.5) { const p = parks[Math.floor(rand() * parks.length)]; return { kind: 'idle', to: parkSpot(p), doing: 'lunch in the park', stay: 0.4 + rand() * 0.3 }; }
        return go(near(shops, n.work, 200), 'lunch', 0.4 + rand() * 0.3);
      }
      const left = (n.shift[1] - hd + 24) % 24;
      return go(n.work, 'work', Math.max(0.2, left));
    }
    if (hd >= n.bed || hd < n.wake) { const left = ((n.wake - hd) + 24) % 24; return go(n.home, 'home', Math.max(0.3, left)); }
    const r = rand();
    if (r < 0.32) return go(near(shops, n.home, 170), 'shopping', 0.25 + rand() * 0.6);
    if (r < 0.58) { const p = parks[Math.floor(rand() * parks.length)]; return { kind: 'idle', to: parkSpot(p), doing: 'in the park', stay: 0.4 + rand() * 1.1 }; }
    if (r < 0.75) { const b = blocks[Math.floor(rand() * blocks.length)], c = CITY.corner(b, Math.floor(rand() * 4), n.q); return { kind: 'walk', to: c, doing: 'out for a walk' }; }
    return go(n.home, 'home', 0.6 + rand() * 2);
  }

  function start(n, p) {
    n.plan = p; n.doing = p.doing;
    // a few steps (shuffling up a queue): just walk there
    if (p.kind === 'visit' && Math.hypot(p.to[0] - n.x, p.to[1] - n.z) < 12) n.path = [{ x: p.to[0], z: p.to[1] }];
    else n.path = route(n, n.x, n.z, p.to[0], p.to[1]);
    n.wp = 0;
    n.state = 'walk'; out.add(n);
  }
  function goOut(n) {
    const b = n.inside; n.inside = null;
    n.x = b.door[0]; n.z = b.door[1];
    start(n, plan(n));
  }
  function arrive(n) {
    const p = n.plan, h = hour();
    if (p.kind === 'visit') { n.vx = n.vz = 0; n.state = 'busy'; if (p.arrive) p.arrive(n); return; }
    if (p.kind === 'in') { n.state = 'in'; n.inside = p.b; n.until = until(h, p.stay * (0.8 + rand() * 0.4)); n.doing = p.doing; out.delete(n); n.vx = n.vz = 0; return; }
    if (p.kind === 'idle') { n.state = 'idle'; n.until = until(h, p.stay); n.vx = n.vz = 0; n.yaw = rand() * 6.28; n.phone = rand() < 0.45; return; }
    start(n, plan(n));
  }

  // place everyone for the hour the world starts at; some are already out and about so the streets are busy at once
  function populate() {
    const h = hour(), hd = h % 24;
    const busy = hd < 6 ? 0.05 : hd < 7 ? 0.15 : hd < 9.5 ? 0.42 : hd < 12 ? 0.3 : hd < 14 ? 0.4 : hd < 17 ? 0.3 : hd < 19.5 ? 0.42 : hd < 22 ? 0.25 : 0.1;
    for (const n of npcs) {
      const p = plan(n);
      if (rand() < busy) {
        // somewhere along the way there, from home
        n.x = n.home.door[0]; n.z = n.home.door[1]; n.inside = null; start(n, p);
        const k = Math.floor(rand() * (n.path.length - 1));
        const a = n.path[k], b = n.path[k + 1], t = rand();
        if (!a.cross && !b.cross) { n.x = a.x + (b.x - a.x) * t; n.z = a.z + (b.z - a.z) * t; n.wp = k + 1; }
        else { n.x = a.x; n.z = a.z; n.wp = k + 1; }
      } else if (p.kind === 'in') { n.state = 'in'; n.inside = p.b; n.until = until(h, p.stay * rand()); n.doing = p.doing; }
      else { n.state = 'in'; n.inside = n.home; n.until = until(h, rand() * 0.5); }
    }
  }

  /* ---------- moving ---------- */
  const grid = new Map(), CELL = 16;
  function rebuild() {
    grid.clear();
    for (const n of out) { const k = Math.floor(n.x / CELL) * 4096 + Math.floor(n.z / CELL); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(n); }
  }
  function around(x, z, r, f) {
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++) for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++) {
      const a = grid.get(gx * 4096 + gz); if (a) for (const n of a) f(n);
    }
  }
  // may this walker step onto the crossing now? only on the other road's green, with time to get over
  function mayCross(n, axis, t) {
    if (n.jay && rand() < 0.02) return true;
    const L = CITY.LIGHTS, half = L.green + L.yellow + L.red, cyc = CITY.LIGHT_CYCLE;
    let u = ((t % cyc) + cyc) % cyc; if (axis === 'z') u = (u + half) % cyc;
    return u >= L.green + L.yellow && u <= cyc - 12; // that traffic is red for at least 12 more seconds
  }

  const S = { npcs, out, around, route, plan, start };

  // dt seconds; t = server time for the lights
  S.step = function (dt, t) {
    const h = hour();
    for (const n of npcs) if (n.state === 'in' && h >= n.until) goOut(n);
    for (const n of out) {
      if (n.state === 'down') { n.vx *= 0.8; n.vz *= 0.8; n.x += n.vx * dt; n.z += n.vz * dt; if (t >= n.downUntil) { n.state = 'flee'; n.fleeUntil = t + 8; n.hp = 40; } continue; }
      if (n.state === 'idle') { if (h >= n.until) { n.phone = false; start(n, plan(n)); } continue; }
      if (n.state === 'busy') { n.vx = n.vz = 0; continue; }  // talking, buying: another part of the game is looking after them
      if (n.state === 'flee' || n.state === 'fight') { if (ctx.react) ctx.react(n, dt, t); continue; }
      if (n.state === 'wait') {
        const w = n.path[n.wp];
        if (mayCross(n, w.cross, t)) { n.state = 'walk'; n.phone = false; } else { n.vx = n.vz = 0; continue; }
      }
      const w = n.path[n.wp];
      if (!w) { arrive(n); continue; }
      if (w.cross && n.state === 'walk' && !n.crossing) {
        if (!mayCross(n, w.cross, t)) { n.state = 'wait'; n.vx = n.vz = 0; n.phone = rand() < 0.3; const d0 = n.path[n.wp]; n.yaw = Math.atan2(d0.x - n.x, d0.z - n.z); continue; }
        n.crossing = true;
      }
      let dx = w.x - n.x, dz = w.z - n.z; const d = Math.hypot(dx, dz);
      const sp = n.crossing ? Math.max(n.pace, 1.6) : n.pace;
      if (d < sp * dt + 0.05) { n.x = w.x; n.z = w.z; n.wp++; n.crossing = false; if (n.wp >= n.path.length) { arrive(n); } continue; }
      dx /= d; dz /= d;
      n.vx = dx * sp; n.vz = dz * sp;
      n.x += n.vx * dt; n.z += n.vz * dt;
      n.yaw = Math.atan2(dx, dz);
    }
    // keep a little personal space
    rebuild();
    for (const n of out) {
      if (n.state === 'down') continue;
      around(n.x, n.z, 0.7, o => {
        if (o === n || o.id < n.id) return;
        const dx = o.x - n.x, dz = o.z - n.z, d = Math.hypot(dx, dz);
        if (d > 0.55 || d < 1e-4) return;
        const p = (0.55 - d) / 2 / d; n.x -= dx * p; n.z -= dz * p; o.x += dx * p; o.z += dz * p;
      });
    }
  };

  // re-route someone from wherever they are now (after fleeing, being knocked over, getting out of a car)
  S.resume = function (n) { n.crossing = false; n.phone = false; start(n, plan(n)); };
  // send someone somewhere off their schedule (to a hot dog cart, say); arrive(n) is called when they get there
  S.divert = function (n, x, z, doing, onArrive) { n.crossing = false; n.phone = false; start(n, { kind: 'visit', to: [x, z], doing, arrive: onArrive }); };
  // hold someone where they are (talking to a player); they carry on with resume()
  S.hold = function (n) { n.state = 'busy'; n.vx = n.vz = 0; n.phone = false; out.add(n); };
  // a passer-by without a home in the simulation, e.g. a driver pulled out of a car; walks off and goes home somewhere
  S.addStranger = function (look, x, z, name) {
    const home = homes[Math.floor(rand() * homes.length)];
    const n = { id: nid++, name: name || FIRST[Math.floor(rand() * FIRST.length)] + ' ' + LAST[Math.floor(rand() * LAST.length)], look, job: 'driver', home, work: null, shift: null, wake: 7, bed: 23, q: 2.1 + rand() * 0.9, pace: 1.4, jay: false, hp: 40, x, z, yaw: 0, vx: 0, vz: 0, state: 'walk', inside: null, until: 0, doing: 'shaken up', lunch: -1 };
    npcs.push(n); start(n, { kind: 'in', b: home, doing: 'heading home', to: home.door, stay: 1 + rand() * 3 });
    return n;
  };
  S.populate = populate;
  S.mayCross = mayCross;
  return S;
}

module.exports = { Life };
