# Attune app (Next.js). Build from ./frontend:
#   docker build --build-arg ATTUNE_API_URL=http://api:8000 -t attune-app .
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_OUTPUT=standalone
# Rewrites to the API are fixed at build time in standalone output.
ARG ATTUNE_API_URL=http://api:8000
ARG NEXT_PUBLIC_ATTUNE_API=
# The public address of the app, for absolute links in link previews (also fixed at build time).
ARG NEXT_PUBLIC_SITE_URL=
ENV ATTUNE_API_URL=$ATTUNE_API_URL NEXT_PUBLIC_ATTUNE_API=$NEXT_PUBLIC_ATTUNE_API NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S -g 10001 attune && adduser -S -u 10001 -G attune attune
COPY --from=build --chown=attune:attune /app/.next/standalone ./
COPY --from=build --chown=attune:attune /app/.next/static ./.next/static
COPY --from=build --chown=attune:attune /app/public ./public
USER attune
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/manifest.webmanifest" || exit 1
CMD ["node", "server.js"]
