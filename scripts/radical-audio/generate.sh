#!/usr/bin/env bash
# Regenerates the reference clips in public/audio/radicals/ with the Kokoro
# v1.1-zh voice model, and writes scripts/radical-audio/report.json.
#
# One-time setup:
#   npm run fetch:sense-voice                  # used to locate and check clips
#   scripts/radical-audio/fetch-kokoro.sh      # the voice model (~364 MB)
#   python3 -m venv .venv-tts && .venv-tts/bin/pip install -r scripts/radical-audio/requirements.txt
#   ffmpeg on the PATH, Node 22.18+
#
# Then:
#   npm run generate:radical-audio                  # all 214 radicals
#   npm run generate:radical-audio -- 27 85         # only these radicals
#   npm run generate:radical-audio -- --tone 3      # only third-tone radicals
#
# Third-tone clips are reshaped afterwards (shape-tone3.py) to the dipping
# contour chosen by ear; set SHAPE_TONE3=0 to keep Kokoro's own contour.
# Extra options for shape-tone3.py can go in SHAPE_TONE3_ARGS.
set -euo pipefail

SPEAKER="${SPEAKER:-66}"   # Kokoro v1.1-zh speaker id: 66 = zm_020, a male voice
SPEED="${SPEED:-1.0}"     # slower made syllables less clear
# The voice's usual pitch (median of all 214 clips), for the tone check and the
# third-tone contour. Measured for speaker 66; leave it empty with another
# speaker and run all radicals once: the report then holds the new value.
if [[ -z "${VOICE_REF_HZ+set}" ]]; then
  if [[ "${SPEAKER}" == "66" ]]; then VOICE_REF_HZ=196; else VOICE_REF_HZ=""; fi
fi
SHAPE_TONE3="${SHAPE_TONE3:-1}"
SHAPE_TONE3_ARGS="${SHAPE_TONE3_ARGS:-}"
PYTHON="${PYTHON:-.venv-tts/bin/python}"

TONE=""
NUMBERS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --tone) TONE="$2"; shift 2 ;;
    *) NUMBERS+=("$1"); shift ;;
  esac
done

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
HERE="${ROOT}/scripts/radical-audio"
OUT="${ROOT}/public/audio/radicals"
cd "${ROOT}"
# The scripts import TypeScript from app/ directly; silence the module-type notice.
export NODE_OPTIONS="${NODE_OPTIONS:-} --disable-warning=MODULE_TYPELESS_PACKAGE_JSON"

for need in vendor/kokoro/model.onnx vendor/sherpa-onnx/sherpa-onnx-wasm-main-vad-asr.data; do
  [[ -f "${need}" ]] || { echo "Missing ${need}: see the setup steps at the top of this script." >&2; exit 1; }
done
command -v ffmpeg >/dev/null || { echo "ffmpeg is needed." >&2; exit 1; }
"${PYTHON}" -c "import sherpa_onnx" 2>/dev/null || { echo "${PYTHON} has no sherpa_onnx: see the setup steps." >&2; exit 1; }

WORK="$(mktemp -d)"
trap 'rm -rf "${WORK}"' EXIT

node "${HERE}/build-lexicon.mjs" vendor/kokoro/lexicon-zh.txt "${WORK}/lexicon-zh.txt" "${WORK}/manifest.json"
# Radical numbers of one tone, or of every tone when no numbers were given.
numbers_with_tone() {
  node -e 'const [file, tone] = process.argv.slice(1);
    for (const r of require(file)) if (!tone || r.tone === Number(tone)) console.log(r.number)' \
    "${WORK}/manifest.json" "$1"
}
if [[ -n "${TONE}" ]]; then
  NUMBERS=($(numbers_with_tone "${TONE}"))
fi
if [[ ${#NUMBERS[@]} -gt 0 && -z "${VOICE_REF_HZ}" ]]; then
  echo "Set VOICE_REF_HZ to regenerate only some radicals (see the top of this script)." >&2
  exit 1
fi

"${PYTHON}" -I "${HERE}/synthesize.py" vendor/kokoro "${WORK}/lexicon-zh.txt" "${WORK}/manifest.json" \
  "${WORK}/sentences" --speaker "${SPEAKER}" --speed "${SPEED}" ${NUMBERS[@]+"${NUMBERS[@]}"}
VOICE_REF_HZ="${VOICE_REF_HZ}" node "${HERE}/cut-and-check.mjs" \
  "${WORK}/manifest.json" "${WORK}/sentences" "${WORK}/cut" "${HERE}/report.json"

if [[ "${SHAPE_TONE3}" == "1" ]]; then
  REF="${VOICE_REF_HZ:-$(node -e 'console.log(require(process.argv[1]).summary.voiceRefHz)' "${HERE}/report.json")}"
  THIRD=()
  for n in $(numbers_with_tone 3); do
    [[ -f "${WORK}/cut/$(printf '%03d' "${n}").wav" ]] && THIRD+=("${n}")
  done
  if [[ ${#THIRD[@]} -gt 0 ]]; then
    "${PYTHON}" -I "${HERE}/shape-tone3.py" "${WORK}/cut" "${WORK}/cut" "${REF}" "${THIRD[@]}" ${SHAPE_TONE3_ARGS}
    VOICE_REF_HZ="${REF}" node "${HERE}/cut-and-check.mjs" --recheck \
      "${WORK}/manifest.json" "${WORK}/cut" "${HERE}/report.json" "${THIRD[@]}"
  fi
fi

mkdir -p "${OUT}"
for wav in "${WORK}"/cut/*.wav; do
  # 60 ms of silence first: some browsers swallow the very start of a clip.
  ffmpeg -loglevel error -y -i "${wav}" -af "adelay=60:all=1" -ac 1 -ar 24000 \
    -c:a libmp3lame -b:a 48k "${OUT}/$(basename "${wav}" .wav).mp3"
done
echo "Wrote $(ls "${WORK}"/cut/*.wav | wc -l | tr -d ' ') clips to public/audio/radicals/ ($(du -sh "${OUT}" | cut -f1))."
