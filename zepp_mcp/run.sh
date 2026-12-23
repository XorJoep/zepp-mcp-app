#!/bin/sh
set -e
# Turn the add-on options (/data/options.json) into the env vars the server expects.
eval "$(node -e '
const o = require("/data/options.json");
const q = v => "\x27" + String(v).replace(/\x27/g, "\x27\\\x27\x27") + "\x27";
const env = {
  ZEPP_APP_TOKEN: o.zepp_app_token,
  ZEPP_USER_ID: o.zepp_user_id,
  ZEPP_REGION_HOST: o.zepp_region_host,
  USER_TIMEZONE: o.timezone,
  MCP_SECRET: o.mcp_secret,
  OAUTH_OWNER_PASSWORD: o.owner_password,
  OAUTH_ISSUER: o.public_url,
  PORT: o.port,
  SYNC_ENABLED: o.sync_enabled,
  SYNC_BACKFILL_DAYS: o.sync_backfill_days,
};
for (const [k, v] of Object.entries(env)) console.log("export " + k + "=" + q(v));
')"
if [ "${#OAUTH_OWNER_PASSWORD}" -lt 16 ]; then
  echo "[addon] owner_password must be at least 16 characters (needed for the Claude connector login)"; exit 1
fi
if [ "${#MCP_SECRET}" -lt 24 ]; then
  echo "[addon] mcp_secret must be at least 24 random characters"; exit 1
fi
export ZEPP_DB_PATH=/data/zepp.db
export OAUTH_STORE_PATH=/data/oauth-store.json
export NODE_NO_WARNINGS=1
node /relay.js &
echo "[addon] starting zepp-cloud-mcp, public URL $OAUTH_ISSUER"
exec tsx src/server-node.ts
