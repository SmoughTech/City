# Seeing the real game from a headless machine

`shot.js` boots a real server on the reference world (seed 5), opens the real client in headless Chrome
(SwiftShader WebGL2) and saves screenshots. It needs the real three.js r128, which is git-ignored:

    npm install three@0.128.0          # once, in the repo root (the game page loads ../node_modules/three/build/three.min.js)
    bash client/build.sh
    NODE_PATH=<dir with ws and playwright> node tools/test/shot.js /tmp/out

Environment variables:

- `HOOK`  page-side JavaScript, steps separated by `@@`; a screenshot `<out>_<n>.png` is saved after each step.
  Helpers on the page: `__cam(dx, dy, dz, lookY)` fixes the camera relative to the player (`__cam()` restores it),
  `__dress()` puts clothes and a sword on the player, `__time(hour)` sets the clock for a few seconds.
- `HOOKFILE=path`  the same steps read from a file (see `scenes/`). A step that starts with `SRV:` runs on the server instead,
  with `srv`, `me` (the test player) and `SH` in scope: teleport, spawn boats, finish sites, read server state. `NOSHOT=1` skips the screenshots.
- `TP=x,z`  teleport the test player (server side) before the hooks run.
- `SRV`  server-side JavaScript body with `srv`, `me` (the test player) and `SH` (shared) in scope, e.g. spawn boats or NPCs through `srv._debug`.
- `WAIT`  milliseconds between hook and screenshot (default 2000). `PAGE` another built page in `game/`. `TRACE=text` prints stacks of console warnings containing the text.

Page errors and console errors are printed. `THREE.Material: 'color' parameter is undefined` comes from `Beast.M` and is old.
The software renderer is slow (a few frames a second) and its frame rate says nothing about a real graphics card; compare
`renderer.info.render.triangles` instead. The inventory figure (second WebGL canvas) does not show up in these screenshots.

`scenes/` holds scripted play-throughs (sailboat helm and sails, galleon ladder and building aboard, dock upgrades and dropping into boats,
guildstone, raid command, rowboat). `savetest.js` checks that boats, ship furniture, things built aboard and dock levels survive a save and reload.
At a few frames a second the client's own clock runs slow, so read results from the server side (`SRV:` steps) rather than from client prediction.
