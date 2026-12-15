#!/bin/sh
# The original score measures -11.29 LUFS-I. Use a linear trim to preserve
# dynamics and leave headroom for AAC on playback.
set -eu
cd "$(dirname "$0")/.."
mkdir -p .render dist/assets/audio
ffmpeg -y -v error -i .render/passage.wav -af volume=-2.8dB -ar 48000 -c:a pcm_s24le .render/score.wav
ffmpeg -y -v error -i .render/orbit.wav -af volume=-2dB -ar 48000 -c:a libmp3lame -b:a 160k -metadata title="Orbit" -metadata album="Voyager" dist/assets/audio/orbit.mp3
