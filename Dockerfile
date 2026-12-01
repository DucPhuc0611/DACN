FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY frontend ./frontend
COPY backend ./backend
ENV NODE_ENV=production
ENV PORT=4173
ENV HOST=0.0.0.0
EXPOSE 4173
CMD ["node", "backend/server.cjs"]
