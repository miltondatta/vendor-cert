#!/usr/bin/env bash
# Usage: ./assemble.sh p01 [p02 ...] — assembles build/<page> from shared + pages/<page>
set -e
root="$(cd "$(dirname "$0")" && pwd)"
for p in "$@"; do
  d="$root/build/$p"; rm -rf "$d"; mkdir -p "$d/src/components/generated/vcs"
  cp "$root/shared/index.css" "$d/src/index.css"
  cp "$root"/shared/vcs/*.tsx "$d/src/components/generated/vcs/"
  cp -r "$root/pages/$p/." "$d/src/components/generated/"
  # INCLUDE lists other page folders (e.g. m2/market) to copy in alongside this page
  if [ -f "$d/src/components/generated/INCLUDE" ]; then
    while read -r inc; do [ -n "$inc" ] && cp -r "$root/pages/$inc" "$d/src/components/generated/"; done < "$d/src/components/generated/INCLUDE"
    rm "$d/src/components/generated/INCLUDE"
  fi
done
