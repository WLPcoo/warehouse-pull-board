FROM node:24-slim

WORKDIR /app

# Install dependencies first for layer caching
COPY package.json package-lock.json ./
RUN npm ci

# Copy source and build production frontend
COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/data
ENV TZ=America/New_York

RUN mkdir -p /data
EXPOSE 3000

CMD ["npm", "start"]
