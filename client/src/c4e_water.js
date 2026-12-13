/* ================= THE SEA =================
   A fine water surface that follows the camera, lifted into swells on the graphics card. A depth map of the whole world (2 m a texel)
   tells it how deep the water is everywhere: clear turquoise over the sand, darkening and thickening to deep navy where you can't see the
   bottom, foam along the shore and on the crests of the big swells. Ships, swimmers and floating things ride the same waves (SH.waveH). */
const Sea = {
  mesh: null, tex: null, step: 1.6, on: true,
  build() { try { this.build0(); } catch (e) { console.warn('water: falling back to simple', e); this.mesh = null; this.on = false; if (World.water) World.water.visible = true; } },
  build0() {
    const E = 534, X0 = SH.XMIN - 34, W = Math.ceil((E - X0) / 2), H = Math.ceil((E + SH.ZMAX + 34) / 2), data = new Uint8Array(W * H * 4);
    for (let j = 0; j < H; j++) { const z = -E + j * 2 + 1; for (let i = 0; i < W; i++) { const x = X0 + i * 2 + 1, d = SH.waterDepth(x, z), k = (j * W + i) * 4; data[k] = Math.max(0, Math.min(255, Math.round(d / 12.75 * 255))); data[k + 1] = Math.round(SH.waveSwell(x, z, d) / 1.25 * 255); data[k + 2] = 0; data[k + 3] = 255; } }
    if (this.tex) this.tex.dispose(); this.tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); this.tex.magFilter = THREE.LinearFilter; this.tex.minFilter = THREE.LinearFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true;
    const Wv = SH.WAVES.list, u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uDepth: { value: null }, uRect: { value: new THREE.Vector4(X0, -E, 1 / (W * 2), 1 / (H * 2)) }, uTime: { value: 0 }, uBase: { value: SH.WAVES.base },
      uW: { value: Wv.map(w => new THREE.Vector4(w.dx, w.dz, w.k, w.a)) }, uWP: { value: Wv.map(w => new THREE.Vector2(w.w, w.p)) },
      uShallow: { value: new THREE.Color(0x18a8b4) }, uDeep: { value: new THREE.Color(0x08244a) }, uSky: { value: new THREE.Color(0x9ab8d0) },
      uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.2) }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.6, 0.65, 0.7) }, uNight: { value: 0 }, uDive: { value: 0 }, uChop: { value: 0 }, uRain: { value: 0 }, uSteep: { value: 0.35 }
    }]); u.uDepth.value = this.tex;
    const vert = `
      uniform sampler2D uDepth; uniform vec4 uRect; uniform float uTime; uniform float uBase; uniform float uSteep; uniform vec4 uW[4]; uniform vec2 uWP[4];
      varying vec3 vWorld; varying float vDepth; varying float vSwell; varying vec3 vN; varying float vCrest;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0); vec4 d = texture2D(uDepth, (wp.xz - uRect.xy) * uRect.zw);
        vDepth = d.r * 12.75; vSwell = d.g * 1.25; float A = uBase * vSwell; float h = 0.0; vec2 g = vec2(0.0);
        for (int i = 0; i < 4; i++) { float ph = uW[i].z * dot(uW[i].xy, wp.xz) - uWP[i].x * uTime + uWP[i].y; h += uW[i].w * A * sin(ph); g += uW[i].w * A * uW[i].z * cos(ph) * uW[i].xy; wp.xz += uSteep * uW[i].xy * uW[i].w * A * cos(ph); }   // water is drawn toward each crest, so crests stand sharp and troughs lie wide
        wp.y += h; vN = normalize(vec3(-g.x * 2.6, 1.0, -g.y * 2.6)); vCrest = A > 0.01 ? h / (A * 1.6) : 0.0; vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`;
    const frag = `
      uniform float uTime; uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uSky; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uAmb; uniform float uNight; uniform float uDive; uniform float uChop; uniform float uRain;
      varying vec3 vWorld; varying float vDepth; varying float vSwell; varying vec3 vN; varying float vCrest;
      #include <fog_pars_fragment>
      void main() {
        vec2 p = vWorld.xz; float t = uTime;
        // small ripples on top of the swell, for the glitter
        vec3 rip = vec3(sin(p.x * 1.7 + t * 1.9) + sin(p.y * 2.3 - t * 1.4) + sin((p.x + p.y) * 3.1 + t * 2.6) * 0.5, 0.0, cos(p.y * 1.9 + t * 1.6) + sin(p.x * 2.7 - p.y * 1.3 - t * 2.1) * 0.6);
        vec3 rip2 = vec3(sin(p.x * 5.3 - t * 3.7 + p.y * 2.1) + sin(p.y * 7.1 + t * 4.3), 0.0, cos(p.y * 4.7 + t * 3.1 - p.x * 1.9) + sin(p.x * 6.3 + t * 5.2));   // wind chop: short steep ripples, stronger in rain and storm
        vec3 N = normalize(vN + rip * (0.045 + 0.03 * vSwell) * (1.0 + uChop * 0.9) + rip2 * (0.012 + 0.05 * uChop));
        vec3 V = normalize(cameraPosition - vWorld);
        float deep = 1.0 - exp(-vDepth * 0.32);
        vec3 col = mix(uShallow, uDeep, deep);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        col = col * (uAmb * 0.8 + uSunCol * max(dot(N, uSunDir), 0.0) * 0.7);
        col += vec3(0.03, 0.09, 0.1) * clamp(vCrest * 0.5 + 0.5, 0.0, 1.0) * vSwell * (1.0 - uNight * 0.7);   // light through the thin tops of the swells
        col = mix(col, uSky * 0.85, fres * (0.55 - 0.15 * uChop));
        col *= 1.0 - 0.16 * uChop * (0.5 - 0.5 * vCrest);   // heavy water is darker in the troughs
        vec3 Hh = normalize(uSunDir + V); float spec = pow(max(dot(normalize(vN + rip * 0.012), Hh), 0.0), 70.0) * (1.0 - uNight * 0.9);   // a broad soft sheen, not a patch of hard glints
        col += uSunCol * spec * 0.55;
        col += vec3(0.006, 0.014, 0.03) * uNight;   // moonlit water is never quite black
        { float mc = smoothstep(0.25, 1.0, vCrest) * (0.35 + 0.65 * vSwell), fine = max(0.0, dot(N, normalize(vec3(-0.35, 0.8, -0.2))) - 0.86) * 7.0;   // the moon: a silver edge along every crest and a soft sheen on faces turned to it, all over the sea
          col += vec3(0.16, 0.2, 0.3) * uNight * (mc * 0.3 + fine * 0.22) * (1.0 - 0.5 * uChop); }
        { vec2 q = floor(p * 7.0), f = fract(p * 7.0) - 0.5; float ph = floor(t * 6.0), hsh = fract(sin(dot(q + ph * 0.37, vec2(127.1, 311.7))) * 43758.5453), age = fract(t * 6.0), rr = length(f); col += vec3(0.45, 0.5, 0.55) * step(0.975, hsh) * smoothstep(0.1, 0.0, abs(rr - 0.1 - age * 0.28)) * (1.0 - age) * uRain * 0.3 * (1.0 - uNight * 0.6); }   // rain pocking the surface
        float a = mix(0.42, 0.96, smoothstep(0.0, 3.0, vDepth)) * (1.0 - 0.62 * uDive);   // with your head under, you see down through it to the bed
        // foam: a band that washes up and down the shore, and white caps on the tops of the big swells
        float n1 = sin(p.x * 2.31 + t * 0.6) * sin(p.y * 1.73 - t * 0.4) + sin(p.x * 5.17 - p.y * 3.91 + t * 1.3) * 0.6 + sin(p.x * 0.93 + p.y * 1.37) * 0.5;
        float lace = smoothstep(0.1, 0.9, n1 * 0.5 + 0.5);
        float shore = (1.0 - smoothstep(0.03, 0.22 + 0.14 * sin(t * 0.9 + p.x * 0.15 + p.y * 0.11), vDepth)) * step(0.015, vDepth);
        float caps = smoothstep(0.78 - 0.2 * uChop, 1.0, vCrest) * smoothstep(0.45 - 0.3 * uChop, 0.9, vSwell) * smoothstep(0.55 - 0.1 * uChop, 0.95, n1 * 0.5 + 0.5) * (1.0 + 0.3 * uChop);   // whitecaps: a few in fair weather, the sea streaked with them in a storm
        float foam = clamp(max(shore * (0.45 + 0.55 * lace), caps * 0.7), 0.0, 1.0);
        col = mix(col, vec3(0.9, 0.94, 0.96) * (uAmb + uSunCol * 0.6), foam * 0.8); a = max(a, foam * 0.85);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
        #include <fog_fragment>
      }`;
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, fog: true });
    const N = 150, geo = new THREE.PlaneGeometry(N * this.step, N * this.step, N, N); geo.rotateX(-Math.PI / 2);
    if (this.mesh) { scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
    this.mesh = new THREE.Mesh(geo, m); this.mesh.position.y = SH.WL; this.mesh.renderOrder = 2; this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.apply();
  },
  apply() { this.on = (Settings.d.water || 'full') === 'full'; if (this.mesh) this.mesh.visible = this.on; if (World.water) World.water.visible = !this.on; },
  t() { return serverNow(); },
  /* the height of the water at a point right now (0 with simple water) */
  h(x, z) { return this.on ? SH.waveH(x, z, this.t()) : 0; },
  /* a boat on the swell: its height, and how far the swell tips its bow (pitch) and its sides (roll); cached for the frame */
  boat(b) {
    if (!this.on) return null; const now = G.time; if (b._wvT === now && b._wv) return b._wv; const B = SH.BOATS[b.sp]; if (!B) return null;
    const t = this.t(), L = B.len * 0.42, bw = (B.beam || 1) * 0.45, x = b.pos.x, z = b.pos.z, fx = Math.sin(b.rYaw ?? b.yaw), fz = Math.cos(b.rYaw ?? b.yaw);
    const hb = SH.waveH(x + fx * L, z + fz * L, t), hs = SH.waveH(x - fx * L, z - fz * L, t), hp = SH.waveH(x + fz * bw, z - fx * bw, t), hm = SH.waveH(x - fz * bw, z + fx * bw, t);
    b._wvT = now; return (b._wv = { y: (hb + hs + hp + hm) / 4, pitch: Math.atan2(hs - hb, 2 * L), roll: Math.atan2(hp - hm, 2 * bw) });
  },
  /* how far the deck at a spot of a ship is lifted by the swell right now */
  lift(b, lx, lz) { const w = this.boat(b); return w ? w.y - lz * Math.sin(w.pitch) + lx * Math.sin(w.roll) : 0; },
  /* people aboard decks and in the water ride the waves (only how they look: the server keeps the sea flat) */
  ride() {
    for (const e of Net.chars.values()) { const c = e.c; if (!c || c.beast) continue; let y = 0;
      if (this.on) { const dk = e.id === Net.myId ? Net.deck : e.dk; const sh = dk && Net.chars.get(dk.id);
        if (sh) y = this.lift(sh.c, dk.lx, dk.lz); else if (c.swimming || (e.id === Net.myId && Net.swim)) y = this.h(c.pos.x, c.pos.z); }
      c.waveY = y; }
  },
  update() {
    if (!this.mesh || !this.on) return; const T = G.camTarget, s = this.step, u = this.mesh.material.uniforms;
    this.mesh.position.x = Math.round(T.x / s) * s; this.mesh.position.z = Math.round(T.z / s) * s;
    u.uTime.value = this.t(); { const chop = 1 + ((typeof Weather !== 'undefined' && Weather.gust) || 1) * 0.9 - 0.9; SH.WAVES.chop = chop; u.uBase.value = SH.WAVES.base * chop; u.uChop.value = Math.min(1.4, (chop - 1) / 1.0); u.uRain.value = (typeof Weather !== 'undefined' && Weather.rain) || 0; u.uSteep.value = 0.35 + 0.4 * Math.min(1, chop - 1); }
    u.uNight.value = G.night || 0; u.uDive.value += (clamp(((Net.dive || 0) - 0.2) / 0.6, 0, 1) - u.uDive.value) * 0.08; u.uSky.value.copy(scene.background || u.uSky.value);
    u.uSunDir.value.subVectors(sun.position, sun.target.position).normalize(); u.uSunCol.value.copy(sun.color).multiplyScalar(sun.intensity);
    u.uAmb.value.copy(hemi.color).multiplyScalar(hemi.intensity * 0.9);
    const me0 = me(); this.mesh.visible = !(me0 && me0.pos.x > SH.DUN.x);
  }
};
