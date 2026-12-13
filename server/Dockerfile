# Dedicated City server. Build from the repo root:
#   docker build -f server/Dockerfile -t city-server .
#   docker run -d --name city -p 7778:7778 -v city-data:/data --restart unless-stopped city-server
FROM node:20-alpine
WORKDIR /app
COPY shared/ ./shared/
COPY server/package.json ./server/package.json
RUN cd server && npm install --omit=dev
COPY package.json ./package.json
COPY server/*.js ./server/
# a new save file: the world from City 0.7 and earlier does not carry over
ENV PORT=7778 SAVE=/data/city-world.json SERVER_NAME="City server" CITY_ADMIN_CODE=7771
VOLUME /data
EXPOSE 7778
CMD ["node", "server/server.js"]
