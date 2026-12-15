# ADA server in a container. Note: "hands" (files, apps) act inside the container,
# so the desktop app or `npm start` is the way to let ADA use your own computer.
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production ADA_HOST=0.0.0.0 ADA_PORT=4317 ADA_DATA=/data
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/characters ./characters
COPY --from=build /app/scenes ./scenes
COPY --from=build /app/skills ./skills
COPY --from=build /app/package.json ./
VOLUME /data
EXPOSE 4317
USER node
CMD ["node", "dist/server/cli.js", "start", "--no-open"]
