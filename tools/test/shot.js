// Real-render screenshot harness: boots a server, opens the real game in headless Chrome (SwiftShader WebGL), saves PNGs.
// usage: NODE_PATH=/opt/npm-tools/node_modules node tools/test/shot.js <outPrefix> [zoom]
const path = require('path');
const { chromium } = require('playwright');
const S = require('../../server/server.js');
const CAM = `window.__cam = function (dx, dy, dz, ty, hud) { if (!window.__R0) { window.__R0 = renderer.render.bind(renderer); renderer.render = (s, c) => { const k = window.__ck; if (c === camera && k) { const p = me().pos, by = p.y + Math.max(0, GH(p.x, p.z)); c.position.set(p.x + k[0], by + k[1], p.z + k[2]); c.lookAt(p.x, by + k[3], p.z); c.updateMatrixWorld(); } window.__R0(s, c); }; } window.__ck = dx == null ? null : [dx, dy, dz, ty]; for (const e of document.querySelectorAll('body > *')) if (e.id !== 'game') e.style.visibility = (dx != null && !hud) ? 'hidden' : ''; return 'cam'; };
window.__time = function (h) { Net.time = h; Net.timeAt = performance.now() / 1000; return 'time ' + h; };\nwindow.__zoo = function (list, gap) { const c = me(); window.__zooL = (window.__zooL || []); for (const b of window.__zooL) b.dispose(); window.__zooL = list.map((sp, i) => { const b = new Beast({ sp, seed: 3 + i * 7, pos: new V3(c.pos.x + (i - (list.length - 1) / 2) * (gap || 1.6), 0, c.pos.z + 2.2) }); b.yaw = b.rYaw = b.faceYaw = 2.3; b.gy = GH(b.pos.x, b.pos.z); b.pos.y = 0; return b; }); if (!window.__zooT) window.__zooT = setInterval(() => { for (const b of window.__zooL) { b.gy = GH(b.pos.x, b.pos.z); b.netUpdate(0.016); } }, 16); return 'zoo ' + list.length; };\nwindow.__dress = function () { const m = me(), sw = Object.keys(ITEMS).filter(k => ITEMS[k].wtype === 'melee' && /sword/.test(k))[0]; Object.assign(m.equip, { chest: 'jerkin', legs: 'trousers', feet: 'boots', hands: 'gloves', main: sw, off: null }); m.rebuild(); return 'dressed'; };`;
(async () => {
  const out = process.argv[2] || '/tmp/shot';
  const port = 39200 + Math.floor(Math.random() * 500);
  const srv = S.start({ port, seed: 5, save: process.env.SAVEFILE || undefined, log: () => {} });
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const P = await b.newPage({ viewport: { width: 1280, height: 800 } });
  let pe = 0; P.on('pageerror', e => { if (pe++ < 3) console.log('PAGEERR', String(e.stack || e).replace(/file:[^ )]*three.min.js/g, 'three').replace(/\?server=[^:]*/g, '').slice(0, 900)); }); P.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text(); if (!/GPU stall|swiftshader|Automatic fallback/i.test(t)) console.log('CONSOLE', m.type(), t.slice(0, 300)); } });
  if (process.env.TRACE) await P.addInitScript(pat => { const w = console.warn; let n = 0; console.warn = function (...a) { if (String(a[0]).includes(pat) && n++ < 3) w.call(console, 'TRACE ' + new Error().stack.split('\n').slice(2, 7).map(l => l.trim().replace(/file:.*index.html/, '')).join(' | ')); return w.apply(console, a); }; }, process.env.TRACE);
  await P.goto('file://' + path.resolve(__dirname, '../../game/' + (process.env.PAGE || 'index.html')) + `?server=ws://127.0.0.1:${port}&auto=1&name=Tester`);
  await P.waitForTimeout(1500);
  await P.click('#cGo').catch(e => console.log('noGo', e.message.slice(0, 80)));
  await P.waitForTimeout(6000);
  await P.screenshot({ path: out + '_wide.png' });
  if (process.env.HOUR) { srv.world.time = +process.env.HOUR; console.log('time keys', Object.keys(srv.world).filter(k => /time|clock|day/i.test(k)).join(',')); }
  if (process.env.SRV) { try { console.log('SRV', new Function('srv', 'me', 'SH', process.env.SRV)(srv, [...srv.world.chars.values()].find(c => c.name === 'Tester'), require('../../shared/shared.js'))); } catch (e) { console.log('SRVERR', e.message); } await P.waitForTimeout(1500); }
  if (process.env.TP) { const [x, z] = process.env.TP.split(',').map(Number); for (const c of srv.world.chars.values()) if (c.name === 'Tester') { c.x = x; c.z = z; console.log('teleported'); } await P.waitForTimeout(7000); }
  if (process.env.PROTO) { await P.addScriptTag({ path: path.resolve(__dirname, 'gfx_proto.js') }); await P.addScriptTag({ path: path.resolve(__dirname, 'world_proto.js') }); }
  await P.addScriptTag({ content: CAM });
  const hooks = (process.env.HOOKFILE ? require('fs').readFileSync(process.env.HOOKFILE, 'utf8') : process.env.HOOK || '').split('@@').map(h => h.trim()).filter(Boolean); let i = 0;
  const srvRun = body => { try { return new Function('srv', 'me', 'SH', body)(srv, [...srv.world.chars.values()].find(c => c.name === 'Tester'), require('../../shared/shared.js')); } catch (e) { return 'SRVERR ' + e.message; } };
  for (const hook of hooks) { if (hook.startsWith('SRV:')) { console.log('srv>', srvRun(hook.slice(4))); await P.waitForTimeout(+process.env.WAIT || 2000); if (!process.env.NOSHOT) await P.screenshot({ path: out + '_' + (++i) + '.png', timeout: 240000 }); continue; } console.log(await P.evaluate(hook).catch(e => 'hookerr ' + e.message)); await P.waitForTimeout(+process.env.WAIT || 2000); if (!process.env.NOSHOT) await P.screenshot({ path: out + '_' + (++i) + '.png', timeout: 240000 }); else i++; }
  await b.close(); process.exit(0);
})();
