// City — money and work. Every player has cash in their pocket and a bank balance, with a short list of what came and went.
// Cash machines move money between the two. At a hot dog cart a player can work a shift: the wage builds up by the game hour
// and goes to the bank when the shift ends; passing citizens queue up, buy, and sometimes tip in cash.
const CITY = require('../shared/city.js');

function Economy(ctx) {
  const { city, players, life, ev, send, clock, rand } = ctx;
  const W = CITY.WORK.hotdog;
  const stands = city.stands.map(s => Object.assign({}, s, { worker: null, queue: [], serving: null, serveAt: 0, nextCall: 0 }));
  const money = v => Math.round(v * 100) / 100;

  // a player's wallet, from their saved profile (or a little to start with)
  function init(p, prof) {
    p.cash = prof && prof.cash != null ? prof.cash : 40;
    p.bank = prof && prof.bank != null ? prof.bank : 250;
    p.tx = (prof && prof.tx) || [];
  }
  function log(p, what, amt, where) {
    p.tx.unshift({ h: Math.round(clock.h * 100) / 100, what, amt: money(amt), where });
    if (p.tx.length > 20) p.tx.length = 20;
    send(p, { t: 'money', cash: p.cash, bank: p.bank, tx: p.tx.slice(0, 12), note: what, amt: money(amt) });
  }

  // cash machine: deposit or withdraw, if the player is standing at one
  function atm(p, op, amt) {
    const a = city.atms.find(a => Math.hypot(a.x - p.s.x, a.z - p.s.z) < 2.6);
    if (!a || p.veh) return send(p, { t: 'atmMsg', text: 'You need to be at a cash machine.' });
    amt = money(+amt);
    if (!isFinite(amt) || amt <= 0) return send(p, { t: 'atmMsg', text: 'Enter an amount.' });
    if (op === 'dep') {
      if (amt > p.cash + 1e-6) return send(p, { t: 'atmMsg', text: `You only have $${p.cash.toFixed(2)} on you.` });
      p.cash = money(p.cash - amt); p.bank = money(p.bank + amt); log(p, 'Cash machine deposit', amt, 'bank');
      send(p, { t: 'atmMsg', text: `Deposited $${amt.toFixed(2)}.`, ok: 1 });
    } else {
      if (amt > p.bank + 1e-6) return send(p, { t: 'atmMsg', text: `Your balance is $${p.bank.toFixed(2)}.` });
      p.bank = money(p.bank - amt); p.cash = money(p.cash + amt); log(p, 'Cash machine withdrawal', -amt, 'bank');
      send(p, { t: 'atmMsg', text: `Here is $${amt.toFixed(2)}.`, ok: 1 });
    }
  }

  // start or end a shift at the nearest cart
  function work(p, t) {
    if (p.shift) return endShift(p, 'You finished your shift.');
    if (p.veh || p.down) return;
    const st = stands.find(s => Math.hypot(s.x - p.s.x, s.z - p.s.z) < 3.2);
    if (!st) return;
    if (st.worker && players.has(st.worker)) return send(p, { t: 'sys', text: 'Someone is already working this cart.' });
    st.worker = p.id; st.nextCall = t + 1;
    p.shift = { stand: st.id, start: clock.h, wage: 0, tips: 0, sales: 0 };
    // stand behind the cart, facing the customers
    placeWorker(p, st);
    send(p, { t: 'shift', on: 1, stand: st.name, wage: W.wage });
    ev({ t: 'sys', text: `${p.name} opened ${st.name}.` }, st.x, st.z);
  }
  function placeWorker(p, st) {
    const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw);
    p.s.x = st.x - fx * 1.25; p.s.z = st.z - fz * 1.25; p.s.yaw = st.yaw; p.s.vx = p.s.vz = 0;
  }
  function endShift(p, why) {
    const sh = p.shift; if (!sh) return;
    const st = stands[sh.stand]; if (st && st.worker === p.id) { st.worker = null; for (const n of st.queue) life.resume(n); st.queue = []; st.serving = null; }
    p.shift = null;
    const pay = money(sh.wage);
    if (pay > 0) { p.bank = money(p.bank + pay); log(p, `Wages, ${st ? st.name : 'hot dog cart'}`, pay, 'bank'); }
    if (players.has(p.id)) send(p, { t: 'shift', on: 0, pay, tips: money(sh.tips), sales: sh.sales, text: why });
  }

  // a citizen joins the queue; the spot for place k in line is in front of the cart, stretching away from it
  const spot = (st, k) => [st.x + Math.sin(st.yaw) * (1.4 + k * 0.85), st.z + Math.cos(st.yaw) * (1.4 + k * 0.85)];
  function call(st, t) {
    let best = null, bd = 32;
    life.around(st.x, st.z, 32, n => {
      if (n.state !== 'walk' || n.doing === 'work' || n.ate > clock.h - 6 || st.queue.includes(n)) return;
      const d = Math.hypot(n.x - st.x, n.z - st.z); if (d < bd) { bd = d; best = n; }
    });
    if (!best) return;
    const n = best, k = st.queue.length;
    st.queue.push(n);
    const [x, z] = spot(st, k);
    life.divert(n, x, z, 'getting a hot dog', m => arrived(st, m));
  }
  // in line, facing the cart (or, if the cart closed meanwhile, off they go)
  function arrived(st, m) { if (!st.queue.includes(m)) return life.resume(m); m.yaw = st.yaw + Math.PI; m.inLine = true; }

  function step(dt, t) {
    for (const st of stands) {
      const p = st.worker ? players.get(st.worker) : null;
      if (st.worker && !p) { st.worker = null; for (const n of st.queue) life.resume(n); st.queue = []; continue; }
      if (!p) continue;
      // the wage builds by the game hour
      p.shift.wage += W.wage * dt / CITY.CLOCK.secPerHour;
      placeWorker(p, st);
      // drop anyone who wandered off (knocked over, ran away)
      st.queue = st.queue.filter(n => n.plan && n.plan.kind === 'visit' && !['down', 'flee', 'fight', 'in'].includes(n.state));
      // call someone over now and then, busier at lunch time
      const hd = clock.h % 24, rush = hd > 11.5 && hd < 14 ? 0.55 : hd > 17 && hd < 20 ? 0.75 : 1;
      if (t >= st.nextCall && st.queue.length < 4) { call(st, t); st.nextCall = t + (5 + rand() * 7) * rush; }
      // serve the one at the front once they are standing there
      const front = st.queue[0];
      if (front && front.state === 'busy' && front.inLine) {
        if (!st.serving) { st.serving = front; st.serveAt = t + 3 + rand() * 2.5; ev({ t: 'serve', id: p.id, stand: st.id }, st.x, st.z); }
        else if (t >= st.serveAt) {
          const tip = rand() < 0.25 ? 0 : money(Math.round((0.5 + rand() * 3.5) * 4) / 4);
          p.shift.sales++; p.shift.tips += tip;
          if (tip > 0) { p.cash = money(p.cash + tip); log(p, `Tip from ${front.name}`, tip, 'cash'); }
          ev({ t: 'sale', id: front.id, by: p.id, tip }, st.x, st.z);
          front.inLine = false; front.ate = clock.h; st.serving = null;
          st.queue.shift(); life.resume(front);
          // the rest shuffle up
          st.queue.forEach((n, k) => { const [x, z] = spot(st, k); if (n.state === 'busy') { n.state = 'walk'; } n.inLine = false; life.divert(n, x, z, 'getting a hot dog', m => arrived(st, m)); });
        }
      }
    }
  }

  return { stands, init, atm, work, endShift, step, log };
}

module.exports = { Economy };
