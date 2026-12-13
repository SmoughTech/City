'use strict';
/* ================= CORE: a talking face =================
   Lips, teeth, a tongue, a jaw and eyelids, laid over the painted face of someone in a conversation with the player.
   They follow the voice's own timeline of sounds: the jaw opens for vowels, lips press for m, b, p, round for oo and w,
   the lower lip tucks under the teeth for f and v, the tongue tip lifts for t, d, n, l and slips between the teeth for th.
   Only people in a conversation get one (a few extra small meshes each). */
Object.assign(Person.prototype, {
  setFace(on) {
    if (!on) { if (this.faceRig) { this.faceRig.parent && this.faceRig.parent.remove(this.faceRig); for (const m of Object.values(this.faceParts)) m.geometry.dispose(); } this.faceRig = null; return; }
    if (this.faceRig) return;
    const L = CITY.LOOK, skin = L.skin[this.look.skin];
    const lip = mixHex(shade(skin, 0.82), 0xb4505a, 0.35);
    // each part a unit box in its own colour, sized every frame by scaling
    const part = c => { const mb = new MB(); mb.box(0, -0.5, 0, 1, 1, 1, c, ''); const m = new THREE.Mesh(mb.geometry(), PERSON_MAT); G.add(m); return m; };
    // in head space, as the head is built on the chest: origin at the mouth line
    const G = this.faceRig = new THREE.Group(); G.position.set(0, 0.56 + 0.046 * 1.14, 0); G.scale.setScalar(1.14);
    this.faceParts = {
      hole: part(0x2b1214), teethU: part(0xf1efe6), teethL: part(0xe6e2d6), tongue: part(0xc0595f),
      lipU: part(lip), lipL: part(lip), lidL: part(skin), lidR: part(skin)
    };
    this.j.chest.add(G);
    this.face = { jaw: 0, wide: 0, close: 0.6, bite: 0, tip: 0, out: 0, blink: 0, nextBlink: 1 + Math.random() * 3 };
  },
  faceTick(dt) {
    const P = this.faceParts, F = this.face;
    // what the mouth should be doing now (a little ahead of the sound, as real mouths move before the sound comes out)
    const tk = this.talking, now = Sound.ctx ? Sound.ctx.currentTime : 0;
    const want = tk ? Voice.visemeAt(tk.track, now - tk.start + 0.045) : VOX.VISEME._;
    const r = Math.min(1, dt * 28);
    F.jaw += (want[0] - F.jaw) * r; F.wide += (want[1] - F.wide) * r; F.close += (want[2] - F.close) * Math.min(1, dt * 40);
    F.bite += (want[3] - F.bite) * r; F.tip += (want[4] - F.tip) * r; F.out += (want[5] - F.out) * r;
    // blinking
    if ((F.nextBlink -= dt) <= 0) { F.blink = 1; F.nextBlink = 2 + Math.random() * 4; }
    F.blink = Math.max(0, F.blink - dt * 7);
    const open = Math.max(0, F.jaw * 0.028 - F.close * 0.006), w = 0.066 * (1 + 0.16 * Math.max(0, F.wide) + 0.33 * Math.min(0, F.wide));
    const pout = Math.max(0, -F.wide) * 0.009, zf = 0.1215;
    // the dark of the mouth between the lips
    P.hole.position.set(0, -open - 0.002, zf + 0.001); P.hole.scale.set(w * 0.86, open + 0.004, 0.012);
    // lips: the upper one barely moves, the lower one rides the jaw; f and v tuck the lower lip up under the top teeth
    const lipLy = lerp(-0.006 - open, -0.001, F.bite);
    P.lipU.position.set(0, 0.0, zf + 0.004 + pout); P.lipU.scale.set(w, 0.011 + F.close * 0.002, 0.014);
    P.lipL.position.set(0, lipLy - 0.012, zf + 0.003 + pout - F.bite * 0.004); P.lipL.scale.set(w * 0.94, 0.012 + F.close * 0.002, 0.014);
    // teeth just behind the lips
    P.teethU.position.set(0, -0.0065, zf + 0.0075); P.teethU.scale.set(w * 0.66, 0.0075, 0.004);
    P.teethL.position.set(0, -open - 0.0005, zf + 0.0072); P.teethL.scale.set(w * 0.6, 0.006, 0.004);
    // the tongue lies behind the lower teeth, lifts its tip to the ridge behind the top teeth, or shows between them
    const floor = -open + 0.001, roof = -0.008;
    P.tongue.position.set(0, lerp(lerp(floor, roof - 0.007, F.tip), -0.009, F.out), zf + 0.0068 + F.out * 0.007);
    P.tongue.scale.set(w * 0.5, 0.008, 0.006);
    P.tongue.visible = open > 0.004 || F.out > 0.3;
    // eyelids drop over the eyes for a blink
    const b = Math.sin(Math.PI * F.blink);
    for (const [m, x] of [[P.lidL, -0.05], [P.lidR, 0.05]]) { m.visible = b > 0.05; m.position.set(x, 0.095 + 0.017 - 0.034 * b, zf + 0.0025); m.scale.set(0.04, 0.034 * b + 0.001, 0.006); }
  }
});
// mix two colours, for lips a touch redder than the skin
function mixHex(a, b, k) {
  const ch = (c, s) => (c >> s) & 255, m = s => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * k);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}
