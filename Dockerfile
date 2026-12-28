FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY archive.js cloud.js build.js vercel.json .gitignore .vercelignore server.js game.test.js smoke.js README.md LICENSE Dockerfile render.yaml ./
COPY api ./api
COPY public ./public
COPY accounts.js owner.js account.test.js ./
RUN mkdir /data && chown node:node /data
ENV ACCOUNT_DB=/data/accounts.sqlite
VOLUME ["/data"]
USER node
EXPOSE 3000
CMD ["node","server.js"]

