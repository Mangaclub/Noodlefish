#!/usr/bin/env sh
# Startet Noodlefish Studio (baut die App beim ersten Mal).
set -e
cd "$(dirname "$0")"
BIN="studio/target/release/noodlefish-studio"
if [ ! -x "$BIN" ]; then
  echo "Baue Noodlefish Studio - das dauert beim ersten Mal ein paar Minuten ..."
  cargo build --release --manifest-path studio/Cargo.toml
fi
exec "$BIN"
