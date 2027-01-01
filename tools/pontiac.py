"""Bake Pontiac's mapped road surface. Run from repo root, Python + NumPy, SciPy,
Shapely 2.1+ with GEOS 3.10+. No GIS libraries or processing needed in the browser.
Derived map data © OpenStreetMap contributors and Microsoft, ODbL 1.0.
"""

import collections, gzip, json, math, random, struct, subprocess, time
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree
import shapely as g
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import substring

t0 = time.time()


def log(*args):
    print(round(time.time() - t0, 2), *args, flush=True)


d = json.loads(subprocess.check_output(["node", "tools/corridor.mjs"]))
nodes = np.array(d["points"])
xy = nodes[:, :2]
road = np.array(d["main"])
fw = cKDTree(road[:, 1:3])
houses = cKDTree(np.array(d["buildings"])[:, :2])
dst = Path("data/pontiac")
dst.mkdir(exist_ok=True)
rng = random.Random(201197)
deg = collections.Counter()
links = collections.defaultdict(list)
guide = set(d["path"])
road_lines = []
sidewalks = []
ramps = []
high = []
surface = []
for name, k, one, ids in d["ways"]:
    w = 3.95 if k == 2 else 3.85 if one else 5.6 if k else 4.45
    line = LineString(xy[ids])
    if line.length < 0.02:
        continue
    road_lines.append(line)
    surface.append(line.buffer(w, quad_segs=5))
    if k == 2:
        ramps.append(line)
    for a, b in zip(ids, ids[1:]):
        if np.linalg.norm(xy[b] - xy[a]) < 0.01:
            continue
        deg.update([a, b])
        for i, j, arrival in [(a, b, not one), (b, a, True)]:
            links[i].append((j, w, k, arrival, one, name))
        if max(nodes[a, 2], nodes[b, 2]) > 0.001:
            high.extend(np.linspace(nodes[a], nodes[b], max(2, int(np.linalg.norm(xy[a] - xy[b]) * 1.4))))
        if k == 2 or max(nodes[a, 2], nodes[b, 2]) > 0.04:
            continue
        mid = (xy[a] + xy[b]) * 0.5
        # Streets flanked by buildings get poured curb and walk. Country roads get a gravel edge.
        if houses.query(mid, 5)[0][-1] < 87:
            sidewalks.append(LineString([xy[a], xy[b]]))
log("roads", len(road_lines), "walks", len(sidewalks))


def union(items):
    return g.union_all(items, grid_size=0.002)


# Positive then negative buffer fills the concave corners with turning radii.
base = union(surface)
pave = base.buffer(4.05, quad_segs=5).buffer(-4.05, quad_segs=6).simplify(0.047)
walkzone = union([l.buffer(11, quad_segs=3) for l in sidewalks])


# Preserve overpasses. The only at-grade contact with I-55 is a mapped ramp.
def boundary(a, b, offset):
    sub = road[(road[:, 0] >= a) & (road[:, 0] <= b)]
    return sub[:, 1:3] + offset * np.column_stack((np.cos(sub[:, 3]), np.sin(sub[:, 3])))


def mainmask(offset):
    pieces = []
    for _, s, _ in d["on"] + d["off"]:
        pieces.append(
            Polygon(
                np.vstack(
                    (
                        boundary(s - 330, s + 330, 11.25 + offset),
                        boundary(s - 330, s + 330, -11.25 - offset)[::-1],
                    )
                )
            )
        )
    return union(pieces)


cut = mainmask(0)
# Remove the pavement of the highway itself. The remaining border is shared
# by the ramp and the 3 m mainline cross sections at exactly the same height.
joined = pave.difference(cut)
outer = pave.buffer(1.94, quad_segs=3).difference(pave).difference(mainmask(0.01))
walk = outer.intersection(walkzone)
gravel = outer.difference(walkzone)
log("pavement m2", round(joined.area), "overlap with freeway", round(joined.intersection(cut).area, 5))
tops = collections.defaultdict(list)


def triangulate(shape, kind):
    if shape.is_empty:
        return
    # Keep neighboring curb samples identical. Large straight edges on
    # elevated links get additional samples for grade changes.
    parts = g.get_parts(shape)
    parts = parts[g.get_type_id(parts) == 3]
    chunks = g.get_parts(g.constrained_delaunay_triangles(g.segmentize(parts, 13.0)))
    if not len(chunks):
        return
    v = g.get_coordinates(chunks).reshape(-1, 4, 2)[:, :3]
    tops[kind].append(v)


triangulate(joined, 0)
# Driveway aprons follow the nearest residential street, away from intersections.
routes = g.STRtree(road_lines)
hops = cKDTree(xy[[i for i, c in deg.items() if c > 2]])
course = LineString(xy[d["path"]])
properties = []
for x, z, width, depth, angle in d["buildings"]:
    home = Point(x, z)
    if home.distance(course) > 180 or width < 9:
        continue
    line = road_lines[routes.nearest(home)]
    dist = line.distance(home)
    if dist < 13 or dist > 44 or fw.query([x, z])[0] < 70:
        continue
    foot = line.interpolate(line.project(home))
    if hops.query(foot.coords[0])[0] < 21:
        continue
    a = np.array(foot.coords[0])
    b = np.array([x, z])
    f = (b - a) / dist
    r = np.array([-f[1], f[0]])
    w = 1.57 if width < 22 else 3.02
    # Access strips end just inside the facade, with a short flared entrance.
    v = dist - min(width, depth) * 0.34
    if v < 9:
        continue
    properties.append(
        Polygon(
            [
                a + f * l + r * y
                for l, y in [(3, -w - 1.8), (7.1, -w), (v, -w), (v, w), (7.1, w), (3, w + 1.8)]
            ]
        )
    )
aprons = union(properties)
g.prepare(aprons)
walk = walk.difference(aprons)
drives = aprons.difference(pave)
gravel = gravel.difference(aprons)
log("driveways", len(properties))
triangulate(walk, 1)
triangulate(drives, 15)
triangulate(gravel, 2)
# Curb return and gutter bands terminate at the limits of each built-up block.
gutters = pave.difference(pave.buffer(-0.29, quad_segs=3)).intersection(walkzone).difference(cut)
triangulate(gutters, 3)
# Surface paint is clipped to the road instead of painting through intersections.
trims = []
grates = []
controls = []
stops = []
for n, count in deg.items():
    if count < 3:
        continue
    w = max(v[1] for v in links[n])
    trims.append(Point(xy[n]).buffer(w + 4.2, quad_segs=5))
blank = union(trims)
# Surface channels: asphalt, walk, gravel, gutter, white, yellow, seal, patch, oil,
# wheel path, stop line, reflector, dark concrete fascia, grime.
marks = collections.defaultdict(list)


def band(line, width, kind):
    if line.length > 0.04:
        marks[kind].append(line.buffer(width * 0.5, cap_style=2, quad_segs=2))


def panel(p, f, r, x1, x2, y1, y2, kind):
    marks[kind].append(Polygon([p + f * u + r * v for u, v in [(x1, y1), (x1, y2), (x2, y2), (x2, y1)]]))


def basis(line, distance):
    p = np.array(line.interpolate(distance).coords[0])
    f = np.array(line.interpolate(min(line.length, distance + 0.25)).coords[0]) - np.array(
        line.interpolate(max(0, distance - 0.25)).coords[0]
    )
    f = f / (np.linalg.norm(f) or 1)
    return p, f, np.array([-f[1], f[0]])


def ribbon(l, start, end, offset, width, kind):
    if end - start < 0.1:
        return
    part = substring(l, start, end)
    if part.length > 0.1:
        band(part.offset_curve(offset, quad_segs=3), width, kind)


for name, k, one, ids in d["ways"]:
    line = LineString(xy[ids])
    L = line.length
    if L < 1:
        continue
    if k == 2:
        # The highway dash pattern takes over along the shared taper.
        for s, kind in [(-1, 4), (1, 4)]:
            band(line.offset_curve(2.22 * s), 0.15, kind)
    elif one and k:
        for s, kind in [(-1, 5), (1, 4)]:
            band(line.offset_curve(3.02 * s), 0.14, kind)
    elif k == 1:
        for s in [-1, 1]:
            band(line.offset_curve(s * 0.155), 0.11, 5)
            band(line.offset_curve(s * 4.48), 0.12, 4)
    elif not one and L > 450 and houses.query(line.centroid.coords[0])[0] > 90:
        for s in [-1, 1]:
            band(line.offset_curve(s * 0.145), 0.11, 5)
    # West Madison is a broad one-way approach to North Ladd. Channelize the
    # last 45 m and put a turn arrow to the left of the solid lane line.
    if ids[-1] == 1255 and one and L > 55:
        ribbon(line, L - 47, L - 9, 0, 0.145, 4)
        for t in (22, 38):
            p, f, r = basis(line, L - t)
            panel(p, f, r, -2, 1.24, -1.78, -1.54, 4)
            panel(p, f, r, 1, 1.24, -2.54, -1.54, 4)
            marks[4].append(
                Polygon([p + f * a + r * b for a, b in [(1.12, -3.08), (0.53, -2.38), (1.71, -2.38)]])
            )
            panel(p, f, r, -2, 1, 1.54, 1.78, 4)
            marks[4].append(
                Polygon([p + f * a + r * b for a, b in [(2.03, 1.66), (0.72, 1.08), (0.72, 2.24)]])
            )
    if not len(set(ids) & guide) and rng.random() > 0.35:
        continue
    for center in ([0] if one else [2.06, -2.06]):
        for tire in [-0.8, 0.8]:
            ribbon(line, 0, L, center + tire, 0.35, 9)
    # Road repairs are seeded along traveled lanes, with sparse branching seams.
    for at in np.arange(rng.uniform(24, 83), L - 8, rng.uniform(76, 131)):
        p, f, r = basis(line, at)
        if rng.random() < 0.45:
            y = rng.uniform(-1.5, 1.5) if one else rng.choice([-1, 1]) * rng.uniform(1.1, 2.7)
            a, b = rng.uniform(0.6, 2.1), rng.uniform(0.3, 0.78)
            poly = Polygon(
                [
                    p + f * i + r * (y + j)
                    for i, j in [(-a, -b), (-a + 0.17, b), (a - 0.12, b + 0.035), (a, -b)]
                ]
            )
            marks[7].append(poly)
            band(poly.exterior, 0.039, 6)
        else:
            y = rng.uniform(-1.7, 1.7)
            u = 0
            pts = []
            for i in range(18):
                u = u * 0.63 + rng.uniform(-0.14, 0.14)
                pts.append(p + f * u + r * (y + (i - 8) * 0.24))
            band(LineString(pts), rng.uniform(0.028, 0.065), 6)
            band(
                LineString(
                    [pts[6], pts[6] + f * 0.32 + r * 0.09, pts[6] + f * 0.7, pts[6] + f * 0.91 - r * 0.05]
                ),
                0.021,
                6,
            )
log("paint paths")
# Place crosswalks behind the curved throat on complete local approaches.
# Controls are illustrative. Skip short divided nodes and do not stripe every driveway.
used = set()
g.prepare(pave)
for n, count in deg.items():
    if count < 3 or houses.query(xy[n], 6)[0][-1] > 100 or nodes[n, 2] > 0.01:
        continue
    if not n in guide and rng.random() > 0.36:
        continue
    adj = links[n]
    if any(t[2] == 2 for t in adj):
        continue
    if min(np.linalg.norm(xy[q[0]] - xy[n]) for q in adj) < 15:
        continue
    if any(
        abs(
            np.dot(
                (xy[a[0]] - xy[n]) / np.linalg.norm(xy[a[0]] - xy[n]),
                (xy[b[0]] - xy[n]) / np.linalg.norm(xy[b[0]] - xy[n]),
            )
        )
        > 0.48
        and np.dot(xy[a[0]] - xy[n], xy[b[0]] - xy[n]) > 0
        for j, a in enumerate(adj)
        for b in adj[j + 1 :]
    ):
        continue
    major = max(t[2] for t in adj)
    cross = count == 4 and (n in guide or rng.random() < 0.41)
    for j, w, k, incoming, one, name in adj:
        p = xy[n]
        v = xy[j] - p
        f = v / np.linalg.norm(v)
        r = np.array([f[1], -f[0]])
        at = max(t[1] for t in adj) + 1.3
        if cross:
            if k or major:
                for y in np.arange(-w + 0.69, w - 0.65, 0.91):
                    panel(p, f, r, at, at + 2.8, y, y + 0.41, 10)
            else:
                for a in [at, at + 2.57]:
                    panel(p, f, r, a, a + 0.2, -w + 0.2, w - 0.2, 10)
        if not incoming or (k == major and (major or count == 3)):
            continue
        u = at + (3.65 if cross else 0.87)
        panel(p, f, r, u, u + 0.39, -w + 0.45 if one else 0.15, w - 0.41, 10)
        q = p + f * (u + 0.39) + r * (w + 1.09)
        if not pave.contains(Point(q)):
            street = next((e[-1] for e in adj if e[-1] != name), name)
            stops.append([*q, math.atan2(f[0], f[1]), street])
            if n in guide:
                index = d["path"].index(n)
                if index > 0 and d["path"][index - 1] == j:
                    controls.append(list(p + f * (u + 3.2) + r * (0 if one else 1.7)))
            # Cast-iron storm drain in the gutter before the corner.
            gp = p + f * (u + 1.32) + r * (w - 0.205)
            if not aprons.intersects(Point(gp).buffer(0.5)):
                panel(gp, f, r, -0.43, 0.43, -0.173, 0.173, 16)
                for a in np.arange(-0.38, 0.4, 0.082):
                    panel(gp, f, r, a, a + 0.034, -0.139, 0.139, 17)
        if rng.random() > 0.35:
            q = p + f * (u + 2.48) + r * (0.12 if one else 2.03)
            marks[8].append(
                Polygon(
                    [
                        q
                        + f * (math.sin(a) * 0.89 * rng.uniform(0.77, 1.12))
                        + r * (math.cos(a) * 0.37 * rng.uniform(0.65, 1.25))
                        for a in np.arange(0, 6.28, 0.39)
                    ]
                )
            )
    used.add(n)
log("junctions", len(used), "stop signs", len(stops))
# Keep crosswalks separate from the white edge stripes.
solid = joined.buffer(-0.04)
paintLimit = solid.difference(blank).difference(mainmask(0.32))
# Left ramp stripes start beyond the painted gore.
for kind, polys in marks.items():
    if kind in [4, 5, 9]:
        mask = paintLimit
    else:
        mask = solid
    u = union(polys)
    triangulate(u.intersection(mask), kind)
    log("layer", kind, len(polys))
# Quantize in a stable town frame, then tile by triangle centroid. All vertices
# sharing a point keep the same 1 cm coordinates in adjacent streaming cells.
samples = np.array(high)
tree = cKDTree(samples[:, :2])


def heights(v):
    col = v.reshape(-1, 2)
    dist, index = tree.query(col)
    h = np.where(dist < 10.5, samples[index, 2], 0.0)
    return h.reshape(v.shape[:-1])


def walls(boundary, kind, low, high, deck):
    pts = []
    for p in g.get_parts(g.segmentize(boundary, 7.0)):
        if p.geom_type != "LineString":
            continue
        q = np.array(p.coords)
        pts.extend(np.stack([q[:-1], q[1:]], axis=1))
    if not len(pts):
        return
    pts = np.array(pts)
    z = heights(pts)
    if deck:
        # Parapets only over the crossing, keeping ramp mouths clear.
        use = (z.min(1) > 1.28) & (fw.query(pts.mean(1))[0] < 64)
        pts = pts[use]
        z = z[use]
    p = np.concatenate([pts, (z + low)[:, :, None]], axis=2)
    q = np.concatenate([pts, (z + high)[:, :, None]], axis=2)
    add(np.stack([p[:, 0], p[:, 1], q[:, 1]], axis=1), kind)
    add(np.stack([p[:, 0], q[:, 1], q[:, 0]], axis=1), kind)


raw = []


def add(v, kind):
    xy = np.rint(v[:, :, :2] * 100).astype(np.int32)
    y = np.rint(v[:, :, 2] * 1000).astype(np.int32)
    idx = np.floor_divide(xy.mean(1).astype(int), 36000)
    # Compact faces grouped by local origin. No replication of tile-border triangles.
    rel = xy - (idx[:, None, :] * 36000 + 18000)
    assert abs(rel).max() <= 32767 and abs(y).max() <= 32767
    raw.append(
        np.column_stack(
            (idx, np.full(len(v), kind), np.concatenate((rel, y[:, :, None]), axis=2).reshape(-1, 9))
        ).astype(np.int16)
    )


for kind, items in tops.items():
    v = np.concatenate(items)
    h = heights(v)
    if kind == 1:
        h += 0.124
    if kind == 2:
        h -= 0.018
    if kind == 15:
        h += 0.013
    if kind == 16:
        h += 0.011
    if kind == 17:
        h += 0.016
    # Transparent-free decals are drawn in batches with polygon offsets.
    if kind in [3, 4, 5, 6, 7, 8, 9, 10]:
        h += {3: 0.003, 4: 0.018, 5: 0.018, 6: 0.009, 7: 0.006, 8: 0.007, 9: 0.004, 10: 0.019}[kind]
    add(np.concatenate([v, h[:, :, None]], axis=2), kind)
    log(kind, len(v))
walls(pave.boundary, 12, -0.68, 0.56, True)
walls(outer.boundary.difference(walkzone), 13, -0.27, -0.019, False)
walls(walk.boundary, 12, -0.24, 0.124, False)
walls(drives.boundary, 12, -0.24, 0.012, False)
a = np.concatenate(raw)
a = a[np.lexsort((a[:, 2], a[:, 1], a[:, 0]))]
groups, starts = np.unique(a[:, :2], axis=0, return_index=True)
out = bytearray()
for (x, z), lo, hi in zip(groups, starts, [*starts[1:], len(a)]):
    out.extend(struct.pack("<hhi", x, z, hi - lo))
    out.extend(a[lo:hi, 2:].astype("<i2").tobytes())
payload = gzip.compress(out, compresslevel=7, mtime=0)
size = 850000
parts = []
for i in range(0, len(payload), size):
    path = dst / ("mesh%d.bin" % len(parts))
    path.write_bytes(payload[i : i + size])
    parts.append(path.name)
manifest = dict(
    tiles=len(groups),
    faces=len(a),
    parts=parts,
    stops=[[round(float(t), 3) for t in row[:3]] + [row[3]] for row in stops],
    controls=controls,
)
(dst / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")))
log("faces", len(a), "tiles", len(groups), "packed bytes", len(payload))
