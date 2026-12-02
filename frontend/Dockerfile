# Pace app (Next.js). Build from ./frontend:
#   docker build --build-arg PACE_API_URL=http://api:8000 -t pace-app .
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
# Rewrites to the API are fixed at build time in standalone output.
ARG PACE_API_URL=http://api:8000
ARG NEXT_PUBLIC_PACE_API=
ENV PACE_API_URL=$PACE_API_URL NEXT_PUBLIC_PACE_API=$NEXT_PUBLIC_PACE_API
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S -g 10001 pace && adduser -S -u 10001 -G pace pace
COPY --from=build --chown=pace:pace /app/.next/standalone ./
COPY --from=build --chown=pace:pace /app/.next/static ./.next/static
COPY --from=build --chown=pace:pace /app/public ./public
USER pace
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/manifest.webmanifest" || exit 1
CMD ["node", "server.js"]
