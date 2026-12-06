#!/usr/bin/env bash
# Generate PNG exports from the canonical SVG source.
# Requires: rsvg-convert (librsvg)
# Usage: ./scripts/generate-icons.sh

set -euo pipefail

SVG_SOURCE="extension/icons/icon-source.svg"
OUT_DIR="extension/icons"

if ! command -v rsvg-convert >/dev/null 2>&1; then
  echo "Error: rsvg-convert not found. Install librsvg (e.g., 'apt install librsvg2-bin' or 'brew install librsvg')." >&2
  exit 1
fi

if [[ ! -f "$SVG_SOURCE" ]]; then
  echo "Error: Source SVG not found at $SVG_SOURCE" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"

for size in 16 32 48 128; do
  out="$OUT_DIR/icon-${size}.png"
  rsvg-convert -w "$size" -h "$size" "$SVG_SOURCE" -o "$out"
  echo "Generated $out ($(file "$out" | cut -d: -f2 | xargs))"
done

echo "All PNGs generated from $SVG_SOURCE"