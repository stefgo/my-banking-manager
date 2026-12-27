# My Banking Manager: VW Bank connector (image mbm-vwbank), read-only access to the online banking
# of the Volkswagen Bank. No port, no data on disk: it listens on a Unix
# socket in a tmpfs volume that only the server mounts as well, and reaches out only to the online
# banking of the VW Bank (HTTPS), and only for users who set up that access. User name and password
# come with every call from the server; an open session lives in memory only, for one fetch.
FROM node:26-trixie-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY connectors/fints/package.json connectors/fints/
COPY connectors/enablebanking/package.json connectors/enablebanking/
COPY connectors/vwbank/package.json connectors/vwbank/
COPY clients/web/package.json clients/web/
# No install scripts: better-sqlite3-multiple-ciphers ships prebuilt binaries (linux x64/arm64)
# and loads them at run time; with scripts, npm would compile it with node-gyp (no Python here).
# npm 11 of this image already follows allowScripts in package.json, --ignore-scripts makes sure
# of it. esbuild finds its binary without its script as well.
RUN npm ci --ignore-scripts
COPY shared shared
COPY connectors/vwbank connectors/vwbank
RUN npm run build -w shared && npm run build -w connectors/vwbank

FROM node:26-trixie-slim
# "Today" is the day in Germany, as the banks count it; set TZ in Compose for another zone
ENV NODE_ENV=production \
    TZ=Europe/Berlin \
    MBM_VWBANK_SOCKET=/run/mbm/vwbank.sock
WORKDIR /app
COPY LICENSE NOTICE ./
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY connectors/fints/package.json connectors/fints/
COPY connectors/enablebanking/package.json connectors/enablebanking/
COPY connectors/vwbank/package.json connectors/vwbank/
COPY clients/web/package.json clients/web/
# Only what the connector needs at run time
# The container only runs node: npm and what it brings along stay out of the image
RUN npm ci --omit=dev --workspace=connectors/vwbank --workspace=shared && npm cache clean --force \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/connectors/vwbank/dist connectors/vwbank/dist
USER node
# Version the connector reports (set by build.yml); empty: that of its package.json
ARG MBM_VERSION=
ENV MBM_VERSION=$MBM_VERSION
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "require('http').get({socketPath:process.env.MBM_VWBANK_SOCKET,path:'/v1/info'},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
CMD ["node", "connectors/vwbank/dist/index.js"]
