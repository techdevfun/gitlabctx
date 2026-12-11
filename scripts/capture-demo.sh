#!/usr/bin/env bash
# Capture a real transcript from live CLI runs. Never hand-edit the output.
set -u
cd "$(dirname "$0")/.."
npm run build >/dev/null
out="demo/transcript.txt"
: > "$out"
run() {
  echo "\$ node dist/cli.js $*" >> "$out"
  node dist/cli.js "$@" >> "$out" 2>&1
  echo "exit: $?" >> "$out"
  echo "" >> "$out"
}
echo "# gitlabctx 0.1.0 - audit the hidden AI-context block GitLab serves" >> "$out"
echo "" >> "$out"
run scan examples/exposed-work-item.html
run check examples/clean-page.html
run check examples/benign-block.html
run scan test/fixtures/recorded-work-item-2026-12-11.html
echo "\$ node dist/cli.js explain glab | head -n 8" >> "$out"
node dist/cli.js explain glab | head -n 8 >> "$out"
echo "exit: 0" >> "$out"
wc -l "$out"
