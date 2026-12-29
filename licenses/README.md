# Third-party licences

Offline speech recognition downloads sherpa-onnx and SenseVoice into
`vendor/sherpa-onnx/` (see `scripts/fetch-sense-voice.sh`). The reference
clips in `public/audio/radicals/` were generated with Microsoft Azure AI
Speech (`scripts/azure-audio/`). The Kokoro voice model, an optional offline
alternative, goes into `vendor/kokoro/` (see `scripts/radical-audio/`). None
of the models are part of this repository; only the generated clips are.

| Component                                                                                                                           | What it is                                                                        | Licence                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) v2.0.4 WebAssembly build                                                       | Speech recognition runtime                                                        | Apache License 2.0 (`sherpa-onnx-LICENSE`)                      |
| [SenseVoice-Small](https://huggingface.co/FunAudioLLM/SenseVoiceSmall) (int8 ONNX export)                                           | Speech recognition model, © Alibaba Group                                         | FunASR Model Open Source License 1.1 (`FunASR-MODEL_LICENSE`)   |
| [Microsoft Azure AI Speech](https://learn.microsoft.com/azure/ai-services/speech-service/text-to-speech), voice `zh-CN-YunxiNeural` | Text-to-speech service that generated the clips in `public/audio/radicals/`       | Microsoft Product Terms, paid tier (see below); not open source |
| [Kokoro-82M v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) (sherpa-onnx export)                                        | Text-to-speech model of `scripts/radical-audio/` (not used for the current clips) | Apache License 2.0 (`kokoro-LICENSE`)                           |
| [pyworld](https://github.com/JeremyCCHsu/Python-Wrapper-for-World-Vocoder) 0.3.5 / [WORLD](https://github.com/mmorise/World)        | Vocoder that reshapes the third-tone clips (installed by `requirements.txt`)      | MIT (pyworld), modified BSD (WORLD)                             |

The FunASR licence asks users of the model to credit its source and author
and keep the model's name. The app shows that credit in its footer.

## Reference audio (Microsoft Azure AI Speech)

The clips in `public/audio/radicals/` were generated with the prebuilt neural
voice `zh-CN-YunxiNeural` of Microsoft Azure AI Speech, spoken 20 % slower
than its normal rate, on a paid (S0) Speech resource, by
`scripts/azure-audio/generate.mjs` on 29 December 2026 (region eastus).
`scripts/azure-audio/last-run.json` records when, with which voice and at
which rate each clip was generated.

They are used under Microsoft's
[Product Terms](https://www.microsoft.com/licensing/terms) for Azure, which
let customers of the paid TTS tier use the audio output of prebuilt neural
voices, including commercially, and Microsoft's
[Code of Conduct for AI Services](https://learn.microsoft.com/en-us/legal/ai-code-of-conduct).
Conditions that apply to this project:

- **Synthetic voice disclosed:** the app says "Synthetic voice: Microsoft
  Azure AI Speech" next to the clips.
- **Not open licensed:** the clips are not covered by the project's MIT
  licence. Microsoft's terms bar using Azure AI output, or letting others use
  it, to create, train or improve a similar or competing product or service,
  so the clips must not be offered for reuse, for example as training data.
- **No impersonation or deception.**
- **Regenerating:** only with a paid-tier resource; the free tier (F0) is not
  covered by the output clause.

`Microsoft Product Terms.pdf` in this folder is a copy of the Azure Product
Terms as they stood when the clips were generated (saved 29 December 2026).
Its "Text-to-Speech (TTS) Services" section reads: "TTS Service output use
rights: For Customers of the paid tier TTS Service only, Customer may use the
audio output of prebuilt neural voices …", and its "Limit on Customer use of
service output" forbids using the output "to create, train, or improve
(directly or indirectly) a similar or competing product or service".

Kokoro's Chinese voices were trained on recordings that the dataset company
LongMaoData granted freely and permissively to the Kokoro project (per the
model card). Clips that `scripts/radical-audio/generate.sh` makes are the
model's output, under Apache 2.0; none are in the repository at the moment.
