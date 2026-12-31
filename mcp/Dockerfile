FROM node:22-bookworm
WORKDIR /app
COPY mcp/package*.json ./
RUN npm install --omit=dev
RUN npx playwright install --with-deps chromium
COPY mcp/ ./
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node","remote-server.js"]
