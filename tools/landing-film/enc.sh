#!/bin/sh
# enc.sh wide|tall|story : frames on pure white -> film, first and last picture
cd $(dirname $0); W=$(cd ../../web && pwd); O=$W/public/film; mkdir -p $O
case $1 in wide) n=voice-wide; a="-itsoffset 0.22 -i $W/public/demo/tone/right.wav -map 1:a -c:a aac -b:a 96k -ac 1"; q=18;; tall) n=voice-tall; a="-itsoffset 0.22 -i $W/public/demo/tone/right.wav -map 1:a -c:a aac -b:a 96k -ac 1"; q=18;; story) n=story; a=""; q=18; edge=",drawbox=c=white:t=6";; esac
S=$(python3 -c "from PIL import Image;print('%dx%d'%Image.open('f_$1/0000.png').size)")
F="color=white:s=$S:r=25[b];[0:v]format=rgba[f];[b][f]overlay=shortest=1:format=gbrp,lutrgb=r='min(255,val*1.02)':g='min(255,val*1.02)':b='min(255,val*1.02)'$edge,scale=trunc(iw/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv,format=yuv420p"
ffmpeg -y -v error -framerate 25 -i f_$1/%04d.png $a -filter_complex "$F[v]" -map "[v]" -c:v libx264 -profile:v high -preset slow -crf $q -g 25 -force_key_frames 0,2.04,3.96 -bf 2 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -movflags +faststart $O/$n.mp4
ffmpeg -y -v error -i $O/$n.mp4 -c:v libvpx-vp9 -crf 26 -b:v 0 -g 25 -row-mt 1 -cpu-used 3 -c:a libopus -b:a 64k $O/$n.webm
python3 still.py $1 $n $O
ls -la $O/$n*
