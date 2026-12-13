#!/bin/sh
# Pull the latest City, rebuild the server image and restart it. The world save lives in the city-data volume.
# Separate from Sunder: its own folder (/opt/city), container (city), port (7778) and save volume (city-data).
set -e
cd /opt/city && git pull --ff-only
docker build -f server/Dockerfile -t city-server .
docker stop -t 15 city 2>/dev/null || true
docker rm city 2>/dev/null || true
# conversation settings (optional): put CITY_AI_PROVIDER=anthropic and CITY_AI_KEY=... (or CITY_AI_PROVIDER=openai and CITY_AI_URL=...) in /etc/city-ai.env
ENVFILE=""; [ -f /etc/city-ai.env ] && ENVFILE="--env-file /etc/city-ai.env"
docker run -d --name city -p 7778:7778 -v city-data:/data $ENVFILE --restart unless-stopped city-server
echo "City server restarted."
