// One headless player in a busy city: sees citizens and traffic, gets into a parked car and drives it, gets out,
// punches a citizen, and pulls a driver out of a traffic car.
// usage: NODE_PATH=<dir with ws and playwright> node tools/test/life.js
const path = require('path');
const { chromium } = require('playwright');
const S = require('../../server/server.js');
const CITY = require('../../shared/city.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const port = 39700 + Math.floor(Math.random() * 200);
  const srv = S.start({ port, seed: 1, log: () => {}, hour: 12 });
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const P = await b.newPage({ viewport: { width: 1200, height: 760 } });
  P.on('pageerror', e => errs.push(String(e.stack || e).slice(0, 500)));
  await P.goto('file://' + path.resolve(__dirname, '../../game/index.html') + `?server=ws://127.0.0.1:${port}&auto=1&name=Tess`);
  await sleep(6000);
  const me = () => [...srv.players.values()][0];
  const view = () => P.evaluate(() => ({ mode: Net.mode, veh: Net.veh, npcs: Net.ents.size, built: Crowd.views.size, cars: Net.cars.size, carViews: CarViews.views.size, hp: Net.status[0], prompt: document.getElementById('prompt').textContent, npc: document.getElementById('npc').textContent, clock: document.getElementById('clk').textContent }));
  console.log('world', JSON.stringify(await view()), '| server outdoors', srv.life.out.size, 'traffic', srv.traffic.cars.size);

  // walk up to the nearest parked car's driver door and press F
  const p = me();
  let best = -1, bd = 1e9;
  srv.city.cars.forEach((c, i) => { const d = Math.hypot(c.x - p.s.x, c.z - p.s.z); if (d < bd && !srv.cars.taken.has(i)) { bd = d; best = i; } });
  const pc = srv.city.cars[best], T = CITY.CAR_TYPES[pc.t];
  p.s.x = pc.x + Math.cos(pc.yaw) * (T.w / 2 + 0.5); p.s.z = pc.z - Math.sin(pc.yaw) * (T.w / 2 + 0.5); p.s.y = srv.world.ground(p.s.x, p.s.z, 1);
  await sleep(1200);
  console.log('by a parked car:', JSON.stringify(await view()));
  await P.evaluate(() => Input.hit.add('KeyF')); await sleep(1500);
  const v0 = await view(); console.log('after F:', v0.mode, 'veh', v0.veh, 'server veh', me().veh);
  const car = srv.cars.all.get(me().veh);
  if (car) {
    const sx = car.s.x, sz = car.s.z;
    await P.evaluate(() => { Input.down.add('KeyW'); }); await sleep(2500);
    await P.evaluate(() => { Input.down.delete('KeyW'); Input.down.add('KeyS'); }); await sleep(2500);
    await P.evaluate(() => { Input.down.clear(); }); await sleep(800);
    const moved = Math.hypot(car.s.x - sx, car.s.z - sz);
    const cl = await P.evaluate(() => [Net.me.x, Net.me.z]);
    console.log('drove', moved.toFixed(1), 'm; speed now', Math.hypot(car.s.vx, car.s.vz).toFixed(2), 'client/server gap', Math.hypot(cl[0] - car.s.x, cl[1] - car.s.z).toFixed(3), 'm', 'speedo', await P.evaluate(() => document.getElementById('spd').textContent));
    await P.evaluate(() => Input.hit.add('KeyF')); await sleep(1200);
    console.log('after getting out:', (await view()).mode, 'server veh', me().veh);
  }
  // punch a citizen: stand in front of one and swing
  const n = [...srv.life.out].find(n => n.state === 'walk');
  if (n) {
    n.state = 'idle'; n.until = srv.clock.h + 1; n.vx = n.vz = 0;
    p.s.x = n.x; p.s.z = n.z - 1.0; p.s.y = srv.world.ground(p.s.x, p.s.z, 1); p.s.yaw = 0;
    await sleep(800);
    await P.evaluate(() => { Cam.yaw = 0; });
    for (let k = 0; k < 4; k++) { await P.evaluate(() => { Input.clicks = 1; }); await sleep(450); }
    console.log('punched', n.name, '-> hp', Math.round(n.hp), 'state', n.state, '| my combat flag', me().combatUntil > srv.hub.time);
    await sleep(4500);
    console.log('fists down after 4 s:', !(me().combatUntil > srv.hub.time), await P.evaluate(() => Game.t < Game.fightUntil));
  }
  // carjack: stop a traffic car next to us and pull the driver out
  const tc = [...srv.traffic.cars][0];
  tc.stopped = true;
  const ty = tc.s.yaw;
  p.s.x = tc.s.x + Math.cos(ty) * (tc.T.w / 2 + 0.5); p.s.z = tc.s.z - Math.sin(ty) * (tc.T.w / 2 + 0.5);
  await sleep(1500);
  console.log('by a traffic car:', (await view()).prompt);
  const before = srv.life.npcs.length;
  await P.evaluate(() => Input.hit.add('KeyF')); await sleep(1500);
  console.log('carjacked:', (await view()).mode, 'traffic still has it?', srv.traffic.cars.has(tc), 'driver out?', srv.life.npcs.length === before + 1, srv.life.npcs[srv.life.npcs.length - 1].state);
  // knock someone over near us: their body should go limp on screen, then get back up
  const k = [...srv.life.out].find(n => n.state === 'walk' && Math.hypot(n.x - me().s.x, n.z - me().s.z) < 30);
  if (k) {
    srv.combat.knock(k, true, 1, 0, 6, srv.hub.time); await sleep(700);
    const limp = await P.evaluate(id => { const p = Crowd.views.get(id); return p ? !!p.rag : 'not drawn'; }, k.id);
    await sleep(9000);
    const up = await P.evaluate(id => { const p = Crowd.views.get(id); return p ? !p.rag : 'not drawn'; }, k.id);
    console.log('knocked', k.name, '-> ragdoll on screen:', limp, '| back up later:', up, '(server state', k.state + ')');
  }
  // the phone: lift it, open each app
  await P.evaluate(() => Input.hit.add('KeyF')); await sleep(800); // out of the carjacked car first
  const ph = await P.evaluate(async () => { Input.onKey({ code: 'KeyP', preventDefault() {} }); const out = [Phone.open]; for (const a of ['money', 'work', 'map', 'talks']) { Phone.go(a); out.push(a + ':' + document.getElementById('phBody').textContent.slice(0, 50).replace(/\s+/g, ' ')); } Phone.toggle(false); return out; });
  console.log('phone:', JSON.stringify(ph));
  // talk to someone: walk up, press E, say hello
  const tn = [...srv.life.out].find(n => n.state === 'walk' && Math.hypot(n.x - me().s.x, n.z - me().s.z) < 60) || [...srv.life.out].find(n => n.state === 'walk');
  tn.state = 'idle'; tn.until = srv.clock.h + 1; me().s.x = tn.x; me().s.z = tn.z - 1.2; me().s.yaw = 0; await sleep(1500);
  await P.evaluate(() => { Game.me.yaw = 0; });
  console.log('E prompt:', await P.evaluate(() => document.getElementById('prompt').textContent));
  await P.evaluate(() => Input.hit.add('KeyE')); await sleep(800);
  await P.evaluate(() => { document.getElementById('talkIn').value = 'What do you do for work?'; TalkUI.send(); }); await sleep(800);
  console.log('right after sending:', await P.evaluate(() => [...document.querySelectorAll('#talkLog .m')].length + ' lines; audio ' + (Sound.ctx && Sound.ctx.state) + '; my mouth ' + !!(Game.me && Game.me.faceRig) + ', theirs ' + !!(TalkUI.partner() && TalkUI.partner().faceRig) + '; talking ' + !!(Game.me && Game.me.talking)));
  await sleep(4500);
  console.log('conversation:', await P.evaluate(() => [...document.querySelectorAll('#talkLog .m')].map(d => (d.classList.contains('me') ? 'me: ' : 'them: ') + d.textContent).join(' | ')));
  await P.evaluate(() => Net.send({ t: 'bye' })); await sleep(500);
  console.log('talk closed:', await P.evaluate(() => !TalkUI.open), 'citizen', tn.state);
  // cash machine
  const a = srv.city.atms.slice().sort((q, r) => Math.hypot(q.x - me().s.x, q.z - me().s.z) - Math.hypot(r.x - me().s.x, r.z - me().s.z))[0];
  me().s.x = a.x + Math.sin(a.yaw) * 1.1; me().s.z = a.z + Math.cos(a.yaw) * 1.1; await sleep(1200);
  await P.evaluate(() => Input.hit.add('KeyE')); await sleep(400);
  await P.evaluate(() => document.querySelector('#atm [data-w="20"]').click()); await sleep(500);
  console.log('cash machine:', await P.evaluate(() => [ATMUI.open, document.getElementById('atmMsg').textContent, Money.cash, Money.bank].join(' | ')));
  await P.evaluate(() => ATMUI.close());
  // work: go to a cart, start, wait for a sale
  const st = srv.city.stands[1]; me().s.x = st.x - 1.5; me().s.z = st.z + 1; await sleep(1200);
  console.log('at the cart:', await P.evaluate(() => document.getElementById('prompt').textContent));
  await P.evaluate(() => Input.hit.add('KeyE')); await sleep(30000);
  console.log('shift hud:', await P.evaluate(() => document.getElementById('shiftHud').textContent), '| serving pose', await P.evaluate(() => Game.me.pose.serve.toFixed(2)));
  await P.evaluate(() => Input.hit.add('KeyE')); await sleep(600);
  console.log('after shift: bank', await P.evaluate(() => Money.bank), '| log', await P.evaluate(() => [...document.querySelectorAll('#log div')].slice(-1).map(d => d.textContent).join('')));
  console.log('page errors', errs.length); [...new Set(errs)].slice(0, 5).forEach(e => console.log('  ', e));
  await b.close(); srv.stop(); process.exit(0);
})();
