# syntax=docker/dockerfile:1

# Stage 1: build the React app into dist/
FROM node:22-bookworm AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: run the Relay server in production mode
FROM node:22-bookworm AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV RELAY_DATA_DIR=/data

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server ./server
COPY --from=build /app/dist ./dist

RUN mkdir -p /data

# Render sets PORT. Relay reads process.env.PORT and listens on 0.0.0.0.
EXPOSE 10000

CMD ["node", "server/index.js"]
