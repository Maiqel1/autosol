FROM node:22-trixie-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates ffmpeg \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g pnpm@11.20.0

WORKDIR /app
ENV CI=true
COPY . .
RUN pnpm install --frozen-lockfile --filter "@study/api..." \
  && pnpm --filter "@study/api..." build

ENV NODE_ENV=production
WORKDIR /app/apps/api
EXPOSE 4000
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && node dist/main.js"]
