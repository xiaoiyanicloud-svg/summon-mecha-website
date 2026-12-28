# SUMMON MECHA — 零依赖 Node 静态 + API 服务
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# 显式逐文件列举，不用通配符 COPY *.html：
# _shot.html / _dbg.html 是截图与调试生成的临时产物（在 .gitignore 里），
# 用通配符会把它们烤进镜像，而静态服务不拦它们 → 变成可公开抓取的内部页面。
# 新增页面时必须在这里补一行，否则 Docker 部署不会带上它（Vercel 是整目录部署，不受影响）。
COPY index.html trust.html privacy.html terms.html sla.html ./
COPY partners.html trade-show-robots.html mall-robots.html hotel-delivery-robots.html ./
COPY en ./en
COPY ja ./ja
COPY robots.txt sitemap.xml llms.txt llms-full.txt ./
COPY assets ./assets
COPY server ./server

RUN mkdir -p /app/server/data

ENV PORT=8788
EXPOSE 8788

HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/api/health || exit 1

CMD ["node", "server/index.js"]
