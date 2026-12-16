"""Pack a sample of the solar neighborhood from Gaia DR3 for WebGL/Canvas."""
import csv
import io
import math
import struct
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

root = Path(__file__).resolve().parents[1]
query = ('SELECT TOP 20000 source_id,ra,dec,parallax,phot_g_mean_mag,bp_rp '
         'FROM gaiadr3.gaia_source WHERE parallax>40 AND parallax_over_error>20')
cache = root / '.render/data/nearfull.csv'
cache.parent.mkdir(parents=True, exist_ok=True)
if not cache.exists():
    api = 'https://gea.esac.esa.int/tap-server/tap/sync?'
    url = api + urlencode(dict(REQUEST='doQuery', LANG='ADQL', FORMAT='csv', QUERY=query))
    cache.write_bytes(urlopen(url, timeout=120).read())

rows = sorted(csv.DictReader(io.StringIO(cache.read_text())), key=lambda s: -float(s['parallax']))
assert rows[0]['source_id'] == '5853498713190525696' and len(rows) < 20000


def direction(ra, dec):
    a, b = math.radians(ra), math.radians(dec)
    return [math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)]


def dot(a, b):
    return sum(x*y for x,y in zip(a,b))


# Place Proxima on the +x axis. Project the North Galactic Pole onto its
# tangent plane. This basis gives the map an orthogonal depth coordinate.
x = direction(float(rows[0]['ra']), float(rows[0]['dec']))
n = direction(192.85948, 27.12825)
u = [a-b*dot(x,n) for a,b in zip(n,x)]
y = [a/math.hypot(*u) for a in u]
z = [x[i-2]*y[i-1]-x[i-1]*y[i-2] for i in range(3)]
out = root / 'dist/assets/models/near.bin'
with out.open('wb') as f:
    for row in rows:
        d = 3261.563777/float(row['parallax'])
        q = direction(float(row['ra']),float(row['dec']))
        pos = [round(dot(q,b)*d*400) for b in (x,y,z)]
        color = float(row['bp_rp'] or 1.5)
        g = float(row['phot_g_mean_mag'] or 15)
        f.write(struct.pack('<hhhBB', *pos, max(0,min(255,round(44*(color+.5)))), max(0,min(255,round(238-10*g)))))
print('Wrote',len(rows),'Gaia sources.')
