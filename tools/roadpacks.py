"""Keep the interstate mesh independent from downtown and remote streets."""

import gzip, json, struct
import numpy as np
from scipy.spatial import cKDTree


def packs(dst, out, d):
    main = cKDTree(np.asarray(d["main"])[:, 1:3])
    route = cKDTree(np.asarray(d["points"])[d["path"], :2])
    buckets = [[], [], []]
    i = 0
    while i < len(out):
        x, z, n = struct.unpack_from("<hhi", out, i)
        block = np.frombuffer(out, dtype="<i2", count=10 * n, offset=i + 8).reshape(-1, 10)
        i += 8 + n * 20
        # The old diagonal crack stamps were replaced by spatially varied wear.
        t = block[block[:, 0] != 6]
        if not len(t):
            continue
        center = np.array([x, z]) * 360 + 180
        section = 0 if main.query(center)[0] < 750 else 1 if route.query(center)[0] < 690 else 2
        blob = struct.pack("<hhi", x, z, len(t)) + t.tobytes()
        buckets[section].append((x, z, len(t), blob))
    entries = []

    def emit(items, tier):
        data = gzip.compress(b"".join(v[3] for v in items), compresslevel=7, mtime=0)
        name = f"mesh{len(entries)}.bin"
        assert len(data) < 990000
        (dst / name).write_bytes(data)
        keys = [1000 * x + z for x, z, _, _ in items]
        entries.append(
            dict(file=name, tier=tier, cells=keys, faces=sum(v[2] for v in items), bytes=len(data))
        )

    for tier, bucket in enumerate(buckets):
        # Keep nearby intersections in the same download.
        bucket.sort(key=lambda row: (row[1], row[0]))
        parts = [1, 2, 6][tier]
        weights = np.cumsum([len(gzip.compress(row[3], compresslevel=2, mtime=0)) for row in bucket])
        borders = (
            [0]
            + [int(np.searchsorted(weights, weights[-1] * j / parts)) for j in range(1, parts)]
            + [len(bucket)]
        )
        for a, b in zip(borders, borders[1:]):
            emit(bucket[a:b], tier)
    return dict(
        packs=entries, tiles=sum(len(k["cells"]) for k in entries), faces=sum(k["faces"] for k in entries)
    )


if __name__ == "__main__":
    import sys, subprocess
    from pathlib import Path

    old = Path(sys.argv[1])
    doc = json.loads((old / "manifest.json").read_text())
    out = gzip.decompress(b"".join((old / name).read_bytes() for name in doc.pop("parts")))
    d = json.loads(subprocess.check_output(["node", "tools/corridor.mjs"]))
    dst = Path("data/pontiac")
    doc.update(packs(dst, out, d))
    (dst / "manifest.json").write_text(json.dumps(doc, separators=(",", ":")))
    print([(p["file"], p["tier"], p["bytes"]) for p in doc["packs"]])
