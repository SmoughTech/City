/* ================= CITY: conversations, simulated voices, talking faces =================
   (Ported from City 0.7 onto the Sunder client.) */
/* ================= CORE: simulated voices =================
   Speech from a model of the voice, computed sample by sample (a formant synthesizer of the Klatt kind):
   - vocal folds: a glottal pulse at the speaker's pitch with the small irregularities of a real voice (jitter, shimmer, a slow
     flutter), and breath leaking through while the folds are open
   - vocal tract: five resonances in a chain that glide from sound to sound, with a nasal branch for m, n and ng
   - teeth and lips: hiss shaped by its own resonances for s, sh, f and th, and short bursts as the lips or tongue let go of p, t, k
   - prosody: stressed syllables are longer and higher, pitch drifts down through a sentence, falls at a full stop, rises at a
     yes-or-no question, and the speaker breathes in between sentences
   Text becomes sounds through a pronouncing list of everyday words and English spelling rules for everything else.
   The same timeline drives the mouth (jaw, lips, teeth and tongue) of anyone whose face is being shown. */
function VOX_LIB() {
const VOX_SR = 22050, VOX_FR = 110; // samples per second; samples per 5 ms frame
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

/* ---------- the sounds ----------
   t: v vowel, d diphthong, g glide, n nasal, s stop, f fricative, a affricate, h aspirate, x flap
   f: F1 F2 F3 (Hz, adult man), b: bandwidths, d: [inherent, shortest] ms, vo: voiced
   fr: frication shaping [A2 A3 A4 A5 A6 bypass] (linear) and its loudness, bu: burst shaping for stops */
const VX = {
  iy: { t: 'v', f: [300, 2200, 2960], b: [45, 200, 400], d: [155, 55] }, ih: { t: 'v', f: [400, 1850, 2570], b: [50, 100, 140], d: [135, 40] },
  eh: { t: 'v', f: [530, 1680, 2500], b: [60, 90, 200], d: [150, 70] }, ae: { t: 'v', f: [650, 1700, 2430], b: [70, 150, 320], d: [210, 80] },
  aa: { t: 'v', f: [720, 1180, 2600], b: [130, 70, 160], d: [220, 100] }, ao: { t: 'v', f: [590, 920, 2540], b: [90, 100, 80], d: [220, 100] },
  uh: { t: 'v', f: [450, 1100, 2350], b: [80, 100, 80], d: [160, 60] }, uw: { t: 'v', f: [320, 950, 2200], b: [65, 110, 140], d: [200, 70] },
  ah: { t: 'v', f: [620, 1220, 2550], b: [80, 50, 140], d: [140, 60] }, er: { t: 'v', f: [470, 1300, 1600], b: [100, 60, 110], d: [180, 80] },
  ax: { t: 'v', f: [500, 1450, 2400], b: [100, 100, 140], d: [100, 50] },
  ey: { t: 'd', f: [480, 1760, 2520], f2: [330, 2200, 2650], b: [70, 100, 200], d: [190, 100] },
  ay: { t: 'd', f: [700, 1220, 2550], f2: [400, 1950, 2550], b: [65, 100, 200], d: [240, 150] },
  aw: { t: 'd', f: [680, 1230, 2550], f2: [420, 900, 2350], b: [70, 100, 200], d: [250, 100] },
  oy: { t: 'd', f: [560, 900, 2400], f2: [370, 1850, 2450], b: [70, 100, 200], d: [270, 150] },
  ow: { t: 'd', f: [560, 1050, 2350], f2: [430, 850, 2300], b: [70, 100, 100], d: [210, 80] },
  w: { t: 'g', f: [290, 610, 2150], b: [50, 80, 60], d: [70, 50] }, y: { t: 'g', f: [260, 2150, 3020], b: [40, 250, 500], d: [70, 40] },
  r: { t: 'g', f: [310, 1060, 1380], b: [70, 100, 120], d: [70, 30] }, l: { t: 'g', f: [320, 1000, 2850], b: [50, 100, 280], d: [70, 40] },
  m: { t: 'n', f: [290, 1100, 2150], b: [60, 200, 200], d: [70, 55], z: 500 }, n: { t: 'n', f: [290, 1550, 2500], b: [60, 300, 300], d: [60, 45], z: 900 },
  ng: { t: 'n', f: [290, 2000, 2800], b: [60, 300, 300], d: [90, 70], z: 1300 },
  b: { t: 's', f: [200, 900, 2100], b: [65, 90, 125], d: [75, 55], vo: 1, bu: [0, 0, 0, 0, 0, 1], ba: 0.7 },
  d: { t: 's', f: [200, 1700, 2600], b: [60, 100, 170], d: [65, 45], vo: 1, bu: [0, 0.2, 0.6, 0.8, 0.5, 0], ba: 0.9 },
  g: { t: 's', f: [200, 1990, 2600], b: [60, 150, 280], d: [75, 55], vo: 1, bu: [0.9, 0.7, 0.3, 0.1, 0, 0], ba: 0.9 },
  p: { t: 's', f: [200, 900, 2100], b: [65, 90, 125], d: [85, 50], bu: [0, 0, 0, 0, 0, 1], ba: 0.9 },
  t: { t: 's', f: [200, 1700, 2600], b: [60, 100, 170], d: [70, 50], bu: [0, 0.2, 0.6, 1, 0.7, 0], ba: 1.3 },
  k: { t: 's', f: [200, 1990, 2600], b: [60, 150, 280], d: [80, 60], bu: [1, 0.8, 0.3, 0.1, 0, 0], ba: 1.2 },
  f: { t: 'f', f: [340, 1100, 2080], b: [200, 120, 150], d: [100, 80], fr: [0, 0, 0, 0, 0.3, 1], fa: 0.2 },
  v: { t: 'f', f: [220, 1100, 2080], b: [60, 90, 120], d: [60, 40], vo: 1, fr: [0, 0, 0, 0, 0.3, 1], fa: 0.12 },
  th: { t: 'f', f: [320, 1290, 2540], b: [200, 90, 200], d: [90, 60], fr: [0, 0, 0, 0.3, 0.6, 1], fa: 0.16 },
  dh: { t: 'f', f: [270, 1290, 2540], b: [60, 80, 170], d: [50, 30], vo: 1, fr: [0, 0, 0, 0.3, 0.5, 1], fa: 0.09 },
  s: { t: 'f', f: [320, 1390, 2530], b: [200, 80, 200], d: [100, 60], fr: [0, 0, 0, 0.15, 1, 0], fa: 2.5 },
  z: { t: 'f', f: [240, 1390, 2530], b: [70, 60, 180], d: [75, 40], vo: 1, fr: [0, 0, 0, 0.15, 1, 0], fa: 1.4 },
  sh: { t: 'f', f: [300, 1840, 2750], b: [200, 100, 300], d: [105, 80], fr: [0, 1, 0.8, 0.35, 0.15, 0], fa: 3.6 },
  zh: { t: 'f', f: [300, 1840, 2750], b: [70, 100, 300], d: [70, 40], vo: 1, fr: [0, 1, 0.8, 0.35, 0.15, 0], fa: 2 },
  ch: { t: 'a', f: [300, 1840, 2750], b: [200, 100, 300], d: [90, 60], fr: [0, 1, 0.8, 0.35, 0.15, 0], fa: 3.6 },
  jh: { t: 'a', f: [260, 1840, 2750], b: [70, 100, 300], d: [80, 50], vo: 1, fr: [0, 1, 0.8, 0.35, 0.15, 0], fa: 2 },
  h: { t: 'h', f: [500, 1500, 2500], b: [300, 200, 300], d: [70, 20] },
  dx: { t: 'x', f: [350, 1650, 2600], b: [70, 120, 200], d: [25, 20], vo: 1 }
};
const VOWEL = p => { const t = VX[p] && VX[p].t; return t === 'v' || t === 'd'; };

/* ---------- pronouncing list ----------
   Everyday words English spelling gets wrong, or whose stress matters; 1 marks the stressed vowel. Words with no mark are
   small grammar words, said lightly. */
const LEX = {};
('a:ax|an:ax n|the:dh ax|and:ae n d|or:ao r|but:b ah t|of:ax v|to:t ax|too:t uw1|two:t uw1|in:ih n|on:aa1 n|at:ae t|for:f er|with:w ih dh|by:b ay|from:f r ah m|as:ae z|' +
 'into:ih1 n t uw|about:ax b aw1 t|after:ae1 f t er|before:b ih f ao1 r|over:ow1 v er|under:ah1 n d er|again:ax g eh1 n|around:ax r aw1 n d|through:th r uw1|across:ax k r ao1 s|between:b ih t w iy1 n|behind:b ih h ay1 n d|near:n ih1 r|inside:ih n s ay1 d|outside:aw1 t s ay d|down:d aw1 n|up:ah1 p|out:aw1 t|off:ao1 f|' +
 'i:ay|me:m iy|my:m ay|you:y uw|your:y er|yours:y uh1 r z|he:h iy|him:h ih m|his:h ih z|she:sh iy|her:h er|it:ih t|its:ih t s|we:w iy|us:ah s|our:aw er|they:dh ey|them:dh eh m|their:dh eh r|there:dh eh1 r|here:h ih1 r|this:dh ih s|that:dh ae t|these:dh iy z|those:dh ow z|' +
 'is:ih z|am:ae m|are:aa r|was:w ah z|were:w er|be:b iy|been:b ih n|being:b iy1 ih ng|do:d uw|does:d ah z|did:d ih d|done:d ah1 n|have:h ae v|has:h ae z|had:h ae d|will:w ih l|would:w uh d|can:k ae n|could:k uh d|should:sh uh d|shall:sh ae l|may:m ey|might:m ay t|must:m ah s t|' +
 'not:n aa1 t|no:n ow1|yes:y eh1 s|yeah:y ae1|yep:y eh1 p|nope:n ow1 p|okay:ow k ey1|ok:ow k ey1|oh:ow1|hey:h ey1|hi:h ay1|hello:h ax l ow1|bye:b ay1|goodbye:g uh d b ay1|thanks:th ae1 ng k s|thank:th ae1 ng k|please:p l iy1 z|sorry:s aa1 r iy|sure:sh uh1 r|well:w eh1 l|so:s ow|just:jh ah1 s t|' +
 'very:v eh1 r iy|really:r ih1 l iy|pretty:p r ih1 dx iy|actually:ae1 k ch uw ax l iy|maybe:m ey1 b iy|probably:p r aa1 b ax b l iy|honestly:aa1 n ax s t l iy|anyway:eh1 n iy w ey|though:dh ow1|although:ao l dh ow1|because:b ih k ah1 z|cause:k ah1 z|if:ih f|then:dh eh n|than:dh ae n|' +
 'when:w eh1 n|what:w ah1 t|who:h uw1|how:h aw1|why:w ay1|where:w eh1 r|which:w ih1 ch|whatever:w ah t eh1 v er|one:w ah1 n|once:w ah1 n s|some:s ah1 m|someone:s ah1 m w ah n|something:s ah1 m th ih ng|somewhere:s ah1 m w eh r|any:eh1 n iy|anything:eh1 n iy th ih ng|anyone:eh1 n iy w ah n|' +
 'every:eh1 v r iy|everyone:eh1 v r iy w ah n|everything:eh1 v r iy th ih ng|everybody:eh1 v r iy b aa d iy|nobody:n ow1 b aa d iy|nothing:n ah1 th ih ng|all:ao1 l|many:m eh1 n iy|much:m ah1 ch|more:m ao1 r|most:m ow1 s t|other:ah1 dh er|another:ax n ah1 dh er|each:iy1 ch|both:b ow1 th|few:f y uw1|own:ow1 n|' +
 'only:ow1 n l iy|even:iy1 v ax n|ever:eh1 v er|never:n eh1 v er|always:ao1 l w ey z|often:ao1 f ax n|sometimes:s ah1 m t ay m z|still:s t ih1 l|already:ao l r eh1 d iy|also:ao1 l s ow|else:eh1 l s|enough:ih n ah1 f|' +
 'good:g uh1 d|great:g r ey1 t|nice:n ay1 s|fine:f ay1 n|bad:b ae1 d|busy:b ih1 z iy|business:b ih1 z n ax s|tired:t ay1 er d|happy:h ae1 p iy|little:l ih1 dx ax l|big:b ih1 g|long:l ao1 ng|old:ow1 l d|new:n uw1|young:y ah1 ng|right:r ay1 t|wrong:r ao1 ng|kind:k ay1 n d|cool:k uw1 l|weird:w ih1 r d|quiet:k w ay1 ax t|' +
 'early:er1 l iy|late:l ey1 t|later:l ey1 dx er|today:t ax d ey1|tonight:t ax n ay1 t|tomorrow:t ax m aa1 r ow|yesterday:y eh1 s t er d ey|morning:m ao1 r n ih ng|afternoon:ae f t er n uw1 n|evening:iy1 v n ih ng|night:n ay1 t|day:d ey1|week:w iy1 k|weekend:w iy1 k eh n d|hour:aw1 er|minute:m ih1 n ax t|time:t ay1 m|year:y ih1 r|' +
 'people:p iy1 p ax l|person:p er1 s ax n|friend:f r eh1 n d|family:f ae1 m ax l iy|guy:g ay1|man:m ae1 n|woman:w uh1 m ax n|women:w ih1 m ax n|kid:k ih1 d|child:ch ay1 l d|children:ch ih1 l d r ax n|boss:b ao1 s|mother:m ah1 dh er|father:f aa1 dh er|mom:m aa1 m|dad:d ae1 d|brother:b r ah1 dh er|sister:s ih1 s t er|wife:w ay1 f|husband:h ah1 z b ax n d|' +
 'city:s ih1 dx iy|street:s t r iy1 t|avenue:ae1 v ax n uw|road:r ow1 d|park:p aa1 r k|corner:k ao1 r n er|downtown:d aw1 n t aw n|building:b ih1 l d ih ng|apartment:ax p aa1 r t m ax n t|home:h ow1 m|house:h aw1 s|place:p l ey1 s|shop:sh aa1 p|store:s t ao1 r|office:ao1 f ax s|work:w er1 k|job:jh aa1 b|' +
 'money:m ah1 n iy|dollar:d aa1 l er|cash:k ae1 sh|bank:b ae1 ng k|coffee:k ao1 f iy|food:f uw1 d|lunch:l ah1 n ch|dinner:d ih1 n er|breakfast:b r eh1 k f ax s t|hot:h aa1 t|dog:d ao1 g|burger:b er1 g er|pizza:p iy1 t s ax|water:w ao1 dx er|car:k aa1 r|bus:b ah1 s|train:t r ey1 n|traffic:t r ae1 f ih k|phone:f ow1 n|police:p ax l iy1 s|weather:w eh1 dh er|rain:r ey1 n|sun:s ah1 n|' +
 'know:n ow1|knew:n uw1|think:th ih1 ng k|thought:th ao1 t|want:w aa1 n t|need:n iy1 d|like:l ay1 k|love:l ah1 v|see:s iy1|saw:s ao1|look:l uh1 k|come:k ah1 m|came:k ey1 m|go:g ow1|going:g ow1 ih ng|gone:g ao1 n|went:w eh1 n t|get:g eh1 t|got:g aa1 t|give:g ih1 v|gave:g ey1 v|take:t ey1 k|make:m ey1 k|made:m ey1 d|' +
 'say:s ey1|said:s eh1 d|says:s eh1 z|tell:t eh1 l|told:t ow1 l d|ask:ae1 s k|talk:t ao1 k|walk:w ao1 k|live:l ih1 v|feel:f iy1 l|keep:k iy1 p|let:l eh1 t|help:h eh1 l p|try:t r ay1|use:y uw1 z|find:f ay1 n d|buy:b ay1|bought:b ao1 t|brought:b r ao1 t|caught:k ao1 t|pay:p ey1|paid:p ey1 d|eat:iy1 t|drink:d r ih1 ng k|sleep:s l iy1 p|' +
 'wait:w ey1 t|meet:m iy1 t|leave:l iy1 v|stay:s t ey1|call:k ao1 l|mean:m iy1 n|guess:g eh1 s|hope:h ow1 p|remember:r ih m eh1 m b er|forget:f er g eh1 t|understand:ah n d er s t ae1 n d|believe:b ih l iy1 v|listen:l ih1 s ax n|move:m uw1 v|lose:l uw1 z|whole:h ow1 l|eyes:ay1 z|' +
 'zero:z ih1 r ow|three:th r iy1|four:f ao1 r|five:f ay1 v|six:s ih1 k s|seven:s eh1 v ax n|eight:ey1 t|nine:n ay1 n|ten:t eh1 n|eleven:ih l eh1 v ax n|twelve:t w eh1 l v|thirteen:th er t iy1 n|fifteen:f ih f t iy1 n|twenty:t w eh1 n t iy|thirty:th er1 dx iy|forty:f ao1 r dx iy|fifty:f ih1 f t iy|' +
 'sixty:s ih1 k s t iy|seventy:s eh1 v ax n t iy|eighty:ey1 dx iy|ninety:n ay1 n t iy|hundred:h ah1 n d r ax d|thousand:th aw1 z ax n d|first:f er1 s t|second:s eh1 k ax n d|half:h ae1 f|' +
 'idea:ay d iy1 ax|area:eh1 r iy ax|music:m y uw1 z ih k|movie:m uw1 v iy|game:g ey1 m|basketball:b ae1 s k ax t b ao l|ball:b ao1 l|school:s k uw1 l|doctor:d aa1 k t er|teacher:t iy1 ch er|student:s t uw1 d ax n t|mister:m ih1 s t er|welcome:w eh1 l k ax m|excuse:ih k s k y uw1 z|' +
 'beautiful:b y uw1 dx ax f ax l|awesome:ao1 s ax m|crazy:k r ey1 z iy|funny:f ah1 n iy|door:d ao1 r|floor:f l ao1 r|laugh:l ae1 f|tough:t ah1 f|daughter:d ao1 dx er|calm:k aa1 m|island:ay1 l ax n d|' +
 'monday:m ah1 n d ey|tuesday:t uw1 z d ey|wednesday:w eh1 n z d ey|thursday:th er1 z d ey|friday:f r ay1 d ey|saturday:s ae1 dx er d ey|sunday:s ah1 n d ey|' +
 'gonna:g ah1 n ax|wanna:w aa1 n ax|gotta:g aa1 dx ax|kinda:k ay1 n d ax|sorta:s ao1 r dx ax|huh:h ah1|hmm:h m1|uh:ah1|um:ah1 m|wow:w aw1|ha:h aa1|haha:h aa1 h aa|ooh:uw1|ow:aw1|ouch:aw1 ch|whoa:w ow1|' +
 'machine:m ax sh iy1 n|pharmacy:f aa1 r m ax s iy|grocery:g r ow1 s er iy|restaurant:r eh1 s t er aa n t|library:l ay1 b r eh r iy|hospital:h aa1 s p ih dx ax l|subway:s ah1 b w ey|neighborhood:n ey1 b er h uh d|hotdog:h aa1 t d ao g|hotdogs:h aa1 t d ao g z|cart:k aa1 r t|atm:ey t iy eh1 m|tips:t ih1 p s|wage:w ey1 jh|shift:sh ih1 f t|customer:k ah1 s t ax m er|bakery:b ey1 k er iy|diner:d ay1 n er|cook:k uh1 k|clerk:k l er1 k|cashier:k ae sh ih1 r|manager:m ae1 n ax jh er|retired:r ih t ay1 er d|' +
 "i'm:ay m|i've:ay v|i'll:ay l|i'd:ay d|you're:y er|you've:y uw v|you'll:y uw l|you'd:y uw d|he's:h iy z|she's:sh iy z|it's:ih t s|we're:w ih r|we've:w iy v|we'll:w iy l|they're:dh eh r|they've:dh ey v|they'll:dh ey l|that's:dh ae1 t s|there's:dh eh1 r z|what's:w ah1 t s|who's:h uw1 z|where's:w eh1 r z|here's:h ih1 r z|let's:l eh1 t s|" +
 "don't:d ow1 n t|doesn't:d ah1 z ax n t|didn't:d ih1 d ax n t|can't:k ae1 n t|won't:w ow1 n t|isn't:ih1 z ax n t|aren't:aa1 r n t|wasn't:w ah1 z ax n t|weren't:w er1 n t|haven't:h ae1 v ax n t|hasn't:h ae1 z ax n t|wouldn't:w uh1 d ax n t|couldn't:k uh1 d ax n t|shouldn't:sh uh1 d ax n t|ain't:ey1 n t|y'all:y ao1 l"
).split('|').forEach(e => { const i = e.indexOf(':'); LEX[e.slice(0, i)] = e.slice(i + 1); });

/* ---------- spelling rules for everything else ---------- */
function spell(w) {
  const out = [], L = w.length, V = c => 'aeiou'.includes(c);
  let i = 0;
  // a vowel, one consonant and a silent e: the vowel says its name (make, time, home, cute)
  const magic = new Set();
  for (let k = 0; k < L - 2; k++) if (V(w[k]) && !V(w[k + 1]) && w[k + 1] !== 'x' && w[k + 2] === 'e' && (k + 3 === L || w[k + 3] === 's' && k + 4 === L || w[k + 3] === 'd' && k + 4 === L || w[k + 3] === 'r' && k + 4 === L) && !(k > 0 && V(w[k - 1]))) magic.add(k);
  while (i < L) {
    const c = w[i], n = w[i + 1] || '', r = w.slice(i), prev = w[i - 1] || '';
    const at = (s, ph) => { if (r.startsWith(s)) { if (ph) out.push(...ph.split(' ')); i += s.length; return true; } return false; };
    if (i === L - 3 && at('ing', 'ih ng')) continue;
    if (i > 0 && i === L - 2 && r === 'ed') { const p = out[out.length - 1]; if (p === 't' || p === 'd') out.push('ax', 'd'); else out.push('ptkfs'.includes(prev) || prev === 'h' || prev === 'x' ? 't' : 'd'); i += 2; continue; }
    if (i > 1 && i === L - 2 && r === 'le' && !V(prev)) { out.push('ax', 'l'); i += 2; continue; }
    if (i > 0 && i === L - 2 && r === 'ly') { out.push('l', 'iy'); i += 2; continue; }
    if (i > 0 && (at('tion', 'sh ax n') || at('sion', 'zh ax n') || at('cian', 'sh ax n') || at('cial', 'sh ax l') || at('tial', 'sh ax l') || at('ture', 'ch er') || at('sure', 'zh er') || at('ous', 'ax s') || at('ful', 'f ax l') || at('ment', 'm ax n t') || at('ness', 'n ax s') || at('less', 'l ax s'))) continue;
    if (at('ough', 'ao') || at('augh', 'ao') || at('eigh', 'ey') || at('igh', 'ay')) continue;
    if (i === 0 && (at('kn', 'n') || at('wr', 'r') || at('ps', 's') || at('gn', 'n'))) continue;
    if (at('tch', 'ch') || at('dge', 'jh') || at('th', 'th') || at('sh', 'sh') || at('ch', 'ch') || at('ph', 'f') || at('wh', 'w') || at('ck', 'k') || at('qu', 'k w')) continue;
    if (r.startsWith('ange') && i > 0) { out.push('ey', 'n', 'jh'); i += 4; continue; } // change, strange
    if (r.startsWith('nge')) { out.push('n', 'jh'); i += 3; continue; }
    if (r.startsWith('ng')) { out.push('ng'); i += 2; if (w[i] === 'e' || w[i] === 'i' || w[i] === 'y') out.push('g'); continue; }
    if (r.startsWith('nk')) { out.push('ng', 'k'); i += 2; continue; }
    if (at('gh', '')) continue;
    // vowel pairs
    if (at('ee', 'iy') || at('ea', 'iy') || at('oo', 'uw') || at('oa', 'ow') || at('ai', 'ey') || at('ay', 'ey') || at('oi', 'oy') || at('oy', 'oy') || at('au', 'ao') || at('aw', 'ao') || at('ei', 'iy') || at('ey', i === L - 2 ? 'iy' : 'ey') || at('ew', 'uw') || at('ue', 'uw') || at('ui', 'uw')) continue;
    if (r.startsWith('ow')) { out.push(i + 2 >= L || w[i + 2] === 'n' && i + 3 >= L ? 'ow' : 'aw'); i += 2; continue; }
    if (r.startsWith('our')) { if (i + 3 >= L) out.push('aw', 'er'); else out.push('ao', 'r'); i += 3; continue; } // hour; court, course
    if (r.startsWith('ou')) { out.push('aw'); i += 2; continue; }
    if (r.startsWith('ie')) { out.push(i + 2 >= L && L <= 4 ? 'ay' : 'iy'); i += 2; continue; }
    // r after a vowel colours it
    if ((c === 'e' || c === 'i' || c === 'u') && n === 'r' && !V(w[i + 2] || 'x')) { out.push('er'); i += 2; if (w[i] === 'r') i++; continue; }
    if (c === 'a' && n === 'r' && !V(w[i + 2] || 'x')) { out.push(prev === 'w' ? 'ao' : 'aa', 'r'); i += 2; continue; }
    if (c === 'o' && n === 'r' && !V(w[i + 2] || 'x')) { out.push(i + 2 >= L && i > 1 ? 'er' : 'ao', 'r'); if (i + 2 >= L && i > 1) out.pop(); i += 2; continue; }
    if (c === 'e' && i === L - 1 && L > 2) { i++; continue; }        // silent e
    if (c === 'e' && i === L - 2 && n === 's' && L > 3 && !'sxzh'.includes(prev) && !(prev === 'c' || prev === 'g')) { i++; continue; } // makes, times
    if (c === n && !V(c)) { i++; continue; }                        // double letters are said once
    if (magic.has(i)) { out.push({ a: 'ey', e: 'iy', i: 'ay', o: 'ow', u: 'uw' }[c]); i++; continue; }
    if (V(c)) {
      // an open syllable at the very end says the vowel's name (go, he, hi)
      if (i === L - 1) { out.push({ a: 'ax', e: 'iy', i: 'iy', o: 'ow', u: 'uw' }[c]); i++; continue; }
      if (c === 'a' && (n === 'l' && (w[i + 2] === 'l' || w[i + 2] === 'k' || i + 2 === L && L <= 4))) { out.push('ao'); i++; continue; } // all, talk, call
      if (c === 'o' && n === 'l' && (w[i + 2] === 'd' || w[i + 2] === 't')) { out.push('ow'); i++; continue; }                   // old, bolt
      if (c === 'i' && n === 'n' && w[i + 2] === 'd') { out.push('ay'); i++; continue; }                                         // find, mind
      if (c === 'a' && prev === 'w' && !V(n)) { out.push('aa'); i++; continue; }                                                // want, wash
      out.push({ a: 'ae', e: 'eh', i: 'ih', o: 'aa', u: 'ah' }[c]); i++; continue;
    }
    if (c === 'y') { out.push(i === 0 ? 'y' : i === L - 1 ? (L <= 3 ? 'ay' : 'iy') : V(n) ? 'y' : 'ih'); i++; continue; }
    if (c === 'c') { out.push('eiy'.includes(n) ? 's' : 'k'); i++; continue; }
    if (c === 'g') { out.push('eiy'.includes(n) && i > 0 && n !== 'e' || n === 'e' && i === L - 2 ? 'jh' : 'g'); i++; continue; }
    if (c === 'x') { out.push(i === 0 ? 'z' : 'k', ...(i === 0 ? [] : ['s'])); i++; continue; }
    if (c === 'j') { out.push('jh'); i++; continue; }
    if (c === 's') { out.push(i > 0 && V(prev) && V(n) ? 'z' : i === L - 1 && i > 0 && !'ptkf'.includes(prev) && !(prev === 'e' && 'ptkf'.includes(w[i - 2] || '')) ? 'z' : 's'); i++; continue; }
    if (c === 'q') { out.push('k'); i++; continue; }
    if (VX[c]) out.push(c);
    i++;
  }
  // stress: the first syllable, unless the word starts with a prefix that is usually light, or ends in -tion, -ic, -ity
  const vi = out.map((p, k) => VOWEL(p) || p === 'er' ? k : -1).filter(k => k >= 0);
  let st = 0;
  if (vi.length > 1) {
    if (/^(a|be|de|re|con|com|ex|pre|pro|per|for|pa)[^aeiou]/.test(w) && !/^(re|de)[aeiou]/.test(w) && w.length > 5) st = 1;
    if (/(tion|sion|cian|ic|ical|ity|ian|ious)$/.test(w)) st = Math.max(0, vi.length - (/ity$/.test(w) ? 3 : 2));
    if (/(ee|oo|oon)$/.test(w) && vi.length > 1) st = vi.length - 1;
  }
  return out.map((p, k) => (k === vi[st] ? p + '1' : p));
}

// a word into sounds: from the list, the list with an ending added, or the rules
function pron(word) {
  const w = word.toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z']/g, '');
  if (!w) return [];
  if (LEX[w]) return LEX[w].split(' ');
  const bare = w.replace(/'/g, '');
  if (LEX[bare]) return LEX[bare].split(' ');
  if (/'s$/.test(w)) { const b = pron(w.slice(0, -2)); const l = (b[b.length - 1] || '').replace('1', ''); return b.concat('szsh'.includes(l) && l ? ['ax', 'z'] : 'ptkf'.includes(l) && l ? ['s'] : ['z']); }
  // an ending on a listed word
  for (const [end, add] of [['s', 's'], ['es', 'ax z'], ['ed', 'd'], ['ing', 'ih ng'], ['er', 'er'], ['ers', 'er z'], ['ly', 'l iy'], ['y', 'iy']]) {
    if (!bare.endsWith(end)) continue;
    let stem = bare.slice(0, -end.length);
    if (!LEX[stem] && LEX[stem + 'e']) stem += 'e';
    if (!LEX[stem] && stem.length > 2 && stem[stem.length - 1] === stem[stem.length - 2] && LEX[stem.slice(0, -1)]) stem = stem.slice(0, -1);
    if (!LEX[stem]) continue;
    const b = LEX[stem].split(' '), l = b[b.length - 1].replace('1', '');
    let a = add.split(' ');
    if (end === 's') a = 'ptkf'.includes(l) || l === 'th' ? ['s'] : ['s', 'z', 'sh', 'ch', 'jh', 'zh'].includes(l) ? ['ax', 'z'] : ['z'];
    if (end === 'ed') a = l === 't' || l === 'd' ? ['ax', 'd'] : ['p', 'k', 'f', 's', 'sh', 'ch', 'th'].includes(l) ? ['t'] : ['d'];
    return b.concat(a);
  }
  return spell(bare);
}

const SMALL = new Set(('a an the and or but of to in on at for with by from as is am are was were be been do does did have has had will would can could should shall may might must i me my you your he him his ' +
  'she her it its we us our they them their this that these those if then than so just').split(' '));

/* ---------- text into words ---------- */
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function sayNum(n) {
  n = Math.floor(n); if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
  if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + sayNum(n % 100) : '');
  if (n < 1e6) return sayNum(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + sayNum(n % 1000) : '');
  return 'a lot';
}
function normalize(text) {
  return String(text)
    .replace(/\$(\d+)(?:\.(\d\d))?/g, (m, d, c) => sayNum(+d) + (+d === 1 ? ' dollar' : ' dollars') + (c && +c ? ' ' + sayNum(+c) : ''))
    .replace(/(\d{1,2}):(\d\d)\s*(am|pm|a\.m\.|p\.m\.)?/gi, (m, h, mi, ap) => sayNum(+h) + (+mi ? (+mi < 10 ? ' oh ' + sayNum(+mi) : ' ' + sayNum(+mi)) : (ap ? '' : " o'clock")) + (ap ? ' ' + (ap[0].toLowerCase() === 'a' ? 'ay em' : 'pee em') : ''))
    .replace(/(\d+)%/g, (m, d) => sayNum(+d) + ' percent')
    .replace(/(\d+)(st|nd|rd|th)\b/g, (m, d) => sayNum(+d))
    .replace(/\d+/g, d => sayNum(+d))
    .replace(/&/g, ' and ').replace(/\bSt\b\.?/g, 'Street').replace(/\bAve\b\.?/g, 'Avenue').replace(/\bMr\b\.?/g, 'Mister').replace(/\bMrs\b\.?/g, 'Missus').replace(/\bDr\b\.?/g, 'Doctor')
    .replace(/[“”"()\[\]*_#]/g, ' ').replace(/\.\.\.|…/g, ', ').replace(/[—–]/g, ', ').replace(/(\w)-(\w)/g, '$1 $2');
}

/* ---------- a sentence into timed sounds ----------
   Returns { segs: [{p, dur (s), stress, small, wordEnd, final}], phrases: [{from, to, kind}] } */
function plan(text, rate) {
  const toks = normalize(text).split(/(\s+|[,.!?;:]+)/), segs = [], phrases = [];
  let from = 0, words = 0;
  const endPhrase = kind => { if (segs.length > from) { phrases.push({ from, to: segs.length, kind }); } from = segs.length; };
  for (const raw of toks) {
    if (!raw || /^\s+$/.test(raw)) continue;
    if (/^[,.!?;:]+$/.test(raw)) {
      const kind = raw.includes('?') ? 'q' : raw.includes('!') ? 'ex' : /[.;:]/.test(raw) ? 'st' : 'cont';
      endPhrase(kind);
      segs.push({ p: '_', dur: kind === 'cont' ? 0.16 : 0.3, pause: kind === 'cont' ? 1 : 2 }); from = segs.length;
      continue;
    }
    const ph = pron(raw); if (!ph.length) continue;
    const small = SMALL.has(raw.toLowerCase().replace(/[^a-z]/g, '')) && ph.every(p => !p.endsWith('1'));
    const wsegs = ph.map(p => ({ p: p.replace('1', ''), stress: p.endsWith('1') ? 1 : 0, small }));
    // reduce light vowels in longer words to the neutral vowel; a t or d between a stressed and a light vowel becomes a quick tap (city, water)
    const nv = wsegs.filter(s => VOWEL(s.p)).length;
    wsegs.forEach((s, k) => {
      if (nv > 1 && !s.stress && ['ah', 'eh', 'ae', 'aa'].includes(s.p) && !(wsegs[k + 1] && wsegs[k + 1].p === 'r')) s.p = 'ax';
      const a = wsegs[k - 1], b = wsegs[k + 1];
      if ((s.p === 't' || s.p === 'd') && a && b && (VOWEL(a.p) || a.p === 'er' || a.p === 'r') && VOWEL(b.p) && !b.stress) s.p = 'dx';
    });
    if (small && wsegs.length) wsegs.forEach(s => { if (s.p === 'ae' || s.p === 'ah') s.p = 'ax'; });
    wsegs[wsegs.length - 1].wordEnd = 1;
    segs.push(...wsegs);
    if (++words > 90) break;
  }
  endPhrase('st');
  while (segs.length && segs[segs.length - 1].p === '_') segs.pop();
  // the last stressed syllable of each phrase and what follows it is drawn out
  for (const ph of phrases) {
    let k = ph.to - 1; while (k > ph.from && !VOWEL(segs[k].p)) k--;
    for (let j = k; j < ph.to; j++) segs[j].final = 1;
  }
  // how long each sound lasts (after Klatt's rules, much simplified)
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k]; if (s.p === '_') continue;
    const T = VX[s.p], next = segs[k + 1], vow = VOWEL(s.p);
    let pc = 1;
    if (vow) {
      if (!s.stress) pc *= s.small ? 0.45 : 0.6;
      if (!s.final) pc *= 0.75; else pc *= 1.35;
      if (next && VX[next.p] && VX[next.p].t === 's' && !VX[next.p].vo) pc *= 0.75;     // short before p, t, k
      else if (next && VX[next.p] && VX[next.p].vo) pc *= 1.1;
    } else {
      if (!s.stress && (!next || !next.stress)) pc *= 0.85;
      const pv = segs[k - 1], nx = next;
      if (pv && VX[pv.p] && !VOWEL(pv.p) && nx && VX[nx.p] && !VOWEL(nx.p)) pc *= 0.75;  // inside a cluster
      if (s.final) pc *= 1.15;
    }
    s.dur = (T.d[1] + (T.d[0] - T.d[1]) * pc) / 1000 / rate;
  }
  return { segs, phrases };
}

/* ---------- the synthesizer ---------- */
// one two-pole resonator (or anti-resonator) per formant
function resCoef(f, bw, sr) {
  const r = Math.exp(-Math.PI * bw / sr), C = -r * r, B = 2 * r * Math.cos(2 * Math.PI * f / sr), A = 1 - B - C;
  return [A, B, C];
}
function peakGain(f, bw, sr) { // the gain a unity-at-DC resonator has at its own frequency, to level the parallel branch
  const [A, B, C] = resCoef(f, bw, sr), w = 2 * Math.PI * f / sr;
  const re = 1 - B * Math.cos(w) - C * Math.cos(2 * w), im = B * Math.sin(w) + C * Math.sin(2 * w);
  return Math.abs(A) / Math.hypot(re, im);
}
const P_N = 17; // F1 F2 F3 B1 B2 B3 AV AH AF FA2..FA6 AB FNZ AN(voicing tilt)
// sounds into frames of targets, then smoothed so one sound flows into the next
function frames(segs, v) {
  // pieces: [seconds, target array, formant smoothing ms]
  const pieces = [];
  const breath = v.breath;
  const vt = (T, f, mul) => [f[0], f[1], f[2], T.b[0] * (mul || 1), T.b[1] * (mul || 1), T.b[2] * (mul || 1)];
  const nextVoiced = k => { for (let j = k + 1; j < segs.length; j++) { const p = segs[j].p; if (p === '_') break; const T = VX[p]; if (T && (T.t === 'v' || T.t === 'd' || T.t === 'g')) return T; if (T && T.t !== 'h') break; } return VX.ax; };
  const prevVoiced = k => { for (let j = k - 1; j >= 0; j--) { const p = segs[j].p; if (p === '_') break; const T = VX[p]; if (T && (T.t === 'v' || T.t === 'd' || T.t === 'g')) return T; } return null; };
  const push = (dur, F, av, ah, af, fr, nz, tf, tilt) => pieces.push([dur, [F[0], F[1], F[2], F[3], F[4], F[5], av, ah, af, ...(fr || [0, 0, 0, 0, 0, 0]), nz || 270, tilt || 0], tf]);
  const NEUT = [500, 1450, 2400, 120, 120, 180];
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k];
    if (s.p === '_') {
      // between sentences the speaker draws a breath in
      if (s.pause === 2 && k < segs.length - 1 && v.inhale) { push(s.dur * 0.35, NEUT, 0, 0, 0, null, 0, 20); push(s.dur * 0.45, [550, 1400, 2400, 300, 300, 400], 0, breath * 2.2 + 0.05, 0, null, 0, 40); push(s.dur * 0.2, NEUT, 0, 0, 0, null, 0, 20); }
      else push(s.dur, NEUT, 0, 0, 0, null, 0, 20);
      continue;
    }
    const T = VX[s.p], d = s.dur, loud = s.stress ? 1 : s.small ? 0.7 : 0.82;
    switch (T.t) {
      case 'v': push(d, vt(T, T.f), loud, breath, 0, null, 0, 22); break;
      case 'd': push(d * 0.5, vt(T, T.f), loud, breath, 0, null, 0, 25); push(d * 0.5, vt(T, T.f2), loud * 0.95, breath, 0, null, 0, 40); break;
      case 'g': push(d, vt(T, T.f), 0.7 * loud, breath * 0.5, 0, null, 0, 32); break;
      case 'n': push(d, vt(T, T.f), 0.62 * loud, 0, 0, null, T.z, 14, 0.5); break;
      case 'x': push(d, vt(T, T.f), 0.45, 0, 0, null, 0, 12); break;
      case 'h': { const N = nextVoiced(k); push(d, vt(N, N.f, 1.6), 0, 0.5, 0, null, 0, 18); break; }
      case 'f': {
        const fr = T.fr.map(a => a * T.fa);
        push(d, vt(T, T.f), T.vo ? 0.3 : 0, 0, 1, fr, 0, 14, T.vo ? 0.7 : 0); break;
      }
      case 'a': {
        push(d * 0.45, vt(T, T.f), T.vo ? 0.1 : 0, 0, 0, null, 0, 10, 1);
        push(d * 0.55, vt(T, T.f), T.vo ? 0.25 : 0, 0, 1, T.fr.map(a => a * T.fa), 0, 10, 0.7); break;
      }
      case 's': {
        const N = segs[k + 1], NT = N && VX[N.p], released = NT && N.p !== '_' && (NT.t === 'v' || NT.t === 'd' || NT.t === 'g' || NT.t === 'h' || NT.t === 'n') || !N;
        const close = d - (released ? 0.012 : 0);
        push(close, vt(T, T.f), T.vo ? 0.12 : 0, 0, 0, null, 0, 12, 1);
        if (released) push(0.012, vt(T, T.f), T.vo ? 0.35 : 0, 0, N ? 1 : 0.5, T.bu.map(a => a * T.ba), 0, 8, 0.4);
        // voiceless stops before a vowel puff out air before the voice starts
        if (!T.vo && NT && (NT.t === 'v' || NT.t === 'd' || NT.t === 'g')) { const VN = NT.t === 'g' ? NT : NT; push(N.stress ? 0.05 / v.rate : 0.025 / v.rate, vt(VN, VN.f, 1.5), 0, 0.45, 0, null, 0, 14); }
        break;
      }
    }
  }
  // sample the pieces every frame
  let total = 0; for (const p of pieces) total += p[0];
  const nf = Math.ceil(total * VOX_SR / VOX_FR) + 8, out = new Float32Array(nf * P_N), tau = new Float32Array(nf), start = [];
  let t = 0, pi = 0, acc = 0;
  for (const p of pieces) { start.push(acc); acc += p[0]; }
  for (let f = 0; f < nf; f++) {
    t = f * VOX_FR / VOX_SR;
    while (pi < pieces.length - 1 && t >= start[pi] + pieces[pi][0]) pi++;
    const P = pieces[pi];
    for (let q = 0; q < P_N; q++) out[f * P_N + q] = P[1][q];
    if (t > total) { out[f * P_N + 6] = 0; out[f * P_N + 7] = 0; out[f * P_N + 8] = 0; }
    tau[f] = P[2];
  }
  // smooth forwards and backwards, so transitions start before a boundary and finish after it, like a real tongue
  const smooth = (q, ms) => {
    for (const dir of [1, -1]) {
      let y = out[(dir > 0 ? 0 : nf - 1) * P_N + q];
      for (let i = 0; i < nf; i++) {
        const f = dir > 0 ? i : nf - 1 - i, m = ms || tau[f], a = Math.exp(-5 / m);
        y = a * y + (1 - a) * out[f * P_N + q]; out[f * P_N + q] = y;
      }
    }
  };
  for (let q = 0; q < 6; q++) smooth(q, 0);
  smooth(6, 4); smooth(7, 4); smooth(8, 2.5); for (let q = 9; q < 15; q++) smooth(q, 3); smooth(15, 10); smooth(16, 8);
  return { p: out, nf, total };
}

// the pitch of the voice frame by frame: drifting down through each phrase, raised on stressed syllables, and the end of the phrase
// falling (a statement), rising (a yes-or-no question) or lifting a little (more to come)
function melody(segs, phrases, v, nf) {
  const st = new Float32Array(nf); // semitones from the speaker's own pitch
  const segT = []; let acc = 0; for (const s of segs) { segT.push(acc); acc += s.dur; }
  const fr = t => Math.min(nf - 1, Math.max(0, Math.round(t * VOX_SR / VOX_FR)));
  for (const ph of phrases) {
    const t0 = segT[ph.from], t1 = segT[ph.to - 1] + segs[ph.to - 1].dur, len = Math.max(0.1, t1 - t0);
    const words = segs.slice(ph.from, ph.to);
    const wh = /^(w|h)/.test(words.map(s => s.p).join(' ')) && words[0] && ['w', 'h'].includes(words[0].p);
    const top = (ph.kind === 'ex' ? 3.5 : 2) * v.swing, bottom = -2.2 * v.swing;
    for (let f = fr(t0); f <= fr(t1); f++) { const u = (f * VOX_FR / VOX_SR - t0) / len; st[f] = top + (bottom - top) * u + (ph.kind === 'ex' ? 1.5 : 0); }
    // accents on stressed syllables of the words that carry meaning; the first one highest
    let first = true;
    for (let k = ph.from; k < ph.to; k++) {
      const s = segs[k]; if (!s.stress || s.small || !VOWEL(s.p)) continue;
      const c = segT[k] + s.dur * 0.45, amp = (first ? 3.2 : 2.0) * v.swing * (ph.kind === 'ex' ? 1.5 : 1) * (0.8 + vrand() * 0.4); first = false;
      for (let f = fr(c - 0.2); f <= fr(c + 0.2); f++) { const x = (f * VOX_FR / VOX_SR - c) / 0.09; st[f] += amp * Math.exp(-x * x); }
    }
    // the end of the phrase
    const endLen = 0.28, e0 = t1 - endLen;
    for (let f = fr(e0); f <= fr(t1); f++) {
      const u = (f * VOX_FR / VOX_SR - e0) / endLen;
      if (ph.kind === 'q' && !wh) st[f] += 6 * u * u * v.swing;
      else if (ph.kind === 'cont') st[f] += 2.2 * u * v.swing;
      else st[f] -= 3.5 * u * v.swing;
    }
  }
  // outside phrases hold the last pitch; then smooth, as the larynx cannot jump
  const inside = new Uint8Array(nf);
  for (const ph of phrases) for (let f = fr(segT[ph.from]); f <= fr(segT[ph.to - 1] + segs[ph.to - 1].dur); f++) inside[f] = 1;
  let last = 0; for (let f = 0; f < nf; f++) { if (inside[f]) last = st[f]; else st[f] = last; }
  for (const dir of [1, -1]) { let y = st[dir > 0 ? 0 : nf - 1]; for (let i = 0; i < nf; i++) { const f = dir > 0 ? i : nf - 1 - i; y = 0.7 * y + 0.3 * st[f]; st[f] = y; } }
  return st;
}

let _seed = 1;
const vrand = () => { _seed = (_seed * 1103515245 + 12345) & 0x7fffffff; return _seed / 0x7fffffff; };

// sound from frames: the glottal pulse through the vocal tract, plus breath and hiss
function render(fr, st, v, opt) {
  const { p, nf } = fr, n = nf * VOX_FR, out = new Float32Array(n), sr = VOX_SR, fs = v.fs;
  const F4 = 3400 * fs, F5 = 3900 * fs;
  // filter state: cascade R1..R5, nasal pole and zero, parallel R2..R6
  const cz = new Float64Array(20), pz = new Float64Array(12);
  let pos = 0, T0 = sr / v.f0, te = T0 * v.oq, amp = 1, lastG = 0, tilt = 0, hp = 0, hpx = 0, nzl = 0, t = 0, creak = 0;
  const flutter = s => v.flutter * (0.5 * Math.sin(2 * Math.PI * 12.7 * s) + Math.sin(2 * Math.PI * 7.1 * s) + Math.sin(2 * Math.PI * 4.7 * s)) / 2.5;
  let cc = null;
  const parF = [0, 0, 0, 0, 0]; // parallel resonator coefficient sets
  for (let f = 0; f < nf; f++) {
    const o = f * P_N, F1 = p[o] * v.fs1, F2 = p[o + 1] * fs, F3 = p[o + 2] * fs, B1 = p[o + 3], B2 = p[o + 4], B3 = p[o + 5];
    const AV = p[o + 6], AH = p[o + 7], AF = p[o + 8], FNZ = p[o + 15], TL = p[o + 16];
    const c1 = resCoef(F1, B1, sr), c2 = resCoef(F2, B2, sr), c3 = resCoef(F3, B3, sr), c4 = resCoef(F4, 250, sr), c5 = resCoef(F5, 300, sr);
    const nzF = Math.max(200, FNZ) * fs, cnp = resCoef(270 * fs, 100, sr), cnz = resCoef(nzF + v.nasal, 100, sr);
    const zA = 1 / cnz[0], zB = -cnz[1] / cnz[0], zC = -cnz[2] / cnz[0];
    // parallel branch for hiss: resonators at F2, F3, F4, and the high s region, each levelled to its peak
    const pf = [F2, F3, 2500 * fs + 900, 4300 * Math.sqrt(fs), 6500 * Math.min(fs, 1.08)], pb = [200, 250, 320, 450, 800];
    const pa = [p[o + 9], p[o + 10], p[o + 11], p[o + 12], p[o + 13]];
    for (let q = 0; q < 5; q++) { const c = resCoef(pf[q], pb[q], sr); c.push(1 / peakGain(pf[q], pb[q], sr)); parF[q] = c; }
    const AB = p[o + 14];
    const semis = st[f] || 0, tiltA = clamp(v.tilt + TL * 0.45, 0, 0.92);
    for (let i = 0; i < VOX_FR; i++, t++) {
      // a new glottal period: pitch with jitter and flutter, loudness with shimmer; a low creak at the ends of phrases for some voices
      if (pos >= T0) {
        pos -= T0;
        creak = v.creak && semis < -3 && AV > 0.2 ? Math.min(1, (-semis - 3) / 2.5) * v.creak : 0;
        const f0 = v.f0 * Math.pow(2, semis / 12) * (1 + flutter(t / sr)) * (1 + (vrand() - 0.5) * v.jitter * (1 + creak * 3)) * (1 - creak * 0.18);
        T0 = sr / Math.max(50, f0); te = T0 * (v.oq - creak * 0.1); amp = (1 + (vrand() - 0.5) * v.shimmer * (1 + creak * 2)) * Math.sqrt(v.f0 / Math.max(50, f0));
      }
      // glottal flow derivative (KLGLOTT88): rising while the folds open, the sharp kick when they snap shut
      let g = 0;
      if (pos < te) { const x = pos / te; g = (2 * x - 3 * x * x) * amp; }
      pos++;
      tilt = tiltA * tilt + (1 - tiltA) * g; g = tilt;
      // noise: breath through the open folds (louder while open), hiss at the teeth
      const w1 = vrand() * 2 - 1, w2 = vrand() * 2 - 1;
      nzl = 0.5 * nzl + 0.5 * w1;
      const open = pos < te ? 1 : 0.35;
      let x = g * AV * 3 + nzl * AH * open * 0.9;
      // nasal zero, nasal pole
      const nzIn = x; x = zA * x + zB * cz[16] + zC * cz[17]; cz[17] = cz[16]; cz[16] = nzIn;
      { const y = cnp[0] * x + cnp[1] * cz[18] + cnp[2] * cz[19]; cz[19] = cz[18]; cz[18] = y; x = y; }
      // the vocal tract, top formant first
      let y;
      y = c5[0] * x + c5[1] * cz[8] + c5[2] * cz[9]; cz[9] = cz[8]; cz[8] = y;
      y = c4[0] * y + c4[1] * cz[6] + c4[2] * cz[7]; cz[7] = cz[6]; cz[6] = y;
      y = c3[0] * y + c3[1] * cz[4] + c3[2] * cz[5]; cz[5] = cz[4]; cz[4] = y;
      y = c2[0] * y + c2[1] * cz[2] + c2[2] * cz[3]; cz[3] = cz[2]; cz[2] = y;
      y = c1[0] * y + c1[1] * cz[0] + c1[2] * cz[1]; cz[1] = cz[0]; cz[0] = y; x = y;
      // hiss through the parallel resonators, alternating sign so neighbours do not cancel
      let par = 0;
      if (AF > 0.001) {
        hpx = w2 - hp; hp = w2; // first difference: hiss has little low end
        const fn = hpx * AF;
        for (let q = 0; q < 5; q++) {
          if (pa[q] < 0.001) { pz[q * 2] *= 0.5; pz[q * 2 + 1] *= 0.5; continue; }
          const c = parF[q], y = c[0] * fn + c[1] * pz[q * 2] + c[2] * pz[q * 2 + 1]; pz[q * 2 + 1] = pz[q * 2]; pz[q * 2] = y;
          par += (q & 1 ? -1 : 1) * y * c[3] * pa[q] * 0.5;
        }
        par += fn * AB * 0.5;
      }
      out[t] = (x - 0.97 * lastG) * 4 + par; lastG = x; // radiation from the lips lifts the highs
    }
  }
  // remove any slow drift, then fade the very ends
  let prevX = 0, prevY = 0;
  for (let i = 0; i < n; i++) { const y = out[i] - prevX + 0.995 * prevY; prevX = out[i]; prevY = y; out[i] = y; }
  for (let i = 0; i < 64 && i < n; i++) { out[i] *= i / 64; out[n - 1 - i] *= i / 64; }
  return out;
}
function level(out, gain) {
  let peak = 1e-6; for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  let sum = 0, cnt = 0; for (let i = 0; i < out.length; i += 4) { sum += out[i] * out[i]; cnt++; }
  const rms = Math.sqrt(sum / Math.max(1, cnt)) + 1e-6, k = Math.min(0.9 / peak, 0.17 / rms) * gain;
  for (let i = 0; i < out.length; i++) { const y = out[i] * k; out[i] = y > 0.95 ? 0.95 + (y - 0.95) * 0.1 : y < -0.95 ? -0.95 + (y + 0.95) * 0.1 : y; }
  return out;
}

// whole sentences: sound plus the timeline of which sound is said when (for the mouth)
function speakText(text, v) {
  _seed = (v.seed * 7919 + text.length * 31 + 1) & 0x7fffffff || 1;
  const { segs, phrases } = plan(text, v.rate);
  if (!segs.length) return null;
  const fr = frames(segs, v), st = melody(segs, phrases, v, fr.nf);
  const pcm = level(render(fr, st, v), 1);
  const track = []; let acc = 0; for (const s of segs) { track.push([acc, acc + s.dur, s.p]); acc += s.dur; }
  return { pcm, dur: pcm.length / VOX_SR, track };
}
// sounds without words: a grunt, an oof, a yelp, a scream, a laugh. [vowel, seconds, semitones start, semitones end, loudness, breath]
const REACT = {
  grunt: [['h', 0.04, 0, 0, 0, 0.4], ['ah', 0.16, -1, -5, 1, 0.15]],
  oof: [['uh', 0.07, 1, 0, 0.9, 0.2], ['h', 0.12, 0, 0, 0, 0.5]],
  yelp: [['ae', 0.1, 8, 12, 1, 0.1], ['aa', 0.26, 11, 3, 0.85, 0.15]],
  scream: [['ae', 0.2, 13, 17, 1, 0.12], ['aa', 0.55, 17, 13, 0.95, 0.15]],
  laugh: [['h', 0.07, 0, 0, 0, 0.5], ['aa', 0.09, 4, 3, 0.8, 0.2], ['h', 0.08, 0, 0, 0, 0.5], ['aa', 0.09, 3, 2, 0.7, 0.2], ['h', 0.08, 0, 0, 0, 0.45], ['aa', 0.12, 2, 0, 0.6, 0.25]],
  huh: [['h', 0.06, 0, 0, 0, 0.4], ['ah', 0.18, -1, 4, 0.8, 0.15]]
};
function speakSound(kind, v) {
  _seed = (v.seed * 31 + kind.length) & 0x7fffffff || 1;
  const R = REACT[kind] || REACT.grunt;
  const segs = R.map(r => ({ p: r[0], dur: r[1], stress: 1 }));
  const fr = frames(segs, Object.assign({}, v, { inhale: 0 }));
  // pitch and breath straight from the recipe
  const st = new Float32Array(fr.nf); let acc = 0;
  for (const r of R) {
    const a = Math.round(acc * VOX_SR / VOX_FR), b = Math.round((acc + r[1]) * VOX_SR / VOX_FR);
    for (let f = a; f < Math.min(b, fr.nf); f++) { const u = (f - a) / Math.max(1, b - a); st[f] = r[2] + (r[3] - r[2]) * u; fr.p[f * P_N + 7] = r[5]; if (r[0] !== 'h') fr.p[f * P_N + 6] *= r[4]; }
    acc += r[1];
  }
  const vv = Object.assign({}, v, { vib: 0, jitter: v.jitter * 2, oq: kind === 'scream' || kind === 'yelp' ? 0.42 : v.oq });
  const pcm = level(render(fr, st, vv), kind === 'grunt' || kind === 'oof' ? 0.8 : 1);
  const track = []; acc = 0; for (const r of R) { track.push([acc, acc + r[1], r[0]]); acc += r[1]; }
  return { pcm, dur: pcm.length / VOX_SR, track };
}

/* ---------- the mouth: what each sound looks like ----------
   [jaw open 0..1, lips wide (+) or rounded (-), lips pressed, lower lip to teeth, tongue tip up, tongue between teeth] */
const VISEME = {
  _: [0.04, 0, 0.6, 0, 0, 0],
  iy: [0.22, 0.9, 0, 0, 0.25, 0], ih: [0.32, 0.6, 0, 0, 0.15, 0], eh: [0.48, 0.5, 0, 0, 0.1, 0], ae: [0.7, 0.55, 0, 0, 0, 0], aa: [0.9, 0.1, 0, 0, 0, 0],
  ao: [0.7, -0.5, 0, 0, 0, 0], uh: [0.35, -0.4, 0, 0, 0, 0], uw: [0.18, -1, 0, 0, 0, 0], ah: [0.6, 0.1, 0, 0, 0, 0], er: [0.32, -0.5, 0, 0, 0.45, 0], ax: [0.4, 0, 0, 0, 0, 0],
  ey: [0.45, 0.6, 0, 0, 0.1, 0], ay: [0.8, 0.3, 0, 0, 0, 0], aw: [0.8, -0.2, 0, 0, 0, 0], oy: [0.6, -0.6, 0, 0, 0, 0], ow: [0.5, -0.8, 0, 0, 0, 0],
  w: [0.14, -1, 0, 0, 0, 0], y: [0.2, 0.8, 0, 0, 0.3, 0], r: [0.28, -0.6, 0, 0, 0.5, 0], l: [0.35, 0.2, 0, 0, 1, 0],
  m: [0.06, 0, 1, 0, 0, 0], b: [0.06, 0, 1, 0, 0, 0], p: [0.06, 0, 1, 0, 0, 0],
  n: [0.22, 0.3, 0, 0, 1, 0], d: [0.22, 0.3, 0, 0, 1, 0], t: [0.2, 0.3, 0, 0, 1, 0], dx: [0.3, 0.2, 0, 0, 0.9, 0],
  ng: [0.35, 0.2, 0, 0, 0, 0], k: [0.32, 0.2, 0, 0, 0, 0], g: [0.32, 0.2, 0, 0, 0, 0],
  f: [0.14, 0.2, 0, 1, 0, 0], v: [0.14, 0.2, 0, 1, 0, 0], th: [0.2, 0.3, 0, 0, 0.3, 1], dh: [0.2, 0.3, 0, 0, 0.3, 1],
  s: [0.1, 0.6, 0, 0, 0.5, 0], z: [0.1, 0.6, 0, 0, 0.5, 0], sh: [0.15, -0.7, 0, 0, 0.4, 0], zh: [0.15, -0.7, 0, 0, 0.4, 0], ch: [0.15, -0.7, 0, 0, 0.6, 0], jh: [0.15, -0.7, 0, 0, 0.6, 0],
  h: null
};
function visemeAt(track, t) {
  if (!track || !track.length || t < 0 || t > track[track.length - 1][1] + 0.05) return VISEME._;
  let k = 0; while (k < track.length - 1 && t >= track[k][1]) k++;
  let p = track[k][2];
  if (!VISEME[p]) { for (let j = k + 1; j < track.length; j++) if (VISEME[track[j][2]]) { p = track[j][2]; break; } } // h takes the shape of what follows
  return VISEME[p] || VISEME.ax;
}

// a voice from a body and a seed: pitch, throat length, pace, breathiness, melody, roughness
function makeVoice(look, seed) {
  let h = 2166136261; for (const c of String(seed)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  const R = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; };
  const fem = look && look.body === 1, ht = look ? look.height : 1, bd = look ? look.build : 1;
  const f0 = (fem ? 188 + R() * 42 : 98 + R() * 30) * (1.08 - (ht - 1) * 0.9) * (1.05 - (bd - 1) * 0.25);
  const fs = (fem ? 1.16 : 1.0) * (1.04 - (ht - 1) * 0.5) * (0.97 + R() * 0.06);
  return {
    seed: (h >>> 0) % 100000, f0, fs, fs1: 1 + (fs - 1) * 0.8, rate: 1.05 + R() * 0.25, breath: (fem ? 0.07 : 0.04) + R() * 0.08,
    oq: (fem ? 0.6 : 0.5) + R() * 0.1, tilt: (fem ? 0.12 : 0.04) + R() * 0.12, jitter: 0.008 + R() * 0.012, shimmer: 0.05 + R() * 0.06,
    flutter: 0.012 + R() * 0.012, swing: 0.75 + R() * 0.6, creak: !fem && R() < 0.6 ? 0.4 + R() * 0.5 : R() < 0.3 ? 0.4 : 0,
    nasal: (R() - 0.5) * 60, inhale: 1
  };
}

return { VOX_SR, speakText, speakSound, plan, pron, normalize, visemeAt, makeVoice, VISEME };
}
const VOX = VOX_LIB();

/* ---------- voices and playback (on Sunder's sound context) ---------- */
const FEM_NAMES = new Set(['Ava', 'Carla', 'Elena', 'Grace', 'Imani', 'Kim', 'Maya', 'Olivia', 'Priya', 'Rosa', 'Tara', 'Vera', 'Xena', 'Zoe', 'Nora', 'June', 'Ines', 'Lena', 'Ruth', 'Mia', 'Sara', 'Lucy', 'Anna', 'Ella', 'Iris', 'Hana', 'Amara', 'Bea', 'Cleo', 'Dana', 'Eve', 'Fay', 'Gia', 'Ivy', 'Jade', 'Kara', 'Lila', 'Nia', 'Pia', 'Rae', 'Sofia', 'Tess', 'Uma', 'Wren', 'Yara']);
for (const n of ['Mei', 'Ruby']) FEM_NAMES.add(n);
const MALE_NAMES = new Set(['Ben', 'Dev', 'Frank', 'Hiro', 'Jake', 'Luis', 'Nate', 'Quinn', 'Sam', 'Umar', 'Wes', 'Yusuf', 'Marco', 'Theo', 'Leo', 'Omar', 'Ray', 'Dante', 'Felix']);
const nameHash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function voiceOf(e) {
  const c = e.c; if (c.vox) return c.vox;
  const name = (e.look && e.look.name) || 'someone', first = name.split(' ')[0], h = nameHash(name + e.id), app = (e.look && e.look.app) || {};
  const fem = FEM_NAMES.has(first) || (!MALE_NAMES.has(first) && !app.beard && (app.hairStyle === 1 ? h % 3 !== 0 : h % 4 === 0));
  return (c.vox = VOX.makeVoice({ body: fem ? 1 : 0, height: 0.97 + (h % 7) / 100, build: 0.95 + ((h >>> 3) % 10) / 100 }, name + ':' + e.id));
}
const Voice = {
  on: true, active: 0, worker: null, jobs: new Map(), jobId: 0,
  gen(req) {
    if (this.worker === null) {
      try {
        const src = `const VOX=(${VOX_LIB.toString()})();onmessage=e=>{const d=e.data;let r=null;try{r=d.kind?VOX.speakSound(d.kind,d.v):VOX.speakText(d.text,d.v);}catch(err){}` +
          `if(!r){postMessage({id:d.id});return;}postMessage({id:d.id,pcm:r.pcm,dur:r.dur,track:r.track},[r.pcm.buffer]);};`;
        this.worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
        this.worker.onmessage = e => { const j = this.jobs.get(e.data.id); if (j) { this.jobs.delete(e.data.id); j.res(e.data.pcm ? e.data : null); } };
        this.worker.onerror = () => { this.worker = false; for (const [, j] of this.jobs) j.res(this.direct(j.req)); this.jobs.clear(); };
      } catch (e) { this.worker = false; }
    }
    if (this.worker) return new Promise(res => { const id = ++this.jobId; this.jobs.set(id, { res, req }); this.worker.postMessage(Object.assign({ id }, req)); });
    return Promise.resolve(this.direct(req));
  },
  direct(req) { try { return req.kind ? VOX.speakSound(req.kind, req.v) : VOX.speakText(req.text, req.v); } catch (e) { return null; } },
  // play a line from where the person stands, starting no earlier than opt.at (audio clock time, or a function giving it)
  async utter(e, req, opt = {}) {
    if (!this.on || !e || !e.c) return null;
    if (!SFX.ctx) SFX.init(); const ctx = SFX.ctx; if (!ctx || SFX.muted) return null;
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch (err) { } }
    if (ctx.state !== 'running') return null;
    const c = e.c, pos = c.joints && c.joints.face ? c.joints.face : c.pos;
    const near = SFX.vol(pos, opt.range || 35); if (!opt.force && (near < 0.02 || this.active > 8)) return null;
    this.active++;
    const r = await this.gen(Object.assign({ v: voiceOf(e) }, req));
    if (!r || !r.pcm || !r.pcm.length) { this.active--; return null; }
    const buf = ctx.createBuffer(1, r.pcm.length, VOX.VOX_SR); buf.getChannelData(0).set(r.pcm);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const g = ctx.createGain(); g.gain.value = (opt.vol == null ? 1 : opt.vol) * Math.max(opt.force ? 0.65 : 0, Math.min(1, near * 1.15)) * 1.3;
    let tail = g; if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = SFX.panOf(pos) * 0.7; g.connect(p); tail = p; }
    src.connect(g); tail.connect(SFX.master);
    const want = typeof opt.at === 'function' ? opt.at() : opt.at || 0, at = Math.max(ctx.currentTime + 0.02, want);
    src.start(at);
    src.onended = () => { this.active--; try { tail.disconnect(); } catch (err) { } if (c.talking && c.talking.src === src) c.talking = null; };
    c.talking = { start: at, end: at + r.dur, track: r.track, src };
    return { start: at, end: at + r.dur, dur: r.dur };
  },
  speak(e, text, opt) { return this.utter(e, { text: String(text).slice(0, 600) }, opt); },
  react(e, kind, opt) { return this.utter(e, { kind }, opt); },
  stop(e) { const t = e && e.c && e.c.talking; if (t) { try { t.src.stop(); } catch (err) { } e.c.talking = null; } }
};

/* ---------- a talking face on a Sunder head ----------
   Lips, teeth, a tongue and eyelids over the face, following the voice's own timeline of sounds: the jaw opens for vowels,
   lips press for m, b, p, round for oo and w, the lower lip tucks under the teeth for f and v, the tongue tip lifts for
   t, d, n, l and slips between the teeth for th. Only the people in a conversation with you get one. */
const FACE_BOX = (() => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, -0.5, 0); return g; })();
function mixHex(a, b, k) { const ch = (c, s) => (c >> s) & 255, m = s => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * k); return (m(16) << 16) | (m(8) << 8) | m(0); }
const Face = {
  on(e) {
    const c = e.c; if (c.faceRig || !c.segs || !c.segs.head) return;
    const skin = (e.look && e.look.app && e.look.app.skin) || (c.app && c.app.skin) || 0xd8a888;
    const lip = mixHex(skin, 0xb4505a, 0.4), part = col => { const m = new THREE.Mesh(FACE_BOX, new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 })); G.add(m); return m; };
    // in the head's own space: the mouth line just under the nose, scaled to this head (the rig was drawn at 1.28 times this size)
    const G = c.faceRig = new THREE.Group(); G.position.set(0, 0.121, 0); G.scale.setScalar(0.78);
    c.faceParts = { hole: part(0x2b1214), teethU: part(0xf1efe6), teethL: part(0xe6e2d6), tongue: part(0xc0595f), lipU: part(lip), lipL: part(lip), lidL: part(skin), lidR: part(skin) };
    c.segs.head.add(G);
    c.faceSt = { jaw: 0, wide: 0, close: 0.6, bite: 0, tip: 0, out: 0, blink: 0, nextBlink: 1 + Math.random() * 3 };
    this.list.add(e);
  },
  off(e) { const c = e && e.c; if (!c || !c.faceRig) return; if (c.faceRig.parent) c.faceRig.parent.remove(c.faceRig); for (const m of Object.values(c.faceParts)) m.material.dispose(); c.faceRig = null; this.list.delete(e); },
  list: new Set(),
  tick(dt) {
    for (const e of this.list) {
      const c = e.c; if (!c.faceRig) { this.list.delete(e); continue; }
      if (c.segs.head && c.faceRig.parent !== c.segs.head) c.segs.head.add(c.faceRig);   // the head was rebuilt (a hat, say)
      const P = c.faceParts, F = c.faceSt, tk = c.talking, now = SFX.ctx ? SFX.ctx.currentTime : 0;
      // a little ahead of the sound, as real mouths move before the sound comes out
      const want = tk ? VOX.visemeAt(tk.track, now - tk.start + 0.045) : VOX.VISEME._;
      const r = Math.min(1, dt * 28);
      F.jaw += (want[0] - F.jaw) * r; F.wide += (want[1] - F.wide) * r; F.close += (want[2] - F.close) * Math.min(1, dt * 40);
      F.bite += (want[3] - F.bite) * r; F.tip += (want[4] - F.tip) * r; F.out += (want[5] - F.out) * r;
      if ((F.nextBlink -= dt) <= 0) { F.blink = 1; F.nextBlink = 2 + Math.random() * 4; }
      F.blink = Math.max(0, F.blink - dt * 7);
      const open = Math.max(0, F.jaw * 0.028 - F.close * 0.006), w = 0.066 * (1 + 0.16 * Math.max(0, F.wide) + 0.33 * Math.min(0, F.wide));
      const pout = Math.max(0, -F.wide) * 0.009, zf = 0.1245;
      P.hole.position.set(0, -open - 0.002, zf + 0.001); P.hole.scale.set(w * 0.86, open + 0.004, 0.012);
      const lipLy = (-0.006 - open) + ((-0.001) - (-0.006 - open)) * F.bite;
      P.lipU.position.set(0, 0.0, zf + 0.004 + pout); P.lipU.scale.set(w, 0.011 + F.close * 0.002, 0.014);
      P.lipL.position.set(0, lipLy - 0.012, zf + 0.003 + pout - F.bite * 0.004); P.lipL.scale.set(w * 0.94, 0.012 + F.close * 0.002, 0.014);
      P.teethU.position.set(0, -0.0065, zf + 0.0075); P.teethU.scale.set(w * 0.66, 0.0075, 0.004);
      P.teethL.position.set(0, -open - 0.0005, zf + 0.0072); P.teethL.scale.set(w * 0.6, 0.006, 0.004);
      const floor = -open + 0.001, roof = -0.008, ty = floor + (roof - 0.007 - floor) * F.tip;
      P.tongue.position.set(0, ty + (-0.009 - ty) * F.out, zf + 0.0068 + F.out * 0.007); P.tongue.scale.set(w * 0.5, 0.008, 0.006);
      P.tongue.visible = open > 0.004 || F.out > 0.3;
      // eyelids drop over the eyes for a blink (the eyes sit at x ±0.051, y 0.09, their fronts at z 0.144 in this space)
      const b = Math.sin(Math.PI * F.blink);
      for (const [m, x] of [[P.lidL, -0.051], [P.lidR, 0.051]]) { m.visible = b > 0.05; m.position.set(x, 0.09 + 0.027, 0.146); m.scale.set(0.058, 0.054 * b + 0.001, 0.008); }
    }
  }
};

/* ---------- words over heads ---------- */
const Bubbles = {
  list: [], _v: null,
  add(e, text) {
    if (!e || !text) return;
    const old = this.list.find(b => b.e === e); if (old) { old.el.remove(); this.list.splice(this.list.indexOf(old), 1); }
    const el = document.createElement('div'); el.className = 'sayBubble'; el.textContent = text.length > 140 ? text.slice(0, 137) + '…' : text;
    $('cityHud').appendChild(el); this.list.push({ e, el, until: performance.now() + 2500 + text.length * 55 });
  },
  tick() {
    const now = performance.now(), V = this._v || (this._v = new THREE.Vector3());
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i], c = b.e.c;
      if (now > b.until || !c || c.gone) { b.el.remove(); this.list.splice(i, 1); continue; }
      const H = c.joints && c.joints.headTop ? c.joints.headTop : c.pos;
      V.set(H.x, H.y + 0.35, H.z);
      let ok = true; try { V.project(camera); } catch (err) { ok = false; }
      const far = Math.hypot(H.x - camera.position.x, H.z - camera.position.z) > 30;
      if (!ok || V.z > 1 || far || (b.e.id === Net.myId && (G.camFP || 0) > 0.5)) { b.el.style.display = 'none'; continue; }
      b.el.style.display = ''; b.el.style.left = ((V.x + 1) / 2 * innerWidth) + 'px'; b.el.style.top = ((1 - V.y) / 2 * innerHeight) + 'px';
      b.el.style.opacity = Math.min(1, (b.until - now) / 500);
    }
  }
};

/* ---------- taking turns ----------
   Everything said in my conversation goes through one queue, so nobody talks over anyone: a reply waits until my line has
   been spoken, and its text appears as it starts to be said. */
const Convo = {
  floor: 0, chain: Promise.resolve(),
  line(e, text, show, gap) {
    this.chain = this.chain.then(async () => {
      let r = null;
      if (e && Voice.on) r = await Voice.speak(e, text, { force: true, at: () => this.floor + (gap || 0.35) }).catch(() => null);
      if (!r) { show(); if (e) Bubbles.add(e, text); return; }
      this.floor = r.end;
      setTimeout(() => { show(); if (e) Bubbles.add(e, text); }, Math.max(0, (r.start - SFX.ctx.currentTime) * 1000));
    });
  },
  reset() { this.floor = 0; }
};

/* ---------- talking to a citizen ---------- */
const Talk = {
  // the citizen in front of you, close enough to talk to
  target(c) {
    let best = null, bd = 3.0; const f = Math.sin(c.yaw), g = Math.cos(c.yaw);
    for (const e of Net.chars.values()) {
      if (!e.look || !e.look.cz || e.id === Net.myId) continue; const o = e.c; if (!o.alive || o.state !== 'active' || o.panic || o.cower) continue;
      const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z, d = Math.hypot(dx, dz); if (d > bd) continue;
      if (d > 0.8 && (dx * f + dz * g) / d < -0.2 && (G.camU || 0) < 0.5) continue;   // behind you doesn't count (unless you're looking round from the shoulder)
      bd = d; best = e;
    }
    return best ? { id: best.id, name: best.look.name || 'them', e: best } : null;
  },
  start(t) { send({ t: 'talk', op: 'open', id: t.id }); }
};
const TalkUI = {
  open: false, id: 0, log: null, typedAt: 0,
  partner() { return Net.chars.get(this.id); },
  start(m) {
    this.open = true; this.id = m.id; Convo.reset();
    const them = this.partner(), mine = Net.chars.get(Net.myId); if (them) Face.on(them); if (mine) Face.on(mine);
    $('talkName').textContent = m.name; $('talkJob').textContent = m.job + (m.place && !/^(retired|a student|between jobs)$/.test(m.job) ? ' at ' + m.place : '');
    $('talkNote').textContent = m.ai ? '' : 'Simple replies. For real conversations, set up a model in the launcher (Conversation settings).';
    const L = $('talkLog'); L.innerHTML = '';
    for (const h of m.history || []) this.add(h.content, h.role === 'user', true);
    this.log = Phone.talks.find(t => t.id === m.id) || { id: m.id, name: m.name, job: m.job, place: m.place, lines: [] };
    if (!Phone.talks.includes(this.log)) Phone.talks.push(this.log);
    Convo.line(them, m.line, () => this.add(m.line, false), 0.1);
    $('talk').classList.remove('hide'); CityUI.grab(); setTimeout(() => $('talkIn').focus(), 30);
  },
  add(text, me, old) {
    const d = document.createElement('div'); d.className = 'm ' + (me ? 'me' : 'them') + (old ? ' old' : ''); d.textContent = text;
    const L = $('talkLog'); const t = L.querySelector('.typing'); if (t) t.remove(); L.appendChild(d); L.scrollTop = L.scrollHeight;
    if (!old && this.log) { this.log.lines.push({ text, me }); if (this.log.lines.length > 40) this.log.lines.shift(); }
  },
  typing() { const d = document.createElement('div'); d.className = 'typing'; d.textContent = `${$('talkName').textContent.split(' ')[0]} is thinking…`; $('talkLog').appendChild(d); $('talkLog').scrollTop = 1e9; },
  line(m) { const them = this.partner(); Convo.line(them, m.text, () => this.add(m.text, false), 0.35); },
  send() {
    const v = $('talkIn').value.trim(); if (!v) return;
    $('talkIn').value = ''; this.add(v, true); send({ t: 'talk', op: 'say', text: v });
    // I say it out loud too; their answer waits for me to finish
    Convo.line(Net.chars.get(Net.myId), v, () => this.typing(), 0.15);
  },
  bye() { send({ t: 'talk', op: 'bye' }); },
  end(text) {
    if (!this.open) return;
    const them = this.partner(); if (them) setTimeout(() => { if (TalkUI.partner() !== them) Face.off(them); }, 4000); Face.off(Net.chars.get(Net.myId));
    this.open = false; this.id = 0;
    $('talk').classList.add('hide'); $('talkIn').blur(); CityUI.release();
    if (text) feed(text, 'info');
  },
  init() {
    $('talkIn').addEventListener('keydown', e => {
      // while I am typing, they wait for me
      if (performance.now() - this.typedAt > 4000) { this.typedAt = performance.now(); send({ t: 'talk', op: 'typing' }); }
      if (e.key === 'Enter') this.send();
      else if (e.key === 'Escape') this.bye();
      e.stopPropagation();
    });
    $('talkBye').onclick = () => this.bye();
  }
};
{ const go = () => { if ($('talkIn')) TalkUI.init(); }; if (document.readyState === 'loading') addEventListener('DOMContentLoaded', go); else go(); }
