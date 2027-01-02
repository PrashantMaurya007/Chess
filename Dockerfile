FROM node:22-alpine AS build
WORKDIR /app
COPY package.json ./
COPY backend/package.json backend/package-lock.json ./backend/
COPY frontend/package.json frontend/package-lock.json ./frontend/
COPY shared ./shared
RUN npm install --prefix backend && npm install --prefix frontend
COPY backend ./backend
COPY frontend ./frontend
COPY migrations ./migrations
COPY scripts ./scripts
RUN npm install && npm run build --prefix frontend && npm run build --prefix backend

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV STATIC_DIR=/app/frontend/dist
COPY backend/package.json backend/package-lock.json ./backend/
RUN npm install --prefix backend --omit=dev
COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/frontend/dist ./frontend/dist
COPY --from=build /app/migrations ./migrations
EXPOSE 3000
CMD ["node", "backend/dist/backend/src/index.js"]
