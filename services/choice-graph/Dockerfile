FROM node:24-bookworm-slim
ARG BUN_VERSION=1.4.4-canary.20261031.1
RUN set -eux; \
    case "$(dpkg --print-architecture)" in \
      amd64) platform=x64 ;; \
      arm64) platform=aarch64 ;; \
      *) exit 1 ;; \
    esac; \
    npm install --prefix /opt/bun "@oven/bun-linux-${platform}@${BUN_VERSION}" --ignore-scripts --no-audit --no-fund; \
    ln -s "/opt/bun/node_modules/@oven/bun-linux-${platform}/bin/bun" /usr/local/bin/bun; \
    bun --version
WORKDIR /app
COPY packages/narrata/web/package.json packages/narrata/web/package.json
COPY packages/narrata/web/dist packages/narrata/web/dist
WORKDIR /app/services/choice-graph
COPY services/choice-graph/package.json services/choice-graph/bun.lock ./
RUN bun install --production --frozen-lockfile
COPY services/choice-graph/src ./src
COPY services/choice-graph/db ./db
ENV NARRATA_CHOICE_GRAPH_HOST=0.0.0.0
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD ["bun", "-e", "const r = await fetch('http://127.0.0.1:' + (process.env.NARRATA_CHOICE_GRAPH_PORT ?? '8080') + '/health/ready'); process.exit(r.ok ? 0 : 1)"]
USER node
ENTRYPOINT ["bun", "run"]
CMD ["src/server.ts"]
