from reference_v2 import simulator, write_suite
from cosine import quant, out, labels, data
import torch
from torch.nn import functional as F
import numpy as np
from v2data import template
import gzip
import struct

torch.set_num_threads(2)


def export(seed):
    d = torch.load(out / f"{seed}.pt", weights_only=True)
    v = d["vocab"]
    blobs = []
    weights = {}
    for k, w in d["net"].items():
        if k == "gamma":
            blobs.append(w.numpy().astype("<f4").tobytes())
            weights[k] = w.numpy().astype(float)
            continue
        if k == "P":
            w = F.normalize(w, dim=-1)
        q, s = quant(w)
        blobs.append(q.numpy().tobytes())
        if k == "emb":
            # Store per-row scales via a shared half precision palette.
            palette = np.unique(s.numpy().astype("<f2"))
            palette = np.quantile(palette, np.linspace(0, 1, 256)).astype("<f2")
            indices = np.argmin(abs(s.numpy() - palette[None, :]), axis=1).astype("u1")
            blobs.extend([palette.tobytes(), indices.tobytes()])
            s = palette[indices].astype(float)[:, None]
        elif k != "P":
            s = s.numpy().astype("<f2")
            blobs.append(s.tobytes())
        else:
            s = 1
        weights[k] = q.numpy().astype(float) * s
    directory = gzip.compress(("\n".join(labels + list(v))).encode(), mtime=0)
    payload = b"".join(blobs) + directory
    print(
        seed,
        d["epoch"],
        d["score"],
        list(d["net"]),
        len(payload),
        len(gzip.compress(payload)),
        flush=True,
    )
    scores = simulator(weights, v)
    tr, val, hard = data()
    calib = val + list(template("ood.txt"))
    S = np.stack([scores(x) for x, y in calib])
    y = np.array([y for x, y in calib])
    first, second = np.sort(S)[:, [-1, -2]].T
    ok = (y == S.argmax(1)) & (y >= 0)
    best = None
    for lo in np.arange(0.25, 0.91, 0.025):
        for gap in np.arange(0, 0.41, 0.025):
            for high in np.arange(0.5, 1.051, 0.025):
                if high < lo:
                    continue
                mask = ((first >= lo) & (first - second >= gap)) | (first >= high)
                if (
                    mask[len(val) :].any()
                    or mask[: len(val)][y[: len(val)] < 0].mean() > 0.01
                ):
                    continue
                rank = ((ok & mask).sum(), -(mask & ~ok).sum(), gap, lo, high)
                if best is None or rank > best:
                    best = rank
    n, err, gap, lo, high = best
    print("cal", n, err, lo, gap, high)
    (out / f"cos-{seed}.bin").write_bytes(struct.pack("<ddd", lo, gap, high) + payload)
    return d["score"], scores


if __name__ == "__main__":
    results = {s: export(s) for s in (42, 2026, 3407)}
    seed = max(results, key=lambda s: results[s][0])
    (out / "cos.bin").write_bytes((out / f"cos-{seed}.bin").read_bytes())
    print("selected", seed)
    write_suite(results[seed][1])
