# Arma la voz final con los tramos buenos (saltando errores), recorta pausas largas
# entre palabras, aplica tempo y genera la linea de tiempo de escenas.
import json, wave, subprocess, sys, numpy as np
W, TEMPO, MAXS = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
cfg = json.load(open(f"{W}/edit.json"))
words = [w for w in json.load(open(f"{W}/stt.json"))["words"] if w["type"] == "word"]
w = wave.open(f"{W}/clean.wav"); SR = w.getframerate()
x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
starts_by_idx = {i: k for k, i in cfg["phrases"].items()}
drama = {cfg["phrases"][k]: v for k, v in cfg["drama"].items()}
PRE, POST = 0.08, 0.14
pieces = []   # (orig_start, orig_end, silence_before)
for si, (a, b) in enumerate(cfg["segments"]):
    cur = max(0, words[a]["start"] - PRE)
    first = True
    for i in range(a, b):
        e, s2 = words[i]["end"], words[i + 1]["start"]
        allow = max(MAXS, drama.get(i + 1, 0))
        if s2 - e > allow + 0.02:
            ke = e + min(POST, allow / 2); ks = s2 - max(allow - min(POST, allow / 2), PRE)
            pieces.append((cur, ke, cfg["seg_gap"] if (first and si) else 0)); first = False; cur = ks
    pieces.append((cur, words[b]["end"] + 0.18, cfg["seg_gap"] if (first and si) else 0))
# extra de pausa dramatica al inicio de un tramo nuevo
out = []; t = 0.0; mapping = []
fade = int(0.012 * SR)
for s, e, sil in pieces:
    if sil: out.append(np.zeros(int(sil * SR), np.float32)); t += sil
    seg = x[int(s * SR):int(e * SR)].copy()
    if len(seg) > 2 * fade: seg[:fade] *= np.linspace(0, 1, fade); seg[-fade:] *= np.linspace(1, 0, fade)
    mapping.append((s, e, t)); out.append(seg); t += len(seg) / SR
def mapt(ot):
    for s, e, nt in mapping:
        if s - 0.001 <= ot <= e: return nt + (ot - s)
    raise ValueError(ot)
y = np.concatenate(out)
w2 = wave.open(f"{W}/vo_cut.wav", "wb"); w2.setnchannels(1); w2.setsampwidth(2); w2.setframerate(SR)
w2.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes()); w2.close()
LEAD = 0.3
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{W}/vo_cut.wav", "-af", f"atempo={TEMPO},adelay={int(LEAD*1000)}", f"{W}/voice.wav"], check=True)
dur = LEAD + len(y) / SR / TEMPO + 2.4
cues = {k: round(LEAD + mapt(words[i]["start"]) / TEMPO, 3) for k, i in cfg["phrases"].items()}
ids = []; [ids.append(k.split("_")[0]) for k in cues if k.split("_")[0] not in ids]
scenes = {}
for i, s in enumerate(ids): scenes[s] = [0 if i == 0 else max(0, cues[f"{s}_a"] - 0.3), None]
for i, s in enumerate(ids): scenes[s][1] = scenes[ids[i + 1]][0] if i + 1 < len(ids) else 999
kept = [i for a, b in cfg["segments"] for i in range(a, b + 1)]
wl = [{"t": words[i]["text"], "s": round(LEAD + mapt(words[i]["start"]) / TEMPO, 3), "e": round(LEAD + mapt(min(words[i]["end"], words[i]["start"] + 1.2)) / TEMPO, 3)} for i in kept]
tl = {"duration": round(dur, 3), "cues": cues, "scenes": scenes, "words": wl}
json.dump(tl, open(f"{W}/timeline.json", "w"), indent=1)
open(f"{W}/timeline.js", "w").write("window.TL = " + json.dumps(tl) + ";")
print("dur", round(dur, 2), "voz", round(len(y) / SR, 2))
