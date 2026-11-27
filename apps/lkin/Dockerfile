# Рабочее место сотрудников ВЕЗА (LKIN). Контекст сборки — корень репозитория:
#   docker build -f apps/lkin/Dockerfile -t veza-lkin .
ARG NODE_IMAGE=node:22-bookworm-slim

# ---- сборка ----
FROM ${NODE_IMAGE} AS build
# Инструменты на случай, если для машинного модуля нет готовой сборки.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates openssl \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /repo/apps/lkin
COPY apps/lkin/package.json apps/lkin/package-lock.json ./
COPY apps/lkin/vendor ./vendor
COPY apps/lkin/prisma-clients ./prisma-clients
RUN npm ci --ignore-scripts && npm rebuild better-sqlite3
COPY apps/lkin ./
# Сборка: каталоги, prisma generate, интерфейс, dist/server.cjs
RUN npm run build
# Для запуска нужны только рабочие зависимости.
RUN npm prune --omit=dev

# ---- рабочий образ ----
FROM ${NODE_IMAGE}
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=3100 \
    LKIN_DATA_DIR=/data
WORKDIR /repo/apps/lkin
COPY --from=build /repo/apps/lkin ./
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 3100
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["npm", "start"]
