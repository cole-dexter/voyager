"""Project seeded 3D shells of gas into depth layers for the traveling camera.

These are illustrations of the relevant shapes, not fitted density models.
Larger structures are integrated as columns. Fine turbulent structure below
the voxel size is synthesized in the projected plane.
"""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter, zoom, map_coordinates
from PIL import Image

assets = Path(__file__).resolve().parents[1] / 'dist/assets/images'
rng = np.random.default_rng(194812)
n = 240
scale = 6
axis = np.linspace(-1.43, 1.43, n, dtype=np.float32)
z, y, x = np.ix_(axis, axis, axis)


def field(width, step, dim):
    size = max(3, int(width/step))
    grid = rng.standard_normal((size,)*dim, dtype=np.float32)
    tex = zoom(grid, width/size, order=1 if dim==3 else 3, mode='reflect')
    return (tex - tex.mean()) / tex.std()


def save(name, base, tint, amount, fine):
    width = scale * n
    image = zoom(base, scale, order=3).clip(0)
    detail = np.zeros_like(image)
    for j in range(6):
        detail += field(width, 32 / (2**j), 2) * 0.66**j
    coords = np.indices(image.shape, dtype=np.float32)
    for arr in coords:
        arr += detail*1.3 + field(width,49,2)*3 + field(width,140,2)*6
    image = map_coordinates(image, coords, order=1)
    image *= np.exp(detail*fine) * amount
    warm = zoom(tint, scale, order=3) + detail*.115
    cold, hot = np.array([.19,.51,1.0]), np.array([1.,.47,.21])
    if name.startswith('wind'):
        cold, hot = np.array([.18,.54,1.]), np.array([.58,.89,1.])
    if name == 'dust':
        cold, hot = np.array([.46,.47,.94]), np.array([1.,.56,.37])
    rgb = cold + (hot-cold)*np.clip(warm,0,1)[:,:,None]
    pixels = (1-np.exp(-rgb*image[:,:,None]))*255
    print(name, np.percentile(pixels,[50,90,97,99.9,100]),flush=True)
    Image.fromarray(pixels.round().astype('uint8')).save(assets/(name+'.webp'),quality=93, method=5)


for k in ['wind','bubble','dust']:
    irregular = k != 'wind'
    swirl, noise = np.zeros((n, n, n), np.float32), np.zeros((n, n, n), np.float32)
    for i in range(6):
        octave = field(n, 52/2**i, 3)
        swirl += octave*(.57**i)
        noise += octave*(.82**i)
    if k=='dust':
        radius = np.sqrt(x*x+y*y+z*z)
        filaments = np.exp(-np.square((y+.44*x+.18*np.sin(x*7+z*3)-.15*swirl)/.265))
        gas = filaments * (1-np.clip(radius/1.3,0,1)**2)**2 * np.exp(.92*noise)
        save(k,gas.mean(0),.52+field(n,40,2)*.36,.78,.37)
        continue
    radius = np.sqrt((x+.035)**2 + (y*1.035)**2 + z*z)
    warp = radius + swirl * (.12 if irregular else .027)
    shell = np.exp(-np.square((warp-.97)/(.076 if irregular else .042)))
    shell += np.exp(-np.square((warp-.95)/.18))*.14
    if not irregular:
        shell += .17*np.exp(-np.square((warp-.76)/.035))
    shell *= np.exp(noise*(.91 if irregular else .46))
    shell *= (1-np.clip((radius-1.12)/.26,0,1))**2
    for j,half in enumerate(np.split(shell,2)):
        tint = .18-.42*axis[None,:]-.3*axis[:,None]+field(n,55,2)*.25
        save(k+str(j),half.mean(0),tint, .88 if irregular else 1.62, .28 if irregular else .16)
