#!/bin/sh
# Install this version of the app on the Home Assistant machine: copy zepp_mcp/ to
# /local_apps/zepp_mcp and have Home Assistant build and start it. The app's data
# (/data: options, SQLite sync, OAuth state) is not touched. Needs an SSH key that
# the "Terminal & SSH" app accepts.
set -eu
host=${ZEPP_HOST:-root@homeassistant.local}
cd "$(dirname "$0")/zepp_mcp"
tar -cz . | ssh -o ConnectTimeout=10 "$host" '
    set -e
    d=/local_apps/zepp_mcp
    rm -rf "$d.new" && mkdir "$d.new" && tar -C "$d.new" -xz
    rm -rf "$d" && mv "$d.new" "$d"
    ha store reload >/dev/null
    ha apps info local_zepp_mcp | grep -q "^update_available: true" &&
        ha apps update local_zepp_mcp || ha apps rebuild local_zepp_mcp
    ha apps info local_zepp_mcp | grep -E "^(version|state|watchdog):"'
