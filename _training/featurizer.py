import re
import unicodedata
import math
from collections import Counter


def normalize(s):
    return " ".join(
        unicodedata.normalize("NFKC", s)
        .lower()
        .translate(str.maketrans("’‘“”", "''\"\""))
        .split()
    )


def atoms(s):
    return re.findall(r"[a-z0-9']+|[\u4e00-\u9fff]", normalize(s))


def exact(a):
    return a + [x + "_" + y for x, y in zip(a, a[1:])]


def fnv(s):
    h = 2166136261
    for ch in s.encode():
        h = ((h ^ ch) * 16777619) & 0xFFFFFFFF
    return h


def features(s, vocab):
    a = atoms(s)
    f = [(vocab[t], 1) for t in exact(a) if t in vocab]
    grams = []
    for word in a:
        if len(word) < 3:
            continue
        w = "^" + word + "$"
        for n in (3, 4):
            grams.extend(w[i : i + n] for i in range(len(w) - n + 1))
    for k in (1, 2):
        grams.extend(x + "_" * k + y for x, y in zip(a, a[k:]))
    for g in grams:
        h = fnv(g)
        f.append((2048 + (h & 2047), 1 if h < 2**31 else -1))
    return [(i, sign * (1 + math.log(n))) for (i, sign), n in Counter(f).items()]
