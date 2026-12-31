# Zepp MCP app for Home Assistant

A Home Assistant app repository with one app, in `zepp_mcp/`; see `zepp_mcp/README.md`.

## Install

In Home Assistant: Settings → Apps → Install app → ⋮ → Repositories, add `https://github.com/XorJoep/zepp-mcp-app`, then install **Zepp MCP** and fill in its configuration.

## Release

Bump `version` in `zepp_mcp/config.yaml` with every change and merge to `main`. Home Assistant then offers the update; it builds the image on the device.

`deploy.sh` is the old way: it installs a separate *local* copy of the app over SSH, with its own data. Don't use it next to the repository install.
