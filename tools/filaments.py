"""Integrate three views through the existing periodic matter simulation.

The camera uses these charts as a diffuse field behind individually projected
galaxies. Several nested scales prevent a single sparse cloud of points from
having to stand in for every scale of the web.
"""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image

root = Path(__file__).resolve().parents[1]/'dist/assets'
coords = np.fromfile(root/'models/cosmos.bin',dtype='<u2').reshape(-1,3).astype('f')/65535
rng = np.random.default_rng(2014)
w = 1824
axis = np.linspace(-1,1,w,dtype='f')
fade = np.clip((1 - np.hypot(axis[:,None],axis[None,:]))*5,0,1)
fade *= fade*(3-2*fade)
for k in range(3):
    points = np.roll(coords,k,axis=1)
    x,y,z = ((points - points[13000*(k+1),:]+.5)%1).T
    weights = np.exp(-((z-.5)/(.096+k*.012))**4)
    def density(amt):
        surface = np.zeros((w,w),dtype='f')
        np.add.at(surface, ((x*w).astype(int)%w,(y*w).astype(int)%w),amt)
        return surface
    mass = density(weights)
    sharp = gaussian_filter(mass,1.17)
    light = gaussian_filter(mass,4.6)
    mist = gaussian_filter(mass,15)
    spark = gaussian_filter(density(weights*rng.random(len(x))**16),.79)
    base = .91*sharp**.73+1.55*light**.79
    glow = (mist**.68)*1.68
    t = np.clip(light*3.2+mist*2.5,0,1)
    rgb = np.stack([base*(.36+t*.75)+.34*glow+spark*5.3,
                    base*(.69+t*.065)+.33*glow+spark*4.2,
                    base*(1.44-t*.85)+.89*glow+spark*2.9],axis=-1)
    image = (255*(1-np.exp(-rgb*1.25))*fade[:,:,None]).round().clip(0,255).astype('uint8')
    print(k,np.percentile(image,[50,75,90,98,99.9]),flush=True)
    Image.fromarray(image).save(root/f'images/web{k}.webp',quality=95,method=5)
