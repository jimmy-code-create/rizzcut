@echo off
:: RizzCut — open the local server and the app.
:: Requires Python 3 (no other dependencies).

set HOST=localhost
set PORT=3000

echo Serving Motion at http://%HOST%:%PORT%/index.html
python -m http.server %PORT% --bind %HOST%
