'use strict';
/* ================= CITY: street furniture and cars ================= */
function propMesh(mb, gl, wire, p) {
  const y = CITY.CURB, s = p.s || 1;
  mb.reset(); gl.reset(); wire.reset();
  mb.push().at(p.x, y, p.z, p.yaw);
  gl.push().at(p.x, y, p.z, p.yaw);
  switch (p.k) {
    case 'lamp': {
      mb.prism(0, 0, 0, 0.16, 0.14, 0.4, 6, PAL.darkMetal);
      mb.prism(0, 0.4, 0, 0.09, 0.07, 4.8, 6, 0x6c7078);
      mb.box(0, 5.05, 0.65, 0.08, 0.08, 1.3, 0x6c7078);
      mb.box(0, 4.88, 1.3, 0.34, 0.2, 0.6, 0x4a4e56);
      mb.box(0, 4.86, 1.3, 0.26, 0.03, 0.48, 0x8a8a84, 'tnsew');
      const G = CityView.glow;
      if (G) {
        G.lamp.reset(); G.lamp.push().at(p.x, y, p.z, p.yaw); G.lamp.box(0, 4.855, 1.3, 0.26, 0.03, 0.48, 0xfff3c4, 'tnsew'); G.lamp.pop();
        // a pool of light on the ground under the lamp
        G.pool.reset(); G.pool.push().at(p.x, y, p.z, p.yaw);
        const r = 4.2, n = 10;
        for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2; G.pool.tri([0, 0.03, 1.3], [Math.sin(a1) * r, 0.03, 1.3 + Math.cos(a1) * r], [Math.sin(a0) * r, 0.03, 1.3 + Math.cos(a0) * r], 0xffe2a0); }
        G.pool.pop();
      }
      break;
    }
    case 'light': {
      mb.prism(0, 0, 0, 0.09, 0.08, 3.6, 6, 0x3d4047);
      // one head faces traffic along x, one along z; their lit lamps are separate meshes switched by the signal plan
      for (const [axis, a] of [['x', Math.atan2(p.fx || 1, 0)], ['z', Math.atan2(0, p.fz || 1)]]) {
        mb.push().at(0, 0, 0, a);
        mb.box(0, 2.55, 0.18, 0.34, 0.95, 0.24, 0x2b2d31);
        mb.box(0, 3.25, 0.31, 0.2, 0.18, 0.04, 0x5a2a26); mb.box(0, 2.98, 0.31, 0.2, 0.18, 0.04, 0x5a4e22); mb.box(0, 2.7, 0.31, 0.2, 0.18, 0.04, 0x1f3f2a);
        mb.box(0, 3.45, 0.24, 0.36, 0.05, 0.3, 0x2b2d31);
        mb.pop();
        const G = CityView.glow; if (G) for (const [k, y, col] of [['r', 3.25, 0xff4a3a], ['y', 2.98, 0xffc83a], ['g', 2.7, 0x3aff7a]]) {
          const g = G.tl[axis][k]; g.reset(); g.push().at(p.x, y + CITY.CURB, p.z, a); g.box(0, -0.0, 0.335, 0.19, 0.17, 0.01, col, 'btnew'); g.pop();
        }
      }
      mb.box(0.18, 1.9, 0, 0.12, 0.35, 0.32, 0x2b2d31); // push button box
      break;
    }
    case 'tree': {
      if (p.pit) { mb.span(-0.65, 0.002, -0.65, 0.65, 0.008, 0.65, 0x6e5a45, 'b'); mb.box(0, 0, -0.65, 1.3, 0.05, 0.06, PAL.kerb, 'b'); mb.box(0, 0, 0.65, 1.3, 0.05, 0.06, PAL.kerb, 'b'); }
      const R = CITY.rng((p.x * 73856093) ^ (p.z * 19349663));
      const g = [0x6aa84f, 0x5b9a43, 0x7dbb5a, 0x4f8f3c][Math.floor(R() * 4)], tr = 0x7a5536;
      mb.prism(0, 0, 0, 0.15 * s, 0.1 * s, 2.3 * s, 6, tr);
      mb.ico(0, 2.9 * s, 0, 1.35 * s, g, 1, 0.9, 1);
      mb.ico(0.55 * s, 3.4 * s, 0.2 * s, 0.95 * s, shade(g, 1.08), 1, 0.9, 1);
      mb.ico(-0.45 * s, 3.55 * s, -0.25 * s, 0.85 * s, shade(g, 0.92), 1, 0.9, 1);
      if (p.park) mb.ico(0.1 * s, 4.1 * s, 0.1 * s, 0.75 * s, shade(g, 1.12), 1, 0.9, 1);
      break;
    }
    case 'hydrant': {
      const r = 0xd63c2f;
      mb.prism(0, 0, 0, 0.17, 0.17, 0.08, 6, shade(r, 0.8));
      mb.prism(0, 0.08, 0, 0.13, 0.12, 0.5, 6, r);
      mb.prism(0, 0.58, 0, 0.15, 0.15, 0.05, 6, shade(r, 0.8));
      mb.ico(0, 0.66, 0, 0.12, r, 1, 0.7, 1);
      mb.box(0.15, 0.36, 0, 0.12, 0.12, 0.12, shade(r, 0.85)); mb.box(-0.15, 0.36, 0, 0.12, 0.12, 0.12, shade(r, 0.85));
      break;
    }
    case 'bin': mb.prism(0, 0, 0, 0.27, 0.3, 0.88, 8, 0x2f6b45); mb.prism(0, 0.88, 0, 0.32, 0.3, 0.07, 8, 0x255538); break;
    case 'bench': {
      const wood = 0xa0703c, leg = 0x3a3d44;
      for (const x of [-0.75, 0.75]) { mb.box(x, 0, 0, 0.08, 0.45, 0.5, leg); mb.box(x, 0.45, -0.22, 0.08, 0.45, 0.08, leg); }
      for (const z of [-0.18, 0, 0.18]) mb.box(0, 0.45, z, 1.75, 0.05, 0.14, wood);
      for (const yy of [0.62, 0.78]) mb.box(0, yy, -0.25, 1.75, 0.12, 0.05, wood);
      break;
    }
    case 'dumpster': {
      const c = p.c || 0x2f7d4a;
      mb.taper(0, 0.18, 0, 1.9, 1.1, 2.0, 1.25, 1.0, c);
      mb.push().at(0, 1.18, -0.62, 0, -0.12); mb.box(0, 0, 0.62, 2.05, 0.06, 1.3, shade(c, 0.75)); mb.pop();
      for (const [x, z] of [[-0.8, -0.4], [0.8, -0.4], [-0.8, 0.4], [0.8, 0.4]]) mb.box(x, 0, z, 0.14, 0.18, 0.14, 0x222226);
      break;
    }
    case 'planter': mb.box(0, 0, 0, 1.4 * s, 0.6, 1.4 * s, 0xbdb8ae); mb.span(-0.62 * s, 0.6, -0.62 * s, 0.62 * s, 0.62, 0.62 * s, 0x6e5a45, 'b'); mb.ico(0, 0.95, 0, 0.6 * s, 0x5b9a43, 1, 0.8, 1); break;
    case 'hoop': {
      const m = 0x4a4e55;
      mb.prism(0, 0, -0.6, 0.11, 0.09, 3.3, 6, m);
      mb.box(0, 3.0, -0.3, 0.1, 0.1, 0.6, m);
      mb.box(0, 2.75, 0.02, 1.8, 1.05, 0.06, 0xf4f4f4);
      mb.box(0, 2.95, 0.06, 0.6, 0.45, 0.02, 0xd63c2f); mb.box(0, 3.0, 0.07, 0.5, 0.35, 0.02, 0xf4f4f4);
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; mb.box(Math.sin(a) * 0.23, 2.98, 0.3 + Math.cos(a) * 0.23, 0.07, 0.03, 0.07, 0xe67e22); }
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; mb.box(Math.sin(a) * 0.17, 2.7, 0.3 + Math.cos(a) * 0.17, 0.015, 0.28, 0.015, 0xf2f2f2); }
      break;
    }
    case 'fence': {
      const L = p.len, h = p.tall ? 3 : 1.2, n = Math.max(1, Math.round(L / 2.5)), m = 0x6f747c;
      for (let i = 0; i <= n; i++) mb.prism(-L / 2 + i * L / n, 0, 0, 0.05, 0.05, h, 6, m);
      mb.box(0, h - 0.06, 0, L, 0.06, 0.06, m); mb.box(0, 0.08, 0, L, 0.05, 0.05, m);
      wire.push().at(p.x, y, p.z, p.yaw);
      wire.quad([-L / 2, 0.05, 0], [L / 2, 0.05, 0], [L / 2, h - 0.05, 0], [-L / 2, h - 0.05, 0], 0x9aa0a6);
      wire.pop();
      break;
    }
    case 'fountain': {
      const st = 0xd0cabf;
      mb.prism(0, 0, 0, 2.7, 2.7, 0.65, 8, st, shade(st, 0.9));
      gl.prism(0, 0.1, 0, 2.4, 2.4, 0.48, 8, 0x5fb8d8, 0x6fc4e2);
      mb.prism(0, 0.5, 0, 0.35, 0.28, 1.4, 8, st);
      mb.prism(0, 1.9, 0, 0.5, 1.0, 0.3, 8, st);
      gl.prism(0, 2.18, 0, 0.85, 0.85, 0.04, 8, 0x6fc4e2);
      gl.ico(0, 2.5, 0, 0.25, 0xbfe6f5, 0.6, 1.4, 0.6);
      break;
    }
  }
  mb.pop(); gl.pop();
}

// a chunky toy car: body, glass cabin with a painted roof, wheels, lights, bumpers
function carMesh(mb, gl, x, y, z, yaw, t, col, noWheels) {
  const T = CITY.CAR_TYPES[t], w = T.w, l = T.l;
  mb.reset(); gl.reset();
  mb.push().at(x, y, z, yaw); gl.push().at(x, y, z, yaw);
  const tire = 0x23242a, rim = 0xb5b8bd, wb = l / 2 - 0.78;
  if (!noWheels) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    mb.push().at(sx * (w / 2 - 0.2), 0.34, sz * wb, 0, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2); // local +y points out of the car
    mb.prism(0, -0.12, 0, 0.34, 0.34, 0.24, 8, tire);
    mb.prism(0, 0.12, 0, 0.2, 0.2, 0.012, 8, rim);
    mb.pop();
  }
  const van = T.k === 'van', coupe = T.k === 'coupe', hatch = T.k === 'hatch';
  const by = 0.3, bh = van ? 0.75 : 0.55;
  mb.taper(0, by, 0, w, l, w - 0.06, l - 0.2, bh, col);
  // wheel arches read as darker bands along the sill
  mb.box(0, by, 0, w + 0.02, 0.12, l - 0.1, shade(col, 0.55), 'b');
  const top = by + bh;
  let cl, cz, ch, sl;
  if (van) { cl = l * 0.8; cz = -0.2; ch = 0.85; sl = 0.3; } else if (coupe) { cl = l * 0.45; cz = -0.25; ch = 0.5; sl = 0.5; } else if (hatch) { cl = l * 0.55; cz = -0.3; ch = 0.62; sl = 0.35; } else { cl = l * 0.48; cz = -0.2; ch = 0.6; sl = 0.45; }
  gl.taper(0, top, cz, w - 0.14, cl, w - 0.32, cl - sl * 2 + (van ? 0.2 : 0), ch, PAL.glassDark);
  mb.taper(0, top + ch, cz, w - 0.3, cl - sl * 2 + (van ? 0.2 : 0) - 0.02, w - 0.36, cl - sl * 2 + (van ? 0.16 : -0.06), 0.07, col);
  // pillars between the windows
  for (const sx of [-1, 1]) mb.box(sx * (w / 2 - 0.12), top, cz, 0.05, ch * 0.98, 0.08, col, 'b');
  // lights and bumpers
  for (const sx of [-1, 1]) { mb.box(sx * (w / 2 - 0.3), top - 0.25, l / 2 - 0.02, 0.4, 0.15, 0.06, 0xfff2c0, 'b'); mb.box(sx * (w / 2 - 0.25), top - 0.25, -l / 2 + 0.02, 0.35, 0.14, 0.06, 0xd63031, 'b'); }
  mb.box(0, 0.24, l / 2 + 0.02, w - 0.1, 0.2, 0.12, 0x8a8d92); mb.box(0, 0.24, -l / 2 - 0.02, w - 0.1, 0.2, 0.12, 0x8a8d92);
  mb.box(0, top - 0.42, l / 2 + 0.01, w * 0.45, 0.14, 0.04, 0x2b2d31, 'b'); // grille
  for (const sx of [-1, 1]) mb.box(sx * (w / 2 + 0.05), top + 0.1, cz + cl / 2 - 0.15, 0.1, 0.08, 0.16, col); // mirrors
  mb.pop(); gl.pop();
}
