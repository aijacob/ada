# The living voice

`speak.onnx` and `sound.onnx` are the mathematics of a speech model, without its weights. ADA downloads the weights once
from the publishers, unchanged, and these graphs read them there (`src/voice/lively.ts`, `src/voice/lively-worker.ts`).

- Model and voices: **Foton TTS 1**, (c) 2026 Foton Labs, https://huggingface.co/fotonlabs/foton-tts-1, licensed under
  CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).
- It is made from **Pocket TTS** and contains the **Mimi** codec by **Kyutai**, https://github.com/kyutai-labs/pocket-tts
  (weights CC BY 4.0, code MIT). Neither Foton Labs nor Kyutai endorses ADA.
- Changes made here: the model's code was converted to ONNX, with its memory passed in and out. The weights are the
  published ones; the decoder's are written out from half to full precision on your computer.

The publishers ask that these voices are not used to impersonate real people, to pass generated speech off as a real
recording, or for fraud or harassment.
