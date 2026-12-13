# City

A modern city life sim built on the Sunder engine: Sunder's movement, camera, controls, bodies, combat and swimming, in a
low-poly "toy" city with a river, a harbour, parks and plazas. An installable Windows build with a launcher that updates
itself from GitHub Releases, can host a city on your own computer (Host & Play) or join one.

```
main.js, preload.js           desktop shell: launcher, game window, auto-updater, Host & Play (server inside the app)
launcher/index.html           launcher screen; LOCAL_NOTES holds the patch notes
shared/city.js                the city's layout from a seed: blocks, buildings, parks, street furniture, water, ground height
shared/shared.js              Sunder's shared rules in CITY_MODE: the world is the city; modern clothes (MODERN)
server/server.js              Sunder's authoritative server; CITY_MODE skips Sunder's lands and creatures, adds the city's
                              colliders and its citizens (CityCivAI)
server/talk.js                conversations with citizens (from City 0.7; comes back in a later update)
client/head.html              page and screens (fantasy HUD parts hidden)
client/src/c1c_modern.js      how modern clothes look on Sunder's bodies
client/src/c4g_city.js        the city drawn: buildings, streets, props, the river, harbour, ponds and pools, the
                              see-through cut round the player, night lamps
client/src/*.js               the rest is Sunder's client
game/index.html               built client (run `bash client/build.sh`; don't edit by hand)
```

Much of Sunder's fantasy code (items, crafting, building, monsters, boats, dungeons, the Lane) is still in the files but
switched off by CITY_MODE. It is being removed piece by piece as the city's own systems come back: cars and traffic,
conversations and voices, then the phone, money and jobs. City 0.7 (the earlier engine) is tag v0.7.0.

## Releasing

1. Change `"version"` in `package.json` and add an entry at the top of `LOCAL_NOTES` in `launcher/index.html`.
2. `bash client/build.sh`, commit, push to `main`. GitHub Actions builds the installer and publishes release `vX.Y.Z`.

## The server

Host & Play in the launcher runs a city on your computer (port 7778, or the next free one). Friends on your network join
with the address it shows; over the internet, forward the port or rent a server.

On a Linux server with Docker: clone to `/opt/city` and run `sh server/city-update.sh` (pulls, rebuilds the image, restarts
the `city` container on port 7778 with its save in the `city-data` volume). The save file is `city-world.json`; worlds
from City 0.7 and earlier are not carried over. Debug console: `~` in game, code from `CITY_ADMIN_CODE` (default 7771).

## Tests

Sunder's test notes are in `tools/test/README.md` (they need the real three.js r128).
