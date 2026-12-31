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
  PUBLISH_STEPS: o.publish_steps !== false,
  MEMORY_LIMIT_MB: o.memory_limit_mb || 256,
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

# A marker that only a clean stop removes: if it is still there from this boot, the
# container was killed from outside (for example by the kernel when memory ran out).
marker=/data/running
boot=$(cat /proc/sys/kernel/random/boot_id)
if [ -f "$marker" ] && [ "$(cat "$marker")" = "$boot" ]; then
  node /addon/notify.mjs unclean "container was killed"
fi
echo "$boot" > "$marker"

echo "[addon] starting zepp-cloud-mcp, public URL $OAUTH_ISSUER, heap cap ${MEMORY_LIMIT_MB}MB"
node --max-old-space-size="$MEMORY_LIMIT_MB" --import /addon/preload.mjs /app/server.mjs &
child=$!
stop() { kill -TERM "$child" 2>/dev/null; wait "$child"; rm -f "$marker"; exit 0; }
trap stop TERM INT
set +e
wait "$child"
code=$?
set -e
# The server stopped on its own: record it, maybe notify, and exit non-zero so the watchdog restarts it.
rm -f "$marker"
node /addon/notify.mjs "exit $code"
[ "$code" -eq 0 ] && code=1
exit "$code"
