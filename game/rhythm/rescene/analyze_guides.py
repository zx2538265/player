# Rebuild the trial cue anchors from local guide recordings. Requires numpy and ffmpeg.
import json
import re
import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
BPM = {"runaway": 170, "deja-vu": 125, "pinball": 170, "pretty-girl": 134,
       "uhuh": 110, "glow-up": 118, "heart-drop": 135, "bloom": 106,
       "yoyo": 105, "busy-boy": 150, "with": 164, "inside-out": 96}
# Guide cuts without an explicit end in the shared catalog.
CUTS = {"yoyo": 217.2, "busy-boy": 150.3}
syllables = {}
for count, words in enumerate([
    "pinball heartbeat closer every wanna pretty even baby gonna follow flower burning "
    "lately glowup vibin away delight only secret behind busy dizzy nothin higher inside "
    "uhuh tension deja after curious",
    "neverland everyday rescene attention bararam melody chemistry emoji runaway",
    "hypersonic"
], 2):
    syllables.update(dict.fromkeys(words.split(), count))


def analyze(video_id):
    folder = ROOT / "video" / video_id
    src = next(folder / n for n in ("source.f251.webm", "source.webm", "source.mp4")
               if (folder / n).exists())
    ff = next((ROOT / "video/.tools/ffmpeg").glob("*/bin/ffmpeg.exe"), "ffmpeg")
    samples = subprocess.check_output([str(ff), "-v", "error", "-i", str(src),
                                       "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"])
    frames = np.lib.stride_tricks.sliding_window_view(np.frombuffer(samples, "<f4"), 640)[::80]
    bands = []
    for block in np.array_split(frames, 35):
        spectrum = np.log1p(6 * np.abs(np.fft.rfft(block * np.hanning(640), axis=1)))
        bands.append(np.stack([spectrum[:, l:r].mean(axis=1)
                               for l, r in [(1, 7), (8, 47), (47, 145), (145, 285)]]))
    energy = np.hstack(bands)
    flux = np.maximum(0, energy[:, 3:] - energy[:, :-3])
    return flux / np.maximum(.05, flux.std(axis=1, keepdims=True))


def track(song):
    chant = song["chant"]
    video = chant["videoId"]
    src = next(s for s in song["sources"] if s["videoId"] == video)
    bpm = BPM[song["slug"]]
    start = src.get("startSeconds", 0)
    end = src.get("endSeconds", CUTS.get(song["slug"]))
    flux = analyze(video)
    assert end <= flux.shape[1] / 200
    # Locate the strongest beat phase in the guide. A frame is 5 ms.
    beat = 12000 / bpm
    indices = np.arange(round(start * 200), round(end * 200))
    weights = flux[:, indices].mean(axis=0)
    phase = np.angle(np.sum(weights * np.exp(2j * np.pi * indices / beat))) / (2*np.pi) % 1
    origin = round((phase * beat + 5) * 5)
    peaks = np.convolve(np.average(flux, axis=0, weights=[1, 4, 3, 1]), [.2, .6, .2], "same")
    cues = chant["cues"]
    rows = []
    for i, cue in enumerate(cues):
        # Use caption bounds only to constrain the search, favor vocal-band attacks.
        units = re.findall(r"[가-힣]|[a-z]+(?:['’][a-z]+)?", cue["text"].lower())
        count = max(1, sum(syllables.get(u, 1) for u in units))
        first = round(cue["start"] * 200)
        until = min(cue["end"], cues[i+1]["start"]-.28 if i+1 < len(cues) else end-.55)
        span = max(0, round((until-cue["start"])*200))
        count = min(count, 1+span//24)
        step = span / (count-.1)
        subdivision = min([beat / 4, beat / 2, beat*.75, beat, beat*1.5, beat*2],
                          key=lambda n: abs(n-step))
        if abs(step-subdivision) < step*.18:
            step = min(subdivision, span/max(1, count-.65))
        attacks = []
        for j in range(count):
            center = first+j*step
            radius = 55 if count == 1 else min(42, round(.45*step))
            lo = max(round(center-radius), attacks[-1]+24 if attacks else first-28)
            hi = min(round(center+radius), first+max(12,span-12)-(count-1-j)*24)
            points = np.arange(lo, max(lo,hi)+1)
            pulse = np.cos(4*np.pi*(points/beat-phase))
            score = np.minimum(5,peaks[points-5]) + .75*pulse - 1.7*((points-center)/max(1,radius))**2
            attacks.append(int(points[score.argmax()]))
        rows.append([cue["sourceIds"][0][len(video)+1:], *[n*5 for n in attacks]])
    return video, dict(start=start, end=end, bpm=bpm, origin=origin, rows=rows)


if __name__ == "__main__":
    songs = json.loads((ROOT / "rescene/songs.json").read_text(encoding="utf8"))
    output = ["// Trial charts: source suffix followed by attack times in absolute milliseconds.",
              "export const guides={"]
    for song in songs:
        if song["slug"] not in BPM:
            continue
        video, data = track(song)
        rows = data.pop("rows")
        output.append("  // " + song["title"])
        output.append("  '" + video + "':" + json.dumps(data)[:-1] + ", rows:[")
        output.extend("    " + json.dumps(row) + "," for row in rows)
        output.append("  ]},")
    # Never overwrite the manually timed phrases in the playable charts.
    draft = ROOT / "video/replay/guides.draft.mjs"
    draft.parent.mkdir(parents=True, exist_ok=True)
    draft.write_text("\n".join(output + ["};", ""]), encoding="utf8")
