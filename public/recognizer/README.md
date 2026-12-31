`vision-v1.onnx` is the picture part of [Marqo FashionSigLIP](https://huggingface.co/Marqo/marqo-fashionSigLIP) (`onnx/vision_model_q4f16.onnx`, unchanged), under the Apache License 2.0: https://www.apache.org/licenses/LICENSE-2.0

`words-v1.json` was made with its text part by `tools/recognizer/words.mjs`.

Phones keep these files. Give a changed file a new number, here and in `src/recognize/worker.ts`.
