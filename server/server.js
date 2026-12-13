// City — dedicated server. The core hub carries the connections and the tick; this file wires the game together:
// players, the clock, citizens, traffic, cars and fights, and what each player is sent.
const path = require('path');
const CITY = require('../shared/city.js');
const MOVE = require('../core/shared/move.js');
const { Hub } = require('../core/server/hub.js');
const { Store } = require('../core/server/store.js');
const { Life } = require('./life.js');
const { Traffic } = require('./traffic.js');
const { Vehicles } = require('./vehicles.js');
const { Combat } = require('./combat.js');
const { Economy } = require('./economy.js');
const { Talk } = require('./talk.js');
const VERSION = (() => { try { return require('../package.json').version; } catch (e) { return '?'; } })();

const VIEW = 140;        // how far away citizens and cars are sent to a player
const TRAFFIC = 90;      // cars on the roads

// what a citizen is up to, as a small number for the wire (the client has the words)
const DOING = { home: 1, work: 2, shopping: 3, lunch: 4, 'lunch in the park': 5, 'in the park': 6, 'out for a walk': 7, 'heading home': 8, 'shaken up': 9 };

function start(opts = {}) {
  const log = opts.log || (m => console.log(`[city] ${m}`));
  const store = Store(opts.save, log);
  const saved = store.load() || {};
  const seed = opts.seed || saved.seed || 1;
  const city = CITY.gen(seed);
  const W = CITY.world(city);
  const profiles = saved.profiles || {};
  const players = new Map();
  const clock = { h: opts.hour != null ? opts.hour : saved.clock != null ? saved.clock : CITY.CLOCK.start, hour() { return this.h; } };
  const r2 = v => Math.round(v * 100) / 100;
  const TRAF = opts.traffic != null ? opts.traffic : TRAFFIC;
  let saver = null;
  const hub = new Hub({ port: opts.port, protocol: CITY.PROTOCOL, tickRate: 30, sendEvery: 2, log, onListen: opts.onListen, onError: e => { clearInterval(saver); if (opts.onError) opts.onError(e); } });

  // events go to players near where they happen (or everyone)
  const ev = (m, x, z) => {
    const s = JSON.stringify(m);
    for (const p of players.values()) if (x == null || Math.hypot(p.s.x - x, p.s.z - z) < VIEW) hub.send(p.c, s);
  };
  const send = (p, m) => hub.send(p.c, m);

  const lifeCtx = { city, W, clock, rand: CITY.rng(seed * 31 + 7), population: opts.population };
  const life = Life(lifeCtx);
  life.populate();
  const traffic = Traffic({ rand: CITY.rng(seed * 17 + 3) });
  const combat = Combat({ players, life, W, ev, rand: CITY.rng(seed * 13 + 1) });
  lifeCtx.react = combat.steer;
  const cars = Vehicles({ city, W, players, life, traffic, combat, ev, send, rand: CITY.rng(seed * 7 + 5) });
  for (let i = 0; i < TRAF; i++) cars.addTraffic();
  const econ = Economy({ city, players, life, ev, send, clock, rand: CITY.rng(seed * 3 + 9) });
  const talk = Talk({ city, players, life, clock, ev, send, rand: CITY.rng(seed * 5 + 2), log, ai: opts.ai, memory: saved.talks || {}, now: () => hub.time });
  if (talk.cfg) log(`conversations: ${talk.cfg.provider}${talk.cfg.model ? ' (' + talk.cfg.model + ')' : ''}`); else log('conversations: built-in replies (no model set up)');
  const nearPlayers = (x, z) => { for (const p of players.values()) if (Math.hypot(p.s.x - x, p.s.z - z) < 110) return true; return false; };

  const pub = p => ({ id: p.id, name: p.name, look: p.look });

  hub.start({
    join(c, m) {
      const name = CITY.cleanName(m.name);
      if (name.length < 2) return { ok: false, reason: 'Pick a name of at least 2 letters.' };
      for (const p of players.values()) if (p.name.toLowerCase() === name.toLowerCase()) return { ok: false, reason: `${name} is already in the city.` };
      const key = name.toLowerCase(), prof = profiles[key];
      const look = CITY.cleanLook(m.look || (prof && prof.look));
      const at = prof && prof.x != null ? prof : CITY.spawn(city);
      const s = MOVE.fresh(at.x, W.ground(at.x, at.z, (at.y || 0) + 2), at.z, at.yaw || 0);
      const p = { id: c.id, c, name, key, look, s, q: [], seq: 0, last: { mx: 0, mz: 0, gait: 1, jump: 0 }, hp: 100, down: 0, veh: 0, seat: 0, combatUntil: 0, phone: false, shift: null, knownN: new Set(), knownV: new Set() };
      econ.init(p, prof);
      players.set(c.id, p);
      keep(p);
      hub.send(c, { t: 'welcome', id: c.id, seed, version: VERSION, server: process.env.SERVER_NAME || 'City', me: pub(p), at: [r2(s.x), r2(s.y), r2(s.z), r2(s.yaw)], h: clock.h, tm: hub.time, pk: [...cars.taken], cash: p.cash, bank: p.bank, tx: p.tx.slice(0, 12), ai: talk.cfg ? talk.cfg.provider : '', wage: CITY.WORK.hotdog.wage, players: [...players.values()].filter(o => o !== p).map(pub) });
      hub.broadcast({ t: 'add', p: pub(p) }, c);
      hub.broadcast({ t: 'sys', text: `${name} arrived in the city.` });
      log(`${name} joined (${players.size} online)`);
      return { ok: true };
    },
    leave(c) {
      const p = players.get(c.id); if (!p) return;
      econ.endShift(p); talk.close(p);
      if (p.veh) { const v = cars.all.get(p.veh); if (v) { v.seats[p.seat] = null; const sin = Math.sin(v.s.yaw), cos = Math.cos(v.s.yaw); p.s.x = v.s.x + cos * (v.T.w / 2 + 0.6); p.s.z = v.s.z - sin * (v.T.w / 2 + 0.6); } p.veh = 0; }
      players.delete(c.id);
      keep(p);
      hub.broadcast({ t: 'del', id: p.id });
      hub.broadcast({ t: 'sys', text: `${p.name} left.` });
      log(`${p.name} left (${players.size} online)`);
    },
    message(c, m) {
      const p = players.get(c.id); if (!p) return;
      const t = hub.time;
      if (m.t === 'in') {
        const inp = { s: m.s | 0, mx: +m.mx || 0, mz: +m.mz || 0, gait: m.gait === 0 || m.gait === 2 ? m.gait : 1, jump: m.jump ? 1 : 0, th: +m.th || 0, st: +m.st || 0, hb: m.hb ? 1 : 0, face: m.face == null ? null : +m.face };
        if (![inp.mx, inp.mz, inp.th, inp.st].every(isFinite) || (inp.face != null && !isFinite(inp.face))) return;
        p.q.push(inp); if (p.q.length > 12) p.q.splice(0, p.q.length - 12);
      } else if (m.t === 'chat') {
        const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (text) hub.broadcast({ t: 'chat', id: p.id, name: p.name, text });
      } else if (m.t === 'look') {
        p.look = CITY.cleanLook(m.look); keep(p);
        hub.broadcast({ t: 'look', id: p.id, look: p.look });
      } else if (m.t === 'use') { if (!p.shift) { talk.close(p); cars.use(p, t); } }
      else if (m.t === 'punch') { if (!p.shift) { talk.close(p); combat.punch(p, t); } }
      else if (m.t === 'talk') talk.open(p, m.id | 0, t);
      else if (m.t === 'say') talk.say(p, m.text, t);
      else if (m.t === 'bye') talk.close(p);
      else if (m.t === 'typing') talk.typing(p, t);
      else if (m.t === 'horn' && p.veh && t - (p.hornAt || 0) > 0.4) { p.hornAt = t; ev({ t: 'horn', id: p.id }, p.s.x, p.s.z); }
      else if (m.t === 'atm') econ.atm(p, m.op === 'dep' ? 'dep' : 'wd', m.amt);
      else if (m.t === 'work') { talk.close(p); econ.work(p, t); }
      else if (m.t === 'phone') p.phone = !!m.on;
    },
    tick(dt, t) {
      clock.h += dt / CITY.CLOCK.secPerHour;
      // players: each input moves them (on foot) or their car (at the wheel)
      for (const p of players.values()) {
        let v = p.veh ? cars.all.get(p.veh) : null;
        if (p.veh && !v) { p.veh = 0; v = null; }
        const n = p.q.length > 4 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          let inp = p.q.shift();
          if (inp) { p.last = inp; p.seq = inp.s; } else inp = Object.assign({}, p.last, { jump: 0 });
          if (v) { if (p.seat === 0) cars.drive(v, p.down ? {} : inp, dt); continue; }
          const fight = t < p.combatUntil;
          const mi = p.down || p.shift ? { mx: 0, mz: 0, gait: 1 } : { mx: inp.mx, mz: inp.mz, gait: fight ? Math.min(1, inp.gait) : inp.gait, jump: inp.jump, face: fight ? inp.face : null };
          MOVE.step(p.s, mi, dt, W);
        }
      }
      cars.step(dt, t);
      const people = [];
      for (const n of life.out) if (n.state !== 'down') people.push(n);
      for (const p of players.values()) if (!p.veh) people.push({ x: p.s.x, z: p.s.z, vx: p.s.vx, vz: p.s.vz });
      traffic.step(dt, t, [...cars.all.values()], people);
      if ((hub.tickNo & 1) === 0) life.step(dt * 2, t);
      combat.step(dt, t);
      econ.step(dt, t);
      talk.step(t);
      // keep the roads full, topping up where nobody is looking
      if (TRAF && traffic.cars.size < TRAF && hub.tickNo % 30 === 0) cars.addTraffic(nearPlayers);
    },
    snapshot(c) {
      const me = players.get(c.id); if (!me) return null;
      const t = hub.time, out = { t: 's', tm: r2(t), a: me.seq, rtt: c.rtt };
      if (hub.tickNo % 30 === 0) out.h = Math.round(clock.h * 1000) / 1000;
      const mv = me.veh ? cars.all.get(me.veh) : null;
      if (mv && me.seat === 0) { const s = mv.s; out.mv = [r2(s.x), r2(s.y), r2(s.z), Math.round(s.yaw * 1000) / 1000, r2(s.vx), r2(s.vz), Math.round(s.w * 1000) / 1000, Math.round(s.steer * 1000) / 1000]; }
      else if (!mv) { const s = me.s; out.me = [r2(s.x), r2(s.y), r2(s.z), r2(s.vx), r2(s.vy), r2(s.vz), s.g, r2(s.yaw)]; }
      out.st = [Math.max(0, Math.round(me.hp)), flagsOf(me, t), me.veh, me.seat, me.cash, me.bank, me.shift ? Math.round(me.shift.wage * 100) / 100 : -1];
      const ps = [];
      for (const p of players.values()) if (p !== me) { const q = p.s; ps.push([p.id, r2(q.x), r2(q.y), r2(q.z), r2(q.yaw), r2(q.vx), r2(q.vz), q.g, flagsOf(p, t), p.veh, p.seat]); }
      out.p = ps;
      // citizens and cars nearby; introduce new ones, say goodbye to ones out of range
      const x = me.s.x, z = me.s.z, n = [], ni = [], seen = new Set();
      // citizens go out at half the rate (7.5 a second): there are many of them and they walk slowly
      const crowd = hub.tickNo % 4 === 0;
      if (crowd) life.around(x, z, VIEW, e => {
        if (Math.abs(e.x - x) > VIEW || Math.abs(e.z - z) > VIEW) return;
        seen.add(e.id);
        if (!me.knownN.has(e.id)) { me.knownN.add(e.id); ni.push([e.id, e.look, e.name, e.job, e.work ? e.work.name || '' : '']); }
        const flags = (e.state === 'down' ? 4 : 0) | (e.state === 'fight' ? 8 : 0) | (e.state === 'wait' || e.state === 'idle' || e.state === 'busy' ? 16 : 0) | (e.state === 'flee' ? 32 : 0) | (e.phone ? 64 : 0) | (e.talkWith ? 128 : 0);
        n.push([e.id, Math.round(e.x * 20), Math.round(e.z * 20), Math.round(e.yaw * 100), flags, Math.round(Math.hypot(e.vx, e.vz) * 10), DOING[e.doing] || 0]);
      });
      const ng = [];
      if (crowd) for (const id of me.knownN) if (!seen.has(id)) { me.knownN.delete(id); ng.push(id); }
      const v = [], vi = [], vs = new Set();
      for (const car of cars.all.values()) {
        const s = car.s; if (Math.abs(s.x - x) > VIEW || Math.abs(s.z - z) > VIEW) continue;
        vs.add(car.id);
        if (!me.knownV.has(car.id)) { me.knownV.add(car.id); vi.push([car.id, car.t, car.c, car.npc || 0]); }
        const sp = s.vx * Math.sin(s.yaw) + s.vz * Math.cos(s.yaw);
        v.push([car.id, Math.round(s.x * 20), Math.round(s.z * 20), Math.round(s.yaw * 1000), Math.round(sp * 10), Math.round(s.steer * 100), car.seats[0] || (car.npc ? -1 : 0), Math.round(s.y * 100)]);
      }
      const vg = [];
      for (const id of me.knownV) if (!vs.has(id)) { me.knownV.delete(id); vg.push(id); }
      if (crowd) out.n = n; if (ni.length) out.ni = ni; if (ng.length) out.ng = ng;
      out.v = v; if (vi.length) out.vi = vi; if (vg.length) out.vg = vg;
      return out;
    }
  });

  function keep(p) { profiles[p.key] = { x: r2(p.s.x), y: r2(p.s.y), z: r2(p.s.z), yaw: r2(p.s.yaw), look: p.look, seen: Date.now(), cash: p.cash, bank: p.bank, tx: p.tx }; }
  function save() {
    for (const p of players.values()) keep(p);
    // remember the most recent conversations (a few hundred pairs at most)
    const keys = Object.keys(talk.memory); if (keys.length > 400) for (const k of keys.slice(0, keys.length - 400)) delete talk.memory[k];
    store.save({ v: 3, seed, clock: Math.round(clock.h * 1000) / 1000, profiles, talks: talk.memory });
  }
  // what others can see about a player: fists up, knocked down, phone out, working a cart
  function flagsOf(p, t) { return (t < p.combatUntil ? 1 : 0) | (p.down ? 2 : 0) | (p.phone ? 4 : 0) | (p.shift ? 8 : 0); }
  saver = setInterval(save, 60000);

  return {
    hub, city, world: W, players, profiles, save, life, traffic, cars, combat, clock, econ, talk,
    stop() { clearInterval(saver); save(); hub.stop(); }
  };
}

module.exports = { start, DOING };

if (require.main === module) {
  const srv = start({ port: +process.env.PORT || 7778, save: process.env.SAVE || path.join(__dirname, 'data', 'world.json'), seed: +process.env.SEED || 0 });
  const bye = () => { srv.stop(); setTimeout(() => process.exit(0), 300); };
  process.on('SIGINT', bye); process.on('SIGTERM', bye);
}
