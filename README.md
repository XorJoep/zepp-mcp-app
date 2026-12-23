# Zepp MCP app for Home Assistant

The local Home Assistant app in `zepp_mcp/`; see `zepp_mcp/README.md`.

Deploy with `./deploy.sh` (set `ZEPP_HOST=root@<pi address>` if `homeassistant.local` doesn't resolve). It copies `zepp_mcp/` to `/local_apps/zepp_mcp` on the Pi and has Home Assistant rebuild the app. Bump `version` in `zepp_mcp/config.yaml` with every change.
