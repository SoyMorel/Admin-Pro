# Efectos de sonido sintetizados y ubicados en la linea de tiempo del reel.
import json, sys, wave, numpy as np
from scipy.signal import butter, sosfilt
W = sys.argv[1]
tl = json.load(open(f"{W}/timeline.json")); c = tl["cues"]; fit = json.load(open(f"{W}/recfit.json"))
SR = 44100; N = int(tl["duration"] * SR); out = np.zeros(N)
rng = np.random.default_rng(3)
T = lambda d: np.arange(int(d * SR)) / SR
def add(sig, t, g):
    o = int(t * SR)
    if o >= N: return
    s = sig[:N - o]; out[o:o + len(s)] += s * g
def ping():  # notificacion
    t = T(0.35); return (np.sin(2*np.pi*1568*t) + .5*np.sin(2*np.pi*2349*t)) * np.exp(-t*14)
def pop():
    t = T(0.12); f = 900 * np.exp(-t*25) + 250; return np.sin(2*np.pi*np.cumsum(f)/SR) * np.exp(-t*35)
def whoosh(d=0.45):
    n = rng.uniform(-1, 1, int(d*SR)); out_ = np.zeros_like(n); seg = int(0.02*SR)
    for o in range(0, len(n), seg):
        x = o / len(n); fc = 300 + 6000 * (np.sin(np.pi * x) ** 2)
        out_[o:o+seg] = sosfilt(butter(2, [max(80, fc*0.5), min(15000, fc*1.5)], 'band', fs=SR, output='sos'), n[o:o+seg])
    return out_ * np.sin(np.pi * T(d) / d) ** 2
def thud():
    t = T(0.5); f = 110 * np.exp(-t*8) + 40; return np.sin(2*np.pi*np.cumsum(f)/SR) * np.exp(-t*7)
def cash():
    t = T(0.9); bell = (np.sin(2*np.pi*2637*t) + .6*np.sin(2*np.pi*3520*t)) * np.exp(-t*5)
    clk = sosfilt(butter(2, 2500, 'high', fs=SR, output='sos'), rng.uniform(-1, 1, len(t))) * np.exp(-t*60)
    return bell * .7 + clk * .5
# notificaciones del gancho
for i, t0 in enumerate(np.linspace(0.12, c["s1_b"] - 0.25, 11)): add(ping(), t0, 0.22 + 0.02 * (i % 3))
for k in ["s1_b", "s2_a", "s4_a"]: add(whoosh(), c[k] - 0.2, 0.32)
add(whoosh(0.6), c["s3_a"] - 0.3, 0.45)
add(pop(), c["s1_b"] + 0.9, 0.45)
add(thud(), c["s2_b"], 0.8)
for t0 in fit["taps"]: add(pop(), t0, 0.35)
add(cash(), c["s3_e"], 0.5)
for k in ["s4_c", "s4_d"]: add(pop(), c[k], 0.45)
out /= max(1e-9, np.abs(out).max()) * 1.05
w = wave.open(f"{W}/sfx.wav", "wb"); w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((out * 32767).astype(np.int16).tobytes()); w.close(); print("sfx ok")
