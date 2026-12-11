# Образ сервісу (spec §5, завдання 3): runtime — для E2E і стейджу (завдання 4), test — раннер тестів.
FROM node:24-alpine AS base
WORKDIR /app
ENV NODE_ENV=production

# Усі залежності (з dev): збірка, тести, Stryker
FROM base AS deps
COPY package.json package-lock.json .npmrc ./
# npm workspace (завдання 5): manifest бібліотеки потрібен npm ci, щоб зв'язати пакет
COPY packages/ranking/package.json ./packages/ranking/
RUN NODE_ENV=development npm ci --no-audit --no-fund

# Раннер тестів: Node 24 з образу, код монтується не з хоста, а копіюється
FROM deps AS test
ENV NODE_ENV=test
COPY . .

FROM deps AS build
COPY tsconfig.json tsconfig.build.json ./
COPY packages/ranking/tsconfig.build.json ./packages/ranking/
COPY packages/ranking/src ./packages/ranking/src
COPY src ./src
# Спершу бібліотека (dist + .d.ts), потім застосунок проти її типізованого контракту
RUN npm run build

# Продакшн-образ: без dev-залежностей і без src/
FROM base AS runtime
# Пакет у GHCR прив'язується до репозиторію (видимість, посилання на код)
LABEL org.opencontainers.image.source=https://github.com/Maxgamer19/Game_Leaderboard
COPY package.json package-lock.json .npmrc ./
COPY packages/ranking/package.json ./packages/ranking/
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /app/packages/ranking/dist ./packages/ranking/dist
COPY --from=build /app/dist ./dist
COPY migrations ./migrations
# Сторінка топ-10 (завдання 5): static-site.ts читає public/ відносно dist/
COPY public ./public
# Версія для GET /version (spec §5): CD передає SHA коміту; локально — dev
ARG GIT_SHA=dev
ARG BUILT_AT=
ENV GIT_SHA=$GIT_SHA BUILT_AT=$BUILT_AT
USER node
EXPOSE 3000
# Старт однаковий для staging і prod (spec §5, adr/0013):
#   schema (lock_timeout 5 с) → seed → listen; data → indexes — у фоні вже після listen,
#   тож довгий індекс не тримає health check і не дає циклу «таймаут → рестарт».
CMD ["sh", "-c", "node dist/shared/db/cli.js schema && node dist/shared/db/cli.js seed && exec node dist/server.js"]
