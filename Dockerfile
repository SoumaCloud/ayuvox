FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node app/ app/
COPY --chown=node:node core/ core/
COPY --chown=node:node server/ server/
COPY --chown=node:node scripts/assets.mjs scripts/assets.mjs
COPY --chown=node:node drizzle/ drizzle/
COPY --chown=node:node voice/ voice/
RUN mkdir /app/.runtime && chown node:node /app/.runtime
USER node
EXPOSE 4173
CMD ["node", "server/local.mjs"]
