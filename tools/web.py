"""Generate an illustrative 3D density field and point sample.

This is a dimensionless, periodic particle-mesh calculation. The expansion
law assumes a matter-dominated background. Neither the power spectrum nor the
initial phases are measurements of our observable universe.
"""

import ctypes as c
import os
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from scipy import fft

root = Path(__file__).resolve().parents[1]
with TemporaryDirectory() as temp:
    obj = Path(temp) / "cic.so"
    subprocess.run(
        [
            "c++",
            "-std=c++17",
            "-O3",
            "-fPIC",
            "-shared",
            str(root / "tools" / "particles.cpp"),
            "-o",
            str(obj),
        ],
        check=True,
    )
    lib = c.CDLL(str(obj))
lib.deposit.argtypes = [c.c_void_p, c.c_void_p, c.c_int, c.c_int]
lib.sample.argtypes = [c.c_void_p, c.c_void_p, c.c_void_p, c.c_int, c.c_int]
lib.deposit.restype = lib.sample.restype = None

n = int(os.getenv("WEB_SIZE", "216"))
if n < 4 or n > 512 or n % 2:
    raise ValueError("Choose an even WEB_SIZE between 4 and 512 for the inverse real FFT.")
sample_count = int(os.getenv("SAMPLE_COUNT", str(min(620_000, n**3))))
if not 0 < sample_count <= n**3:
    raise ValueError("SAMPLE_COUNT must be between 1 and the mesh particle count.")
rng = np.random.default_rng(3105)
kx = np.float32(fft.fftfreq(n) * np.pi * 2)
k = [kx[:, None, None], kx[None, :, None], np.float32(fft.rfftfreq(n) * np.pi * 2)[None, None, :]]
k2 = sum(a * a for a in k)
k2[0, 0, 0] = 1
initial = fft.rfftn(rng.standard_normal((n, n, n), dtype=np.float32), workers=3)
initial *= (k2**0.25 / (1 + k2 / 0.049) ** 0.91) * np.exp(-k2 * 0.126)
initial[0, 0, 0] = 0
initial *= 0.144 / fft.irfftn(initial, workers=3).std()
green = (1j / k2 * np.exp(-k2 * 0.014)).astype(np.complex64)
green[0, 0, 0] = 0

p = np.stack(np.meshgrid(*([np.arange(n, dtype=np.float32)] * 3), indexing="ij"), axis=-1).reshape(
    -1, 3
)
count = len(p)


def accel(rho, at):
    f = np.empty_like(at)
    potential = rho * green
    for axis in range(3):
        field = np.ascontiguousarray(fft.irfftn(potential * k[axis], workers=3))
        lib.sample(at.ctypes.data, field.ctypes.data, f.ctypes.data + 4 * axis, count, n)
    return f


velocity = accel(initial, p)
p += velocity
out = root / "dist" / "assets" / "models"
out.mkdir(exist_ok=True, parents=True)


def snapshot():
    # Encode positions to 16 bits per axis. Retain a deterministic sample
    # and periodically wrap it at render time to explore a larger region.
    selected = np.random.default_rng(7).choice(len(p), size=sample_count, replace=False)
    x = (p[selected] / n) % 1
    packed = (x * 65535).round().astype("<u2")
    packed.tofile(out / os.getenv("WEB_OUTPUT", "cosmos.bin"))


# Log-scale-factor steps, with drag integrated over each kick.
step = 0.107
drag = np.float32(np.exp(-0.5 * step))
for i in range(int(os.getenv("WEB_STEPS", "31"))):
    grid = np.zeros((n, n, n), np.float32)
    lib.deposit(p.ctypes.data, grid.ctypes.data, count, n)
    g = accel(fft.rfftn(grid - 1, workers=3), p)
    velocity *= drag
    velocity += g * (3 * (1 - drag))
    p[:] = (p + velocity * step) % n
    if i % 6 == 0:
        print("step", i, f"  contrast {grid.std():.2f}", flush=True)
snapshot()
