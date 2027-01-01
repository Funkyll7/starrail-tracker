#!/bin/bash
# Refait les fonds PC des personnages, de zéro : bash tools/fonds_persos/reprendre.sh <dossier de travail> [id…]
# Sans id : les 101 (environ 4 h 30 sur 4 cœurs, sans carte graphique). Relancer reprend où ça s'est arrêté.
# Résultat : <travail>/drip/peint/<id>-f.png (2400 × 1080). Rien n'est copié dans le site : le joueur valide d'abord.
set -u; ICI=$(cd "$(dirname "$0")" && pwd); DEPOT=$(cd "$ICI/../.." && pwd); T=$(mkdir -p "$1" && cd "$1" && pwd); shift
mkdir -p "$T"/{drip/{m,tout,pio,dep,peint,web},sd}; ln -sfn "$DEPOT" "$T/w205"; cp "$ICI"/*.{py,txt,js,json} "$T/drip/"; cd "$T/sd"
U='curl -sfL --retry 3 --retry-delay 30 -o'
[ -f v/pret ] || { uv venv -q --clear v; uv pip install -q --python v/bin/python torch --index-url https://download.pytorch.org/whl/cpu && uv pip install -q --python v/bin/python diffusers transformers accelerate peft pillow numpy safetensors scipy onnxruntime ncnn && touch v/pret; } || exit 1
# modèles d'agrandissement : le paquet ne s'installe pas sur les Python récents, on ne prend que ses fichiers
M="$T/sd/nette/realesrgan_ncnn_py/models"; [ -s "$M/realesrgan-x4plus-anime.param" ] || { W=$(curl -sf https://pypi.org/pypi/realesrgan-ncnn-py/2.0.0/json | grep -o 'https://[^"]*manylinux1_x86_64.whl' | head -1); $U r.whl "$W" && mkdir -p nette && python3 -m zipfile -e r.whl nette && rm r.whl; } || exit 1
PY="$T/sd/v/bin/python"; B=https://huggingface.co/Lykon/dreamshaper-8-inpainting/resolve/main
for f in model_index.json scheduler/scheduler_config.json text_encoder/config.json text_encoder/model.fp16.safetensors tokenizer/{merges.txt,special_tokens_map.json,tokenizer_config.json,vocab.json} unet/config.json unet/diffusion_pytorch_model.fp16.safetensors vae/config.json vae/diffusion_pytorch_model.fp16.safetensors; do mkdir -p ds/$(dirname $f); [ -s ds/$f ] || $U ds/$f $B/$f || echo "MANQUE $f"; done
mkdir -p lcm; [ -s lcm/pytorch_lora_weights.safetensors ] || $U lcm/pytorch_lora_weights.safetensors https://huggingface.co/latent-consistency/lcm-lora-sdv1-5/resolve/main/pytorch_lora_weights.safetensors || echo MANQUE lcm
cd ../drip; [ -s m/seg.onnx ] || $U m/seg.onnx https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-anime.onnx || echo MANQUE seg; [ -s m/lama.onnx ] || $U m/lama.onnx https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx || echo MANQUE lama
K=${*:-$(cat liste.txt)}
agrandir() { for i in 0 1 2 3; do "$PY" "$DEPOT/tools/agrandir_images.py" "$M" $1 $i/4 >> agrandir.log 2>&1 & done; wait; }
P=$(for k in $K; do [ -s dep/$k-a.png ] || echo $k; done) # seulement ceux sans image de départ
if [ -n "$P" ]; then "$PY" sources.py "$P" || exit 1; agrandir up-pio.tsv; "$PY" pio.py; agrandir up.tsv; fi
for k in $P; do case $k in 1101|8001|8003) ;; *) [ -s tout/$k-m.png ] || "$PY" seg3.py $k;; esac; done
echo "AFFICHES $(ls tout/*.img | wc -l)"
R=$(for k in $K; do [ -s dep/$k-a.png ] || echo $k; done); echo "$R" | split -n r/3 - reste-; for l in reste-a?; do OMP_NUM_THREADS=1 "$PY" depart.py $(cat $l) & done; wait; rm -f reste-a?; echo "DEPARTS $(ls dep/*-a.png | wc -l)"
R=$(for k in $K; do [ -s peint/$k.png ] || echo $k; done); [ -z "$R" ] || "$PY" peindre2.py $R; echo "PEINTS $(ls peint/????.png | wc -l)"
for k in $K; do [ -s peint/$k-g.webp ] || { "$PY" grain.py $k peint peint; printf "peint/$k.png\tpeint/$k-g.webp\tfidele\t2400\t1080\t95\n"; }; done > pe.tsv; agrandir pe.tsv; "$PY" finir.py $K; echo "FINI $(ls peint/*-f.png | wc -l)"
