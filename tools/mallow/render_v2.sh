#!/bin/bash
# Renders one place in the second look: both views (wide 1920x1080, tall 1080x1920) and the seven face patches,
# into out_v2/<place>/ (files already there are skipped). Then: python post_place.py out_v2/<place> ../.. <place>
# Needs Blender's Python module (`pip install bpy`): BLENDER_PY=/path/to/venv/bin/python ./render_v2.sh subway
cd "$(dirname "$0")"
PY=${BLENDER_PY:-python}
for place in "$@"; do
  mkdir -p out_v2/$place
  for v in wide tall; do
    [ -f out_v2/$place/base_$v.png ] || PLACE=$place MODE=base $PY -I mallow_v2.py out_v2/$place/base_$v.png $v idle 128 2>&1 | grep -E "render end|Error|Traceback"
  done
  for v in wide tall; do for f in idle blink talk happy joy sad think; do
    [ -f out_v2/$place/face_${v}_$f.png ] || PLACE=$place MODE=patch $PY -I mallow_v2.py out_v2/$place/face_${v}_$f.png $v $f 128 2>&1 | grep -E "Error|Traceback"
  done; done
  echo "$place: $(ls out_v2/$place/*.png | wc -l)/16 pictures"
done
