FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY src ./src
COPY public ./public
EXPOSE 8080
CMD ["node", "src/main.js"]
