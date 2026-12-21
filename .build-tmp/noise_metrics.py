import wave, numpy as np
from scipy import signal
w=wave.open(r'.build-tmp\music_clean.wav','rb'); sr=w.getframerate(); x=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).astype(np.float64)/32768; x=x.reshape(-1,2); m=x.mean(axis=1)
db=lambda v:20*np.log10(max(v,1e-12))
for name,a,b in [('opening 0-1.4s',0,1.4),('full cycle',0,127.5),('A2',37.5,67.5),('B',67.5,97.5)]:
    s=m[int(a*sr):int(b*sr)]; hop=int(.05*sr); rms=np.array([np.sqrt(np.mean(s[i:i+hop]**2)) for i in range(0,len(s)-hop,hop)])
    vals=[round(float(db(rms.min())),1),round(float(db(np.percentile(rms,5))),1),round(float(db(np.median(rms))),1),round(float(db(np.percentile(rms,95))),1),round(float(db(rms.max())),1)]
    print(name,'frame RMS dBFS min/p5/p50/p95/max:', vals)
f,p=signal.welch(m[int(67.5*sr):int(97.5*sr)],sr,nperseg=16384); band=(f>=20)&(f<=12000)
fl=np.exp(np.mean(np.log(p[band]+1e-20)))/np.mean(p[band]); print('spectral flatness B (20Hz-12k; ~0 tonal, ~1 white):',round(float(fl),5))
print('energy share above 8k / 4-8k (% of 20-12k):',round(float(100*p[(f>=8000)&(f<=12000)].sum()/p[band].sum()),4),round(float(100*p[(f>=4000)&(f<8000)].sum()/p[band].sum()),3))
rng=np.random.default_rng(1); nz=rng.standard_normal(sr*30); f2,p2=signal.welch(nz,sr,nperseg=16384); b2=(f2>=20)&(f2<=12000); print('reference white-noise flatness:',round(float(np.exp(np.mean(np.log(p2[b2]+1e-20)))/np.mean(p2[b2])),5))
# inter-sample max jump in mastered mix (click / discontinuity check)
d=np.abs(np.diff(m)); print('max sample-to-sample jump:',round(float(d.max()),4),'at',round(float(d.argmax()/sr),3),'s; 99.99th pct:',round(float(np.percentile(d,99.99)),4))
# DC and clipping
print('DC L/R:',round(float(x[:,0].mean()),6),round(float(x[:,1].mean()),6),'samples>=0.99:',int((np.abs(x)>=.99).sum()))
