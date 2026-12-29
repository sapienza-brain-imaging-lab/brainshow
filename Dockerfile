FROM node:26-alpine AS builder
# To compile better-sqlite3, if it is not available for this version of Node
RUN apk add --no-cache python3 make g++
RUN npm install -g pnpm@12
WORKDIR /app
# Dependencies are downloaded again only if they change
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
RUN pnpm fetch
COPY . .
# pnpm wants a place for the agent skills approved in pnpm-workspace.yaml
RUN mkdir -p .claude/skills && pnpm install --offline --frozen-lockfile
RUN pnpm turbo run build --filter=bids-explorer --filter=brainshow-app --filter=brainshow-server^...
RUN pnpm --filter=brainshow-server --prod deploy --legacy /prod/server
# Readable by the user of the container, whatever the modes of the files copied in
RUN chmod -R a+rX /prod apps/*/dist

FROM node:26-alpine AS final
WORKDIR /app
ENV NODE_ENV=production
# The index, with the list of the datasets added from the web interface
ENV BIDS_DATABASE=/data/brainshow-bids.sqlite
COPY --from=builder /prod/server .
COPY --from=builder /app/apps/bids-explorer/dist ./ui/explorer
COPY --from=builder /app/apps/brainshow/dist ./ui/brainshow
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 3030
# The server only listens after having read all the datasets
HEALTHCHECK --interval=10s --timeout=5s --start-period=10m \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3030/auth/status').then(({ ok }) => process.exit(ok ? 0 : 1), () => process.exit(1))"]
# Not through npm, so that the signal to stop reaches the server. It refuses to start
# without BIDS_PUBLIC_URL, because it listens to other machines.
# Arguments: folders of the datasets, and the other options of the server, that must include
# --plugin or --read-only. With --socket, it does not listen to other machines
ENTRYPOINT ["node", "src/bin.js", "--host", "0.0.0.0", "--ui", "explorer=ui/explorer", "--ui", "brainshow=ui/brainshow", "--viewer", "../brainshow/"]
