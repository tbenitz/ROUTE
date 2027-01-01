#!/usr/bin/env bash
# Run from the repo root. Place the linked Poly Haven 2K JPG sets in $1.
set -euo pipefail
for item in clean_asphalt_Diffuse asphalt_02_Diffuse brushed_concrete_03_Diffuse gravel_road_Diffuse asphalt_02_nor_gl asphalt_02_arm clean_asphalt_nor_gl brushed_concrete_03_nor_gl gravel_road_nor_gl; do
  flags=()
  [[ $item == *_Diffuse ]] || flags=(-linear)
  "${BASISU:-basisu}" -ktx2 -mipmap -q 195 -comp_level 1 "${flags[@]}" -file "$1/$item.jpg" -output_file "assets/pontiac/$item.ktx2"
done
