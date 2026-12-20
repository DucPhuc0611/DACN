FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --chown=node:node frontend ./frontend
COPY --chown=node:node backend ./backend
COPY --chown=node:node scripts ./scripts
RUN mkdir -p /app/backups && chown -R node:node /app
ENV NODE_ENV=production
ENV PORT=4173
ENV HOST=0.0.0.0
ENV FORCE_HTTPS=1
EXPOSE 4173
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4173)+'/api/version').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "backend/server.cjs"]
