FROM node:22-bookworm
WORKDIR /app
COPY mcp/package*.json ./
RUN npm install --omit=dev
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npx playwright install --with-deps chromium
COPY mcp/ ./
ENV NODE_ENV=production
ENV PHOT0HUMAN_BROWSER_MODE=local
EXPOSE 3000
CMD ["node","remote-server.js"]
