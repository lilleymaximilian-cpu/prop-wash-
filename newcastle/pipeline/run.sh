#!/usr/bin/env bash
# The whole data pipeline. Downloads are cached in data/raw, so only the first run needs the network.
set -euo pipefail
cd "$(dirname "$0")"
python3 -m pip install -q -r requirements.txt
for s in fetch fetch_lidar network textures ground buildings streets; do echo "== $s"; python3 $s.py; done
# Measure the finished surface, lay ramps over any rough join, and write the report.
measure() { (cd .. && FULL=1 npx vitest run tests/surface.test.ts > /dev/null || true); }
measure; python3 pads.py; measure; python3 pads.py more; python3 validate.py
