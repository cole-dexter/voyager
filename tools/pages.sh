#!/usr/bin/env bash
# Publish the committed site without exposing other files or rewriting history.
set -euo pipefail
cd "$(dirname "$0")/.."
remote=${1:-origin}
git fetch "$remote" main
git diff --quiet main FETCH_HEAD || { echo 'Push main first.' >&2; exit 1; }
parent=()
if git ls-remote --exit-code "$remote" refs/heads/gh-pages >/dev/null; then
  git fetch "$remote" gh-pages
  parent=(-p "$(git rev-parse FETCH_HEAD)")
  if git diff --quiet main:dist FETCH_HEAD; then echo 'Pages is up to date.'; exit 0; fi
else
  test "$?" = 2 || exit 1
fi
rev=$(git commit-tree "$(git rev-parse main:dist)" "${parent[@]}" -m "Publish Voyager $(git rev-parse --short main)")
git push "$remote" "$rev:refs/heads/gh-pages"
