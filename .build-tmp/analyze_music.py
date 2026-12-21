import sys, wave, numpy as np
from scipy import signal
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

path = sys.argv[1] if len(sys.argv) > 1 else '.build-tmp/music_full.wav'
tag = sys.argv[2] if len(sys.argv) > 2 else 'first'
w = wave.open(path, 'rb'); sr = w.getframerate(); n = w.getnframes(); ch = w.getnchannels()
x = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768.0
x = x.reshape(-1, ch); L, R = x[:, 0], x[:, 1]; mono = (L + R) * .5
dur = len(mono) / sr
db = lambda v: 20 * np.log10(max(v, 1e-9))
print(f'file={path} sr={sr} dur={dur:.3f}s peak={np.abs(x).max():.4f} rmsL={db(np.sqrt(np.mean(L**2))):.2f}dBFS rmsR={db(np.sqrt(np.mean(R**2))):.2f}dBFS rmsMono={db(np.sqrt(np.mean(mono**2))):.2f}dBFS dcL={L.mean():.5f} corr={np.corrcoef(L,R)[0,1]:.3f}')
secs = [('intro', 0, 7.5), ('A', 7.5, 37.5), ("A'", 37.5, 67.5), ('B', 67.5, 97.5), ("A''", 97.5, 127.5)]
for name, a, b in secs:
    if a >= dur: continue
    b = min(b, dur); seg = mono[int(a*sr):int(b*sr)]; sL = L[int(a*sr):int(b*sr)]; sR = R[int(a*sr):int(b*sr)]
    print(f'  {name:5s} {a:6.1f}-{b:6.1f}s rms={db(np.sqrt(np.mean(seg**2))):6.2f}dBFS peak={np.abs(seg).max():.3f} corr={np.corrcoef(sL,sR)[0,1]:.2f}')
# 2s timeline
win = int(2 * sr); rows = []
for i in range(0, len(mono) - win + 1, win):
    seg = mono[i:i+win]; rows.append((i/sr, db(np.sqrt(np.mean(seg**2))), np.abs(seg).max()))
print('rms timeline (2s windows, dBFS):')
print(' '.join(f'{t:.0f}:{v:.0f}' for t, v, p in rows))
# silence check: longest stretch under -55 dBFS in 50ms frames
hop = int(.05 * sr); rm = np.array([np.sqrt(np.mean(mono[i:i+hop]**2)) for i in range(0, len(mono)-hop, hop)])
low = np.where(rm < 10**(-55/20))[0]; longest = 0; cur = 0; start_low = None; best = None
for k in range(len(rm)):
    if rm[k] < 10**(-55/20): cur += 1; start_low = k if start_low is None else start_low
    else:
        if cur > longest: longest, best = cur, (start_low, k)
        cur = 0; start_low = None
if cur > longest: longest, best = cur, (start_low, len(rm))
print(f'longest stretch below -55dBFS: {longest*0.05:.2f}s at {best[0]*0.05 if best else 0:.2f}s; quiet frames {len(low)}/{len(rm)}')
# spectral band balance over A2 and B
def band_balance(a, b):
    seg = mono[int(a*sr):int(b*sr)]
    f, p = signal.welch(seg, sr, nperseg=8192)
    bands = [(20, 120), (120, 300), (300, 700), (700, 1500), (1500, 3000), (3000, 6000), (6000, 11000)]
    tot = p[(f >= 20) & (f <= 11000)].sum()
    return ' '.join(f'{lo}-{hi}:{10*np.log10(max(p[(f>=lo)&(f<hi)].sum()/tot,1e-12)):.1f}dB' for lo, hi in bands), f, p
for name, a, b in [('A2', 37.5, 67.5), ('B', 67.5, 97.5), ('intro', 0, 7.5)]:
    txt, f, p = band_balance(a, min(b, dur)); print(f'bands {name}: {txt}')
# correlation between cycles / structural similarity & pitch content: chroma over A2 and B
def chroma(a, b):
    seg = mono[int(a*sr):int(b*sr)]; f, p = signal.welch(seg, sr, nperseg=16384)
    m = (f > 60) & (f < 2000); pc = np.zeros(12)
    for fi, pi in zip(f[m], p[m]):
        midi = 69 + 12 * np.log2(fi / 440.0); k = int(round(midi)) % 12; pc[k] += pi
    names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
    order = np.argsort(pc)[::-1]; tot = pc.sum()
    return ' '.join(f'{names[k]}:{100*pc[k]/tot:.1f}%' for k in order)
for name, a, b in [('A', 7.5, 37.5), ('A2', 37.5, 67.5), ('B', 67.5, 97.5), ("A''", 97.5, 127.5)]:
    print(f'chroma {name}: {chroma(a, b)}')
# onset/tempo check: RMS envelope autocorrelation
env = np.sqrt(signal.convolve(mono**2, np.ones(hop)/hop, mode='same')[::hop]); env = env - env.mean()
ac = signal.correlate(env, env, mode='full')[len(env)-1:]; ac = ac / ac[0]
lags = np.arange(len(ac)) * .05
m = (lags > .25) & (lags < 3.5); pk = signal.find_peaks(ac[m], height=.05)[0]
print('envelope autocorr peaks (lag s, strength):', ', '.join(f'{lags[m][k]:.2f}({ac[m][k]:.2f})' for k in pk[:8]))
# STFT spectrogram plot + waveform timeline
fig, axs = plt.subplots(3, 1, figsize=(16, 9), gridspec_kw={'height_ratios': [1, 2, 1.1]})
t = np.arange(len(mono)) / sr
step = max(1, len(mono) // 16000)
axs[0].plot(t[::step], L[::step], lw=.25, color='#1b6d61'); axs[0].plot(t[::step], R[::step], lw=.25, color='#b9814b', alpha=.55); axs[0].set_xlim(0, dur); axs[0].set_title(f'Waveform L/R — {tag}'); axs[0].set_ylabel('amp')
f, tt, S = signal.spectrogram(mono, sr, nperseg=4096, noverlap=3072)
keep = f <= 6000; dbS = 10 * np.log10(S[keep] + 1e-12)
axs[1].imshow(dbS, origin='lower', aspect='auto', extent=[tt[0], tt[-1], f[keep][0], f[keep][-1]], cmap='magma', vmin=dbS.max()-85, vmax=dbS.max()-5)
axs[1].set_title('Spectrogram (0–6 kHz, dB)'); axs[1].set_ylabel('Hz')
for name, a, b in secs:
    if a < dur: axs[0].axvline(a, color='#bbb', lw=.5); axs[1].axvline(a, color='#fff', lw=.5, alpha=.35); axs[1].text(a+.5, 5600, name, color='white', fontsize=9, alpha=.85)
# chroma profile per section
names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
for si, (name, a, b) in enumerate(secs):
    if a >= dur: continue
    seg = mono[int(a*sr):int(b*sr)]; fq, p = signal.welch(seg, sr, nperseg=16384); m = (fq > 60) & (fq < 2000); pc = np.zeros(12)
    for fi, pi in zip(fq[m], p[m]): pc[int(round(69 + 12 * np.log2(fi / 440.0))) % 12] += pi
    pc = 100 * pc / pc.sum(); axs[2].bar(np.arange(12) + (si - 2) * .16, pc, width=.15, label=name)
axs[2].set_xticks(np.arange(12)); axs[2].set_xticklabels(names); axs[2].set_ylabel('chroma %'); axs[2].legend(ncol=5, fontsize=8); axs[2].set_title('Chroma energy by section (G major pentatonic expected)')
plt.tight_layout(); outp = f'.build-tmp/audio_{tag}.png'; plt.savefig(outp, dpi=110); print('plot', outp)
# envelope plot separate zoom of RMS
fig, ax = plt.subplots(figsize=(16, 3))
ax.plot(t[::step], mono[::step], lw=.25, color='#333'); ax.set_xlim(0, dur); ax.set_title(f'Full mix — {tag}'); plt.tight_layout(); plt.savefig(f'.build-tmp/wave_{tag}.png', dpi=110)
