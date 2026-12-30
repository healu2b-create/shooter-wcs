FROM node:22-alpine
WORKDIR /jeu
COPY package.json ./
RUN npm install --omit=dev
COPY serveur.js comptes.js ./
COPY public ./public
USER node
ENV PORT=8080
EXPOSE 8080
CMD ["node", "serveur.js"]
