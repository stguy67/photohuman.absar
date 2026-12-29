#!/usr/bin/env bash
# Collects what goes online, for .github/workflows/pages.yml.
# tools/collect_site.sh OUT COMMIT [OLD_FOLDER OLD_COMMIT]: OUT is made new. OLD_FOLDER holds the files of the release that is online now.
# Everything the app loads lies in a folder named after its commit, and index.html points there. Browsers keep files for ten minutes, so with fixed addresses a returning visitor could get new files mixed with old ones.
# The release before stays too: a page that is still open, or an index.html that a browser has kept, goes on finding its own files.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd); out=$1; new=$2
[ ! -e "$out" ] || { echo "$out exists already"; exit 1; }
app() { # FROM TO
  mkdir -p "$2/docs" "$2/tools/blender"; (cd "$1" && cp -r LICENSE assets css src vendor "$2/"; cp docs/CREDITS.md "$2/docs/"; cp -r docs/licenses "$2/docs/"; cp tools/blender/photohuman_import.py "$2/tools/blender/") # the dialog "Save as 3D model" links to the add-on
}
mkdir -p "$out/docs/media" "$out/tools/blender"; out=$(cd "$out" && pwd)
app "$here" "$out/v-$new"
if [ -n "${3:-}" ] && [ "$4" != "$new" ]; then app "$(cd "$3" && pwd)" "$out/v-$4" || echo "::warning::the release before is not complete"; fi # never a reason to stop a new one
sed "s|<head>|<head><base href=\"v-$new/\">|" "$here/index.html" > "$out/index.html"; grep -q "<base href=\"v-$new/\">" "$out/index.html"
# What others link to keeps its address.
cp "$here/LICENSE" "$out/"; cp -r "$here/docs/CREDITS.md" "$here/docs/licenses" "$out/docs/"; cp "$here/tools/blender/photohuman_import.py" "$out/tools/blender/"
cp "$here"/docs/media/*.mp4 "$out/docs/media/" # GitHub does not play videos of this size, the site does
du -sh "$out"
