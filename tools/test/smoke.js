// Two headless players join a local server, walk, chat and see each other; then the save is checked.
// usage: NODE_PATH=<dir with ws and playwright> node tools/test/smoke.js   (THREE_JS=<file> to serve a different three.js)
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const S = require('../../server/server.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const port = 39600 + Math.floor(Math.random() * 300), save = '/tmp/city_smoke.json';
  for (const f of [save, save + '.bak', save + '.tmp']) try { fs.unlinkSync(f); } catch (e) { }
  const srv = S.start({ port, seed: 1, save, log: () => {} });
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const errs = [];
  const open = async name => {
    const P = await b.newPage({ viewport: { width: 1200, height: 760 } });
    P.on('pageerror', e => errs.push(name + ': ' + String(e.stack || e).slice(0, 400)));
    P.on('console', m => { if (m.type() === 'error') errs.push(name + ' console: ' + m.text().slice(0, 300)); });
    if (process.env.THREE_JS) await P.route('**/three.min.js', r => r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(process.env.THREE_JS, 'utf8') }));
    await P.goto('file://' + path.resolve(__dirname, '../../game/index.html') + `?server=ws://127.0.0.1:${port}&auto=1&name=${name}`);
    return P;
  };
  const A = await open('Alice'); await sleep(3000);
  const B = await open('Bob'); await sleep(3000);
  const st = P => P.evaluate(() => ({ mode: Game.mode, me: Net.me && [Net.me.x, Net.me.z].map(v => +v.toFixed(2)), others: Net.others.size, people: Game.people.size, tris: CityView.tris, where: document.getElementById('whereT').textContent }));
  console.log('Alice', JSON.stringify(await st(A)));
  console.log('Bob  ', JSON.stringify(await st(B)));
  if (!srv.players.size) { console.log('nobody joined; page errors:'); [...new Set(errs)].slice(0, 6).forEach(e => console.log('  ', e)); await b.close(); srv.stop(); process.exit(1); }
  // Alice walks forward (north) for 2 s, then runs
  const a0 = [...srv.players.values()].find(p => p.name === 'Alice').s; const z0 = a0.z;
  await A.evaluate(() => Input.down.add('KeyW')); await sleep(2000);
  await A.evaluate(() => { Input.down.add('ShiftLeft'); }); await sleep(1500);
  await A.evaluate(() => { Input.down.clear(); Input.hit.add('Space'); }); await sleep(800);
  const a1 = [...srv.players.values()].find(p => p.name === 'Alice').s;
  console.log('Alice moved on the server', (z0 - a1.z).toFixed(2), 'm north; now at', a1.x.toFixed(1), a1.z.toFixed(1));
  const pa = await A.evaluate(() => [Net.me.x, Net.me.z]);
  console.log('client/server gap', Math.hypot(pa[0] - a1.x, pa[1] - a1.z).toFixed(3), 'm');
  const seen = await B.evaluate(() => { const o = [...Net.others.values()][0]; return o ? Net.sample(o) : null; });
  console.log('Bob sees Alice at', seen && [seen.x.toFixed(1), seen.z.toFixed(1)].join(','));
  await A.evaluate(() => Net.send({ t: 'chat', text: 'hello city' })); await sleep(500);
  console.log('Bob chat log:', await B.evaluate(() => [...document.querySelectorAll('#log div')].map(d => d.textContent).join(' | ')));
  await A.close(); await sleep(800);
  console.log('Bob after Alice left: others', await B.evaluate(() => Net.others.size + '/' + Game.people.size));
  srv.save();
  const sv = JSON.parse(fs.readFileSync(save, 'utf8'));
  console.log('saved profiles', Object.keys(sv.profiles).join(','), 'alice at', sv.profiles.alice.x, sv.profiles.alice.z);
  console.log('page errors', errs.length); [...new Set(errs)].slice(0, 6).forEach(e => console.log('  ', e));
  await b.close(); srv.stop(); process.exit(0);
})();
