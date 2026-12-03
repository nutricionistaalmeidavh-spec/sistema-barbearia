#!/usr/bin/env bash
# Monta o vídeo vertical do anúncio no Mercado Livre a partir dos quadros gravados por capture-ml-vertical.mjs.
# Uso: scripts/montar-ml-vertical.sh <pasta-da-gravacao> <arquivo-final.mp4> [aceleracao=1.35]
# Sai em 1080x1920, 30 fps, H.264 + áudio AAC mudo (alguns envios recusam arquivo sem faixa de áudio).
set -euo pipefail
src=$1; out=$2; speed=${3:-1.35}
cd "$src"
ffmpeg -loglevel error -y -f concat -safe 0 -i quadros.txt -f lavfi -i anullsrc=r=48000:cl=stereo \
  -filter_complex "[0:v]setpts=PTS/${speed},fps=30,scale=1080:1920:flags=lanczos,setsar=1,format=yuv420p[v]" \
  -map "[v]" -map 1:a -shortest -c:v libx264 -profile:v high -level 4.1 -crf 17 -preset slow -r 30 \
  -c:a aac -b:a 128k -movflags +faststart "$out"
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,r_frame_rate -of compact "$out"
