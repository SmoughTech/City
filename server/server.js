// City — dedicated server. The core hub carries the connections and the tick; this file is the game.
const path = require('path');
const CITY = require('../shared/city.js');
const MOVE = require('../core/shared/move.js');
const { Hub } = require('../core/server/hub.js');
const { Store } = require('../core/server/store.js');
const VERSION = (() => { try { return require('../package.json').version; } catch (e) { return '?'; } })();

function start(opts = {}) {
  const log = opts.log || (m => console.log(`[city] ${m}`));
  const store = Store(opts.save, log);
  const saved = store.load() || {};
  const seed = opts.seed || saved.seed || 1;
  const city = CITY.gen(seed);
  const W = CITY.world(city);
  const profiles = saved.profiles || {};   // by lower-case name: last place and look
  const players = new Map();               // hub client id -> player
  const hub = new Hub({ port: opts.port, protocol: CITY.PROTOCOL, tickRate: 30, sendEvery: 2, log, onListen: opts.onListen, onError: e => { clearInterval(saver); if (opts.onError) opts.onError(e); } });
  const r2 = v => Math.round(v * 100) / 100;
  let dirty = false;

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
      const p = { id: c.id, c, name, key, look, s, q: [], seq: 0, last: { mx: 0, mz: 0, gait: 1, jump: 0 } };
      players.set(c.id, p);
      profiles[key] = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, look, seen: Date.now() };
      dirty = true;
      hub.send(c, { t: 'welcome', id: c.id, seed, version: VERSION, server: process.env.SERVER_NAME || 'City', me: pub(p), at: [r2(s.x), r2(s.y), r2(s.z), r2(s.yaw)], players: [...players.values()].filter(o => o !== p).map(pub) });
      hub.broadcast({ t: 'add', p: pub(p) }, c);
      hub.broadcast({ t: 'sys', text: `${name} arrived in the city.` });
      log(`${name} joined (${players.size} online)`);
      return { ok: true };
    },
    leave(c) {
      const p = players.get(c.id); if (!p) return;
      players.delete(c.id);
      keep(p);
      hub.broadcast({ t: 'del', id: p.id });
      hub.broadcast({ t: 'sys', text: `${p.name} left.` });
      log(`${p.name} left (${players.size} online)`);
    },
    message(c, m) {
      const p = players.get(c.id); if (!p) return;
      if (m.t === 'in') {
        // one input per client frame of 1/30 s; keep a short queue so a burst does not turn into lag
        const inp = { s: m.s | 0, mx: +m.mx || 0, mz: +m.mz || 0, gait: m.gait === 0 || m.gait === 2 ? m.gait : 1, jump: m.jump ? 1 : 0 };
        if (!isFinite(inp.mx) || !isFinite(inp.mz)) return;
        p.q.push(inp); if (p.q.length > 12) p.q.splice(0, p.q.length - 12);
      } else if (m.t === 'chat') {
        const text = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (text) hub.broadcast({ t: 'chat', id: p.id, name: p.name, text });
      } else if (m.t === 'look') {
        p.look = CITY.cleanLook(m.look); keep(p);
        hub.broadcast({ t: 'look', id: p.id, look: p.look });
      }
    },
    tick(dt) {
      for (const p of players.values()) {
        const n = p.q.length > 4 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const inp = p.q.shift();
          if (inp) { p.last = inp; p.seq = inp.s; MOVE.step(p.s, inp, dt, W); }
          else MOVE.step(p.s, { mx: p.last.mx, mz: p.last.mz, gait: p.last.gait, jump: 0 }, dt, W); // keep moving through a late packet
        }
      }
    },
    snapshot(c) {
      const me = players.get(c.id); if (!me) return null;
      const s = me.s, ps = [];
      for (const p of players.values()) if (p !== me) { const q = p.s; ps.push([p.id, r2(q.x), r2(q.y), r2(q.z), r2(q.yaw), r2(q.vx), r2(q.vz), q.g]); }
      return { t: 's', tm: r2(hub.time), a: me.seq, rtt: c.rtt, me: [r2(s.x), r2(s.y), r2(s.z), r2(s.vx), r2(s.vy), r2(s.vz), s.g, r2(s.yaw)], p: ps };
    }
  });

  function keep(p) { profiles[p.key] = { x: r2(p.s.x), y: r2(p.s.y), z: r2(p.s.z), yaw: r2(p.s.yaw), look: p.look, seen: Date.now() }; dirty = true; }
  function save() { for (const p of players.values()) keep(p); if (!dirty) return; if (store.save({ v: 1, seed, profiles })) dirty = false; }
  var saver = setInterval(save, 60000);

  return {
    hub, city, world: W, players, profiles, save,
    stop() { clearInterval(saver); save(); hub.stop(); }
  };
}

module.exports = { start };

if (require.main === module) {
  const srv = start({ port: +process.env.PORT || 7778, save: process.env.SAVE || path.join(__dirname, 'data', 'world.json'), seed: +process.env.SEED || 0 });
  const bye = () => { srv.stop(); setTimeout(() => process.exit(0), 300); };
  process.on('SIGINT', bye); process.on('SIGTERM', bye);
}
