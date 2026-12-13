#!/bin/sh
# Pull the latest City, rebuild the server image and restart it. The world save lives in the city-data volume.
# Separate from Sunder: its own folder (/opt/city), container (city), port (7778) and save volume (city-data).
set -e
cd /opt/city && git pull --ff-only
docker build -f server/Dockerfile -t city-server .
docker stop -t 15 city 2>/dev/null || true
docker rm city 2>/dev/null || true
docker run -d --name city -p 7778:7778 -v city-data:/data --restart unless-stopped city-server
echo "City server restarted."
