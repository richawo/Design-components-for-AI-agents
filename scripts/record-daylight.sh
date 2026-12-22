#!/bin/zsh
# Records the light editions a card plays while the site is light. Skips what exists, so it can be run again.
#   node scripts/list-daylight.mjs | xargs -P 3 -n 6 scripts/record-daylight.sh
# Each argument is "original:<slug>" or "glass:<slug>". PREVIEW_BASE picks the dev server.
export PATH=$HOME/.nvm/versions/node/v24.11.1/bin:$PATH
cd "${0:A:h}/.." || exit 1
mkdir -p test-results/daylight public/previews/light public/style-previews/glass/v1/light
for job in "$@"; do
  style=${job%%:*} slug=${job#*:}
  [ $style = glass ] && folder=public/style-previews/glass/v1/light || folder=public/previews/light
  [ -s $folder/$slug.mp4 -a -s $folder/$slug.webp ] && continue
  log=test-results/daylight/$style-$slug.log
  run() { perl -e 'alarm 260; exec @ARGV' node scripts/with-dev-license.mjs node scripts/record-demos.mjs --visual-style=$style --surface=light --crf=22 "$@" $slug > $log 2>&1; }
  # Real audio and video keep their own clock, which cannot be stepped.
  DFA_NATIVE_GL=1 run --frame-stepped --frame-step-fps=30 || { grep -q "require real-time capture" $log && DFA_NATIVE_GL=1 run } && echo "ok $job" >> test-results/daylight/done.txt || echo "FAIL $job" >> test-results/daylight/done.txt
done
