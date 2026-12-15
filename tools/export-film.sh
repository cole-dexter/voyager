#!/usr/bin/env bash
# Encode the lossless 60 fps capture and original score.
# MODE can be social, web or both. MASTER overrides the social output path.
set -euo pipefail
cd "$(dirname "$0")/.."
master=${MASTER:-.render/Voyager-1.mp4}
player=dist/assets/voyager.mp4
mode=${1:-both}
case "$mode" in social|web|both) ;; *) echo 'Choose social, web or both.' >&2; exit 2 ;; esac
for (( i=0; i<2160; ++i )); do
  printf -v frame '.render/frames/f%05d.png' "$i"
  if [[ ! -s $frame ]]; then echo "Missing frame $frame" >&2; exit 1; fi
done
[[ -s .render/score.wav ]] || { echo 'Run tools/export-audio.sh first.' >&2; exit 1; }

name='How far is Voyager 1?'
description='From Cape Canaveral to the observable universe. Voyager 1 distance estimated for 2026-12-15 UTC using JPL Horizons.'
credits='Spacecraft, sky and imagery from NASA, JPL-Caltech, NASA SVS, LRO/ASU, GALEX and R. Hurt (SSC/Caltech). Planet textures adapted from Solar System Scope (https://www.solarsystemscope.com/textures/) under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Original score and visualization for Voyager.'
base=(-hide_banner -y -loglevel warning -stats)
color=(-vf 'scale=iw:ih:in_range=pc:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p,setsar=1,setparams=range=limited:color_primaries=bt709:color_trc=bt709:colorspace=bt709'
       -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv)
# Explicitly tag the H.264 sequence header as well as the MP4 container. Some
# FFmpeg versions inherit unspecified primaries from the RGB source images.
tag=(-metadata "title=$name" -metadata "description=$description" -metadata "comment=$credits"
     -bsf:v 'h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:video_full_range_flag=0'
     -movflags +faststart+write_colr)
v=(-c:v libx264 -preset slow -tune film -profile:v high -refs 4 -threads 4 -x264-params 'aq-mode=3:aq-strength=0.93')
a=(-c:a aac -ar 48000 -ac 2)

if [[ $mode != web ]]; then
  mkdir -p "$(dirname "$master")"
  ffmpeg "${base[@]}" -framerate 60 -start_number 0 -i .render/frames/f%05d.png -i .render/score.wav \
    -map 0:v -map 1:a -t 36 "${color[@]}" "${v[@]}" -level:v 4.2 -g 120 -crf 15 -maxrate 36M -bufsize 56M \
    "${a[@]}" -b:a 256k "${tag[@]}" "$master"
  echo "Social export saved to $master"
fi
if [[ $mode != social ]]; then
  # Give the fast-moving, star-filled frames more of the total download budget.
  # Read the even original frames directly to avoid a generation of quality loss.
  input=(-framerate 30 -pattern_type glob -i '.render/frames/f????[02468].png')
  web=("${color[@]}" "${v[@]}" -level:v 4.1 -g 60 -b:v 4670k -maxrate 9800k -bufsize 14800k -passlogfile .render/web)
  ffmpeg "${base[@]}" "${input[@]}" -map 0:v -t 36 "${web[@]}" -pass 1 -an -f null /dev/null
  ffmpeg "${base[@]}" "${input[@]}" -i .render/score.wav -map 0:v -map 1:a -t 36 "${web[@]}" -pass 2 \
    "${a[@]}" -b:a 160k "${tag[@]}" "$player"
  echo "Web export saved to $player"
fi
