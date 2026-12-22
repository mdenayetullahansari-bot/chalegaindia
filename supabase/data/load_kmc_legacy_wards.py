"""
Builds SQL that loads the legacy KMC ward map (wards 1-141) into
public.kmc_legacy_ward_boundaries. See migration 20261222250000.

Source: DataMeet Municipal Spatial Data, Kolkata/kolkata.geojson,
CC BY-SA 2.5 India: https://github.com/datameet/Municipal_Spatial_Data

Usage:
  python load_kmc_legacy_wards.py path/to/kolkata.geojson > load.sql
Then run load.sql in the Supabase SQL editor (about 25 KB).

Each ring is simplified to about 5 m (Douglas-Peucker) and written as a
Google encoded polyline, which PostGIS decodes with ST_LineFromEncodedPolyline.
"""
import json
import math
import sys

TOLERANCE_DEG = 0.00005  # about 5 m


def simplify(points, tol):
    if len(points) < 3:
        return points
    keep = {0, len(points) - 1}
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = points[a]
        bx, by = points[b]
        dx, dy = bx - ax, by - ay
        length = math.hypot(dx, dy)
        best, best_i = -1.0, None
        for i in range(a + 1, b):
            px, py = points[i]
            dist = abs(dy * px - dx * py + bx * ay - by * ax) / length if length else math.hypot(px - ax, py - ay)
            if dist > best:
                best, best_i = dist, i
        if best_i is not None and best > tol:
            keep.add(best_i)
            stack += [(a, best_i), (best_i, b)]
    return [points[i] for i in sorted(keep)]


def encode_value(v):
    v = ~(v << 1) if v < 0 else (v << 1)
    out = ''
    while v >= 0x20:
        out += chr((0x20 | (v & 0x1F)) + 63)
        v >>= 5
    return out + chr(v + 63)


def encode_ring(ring):
    out, plat, plng = '', 0, 0
    for lng, lat in ring:
        la, ln = round(lat * 1e5), round(lng * 1e5)
        out += encode_value(la - plat) + encode_value(ln - plng)
        plat, plng = la, ln
    return out


def main(path):
    data = json.load(open(path, encoding='utf-8'))
    rows = []
    for feature in data['features']:
        ward = int(feature['properties']['WARD'])
        geom = feature['geometry']
        polygons = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
        for p, polygon in enumerate(polygons):
            ring = simplify(polygon[0], TOLERANCE_DEG)  # outer rings only; the source has no holes
            if ring[0] != ring[-1]:
                ring.append(ring[0])
            if len(ring) < 4:
                continue
            rows.append(f"({ward},{p},'{encode_ring(ring)}')")
    print('create temp table rings (ward_number integer, poly integer, enc text);')
    print('insert into rings values\n' + ',\n'.join(rows) + ';')
    print("""insert into public.kmc_legacy_ward_boundaries (ward_number, boundary)
select ward_number,
       extensions.st_multi(extensions.st_collectionextract(extensions.st_makevalid(extensions.st_union(
         extensions.st_makepolygon(extensions.st_setsrid(extensions.st_linefromencodedpolyline(enc, 5), 4326))
       )), 3))
from rings group by ward_number
on conflict (ward_number) do update set boundary = excluded.boundary;""")


if __name__ == '__main__':
    main(sys.argv[1])
