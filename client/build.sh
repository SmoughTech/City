#!/bin/sh
# Builds game/index.html from the client sources.
set -e
cd "$(dirname "$0")"
cat src/c1_core.js src/c1c_modern.js src/c1b_gfx.js src/c2_fx.js src/c3_char.js src/c3b_beast.js src/c3c_monster.js src/c4_net.js src/c4b_build.js src/c4c_town.js src/c4g_city.js src/c4h_cars.js src/c4d_fish.js src/c4e_water.js src/c4f_world.js src/c5_ui.js src/c6_social.js src/c6b_cityui.js src/c7_level.js src/c7b_galaxy.js src/c8_dungeon.js src/c8b_lane.js src/c8c_pets.js src/c8d_preload.js src/c9_audio.js src/c9b_talk.js src/c9c_cityaudio.js > /tmp/sunder_client.js
node --check /tmp/sunder_client.js
V=$(node -p "require('../package.json').version")
{ cat head.html; printf 'var APP_VERSION = "%s";\n' "$V"; cat /tmp/sunder_client.js; printf '\n</script>\n</body>\n</html>\n'; } > ../game/index.html
echo "built game/index.html ($(wc -c < ../game/index.html) bytes)"
