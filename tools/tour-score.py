"""A two-minute arrangement of the Voyager theme for the landscape journey."""
from math import sin

from score import Mix, freq


# 30 bars at 60 bpm. Allow each gravity assist, radio pulse and the
# one-pixel crossing its own space in the arrangement.
# Retime the original three-second measures as four-second measures. Play
# the instruments at their natural pitches, including the radio calls.
def timing(t):
    return t * 4 / 3


m = Mix(120)
for t, length, gain in [
    (-1.8, 14.4, .037), (12, 18, .029), (35, 10, .021),
    (49, 11, .028), (59, 12, .037), (72, 12, .045)
]:
    m.airy(timing(t), timing(length), gain)

chords = {
    'Em': (28, [47, 52, 55, 59, 66]),
    'C':  (24, [43, 48, 52, 59, 62]),
    'G':  (31, [43, 50, 55, 59, 62, 69]),
    'D':  (26, [45, 50, 54, 57, 64]),
    'Am': (33, [48, 52, 55, 57, 64]),
    'Bm': (35, [47, 50, 54, 59, 64]),
    'E':  (28, [47, 52, 59, 64, 66, 71]),
}
for i, (start, length, name, gain) in enumerate([
    (0, 6, 'Em', .054), (6, 6, 'C', .055), (12, 6, 'G', .061),
    (18, 6, 'D', .071), (24, 3, 'Em', .079), (27, 3, 'C', .082),
    (30, 3, 'G', .065), (33, 6, 'E', .021), (39, 6, 'C', .043),
    (45, 3, 'Bm', .031), (48, 3, 'Em', .042), (51, 6, 'C', .061),
    (57, 3, 'Am', .069), (60, 3, 'D', .071), (63, 3, 'Em', .076),
    (66, 6, 'G', .086), (72, 3, 'Am', .078), (75, 3, 'C', .081),
    (78, 3, 'G', .095), (81, 3, 'D', .092), (84, 6, 'E', .061)
]):
    root, notes = chords[name]
    still = 33 <= start < 51 or start == 84
    m.bass(timing(start)+.055, root, timing(length)-(3 if start == 84 else .33),
           amp=.118 if still else .192, release=2.1 if start == 84 else 1.1)
    m.pad(timing(start)-.53, notes, timing(length)-(2.2 if start == 84 else .16), gain,
          rise=.85 if length == 3 else 1.27,
          release=2.38 if start < 84 else 2.5, edge=.63 if start > 50 else .36)
    if still:
        continue
    # Sparse high overtones near the Earth grow into subdivided pulses.
    for j in range(round(length/.375)):
        if start < 12 and j%4 != 0:
            continue
        if start < 24 and j%2 != 0:
            continue
        if start == 30 and j > 5:
            break
        if start in (51, 66) and j%2 != 0:
            continue
        pitch = root + (12, 19, 24, 19, 12, 24, 19, 24)[j%8]
        power = (.092, .046, .066, .041)[j%4] * (.62 if start < 18 else 1)
        m.pulse(timing(start + .375*j), pitch, power, .42*sin(.72*j+i))
    if start >= 51:
        for j in range(round(length/.75)):
            pitch = notes[(j+2*i) % len(notes)] + (12 if j%2 else 0)
            m.key(timing(start+.75*j+.1875), pitch, .032+.011*(j%3), .59*sin(1.67*j), decay=2.3, bright=.38)

for start, pitches, gain in [
    (0, (64, 71, 66, 67), .138),
    (6, (64, 67, 62, 59), .116),
    (12, (62, 71, 69, 67), .123),
    (18, (62, 64, 66, 69), .136),
    (24, (76, 71, 78, 79), .125),
    (27, (76, 72, 71, 67), .119),
    (30, (62, 67, 71, 69), .104),
    (39, (64, 67, 62, 59), .083),
    (45, (59, 62, 66, 71), .072),
    (51, (76, 67, 74, 71), .098),
    (57, (69, 72, 76, 79), .103),
    (60, (69, 74, 76, 78), .117),
    (63, (64, 71, 66, 67), .137),
    (66, (67, 74, 71, 79), .152),
    (72, (69, 64, 67, 72), .134),
    (75, (72, 71, 67, 76), .123),
    (78, (67, 71, 74, 79), .16),
    (81, (69, 74, 76, 78), .154),
    (84, (76, 71, 66, 64), .115),
]:
    step = 1.5 if start in (0, 6, 12, 18, 39, 51, 66) else .75
    for j, pitch in enumerate(pitches):
        m.key(timing(start+step*j), pitch, gain*(1-.07*j), .36*sin(1.7*j),
              decay=5.55 if step > 1 else 3.78, bright=.47)
        if start in (63, 66, 78, 81, 84):
            m.key(timing(start+step*j)+.035, pitch-12, gain*.68, -.36*sin(1.7*j), decay=3.35)

# The synthesized handshake answers the same four notes as the piano.
for i, note in enumerate([76, 83, 78, 79]):
    m.ping(timing(34.45+.375*i), freq(note), .147, -.56+.37*i)
    m.ping(timing(36.70+.375*i), freq(note), .057, .64-.31*i)
m.ping(timing(48.64), freq(88), .103, 0)
m.key(timing(48.64), 76, .12, .07, decay=5.6, bright=.31)
m.key(timing(86.25), 52, .095, -.08, decay=4, bright=.33)
for t, width, volume, direction in [
    (1.87, .93, .16, 1), (9.52, .9, .067, -1),
    (20.22, 1.4, .105, 1), (24.12, .85, .153, -1),
    (27.55, .82, .142, 1), (33.04, 1.83, .091, -1),
    (55, 2.62, .112, -1), (62.87, 2.27, .13, 1),
    (73.07, 1.42, .087, -1), (78.9, 2.12, .12, 1),
    (83.59, 2.88, .142, -1)
]:
    m.passby(timing(t), timing(width), volume, dir=direction)
for t, level in [(0, .24), (20, .15), (24, .23), (27.5, .19), (48.64, .12),
                 (63, .18), (66, .26), (78, .28), (84, .24)]:
    m.hit(timing(t), level, sustain=1.4)
m.finish('journey')
