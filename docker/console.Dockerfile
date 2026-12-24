# Console de l'éditeur : écrans compilés puis programme à part de la passerelle (docker/console.yml)
FROM node:24-slim AS interface
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build:console

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY backend/package.json backend/package-lock.json backend/
RUN npm ci --prefix backend --omit=dev --no-audit --no-fund && npm cache clean --force
# La console reprend les comptes et les écritures sûres de la passerelle : core et modules, sans serveur.js
COPY backend/core backend/core
COPY backend/modules backend/modules
COPY backend/saas backend/saas
COPY --from=interface /app/frontend/dist-console frontend/dist-console
RUN mkdir /donnees && chown node:node /donnees && chmod 0700 /donnees
USER node
CMD ["node", "backend/saas/serveur.js"]
