"""Independent decode and float64 reference for the binary actually shipped."""

from pathlib import Path
import math
import gzip
import json
import numpy as np
from featurizer import features
from v2data import suite, template, data

out = Path("tmp/v2c")


def simulator(weights, v):
    W = weights
    P = W["P"] / np.linalg.norm(W["P"], axis=2, keepdims=True)

    def scores(text):
        f = features(text, v)
        u = sum((W["emb"][i] * w for i, w in f), np.zeros(32)) / math.sqrt(
            len(f) + 1e-8
        )
        u = u / math.sqrt(np.mean(u * u) + 1e-6) * W["gamma"]
        h = np.maximum(W["a.weight"] @ u + W["a.bias"], 0)
        z = W["b.weight"] @ h + W["b.bias"] + W["skip.weight"] @ u
        return (P @ (z / (np.linalg.norm(z) + 1e-8))).max(1)

    return scores


def write_suite(scores):
    sets = suite()
    sets["template"] = [("unknown", x) for x, _ in template("ood-heldout.txt")]
    sets["hard"] = [("unknown", x) for x, _ in data()[2]]
    sets["unicode"] = [
        ("unknown", x)
        for x in [
            "  ＨＡＩ　“Hi” ’Ａ‘ 你好！",
            "🕘",
            "𠀀 a_B9",
            "X " * 200,
            "A\u00a0\nB",
            "café 中文 123",
            "你好，GPU GPU GPU",
        ]
    ]
    (out / "sets.json").write_text(json.dumps(sets, ensure_ascii=False))
    texts = [x for group in sets.values() for _, x in group]
    np.stack([scores(x) for x in texts]).astype("<f8").tofile(out / "cos.ref")


def decode(path):
    blob = path.read_bytes()
    offset = 24

    def read(dtype, shape):
        nonlocal offset
        a = np.frombuffer(blob, dtype, math.prod(shape), offset).reshape(shape)
        offset += a.nbytes
        return a

    emb = read("i1", (4096, 32))
    scales = read("<f2", (256,)).astype(float)
    W = {
        "emb": emb * scales[read("u1", (4096, 1))],
        "gamma": read("<f4", (32,)).astype(float),
        "P": read("i1", (127, 3, 64)).astype(float),
    }
    for k, n, m in [
        ("a.weight", 64, 32),
        ("a.bias", 1, 64),
        ("b.weight", 64, 64),
        ("b.bias", 1, 64),
        ("skip.weight", 64, 32),
    ]:
        W[k] = (read("i1", (n, m)) * read("<f2", (n, 1)).astype(float)).squeeze()
    directory = gzip.decompress(blob[offset:]).decode().split("\n")
    assert len(directory) == 127 + 2048
    return simulator(W, {t: i for i, t in enumerate(directory[127:])})


if __name__ == "__main__":
    write_suite(decode(out / "cos.bin"))
