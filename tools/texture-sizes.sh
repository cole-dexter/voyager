#!/bin/sh
# Lower texture memory use on narrow displays and low-capacity GPUs.
set -eu
cd "$(dirname "$0")/../dist/assets/images"
mkdir -p compact
for name in day clouds night sky moon spiral andromeda; do
  size=2048
  case "$name" in
    moon|spiral|andromeda) size=1536 ;;
  esac
  magick "$name.jpg" -resize "${size}x${size}>" -strip -sampling-factor 4:2:0 -quality 91 -interlace Plane "compact/$name.jpg"
done
