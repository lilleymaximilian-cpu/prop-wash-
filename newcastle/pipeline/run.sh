#!/usr/bin/env bash
# The whole data pipeline. Downloads are cached in data/raw, so only the first run needs the network.
set -euo pipefail
cd "$(dirname "$0")"
python3 -m pip install -q -r requirements.txt
for s in fetch network textures ground buildings streets validate; do echo "== $s"; python3 $s.py; done
