# City

A multiplayer life sim in a low-poly downtown: make a citizen, walk the streets with friends. Built from what we learned on Sunder, but a separate game with its own launcher, updates, server and saves. Nothing here touches Sunder.

## Layout

```
core/                         the engine: kept free of anything City-specific, so other games can reuse it
  shared/move.js              on-foot movement, run by the server and by the client for prediction
  shared/vehicle.js           car physics (tyre slip model, box collisions), also shared for prediction
  server/hub.js               WebSocket server, fixed 30 Hz tick, snapshots, protocol check
  server/store.js             JSON world save with a safe write
  client/k1_gfx.js            renderer, colour handling (linear light, filmic tone), sun and shadows
  client/k2_mesh.js           low-poly mesh builder: flat-shaded, vertex-coloured, merged
  client/k3_person.js         people: built from a look, walk / run / jump animation, name tags, speech bubbles
  client/k3b_face.js          a talking face (lips, teeth, tongue, jaw, eyelids) driven by the voice's timeline
  client/k4_input.js          keys, mouse, pointer lock
  client/k5_camera.js         third-person camera with wall avoidance
  client/k6_net.js            network client: prediction, reconciliation, interpolation
  client/k7_ragdoll.js        ragdolls (Verlet points and sticks) and two-bone reach for hands and feet
  client/k7b_ik.js            placed feet: planted steps, kerbs, pelvis height from leg reach, level shoes
  client/k8_sound.js          the mixer: voice / effects / ambience buses, street echo, clips, sounds placed in the world
  client/k9_voice.js          simulated voices: a formant synthesizer (glottal pulse, vocal tract, hiss and bursts), prosody,
                              pronunciation, run in a worker; plus the mouth shape for every sound
shared/city.js                the game's shared rules: protocol number, city layout from a seed, ground and walls, look options
server/server.js              the game server (plugs into core/server/hub.js): players, clock, what each player is sent
server/life.js                citizens: homes, jobs, schedules, pavement routes and crossings
server/traffic.js             traffic: lanes, junctions, signals, following distance
server/vehicles.js            parked / driven / loose cars, getting in and out, crashes, people in the way
server/combat.js              punches, knockdowns, citizens fleeing or fighting back
server/economy.js             cash and bank, cash machines, hot dog shifts and customers
server/talk.js                conversations with citizens: persona, memory, model call (Anthropic or OpenAI-compatible), built-in replies
client/head.html              page styles and screens
client/src/g1_city.js         streets and buildings
client/src/g2_props.js        street furniture and cars
client/src/g3_ui.js           character creator, HUD, chat, pause menu
client/src/g4_main.js         start-up, input and the frame loop
client/src/g5_world.js        day and night, citizens and cars on screen
client/src/g6_phone.js        phone apps, conversation panel and turn-taking, cash machine, work HUD, what E does
client/src/g7_audio.js        the city's sound: footsteps, engines, tyres, horns, crashes, traffic bed, wind, parks, fountains,
                              carts, crossing signals, sirens, street chatter
game/sfx.js                   recorded clips as base64 Ogg (built by tools/build_audio.py from Sunder's set; credits in
                              game/AUDIO-CREDITS.txt)
game/index.html               built client (run `bash client/build.sh`; don't edit by hand)
launcher/index.html           launcher screen; LOCAL_NOTES holds the patch notes
main.js, preload.js           desktop shell: launcher, game window, auto-updates
tools/test/smoke.js           two headless players join a local server, walk, chat; the save is checked
tools/test/life.js            one player: crowds and traffic arrive, drive a parked car, punch someone, pull a driver out
```

Engine or game? If another game could use it unchanged, it goes in `core/`. Anything that knows about streets, buildings, jobs or money goes in the game files.

## Releasing

1. Bump `version` in `package.json`. Bump `PROTOCOL` in `shared/city.js` when client and server must match.
2. Add an entry at the top of `LOCAL_NOTES` in `launcher/index.html`.
3. `bash client/build.sh`, run the tests, commit, push to `main`.
4. GitHub Actions builds the Windows installer and publishes release `vX.Y.Z`. Installed launchers update themselves.

Install link: `https://github.com/SmoughTech/City/releases/latest` (download `City-Setup-x.y.z.exe`).

## The server

City's server runs next to Sunder's without touching it: its own folder, container, port (**7778**) and save volume.

One-time setup on the server machine (Docker installed, as for Sunder):

```
sudo git clone https://github.com/SmoughTech/City.git /opt/city
sudo ln -s /opt/city/server/city-update.sh /usr/local/bin/city-update
sudo city-update
```

Open TCP port 7778 if the machine has a firewall. After that, `city-update` pulls the latest version and restarts the City server. Players join with `ws://<server address>:7778`.

### Conversations with citizens

Host & Play: the launcher's **Conversation settings** choose what answers (Claude with an Anthropic API key, or a model on your own
computer through Ollama or LM Studio). The key stays on the host computer, encrypted, and is never sent to players.

Dedicated server: create `/etc/city-ai.env` with either

```
CITY_AI_PROVIDER=anthropic
CITY_AI_KEY=sk-ant-...
```

or, for a local model, `CITY_AI_PROVIDER=openai` and `CITY_AI_URL=http://<host>:11434` (plus `CITY_AI_MODEL=llama3.2`), then run `city-update`.
Without either, citizens use built-in replies.

To run a server locally for testing: `npm install`, then `npm run server` (listens on 7778, saves to `server/data/world.json`).

## Tests

```
npm install three@0.128.0 ws playwright   # once
bash client/build.sh
node tools/test/smoke.js
```
