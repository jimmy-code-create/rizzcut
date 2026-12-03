#!/usr/bin/env bash
# RizzCut — open the local server and the app.
# Requires Python 3 (no other dependencies).

HOST=localhost
PORT=3000

echo "Serving Motion at http://${HOST}:${PORT}/index.html"
python3 -m http.server "$PORT" --bind "$HOST"
