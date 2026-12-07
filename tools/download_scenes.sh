#!/usr/bin/env bash
# Download pretrained Gaussian-splat scenes (antimatter15 .splat conversions hosted on Hugging Face)
# into scenes/ and record SHA-256 checksums in scenes/SHA256SUMS.
#
# LICENCE: these files are conversions of the public 3DGS pretrained models (Mip-NeRF 360 and
# Tanks & Temples captures). Check the terms of the original pretrained models before use, use them
# for non-commercial academic evaluation only, and do NOT commit or redistribute them.
#
#   bash tools/download_scenes.sh train            # 32.8 MB
#   bash tools/download_scenes.sh train truck      # + 81.3 MB
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p scenes
BASE="https://huggingface.co/cakewalk/splat-data/resolve/main"
[ $# -gt 0 ] || { echo "usage: $0 <name> [...]   e.g. train truck garden bicycle stump treehill"; exit 1; }
for name in "$@"; do
  out="scenes/${name}.splat"
  if [ -f "$out" ]; then echo "exists: $out"; continue; fi
  echo "downloading ${BASE}/${name}.splat -> $out"
  curl -fL --retry 3 -o "$out.part" "${BASE}/${name}.splat"
  mv "$out.part" "$out"
  sha256sum "$out" | tee -a scenes/SHA256SUMS
done
echo "Open: http://localhost:8765/app/?scene=/scenes/<name>.splat&up=0,-1,0&bg=0,0,0"
