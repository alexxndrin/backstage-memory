"""Five original stereo instrumental loops, composed procedurally for this game.
No sampled or third-party music. Run with numpy and ffmpeg from the root."""
import numpy as np
import subprocess
from pathlib import Path
SR=44100
rng=np.random.default_rng(7073)
tracks=[
 ("cherry-riot",164,[40,36,43,38],[76,74,71,74,76,79,78,74],"punk"),
 ("basement-static",138,[45,45,43,38],[69,72,74,72,67,69,67,64],"garage"),
 ("broken-signal",118,[42,38,45,40],[73,76,78,76,69,71,73,71],"alt"),
 ("last-train",86,[45,41,36,43],[76,72,69,72,74,71,67,71],"clean"),
 ("electric-hearts",142,[41,37,44,39],[77,80,84,82,80,77,75,72],"electro"),
]
def freq(note):return 440*2**((note-69)/12)
def wave(note,duration,kind,detune=0):
 t=np.arange(int(SR*duration))/SR; f=freq(note+detune)
 phase=2*np.pi*f*t
 # plucked strings, harmonics varying in decay, mildly detuned double-track
 if kind=="bass": y=np.sin(phase)+.27*np.sin(phase*2)+.08*np.sin(phase*3); y=np.tanh(y*1.6)*np.exp(-t*3)
 elif kind=="synth": y=np.tanh(2.4*(np.sin(phase)+.45*np.sin(2*phase)+.22*np.sin(3*phase)))*np.exp(-t*4)
 else:
  y=sum((1/n)*np.sin(phase*n+0.03*np.sin(t*21*n))*np.exp(-t*(2+n*.65)) for n in range(1,10))
  if kind=="dist": y=np.tanh(4*y)*.68
 y*=np.minimum(t/.006,1)*np.minimum((duration-t)/.018,1).clip(0,1)
 return y
def drum(kind,duration):
 t=np.arange(int(SR*duration))/SR;n=rng.normal(size=len(t))
 if kind=="kick": y=np.sin(2*np.pi*(46*t+2.7*(1-np.exp(-t*48))))*np.exp(-t*12)+.12*n*np.exp(-t*110)
 elif kind=="snare": y=(.7*n+.28*np.sin(2*np.pi*175*t)+.18*np.sin(2*np.pi*318*t))*np.exp(-t*15)
 else: y=np.diff(n,prepend=0)*np.exp(-t*(32 if kind=="open" else 85))*.35
 return y*np.minimum(t/.002,1)
for filename,bpm,roots,melody,kind in tracks:
 beat=60/bpm; total=beat*4*24; mix=np.zeros((int(total*SR),2))
 def put(at,y,volume,pan=0):
  lo=int(at*SR); end=min(len(mix),lo+len(y))
  if end<=lo:return
  mix[lo:end,0]+=y[:end-lo]*volume*np.sqrt((1-pan)/2)
  mix[lo:end,1]+=y[:end-lo]*volume*np.sqrt((1+pan)/2)
 for bar in range(24):
  root=roots[bar%4]; start=bar*4*beat; intensity=.75 if bar<4 or bar>=20 else 1
  for k in range(8):
   at=start+k*beat/2
   if k%4==0 or (kind in ("punk","electro") and k in (3,6)):put(at,drum("kick",.32),.58*intensity)
   if k in (2,6):put(at,drum("snare",.25),.39*intensity,.05)
   put(at,drum("open" if k==7 else "hat",.16),.15 if kind!="clean" else .08,.38)
   bassnote=root+(7 if k==7 else 0)
   if kind=="clean" and k%2:continue
   put(at,wave(bassnote,beat*.48 if kind!="clean" else beat*.9,"bass"),.29)
   if kind=="clean":
    note=root+12+[0,7,12,15,12,7,3,7][k]
    put(at,wave(note,beat*1.25,"clean"),.27,-.55 if k%2 else .5)
   else:
    pattern={"punk":(0,1,2,3,4,5,6,7),"garage":(0,2,3,5,6),"alt":(0,3,4,7),"electro":(0,2,4,6)}[kind]
    if k in pattern:
     dur=beat*(.4 if kind=="punk" else .7)
     for n in [root+12,root+19,root+24]:
      put(at,wave(n,dur,"dist",-.04),.125*intensity,-.7)
      put(at+.007,wave(n,dur,"dist",.045),.125*intensity,.7)
   if bar>=4 and k in (0,2,3,4,6,7) and (bar<20 or k%2==0):
    note=melody[(k+bar*2)%len(melody)]
    lead=wave(note,beat*.65 if kind!="clean" else beat*1.45,"synth" if kind=="electro" else "clean" if kind=="clean" else "dist")
    put(at,lead,.16 if kind!="clean" else .22,.12)
    put(at+beat*.75,lead,.045,-.5)
 # stereo peak normalization + gentle saturation and edge fades
 mix=np.tanh(mix*1.6);mix*=.88/max(.01,np.max(np.abs(mix)))
 edge=int(SR*.035);mix[:edge]*=np.linspace(0,1,edge)[:,None];mix[-edge:]*=np.linspace(1,0,edge)[:,None]
 dest=Path("public/media")/(filename+".mp3")
 subprocess.run(["ffmpeg","-v","error","-y","-f","f32le","-ar",str(SR),"-ac","2","-i","-","-b:a","160k",str(dest)],input=mix.astype("<f4").tobytes(),check=True)
 print(dest,round(total,1),"sec")
