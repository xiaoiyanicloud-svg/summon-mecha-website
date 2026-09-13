# SUMMON MECHA — 零依赖 Node 静态 + API 服务
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY index.html robots.txt sitemap.xml ./
COPY assets ./assets
COPY server ./server

RUN mkdir -p /app/server/data

ENV PORT=8788
EXPOSE 8788

HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/api/health || exit 1

CMD ["node", "server/index.js"]
