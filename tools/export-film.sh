#!/usr/bin/env bash
# Encode the lossless capture and original score.
# MODE can be social, web, both, tour, tour-web or tour-master. Override MASTER, PLAYER or FRAMES to make a separate edition.
set -euo pipefail
cd "$(dirname "$0")/.."
mode=${1:-both}
case "$mode" in
  social|web|both)
    frames=${FRAMES:-.render/frames}
    master=${MASTER:-.render/Voyager-1.mp4}
    player=${PLAYER:-dist/assets/voyager.mp4}
    count=2160
    name='How far is Voyager 1?'
    [[ -s .render/score.wav ]] || { echo 'Run tools/export-audio.sh first.' >&2; exit 1; }
    ;;
  tour|tour-web|tour-master)
    frames=${FRAMES:-.render/journey-frames}
    master=${MASTER:-.render/Voyager-Journey.mp4}
    player=${PLAYER:-dist/assets/journey.mp4}
    count=3600
    name='Voyager — A Journey of Scale'
    [[ -s .render/journey.wav ]] || { echo 'Run python3 tools/tour-score.py first.' >&2; exit 1; }
    node tools/tour-captions.mjs
    ;;
  *) echo 'Choose social, web, both, tour, tour-web or tour-master.' >&2; exit 2 ;;
esac
for (( i=0; i<count; ++i )); do
  printf -v frame '%s/f%05d.png' "$frames" "$i"
  if [[ ! -s $frame ]]; then echo "Missing frame $frame" >&2; exit 1; fi
done

description='From Cape Canaveral to the observable universe. Voyager 1 distance estimated for 2026-12-15 UTC using JPL Horizons.'
credits='Nearby star data from ESA Gaia and DPAC. Spacecraft, sky and imagery from NASA, JPL-Caltech, NASA SVS, LRO/ASU, GALEX and R. Hurt (SSC/Caltech). Planet textures adapted from Solar System Scope (https://www.solarsystemscope.com/textures/) under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Original score and visualization for Voyager.'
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

if [[ $mode == tour* ]]; then
  input=(-framerate 30 -start_number 0 -i "$frames/f%05d.png" -i .render/journey.wav
         -i .render/journey.vtt -f ffmetadata -i .render/journey.ffmeta)
  # Chapter times round to milliseconds. Bias by 1 ms so FFmpeg picks
  # the first frame of the new cue even if its timestamp rounded up.
  picture=(-map 0:v -map_chapters 3 -t 120 "${color[@]}" "${v[@]}"
           -level:v 4.1 -g 60 -force_key_frames:v chapters-0.001)
  finish=(-map 1:a -map 2:s -af volume=-0.5dB "${a[@]}" -c:s mov_text
          -metadata:s:s:0 language=eng -disposition:s:0 0 "${tag[@]}")
  if [[ $mode != tour-master ]]; then
    # Two-pass allocation favors busy star fields while keeping a full
    # 1080p file below the GitHub per-file limit. Publish atomically.
    mkdir -p "$(dirname "$player")"
    web=(-b:v 5480k -maxrate 12500k -bufsize 21500k -passlogfile .render/tour-web)
    ffmpeg "${base[@]}" "${input[@]}" "${picture[@]}" "${web[@]}" -pass 1 -an -sn -f null /dev/null
    ffmpeg "${base[@]}" "${input[@]}" "${picture[@]}" "${web[@]}" -pass 2 \
      "${finish[@]}" -b:a 192k -f mp4 "$player.part"
    mv "$player.part" "$player"
    cp .render/journey.vtt "$(dirname "$player")/journey.vtt"
    echo "Site journey saved to $player"
  fi
  if [[ $mode != tour-web ]]; then
    mkdir -p "$(dirname "$master")"
    ffmpeg "${base[@]}" "${input[@]}" "${picture[@]}" -crf 15 -maxrate 32M -bufsize 48M \
      "${finish[@]}" -b:a 256k "$master"
    echo "Widescreen master saved to $master"
  fi
  exit 0
fi
if [[ $mode != web ]]; then
  mkdir -p "$(dirname "$master")"
  ffmpeg "${base[@]}" -framerate 60 -start_number 0 -i "$frames/f%05d.png" -i .render/score.wav \
    -map 0:v -map 1:a -t 36 "${color[@]}" "${v[@]}" -level:v 4.2 -g 120 -crf 15 -maxrate 36M -bufsize 56M \
    "${a[@]}" -b:a 256k "${tag[@]}" "$master"
  echo "Social export saved to $master"
fi
if [[ $mode != social ]]; then
  mkdir -p "$(dirname "$player")"
  # Give the fast-moving, star-filled frames more of the total download budget.
  # Read the even original frames directly to avoid a generation of quality loss.
  input=(-framerate 30 -pattern_type glob -i "$frames/f????[02468].png")
  web=("${color[@]}" "${v[@]}" -level:v 4.1 -g 60 -b:v 4670k -maxrate 9800k -bufsize 14800k -passlogfile .render/web)
  ffmpeg "${base[@]}" "${input[@]}" -map 0:v -t 36 "${web[@]}" -pass 1 -an -f null /dev/null
  ffmpeg "${base[@]}" "${input[@]}" -i .render/score.wav -map 0:v -map 1:a -t 36 "${web[@]}" -pass 2 \
    "${a[@]}" -b:a 160k "${tag[@]}" "$player"
  echo "Web export saved to $player"
fi
