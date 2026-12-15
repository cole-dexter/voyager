"""Original music for Voyager. Additive and noise instruments, no samples.

Run with Python 3.11+, NumPy and SciPy. The score is timed to the absolute
camera cues in film.js. The longer wind-and-keys arrangement loops in the site.
"""

import argparse
from math import pi, sqrt
from pathlib import Path

import numpy as np
from scipy.io.wavfile import write
from scipy.signal import butter, fftconvolve, sosfilt

RATE = 48000
T = 2 * pi
rng = np.random.default_rng(19770905)
base = Path(__file__).resolve().parents[1]
output = base / ".render"
output.mkdir(exist_ok=True)


def freq(note):
    return 440 * 2 ** ((note - 69) / 12)


def sec(t):
    return round(RATE * t)


def clock(length):
    return np.arange(sec(length), dtype=np.float32) / RATE


def filter_track(x, mode, f, n=2):
    return sosfilt(butter(n, f, btype=mode, output="sos", fs=RATE), x, axis=0).astype("f")


def noise(t, low, high):
    b = filter_track(rng.normal(0, 1, len(t)).astype("f"), "bandpass", [low, high])
    return b / (b.std() + 1e-7)


def ramp(u):
    v = np.clip(u, 0, 1)
    return v * v * (3 - 2 * v)


def envelope(t, attack, hold, tail):
    return (
        ramp(t / attack)
        * np.exp(-np.maximum(t - hold, 0) * 4.5 / tail)
        * ramp((hold + tail - t) / 0.25)
    )


class Mix:
    def __init__(self, length, loop=False):
        self.loop = loop
        self.n = sec(length)
        self.direct = np.zeros((self.n, 2), dtype="f")
        self.room = np.zeros_like(self.direct)
        self.delay = np.zeros_like(self.direct)

    def add(self, start, sig, gain=1, pan=0, wet=0.35, echo=0):
        if sig.ndim == 1:
            sig = sig[:, None] * np.array([sqrt(0.5 - pan * 0.48), sqrt(0.5 + pan * 0.48)], "f")
        a = sec(start)
        sig = (sig * gain).astype("f")
        if not self.loop and a < 0:
            sig = sig[-a:]
            a = 0
        if self.loop:
            a %= self.n
        if a >= self.n:
            return
        n = min(len(sig), self.n - a)
        for buf, amount in [(self.direct, 1), (self.room, wet), (self.delay, echo)]:
            if amount == 0:
                continue
            buf[a : a + n] += sig[:n] * amount
            if self.loop and n < len(sig):
                buf[: len(sig) - n] += sig[n:] * amount

    def pad(self, start, notes, hold, level=0.08, rise=1.1, release=3, edge=0.5):
        # A slowly drifting chorale. Pairs of slightly detuned oscillators
        # have independent phases and envelopes for a real stereo width.
        for i, n in enumerate(notes):
            t = clock(hold + release)
            env = envelope(t, rise * (0.76 + rng.random() * 0.54), hold, release)
            f = freq(n)
            stereo = np.zeros((len(t), 2), dtype="f")
            for detune, pan in [(-0.0029, -0.8), (0.0001, 0.07), (0.00265, 0.82)]:
                offset = rng.random() * T
                phase = (T * f * (1 + detune)) * t + offset
                phase += 0.088 * np.sin(t * (T * 3.8 + rng.random()) + offset)
                phase += 0.156 * np.sin(t * (T * 0.192 + rng.random()) - offset)
                w = (
                    np.sin(phase)
                    + 0.34 * np.sin(2 * phase + 0.34)
                    + 0.167 * np.sin(3 * phase + 0.11)
                    + edge
                    * (
                        0.195 * np.sin(4 * phase)
                        + 0.117 * np.sin(5 * phase + 0.55)
                        + 0.092 * np.sin(6 * phase)
                    )
                )
                w *= 0.79 + 0.208 * np.sin(t * 1.09 + offset)
                stereo[:, 0] += w * sqrt(0.5 - pan * 0.45)
                stereo[:, 1] += w * sqrt(0.5 + pan * 0.45)
            amp = level * (0.85 + 0.21 * rng.random()) / sqrt(1 + f / 620)
            self.add(start + rng.uniform(-0.06, 0.06), stereo * env[:, None], amp, wet=0.58)

    def bass(self, start, n, hold, amp=0.29, release=1.1):
        t = clock(hold + release)
        p = T * freq(n) * t + 0.085 * np.sin(T * 1.6 * t)
        wave = (
            np.sin(p) + 0.56 * np.sin(2 * p + 0.22) + 0.20 * np.sin(3 * p) + 0.118 * np.sin(4 * p)
        )
        env = envelope(t, 0.12, hold, release) * (0.88 + 0.12 * np.cos(t * T / 1.5))
        self.add(start, wave * env, amp, wet=0.045)

    def key(self, start, n, gain=0.14, pan=0, decay=2.9, bright=0.55, echo=0.22):
        # Bell-like felt keys with slightly stretched overtones and sympathetic
        # resonance. The attack has a separate filtered hammer noise component.
        t = clock(decay * 1.8)
        f = freq(n)
        tone = np.zeros_like(t)
        for k, a in [
            (1, 1),
            (2, 0.57),
            (3, 0.22),
            (4, 0.175),
            (5, 0.08),
            (6, 0.024),
            (7, 0.017),
            (9, 0.022),
        ]:
            if k * f > 11200:
                continue
            p = T * f * k * (1 + 0.00016 * k * k) * t
            damp = np.exp(-(2.55 + 0.995 * (k - 1)) * t / decay)
            tone += (
                a
                * (1 if k == 1 else bright)
                * damp
                * (np.sin(p) + 0.42 * np.sin(p * 1.00161 + 0.056))
            )
        tone *= ramp(t / 0.009) * ramp((decay * 1.8 - t) / 0.25)
        tone += 0.07 * bright * noise(t, 400, 3800) * np.exp(-t * 72) * ramp(t / 0.002)
        self.add(start, tone, gain, pan, wet=0.52, echo=echo)

    def pulse(self, start, n, gain=0.1, pan=0, decay=0.214):
        t = clock(0.78)
        p = T * freq(n) * (t + 0.0016 * (1 - np.exp(-51 * t)))
        wave = (
            np.sin(p)
            + 0.38 * np.sin(2 * p) * np.exp(-t * 8)
            + 0.22 * np.sin(3 * p) * np.exp(-t * 41)
        )
        wave *= np.exp(-t / decay) * ramp(t / 0.012) * ramp((0.78 - t) / 0.2)
        self.add(start, wave, gain, pan, wet=0.23, echo=0.075)

    def ping(self, start, hz, gain, pan):
        t = clock(0.58)
        envelope = ramp(t / 0.018) * np.exp(-t * 6.6) * ramp((0.58 - t) / 0.19)
        p = T * hz * t
        self.add(start, envelope * (np.sin(p) + 0.16 * np.sin(p * 2.007)), gain, pan, 0.51, 0.31)

    def passby(self, peak, width, weight, dir=1, lift=1):
        t = clock(2.68 * width)
        u = (t - width * 1.41) / width
        air = noise(t, 1350, 10400) * 0.30
        middle = noise(t, 230, 1240) * 0.52
        body = noise(t, 49, 303) * 0.59
        env = np.exp(-2.7 * abs(u)) * ramp(t / 0.19) * ramp((t[-1] - t) / 0.19)
        doppler = T * (213 * t - 51 * width * np.log(np.cosh(3 * u)))
        wave = air * lift * np.exp(-0.97 * abs(u)) + middle * lift + body + 0.185 * np.sin(doppler)
        motion = np.tanh(u * 3.1) * dir
        stereo = (
            wave[:, None] * np.array([np.sqrt(0.5 - 0.38 * motion), np.sqrt(0.5 + 0.38 * motion)]).T
        )
        self.add(peak - width * 1.41, stereo * env[:, None], weight, wet=0.42)

    def hit(self, start, gain=0.4, sustain=1.23, root=47):
        t = clock(3.25)
        p = T * (root * t + 3.57 * (1 - np.exp(-31 * t)) + 0.74 * (1 - np.exp(-108 * t)))
        sound = np.sin(p) + 0.41 * np.sin(2 * p + 0.05) + 0.146 * np.sin(2.93 * p) * np.exp(-t * 15)
        sound += 0.22 * noise(t, 120, 1750) * np.exp(-t * 12)
        env = ramp(t / 0.004) * np.exp(-3.53 * t / sustain) * ramp((t[-1] - t) / 0.2)
        self.add(start, sound * env, gain, wet=0.175)

    def airy(self, start, duration, gain):
        t = clock(duration + 3.8)
        air = np.stack(
            [
                noise(t, 950, 5400) * 0.15 + noise(t, 100, 680) * 0.46 + noise(t, 42, 95) * 0.48
                for i in range(2)
            ],
            -1,
        )
        self.add(start, air * envelope(t, 2.2, duration, 3.8)[:, None], gain, wet=0.32)

    def finish(self, name):
        delay = filter_track(self.delay, "bandpass", [285, 5100])
        for i in range(1, 6):
            lag = sec(0.375 * i)
            sig = np.roll(delay[:, ::-1] if i % 2 else delay, lag, axis=0)
            if not self.loop:
                sig[:lag] = 0
            self.direct += sig * 0.465 ** (i - 1)
            self.room += sig * 0.165**i
        send = filter_track(self.room, "highpass", 155, 2)
        hall = np.zeros_like(send)
        for i in range(2):
            t = clock(5.5)
            # Stereo early reflections, diffuse dark tail, short high-frequency tail.
            ir = (
                noise(t, 290, 2240) * np.exp(-1.47 * t)
                + noise(t, 2450, 6650) * np.exp(-3.13 * t) * 0.25
                + noise(t, 126, 320) * np.exp(-1.6 * t) * 0.23
            )
            ir *= ramp((t - 0.032) / 0.15)
            ir /= np.linalg.norm(ir) * 2.09
            for delay, gain in [(0.034, 0.17), (0.061, -0.147), (0.096, 0.112), (0.122, -0.076)]:
                ir[sec(delay + rng.uniform(0.001, 0.011))] += gain
            reverb = fftconvolve(0.8 * send[:, i] + 0.2 * send[:, 1 - i], ir)
            hall[:, i] = reverb[: self.n]
            if self.loop:
                hall[: len(reverb) - self.n, i] += reverb[self.n :]
        audio = self.direct + 0.73 * hall
        if self.loop:
            pad = sec(0.65)
            audio = filter_track(np.concatenate([audio[-pad:], audio]), "highpass", 31, 2)[pad:]
        else:
            audio = filter_track(audio, "highpass", 31, 2)
            audio *= ramp(clock(self.n / RATE) / 0.023)[:, None]
            audio *= ramp(clock(self.n / RATE)[::-1] / 0.49)[:, None]
        audio = np.tanh(1.26 * audio)
        print(name, "peak / rms", np.max(np.abs(audio)), np.sqrt(np.mean(audio**2)), flush=True)
        write(output / (name + ".wav"), RATE, audio.astype("f"))


# The same four-note idea (E B F# G) is heard first as radio tones and later
# voiced in octaves as the entire disk of the Milky Way comes into view.
def score():
    global rng
    rng = np.random.default_rng(19770905)
    m = Mix(36)
    m.airy(-2, 14, 0.043)
    m.airy(11, 8, 0.029)
    m.airy(20, 15, 0.036)
    parts = [
        (0, 3, 28, [47, 52, 55, 59, 66], 0.058),
        (3, 3, 24, [43, 48, 52, 59, 62], 0.074),
        (6, 3, 31, [43, 50, 55, 59, 62, 69], 0.071),
        (9, 3, 26, [45, 50, 57, 62, 64, 66], 0.082),
        (12, 3, 28, [47, 52, 54, 59], 0.031),
        (15, 3.75, 24, [43, 48, 52, 59, 62, 67], 0.088),
        (18.75, 3.75, 31, [43, 50, 55, 59, 62, 66], 0.108),
        (22.5, 3, 26, [45, 50, 54, 57, 64, 69], 0.06),
        (25.5, 3, 28, [47, 52, 55, 59, 66, 71], 0.095),
        (28.5, 3.75, 24, [43, 48, 52, 55, 59, 62, 67, 71], 0.108),
        (32.25, 3.75, 26, [45, 50, 54, 57, 64, 69], 0.07),
    ]
    for k, (time, dur, root, notes, amp) in enumerate(parts):
        m.bass(time, root, dur - 0.21, 0.165 if k == 4 else 0.243)
        m.pad(
            time - 0.36,
            notes,
            dur + 0.16,
            amp,
            rise=0.34 if k == 0 else 0.854,
            edge=0.72 if k >= 6 else 0.37,
        )
        if k in [4, 7, 10]:
            continue
        steps = round(dur / 0.375)
        intervals = [12, 19, 24, 19, 12, 24, 19, 24]
        for i in range(steps):
            if k < 2 and i % 2:
                continue
            pitch = root + intervals[i % 8]
            m.pulse(
                time + i * 0.375,
                pitch,
                [0.14, 0.061, 0.088, 0.066][i % 4] * (1 if k >= 2 else 0.75),
                pan=np.sin(i * 1.12) * 0.32,
                decay=0.177 if i % 2 else 0.241,
            )
        # High, rapidly repeating lights become audible as the scale grows.
        if k in (5, 6, 8, 9):
            pattern = [2, 4, 1, 3, 2, 3, 1, 4]
            for i in range(steps * 2):
                note = notes[pattern[i % 8]] + 12
                m.pulse(
                    time + 0.1875 * i,
                    note,
                    0.029 + 0.009 * (i % 3),
                    (-0.44 if i % 2 else 0.44),
                    0.097,
                )
    keys = [
        (0, 64, 0.166),
        (0.75, 71, 0.127),
        (1.5, 78, 0.087),
        (2.25, 79, 0.095),
        (3, 76, 0.126),
        (4.5, 71, 0.103),
        (5.25, 67, 0.076),
        (6, 69, 0.12),
        (6.75, 71, 0.104),
        (7.5, 74, 0.118),
        (8.25, 79, 0.08),
        (9, 78, 0.161),
        (10.5, 76, 0.115),
        (11.25, 69, 0.11),
        (12, 64, 0.12),
        (13.5, 71, 0.083),
        (15, 76, 0.16),
        (15.75, 79, 0.122),
        (16.5, 83, 0.129),
        (17.25, 81, 0.09),
        (18, 79, 0.11),
        (18.75, 86, 0.167),
        (19.5, 83, 0.09),
        (20.25, 81, 0.116),
        (21, 79, 0.12),
        (21.75, 74, 0.07),
        (22.5, 76, 0.157),
        (24, 74, 0.13),
        (24.75, 69, 0.074),
        (25.5, 71, 0.176),
        (26.25, 78, 0.108),
        (27, 79, 0.137),
        (27.75, 83, 0.142),
        (28.5, 86, 0.18),
        (29.25, 83, 0.129),
        (30, 79, 0.136),
        (31.5, 76, 0.113),
        (32.25, 78, 0.162),
        (33.75, 76, 0.115),
        (34.5, 71, 0.113),
        (35.25, 64, 0.098),
    ]
    for i, (at, note, gain) in enumerate(keys):
        m.key(
            at,
            note,
            gain,
            pan=0.23 * np.sin(i * 0.87),
            decay=2.65 if note < 80 else 3.35,
            bright=0.44,
        )
        if at in [3, 6, 9, 15, 18.75, 22.5, 25.5, 28.5, 32.25]:
            m.key(at + 0.024, note - 12, gain * 0.86, pan=-0.18, decay=3.4, bright=0.5)
    for t, g in [
        (0, 0.39),
        (3, 0.29),
        (5.95, 0.47),
        (7.47, 0.29),
        (9, 0.57),
        (15, 0.49),
        (18.76, 0.61),
        (22.36, 0.38),
        (25.5, 0.52),
        (28.57, 0.65),
        (32.25, 0.46),
        (35.42, 0.19),
    ]:
        m.hit(t, g, sustain=1.74 if t in [9, 18.76, 28.57] else 1.12)
    for t, width, level, direction in [
        (2.78, 0.95, 0.213, 1),
        (5.52, 0.87, 0.186, -1),
        (7.23, 0.75, 0.16, 1),
        (8.96, 1.25, 0.257, -1),
        (11.86, 0.76, 0.095, 1),
        (15.09, 1.28, 0.21, -1),
        (18.69, 1.97, 0.226, 1),
        (22.31, 1.1, 0.191, -1),
        (25.48, 1.12, 0.255, 1),
        (28.41, 1.88, 0.277, -1),
        (32.19, 1.07, 0.105, 1),
        (35.46, 0.72, 0.167, -1),
    ]:
        m.passby(
            t,
            width,
            level * 0.69,
            direction,
            lift=0.45 if t in (7.23, 11.86, 22.31, 32.19) else 0.78,
        )
    for i, t in enumerate([0.156, 0.344, 3.53, 12.37, 13.12, 13.87, 14.62, 32.69, 33.44, 34.19]):
        m.ping(
            t,
            [987.77, 1318.51, 1567.98, 987.77][i % 4],
            0.121 if 12 < t < 15 else 0.044,
            0.31 * np.sin(i * 3.5),
        )
    m.finish("passage")


def ambience():
    global rng
    rng = np.random.default_rng(19900214)
    m = Mix(72, loop=True)
    m.airy(-1.2, 38, 0.041)
    m.airy(34.83, 36, 0.038)
    slow = [
        (28, [47, 52, 55, 59, 66]),
        (24, [43, 48, 52, 59, 62]),
        (31, [43, 50, 55, 59, 62]),
        (26, [45, 50, 54, 57, 64]),
        (28, [47, 52, 55, 59, 66]),
        (24, [43, 48, 55, 59, 64]),
        (33, [48, 52, 55, 57, 64]),
        (26, [45, 50, 57, 62, 64]),
    ]
    for i, (root, notes) in enumerate(slow):
        m.pad(9 * i - 2.15, notes, 11, 0.055, rise=3.47, release=5.45, edge=0.26)
        m.bass(9 * i + 0.07, root, 8.26, 0.076, release=4.51)
        for k in range(4):
            m.key(
                9 * i + [0.375, 2.625, 4.125, 7.125][k],
                notes[(i * k + 2 * k + i) % len(notes)] + 12,
                0.049 if k % 2 else 0.071,
                pan=np.sin(i + k) * 0.5,
                decay=5.6,
                bright=0.247,
                echo=0.345,
            )
    m.finish("orbit")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", choices=["film", "site"])
    args = parser.parse_args()
    if args.only != "site":
        score()
    if args.only != "film":
        ambience()
