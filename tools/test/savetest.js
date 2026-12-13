const S = require('../../server/server.js'), SH = require('../../shared/shared.js');
const path = '/tmp/sv_test.json';
const a = S.start({ port: 39770, seed: 5, save: path, log: () => {} });
setTimeout(() => {
  const d = a._debug, W = a.world;
  const sb = d.spawnBoat('sailboat', -376, 563, 0.5, 'Tester'), g = d.spawnBoat('galleon', -368, 585, 0.3, 'Tester'), rb = d.spawnBoat('rowboat', -384, 562, 1, 'Tester');
  const dock = d.addStruct({ type: 'dock', x: -380, z: 512.85, rot: 0, y: SH.DOCK.base, owner: 'Tester', built: true, lv: 3 });
  setTimeout(() => {
    // a thing built aboard the galleon, as shipBuild makes it
    const st = { id: 999001, type: 'chest', ship: g.key, user: 1, lvl: 0, lx: 0.5, lz: 2.9, lrot: 0, x: g.x, z: g.z, rot: 0, y: SH.WL, built: true, have: {}, fuel: 0, slots: [], owner: 'Tester', ob: 'struct', r: SH.BUILDS.chest.r }; W.structs.set(st.id, st);
    const count = k => [...W.structs.values()].filter(s => s.ship === k).length;
    console.log('before save: sailboat furn', count(sb.key), 'galleon furn', count(g.key), 'rowboat furn', count(rb.key), 'dock boxes', dock.boxes.length, 'fv', sb.fv, g.fv, rb.fv);
    a.save(); a.stop && a.stop();
    setTimeout(() => {
      const b = S.start({ port: 39771, seed: 5, save: path, log: () => {} });
      setTimeout(() => {
        const W2 = b.world, boats = [...W2.chars.values()].filter(c => c.kind === 'boat');
        for (const bt of boats) console.log('loaded', bt.sp, 'key', !!bt.key, 'fv', bt.fv, 'furn', [...W2.structs.values()].filter(s => s.ship === bt.key).map(s => s.type + (s.user ? '*' : '') + (s.ly != null ? '@ly' + s.ly : '')).join(','), 'extras', JSON.stringify(bt.furn));
        const dk = [...W2.structs.values()].find(s => s.type === 'dock'); console.log('dock lv', dk && dk.lv, 'boxes', dk && dk.boxes.length);
        process.exit(0);
      }, 3000);
    }, 500);
  }, 1500);
}, 3000);
