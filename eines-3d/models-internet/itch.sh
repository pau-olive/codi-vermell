#!/bin/bash
# uso: itch.sh https://autor.itch.io/joc DESTDIR  -> descarrega totes les pujades gratuïtes
base=$1; out=$2; mkdir -p "$out"; cj=$(mktemp)
curl -sL -c $cj "$base" -o $cj.p
tok=$(grep -oE 'csrf_token" value="[^"]+' $cj.p | head -1 | sed 's/.*value="//')
u=$(curl -sL -b $cj -c $cj -X POST "$base/download_url" -d "csrf_token=$tok" | python3 -I -c "import json,sys;print(json.load(sys.stdin)['url'].replace('\\\\',''))")
curl -sL -b $cj -c $cj "$u" -o $cj.d
tok=$(grep -oE 'csrf_token" value="[^"]+' $cj.d | head -1 | sed 's/.*value="//')
for id in $(grep -oE 'data-upload_id="[0-9]+"' $cj.d | grep -oE '[0-9]+'); do
  name=$(grep -oE "data-upload_id=\"$id\"[^§]{0,600}" $cj.d | grep -oE 'title="[^"]+\.[a-zA-Z0-9]+" class="name"' | head -1 | sed 's/title="//;s/" class="name"//')
  [ -z "$name" ] && name=$id.bin
  d=$(curl -sL -b $cj -c $cj -X POST "$base/file/$id?source=game_download&as_props=1" -d "csrf_token=$tok" | python3 -I -c "import json,sys;print(json.load(sys.stdin)['url'])")
  echo "$name"; curl -sL "$d" -o "$out/$name"
done
