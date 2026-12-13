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
    case 'hotdog': {
      // a steel cart on two wheels with a striped umbrella; the vendor stands behind it (local -z)
      const steel = 0xc9ccd1;
      mb.span(-0.9, 0.35, -0.5, 0.9, 1.0, 0.5, steel, '');
      mb.span(-0.92, 0.98, -0.52, 0.92, 1.04, 0.52, 0xe8eaee, '');
      mb.box(0, 0.45, 0.505, 1.5, 0.42, 0.01, 0xd63c2f, 'bn');                                    // red front panel
      mb.box(0, 0.5, 0.515, 1.1, 0.3, 0.01, 0xf4d03f, 'bn');                                      // yellow sign
      mb.box(-0.35, 1.04, 0, 0.5, 0.1, 0.4, 0x8a8d92); mb.box(0.35, 1.04, -0.05, 0.42, 0.14, 0.32, 0x6b6e74); // grill and steam tray
      for (let i = 0; i < 4; i++) mb.box(-0.5 + i * 0.1, 1.14, 0.05, 0.05, 0.04, 0.16, 0xc0703a);  // sausages
      mb.box(0.75, 1.04, 0.25, 0.12, 0.2, 0.12, 0xd63c2f); mb.box(0.6, 1.04, 0.25, 0.12, 0.2, 0.12, 0xf1c40f); // ketchup, mustard
      for (const sx of [-1, 1]) { mb.push().at(sx * 0.95, 0.3, 0, 0, 0, Math.PI / 2); mb.prism(0, -0.04, 0, 0.3, 0.3, 0.08, 10, 0x2b2d31); mb.pop(); }
      mb.box(0, 0.05, 0.45, 0.06, 0.3, 0.06, 0x6b6e74);
      mb.prism(0.0, 1.04, 0, 0.03, 0.03, 1.4, 6, 0xd8d8d8);
      // umbrella: alternating red and white panels
      for (let i = 0; i < 10; i++) { const a0 = i / 10 * Math.PI * 2, a1 = (i + 1) / 10 * Math.PI * 2, r = 1.25; mb.tri([0, 2.75, 0], [Math.sin(a1) * r, 2.35, Math.cos(a1) * r], [Math.sin(a0) * r, 2.35, Math.cos(a0) * r], i % 2 ? 0xf7f3ea : 0xd63c2f); mb.tri([0, 2.74, 0], [Math.sin(a0) * r, 2.34, Math.cos(a0) * r], [Math.sin(a1) * r, 2.34, Math.cos(a1) * r], 0x8a2a22); }
      break;
    }
    case 'atm': {
      // a cash machine set into the wall, facing the pavement (local +z)
      mb.span(-0.38, 0, -0.25, 0.38, 1.85, 0.12, 0x3d4a5a, 'b');
      mb.span(-0.42, 1.85, -0.25, 0.42, 2.0, 0.2, 0x2e86c1, 'b');                                  // lit header
      mb.box(0, 1.2, 0.13, 0.42, 0.3, 0.01, 0x7fd0f0, 'bn');                                       // screen
      mb.push().at(0, 0.9, 0.12, 0, -0.5); mb.box(0, 0, 0.05, 0.4, 0.03, 0.18, 0x2b2d31); mb.pop(); // keypad shelf
      mb.box(0.12, 1.05, 0.135, 0.12, 0.02, 0.01, 0x111111, 'bn'); mb.box(0, 0.62, 0.135, 0.3, 0.03, 0.01, 0x111111, 'bn'); // card and cash slots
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

/* ---------- cars ----------
   Each model is a side profile (where the bonnet, roof and boot are along the car), extruded across its width with
   rounded shoulders, wheel arches cut out round the tyres, a glass cabin with pillars, lamps, bumpers, plates and mirrors.
   Cars you can see inside of (the ones in play, not the parked rows) also get seats, a dashboard and a steering wheel. */
const CAR_SHAPES = {
  // body: [z, top y] from the back bumper to the front; cabin: belt line z0..z1, roof z2..z3 at roof height; wheel radius;
  // seats: hip point [x, y, z] for driver, front passenger, rear left, rear right; wheel: steering wheel centre and tilt
  sedan: { body: [[-2.25, 0.6], [-2.22, 0.84], [-2.05, 0.9], [-1.35, 0.93], [0.95, 0.93], [1.25, 0.9], [2.12, 0.8], [2.25, 0.58]], cabin: [-1.3, 1.0, -0.72, 0.28, 1.5], wr: 0.34, sill: 0.3,
    seats: [[0.38, 0.55, -0.1], [-0.38, 0.55, -0.1], [0.4, 0.58, -0.98], [-0.4, 0.58, -0.98]], wheel: [0.38, 0.84, 0.22, 0.4], recline: 0.4, foot: 0.68 },
  hatch: { body: [[-1.95, 0.62], [-1.92, 0.9], [-1.8, 0.96], [0.72, 0.96], [1.0, 0.92], [1.85, 0.82], [1.95, 0.6]], cabin: [-1.82, 0.78, -1.62, 0.05, 1.53], wr: 0.32, sill: 0.3,
    seats: [[0.37, 0.58, -0.15], [-0.37, 0.58, -0.15], [0.38, 0.6, -1.0], [-0.38, 0.6, -1.0]], wheel: [0.37, 0.87, 0.17, 0.4], recline: 0.38, foot: 0.64 },
  coupe: { body: [[-2.15, 0.56], [-2.12, 0.78], [-1.95, 0.84], [-1.25, 0.87], [0.85, 0.87], [1.2, 0.83], [2.05, 0.7], [2.15, 0.52]], cabin: [-1.22, 0.9, -0.5, 0.06, 1.36], wr: 0.34, sill: 0.26,
    seats: [[0.38, 0.44, -0.18], [-0.38, 0.44, -0.18], [0.36, 0.48, -0.95], [-0.36, 0.48, -0.95]], wheel: [0.38, 0.72, 0.15, 0.5], recline: 0.45, foot: 0.74 },
  van: { body: [[-2.45, 0.66], [-2.43, 1.02], [1.5, 1.02], [1.75, 1.0], [2.35, 0.94], [2.45, 0.64]], cabin: [-2.4, 1.52, -2.36, 0.86, 2.06], wr: 0.36, sill: 0.34,
    seats: [[0.42, 0.9, 0.78], [-0.42, 0.9, 0.78], [0.42, 0.92, -0.35], [-0.42, 0.92, -0.35]], wheel: [0.42, 1.2, 1.12, 0.65], recline: 0.15, foot: 0.55 }
};
const carShape = t => CAR_SHAPES[CITY.CAR_TYPES[t].k];
// height of the body's top edge at z along a car
function carTopAt(K, zz) { const B = K.body; for (let i = 1; i < B.length; i++) if (zz <= B[i][0]) { const a = B[i - 1], b = B[i], k = (zz - a[0]) / (b[0] - a[0] || 1); return a[1] + (b[1] - a[1]) * k; } return B[B.length - 1][1]; }

function carMesh(mb, gl, x, y, z, yaw, t, col, noWheels, inside) {
  const T = CITY.CAR_TYPES[t], K = carShape(t), w = T.w, l = T.l, hw = w / 2;
  const dark = shade(col, 0.55), trimC = 0x2b2d31, chrome = 0xb8bcc2, sill = K.sill, wr = K.wr;
  const wb = l / 2 - (T.k === 'van' ? 0.72 : 0.78), wheels = [-wb, wb];
  mb.reset(); gl.reset();
  mb.push().at(x, y, z, yaw); gl.push().at(x, y, z, yaw);
  // top of the body at any point along the car
  const B = K.body;
  const topAt = zz => { for (let i = 1; i < B.length; i++) if (zz <= B[i][0]) { const a = B[i - 1], b = B[i], k = (zz - a[0]) / (b[0] - a[0] || 1); return a[1] + (b[1] - a[1]) * k; } return B[B.length - 1][1]; };
  // the bottom edge of the side: the sill, curving up over each wheel
  const archR = wr + 0.07;
  const botAt = zz => { for (const c of wheels) { const d = zz - c; if (Math.abs(d) < archR) return Math.max(sill, wr + Math.sqrt(archR * archR - d * d)); } return sill; };
  // sample points along the car: the profile corners plus close steps round the arches
  const zs = new Set(B.map(p => p[0]));
  for (const c of wheels) for (let k = -6; k <= 6; k++) zs.add(c + archR * k / 6);
  const Z = [...zs].filter(v => v >= -l / 2 && v <= l / 2).sort((a, b) => a - b);
  const ch = 0.09; // rounded shoulder: the top edge is pulled in and down a little
  for (let i = 0; i < Z.length - 1; i++) {
    const z0 = Z[i], z1 = Z[i + 1], t0 = topAt(z0), t1 = topAt(z1), b0 = botAt(z0), b1 = botAt(z1);
    for (const sx of [1, -1]) {
      const X = sx * hw, Xi = sx * (hw - ch);
      // side panel
      if (sx < 0) mb.quad([X, b0, z0], [X, b1, z1], [X, t1 - ch * 0.6, z1], [X, t0 - ch * 0.6, z0], col);
      else mb.quad([X, b1, z1], [X, b0, z0], [X, t0 - ch * 0.6, z0], [X, t1 - ch * 0.6, z1], col);
      // shoulder
      if (sx < 0) mb.quad([X, t0 - ch * 0.6, z0], [X, t1 - ch * 0.6, z1], [Xi, t1, z1], [Xi, t0, z0], shade(col, 1.06));
      else mb.quad([X, t1 - ch * 0.6, z1], [X, t0 - ch * 0.6, z0], [Xi, t0, z0], [Xi, t1, z1], shade(col, 1.06));
      // a dark rocker strip along the bottom, and the wheel well above the tyre
      if (b0 === sill && b1 === sill) { if (sx < 0) mb.quad([X + 0.005, sill, z0], [X + 0.005, sill, z1], [X + 0.005, sill + 0.08, z1], [X + 0.005, sill + 0.08, z0], dark); else mb.quad([X - 0.005, sill, z1], [X - 0.005, sill, z0], [X - 0.005, sill + 0.08, z0], [X - 0.005, sill + 0.08, z1], dark); }
      else { if (sx < 0) mb.quad([X, b1, z1], [X, b0, z0], [X - 0.32, b0, z0], [X - 0.32, b1, z1], 0x1d1e22); else mb.quad([X, b0, z0], [X, b1, z1], [X + 0.32, b1, z1], [X + 0.32, b0, z0], 0x1d1e22); }
    }
    // the top (bonnet, roof line under the cabin, boot)
    mb.quad([-(hw - ch), t0, z0], [-(hw - ch), t1, z1], [hw - ch, t1, z1], [hw - ch, t0, z0], col);
    // underside
    mb.quad([-hw, sill, z0], [hw, sill, z0], [hw, sill, z1], [-hw, sill, z1], 0x1d1e22);
  }
  // nose and tail
  const zf = l / 2, zr = -l / 2, tf = topAt(zf), tr = topAt(zr);
  mb.quad([-hw, sill, zf], [hw, sill, zf], [hw, tf - ch * 0.6, zf], [-hw, tf - ch * 0.6, zf], col);
  mb.quad([-hw, tf - ch * 0.6, zf], [hw, tf - ch * 0.6, zf], [hw - ch, tf, zf], [-(hw - ch), tf, zf], shade(col, 1.06));
  mb.quad([hw, sill, zr], [-hw, sill, zr], [-hw, tr - ch * 0.6, zr], [hw, tr - ch * 0.6, zr], col);
  mb.quad([hw, tr - ch * 0.6, zr], [-hw, tr - ch * 0.6, zr], [-(hw - ch), tr, zr], [hw - ch, tr, zr], shade(col, 1.06));
  // bumpers, grille, plates
  mb.box(0, sill - 0.02, zf - 0.04, w + 0.02, 0.24, 0.16, trimC); mb.box(0, sill - 0.02, zr + 0.04, w + 0.02, 0.24, 0.16, trimC);
  mb.box(0, sill + 0.27, zf + 0.005, w * 0.42, 0.17, 0.02, 0x1b1c20, 'bn');
  mb.box(0, sill + 0.02, zf + 0.05, 0.52, 0.12, 0.01, 0xf4f4f0, 'bn'); mb.box(0, sill + 0.34, zr - 0.012, 0.52, 0.12, 0.01, 0xf4f4f0, 'bs');
  // lamps (the glowing faces are separate meshes on cars in play; parked ones get painted lenses)
  const ly = carTopAt(K, zf - 0.06) - 0.13, ty = carTopAt(K, zr + 0.06) - 0.13;
  for (const sx of [-1, 1]) { mb.box(sx * (hw - 0.3), ly, zf - 0.03, 0.4, 0.12, 0.08, 0xe8e4d4, 'bn'); mb.box(sx * (hw - 0.26), ty, zr + 0.03, 0.36, 0.12, 0.08, 0xb02a22, 'bs'); }
  // door seams and handles
  const [c0, c1, r0, r1, rh] = K.cabin, belt = topAt((c0 + c1) / 2);
  const doors = T.k === 'coupe' ? [c1 - 0.05, c0 + 0.1] : T.k === 'van' ? [c1 - 0.05, c1 - 1.0, c0 + 0.6] : [c1 - 0.05, (c0 + c1) / 2 - 0.05, c0 + 0.15];
  for (const sx of [1, -1]) for (const dz of doors) {
    const X = sx * (hw + 0.004), b = botAt(dz);
    if (sx < 0) mb.quad([X, b + 0.02, dz - 0.012], [X, b + 0.02, dz + 0.012], [X, belt - 0.06, dz + 0.012], [X, belt - 0.06, dz - 0.012], dark); else mb.quad([X, b + 0.02, dz + 0.012], [X, b + 0.02, dz - 0.012], [X, belt - 0.06, dz - 0.012], [X, belt - 0.06, dz + 0.012], dark);
  }
  for (const sx of [1, -1]) for (const dz of doors.slice(0, -1)) mb.box(sx * (hw + 0.012), belt - 0.18, dz - 0.25, 0.025, 0.04, 0.14, chrome);
  // cabin: glass all round, painted pillars over it, the roof
  const bw = hw - 0.07, rw = hw - (T.k === 'van' ? 0.1 : 0.22);
  const glassC = PAL.glassDark;
  for (const sx of [1, -1]) {
    const P = [[sx * bw, belt, c0], [sx * bw, belt, c1], [sx * rw, rh, r1], [sx * rw, rh, r0]];
    if (sx < 0) gl.quad(P[0], P[1], P[2], P[3], glassC); else gl.quad(P[1], P[0], P[3], P[2], glassC);
  }
  gl.quad([-bw, belt, c1], [bw, belt, c1], [rw, rh, r1], [-rw, rh, r1], glassC);           // windscreen
  gl.quad([bw, belt, c0], [-bw, belt, c0], [-rw, rh, r0], [rw, rh, r0], glassC);           // rear window
  mb.quad([-rw, rh, r0], [-rw, rh, r1], [rw, rh, r1], [rw, rh, r0], col);                // roof
  mb.quad([-rw, rh, r0], [rw, rh, r0], [rw, rh - 0.05, r0 - 0.02], [-rw, rh - 0.05, r0 - 0.02], dark);
  // pillars: A at the windscreen, B in the middle (not on vans), C at the back, sitting just outside the glass
  const pill = (sx, za, zb, wdt) => {
    const o = 0.012, X0 = sx * (bw + o), X1 = sx * (rw + o);
    const a0 = [X0, belt, za - wdt], a1 = [X0, belt, za + wdt], b0 = [X1, rh, zb + wdt], b1 = [X1, rh, zb - wdt];
    if (sx < 0) mb.quad(a0, a1, b0, b1, col); else mb.quad(a1, a0, b1, b0, col);
  };
  for (const sx of [1, -1]) {
    pill(sx, c1 - 0.06, r1 - 0.04, 0.06); pill(sx, c0 + 0.08, r0 + 0.05, T.k === 'hatch' ? 0.16 : 0.09);
    if (T.k !== 'van' && T.k !== 'coupe') { const zm = (c0 + c1) / 2 + 0.1, zt = (r0 + r1) / 2 + 0.06; pill(sx, zm, zt, 0.05); }
  }
  // wing mirrors
  for (const sx of [1, -1]) { mb.box(sx * (hw + 0.09), belt - 0.02, c1 - 0.22, 0.14, 0.11, 0.16, col); mb.box(sx * (hw + 0.161), belt - 0.005, c1 - 0.22, 0.005, 0.08, 0.12, 0x6d8aa8, 'tbnsw'); }
  // wheels (cars in play have their own, so they can turn and steer)
  if (!noWheels) for (const sx of [-1, 1]) for (const wz of wheels) {
    mb.push().at(sx * (hw - 0.17), wr, wz, 0, 0, sx > 0 ? -Math.PI / 2 : Math.PI / 2);
    mb.prism(0, -0.11, 0, wr, wr, 0.22, 10, 0x23242a); mb.prism(0, 0.11, 0, wr * 0.6, wr * 0.6, 0.012, 10, chrome);
    mb.pop();
  }
  // the inside: floor, seats, dashboard, the door cards (so you do not see through the doors from inside)
  if (inside) {
    const I = inside, seatC = 0x3a3d44, dash = 0x26282d;
    I.reset(); I.push().at(x, y, z, yaw);
    I.span(-hw + 0.08, sill - 0.02, c0 + 0.05, hw - 0.08, sill + 0.02, c1, 0x2c2e33, 'b');
    for (const sx of [1, -1]) { const X = sx * (hw - 0.03); if (sx < 0) I.quad([X, sill + 0.05, c1], [X, sill + 0.05, c0], [X, belt, c0], [X, belt, c1], 0x45474e); else I.quad([X, sill + 0.05, c0], [X, sill + 0.05, c1], [X, belt, c1], [X, belt, c0], 0x45474e); }
    I.span(-bw + 0.05, belt - 0.32, c1 - 0.42, bw - 0.05, belt + 0.02, c1 - 0.02, dash, 'b');
    K.seats.forEach((st, i) => {
      if (i >= 2 && T.k === 'coupe') { /* small back bench */ }
      const [sx, sy, sz] = st, cw = 0.48;
      I.box(sx, sy - 0.16, sz + 0.02, cw, 0.12, 0.5, seatC);                     // cushion
      I.push().at(sx, sy - 0.08, sz - 0.24, 0, -K.recline - 0.12);
      I.box(0, 0, 0, cw, 0.62, 0.11, shade(seatC, 1.1));                           // back
      I.box(0, 0.62, 0.0, 0.28, 0.18, 0.1, shade(seatC, 1.1));                     // head rest
      I.pop();
    });
    I.pop();
  }
  mb.pop(); gl.pop();
}

// the steering wheel as its own little mesh, so it can turn; centred on the hub, rim in its local x-y plane
function steeringWheel() {
  const mb = new MB(), r = 0.19, n = 14, c = 0x1d1e22;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; mb.push().at(Math.sin(a) * r, Math.cos(a) * r, 0, 0, 0, -a); mb.box(0, -0.045, 0, 0.03, 0.09, 0.035, c); mb.pop(); }
  mb.box(0, -0.04, 0, 0.09, 0.08, 0.05, 0x303238); mb.box(-0.09, -0.015, 0, 0.18, 0.03, 0.025, c); mb.box(0.09, -0.015, 0, 0.18, 0.03, 0.025, c); mb.box(0, -0.18, 0, 0.03, 0.14, 0.025, c);
  return mb.geometry();
}
