FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
# Demo-data illustrations, served at /uploads/seed/* (see src/app.ts)
COPY --from=build /app/assets ./assets
EXPOSE 5000
CMD ["node", "dist/server.js"]
