#!/usr/bin/env bash
#
# Munta el vídeo de demostració a partir del que ha gravat `grabar.js`.
#
#   bash video/muntar.sh
#
# Cadena:
#   1. Dibuixa els rètols (PNG fets amb Chromium: aquest ffmpeg no porta
#      `drawtext` i el muntatge hi petava).
#   2. Genera la narració amb un sintetitzador de veu neuronal (edge-tts, veu
#      catalana ca-ES-EnricNeural) i en mesura la durada real amb ffprobe.
#      **La veu mana**: si un bloc de narració dura 24 s, la seva imatge
#      dura 24 s.
#   3. Per a cada bloc, agafa el tros de gravació que li toca (segons els
#      marcadors d'`escenes.json`) o el cartell que demani el guió.
#   4. Concatena, hi posa la veu i els rètols d'entrada i de final.
#   5. COMPROVA el resultat: que el flux de VÍDEO duri el mateix que el so i
#      que hi hagi imatge fins al final, i deixa fotogrames repartits per tota
#      la durada a `sortida/mostres/` per poder-los mirar.
#
# El pas 5 no és paranoia: hi va haver una versió que deia que durava 4:17 i
# només tenia 98 segons d'imatge, perquè un `-c copy` havia enganxat trossos
# amb paràmetres diferents. El registre deia que tot havia anat bé.
#
# Nota de velocitat: es codifica amb `-preset veryfast`. La imatge d'origen
# són tres fotogrames per segon repetits fins a vint-i-cinc —x264 els menja
# sense despentinar-se— i aquesta màquina va carregada: amb `medium`, cada
# tall de vint segons trigava dos minuts i el muntatge sencer, mitja hora.
#
# Requisits: ffmpeg i un entorn de Python amb edge-tts.
#   python3 -m venv ~/.venv-tts && ~/.venv-tts/bin/pip install edge-tts

set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ARREL="$(dirname "$AQUI")"
SORTIDA="$AQUI/sortida"
NARRACIO="$AQUI/narracio"
TREBALL="$SORTIDA/treball"

VEU="${CV_VEU:-ca-ES-EnricNeural}"
VELOCITAT="${CV_VELOCITAT:-+8%}"
EDGE_TTS="${CV_EDGE_TTS:-$HOME/.venv-tts/bin/edge-tts}"
AMPLE=1600
ALT=1000
FPS=25

roig()  { printf '\033[31m%s\033[0m\n' "$*"; }
verd()  { printf '\033[32m%s\033[0m\n' "$*"; }
info()  { printf '  %s\n' "$*"; }

command -v ffmpeg >/dev/null || { roig "falta ffmpeg"; exit 1; }
[ -x "$EDGE_TTS" ] || { roig "falta edge-tts a $EDGE_TTS (mira la capçalera d'aquest fitxer)"; exit 1; }
[ -f "$SORTIDA/escenes.json" ] || { roig "no hi ha gravació: executa primer 'node video/grabar.js'"; exit 1; }

mkdir -p "$NARRACIO" "$TREBALL"
rm -f "$TREBALL"/*.mp4 "$TREBALL"/llista.txt "$TREBALL"/durades.tsv "$TREBALL"/talls.tsv 2>/dev/null || true

echo
echo "  MUNTATGE DEL VÍDEO — CODI VERMELL"
echo "  $(printf '─%.0s' {1..62})"
info "veu: $VEU a $VELOCITAT"

# ----------------------------------------------------------------- 1. rètols
info "dibuixant els rètols…"
if ! node "$AQUI/retols.js" "$TREBALL"; then
  roig "no s'han pogut generar els rètols; el muntatge s'atura"
  roig "la gravació es conserva a $SORTIDA: es pot reprendre amb 'bash video/muntar.sh'"
  exit 1
fi

# --------------------------------------------------------------- 2. narració
info "generant la narració…"
node "$AQUI/narracio-a-text.js" > "$TREBALL/blocs.tsv"

# ffmpeg es menja el `stdin` del bucle: per això `-nostdin` i llegir del
# descriptor 3. Sense això, el `while read` es quedava amb una línia de tres.
while IFS=$'\t' read -r -u 3 ID TEXT; do
  MP3="$NARRACIO/$ID.mp3"
  if [ ! -f "$MP3" ] || [ "$AQUI/narracio.js" -nt "$MP3" ]; then
    "$EDGE_TTS" --voice "$VEU" --rate "$VELOCITAT" --text "$TEXT" --write-media "$MP3" >/dev/null
  fi
  DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$MP3")
  printf '%s\t%s\n' "$ID" "$DUR" >> "$TREBALL/durades.tsv"
  info "  $(printf '%-14s' "$ID") ${DUR%.*}s"
done 3< "$TREBALL/blocs.tsv"

TOTAL=$(LC_ALL=C awk -F'\t' '{s+=$2} END{printf "%.1f", s}' "$TREBALL/durades.tsv")
info "durada total de la narració: ${TOTAL}s"

# Tota la veu en una sola pista.
: > "$TREBALL/veu.txt"
while IFS=$'\t' read -r -u 3 ID _; do
  echo "file '$NARRACIO/$ID.mp3'" >> "$TREBALL/veu.txt"
done 3< "$TREBALL/durades.tsv"
ffmpeg -y -v error -nostdin -f concat -safe 0 -i "$TREBALL/veu.txt" -c:a aac -b:a 160k "$TREBALL/veu.m4a"

# -------------------------------------------------- 3. la imatge de cada bloc
info "tallant…"
node "$AQUI/talls.js" "$TREBALL/durades.tsv" > "$TREBALL/talls.tsv"

N=0
while IFS=$'\t' read -r -u 3 ID FONT INICI OBJECTIU DISPONIBLE; do
  N=$((N+1))
  DESTI="$TREBALL/$(printf '%02d' "$N")-$ID.mp4"
  MENA="${FONT%%:*}"
  QUE="${FONT#*:}"

  if [ "$MENA" = "retol" ]; then
    # Un cartell: dura el que dura la veu, amb entrada i sortida foses perquè
    # no entri de cop després d'una escena de joc.
    SURT=$(LC_ALL=C awk -v d="$OBJECTIU" 'BEGIN{printf "%.2f", (d-0.6>0)?d-0.6:0}')
    ffmpeg -y -v error -nostdin -loop 1 -t "$OBJECTIU" -i "$TREBALL/$QUE.png" \
      -vf "fps=${FPS},fade=t=in:st=0:d=0.5,fade=t=out:st=${SURT}:d=0.5,format=yuv420p" \
      -an -c:v libx264 -preset veryfast -crf 20 "$DESTI"
  else
    # Un tros de la gravació. Si no arriba a cobrir la narració, es congela
    # l'últim fotograma la resta del temps: val més una pausa que perdre veu.
    #
    # LC_ALL=C obligatori: amb la configuració catalana, awk escriu el decimal
    # amb COMA («21,5») i ffmpeg llegeix la coma com a separador de filtres
    # («No such filter: '5'»). Val per a tots els números que acaben dins d'un
    # filtre d'ffmpeg.
    EXTRA=$(LC_ALL=C awk -v a="$OBJECTIU" -v b="$DISPONIBLE" 'BEGIN{d=a-b; printf "%.2f", (d>0.05)?d:0}')
    if [ "$EXTRA" = "0.00" ]; then CONGELA=""; else CONGELA=",tpad=stop_mode=clone:stop_duration=$EXTRA"; fi
    ffmpeg -y -v error -nostdin -ss "$INICI" -t "$DISPONIBLE" -i "$SORTIDA/$QUE.webm" \
      -vf "scale=${AMPLE}:${ALT}:force_original_aspect_ratio=decrease,pad=${AMPLE}:${ALT}:(ow-iw)/2:(oh-ih)/2:color=0x070b0a,fps=${FPS}${CONGELA}" \
      -an -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p "$DESTI"
  fi

  REAL=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$DESTI")
  info "  $(printf '%-14s' "$ID") ${REAL%.*}s / ${OBJECTIU%.*}s  ($FONT$([ "${EXTRA:-0.00}" != "0.00" ] && echo ", congelat ${EXTRA}s"))"
  EXTRA="0.00"
  echo "file '$DESTI'" >> "$TREBALL/llista.txt"
done 3< "$TREBALL/talls.tsv"

# -------------------------------------------------------------- 4. concatenar
info "concatenant…"
ffmpeg -y -v error -nostdin -f concat -safe 0 -i "$TREBALL/llista.txt" -c copy "$TREBALL/cos.mp4"

info "rètols d'entrada i sortida…"
ffmpeg -y -v error -nostdin -loop 1 -t 3.4 -i "$TREBALL/titol.png" \
  -vf "fps=${FPS},fade=t=in:st=0:d=0.6,fade=t=out:st=2.8:d=0.6,format=yuv420p" \
  -c:v libx264 -preset veryfast -crf 20 "$TREBALL/00-titol.mp4"

ffmpeg -y -v error -nostdin -loop 1 -t 4.0 -i "$TREBALL/final.png" \
  -vf "fps=${FPS},fade=t=in:st=0:d=0.6,fade=t=out:st=3.4:d=0.6,format=yuv420p" \
  -c:v libx264 -preset veryfast -crf 20 "$TREBALL/99-final.mp4"

printf "file '%s'\nfile '%s'\nfile '%s'\n" \
  "$TREBALL/00-titol.mp4" "$TREBALL/cos.mp4" "$TREBALL/99-final.mp4" > "$TREBALL/complet.txt"
ffmpeg -y -v error -nostdin -f concat -safe 0 -i "$TREBALL/complet.txt" -c copy "$TREBALL/mut.mp4"

# ------------------------------------------------------- 5. veu + exportació
info "posant la veu…"
FINAL="$SORTIDA/codi-vermell-demostracio.mp4"
# La veu entra després del rètol de títol (3,4 s).
ffmpeg -y -v error -nostdin -i "$TREBALL/mut.mp4" -i "$TREBALL/veu.m4a" \
  -filter_complex "[1:a]adelay=3400|3400,volume=1.35[veu]" \
  -map 0:v -map "[veu]" -c:v copy -c:a aac -b:a 160k "$FINAL"

# ------------------------------------------------------------ 6. comprovació
info "comprovant el resultat…"
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$FINAL")
DUR_V=$(ffprobe -v error -select_streams v:0 -count_packets -show_entries stream=nb_read_packets,avg_frame_rate -of csv=p=0 "$FINAL" \
  | LC_ALL=C awk -F',' '{split($1,f,"/"); printf "%.2f", $2/(f[1]/f[2])}')
DUR_A=$(ffprobe -v error -select_streams a:0 -show_entries stream=duration -of csv=p=0 "$FINAL")
RES=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0:s=x "$FINAL")
MIDA=$(du -h "$FINAL" | cut -f1)

# Fotogrames repartits per tota la durada, per mirar-los amb els ulls.
mkdir -p "$SORTIDA/mostres"
rm -f "$SORTIDA/mostres"/*.jpg
for i in $(seq 0 15); do
  T=$(LC_ALL=C awk -v d="$DUR" -v i="$i" 'BEGIN{printf "%.2f", d*i/16 + 0.5}')
  ffmpeg -y -v error -nostdin -ss "$T" -i "$FINAL" -frames:v 1 -q:v 3 \
    "$SORTIDA/mostres/$(printf '%02d' "$i")-${T%.*}s.jpg" 2>/dev/null || true
done

echo "  $(printf '─%.0s' {1..62})"
verd "  vídeo: $FINAL"
info "durada ${DUR%.*}s · imatge ${DUR_V%.*}s · so ${DUR_A%.*}s · $RES · $MIDA"
MIN=$(LC_ALL=C awk -v d="$DUR" 'BEGIN{printf "%d:%02d", int(d/60), d%60}')
info "= $MIN  (el plec demana entre 3:00 i 5:00)"
info "fotogrames de mostra a $SORTIDA/mostres/"

DESQUADRAT=$(LC_ALL=C awk -v a="$DUR" -v b="$DUR_V" 'BEGIN{d=a-b; if(d<0)d=-d; print (d>1.0)?"si":"no"}')
if [ "$DESQUADRAT" = "si" ]; then
  roig "  ALERTA: el flux de vídeo no arriba al final del fitxer (${DUR_V}s de ${DUR}s)"
  exit 1
fi
CURT=$(LC_ALL=C awk -v d="$DUR" 'BEGIN{print (d<180||d>300)?"si":"no"}')
if [ "$CURT" = "si" ]; then
  roig "  ALERTA: la durada se surt dels 3-5 minuts que demana el plec"
fi
echo
