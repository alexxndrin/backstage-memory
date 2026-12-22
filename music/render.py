"""Original procedural loops. Run from project root with numpy and ffmpeg."""
import numpy as np
import subprocess
rng=np.random.default_rng(707)
for song,bpm,roots,notes in [('Neon',150,[40,36,43,38],[12,19,24,26,24,19,14,19]),('Afterhours',114,[45,41,36,43],[24,19,14,12,19,24,31,26])]:
    step=round(44100*30/bpm)
    mix=np.zeros(step*128)
    def add(k,n,v):
        i=k*step
        t=np.arange(n*step)/44100
        mix[i:i+len(t)]+=v(t)*np.minimum(1,t*300)*np.minimum(1,(t[-1]-t)*80)
    for k in range(128):
        r=roots[k//8%4]
        f=2*np.pi*440*2**((r-69)/12)
        if k%8 in (0,3,4,6):
            add(k,1,lambda t: .63*np.sin(300*t+40*(1-np.exp(-40*t)))*np.exp(-17*t))
        if k%4==2:
            add(k,1,lambda t: (.25*rng.normal(size=t.size)+.3*np.sin(1150*t))*np.exp(-19*t))
        add(k,1,lambda t: .07*np.diff(rng.normal(size=t.size+1))*np.exp(-t*(45 if k%2 else 95)))
        add(k,1,lambda t:.26*np.tanh(2*np.sin(f*t*(2 if k%8==7 else 1)))*np.exp(-4*t))
        if k%4 in (0,3):
            add(k,1,lambda t:.14*np.tanh(3*(np.sin(2*f*t)+np.sin(3.004*f*t)+.6*np.sin(4*f*t)))*np.exp(-7*t))
        if k%8 not in (1,5) and k>=16:
            a=f*2**((notes[(k+k//32)%8]+12)/12)
            add(k,1,lambda t:.17*(np.sin(a*t+.04*np.sin(t*35))+.26*np.sin(2*a*t))*np.exp(-8*t))
    y=np.tanh(mix+.19*np.roll(mix,3*step))
    subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar','44100','-ac','1','-i','-','-b:a','128k','public/media/'+song+'.mp3'],input=y.astype('<f4').tobytes(),check=True)
