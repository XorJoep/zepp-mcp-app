# Zepp MCP (Home Assistant local add-on)

Wraps https://github.com/aryarfani/zepp-cloud-mcp (unofficial, AGPL-3.0) so it runs on Home Assistant OS.
Data (SQLite sync + OAuth state) lives in the add-on's /data and is included in HA backups.

Endpoints on 127.0.0.1:8788 inside the container, relayed to `http://local-zepp-mcp:8789` on the internal add-on network (for Cloudflared) — `/mcp` (Claude connector), `/dashboard`, `/health`.
