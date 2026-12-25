#!/bin/bash
# fetch every version of the model once, patiently
d=.cache/diag/onnx-community/moonshine-base-ONNX/resolve/main; mkdir -p $d/onnx
cp .cache/models/onnx-community/moonshine-base-ONNX/*.json $d/ 2>/dev/null; cp .cache/models/onnx-community/moonshine-base-ONNX/onnx/* $d/onnx/ 2>/dev/null
for f in encoder_model decoder_model_merged; do for v in "" _int8 _uint8 _q4; do
  o=$d/onnx/$f$v.onnx; [ -s $o ] && continue
  for i in 1 2 3 4 5 6 7 8; do curl -fsSL -m 300 -o $o "https://huggingface.co/onnx-community/moonshine-base-ONNX/resolve/main/onnx/$f$v.onnx" && break; rm -f $o; sleep $((i*8)); done; done; done
ls -l $d $d/onnx
