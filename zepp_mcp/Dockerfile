FROM node:22-bookworm-slim

# Pinned upstream commit (2026-10-21). Bump deliberately, not implicitly.
ARG ZEPP_MCP_REF=c26680ef0c0506fb932d2fb8afa0866e721d6494

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates \
 && git clone https://github.com/aryarfani/zepp-cloud-mcp.git /app \
 && cd /app && git checkout "$ZEPP_MCP_REF" && rm -rf .git \
 && npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
 && npm install -g tsx@4.23.13 --no-audit --no-fund \
 && npm cache clean --force \
 && apt-get purge -y git && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*

COPY run.sh /run.sh
COPY relay.js /relay.js
RUN chmod +x /run.sh
WORKDIR /app
CMD ["/run.sh"]
