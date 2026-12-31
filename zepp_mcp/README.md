# Zepp MCP (Home Assistant app)

Wraps https://github.com/aryarfani/zepp-cloud-mcp (unofficial, AGPL-3.0) so it runs on Home Assistant OS.
Data (SQLite sync + OAuth state) lives in the add-on's /data and is included in HA backups.

Endpoints on 127.0.0.1:8788 inside the container, relayed to `http://d110e6db-zepp-mcp:8789` on the internal add-on network (for Cloudflared) — `/mcp` (Claude connector), `/dashboard`, `/health`.

## How it runs

- The upstream TypeScript is bundled into one `server.mjs` with esbuild when the image is built, and run with plain `node` (no tsx at runtime).
- `patches/*.patch` is applied to the pinned upstream source during the build; the build fails if a patch no longer applies. `stream-sse-responses.patch` streams response bodies instead of buffering them: upstream waited forever on `subscriptions/listen` (an SSE stream that never ends), so every abandoned stream stayed in memory and collected keepalives until the heap was full.
- `addon/preload.mjs` is loaded into that process: it runs the relay to port 8789 and logs `[addon] memory rss=… heap=… external=… buffers=…` every hour.
- Node's heap is capped at `memory_limit_mb` (default 256). If memory really leaks the server stops with "heap out of memory" (exit 134) instead of filling the Pi's RAM and swap. The cap covers the JS heap only: rss can be about twice as high.
- `run.sh` notices when the server stops without being asked (or the container was killed) and records it in `/data/crashes.json`. It then posts a Home Assistant notification ("Zepp MCP stopped unexpectedly"), from the first time: a slow leak can take days per crash. Set `CRASH_NOTIFY_AFTER` in `run.sh` to require more crashes within 24 hours. Turn on the app's **Watchdog** so Home Assistant restarts it.

## Daily steps in Home Assistant

`src/ha-steps.ts` writes Zepp's step total per day to the long-term statistic `zepp:daily_steps`, every 30 minutes, today included. Use it in a statistics graph with stat type `state`, or `change`.

- Every run re-reads the last 7 days, so steps the watch uploads late still correct the right day. After an outage it catches up, to at most 31 days back.
- Steps reach Zepp's cloud only once the watch has synced with the Zepp app.
- If Zepp rejects the token, or updates fail for 4 hours, it posts a Home Assistant notification and removes it on recovery.
- Turn it off with `publish_steps: false`.
