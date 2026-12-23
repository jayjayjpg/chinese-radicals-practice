#!/usr/bin/env bash
# Downloads the SenseVoice speech recognition model (sherpa-onnx WebAssembly
# build) into vendor/sherpa-onnx/. The files are ~255 MB, so they are not
# committed: run this once after cloning, and before a production build.
#
#   npm run fetch:sense-voice
set -euo pipefail

VERSION="2.0.4"
ASSET="sherpa-onnx-wasm-${VERSION}-vad-asr-sense-voice-int8-silero-vad"
URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/v${VERSION}/${ASSET}.tar.bz2"
SHA256="839728551f3f3abbe05fba8e8e47e17756648298c9ac5fb59cf0f1e740ebd37b"
FILES=(
  sherpa-onnx-online-stream.js
  sherpa-onnx-asr.js
  sherpa-onnx-wasm-main-vad-asr.js
  sherpa-onnx-wasm-main-vad-asr.wasm
  sherpa-onnx-wasm-main-vad-asr.data
)

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${ROOT}/vendor/sherpa-onnx"

if [[ -f "${DEST}/VERSION" && "$(cat "${DEST}/VERSION")" == "${ASSET}" ]]; then
  echo "SenseVoice ${VERSION} is already in vendor/sherpa-onnx."
  exit 0
fi

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT

echo "Downloading ${ASSET} (~167 MB)…"
curl -fL --progress-bar -o "${TMP}/model.tar.bz2" "${URL}"

echo "Verifying checksum…"
if command -v sha256sum >/dev/null; then
  ACTUAL="$(sha256sum "${TMP}/model.tar.bz2" | cut -d' ' -f1)"
else
  ACTUAL="$(shasum -a 256 "${TMP}/model.tar.bz2" | cut -d' ' -f1)"
fi
if [[ "${ACTUAL}" != "${SHA256}" ]]; then
  echo "Checksum mismatch: expected ${SHA256}, got ${ACTUAL}." >&2
  exit 1
fi

echo "Unpacking…"
tar -xjf "${TMP}/model.tar.bz2" -C "${TMP}"
rm -rf "${DEST}"
mkdir -p "${DEST}"
for f in "${FILES[@]}"; do
  cp "${TMP}/${ASSET}/${f}" "${DEST}/${f}"
done
cp "${ROOT}/licenses/sherpa-onnx-LICENSE" "${ROOT}/licenses/FunASR-MODEL_LICENSE" "${DEST}/"
echo "${ASSET}" > "${DEST}/VERSION"
echo "Done: vendor/sherpa-onnx ($(du -sh "${DEST}" | cut -f1))."
