"""Simulate the shipped JS runtime: binary32 weights/state, binary64 dot products."""

from pathlib import Path
import math
import json
import numpy as np
import unicodedata
import sys


def load(path):
    data = Path(path).read_bytes()
    p = int.from_bytes(data[:4], "little") + 4
    meta = json.loads(data[4:p])
    vocab = {x: i for i, x in enumerate(meta["chars"])}
    weights = {}
    for name, shape, scale in meta["meta"]:
        n = math.prod(shape)
        weights[name] = (
            (np.frombuffer(data, "i1", count=n, offset=p).astype("d") * scale)
            .astype("f")
            .astype("d")
            .reshape(shape)
        )
        p += n

    def dense(key, x):
        return (
            (weights["head." + key + ".weight"] @ x + weights["head." + key + ".bias"])
            .astype("f")
            .astype("d")
        )

    def forward(x):
        seq = " ".join(unicodedata.normalize("NFKC", x).lower().split())
        if len(seq) > 128:
            seq = seq[:64] + seq[-64:]
        emb = weights["emb.weight"][[vocab.get(c, 1) for c in seq]]
        pool = np.zeros(256, "f")
        pool[128:] = -np.inf
        for s, off in [("", 0), ("_reverse", 64)]:
            state = np.zeros(64, "f")
            i = (
                (
                    emb @ weights["gru.weight_ih_l0" + s].T
                    + weights["gru.bias_ih_l0" + s]
                )
                .astype("f")
                .astype("d")
            )
            for row in i[::-1] if off else i:
                h = (
                    (
                        weights["gru.weight_hh_l0" + s] @ state
                        + weights["gru.bias_hh_l0" + s]
                    )
                    .astype("f")
                    .astype("d")
                )
                r, z = np.split(1 / (1 + np.exp(-row[:128] - h[:128])), 2)
                state[:] = (1 - z) * np.tanh(row[128:] + r * h[128:]) + z * state
                pool[off : off + 64] += state.astype("d") / len(seq)
                pool[128 + off : 192 + off] = np.maximum(
                    pool[128 + off : 192 + off], state
                )
        return dense("3", np.maximum(0, dense("0", pool)))

    return forward


if __name__ == "__main__":
    root = Path("tmp/v2c")
    for name, path in zip(["prod", "old", "gru"], sys.argv[1:], strict=True):
        f = load(path)
        np.stack(
            [
                f(x)
                for rows in json.loads((root / "sets.json").read_text()).values()
                for y, x in rows
            ]
        ).astype("<f8").tofile(root / (name + ".ref"))
