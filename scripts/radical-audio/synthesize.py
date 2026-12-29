"""Renders every radical with Kokoro v1.1-zh (via sherpa-onnx), inside
carrier sentences: Kokoro garbles a single syllable on its own (adding stray
sounds), but says it cleanly within a sentence. cut-and-check.mjs then cuts
the radical out of each and keeps the best take.

    python synthesize.py MODEL_DIR LEXICON MANIFEST OUT_DIR --speaker ID [--speed S] [NUMBERS...]

Writes OUT_DIR/<take>/NNN.wav (24 kHz, 16-bit) per radical and carrier, and
OUT_DIR/takes.json describing the carriers.
"""
import argparse
import json
import os
import time

import numpy as np
import sherpa_onnx
import soundfile as sf

# Each radical is rendered in all of these; the best take wins. "end": the
# radical ends the sentence, close to how a syllable is said on its own.
# Carriers whose last word ends in -n give a cleaner cut before radicals that
# start with a vowel (一 yī, 玉 yù). "start" avoids the slight fall at the end
# of a sentence, which can make a first tone sound like a fourth.
# "preferForTones": for these tones the take gets a small bonus. Third tones
# after 读 (a falling fourth tone) often start with a high trace of it.
CARRIERS = [
    {"id": "a", "text": "请跟我读，{}。", "position": "end"},  # repeat after me
    # read after me
    {"id": "b", "text": "跟我念，{}。", "position": "end", "preferForTones": [3]},
    # once more
    {"id": "c", "text": "请再听一遍，{}。", "position": "end", "preferForTones": [3]},
    {"id": "d", "text": "{}，这个字。", "position": "start"},  # X, this character
]

parser = argparse.ArgumentParser()
parser.add_argument("model_dir")
parser.add_argument("lexicon")
parser.add_argument("manifest")
parser.add_argument("out_dir")
parser.add_argument("--speaker", type=int, required=True)
parser.add_argument("--speed", type=float, default=1.0)
parser.add_argument("numbers", nargs="*", type=int)
args = parser.parse_args()

m = args.model_dir
tts = sherpa_onnx.OfflineTts(
    sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(
            kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(
                model=f"{m}/model.onnx",
                voices=f"{m}/voices.bin",
                tokens=f"{m}/tokens.txt",
                data_dir=f"{m}/espeak-ng-data",
                dict_dir=f"{m}/dict",
                lexicon=f"{m}/lexicon-us-en.txt,{args.lexicon}",
            ),
            num_threads=4,
        ),
        max_num_sentences=1,
    )
)

os.makedirs(args.out_dir, exist_ok=True)
radicals = json.load(open(args.manifest, encoding="utf-8"))
if args.numbers:
    radicals = [r for r in radicals if r["number"] in set(args.numbers)]

started = time.time()
for carrier in CARRIERS:
    take_dir = os.path.join(args.out_dir, carrier["id"])
    os.makedirs(take_dir, exist_ok=True)
    for r in radicals:
        audio = tts.generate(
            carrier["text"].format(r["character"]),
            sid=args.speaker,
            speed=args.speed,
        )
        sf.write(
            f"{take_dir}/{r['number']:03d}.wav",
            np.array(audio.samples, dtype=np.float32),
            audio.sample_rate,
            subtype="PCM_16",
        )
with open(os.path.join(args.out_dir, "takes.json"), "w", encoding="utf-8") as f:
    json.dump(CARRIERS, f, ensure_ascii=False, indent=2)
print(
    f"Synthesized {len(radicals)} radicals x {len(CARRIERS)} carriers with "
    f"speaker {args.speaker} in {time.time() - started:.0f} s"
)
