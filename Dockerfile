# Yaxaanaal version 2 : interface compilée puis passerelle (docker/compose.yml)
ARG TARGETARCH
# Vidéo en direct : go2rtc (licence MIT), version essayée, vérifiée par son empreinte
FROM scratch AS go2rtc-amd64
ADD --checksum=sha256:4446615151954aa0dd107f69f93cbc643058d891c685c02ac93c385c67c5b922 --chmod=755 https://github.com/AlexxIT/go2rtc/releases/download/v1.10.0/go2rtc_linux_amd64 /go2rtc
FROM scratch AS go2rtc-arm64
ADD --checksum=sha256:60cf1bd3fa7fe6fbcbcba94fc61fc628a7576b14e4b485609b68160c86900b58 --chmod=755 https://github.com/AlexxIT/go2rtc/releases/download/v1.10.0/go2rtc_linux_arm64 /go2rtc
FROM go2rtc-${TARGETARCH} AS go2rtc

FROM node:24-slim AS interface
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY backend/package.json backend/package-lock.json backend/
RUN npm ci --prefix backend --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server.js ./
COPY backend/server.js backend/config.exemple.json backend/
COPY backend/core backend/core
COPY backend/modules backend/modules
COPY backend/tools backend/tools
COPY --from=go2rtc /go2rtc backend/bin/go2rtc
COPY frontend/pages frontend/pages
COPY --from=interface /app/frontend/dist frontend/dist
COPY docker/demarrer-conteneur.js docker/
RUN mkdir /donnees && chown node:node /donnees
USER node
CMD ["node", "docker/demarrer-conteneur.js"]
