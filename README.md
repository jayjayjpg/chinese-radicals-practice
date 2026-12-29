# chinese-radicals-practice

This README outlines the details of collaborating on this Ember application.
A short introduction of this app could easily go here.

## Prerequisites

You will need the following things properly installed on your computer.

- [Git](https://git-scm.com/)
- [Node.js](https://nodejs.org/) (with npm)
- [Google Chrome](https://google.com/chrome/)

## Installation

- `git clone <repository-url>` this repository
- `cd chinese-radicals-practice`
- `npm install`
- `npm run fetch:sense-voice` (optional): downloads the on-device speech
  recognition model (SenseVoice-Small via sherpa-onnx, ~167 MB download,
  ~245 MB unpacked) into the gitignored `vendor/sherpa-onnx/`. The dev server
  serves it at `/sherpa-onnx/`, and `npm run build` copies it into `dist/`.
  Without it, the app falls back to the browser's own speech recognition.
  Licences: see `licenses/`.

### Reference audio

The clips in `public/audio/radicals/` (one per radical, `001.mp3`–`214.mp3`)
were made with TTSMaker (ttsmaker.com): one recording of all 214 radicals in
list order, with 2 s pauses between them, cut at the pauses. Nothing is
synthesised at runtime.

The scripts in `scripts/radical-audio/` generate clips with the Kokoro v1.1-zh
model instead. Running them **replaces the TTSMaker clips** with Kokoro ones:
follow the setup at the top of `scripts/radical-audio/generate.sh`, then run
`npm run generate:radical-audio`. It writes a quality report to
`scripts/radical-audio/report.json`: SenseVoice's transcription of each clip
and the app's own tone classification of it.

Third-tone clips are then reshaped with the WORLD vocoder
(`scripts/radical-audio/shape-tone3.py`): Kokoro's third tones rise too little
and are too short, so they get a dip-and-rise pitch curve, chosen by ear,
and a 35 % longer vowel. To redo only those, run
`npm run generate:radical-audio -- --tone 3`; `SHAPE_TONE3=0` keeps Kokoro's
own contour. `npm run test:radical-audio` tests the reshaping, using the same
Python environment.

## Running / Development

- `npm run start`
- Visit your app at [http://localhost:4200](http://localhost:4200).
- Visit your tests at [http://localhost:4200/tests](http://localhost:4200/tests).

### Code Generators

Make use of the many generators for code, try `npm exec ember help generate` for more details

### Running Tests

- `npm run test`

### Linting

- `npm run lint`
- `npm run lint:fix`

### Building

- `npm exec vite build --mode development` (development)
- `npm run build` (production)

### Deploying

Specify what it takes to deploy your app.

## Further Reading / Useful Links

- [ember.js](https://emberjs.com/)
- [Vite](https://vite.dev)
- Development Browser Extensions
  - [ember inspector for chrome](https://chrome.google.com/webstore/detail/ember-inspector/bmdblncegkenkacieihfhpjfppoconhi)
  - [ember inspector for firefox](https://addons.mozilla.org/en-US/firefox/addon/ember-inspector/)
