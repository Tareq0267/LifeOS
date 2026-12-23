#!/bin/sh
# LIFE.OS for macOS / Linux: starts the server if needed and opens the dashboard window.
# Same as `npm start`. Pass --browser for a normal tab, --no-window for just the server.
cd "$(dirname "$0")" || exit 1
exec node scripts/launch.js "$@"
