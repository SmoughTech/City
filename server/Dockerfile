# Dedicated City server. Build from the repo root:
#   docker build -f server/Dockerfile -t city-server .
#   docker run -d --name city -p 7778:7778 -v city-data:/data --restart unless-stopped city-server
FROM node:20-alpine
WORKDIR /app
COPY server/package.json ./server/package.json
RUN cd server && npm install --omit=dev
COPY package.json ./package.json
COPY core/ ./core/
COPY shared/ ./shared/
COPY server/server.js ./server/server.js
ENV PORT=7778 SAVE=/data/world.json SERVER_NAME="City server"
VOLUME /data
EXPOSE 7778
CMD ["node", "server/server.js"]
