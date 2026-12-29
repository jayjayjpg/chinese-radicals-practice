#!/usr/bin/env bash
# Downloads the Kokoro v1.1-zh text-to-speech model (sherpa-onnx export,
# Apache 2.0) into vendor/kokoro/. Only needed to regenerate the radical
# clips in public/audio/radicals/; the app itself never loads it.
set -euo pipefail

ASSET="kokoro-multi-lang-v1_1"
URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${ASSET}.tar.bz2"
SHA256="b78e1ac42b852e839cceaafbe88f66806bf5860992d1d7b9a3f2ad1198427aed"

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DEST="${ROOT}/vendor/kokoro"

if [[ -f "${DEST}/model.onnx" && -f "${DEST}/VERSION" && "$(cat "${DEST}/VERSION")" == "${ASSET}" ]]; then
  echo "Kokoro is already in vendor/kokoro."
  exit 0
fi

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT
echo "Downloading ${ASSET} (~364 MB)…"
curl -fL --progress-bar -o "${TMP}/model.tar.bz2" "${URL}"
if command -v sha256sum >/dev/null; then
  ACTUAL="$(sha256sum "${TMP}/model.tar.bz2" | cut -d' ' -f1)"
else
  ACTUAL="$(shasum -a 256 "${TMP}/model.tar.bz2" | cut -d' ' -f1)"
fi
if [[ "${ACTUAL}" != "${SHA256}" ]]; then
  echo "Checksum mismatch: expected ${SHA256}, got ${ACTUAL}." >&2
  exit 1
fi
tar -xjf "${TMP}/model.tar.bz2" -C "${TMP}"
rm -rf "${DEST}"
mv "${TMP}/${ASSET}" "${DEST}"
echo "${ASSET}" > "${DEST}/VERSION"
echo "Done: vendor/kokoro ($(du -sh "${DEST}" | cut -f1))."
