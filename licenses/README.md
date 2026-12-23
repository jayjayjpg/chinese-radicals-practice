# Third-party licences

Offline speech recognition downloads these into `vendor/sherpa-onnx/`
(see `scripts/fetch-sense-voice.sh`); they are not part of this repository.

| Component                                                                                 | What it is                                | Licence                                                       |
| ----------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------- |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) v2.0.4 WebAssembly build             | Speech recognition runtime                | Apache License 2.0 (`sherpa-onnx-LICENSE`)                    |
| [SenseVoice-Small](https://huggingface.co/FunAudioLLM/SenseVoiceSmall) (int8 ONNX export) | Speech recognition model, © Alibaba Group | FunASR Model Open Source License 1.1 (`FunASR-MODEL_LICENSE`) |

The FunASR licence asks users of the model to credit its source and author
and keep the model's name. The app shows that credit in its footer.
