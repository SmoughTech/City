// City — money and work, on the Sunder server. Every character has cash in their pocket and a bank balance, with a short
// list of what came and went (W.wallets, by name, saved with the world, kept through knockouts). Cash machines move money
// between the two. At a hot dog cart a player can work a shift: the wage builds by the game hour and goes to the bank when
// the shift ends; passing citizens queue up, buy, and sometimes tip in cash. Anyone can buy a hot dog at a cart.
const CITY = require('../shared/city.js');

function Economy(ctx) {
  const { C, W, ev, send, rand, charsNear } = ctx;
  const WK = CITY.WORK.hotdog;
  const stands = C.stands.map(s => Object.assign({}, s, { worker: 0, queue: [], serving: null, serveAt: 0, nextCall: 0 }));
  const money = v => Math.round(v * 100) / 100;
  const secPerHour = () => (W.dayLen || 1200) / 24;
  if (!W.wallets) W.wallets = {};

  function wallet(c) { let w = W.wallets[c.name]; if (!w) W.wallets[c.name] = w = { cash: 40, bank: 250, tx: [] }; return w; }
  function tell(c, extra) { const w = wallet(c); send(c, Object.assign({ t: 'money', cash: w.cash, bank: w.bank, tx: w.tx.slice(0, 12), wage: WK.wage }, extra || {})); }
  function log(c, what, amt) {
    const w = wallet(c); w.tx.unshift({ h: Math.round((W.time || 0) * 100) / 100, what, amt: money(amt) });
    if (w.tx.length > 20) w.tx.length = 20;
    tell(c, { note: what, amt: money(amt) });
  }
  const free = c => c.alive && c.state === 'active' && !c.car && !c.swim;

  // cash machine: deposit or withdraw, standing at one
  function atm(c, op, amt) {
    const a = C.atms.find(a => Math.hypot(a.x - c.x, a.z - c.z) < 2.6);
    if (!a || !free(c)) return send(c, { t: 'atmMsg', text: 'You need to be at a cash machine.' });
    const w = wallet(c); amt = money(+amt);
    if (!isFinite(amt) || amt <= 0) return send(c, { t: 'atmMsg', text: 'Enter an amount.' });
    if (op === 'dep') {
      if (amt > w.cash + 1e-6) return send(c, { t: 'atmMsg', text: `You only have $${w.cash.toFixed(2)} on you.` });
      w.cash = money(w.cash - amt); w.bank = money(w.bank + amt); log(c, 'Cash machine deposit', amt);
      send(c, { t: 'atmMsg', text: `Deposited $${amt.toFixed(2)}.`, ok: 1 });
    } else {
      if (amt > w.bank + 1e-6) return send(c, { t: 'atmMsg', text: `Your balance is $${w.bank.toFixed(2)}.` });
      w.bank = money(w.bank - amt); w.cash = money(w.cash + amt); log(c, 'Cash machine withdrawal', -amt);
      send(c, { t: 'atmMsg', text: `Here is $${amt.toFixed(2)}.`, ok: 1 });
    }
  }
  const standNear = (c, r) => stands.find(s => Math.hypot(s.x - c.x, s.z - c.z) < r);

  // start or end a shift at the nearest cart
  function work(c) {
    if (c.shift) return endShift(c, 'You finished your shift.');
    if (!free(c)) return;
    const st = standNear(c, 3.2); if (!st) return;
    const other = st.worker && W.chars.get(st.worker);
    if (other && other.shift) return c.msg('Someone is already working this cart.', 'info', 'work');
    st.worker = c.id; st.nextCall = W.clock + 1;
    c.shift = { stand: st.id, wage: 0, tips: 0, sales: 0 };
    placeWorker(c, st);
    send(c, { t: 'shift', on: 1, stand: st.name, wage: WK.wage });
    ev({ k: 'shift', id: c.id, on: 1 });
  }
  function placeWorker(c, st) {
    const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw), x = st.x - fx * 1.25, z = st.z - fz * 1.25;
    if (Math.hypot(c.x - x, c.z - z) > 0.05) { c.x = x; c.z = z; c.vx = c.vz = 0; }
    c.faceYaw = c.yaw = st.yaw; c.dx = c.dz = 0;
  }
  function endShift(c, why) {
    const sh = c.shift; if (!sh) return;
    const st = stands[sh.stand]; if (st && st.worker === c.id) { st.worker = 0; release(st); }
    c.shift = null;
    const pay = money(sh.wage);
    if (pay > 0) { const w = wallet(c); w.bank = money(w.bank + pay); log(c, `Wages, ${st ? st.name : 'hot dog cart'}`, pay); }
    send(c, { t: 'shift', on: 0, pay, tips: money(sh.tips), sales: sh.sales, text: why });
    ev({ k: 'shift', id: c.id, on: 0 });
  }
  function release(st) { for (const n of st.queue) if (n.ai && n.ai.resume) n.ai.resume(); st.queue = []; st.serving = null; }

  // buying one yourself: $4 in cash, and it does you good
  function buy(c) {
    const st = standNear(c, 2.8); if (!st || !free(c)) return false;
    if (c.shift) return false;
    const w = wallet(c);
    if (w.cash < WK.price) { c.msg(`A hot dog is $${WK.price}. You have $${w.cash.toFixed(2)} on you; there are cash machines on shop walls.`, 'info', 'work'); return true; }
    w.cash = money(w.cash - WK.price); log(c, `Hot dog, ${st.name}`, -WK.price);
    c.hp = Math.min(c.maxHp, c.hp + 25); c.youDirty = true;
    const v = st.worker && W.chars.get(st.worker);
    if (v && v.shift) { v.shift.sales++; v.shift.tips += 1; const vw = wallet(v); vw.cash = money(vw.cash + 1); log(v, `Tip from ${c.name}`, 1); }
    ev({ k: 'sale', id: c.id, by: v ? v.id : 0, tip: 0 });
    return true;
  }

  // a citizen joins the queue; the spot for place k in line is in front of the cart, stretching away from it
  const spot = (st, k) => [st.x + Math.sin(st.yaw) * (1.4 + k * 0.85), st.z + Math.cos(st.yaw) * (1.4 + k * 0.85)];
  function call(st) {
    let best = null, bd = 30;
    for (const n of charsNear(st.x, st.z, 30)) {
      if (!n.citizen || !n.alive || n.state !== 'active' || !n.ai || !n.ai.divert || n.ai.visit || (n.ateT || -1e9) > W.clock - 300 || n.ai.mode === 'flee' || n.ai.mode === 'cower') continue;
      const d = Math.hypot(n.x - st.x, n.z - st.z); if (d < bd) { bd = d; best = n; }
    }
    if (!best) return;
    st.queue.push(best);
    const [x, z] = spot(st, st.queue.length - 1);
    best.ai.divert(x, z, st.yaw + Math.PI, null);
  }

  function step(dt) {
    for (const st of stands) {
      const p = st.worker ? W.chars.get(st.worker) : null;
      if (st.worker && (!p || !p.shift || !p.client)) { if (p && p.shift) endShift(p, 'You left the cart.'); st.worker = 0; release(st); continue; }
      if (!p) continue;
      if (!free(p) || Math.hypot(p.x - (st.x - Math.sin(st.yaw) * 1.25), p.z - (st.z - Math.cos(st.yaw) * 1.25)) > 2.5) { endShift(p, 'You walked away from the cart.'); continue; }
      p.shift.wage += WK.wage * dt / secPerHour();
      if ((p.shiftT = (p.shiftT || 0) + dt) > 2) { p.shiftT = 0; send(p, { t: 'shiftT', wage: money(p.shift.wage), tips: money(p.shift.tips), sales: p.shift.sales }); }
      placeWorker(p, st);
      // drop anyone who wandered off (knocked over, ran away)
      st.queue = st.queue.filter(n => n.alive && n.ai && n.ai.visit && (n.ai.mode === 'visit' || n.ai.mode === 'wait'));
      // call someone over now and then, busier at lunch and in the evening
      const hd = (W.time || 12) % 24, rush = hd > 11.5 && hd < 14 ? 0.55 : hd > 17 && hd < 20 ? 0.75 : 1;
      if (W.clock >= st.nextCall && st.queue.length < 4) { call(st); st.nextCall = W.clock + (5 + rand() * 7) * rush; }
      const front = st.queue[0];
      if (front && front.ai.mode === 'wait') {
        if (st.serving !== front) { st.serving = front; st.serveAt = W.clock + 3 + rand() * 2.5; ev({ k: 'serve', id: p.id }); }
        else if (W.clock >= st.serveAt) {
          const tip = rand() < 0.25 ? 0 : money(Math.round((0.5 + rand() * 3.5) * 4) / 4);
          p.shift.sales++; p.shift.tips += tip;
          if (tip > 0) { const w = wallet(p); w.cash = money(w.cash + tip); log(p, `Tip from ${front.name}`, tip); }
          ev({ k: 'sale', id: front.id, by: p.id, tip });
          front.ateT = W.clock; st.serving = null; st.queue.shift(); front.ai.resume();
          st.queue.forEach((n, k) => { const [x, z] = spot(st, k); n.ai.divert(x, z, st.yaw + Math.PI, null); });
        }
      }
    }
  }
  // what the cart and machine prompts need to know
  function info() { return { stands: stands.map(s => [s.id, s.worker || 0]) }; }

  return { stands, wallet, tell, atm, work, endShift, buy, step, info, log };
}

module.exports = { Economy };
