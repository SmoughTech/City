#!/bin/sh
# Builds game/index.html: the page head, then the engine core (core/client), then the game (client/src).
set -e
cd "$(dirname "$0")"
cat ../core/client/*.js src/*.js > /tmp/city_client.js
node --check /tmp/city_client.js
V=$(node -p "require('../package.json').version")
{ cat head.html; printf 'var APP_VERSION = "%s";\n' "$V"; cat /tmp/city_client.js; printf '\n</script>\n</body>\n</html>\n'; } > ../game/index.html
echo "built game/index.html ($(wc -c < ../game/index.html) bytes)"
