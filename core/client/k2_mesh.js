'use strict';
/* ================= CORE: mesh builder =================
   Builds flat-shaded, vertex-coloured geometry from simple shapes, the low-poly look. Everything static is merged into a few
   big meshes, so a whole neighbourhood costs a handful of draw calls. Shapes are placed with a matrix stack (at / push / pop). */
// affine 3x4 matrices as plain arrays [a b c tx, d e f ty, g h i tz], so the builder needs nothing from three.js
const M3 = {
  id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
  mul(a, b) { // a * b
    const o = new Array(12);
    for (let r = 0; r < 3; r++) {
      const i = r * 4;
      o[i] = a[i] * b[0] + a[i + 1] * b[4] + a[i + 2] * b[8];
      o[i + 1] = a[i] * b[1] + a[i + 1] * b[5] + a[i + 2] * b[9];
      o[i + 2] = a[i] * b[2] + a[i + 1] * b[6] + a[i + 2] * b[10];
      o[i + 3] = a[i] * b[3] + a[i + 1] * b[7] + a[i + 2] * b[11] + a[i + 3];
    }
    return o;
  },
  tr: (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z],
  ry: t => { const c = Math.cos(t), s = Math.sin(t); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]; },
  rx: t => { const c = Math.cos(t), s = Math.sin(t); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]; },
  rz: t => { const c = Math.cos(t), s = Math.sin(t); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]; },
  sc: (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0]
};
class MB {
  constructor() { this.p = []; this.c = []; this.m = M3.id(); this.st = []; }
  get count() { return this.p.length / 9; }
  push() { this.st.push(this.m.slice()); return this; }
  pop() { this.m = this.st.pop(); return this; }
  reset() { this.m = M3.id(); this.st.length = 0; return this; }
  // move the origin to (x, y, z) and turn it by ry (then rx, rz), relative to the current origin
  at(x, y, z, ry, rx, rz) {
    this.m = M3.mul(this.m, M3.tr(x, y, z));
    if (ry) this.m = M3.mul(this.m, M3.ry(ry));
    if (rx) this.m = M3.mul(this.m, M3.rx(rx));
    if (rz) this.m = M3.mul(this.m, M3.rz(rz));
    return this;
  }
  scale(x, y, z) { this.m = M3.mul(this.m, M3.sc(x, y, z)); return this; }
  _pt(a) { const m = this.m, x = a[0], y = a[1], z = a[2]; this.p.push(m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]); }
  tri(a, b, c, col) {
    const k = typeof col === 'number' ? lin(col) : col;
    this._pt(a); this._pt(b); this._pt(c);
    for (let i = 0; i < 3; i++) this.c.push(k[0], k[1], k[2]);
    return this;
  }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); return this; }
  // box centred on x/z, standing on y (y is the bottom); skip: string of faces to leave out (b t n s e w)
  box(x, y, z, w, h, d, col, skip) {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2, c = col;
    const S = skip == null ? 'b' : skip;
    if (!S.includes('t')) this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], c);
    if (!S.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c);
    if (!S.includes('s')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c);
    if (!S.includes('n')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], c);
    if (!S.includes('e')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], c);
    if (!S.includes('w')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], c);
    return this;
  }
  // box from corner to corner
  span(x0, y0, z0, x1, y1, z1, col, skip) { return this.box((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, col, skip); }
  // upright prism / cylinder / cone: radius r0 at the bottom, r1 at the top
  prism(x, y, z, r0, r1, h, n, col, capCol, a0) {
    a0 = a0 || 0; const P = [];
    for (let i = 0; i < n; i++) { const a = a0 + i / n * Math.PI * 2; P.push([Math.sin(a), Math.cos(a)]); }
    for (let i = 0; i < n; i++) {
      const [s0, c0] = P[i], [s1, c1] = P[(i + 1) % n];
      if (r1 > 0) this.quad([x + s0 * r0, y, z + c0 * r0], [x + s1 * r0, y, z + c1 * r0], [x + s1 * r1, y + h, z + c1 * r1], [x + s0 * r1, y + h, z + c0 * r1], col);
      else this.tri([x + s0 * r0, y, z + c0 * r0], [x + s1 * r0, y, z + c1 * r0], [x, y + h, z], col);
      if (r1 > 0 && capCol !== null) this.tri([x, y + h, z], [x + s0 * r1, y + h, z + c0 * r1], [x + s1 * r1, y + h, z + c1 * r1], capCol || col);
    }
    return this;
  }
  // a round blob: icosahedron (20 faces) stretched by sx, sy, sz
  ico(x, y, z, r, col, sx, sy, sz) {
    sx = (sx || 1) * r; sy = (sy || 1) * r; sz = (sz || 1) * r;
    const t = (1 + Math.sqrt(5)) / 2, n = Math.hypot(1, t);
    const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(v => [x + v[0] / n * sx, y + v[1] / n * sy, z + v[2] / n * sz]);
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (const f of F) this.tri(V[f[0]], V[f[1]], V[f[2]], typeof col === 'function' ? col() : col);
    return this;
  }
  // a box whose top is narrower or wider than its bottom (torso, shoes, car bodies): bottom w0 x d0, top w1 x d1, top shifted forward by sh
  taper(x, y, z, w0, d0, w1, d1, h, col, sh) {
    sh = sh || 0;
    const b = [[x - w0 / 2, y, z - d0 / 2], [x + w0 / 2, y, z - d0 / 2], [x + w0 / 2, y, z + d0 / 2], [x - w0 / 2, y, z + d0 / 2]];
    const t = [[x - w1 / 2, y + h, z - d1 / 2 + sh], [x + w1 / 2, y + h, z - d1 / 2 + sh], [x + w1 / 2, y + h, z + d1 / 2 + sh], [x - w1 / 2, y + h, z + d1 / 2 + sh]];
    this.quad(t[0], t[3], t[2], t[1], col); this.quad(b[0], b[1], b[2], b[3], col);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(b[j], b[i], t[i], t[j], col); }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(this.p), col = new Float32Array(this.c), nor = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 9) {
      const ax = pos[i + 3] - pos[i], ay = pos[i + 4] - pos[i + 1], az = pos[i + 5] - pos[i + 2];
      const bx = pos[i + 6] - pos[i], by = pos[i + 7] - pos[i + 1], bz = pos[i + 8] - pos[i + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (let k = 0; k < 9; k += 3) { nor[i + k] = nx; nor[i + k + 1] = ny; nor[i + k + 2] = nz; }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (g.computeBoundingSphere) g.computeBoundingSphere();
    return g;
  }
  mesh(mat, shadows) {
    const m = new THREE.Mesh(this.geometry(), mat);
    m.castShadow = shadows !== false; m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix && m.updateMatrix();
    return m;
  }
}
// shared materials: solid painted surfaces, glass, see-through mesh (fences)
const MAT = {
  solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 }),
  glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.25, emissive: 0x000000 }),
  wire: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.2, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide })
};
