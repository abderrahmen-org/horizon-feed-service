# Only what the service needs to run, as the "node" user instead of root.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
USER node
EXPOSE 3003
CMD ["node", "src/server.js"]
