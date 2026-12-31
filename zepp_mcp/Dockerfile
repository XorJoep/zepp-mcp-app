FROM node:22-bookworm-slim AS build

# Pinned upstream commit (2026-10-21). Bump deliberately, not implicitly.
ARG ZEPP_MCP_REF=c26680ef0c0506fb932d2fb8afa0866e721d6494

COPY patches /patches
COPY src /addon-src

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates \
 && git clone https://github.com/aryarfani/zepp-cloud-mcp.git /src \
 && cd /src && git checkout "$ZEPP_MCP_REF" \
 && git apply --verbose /patches/*.patch \
 && cp /addon-src/ha-steps.ts src/ \
 && npm ci --omit=dev --ignore-scripts --no-audit --no-fund

# Compile once here instead of running tsx (a second node process plus esbuild) at every start.
WORKDIR /src
RUN npx --yes esbuild@0.25.12 src/server-node.ts --bundle --platform=node --target=node22 \
      --format=esm --outfile=/out/server.mjs \
      --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" \
 && npx --yes esbuild@0.25.12 src/ha-steps.ts --bundle --platform=node --target=node22 \
      --format=esm --outfile=/out/ha-steps.mjs \
 && cp LICENSE /out/LICENSE

FROM node:22-bookworm-slim
COPY --from=build /out /app
COPY run.sh /run.sh
COPY addon /addon
RUN chmod +x /run.sh
WORKDIR /app
CMD ["/run.sh"]
