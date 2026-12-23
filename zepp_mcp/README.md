# Zepp MCP (Home Assistant local add-on)

Wraps https://github.com/aryarfani/zepp-cloud-mcp (unofficial, AGPL-3.0) so it runs on Home Assistant OS.
Data (SQLite sync + OAuth state) lives in the add-on's /data and is included in HA backups.

Endpoints on 127.0.0.1:8788 inside the container, relayed to `http://local-zepp-mcp:8789` on the internal add-on network (for Cloudflared) — `/mcp` (Claude connector), `/dashboard`, `/health`.

## How it runs

- The upstream TypeScript is bundled into one `server.mjs` with esbuild when the image is built, and run with plain `node` (no tsx at runtime).
- `addon/preload.mjs` is loaded into that process: it runs the relay to port 8789 and logs `[addon] memory rss=… heap=… external=… buffers=…` every hour.
- Node's heap is capped at `memory_limit_mb` (default 256). If memory really leaks the server stops with "heap out of memory" (exit 134) instead of filling the Pi's RAM and swap.
- `run.sh` notices when the server stops without being asked (or the container was killed) and records it in `/data/crashes.json`. From the second time in 24 hours it posts a Home Assistant notification ("Zepp MCP keeps restarting"). Turn on the app's **Watchdog** so Home Assistant restarts it.
