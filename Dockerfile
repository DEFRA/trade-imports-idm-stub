ARG PARENT_VERSION=3.2.8-node24.22.3
ARG PORT=3000
ARG PORT_DEBUG=9229
ARG INCLUDE_DEV_DATA=false

FROM scratch AS conditional-data-true
COPY ./data/accounts.development.json /tmp/data/accounts.development.json

FROM defradigital/node-development:${PARENT_VERSION} AS conditional-data-false
RUN mkdir -p /tmp/data

FROM conditional-data-${INCLUDE_DEV_DATA} AS final-data

FROM defradigital/node-development:${PARENT_VERSION} AS development
ARG PARENT_VERSION
LABEL uk.gov.defra.ffc.parent-image=defradigital/node-development:${PARENT_VERSION}

ENV TZ="Europe/London"

ARG PORT
ARG PORT_DEBUG
ENV PORT=${PORT}
EXPOSE ${PORT} ${PORT_DEBUG}

COPY --chown=node:node --chmod=755 package*.json ./
RUN npm install --ignore-scripts
COPY --chown=node:node --chmod=755 src/ ./src/
COPY --chown=node:node --chmod=755 public/ ./public/
COPY --from=final-data --chown=node:node /tmp/data/ ./data/
RUN npm run build

CMD [ "npm", "run", "dev" ]

FROM development AS production_build

ENV NODE_ENV=production

RUN npm run build

FROM defradigital/node:${PARENT_VERSION} AS production
ARG PARENT_VERSION
LABEL uk.gov.defra.ffc.parent-image=defradigital/node:${PARENT_VERSION}

ENV TZ="Europe/London"
ENV NODE_ENV=production

# CDP platform health check requirement
USER root
RUN apk add --no-cache curl
USER node

COPY --from=production_build /home/node/package*.json ./
COPY --from=production_build /home/node/src ./src/
COPY --from=production_build /home/node/public ./public/
COPY --from=production_build /home/node/data ./data/

RUN npm ci --omit=dev --ignore-scripts

ARG PORT
ENV PORT=${PORT}
EXPOSE ${PORT}

HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=3 \
  CMD curl --fail --silent --max-time 4 "http://localhost:${PORT}/health/ready" > /dev/null || exit 1

CMD [ "node", "src" ]
