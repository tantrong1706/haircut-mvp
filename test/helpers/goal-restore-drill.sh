#!/usr/bin/env bash
# Offline-only: disposable project ID and temporary snapshot, no production copy/import.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cp "$root/firebase/firestore.rules" "$root/firebase/firestore.indexes.json" "$tmp/"
cat > "$tmp/firebase.json" <<'CONFIG'
{"firestore":{"rules":"firestore.rules","indexes":"firestore.indexes.json"},"emulators":{"firestore":{"host":"127.0.0.1","port":18080},"hub":{"host":"127.0.0.1","port":18400},"logging":{"host":"127.0.0.1","port":18500},"ui":{"enabled":false},"singleProjectMode":true}}
CONFIG
cd "$tmp"
fixture="$root/test/helpers/goal-restore-fixture.mjs"
# Explicit project and loopback host are verified by the fixture before any request.
npx --yes firebase-tools@15.35.0 emulators:exec --config "$tmp/firebase.json" \
  --project demo-ch-hair-recovery --only firestore --export-on-exit="$tmp/snapshot" \
  "node '$fixture' seed"
test -f "$tmp/snapshot/firebase-export-metadata.json"
npx --yes firebase-tools@15.35.0 emulators:exec --config "$tmp/firebase.json" \
  --project demo-ch-hair-recovery --only firestore --import="$tmp/snapshot" \
  "node '$fixture' verify"
