FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY *.js schema.sql ./
COPY public ./public
USER node
CMD ["node", "server.js"]
