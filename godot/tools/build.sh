#!/usr/bin/env bash
# Rebuilds the whole city from the map data. Needs Python 3.11+ and: pip install -r requirements.txt
set -euo pipefail
cd "$(dirname "$0")"; P=${PYTHON:-python3}
$P textures.py > /dev/null & $P materials.py & $P car.py & $P coupe.py & $P figures.py & $P bus.py & $P bridges.py & wait
$P ground.py & $P ground.py wide & wait
$P city.py & $P heroes.py & $P street.py & $P routes.py & wait
$P centre.py buildings & $P centre.py places & wait
$P roads.py; $P people.py
$P scene.py
