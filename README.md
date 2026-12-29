# chinese-radicals-practice

Practise the Mandarin pronunciation of the 214 Kangxi radicals. Pick a
radical, listen to a reference recording, then record yourself: the app
checks the syllable (with on-device speech recognition) and the tone (from
your pitch), all in the browser.

Live site: <https://jayjayjpg.github.io/chinese-radicals-practice/>

This README outlines the details of collaborating on this Ember application.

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
were generated with Microsoft Azure AI Speech, voice `zh-CN-YunxiNeural`
(paid S0 tier), by `scripts/azure-audio/generate.mjs`. They are synthetic, and
the app says so next to them. Nothing is synthesised at runtime. The clips are
**not** covered by this project's MIT licence: see
[`licenses/README.md`](licenses/README.md).

To regenerate them:

1. Create an Azure Speech resource on the **paid (S0) tier**: Microsoft's
   Product Terms only let paid-tier customers use the audio of prebuilt
   voices. Save a dated copy of those terms in `licenses/` (the current one is
   `licenses/Microsoft Product Terms.pdf`).
2. Check the requests without a key:
   `npm run generate:azure-audio -- --dry-run 27`
3. Generate, with the key and region from the resource's "Keys and Endpoint"
   page (never commit the key):
   `AZURE_SPEECH_KEY=… AZURE_SPEECH_REGION=eastus npm run generate:azure-audio`
   (or list radical numbers after `--` to make only those).

Each radical is one request, with its pinyin given explicitly so it is read
exactly as the app practises it, spoken 20 % slower than normal so the tone
is easier to hear (`AZURE_RATE`, e.g. `AZURE_RATE=-30%`, changes that). With
`--plain`, characters that have only that one reading are sent without the
pinyin hint, read by the voice's own dictionary. The script overwrites
`public/audio/radicals/` and records the date, voice and rate of each clip,
and the region, in `scripts/azure-audio/last-run.json`.

#### Kokoro voice (alternative)

`scripts/radical-audio/` can instead generate the clips with the open Kokoro
v1.1-zh model (Apache 2.0), offline. Running it **replaces the Azure clips**:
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
Python environment. If you publish Kokoro clips, update the voice credit in
`app/components/recording-panel.gts` and `licenses/README.md`.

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

Every push to `main` deploys the app to GitHub Pages
(`.github/workflows/deploy.yml`), at
`https://<owner>.github.io/<repository name>/`. It can also be started by hand
from the Actions tab ("Deploy to GitHub Pages" → "Run workflow"). The workflow
lints, tests, fetches the speech model, builds with
`ROOT_URL=/<repository name>/` and publishes `dist/`.

One-time setup: in the repository's Settings → Pages, set "Source" to
"GitHub Actions".

To serve the app from another sub-path, build with that path, e.g.
`ROOT_URL=/my-path/ npm run build` (it must start and end with `/`). Without
`ROOT_URL` the app expects to be served from `/`.

## Further Reading / Useful Links

- [ember.js](https://emberjs.com/)
- [Vite](https://vite.dev)
- Development Browser Extensions
  - [ember inspector for chrome](https://chrome.google.com/webstore/detail/ember-inspector/bmdblncegkenkacieihfhpjfppoconhi)
  - [ember inspector for firefox](https://addons.mozilla.org/en-US/firefox/addon/ember-inspector/)

## License

The code is MIT licensed (see `package.json`). The reference audio in
`public/audio/radicals/` is not: it is Microsoft Azure AI Speech output, used
under Microsoft's terms for paid-tier customers. Third-party components and
their licences are listed in [`licenses/README.md`](licenses/README.md).
