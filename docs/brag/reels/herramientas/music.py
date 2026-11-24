import json, wave, sys, numpy as np
from scipy.signal import butter, sosfilt
V = sys.argv[1]; tl = json.load(open(f"{V}/timeline.json"))
SR = 44100; DUR = tl["duration"]; N = int(DUR * SR)
c = tl["cues"]
import os as _os
_MC = json.load(open(f"{V}/music.json")) if _os.path.exists(f"{V}/music.json") else {}
DROP = c[_MC.get("drop","s6_b")] - 0.03; RISE0 = c[_MC.get("rise","s6_a")] - 0.4
import os
MC = json.load(open(f"{V}/music.json")) if os.path.exists(f"{V}/music.json") else {}
HB = MC.get("hb", "s3_a"); HIT = MC.get("hit"); HBGAIN = MC.get("hb_gain", 1.0)
BPM_CFG = MC.get("bpm", 100); TR = MC.get("transpose", 0)
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)
def hz(m): return 440 * 2 ** ((m + TR - 69) / 12)
def lp(x, f): return sosfilt(butter(2, f, 'low', fs=SR, output='sos'), x)
def hp(x, f): return sosfilt(butter(2, f, 'high', fs=SR, output='sos'), x)
def add(sig, t, g=1.0, pan=0.0):
    o = int(t * SR)
    if o >= N or o + len(sig) <= 0: return
    s = sig[:N - o] * g
    L[o:o + len(s)] += s * (1 - pan) ; R[o:o + len(s)] += s * (1 + pan)
def env(n, a, r):
    e = np.ones(n); na, nr = int(a * SR), int(r * SR)
    e[:na] = np.linspace(0, 1, na); e[-nr:] *= np.linspace(1, 0, nr); return e
def saw(f, d, det=0.0):
    t = np.arange(int(d * SR)) / SR
    return 2 * ((t * f * (1 + det)) % 1) - 1
def pad(notes, d, cut, a=0.8, r=1.0):
    s = sum(saw(hz(m), d, dt) for m in notes for dt in (-0.004, 0.0, 0.005)) / (3 * len(notes))
    return lp(s, cut) * env(len(s), a, r)
def kick(g=1.0):
    d = 0.35; t = np.arange(int(d * SR)) / SR
    f = 45 + 110 * np.exp(-t * 28); ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t * 9) * g
def noise(d): return rng.uniform(-1, 1, int(d * SR))
def hat(d=0.05): n = noise(d); return hp(n, 7000) * np.exp(-np.arange(len(n)) / SR * 70)
def clap():
    n = hp(lp(noise(0.25), 3500), 900); t = np.arange(len(n)) / SR
    e = np.exp(-t * 18) + 0.6 * np.exp(-((t - 0.012) % 0.011) * 300) * (t < 0.035)
    return n * e
def pluck(m, d=0.4):
    t = np.arange(int(d * SR)) / SR; f = hz(m)
    s = (np.sin(2*np.pi*f*t) + 0.35*np.sin(4*np.pi*f*t) + 0.12*np.sin(6*np.pi*f*t)) * np.exp(-t * 9)
    return s * env(len(s), 0.004, 0.05)
def bass(m, d):
    t = np.arange(int(d * SR)) / SR
    s = np.sin(2*np.pi*hz(m)*t) + 0.25*np.sin(4*np.pi*hz(m)*t)
    return lp(s, 400) * env(len(s), 0.01, 0.08)

# ---------- INTRO: noche, tension ----------
# reloj
t = 0.25
while t < RISE0:
    tk = hp(noise(0.03), 3000) * np.exp(-np.arange(int(0.03*SR))/SR*200)
    add(tk, t, 0.22, 0.3 if int(t) % 2 else -0.3); t += 1.0
# pad oscuro Am - F - Dm - E
prog_i = [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]]
t, i = 0.0, 0
while t < RISE0 + 0.5:
    d = min(3.2, RISE0 + 1.2 - t)
    add(pad(prog_i[i % 4], d + 0.6, 900 + 500 * (t / RISE0), a=1.0, r=0.8), t, 0.55)
    add(pad([prog_i[i % 4][0] - 24], d + 0.6, 200, a=0.5, r=0.8), t, 0.5)
    t += 3.2; i += 1
# latido desde que aparece la perdida
hb0 = c[HB] - 0.2 if HB else RISE0; t = hb0
while t < RISE0:
    k = min(1, (t - hb0) / (RISE0 - hb0)) * 0.6 + 0.4
    add(lp(kick(), 180), t, 0.55 * k * HBGAIN); add(lp(kick(), 180), t + 0.22, 0.38 * k * HBGAIN)
    t += 1.05 - 0.2 * (t - hb0) / (RISE0 - hb0)
# golpe en "no vino"
if HIT: add(lp(kick(), 250), c[HIT], 0.9); add(pad([45, 52, 57], 2.2, 600, a=0.01, r=1.8), c[HIT], 0.35)
# riser
rd = DROP - RISE0; n = noise(rd); tt = np.arange(len(n)) / SR
rs = np.zeros_like(n); seg = int(0.05 * SR)
for o in range(0, len(n), seg):
    fc = 400 + 7000 * (o / len(n)) ** 2
    rs[o:o+seg] = lp(n[o:o+seg], fc)
add(rs * (tt / rd) ** 2, RISE0, 0.35)

# ---------- DROP: solucion, con onda ----------
BPM = BPM_CFG; B = 60 / BPM
prog = [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]]  # C G Am F
END = DUR - 1.6
nb = int((END - DROP) / B)
add(pad([48, 60, 64, 67], 1.2, 3000, a=0.005, r=1.0), DROP, 0.5)  # impacto
for k in range(nb):
    tb = DROP + k * B; ch = prog[(k // 4) % 4]; root = ch[0] - 24
    bar_pos = k % 4
    add(kick(), tb, 0.85)
    if bar_pos in (1, 3): add(clap(), tb, 0.32)
    add(hat(), tb + B / 2, 0.16, 0.4); add(hat(0.03), tb + B * 0.75, 0.07, -0.4)
    add(bass(root, B * 0.45), tb + B / 2, 0.55)
    add(bass(root, B * 0.3), tb, 0.35)
    if bar_pos == 0:
        add(pad(ch, 4 * B + 0.2, 2200, a=0.05, r=0.3), tb, 0.32)
    arp = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[3] + 12]
    add(pluck(arp[(2 * k) % 4]), tb, 0.13, -0.5); add(pluck(arp[(2 * k + 1) % 4]), tb + B / 2, 0.11, 0.5)
# final
add(pad([48, 55, 60, 64, 67], 2.2, 2500, a=0.01, r=1.8), DROP + nb * B, 0.45)
add(kick(), DROP + nb * B, 0.9)

mix = np.stack([L, R], 1)
fade = int(0.8 * SR); mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
mix /= np.abs(mix).max() * 1.12
w = wave.open(f"{V}/music.wav", "wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
w.writeframes((mix * 32767).astype(np.int16).tobytes()); w.close()
print("ok", DROP, nb)
