#!/usr/bin/env bash
# Run from the repo root. Place the linked Poly Haven 2K JPG sets in $1.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
node tools/asphalt.mjs "$1" "$tmp"
for item in grass_ground_Diffuse grass_ground_nor_gl clean_asphalt_Diffuse asphalt_02_Diffuse brushed_concrete_03_Diffuse gravel_road_Diffuse asphalt_02_nor_gl asphalt_02_arm clean_asphalt_nor_gl brushed_concrete_03_nor_gl gravel_road_nor_gl; do
  flags=()
  src="$1/$item.jpg"
  [[ $item == asphalt_02_* ]] && src="$tmp/$item.png"
  quality=195
  [[ $item == grass_ground_* ]] && quality=165
  [[ $item == *_Diffuse ]] || flags=(-linear)
  "${BASISU:-basisu}" -ktx2 -mipmap -q "$quality" -comp_level 1 "${flags[@]}" -file "$src" -output_file "assets/pontiac/$item.ktx2"
done
