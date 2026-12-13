/* ================= GRAPHICS =================
   The look of the world, all made in code (the game ships no picture or model files):
   - surface pictures drawn on canvases at start-up (ground, bark, thatch, stone, timber, leaves), each with a matching bump map
   - a fine grain and bump on every plain painted surface, and a soft edge light that lifts figures off the ground
   - leaf-spray canopies, bark trunks, rounded limbs, grass and ferns */
const GX = {
  rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; },
  cvs(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; },
  stroke(x, c, x0, y0, x1, y1, w) { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); },
  _t: {}, _g: {}, _m: {},
  /* a colour picture and its bump map, drawn together: draw(colourCtx, heightCtx, size, rnd) */
  pair(n, seed, draw, strength) {
    const a = this.cvs(n), h = this.cvs(n), xa = a.getContext('2d'), xh = h.getContext('2d'); xh.fillStyle = '#808080'; xh.fillRect(0, 0, n, n); draw(xa, xh, n, this.rng(seed));
    const hd = xh.getImageData(0, 0, n, n).data, nc = this.cvs(n), xn = nc.getContext('2d'), id = xn.createImageData(n, n), d = id.data, H = (x, y) => hd[(((y + n) % n) * n + ((x + n) % n)) * 4] / 255;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength, l = Math.hypot(dx, dy, 1), k = (y * n + x) * 4; d[k] = (-dx / l * 0.5 + 0.5) * 255; d[k + 1] = (dy / l * 0.5 + 0.5) * 255; d[k + 2] = (1 / l * 0.5 + 0.5) * 255; d[k + 3] = 255; }
    xn.putImageData(id, 0, 0);
    const T = (c, colour) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (!colour) t.encoding = THREE.LinearEncoding; return t; };
    return { map: T(a, true), normalMap: T(nc, false) };
  },
  tex(name) {
    if (this._t[name]) return this._t[name]; const S = this.stroke; let t;
    const bark = (base, dark, light, birch) => (a, h, n, r) => {
      a.fillStyle = base; a.fillRect(0, 0, n, n); h.fillStyle = '#909090'; h.fillRect(0, 0, n, n);
      if (birch) { for (let i = 0; i < 90; i++) { const x = r() * n, y = r() * n, w = 8 + r() * 34; a.fillStyle = `rgba(40,36,32,${0.5 + r() * 0.4})`; a.fillRect(x, y, w, 2 + r() * 5); h.fillStyle = 'rgba(40,40,40,0.8)'; h.fillRect(x, y, w, 3 + r() * 4); } for (let i = 0; i < 500; i++) S(a, 'rgba(150,145,130,0.25)', r() * n, r() * n, r() * n, r() * n, 0.5); return; }
      for (let i = 0; i < 520; i++) { const x = r() * n, y = r() * n, L = 20 + r() * 90, wob = (r() - 0.5) * 8, w = 1.5 + r() * 4, d = r() < 0.55; for (const ox of [0, n, -n]) for (const oy of [0, n, -n]) { S(a, d ? dark : light, x + ox, y + oy, x + ox + wob, y + oy + L, w); S(h, d ? 'rgba(20,20,20,0.75)' : 'rgba(230,230,230,0.6)', x + ox, y + oy, x + ox + wob, y + oy + L, w + 1); } }
    };
    if (name === 'ground') t = this.pair(512, 11, (a, h, n, r) => {
      a.fillStyle = '#c9c9c0'; a.fillRect(0, 0, n, n);
      for (let i = 0; i < 260; i++) { const x = r() * n, y = r() * n, R = 14 + r() * 46, g = 150 + r() * 90 | 0, e = 0.5 + r() * 0.5, ro = r() * 3; for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) { a.fillStyle = `rgba(${g},${g},${g - 12},0.16)`; a.beginPath(); a.ellipse(x + ox, y + oy, R, R * e, ro, 0, 7); a.fill(); } }
      for (let i = 0; i < 26000; i++) { const x = r() * n, y = r() * n, L = 3 + r() * 7, an = -1.57 + (r() - 0.5) * 1.6, g = 120 + r() * 135 | 0, w = 0.8 + r() * 1.2; S(a, `rgba(${g - 8},${g},${g - 30},0.55)`, x, y, x + Math.cos(an) * L, y + Math.sin(an) * L, w); const hh = 90 + r() * 165 | 0; S(h, `rgba(${hh},${hh},${hh},0.6)`, x, y, x + Math.cos(an) * L, y + Math.sin(an) * L, w + 0.6); }
      for (let i = 0; i < 500; i++) { const x = r() * n, y = r() * n, R = 1 + r() * 2.6; a.fillStyle = r() < 0.5 ? 'rgba(120,105,80,0.7)' : 'rgba(215,205,170,0.6)'; a.beginPath(); a.arc(x, y, R, 0, 7); a.fill(); h.fillStyle = 'rgba(235,235,235,0.9)'; h.beginPath(); h.arc(x, y, R, 0, 7); h.fill(); }
    }, 2.2);
    else if (name === 'bark') t = this.pair(256, 21, bark('#5b4634', 'rgba(38,28,20,0.6)', 'rgba(128,104,78,0.45)'), 3.0);
    else if (name === 'birch') t = this.pair(256, 22, bark('#d2cdbf', '', '', true), 1.6);
    else if (name === 'wood') t = this.pair(256, 23, bark('#4a3524', 'rgba(30,21,14,0.5)', 'rgba(98,74,50,0.4)'), 1.6);
    else if (name === 'thatch') t = this.pair(512, 31, (a, h, n, r) => {
      a.fillStyle = '#9a8656'; a.fillRect(0, 0, n, n);
      for (let b = 0; b < 6; b++) { const y0 = b * n / 6; for (let i = 0; i < 2600; i++) { const x = r() * n, y = y0 + r() * (n / 6) * 1.25, L = 18 + r() * 46, sh = (y - y0) / (n / 6), g = 0.62 + 0.5 * sh + (r() - 0.5) * 0.3, c = [176 * g | 0, 150 * g | 0, 96 * g | 0], gr = r() < 0.16, wb = (r() - 0.5) * 5; S(a, gr ? `rgba(${c[1]},${c[1]},${c[1] - 8},0.75)` : `rgba(${c[0]},${c[1]},${c[2]},0.85)`, x, y, x + wb, y + L, 1 + r() * 1.5); const hh = 60 + 170 * sh * (0.7 + r() * 0.3) | 0; S(h, `rgba(${hh},${hh},${hh},0.8)`, x, y, x + wb, y + L, 2); }
        a.fillStyle = 'rgba(40,30,14,0.4)'; a.fillRect(0, y0 - 3, n, 7); h.fillStyle = 'rgba(0,0,0,0.85)'; h.fillRect(0, y0 - 4, n, 8); }
    }, 3.0);
    else if (name === 'stone') t = this.pair(256, 41, (a, h, n, r) => {
      a.fillStyle = '#4c4840'; a.fillRect(0, 0, n, n); h.fillStyle = '#202020'; h.fillRect(0, 0, n, n);
      for (let row = 0; row < 4; row++) { let x = -r() * 40; while (x < n) { const w = 38 + r() * 46, g = 112 + r() * 58 | 0; a.fillStyle = `rgb(${g},${g - 4},${g - 12})`; a.fillRect(x + 3, row * 64 + 3, w - 6, 58); h.fillStyle = `rgb(${190 + r() * 60 | 0},200,200)`; h.fillRect(x + 4, row * 64 + 4, w - 8, 56); for (let i = 0; i < 14; i++) { a.fillStyle = `rgba(0,0,0,${r() * 0.12})`; a.fillRect(x + 3 + r() * (w - 12), row * 64 + 3 + r() * 50, 4 + r() * 10, 3 + r() * 8); } x += w; } }
    }, 2.4);
    else if (name === 'detail') {
      // grain for plain painted surfaces: red = fine grain, green = broad blotches (both tile)
      const n = 256, c = this.cvs(n), x = c.getContext('2d'), id = x.createImageData(n, n), d = id.data, lat = (p, s) => { const R = this.rng(s), a = new Float32Array(p * p); for (let i = 0; i < a.length; i++) a[i] = R(); return a; };
      const oct = [[8, lat(8, 1)], [16, lat(16, 2)], [32, lat(32, 3)], [64, lat(64, 4)], [128, lat(128, 5)]], sm = t => t * t * (3 - 2 * t);
      const N = (o, u, v) => { const [p, a] = oct[o], fx = u * p, fy = v * p, ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy), i0 = ix % p, i1 = (ix + 1) % p, j0 = iy % p, j1 = (iy + 1) % p; return (a[j0 * p + i0] * (1 - tx) + a[j0 * p + i1] * tx) * (1 - ty) + (a[j1 * p + i0] * (1 - tx) + a[j1 * p + i1] * tx) * ty; };
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = i / n, v = j / n, k = (j * n + i) * 4; d[k] = 255 * (N(2, u, v) * 0.28 + N(3, u, v) * 0.36 + N(4, u, v) * 0.36); d[k + 1] = 255 * (N(0, u, v) * 0.55 + N(1, u, v) * 0.45); d[k + 2] = 128; d[k + 3] = 255; }
      x.putImageData(id, 0, 0); t = new THREE.CanvasTexture(c); t.encoding = THREE.LinearEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    } else if (name === 'blob') {
      const c = this.cvs(64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); t = new THREE.CanvasTexture(c);
    } else if (name === 'glowdot') {
      const c = this.cvs(64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 1, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); t = new THREE.CanvasTexture(c);
    } else if (name === 'pool') {
      const c = this.cvs(64), x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 3, 32, 32, 31); g.addColorStop(0, 'rgba(8,14,6,0.5)'); g.addColorStop(0.6, 'rgba(8,14,6,0.28)'); g.addColorStop(1, 'rgba(8,14,6,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); t = new THREE.CanvasTexture(c);
    }
    return (this._t[name] = t);
  },
  /* eight rune glyphs in a row: a stave with branches, cut on a small lattice, with a soft glow round each stroke */
  runeTex() {
    if (this._t.runes) return this._t.runes; const c = this.cvs(512), x = c.getContext('2d'), r = this.rng(88); c.height = 64;
    for (let g = 0; g < 8; g++) { const ox = g * 64, P = (i, j) => [ox + 16 + i * 16, 8 + j * 12], segs = [[P(1, 0), P(1, 4)]]; const n = 2 + (r() * 2 | 0);
      for (let k = 0; k < n; k++) { const j0 = r() * 4 | 0, sd = r() < 0.5 ? 0 : 2, j1 = Math.max(0, Math.min(4, j0 + (r() < 0.5 ? -1 : 1) * (1 + (r() * 2 | 0)))); segs.push([P(1, j0), P(sd, j1)]); if (r() < 0.35) segs.push([P(sd, j1), P(1, Math.max(0, Math.min(4, j1 + (j1 > j0 ? 1 : -1))))]); }
      for (const pass of [[9, 'rgba(255,255,255,0.16)'], [5, 'rgba(255,255,255,0.4)'], [2.4, 'rgba(255,255,255,1)']]) { x.lineCap = 'round'; for (const [a, b] of segs) this.stroke(x, pass[1], a[0], a[1], b[0], b[1], pass[0]); } }
    const t = new THREE.CanvasTexture(c); return (this._t.runes = t);
  },
  runeGeo(k) { const key = 'rune' + k; if (this._g[key]) return this._g[key]; const g = new THREE.PlaneGeometry(0.2, 0.2), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setX(i, (k + u.getX(i)) / 8); return (this._g[key] = g); },
  /* a spray of leaves (or a bough of needles) with see-through gaps */
  leafTex(seed, cols, needle) {
    const n = 256, c = this.cvs(n), x = c.getContext('2d'), r = this.rng(seed), S = this.stroke;
    if (needle) for (let b = 0; b < 5; b++) { const y = n * (0.14 + b * 0.18), x0 = 6, x1 = n - 10 - r() * 30; S(x, needle === 2 ? `rgba(${cols[0][0]},${cols[0][1]},${cols[0][2]},1)` : 'rgba(60,44,30,1)', x0, y, x1, y + (r() - 0.5) * 14, 3); for (let i = 0; i < 150; i++) { const t = r(), px = x0 + (x1 - x0) * t, L = 12 + r() * 16, s = r() < 0.5 ? -1 : 1, cc = cols[r() * cols.length | 0]; S(x, `rgba(${cc[0]},${cc[1]},${cc[2]},1)`, px, y, px + 6 + r() * 8, y + s * L, 2.2); } }
    else for (let i = 0; i < 520; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * n * 0.45, px = n / 2 + Math.cos(a) * d, py = n / 2 + Math.sin(a) * d, L = 6.5 + r() * 5.5, W = L * (0.42 + r() * 0.2), cc = cols[r() * cols.length | 0], k = 0.5 + (i / 520) * 0.5; x.save(); x.translate(px, py); x.rotate(r() * 6.283); x.fillStyle = `rgba(${cc[0] * k | 0},${cc[1] * k | 0},${cc[2] * k | 0},1)`; x.beginPath(); x.ellipse(0, 0, L, W, 0, 0, 7); x.fill(); x.strokeStyle = 'rgba(0,0,0,0.22)'; x.lineWidth = 0.8; x.beginPath(); x.moveTo(-L, 0); x.lineTo(L, 0); x.stroke(); x.restore(); }
    // the gaps keep the leaf colour (only their alpha is zero), so sprays far away thin out instead of gaining a black rim
    const id = x.getImageData(0, 0, n, n), d = id.data, av = [0, 0, 0]; for (const cc of cols) for (let k = 0; k < 3; k++) av[k] += cc[k] * 0.8 / cols.length;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 250) { const al = d[i + 3] / 255; d[i] = d[i] * al + av[0] * (1 - al); d[i + 1] = d[i + 1] * al + av[1] * (1 - al); d[i + 2] = d[i + 2] * al + av[2] * (1 - al); }
    const t = new THREE.DataTexture(new Uint8Array(d.buffer), n, n, THREE.RGBAFormat); t.encoding = THREE.sRGBEncoding; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
  },
  /* leaves are lit from the outside of the canopy on both faces, so a spray seen from behind is not black */
  noFlip(sh) { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/normal = normal \* [^;]+;/, '')); },
  /* leaves and grass move with the wind: gusts roll across the land as waves, and every spray rustles a little on its own.
     sway = [how far the top moves (m), the height where it starts, 1 / the height it takes to reach full sway]. decid: turns with the seasons and thins in winter. */
  windMat(m, sway, decid, snowAll) {
    const U = { gfxWind: GFX.uWind, gfxTime: GFX.uTime, gfxSway: { value: new THREE.Vector3(sway[0], sway[1], sway[2]) }, gfxLeaf: decid ? GFX.uLeaf : GFX.uWhite, gfxBare: decid ? GFX.uBare : GFX.uZero, gfxSnow: GFX.uSnow, gfxSnowAll: { value: snowAll ? 1 : 0 } };
    m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U); GX.noFlip(sh);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', 'uniform vec3 gfxWind; uniform float gfxTime; uniform vec3 gfxSway; varying float vGfxUp;\n#include <common>').replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 gO = vec3(0.0);
        #ifdef USE_INSTANCING
          gO = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          gO = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #endif
        float gh = clamp((position.y - gfxSway.y) * gfxSway.z, 0.0, 1.0), gph = dot(gO.xz, gfxWind.xy) * 0.22 - gfxTime * 1.3;
        float gw = (sin(gph) * 0.6 + sin(gph * 2.7 + 1.3) * 0.25 + 0.55) * gfxWind.z, gr = sin(gfxTime * 5.3 + position.x * 3.1 + position.z * 2.3 + gO.x) * 0.25 * gfxWind.z;
        vec3 gd = vec3(gfxWind.x, 0.0, gfxWind.y) * (gw * gfxSway.x * gh * gh) + vec3(gr, gr * 0.5, -gr) * gfxSway.x * 0.18 * gh;
        #ifdef USE_INSTANCING
          mat3 gM = mat3(instanceMatrix); transformed += (gd * gM) / dot(gM[0], gM[0]);
        #else
          transformed += gd;
        #endif
        vGfxUp = normal.y; }`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', 'uniform vec3 gfxLeaf; uniform float gfxBare; uniform float gfxSnow; uniform float gfxSnowAll; varying float vGfxUp;\n#include <common>').replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb *= gfxLeaf;
      #ifdef USE_MAP
        if (gfxBare > 0.0 && fract(sin(dot(floor(vUv * 5.0), vec2(12.9898, 78.233))) * 43758.5453) < gfxBare) discard;
      #endif`).replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.54, 0.62), gfxSnow * mix(0.8 * smoothstep(0.15, 0.75, vGfxUp), 0.62, gfxSnowAll));`); };
    return m;
  },
  leafMat(key, seed, cols, needle, sway, decid) {
    if (this._m[key]) return this._m[key]; const tex = this.leafTex(seed, cols, needle);
    const m = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.88 }); this.windMat(m, sway || [0.2, 2.0, 0.25], !!decid);
    m.userData.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.32 }); return (this._m[key] = m);
  },
  pbr(name, extra) { const t = this.tex(name); return new THREE.MeshStandardMaterial(Object.assign({ map: t.map, normalMap: t.normalMap, roughness: 0.95 }, extra || {})); },
  /* ---------- shapes ---------- */
  merge(gs) {
    let n = 0; const parts = gs.map(g => { const q = g.index ? g.toNonIndexed() : g; n += q.attributes.position.count; return q; }); const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 3).fill(1); let o = 0, col = false;
    for (const q of parts) { const A = q.attributes, c = A.position.count; P.set(A.position.array.subarray(0, c * 3), o * 3); if (A.normal) N.set(A.normal.array.subarray(0, c * 3), o * 3); if (A.uv) U.set(A.uv.array.subarray(0, c * 2), o * 2); if (A.color) { C.set(A.color.array.subarray(0, c * 3), o * 3); col = true; } o += c; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); if (col) g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.computeBoundingSphere(); return g;
  },
  geo(P, N, U, C) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); if (U) g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); if (C) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeBoundingSphere(); return g; },
  uvScale(g, su, sv, swap) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) { const a = u.getX(i), b = u.getY(i); u.setXY(i, (swap ? b : a) * su, (swap ? a : b) * sv); } return g; },
  /* a rounded, tapered limb in the space a w x h x d box took: r0 at the start of the bone, r1 at its end */
  limb(w, h, d, r0, r1, ext) {
    const key = 'l' + [w, h, d, r0, r1, ext].join(); if (this._g[key]) return this._g[key]; const pts = [], cap = Math.min(0.5, h * 0.32), n = 3, y0 = -h / 2 - ext, y1 = h / 2 + ext;
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0001, r0 * Math.cos(a)), y0 + cap * (1 + Math.sin(a)))); }
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0001, r1 * Math.cos(a)), y1 - cap + cap * Math.sin(a))); }
    const g = new THREE.LatheGeometry(pts, 10); g.scale(w / 2, 1, d / 2); g.computeVertexNormals(); return (this._g[key] = g);
  },
  trunk(h, r0, r1, bend, vrep) {
    const g = new THREE.CylinderGeometry(r1, r0, h, 8, 5); g.translate(0, h / 2, 0); const p = g.attributes.position, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const a = Math.atan2(z, x), f = 1 + 1.1 * Math.exp(-y * 2.4) * (0.55 + 0.45 * Math.sin(a * 4)); x *= f; z *= f; x += bend * Math.sin(y / h * 2.6); z += bend * 0.6 * Math.sin(y / h * 1.9 + 1); p.setXYZ(i, x, y, z); u.setXY(i, u.getX(i) * 2, u.getY(i) * vrep); }
    g.computeVertexNormals(); return g;
  },
  branch(ax, ay, az, bx, by, bz, ra, rb) { const d = new V3(bx - ax, by - ay, bz - az), L = d.length(), g = new THREE.CylinderGeometry(rb, ra, L, 6, 1); g.translate(0, L / 2, 0); g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()))); g.translate(ax, ay, az); return g; },
  /* leaf sprays set around a few round masses: darker low and inside, lighter on top */
  cards(blobs, per, size, seed, topOnly) {
    const r = this.rng(seed), P = [], N = [], U = [], C = []; let y0 = 1e9, y1 = -1e9, cx = 0, cy = 0, cz = 0; for (const b of blobs) { y0 = Math.min(y0, b[1] - b[3]); y1 = Math.max(y1, b[1] + b[3]); cx += b[0]; cy += b[1]; cz += b[2]; } cx /= blobs.length; cy /= blobs.length; cz /= blobs.length;
    const n = new V3(), v = new V3(), pn = new V3(), t1 = new V3(), t2 = new V3(), q = new V3(), nn = new V3(), UV = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]], SG = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const b of blobs) for (let i = 0; i < per; i++) {
      let u = r() * 2 - 1; const a = r() * 6.283; u = topOnly ? 0.25 + r() * 0.75 : Math.max(-0.7, u); const s = Math.sqrt(1 - u * u); n.set(s * Math.cos(a), u, s * Math.sin(a)); const rr = b[3] * (0.74 + r() * 0.3) * (topOnly ? 1.04 : 1); v.set(b[0] + n.x * rr, b[1] + n.y * rr * 0.86, b[2] + n.z * rr);
      pn.set(n.x * 0.7 + (r() - 0.5) * 0.5, n.y * 0.6 + 0.6, n.z * 0.7 + (r() - 0.5) * 0.5).normalize(); t1.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(pn).normalize(); t2.crossVectors(pn, t1); const sz = size * b[3] * (0.8 + r() * 0.5);
      const hk = clamp((v.y - y0) / (y1 - y0), 0, 1), k = (topOnly ? 1.0 : 0.52 + 0.48 * hk) * (0.82 + r() * 0.22);
      for (let j = 0; j < 6; j++) { q.copy(v).addScaledVector(t1, SG[j][0] * sz).addScaledVector(t2, SG[j][1] * sz); nn.set(q.x - cx, (q.y - cy) * 0.8 + 0.9, q.z - cz).normalize(); P.push(q.x, q.y, q.z); N.push(nn.x, nn.y, nn.z); U.push(UV[j][0], UV[j][1]); C.push(k, k, k); }
    }
    return this.geo(P, N, U, C);
  },
  core(blobs) { return this.merge(blobs.map(b => { const g = new THREE.IcosahedronGeometry(b[3] * 0.66, 0); g.scale(1, 0.86, 1); g.translate(b[0], b[1], b[2]); return g; })); },
  /* an animal's trunk in a box of -1..1: a row of rings from rump (z = -1) to chest (z = 1), each as wide, as high and as deep as its kind asks.
     P = [[z, half-width, top, bottom], ...]; between the given rings the shape is eased, and both ends close in a dome. */
  body(kind) {
    const key = 'body' + kind; if (this._g[key]) return this._g[key];
    const K = { hoof: [[-1, 0.5, 0.55, -0.45], [-0.75, 0.9, 0.9, -0.78], [-0.3, 0.86, 0.84, -0.7], [0.25, 0.92, 0.88, -0.95], [0.65, 0.95, 1.0, -1.0], [1, 0.5, 0.6, -0.55]],
      dog: [[-1, 0.45, 0.5, -0.35], [-0.72, 0.82, 0.86, -0.62], [-0.3, 0.72, 0.82, -0.5], [0.3, 0.92, 0.9, -0.95], [0.68, 0.96, 1.0, -1.0], [1, 0.5, 0.6, -0.5]],
      boar: [[-1, 0.5, 0.45, -0.5], [-0.7, 0.88, 0.72, -0.86], [-0.2, 0.95, 0.84, -1.0], [0.35, 1.0, 1.0, -0.96], [0.7, 0.94, 1.04, -0.84], [1, 0.55, 0.66, -0.5]],
      bear: [[-1, 0.55, 0.6, -0.5], [-0.7, 0.98, 0.96, -0.86], [-0.2, 0.98, 0.9, -0.94], [0.35, 1.0, 1.02, -0.96], [0.72, 0.9, 0.96, -0.86], [1, 0.5, 0.6, -0.5]] }[kind];
    const N = 18, M = 14, P = [], at = z => { let i = 0; while (i < K.length - 2 && z > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], t = clamp((z - a[0]) / (b[0] - a[0]), 0, 1), e = t * t * (3 - 2 * t), end = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, Math.abs(z) - 0.82) / 0.18, 2))); return [(a[1] + (b[1] - a[1]) * e) * end, (a[2] + (b[2] - a[2]) * e), (a[3] + (b[3] - a[3]) * e), end]; };
    const ring = z => { const [w, top, bot, end] = at(z), mid = (top + bot) / 2 * (1 - end) * 0 + 0, L = []; for (let j = 0; j < M; j++) { const a = j / M * 6.2832, c = Math.cos(a), s2 = Math.sin(a), sx = Math.sign(c) * Math.pow(Math.abs(c), 0.8), sy = Math.sign(s2) * Math.pow(Math.abs(s2), 0.8), cy = (top + bot) / 2, hy = (top - bot) / 2 * end; L.push([w * sx, cy + hy * sy, z]); } return L; };
    let prev = ring(-1); for (let i = 1; i <= N; i++) { const z = -1 + 2 * i / N, cur = ring(z); for (let j = 0; j < M; j++) { const a = prev[j], b = prev[(j + 1) % M], c = cur[(j + 1) % M], d = cur[j]; P.push(...a, ...b, ...c, ...a, ...c, ...d); } prev = cur; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
    // smooth it: corners that share a spot share a normal
    const p = g.attributes.position, nr = g.attributes.normal, acc = new Map(), kf = i => Math.round(p.getX(i) * 400) + ',' + Math.round(p.getY(i) * 400) + ',' + Math.round(p.getZ(i) * 400), v = new V3();
    for (let i = 0; i < p.count; i++) { const k = kf(i); let a = acc.get(k); if (!a) acc.set(k, a = new V3()); a.x += nr.getX(i); a.y += nr.getY(i); a.z += nr.getZ(i); }
    for (let i = 0; i < p.count; i++) { v.copy(acc.get(kf(i))).normalize(); nr.setXYZ(i, v.x, v.y, v.z); }
    g.computeBoundingSphere(); return (this._g[key] = g);
  },
  /* a flag: cloth from a pole (at x = 0) out along +x. It swings round the pole to stream down the wind, ripples harder the harder it blows, and hangs when it drops. */
  flags: [],
  flag(w, h, color, n, hang) {
    n = n || 7; const geo = new THREE.BufferGeometry(), idx = []; geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * (n + 1) * 3), 3));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx.push(a, c, b, b, c, d); } geo.setIndex(idx);
    const m = new THREE.Mesh(geo, color && color.isMaterial ? color : this._m['flag' + color] || (this._m['flag' + color] = new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide }))); m.castShadow = true; m.frustumCulled = false; m.userData.noMerge = true;
    const F = { m, w, h, n, hang: !!hang, lx: 0, lz: 0, yaw: 0, yv: 0, k: 0.5, ph: Math.random() * 6, born: performance.now() }; m.userData.flagF = F; this.flags.push(F); this.flagPose(F, 0, 0.5); return m;
  },
  flagPose(F, t, k) { const a = F.m.geometry.attributes.position, n = F.n, droop = Math.min(1, Math.max(0, 1 - k * 1.25)), T = F.ft || 0;
    if (F.hang) { for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const u = i / n, v = j / n, push = F.lz * k * 0.3 * v * v * F.h, rip = Math.sin(v * 4 - T + u * 2 + F.ph) * 0.03 * k * F.h * v; a.setXYZ(j * (n + 1) + i, (u - 0.5) * F.w + F.lx * k * 0.05 * v * F.h, -v * F.h + Math.abs(push) * 0.25, push + rip); } a.needsUpdate = true; F.m.geometry.computeVertexNormals(); return; }   // a banner hung from a bar: its foot swings down the wind
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const u = i / n, v = j / n, wv = Math.sin(u * 5.5 - T + v * 1.4 + F.ph) * (0.015 + 0.075 * k) * F.w * u + Math.sin(u * 11 - T * 1.9 + F.ph * 2) * 0.012 * k * F.w * u + droop * Math.sin(u * 3 + F.ph) * 0.05 * F.w * u;
      a.setXYZ(j * (n + 1) + i, u * F.w * (1 - droop * 0.72 * u), -v * F.h * (1 - droop * 0.1) - droop * Math.pow(u, 1.4) * F.w * 0.85, wv); } a.needsUpdate = true; F.m.geometry.computeVertexNormals(); },   // in a lull the fly falls and hangs by the pole
  flagStep(dt, t, W) {
    if (!this.flags.length) return; const now = performance.now(), q = new THREE.Quaternion(), v = new V3();
    this.flags = this.flags.filter(F => { let r = F.m; while (r.parent) r = r.parent; if (r !== scene && !(r.isScene)) return now - F.born < 4000; if (!F.m.parent) return false;
      const gust = Math.min(1, Math.max(0.04, 0.5 + 0.6 * Math.sin(t / 6.3 + F.ph) + 0.3 * Math.sin(t / 2.7 + F.ph * 1.7))), wk = Math.min(1.2, W.k) * gust;   // the wind comes in gusts with lulls between: each flag fills, flies, then drops
      F.k += (wk - F.k) * Math.min(1, dt * (wk > F.k ? 1.1 : 0.55)); F.ft = (F.ft || 0) + dt * (1.2 + 4.2 * F.k);
      F.m.parent.getWorldQuaternion(q).invert(); v.set(W.x, 0, W.z).applyQuaternion(q); if (F.hang) { F.lx += (v.x - F.lx) * Math.min(1, dt * 1.2); F.lz += (v.z - F.lz) * Math.min(1, dt * 1.2); this.flagPose(F, t, F.k); return true; } const want = Math.atan2(-v.z, v.x); let d = want - F.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      F.yv += (d * 3.2 * F.k - F.yv * 3.6) * Math.min(0.05, dt); F.yaw += F.yv * Math.min(0.05, dt); F.m.rotation.y = F.yaw; this.flagPose(F, t, F.k); return true; });
  },
  /* a boulder: a ball pushed in and out by a few broad lumps */
  /* a rock with hard faces and sharp edges, in one of four builds: 0 a split crag (block, leaning slab, foot stones), 1 a stack of flat slabs,
     2 a standing spire, 3 a boulder cracked in two. Faces differ a little in tone and the foot is darker, so it sits in the ground. Fits a unit ball. */
  boulder(seed, style) {
    const R = this.rng(seed + (style || 0) * 101), v = new V3(), H = (x, y, z) => { const q = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 13.3) * 43758.5453; return q - Math.floor(q); };
    const chunk = (geo, sx, sy, sz, px, py, pz, ry, rz, jit) => { const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (H(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50)) - 0.5) * jit; p.setXYZ(i, x * k * sx, (y < -0.2 ? y * 0.75 : y * k) * sy, z * k * sz); }
      g.rotateZ(rz); g.rotateY(ry); g.translate(px, py, pz); g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g; };
    const D = () => new THREE.DodecahedronGeometry(1, 0), B = () => new THREE.BoxGeometry(1, 1, 1), I = () => new THREE.IcosahedronGeometry(1, 0), O = () => new THREE.OctahedronGeometry(1, 0); let parts;
    if (style === 1) parts = [chunk(B(), 1.5, 0.34, 1.2, 0, -0.3, 0, R() * 3, 0.04, 0.3), chunk(B(), 1.2, 0.32, 0.95, 0.1, 0.0, 0.05, 0.5 + R(), -0.07, 0.3), chunk(B(), 0.85, 0.3, 0.7, -0.12, 0.3, -0.05, 1.3 + R(), 0.1, 0.32), chunk(I(), 0.3, 0.24, 0.34, 0.75, -0.36, 0.5, R() * 6, 0.2, 0.4)];
    else if (style === 2) parts = [chunk(O(), 0.5, 1.25, 0.46, 0, 0.3, 0, R() * 6, 0.1, 0.3), chunk(B(), 0.5, 0.8, 0.42, 0.3, -0.12, 0.14, 0.6 + R(), -0.22, 0.3), chunk(D(), 0.5, 0.4, 0.5, -0.2, -0.42, -0.1, R() * 6, 0.1, 0.34), chunk(O(), 0.24, 0.6, 0.24, -0.4, -0.2, 0.3, R() * 6, 0.3, 0.3)];
    else if (style === 3) parts = [chunk(D(), 0.6, 0.78, 0.74, -0.38, 0.05, 0, R() * 0.6, 0.16, 0.34), chunk(D(), 0.52, 0.66, 0.68, 0.44, -0.02, 0.06, 2 + R() * 0.6, -0.2, 0.34), chunk(B(), 0.2, 0.2, 0.26, 0.02, -0.38, 0.3, R() * 3, 0.5, 0.4), chunk(I(), 0.26, 0.22, 0.26, 0.1, -0.36, -0.6, R() * 6, 0.2, 0.4)];
    else parts = [chunk(D(), 0.74, 0.8, 0.66, 0, 0.08, 0, R() * 6.28, 0.12, 0.34), chunk(B(), 0.5, 1.15, 0.62, 0.42, 0.02, 0.12, 0.5 + R(), -0.42, 0.3), chunk(I(), 0.4, 0.36, 0.46, -0.5, -0.3, 0.34, R() * 6.28, 0.2, 0.4), chunk(B(), 0.46, 0.4, 0.4, -0.18, -0.26, -0.52, R() * 3, 0.25, 0.35)];
    const g = this.merge(parts); let m = 0, lo = 1e9, hi = -1e9; const p = g.attributes.position; for (let i = 0; i < p.count; i++) { m = Math.max(m, v.set(p.getX(i), p.getY(i), p.getZ(i)).length()); lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)); } g.scale(1 / m, 1 / m, 1 / m); g.computeVertexNormals();
    const col = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i += 3) { const tone = 0.86 + R() * 0.2; for (let k = 0; k < 3; k++) { const y = (p.getY(i + k) * m - lo) / (hi - lo), c = tone * (0.5 + 0.5 * Math.min(1, y * 2.2)); col[(i + k) * 3] = c; col[(i + k) * 3 + 1] = c; col[(i + k) * 3 + 2] = c * (1 + 0.04 * (1 - y)); } } g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  },
  /* a fern: a rosette of arching fronds */
  fern(seed) {
    const R = this.rng(seed), P = [], N = [], U = [], C = [], M = 8;
    for (let i = 0; i < M; i++) { const a = (i / M) * 6.283 + (R() - 0.5) * 0.5, L = 0.5 + R() * 0.25, W = 0.16, ca = Math.cos(a), sa = Math.sin(a), up = 0.3 + R() * 0.12, pts = [[0, 0.04, 0, 0], [ca * L * 0.55, up, sa * L * 0.55, 0.55], [ca * L, up * 0.45, sa * L, 1]];
      for (let s = 0; s < 2; s++) { const A = pts[s], B = pts[s + 1], q = [[A[0] - sa * W, A[1], A[2] + ca * W, A[3], 0], [B[0] - sa * W, B[1], B[2] + ca * W, B[3], 0], [B[0] + sa * W, B[1], B[2] - ca * W, B[3], 1], [A[0] + sa * W, A[1], A[2] - ca * W, A[3], 1]];
        for (const j of [0, 1, 2, 0, 2, 3]) { const v = q[j]; P.push(v[0], v[1], v[2]); N.push(ca * 0.35, 0.94, sa * 0.35); U.push(v[3], 0.22 + v[4] * 0.2); const k = 0.5 + 0.6 * v[3]; C.push(k, k, k); } } }
    return this.geo(P, N, U, C);
  },
  /* a tuft of grass blades */
  tuft() {
    const bl = this.rng(5), P = [], C = [], N = [];   // one triangle a blade: thousands of tufts are on screen at once
    for (let i = 0; i < 8; i++) { const a = bl() * 6.283, d = bl() * 0.17, bx = Math.cos(a) * d, bz = Math.sin(a) * d, w = 0.028 + bl() * 0.022, hh = 0.16 + bl() * 0.2, la = bl() * 6.283, ln = 0.05 + bl() * 0.16, sx = Math.cos(la + 1.57) * w, sz = Math.sin(la + 1.57) * w;
      for (const [p, k] of [[[bx - sx, 0, bz - sz], 0.5], [[bx + sx, 0, bz + sz], 0.5], [[bx + Math.cos(la) * ln, hh, bz + Math.sin(la) * ln], 1.15]]) { P.push(p[0], p[1], p[2]); C.push(k, k, k * 0.92); N.push(0, 1, 0); } }
    return this.geo(P, N, null, C);
  },
  /* ---------- trees ---------- */
  treeParts() {
    const lin = h => new THREE.Color(h), plain = c => new THREE.MeshStandardMaterial({ color: lin(c), roughness: 1 });
    const oakB = [[0, 5.0, 0, 1.6], [1.15, 4.4, 0.5, 1.2], [-1.05, 4.6, -0.5, 1.15], [0.2, 4.3, -1.2, 1.0], [-0.4, 4.2, 1.1, 1.0], [0.25, 5.9, 0.15, 1.0]];
    const birB = [[0, 5.6, 0, 0.95], [0.4, 4.8, 0.25, 0.78], [-0.35, 5.0, -0.25, 0.7], [0.1, 6.3, 0, 0.6], [-0.1, 4.1, 0.3, 0.5]];
    const TS = [0.2, 2.0, 0.25], oakL = this.leafMat('oak', 51, [[44, 70, 34], [56, 82, 38], [38, 60, 30], [66, 88, 42]], 0, TS, 1), oakT = this.leafMat('oakTop', 52, [[74, 100, 46], [88, 108, 52], [66, 92, 42]], 0, TS, 1);
    const birL = this.leafMat('birch', 53, [[80, 104, 44], [98, 116, 50], [70, 92, 40], [118, 124, 54]], 0, [0.26, 2.0, 0.25], 1), pinL = this.leafMat('pine', 54, [[42, 74, 52], [52, 88, 58], [36, 64, 46]], true), pinT = this.leafMat('pineTop', 55, [[64, 102, 68], [74, 112, 74]], true);
    const barkM = this.pbr('bark'), birchM = this.pbr('birch');
    const oakTrunk = this.merge([this.trunk(4.6, 0.36, 0.2, 0.16, 3), this.branch(0.1, 3.2, 0, 1.1, 4.4, 0.5, 0.13, 0.05), this.branch(0, 3.4, 0, -1.0, 4.6, -0.5, 0.13, 0.05), this.branch(0.05, 3.0, 0, 0.2, 4.3, -1.15, 0.11, 0.05), this.branch(0, 3.6, 0, -0.4, 4.2, 1.05, 0.11, 0.04), this.branch(0.12, 4.4, 0.05, 0.3, 6.0, 0.2, 0.14, 0.05)]);
    const birTrunk = this.merge([this.trunk(6.4, 0.17, 0.07, 0.12, 4), this.branch(0.05, 4.0, 0, 0.45, 4.9, 0.3, 0.05, 0.02), this.branch(0, 4.3, 0, -0.4, 5.1, -0.3, 0.05, 0.02)]);
    // pine: tiers of drooping boughs round a dark heart
    const pr = this.rng(9), A = [[], [], [], []], B = [[], [], [], []];
    for (let k = 0; k < 9; k++) { const y = 2.0 + k * 0.6, rad = 2.05 - k * 0.2, M = 9 - (k > 5 ? 2 : 0); for (let i = 0; i < M; i++) { const a = (i / M) * 6.283 + k * 0.7 + (pr() - 0.5) * 0.3, L = rad * (0.85 + pr() * 0.3), W = L * 0.42, ca = Math.cos(a), sa = Math.sin(a), dr = 0.38 * L, up = k > 6 ? 0.25 * L : 0;
        const pts = [[-sa * W * 0.3, y + 0.1, ca * W * 0.3, 0, 0], [ca * L - sa * W, y - dr + up, sa * L + ca * W, 1, 0], [ca * L + sa * W, y - dr + up, sa * L - ca * W, 1, 1], [sa * W * 0.3, y + 0.1, -ca * W * 0.3, 0, 1]], T = (i + k) % 3 === 0 ? B : A, kk = [0.45, 1.0, 1.0, 0.45];
        for (const j of [0, 1, 2, 0, 2, 3]) { const p = pts[j]; T[0].push(p[0], p[1], p[2]); const nl = Math.hypot(p[0] * 0.7, 1.2, p[2] * 0.7); T[1].push(p[0] * 0.7 / nl, 1.2 / nl, p[2] * 0.7 / nl); T[2].push(p[3], p[4]); const c = kk[j] * (0.55 + 0.45 * k / 8) * (0.85 + pr() * 0.2); T[3].push(c, c, c); } } }
    const pineCore = new THREE.ConeGeometry(0.95, 5.6, 9); pineCore.translate(0, 4.6, 0);
    const pool = new THREE.PlaneGeometry(1, 1); pool.rotateX(-Math.PI / 2); const poolM = new THREE.MeshBasicMaterial({ map: this.tex('pool'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const PL = s => { const g = pool.clone(); g.scale(s, 1, s); g.translate(0, 0.13, 0); return { geo: g, mat: poolM, ground: true }; };
    return {
      oak: [{ geo: oakTrunk, mat: barkM }, { geo: this.core(oakB), mat: (GFX.coreMats.push(plain(0x263c20)), GFX.coreMats[GFX.coreMats.length - 1]) }, { geo: this.cards(oakB, 27, 0.54, 61), mat: oakL }, { geo: this.cards(oakB, 9, 0.54, 62, true), mat: oakT }, PL(6.2)],
      birch: [{ geo: birTrunk, mat: birchM }, { geo: this.core(birB), mat: (GFX.coreMats.push(plain(0x4a6428)), GFX.coreMats[GFX.coreMats.length - 1]) }, { geo: this.merge([this.cards(birB, 24, 0.5, 63), this.cards(birB, 7, 0.5, 64, true)]), mat: birL }, PL(3.8)],
      pine: [{ geo: this.trunk(7, 0.27, 0.1, 0.05, 4), mat: barkM }, { geo: pineCore, mat: plain(0x1a2f22) }, { geo: this.geo(A[0], A[1], A[2], A[3]), mat: pinL }, { geo: this.geo(B[0], B[1], B[2], B[3]), mat: pinT }, PL(5.2)]
    };
  },
  bushParts() {
    const B = [[0, 0.3, 0, 0.36], [0.24, 0.36, 0.1, 0.27], [-0.2, 0.3, -0.15, 0.26]];   // kept inside the berries, so ripe fruit shows on the outside
    return [{ geo: this.core(B), mat: new THREE.MeshStandardMaterial({ color: 0x34522a, roughness: 1 }) }, { geo: this.cards(B, 20, 0.62, 81), mat: this.leafMat('bush', 56, [[66, 108, 54], [80, 122, 60], [56, 94, 46], [92, 128, 68]], 0, [0.05, 0.1, 2.0], 0) }];
  },
  /* timber frame and stone footing for one wall box; returns [timberGeometry, footingGeometry] */
  wallFrame(wl) {
    const w = wl.x1 - wl.x0, d = wl.z1 - wl.z0, lx = w >= d, L = lx ? w : d, th = (lx ? d : w) + 0.07, cx = (wl.x0 + wl.x1) / 2, cz = (wl.z0 + wl.z1) / 2, T = [];
    const bx = (l, hh, y, off, rot, t2) => { const g = new THREE.BoxGeometry(l, hh, t2 || th); this.uvScale(g, Math.max(l, hh) / 1.6, Math.min(l, hh) / 0.5, hh > l); if (rot) g.rotateZ(rot); if (!lx) g.rotateY(Math.PI / 2); g.translate(cx + (lx ? off : 0), y, cz + (lx ? 0 : off)); T.push(g); };
    bx(L, 0.2, 0.52, 0); bx(L, 0.15, wl.h * 0.56, 0); const ns = Math.max(1, Math.round(L / 2.1)); for (let i = 0; i <= ns; i++) bx(0.2, wl.h, wl.h / 2, -L / 2 + (L * i) / ns);
    if (L > 2.4) for (const s of [-1, 1]) bx(Math.min(1.5, L / ns - 0.1), 0.14, wl.h * 0.79, s * (L / 2 - L / ns / 2), s * 0.9);
    const f = new THREE.BoxGeometry(lx ? L + 0.1 : th + 0.22, 0.42, lx ? th + 0.22 : L + 0.1); this.uvScale(f, L / 1.4, 0.45); f.translate(cx, 0.2, cz);
    return [this.merge(T), f];
  }
};

/* shared knobs the weather and the seasons turn: the wind (x, z, strength), time, snow lying (0..1), the colour and thinning of leaves that turn */
GFX.uRim = { value: 0.36 }; GFX.uBump = { value: 0.0035 }; GFX.uTime = { value: 0 }; GFX.uWind = { value: new THREE.Vector3(1, 0, 0.6) }; GFX.uSnow = { value: 0 };
/* people and animals do not gather snow: their meshes get their own copy of each shared material with the snow switched off */
GX.nsMats = new Map();
GX.noSnow = function (root) { if (root) root.traverse(o => { const m = o.material; if (!o.isMesh || !m || !m.isMeshStandardMaterial || m.userData.noSnow) return; let c = GX.nsMats.get(m); if (!c) { c = m.clone(); c.userData.noSnow = 1; if (m.userData.grain) c.userData.grain = m.userData.grain; GX.nsMats.set(m, c); } o.material = c; }); };
GFX.uLeaf = { value: new THREE.Color(1, 1, 1) }; GFX.uWhite = { value: new THREE.Color(1, 1, 1) }; GFX.uBare = { value: 0 }; GFX.uZero = { value: 0 }; GFX.coreMats = [];
/* a fine grain and bump on every plain painted surface (stronger on fur: material.userData.grain), a cool edge light, and snow on whatever faces the sky;
   surfaces with their own picture keep it but still take the snow */
if (renderer.capabilities.isWebGL2) THREE.MeshStandardMaterial.prototype.onBeforeCompile = function (sh) {
  sh.uniforms.gfxDetail = { value: GX.tex('detail') }; sh.uniforms.gfxRim = GFX.uRim; sh.uniforms.gfxBump = GFX.uBump; sh.uniforms.gfxSnow = this.userData.noSnow ? GFX.uZero : GFX.uSnow; sh.uniforms.gfxGrain = { value: this.userData.grain || 1 };
  sh.vertexShader = sh.vertexShader.replace('#include <common>', 'varying vec3 vGfxP; varying vec3 vGfxN; varying float vGfxUp;\n#include <common>').replace('#include <begin_vertex>', `#include <begin_vertex>
  vGfxP = position; vGfxN = normal; { vec3 gwn = normal;
  #ifdef USE_INSTANCING
    gwn = mat3(instanceMatrix) * gwn;
  #endif
  vGfxUp = normalize(mat3(modelMatrix) * gwn).y; }`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', 'varying vec3 vGfxP; varying vec3 vGfxN; varying float vGfxUp; uniform sampler2D gfxDetail; uniform float gfxRim; uniform float gfxBump; uniform float gfxSnow; uniform float gfxGrain;\n#include <common>').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  #ifndef USE_MAP
  { vec3 gw = abs(normalize(vGfxN)); gw = gw * gw; gw /= (gw.x + gw.y + gw.z); vec3 gp = vGfxP * 2.3, gq = vGfxP * 0.41 + 0.37;
    float gd = (texture2D(gfxDetail, gp.yz).r * gw.x + texture2D(gfxDetail, gp.xz).r * gw.y + texture2D(gfxDetail, gp.xy).r * gw.z) * 0.6 + (texture2D(gfxDetail, gq.yz).g * gw.x + texture2D(gfxDetail, gq.xz).g * gw.y + texture2D(gfxDetail, gq.xy).g * gw.z) * 0.4;
    float gk = (1.0 - 0.7 * metalnessFactor) * gfxGrain; diffuseColor.rgb *= 1.0 + (gd - 0.5) * 0.17 * gk;
    vec3 gsx = dFdx(-vViewPosition), gsy = dFdy(-vViewPosition); vec2 gdh = vec2(dFdx(gd), dFdy(gd)) * gfxBump * gk;
    vec3 gr1 = cross(gsy, normal), gr2 = cross(normal, gsx); float gdet = dot(gsx, gr1) * (gl_FrontFacing ? 1.0 : -1.0);
    normal = normalize(abs(gdet) * normal - sign(gdet) * (gdh.x * gr1 + gdh.y * gr2)); }
  #endif
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.54, 0.62), gfxSnow * 0.85 * smoothstep(0.6, 0.92, vGfxUp) * (1.0 - metalnessFactor));
  { float rimF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0); totalEmissiveRadiance += vec3(0.55, 0.7, 0.9) * rimF * gfxRim; }`);
};

/* ---------- grass and ferns: built in 25 m tiles round you, a tile a frame, and only the tiles in view are drawn ---------- */
const Grass = {
  T: 25, tiles: new Map(), geo: null, mat: null, fernGeo: null, fernMat: null, level: null, scanT: 0,
  per() { const q = (typeof Settings !== 'undefined' && Settings.d.gfx) || 'high'; return q === 'high' ? 3400 : q === 'medium' ? 1500 : 0; },
  init() {
    this.geo = GX.tuft(); this.geo.boundingSphere = new THREE.Sphere(new V3(0, 0, 0), this.T * 0.72);
    this.mat = GX.windMat(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), [0.17, 0.0, 2.8], 0, 1);
    this.fernGeo = GX.fern(7); this.fernGeo.boundingSphere = new THREE.Sphere(new V3(0, 0, 0), this.T * 0.72);
    this.fernMat = GX.leafMat('fern', 57, [[52, 92, 44], [64, 104, 50], [44, 80, 40]], 2, [0.07, 0.05, 3.0], 0);
  },
  clear() { for (const t of this.tiles.values()) this.drop(t); this.tiles.clear(); },
  drop(t) { if (t.im) { scene.remove(t.im); t.im.dispose && t.im.dispose(); } if (t.fern) { scene.remove(t.fern); t.fern.dispose && t.fern.dispose(); } },
  update(dt) {
    const c = me(); if (!c || World.seed == null) return; const per = this.per(), on = per > 0 && (c.pos.x < SH.DUN.x || SH.inMobaWide(c.pos.x, c.pos.z));
    if (per !== this.level) { this.level = per; this.clear(); for (const ch of World.chunks.values()) if (ch.tufts) ch.tufts.visible = per === 0; }
    if (!on) return; if (!this.geo) this.init();
    const T = this.T, px = c.pos.x, pz = c.pos.z, ti = Math.floor(px / T), tj = Math.floor(pz / T); let best = null, bd = 1e9;
    for (let i = ti - 3; i <= ti + 3; i++) for (let j = tj - 3; j <= tj + 3; j++) { const d = Math.hypot((i + 0.5) * T - px, (j + 0.5) * T - pz); if (d < 68 && d < bd && !this.tiles.has(i + ',' + j)) { best = [i, j]; bd = d; } }
    if (best) { const t = this.build(best[0], best[1]); if (t) this.tiles.set(best[0] + ',' + best[1], t); }
    for (const [k, t] of this.tiles) if (Math.hypot((t.i + 0.5) * T - px, (t.j + 0.5) * T - pz) > 100) { this.drop(t); this.tiles.delete(k); }
    // ferns grow near trees, and trees arrive from the server after the ground does: look again now and then
    this.scanT -= dt; if (this.scanT < 0) { this.scanT = 0.4; for (const t of this.tiles.values()) if (t.trees !== Trees.map.size && Math.hypot((t.i + 0.5) * T - px, (t.j + 0.5) * T - pz) < 80) { this.ferns(t); break; } }
  },
  build(i, j) {
    const T = this.T, C = World.CH, x0 = i * T, z0 = j * T, ch = World.chunks.get(Math.floor((x0 + 1) / C) + ',' + Math.floor((z0 + 1) / C)); if (!ch) return null;
    const tile = { i, j, im: null, fern: null, trees: -1 }, cx = x0 + T / 2, cz = z0 + T / 2, B = SH.BIOMES[SH.biomeAt(cx, cz)], NT = Math.round(this.level * Math.min(1, B.grass * 1.3)); if (ch.tufts) ch.tufts.visible = false;
    if (NT > 0) {
      const im = new THREE.InstancedMesh(this.geo, this.mat, NT), R = GX.rng((i * 7919 + j * 104729 + 17) >>> 0), ca = ch.ground.geometry.attributes.color, n = C + 1, gx0 = ch.ci * C, gz0 = ch.cj * C, m4 = _pkM, q = new THREE.Quaternion(), p = new V3(), sc = new V3(), tc = new THREE.Color(); let c = 0;
      for (let t = 0; t < NT * 2 && c < NT; t++) {
        const x = x0 + R() * T, z = z0 + R() * T, h = SH.terrainH(x, z); if (h < SH.WL + 0.25 || SH.slopeAt(x, z) > 0.6 || SH.settlementAt(x, z, 1) || (x > SH.DUN.x && (SH.mobaDirt(x, z) > 0.3 || SH.mobaRock(x, z) > 0.15 || SH.mobaRiver(x, z) > 0.2))) continue; const patch = SH.fbm(x / 6, z / 6, 77, 2); if (R() > 0.25 + patch * 1.3) continue;
        p.set(x - cx, h - 0.02, z - cz); q.setFromAxisAngle(UP, R() * 6.283); const k = 0.7 + R() * 0.6 + patch * 0.5; sc.set(k, k * (0.7 + R() * 0.7), k); m4.compose(p, q, sc); im.setMatrixAt(c, m4);
        const vi = Math.round(z - gz0) * n + Math.round(x - gx0), dry = R() < 0.07 ? 1 : 0, v = 0.95 + R() * 0.35; tc.setRGB(ca.getX(vi) * v * (1 + dry * 0.5), ca.getY(vi) * v * (1 + dry * 0.25), ca.getZ(vi) * v * (1 - dry * 0.2)); im.setColorAt(c, tc); c++;
      }
      if (c > 0) { im.count = c; im.position.set(cx, 0, cz); im.receiveShadow = true; scene.add(im); tile.im = im; }   // (an empty tile must not be drawn: it has no colours)
    }
    this.ferns(tile); return tile;
  },
  ferns(tile) {
    tile.trees = Trees.map.size; if (tile.fern) { scene.remove(tile.fern); tile.fern.dispose && tile.fern.dispose(); tile.fern = null; }
    const T = this.T, x0 = tile.i * T, z0 = tile.j * T, cx = x0 + T / 2, cz = z0 + T / 2, R = GX.rng((tile.i * 31337 + tile.j * 7717 + 5) >>> 0), spots = [];
    for (let t = 0; t < 90 && spots.length < 40; t++) { const x = x0 + R() * T, z = z0 + R() * T, k = 0.7 + R() * 0.9, a = R() * 6.283; let near = false, hit = false; Col.near(x, z, 4.5, o => { if (!o.tree || o.tree.st !== 'stand') return; const d = Math.hypot(o.x - x, o.z - z); if (d < 0.9) hit = true; else if (d < 4.2) near = true; });
      if (!near || hit || SH.settlementAt(x, z, 1) || SH.slopeAt(x, z) > 0.6) continue; const h = SH.terrainH(x, z); if (h < SH.WL + 0.3) continue; spots.push([x, h, z, k, a]); }
    if (!spots.length) return; const im = new THREE.InstancedMesh(this.fernGeo, this.fernMat, spots.length), q = new THREE.Quaternion(), p = new V3(), sc = new V3();
    spots.forEach((s, i) => { p.set(s[0] - cx, s[1] - 0.03, s[2] - cz); q.setFromAxisAngle(UP, s[4]); sc.set(s[3], s[3], s[3]); _pkM.compose(p, q, sc); im.setMatrixAt(i, _pkM); });
    im.position.set(cx, 0, cz); im.receiveShadow = true; scene.add(im); tile.fern = im;
  }
};
