#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .cache/relate-desktop work
for artifact in ai/relatedb/relate/1.6.0/relate-1.6.0-linux-x86_64.jar net/java/dev/jna/jna/5.19.1/jna-5.19.1.jar com/fasterxml/jackson/core/jackson-{core,databind}/2.23.0/placeholder com/fasterxml/jackson/core/jackson-annotations/2.23/jackson-annotations-2.23.jar; do
  if [[ "$artifact" == */placeholder ]]; then
    name=$(basename "$(dirname "$(dirname "$artifact")")")
    artifact="${artifact%/*}/$name-2.23.0.jar"
  fi
  dest=.cache/relate-desktop/${artifact##*/}
  if [[ ! -s "$dest" ]]; then curl -fsSL --retry 3 "https://repo.maven.apache.org/maven2/$artifact" -o "$dest"; fi
done
(cd .cache/relate-desktop && sha256sum -c ../../tools/relate-desktop.sha256)
cd app
./node_modules/.bin/tsx tests/inspect-month.mts
