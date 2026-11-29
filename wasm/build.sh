#!/usr/bin/env bash
# Build espeak-ng 1.51 (the version Debian/Ubuntu ship, which the Python
# version of Vietify phonemizes with) to WebAssembly, plus trimmed data files (not preloaded).
#
# Needs: git, autoconf, automake, libtool, make, an installed espeak-ng 1.51
# (only for its espeak-ng-data directory). Downloads emsdk + espeak-ng sources
# into $WORK (default ~/.cache/vietify-wasm). Output: ../public/espeak/
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
# Not inside the repo: its package.json says "type": "module", and node then runs the
# extensionless programs of configure's checks as ES modules and fails.
WORK="${WORK:-${XDG_CACHE_HOME:-$HOME/.cache}/vietify-wasm}"
DATA_SRC="${ESPEAK_DATA:-/usr/lib/x86_64-linux-gnu/espeak-ng-data}"
OUT="$HERE/../public/espeak"
EMSDK_VERSION=3.1.74
ESPEAK_TAG=1.51

mkdir -p "$WORK" "$OUT"
cd "$WORK"
[ -d emsdk ] || git clone --depth 1 https://github.com/emscripten-core/emsdk.git
./emsdk/emsdk install "$EMSDK_VERSION" >/dev/null && ./emsdk/emsdk activate "$EMSDK_VERSION" >/dev/null
EMSDK_QUIET=1 source ./emsdk/emsdk_env.sh >/dev/null
[ -d espeak-ng ] || git clone --depth 1 --branch "$ESPEAK_TAG" https://github.com/espeak-ng/espeak-ng.git

cd espeak-ng
if [ ! -f config.h ]; then
  ./autogen.sh
  emconfigure ./configure --without-async --without-mbrola --without-sonic \
    --without-pcaudiolib --without-klatt --without-speechplayer \
    --disable-shared --enable-static
fi

SRCS="$(ls src/ucd-tools/src/*.c)
$(for f in compiledata compiledict dictionary encoding error espeak_api ieee80 intonation mnemonics numbers readclause phoneme phonemelist setlengths soundicon spect speech ssml synthdata synthesize synth_mbrola translate tr_languages voices wavegen; do echo src/libespeak-ng/$f.c; done)"

# Trimmed data: the tables and the dictionaries + voices of the languages eSpeak phonemizes.
# One file per entry of data-groups.json under ../public/espeak/data/, so the browser loads the
# base tables plus only the language it needs (js/espeak/engine.js). Mandarin, Japanese and Korean
# are not here: they are read from pinyin / Hepburn / Hangul, and have no offline voice.
DATA="$OUT/data"
rm -rf "$DATA" "$OUT/espeak.data"; mkdir -p "$DATA"
python3 - "$HERE/data-groups.json" "$DATA_SRC" "$DATA" <<'PY'
import json, shutil, sys
from pathlib import Path
groups, src, dst = json.load(open(sys.argv[1])), Path(sys.argv[2]), Path(sys.argv[3])
for files in groups.values():
    for name in files:
        (dst / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(src / name, dst / name)
shutil.copy(sys.argv[1], dst / "groups.json")
PY

emcc -O2 -I. -Isrc/include -Isrc/ucd-tools/src/include -Isrc/libespeak-ng \
  -DHAVE_CONFIG_H -DPATH_ESPEAK_DATA='"/espeak-ng-data"' \
  $SRCS "$HERE/vietify_espeak.c" -o "$OUT/espeak.js" \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sEXPORT_NAME=createEspeak \
  -sENVIRONMENT=web,worker,node -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 \
  -sEXPORTED_RUNTIME_METHODS=ccall,cwrap,FS,UTF8ToString,HEAP16 \
  -sFILESYSTEM=1 -sSINGLE_FILE=0
echo "built -> $OUT"
