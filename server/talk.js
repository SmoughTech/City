// City — talking to citizens (on the Sunder server). Walk up, press E, and type: the citizen stops, turns to you and answers as themselves.
// Answers come from a language model when one is set up (Claude through Anthropic's API, or any OpenAI-compatible
// server such as Ollama or LM Studio running on your own computer); otherwise from a small set of built-in replies.
// Each citizen remembers the last few things said between them and each player, and whether that player hit them.
const CITY = require('../shared/city.js');

const TRAITS = ['friendly', 'grumpy', 'shy', 'chatty', 'sarcastic', 'cheerful', 'tired', 'nosy', 'polite', 'anxious', 'dry-humoured', 'warm', 'impatient', 'laid-back', 'gossipy', 'earnest'];
const LIKES = ['basketball', 'cooking', 'old films', 'their dog', 'jazz', 'gardening', 'video games', 'running', 'baking', 'fishing', 'comic books', 'the local football team', 'photography', 'thrift shopping', 'crosswords', 'karaoke'];
const DOING = { home: 'heading home', work: 'on your way to work', shopping: 'out shopping', lunch: 'on your lunch break', 'lunch in the park': 'having lunch in the park', 'in the park': 'relaxing in the park', 'out for a walk': 'out for a walk', 'heading home': 'heading home', 'shaken up': 'shaken up after someone took your car', 'getting a hot dog': 'about to get a hot dog' };

function aiConfig(o) {
  o = o || {};
  const env = process.env;
  const provider = o.provider || env.CITY_AI_PROVIDER || (env.ANTHROPIC_API_KEY || env.CITY_AI_KEY ? 'anthropic' : env.CITY_AI_URL ? 'openai' : '');
  if (!provider || provider === 'off') return null;
  return { provider, key: o.key || env.CITY_AI_KEY || env.ANTHROPIC_API_KEY || '', model: o.model || env.CITY_AI_MODEL || '', url: o.url || env.CITY_AI_URL || '' };
}

async function callAI(cfg, system, messages) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
  try {
    if (cfg.provider === 'anthropic') {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: cfg.model || 'claude-haiku-5-5', max_tokens: 160, system, messages })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((j.error && j.error.message) || `HTTP ${r.status}`);
      return (j.content || []).map(c => c.text || '').join('').trim();
    }
    // anything that speaks the OpenAI chat format: Ollama, LM Studio, llama.cpp server, OpenAI itself
    const base = (cfg.url || 'http://localhost:11434').replace(/\/+$/, '').replace(/\/v1$/, '');
    const headers = { 'content-type': 'application/json' }; if (cfg.key) headers.authorization = `Bearer ${cfg.key}`;
    const r = await fetch(base + '/v1/chat/completions', {
      method: 'POST', signal: ctl.signal, headers,
      body: JSON.stringify({ model: cfg.model || 'llama3.2', max_tokens: 160, temperature: 0.85, messages: [{ role: 'system', content: system }, ...messages] })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && (j.error.message || j.error)) || `HTTP ${r.status}`);
    return ((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '').trim();
  } finally { clearTimeout(timer); }
}

// tidy what came back into something a person would say out loud
function clean(text) {
  let t = String(text || '').replace(/\*[^*]{0,80}\*/g, '').replace(/^["“]|["”]$/g, '').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(as an ai[^.]*\.)\s*/i, '');
  if (t.length > 320) { const cut = t.slice(0, 320); t = cut.slice(0, Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! ')) + 1) || cut + '…'; }
  return t || '…';
}

function Talk(ctx) {
  const { C, W, ev, send, rand, log } = ctx;
  let cfg = aiConfig(ctx.ai);
  if (!W.talkMem) W.talkMem = {};           // "citizenId:playerName" -> [{role, content}]
  const sessions = new Map();               // player id -> {n, last, pending, key}
  let warned = false;

  const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  const workplaces = C.buildings.filter(b => b.name && b.work), homes = C.buildings.filter(b => b.homes > 0);
  // who a citizen is: worked out from their id, so they stay the same person for as long as they are about
  function persona(n) {
    if (n.persona) return n.persona;
    const h = hash(n.id + ':' + n.name), r = k => (h >>> k) % 997 / 997;
    const P = { traits: [TRAITS[h % TRAITS.length], TRAITS[(h >>> 5) % TRAITS.length]].filter((v, i, a) => a.indexOf(v) === i), likes: LIKES[(h >>> 10) % LIKES.length], age: 19 + (h >>> 15) % 55 };
    const home = homes[(h >>> 7) % homes.length]; P.home = home ? home.street : 'the edge of town';
    if (P.age > 66) P.job = 'retired'; else if (P.age < 23 && r(3) < 0.5) P.job = 'a student';
    else if (r(9) < 0.12) P.job = 'between jobs';
    else { const w = workplaces[(h >>> 12) % workplaces.length]; if (w) { P.work = w; P.job = CITY.JOBS[w.work] || CITY.OFFICE_JOBS[(h >>> 4) % CITY.OFFICE_JOBS.length]; } else P.job = 'between jobs'; }
    P.doing = ['out for a walk', 'heading home', 'on your way to work', 'out shopping', 'on your lunch break', 'running an errand', 'meeting a friend'][(h >>> 18) % 7];
    return (n.persona = P);
  }
  const hhmm = () => { const h = (((W.time || 12) % 24) + 24) % 24, hh = Math.floor(h), mm = Math.floor((h - hh) * 60); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'am' : 'pm'}`; };
  const AV = ['1st Ave', '2nd Ave', '3rd Ave', '4th Ave', '5th Ave', '6th Ave', '7th Ave'], SN = ['Harbor St', 'Elm St', 'Oak St', 'River St', 'Maple St', 'Cedar St', 'Bay St'];
  const where = (x, z) => {
    if (z > CITY.QUAY - 3) return 'the harbour front';
    const s0 = CITY.streetC(0), i = Math.max(0, Math.min(CITY.NB, Math.round((x - s0) / CITY.PITCH))), j = Math.max(0, Math.min(CITY.NB, Math.round((z - s0) / CITY.PITCH)));
    return `${SN[j]} & ${AV[i]}`;
  };
  function nearby(n) {
    const list = C.buildings.filter(b => b.name).map(b => [Math.hypot(b.door[0] - n.x, b.door[1] - n.z), b]).sort((a, b) => a[0] - b[0]).slice(0, 6);
    const st = C.stands.map(s => [Math.hypot(s.x - n.x, s.z - n.z), s]).sort((a, b) => a[0] - b[0])[0];
    const atm = C.atms.map(a => [Math.hypot(a.x - n.x, a.z - n.z), a]).sort((a, b) => a[0] - b[0])[0];
    return { shops: list.map(([d, b]) => `${b.name} on ${b.street} (${Math.round(d)} m)`), stand: st ? `the ${st[1].name} hot dog cart near ${where(st[1].x, st[1].z)} (${Math.round(st[0])} m)` : '', atm: atm ? `a cash machine near ${where(atm[1].x, atm[1].z)} (${Math.round(atm[0])} m)` : '' };
  }
  function system(n, p) {
    const P = persona(n), near = nearby(n), hurt = (n.hurtBy && n.hurtBy[p.name]) || 0;
    const work = P.work ? `You work as a ${P.job} at ${P.work.name} on ${P.work.street}.` : `You are ${P.job}.`;
    return [
      `You are ${n.name}, ${P.age}, a resident of a busy little harbour city. Streets run east-west (Harbor St, Elm St, Oak St, River St along the river, Maple St, Cedar St, Bay St) and avenues north-south (1st to 7th Ave). The river crosses the middle of town under bridges; the harbour, piers and a beach are to the south.`,
      `${work} You live on ${P.home}. You are ${P.traits.join(' and ')}, and you like ${P.likes}.`,
      `It is ${hhmm()}. You were ${P.doing} near ${where(n.x, n.z)} when ${p.name} came up to talk to you.`,
      hurt ? `${p.name} hit you ${hurt > 1 ? hurt + ' times' : 'once'} earlier. You are scared and angry with them and want them to leave you alone.` : '',
      `Nearby: ${near.shops.join('; ')}. There is ${near.stand}, and ${near.atm}. Hot dog carts sometimes need someone to work a shift.`,
      `Reply only with what you say out loud, in one to three short, natural sentences of casual spoken English. No narration, no stage directions, no emoji, no quotation marks. You are a real person here: never mention being an AI, a character or a game.`
    ].filter(Boolean).join('\n');
  }
  // built-in replies for when no model is set up (or it fails)
  function canned(n, p, said) {
    const P = persona(n), s = String(said || '').toLowerCase(), hurt = n.hurtBy && n.hurtBy[p.name];
    const pick = a => a[Math.floor(rand() * a.length)];
    if (hurt) return pick(['Stay away from me.', "You're the one who hit me. Back off.", "I don't want any trouble. Leave me alone."]);
    if (!said) return pick(P.traits.includes('grumpy') || P.traits.includes('impatient') ? ['What?', 'Yeah? Make it quick.', 'Can I help you?'] : P.traits.includes('shy') || P.traits.includes('anxious') ? ['Oh — hi.', 'Um, hello?', 'Hi…'] : ['Hey there!', 'Hi! What can I do for you?', 'Oh, hello.', 'Hey, how are you?']);
    const near = nearby(n);
    if (/\b(name|who are you)\b/.test(s)) return `I'm ${n.name.split(' ')[0]}.` + (rand() < 0.5 ? ' And you?' : '');
    if (/\b(job|work|do you do)\b/.test(s)) return P.work ? `I'm a ${P.job} at ${P.work.name}. ${pick(['It pays the bills.', 'I like it, mostly.', 'Busy place, honestly.'])}` : `Me? I'm ${P.job}. ${pick(['Something will turn up.', 'Keeps me busy enough.', 'It suits me.'])}`;
    if (/\b(time|clock)\b/.test(s)) return `It's about ${hhmm()}.`;
    if (/\b(atm|cash|bank|money)\b/.test(s)) return near.atm ? `There's ${near.atm.replace(/ \(\d+ m\)/, '')}.` : 'No idea, sorry.';
    if (/\b(hot ?dog|food|eat|hungry|lunch)\b/.test(s)) return near.stand ? `Try ${near.stand.replace(/ \(\d+ m\)/, '')}.` : `${near.shops[0] ? near.shops[0].split(' on ')[0] : 'The diner'} is decent.`;
    if (/\b(where|direction|how do i get)\b/.test(s)) return `We're at ${where(n.x, n.z)}. ${near.shops[0] ? 'Closest place is ' + near.shops[0].replace(/ \(\d+ m\)/, '') + '.' : ''}`;
    if (/\b(swim|river|harbou?r|beach)\b/.test(s)) return pick(['The beach is down past the piers. Water is cold, though.', 'People swim off the ramps by the harbour. Not me.', "Don't jump in the river, the current's stronger than it looks."]);
    if (/\b(how are you|how's it going|you ok)\b/.test(s)) return pick(["Can't complain.", 'Pretty good, thanks!', 'Long day, but fine.', 'Honestly? Tired.']);
    if (/\b(bye|see you|later|goodbye)\b/.test(s)) return pick(['See you around.', 'Take care!', 'Bye now.']);
    if (/\b(like|hobby|fun)\b/.test(s)) return `I'm really into ${P.likes}.`;
    if (/\?$/.test(s)) return pick(["Hmm, I couldn't tell you.", 'Good question.', 'No idea, sorry.', 'Maybe? I’m not sure.']);
    return pick(['Ha, right.', 'Yeah, I hear you.', 'Huh. Okay.', 'Sure, sure.', 'Interesting.', 'Uh-huh.']);
  }
  const calm = n => n.alive && n.state === 'active' && n.ai && n.ai.mode !== 'flee' && n.ai.mode !== 'cower';
  const face = (n, p) => { const y = Math.atan2(p.x - n.x, p.z - n.z); n.ai.divert(n.x, n.z, y, null); n.ai.mode = 'wait'; n.faceYaw = y; };
  function open(p, id) {
    if (p.car || p.shift || p.state !== 'active') return;
    const n = W.chars.get(id); if (!n || !n.citizen) return;
    if (!calm(n)) return send(p, { t: 'msg', text: "They don't want to talk right now.", cls: 'info' });
    if (Math.hypot(n.x - p.x, n.z - p.z) > 3.4) return;
    for (const [pid, s] of sessions) if (s.n === n && pid !== p.id) return send(p, { t: 'msg', text: `${n.name} is talking to someone else.`, cls: 'info' });
    close(p);
    n.talkWith = p.id; face(n, p);
    const key = n.id + ':' + p.name, mem = W.talkMem[key] || (W.talkMem[key] = []);
    const hi = canned(n, p, '');
    mem.push({ role: 'user', content: `(${p.name} walks up to you${mem.length ? ' again' : ''}.)` }, { role: 'assistant', content: hi });
    trim(mem);
    sessions.set(p.id, { n, last: W.clock, pending: false, key });
    const P = persona(n);
    send(p, { t: 'talk', id: n.id, name: n.name, job: P.job, place: P.work ? P.work.name : '', ai: cfg ? cfg.provider : '', line: hi, history: mem.slice(-10, -2).filter(m => !/^\(/.test(m.content)) });
    ev({ k: 'bubble', id: n.id, text: hi });
  }
  const trim = mem => { while (mem.length > 16) mem.splice(0, 2); };
  async function say(p, text) {
    const s = sessions.get(p.id); if (!s) return;
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240); if (!text) return;
    if (s.pending) return send(p, { t: 'talkWait' });
    s.pending = true; s.last = W.clock;
    const n = s.n, mem = W.talkMem[s.key];
    ev({ k: 'bubble', id: p.id, text });
    mem.push({ role: 'user', content: text });
    let reply;
    if (cfg) {
      try { reply = clean(await callAI(cfg, system(n, p), mem.slice())); }
      catch (e) { if (!warned) { warned = true; log(`conversation model failed (${e.message}); using built-in replies until it works`); } reply = canned(n, p, text); send(p, { t: 'msg', text: 'The conversation model did not answer (' + String(e.message).slice(0, 80) + '). Using simple replies.', cls: 'info' }); }
    } else reply = canned(n, p, text);
    mem.push({ role: 'assistant', content: reply }); trim(mem);
    s.pending = false; s.last = W.clock;
    if (sessions.get(p.id) !== s) return;   // they walked off while the answer was on its way
    send(p, { t: 'talkLine', id: n.id, text: reply });
    ev({ k: 'bubble', id: n.id, text: reply });
  }
  // the player is typing: the conversation stays open while they do
  function typing(p) { const s = sessions.get(p.id); if (s) s.last = Math.max(s.last, W.clock); }
  function close(p, why) {
    const s = sessions.get(p.id); if (!s) return;
    sessions.delete(p.id);
    const n = s.n; n.talkWith = 0; if (n.ai && n.ai.visit) n.ai.resume();
    send(p, { t: 'talkEnd', text: why || '' });
  }
  function step() {
    for (const [pid, s] of sessions) {
      const p = W.chars.get(pid), n = s.n;
      if (!p || !p.client) { sessions.delete(pid); n.talkWith = 0; if (n.ai && n.ai.visit) n.ai.resume(); continue; }
      if (!calm(n) || !n.ai.visit) { close(p, `${n.name} left.`); continue; }
      const d = Math.hypot(n.x - p.x, n.z - p.z);
      if (d > 6 || p.car || p.state !== 'active') { close(p, 'You walked away.'); continue; }
      if (!s.pending && W.clock - s.last > 60) { close(p, `${n.name} had to go.`); continue; }
      n.ai.visit.face = Math.atan2(p.x - n.x, p.z - n.z);
    }
  }
  return { open, say, typing, close, step, sessions, get cfg() { return cfg; }, setAI(o) { cfg = aiConfig(o); } };
}

module.exports = { Talk, aiConfig, callAI };
