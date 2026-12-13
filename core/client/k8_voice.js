'use strict';
/* ================= CORE: simulated voices =================
   Speech made from a model of the voice, not from recordings, using the Web Audio graph:
   - vocal folds: a buzz (a pulse train with a glottal roll-off) at the speaker's pitch, with intonation and a little jitter
   - vocal tract: four resonances (formants) that move from sound to sound and shape the buzz into vowels and glides
   - breath: filtered noise for s, sh, f, h and the bursts of p, t, k; nasal murmur for m, n, ng
   Text is turned into sounds by English spelling rules plus a short list of common words that break them.
   Everyone gets their own voice from their body (pitch, throat length) and a seed (speed, breathiness, melody). */
const PH = {
  // vowels and glides: F1, F2, F3 (Hz, adult male), base length (s)
  iy: [270, 2290, 3010, 0.12], ih: [390, 1990, 2550, 0.09], eh: [530, 1840, 2480, 0.1], ae: [660, 1720, 2410, 0.12], aa: [730, 1090, 2440, 0.13],
  ao: [570, 840, 2410, 0.13], uh: [440, 1020, 2240, 0.09], uw: [300, 870, 2240, 0.12], ah: [640, 1190, 2390, 0.09], er: [490, 1350, 1690, 0.12], ax: [500, 1400, 2400, 0.06],
  l: [360, 1300, 2900, 0.07, 'liquid'], r: [420, 1300, 1600, 0.07, 'liquid'], w: [300, 610, 2200, 0.06, 'liquid'], y: [280, 2250, 2900, 0.06, 'liquid'],
  m: [250, 1100, 2300, 0.07, 'nasal'], n: [250, 1600, 2500, 0.07, 'nasal'], ng: [250, 2000, 2700, 0.08, 'nasal'],
  // consonants: where the formants point (their "locus"), length, kind, noise centre
  b: [200, 900, 2200, 0.06, 'stop', 0, 1], d: [200, 1700, 2600, 0.06, 'stop', 0, 1], g: [200, 2100, 2500, 0.065, 'stop', 0, 1],
  p: [200, 900, 2200, 0.08, 'stop', 1200, 0], t: [200, 1800, 2600, 0.08, 'stop', 4200, 0], k: [200, 2000, 2500, 0.085, 'stop', 2400, 0],
  f: [300, 1400, 2500, 0.1, 'fric', 5000, 0, 0.25], th: [300, 1500, 2600, 0.09, 'fric', 4800, 0, 0.18], s: [300, 1700, 2600, 0.11, 'fric', 6200, 0, 0.9], sh: [300, 1900, 2400, 0.11, 'fric', 3000, 0, 0.9], h: [500, 1500, 2500, 0.07, 'asp', 0, 0, 0.45],
  v: [250, 1400, 2500, 0.07, 'fric', 4500, 1, 0.18], dh: [250, 1500, 2600, 0.05, 'fric', 4500, 1, 0.12], z: [250, 1700, 2600, 0.08, 'fric', 5600, 1, 0.55], zh: [250, 1900, 2400, 0.08, 'fric', 3000, 1, 0.55],
  ch: [300, 1900, 2400, 0.11, 'affr', 3200, 0, 0.8], jh: [250, 1900, 2400, 0.09, 'affr', 3000, 1, 0.5]
};
const DIPH = { ey: ['eh', 'iy'], ay: ['aa', 'iy'], oy: ['ao', 'iy'], aw: ['aa', 'uw'], ow: ['ao', 'uw'] };
const VOWELS = new Set(['iy', 'ih', 'eh', 'ae', 'aa', 'ao', 'uh', 'uw', 'ah', 'er', 'ax', 'ey', 'ay', 'oy', 'aw', 'ow']);
// common words English spelling gets wrong
const WORDS = {
  the: 'dh ax', a: 'ax', an: 'ae n', to: 't uw', too: 't uw', two: 't uw', of: 'ah v', you: 'y uw', your: 'y ao r', i: 'ay', is: 'ih z', was: 'w ah z', are: 'aa r', were: 'w er',
  what: 'w ah t', one: 'w ah n', do: 'd uw', does: 'd ah z', said: 's eh d', have: 'h ae v', give: 'g ih v', live: 'l ih v', there: 'dh eh r', their: 'dh eh r', where: 'w eh r', here: 'h iy r',
  hey: 'h ey', okay: 'ow k ey', ok: 'ow k ey', hi: 'h ay', yeah: 'y eh ax', no: 'n ow', go: 'g ow', so: 's ow', my: 'm ay', by: 'b ay', why: 'w ay', me: 'm iy', be: 'b iy', we: 'w iy',
  he: 'h iy', she: 'sh iy', they: 'dh ey', them: 'dh eh m', this: 'dh ih s', that: 'dh ae t', these: 'dh iy z', those: 'dh ow z', then: 'dh eh n', than: 'dh ae n', with: 'w ih th',
  from: 'f r ah m', some: 's ah m', come: 'k ah m', done: 'd ah n', love: 'l ah v', any: 'eh n iy', many: 'm eh n iy', been: 'b ih n', could: 'k uh d', would: 'w uh d', should: 'sh uh d',
  people: 'p iy p ax l', thanks: 'th ae ng k s', thank: 'th ae ng k', sure: 'sh uh r', who: 'h uw', whose: 'h uw z', know: 'n ow', don: 'd ow n', isn: 'ih z ax n', it: 'ih t', its: 'ih t s',
  im: 'ay m', ive: 'ay v', youre: 'y uh r', dont: 'd ow n t', cant: 'k ae n t', wont: 'w ow n t', ill: 'ay l', lets: 'l eh t s', hello: 'h eh l ow', our: 'aw er', hour: 'aw er', four: 'f ao r', later: 'l ey t er', maybe: 'm ey b iy', baby: 'b ey b iy', lady: 'l ey d iy', paper: 'p ey p er', table: 't ey b ax l', open: 'ow p ax n', over: 'ow v er', only: 'ow n l iy', even: 'iy v ax n', idea: 'ay d iy ax', sorry: 's aa r iy', city: 's ih t iy',
  work: 'w er k', world: 'w er l d', word: 'w er d', bus: 'b ah s', busy: 'b ih z iy', day: 'd ey', today: 't ax d ey', again: 'ax g eh n', about: 'ax b aw t', around: 'ax r aw n d',
  great: 'g r ey t', good: 'g uh d', look: 'l uh k', book: 'b uh k', put: 'p uh t', pull: 'p uh l', water: 'w ao t er', money: 'm ah n iy', other: 'ah dh er', mother: 'm ah dh er',
  hot: 'h aa t', dog: 'd ao g', dogs: 'd ao g z', coffee: 'k ao f iy', park: 'p aa r k', street: 's t r iy t', avenue: 'ae v ax n uw', st: 's t r iy t', ave: 'ae v ax n uw'
};
const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

// spell a word into sounds
function sounds(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return [];
  if (WORDS[w]) return WORDS[w].split(' ');
  const out = [], L = w.length, V = c => 'aeiou'.includes(c);
  let i = 0;
  // a vowel, a consonant and a silent e at the end: the vowel says its name (make, time, home, cute)
  const magic = L >= 3 && w[L - 1] === 'e' && !V(w[L - 2]) && V(w[L - 3]) && !V(w[L - 4] || 'x') ? L - 3 : -1;
  while (i < L) {
    const c = w[i], n = w[i + 1] || '', r = w.slice(i);
    const at = (s, ph, k) => { if (r.startsWith(s)) { out.push(...ph.split(' ')); i += k || s.length; return true; } return false; };
    if (at('tion', 'sh ax n') || at('sion', 'zh ax n') || at('ture', 'ch er') || at('ough', 'ao') || at('augh', 'ao') || at('igh', 'ay') || at('eigh', 'ey')) continue;
    if (i === 0 && (at('kn', 'n') || at('wr', 'r'))) continue;
    if (at('th', 'th') || at('sh', 'sh') || at('ch', 'ch') || at('ph', 'f') || at('wh', 'w') || at('ck', 'k') || at('ng', 'ng') || at('qu', 'k w') || at('gh', '', 2)) continue;
    if (at('ee', 'iy') || at('ea', 'iy') || at('oo', 'uw') || at('oa', 'ow') || at('ai', 'ey') || at('ay', 'ey') || at('oi', 'oy') || at('oy', 'oy') || at('au', 'ao') || at('aw', 'ao') || at('ei', 'ey') || at('ew', 'uw') || at('ue', 'uw')) continue;
    if (r.startsWith('ow')) { out.push(i + 2 >= L ? 'ow' : 'aw'); i += 2; continue; }
    if (r.startsWith('our') && i + 3 < L) { out.push('ao', 'r'); i += 3; continue; } // course, court
    if (r.startsWith('ou')) { out.push('aw'); i += 2; continue; }
    if (r.startsWith('ie')) { out.push(i + 2 >= L && L <= 3 ? 'ay' : 'iy'); i += 2; continue; }
    if ((c === 'e' || c === 'i' || c === 'u') && n === 'r' && !V(w[i + 2] || 'x')) { out.push('er'); i += 2; continue; }
    if (c === 'a' && n === 'r') { out.push('aa', 'r'); i += 2; continue; }
    if (c === 'o' && n === 'r') { out.push('ao', 'r'); i += 2; continue; }
    if (c === 'e' && i === L - 1 && L > 2) { i++; continue; } // silent e
    if (c === n && !V(c)) { i++; continue; }                   // double letters are said once
    if (i === magic) { out.push({ a: 'ey', e: 'iy', i: 'ay', o: 'ow', u: 'uw' }[c]); i++; continue; }
    if (V(c)) { out.push({ a: 'ae', e: 'eh', i: 'ih', o: 'aa', u: 'ah' }[c]); i++; continue; }
    if (c === 'y') { out.push(i === 0 ? 'y' : i === L - 1 ? (L <= 3 ? 'ay' : 'iy') : 'ih'); i++; continue; }
    if (c === 'c') { out.push('eiy'.includes(n) ? 's' : 'k'); i++; continue; }
    if (c === 'g') { out.push('eiy'.includes(n) && i > 0 ? 'jh' : 'g'); i++; continue; }
    if (c === 'x') { out.push('k', 's'); i++; continue; }
    if (c === 'j') { out.push('jh'); i++; continue; }
    if (c === 's') { out.push(i > 0 && V(w[i - 1]) && V(n) ? 'z' : i === L - 1 && i > 0 && !'ptkf'.includes(w[i - 1]) ? 'z' : 's'); i++; continue; }
    out.push(c === 'q' ? 'k' : c); i++;
  }
  return out.filter(p => p && (PH[p] || DIPH[p]));
}

// a sentence into a timeline of sounds, with pauses at punctuation and a little extra length on stressed vowels
function script(text) {
  const items = [], parts = String(text).replace(/(\d)/g, ' $1 ').split(/(\s+|[,.!?;:—–-]+)/);
  let words = 0;
  for (const raw of parts) {
    if (!raw || /^\s+$/.test(raw)) continue;
    if (/^[,.!?;:—–-]+$/.test(raw)) { items.push({ pause: /[.!?]/.test(raw) ? 0.26 : 0.14, q: raw.includes('?'), ex: raw.includes('!') }); continue; }
    const w = /^\d$/.test(raw) ? DIGITS[+raw] : raw;
    const ph = sounds(w); if (!ph.length) continue;
    let first = true;
    for (const p of ph) { items.push({ p, stress: first && VOWELS.has(p) }); if (VOWELS.has(p)) first = false; }
    items.push({ pause: 0.018, word: true });
    if (++words > 60) break;
  }
  return items;
}

const Voice = {
  ctx: null, master: null, on: true, vol: 0.8, noiseBuf: null, wave: null, active: 0,
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return this.ctx; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = this.vol; this.master.connect(this.ctx.destination);
    return this.ctx;
  },
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; },
  // a voice from a body and a seed: pitch, throat length, pace, breath, melody
  make(look, seed) {
    let h = 2166136261; for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    const R = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; };
    const fem = look && look.body === 1, ht = look ? look.height : 1, bd = look ? look.build : 1;
    const f0 = (fem ? 195 + R() * 45 : 102 + R() * 30) * (1.08 - (ht - 1) * 0.9) * (1.06 - (bd - 1) * 0.25);
    return { f0, fs: (fem ? 1.17 : 1.0) * (1.04 - (ht - 1) * 0.5) * (0.97 + R() * 0.06), rate: 0.9 + R() * 0.25, breath: 0.012 + R() * 0.04, swing: 0.08 + R() * 0.12, rough: R() * 0.012 };
  },
  // shared pieces: a glottal wave (harmonics falling away like real vocal folds) and a noise buffer
  parts(ctx) {
    if (ctx === this.ctx && this.wave) return { wave: this.wave, noise: this.noiseBuf };
    const N = 48, re = new Float32Array(N + 1), im = new Float32Array(N + 1);
    for (let k = 1; k <= N; k++) im[k] = Math.pow(k, -1.25) * (k % 2 ? 1 : 0.8);
    const wave = ctx.createPeriodicWave(re, im);
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (ctx === this.ctx) { this.wave = wave; this.noiseBuf = noise; }
    return { wave, noise };
  },
  // build the voice for one utterance into dest, starting at t0; returns when it ends
  render(ctx, dest, text, v, t0) {
    const items = script(text); if (!items.length) return t0;
    const { wave, noise } = this.parts(ctx);
    const src = ctx.createOscillator(); src.setPeriodicWave(wave);
    const vib = ctx.createOscillator(), vibG = ctx.createGain(); vib.frequency.value = 5.2; vibG.gain.value = v.f0 * 0.012; vib.connect(vibG); vibG.connect(src.frequency);
    const voiced = ctx.createGain(); voiced.gain.value = 0; src.connect(voiced);
    const nz = ctx.createBufferSource(); nz.buffer = noise; nz.loop = true;
    const asp = ctx.createGain(); asp.gain.value = 0; nz.connect(asp);              // breath through the throat (h, breathiness)
    const fric = ctx.createGain(); fric.gain.value = 0;                              // hiss at the teeth and lips (s, sh, f)
    const fbp = ctx.createBiquadFilter(); fbp.type = 'bandpass'; fbp.Q.value = 1.6; nz.connect(fbp); fbp.connect(fric);
    // the vocal tract: four resonators in parallel, fed by the buzz and the breath
    const tract = ctx.createGain(); voiced.connect(tract); asp.connect(tract);
    const out = ctx.createGain(); out.gain.value = 0.9;
    const F = [], W = [1, 0.55, 0.28, 0.12], BW = [80, 110, 160, 250];
    for (let k = 0; k < 4; k++) {
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = [500, 1500, 2500, 3500][k] * v.fs; f.Q.value = f.frequency.value / BW[k];
      const g = ctx.createGain(); g.gain.value = W[k] * 3.2;
      tract.connect(f); f.connect(g); g.connect(out); F.push(f);
    }
    const nasal = ctx.createBiquadFilter(); nasal.type = 'lowpass'; nasal.frequency.value = 320; const ng = ctx.createGain(); ng.gain.value = 0; voiced.connect(nasal); nasal.connect(ng); ng.connect(out);
    fric.connect(out);
    out.connect(dest);
    // walk the script, moving everything toward each sound's targets
    let t = t0 + 0.03;
    const total = items.filter(x => x.p).length || 1;
    const endQ = items.some(x => x.q) && items[items.length - 2] && items[items.length - 2].q, ex = items.some(x => x.ex);
    let k = 0, last = 'aa';
    const ramp = (param, val, at, tc) => { param.setTargetAtTime(val, at, tc); };
    src.frequency.setValueAtTime(v.f0 * (ex ? 1.15 : 1.05), t0);
    for (let idx = 0; idx < items.length; idx++) {
      const it = items[idx];
      if (it.pause) {
        // between words the voice runs on (speech is joined up); at commas and full stops it stops
        if (!it.word) { ramp(voiced.gain, 0, t, 0.02); ramp(asp.gain, 0, t, 0.02); ramp(fric.gain, 0, t, 0.02); ramp(ng.gain, 0, t, 0.02); }
        t += it.pause / v.rate; continue;
      }
      const seq = DIPH[it.p] ? DIPH[it.p] : [it.p];
      for (let s = 0; s < seq.length; s++) {
        const ph = PH[seq[s]], kind = ph[4] || 'vowel', vowel = kind === 'vowel';
        let dur = ph[3] * (seq.length > 1 ? 0.75 : 1) * (it.stress ? 1.35 : 1) / v.rate;
        // pitch: falls slowly over the sentence, lifts on stressed vowels, rises at the end of a question
        const prog = k / total, fall = 1.08 - prog * 0.22 + (it.stress ? v.swing : 0) + (endQ && prog > 0.8 ? (prog - 0.8) * 2.2 : 0);
        ramp(src.frequency, v.f0 * fall * (1 + (Math.random() - 0.5) * v.rough * 4), t, 0.04);
        const tc = vowel || kind === 'liquid' ? 0.025 : 0.012;
        for (let f = 0; f < 3; f++) ramp(F[f].frequency, ph[f] * v.fs, t, tc);
        ramp(F[3].frequency, 3500 * v.fs, t, 0.05);
        if (vowel || kind === 'liquid') { ramp(voiced.gain, vowel ? 0.5 : 0.32, t, 0.018); ramp(asp.gain, v.breath, t, 0.02); ramp(fric.gain, 0, t, 0.01); ramp(ng.gain, 0, t, 0.02); }
        else if (kind === 'nasal') { ramp(voiced.gain, 0.12, t, 0.015); ramp(ng.gain, 0.9, t, 0.015); ramp(asp.gain, 0, t, 0.01); ramp(fric.gain, 0, t, 0.01); }
        else if (kind === 'asp') { ramp(voiced.gain, 0, t, 0.01); ramp(asp.gain, ph[7], t, 0.01); ramp(fric.gain, 0, t, 0.01); ramp(ng.gain, 0, t, 0.01); }
        else if (kind === 'fric' || kind === 'affr') {
          if (kind === 'affr') { ramp(voiced.gain, 0, t, 0.005); ramp(asp.gain, 0, t, 0.005); t += 0.04 / v.rate; }
          fbp.frequency.setValueAtTime(ph[5] * Math.min(1.15, v.fs), t);
          ramp(voiced.gain, ph[6] ? 0.2 : 0, t, 0.01); ramp(asp.gain, 0, t, 0.01); ramp(fric.gain, ph[7] * 0.6, t, 0.01); ramp(ng.gain, 0, t, 0.01);
        } else if (kind === 'stop') {
          // closure (silence or a voiced murmur), then a burst into the next sound
          ramp(voiced.gain, ph[6] ? 0.06 : 0, t, 0.006); ramp(asp.gain, 0, t, 0.006); ramp(fric.gain, 0, t, 0.006); ramp(ng.gain, ph[6] ? 0.3 : 0, t, 0.006);
          const tb = t + dur * 0.7;
          if (ph[5]) { fbp.frequency.setValueAtTime(ph[5], tb); fric.gain.setValueAtTime(0.5, tb); fric.gain.setTargetAtTime(0, tb + 0.012, 0.012); asp.gain.setValueAtTime(0.35, tb + 0.01); asp.gain.setTargetAtTime(0, tb + 0.03, 0.02); }
          else { voiced.gain.setTargetAtTime(0.4, tb, 0.01); }
        }
        t += dur; last = seq[s];
      }
      k++;
    }
    ramp(voiced.gain, 0, t, 0.03); ramp(asp.gain, 0, t, 0.03); ramp(fric.gain, 0, t, 0.02); ramp(ng.gain, 0, t, 0.02);
    const end = t + 0.25;
    src.start(t0); vib.start(t0); nz.start(t0); src.stop(end); vib.stop(end); nz.stop(end);
    return end;
  },
  // a short sound with no words (a grunt, a yelp, a scream): vowels one after another with falling pitch
  renderItems(ctx, dest, items, v, t0, S) {
    const { wave, noise } = this.parts(ctx);
    const src = ctx.createOscillator(); src.setPeriodicWave(wave);
    const g = ctx.createGain(); g.gain.value = 0; src.connect(g);
    const nz = ctx.createBufferSource(); nz.buffer = noise; nz.loop = true; const ng = ctx.createGain(); ng.gain.value = 0; nz.connect(ng);
    const tract = ctx.createGain(); g.connect(tract); ng.connect(tract);
    const out = ctx.createGain(); out.gain.value = 0.9; out.connect(dest);
    const F = [];
    for (let k = 0; k < 3; k++) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 6; const w = ctx.createGain(); w.gain.value = [3.2, 1.8, 0.9][k]; tract.connect(f); f.connect(w); w.connect(out); F.push(f); }
    let t = t0 + 0.02;
    for (const [p, dur, pitch, amp] of S) {
      const ph = PH[p];
      for (let k = 0; k < 3; k++) F[k].frequency.setTargetAtTime(ph[k] * v.fs, t, 0.02);
      src.frequency.setValueAtTime(v.f0 * pitch / (S[0][2] || 1), t); src.frequency.linearRampToValueAtTime(v.f0 * pitch / (S[0][2] || 1) * 0.75, t + dur);
      g.gain.setTargetAtTime(0.5 * amp, t, 0.012); ng.gain.setTargetAtTime(0.15 * amp, t, 0.012);
      t += dur;
    }
    g.gain.setTargetAtTime(0, t - 0.04, 0.04); ng.gain.setTargetAtTime(0, t - 0.04, 0.03);
    src.start(t0); nz.start(t0); src.stop(t + 0.3); nz.stop(t + 0.3);
    return t + 0.3;
  },
  // play near a person, heard from where they are
  play(person, fn) {
    if (!this.on || !person || !person.root) return;
    const ctx = this.ensure(); if (!ctx || this.active > 6) return;
    const p = person.root.getWorldPosition ? person.root.getWorldPosition(new V3()) : person.root.position;
    if (this.ear && Math.hypot(p.x - this.ear.x, p.z - this.ear.z) > 40) return;
    const pan = ctx.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 2.5; pan.rolloffFactor = 1.2; pan.maxDistance = 60;
    const y = p.y + 1.6 * (person.S || 1);
    if (pan.positionX) { pan.positionX.value = p.x; pan.positionY.value = y; pan.positionZ.value = p.z; } else pan.setPosition(p.x, y, p.z);
    pan.connect(this.master);
    this.active++;
    const end = fn(ctx, pan, ctx.currentTime + 0.02);
    setTimeout(() => { this.active--; try { pan.disconnect(); } catch (e) { } }, Math.max(200, (end - ctx.currentTime) * 1000 + 200));
  },
  speak(person, text) { const v = person.voice; if (v) this.play(person, (ctx, d, t0) => this.render(ctx, d, text, v, t0)); },
  react(person, kind) { const v = person.voice; if (v) this.play(person, (ctx, d, t0) => this.renderItems(ctx, d, null, Object.assign({}, v, { fs: v.fs }), t0, REACT[kind] || REACT.grunt)); },
  // the listener sits at the camera, facing where it looks
  listen(cam) {
    if (!this.ctx) return; const L = this.ctx.listener, p = cam.position, f = new V3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.ear = p;
    if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  },
  script, sounds
};
// non-words: [vowel, seconds, pitch multiple, loudness]
const REACT = {
  grunt: [['ah', 0.17, 0.9, 0.8]], oof: [['uh', 0.07, 1.0, 0.9], ['ah', 0.15, 0.8, 0.6]],
  yelp: [['ae', 0.11, 1.7, 0.9], ['aa', 0.3, 1.3, 0.7]], scream: [['ae', 0.22, 2.3, 1], ['aa', 0.55, 2.1, 0.85]]
};
// browsers only allow sound after the player has clicked or pressed a key
if (typeof window !== 'undefined') for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => Voice.ensure(), { capture: true });
