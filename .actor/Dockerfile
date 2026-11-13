FROM apify/actor-node:22

COPY --chown=myuser package*.json ./

RUN npm ci --omit=dev --audit=false \
    && npm i --omit=dev apify@^3.7.2 \
    && rm -rf ~/.npm

COPY --chown=myuser . ./

CMD ["npm", "start", "--silent"]
