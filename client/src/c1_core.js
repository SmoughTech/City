'use strict';
/* ================= CORE ================= */
/* ---------- colour ----------
   Every colour written in the game (0xrrggbb, '#rrggbb', HSL) is a screen colour. Light adds up properly only in linear space, so colours are
   turned linear the moment they are set, the frame is lit in linear space, rolled off with a filmic curve and turned back for the screen.
   Without this, sunlit ground and skin burn out to flat yellow-white. Colours set with setRGB / r,g,b stay as given (already linear). */
(() => {
  const P = THREE.Color.prototype; let depth = 0; const tmp = new THREE.Color();
  const inp = f => function () { depth++; try { f.apply(this, arguments); } finally { depth--; } if (!depth) this.convertSRGBToLinear(); return this; };
  P.setHex = inp(P.setHex); P.setStyle = inp(P.setStyle); P.setHSL = inp(P.setHSL);
  const gh = P.getHex, gs = P.getStyle, gl = P.getHSL;
  P.getHex = function () { return gh.call(tmp.copy(this).convertLinearToSRGB()); };
  P.getStyle = function () { return gs.call(tmp.copy(this).convertLinearToSRGB()); };
  P.getHSL = function (t) { return gl.call(tmp.copy(this).convertLinearToSRGB(), t); };
  // pictures drawn on a canvas are screen colours too; sprites (names, markers, sparks) keep their exact colours
  const sub = (name, fix) => { const B = THREE[name]; const C = function (...a) { const o = new B(...a); fix(o); return o; }; C.prototype = B.prototype; THREE[name] = C; };
  sub('CanvasTexture', t => { t.encoding = THREE.sRGBEncoding; });
  sub('SpriteMaterial', m => { m.toneMapped = false; });
})();
const GFX = { exposure: 0.78 };
function gfxRenderer(r) { r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = GFX.exposure; }
/* the sky and the haze are painted straight to the screen, so they go in as screen colours for the draw and come back after */
const _skyKeep = new THREE.Color(), _fogKeep = new THREE.Color();
function renderWorld() {
  const bg = scene.background, fg = scene.fog && scene.fog.color; if (bg && bg.isColor) { _skyKeep.copy(bg); bg.convertLinearToSRGB(); } if (fg) { _fogKeep.copy(fg); fg.convertLinearToSRGB(); }
  renderer.render(scene, camera);
  if (bg && bg.isColor) bg.copy(_skyKeep); if (fg) fg.copy(_fogKeep);
}
const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const angWrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const DIRS = ['left', 'right', 'up', 'down'];
const MIRROR = { left: 'right', right: 'left', up: 'up', down: 'down' };
const ARENA = window.SHARED ? window.SHARED.HALF : 150;
const GH = (x, z) => window.SHARED ? window.SHARED.terrainH(x, z) : 0;   // terrain height

const G = {
  time: 0, timeScale: 1, slowmo: false, started: false, kills: 0,
  chars: [], gibs: [], projectiles: [], pickups: [], events: [], obstacles: [], buttons: [], stuck: [],
  player: null, camTarget: new V3(0, 0, 2), zoom: 1, invOpen: false, uiFocus: false
};

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap; gfxRenderer(renderer);
document.getElementById('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
/* Far things are put away. The world's buildings, gates and flags are thousands of separate objects, and the renderer walks every one of them
   each frame even when it is a kilometre off. Anything sizeable that is well beyond the fog is lifted out of the scene into a holding group
   (Park) and put back when you come near. scene.remove still works on a parked thing. */
const Park = new THREE.Group(); Park.isScene = true;
const Far = { R: 150, i: 0, j: 0, box: new THREE.Box3(), n: 0, tagged: [], fr: new THREE.Frustum(), pm: new THREE.Matrix4(), sp: new THREE.Sphere(),
  /* a fixed run of instanced pieces (a stretch of palisade): it has no position of its own, so it is told where it stands; it is then put away when far, and skipped when out of view */
  tag(o, x, z, r) { o.userData.farC = [x, z]; o.userData._far = { n: 99, r, c: 0 }; this.tagged.push(o); },
  cull(cam) { if (!this.tagged.length) return; cam.updateMatrixWorld(); this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); let k = 0;
    for (const o of this.tagged) { if (!o.parent) continue; this.tagged[k++] = o; if (o.parent !== scene) continue; const c = o.userData.farC; this.sp.center.set(c[0], 2, c[1]); this.sp.radius = o.userData._far.r + 7; o.visible = this.fr.intersectsSphere(this.sp); } this.tagged.length = k; },
  size(o) { let u = o.userData._far; if (u && (o.userData.farC || u.c === o.children.length)) return u; let n = 0; o.traverse(() => { n++; }); if (n < 8) return (o.userData._far = { n, r: 0, c: o.children.length }); if (this.budget-- <= 0) return null; o.updateMatrixWorld(true); this.box.setFromObject(o); if (this.box.isEmpty()) return null;
    const b = this.box, p = o.position, r = Math.hypot(Math.max(Math.abs(b.min.x - p.x), Math.abs(b.max.x - p.x)), Math.max(Math.abs(b.min.z - p.z), Math.abs(b.max.z - p.z))); return (o.userData._far = { n, r, c: o.children.length }); },
  step(cx, cz) {
    this.budget = 40; const S = scene.children, P = Park.children;
    for (let k = 0; k < 500 && S.length; k++) { if (this.i >= S.length) { this.i = 0; break; } const o = S[this.i]; if (o.isLight || o.isCamera || (o.isInstancedMesh && !o.userData.farC) || o.isPoints || o.isSprite) { this.i++; continue; } const u = this.size(o); if (!u || u.n < 8) { this.i++; continue; }
      const fc = o.userData.farC, ox = fc ? fc[0] : o.position.x, oz = fc ? fc[1] : o.position.z; if (Math.hypot(ox - cx, oz - cz) - u.r > this.R) Park.add(o); else this.i++; }
    for (let k = 0; k < 500 && P.length; k++) { if (this.j >= P.length) { this.j = 0; break; } const o = P[this.j], u = o.userData._far, fc = o.userData.farC, ox = fc ? fc[0] : o.position.x, oz = fc ? fc[1] : o.position.z; if (!u || Math.hypot(ox - cx, oz - cz) - u.r < this.R - 12) scene.add(o); else this.j++; }
    this.n = P.length;
  } };
{ const r0 = scene.remove; scene.remove = function () { for (let i = 0; i < arguments.length; i++) { const o = arguments[i]; if (o && o.parent === Park) Park.remove(o); } return r0.apply(this, arguments); }; }
scene.background = new THREE.Color(0x1b201c);
scene.fog = new THREE.Fog(0x1b201c, 42, 95);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 200);
const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x3a3020, 0.7); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 1.05);
sun.position.set(8, 18, 6); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
{ const sc = sun.shadow.camera; sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 60; }
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; sun.shadow.radius = 3.5;
scene.add(sun); scene.add(sun.target);
const flashLight = new THREE.PointLight(0xff8a3a, 0, 14, 2); scene.add(flashLight);

function makeEnv(r) {
  const pm = new THREE.PMREMGenerator(r);
  const es = new THREE.Scene();
  const g = new THREE.SphereGeometry(10, 24, 12);
  const cols = []; const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 10; const c = new THREE.Color();
    if (y >= 0) c.setHSL(0.6, 0.2, 0.3 + 0.55 * y); else c.setHSL(0.08, 0.25, 0.12 + 0.1 * (1 + y));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  es.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const lb = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  lb.position.set(3, 8, 2); es.add(lb);
  const t = pm.fromScene(es, 0.02).texture; pm.dispose(); return t;
}
scene.environment = makeEnv(renderer);

/* materials & geometry caches */
const MATS = {};
/* ---------- merging small pieces: one draw call per look instead of one per piece ---------- */
const MERGED_MATS = new Map();
function mergeKey(m) {
  if (!m || Array.isArray(m) || m.type !== 'MeshStandardMaterial' || m.polygonOffset || m.depthWrite === false || m.depthTest === false || m.opacity < 1 || m.visible === false || m.normalMap || m.roughnessMap || m.metalnessMap || m.map || m.alphaMap || m.emissiveMap || m.transparent || m.vertexColors || m.wireframe) return null;
  return m.roughness + '|' + m.metalness + '|' + (m.flatShading ? 1 : 0) + '|' + m.side + '|' + (m.emissive ? m.emissive.getHex() : 0) + '|' + m.emissiveIntensity;
}
function mergedMat(m) {
  const k = mergeKey(m); let x = MERGED_MATS.get(k);
  if (!x) { x = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: m.roughness, metalness: m.metalness, flatShading: m.flatShading, side: m.side, emissiveIntensity: m.emissiveIntensity }); if (m.emissive) x.emissive.copy(m.emissive); MERGED_MATS.set(k, x); }
  return x;
}
const canMerge = () => !!(THREE.BufferGeometry && THREE.BufferGeometry.prototype.toNonIndexed && THREE.Matrix4.prototype.invert);
/* items: [{ geo, m: Matrix4 into the merged space, color }] -> one BufferGeometry (with per-vertex colour when asked) */
function bakeGeos(items, withColor) {
  const parts = []; let n = 0;
  for (const it of items) {
    const g = it.geo.index ? it.geo.toNonIndexed() : it.geo.clone();
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a);
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(it.m);
    if (it.m.determinant() < 0) for (const a of [g.attributes.position.array, g.attributes.normal.array]) for (let i = 0; i + 8 < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; }
    parts.push([g, it.color]); n += g.attributes.position.count;
  }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = withColor ? new Float32Array(n * 3) : null; let o = 0;
  for (const [g, c] of parts) {
    const cnt = g.attributes.position.count; P.set(g.attributes.position.array.subarray(0, cnt * 3), o * 3); N.set(g.attributes.normal.array.subarray(0, cnt * 3), o * 3);
    if (C) for (let i = 0; i < cnt; i++) { C[(o + i) * 3] = c.r; C[(o + i) * 3 + 1] = c.g; C[(o + i) * 3 + 2] = c.b; }
    o += cnt; g.dispose();
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  if (C) out.setAttribute('color', new THREE.BufferAttribute(C, 3)); out.computeBoundingSphere(); out.computeBoundingBox(); return out;
}
/* fold every plain piece inside a group into one mesh per look; the group keeps its own transform */
const _mInv = new THREE.Matrix4();
function mergeGroup(g) {
  if (!canMerge()) return; g.updateMatrixWorld(true); _mInv.copy(g.matrixWorld).invert(); const by = new Map();
  g.traverse(o => { if (o === g || !o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.visible || o.userData.noMerge || o.children.length) return; const k = mergeKey(o.material); if (k == null) return; let L = by.get(k); if (!L) by.set(k, L = []); L.push(o); });
  for (const list of by.values()) {
    if (list.length < 2) continue;
    try {
      const geo = bakeGeos(list.map(o => ({ geo: o.geometry, m: new THREE.Matrix4().multiplyMatrices(_mInv, o.matrixWorld), color: o.material.color })), true);
      const mesh = new THREE.Mesh(geo, mergedMat(list[0].material)); mesh.castShadow = list.some(o => o.castShadow); mesh.receiveShadow = list.some(o => o.receiveShadow); mesh.userData.merged = true;
      for (const o of list) o.parent.remove(o); g.add(mesh);
    } catch (e) { console.warn('merge skipped', e); }
  }
}
function disposeMerged(g) { g.traverse(o => { if (o.userData && o.userData.merged && o.geometry) o.geometry.dispose(); }); }
function mat(color, o = {}) {
  const key = color + '|' + (o.metal ? 1 : 0) + '|' + (o.rough || '') + '|' + (o.emissive || '') + '|' + (o.basic ? 'b' : '');
  if (MATS[key]) return MATS[key];
  let m;
  if (o.basic) m = new THREE.MeshBasicMaterial({ color });
  else m = new THREE.MeshStandardMaterial({
    color, roughness: o.rough != null ? o.rough : (o.metal ? 0.32 : 0.85), metalness: o.metal ? 0.85 : 0,
    emissive: o.emissive || 0x000000, emissiveIntensity: o.emissive ? 1.2 : 1
  });
  MATS[key] = m; return m;
}
function matFor(pv) { if (pv == null) return mat(0xff00ff); if (typeof pv === 'number') return mat(pv); return mat(pv.c, { metal: pv.m, rough: pv.r }); }
const MAT_ICE = new THREE.MeshStandardMaterial({ color: 0xa8e6ff, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.85, emissive: 0x1a4a66 });
const MAT_CHAR = new THREE.MeshStandardMaterial({ color: 0x1c1512, roughness: 1 });
const GEOS = {};
const box = (w, h, d) => GEOS['b' + w + ',' + h + ',' + d] || (GEOS['b' + w + ',' + h + ',' + d] = new THREE.BoxGeometry(w, h, d));
const cyl = (rt, rb, h, s = 10, open = false) => { const k = 'c' + [rt, rb, h, s, open]; return GEOS[k] || (GEOS[k] = new THREE.CylinderGeometry(rt, rb, h, s, 1, open)); };
const cone = (r, h, s = 10) => { const k = 'k' + [r, h, s]; return GEOS[k] || (GEOS[k] = new THREE.ConeGeometry(r, h, s)); };
const sph = (r, s = 10) => { const k = 's' + [r, s]; return GEOS[k] || (GEOS[k] = new THREE.SphereGeometry(r, s, Math.max(6, s * 0.7 | 0))); };
const torus = (r, t) => { const k = 't' + [r, t]; return GEOS[k] || (GEOS[k] = new THREE.TorusGeometry(r, t, 6, 20)); };
function mk(geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; return o; }

/* orientation: object at a, local +Y toward b, local +Z toward ref */
const _ox = new V3(), _oy = new V3(), _oz = new V3(), _om = new THREE.Matrix4();
function orientTo(obj, a, b, ref) {
  _oy.subVectors(b, a); const L = _oy.length();
  if (L < 1e-6) _oy.set(0, 1, 0); else _oy.multiplyScalar(1 / L);
  _oz.copy(ref); _oz.addScaledVector(_oy, -_oz.dot(_oy));
  if (_oz.lengthSq() < 1e-6) {
    _oz.set(1, 0, 0); if (Math.abs(_oy.x) > 0.8) _oz.set(0, 0, 1);
    _oz.addScaledVector(_oy, -_oz.dot(_oy));
  }
  _oz.normalize(); _ox.crossVectors(_oy, _oz);
  _om.makeBasis(_ox, _oy, _oz); obj.quaternion.setFromRotationMatrix(_om); obj.position.copy(a);
}
/* two-bone IK */
const _i1 = new V3(), _i2 = new V3();
function ik2(a, t, l1, l2, pole, outMid, outEnd) {
  const d = _i1.subVectors(t, a); let L = d.length();
  L = clamp(L, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.999);
  if (d.lengthSq() < 1e-8) d.set(0, -1, 0); d.normalize();
  outEnd.copy(a).addScaledVector(d, L);
  const ca = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1); const sa = Math.sqrt(1 - ca * ca);
  const p = _i2.copy(pole).addScaledVector(d, -pole.dot(d));
  if (p.lengthSq() < 1e-8) { p.set(0, 0, 1).addScaledVector(d, -d.z); }
  p.normalize();
  outMid.copy(a).addScaledVector(d, l1 * ca).addScaledVector(p, l1 * sa);
}
/* closest points between segments p1q1 and p2q2 */
const _d1 = new V3(), _d2 = new V3(), _rr = new V3(), _c1 = new V3(), _c2 = new V3();
function segSeg(p1, q1, p2, q2) {
  _d1.subVectors(q1, p1); _d2.subVectors(q2, p2); _rr.subVectors(p1, p2);
  const a = _d1.dot(_d1), e = _d2.dot(_d2), f = _d2.dot(_rr);
  let s, t;
  if (a <= 1e-9 && e <= 1e-9) { s = t = 0; }
  else if (a <= 1e-9) { s = 0; t = clamp(f / e, 0, 1); }
  else {
    const c = _d1.dot(_rr);
    if (e <= 1e-9) { t = 0; s = clamp(-c / a, 0, 1); }
    else {
      const b = _d1.dot(_d2), den = a * e - b * b;
      s = den !== 0 ? clamp((b * f - c * e) / den, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
    }
  }
  _c1.copy(p1).addScaledVector(_d1, s); _c2.copy(p2).addScaledVector(_d2, t);
  return _c1.distanceToSquared(_c2);
}

/* ================= AUDIO (synth) ================= */
const SFX = {
  ctx: null, master: null, muted: false, nb: null, last: {},
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    this.ctx = new C(); this.out = this.ctx.createGain(); this.master = this.ctx.createGain(); this.stepBus = this.ctx.createGain(); this.master.connect(this.out); this.stepBus.connect(this.out);
    const comp = this.ctx.createDynamicsCompressor(); this.out.connect(comp); comp.connect(this.ctx.destination); this.applyVolumes();
    const len = this.ctx.sampleRate; const b = this.ctx.createBuffer(1, len, this.ctx.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.nb = b; this.loadBanks();
  },
  /* recorded sounds: banks of variants decoded from sfx.js; every effect below tries them first and falls back to synthesis */
  banks: {}, lastIdx: {}, loading: false,
  loadBanks() {
    if (this.loading || !window.SUNDER_SFX || !this.ctx) return; this.loading = true;
    for (const [k, list] of Object.entries(window.SUNDER_SFX)) { const B = this.banks[k] = [];
      for (const b64 of list) { try { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const pr = this.ctx.decodeAudioData(u.buffer, buf => B.push(buf), () => { }); if (pr && pr.catch) pr.catch(() => { }); } catch (e) { } } }
  },
  /* left/right placement from where the sound is relative to the camera */
  panOf(pos) { if (!pos || !G.camTarget) return 0; const cy = G.camYaw || 0, dx = pos.x - G.camTarget.x, dz = pos.z - G.camTarget.z; return clamp((dx * Math.cos(cy) - dz * Math.sin(cy)) / 14, -0.85, 0.85); },
  play(k, pos, o) {
    const c = this.ctx; if (!c || this.muted) return false; const B = this.banks[k]; if (!B || !B.length) return false; o = o || {};
    const d = this.micDist(pos), v = (o.v != null ? o.v : 0.6) * (pos ? this.vol(pos, o.range) : 1); if (v < 0.01) return true;
    let i = Math.floor(Math.random() * B.length); if (B.length > 1 && i === this.lastIdx[k]) i = (i + 1) % B.length; this.lastIdx[k] = i;
    const s = c.createBufferSource(); s.buffer = B[i]; s.playbackRate.value = (o.rate || 1) * (1 + (Math.random() * 2 - 1) * (o.jit != null ? o.jit : 0.07));
    const g = c.createGain(); g.gain.value = v; const bus = o.bus === 'step' ? this.stepBus : this.master; const pn = this.panOf(pos);
    // distance (and footsteps always) take the top end off, so far sounds feel far
    const lp = pos ? clamp(20000 * Math.pow(this.MIC_REF / Math.max(this.MIC_REF, d), 1.5), 900, 20000) * (o.dull || 1) : 20000 * (o.dull || 1);
    if (lp < 16000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.5; s.connect(f); f.connect(g); } else s.connect(g);
    if (pn && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pn; g.connect(p); p.connect(bus); } else g.connect(bus);
    s.start(); return true;
  },
  /* what's underfoot: snow in the Rime, boards on floors, cobbles in walled places, grass or dirt elsewhere */
  surface(p) {
    if (!p) return 'step_dirt'; const gh = GH(p.x, p.z);
    if (SHARED.CITY_MODE) { const C = SHARED.city(); if (C) { if (p.y > gh + 0.12) return 'step_wood'; for (const a of C.areas) if (a.k === 'grass' && p.x > a.x0 && p.x < a.x1 && p.z > a.z0 && p.z < a.z1) { for (const q of C.areas) if (q.k === 'path' && p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1) return 'step_stone'; return 'step_grass'; } if (gh < -0.1) return 'step_dirt'; return 'step_stone'; } }   // City: paving everywhere, grass in the parks
    if (p.y > gh + 0.12) return 'step_wood'; if (p.x > SHARED.DUN.x && !SHARED.inMoba(p.x, p.z)) return 'step_stone'; if (SHARED.settlementAt && SHARED.settlementAt(p.x, p.z, 0)) return 'step_dirt';
    const b = SHARED.BIOMES && SHARED.BIOMES[SHARED.biomeAt(p.x, p.z)]; if (b && (b.id === 'snow')) return 'step_snow'; if (b && (b.id === 'badlands' || b.id === 'ash')) return 'step_dirt'; return 'step_grass';
  },
  vols: { master: 0.8, fx: 0.7, steps: 0.35, music: 0.2, amb: 0.25 },
  applyVolumes() { if (!this.ctx) return; this.out.gain.value = this.vols.master; this.master.gain.value = this.vols.fx * 0.7; this.stepBus.gain.value = this.vols.steps * 0.9; },
  /* the listener is a microphone on the camera aimed at your character: zoom in and things get louder and brighter, zoom out and they get quieter and duller */
  /* you hear from where your character stands, not from the camera high overhead: measured from the camera, something at your feet and something forty
     metres off were nearly the same distance away, so far-off hammering and shouting came through almost as loud as your own */
  MIC_REF: 6,
  micDist(pos) { if (!pos) return this.MIC_REF; const m = typeof me === 'function' ? me() : null, L = m ? m.pos : G.camTarget; if (!L) return pos.distanceTo(camera.position); return Math.hypot(pos.x - L.x, pos.z - L.z); },
  vol(pos, range) { if (!pos) return 1; const d = this.micDist(pos), R = range || 45; if (d > R) return 0; return 0.85 * Math.pow(this.MIC_REF / Math.max(this.MIC_REF, d), 1.35) * clamp((R - d) / 12, 0, 1); },
  ok(name, gap) { const t = performance.now(); if (this.last[name] && t - this.last[name] < gap) return false; this.last[name] = t; return true; },
  noise(o) {
    const c = this.ctx; if (!c || this.muted) return; const v = (o.v || 0.5) * this.vol(o.pos); if (v < 0.01) return;
    const s = c.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const f = c.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.value = o.f || 1000; f.Q.value = o.q || 1;
    const t = c.currentTime; if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (o.a || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    s.connect(f); f.connect(g); g.connect(o.bus === 'step' ? this.stepBus : this.master); s.start(t, Math.random() * 0.5); s.stop(t + o.dur + 0.05);
  },
  tone(o) {
    const c = this.ctx; if (!c || this.muted) return; const v = (o.v || 0.3) * this.vol(o.pos); if (v < 0.01) return;
    const os = c.createOscillator(); os.type = o.type || 'sine'; const t = c.currentTime;
    os.frequency.setValueAtTime(o.f, t); if (o.f2) os.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (o.a || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    os.connect(g); g.connect(this.master); os.start(t); os.stop(t + o.dur + 0.05);
  },
  swing(p, heavy) { if (!this.ok('sw', 30)) return; if (this.play('swing', p, { v: heavy ? 0.42 : 0.36, rate: heavy ? 0.72 : 1, dull: heavy ? 0.5 : 1 })) return; this.noise({ dur: heavy ? 0.32 : 0.2, f: heavy ? 450 : 900, f2: heavy ? 1300 : 2600, q: 1.2, v: 0.22, pos: p }); },
  hit(p, big) { if (this.play(big ? 'hit_big' : 'hit', p, { v: big ? 0.8 : 0.65 })) return; this.noise({ dur: 0.12, f: 220, q: 0.8, v: big ? 0.7 : 0.5, type: 'lowpass', pos: p }); this.tone({ f: big ? 90 : 130, f2: 40, dur: 0.15, v: 0.4, pos: p }); },
  squish(p) { if (!this.ok('sq', 40)) return; if (this.play('squish', p, { v: 0.55 })) return; this.noise({ dur: 0.28, f: 650, f2: 160, q: 2, v: 0.55, pos: p }); this.noise({ dur: 0.2, f: 1500, f2: 400, q: 3, v: 0.25, pos: p, a: 0.03 }); },
  clang(p) { if (!this.ok('clang', 40)) return; if (this.play('clang', p, { v: 0.5 })) return; const b = rand(900, 1400); [1, 2.76, 5.4].forEach((m, i) => this.tone({ f: b * m, dur: 0.5 / (i + 1), v: 0.16 / (i + 1), type: 'triangle', pos: p })); this.noise({ dur: 0.08, f: 4000, q: 1, v: 0.3, pos: p }); },
  twang(p) { this.tone({ f: 190, f2: 120, dur: 0.25, v: 0.25, type: 'triangle', pos: p }); this.noise({ dur: 0.15, f: 2500, f2: 800, q: 2, v: 0.15, pos: p }); },
  thunk(p) { if (!this.ok('th', 30)) return; if (this.play('thunk', p, { v: 0.5 })) return; this.noise({ dur: 0.07, f: 400, q: 1, v: 0.35, pos: p }); this.tone({ f: 220, f2: 110, dur: 0.08, v: 0.2, pos: p }); },
  boom(p) { this.noise({ dur: 1.3, f: 500, f2: 50, q: 0.7, v: 1.0, type: 'lowpass', pos: p, a: 0.01 }); this.tone({ f: 70, f2: 28, dur: 0.9, v: 0.6, pos: p }); },
  zap(p) { for (let i = 0; i < 3; i++) this.noise({ dur: 0.25, f: 3000 + i * 1500, f2: 600, q: 4, v: 0.22, pos: p }); this.tone({ f: 120, f2: 60, dur: 0.3, v: 0.2, type: 'sawtooth', pos: p }); },
  fire(p) { this.noise({ dur: 0.5, f: 300, f2: 900, q: 0.6, v: 0.3, pos: p, a: 0.05 }); },
  frost(p) { this.noise({ dur: 0.3, f: 5000, f2: 2000, q: 5, v: 0.2, pos: p }); this.tone({ f: 1800, f2: 2600, dur: 0.2, v: 0.08, pos: p }); },
  shatter(p) { for (let i = 0; i < 4; i++) this.tone({ f: rand(2000, 5000), dur: 0.3, v: 0.08, type: 'triangle', pos: p }); this.noise({ dur: 0.4, f: 5000, q: 1, v: 0.4, pos: p }); },
  whoosh(p) { if (this.play('swing', p, { v: 0.45, rate: 0.6, dull: 0.4 })) return; this.noise({ dur: 0.5, f: 200, f2: 1300, q: 0.8, v: 0.5, pos: p, a: 0.05 }); },
  chop(p) { if (!this.ok('chop', 40)) return; if (this.play('chop', p, { v: 0.6 })) return; this.noise({ dur: 0.09, f: 900, q: 1.5, v: 0.45, pos: p }); this.tone({ f: 260, f2: 140, dur: 0.07, v: 0.25, type: 'triangle', pos: p }); },
  clink(p) { if (!this.ok('clink', 40)) return; if (this.play('mine', p, { v: 0.6 })) return; this.tone({ f: rand(1800, 2600), dur: 0.12, v: 0.15, type: 'triangle', pos: p }); this.noise({ dur: 0.05, f: 3500, q: 2, v: 0.25, pos: p }); },
  thud(p, big) { if (this.play(big ? 'thud_big' : 'thud', p, { v: big ? 0.85 : 0.5, rate: big ? 0.75 : 1 })) { if (big) this.tone({ f: 60, f2: 30, dur: 0.6, v: 0.35, pos: p }); return; } this.noise({ dur: big ? 0.7 : 0.15, f: big ? 180 : 300, f2: big ? 60 : 120, q: 0.8, v: big ? 0.9 : 0.4, type: 'lowpass', pos: p }); if (big) this.tone({ f: 60, f2: 30, dur: 0.6, v: 0.5, pos: p }); },
  click(p) { if (this.play('ui_click', p, { v: 0.35, jit: 0.02 })) return; this.tone({ f: 600, f2: 300, dur: 0.06, v: 0.25, type: 'square', pos: p }); },
  step(p) { if (!this.ok('step', 70)) return; if (this.play(this.surface(p), p, { v: 0.09, bus: 'step', jit: 0.12, range: 40, dull: 0.18 })) return; this.noise({ dur: 0.05, f: 260, q: 1, v: 0.07, type: 'lowpass', pos: p, bus: 'step' }); },
  roll(p) { if (this.play('cloth', p, { v: 0.5, bus: 'step' })) return; this.noise({ dur: 0.35, f: 300, f2: 120, q: 0.7, v: 0.3, type: 'lowpass', pos: p, a: 0.04, bus: 'step' }); this.noise({ dur: 0.25, f: 900, f2: 400, q: 1, v: 0.12, pos: p, a: 0.03 }); },
  climb(p) { if (this.play('cloth', p, { v: 0.35, bus: 'step', rate: 0.9 })) return; this.noise({ dur: 0.18, f: 500, f2: 250, q: 1, v: 0.18, pos: p, bus: 'step' }); this.tone({ f: 150, f2: 110, dur: 0.12, v: 0.08, pos: p }); },
  dodge(p) { this.noise({ dur: 0.22, f: 1600, f2: 3200, q: 2, v: 0.18, pos: p }); },
  heal(p) { if (this.play('magic', p, { v: 0.4, jit: 0.03 })) return; [523, 659, 784].forEach((f, i) => setTimeout(() => this.tone({ f, dur: 0.35, v: 0.09, type: 'sine', pos: p }), i * 70)); this.noise({ dur: 0.5, f: 4000, f2: 7000, q: 6, v: 0.06, pos: p, a: 0.1 }); },
  wrap(p) { if (this.play('cloth', p, { v: 0.3, rate: 1.2 })) return; this.noise({ dur: 0.4, f: 2200, f2: 1400, q: 1.5, v: 0.1, pos: p, a: 0.1 }); },
  pickup() { if (this.play('pickup', null, { v: 0.45 })) return; this.tone({ f: 500, f2: 900, dur: 0.12, v: 0.2, type: 'triangle' }); },
  scream(p, pitch, race) {
    if (!this.ok('scream', 260)) return; { const vb = this.voiceBank(race, true); if (vb === 'hurt') return; /* people stay quiet when hurt; monsters keep their voices */ if (this.play(vb, p, { v: 0.4 })) return; }
    return; const c = this.ctx; if (!c || this.muted) return; const v = 0.2 * this.vol(p); if (v < 0.01) return;
    const t = c.currentTime, dur = rand(0.5, 1.0), base = pitch * rand(0.9, 1.15);
    const os = c.createOscillator(); os.type = 'sawtooth';
    os.frequency.setValueAtTime(base * 0.8, t); os.frequency.linearRampToValueAtTime(base * 1.5, t + dur * 0.25); os.frequency.linearRampToValueAtTime(base * 0.9, t + dur);
    const lfo = c.createOscillator(); lfo.frequency.value = rand(6, 11); const lg = c.createGain(); lg.gain.value = base * 0.06; lfo.connect(lg); lg.connect(os.frequency);
    const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = rand(750, 950); f1.Q.value = 5;
    const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = rand(1200, 1500); f2.Q.value = 6;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.05); g.gain.setValueAtTime(v, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    os.connect(f1); os.connect(f2); f1.connect(g); f2.connect(g); g.connect(this.master);
    os.start(t); lfo.start(t); os.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  },
  voiceBank(race, hurt) { return race === 'zombie' || race === 'undead' ? 'zombie' : race === 'ghost' || race === 'spectre' || race === 'wraith' ? 'shade' : race === 'abomination' || race === 'giant' || race === 'troglodyte' ? 'ogre' : hurt ? 'hurt' : 'grunt'; },
  grunt(p, pitch, race) { if (!this.ok('grunt', 120)) return; { const vb = this.voiceBank(race, false); if (vb !== 'grunt' && this.play(vb, p, { v: 0.3 })) return; } return; this.tone({ f: pitch * 0.5, f2: pitch * 0.32, dur: 0.18, v: 0.16, type: 'sawtooth', pos: p }); }
};

/* ================= KEY BINDINGS ================= */
// every rebindable action and its default key. Keyboard events are translated to the default key's code before the rest of the game sees them,
// so the game's own key checks never change; the Esc menu rebinds, and labels like <kbd>F</kbd> are rewritten to the player's keys
const KEYBINDS = [
  ['up', 'Move up', 'KeyW', 'Movement'], ['down', 'Move down', 'KeyS', 'Movement'], ['left', 'Move left', 'KeyA', 'Movement'], ['right', 'Move right', 'KeyD', 'Movement'],
  ['jump', 'Jump / climb', 'Space', 'Movement'], ['sprint', 'Sprint (hold)', 'ShiftLeft', 'Movement'], ['crouch', 'Crouch (hold) · tap twice to roll', 'ControlLeft', 'Movement'],
  ['draw', 'Draw / sheathe (hold) · turn while building · respawn', 'KeyR', 'Actions'], ['gather', 'Gather, pick up, loot', 'KeyE', 'Actions'], ['use', 'Use: doors, fires, storage, mounts', 'KeyF', 'Actions'],
  ['drop', 'Drop (Shift: whole stack)', 'KeyG', 'Actions'], ['kick', 'Kick', 'KeyC', 'Actions'], ['feint', 'Feint (cancel a swing)', 'KeyQ', 'Actions'], ['ammo', 'Switch ammunition', 'KeyB', 'Actions'],
  ['pull', 'Pull out stuck arrows', 'KeyP', 'Actions'], ['sleep', 'Sleep in a bed / auto-walk', 'KeyN', 'Actions'],
  ['ab1', 'Ability 1', 'KeyZ', 'Abilities'], ['ab2', 'Ability 2', 'KeyX', 'Abilities'], ['ab3', 'Ability 3', 'KeyT', 'Abilities'], ['ab4', 'Ability 4', 'KeyY', 'Abilities'], ['ab5', 'Ability 5', 'KeyU', 'Abilities'],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => ['hot' + n, 'Hotbar slot ' + n, 'Digit' + n, 'Hotbar']),
  ['inv', 'Inventory & crafting', 'KeyI', 'Windows'], ['char', 'Character sheet', 'KeyK', 'Windows'], ['galaxy', 'Talent constellation', 'KeyJ', 'Windows'], ['map', 'Map', 'KeyM', 'Windows'], ['build', 'Build mode', 'KeyL', 'Windows'],
  ['help', 'Help', 'KeyH', 'Windows'], ['cam', 'Reset the camera', 'KeyV', 'Windows'],
  ['petmenu', 'Pet menu (nearest pet)', 'Quote', 'Pets'], ['petstay', 'Pets: stay', 'BracketLeft', 'Pets'], ['petfollow', 'Pets: follow', 'BracketRight', 'Pets'], ['petattack', 'Pets: attack what you point at', 'Backslash', 'Pets'], ['petstance', 'Pets: next stance (defensive, aggressive, passive)', 'Semicolon', 'Pets']
];
// City: abilities, the hotbar, building, pets, the talent sky, the map and the inventory are Sunder's and not in the city (yet)
const CITY_OFF = new Set(['ab1', 'ab2', 'ab3', 'ab4', 'ab5', 'hot1', 'hot2', 'hot3', 'hot4', 'hot5', 'hot6', 'hot7', 'hot8', 'inv', 'char', 'galaxy', 'map', 'build', 'petmenu', 'petstay', 'petfollow', 'petattack', 'petstance', 'ammo', 'pull', 'sleep', 'drop', 'help']);
const KEYBINDS_OFF = KEYBINDS.filter(b => CITY_OFF.has(b[0])); for (const b of KEYBINDS_OFF) KEYBINDS.splice(KEYBINDS.indexOf(b), 1);
KEYBINDS_OFF.push(['tabinv', '', 'Tab', '']);
const KEYS_FIXED = [['Left mouse', 'Punch (where the mouse is)'], ['Right mouse', 'Block'], ['Alt + mouse', 'Turn the camera'], ['Mouse wheel', 'Zoom: overhead, over the shoulder, first person'], ['F', 'Get in or out of a car'], ['W A S D · Space', 'Drive · handbrake (in a car)'], ['E', 'Talk to someone · cash machine · buy a hot dog (hold: work a shift) · horn in a car'], ['P', 'Phone: money, work, map, talks'], ['Enter', 'Chat'], ['Esc', 'Menu · close windows']];
const Keys = {
  bind: {}, trans: {}, lab: {}, capture: null, ver: 0,
  def(id) { const k = KEYBINDS.find(b => b[0] === id); return k ? k[2] : ''; },
  code(id) { return this.bind[id] || this.def(id); },
  name(code) { if (!code) return '—'; if (code === 'Unbound') return '—'; const m = { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'Alt', AltRight: 'R-Alt', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', CapsLock: 'Caps', Enter: 'Enter' };
    return m[code] || code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ').replace(/^Arrow/, ''); },
  label(id) { return this.name(this.code(id)); },
  load() { try { this.bind = JSON.parse(localStorage.getItem('sunderKeys') || '{}') || {}; } catch (e) { this.bind = {}; } this.build(); },
  save() { try { localStorage.setItem('sunderKeys', JSON.stringify(this.bind)); } catch (e) { } this.build(); },
  set(id, code) {   // a key already used by another action swaps with it
    const old = this.code(id); for (const [o] of KEYBINDS) if (o !== id && this.code(o) === code) this.bind[o] = old; this.bind[id] = code;
    for (const [o, , d] of KEYBINDS) if (this.bind[o] === d) delete this.bind[o]; this.save(); },
  reset() { this.bind = {}; this.save(); },
  build() {
    this.ver++; this.trans = {}; this.lab = {}; const used = new Set(KEYBINDS.map(([id]) => this.code(id)));
    for (const [id, , d] of KEYBINDS) { const c = this.code(id); if (c !== d) { this.trans[c] = d; this.lab[this.name(d)] = this.name(c); } }
    for (const [, , d] of KEYBINDS) if (!used.has(d) && !this.trans[d]) this.trans[d] = 'Unbound';
    for (const [, , d] of KEYBINDS_OFF) if (!used.has(d) && !this.trans[d] && d !== 'KeyP') this.trans[d] = 'Unbound';   // (P is the city's phone)   // City: Sunder's keys for things the city does not have
    if (typeof document !== 'undefined') document.querySelectorAll('[data-keys]').forEach(el => { el.innerHTML = this.relabel(el.dataset.keys); });
  },
  // <kbd>F</kbd> in any prompt or help text becomes the key the player actually uses
  relabel(html) { if (!html || !Object.keys(this.lab).length) return html; return html.replace(/<kbd>([^<]{1,8})<\/kbd>/g, (m, t) => this.lab[t] ? `<kbd>${this.lab[t]}</kbd>` : m); }
};
Keys.load();
{ const typing = e => e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
  const fix = e => { if (typing(e)) return;
    if (Keys.capture && e.type === 'keydown') { e.preventDefault(); e.stopImmediatePropagation(); const cb = Keys.capture; Keys.capture = null; cb(e.code === 'Escape' ? null : e.code); return; }
    if (Keys.capture) { e.stopImmediatePropagation(); return; }
    const t = Keys.trans[e.code]; if (t) Object.defineProperty(e, 'code', { value: t, configurable: true }); };
  addEventListener('keydown', fix, true); addEventListener('keyup', fix, true); }
/* ================= INPUT ================= */
const Input = { keys: {}, pressed: {}, mx: innerWidth / 2, my: innerHeight / 2, lDown: false, rDown: false, lPress: false, flick: new THREE.Vector2(), dir: 'right', wheel: 0 };
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return; Input.keys[e.code] = true; Input.pressed[e.code] = true;
});
addEventListener('keyup', e => { Input.keys[e.code] = false; });
addEventListener('blur', () => { Input.keys = {}; Input.lDown = Input.rDown = false; });
const cvs = renderer.domElement;
cvs.addEventListener('mousedown', e => { if (e.button === 0) { Input.lDown = true; Input.lPress = true; } if (e.button === 2) { Input.rDown = true; Input.rPress = true; } });
addEventListener('mouseup', e => { if (e.button === 0) Input.lDown = false; if (e.button === 2) Input.rDown = false; });
addEventListener('mousemove', e => {
  const dx = e.movementX != null ? e.movementX : e.clientX - Input.mx, dy = e.movementY != null ? e.movementY : e.clientY - Input.my;
  Input.flick.x += dx; Input.flick.y += dy; if (document.pointerLockElement !== cvs) { Input.mx = e.clientX; Input.my = e.clientY; }
});
cvs.addEventListener('contextmenu', e => e.preventDefault());
cvs.addEventListener('wheel', e => { const sg = Math.sign(e.deltaY || e.deltaX); e.preventDefault(); if (typeof BuildMode !== 'undefined' && BuildMode.on) { if (e.altKey) G.zoom = clamp(G.zoom + sg * 0.08, 0.5, G.zoomMax || 3.2); else if (e.shiftKey) Input.wheel += sg; else BuildMode.step(sg); return; } Input.wheel += sg; }, { passive: false });
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

/* ================= ITEMS ================= */
const SKINS = [0xf1c9a5, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0x6b4226, 0xd9a07a];
const HAIRS = [0x2b1d14, 0x4a3020, 0x8a6a3a, 0xd9c27a, 0x111111, 0x8b3a1a, 0x9a9a9a];
const CLOTH = [0x3b5d8f, 0x4f7a3a, 0x8a3b2b, 0x7a6a3a, 0x5a3a6a, 0x2f5f6f, 0x9a7a4a, 0x6a2a2a, 0x444a55, 0xa08060, 0xb08a3a, 0x305040];
const STEEL = 0xbcc2ca, DSTEEL = 0x8a9199, CHAIN = { c: 0x858c94, m: 1, r: 0.6 }, LEATHER = 0x6b4a2b, DLEATHER = 0x3e2a1a, WOOD = 0x7a5230, GOLD = 0xd4a92a;
const MET = c => ({ c, m: 1 });
const ITEMS = new Proxy({}, { get(t, k) { if (k in t) return t[k]; if (typeof k === 'string' && (k.startsWith('ring_') || k.startsWith('neck_')) && window.SHARED) { const d = SHARED.ringDef(k); if (!d) return undefined; const T = SHARED.RING_TIERS[d.ring.tier]; return (t[k] = { id: k, name: d.name, slot: d.slot, cat: T.name + (d.ring.neck ? ' necklace' : ' ring'), armor: {}, ring: d.ring, desc: SHARED.describeRing(d.ring) }); } return undefined; } });
function defItem(id, d) { d.id = id; ITEMS[id] = d; return d; }
const BELT = { seg: 'torso', s: 'box', d: [0.285, 0.035, 0.185], p: [0, 0.13, 0], c: 0x2e2015 };

// melee
defItem('cutlass', { name: 'Cutlass', slot: 'main', cat: 'One-handed sword', wtype: 'melee', dmg: 23, speed: 1.3, reach: 0.66, kind: 'cut', dism: 0.8, knock: 3, desc: 'A short, curved pirate blade. Quick to swing.' });
defItem('sword', { name: 'Arming Sword', slot: 'main', cat: 'One-handed sword', wtype: 'melee', dmg: 24, speed: 1.15, reach: 0.74, kind: 'cut', dism: 0.75, knock: 3, desc: 'Balanced and reliable.' });
defItem('dagger', { name: 'Dagger', slot: 'main', cat: 'Dagger', wtype: 'melee', dmg: 15, speed: 1.6, reach: 0.28, kind: 'cut', dism: 0.5, knock: 2, desc: 'Very fast, very short.' });
defItem('axe', { name: 'Battle Axe', slot: 'main', cat: 'One-handed axe', wtype: 'melee', dmg: 30, speed: 0.95, reach: 0.64, kind: 'cut', dism: 1.3, knock: 4, desc: 'Takes limbs off easily.' });
defItem('mace', { name: 'Flanged Mace', slot: 'main', cat: 'One-handed mace', wtype: 'melee', dmg: 28, speed: 1.0, reach: 0.5, kind: 'blunt', dism: 0.12, knock: 7, desc: 'Ignores half of armor. Knocks people over.' });
defItem('club', { name: 'Wooden Club', slot: 'main', cat: 'Club', wtype: 'melee', dmg: 16, speed: 1.1, reach: 0.56, kind: 'blunt', dism: 0.04, knock: 6, desc: 'A stick, but heavier.' });
defItem('greatsword', { name: 'Greatsword', slot: 'main', cat: 'Two-handed sword', wtype: 'melee', twoH: true, dmg: 40, speed: 0.82, reach: 1.12, kind: 'cut', dism: 1.4, knock: 6, offGrip: -0.17, desc: 'Long reach, wide arcs.' });
defItem('warhammer', { name: 'War Hammer', slot: 'main', cat: 'Two-handed hammer', wtype: 'melee', twoH: true, dmg: 46, speed: 0.7, reach: 0.9, kind: 'blunt', dism: 0.3, knock: 13, offGrip: -0.3, headPop: true, desc: 'Overhead blows to the head can pop it.' });
defItem('execaxe', { name: "Executioner's Axe", slot: 'main', cat: 'Two-handed axe', wtype: 'melee', twoH: true, dmg: 50, speed: 0.66, reach: 0.95, kind: 'cut', dism: 2.2, knock: 7, offGrip: -0.32, desc: 'Slow. Dismembers almost every hit.' });
defItem('spear', { name: 'Spear', slot: 'main', cat: 'Polearm', wtype: 'melee', twoH: true, spear: true, dmg: 30, speed: 1.05, reach: 1.45, kind: 'pierce', dism: 0.2, knock: 4, offGrip: 0.45, desc: 'Every attack is a long thrust.' });
// ranged
defItem('shortbow', { name: 'Short Bow', slot: 'main', cat: 'Bow', wtype: 'bow', twoH: true, dmg: 30, draw: 0.7, vel: 34, L: 0.42, desc: 'Hold to draw, release to loose. Needs arrows. About a second to nock the next one.' });
defItem('longbow', { name: 'Longbow', slot: 'main', cat: 'Bow', wtype: 'bow', twoH: true, dmg: 50, draw: 1.2, vel: 46, L: 0.72, desc: 'Slow draw, punches through. Needs arrows. A second and a half to nock the next one.' });
defItem('crossbow', { name: 'Crossbow', slot: 'main', cat: 'Crossbow', wtype: 'xbow', twoH: true, dmg: 58, reload: 4.5, vel: 52, desc: 'Click to fire. Needs bolts. Slow to reload (4.5 s).' });
defItem('arbalest', { name: 'Arbalest', slot: 'main', cat: 'Heavy crossbow', wtype: 'xbow', twoH: true, dmg: 90, reload: 7.0, vel: 64, big: true, desc: 'Brutal bolts, very long reload (7 s). Needs bolts.' });
defItem('flintlock_pistol', { name: 'Flintlock Pistol', slot: 'main', cat: 'Firearm', wtype: 'gun', dmg: 70, reload: 7.5, vel: 95, desc: 'Click to fire one heavy iron ball. Reloading with the ramrod takes 7.5 s. Needs iron balls.' });
defItem('flintlock_rifle', { name: 'Flintlock Rifle', slot: 'main', cat: 'Firearm', wtype: 'gun', twoH: true, dmg: 125, reload: 11, vel: 130, desc: 'Very accurate, very deadly. Reloading takes 11 s. Needs iron balls.' });
for (let t = 1; t <= 5; t++) { const WN = ['Rough', 'Fine', 'Tempered', 'Masterwork', 'Mythic'][t - 1], RN = ['Faint', 'Lesser', 'Greater', 'Grand', 'Mythic'][t - 1], rar = ['', 'common', 'uncommon', 'rare', 'epic', 'legendary'][t];
  defItem('whetstone_' + t, { name: WN + ' Whetstone', slot: null, cat: 'Whetstone · ' + rar, desc: `Stand at an anvil and drag this onto a weapon. It leaves the weapon with one bonus picked by chance: more damage, faster attacks, heavier blows, stronger spells, or better attributes. Tier ${t} of 5: the higher the tier, the stronger the bonus. Using another replaces the bonus with a new roll.` });
  defItem('rune_' + t, { name: RN + ' Enchantment Rune', slot: null, cat: 'Rune · ' + rar, desc: `Stand at an anvil and drag this onto a piece of armour or a cape. It leaves it with one bonus picked by chance: health, toughness, speed, stamina, healing, insight, or better attributes. Tier ${t} of 5: the higher the tier, the stronger the bonus. Using another replaces the bonus with a new roll.` }); }
defItem('undead_essence', { name: 'Undead Essence', slot: null, cat: 'Resource', desc: 'Black, gritty powder that clings to the risen dead. It smells of sulfur and grave dirt.' });
for (let t = 1; t <= 5; t++) { const R = ['I', 'II', 'III', 'IV', 'V'][t - 1];
  defItem('essence_c' + t, { name: 'Corporeal Essence ' + R, slot: null, cat: 'Essence', desc: `A warm, heavy drop of life force, tier ${R}. Creatures leave these when they die; tougher ones leave higher tiers. Combine with an Incorporeal Essence ${R} to make a Portal Key ${R}.` });
  defItem('essence_i' + t, { name: 'Incorporeal Essence ' + R, slot: null, cat: 'Essence', desc: `A cold wisp that slips between your fingers, tier ${R}. Only the dead that walk at night leave these. Combine with a Corporeal Essence ${R} to make a Portal Key ${R}.` });
  defItem('portal_key_' + t, { name: 'Portal Key ' + R, slot: null, cat: 'Key', desc: `Double-click it out in the wild to tear open a portal to a tier ${R} dungeon. The portal stays open for 3 minutes so friends can follow.` }); }
defItem('iron_ball', { name: 'Iron Shot', slot: null, cat: 'Ammo', desc: 'Round iron shot for flintlocks. Forge 8 from an iron bar at an anvil. Every shot also burns a gunpowder satchel.' });
defItem('stone_shot', { name: 'Stone Shot', slot: null, cat: 'Ammo', desc: 'Chipped pebbles for a flintlock: 2 stones make 8 by hand. Weak and wild. Every shot also burns a gunpowder satchel.' });
defItem('silver_shot', { name: 'Silver Shot', slot: null, cat: 'Ammo', desc: 'Dense shot cast from silver coin at an anvil. Hits harder than iron. Every shot also burns a gunpowder satchel.' });
defItem('powder_satchel', { name: 'Gunpowder Satchel', slot: null, cat: 'Ammo', desc: 'Black powder in a cloth satchel. A flintlock burns one with every shot. 2 charcoal, 1 flint and 2 fiber make 6 at a crafting table.' });
// wands
defItem('wand_fire', { name: 'Wand of Fire', slot: 'main', cat: 'Wand', wtype: 'wand', spell: 'fire', cd: 1.0, color: 0xff6a1a, desc: 'Fireballs that explode and burn.' });
defItem('wand_frost', { name: 'Frost Wand', slot: 'main', cat: 'Wand', wtype: 'wand', spell: 'frost', cd: 0.45, color: 0x8fe3ff, desc: 'Ice shards freeze targets. Hit frozen people to shatter them.' });
defItem('wand_storm', { name: 'Storm Wand', slot: 'main', cat: 'Wand', wtype: 'wand', spell: 'storm', cd: 0.9, color: 0xc8b8ff, desc: 'Chain lightning between nearby bodies.' });
defItem('wand_heal', { name: 'Healing Wand', slot: 'main', cat: 'Wand', wtype: 'wand', spell: 'heal', cd: 1.3, color: 0x7dffb0, desc: 'Heals whoever you aim at for 30, or yourself if nobody is there. Costs 28 mana.' });
defItem('bandage', { name: 'Bandage', slot: null, cat: 'Medical', desc: 'Takes 3 seconds to apply. Stops bleeding and heals 40. Use from the hotbar or double-click.' });
defItem('wand_force', { name: 'Wand of Force', slot: 'main', cat: 'Wand', wtype: 'wand', spell: 'force', cd: 1.1, color: 0xf2f2ff, desc: 'A cone blast that throws people like dolls.' });
// shields
defItem('shield_round', { name: 'Round Shield', slot: 'off', cat: 'Shield', shield: true, armor: { arms: 0.05 }, weight: 0.03, desc: 'Blocks from any direction while held up. Stops arrows.' });
defItem('shield_kite', { name: 'Kite Shield', slot: 'off', cat: 'Shield', shield: true, armor: { arms: 0.1 }, weight: 0.06, desc: 'Bigger, heavier, sturdier.' });
// head
defItem('cap_leather', { name: 'Leather Cap', slot: 'head', cat: 'Helmet', armor: { head: 0.15 }, vis: { adds: [{ seg: 'head', s: 'box', d: [0.212, 0.085, 0.232], p: [0, 0.255, 0], c: LEATHER }] } });
defItem('helm_iron', { name: 'Great Helm', slot: 'head', cat: 'Helmet', armor: { head: 0.62 }, weight: 0.06, vis: { hideHair: true, hideFace: true, adds: [
  { seg: 'head', s: 'box', d: [0.236, 0.262, 0.246], p: [0, 0.17, 0], c: MET(STEEL) },
  { seg: 'head', s: 'box', d: [0.17, 0.022, 0.01], p: [0, 0.19, 0.124], c: 0x111111 },
  { seg: 'head', s: 'box', d: [0.02, 0.05, 0.2], p: [0, 0.315, 0], c: MET(DSTEEL) }] } });
defItem('helm_kettle', { name: 'Kettle Hat', slot: 'head', cat: 'Helmet', armor: { head: 0.42 }, weight: 0.03, vis: { hideHair: true, adds: [
  { seg: 'head', s: 'box', d: [0.216, 0.09, 0.232], p: [0, 0.255, 0], c: MET(DSTEEL) },
  { seg: 'head', s: 'cyl', d: [0.175, 0.175, 0.016, 14], p: [0, 0.215, 0], c: MET(DSTEEL) }] } });
defItem('hat_wizard', { name: 'Wizard Hat', slot: 'head', cat: 'Hat', armor: {}, vis: { hideHair: true, adds: [
  { seg: 'head', s: 'cyl', d: [0.2, 0.2, 0.016, 14], p: [0, 0.27, 0], c: 0x3d2470 },
  { seg: 'head', s: 'cone', d: [0.11, 0.34, 10], p: [0, 0.44, -0.02], r: [-0.25, 0, 0], c: 0x3d2470 }] } });
defItem('hood', { name: 'Hood', slot: 'head', cat: 'Hood', armor: { head: 0.05 }, vis: { hideHair: true, adds: [
  { seg: 'head', s: 'box', d: [0.228, 0.05, 0.236], p: [0, 0.29, -0.005], c: 0x3c4a2e },
  { seg: 'head', s: 'box', d: [0.228, 0.25, 0.05], p: [0, 0.17, -0.105], c: 0x3c4a2e },
  { seg: 'head', s: 'box', d: [0.025, 0.22, 0.2], p: [0.108, 0.17, 0], c: 0x3c4a2e },
  { seg: 'head', s: 'box', d: [0.025, 0.22, 0.2], p: [-0.108, 0.17, 0], c: 0x3c4a2e }] } });
defItem('crown', { name: 'Crown', slot: 'head', cat: 'Hat', armor: {}, vis: { adds: [
  { seg: 'head', s: 'cyl', d: [0.112, 0.112, 0.05, 12, true], p: [0, 0.3, 0], c: MET(GOLD) },
  { seg: 'head', s: 'cone', d: [0.02, 0.06, 4], p: [0.09, 0.35, 0], c: MET(GOLD) }, { seg: 'head', s: 'cone', d: [0.02, 0.06, 4], p: [-0.09, 0.35, 0], c: MET(GOLD) },
  { seg: 'head', s: 'cone', d: [0.02, 0.06, 4], p: [0, 0.35, 0.09], c: MET(GOLD) }, { seg: 'head', s: 'cone', d: [0.02, 0.06, 4], p: [0, 0.35, -0.09], c: MET(GOLD) }] } });
// chest
function tunicItem(color) {
  const id = 'tunic_' + color.toString(16); if (ITEMS[id]) return id;
  defItem(id, { name: 'Tunic', slot: 'chest', cat: 'Clothing', armor: { torso: 0.02 }, vis: { paint: { waist: color, chest: color, uArm: color }, adds: [BELT] } }); return id;
}
function trousersItem(color) {
  const id = 'trousers_' + color.toString(16); if (ITEMS[id]) return id;
  defItem(id, { name: 'Trousers', slot: 'legs', cat: 'Clothing', armor: {}, vis: { paint: { hips: color, thigh: color, shin: color } } }); return id;
}
defItem('jerkin', { name: 'Leather Jerkin', slot: 'chest', cat: 'Light armor', armor: { torso: 0.2, arms: 0.1 }, weight: 0.02, vis: { paint: { waist: LEATHER, chest: LEATHER, uArm: 0x584030 }, adds: [BELT, { seg: 'torso', s: 'box', d: [0.37, 0.05, 0.215], p: [0, 0.5, 0], c: DLEATHER }] } });
defItem('chainmail', { name: 'Chainmail', slot: 'chest', cat: 'Medium armor', armor: { torso: 0.42, arms: 0.3 }, weight: 0.08, vis: { paint: { waist: CHAIN, chest: CHAIN, uArm: CHAIN, fArm: CHAIN }, adds: [BELT, { seg: 'torso', s: 'box', d: [0.315, 0.12, 0.205], p: [0, 0.0, 0], c: CHAIN }] } });
defItem('plate', { name: 'Plate Cuirass', slot: 'chest', cat: 'Heavy armor', armor: { torso: 0.66, arms: 0.38 }, weight: 0.16, vis: { paint: { waist: CHAIN, chest: CHAIN, uArm: CHAIN, fArm: CHAIN }, adds: [
  { seg: 'torso', s: 'box', d: [0.4, 0.27, 0.246], p: [0, 0.42, 0], c: MET(STEEL) },
  { seg: 'torso', s: 'box', d: [0.305, 0.2, 0.216], p: [0, 0.22, 0], c: MET(STEEL) },
  { seg: 'torso', s: 'box', d: [0.325, 0.1, 0.222], p: [0, 0.06, 0], c: MET(DSTEEL) },
  { seg: 'uArm', s: 'box', d: [0.15, 0.11, 0.15], p: [0, 0.035, 0], c: MET(STEEL) },
  { seg: 'fArm', s: 'box', d: [0.1, 0.13, 0.1], p: [0, 0.1, 0], c: MET(DSTEEL) }] } });
defItem('robe', { name: 'Wizard Robe', slot: 'chest', cat: 'Robe', armor: { torso: 0.05 }, vis: { paint: { waist: 0x3a2a6b, chest: 0x3a2a6b, uArm: 0x3a2a6b, fArm: 0x3a2a6b, hips: 0x3a2a6b }, adds: [
  { seg: 'torso', s: 'cyl', d: [0.165, 0.27, 0.52, 10], p: [0, -0.17, 0], c: 0x3a2a6b },
  { seg: 'torso', s: 'box', d: [0.29, 0.04, 0.19], p: [0, 0.12, 0], c: GOLD }] } });
defItem('doublet', { name: 'Noble Doublet', slot: 'chest', cat: 'Clothing', armor: { torso: 0.06 }, vis: { paint: { waist: 0x8a1f2a, chest: 0x8a1f2a, uArm: 0x5a1a20, fArm: 0x5a1a20 }, adds: [BELT, { seg: 'torso', s: 'box', d: [0.02, 0.3, 0.012], p: [0, 0.33, 0.108], c: MET(GOLD) }] } });
// legs
defItem('trousers', { name: 'Brown Trousers', slot: 'legs', cat: 'Clothing', armor: {}, vis: { paint: { hips: 0x5a4a3a, thigh: 0x5a4a3a, shin: 0x5a4a3a } } });
defItem('trousers_dark', { name: 'Dark Trousers', slot: 'legs', cat: 'Clothing', armor: {}, vis: { paint: { hips: 0x2e3038, thigh: 0x2e3038, shin: 0x2e3038 } } });
defItem('pants_leather', { name: 'Leather Pants', slot: 'legs', cat: 'Light armor', armor: { legs: 0.15 }, weight: 0.01, vis: { paint: { hips: DLEATHER, thigh: 0x4a3322, shin: 0x4a3322 } } });
defItem('greaves', { name: 'Plate Greaves', slot: 'legs', cat: 'Heavy armor', armor: { legs: 0.55 }, weight: 0.1, vis: { paint: { hips: CHAIN, thigh: CHAIN, shin: CHAIN }, adds: [
  { seg: 'thigh', s: 'box', d: [0.15, 0.34, 0.15], p: [0, 0.22, 0.004], c: MET(STEEL) },
  { seg: 'shin', s: 'box', d: [0.122, 0.32, 0.13], p: [0, 0.2, 0.006], c: MET(STEEL) },
  { seg: 'shin', s: 'sph', d: [0.058, 8], p: [0, 0.0, 0.03], c: MET(DSTEEL) }] } });
defItem('kilt', { name: 'Kilt', slot: 'legs', cat: 'Clothing', armor: {}, vis: { paint: { hips: 0x2f5a3a }, adds: [{ seg: 'torso', s: 'box', d: [0.33, 0.26, 0.225], p: [0, -0.06, 0], c: 0x2f5a3a }, { seg: 'torso', s: 'box', d: [0.335, 0.02, 0.228], p: [0, -0.1, 0], c: 0xa02020 }] } });
// feet
defItem('boots', { name: 'Leather Boots', slot: 'feet', cat: 'Boots', armor: { legs: 0.05 }, vis: { paint: { foot: DLEATHER }, adds: [{ seg: 'shin', s: 'box', d: [0.116, 0.13, 0.116], p: [0, 0.35, 0], c: DLEATHER }] } });
defItem('sabatons', { name: 'Iron Sabatons', slot: 'feet', cat: 'Heavy armor', armor: { legs: 0.12 }, weight: 0.03, vis: { paint: { foot: MET(DSTEEL) }, adds: [{ seg: 'foot', s: 'box', d: [0.1, 0.22, 0.085], p: [0, 0.06, -0.025], c: MET(STEEL) }, { seg: 'shin', s: 'box', d: [0.124, 0.12, 0.124], p: [0, 0.35, 0], c: MET(STEEL) }] } });
defItem('sandals', { name: 'Sandals', slot: 'feet', cat: 'Shoes', armor: {}, vis: { adds: [{ seg: 'foot', s: 'box', d: [0.096, 0.22, 0.02], p: [0, 0.055, -0.065], c: LEATHER }] } });
// hands
defItem('gloves', { name: 'Leather Gloves', slot: 'hands', cat: 'Gloves', armor: { arms: 0.05 }, vis: { paint: { hand: 0x4a3322 } } });
defItem('gauntlets', { name: 'Gauntlets', slot: 'hands', cat: 'Heavy armor', armor: { arms: 0.15 }, weight: 0.02, vis: { paint: { hand: MET(DSTEEL) }, adds: [{ seg: 'fArm', s: 'box', d: [0.104, 0.12, 0.104], p: [0, 0.18, 0], c: MET(STEEL) }] } });
// back
defItem('satchel', { name: 'Satchel', slot: 'back', cat: 'Pack', armor: {}, desc: 'Worn on your back, where a cape would go: 8 more places in your inventory. Take it off or drop it and whatever was in those places stays inside it.',
  vis: { adds: [{ seg: 'torso', s: 'box', d: [0.2, 0.17, 0.09], p: [-0.17, 0.12, -0.1], c: 0x8a6a44 }, { seg: 'torso', s: 'box', d: [0.21, 0.07, 0.095], p: [-0.17, 0.19, -0.1], c: 0x6a4c30 }, { seg: 'torso', s: 'box', d: [0.045, 0.56, 0.25], p: [0, 0.33, 0], c: 0x4a3322, r: [0, 0, -0.62] }, { seg: 'torso', s: 'box', d: [0.03, 0.03, 0.012], p: [-0.17, 0.16, -0.15], c: 0xb89a4a }] } });
defItem('backpack', { name: 'Backpack', slot: 'back', cat: 'Pack', armor: {}, desc: 'Worn on your back, where a cape would go: 16 more places in your inventory. Take it off or drop it and whatever was in those places stays inside it.',
  vis: { adds: [{ seg: 'torso', s: 'box', d: [0.3, 0.36, 0.16], p: [0, 0.34, -0.2], c: 0x7a5a38 }, { seg: 'torso', s: 'box', d: [0.31, 0.13, 0.17], p: [0, 0.47, -0.2], c: 0x5a4028 }, { seg: 'torso', s: 'box', d: [0.2, 0.14, 0.05], p: [0, 0.26, -0.3], c: 0x6a4c30 }, { seg: 'torso', s: 'box', d: [0.04, 0.4, 0.26], p: [0.12, 0.36, -0.02], c: 0x4a3322 }, { seg: 'torso', s: 'box', d: [0.04, 0.4, 0.26], p: [-0.12, 0.36, -0.02], c: 0x4a3322 }, { seg: 'torso', s: 'box', d: [0.03, 0.03, 0.012], p: [0, 0.42, -0.29], c: 0xb89a4a }] } });
defItem('explorer_pack', { name: 'Explorer\'s Pack', slot: 'back', cat: 'Pack', armor: {}, desc: 'Worn on your back, where a cape would go: 24 more places in your inventory. Take it off or drop it and whatever was in those places stays inside it.',
  vis: { adds: [{ seg: 'torso', s: 'box', d: [0.34, 0.46, 0.2], p: [0, 0.36, -0.22], c: 0x6a5234 }, { seg: 'torso', s: 'box', d: [0.35, 0.14, 0.21], p: [0, 0.53, -0.22], c: 0x4a3622 }, { seg: 'torso', s: 'cyl', d: [0.075, 0.075, 0.4, 10], p: [0, 0.66, -0.22], c: 0x8a3a2a, r: [0, 0, 1.5708] }, { seg: 'torso', s: 'box', d: [0.22, 0.16, 0.06], p: [0, 0.26, -0.34], c: 0x5a4028 }, { seg: 'torso', s: 'box', d: [0.09, 0.2, 0.08], p: [0.2, 0.28, -0.22], c: 0x5a4028 }, { seg: 'torso', s: 'box', d: [0.09, 0.2, 0.08], p: [-0.2, 0.28, -0.22], c: 0x5a4028 },
    { seg: 'torso', s: 'box', d: [0.02, 0.5, 0.02], p: [0.17, 0.36, -0.12], c: MET(DSTEEL) }, { seg: 'torso', s: 'box', d: [0.02, 0.5, 0.02], p: [-0.17, 0.36, -0.12], c: MET(DSTEEL) }, { seg: 'torso', s: 'box', d: [0.04, 0.4, 0.26], p: [0.12, 0.36, -0.02], c: 0x3a2a1c }, { seg: 'torso', s: 'box', d: [0.04, 0.4, 0.26], p: [-0.12, 0.36, -0.02], c: 0x3a2a1c }] } });
defItem('cape_red', { name: 'Red Cape', slot: 'back', cat: 'Cape', armor: {}, cape: { c: 0x9a1a1a, len: 0.85 } });
defItem('cape_blue', { name: 'Blue Cape', slot: 'back', cat: 'Cape', armor: {}, cape: { c: 0x1d4a9a, len: 0.85 } });
defItem('cloak_dark', { name: 'Traveler Cloak', slot: 'back', cat: 'Cloak', armor: { torso: 0.03 }, cape: { c: 0x2a2a30, len: 1.05 } });
defItem('cape_royal', { name: 'Royal Cape', slot: 'back', cat: 'Cape', armor: {}, cape: { c: 0x5a1a7a, len: 1.1 } });
defItem('quiver', { name: 'Quiver', slot: 'quiver', cat: 'Accessory', desc: 'Worn in its own quiver slot, alongside a cape or pack. Adds four places to your bags that hold only arrows and bolts. An enchantment rune on it (at an anvil) gives an archer\'s power: faster draws, free shots, flaming or freezing arrows, or a second arrow.', armor: {}, vis: { adds: [
  { seg: 'torso', s: 'cyl', d: [0.05, 0.045, 0.42, 8], p: [0.07, 0.36, -0.15], r: [0, 0, 0.45], c: LEATHER },
  { seg: 'torso', s: 'box', d: [0.07, 0.05, 0.07], p: [0.17, 0.56, -0.15], r: [0, 0, 0.45], c: 0xe8e0d0 }] } });

defItem('stone_axe', { name: 'Stone Axe', slot: 'main', cat: 'Tool', wtype: 'melee', dmg: 16, speed: 1.0, reach: 0.56, kind: 'cut', dism: 0.7, knock: 3, desc: 'Chops standing trees, branches off fallen trees, and trunks into logs.' });
defItem('stone_pick', { name: 'Stone Pickaxe', slot: 'main', cat: 'Tool', wtype: 'melee', dmg: 14, speed: 0.9, reach: 0.56, kind: 'pierce', dism: 0.2, knock: 3, desc: 'Breaks boulders into stones.' });
defItem('stone_knife', { name: 'Stone Knife', slot: 'main', cat: 'Tool', wtype: 'melee', dmg: 11, speed: 1.5, reach: 0.26, kind: 'cut', dism: 0.45, knock: 2, desc: 'Fast and short.' });
defItem('wood_spear', { name: 'Wooden Spear', slot: 'main', cat: 'Weapon', wtype: 'melee', twoH: true, spear: true, dmg: 20, speed: 1.0, reach: 1.3, kind: 'pierce', dism: 0.2, knock: 4, offGrip: 0.45, desc: 'Long reach, two-handed thrusts.' });
defItem('iron_axe', { name: 'Iron Axe', slot: 'main', cat: 'Tool', wtype: 'melee', dmg: 22, speed: 1.05, reach: 0.6, kind: 'cut', dism: 0.9, knock: 3, desc: 'Chops trees, branches and logs twice as fast as stone.' });
defItem('iron_pick', { name: 'Iron Pickaxe', slot: 'main', cat: 'Tool', wtype: 'melee', dmg: 19, speed: 0.95, reach: 0.6, kind: 'pierce', dism: 0.25, knock: 3, desc: 'Breaks boulders twice as fast and gets more ore out of them.' });
defItem('fishing_rod', { name: 'Fishing Rod', slot: 'main', cat: 'Tool', wtype: 'melee', rod: true, dmg: 3, speed: 1.0, reach: 0.9, kind: 'blunt', dism: 0, knock: 1, desc: 'Hold left mouse to cast (longer is farther). When the float goes under, click to hook the fish, hold to reel, and let go while it runs.' });
defItem('hoe', { name: 'Hoe', slot: 'main', cat: 'Tool', wtype: 'melee', dmg: 9, speed: 1.1, reach: 0.6, kind: 'blunt', dism: 0, knock: 3, desc: 'Tills soil into farm plots (Build tab, Farming).' });
defItem('bucket', { name: 'Bucket', slot: null, cat: 'Tool', desc: 'Press F at the water to fill it.' });
defItem('bucket_water', { name: 'Bucket of Water', slot: null, cat: 'Tool', desc: 'Press F at a farm plot to water every plot around you.' });
defItem('acorn', { name: 'Acorn', slot: null, cat: 'Seed', desc: 'Grows an oak. Plant a tree: put it on your hotbar and press its key facing open ground. Grows to full size in about 20 minutes. Felled trees drop these.' });
defItem('pine_cone', { name: 'Pine Cone', slot: null, cat: 'Seed', desc: 'Grows a pine. Plant a tree: put it on your hotbar and press its key facing open ground. Grows to full size in about 20 minutes. Felled trees drop these.' });
defItem('birch_seed', { name: 'Birch Seeds', slot: null, cat: 'Seed', desc: 'Grows a birch. Plant a tree: put it on your hotbar and press its key facing open ground. Grows to full size in about 20 minutes. Felled trees drop these.' });
defItem('carrot_seed', { name: 'Carrot Seeds', slot: null, cat: 'Seed', desc: 'Plant in a farm plot (F). Ready in about a day if watered.' });
defItem('onion_seed', { name: 'Onion Sets', slot: null, cat: 'Seed', desc: 'Plant in a farm plot (F). Ready in about a day if watered.' });
defItem('wheat_seed', { name: 'Wheat Seeds', slot: null, cat: 'Seed', desc: 'Plant in a farm plot (F). Ready in about a day and a half if watered.' });
defItem('wheat', { name: 'Wheat', slot: null, cat: 'Crop', desc: 'Knead three into dough at a crafting table.' });
defItem('dough', { name: 'Dough', slot: null, cat: 'Food', food: 2, desc: 'Bake it on a campfire.' });
defItem('bread', { name: 'Bread', slot: null, cat: 'Food', food: 40, desc: 'Warm and filling.' });
defItem('egg', { name: 'Egg', slot: null, cat: 'Food', food: 4, desc: 'Laid by tame chickens. Boil it on a campfire.' });
defItem('boiled_egg', { name: 'Boiled Egg', slot: null, cat: 'Food', food: 16, desc: 'Simple and good.' });
for (const id in SHARED.POTIONS) { const P = SHARED.POTIONS[id]; defItem(id, { name: P.name, slot: null, cat: 'Potion', food: 0, desc: `${P.desc || SHARED.describeMods(P.mods)} Lasts ${Math.round(P.t / 60)} minutes. Drink it with right-click. Brewed in a cauldron.` }); }
defItem('potion_regrowth', { name: 'Potion of Regrowth', slot: null, cat: 'Potion', food: 10, desc: 'Drink it (right-click) and every limb you have lost grows back. Brewed in a cauldron from undead essence, mushrooms, berries and water.' });
defItem('vegetable_soup', { name: 'Vegetable Soup', slot: null, cat: 'Meal', food: 35, desc: 'Carrots, onion and mushroom simmered in a cauldron.' });
defItem('rabbit_stew', { name: 'Rabbit Stew', slot: null, cat: 'Meal', food: 50, desc: 'Rabbit, carrot and onion stewed in a cauldron. The best meal there is.' });
defItem('smoked_venison', { name: 'Smoked Venison', slot: null, cat: 'Food', food: 28, desc: 'Smoked on a rack. Long-lasting energy.' });
defItem('driftwood', { name: 'Driftwood', slot: null, cat: 'Resource', desc: 'Sea-bleached wood fished out of the water. Split two into two planks (crafting).' });
defItem('shark_meat', { name: 'Raw Shark', slot: null, cat: 'Food', food: 4, desc: 'Cook it on a campfire, or smoke it into jerky.' });
defItem('shark_steak', { name: 'Shark Steak', slot: null, cat: 'Food', food: 24, desc: 'Firm and filling. Restores health.' });
defItem('whale_meat', { name: 'Raw Whale Meat', slot: null, cat: 'Food', food: 5, desc: 'Dark and rich. Cook it, or smoke it into jerky.' });
defItem('whale_steak', { name: 'Whale Steak', slot: null, cat: 'Food', food: 30, desc: 'Restores health and stamina.' });
defItem('crab_meat', { name: 'Raw Crab', slot: null, cat: 'Food', food: 3, desc: 'Boil it on a campfire.' });
defItem('boiled_crab', { name: 'Boiled Crab', slot: null, cat: 'Food', food: 22, desc: 'Sweet and rich. Restores health and stamina.' });
defItem('chitin', { name: 'Chitin Plate', slot: null, cat: 'Resource', desc: 'A hard, light plate of crab shell. Make chitin armour from it at a crafting table.' });
defItem('king_claw', { name: "King Crab's Claw", slot: null, cat: 'Trophy', desc: 'A claw as long as your arm, taken from the King Crab of the Tide Cave.' });
defItem('chitin_helm', { name: 'Chitin Helm', slot: 'head', cat: 'Helmet', armor: { head: 0.36 }, weight: 0.02, vis: { hideHair: true, adds: [{ seg: 'head', s: 'sph', d: [0.135, 10], p: [0, 0.2, 0], c: 0xb8482a }, { seg: 'head', s: 'box', d: [0.03, 0.05, 0.16], p: [0, 0.33, -0.02], c: 0x8a2a18 }, { seg: 'head', s: 'cone', d: [0.03, 0.09, 5], p: [0.08, 0.3, -0.04], c: 0xe8d8c0 }, { seg: 'head', s: 'cone', d: [0.03, 0.09, 5], p: [-0.08, 0.3, -0.04], c: 0xe8d8c0 }] } });
defItem('chitin_cuirass', { name: 'Chitin Cuirass', slot: 'chest', cat: 'Medium armor', armor: { torso: 0.4, arms: 0.22 }, weight: 0.05, vis: { paint: { waist: 0x8a2a18, chest: 0xb8482a, uArm: 0xa83a20 }, adds: [BELT, { seg: 'torso', s: 'box', d: [0.3, 0.06, 0.21], p: [0, 0.38, 0.005], c: 0x8a2a18 }, { seg: 'torso', s: 'box', d: [0.3, 0.06, 0.21], p: [0, 0.26, 0.005], c: 0x8a2a18 }] } });
defItem('chitin_greaves', { name: 'Chitin Greaves', slot: 'legs', cat: 'Medium armor', armor: { legs: 0.36 }, weight: 0.04, vis: { paint: { hips: 0x8a2a18, thigh: 0xa83a20, shin: 0xb8482a }, adds: [{ seg: 'shin', s: 'box', d: [0.12, 0.3, 0.13], p: [0, 0.2, 0.006], c: 0xb8482a }] } });
defItem('fae_crystal', { name: 'Fae Crystal', slot: null, cat: 'Resource', desc: 'A violet crystal that hums faintly. Mined on the Fae Isle, or taken from wisps. Brewed into fae potions.' });
defItem('moonbloom', { name: 'Moonbloom', slot: null, cat: 'Herb', desc: 'A pale flower that glows at night. Grows only on the Fae Isle. Brew it into a Moonbloom Elixir.' });
defItem('glowcap', { name: 'Glowcap', slot: null, cat: 'Food', food: 5, desc: 'A softly glowing mushroom. Eat it for a burst of stamina, or brew it into Fae Fleetfoot.' });
defItem('heartwood', { name: 'Ancient Heartwood', slot: null, cat: 'Trophy', desc: 'The living heart of the Elder Treant, still warm.' });
defItem('cooked_fish', { name: 'Grilled Fish', slot: null, cat: 'Food', food: 16, desc: 'A small fish cooked over the fire. Restores some health.' });
defItem('fish_steak', { name: 'Fish Steak', slot: null, cat: 'Food', food: 26, desc: 'A thick cut from a big fish, cooked. Restores health.' });
defItem('smoked_fish', { name: 'Smoked Fish', slot: null, cat: 'Food', food: 22, desc: 'Smoked on a rack. Keeps well, and keeps your stamina up.' });
for (const [k, f] of Object.entries(window.SHARED ? window.SHARED.FISH : {})) { const it = window.SHARED.ITEMS['fish_' + k]; defItem('fish_' + k, { name: f.name, slot: null, cat: f.sea ? 'Sea fish' : 'River fish', food: it.food, desc: `Raw. Cook it on a campfire (${it.cook === 'fish_steak' ? 'a fish steak' : 'grilled fish'}) or smoke it on a rack.` }); }
defItem('jerky', { name: 'Jerky', slot: null, cat: 'Food', food: 20, desc: 'Tough smoked meat. Keeps your stamina coming back.' });
defItem('dried_mushroom', { name: 'Dried Mushrooms', slot: null, cat: 'Food', food: 10, desc: 'Smoked mushrooms. Light but lasting.' });
defItem('minotaur_horn', { name: 'Minotaur Horn', slot: null, cat: 'Trophy', desc: 'Torn from the Minotaur. Proof of a hard fight.' });
defItem('giant_tooth', { name: "Giant's Tooth", slot: null, cat: 'Trophy', desc: 'As big as your fist.' });
defItem('eye_lens', { name: 'Giant Eye Lens', slot: null, cat: 'Trophy', desc: 'It still seems to follow you.' });
defItem('centaur_hoof', { name: 'Centaur Hoof', slot: null, cat: 'Trophy', desc: 'Shod in iron, scarred from battle.' });
defItem('knight_sigil', { name: "Black Knight's Sigil", slot: null, cat: 'Trophy', desc: 'Cut from the Black Knight\'s surcoat.' });
defItem('gold_coin', { name: 'Gold Coin', slot: null, cat: 'Money', desc: 'Dropped by bandits and found in boss chests. 100 gold recruits a companion from town.' });
defItem('silver_coin', { name: 'Silver Coin', slot: null, cat: 'Money', desc: 'Worth a tenth of a gold coin.' });
defItem('iron_rod', { name: 'Iron Rod', slot: null, cat: 'Metal', desc: 'Shafts for iron arrows and bolts.' });
defItem('arrow_crude', { name: 'Crude Arrow', slot: null, cat: 'Ammo', desc: 'For bows. Flies wild and hits soft.' });
defItem('arrow_feather', { name: 'Fletched Arrow', slot: null, cat: 'Ammo', desc: 'For bows. Accurate.' });
defItem('arrow_iron', { name: 'Iron Arrow', slot: null, cat: 'Ammo', desc: 'For bows. Accurate and hits 30% harder.' });
defItem('arrow_fire', { name: 'Fire Arrow', slot: null, cat: 'Ammo', desc: 'For bows. Lit as you loose it: sets people, beasts and wooden buildings on fire. Press B with a bow in hand to shoot these.' });
defItem('bolt_fire', { name: 'Fire Bolt', slot: null, cat: 'Ammo', desc: 'For crossbows. Sets people, beasts and wooden buildings on fire. Press B with a crossbow in hand to shoot these.' });
defItem('bolt_crude', { name: 'Crude Bolt', slot: null, cat: 'Ammo', desc: 'For crossbows. Flies wild.' });
defItem('bolt_feather', { name: 'Fletched Bolt', slot: null, cat: 'Ammo', desc: 'For crossbows. Accurate.' });
defItem('bolt_iron', { name: 'Iron Bolt', slot: null, cat: 'Ammo', desc: 'For crossbows. Accurate and hits 30% harder.' });
defItem('cauldron', { name: 'Cauldron', slot: null, cat: 'Cooking', desc: 'Open a campfire (F) and hang this over it to cook soups and stews.' });
defItem('sand', { name: 'Sand', slot: null, cat: 'Resource', desc: 'Dug from a beach (E). A furnace melts it into glass jars.' });
defItem('jar', { name: 'Glass Jar', slot: null, cat: 'Resource', desc: 'Made from sand at a furnace. Carry one at night and catch fireflies in it (E) to make a firefly lamp.' });
defItem('firefly_lamp', { name: 'Firefly Lamp', slot: null, cat: 'Resource', desc: 'A jar of fireflies. Set it down from the build menu (lights): on the ground, a floor or a table. It needs no fuel.' });
defItem('clay', { name: 'Clay', slot: null, cat: 'Resource', desc: 'Dug from reddish clay banks along rivers and lakes (F). Mold it into bricks and roof tiles.' });
defItem('raw_brick', { name: 'Unfired Brick', slot: null, cat: 'Resource', desc: 'Soft clay brick. Fire it in a brick kiln.' });
defItem('brick', { name: 'Brick', slot: null, cat: 'Building', desc: 'Fired clay brick. Builds walls, floors and a furnace.' });
defItem('raw_tile', { name: 'Unfired Roof Tile', slot: null, cat: 'Resource', desc: 'Soft clay tile. Fire it in a brick kiln.' });
defItem('roof_tile', { name: 'Roof Tile', slot: null, cat: 'Building', desc: 'Fired clay tile for tile roofs.' });
defItem('iron_ore', { name: 'Iron Ore', slot: null, cat: 'Resource', desc: 'Mined from rusty boulders on cliffs and slopes. Smelt it in a furnace.' });
defItem('iron_bar', { name: 'Iron Bar', slot: null, cat: 'Metal', desc: 'Smelted iron. Forge it into tools, weapons and armor at an anvil.' });
/* armor looks recoloured for another metal: steel and chain parts take the metal's colour, gold trim and leather stay */
function metalVis(vis, col) {
  const dark = (((col >> 16 & 255) * 0.72) << 16) | (((col >> 8 & 255) * 0.72) << 8) | ((col & 255) * 0.72), isMet = v => v === STEEL || v === DSTEEL || v === CHAIN.c;
  const re = c => c == null ? c : typeof c === 'number' ? (isMet(c) ? (c === CHAIN.c ? dark : col) : c) : (c.m ? Object.assign({}, c, { c: c.c === CHAIN.c || c.c === DSTEEL ? dark : col }) : c);
  const out = Object.assign({}, vis); if (vis.paint) { out.paint = {}; for (const k in vis.paint) out.paint[k] = re(vis.paint[k]); } if (vis.adds) out.adds = vis.adds.map(a => a.c != null ? Object.assign({}, a, { c: re(a.c) }) : a); return out;
}
/* ores, metals and the tools forged from each metal */
/* ---------- armour art pass: layers on top of the painted body, so a set reads as something worn: plates over mail over cloth,
   rolled edges, straps and flares. Each list is added to the piece's own shapes. (torso: hips at 0, neck near 0.55; limbs run from the joint along +y.) ---------- */
{ const more = (id, L) => { const d = ITEMS[id]; if (!d) return; d.vis = d.vis || {}; d.vis.adds = (d.vis.adds || []).concat(L); };
  const T = (d, pp, c, r) => ({ seg: 'torso', s: 'box', d, p: pp, c, r }), TC = (d, pp, c) => ({ seg: 'torso', s: 'cyl', d, p: pp, c });
  const A = (seg, s2, d, pp, c, r) => ({ seg, s: s2, d, p: pp, c, r }), H = (s2, d, pp, c, r) => ({ seg: 'head', s: s2, d, p: pp, c, r });
  const ST = MET(STEEL), DS = MET(DSTEEL), GD = MET(GOLD), LE2 = 0x5a3c22, STRAP = 0x2e2015, PAD = 0x7a6a50;
  // --- leather: a padded jerkin with a hard chest piece, shoulder caps, bracers, a skirt of flaps
  more('jerkin', [T([0.392, 0.21, 0.236], [0, 0.4, 0], LE2), T([0.3, 0.16, 0.012], [0, 0.4, 0.122], DLEATHER), T([0.02, 0.2, 0.014], [0, 0.4, 0.13], STRAP),
    T([0.345, 0.13, 0.222], [0, 0.03, 0], DLEATHER), T([0.14, 0.15, 0.02], [0.095, -0.03, 0.112], LE2, [0.12, 0, 0]), T([0.14, 0.15, 0.02], [-0.095, -0.03, 0.112], LE2, [0.12, 0, 0]), T([0.14, 0.15, 0.02], [0.095, -0.03, -0.112], LE2, [-0.12, 0, 0]), T([0.14, 0.15, 0.02], [-0.095, -0.03, -0.112], LE2, [-0.12, 0, 0]),
    TC([0.1, 0.125, 0.05, 10], [0, 0.555, 0], DLEATHER), T([0.05, 0.52, 0.245], [0, 0.34, 0], STRAP, [0, 0, 0.62]),
    A('uArm', 'box', [0.14, 0.1, 0.14], [0, 0.035, 0], DLEATHER), A('uArm', 'box', [0.125, 0.05, 0.125], [0, 0.105, 0], LE2), A('fArm', 'box', [0.096, 0.13, 0.096], [0, 0.12, 0], DLEATHER), A('fArm', 'box', [0.1, 0.02, 0.1], [0, 0.07, 0], STRAP), A('fArm', 'box', [0.1, 0.02, 0.1], [0, 0.17, 0], STRAP)]);
  // --- chainmail: a hauberk with a mail skirt, a padded collar, a leather harness and steel spaulders
  more('chainmail', [TC([0.17, 0.215, 0.24, 12], [0, -0.07, 0], CHAIN), TC([0.215, 0.222, 0.025, 12], [0, -0.19, 0], DS), TC([0.105, 0.15, 0.07, 10], [0, 0.55, 0], PAD),
    T([0.375, 0.2, 0.232], [0, 0.42, 0], CHAIN), T([0.052, 0.54, 0.25], [0, 0.34, 0], STRAP, [0, 0, 0.6]), T([0.052, 0.54, 0.25], [0, 0.34, 0], STRAP, [0, 0, -0.6]), T([0.07, 0.07, 0.02], [0, 0.36, 0.128], DS),
    A('uArm', 'sph', [0.092, 9], [0, 0.02, 0], DS), A('uArm', 'box', [0.14, 0.06, 0.14], [0, 0.09, 0], CHAIN), A('uArm', 'box', [0.125, 0.03, 0.125], [0, 0.2, 0], DS), A('fArm', 'box', [0.094, 0.11, 0.094], [0, 0.13, 0], DLEATHER)]);
  // --- plate: a breastplate with a keel, a gorget, great pauldrons in lames, couters, a fauld and hanging tassets
  more('plate', [T([0.05, 0.24, 0.03], [0, 0.42, 0.125], ST), TC([0.115, 0.15, 0.075, 10], [0, 0.56, 0], DS), TC([0.125, 0.125, 0.02, 10], [0, 0.6, 0], ST),
    T([0.405, 0.03, 0.252], [0, 0.3, 0], DS), T([0.36, 0.07, 0.24], [0, 0.0, 0], ST), T([0.37, 0.07, 0.245], [0, -0.06, 0], DS),
    T([0.15, 0.2, 0.03], [0.1, -0.13, 0.115], ST, [0.16, 0, 0]), T([0.15, 0.2, 0.03], [-0.1, -0.13, 0.115], ST, [0.16, 0, 0]), T([0.3, 0.15, 0.03], [0, -0.11, -0.108], DS, [-0.05, 0, 0]),
    T([0.2, 0.16, 0.05], [0, 0.44, -0.125], DS),
    A('uArm', 'sph', [0.118, 10], [0, 0.025, 0], ST), A('uArm', 'cyl', [0.1, 0.112, 0.05, 10], [0, 0.095, 0], DS), A('uArm', 'cyl', [0.09, 0.1, 0.05, 10], [0, 0.14, 0], ST), A('uArm', 'box', [0.12, 0.09, 0.12], [0, 0.215, 0], DS),
    A('fArm', 'sph', [0.066, 8], [0, 0.0, -0.012], ST), A('fArm', 'box', [0.108, 0.035, 0.108], [0, 0.045, 0], ST)]);
  // --- legs
  more('pants_leather', [A('thigh', 'box', [0.14, 0.22, 0.14], [0, 0.14, 0], LEATHER), A('thigh', 'box', [0.146, 0.025, 0.146], [0, 0.24, 0], STRAP), A('shin', 'sph', [0.054, 8], [0, 0.0, 0.03], DLEATHER), A('shin', 'box', [0.112, 0.2, 0.06], [0, 0.17, 0.04], LEATHER)]);
  more('greaves', [T([0.34, 0.09, 0.235], [0, -0.03, 0], DS), A('thigh', 'cyl', [0.088, 0.1, 0.07, 10], [0, 0.06, 0], DS), A('thigh', 'box', [0.04, 0.3, 0.03], [0, 0.22, 0.078], DS), A('thigh', 'cyl', [0.086, 0.08, 0.05, 10], [0, 0.385, 0], DS),
    A('shin', 'box', [0.1, 0.07, 0.03], [0, -0.01, 0.075], ST), A('shin', 'box', [0.034, 0.3, 0.03], [0, 0.2, 0.07], DS), A('shin', 'cyl', [0.066, 0.078, 0.05, 10], [0, 0.36, 0], DS)]);
  more('chitin_greaves', [A('thigh', 'box', [0.15, 0.28, 0.15], [0, 0.2, 0.004], 0xa83a20), A('thigh', 'box', [0.156, 0.03, 0.156], [0, 0.1, 0], 0x8a2a18), A('thigh', 'box', [0.156, 0.03, 0.156], [0, 0.3, 0], 0x8a2a18), A('shin', 'cone', [0.05, 0.12, 6], [0, -0.02, 0.05], 0xe8d8c0, [0.5, 0, 0])]);
  // --- feet and hands
  more('boots', [A('shin', 'cyl', [0.072, 0.066, 0.045, 10], [0, 0.29, 0], LEATHER), A('shin', 'box', [0.124, 0.02, 0.124], [0, 0.36, 0], STRAP), A('foot', 'box', [0.104, 0.235, 0.022], [0, 0.06, -0.068], 0x1e150e), A('foot', 'box', [0.1, 0.07, 0.088], [0, 0.14, -0.022], LEATHER)]);
  more('sabatons', [A('foot', 'box', [0.108, 0.07, 0.092], [0, 0.135, -0.02], DS), A('foot', 'box', [0.104, 0.05, 0.09], [0, 0.075, -0.018], ST), A('foot', 'cone', [0.04, 0.07, 6], [0, 0.2, -0.03], DS), A('shin', 'cyl', [0.07, 0.082, 0.05, 10], [0, 0.3, 0], DS)]);
  more('gloves', [A('fArm', 'cyl', [0.052, 0.064, 0.06, 10], [0, 0.2, 0], 0x4a3322), A('fArm', 'box', [0.104, 0.016, 0.104], [0, 0.175, 0], STRAP)]);
  more('gauntlets', [A('fArm', 'cyl', [0.058, 0.08, 0.09, 10], [0, 0.125, 0], ST), A('fArm', 'box', [0.11, 0.022, 0.11], [0, 0.17, 0], DS), A('fArm', 'box', [0.108, 0.045, 0.108], [0, 0.265, 0], DS)]);
  more('chitin_cuirass', [T([0.39, 0.12, 0.24], [0, 0.46, 0], 0xb8482a), T([0.34, 0.07, 0.225], [0, 0.32, 0.004], 0xa83a20), T([0.31, 0.07, 0.218], [0, 0.2, 0.004], 0xb8482a), T([0.03, 0.34, 0.02], [0, 0.34, 0.12], 0x8a2a18),
    A('uArm', 'sph', [0.105, 9], [0, 0.02, 0], 0xb8482a), A('uArm', 'cone', [0.04, 0.12, 6], [0, -0.04, 0], 0xe8d8c0), A('uArm', 'box', [0.13, 0.07, 0.13], [0, 0.12, 0], 0x8a2a18), A('fArm', 'box', [0.1, 0.14, 0.1], [0, 0.12, 0], 0xa83a20)]);
  // --- helmets
  more('cap_leather', [H('box', [0.222, 0.03, 0.24], [0, 0.215, 0], DLEATHER), H('box', [0.024, 0.13, 0.12], [0.104, 0.15, -0.02], LEATHER), H('box', [0.024, 0.13, 0.12], [-0.104, 0.15, -0.02], LEATHER), H('box', [0.21, 0.12, 0.026], [0, 0.16, -0.112], LEATHER),
    H('box', [0.03, 0.095, 0.236], [0, 0.262, 0], DLEATHER), H('sph', [0.02, 6], [0, 0.305, 0], MET(DSTEEL)), H('box', [0.02, 0.1, 0.02], [0.1, 0.07, 0.05], STRAP), H('box', [0.02, 0.1, 0.02], [-0.1, 0.07, 0.05], STRAP)]);
  more('helm_kettle', [H('sph', [0.122, 12], [0, 0.262, 0], MET(STEEL)), H('cyl', [0.2, 0.215, 0.02, 16], [0, 0.222, 0], MET(STEEL)), H('cyl', [0.218, 0.218, 0.012, 16], [0, 0.212, 0], DS), H('box', [0.02, 0.1, 0.25], [0, 0.31, 0], DS),
    H('cyl', [0.128, 0.142, 0.13, 12, true], [0, 0.1, -0.005], CHAIN), H('box', [0.02, 0.12, 0.02], [0.105, 0.09, 0.06], STRAP), H('box', [0.02, 0.12, 0.02], [-0.105, 0.09, 0.06], STRAP)]);
  more('helm_iron', [H('box', [0.25, 0.03, 0.26], [0, 0.3, 0], DS), H('box', [0.21, 0.02, 0.22], [0, 0.322, 0], MET(STEEL)), H('box', [0.034, 0.25, 0.014], [0, 0.17, 0.128], DS), H('box', [0.25, 0.034, 0.014], [0, 0.205, 0.128], DS),
    H('box', [0.085, 0.02, 0.012], [0.062, 0.205, 0.137], 0x0a0a0a), H('box', [0.085, 0.02, 0.012], [-0.062, 0.205, 0.137], 0x0a0a0a),
    H('box', [0.012, 0.012, 0.012], [0.05, 0.12, 0.128], 0x0a0a0a), H('box', [0.012, 0.012, 0.012], [0.08, 0.12, 0.128], 0x0a0a0a), H('box', [0.012, 0.012, 0.012], [0.05, 0.09, 0.128], 0x0a0a0a), H('box', [0.012, 0.012, 0.012], [0.08, 0.09, 0.128], 0x0a0a0a),
    H('box', [0.012, 0.012, 0.012], [-0.05, 0.12, 0.128], 0x0a0a0a), H('box', [0.012, 0.012, 0.012], [-0.08, 0.12, 0.128], 0x0a0a0a), H('box', [0.012, 0.012, 0.012], [-0.05, 0.09, 0.128], 0x0a0a0a), H('box', [0.012, 0.012, 0.012], [-0.08, 0.09, 0.128], 0x0a0a0a),
    H('cyl', [0.135, 0.16, 0.06, 12], [0, 0.04, 0], DS), H('box', [0.244, 0.03, 0.252], [0, 0.085, 0], DS)]);
  more('chitin_helm', [H('box', [0.24, 0.035, 0.25], [0, 0.17, 0.0], 0x8a2a18), H('box', [0.05, 0.12, 0.03], [0.1, 0.11, 0.09], 0xb8482a), H('box', [0.05, 0.12, 0.03], [-0.1, 0.11, 0.09], 0xb8482a), H('cone', [0.035, 0.11, 5], [0, 0.34, 0.07], 0xe8d8c0, [0.5, 0, 0]), H('box', [0.2, 0.12, 0.04], [0, 0.13, -0.11], 0xa83a20)]);
}
{ const SHM = window.SHARED; const where = { flint: 'meadows, plains and the badlands', copper: 'meadows, plains, forest and badlands', tin: 'meadows, plains, swamps', coal: 'forests, swamps, taiga and badlands', iron: 'forests, swamps, taiga, the Rime and badlands', titanium: 'taiga, the Rime and badlands', obsidian: 'the Cinderwaste', mythril: 'the Rime', magmite: 'the Cinderwaste', star: 'fallen stars in the far, dangerous lands' };
  for (const k in SHM.ORES) { const O = SHM.ORES[k]; if (k === 'iron') continue; const bar = O.bar ? ` Smelt it in a furnace into ${SHM.ITEMS[O.bar].name.toLowerCase()}s.` : k === 'coal' ? ' Good fuel, and folded into iron at an anvil it makes steel.' : k === 'flint' ? ' Knap it into a flint knife.' : ' Knap it into an obsidian dagger, or hammer it into darksteel.';
    defItem(O.item, { name: SHM.ITEMS[O.item].name, slot: null, cat: 'Resource', desc: `Mined from boulders in ${where[k]}. Needs a pick of hardness ${O.hard} or more.${bar}` }); }
  defItem('tin_bar', { name: 'Tin Bar', slot: null, cat: 'Metal', desc: 'Soft and pale. Three copper bars and one tin make four bronze at an anvil.' });
  for (const m in SHM.METALS) { const M = SHM.METALS[m]; if (m !== 'iron') defItem(M.bar, { name: SHM.ITEMS[M.bar].name, slot: null, cat: 'Metal', desc: `${M.name}: forge it into tools and swords at an anvil.` });
    for (const t of ['pick', 'axe', 'sword']) { const id = SHM.metalTool(m, t); const W0 = SHM.WEAPONS[id]; if (m === 'iron') { if (ITEMS[id]) Object.assign(ITEMS[id], { dmg: W0.dmg }); continue; }
      defItem(id, { name: SHM.ITEMS[id].name, slot: 'main', cat: t === 'sword' ? 'One-handed sword' : 'Tool', wtype: 'melee', dmg: W0.dmg, speed: W0.speed, reach: W0.reach, kind: W0.kind, dism: W0.dism, knock: W0.knock, metal: m,
        desc: t === 'pick' ? `Breaks ore up to hardness ${M.mine}.` : t === 'axe' ? `Chops ${M.chop}× as fast as stone.` : `A ${M.name.toLowerCase()} arming sword.` }); }
    if (m !== 'iron') for (const t of SHM.METAL_ARMOR) { const id = SHM.metalArmor(m, t), B0 = ITEMS[t]; if (!B0) continue; const S0 = SHM.ITEMS[id];
      defItem(id, Object.assign({}, B0, { name: S0.name, armor: S0.armor, metal: m, base: t, vis: B0.vis ? metalVis(B0.vis, M.col) : undefined, desc: SHM.metalText(B0.desc || '', m) })); }
    if (m !== 'iron') for (const t in SHM.METAL_ARMS) { const A = SHM.METAL_ARMS[t], id = SHM.metalArm(m, t), W0 = SHM.WEAPONS[id], B0 = ITEMS[A.base] || {};
      defItem(id, Object.assign({}, B0, { name: SHM.ITEMS[id].name, dmg: W0.dmg, metal: m, base: A.base, desc: `${B0.desc || ''} Forged from ${M.name.toLowerCase()}: ${W0.dmg} damage (iron ${SHM.WEAPONS[A.base].dmg}).`.trim() })); } }
  defItem('flint_knife', { name: 'Flint Knife', slot: 'main', cat: 'Tool', wtype: 'melee', dmg: 13, speed: 1.5, reach: 0.28, kind: 'cut', dism: 0.55, knock: 2, desc: 'Knapped flint: sharper than a stone knife.' });
  defItem('obsidian_dagger', { name: 'Obsidian Dagger', slot: 'main', cat: 'Dagger', wtype: 'melee', dmg: 21, speed: 1.65, reach: 0.3, kind: 'cut', dism: 0.9, knock: 2, desc: 'Volcanic glass: the sharpest edge there is.' }); }
defItem('stone', { name: 'Stone', slot: null, cat: 'Resource', desc: 'Found on the ground or broken off boulders with a pickaxe.' });
defItem('branch', { name: 'Branch', slot: null, cat: 'Resource', desc: 'Sticks for tools, fires and building. Stack 20 per slot; store them in a barrel of sticks.' });
defItem('log', { name: 'Log', slot: null, cat: 'Carried', desc: 'Carried in both arms, one at a time.' });
defItem('bag', { name: 'Bag', slot: null, cat: 'Container', desc: 'Dropped on death.' });
defItem('fiber', { name: 'Plant Fiber', slot: null, cat: 'Resource', desc: 'Gathered from tall fiber grass. Woven into clothes and torches.' });
defItem('plank', { name: 'Plank', slot: null, cat: 'Building', desc: 'Sawn from a log. Used for floors, doors, beds and roofs. Any kind of plank will do.' });
for (const [w, W0] of Object.entries(SHARED.WOODS)) { defItem('plank_' + w, { name: W0.name + ' Plank', slot: null, cat: 'Building', desc: `Sawn from a ${W0.name.toLowerCase()} log. Anything that asks for planks takes any kind.` }); defItem('log_' + w, { name: W0.name + ' Log', slot: null, cat: 'Wood', desc: `A ${W0.name.toLowerCase()} log. Carried in your arms.` }); }
defItem('carcass_rabbit', { name: 'Rabbit Carcass', slot: null, cat: 'Game', desc: 'Skin it with a knife (crafting panel) for meat and a pelt.' });
defItem('carcass_chicken', { name: 'Chicken Carcass', slot: null, cat: 'Game', desc: 'Pluck it with a knife (crafting panel) for meat and feathers.' });
defItem('carcass_deer', { name: 'Deer Carcass', slot: null, cat: 'Game', desc: 'Too heavy to carry. Press F with a knife to butcher it.' });
defItem('carcass_lion', { name: 'Mountain Lion Carcass', slot: null, cat: 'Game', desc: 'Press F with a knife to butcher it.' });
defItem('carcass_horse', { name: 'Horse Carcass', slot: null, cat: 'Game', desc: 'Press F with a knife to butcher it.' });
for (const k of ['fox', 'goat', 'elk', 'boar', 'wolf', 'snow_wolf', 'bear', 'lurker', 'ash_hound']) defItem('carcass_' + k, { name: window.SHARED.ITEMS['carcass_' + k].name, slot: null, cat: 'Game', desc: 'Too heavy to carry. Press F with a knife to butcher it.' });
defItem('game_meat', { name: 'Raw Game Meat', slot: null, cat: 'Food', food: 4, desc: 'Boar, elk, goat, bear or wolf. Cook it first.' });
defItem('game_steak', { name: 'Game Steak', slot: null, cat: 'Food', food: 24, desc: 'Cooked over a fire. Filling.' });
defItem('wolf_pelt', { name: 'Wolf Pelt', slot: null, cat: 'Hide', desc: 'Two make a wolf pelt cloak at a crafting table.' });
defItem('bear_pelt', { name: 'Bear Pelt', slot: null, cat: 'Hide', desc: 'Makes a heavy bearskin cloak at a crafting table.' });
defItem('lurker_hide', { name: 'Lurker Hide', slot: null, cat: 'Hide', desc: 'Scaly hide from the fens. Makes a tough mantle at a crafting table.' });
defItem('skinned_rabbit', { name: 'Skinned Rabbit', slot: null, cat: 'Food', food: 5, desc: 'Cook it on a campfire. Also tames mountain lions.' });
defItem('cooked_rabbit', { name: 'Roast Rabbit', slot: null, cat: 'Food', food: 30, desc: 'Crisp and filling.' });
defItem('plucked_chicken', { name: 'Plucked Chicken', slot: null, cat: 'Food', food: 5, desc: 'Cook it on a campfire.' });
defItem('roast_chicken', { name: 'Roast Chicken', slot: null, cat: 'Food', food: 35, desc: 'The best meal around.' });
defItem('venison', { name: 'Raw Venison', slot: null, cat: 'Food', food: 5, desc: 'Cook it on a campfire. Mountain lions love it.' });
defItem('venison_steak', { name: 'Venison Steak', slot: null, cat: 'Food', food: 25, desc: 'Rich and lean.' });
defItem('lion_meat', { name: 'Raw Lion Meat', slot: null, cat: 'Food', food: 4, desc: 'Tough. Cook it first.' });
defItem('lion_steak', { name: 'Lion Steak', slot: null, cat: 'Food', food: 22, desc: 'Chewy.' });
defItem('horse_meat', { name: 'Raw Horse Meat', slot: null, cat: 'Food', food: 4, desc: 'Cook it first.' });
defItem('horse_steak', { name: 'Horse Steak', slot: null, cat: 'Food', food: 22, desc: 'Filling.' });
defItem('rabbit_pelt', { name: 'Rabbit Pelt', slot: null, cat: 'Hide', desc: 'Three make a fur hood.' });
defItem('feather', { name: 'Feather', slot: null, cat: 'Resource', desc: 'Light and soft. Fletching comes later.' });
defItem('mine_blueprint', { name: 'Mine Blueprint', slot: null, cat: 'Resources', desc: 'A surveyor\'s plan for sinking a mine shaft. You need one in your bags to lay out a Mine Shaft, and it is used up. Travelling peddlers sell them.' });
defItem('saddlebags', { name: 'Saddlebags', slot: null, cat: 'Pet gear', desc: 'A pair of bags for a tamed animal. Put them on from the pet menu. A horse carries 12 stacks in them, a lion 8, a wolf or deer 6, small animals 3.' });
defItem('barding_leather', { name: 'Leather Barding', slot: null, cat: 'Pet gear', desc: 'Hide armour for a tamed animal of any kind. Put it on from the pet menu: the animal takes a quarter less damage.' });
defItem('barding_iron', { name: 'Iron Barding', slot: null, cat: 'Pet gear', desc: 'Plate armour for a tamed animal of any kind. Put it on from the pet menu: the animal takes 45% less damage.' });
defItem('deer_hide', { name: 'Deer Hide', slot: null, cat: 'Hide', desc: 'Stitch it into leather caps, boots, pants and jerkins at a crafting table.' });
defItem('lion_pelt', { name: 'Lion Pelt', slot: null, cat: 'Hide', desc: 'Make a cape out of it at a crafting table.' });
defItem('horse_hide', { name: 'Horse Hide', slot: null, cat: 'Hide', desc: 'Thick hide.' });
defItem('cape_lion', { name: 'Lion Pelt Cape', slot: 'back', cat: 'Cape', armor: { torso: 0.04 }, cape: { c: 0xc8955a, len: 0.75 } });
defItem('cape_wolf', { name: 'Wolf Pelt Cloak', slot: 'back', cat: 'Cape', armor: { torso: 0.05 }, cape: { c: 0x7a7670, len: 0.8 } });
defItem('cape_bear', { name: 'Bearskin Cloak', slot: 'back', cat: 'Cape', armor: { torso: 0.08 }, cape: { c: 0x4a2e1c, len: 0.9 } });
defItem('cape_lurker', { name: 'Lurker-Hide Mantle', slot: 'back', cat: 'Cape', armor: { torso: 0.07 }, cape: { c: 0x4a5a32, len: 0.7 } });
defItem('charcoal', { name: 'Charcoal', slot: null, cat: 'Resource', desc: 'What is left of food forgotten on the fire. Useful later.' });
defItem('berries', { name: 'Berries', slot: null, cat: 'Food', food: 6, desc: 'Eat raw.' });
defItem('mushroom', { name: 'Mushroom', slot: null, cat: 'Food', food: 3, desc: 'Better roasted on a campfire.' });
defItem('mushroom_cooked', { name: 'Roasted Mushroom', slot: null, cat: 'Food', food: 14, desc: 'Earthy and filling.' });
defItem('carrot', { name: 'Wild Carrot', slot: null, cat: 'Food', food: 6, desc: 'Better roasted on a campfire.' });
defItem('carrot_cooked', { name: 'Roasted Carrot', slot: null, cat: 'Food', food: 13, desc: 'Sweet and soft.' });
defItem('onion', { name: 'Wild Onion', slot: null, cat: 'Food', food: 4, desc: 'Better roasted on a campfire.' });
defItem('onion_cooked', { name: 'Roasted Onion', slot: null, cat: 'Food', food: 10, desc: 'Caramelized.' });
defItem('torch', { name: 'Torch', slot: 'off', cat: 'Light', armor: {}, desc: 'Held in the off hand. Lights the area around you.' });
defItem('fiber_shirt', { name: 'Fiber Shirt', slot: 'chest', cat: 'Clothing', armor: { torso: 0.05 }, vis: { paint: { waist: 0x9a8a5a, chest: 0x9a8a5a, uArm: 0x8f7f50 }, adds: [{ seg: 'torso', s: 'box', d: [0.285, 0.03, 0.185], p: [0, 0.13, 0], c: 0x5a4a2a }] } });
defItem('fiber_pants', { name: 'Fiber Trousers', slot: 'legs', cat: 'Clothing', armor: { legs: 0.04 }, vis: { paint: { hips: 0x857550, thigh: 0x857550, shin: 0x857550 } } });
defItem('fiber_wraps', { name: 'Foot Wraps', slot: 'feet', cat: 'Clothing', armor: { legs: 0.02 }, vis: { paint: { foot: 0x8a7a55 }, adds: [{ seg: 'shin', s: 'box', d: [0.108, 0.12, 0.108], p: [0, 0.35, 0], c: 0x8a7a55 }] } });
defItem('bandana', { name: 'Bandana', slot: 'head', cat: 'Clothing', armor: { head: 0.03 }, vis: { adds: [{ seg: 'head', s: 'cyl', d: [0.119, 0.123, 0.07, 12], p: [0, 0.255, -0.005], c: 0xa82020 }, { seg: 'head', s: 'cyl', d: [0.08, 0.119, 0.04, 12], p: [0, 0.31, -0.005], c: 0xa82020 }, { seg: 'head', s: 'box', d: [0.03, 0.09, 0.05], p: [0.02, 0.16, -0.125], c: 0xa82020 }, { seg: 'head', s: 'box', d: [0.03, 0.07, 0.04], p: [-0.02, 0.14, -0.13], c: 0x8a1818 }] } });
defItem('tricorne', { name: "Captain's Tricorne", slot: 'head', cat: 'Hat', armor: { head: 0.18 }, desc: 'Taken from a pirate captain. Black felt with gold trim.', vis: { adds: [{ seg: 'head', s: 'cyl', d: [0.23, 0.23, 0.02, 3], p: [0, 0.27, 0], c: 0x141216 }, { seg: 'head', s: 'cyl', d: [0.12, 0.13, 0.1, 10], p: [0, 0.32, 0], c: 0x1a181c }, { seg: 'head', s: 'cyl', d: [0.235, 0.235, 0.012, 3, true], p: [0, 0.285, 0], c: 0xc8a040 }] } });
defItem('pirate_coat', { name: 'Pirate Coat', slot: 'chest', cat: 'Coat', armor: { torso: 0.1, arms: 0.06 }, desc: 'A long red coat with brass buttons.', vis: { paint: { waist: 0x7a1818, chest: 0x8a1c1c, uArm: 0x7a1818, fArm: 0x6a1414 }, adds: [BELT, { seg: 'torso', s: 'box', d: [0.03, 0.3, 0.01], p: [0.05, 0.33, 0.11], c: 0xc8a040 }, { seg: 'torso', s: 'box', d: [0.03, 0.3, 0.01], p: [-0.05, 0.33, 0.11], c: 0xc8a040 }] } });
defItem('straw_hat', { name: 'Straw Hat', slot: 'head', cat: 'Clothing', armor: { head: 0.02 }, vis: { adds: [{ seg: 'head', s: 'cyl', d: [0.215, 0.215, 0.014, 16], p: [0, 0.265, 0], c: 0xd8c078 }, { seg: 'head', s: 'cone', d: [0.12, 0.11, 10], p: [0, 0.32, 0], c: 0xcfb56a }, { seg: 'head', s: 'cyl', d: [0.112, 0.112, 0.025, 12, true], p: [0, 0.282, 0], c: 0x7a3a2a }] } });
for (const [tid, td] of Object.entries(window.SHARED ? window.SHARED.ITEMS : {})) if (tid.startsWith('tunic_')) defItem(tid, { name: 'Tunic', slot: 'chest', cat: 'Clothing', armor: { torso: 0.02 }, vis: { paint: { waist: td.color, chest: td.color, uArm: td.color }, adds: [BELT] } });
const SLOT_ORDER = ['legs', 'chest', 'feet', 'hands', 'head', 'back', 'quiver'];

/* ================= MODELS ================= */
const PART_SEGS = { hips: ['torso'], waist: ['torso'], chest: ['torso'], neck: ['head'], head: ['head'], hair: ['head'], uArm: ['uArmL', 'uArmR'], fArm: ['fArmL', 'fArmR'], hand: ['fArmL', 'fArmR'], thigh: ['thighL', 'thighR'], shin: ['shinL', 'shinR'], foot: ['footL', 'footR'] };
const SIDED = { uArm: 1, fArm: 1, thigh: 1, shin: 1, foot: 1 };
function applyItemLook(L, def) {
  const v = def && def.vis; if (!v) return;
  if (v.paint) for (const k in v.paint) L.paint[k] = v.paint[k];
  if (v.hideHair) L.hideHair = true; if (v.hideFace) L.hideFace = true;
  if (v.adds) for (const a of v.adds) {
    const segs = SIDED[a.seg] ? [a.seg + 'L', a.seg + 'R'] : [a.seg];
    for (const s of segs) (L.adds[s] = L.adds[s] || []).push(a);
  }
}
function makeAdd(a, side, round) {
  let geo; const d = a.d;
  if (a.s === 'box') geo = round && Math.min(d[0], d[1], d[2]) > 0.03 ? GX.limb(d[0], d[1], d[2], 1.12, 1.12, 0) : box(d[0], d[1], d[2]);   // padding and plates wrap the limb instead of boxing it in
  else if (a.s === 'cyl') geo = cyl(d[0], d[1], d[2], d[3] || 10, !!d[4]);
  else if (a.s === 'cone') geo = cone(d[0], d[1], d[2] || 10);
  else geo = sph(d[0], d[1] || 10);
  const m = mk(geo, matFor(a.c), side === 'R' ? -a.p[0] : a.p[0], a.p[1], a.p[2]);
  if (a.r) m.rotation.set(a.r[0], side === 'R' ? -a.r[1] : a.r[1], side === 'R' ? -a.r[2] : a.r[2]);
  m.userData.part = 'add'; return m;
}
function buildSegment(name, look, itemOnly) {
  const g = new THREE.Group(); g.userData.seg = name;
  const side = /[LR]$/.test(name) ? name.slice(-1) : ''; const base = side ? name.slice(0, -1) : name;
  const P = (part, geo, x, y, z) => {
    const pv = look.paint[part]; if (itemOnly && pv === undefined) return null;
    const m = mk(geo, matFor(pv !== undefined ? pv : look.skin), x, y, z); m.userData.part = part; g.add(m); return m;
  };
  switch (base) {
    case 'torso': P('hips', GX.limb(0.3, 0.16, 0.19, 1.12, 1.1, 0.03), 0, 0.05, 0); P('waist', GX.limb(0.27, 0.22, 0.17, 1.1, 1.14, 0.05), 0, 0.22, 0); P('chest', GX.limb(0.36, 0.25, 0.21, 1.08, 1.16, 0.04), 0, 0.42, 0); break;
    case 'head': {
      P('neck', cyl(0.045, 0.05, 0.1, 8), 0, 0.04, 0);
      const sk = P('head', sph(0.105, 16), 0, 0.18, 0); if (sk) sk.scale.set(0.95, 1.1, 1.02);
      const jw = P('head', sph(0.085, 12), 0, 0.108, 0.016); if (jw) jw.scale.set(0.86, 0.8, 0.95);
      if (!itemOnly) {
        const skin = matFor(look.skin);
        if (!look.hideFace) {
          const nose = mk(box(0.026, 0.05, 0.034), skin, 0, 0.158, 0.106); nose.rotation.x = -0.25; nose.userData.part = 'nose'; g.add(nose);
          const em = mat(0x15100d);
          for (const sx of [-1, 1]) {
            const ey = mk(sph(0.02, 8), em, sx * 0.04, 0.19, 0.092); ey.userData.part = 'eye'; g.add(ey);
            const br = mk(box(0.048, 0.012, 0.016), mat(look.hair), sx * 0.042, 0.214, 0.098); br.rotation.z = sx * -0.12; br.userData.part = 'brow'; g.add(br);
          }
        }
        for (const sx of [-1, 1]) { const ear = mk(sph(0.026, 8), skin, sx * 0.099, 0.168, -0.004); ear.scale.set(0.45, 1, 0.75); ear.userData.part = 'ear'; g.add(ear); }
        if (!look.hideHair && look.hairStyle < 2) {
          if (!GEOS.hairCap) GEOS.hairCap = new THREE.SphereGeometry(0.113, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
          const hm = mat(look.hair); const cap = mk(GEOS.hairCap, hm, 0, 0.186, -0.006); cap.scale.set(0.98, 1.12, 1.07); cap.rotation.x = -0.3; cap.userData.part = 'hair'; g.add(cap);
          if (look.hairStyle === 1) { const bk = mk(box(0.19, 0.19, 0.05), hm, 0, 0.15, -0.088); bk.userData.part = 'hair'; g.add(bk); }
        }
        if (look.beard && !look.hideFace) { const bd = mk(sph(0.08, 10), mat(look.hair), 0, 0.092, 0.034); bd.scale.set(0.92, 0.72, 0.8); bd.userData.part = 'hair'; g.add(bd); }
      }
      break;
    }
    case 'uArm': P('uArm', GX.limb(0.095, 0.28, 0.095, 1.3, 1.02, 0.03), 0, 0.14, 0); break;
    case 'fArm': P('fArm', GX.limb(0.082, 0.2, 0.082, 1.14, 0.9, 0.02), 0, 0.1, 0); P('hand', GX.limb(0.075, 0.085, 0.065, 1.1, 1.0, 0.01), 0, 0.25, 0); break;
    case 'thigh': P('thigh', GX.limb(0.125, 0.41, 0.125, 1.32, 1.02, 0.03), 0, 0.205, 0); break;
    case 'shin': P('shin', GX.limb(0.098, 0.41, 0.098, 1.16, 0.84, 0.02), 0, 0.205, 0); break;
    case 'foot': P('foot', GX.limb(0.09, 0.21, 0.075, 1.05, 1.2, 0), 0, 0.055, -0.03); break;
  }
  const adds = look.adds[name]; if (adds) for (const a of adds) g.add(makeAdd(a, side, base !== 'head'));
  return g;
}

function bowMesh(L, c) {
  /* a recurve bow: flat limbs that bend back toward the archer and flick forward at the tips, a wrapped grip and a string tip to tip */
  const g = new THREE.Group(), wood = mat(c), dark = mat(0x3a2414), N = 12;
  const zAt = t => -0.16 * Math.pow(t, 1.6) + 0.026 * Math.pow(Math.max(0, (t - 0.76) / 0.24), 2);
  const tipZ = zAt(1);
  for (const sd of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const t0 = 0.08 + 0.92 * i / N, t1 = 0.08 + 0.92 * (i + 1) / N, a = new V3(0, sd * t0 * L, zAt(t0)), b = new V3(0, sd * t1 * L, zAt(t1)), tm = (t0 + t1) / 2;
      const seg = mk(box(0.036 - 0.02 * tm, a.distanceTo(b) + 0.006, 0.017 - 0.008 * tm), i >= N - 2 ? dark : wood);
      seg.position.addVectors(a, b).multiplyScalar(0.5); seg.rotation.x = Math.atan2(b.z - a.z, b.y - a.y); g.add(seg);
    }
    g.add(mk(sph(0.011, 6), dark, 0, sd * L, tipZ));                                   // nocks
  }
  g.add(mk(box(0.04, 0.2, 0.034), wood, 0, 0, 0.004));                                // riser
  const grip = mk(box(0.046, 0.12, 0.04), mat(DLEATHER), 0, -0.02, 0.006); g.add(grip);
  for (let k = 0; k < 4; k++) g.add(mk(box(0.048, 0.006, 0.042), mat(0x2a1a10), 0, -0.07 + k * 0.034, 0.006));
  g.add(mk(box(0.012, 0.012, 0.03), dark, 0.018, 0.05, -0.004));                      // arrow rest
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([0, L, tipZ, 0, 0, tipZ, 0, -L, tipZ], 3));
  const str = new THREE.Line(sg, new THREE.LineBasicMaterial({ color: 0xe8e2d0 })); g.add(str);
  const arrow = arrowMesh(); arrow.rotation.x = Math.PI / 2; arrow.visible = false; g.add(arrow);
  g.userData.setDraw = (d) => {
    const z = tipZ - d * 0.5; const p = sg.attributes.position; p.setZ(1, z); p.needsUpdate = true;
    arrow.visible = d > 0.02; arrow.position.set(0, 0, z + 0.7);
  };
  return g;
}
function arrowMesh(bolt) {
  const g = new THREE.Group(); const len = bolt ? 0.42 : 0.7;
  g.add(mk(cyl(0.007, 0.007, len, 5), mat(bolt ? 0x5a4030 : 0xb89a6a), 0, -len / 2, 0));
  g.add(mk(cone(0.018, 0.06, 4), mat(DSTEEL, { metal: 1 }), 0, -0.02, 0));
  g.children[1].rotation.x = 0;
  const fl = mat(bolt ? 0x333333 : 0xe8e0d0);
  const f1 = mk(box(0.002, 0.09, 0.03), fl, 0, -len + 0.06, 0); const f2 = mk(box(0.03, 0.09, 0.002), fl, 0, -len + 0.06, 0);
  g.add(f1); g.add(f2); return g;
}
function glowSprite(color, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: DOT_TEX, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.set(size, size, size); return s;
}
const DOT_TEX = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
})();

function weaponModel(id) {
  { const d0 = ITEMS[id]; if (d0 && d0.metal && d0.metal !== 'iron') { const t = id.slice(d0.metal.length + 1), g0 = weaponModel(d0.base || (t === 'pick' ? 'iron_pick' : t === 'axe' ? 'iron_axe' : 'sword')), col = SHARED.METALS[d0.metal].col; const tm = mat(col, { metal: 0.8, rough: 0.35 });
    g0.traverse(o => { if (o.isMesh && o.material && o.material.metalness > 0.3 && o.material.color && (o.material.color.getHex ? o.material.color.getHex() : 0) !== GOLD) o.material = tm; }); return g0; } }
  if (id === 'flint_knife' || id === 'obsidian_dagger') { const g0 = new THREE.Group(); const hd = mk(cyl(0.016, 0.016, 0.1, 6), mat(0x5a4630), 0, -0.03, 0); g0.add(hd); const b = mk(cone(0.032, id === 'flint_knife' ? 0.2 : 0.26, 4), mat(id === 'flint_knife' ? 0x4a4a52 : 0x1a1024, { rough: 0.25, metal: 0.1 }), 0, id === 'flint_knife' ? 0.12 : 0.15, 0); b.scale.z = 0.3; g0.add(b); return g0; }
  const g = new THREE.Group(); const d = ITEMS[id];
  const st = mat(STEEL, { metal: 1 }), ds = mat(DSTEEL, { metal: 1 }), wd = mat(WOOD), lt = mat(DLEATHER), gd = mat(GOLD, { metal: 1 });
  const add = (geo, m, x, y, z, rx, ry, rz) => { const o = mk(geo, m, x, y, z); o.rotation.set(rx || 0, ry || 0, rz || 0); g.add(o); return o; };
  switch (id) {
    case 'dagger': add(cyl(0.016, 0.016, 0.1, 6), lt, 0, -0.04, 0); add(box(0.08, 0.016, 0.022), gd, 0, 0.015, 0); add(box(0.034, 0.2, 0.008), st, 0, 0.12, 0); add(cone(0.017, 0.06, 4), st, 0, 0.25, 0).scale.z = 0.3; break;
    case 'sword': add(cyl(0.017, 0.017, 0.15, 6), lt, 0, -0.055, 0); add(sph(0.025, 8), gd, 0, -0.135, 0); add(box(0.17, 0.022, 0.028), gd, 0, 0.03, 0); add(box(0.046, 0.62, 0.01), st, 0, 0.35, 0); add(cone(0.023, 0.09, 4), st, 0, 0.705, 0).scale.z = 0.3; break;
    case 'axe': add(cyl(0.018, 0.02, 0.78, 6), wd, 0, 0.25, 0); add(box(0.16, 0.14, 0.014), st, 0.08, 0.56, 0); add(box(0.04, 0.2, 0.016), st, 0.16, 0.56, 0); add(box(0.06, 0.04, 0.02), ds, -0.04, 0.56, 0); break;
    case 'mace': add(cyl(0.017, 0.02, 0.5, 6), lt, 0, 0.13, 0); add(sph(0.05, 8), ds, 0, 0.44, 0); for (let i = 0; i < 4; i++) add(box(0.14, 0.11, 0.012), st, 0, 0.44, 0, 0, i * Math.PI / 4, 0); break;
    case 'fishing_rod': { const ck = mat(0xc8a070, { rough: 1 }), rd = mat(0x5a3a22, { rough: 0.6 }); add(cyl(0.022, 0.02, 0.32, 7), ck, 0, 0.02, 0); add(cyl(0.012, 0.004, 1.95, 5), rd, 0, 1.13, 0); const rl = add(cyl(0.035, 0.035, 0.03, 10), mat(0x3a3a3e, { metal: 0.6 }), 0, 0.1, -0.05, Math.PI / 2, 0, 0); for (let i = 1; i < 5; i++) add(cyl(0.008, 0.008, 0.02, 5), mat(0xb0b0b0, { metal: 0.6 }), 0, 0.2 + i * 0.4, -0.014, Math.PI / 2, 0, 0); g.userData.tip = 2.1; break; }
    case 'cutlass': { add(cyl(0.017, 0.017, 0.13, 6), lt, 0, -0.05, 0); const bg = add(torus(0.06, 0.008), gd, 0.03, 0.02, 0, 0, Math.PI / 2, 0); bg.scale.set(1, 1.1, 1); add(box(0.12, 0.02, 0.03), gd, 0, 0.03, 0); for (let k = 0; k < 5; k++) { const b = add(box(0.05 - k * 0.003, 0.13, 0.008), st, -0.004 - k * k * 0.004, 0.1 + k * 0.12, 0, 0, 0, k * 0.07); } add(cone(0.022, 0.08, 4), st, -0.085, 0.72, 0, 0, 0, 0.45).scale.z = 0.3; break; }
    case 'club': add(cyl(0.055, 0.022, 0.62, 7), wd, 0, 0.25, 0); break;
    case 'greatsword': add(cyl(0.019, 0.019, 0.28, 6), lt, 0, -0.1, 0); add(sph(0.032, 8), gd, 0, -0.255, 0); add(box(0.28, 0.028, 0.032), ds, 0, 0.05, 0); add(box(0.062, 1.0, 0.012), st, 0, 0.56, 0); add(cone(0.031, 0.12, 4), st, 0, 1.12, 0).scale.z = 0.3; break;
    case 'warhammer': add(cyl(0.022, 0.024, 1.05, 7), wd, 0, 0.36, 0); add(box(0.25, 0.12, 0.12), ds, 0.02, 0.84, 0); add(cone(0.035, 0.1, 6), st, -0.15, 0.84, 0, 0, 0, Math.PI / 2); add(cone(0.02, 0.08, 4), st, 0, 0.94, 0); break;
    case 'execaxe': add(cyl(0.024, 0.026, 1.0, 7), wd, 0, 0.33, 0); add(box(0.3, 0.32, 0.016), st, 0.15, 0.7, 0); add(box(0.05, 0.4, 0.018), st, 0.3, 0.7, 0); add(box(0.06, 0.06, 0.03), ds, 0, 0.7, 0); break;
    case 'spear': add(cyl(0.016, 0.018, 1.75, 6), wd, 0, 0.35, 0); add(cyl(0.022, 0.02, 0.07, 6), ds, 0, 1.23, 0); add(cone(0.036, 0.26, 4), st, 0, 1.39, 0).scale.z = 0.35; break;
    case 'shortbow': return bowMesh(d.L, 0x7a5230);
    case 'longbow': return bowMesh(d.L, 0x9a7240);
    case 'flintlock_pistol': case 'flintlock_rifle': {
      const rifle = id === 'flintlock_rifle', wd2 = mat(0x5a3a22, { rough: 0.7 }), ir = mat(0x3a3a3e, { metal: 0.7, rough: 0.35 }), br = mat(0xa8853a, { metal: 0.8, rough: 0.3 });
      if (rifle) { add(box(0.05, 0.08, 0.5), wd2, 0, -0.02, -0.14); add(box(0.045, 0.14, 0.16), wd2, 0, -0.08, -0.38); add(box(0.04, 0.04, 0.52), wd2, 0, 0.01, 0.38); const b = add(cyl(0.013, 0.015, 1.0, 8), ir, 0, 0.04, 0.42); b.rotation.x = Math.PI / 2; }
      else { const gp = add(box(0.04, 0.12, 0.05), wd2, 0, -0.05, -0.03); gp.rotation.x = -0.35; add(box(0.04, 0.05, 0.22), wd2, 0, 0.02, 0.08); const b = add(cyl(0.011, 0.013, 0.3, 8), ir, 0, 0.04, 0.2); b.rotation.x = Math.PI / 2; add(box(0.05, 0.03, 0.03), br, 0, -0.1, -0.05); }
      add(box(0.012, 0.04, 0.05), ir, 0.03, 0.05, rifle ? 0.02 : 0.02); add(box(0.01, 0.03, 0.01), ir, 0.03, 0.08, rifle ? 0.0 : 0.0);
      add(box(0.014, 0.012, 0.03), br, 0.03, 0.045, 0.06); add(box(0.008, 0.035, 0.012), ir, 0.03, 0.075, 0.055, 0.5, 0, 0);   // pan and frizzen
      { const tg = add(new THREE.TorusGeometry(0.022, 0.004, 4, 10, Math.PI), br, 0, -0.012, rifle ? -0.02 : 0.03); tg.rotation.set(Math.PI, Math.PI / 2, 0); }   // trigger guard
      for (const z of rifle ? [0.3, 0.55, 0.8] : [0.14, 0.26]) add(box(rifle ? 0.05 : 0.048, 0.02, 0.016), br, 0, 0.03, z);   // brass bands
      { const rr = add(cyl(0.004, 0.004, rifle ? 0.6 : 0.2, 5), wd2, 0, -0.012, rifle ? 0.42 : 0.15); rr.rotation.x = Math.PI / 2; }
      break;
    }
    case 'crossbow': case 'arbalest': {
      const s = d.big ? 1.25 : 1;
      add(box(0.05 * s, 0.06 * s, 0.62 * s), wd, 0, 0.02, 0.12 * s); add(box(0.04, 0.12, 0.05), lt, 0, -0.05, -0.02);
      add(box(0.058 * s, 0.09 * s, 0.2 * s), wd, 0, 0.0, -0.22 * s); add(box(0.062 * s, 0.1 * s, 0.03), ds, 0, 0.0, -0.33 * s); add(box(0.03 * s, 0.012, 0.5 * s), ds, 0, 0.056 * s, 0.16 * s);   // butt, butt plate, bolt groove
      add(box(0.012, 0.06, 0.012), ds, 0, -0.03, 0.06 * s, 0.3, 0, 0); add(box(0.07 * s, 0.04, 0.05), ds, 0, 0.05, 0.42 * s);   // trigger, prod block
      { const st = add(new THREE.TorusGeometry(0.035 * s, 0.006, 5, 12), ds, 0, 0.02, 0.47 * s); st.rotation.y = Math.PI / 2; st.rotation.x = Math.PI / 2; }   // stirrup
      add(box(0.36 * s, 0.03, 0.03), ds, 0.17 * s, 0.05, 0.42 * s, 0, 0.3, 0); add(box(0.36 * s, 0.03, 0.03), ds, -0.17 * s, 0.05, 0.42 * s, 0, -0.3, 0);
      add(box(0.03, 0.04, 0.04), wd, 0.34 * s, 0.05, 0.367 * s); add(box(0.03, 0.04, 0.04), wd, -0.34 * s, 0.05, 0.367 * s);
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute([0.34 * s, 0.05, 0.36 * s, 0, 0.05, 0.12 * s, -0.34 * s, 0.05, 0.36 * s], 3));
      g.add(new THREE.Line(sg, new THREE.LineBasicMaterial({ color: 0xe8e2d0 })));
      const bolt = arrowMesh(true); bolt.rotation.x = Math.PI / 2; bolt.position.set(0, 0.07, 0.56 * s); g.add(bolt);
      g.userData.setLoaded = (l) => { const p = sg.attributes.position; p.setZ(1, l ? 0.12 * s : 0.42 * s); p.needsUpdate = true; bolt.visible = l; };
      break;
    }
    case 'wand_fire': case 'wand_frost': case 'wand_storm': case 'wand_force': case 'wand_heal': {
      add(cyl(0.014, 0.014, 0.1, 6), lt, 0, -0.02, 0); add(cyl(0.011, 0.007, 0.3, 6), mat(0x2a1a14), 0, 0.17, 0);
      add(sph(0.024, 8), mat(d.color, { emissive: d.color }), 0, 0.33, 0); const s = glowSprite(d.color, 0.22); s.position.y = 0.33; g.add(s); break;
    }
    case 'stone_axe': { add(cyl(0.017, 0.02, 0.62, 6), wd, 0, 0.2, 0); const h = add(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), mat(0x8a8780, { rough: 0.95 }), 0.07, 0.45, 0); h.scale.set(0.085, 0.06, 0.025); add(cyl(0.024, 0.024, 0.05, 6), mat(0x5a4630), 0, 0.45, 0); break; }
    case 'stone_pick': { add(cyl(0.017, 0.02, 0.62, 6), wd, 0, 0.2, 0); const h = add(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), mat(0x7d7a74, { rough: 0.95 }), 0, 0.47, 0); h.scale.set(0.15, 0.035, 0.035); add(cyl(0.024, 0.024, 0.05, 6), mat(0x5a4630), 0, 0.47, 0); break; }
    case 'hoe': { add(cyl(0.016, 0.019, 0.95, 6), wd, 0, 0.32, 0); const b = add(box(0.16, 0.025, 0.12), mat(0x7d7a74, { rough: 0.9 }), 0, 0.8, 0.06); b.rotation.x = 0.3; add(cyl(0.022, 0.022, 0.05, 6), mat(0x5a4630), 0, 0.79, 0); break; }
    case 'iron_axe': { add(cyl(0.017, 0.02, 0.66, 6), wd, 0, 0.21, 0); const bl = add(box(0.16, 0.12, 0.018), mat(0x6a6c72, { metal: 0.6, rough: 0.4 }), 0.08, 0.47, 0); add(box(0.05, 0.06, 0.04), mat(0x55575c, { metal: 0.6 }), 0, 0.47, 0); break; }
    case 'iron_pick': { add(cyl(0.017, 0.02, 0.66, 6), wd, 0, 0.21, 0); const h = add(cone(0.025, 0.2, 6), mat(0x6a6c72, { metal: 0.6, rough: 0.4 }), 0.1, 0.5, 0); h.rotation.z = -Math.PI / 2 + 0.15; const h2 = add(cone(0.025, 0.2, 6), mat(0x6a6c72, { metal: 0.6, rough: 0.4 }), -0.1, 0.5, 0); h2.rotation.z = Math.PI / 2 - 0.15; break; }
    case 'stone_knife': { add(cyl(0.016, 0.016, 0.1, 6), mat(0x5a4630), 0, -0.03, 0); const b = add(cone(0.03, 0.2, 4), mat(0x55534f, { rough: 0.5 }), 0, 0.12, 0); b.scale.z = 0.3; break; }
    case 'wood_spear': { add(cyl(0.015, 0.017, 1.6, 6), wd, 0, 0.3, 0); const t = add(cone(0.032, 0.17, 4), mat(0x6d6a64, { rough: 0.6 }), 0, 1.18, 0); t.scale.z = 0.4; add(cyl(0.02, 0.02, 0.05, 6), mat(0x5a4630), 0, 1.08, 0); break; }
    case 'torch': {
      add(cyl(0.018, 0.024, 0.5, 6), wd, 0, 0.12, 0); add(cyl(0.04, 0.03, 0.09, 7), mat(0x2e2418), 0, 0.4, 0);
      add(cone(0.035, 0.12, 6), mat(0xffa040, { emissive: 0xff7a20 }), 0, 0.5, 0).castShadow = false;
      const s = glowSprite(0xff9a40, 0.55); s.position.y = 0.52; g.add(s); g.userData.flame = new V3(0, 0.55, 0); break;
    }
    case 'shield_round': {
      const f = add(cyl(0.3, 0.3, 0.035, 20), mat(0x8a5a30), 0, 0, 0.06, Math.PI / 2, 0, 0);
      add(torus(0.3, 0.016), ds, 0, 0, 0.06); add(sph(0.06, 10), st, 0, 0, 0.08); add(box(0.06, 0.5, 0.004), mat(0xb03020), 0, 0, 0.079); add(box(0.5, 0.06, 0.004), mat(0xb03020), 0, 0, 0.079); f.castShadow = true; break;
    }
    case 'shield_kite': {
      const sh = new THREE.Shape(); sh.moveTo(-0.22, 0.25); sh.lineTo(0.22, 0.25); sh.lineTo(0.22, 0.0); sh.quadraticCurveTo(0.2, -0.3, 0, -0.45); sh.quadraticCurveTo(-0.2, -0.3, -0.22, 0); sh.closePath();
      const k = 'kite'; if (!GEOS[k]) GEOS[k] = new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1 });
      add(GEOS[k], mat(0x23457a), 0, 0.02, 0.04); add(box(0.05, 0.6, 0.01), mat(0xe8d8a0), 0, -0.04, 0.085); add(box(0.4, 0.05, 0.01), mat(0xe8d8a0), 0, 0.1, 0.085); break;
    }
  }
  return g;
}
const STD_J = {
  pelvis: new V3(0, 0.82, 0), neck: new V3(0, 1.37, 0), headTop: new V3(0, 1.64, 0), face: new V3(0, 1.52, 0.12), sternum: new V3(0, 1.12, 0.12),
  shL: new V3(0.19, 1.305, 0), shR: new V3(-0.19, 1.305, 0), elL: new V3(0.23, 1.03, -0.02), elR: new V3(-0.23, 1.03, -0.02), haL: new V3(0.25, 0.76, 0.04), haR: new V3(-0.25, 0.76, 0.04),
  hipL: new V3(0.1, 0.82, 0), hipR: new V3(-0.1, 0.82, 0), knL: new V3(0.11, 0.42, 0.03), knR: new V3(-0.11, 0.42, 0.03), ftL: new V3(0.11, 0.075, 0), ftR: new V3(-0.11, 0.075, 0), toL: new V3(0.13, 0.03, 0.17), toR: new V3(-0.13, 0.03, 0.17)
};
function armorModel(id) {
  const def = ITEMS[id]; const g = new THREE.Group();
  if (def.cape) {
    const c = mk(box(0.42, def.cape.len, 0.02), mat(def.cape.c), 0, -def.cape.len / 2, 0); c.rotation.x = 0.08; g.add(c);
    g.add(mk(box(0.44, 0.04, 0.05), mat(GOLD, { metal: 1 }), 0, 0, 0)); return g;
  }
  const L = { skin: 0xd8b89a, paint: {}, adds: {}, hairStyle: 2 }; applyItemLook(L, def);
  const segs = new Set(); for (const k in L.paint) (PART_SEGS[k] || []).forEach(s => segs.add(s)); for (const s in L.adds) segs.add(s);
  const tf = new V3(0, 0, 1), tmp = new V3();
  for (const s of segs) {
    const sg = buildSegment(s, L, true); const d = SEG_DEFS[s];
    segRef(s, STD_J, tf, tmp); orientTo(sg, STD_J[d[0]], STD_J[d[1]], tmp); g.add(sg);
  }
  g.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(g); const cc = bb.getCenter(new V3());
  g.children.forEach(ch => ch.position.sub(cc));
  return g;
}
function resourceModel(id) {
  const g = new THREE.Group();
  if (id === 'mine_blueprint') { const pa = mat(0x3a5f9a, { rough: 0.9 }), ed = mat(0xe8e0c8, { rough: 0.9 }); const r = mk(cyl(0.025, 0.025, 0.24, 8), pa, 0, 0.03, 0); r.rotation.z = Math.PI / 2; g.add(r); for (const sx of [-1, 1]) { const e = mk(cyl(0.028, 0.028, 0.02, 8), ed, sx * 0.12, 0.03, 0); e.rotation.z = Math.PI / 2; g.add(e); } g.add(mk(box(0.03, 0.058, 0.058), mat(0x8a2a22), 0, 0.03, 0)); }
  if (id === 'saddlebags') { const lt = mat(0x8a5a32, { rough: 0.95 }), dk = mat(0x5a3a20, { rough: 0.95 }); for (const sx of [-1, 1]) { const b = mk(box(0.12, 0.13, 0.07), lt, sx * 0.085, 0.07, 0); g.add(b); g.add(mk(box(0.125, 0.05, 0.075), dk, sx * 0.085, 0.125, 0)); } g.add(mk(box(0.06, 0.02, 0.06), dk, 0, 0.13, 0)); }
  else if (id === 'barding_leather' || id === 'barding_iron') { const m = id === 'barding_iron' ? mat(0x9aa0a8, { rough: 0.45, metal: 0.7 }) : mat(0x8a5a32, { rough: 0.95 }), tr = id === 'barding_iron' ? mat(0x5a6068, { rough: 0.5, metal: 0.7 }) : mat(0x5a3a20, { rough: 0.95 }); const sh = mk(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), m); sh.scale.set(0.1, 0.09, 0.16); g.add(sh); g.add(mk(box(0.21, 0.015, 0.03), tr, 0, 0.005, 0.1)); g.add(mk(box(0.21, 0.015, 0.03), tr, 0, 0.005, -0.1)); g.add(mk(box(0.02, 0.1, 0.33), tr, 0, 0.045, 0)); }
  else if (id === 'stone') { const s = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), mat(0x8a8780, { rough: 0.95 })); s.scale.set(0.075, 0.055, 0.065); s.rotation.set(Math.random() * 3, Math.random() * 3, 0); g.add(s); }
  else if (id === 'branch') { const st = mk(cyl(0.018, 0.024, 1.0, 5), mat(0x6a4a30)); st.rotation.z = Math.PI / 2; g.add(st); for (const [x, a] of [[0.2, 0.6], [-0.15, -0.7], [0.38, -0.5]]) { const t = mk(cyl(0.008, 0.012, 0.25, 4), mat(0x6a4a30), x, 0.04, 0); t.rotation.set(0, 0, Math.PI / 2 + a); t.position.z = a * 0.05; g.add(t); } { const lf = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), mat(0x3f5f2a), 0.48, 0.03, 0.02); lf.scale.set(0.07, 0.05, 0.06); g.add(lf); } }
  else if (id === 'log' || id.startsWith('log_')) { const W0 = SHARED.WOODS[id.slice(4)] || SHARED.WOODS.oak; const l = mk(cyl(0.16, 0.17, 1.4, 10), mat(W0.bark, { rough: 1 })); l.rotation.z = Math.PI / 2; g.add(l); if (W0 === SHARED.WOODS.birch) for (let i = 0; i < 6; i++) { const m0 = mk(box(rand(0.06, 0.16), 0.02, 0.05), mat(0x2a2620), rand(-0.6, 0.6), 0, 0); const a = rand(0, 6.28); m0.position.y = Math.cos(a) * 0.165; m0.position.z = Math.sin(a) * 0.165; m0.rotation.x = a; g.add(m0); } for (const sx of [-0.701, 0.701]) { const e = mk(cyl(0.15, 0.15, 0.004, 10), mat(W0.end)); e.rotation.z = Math.PI / 2; e.position.x = sx; g.add(e); } }
  else if (id === 'fiber') { for (let i = 0; i < 7; i++) { const b = mk(cyl(0.006, 0.008, 0.45, 4), mat(0xb8a868)); b.rotation.z = Math.PI / 2 + rand(-0.15, 0.15); b.position.set(0, (i % 3) * 0.012, (i - 3) * 0.008); g.add(b); } { const tie = mk(cyl(0.03, 0.03, 0.03, 6), mat(0x6a5a3a)); tie.rotation.z = Math.PI / 2; g.add(tie); } }
  else if (id === 'plank' || id.startsWith('plank_')) { const W0 = SHARED.WOODS[id.slice(6)] || SHARED.WOODS.oak; const p = mk(box(0.9, 0.04, 0.16), mat(W0.wood, { rough: 1 })); p.position.y = 0.02; g.add(p); const p2 = mk(box(0.9, 0.04, 0.16), mat(new THREE.Color(W0.wood).multiplyScalar(0.9).getHex(), { rough: 1 })); p2.position.set(0.04, 0.06, 0.03); p2.rotation.y = 0.08; g.add(p2); }
  else if (id.startsWith('carcass_')) { g.add(carcassModel(id.slice(8))); }
  else if (id === 'chitin') { const m = mat(0xb8482a, { rough: 0.5 }); for (let i = 0; i < 2; i++) { const p = mk(sph(0.09, 8), m, (i - 0.5) * 0.1, 0.02 + i * 0.02, 0); p.scale.set(1.3, 0.22, 1); g.add(p); } }
  else if (id === 'king_claw') { const m = mat(0xa8281a, { rough: 0.5 }); const c = mk(sph(0.12, 8), m, 0, 0.08, 0); c.scale.set(0.9, 0.7, 1.8); g.add(c); const p = mk(cone(0.05, 0.3, 5), mat(0x2a1a10), 0.04, 0.08, 0.3); p.rotation.x = Math.PI / 2; g.add(p); }
  else if (id === 'fae_crystal') { const m = mat(0xb890ff, { emissive: 0x4a2aa0, rough: 0.2 }); for (let i = 0; i < 3; i++) { const c = mk(cone(0.03 + i * 0.006, 0.14 - i * 0.02, 5), m, (i - 1) * 0.035, 0.06, (i % 2) * 0.02); c.rotation.z = (i - 1) * 0.35; g.add(c); } }
  else if (id === 'moonbloom') { g.add(mk(cyl(0.006, 0.006, 0.14, 4), mat(0x3a7a5a), 0, 0.02, 0).rotateZ(Math.PI / 2)); for (let i = 0; i < 5; i++) { const p = mk(sph(0.03, 6), mat(0xe0d4ff, { emissive: 0x6a4ac0 }), 0.08 + Math.cos(i * 1.256) * 0.025, 0.02, Math.sin(i * 1.256) * 0.025); p.scale.y = 0.4; g.add(p); } }
  else if (id === 'glowcap') { g.add(mk(cyl(0.012, 0.015, 0.06, 5), mat(0xd8e0e0), 0, 0.03, 0)); const c = mk(sph(0.04, 8), mat(0x6af0e0, { emissive: 0x20a8b0 }), 0, 0.06, 0); c.scale.y = 0.55; g.add(c); }
  else if (id === 'heartwood') { const m = mat(0x6a4a2a, { rough: 1 }); const b = mk(cyl(0.09, 0.11, 0.22, 8), m, 0, 0.11, 0); g.add(b); g.add(mk(sph(0.05, 8), mat(0x9aff8a, { emissive: 0x3a9a2a }), 0, 0.12, 0.08)); }
  else if (id === 'sea_barrel') { const wd = mat(0x7a5634, { rough: 0.9 }), ir = mat(0x3a3a3e, { metal: 0.5 }); const b = mk(cyl(0.3, 0.3, 0.8, 12), wd, 0, 0, 0); b.rotation.z = Math.PI / 2; b.scale.set(1, 1, 1); g.add(b); const mid = mk(sph(0.34, 12), wd, 0, 0, 0); mid.scale.set(1.15, 0.95, 0.95); g.add(mid); for (const x of [-0.3, 0, 0.3]) { const h = mk(cyl(0.335 + (x ? -0.02 : 0.03), 0.335 + (x ? -0.02 : 0.03), 0.04, 12, true), ir, x, 0, 0); h.rotation.z = Math.PI / 2; g.add(h); } g.rotation.y = 0.4; }
  else if (id === 'sea_remains') { const m = mat(0xa83a38, { rough: 0.7 }), w = mat(0xe8e0d0); for (let i = 0; i < 4; i++) { const b = mk(sph(0.14, 8), i % 2 ? m : mat(0x8a3030), (i - 1.5) * 0.18, 0.02, (i % 2) * 0.15 - 0.07); b.scale.set(1.3, 0.45, 1); g.add(b); } g.add(mk(cyl(0.02, 0.02, 0.5, 5), w, 0, 0.06, 0).rotateZ(Math.PI / 2)); }
  else if (id === 'driftwood') { const m = mat(0xb8ac98, { rough: 1 }); const l = mk(cyl(0.07, 0.09, 0.9, 7), m); l.rotation.z = Math.PI / 2; l.rotation.y = 0.2; g.add(l); const br = mk(cyl(0.025, 0.035, 0.35, 5), m, 0.15, 0.05, 0.1); br.rotation.set(0.9, 0, 0.6); g.add(br); }
  else if (['skinned_rabbit', 'plucked_chicken', 'venison', 'lion_meat', 'horse_meat', 'game_meat', 'cooked_rabbit', 'roast_chicken', 'venison_steak', 'lion_steak', 'horse_steak', 'game_steak', 'shark_meat', 'shark_steak', 'whale_meat', 'whale_steak', 'crab_meat', 'boiled_crab'].includes(id)) {
    const ck = /cooked|roast|steak/.test(id), poultry = /rabbit|chicken/.test(id); const m = mat(ck ? 0x8a4a20 : id === 'plucked_chicken' ? 0xf0d0b0 : 0xb0383a, { rough: 0.7 });
    if (poultry) { const b = mk(sph(0.08, 8), m); b.scale.set(1, 0.7, 1.3); b.position.y = 0.05; g.add(b); for (const s of [-1, 1]) { const l = mk(cyl(0.022, 0.012, 0.09, 6), m); l.rotation.x = 1.2; l.position.set(s * 0.04, 0.04, -0.1); g.add(l); } }
    else { const b = mk(sph(0.08, 8), m); b.scale.set(1.3, 0.35, 0.9); b.position.y = 0.03; g.add(b); const f = mk(sph(0.05, 6), mat(ck ? 0x6a3416 : 0xf0e0d0)); f.scale.set(1, 0.3, 0.6); f.position.set(0.06, 0.04, 0.02); g.add(f); }
  }
  else if (['rabbit_pelt', 'deer_hide', 'lion_pelt', 'horse_hide', 'wolf_pelt', 'bear_pelt', 'lurker_hide'].includes(id)) { const c = { wolf_pelt: 0x7a7670, bear_pelt: 0x4a2e1c, lurker_hide: 0x4a5a32, rabbit_pelt: 0x9a8a78, deer_hide: 0xa87848, lion_pelt: 0xc8955a, horse_hide: 0x5a3a26 }[id]; const sz = id === 'rabbit_pelt' ? 0.16 : 0.3; const h = mk(box(sz * 1.4, 0.015, sz), mat(c, { rough: 1 })); h.position.y = 0.01; h.rotation.y = 0.3; g.add(h); const f = mk(box(sz * 0.9, 0.02, sz * 0.6), mat(c, { rough: 1 })); f.position.set(0.02, 0.025, 0.01); f.rotation.y = -0.2; g.add(f); }
  else if (id === 'feather') { const q = mk(cyl(0.003, 0.003, 0.18, 4), mat(0xe8e0d0)); q.rotation.z = Math.PI / 2; g.add(q); const v = mk(sph(0.03, 6), mat(0xf4f0e8)); v.scale.set(2.2, 0.15, 0.7); v.position.x = 0.02; g.add(v); }
  else if (id === 'bucket' || id === 'bucket_water') { const w = mat(0x8a6440, { rough: 1 }); const b = mk(cyl(0.11, 0.09, 0.2, 10, true), w, 0, 0.1, 0); g.add(b); g.add(mk(cyl(0.09, 0.09, 0.01, 10), w, 0, 0.005, 0)); for (const y of [0.04, 0.16]) g.add(mk(cyl(0.112, 0.102, 0.02, 10, true), mat(0x4a4c52), 0, y, 0)); const h = mk(new THREE.TorusGeometry(0.1, 0.006, 4, 10, Math.PI), mat(0x4a4c52), 0, 0.2, 0); g.add(h); if (id === 'bucket_water') g.add(mk(cyl(0.104, 0.104, 0.01, 10), mat(0x3a6a88, { rough: 0.2 }), 0, 0.17, 0)); }
  else if (id === 'acorn') { const nut = mk(sph(0.045, 10), mat(0x8a5a2a, { rough: 0.6 }), 0, 0.045, 0); nut.scale.set(1, 1.3, 1); g.add(nut); const cap = mk(GEOS.acornCap || (GEOS.acornCap = new THREE.SphereGeometry(0.05, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2)), mat(0x5a4028, { rough: 1 }), 0, 0.075, 0); g.add(cap); g.add(mk(cyl(0.006, 0.006, 0.03, 4), mat(0x4a3420), 0, 0.12, 0)); }
  else if (id === 'pine_cone') { const m = mat(0x7a5232, { rough: 1 }); const sg = new THREE.Group(); for (let i = 0; i < 6; i++) { const r = mk(cyl(0.012, 0.05 - i * 0.006, 0.03, 7), m, 0, i * 0.024 - 0.06, 0); r.rotation.y = i * 0.5; sg.add(r); } sg.rotation.z = Math.PI / 2; sg.position.y = 0.05; g.add(sg); }
  else if (/_seed$/.test(id)) { const c = { carrot_seed: 0xc8a860, onion_seed: 0xd0c0a0, wheat_seed: 0xd8c070, birch_seed: 0xb8a878 }[id]; const p = mk(box(0.12, 0.02, 0.16), mat(0xc8b890, { rough: 1 }), 0, 0.01, 0); g.add(p); for (let i = 0; i < 7; i++) g.add(mk(sph(0.012, 4), mat(c), rand(-0.04, 0.04), 0.025, rand(-0.05, 0.05))); }
  else if (id === 'wheat') { const m = mat(0xd8b850); for (let i = 0; i < 6; i++) { const s = mk(cyl(0.005, 0.006, 0.5, 4), m, 0, 0.02 + (i % 2) * 0.01, (i - 2.5) * 0.012); s.rotation.z = Math.PI / 2 + rand(-0.1, 0.1); g.add(s); const h = mk(cyl(0.016, 0.01, 0.09, 5), m, 0.27, 0.02, (i - 2.5) * 0.012); h.rotation.z = Math.PI / 2; g.add(h); } }
  else if (id === 'dough' || id === 'bread') { const b = mk(sph(0.08, 10), mat(id === 'bread' ? 0xb07838 : 0xe8dcc0, { rough: 0.9 }), 0, 0.04, 0); b.scale.set(1.4, 0.6, 1); g.add(b); if (id === 'bread') for (const x of [-0.05, 0, 0.05]) g.add(mk(box(0.012, 0.01, 0.1), mat(0xd8a860), x, 0.085, 0)); }
  else if (id === 'egg' || id === 'boiled_egg') { const e = mk(sph(0.035, 8), mat(id === 'egg' ? 0xf0e4cc : 0xf8f4ec, { rough: 0.6 }), 0, 0.035, 0); e.scale.set(1, 1.3, 1); g.add(e); }
  else if (id === 'potion_regrowth' || SHARED.POTIONS[id]) { const gl = mat(id === 'potion_regrowth' ? 0x7adf6a : SHARED.POTIONS[id].col, { rough: 0.15 }); gl.transparent = true; gl.opacity = 0.8; g.add(mk(sph(0.07, 10), gl, 0, 0.07, 0)); g.add(mk(cyl(0.025, 0.03, 0.08, 8), gl, 0, 0.16, 0)); g.add(mk(cyl(0.03, 0.03, 0.03, 8), mat(0x6a4a2a), 0, 0.21, 0)); }
  else if (id === 'vegetable_soup' || id === 'rabbit_stew') { g.add(mk(GEOS.bowl || (GEOS.bowl = new THREE.SphereGeometry(0.08, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), mat(0x8a6440, { rough: 1 }), 0, 0.08, 0)); const f = mk(cyl(0.075, 0.075, 0.01, 10), mat(id === 'rabbit_stew' ? 0x7a4a24 : 0xb08a3a, { rough: 0.4 }), 0, 0.075, 0); g.add(f); for (let i = 0; i < 4; i++) g.add(mk(sph(0.014, 5), mat(i % 2 ? 0xe07a20 : (id === 'rabbit_stew' ? 0x9a5a3a : 0x4f8a2e)), rand(-0.04, 0.04), 0.082, rand(-0.04, 0.04))); }
  else if (id === 'smoked_venison' || id === 'jerky') { for (let i = 0; i < (id === 'jerky' ? 3 : 1); i++) { const b = mk(box(id === 'jerky' ? 0.16 : 0.18, 0.02, id === 'jerky' ? 0.035 : 0.1), mat(id === 'jerky' ? 0x5a2a18 : 0x6a3020, { rough: 0.8 }), 0, 0.012 + i * 0.02, (i - 1) * 0.03); b.rotation.y = i * 0.3; g.add(b); } }
  else if (SHARED.FISH[id.slice(5)] && id.startsWith('fish_') || id === 'cooked_fish' || id === 'smoked_fish') { const raw = SHARED.FISH[id.slice(5)] && id.startsWith('fish_'), f = fishModel(raw ? id.slice(5) : 'trout', 1, id === 'cooked_fish' ? 0x8a5a28 : id === 'smoked_fish' ? 0x5a3a20 : 0); f.rotation.z = Math.PI / 2; f.position.y = (raw ? SHARED.FISH[id.slice(5)].len : 0.34) * 0.1; g.add(f); }
  else if (id === 'fish_steak') { const m = mat(0xc8885a, { rough: 0.7 }); const b = mk(cyl(0.09, 0.09, 0.04, 12), m, 0, 0.02, 0); b.scale.z = 0.7; g.add(b); const sk = mk(cyl(0.092, 0.092, 0.03, 12, true), mat(0x6a6a70), 0, 0.02, 0); sk.scale.z = 0.7; g.add(sk); g.add(mk(cyl(0.012, 0.012, 0.045, 6), mat(0xe8e0d0), 0, 0.02, 0)); }
  else if (id === 'dried_mushroom') { for (let i = 0; i < 3; i++) { const c = mk(sph(0.03, 6), mat(0x6a4a2a), (i - 1) * 0.05, 0.02, 0); c.scale.y = 0.4; g.add(c); } }
  else if (id === 'chest') { const wd = mat(0x6a4a2a, { rough: 0.9 }), ir = mat(0x3a3a3e, { metal: 0.6 }); g.add(mk(box(0.9, 0.5, 0.6), wd, 0, 0.25, 0)); const lid = mk(cyl(0.3, 0.3, 0.9, 10, false), wd, 0, 0.5, 0); lid.rotation.z = Math.PI / 2; lid.scale.set(1, 1, 1); g.add(lid); for (const x of [-0.3, 0.3]) g.add(mk(box(0.06, 0.56, 0.64), ir, x, 0.32, 0)); g.add(mk(box(0.1, 0.12, 0.04), mat(0xc8a040, { metal: 0.8 }), 0, 0.45, 0.31)); }
  else if (id === 'minotaur_horn') { const h = mk(cone(0.04, 0.3, 6), mat(0xe8dcc0), 0, 0.04, 0); h.rotation.z = Math.PI / 2 - 0.3; g.add(h); }
  else if (id === 'giant_tooth') { const t = mk(cone(0.05, 0.16, 5), mat(0xf0e8d8), 0, 0.08, 0); g.add(t); }
  else if (id === 'eye_lens') { const l = mk(sph(0.07, 12), mat(0xb8a0e8, { rough: 0.1, emissive: 0x4a2a8a }), 0, 0.04, 0); l.scale.y = 0.45; g.add(l); }
  else if (id === 'centaur_hoof') { g.add(mk(cyl(0.06, 0.075, 0.08, 8), mat(0x2a2420), 0, 0.04, 0)); g.add(mk(cyl(0.077, 0.077, 0.015, 8), mat(0x6a6c72, { metal: 0.6 }), 0, 0.01, 0)); }
  else if (id === 'knight_sigil') { g.add(mk(box(0.16, 0.01, 0.2), mat(0x1a1a1e), 0, 0.005, 0)); g.add(mk(box(0.07, 0.012, 0.07), mat(0xa02a22), 0, 0.012, 0)); }
  else if (id === 'gold_coin' || id === 'silver_coin') { const m = mat(id === 'gold_coin' ? 0xe0b040 : 0xc8ccd4, { metal: 0.9, rough: 0.3 }); for (let i = 0; i < 4; i++) g.add(mk(cyl(0.035, 0.035, 0.01, 12), m, (i % 2) * 0.02, 0.006 + i * 0.011, 0)); }
  else if (id === 'purse') { const b = mk(sph(0.11, 9), mat(0x7a5232, { rough: 1 }), 0, 0.09, 0); b.scale.set(1, 0.85, 1); g.add(b); g.add(mk(cyl(0.04, 0.06, 0.06, 8), mat(0x6a4428), 0, 0.18, 0)); g.add(mk(cyl(0.035, 0.035, 0.008, 10), mat(0xe0b040, { metal: 0.9 }), 0.09, 0.02, 0.05)); }
  else if (id.startsWith('neck_')) {   // a chain laid in a loop with a pendant at the front: a framed, cut stone in the colour of its tier; better tiers carry more gold and side stones
    const d = ITEMS[id], tier = d ? d.ring.tier : 0, col = SHARED.RING_TIERS[tier].col, gold = mat(tier === 0 ? 0xb8bcc4 : 0xe0b850, { metal: 0.95, rough: 0.22 }), gemM = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.08, flatShading: true });
    for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, r = 0.075, l = mk(new THREE.TorusGeometry(0.0075, 0.0026, 5, 8), gold, Math.sin(a) * r, 0.006, Math.cos(a) * r * 0.82 - 0.02); l.rotation.set(Math.PI / 2, 0, 0); l.rotation.z = a; if (i % 2) l.rotation.x = 0.5; g.add(l); }
    g.add(mk(new THREE.TorusGeometry(0.01, 0.003, 5, 10), gold, 0, 0.006, 0.05)); const fr = mk(new THREE.TorusGeometry(0.026, 0.006, 6, 18), gold, 0, 0.008, 0.086); fr.rotation.x = Math.PI / 2; g.add(fr);
    const gem = mk(new THREE.OctahedronGeometry(0.024, 0), gemM, 0, 0.012, 0.086); gem.scale.set(1, 0.55, 1.15); g.add(gem); const tip = mk(new THREE.OctahedronGeometry(0.01, 0), tier >= 2 ? gemM : gold, 0, 0.008, 0.124); tip.scale.set(0.8, 0.6, 1.5); g.add(tip);
    if (tier >= 3) for (const sd of [-1, 1]) { const sg = mk(new THREE.OctahedronGeometry(0.009, 0), gemM, sd * 0.036, 0.01, 0.07); g.add(sg); }
    if (tier >= 4) for (const sd of [-1, 1]) g.add(mk(sph(0.006, 6), gold, sd * 0.03, 0.008, 0.108)); }
  else if (id.startsWith('ring_')) {   // a band standing on edge, a claw setting on top holding a cut stone in the colour of its tier
    const d = ITEMS[id], tier = d ? d.ring.tier : 0, col = SHARED.RING_TIERS[tier].col, gold = mat(tier === 0 ? 0xb8bcc4 : 0xe0b850, { metal: 0.95, rough: 0.2 }), gemM = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.08, flatShading: true });
    const band = mk(new THREE.TorusGeometry(0.046, 0.011, 10, 28), gold, 0, 0.058, 0); band.scale.z = 1.5; g.add(band); if (tier >= 1) { const in1 = mk(new THREE.TorusGeometry(0.046, 0.0125, 6, 28), mat(0x8a6a2a, { metal: 0.9, rough: 0.4 }), 0, 0.058, 0); in1.scale.z = 0.5; g.add(in1); }
    g.add(mk(cyl(0.02, 0.014, 0.014, 8), gold, 0, 0.11, 0)); const gem = mk(new THREE.OctahedronGeometry(0.021, 0), gemM, 0, 0.128, 0); gem.scale.set(1, 0.8, 1); gem.rotation.y = 0.4; g.add(gem);
    for (let k = 0; k < 4; k++) { const a = k / 4 * 6.283 + 0.78, c = mk(cyl(0.003, 0.004, 0.022, 4), gold, Math.cos(a) * 0.017, 0.122, Math.sin(a) * 0.017); c.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); g.add(c); }
    if (tier >= 3) for (const sd of [-1, 1]) { const sg = mk(new THREE.OctahedronGeometry(0.008, 0), gemM, sd * 0.03, 0.098, 0); g.add(sg); } }
  else if (/^whetstone_\d$/.test(id)) { const t = +id.slice(-1), col = [0, 0x8a8a84, 0x7a9a7a, 0x6a8ab8, 0x9a7ac8, 0xd8a040][t]; const b = mk(box(0.16, 0.035, 0.06), mat(col, { rough: 0.75 }), 0, 0.02, 0); g.add(b); g.add(mk(box(0.162, 0.012, 0.062), mat(0x3a3a3a, { rough: 0.9 }), 0, 0.006, 0)); if (t >= 3) g.add(mk(box(0.1, 0.004, 0.012), new THREE.MeshBasicMaterial({ color: [0, 0, 0, 0x9ad0ff, 0xd0a0ff, 0xffe08a][t] }), 0, 0.039, 0)); }
  else if (/^rune_\d$/.test(id)) { const t = +id.slice(-1), col = [0, 0xc8c8c0, 0x7ad07a, 0x6aa8ff, 0xc07aff, 0xffb040][t]; const st = mk(cyl(0.055, 0.06, 0.03, 7), mat(0x5a5a62, { rough: 0.85 }), 0, 0.018, 0); g.add(st); const gm = new THREE.MeshBasicMaterial({ color: col }); g.add(mk(box(0.012, 0.004, 0.07), gm, 0, 0.035, 0)); const a1 = mk(box(0.012, 0.004, 0.04), gm, 0.016, 0.035, -0.012); a1.rotation.y = 0.8; g.add(a1); const a2 = mk(box(0.012, 0.004, 0.03), gm, -0.014, 0.035, 0.012); a2.rotation.y = -0.8; g.add(a2); }
  else if (/^essence_[ci]\d$/.test(id)) { const inc = id[8] === 'i', t = +id.slice(-1), col = inc ? [0, 0xbfe8ff, 0x8ad8ff, 0x6ab0ff, 0x9a7aff, 0xe0a0ff][t] : [0, 0xffb070, 0xff8a40, 0xff5a3a, 0xe03a5a, 0xffd040][t];
    const o = mk(sph(0.055, 10), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.8, transparent: inc, opacity: inc ? 0.7 : 1, roughness: 0.3 }), 0, 0.06, 0); g.add(o); if (inc) for (let i = 0; i < 3; i++) g.add(mk(sph(0.02, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5 }), Math.cos(i * 2.1) * 0.07, 0.08 + i * 0.02, Math.sin(i * 2.1) * 0.07)); }
  else if (id.startsWith('portal_key_')) { const t = +id.slice(-1), col = [0, 0x9a7aff, 0xa86aff, 0xc05ae8, 0xe04ab8, 0xff3a6a][t]; const m = mat(0x8a7a5a, { metal: 0.8, rough: 0.35 }); const b = mk(cyl(0.012, 0.012, 0.18, 6), m, 0, 0.02, 0); b.rotation.z = Math.PI / 2; g.add(b); const r = mk(new THREE.TorusGeometry(0.04, 0.01, 6, 14), m, -0.11, 0.02, 0); r.rotation.x = Math.PI / 2; g.add(r);
    g.add(mk(box(0.03, 0.01, 0.04), m, 0.07, 0.02, 0.02)); g.add(mk(sph(0.025, 8), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9 }), -0.11, 0.03, 0)); }
  else if (id === 'undead_essence') { const b = mk(sph(0.06, 8), mat(0x6a5a40, { rough: 1 })); b.scale.set(1, 1.1, 1); b.position.y = 0.06; g.add(b); const top = mk(cyl(0.03, 0.045, 0.04, 8), mat(0x6a5a40, { rough: 1 })); top.position.y = 0.13; g.add(top); const pw = mk(sph(0.055, 8), mat(0x16141a, { rough: 1 })); pw.scale.set(1.2, 0.3, 1.2); pw.position.set(0.09, 0.01, 0.03); g.add(pw); }
  else if (id === 'iron_ball' || id === 'stone_shot' || id === 'silver_shot') { const m = id === 'iron_ball' ? mat(0x3a3a3e, { metal: 0.75, rough: 0.35 }) : id === 'silver_shot' ? mat(0xd8dce4, { metal: 0.95, rough: 0.18 }) : mat(0x8a867c, { rough: 0.95 });   // a small heap of shot
    const P = [[-0.022, 0, -0.02], [0.022, 0, -0.02], [0, 0, 0.02], [-0.044, 0, 0.022], [0.044, 0, 0.02], [0, 0.03, -0.006], [-0.022, 0.03, 0.012], [0.022, 0.03, 0.014], [0, 0.058, 0.004]];
    for (const [x, y, z] of P) { const b = id === 'stone_shot' ? mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), m, x, 0.02 + y, z) : mk(sph(0.02, 10), m, x, 0.02 + y, z); if (id === 'stone_shot') { b.scale.setScalar(0.021); b.rotation.set(x * 90, y * 70, z * 50); } g.add(b); } }
  else if (id === 'powder_satchel') { const cl = mat(0x8a7a5a, { rough: 1 }), dk = mat(0x5a4c34, { rough: 1 });   // a tied cloth satchel, a little powder spilt at its foot
    const body = mk(sph(0.06, 12), cl, 0, 0.05, 0); body.scale.set(1, 0.85, 0.8); g.add(body); g.add(mk(cyl(0.022, 0.034, 0.03, 10), cl, 0, 0.105, 0)); g.add(mk(cyl(0.026, 0.026, 0.012, 10), mat(0x2e2015), 0, 0.094, 0)); const fr = mk(cyl(0.034, 0.02, 0.022, 10), cl, 0, 0.128, 0); g.add(fr);
    g.add(mk(box(0.045, 0.045, 0.004), dk, 0, 0.05, 0.049)); for (const [x, z] of [[0.07, 0.03], [0.085, 0.0], [0.065, -0.02], [0.095, 0.03]]) g.add(mk(sph(0.006, 5), mat(0x1a1a1c), x, 0.006, z)); }
  else if (/^(arrow|bolt)_/.test(id) || id === 'iron_rod') { const bolt = id.startsWith('bolt'), iron = /iron/.test(id), L = id === 'iron_rod' ? 0.4 : bolt ? 0.36 : 0.6;
    for (let i = 0; i < 3; i++) { const sh = mk(cyl(0.008, 0.008, L, 4), mat(iron ? 0x6a6c72 : 0x8a6a44, iron ? { metal: 0.6 } : {}), 0, 0.012 + i * 0.012, (i - 1) * 0.025); sh.rotation.z = Math.PI / 2; g.add(sh); if (id === 'iron_rod') continue; const hd = mk(cone(0.016, 0.05, 4), mat(iron ? 0x55575c : 0x7d7a74), L / 2 + 0.02, 0.012 + i * 0.012, (i - 1) * 0.025); hd.rotation.z = -Math.PI / 2; g.add(hd); if (!/crude/.test(id)) { const f = mk(box(0.07, 0.002, 0.03), mat(0xe8e0d0), -L / 2 + 0.04, 0.02 + i * 0.012, (i - 1) * 0.025); g.add(f); } } }
  else if (id === 'cauldron') { g.add(mk(GEOS.potG || (GEOS.potG = new THREE.SphereGeometry(0.26, 12, 8, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.65)), mat(0x2a2a2e, { metal: 0.5, rough: 0.6 }), 0, 0.26, 0)); }
  else if (id === 'sand') { const c = mk(cone(0.09, 0.07, 9), mat(0xd8c890, { rough: 1 })); c.position.y = 0.035; g.add(c); const c2 = mk(cone(0.05, 0.04, 7), mat(0xcabb84, { rough: 1 }), 0.06, 0.02, 0.04); g.add(c2); }
  else if (id === 'jar' || id === 'firefly_lamp') { const gl = new THREE.MeshStandardMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.4, roughness: 0.1 }); g.add(mk(cyl(0.07, 0.07, 0.16, 10), gl, 0, 0.08, 0)); g.add(mk(cyl(0.055, 0.055, 0.025, 10), mat(0x8a6a44), 0, 0.172, 0)); if (id === 'firefly_lamp') for (const [x, y, z] of [[0.02, 0.06, 0.01], [-0.025, 0.1, 0.02], [0.01, 0.12, -0.03], [-0.01, 0.04, -0.02]]) g.add(mk(sph(0.014, 6), mat(0xd8ff60, { emissive: 0xc8ff50 }), x, y, z)); }
  else if (id === 'clay') { const c = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), mat(0x9a6448, { rough: 1 })); c.scale.set(0.08, 0.05, 0.07); c.position.y = 0.03; g.add(c); const c2 = mk(GEOS.ico, mat(0x8a5a40, { rough: 1 })); c2.scale.set(0.05, 0.04, 0.05); c2.position.set(0.06, 0.03, 0.03); g.add(c2); }
  else if (id === 'raw_brick' || id === 'brick') { const m = mat(id === 'brick' ? 0xa4573c : 0x9a7058, { rough: 1 }); for (let i = 0; i < 2; i++) { const b = mk(box(0.22, 0.065, 0.1), m, 0, 0.033 + i * 0.066, 0); b.rotation.y = i * 0.15; g.add(b); } }
  else if (id === 'raw_tile' || id === 'roof_tile') { const m = mat(id === 'roof_tile' ? 0xa2462c : 0x9a7058, { rough: 1 }); for (let i = 0; i < 2; i++) { const t = mk(cyl(0.07, 0.07, 0.22, 8, true), m, 0, 0.04 + i * 0.03, 0); t.rotation.z = Math.PI / 2; t.scale.set(1, 1, 0.55); g.add(t); } }
  else if (id === 'iron_ore') { const s = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), mat(0x7a5040, { rough: 0.9 })); s.scale.set(0.075, 0.06, 0.065); s.rotation.set(1, 2, 0); g.add(s); for (let i = 0; i < 3; i++) g.add(mk(sph(0.018, 5), mat(0xb0602a, { rough: 0.6 }), rand(-0.05, 0.05), 0.05, rand(-0.04, 0.04))); }
  else if (SHARED.ORE_OF_ITEM[id] && id !== 'iron_ore') { const O = SHARED.ORES[SHARED.ORE_OF_ITEM[id]], glassy = id === 'obsidian' || id === 'flint'; const s = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), mat(glassy ? O.col : 0x6a6660, { rough: glassy ? 0.25 : 0.9 })); s.scale.set(0.075, 0.06, 0.065); s.rotation.set(1, 2, 0); g.add(s); if (!glassy) for (let i = 0; i < 3; i++) g.add(mk(sph(0.02, 5), mat(O.col, { rough: 0.5, metal: id === 'coal' ? 0 : 0.4, emissive: id === 'magmite_ore' ? 0xff4000 : id === 'star_ore' ? 0x5a40c0 : undefined }), rand(-0.05, 0.05), 0.05, rand(-0.04, 0.04))); }
  else if (id.endsWith('_bar') && id !== 'iron_bar' && Object.values(SHARED.METALS).concat(Object.values(SHARED.ORES || {})).some(M => M.bar === id)) { const M = Object.values(SHARED.METALS).concat(Object.values(SHARED.ORES || {})).find(M => M.bar === id); const m = mat(M.col, { metal: 0.75, rough: 0.35 }); g.add(mk(box(0.26, 0.06, 0.08), m, 0, 0.03, 0)); g.add(mk(box(0.22, 0.04, 0.06), m, 0, 0.08, 0)); }
  else if (id === 'iron_bar') { const m = mat(0x6a6c72, { metal: 0.7, rough: 0.4 }); const b = mk(box(0.26, 0.06, 0.08), m, 0, 0.03, 0); g.add(b); const b2 = mk(box(0.22, 0.04, 0.06), m, 0, 0.08, 0); g.add(b2); }
  else if (id === 'charcoal') { const s = mk(GEOS.ico || (GEOS.ico = new THREE.IcosahedronGeometry(1, 0)), mat(0x1a1714, { rough: 1 })); s.scale.set(0.06, 0.045, 0.05); g.add(s); }
  else if (id === 'bandage') { const m = mat(0xe8e0cc, { rough: 1 }); const r = mk(cyl(0.05, 0.05, 0.07, 12), m); r.rotation.z = Math.PI / 2; g.add(r); const tail = mk(box(0.12, 0.004, 0.06), m, 0.07, -0.045, 0); g.add(tail); const core = mk(cyl(0.018, 0.018, 0.072, 8), mat(0xc8b89a)); core.rotation.z = Math.PI / 2; g.add(core); }
  else if (id === 'berries') { const m = mat(0xb0182a, { rough: 0.4 }); for (let i = 0; i < 9; i++) g.add(mk(sph(0.022, 6), m, rand(-0.04, 0.04), 0.02 + rand(0, 0.03), rand(-0.04, 0.04))); g.add(mk(box(0.06, 0.004, 0.03), mat(0x3d6a2a), 0, 0.055, 0)); }
  else if (id === 'mushroom' || id === 'mushroom_cooked') { const ck = id !== 'mushroom'; g.add(mk(cyl(0.018, 0.022, 0.07, 6), mat(ck ? 0x8a6a40 : 0xe8dcc0), 0, 0.035, 0)); if (!GEOS.cap) GEOS.cap = new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); g.add(mk(GEOS.cap, mat(ck ? 0x5a3a20 : 0xa8402a), 0, 0.065, 0)); }
  else if (id === 'carrot' || id === 'carrot_cooked') { const ck = id !== 'carrot'; const c = mk(cone(0.03, 0.18, 7), mat(ck ? 0xa8501a : 0xe07a20)); c.rotation.z = -Math.PI / 2; c.position.y = 0.03; g.add(c); if (!ck) for (const a of [-0.4, 0, 0.4]) { const l = mk(cone(0.008, 0.1, 3), mat(0x4a8a2a), -0.12, 0.03, 0); l.rotation.z = Math.PI / 2 + a; g.add(l); } }
  else if (id === 'onion' || id === 'onion_cooked') { const ck = id !== 'onion'; const o = mk(sph(0.04, 8), mat(ck ? 0x9a6a30 : 0xd8c0d0), 0, 0.04, 0); o.scale.y = 0.9; g.add(o); g.add(mk(cone(0.012, 0.05, 5), mat(ck ? 0x6a4a20 : 0xc0b090), 0, 0.09, 0)); }
  else if (id === 'bag') { const b = mk(sph(0.2, 10), mat(0x7a5a38)); b.scale.set(1, 0.8, 1); g.add(b); g.add(mk(cyl(0.05, 0.08, 0.1, 8), mat(0x6a4a2a), 0, 0.17, 0)); }
  return g;
}
function buildItemModel(id) {
  if (id === 'chest' || id === 'purse' || id === 'sea_barrel' || id === 'sea_remains' || id.startsWith('ring_') || id.startsWith('neck_') || (ITEMS[id] && !ITEMS[id].slot && id !== 'bag')) return resourceModel(id);
  if (id.startsWith('log_') || id.startsWith('plank_')) return resourceModel(id);
  if (['stone', 'branch', 'log', 'bag', 'fiber', 'bandage', 'plank', 'carcass_rabbit', 'carcass_chicken', 'carcass_deer', 'carcass_lion', 'carcass_horse', 'skinned_rabbit', 'plucked_chicken', 'venison', 'lion_meat', 'horse_meat', 'cooked_rabbit', 'roast_chicken', 'venison_steak', 'lion_steak', 'horse_steak', 'rabbit_pelt', 'deer_hide', 'lion_pelt', 'horse_hide', 'feather', 'charcoal', 'berries', 'mushroom', 'mushroom_cooked', 'carrot', 'carrot_cooked', 'onion', 'onion_cooked'].includes(id)) return resourceModel(id);
  const d = ITEMS[id]; if (!d) return new THREE.Group();
  if (d.slot === 'main' || d.slot === 'off') return weaponModel(id);
  return armorModel(id);
}

/* a fish, nose toward +z: a two-tone body (dark back, pale belly), a forked tail that swings, a dorsal fin, eyes; stripes or spots by kind.
   tint replaces the colours (cooked or smoked). Returns a group whose userData.tail and userData.mats are used to animate and fade it */
function fishModel(sp, sz, tint) {
  const F = SHARED.FISH[sp] || SHARED.FISH.trout, L = F.len * (sz || 1), g = new THREE.Group(), mats = [], M = (c, o) => { const m = mat(c, o || { rough: 0.45 }); mats.push(m); return m; };
  const back = M(tint || F.col[0]), belly = M(tint ? tint : F.col[1]), fin = M(tint || F.fin), deep = sp === 'snapper' || sp === 'carp' ? 1.25 : sp === 'tuna' ? 1.2 : sp === 'pike' ? 0.72 : 1;
  const b = mk(GEOS.fishB || (GEOS.fishB = new THREE.SphereGeometry(1, 10, 7)), back, 0, 0, 0); b.scale.set(L * 0.1, L * 0.13 * deep, L * 0.5); g.add(b);
  const bl = mk(GEOS.fishB, belly, 0, -L * 0.035 * deep, L * 0.01); bl.scale.set(L * 0.095, L * 0.1 * deep, L * 0.47); g.add(bl);
  const tail = new THREE.Group(); tail.position.z = -L * 0.44; g.add(tail);
  for (const sd of [-1, 1]) { const t = mk(GEOS.fishT || (GEOS.fishT = new THREE.ConeGeometry(1, 1, 3)), fin, 0, sd * L * 0.08, -L * 0.1); t.scale.set(L * 0.1, L * 0.24, L * 0.012); t.rotation.set(sd * 2.1, 0, 0); tail.add(t); }
  const dor = mk(GEOS.fishT, fin, 0, L * 0.13 * deep, -L * 0.02); dor.scale.set(L * 0.08, L * 0.12, L * 0.01); dor.rotation.set(-0.5, Math.PI / 2, 0); dor.rotation.order = 'YXZ'; g.add(dor);
  for (const sd of [-1, 1]) { const p = mk(GEOS.fishT, fin, sd * L * 0.09, -L * 0.04, L * 0.18); p.scale.set(L * 0.05, L * 0.1, L * 0.01); p.rotation.set(1.9, sd * 0.4, 0); g.add(p); }
  if (!tint) { const ey = M(0x101010, { rough: 0.2 }); for (const sd of [-1, 1]) { const e = mk(GEOS.fishE || (GEOS.fishE = new THREE.SphereGeometry(1, 6, 4)), ey, sd * L * 0.075, L * 0.03, L * 0.38); e.scale.setScalar(Math.max(0.006, L * 0.022)); g.add(e); } }
  if (!tint && F.stripes) for (let i = 0; i < 5; i++) { const st = mk(box(L * 0.205, L * 0.015, L * 0.03), M(0x12303a), 0, L * 0.07, L * (0.25 - i * 0.12)); st.rotation.x = 0.5; g.add(st); }
  if (!tint && F.spots) { const sm = M(sp === 'trout' ? 0xb8486a : 0x2a2a1a); for (let i = 0; i < 8; i++) { const sd = i % 2 ? 1 : -1, e = mk(GEOS.fishE || (GEOS.fishE = new THREE.SphereGeometry(1, 6, 4)), sm, sd * L * 0.085, L * (0.02 + (i % 3) * 0.03), L * (0.25 - i * 0.06)); e.scale.setScalar(L * 0.018); g.add(e); } }
  g.userData.tail = tail; g.userData.mats = mats; g.userData.len = L; return g;
}

/* camera shake falls off with distance: full within 10 m of you, nothing beyond 32 m. Anything that shakes the camera while a
   server event is being handled is measured from where that event happened (G.evPos), so a fight across the map is not felt. */
function shakeFall(p) { const c = typeof me === 'function' ? me() : null; if (!c || !p) return 1; const d = Math.hypot(p.x - c.pos.x, p.z - c.pos.z); return d < 10 ? 1 : d > 32 ? 0 : 1 - (d - 10) / 22; }
function shakeAt(p, v) { const k = shakeFall(p); if (k > 0) G._shake = Math.max(G._shake, v * k); }
G._shake = 0; G.evPos = null;
Object.defineProperty(G, 'shake', { get() { return G._shake; }, set(v) { if (v > G._shake && G.evPos) v = G._shake + (v - G._shake) * shakeFall(G.evPos); G._shake = v; } });
function evPos(e) { if (typeof e.x === 'number' && typeof e.z === 'number') return e; const id = e.t != null ? e.t : e.id, ch = (typeof id === 'number') && Net.chars.get(id); return ch && ch.c ? ch.c.pos : null; }
