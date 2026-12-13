'use strict';
/* ================= CORE: graphics =================
   Colours are written as screen colours (0xrrggbb). Light adds up properly only in linear space, so lin() turns them linear for
   materials and vertex colours; the frame is lit in linear space, rolled off with a filmic curve and turned back for the screen.
   The sky and the haze are painted straight to the screen, so they stay as screen colours. */
const V3 = THREE.Vector3;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const _lin = new Map();
function lin(hex) {
  let v = _lin.get(hex); if (v) return v;
  const f = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  v = [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)]; _lin.set(hex, v); return v;
}
function linColor(hex) { const v = lin(hex); return new THREE.Color(v[0], v[1], v[2]); }
function shade(hex, k) { // a lighter (k > 1) or darker (k < 1) version of a screen colour
  const r = Math.min(255, ((hex >> 16) & 255) * k) | 0, g = Math.min(255, ((hex >> 8) & 255) * k) | 0, b = Math.min(255, (hex & 255) * k) | 0;
  return (r << 16) | (g << 8) | b;
}

const GFX = {
  renderer: null, scene: null, camera: null, sun: null, hemi: null, shadows: true,
  sunDir: new V3(0.55, 1, 0.38).normalize(),
  init(host) {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.95;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(r.domElement);
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0xb7dcf2);
    s.fog = new THREE.Fog(0xc9e3f2, 180, 520);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.1, 900);
    this.hemi = new THREE.HemisphereLight(linColor(0xe4f1ff), linColor(0xcbb89c), 0.8);
    s.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight(linColor(0xfff0d8), 1.7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 500;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    s.add(sun); s.add(sun.target);
    addEventListener('resize', () => this.resize());
    this.resize();
  },
  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  },
  // the shadow box follows the player, snapped to whole shadow texels so edges do not crawl
  follow(p) {
    const step = 140 / 2048, d = this.sunDir;
    const x = Math.round(p.x / step) * step, z = Math.round(p.z / step) * step;
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x + d.x * 200, d.y * 200, z + d.z * 200);
  },
  setShadows(on) { this.shadows = on; this.sun.castShadow = on; this.renderer.shadowMap.enabled = on; this.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); },
  render() { this.renderer.render(this.scene, this.camera); }
};
