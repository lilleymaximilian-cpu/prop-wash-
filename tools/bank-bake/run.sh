#!/bin/bash
# Works out the bank's light again. Needed after any change to the bank's shapes or colours (src/world/structures/bank.ts).
#   tools/bank-bake/run.sh [rays per dot, default 100] [fineness, default 1]
# Needs g++, and python3 with numpy and pillow (set PYTHON to use another one).
set -e
cd "$(dirname "$0")/../.."
T=${TMPDIR:-/tmp}/bank-bake; mkdir -p "$T"
g++ -O3 -march=native -std=c++17 -pthread -o "$T/bake" tools/bank-bake/bake.cpp
npx esbuild tools/bank-bake/export.ts --bundle --platform=node --define:import.meta.env='{"BASE_URL":"/","DEV":false}' --banner:js='const pretend=new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>1:k==="width"?1:pretend,set:()=>true,apply:()=>pretend,construct:()=>pretend});globalThis.document=pretend;globalThis.localStorage={getItem:()=>null,setItem(){}};globalThis.window=globalThis;' --outfile="$T/export.cjs" --log-level=error
node "$T/export.cjs" "$T/scene.bin"
"$T/bake" "$T" "${1:-100}" "${2:-1}"
"${PYTHON:-python3}" -I tools/bank-bake/joins.py "$T/scene.bin" "$T/light.bin"
[ -f public/bank/surfaces.webp ] && [ public/bank/surfaces.webp -nt tools/bank-bake/surfaces.py ] || "${PYTHON:-python3}" -I tools/bank-bake/surfaces.py public/bank/surfaces.webp
"${PYTHON:-python3}" -I - "$T" <<'E'
import shutil, sys
from PIL import Image
t = sys.argv[1]
Image.open(t + '/light.pgm').convert('RGB').save('public/bank/light.webp', quality=90, method=6)
Image.open(t + '/seen.ppm').save('public/bank/seen.webp', quality=90, method=6)
shutil.copy(t + '/light.bin', 'public/bank/light.bin')
E
ls -la public/bank
