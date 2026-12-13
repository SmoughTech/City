// Server-only test with a raw WebSocket player: conversations (with a stand-in model server that speaks the OpenAI
// chat format, to check the request and reply handling), the cash machine, and a hot dog shift with customers.
// usage: NODE_PATH=<dir with ws> node tools/test/econ.js
const http = require('http'), WebSocket = require('ws');
const S = require('../../server/server.js'), CITY = require('../../shared/city.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  // a pretend model: echoes a bit of the system prompt so we can see the persona arrived
  let lastReq = null;
  const fake = http.createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => { lastReq = JSON.parse(b); const sys = lastReq.messages[0].content; const name = /You are ([^,]+),/.exec(sys)[1]; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { content: `"Hi, I'm ${name}. *smiles* You asked: ${lastReq.messages[lastReq.messages.length - 1].content}"` } }] })); }); }).listen(39601);
  const port = 39610 + Math.floor(Math.random() * 50);
  const srv = S.start({ port, seed: 1, hour: 12.2, log: m => console.log('  [srv]', m), ai: { provider: 'openai', url: 'http://127.0.0.1:39601', model: 'test' } });
  const ws = new WebSocket(`ws://127.0.0.1:${port}`); const got = [];
  ws.on('message', d => { const m = JSON.parse(d); if (m.t !== 's' && m.t !== 'ping') got.push(m); });
  await new Promise(r => ws.on('open', r));
  ws.send(JSON.stringify({ t: 'hello', proto: CITY.PROTOCOL, name: 'Tester', look: {} }));
  await sleep(500);
  const p = [...srv.players.values()][0];
  console.log('wallet', p.cash, p.bank);
  // talk to the nearest citizen out walking
  const n = [...srv.life.out].filter(n => n.state === 'walk').sort((a, b) => Math.hypot(a.x - p.s.x, a.z - p.s.z) - Math.hypot(b.x - p.s.x, b.z - p.s.z))[0];
  p.s.x = n.x + 1; p.s.z = n.z; 
  ws.send(JSON.stringify({ t: 'talk', id: n.id })); await sleep(200);
  console.log('talk opened:', got.find(m => m.t === 'talk') && got.find(m => m.t === 'talk').line, '| citizen state', n.state);
  ws.send(JSON.stringify({ t: 'say', text: 'Where can I get a hot dog?' })); await sleep(600);
  console.log('reply:', (got.find(m => m.t === 'talkLine') || {}).text);
  console.log('model saw', lastReq && lastReq.messages.length, 'messages; system prompt starts:', lastReq && lastReq.messages[0].content.slice(0, 120).replace(/\n/g, ' '));
  ws.send(JSON.stringify({ t: 'bye' })); await sleep(200);
  console.log('after bye: citizen', n.state, '| end msg', !!got.find(m => m.t === 'talkEnd'));
  // cash machine
  const a = srv.city.atms[0]; p.s.x = a.x + Math.sin(a.yaw) * 1; p.s.z = a.z + Math.cos(a.yaw) * 1;
  ws.send(JSON.stringify({ t: 'atm', op: 'dep', amt: 30 })); await sleep(200);
  ws.send(JSON.stringify({ t: 'atm', op: 'wd', amt: 500 })); await sleep(200);
  console.log('atm:', got.filter(m => m.t === 'atmMsg').map(m => m.text).join(' / '), '| wallet', p.cash, p.bank);
  // work a shift for two game hours (four real minutes is long; speed the clock up)
  const st = srv.city.stands[1]; p.s.x = st.x - 1.3; p.s.z = st.z;
  ws.send(JSON.stringify({ t: 'work' })); await sleep(300);
  console.log('shift:', JSON.stringify(got.find(m => m.t === 'shift')));
  const t0 = Date.now(); while (Date.now() - t0 < 75000) { await sleep(5000); const e = srv.econ.stands[1]; process.stdout.write(`  queue ${e.queue.length} sales ${p.shift.sales} tips $${p.shift.tips.toFixed(2)} wage $${p.shift.wage.toFixed(2)}\n`); }
  ws.send(JSON.stringify({ t: 'work' })); await sleep(300);
  const end = got.filter(m => m.t === 'shift').pop();
  console.log('shift ended:', JSON.stringify(end), '| wallet', p.cash, p.bank, '| last tx', JSON.stringify(p.tx[0]));
  ws.close(); fake.close(); srv.stop(); setTimeout(() => process.exit(0), 300);
})();
